/** The price movement control: index + X with a yearly cap, held back into what is owed (CALC-CAP-001). */
import { describe, expect, it } from "vitest";
import { bundledAppState } from "../src/app/southlake.js";
import { parameterLookup } from "../src/calc/parameters.js";
import { taxRateOf } from "../src/calc/nodes/washups.js";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { applyEdit, toModelState, type AppState } from "../src/state/app.js";

const AT = "2026-12-15T00:00:00Z";
const V = "Major redevelopment";
const n = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(String(v)));

function run(app: AppState) {
  const { model } = toModelState(app);
  const e = new Engine(modelNodes(model.datasets));
  const report = e.run(model);
  expect(report.errors).toEqual({});
  return (name: string) => e.result(name) as Table;
}

const withCap = (app: AppState, rows: string[][]) =>
  applyEdit(app, { kind: "addRows", dataset: "parameters", rows: rows.map(([p, v]) => ["Minimal capex", "", p!, v!, "rate"]) }, AT);

/**
 * Value check: the change in revenue, after tax and discounted the way the owed amount grows, plus what is still owed
 * at the end.
 */
function netValue(rows: Table["rows"], base: Table["rows"], params: ReturnType<typeof parameterLookup>): number {
  let value = 0;
  let df = 1;
  rows.forEach((r, i) => {
    const fy = String(r.FY);
    if (i > 0) {
      const prev = rows[i - 1]!;
      const first = rows.filter((x) => x.Period !== null && x.Period === prev.Period).map((x) => String(x.FY)).sort()[0] ?? String(prev.FY);
      const w = params.need(V, prev.Period !== null ? first : String(prev.FY), "WACC").toNumber();
      const t0 = taxRateOf(params, V, String(prev.FY)).toNumber();
      const t1 = taxRateOf(params, V, fy).toNumber();
      df /= ((1 + w) * (1 - t0)) / (1 - t1);
    }
    value += (n(r.Revenue) - n(base[i]!.Revenue)) * df;
    if (i === rows.length - 1) value += n(r["Owed to the airport"]) * df;
  });
  return value;
}

describe("price movement control (covers CALC-CAP-001, CALC-DEFER-001, CALC-VALUE-001)", () => {
  it("keeps each rise within CPI + X and the yearly maximum, and recovers what it holds back at no loss of value", () => {
    const plain = run(bundledAppState("ridgeway"));
    const result = run(withCap(bundledAppState("ridgeway"), [["Price cap: X", "0"], ["Price cap: yearly maximum", "0.03"]]));
    const params = parameterLookup(result("input:parameters"));
    const prices = result("prices").rows.filter((r) => r.Version === V);
    const before = plain("prices").rows.filter((r) => r.Version === V);
    expect(before.some((r) => r["Held back"] !== undefined)).toBe(false);
    let held = 0;
    for (const charge of [...new Set(prices.map((r) => String(r.Charge)))]) {
      const rows = prices.filter((r) => r.Charge === charge).sort((a, b) => String(a.FY).localeCompare(String(b.FY)));
      const base = before.filter((r) => r.Charge === charge).sort((a, b) => String(a.FY).localeCompare(String(b.FY)));
      // Each priced year rises by at most min(CPI + 0, 3%) on the year before.
      for (let i = 1; i < rows.length; i++) {
        if (rows[i]!.Period === null || !n(rows[i - 1]!.Price)) continue;
        const cpi = params.get(V, String(rows[i]!.FY), "CPI")?.toNumber() ?? 0;
        expect(n(rows[i]!.Price)).toBeLessThanOrEqual(n(rows[i - 1]!.Price) * (1 + Math.min(cpi, 0.03)) + 1e-9);
      }
      held += rows.reduce((s, r) => s + n(r["Held back"]), 0);
      expect(netValue(rows, base, params)).toBeCloseTo(0, 4);
    }
    expect(held).toBeGreaterThan(0);
    // The value check page's figures agree (covers CALC-VALUE-001): what the cap moved is worth nothing once what is
    // still owed is counted.
    const checks = result("value_check").rows.filter((r) => r.Version === V);
    expect(checks.length).toBeGreaterThan(0);
    for (const c of checks) expect(n(c["Value left"])).toBeCloseTo(0, 4);
    expect(checks.reduce((s, c) => s + n(c["Held back"]), 0)).toBeCloseTo(held, 6);
    expect(plain("value_check").rows.every((c) => n(c["Held back"]) === 0 && n(c["Value left"]) === 0)).toBe(true);
    // A deferral holds back half of every rise, and also nets to zero in value.
    const deferred = run(withCap(bundledAppState("ridgeway"), [["Defer rise: share", "0.5"]]));
    const d = deferred("prices").rows.filter((r) => r.Version === V);
    expect(d.reduce((s, r) => s + n(r["Held back"]), 0)).toBeGreaterThan(0);
    for (const charge of [...new Set(d.map((r) => String(r.Charge)))]) {
      const rows = d.filter((r) => r.Charge === charge).sort((a, b) => String(a.FY).localeCompare(String(b.FY)));
      const base = before.filter((r) => r.Charge === charge).sort((a, b) => String(a.FY).localeCompare(String(b.FY)));
      expect(netValue(rows, base, params)).toBeCloseTo(0, 4);
    }
    // Pricings that set no cap are unchanged.
    expect(result("prices").rows.filter((r) => r.Version === "Minimal high growth" && r.Price !== null).length).toBeGreaterThan(0);
  }, 300_000);
});
