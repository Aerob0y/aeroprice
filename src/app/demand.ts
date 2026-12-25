/**
 * Nodes built only when a view needs them (ENG-026, UI-DEMAND-001). A view calls `useDemand` with the node it is
 * about to show; the engine builds it from the latest results, and keeps it up to date from then on.
 */
import { createContext, useContext, useEffect } from "react";
import { LATER_NODES, SENT_ON_DEMAND } from "../calc/registry.js";

export const DemandContext = createContext<(nodes: string[]) => void>(() => {});

/** Whether a result is sent (or built) only on demand, or left for after the run until a page asks for it (UI-LATER-001). */
export const isOnDemand = (node: string | null | undefined): boolean => !!node && (node in SENT_ON_DEMAND || LATER_NODES.includes(node));

/** The on-demand results that can be had with these results (the result that shows it is in), not yet sent. */
export function demandable(results: Readonly<Record<string, unknown>>): string[] {
  return Object.entries(SENT_ON_DEMAND).filter(([id, sign]) => !(id in results) && sign in results).map(([id]) => id);
}

/** Ask the engine for the given nodes when they are built only on demand (others are ignored). */
export function useDemand(...nodes: (string | null | undefined)[]): void {
  const demand = useContext(DemandContext);
  const wanted = nodes.filter(isOnDemand) as string[];
  const key = wanted.join("\n");
  useEffect(() => {
    if (key) demand(key.split("\n"));
  }, [demand, key]);
}

/** The ten slowest steps of a run (UI-AUDIT-001), slowest first, with the rows of each result when it has one. */
export function slowestSteps(timings: Readonly<Record<string, number>>, results: Readonly<Record<string, { rows: readonly unknown[] }>>, count = 10): { node: string; ms: number; rows: number | null }[] {
  return Object.entries(timings)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, count)
    .map(([node, ms]) => ({ node, ms, rows: results[node]?.rows.length ?? null }));
}
