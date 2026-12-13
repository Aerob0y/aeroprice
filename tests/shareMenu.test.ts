/** Share files from the Data menu: the dialog's choices, the preview, opening a file back, and the signing key. Demo airports only. */
import { describe, expect, it } from "vitest";
import type { ChartSpec } from "../src/contracts/chart.js";
import type { Table } from "../src/contracts/table.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { buildShare, generateSigningKey, keyId, signShare, verifyShare } from "../src/storage/share.js";
import { saveAero } from "../src/storage/aero.js";
import { AppState, applyEdit, emptyState, openAppState, toModelState } from "../src/state/app.js";
import { bundledAppState } from "../src/app/southlake.js";
import { dataMenuItems } from "../src/app/fileMenu.js";
import { reviewerModel, shareableCharts, shareFileName, sharePreview, shareVersions, withSigningKey, SHARE_DEMANDS } from "../src/app/share.js";
import { airportState } from "./airports.js";

const demo = airportState("ridgeway");
const results: Record<string, Table> = (() => {
  const e = new Engine(modelNodes(demo.datasets));
  const report = e.run(demo);
  if (Object.keys(report.errors).length) throw new Error(JSON.stringify(report.errors));
  const out: Record<string, Table> = {};
  for (const id of ["prices", "published_charges", "average_price", "building_blocks", "charge_volumes", ...SHARE_DEMANDS, "opex_forecast"]) {
    try {
      out[id] = e.result(id);
    } catch {
      /* not in this model */
    }
  }
  return out;
})();

const chart: ChartSpec = { id: "k1", title: "Revenue requirement", node: "building_blocks", measure: "Revenue requirement", x: "FY", series: null, filters: {}, drill: null, type: "stacked" };
const createdAt = "2026-12-13T09:00:00Z";

describe("making share files from the Data menu (covers UI-SHARE-001)", () => {
  it("offers the share items after Save and the Excel export, enabled once a model is loaded", () => {
    const items = dataMenuItems(true);
    const share = items.filter((i) => i.group === "share");
    expect(share.map((i) => i.label)).toEqual(["Share with an airline…", "Published prices file…", "Reviewer file (read-only)…", "Open a share file…"]);
    expect(items.indexOf(share[0]!)).toBe(items.findIndex((i) => i.action.kind === "excel") + 1);
    expect(share.every((i) => !i.disabled)).toBe(true);
  });

  it("ticks the base case, offers only free Key charts and names the file by airport, audience and date", () => {
    const { all, first } = shareVersions(results, demo.datasets.versions);
    expect(all.length).toBeGreaterThan(1);
    expect(first).toEqual(["Minimal capex"]);
    expect(shareableCharts([chart, { id: "v1", title: "A story view", kind: "view" }])).toEqual([chart]);
    expect(shareFileName("Ridgeway Alpine", "airline", createdAt)).toBe("Ridgeway Alpine airline 2026-12-13.aeroshare");
    expect(shareFileName("A/B: test", "published", createdAt)).toBe("AB test published 2026-12-13.aeroshare");
  });

  it("makes both files from a demo, and each opens back signed by the airport's key", async () => {
    const key = await generateSigningKey();
    for (const audience of ["airline", "published"] as const) {
      const { payload } = buildShare(results, { audience, airport: "Ridgeway Alpine", versions: ["Minimal capex"], engineVersion: "t", createdAt, charts: [chart] });
      const opened = await verifyShare(await signShare(payload, key.privateKey), key.keyId);
      expect(opened.payload).toEqual(payload);
      expect(opened.payload.charts.length).toBe(audience === "airline" ? 1 : 0);
    }
  });
});

describe("share preview (covers UI-SHARE-002)", () => {
  it("is drawn from the file alone and matches the file once signed and opened", async () => {
    const { payload } = buildShare(results, { audience: "airline", airport: "Ridgeway Alpine", versions: ["Minimal capex"], engineVersion: "t", createdAt, charts: [chart] });
    const preview = sharePreview(payload);
    expect(preview.tables.map((t) => t.name)).toEqual(payload.tables.map((t) => t.name));
    for (const t of preview.tables) {
      const src = payload.tables.find((x) => x.name === t.name)!;
      expect(t.columns).toEqual(src.columns.map((c) => c.name));
      expect(t.rows.length).toBe(src.rows.length);
    }
    expect(preview.tables.find((t) => t.name === "asset_roll")!.columns).not.toContain("Asset");
    const key = await generateSigningKey();
    const opened = await verifyShare(await signShare(payload, key.privateKey));
    expect(sharePreview(opened.payload)).toEqual(preview);
  });
});

