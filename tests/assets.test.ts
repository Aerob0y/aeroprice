/** Asset roll-forward options: first-year depreciation, roll-forward continuity, revaluation by pool, charge profiles. */
import { describe, expect, it } from "vitest";
import { Decimal } from "../src/calc/decimal.js";
import { makeWashupsNode } from "../src/calc/nodes/washups.js";
import { ASSET_ROLL, INTEREST_RATES, assetRollNode, makeAssetRollNode, revaluationApplies, revaluationRate } from "../src/calc/nodes/assetRoll.js";
import { parameterLookup } from "../src/calc/parameters.js";
import { inputNodeId } from "../src/calc/nodes/inputs.js";
import { modelNodes } from "../src/calc/registry.js";
import type { SettingValue } from "../src/contracts/state.js";
import type { Column, Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { southlakeState } from "./southlake.js";

type Row = Record<string, string | number | null>;
function table(name: string, rows: Row[], facts: string[] = []): Table {
  const names = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const columns: Column[] = names.map((n) => (facts.includes(n) ? { name: n, role: "fact", type: "decimal" } : { name: n, role: "dimension", type: "string" }));
  return { name, columns, rows };
}
const d = (v: unknown) => new Decimal(String(v));

const classes = table("c", [
  { "Class group": "Airfield", "Asset class": "Runway", "Life years": 4, Method: "Straight line", Revalued: "N" },
  { "Class group": "Airfield", "Asset class": "Lighting", "Life years": 3, Method: "Straight line", Revalued: "N" },
  { "Class group": "Land", "Asset class": "Land", "Life years": null, Method: "None", Revalued: "Y" },
], ["Life years"]);
const cpi = (from: number, to: number, rate = "0.02"): Row[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ Version: "Base", FY: `FY${from + i}`, Parameter: "CPI", Value: rate }));
const params = (extra: Row[] = []) => table("p", [{ Version: "Base", FY: "All years", Parameter: "WACC", Value: "0.08" }, ...cpi(2028, 2034), ...extra], ["Value"]);
const capexRow = (project: string, cls: string, amount: string, commissioned: string, pool = "Airfield", group = "Airfield"): Row => ({
  Version: "Base", FY: "FY2028", Project: project, "Class group": group, "Asset class": cls, Pool: pool, Amount: amount, "Commissioning date": commissioned,
});

function roll(opts: { assets?: Row[]; capex?: Row[]; params?: Table; settings?: Record<string, SettingValue>; allocation?: Table; chargeVolumes?: Table; interest?: Row[] } = {}) {
  return (opts.interest ? makeAssetRollNode(true) : assetRollNode).run({
    datasets: {},
    settings: { firstFY: 2028, lastFY: 2034, yearEndMonth: 6, firstYearDepreciation: "next-year", ...opts.settings },
    nodes: {
      [inputNodeId("assets")]: table("a", opts.assets ?? [], ["Opening book value", "Remaining life years"]),
      [inputNodeId("asset_classes")]: classes,
      [inputNodeId("capex")]: table("x", opts.capex ?? [], ["Amount"]),
      [inputNodeId("parameters")]: opts.params ?? params(),
      allocation: opts.allocation ?? table("allocation", []),
      charge_volumes: opts.chargeVolumes ?? table("charge_volumes", []),
      ...(opts.interest ? { [inputNodeId(INTEREST_RATES)]: table("i", opts.interest, ["Rate"]) } : {}),
    },
  }).rows;
}
/** Rows with a book value: a fully depreciated line keeps rows for its Opening gross (CALC-AST-013), left out here. */
const booked = (r: Table["rows"][number]) => !(r.Opening === "0" && r.Additions === "0" && r.Closing === "0" && r.Disposals === "0");
const line = (rows: Table["rows"], asset: string) => rows.filter((r) => r.Asset === asset && booked(r)).map((r) => [r.FY, r.Opening, r.Additions, r.Depreciation, r.Closing]);
const sum = (rows: Table["rows"], col: string) => rows.reduce((s, r) => s.plus(d(r[col])), new Decimal(0));

