/** What each airline pays (#38): the node on Southlake and both demonstration airports, a locked year, and the view's data. */
import { describe, expect, it } from "vitest";
import DecimalBase from "decimal.js";
import { Decimal } from "../src/calc/decimal.js";
import { AIRLINE_CHARGES } from "../src/calc/nodes/airlineCharges.js";
import { PAST_PRICES, PRICES } from "../src/calc/nodes/prices.js";
import { modelNodes } from "../src/calc/registry.js";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { aggregate } from "../src/graphing/aggregate.js";
import { airlineChanges, airlinePaidSpec, airlinePeriods, airlineYears } from "../src/graphing/airlines.js";
import { airportState } from "./airports.js";
import { southlakeState } from "./southlake.js";

const run = (state: ModelState) => {
  const e = new Engine(modelNodes(state.datasets));
  const report = e.run(state);
  if (Object.keys(report.errors).length) throw new Error(JSON.stringify(report.errors));
  return (n: string): Table => e.result(n);
};
const models = { southlake: run(southlakeState()), ridgeway: run(airportState("ridgeway")), portcalder: run(airportState("portcalder")) };
const d = (v: unknown) => new Decimal(v === null || v === undefined ? "0" : String(v));
/** Wide sums, as the view adds (exact for the model's decimals). */
const W = DecimalBase.clone({ precision: 80 });
const w = (v: unknown) => new W(v === null || v === undefined ? "0" : String(v));
const key = (r: Table["rows"][number]) => `${r.Version}|${r.FY}|${r.Charge}`;

describe("airline_charges", () => {
  for (const [name, result] of Object.entries(models)) {
    it(`${name}: each airline pays price x its own volume, and the airlines add to each charge's revenue and volume (covers CALC-AIR-001)`, () => {
      const paid = result(AIRLINE_CHARGES);
      const prices = result(PRICES).rows;
      expect(paid.columns.map((c) => c.name)).toEqual(["Version", "Period", "FY", "Airline", "Charge", "Basis", "Price", "Volume", "Paid"]);
      expect(new Set(paid.rows.map((r) => r.Airline)).size).toBeGreaterThan(1);
      const byCharge = new Map<string, { paid: Decimal; volume: Decimal }>();
      for (const r of paid.rows) {
        expect(d(r.Volume).isZero()).toBe(false);
        expect(d(r.Paid).eq(d(r.Price).times(d(r.Volume)).dividedBy(1000))).toBe(true);
        const s = byCharge.get(key(r)) ?? { paid: new Decimal(0), volume: new Decimal(0) };
        byCharge.set(key(r), { paid: s.paid.plus(d(r.Paid)), volume: s.volume.plus(d(r.Volume)) });
      }
      for (const p of prices) {
        const s = byCharge.get(key(p));
        if (d(p.Volume).isZero()) continue;
        expect(s, key(p)).toBeDefined();
        expect(s!.volume.eq(d(p.Volume))).toBe(true);
        expect(s!.paid.minus(d(p.Revenue)).abs().lte("1e-20")).toBe(true);
      }
    });
  }

  it("in a locked year each airline pays its share of the known revenue by volume (covers CALC-AIR-001)", () => {
    const state = southlakeState();
    const versions = state.datasets.versions!;
    versions.rows.push({ ...versions.rows.find((r) => r.Version === "Tilt -2%")!, Version: "Locked", Parent: "Base" });
    const first = models.southlake(PRICES).rows.find((r) => r.Version === "Base" && r.Basis === "Passengers")!;
    const fyStart = `${Number(String(first.FY).slice(2)) - 1}-07-01`;
    state.datasets[PAST_PRICES] = {
      name: PAST_PRICES,
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "Date", role: "date", type: "date" },
        { name: "Charge", role: "dimension", type: "string" },
        { name: "Price", role: "fact", type: "decimal", unit: "$ per unit of basis" },
        { name: "Revenue", role: "fact", type: "decimal", unit: "$000" },
      ],
      rows: [{ Version: "Locked", Date: fyStart, Charge: first.Charge ?? null, Price: "10", Revenue: "1234.5" }],
    };
    const result = run(state);
    const lock = result(PRICES).rows.find((r) => r.Version === "Locked" && r.FY === first.FY && r.Charge === first.Charge)!;
    expect(lock.Locked).toBe("Yes");
    const rows = result(AIRLINE_CHARGES).rows.filter((r) => key(r) === key(lock));
    expect(rows.length).toBeGreaterThan(1);
    for (const r of rows) expect(d(r.Paid).eq(d("1234.5").times(d(r.Volume)).dividedBy(d(lock.Volume)))).toBe(true);
    expect(rows.reduce((t, r) => t.plus(d(r.Paid)), new Decimal(0)).minus("1234.5").abs().lte("1e-20")).toBe(true);
  });

  it("is left out when traffic has no Airline column (covers CALC-AIR-001)", () => {
    const state = southlakeState();
    const t = state.datasets.traffic!;
    state.datasets.traffic = { ...t, columns: t.columns.filter((c) => c.name !== "Airline"), rows: t.rows.map(({ Airline: _a, ...r }) => r) };
    expect(modelNodes(state.datasets).some((n) => n.id === AIRLINE_CHARGES)).toBe(false);
  });
});