describe("opening a share file (covers UI-SHARE-003)", () => {
  it("is offered with no model loaded and refuses a file signed with another key than the one given", async () => {
    expect(dataMenuItems(false).find((i) => i.action.kind === "openShare")!.disabled).toBeFalsy();
    const { payload } = buildShare(results, { audience: "published", airport: "Ridgeway Alpine", versions: ["Minimal capex"], engineVersion: "t", createdAt });
    const [a, b] = [await generateSigningKey(), await generateSigningKey()];
    const text = await signShare(payload, a.privateKey);
    await expect(verifyShare(text, b.keyId)).rejects.toThrow(/expected key/);
    expect((await verifyShare(text, a.keyId.toUpperCase())).keyId).toBe(a.keyId);
  });
});

describe("the airport's signing key (covers STO-SIGNKEY-001)", () => {
  it("is kept in the encrypted save file, outside the edit log, and survives edits and Undo", async () => {
    const key = (await generateSigningKey()).privateKey;
    const s0 = emptyState("Ridgeway Alpine");
    const s1 = applyEdit(s0, { kind: "setSetting", key: "firstFY", value: 2027 }, createdAt);
    const history = withSigningKey([s0, s1], key as NonNullable<AppState["signingKey"]>);
    // Undo drops the last state; the one before it still holds the same key.
    expect(history[0]!.signingKey).toEqual(key);
    const s2 = applyEdit(history[1]!, { kind: "setSetting", key: "lastFY", value: 2033 }, createdAt);
    expect(s2.signingKey).toEqual(key);
    expect(s2.log.some((l) => JSON.stringify(l).includes(String(key.d)))).toBe(false);
    const { state } = await openAppState(await saveAero(s2, "password1", "t", 1000), "password1", createdAt);
    expect(await keyId(state.signingKey!)).toBe(await keyId(key));
    const { payload } = buildShare(results, { audience: "published", airport: "Ridgeway Alpine", versions: ["Minimal capex"], engineVersion: "t", createdAt });
    expect(await signShare(payload, state.signingKey!)).not.toContain(String(key.d));
  });

  it("is absent from a model that never shared, which opens as before", async () => {
    const s = emptyState("Ridgeway Alpine");
    expect(AppState.parse(s).signingKey).toBeUndefined();
    const { state } = await openAppState(await saveAero(s, "password1", "t", 1000), "password1", createdAt);
    expect(state.signingKey).toBeUndefined();
  });
});

describe("reviewer file content (covers STO-REV-001)", () => {
  it("holds the model cut to the chosen versions and their parents, with no log, key or result tables", async () => {
    const state = bundledAppState("ridgeway");
    const keyed = { ...state, signingKey: (await generateSigningKey()).privateKey as NonNullable<AppState["signingKey"]> };
    const model = reviewerModel(keyed, demo.datasets.versions, ["Minimal capex"], [chart]);
    const versionsKept = new Set(model.sources.versions!.raw.slice(1).map((r) => r[0]));
    expect([...versionsKept].sort()).toEqual(["Actuals", "Minimal capex"]);
    for (const src of Object.values(model.sources)) {
      const col = src.marking.columns.findIndex((c) => c.name === "Version");
      if (col >= 0) for (const r of src.raw.slice(1)) expect(["", "Actuals", "Minimal capex"]).toContain(r[col]!.trim());
    }
    expect(model.log).toEqual([]);
    expect(model.signingKey).toBeUndefined();
    expect(model.charts).toEqual([chart]);
    const key = await generateSigningKey();
    const { payload } = buildShare(results, { audience: "reviewer", airport: "Ridgeway Alpine", versions: ["Minimal capex"], engineVersion: "t", createdAt, charts: [chart], model });
    expect(payload.tables).toEqual([]);
    const opened = await verifyShare(await signShare(payload, key.privateKey), key.keyId);
    expect(AppState.parse(opened.payload.model)).toEqual(model);
    expect(JSON.stringify(opened)).not.toContain(String(keyed.signingKey.d));
    expect(sharePreview(opened.payload).datasets).toEqual(Object.keys(model.sources).sort());
  });
});

describe("opening a reviewer file (covers UI-SHARE-004)", () => {
  it("recalculates to the same prices for the chosen version, and the Data menu stays read-only", () => {
    const model = reviewerModel(bundledAppState("ridgeway"), demo.datasets.versions, ["Minimal capex"], []);
    const { model: ms } = toModelState(model);
    const e = new Engine(modelNodes(ms.datasets));
    expect(Object.keys(e.run(ms).errors)).toEqual([]);
    const only = (t: Table) => t.rows.filter((r) => r.Version === "Minimal capex");
    expect(only(e.result("prices"))).toEqual(only(results.prices!));
    const items = dataMenuItems(true, true);
    expect(items.filter((i) => i.disabled).map((i) => i.label)).toEqual(["Save as .aero…", "Share with an airline…", "Published prices file…", "Reviewer file (read-only)…", "Input data", "Settings", "Audit"]);
    expect(items.find((i) => i.action.kind === "openShare")!.disabled).toBeFalsy();
  });
});