describe("first-year depreciation convention", () => {
  const capex = [capexRow("Overlay", "Runway", "400", "2028-06-30")];

  it("starts depreciating the year after, half a year in, or a full year in the commissioning year, and fully depreciates under each (covers CALC-AST-005)", () => {
    expect(line(roll({ capex }), "Overlay")).toEqual([
      ["FY2028", "0", "400", "0", "400"],
      ["FY2029", "400", "0", "100", "300"],
      ["FY2030", "300", "0", "100", "200"],
      ["FY2031", "200", "0", "100", "100"],
      ["FY2032", "100", "0", "100", "0"],
    ]);
    expect(line(roll({ capex, settings: { firstYearDepreciation: "half-year" } }), "Overlay")).toEqual([
      ["FY2028", "0", "400", "50", "350"],
      ["FY2029", "350", "0", "100", "250"],
      ["FY2030", "250", "0", "100", "150"],
      ["FY2031", "150", "0", "100", "50"],
      ["FY2032", "50", "0", "50", "0"],
    ]);
    expect(line(roll({ capex, settings: { firstYearDepreciation: "full-year" } }), "Overlay")).toEqual([
      ["FY2028", "0", "400", "100", "300"],
      ["FY2029", "300", "0", "100", "200"],
      ["FY2030", "200", "0", "100", "100"],
      ["FY2031", "100", "0", "100", "0"],
    ]);
    // An amount that does not divide evenly still ends at exactly zero, with depreciation adding to the cost.
    for (const firstYearDepreciation of ["next-year", "half-year", "full-year"]) {
      const rows = roll({ capex: [capexRow("Lights", "Lighting", "100", "2029-06-30")], settings: { firstYearDepreciation } }).filter((r) => r.Asset === "Lights");
      expect(rows.at(-1)!.Closing, firstYearDepreciation).toBe("0");
      expect(sum(rows, "Depreciation").toString(), firstYearDepreciation).toBe("100");
    }
    expect(() => roll({ capex, settings: { firstYearDepreciation: "mid-year" } })).toThrow(/firstYearDepreciation must be one of next-year, half-year, full-year/);
  });
});

describe("roll-forward continuity on Southlake", () => {
  it("opens every year at the previous year's closing value, per line and per pool, for every version and convention (covers CALC-AST-006)", () => {
    for (const firstYearDepreciation of ["next-year", "half-year", "full-year"]) {
      const base = southlakeState();
      const state = { ...base, settings: { ...base.settings, firstYearDepreciation } };
      const engine = new Engine(modelNodes(state.datasets));
      expect(engine.run(state).errors).toEqual({});
      const rows = engine.result(ASSET_ROLL).rows;
      const first = Number(base.settings.firstFY);
      const last = Number(base.settings.lastFY);
      const versions = [...new Set(rows.map((r) => String(r.Version)))];
      expect(versions.sort()).toEqual(["Base", "Board", "High pax", "Tilt -2%", "Washup"]);
      for (const by of [["Version", "Asset", "Source", "Class group", "Asset class", "Pool"], ["Version", "Pool"]]) {
        const totals = new Map<string, Map<number, { opening: Decimal; closing: Decimal }>>();
        for (const r of rows) {
          const k = JSON.stringify(by.map((c) => r[c]));
          const years = totals.get(k) ?? new Map<number, { opening: Decimal; closing: Decimal }>();
          const fy = Number(String(r.FY).slice(2));
          const t = years.get(fy) ?? { opening: new Decimal(0), closing: new Decimal(0) };
          years.set(fy, { opening: t.opening.plus(d(r.Opening)), closing: t.closing.plus(d(r.Closing)) });
          totals.set(k, years);
        }
        for (const [k, years] of totals) {
          for (let fy = first; fy < last; fy++) {
            const closing = years.get(fy)?.closing ?? new Decimal(0);
            const opening = years.get(fy + 1)?.opening ?? new Decimal(0);
            expect(opening.equals(closing), `${firstYearDepreciation} ${k} FY${fy + 1}`).toBe(true);
          }
        }
      }
    }
  });
});

