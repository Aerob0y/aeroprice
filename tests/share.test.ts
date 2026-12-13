/** Audience share files: what each audience's file holds, and signing. Southlake Regional only. */
import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import type { ChartSpec, KeyChart, SavedView } from "../src/contracts/chart.js";
import type { Table } from "../src/contracts/table.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { audienceTables, buildShare, generateSigningKey, signShare, verifyShare } from "../src/storage/share.js";
import { southlakeState } from "./southlake.js";

const results: Record<string, Table> = (() => {
  const state = southlakeState();
  const e = new Engine(modelNodes(state.datasets));
  const report = e.run(state);
  if (Object.keys(report.errors).length) throw new Error(JSON.stringify(report.errors));
  const out: Record<string, Table> = {};
  for (const id of ["prices", "published_charges", "average_price", "building_blocks", "charge_volumes", "asset_roll", "opex_forecast", "airline_charges"]) {
    try {
      out[id] = e.result(id);
    } catch {
      /* node not in this model */
    }
  }
  return out;
})();

const chart = (over: Partial<ChartSpec>): ChartSpec => ({
  id: "c1",
  title: "Revenue requirement",
  node: "building_blocks",
  measure: "Revenue requirement",
  x: "FY",
  series: null,
  filters: {},
  drill: null,
  type: "stacked",
  ...over,
});

const base = { airport: "Southlake Regional", versions: ["Board"], engineVersion: "test", createdAt: "2026-12-11T00:00:00Z" };
const table = (tables: Table[], name: string) => tables.find((t) => t.name === name)!;
const sum = (rows: Record<string, unknown>[], col: string) => rows.reduce((t, r) => (r[col] === null ? t : t.plus(String(r[col]))), new Decimal(0));

