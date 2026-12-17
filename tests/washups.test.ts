/** Wash-ups from the washups input file, side by side, and their payments (spec CALC-WASHUPS). */
import { describe, expect, it } from "vitest";
import { Decimal } from "../src/calc/decimal.js";
import { applyPricings } from "../src/calc/pricings.js";
import { MODEL_PRICES } from "../src/calc/nodes/prices.js";
import { inputNodeId } from "../src/calc/nodes/inputs.js";
import { projectMovesWith } from "../src/calc/nodes/washup.js";
import { WASHUP_PAYMENTS, WASHUPS_NODE } from "../src/calc/nodes/washups.js";
import { modelNodes } from "../src/calc/registry.js";
import { LEGACY_WASHUP_SETTINGS, legacyWashupRows, washupRules } from "../src/calc/washups.js";
import { bundledAppState } from "../src/app/southlake.js";
import { toModelState, upgradeState, upgradeWashups } from "../src/state/app.js";
import { FORMAT_VERSION } from "../src/storage/aero.js";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { airportState } from "./airports.js";
import { southlakeState } from "./southlake.js";

const d = (v: unknown) => new Decimal(String(v));
const ZERO = new Decimal(0);
const close = (a: Decimal, b: Decimal | string | number, tol = "1e-9") => a.minus(b).abs().lte(tol);
const COLUMNS = ["Wash-up", "Applies to", "Input", "Charges", "Capex groups", "Leave out", "Compare by", "Test", "Trigger", "Minimum move", "Smallest", "Washed up", "Share", "Share when below", "Direction", "De minimis", "Cap", "Paid", "Rate"];
const JET = "Domestic jet passenger";
const STAGE2 = "1.1.02 Terminal expansion stage 2";

/** A washups table from rows of column name to text. */
function washups(rows: Record<string, string>[]): Table {
  return { name: "washups", columns: COLUMNS.map((name) => ({ name, role: name === "Wash-up" ? "dimension" : "attribute", type: "string" })), rows: rows.map((r) => Object.fromEntries(COLUMNS.map((c) => [c, r[c] ?? null]))) };
}

function run(rows: Record<string, string>[] | null, settings: Record<string, string> = {}) {
  const state: ModelState = southlakeState();
  state.settings = { ...state.settings, ...settings };
  // Southlake's own washups file (its earlier settings, CALC-WASHUPS-007) is replaced by the rows under test.
  delete state.datasets.washups;
  if (rows) state.datasets.washups = washups(rows);
  const engine = new Engine(modelNodes(state.datasets));
  const report = engine.run(state);
  const get = (id: string) => (engine.has(id) ? engine.result(id).rows : []);
  return { report, engine, rows: get(WASHUPS_NODE), payments: get(WASHUP_PAYMENTS), prices: get(MODEL_PRICES) };
}

const of = (rows: Table["rows"], name: string, version: string) => rows.filter((r) => r["Wash-up"] === name && r.Version === version);
const sum = (rows: Table["rows"], col: string) => rows.reduce((s, r) => s.plus(d(r[col])), ZERO);

const plain = run(null);
const pax = run([
  { "Wash-up": "Pax full", Input: "Passengers" },
  { "Wash-up": "Pax period 5% beyond", Input: "Passengers", Test: "Period total", Trigger: "5%", "Washed up": "Beyond trigger" },
  { "Wash-up": "Pax half", Input: "Passengers", Share: "50%", "Applies to": "High pax" },
  { "Wash-up": "Jet refunds only", Input: "Volumes", Charges: JET, Direction: "Refunds only" },
  { "Wash-up": "Jet recoveries only", Input: "Volumes", Charges: JET, Direction: "Recoveries only" },
  { "Wash-up": "Pax at 3%", Input: "Passengers", Rate: "3%", Paid: "Over next period" },
  { "Wash-up": "Pax each year", Input: "Passengers", Paid: "Each year" },
]);