describe("revaluation by pool", () => {
  const land = (id: string, pool: string): Row => ({ "Asset ID": id, "Class group": "Land", "Asset class": "Land", Pool: pool, "Opening book value": "1000", "Remaining life years": null, "Disposal date": null });
  const reval = (rows: Table["rows"], asset: string) => rows.filter((r) => r.Asset === asset).map((r) => r.Revaluation);

  it("revalues a pool only where its Revalue parameter (or the all-pool one) is not 0, by version and year (covers CALC-AST-007)", () => {
    const p = parameterLookup(params([
      { Version: "Base", FY: "All years", Parameter: "Revalue: Dev", Value: "0" },
      { Version: "Base", FY: "FY2030", Parameter: "Revalue: Dev", Value: "1" },
      { Version: "Base", FY: "FY2031", Parameter: "Revalue", Value: "0" },
      { Version: "Base", FY: "FY2032", Parameter: "Revalue: Odd", Value: "0.5" },
    ]));
    expect(revaluationApplies(p, "Base", "FY2029", "Dev")).toBe(false);
    expect(revaluationApplies(p, "Base", "FY2030", "Dev")).toBe(true);
    expect(revaluationApplies(p, "Base", "FY2029", "Airfield")).toBe(true);
    expect(revaluationApplies(p, "Base", "FY2031", "Airfield")).toBe(false);
    expect(revaluationApplies(p, "Base", "FY2031", null)).toBe(false);
    expect(() => revaluationApplies(p, "Base", "FY2032", "Odd")).toThrow(/Revalue: Odd for Base, FY2032 must be 1 \(revalue\) or 0/);

    const rows = roll({ assets: [land("L1", "Airfield"), land("L2", "Dev")], params: params([{ Version: "Base", FY: "All years", Parameter: "Revalue: Dev", Value: "0" }]) });
    expect(reval(rows, "L1")).toEqual(["20", "20.4", "20.808", "21.22416", "21.6486432", "22.081616064", "22.52324838528"]);
    expect(reval(rows, "L2").every((v) => v === "0")).toBe(true);
    expect(rows.filter((r) => r.Asset === "L2").every((r) => r.Closing === "1000")).toBe(true);
  });

  it("switches a Southlake pool off while the others still revalue", () => {
    const state = southlakeState();
    const wacc = state.datasets.parameters!.rows.find((r) => r.Version === "Base" && r.Parameter === "WACC")!;
    state.datasets.parameters!.rows.push({ ...wacc, Parameter: "Revalue: Commercial", Value: "0" });
    const engine = new Engine(modelNodes(state.datasets));
    expect(engine.run(state).errors).toEqual({});
    const rows = engine.result(ASSET_ROLL).rows.filter((r) => r.Version === "Base");
    const byPool = (pool: string) => sum(rows.filter((r) => r.Pool === pool), "Revaluation");
    expect(byPool("Commercial").isZero()).toBe(true);
    expect(byPool("Airfield").gt(0)).toBe(true);
  });
});

