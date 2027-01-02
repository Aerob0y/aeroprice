/**
 * Send the model to the engine worker whenever it changes. Each node's result is shown as soon as it arrives;
 * messages from runs that a newer edit has overtaken are ignored (the worker also stops those runs).
 * `runMixes` asks the same worker for mixed runs (ENG-019) on the current model.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RunMix } from "../contracts/run.js";
import type { ModelState } from "../contracts/state.js";
import { applyMessage, currentResult, emptyView, messageBatcher, type MixesMessage, type WorkerMessage, type WorkerRequest } from "./engineHost.js";

/** Ask for mixed runs on one channel; resolves with the worker's answer (cancelled when a newer request overtook it). */
export type RunMixes = (channel: string, mixes: RunMix[], nodes: string[]) => Promise<MixesMessage>;

export function useEngine(model: ModelState) {
  const worker = useRef<Worker | null>(null);
  const latest = useRef(0);
  const mixId = useRef(0);
  const waiting = useRef(new Map<number, (m: MixesMessage) => void>());
  const [view, setView] = useState(emptyView);
  /** The nodes asked for on demand so far (ENG-026). */
  const asked = useRef(new Set<string>());
  const [busy, setBusy] = useState(false);
  /** Whether every table is in, those built after the run included (UI-LATER-001). */
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    const w = new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (ev: MessageEvent<WorkerMessage>) => {
      const msg = ev.data;
      if (msg.type === "mixes") {
        waiting.current.get(msg.id)?.(msg);
        waiting.current.delete(msg.id);
        return;
      }
      if (msg.id !== latest.current) return;
      batcher.push(msg);
    };
    // Node results are shown in batches, not one redraw per node (UI-006).
    const batcher = messageBatcher((batch) => {
      setView((v) => batch.reduce((acc, m) => applyMessage(acc, m, latest.current), v));
      if (batch.some((m) => m.type === "done")) setBusy(false);
      if (batch.some((m) => m.type === "settled" && m.id === latest.current)) setSettled(true);
    });
    worker.current = w;
    // A view opened straight from its address asks for its nodes before the worker exists (a child's effects run
    // first), so what was asked for by then is sent now.
    if (asked.current.size) w.postMessage({ type: "demand", nodes: [...asked.current] } satisfies WorkerRequest);
    return () => {
      batcher.cancel();
      w.terminate();
    };
  }, []);

  useEffect(() => {
    if (!worker.current) return;
    latest.current += 1;
    setBusy(true);
    setSettled(false);
    const req: WorkerRequest = { id: latest.current, model };
    worker.current.postMessage(req);
  }, [model]);

  // A new function for each model, so a view that asks for mixes asks again when the model changes.
  const runMixes = useCallback<RunMixes>(
    (channel, mixes, nodes) =>
      new Promise((resolve) => {
        const id = ++mixId.current;
        if (!worker.current) return resolve({ type: "mixes", id, channel, runs: [], ms: 0, error: "The engine has not started yet" });
        waiting.current.set(id, resolve);
        const req: WorkerRequest = { type: "mix", id, channel, model, mixes, nodes };
        worker.current?.postMessage(req);
      }),
    [model],
  );

  /** Give the engine results calculated earlier (ENG-023); call it just before the model they belong to is loaded. */
  const seed = useCallback((bytes: Uint8Array) => {
    const req: WorkerRequest = { type: "seed", bytes };
    worker.current?.postMessage(req, [bytes.buffer as ArrayBuffer]);
  }, []);

  /** Ask for nodes built only on demand (ENG-026); each is asked for once, and kept up to date from then on. */
  const demand = useCallback((nodes: string[]) => {
    const fresh = nodes.filter((n) => !asked.current.has(n));
    for (const n of fresh) asked.current.add(n);
    if (!fresh.length || !worker.current) return;
    const req: WorkerRequest = { type: "demand", nodes: fresh };
    worker.current.postMessage(req);
  }, []);

  /**
   * Forget every result (UI-PG-055): another file is about to be priced, and nothing of the last one may stay on screen
   * while it is. Messages of the run under way are for the last file, so they are passed over from here on.
   */
  const clear = useCallback(() => {
    latest.current += 1;
    setView(emptyView);
    setSettled(false);
  }, []);

  const result = useMemo(() => currentResult(view), [view]);
  return { result, busy, settled, runMixes, seed, demand, clear };
}