describe("the washups file (covers CALC-WASHUPS-001)", () => {
  it("adds the washups and payments nodes only with the file, and moves no other result", () => {
    expect(plain.engine.has(WASHUPS_NODE)).toBe(false);
    expect(plain.engine.has(WASHUP_PAYMENTS)).toBe(false);
    expect(pax.report.errors).toEqual({});
    expect(pax.prices).toEqual(plain.prices);
    expect(pax.rows.length).toBeGreaterThan(0);
  });

  it("runs each row for the priced versions it applies to, each against its comparison base", () => {
    const pairs = (name: string) => [...new Set(pax.rows.filter((r) => r["Wash-up"] === name).map((r) => `${String(r.Version)} vs ${String(r["Base version"])}`))].sort();
    expect(pairs("Pax full")).toEqual(["Board vs Base", "High pax vs Base", "Tilt -2% vs Base", "Washup vs Board"]);
    expect(pairs("Pax half")).toEqual(["High pax vs Base"]);
  });

  it("refuses a value a column does not take, naming the row", () => {
    expect(() => washupRules(washups([{ "Wash-up": "A", Input: "Cargo" }]))).toThrow(/washups row 2: Input Cargo/);
    expect(() => washupRules(washups([{ "Wash-up": "A", Input: "Volumes", Paid: "Later" }]))).toThrow(/row 2: Paid Later/);
    expect(() => washupRules(washups([{ "Wash-up": "A", Input: "Volumes" }, { "Wash-up": "a", Input: "Volumes" }]))).toThrow(/row 3: there is already/);
    expect(() => washupRules(washups([{ "Wash-up": "A", Input: "Volumes", Share: "150%" }]))).toThrow(/Share/);
    expect(Object.keys(run([{ "Wash-up": "A", Input: "Volumes", Trigger: "lots" }]).report.errors)).toContain(WASHUPS_NODE);
  });

  it("runs Ridgeway's four wash-ups with no errors", () => {
    const raw = airportState("ridgeway");
    const state = applyPricings(raw);
    const engine = new Engine(modelNodes(state.datasets));
    expect(engine.run(state).errors).toEqual({});
    const rows = engine.result(WASHUPS_NODE).rows;
    expect([...new Set(rows.map((r) => r["Wash-up"]))]).toEqual(["Passengers beyond 5%", "Airfield volumes shared", "Capex delivery refund", "Capex envelope by group"]);
    // Minimal capex costs its development projects more than the last plan did: the envelope recovers, the refund-only wash-up does not.
    expect(sum(of(rows, "Capex envelope by group", "Minimal capex"), "Carried to next period").isNegative()).toBe(true);
    expect(sum(of(rows, "Capex delivery refund", "Minimal capex"), "Carried to next period").isZero()).toBe(true);
    // every year that moved hits the $1m cap (Ridgeway's turboprop passengers do not move)
    const moved = of(rows, "Airfield volumes shared", "Minimal high growth").filter((r) => Number(r.Difference) !== 0);
    expect(moved.length).toBeGreaterThan(0);
    expect(moved.every((r) => r.Limit === "Capped")).toBe(true);
    expect(engine.result(WASHUP_PAYMENTS).rows.length).toBeGreaterThan(0);
  });
});

describe("volume wash-ups (covers CALC-WASHUPS-002, CALC-WASHUPS-003)", () => {
  it("covers only the charges named, by charge, end point or basis (Passengers: the passenger charges)", () => {
    const charges = new Set(of(pax.rows, "Pax full", "High pax").map((r) => r.Charge));
    const passengerCharges = new Set(pax.prices.filter((r) => r.Basis === "Passengers").map((r) => r.Charge));
    expect(charges).toEqual(passengerCharges);
    expect(new Set(of(pax.rows, "Jet refunds only", "High pax").map((r) => r.Charge))).toEqual(new Set([JET]));
  });

  it("washes up price x (outturn - priced volume) each year, carried to the next period", () => {
    const rows = of(pax.rows, "Pax full", "High pax").filter((r) => r.Charge === JET);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      const price = pax.prices.find((p) => p.Version === "Base" && p.FY === r.FY && p.Charge === JET)!;
      expect(close(d(r.Difference), d(price.Price).times(d(r.Outturn).minus(d(r.Priced))).dividedBy(1000))).toBe(true);
      expect(close(d(r["Carried to next period"]), d(r["Washed up"]).times(d(r["Carry factor"])))).toBe(true);
    }
  });

  it("tests the period total and washes up only the part beyond the band", () => {
    const rows = of(pax.rows, "Pax period 5% beyond", "High pax").filter((r) => r.Charge === JET);
    const p = sum(rows, "Priced");
    const a = sum(rows, "Outturn");
    const band = p.times("0.05");
    expect(a.minus(p).gt(band)).toBe(true);
    const f = a.minus(p).minus(band).dividedBy(a.minus(p));
    for (const r of rows) {
      const price = pax.prices.find((x) => x.Version === "Base" && x.FY === r.FY && x.Charge === JET)!;
      expect(r.Triggered).toBe("Yes");
      expect(close(d(r.Difference), d(price.Price).times(d(r.Outturn).minus(d(r.Priced))).times(f).dividedBy(1000))).toBe(true);
    }
    // Over the period the washed volume is the difference less the band.
    const washedVolume = rows.reduce((s, r) => s.plus(d(r.Outturn).minus(d(r.Priced)).times(f)), ZERO);
    expect(close(washedVolume, a.minus(p).minus(band), "1e-6")).toBe(true);
  });
});