describe("CPI across the horizon", () => {
  it("stops with an error naming the version and year when CPI is missing for a model year, instead of using 0 (covers CALC-AST-008)", () => {
    const land: Row = { "Asset ID": "L1", "Class group": "Land", "Asset class": "Land", Pool: "Airfield", "Opening book value": "1000", "Remaining life years": null, "Disposal date": null };
    const gap = table("p", [{ Version: "Base", FY: "All years", Parameter: "WACC", Value: "0.08" }, ...cpi(2028, 2034).filter((r) => r.FY !== "FY2031")], ["Value"]);
    expect(() => roll({ assets: [land], params: gap })).toThrow(/no CPI for Base, FY2031/);
    // After the last dated CPI the rate is held (CALC-PAR-002), so a missing last year is not an error.
    const end = table("p", [{ Version: "Base", FY: "All years", Parameter: "WACC", Value: "0.08" }, ...cpi(2028, 2034).filter((r) => r.FY !== "FY2034")], ["Value"]);
    expect(() => roll({ assets: [land], params: end })).not.toThrow();
    // A line that starts later (zero opening before) does not hide the gap either.
    const late = table("p", [{ Version: "Base", FY: "All years", Parameter: "WACC", Value: "0.08" }, ...cpi(2028, 2034).filter((r) => r.FY !== "FY2028")], ["Value"]);
    expect(() => roll({ capex: [capexRow("Land buy", "Land", "500", "2030-06-30", "Airfield", "Land")], params: late })).toThrow(/no CPI for Base, FY2028/);
    // With no revalued line, CPI is not needed by the roll-forward.
    expect(() => roll({ capex: [capexRow("Overlay", "Runway", "400", "2028-06-30")], params: late })).not.toThrow();

    const state = southlakeState();
    const p = state.datasets.parameters!;
    p.rows = p.rows.filter((r) => !(r.Parameter === "CPI" && String(r.Date).startsWith("2029")));
    const engine = new Engine(modelNodes(state.datasets));
    expect(engine.run(state).errors[ASSET_ROLL]).toMatch(/no CPI for Base, FY2030/);
  });

  it("revalues at a rate the user enters for an asset class (or all classes) by year, and at CPI in years without one (covers CALC-AST-017)", () => {
    const P = (fy: string, name: string, value: string): Row => ({ Version: "Base", FY: fy, Parameter: name, Value: value });
    const land: Row = { "Asset ID": "L1", "Class group": "Land", "Asset class": "Land", Pool: "Airfield", "Opening book value": "1000", "Remaining life years": null, "Disposal date": null };
    // Entered for the past two years only: 3.5% then, CPI (2%) after.
    const rows = roll({ assets: [land], params: params([P("FY2028", "Revaluation rate: Land", "0.035"), P("FY2029", "Revaluation rate: Land", "0.035")]) });
    const reval = (t: Table["rows"], asset: string) => t.filter((r) => r.Asset === asset).map((r) => r.Revaluation);
    expect(reval(rows, "L1")).toEqual(["35", "36.225", "21.4245", "21.85299", "22.2900498", "22.735850796", "23.19056781192"]);
    // The class's own rate wins over the all-class rate; the all-class rate wins over CPI; an undated rate applies to every year.
    const p = parameterLookup(params([P("FY2028", "Revaluation rate", "0.05"), P("FY2028", "Revaluation rate: Land", "0.035"), P("All years", "Revaluation rate: Buildings", "0.01")]));
    expect(revaluationRate(p, "Base", "FY2028", "Land")!.toString()).toBe("0.035");
    expect(revaluationRate(p, "Base", "FY2028", "Runway")!.toString()).toBe("0.05");
    expect(revaluationRate(p, "Base", "FY2033", "Buildings")!.toString()).toBe("0.01");
    expect(revaluationRate(p, "Base", "FY2029", "Land")).toBeNull();
    // CPI is not needed in a year every revalued line has a rate for.
    const gap = table("p", [{ Version: "Base", FY: "All years", Parameter: "WACC", Value: "0.08" }, ...cpi(2028, 2034).filter((r) => r.FY !== "FY2031"), P("FY2031", "Revaluation rate: Land", "0.03")], ["Value"]);
    expect(() => roll({ assets: [land], params: gap })).not.toThrow();
    // Southlake: an entered land rate changes land's revaluation and nothing else's.
    const state = southlakeState();
    const before = new Engine(modelNodes(state.datasets));
    before.run(state);
    const wacc = state.datasets.parameters!.rows.find((r) => r.Version === "Base" && r.Parameter === "WACC")!;
    state.datasets.parameters!.rows.push({ ...wacc, Parameter: "Revaluation rate: Land", Value: "0.05" });
    const after = new Engine(modelNodes(state.datasets));
    expect(after.run(state).errors).toEqual({});
    const landReval = (e: Engine, cls: string) => sum(e.result(ASSET_ROLL).rows.filter((r) => r.Version === "Base" && r["Asset class"] === cls), "Revaluation");
    expect(landReval(after, "Land").gt(landReval(before, "Land"))).toBe(true);
    for (const cls of new Set(after.result(ASSET_ROLL).rows.map((r) => String(r["Asset class"])))) {
      if (cls !== "Land") expect(landReval(after, cls).toString()).toBe(landReval(before, cls).toString());
    }
  });
});