describe("what each airline pays view", () => {
  const table = models.southlake(AIRLINE_CHARGES);
  const versions = [...new Set(table.rows.map((r) => String(r.Version)))];
  const version = versions.includes("Board") ? "Board" : versions[0]!;
  const baseline = versions.find((v) => v !== version)!;
  const period = String(table.rows.find((r) => r.Version === version && r.Period)!.Period);

  it("charts each airline's paid by version for a period's years or one year (covers GRA-AIR-001)", () => {
    const years = airlineYears(table, version, period);
    expect(years.length).toBeGreaterThan(1);
    expect(years.every((y) => table.rows.some((r) => r.Version === version && r.Period === period && r.FY === y))).toBe(true);
    expect(airlineYears(table, version, years[0]!)).toEqual([years[0]]);
    const data = aggregate(table, airlinePaidSpec({ version, baseline }, years));
    expect(new Set(data.categories)).toEqual(new Set(table.rows.filter((r) => r.Version === version || r.Version === baseline).filter((r) => years.includes(String(r.FY))).map((r) => String(r.Airline))));
    expect(data.series.length).toBe(2);
    expect(new Set(data.series.map((s) => s.name))).toEqual(new Set([version, baseline]));
  });

  it("lists each airline's change, largest payer first, with an exact total (covers GRA-AIR-002)", () => {
    const years = airlineYears(table, version, period);
    const { airlines, total } = airlineChanges(table, { version, baseline }, years);
    const sumOf = (v: string, a?: string) => table.rows.filter((r) => r.Version === v && years.includes(String(r.FY)) && (!a || r.Airline === a)).reduce((t, r) => t.plus(w(r.Paid)), new W(0));
    for (const a of airlines) {
      expect(w(a.paid).eq(sumOf(version, a.airline))).toBe(true);
      expect(w(a.before).eq(sumOf(baseline, a.airline))).toBe(true);
      expect(w(a.change).eq(w(a.paid).minus(w(a.before)))).toBe(true);
      if (w(a.before).isZero()) expect(a.changePct).toBeNull();
      else expect(w(a.changePct).eq(w(a.change).dividedBy(w(a.before)))).toBe(true);
    }
    for (let i = 1; i < airlines.length; i++) expect(w(airlines[i - 1]!.paid).gte(w(airlines[i]!.paid))).toBe(true);
    expect(w(total.paid).eq(sumOf(version))).toBe(true);
    expect(w(total.before).eq(sumOf(baseline))).toBe(true);
    const alone = airlineChanges(table, { version, baseline: null }, years);
    expect(alone.airlines.every((a) => a.before === null && a.change === null && a.changePct === null)).toBe(true);
  });
});

describe("what each airline pays by pricing period", () => {
  it("adds each airline's payments by period, largest payer first, with an exact total and the change from another version (covers GRA-AIR-003)", () => {
    const table = models.ridgeway(AIRLINE_CHARGES);
    const versions = [...new Set(table.rows.map((r) => String(r.Version)))];
    const [v, b] = [versions[0]!, versions[1]!];
    const t = airlinePeriods(table, v);
    expect(t.periods).toEqual([...new Set(table.rows.filter((r) => r.Version === v && r.Period).map((r) => String(r.Period)))].sort());
    for (const line of t.airlines) {
      t.periods.forEach((p, i) => {
        const want = table.rows.filter((r) => r.Version === v && r.Period === p && r.Airline === line.airline).reduce((s, r) => s.plus(w(r.Paid)), new W(0));
        expect(line.values[i] === null ? new W(0) : new W(line.values[i]!)).toEqual(want);
      });
      expect(new W(line.total).eq(line.values.reduce((s, x) => s.plus(w(x)), new W(0)))).toBe(true);
    }
    const totals = t.airlines.map((l) => new W(l.total));
    for (let i = 1; i < totals.length; i++) expect(totals[i - 1]!.gte(totals[i]!)).toBe(true);
    expect(new W(t.total.total).eq(totals.reduce((s, x) => s.plus(x), new W(0)))).toBe(true);
    expect(t.airlines.some((l) => l.changePct !== undefined)).toBe(false);
    // With a compared-with version: the chosen less the compared-with, and the change as a share of what was paid.
    const was = airlinePeriods(table, b);
    const diff = airlinePeriods(table, v, b);
    for (const line of diff.airlines) {
      const now = t.airlines.find((l) => l.airline === line.airline);
      const before = was.airlines.find((l) => l.airline === line.airline);
      diff.periods.forEach((p, i) => {
        const a = w(now?.values[t.periods.indexOf(p)]);
        const c = w(before?.values[was.periods.indexOf(p)]);
        expect(w(line.values[i]).eq(a.minus(c))).toBe(true);
      });
      if (before && !new W(before.total).isZero()) expect(new W(line.changePct!).eq(new W(line.total).dividedBy(before.total))).toBe(true);
    }
    expect(new W(diff.total.total).eq(new W(t.total.total).minus(was.total.total))).toBe(true);
    // Years outside a pricing period are left out.
    const outside = { ...table, rows: [...table.rows, { ...table.rows[0]!, Period: null, Paid: "999" }] };
    expect(airlinePeriods(outside, String(table.rows[0]!.Version)).total.total).toBe(airlinePeriods(table, String(table.rows[0]!.Version)).total.total);
  });
});