describe("capex wash-ups (covers CALC-WASHUPS-004)", () => {
  const capex = run([
    { "Wash-up": "Timing", Input: "Capex timing", Smallest: "1000" },
    { "Wash-up": "Amount 10%", Input: "Capex amount", Trigger: "10%", Smallest: "1000" },
    { "Wash-up": "Amount 15%", Input: "Capex amount", Trigger: "15%", Smallest: "1000" },
    { "Wash-up": "Terminal only", Input: "Capex amount", "Capex groups": "Runway" },
  ]);

  it("washes up a moved project in the base's own chain, as the earlier settings' wash-up did", () => {
    expect(capex.report.errors).toEqual({});
    const rows = of(capex.rows, "Timing", "Washup");
    expect(new Set(rows.map((r) => r.Project))).toEqual(new Set([STAGE2]));
    // The amount the retired settings-driven wash-up gave for this project (a year late: a refund).
    expect(close(sum(rows, "Carried to next period"), "2867.635688328153292389420895221964")).toBe(true);
  });

  it("tests a cost change against the trigger and leaves out projects outside Capex groups", () => {
    // Board puts terminal stage 2 up 11.5%.
    expect(sum(of(capex.rows, "Amount 10%", "Board"), "Carried to next period").isNegative()).toBe(true);
    expect(of(capex.rows, "Amount 15%", "Board")).toEqual([]);
    expect(of(capex.rows, "Terminal only", "Board")).toEqual([]);
  });

  it("compares by envelope: each project scaled by its envelope's outturn over priced total", () => {
    // The capex input node, with every version's rows resolved through inheritance.
    const table = capex.engine.result(inputNodeId("capex"));
    const terms = { threshold: ZERO, minimum: 1, excluded: new Set<string>(), included: null, basis: "Amount" as const, trigger: { kind: "absolute" as const, value: ZERO }, envelope: "Group" };
    const moves = projectMovesWith(table, "Base", "Board", 6, terms);
    const group = String(table.rows.find((r) => r.Project === STAGE2)!.Group);
    const total = (v: string) => table.rows.filter((r) => r.Version === v && r.Group === group).reduce((s, r) => s.plus(d(r.Amount)), ZERO);
    const ratio = total("Board").dividedBy(total("Base"));
    const inGroup = moves.filter((m) => m.status === "Washed up");
    expect(inGroup.length).toBeGreaterThan(0);
    for (const m of inGroup) expect(close(m.scale!, ratio)).toBe(true);
    expect(() => projectMovesWith(table, "Base", "Board", 6, { ...terms, envelope: "Colour" })).toThrow(/no column Colour/);
  });
});