describe("asset charge profiles", () => {
  const P = (name: string, value: string): Row => ({ Version: "Base", FY: "All years", Parameter: name, Value: value });
  const capex = [capexRow("Overlay", "Runway", "400", "2028-06-30")];
  const existing: Row = { "Asset ID": "R1", "Class group": "Airfield", "Asset class": "Runway", Pool: "Airfield", "Opening book value": "300", "Remaining life years": 3, "Disposal date": null };
  const r = d("0.08");
  /** The mid-year charge of each full year, from the roll: (opening (1+r) - closing) / sqrt(1+r). */
  const charges = (rows: Table["rows"], asset: string) =>
    rows.filter((x) => x.Asset === asset && !d(x.Opening).isZero()).map((x) => d(x.Opening).times(r.plus(1)).minus(d(x.Closing)).dividedBy(r.plus(1).sqrt()));

  it("reads the profile and its options from undated parameters per version, with straight line by default (covers CALC-AST-009)", async () => {
    const { profileOptions } = await import("../src/calc/assetProfiles.js");
    const opts = (extra: Row[]) => profileOptions(parameterLookup(params(extra)), "Base", "All years");
    expect(opts([])).toMatchObject({ profile: "Straight", existing: false, recut: true, indexCpi: false, from: null });
    expect(opts([P("Asset profile: Indexed", "1"), P("Asset profile index: CPI", "1"), P("Asset profile from", "2030"), P("Asset profile recut", "0")])).toMatchObject({ profile: "Indexed", indexCpi: true, from: 2030, recut: false });
    expect(opts([P("Asset profile: Level", "1"), P("Asset profile: Tilted", "0")]).profile).toBe("Level");
    expect(() => opts([P("Asset profile: Level", "1"), P("Asset profile: Tilted", "1")])).toThrow(/more than one asset profile/);
    expect(opts([P("Asset profile: Indexed", "1"), P("Asset profile index: CPI x units", "1")])).toMatchObject({ indexUnits: true, indexCpi: false });
    expect(() => opts([P("Asset profile: Level", "2")])).toThrow(/must be 1 or 0/);
    expect(() => roll({ capex, params: params([{ ...P("Asset profile: Level", "1"), FY: "FY2030" }]) })).toThrow(/must be undated/);
  });

  it("tilts depreciation to grow by g a year, and gives straight line exactly at g = 0 (covers CALC-AST-010)", () => {
    const rows = roll({ capex, params: params([P("Asset profile: Tilted", "1"), P("Asset profile growth", "0.05")]) });
    const dep = rows.filter((x) => x.Asset === "Overlay" && x.FY !== "FY2028" && booked(x)).map((x) => d(x.Depreciation));
    // Commission-style tilted depreciation: first year 400 g / ((1+g)^4 - 1), then x (1+g) a year.
    expect(dep[0]!.minus(d(400).times("0.05").dividedBy(d("1.05").pow(4).minus(1))).abs().lt("1e-25")).toBe(true);
    for (let i = 1; i < dep.length; i++) expect(dep[i]!.dividedBy(dep[i - 1]!).minus("1.05").abs().lt("1e-25")).toBe(true);
    expect(sum(rows.filter((x) => x.Asset === "Overlay"), "Depreciation").minus(400).abs().lt("1e-25")).toBe(true);
    // g = 0 on the whole Southlake register (existing assets too) equals straight line to 1e-8 on every line.
    const base = southlakeState();
    const zero = structuredClone(base);
    const wacc = zero.datasets.parameters!.rows.find((x) => x.Version === "Base" && x.Parameter === "WACC")!;
    for (const [n, v] of [["Asset profile: Tilted", "1"], ["Asset profile growth", "0"], ["Asset profile existing assets", "1"]] as [string, string][]) zero.datasets.parameters!.rows.push({ ...wacc, Parameter: n, Value: v });
    const run = (s: typeof base) => { const e = new Engine(modelNodes(s.datasets)); expect(e.run(s).errors).toEqual({}); return e.result(ASSET_ROLL).rows; };
    const a = run(base);
    const b = run(zero);
    expect(b).toHaveLength(a.length);
    a.forEach((x, i) => {
      for (const c of ["Depreciation", "Closing"]) expect(d(x[c]).minus(d(b[i]![c])).abs().lt("1e-8")).toBe(true);
      expect(b[i]!["Carried forward"]).toBe("0");
    });
  });

  it("indexes by CPI and the growth in the volume paying for the pool, holding a year without volume at CPI alone (covers CALC-AST-014)", () => {
    const years = [2028, 2029, 2030, 2031, 2032, 2033, 2034];
    const allocation = table("allocation", years.map((y) => ({ Version: null, FY: `FY${y}`, Pool: "Airfield", "End point": "Runway", Share: "1" })), ["Share"]);
    const volumes = (vol: (k: number) => number) =>
      table("cv", years.flatMap((y, k) => [
        { Version: null, FY: `FY${y}`, Charge: "Landing", Recovers: "Runway", Basis: "Passengers", Volume: String(vol(k)) },
        { Version: null, FY: `FY${y}`, Charge: "Small", Recovers: "Runway", Basis: "Movements", Volume: "1000" },
      ]), ["Volume"]);
    const units = [P("Asset profile: Indexed", "1"), P("Asset profile index: CPI x units", "1")];
    // Passengers grow 10% a year (the big charge pays; movements are flat), CPI 2%: the charge grows 1.02 x 1.1 - 1 = 12.2%.
    const rows = roll({ capex, params: params(units), allocation, chargeVolumes: volumes((k) => Math.round(1000000 * 1.1 ** k)) });
    const c = charges(rows, "Overlay");
    const a = d("0.122");
    const ta = (t: number) => d(400).times(r.minus(a)).times(a.plus(1).pow(t - 1)).dividedBy(new Decimal(1).minus(a.plus(1).dividedBy(r.plus(1)).pow(4)));
    c.forEach((x, k) => expect(x.times(r.plus(1).sqrt()).minus(ta(k + 1)).abs().lt("1e-20"), `year ${k + 1}`).toBe(true));
    const pv = c.reduce((s, x, k) => s.plus(x.dividedBy(r.plus(1).pow(k + 0.5))), new Decimal(0));
    expect(pv.minus(400).abs().lt("1e-20")).toBe(true);
    // No volume at all: growth is 0, so it equals indexing by CPI alone.
    const cpiOnly = charges(roll({ capex, params: params([P("Asset profile: Indexed", "1"), P("Asset profile index: CPI", "1")]) }), "Overlay");
    const none = charges(roll({ capex, params: params(units), allocation, chargeVolumes: volumes(() => 0) }), "Overlay");
    none.forEach((x, k) => expect(x.minus(cpiOnly[k]!).abs().lt("1e-20")).toBe(true));
    // A pool with no route has growth 0 as well.
    const other = charges(roll({ capex: [capexRow("Overlay", "Runway", "400", "2028-06-30", "Elsewhere")], params: params(units), allocation, chargeVolumes: volumes((k) => Math.round(1000000 * 1.1 ** k)) }), "Overlay");
    other.forEach((x, k) => expect(x.minus(cpiOnly[k]!).abs().lt("1e-20")).toBe(true));
    expect(() => roll({ capex, params: params([...units, P("Asset profile index: CPI", "1")]) })).toThrow(/set one to 0/);
  });

  it("sets level and indexed charges whose PV at WACC equals the asset value and that match the Commission tilted annuity (covers CALC-AST-011)", () => {
    for (const [extra, alpha] of [
      [[P("Asset profile: Level", "1")], "0"],
      [[P("Asset profile: Indexed", "1"), P("Asset profile growth", "0.03")], "0.03"],
      [[P("Asset profile: Indexed", "1"), P("Asset profile index: CPI", "1")], "0.02"],
    ] as [Row[], string][]) {
      const rows = roll({ capex, params: params(extra) });
      const c = charges(rows, "Overlay");
      expect(c).toHaveLength(4);
      const pv = c.reduce((s, x, k) => s.plus(x.dividedBy(r.plus(1).pow(k + 0.5))), new Decimal(0));
      expect(pv.minus(400).abs().lt("1e-20"), alpha).toBe(true);
      const a = d(alpha);
      const ta = (t: number) => d(400).times(r.minus(a)).times(a.plus(1).pow(t - 1)).dividedBy(new Decimal(1).minus(a.plus(1).dividedBy(r.plus(1)).pow(4)));
      c.forEach((x, k) => expect(x.times(r.plus(1).sqrt()).minus(ta(k + 1)).abs().lt("1e-20"), `${alpha} year ${k + 1}`).toBe(true));
      expect(rows.filter((x) => x.Asset === "Overlay").at(-1)!.Closing).toBe("0");
      // Fixing the charge in its first year gives the same path while the WACC does not change.
      const never = charges(roll({ capex, params: params([...extra, P("Asset profile recut", "0")]) }), "Overlay");
      never.forEach((x, k) => expect(x.minus(c[k]!).abs().lt("1e-20")).toBe(true));
    }
    // New capex only by default; existing assets too when asked; straight line before the first profiled year.
    const level = (extra: Row[]) => roll({ assets: [existing], capex, params: params([P("Asset profile: Level", "1"), ...extra]) });
    expect(line(level([]), "R1")).toEqual(line(roll({ assets: [existing], capex }), "R1"));
    expect(line(level([P("Asset profile existing assets", "1")]), "R1")).not.toEqual(line(roll({ assets: [existing], capex }), "R1"));
    const late = level([P("Asset profile from", "2031")]);
    expect(line(late, "Overlay").slice(0, 3)).toEqual(line(roll({ capex }), "Overlay").slice(0, 3));
    expect(line(late, "Overlay").at(-1)![4]).toBe("0");
    // Half a year in the commissioning year still ends at zero, and a WACC change with no re-cut writes off the rest at the end.
    for (const settings of [{ firstYearDepreciation: "half-year" }, { firstYearDepreciation: "full-year" }]) {
      expect(roll({ capex, settings, params: params([P("Asset profile: Level", "1")]) }).filter((x) => x.Asset === "Overlay").at(-1)!.Closing).toBe("0");
    }
    const moved = roll({ capex, params: params([P("Asset profile: Level", "1"), P("Asset profile recut", "0"), { Version: "Base", FY: "FY2031", Parameter: "WACC", Value: "0.1" }]) });
    expect(moved.filter((x) => x.Asset === "Overlay").at(-1)!.Closing).toBe("0");
  });

  it("profiles an existing asset whose remaining life is not a whole number of quarter years (covers CALC-AST-022)", async () => {
    const { powQuarter } = await import("../src/calc/assetProfiles.js");
    expect(powQuarter(d("1.08"), d("2.75")).equals(d("1.08").pow(2).times(d("1.08").sqrt()).times(d("1.08").sqrt().sqrt()))).toBe(true);
    expect(powQuarter(d("1.08"), d("2.7")).minus(d("1.08").pow("2.7")).abs().lt("1e-30")).toBe(true);
    const odd: Row = { ...existing, "Remaining life years": "2.7" };
    for (const extra of [[P("Asset profile: Level", "1")], [P("Asset tilt: Real price", "1")], [P("Asset profile: Tilted", "1"), P("Asset profile growth", "0.05")]] as Row[][]) {
      const rows = roll({ assets: [odd], params: params([...extra, P("Asset profile existing assets", "1")]) }).filter((x) => x.Asset === "R1");
      expect(rows.at(-1)!.Closing, String(extra[0]!.Parameter)).toBe("0");
      expect(sum(rows, "Depreciation").minus(sum(rows, "Revaluation")).minus(300).abs().lt("1e-20"), String(extra[0]!.Parameter)).toBe(true);
    }
  });

  it("shows the RAB carried forward from straight line as closing under the profile minus closing under straight line (covers CALC-AST-012)", () => {
    const straight = roll({ capex });
    const level = roll({ capex, params: params([P("Asset profile: Level", "1")]) });
    expect(straight.every((x) => x["Carried forward"] === "0")).toBe(true);
    level.filter((x) => x.Asset === "Overlay").forEach((x, i) => {
      expect(d(x["Carried forward"]).equals(d(x.Closing).minus(d(straight[i]!.Closing)))).toBe(true);
    });
    expect(d(level.find((x) => x.FY === "FY2029")!["Carried forward"]).gt(0)).toBe(true);
  });
});