describe("audience share files", () => {
  it("airline view holds only its listed tables and columns, the chosen versions, assets by class and opex by pool (covers STO-005)", () => {
    const charts = [chart({}), chart({ id: "c2", title: "By asset", node: "asset_roll", measure: "Closing", series: "Asset" }), chart({ id: "c3", title: "Vs Base", baseline: "Base" })];
    const { payload, leftOut } = buildShare(results, { ...base, audience: "airline", charts });
    const allowed = new Map(audienceTables("airline").map((v) => [v.table, v]));
    expect(payload.tables.map((t) => t.name).sort()).toEqual(Object.keys(results).filter((n) => allowed.has(n)).sort());
    expect(payload.tables.some((t) => t.name === "asset_roll")).toBe(true);
    // Field audit: every column is on the audience's list (or a fact of a table that keeps all facts).
    for (const t of payload.tables) {
      const v = allowed.get(t.name)!;
      for (const c of t.columns) expect(v.keep.includes(c.name) || (v.allFacts && c.role === "fact"), `${t.name}.${c.name}`).toBe(true);
      for (const r of t.rows) {
        expect(Object.keys(r).sort()).toEqual(t.columns.map((c) => c.name).sort());
        if ("Version" in r) expect(r.Version).toBe("Board");
      }
    }
    const text = JSON.stringify(payload);
    for (const hidden of ['"Asset"', '"Source"', '"Cost centre"', '"Department"', '"Discount factor"', '"Interest"']) expect(text).not.toContain(hidden);
    // Assets add up by class: the class totals equal the full model's Board totals.
    const roll = table(payload.tables, "asset_roll");
    const full = results.asset_roll!.rows.filter((r) => r.Version === "Board");
    expect(roll.rows.length).toBeLessThan(full.length);
    expect(sum(roll.rows, "Closing").toString()).toBe(sum(full, "Closing").toString());
    const keys = roll.rows.map((r) => `${r.FY}|${r["Class group"]}|${r["Asset class"]}`);
    expect(new Set(keys).size).toBe(keys.length);
    const opex = table(payload.tables, "opex_forecast");
    expect(opex.columns.filter((c) => c.role !== "fact").map((c) => c.name)).toEqual(opex.columns.filter((c) => ["Version", "FY", "Date", "Pool"].includes(c.name)).map((c) => c.name));
    expect(opex.columns.map((c) => c.name)).toContain("Pool");
    expect(opex.hierarchies).toBeUndefined();
    const fullOpex = results.opex_forecast!.rows.filter((r) => r.Version === "Board");
    expect(opex.rows.length).toBeLessThan(fullOpex.length);
    expect(sum(opex.rows, "Amount").toString()).toBe(sum(fullOpex, "Amount").toString());
    // Prices are copied exactly.
    const prices = table(payload.tables, "prices");
    const fullPrices = results.prices!.rows.filter((r) => r.Version === "Board");
    expect(prices.rows.map((r) => r.Price)).toEqual(fullPrices.map((r) => r.Price));
    // Charts: only those the file can draw.
    expect(payload.charts.map((c) => c.id)).toEqual(["c1"]);
    expect(leftOut).toEqual(["By asset", "Vs Base"]);
    // Asset lines only when chosen.
    const withLines = buildShare(results, { ...base, audience: "airline", assetLines: true }).payload;
    expect(table(withLines.tables, "asset_roll").columns.map((c) => c.name)).toContain("Asset");
    expect(() => buildShare(results, { ...base, versions: [], audience: "airline" })).toThrow(/at least one version/);
  });

  it("an airline's file holds only that airline's lines of what each airline pays; without an airline, none (covers STO-008)", () => {
    const all = results.airline_charges!.rows.filter((r) => r.Version === "Board");
    const airlines = [...new Set(all.map((r) => String(r.Airline)))].sort();
    expect(airlines.length).toBeGreaterThan(1);
    const own = airlines[0]!;
    const { payload } = buildShare(results, { ...base, audience: "airline", airline: own });
    const paid = table(payload.tables, "airline_charges");
    expect(paid.columns.map((c) => c.name)).toEqual(["Version", "Period", "FY", "Airline", "Charge", "Basis", "Price", "Volume", "Paid"]);
    expect(paid.rows.length).toBeGreaterThan(0);
    expect(paid.rows.every((r) => r.Airline === own && r.Version === "Board")).toBe(true);
    const text = JSON.stringify(payload);
    for (const other of airlines.slice(1)) expect(text).not.toContain(`"${other}"`);
    expect(sum(paid.rows, "Paid").toString()).toBe(sum(all.filter((r) => r.Airline === own), "Paid").toString());
    const none = buildShare(results, { ...base, audience: "airline" }).payload;
    expect(none.tables.some((t) => t.name === "airline_charges")).toBe(false);
    const published = buildShare(results, { ...base, audience: "published", airline: own }).payload;
    expect(published.tables.some((t) => t.name === "airline_charges")).toBe(false);
  });

  it("carries Key charts in page order with notes and the headings that still hold a chart, never ready-made views (covers STO-005)", () => {
    const view: SavedView = { kind: "view", id: "v1", title: "Capex by group", topic: "capex", step: { kind: "view", name: "capexByGroup" }, version: "Board", baseline: null };
    const charts: KeyChart[] = [
      { kind: "section", id: "s1", title: "Prices", layout: "2x1" },
      chart({ note: "Prices rise in FY2028" }),
      view,
      { kind: "section", id: "s2", title: "Assets", layout: "1x1" },
      chart({ id: "c2", title: "By asset", node: "asset_roll", measure: "Closing", series: "Asset" }),
    ];
    const { payload, leftOut } = buildShare(results, { ...base, audience: "airline", charts });
    expect(payload.charts.map((c) => c.id)).toEqual(["s1", "c1"]);
    expect(payload.charts[1]!.note).toBe("Prices rise in FY2028");
    expect(leftOut).toEqual(["Capex by group", "By asset"]);
  });

  it("published view holds only schedules and headline prices, and no charts (covers STO-006)", () => {
    const { payload, leftOut } = buildShare(results, { ...base, audience: "published", charts: [chart({})] });
    expect(payload.tables.map((t) => t.name).every((n) => ["published_charges", "prices", "average_price"].includes(n))).toBe(true);
    expect(table(payload.tables, "prices").columns.map((c) => c.name)).toEqual(["Version", "Period", "FY", "Charge", "Basis", "Price"]);
    expect(table(payload.tables, "average_price").columns.map((c) => c.name)).toEqual(["Version", "FY", "Period", "Average price"]);
    const text = JSON.stringify(payload);
    for (const hidden of ["Revenue requirement", "building_blocks", "asset_roll", "opex_forecast", "\"name\":\"Volume\"", "\"name\":\"Passengers\""]) expect(text).not.toContain(hidden);
    expect(payload.charts).toEqual([]);
    expect(leftOut).toEqual(["Revenue requirement"]);
  });

  it("signs with the airport's key; a changed file, a wrong key id or another key is refused (covers STO-007)", async () => {
    const key = await generateSigningKey();
    expect(key.keyId).toMatch(/^[0-9a-f]{64}$/);
    const { payload } = buildShare(results, { ...base, audience: "published" });
    const text = await signShare(payload, key.privateKey);
    expect(text).not.toContain(`"d"`); // no private key in the file
    const opened = await verifyShare(text, key.keyId);
    expect(opened.payload).toEqual(payload);
    expect(opened.keyId).toBe(key.keyId);

    const file = JSON.parse(text);
    const changed = { ...file, content: file.content.replace(/"Price":"([0-9])/, '"Price":"9$1') };
    expect(changed.content).not.toBe(file.content);
    await expect(verifyShare(JSON.stringify(changed))).rejects.toThrow(/signature does not check/);

    const other = await generateSigningKey();
    await expect(verifyShare(text, other.keyId)).rejects.toThrow(/expected key/);
    const swapped = { ...file, signature: { ...file.signature, publicKey: other.publicKey, keyId: other.keyId } };
    await expect(verifyShare(JSON.stringify(swapped))).rejects.toThrow(/signature does not check/);
    const badId = { ...file, signature: { ...file.signature, keyId: other.keyId } };
    await expect(verifyShare(JSON.stringify(badId))).rejects.toThrow(/key id does not match/);
    const relabelled = { ...file, audience: "airline" };
    await expect(verifyShare(JSON.stringify(relabelled))).rejects.toThrow(/audience/);
    await expect(verifyShare("not json")).rejects.toThrow(/not a share file/);
  });
});