describe("share, direction, rate and limits (covers CALC-WASHUPS-005)", () => {
  const limits = run([
    { "Wash-up": "Full", Input: "Passengers" },
    { "Wash-up": "Tiny cap", Input: "Passengers", Cap: "100" },
    { "Wash-up": "Big de minimis", Input: "Passengers", "De minimis": "100000000" },
  ]);

  it("takes the share of each difference", () => {
    const full = of(pax.rows, "Pax full", "High pax");
    const half = of(pax.rows, "Pax half", "High pax");
    for (const [i, r] of half.entries()) expect(close(d(r["Washed up"]), d(full[i]!["Washed up"]).times("0.5"))).toBe(true);
  });

  it("keeps only refunds or only recoveries", () => {
    // High pax carries more jet passengers than Base: refunds.
    expect(sum(of(pax.rows, "Jet refunds only", "High pax"), "Washed up").isPositive()).toBe(true);
    expect(sum(of(pax.rows, "Jet recoveries only", "High pax"), "Washed up").isZero()).toBe(true);
  });

  it("carries at the row's Rate instead of the WACC", () => {
    for (const r of of(pax.rows, "Pax at 3%", "High pax")) expect(r.Rate).toBe("0.03");
    const period = of(pax.rows, "Pax at 3%", "High pax").filter((r) => r.Period === "PSE4");
    const years = [...new Set(period.map((r) => String(r.FY)))].sort();
    for (const r of period) {
      const later = years.length - 1 - years.indexOf(String(r.FY));
      expect(close(d(r["Carry factor"]), d("1.03").pow("0.5").times(d("1.03").pow(later)))).toBe(true);
    }
  });

  it("scales a period down to the cap and washes up nothing under the de minimis", () => {
    const capped = of(limits.rows, "Tiny cap", "High pax");
    for (const period of new Set(capped.map((r) => r.Period))) {
      const rows = capped.filter((r) => r.Period === period);
      expect(rows.every((r) => r.Limit === "Capped")).toBe(true);
      expect(close(sum(rows, "Carried to next period"), 100)).toBe(true);
    }
    const none = of(limits.rows, "Big de minimis", "High pax");
    expect(none.every((r) => r.Limit === "Below de minimis" && d(r["Carried to next period"]).isZero())).toBe(true);
  });
});

describe("payments and the price change (covers CALC-WASHUPS-006)", () => {
  const pay = (name: string) => pax.payments.filter((r) => r["Wash-up"] === name && r.Version === "High pax");

  it("pays the carried total at the start of the next period", () => {
    const rows = pay("Pax full");
    const carried = of(pax.rows, "Pax full", "High pax");
    for (const period of new Set(carried.map((r) => String(r.Period)))) {
      const due = String(carried.find((r) => r.Period === period)!["Due from"]);
      const paid = rows.filter((r) => r.Period === period);
      expect(new Set(paid.map((r) => r.FY))).toEqual(new Set([due]));
      expect(close(sum(paid, "Payment"), sum(carried.filter((r) => r.Period === period), "Carried to next period"))).toBe(true);
    }
  });

  it("spreads over the next period with the same value at its start", () => {
    const carried = of(pax.rows, "Pax at 3%", "High pax").filter((r) => r.Period === "PSE4");
    const due = Number(String(carried[0]!["Due from"]).slice(2));
    const paid = pay("Pax at 3%").filter((r) => r.Period === "PSE4" && r.Charge === JET);
    expect(paid.length).toBeGreaterThan(1);
    const pv = paid.reduce((s, r) => s.plus(d(r.Payment).dividedBy(d("1.03").pow(Number(String(r.FY).slice(2)) - due + 0.5))), ZERO);
    expect(close(pv, sum(carried.filter((r) => r.Charge === JET), "Carried to next period"))).toBe(true);
  });

  it("pays each year's amount the year after, and gives the price change over that year's volume", () => {
    const washed = of(pax.rows, "Pax each year", "High pax").filter((r) => r.Charge === JET);
    const paid = pay("Pax each year").filter((r) => r.Charge === JET);
    for (const r of washed) {
      const next = `FY${Number(String(r.FY).slice(2)) + 1}`;
      const p = paid.find((x) => x.FY === next)!;
      expect(close(d(p.Payment), d(r["Washed up"]).times(d(1).plus(d(r.Rate))))).toBe(true);
      if (p.Volume !== null) expect(close(d(p["Price change"]), d(p.Payment).negated().times(1000).dividedBy(d(p.Volume)))).toBe(true);
      else expect(p["Price change"]).toBeNull();
    }
  });
});