describe("return on work in progress", () => {
  const spend = (fy: string, amount: string, commissioned = "2030-06-30"): Row => ({ ...capexRow("Apron", "Runway", amount, commissioned), FY: fy });
  const wip = (value: string, fy = "All years") => params([{ Version: "Base", FY: fy, Parameter: "WIP return", Value: value }]);
  const apron = (rows: Table["rows"]) => rows.filter((r) => r.Asset === "Apron" && r.FY === "FY2030")[0]!;

  it("capitalises each spend's holding cost at the WACC from mid spend year to the end of commissioning, only when switched on (covers CALC-AST-015)", () => {
    const capex = [spend("FY2028", "1000"), spend("FY2030", "400")];
    // Off (no row, or 0): additions are the spend and nothing is capitalised.
    for (const p of [params(), wip("0")]) {
      const r = apron(roll({ capex, params: p }));
      expect([r.Additions, r["Capitalised WIP return"]]).toEqual(["1400", "0"]);
    }
    const on = roll({ capex, params: wip("1") });
    const r = apron(on);
    const rate = d("1.08");
    // FY2028 spend: half of FY2028, then FY2029 and FY2030 in full; FY2030 spend: half a year.
    const expected = d(1000).times(rate.sqrt().times(rate).times(rate).minus(1)).plus(d(400).times(rate.sqrt().minus(1)));
    expect(d(r["Capitalised WIP return"]).minus(expected).abs().lt("1e-20")).toBe(true);
    expect(d(r.Additions).minus(expected.plus(1400)).abs().lt("1e-20")).toBe(true);
    // The capitalised cost is part of the asset: depreciated over its life to zero, and in the gross value after.
    const apronRows = on.filter((x) => x.Asset === "Apron");
    expect(sum(apronRows, "Depreciation").minus(d(r.Additions)).abs().lt("1e-20")).toBe(true);
    expect(apronRows.find((x) => x.FY === "FY2031")!["Opening gross"]).toBe(r.Additions);
    expect(apronRows.filter((x) => x.FY !== "FY2030").every((x) => x["Capitalised WIP return"] === "0")).toBe(true);
  });

  it("earns nothing for a spend after commissioning, uses the first model year's WACC for earlier spend, and rejects a dated or non-0/1 switch (covers CALC-AST-015)", () => {
    const late = apron(roll({ capex: [spend("FY2031", "100", "2030-06-30")], params: wip("1") }));
    expect([late.Additions, late["Capitalised WIP return"]]).toEqual(["100", "0"]);
    const early = apron(roll({ capex: [spend("FY2026", "100")], params: wip("1") }));
    const rate = d("1.08");
    expect(d(early["Capitalised WIP return"]).minus(d(100).times(rate.sqrt().times(rate.pow(4)).minus(1))).abs().lt("1e-20")).toBe(true);
    expect(() => roll({ capex: [spend("FY2028", "1")], params: wip("1", "FY2029") })).toThrow(/WIP return \(Base\) must be undated/);
    expect(() => roll({ capex: [spend("FY2028", "1")], params: wip("2") })).toThrow(/WIP return for Base must be 1/);
  });

  it("carries WIP at the interest-rate file's Rate in the years it gives and the WACC elsewhere, unchanged without the file (covers CALC-AST-020)", () => {
    const capex = [spend("FY2028", "1000")];
    const rate = (fy: string, value: string | null): Row => ({ Version: "Base", FY: fy, Rate: value });
    const wipOf = (interest?: Row[], p = wip("1")) => apron(roll({ capex, params: p, ...(interest ? { interest } : {}) }))["Capitalised WIP return"];
    // No rows for the version: the WACC, as before.
    expect(wipOf([{ Version: "Other", FY: "FY2028", Rate: "0.05" }])).toBe(wipOf());
    // FY2028 at 5% (half a year), FY2029 at the 8% WACC, FY2030 at 6%.
    const expected = d(1000).times(d("1.05").sqrt().times("1.08").times("1.06").minus(1));
    expect(d(wipOf([rate("FY2028", "0.05"), rate("FY2030", "0.06")])).minus(expected).abs().lt("1e-20")).toBe(true);
    // An undated rate covers every year without its own; a dated one still wins.
    const undated = d(1000).times(d("1.05").sqrt().times("1.05").times("1.07").minus(1));
    expect(d(wipOf([rate("All years", "0.05"), rate("FY2030", "0.07")])).minus(undated).abs().lt("1e-20")).toBe(true);
    // Only with WIP return on; a negative or missing Rate is an error.
    expect(wipOf([rate("FY2028", "0.05")], params())).toBe("0");
    expect(() => wipOf([rate("FY2029", "-0.01")])).toThrow(/interest_rates: Base FY2029: Rate must not be below 0/);
    expect(() => wipOf([rate("FY2029", null)])).toThrow(/interest_rates: Base FY2029 has no Rate/);
  });

  it("reads the interest-rate file only when one is loaded, and the wash-up re-run reads it too (covers CALC-AST-020)", () => {
    expect(assetRollNode.reads.nodes).not.toContain(inputNodeId(INTEREST_RATES));
    expect(makeAssetRollNode(true).reads.nodes).toContain(inputNodeId(INTEREST_RATES));
    expect(makeAssetRollNode(true).id).toBe(ASSET_ROLL);
    expect(makeWashupsNode(false).reads.nodes).not.toContain(inputNodeId(INTEREST_RATES));
    expect(makeWashupsNode(false, false, true).reads.nodes).toContain(inputNodeId(INTEREST_RATES));
  });
});
