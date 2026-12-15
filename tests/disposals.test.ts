/**
 * Disposals: the `disposals` input file and the register's Disposal date in the asset roll-forward, sale proceeds
 * and gains, and the disposals in `asset_lives` (docs/modules/calculation/spec.md CALC-DISP-001 to 004, CALC-AST-004).
 */
import { describe, expect, it } from "vitest";
import { Decimal } from "../src/calc/decimal.js";
import { DISPOSALS, disposalRules } from "../src/calc/disposals.js";
import { assetLivesNode } from "../src/calc/nodes/assetLives.js";
import { ASSET_ROLL, makeAssetRollNode } from "../src/calc/nodes/assetRoll.js";
import { inputNodeId } from "../src/calc/nodes/inputs.js";
import { makeWashupsNode } from "../src/calc/nodes/washups.js";
import { modelNodes } from "../src/calc/registry.js";
import type { Column, Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { airportState } from "./airports.js";

type Row = Record<string, string | number | null>;
function table(name: string, rows: Row[], facts: string[] = []): Table {
  const names = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const columns: Column[] = names.map((n) => (facts.includes(n) ? { name: n, role: "fact", type: "decimal" } : { name: n, role: "dimension", type: "string" }));
  return { name, columns, rows };
}
const classes = table("c", [
  { "Class group": "Airfield", "Asset class": "Runway", "Life years": 4, Method: "Straight line", Revalued: "N", "Tax method": "Diminishing value", "Tax rate": "0.5" },
  { "Class group": "Land", "Asset class": "Land", "Life years": null, Method: "None", Revalued: "Y", "Tax method": "None", "Tax rate": null },
], ["Life years"]);
const params = table("p", [
  { Version: "Base", FY: "All years", Parameter: "WACC", Value: "0.08" },
  { Version: "Other", FY: "All years", Parameter: "WACC", Value: "0.08" },
  ...[2028, 2029, 2030, 2031].flatMap((y) => ["Base", "Other"].map((v) => ({ Version: v, FY: `FY${y}`, Parameter: "CPI", Value: "0.02" }))),
], ["Value"]);
const land: Row = { "Asset ID": "L1", "Class group": "Land", "Asset class": "Land", Pool: "Common", "Opening book value": "1000", "Remaining life years": null, "Disposal date": null };
const runway: Row = { "Asset ID": "R1", "Class group": "Airfield", "Asset class": "Runway", Pool: "Terminal", "Opening book value": "300", "Remaining life years": 3, "Disposal date": null };
const overlay = (version: string): Row => ({ Version: version, FY: "FY2029", Project: "Overlay", "Class group": "Airfield", "Asset class": "Runway", Pool: "Airfield", Amount: "400", "Commissioning date": "2029-06-30" });
const disposals = (rows: Row[]) => table(DISPOSALS, rows.map((r) => ({ Dimension: null, Value: null, Date: null, Share: null, Proceeds: null, Buyer: null, ...r })));

function roll(opts: { rules?: Row[]; assets?: Row[] } = {}) {
  return makeAssetRollNode(false, false, false, opts.rules !== undefined).run({
    datasets: opts.rules ? { [DISPOSALS]: disposals(opts.rules) } : {},
    settings: { firstFY: 2028, lastFY: 2031, yearEndMonth: 6, firstYearDepreciation: "next-year" },
    nodes: {
      [inputNodeId("assets")]: table("a", opts.assets ?? [land, runway], ["Opening book value", "Remaining life years"]),
      [inputNodeId("asset_classes")]: classes,
      [inputNodeId("capex")]: table("x", [overlay("Base"), overlay("Other")], ["Amount"]),
      [inputNodeId("parameters")]: params,
      allocation: table("allocation", []),
      charge_volumes: table("charge_volumes", []),
    },
  });
}
const col = (t: Table, version: string, asset: string, c: string) => t.rows.filter((r) => r.Version === version && r.Asset === asset).map((r) => r[c]);
const d = (v: unknown) => new Decimal(String(v));
const tiesOut = (t: Table) => {
  for (const r of t.rows) expect(d(r.Opening).plus(d(r.Additions)).plus(d(r.Revaluation)).minus(d(r.Depreciation)).minus(d(r.Disposals)).equals(d(r.Closing))).toBe(true);
};

describe("disposals in the roll-forward (covers CALC-DISP-001)", () => {
  it("takes all of a line out at the end of its year at opening value less depreciation, not revalued that year", () => {
    const t = roll({ rules: [{ Value: "L1", Date: "2029-03-31" }, { Value: "r1", Date: "FY2029" }] });
    // Land: revalued by CPI in FY2028, then leaves in FY2029 at its opening value, with no revaluation that year.
    expect(col(t, "Base", "L1", "Revaluation")).toEqual(["20", "0"]);
    expect(col(t, "Base", "L1", "Disposals")).toEqual(["0", "1020"]);
    expect(col(t, "Base", "L1", "Closing")).toEqual(["1020", "0"]);
    // The runway is depreciated in its disposal year, then leaves at what is left (300 - 100 - 100).
    expect(col(t, "Base", "R1", "Depreciation")).toEqual(["100", "100"]);
    expect(col(t, "Base", "R1", "Disposals")).toEqual(["0", "100"]);
    // Its tax value leaves with it.
    expect(col(t, "Base", "R1", "Tax closing")).toEqual(["150", "0"]);
    tiesOut(t);
  });

  it("takes a share of what is left, keeps depreciating the rest over the same life, and combines shares in one year", () => {
    const t = roll({ rules: [{ Dimension: "Asset", Value: "R1", Date: "2028", Share: "0.25" }, { Dimension: "Asset class", Value: "Land", Date: "FY2028", Share: "0.5" }, { Value: "L1", Date: "FY2028", Share: "0.5" }] });
    // A quarter of the runway's 300 - 100 leaves in FY2028; the 150 left is depreciated over the two years left.
    expect(col(t, "Base", "R1", "Disposals")).toEqual(["50", "0", "0", "0"]);
    expect(col(t, "Base", "R1", "Depreciation")).toEqual(["100", "75", "75", "0"]);
    expect(col(t, "Base", "R1", "Closing")).toEqual(["150", "75", "0", "0"]);
    // Diminishing-value tax on what is left: (300 - 150) x 0.75, then halved each year.
    expect(col(t, "Base", "R1", "Tax closing")).toEqual(["112.5", "56.25", "28.125", "14.0625"]);
    // Two halves of the land in FY2028 leave three quarters; only the quarter kept is revalued.
    expect(col(t, "Base", "L1", "Revaluation")).toEqual(["5", "5.1", "5.202", "5.30604"]);
    expect(col(t, "Base", "L1", "Disposals")).toEqual(["750", "0", "0", "0"]);
    expect(col(t, "Base", "L1", "Closing")[0]).toBe("255");
    // Opening gross falls with the share disposed of.
    expect(col(t, "Base", "L1", "Opening gross")[1]).toBe("255");
    tiesOut(t);
  });

  it("disposes of capex and whole dimensions, in one version or every version, and nothing before a line is commissioned", () => {
    const t = roll({ rules: [{ Version: "Other", Dimension: "Source", Value: "Capital plan", Date: "FY2030" }, { Value: "Overlay", Date: "FY2028" }] });
    // In Base the overlay is only disposed of (FY2028) before it is commissioned, so it stays.
    expect(col(t, "Base", "Overlay", "Disposals")).toEqual(["0", "0", "0"]);
    // In Other the capital plan leaves in FY2030 after a year of depreciation.
    expect(col(t, "Other", "Overlay", "Disposals")).toEqual(["0", "300"]);
    expect(col(t, "Other", "R1", "Disposals")).toEqual(["0", "0", "0", "0"]);
    tiesOut(t);
  });

  it("treats the register's Disposal date as a disposal of all of the asset with no proceeds (covers CALC-AST-004)", () => {
    const t = roll({ assets: [{ ...land, "Disposal date": "2029-06-30" }, runway] });
    expect(col(t, "Base", "L1", "Revaluation")).toEqual(["20", "0"]);
    expect(col(t, "Base", "L1", "Disposals")).toEqual(["0", "1020"]);
    expect(col(t, "Base", "L1", "Disposal proceeds")).toEqual(["0", "0"]);
    expect(col(t, "Base", "L1", "Gain on disposal")).toEqual(["0", "0"]);
  });
});

describe("disposal rule errors (covers CALC-DISP-002)", () => {
  it("names the row of a wrong dimension or buyer, a missing value or date, a date that is not one, and a share out of range", () => {
    const bad = (r: Row) => () => disposalRules(disposals([r]), 6);
    expect(bad({ Dimension: "Colour", Value: "Red", Date: "FY2029" })).toThrow(/disposals row 2: Dimension Colour is not one of All, Class group/);
    expect(bad({ Date: "FY2029" })).toThrow(/give the Asset it applies to in Value/);
    expect(bad({ Value: "R1" })).toThrow(/give the Date it is disposed of/);
    expect(bad({ Value: "R1", Date: "next year" })).toThrow(/Date next year is not a date or a financial year/);
    expect(bad({ Value: "R1", Date: "FY2029", Share: "0" })).toThrow(/Share must be above 0 and at most 1/);
    expect(bad({ Value: "R1", Date: "FY2029", Share: "1.5" })).toThrow(/Share must be above 0 and at most 1/);
    expect(bad({ Value: "R1", Date: "FY2029", Buyer: "Friend" })).toThrow(/Buyer Friend is not one of Other, Related party, Regulated supplier/);
    expect(bad({ Value: "R1", Date: "FY2029", Proceeds: "lots" })).toThrow(/Proceeds lots is not a number/);
    // A date falls in its financial year; the defaults are all of it, no proceeds, another party.
    expect(disposalRules(disposals([{ Value: "R1", Date: "2029-07-01" }]), 6)[0]).toMatchObject({ dimension: "Asset", fy: 2030, proceeds: null, buyer: "Other", version: null });
    expect(disposalRules(disposals([{ Value: "R1", Date: "2029-07-01" }]), 6)[0]!.share.toString()).toBe("1");
  });
});

describe("sale proceeds and gains (covers CALC-DISP-003)", () => {
  it("splits a row's proceeds over its lines by the value each disposes, with a gain or loss only on a sale to another party", () => {
    const t = roll({ rules: [
      { Dimension: "Class group", Value: "Airfield", Date: "FY2029", Proceeds: "350" },
      { Value: "L1", Date: "FY2029", Share: "0.5", Proceeds: "600", Buyer: "Related party" },
    ] });
    // Airfield in FY2029: the runway leaves at 100, the overlay (commissioned that year) at 400, so 350 splits 70 and 280.
    expect(col(t, "Base", "R1", "Disposal proceeds").at(-1)).toBe("70");
    expect(col(t, "Base", "R1", "Gain on disposal").at(-1)).toBe("-30");
    expect(col(t, "Base", "Overlay", "Disposals")).toEqual(["400"]);
    expect(col(t, "Base", "Overlay", "Disposal proceeds")).toEqual(["280"]);
    expect(col(t, "Base", "Overlay", "Gain on disposal")).toEqual(["-120"]);
    // Half the land to a related party: proceeds recorded, no gain.
    expect(col(t, "Base", "L1", "Disposals")[1]).toBe("510");
    expect(col(t, "Base", "L1", "Disposal proceeds")[1]).toBe("600");
    expect(col(t, "Base", "L1", "Gain on disposal")[1]).toBe("0");
    // A blank Proceeds records no sale; 0 records a scrapping, a loss of the value disposed.
    const scrap = roll({ rules: [{ Value: "R1", Date: "FY2029", Proceeds: "0" }] });
    expect(col(scrap, "Base", "R1", "Gain on disposal").at(-1)).toBe("-100");
  });

  it("is read by the asset roll-forward and the wash-up's re-runs when the file is loaded", () => {
    expect(makeWashupsNode(false, false, false, false, false, true).reads.datasets).toContain(DISPOSALS);
    const state = airportState("ridgeway");
    expect(modelNodes(state.datasets).find((n) => n.id === ASSET_ROLL)!.reads.datasets).toContain(DISPOSALS);
    const e = new Engine(modelNodes(state.datasets));
    expect(e.run(state).errors).toEqual({});
    const rows = e.result(ASSET_ROLL).rows;
    expect(rows.some((r) => !d(r["Disposal proceeds"]).isZero())).toBe(true);
    for (const r of rows) expect(d(r.Opening).plus(d(r.Additions)).plus(d(r.Revaluation)).minus(d(r.Depreciation)).minus(d(r.Disposals)).equals(d(r.Closing))).toBe(true);
  });
});

describe("disposals in the asset lives summary (covers CALC-DISP-004)", () => {
  it("adds up disposals, proceeds and gains by class, pool and source", () => {
    const lives = assetLivesNode.run({ datasets: {}, settings: {}, nodes: { [ASSET_ROLL]: roll({ rules: [{ Dimension: "Class group", Value: "Airfield", Date: "FY2029", Proceeds: "350" }] }) } });
    const at = (source: string) => lives.rows.find((r) => r.Version === "Base" && r.FY === "FY2029" && r["Asset class"] === "Runway" && r.Source === source)!;
    expect(at("Existing")).toMatchObject({ Disposals: "100", "Disposal proceeds": "70", "Gain on disposal": "-30" });
    expect(at("Capital plan")).toMatchObject({ Disposals: "400", "Disposal proceeds": "280", "Gain on disposal": "-120" });
  });
});