describe("one wash-up route (covers CALC-WASHUPS-007)", () => {
  const OLD = { washupThreshold: 1000, washupMinimumMove: 1, washupExcludedGroups: "Sustaining & Minor Works" };

  it("turns an older model's wash-up settings into washups rows on open, with the same amounts", () => {
    const old = bundledAppState("southlake");
    delete old.sources.washups;
    old.settings = { ...old.settings, ...OLD, volumeWashupTrigger: "5%", volumeWashupDirection: "Higher only" };
    const { state, added } = upgradeState(old, FORMAT_VERSION, "2026-12-15T00:00:00Z");
    expect(added).toEqual([]);
    for (const k of LEGACY_WASHUP_SETTINGS) expect(state.settings[k], k).toBeUndefined();
    expect(state.log.at(-1)!.edit.kind).toBe("addSource");
    const table = toModelState(state).model.datasets.washups!;
    const rules = washupRules(table);
    expect(rules.map((r) => [r.name, r.input, r.minimumMove, r.smallest.toString(), r.leaveOut, r.direction, r.paid])).toEqual([
      ["Capex", "Capex timing", 1, "1000", ["sustaining & minor works"], "Both", "Start of next period"],
      ["Volumes", "Volumes", 1, "0", [], "Refunds only", "Start of next period"],
    ]);
    // The capex row is Southlake's own washups file: the same project washed up, the same amount as before.
    const { model } = toModelState(state);
    const engine = new Engine(modelNodes(model.datasets));
    expect(engine.run(model).errors).toEqual({});
    const capex = engine.result(WASHUPS_NODE).rows.filter((r) => r["Wash-up"] === "Capex" && r.Version === "Washup");
    expect(new Set(capex.map((r) => r.Project))).toEqual(new Set([STAGE2]));
    expect(close(sum(capex, "Carried to next period"), "2867.635688328153292389420895221964")).toBe(true);
    // No settings-driven wash-up results remain.
    expect(engine.has("washup") || engine.has("volume_washup")).toBe(false);
  });

  it("keeps a washups file the model already has, and leaves a model without the settings alone", () => {
    const old = bundledAppState("southlake");
    const file = old.sources.washups!;
    old.settings = { ...old.settings, ...OLD, washupCapexBasis: "Amount" };
    const up = upgradeWashups(old, "t");
    expect(up.sources.washups).toEqual(file);
    expect(up.settings.washupThreshold).toBeUndefined();
    const plain = bundledAppState("southlake");
    expect(upgradeWashups(plain, "t")).toBe(plain);
    expect(legacyWashupRows({ ...OLD, washupCapexBasis: "Timing and amount", washupAmountTrigger: "10%" })[0]!.slice(0, 11)).toEqual(["Capex", "", "Capex timing and amount", "", "", "Sustaining & Minor Works", "Project", "", "10%", "1", "1000"]);
    expect(legacyWashupRows({})).toEqual([]);
  });
});

describe("a traffic band with its own share each way (covers CALC-WASHUPS-008)", () => {
  it("washes up a recovery at Share when below and a refund at Share", () => {
    // Ridgeway's falling-traffic pricing gives recoveries, its high-growth one refunds.
    const state = applyPricings(airportState("ridgeway"));
    state.datasets.washups = washups([{ "Wash-up": "Band", Input: "Passengers", Trigger: "5%", "Washed up": "Beyond trigger", Share: "50%", "Share when below": "25%" }]);
    const engine = new Engine(modelNodes(state.datasets));
    expect(engine.run(state).errors).toEqual({});
    const rows = engine.result(WASHUPS_NODE).rows.filter((r) => d(r.Difference).abs().gt(0));
    expect(rows.some((r) => d(r.Difference).isPositive())).toBe(true);
    expect(rows.some((r) => d(r.Difference).isNegative())).toBe(true);
    for (const r of rows) {
      const share = d(r.Difference).isNegative() ? "0.25" : "0.5";
      expect(String(r.Share)).toBe(share);
    }
    expect(Object.keys(run([{ "Wash-up": "Bad", Input: "Passengers", "Share when below": "150%" }]).report.errors)).toContain(WASHUPS_NODE);
  });
});
