/**
 * Capex projects with their assumptions (docs/modules/calculation/spec.md CALC-PROJ-001 to 006) and the Projects tab's
 * register and largest price effects (docs/modules/ui/spec.md UI-PROJ-002, 003).
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProjectCards } from "../src/app/components/ProjectCards.js";
import { bundledAppState } from "../src/app/southlake.js";
import { Decimal } from "../src/calc/decimal.js";
import { escalatorLookup } from "../src/calc/escalators.js";
import { parameterLookup } from "../src/calc/parameters.js";
import { inputNodeId } from "../src/calc/nodes/inputs.js";
import { PROJECT_IMPACTS } from "../src/calc/nodes/projectImpacts.js";
import { applyProjects, projectClassName, projectOpex, PROJECTS, readProjects, withProjectTables } from "../src/calc/projects.js";
import { createEngineHost, type MixesMessage, type WorkerMessage } from "../src/app/engineHost.js";
import { blankForm, formProject, testMixes, testResult, WITH_TEST } from "../src/app/projectTest.js";
import { modelNodes } from "../src/calc/registry.js";
import { REVALUATIONS } from "../src/calc/revaluations.js";
import type { ModelState } from "../src/contracts/state.js";
import type { Column, Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { filterRegister, liveFilters, pricedPeriods, projectCode, projectPriceData, projectRegister, registerByPlan, registerFilterDefs, shortSpend } from "../src/graphing/projectRegister.js";
import { toModelState } from "../src/state/app.js";

type Row = Record<string, string | number | null>;
function table(name: string, rows: Row[], facts: string[] = []): Table {
  const names = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const columns: Column[] = names.map((n) => (facts.includes(n) ? { name: n, role: "fact", type: "decimal" } : { name: n, role: "dimension", type: "string" }));
  return { name, columns, rows: rows.map((r) => Object.fromEntries(names.map((n) => [n, r[n] ?? null]))) };
}
const capex = table("capex", [
  { Version: "Base", Date: "2028-07-01", Project: "Apron", "Class group": "Airfield", "Asset class": "Taxiways", Pool: "Airfield", Amount: "100", "Commissioning date": "2030-06-30" },
  { Version: "Base", Date: "2029-07-01", Project: "Apron", "Class group": "Airfield", "Asset class": "Taxiways", Pool: "Airfield", Amount: "300", "Commissioning date": "2030-06-30" },
  { Version: "Base", Date: "2028-07-01", Project: "Gate", "Class group": "Buildings", "Asset class": "Buildings", Pool: "Terminal", Amount: "50", "Commissioning date": "2029-06-30" },
  { Version: "Lean", Date: "2028-07-01", Project: "Apron", "Class group": "Airfield", "Asset class": "Taxiways", Pool: "Airfield", Amount: "0", "Commissioning date": "2030-06-30" },
], ["Amount"]);
const classes = table("asset_classes", [
  { "Class group": "Airfield", "Asset class": "Taxiways", "Life years": 35, Method: "Straight line", Revalued: "N" },
  { "Class group": "Buildings", "Asset class": "Buildings", "Life years": 50, Method: "Straight line", Revalued: "N" },
  { "Class group": "Land", "Asset class": "Land", "Life years": null, Method: "None", Revalued: "Y" },
], ["Life years"]);
const projects = (rows: Row[]) => table(PROJECTS, rows);
const state = (rows: Row[] | null, extra: Record<string, Table> = {}): ModelState => ({
  datasets: { capex, asset_classes: classes, ...(rows ? { [PROJECTS]: projects(rows) } : {}), ...extra },
  settings: {},
});

describe("projects file (covers CALC-PROJ-001)", () => {
  it("reads each project's assumptions, matching capex projects without regard to case", () => {
    const [p] = readProjects(projects([{ Project: "apron", Status: "Committed", "Life years": "40", "Opex a year": "12.5", "Opex from": "FY2031", "Revaluation method": "opening and additions" }]), capex)!;
    expect(p).toMatchObject({ project: "Apron", status: "Committed", lifeYears: 40, opexFrom: 2031, revaluationMethod: "Opening and additions" });
    expect(p!.opexAYear!.toString()).toBe("12.5");
    expect(readProjects(undefined, capex)).toBeNull();
  });
  it("names the row of each error", () => {
    const bad = (r: Row) => () => readProjects(projects([r]), capex);
    expect(() => readProjects(table(PROJECTS, [{ Project: "Apron", Colour: "red" }]), capex)).toThrow(/column Colour is not one of Project/);
    expect(bad({ Project: "" })).toThrow(/projects row 2: give the Project/);
    expect(bad({ Project: "Runway" })).toThrow(/row 2: the capex has no project called "Runway"/);
    // Inside the engine (a what-if run may remove a project) the row is left out.
    expect(readProjects(projects([{ Project: "Runway" }, { Project: "Gate" }]), capex, false)!.map((p) => p.project)).toEqual(["Gate"]);
    expect(() => readProjects(projects([{ Project: "Apron" }, { Project: "APRON" }]), capex)).toThrow(/row 3: Apron is listed twice/);
    expect(bad({ Project: "Apron", "Life years": "2.5" })).toThrow(/Life years 2.5 should be a whole number/);
    expect(bad({ Project: "Apron", "Life years": "0" })).toThrow(/Life years 0 should be a whole number/);
    expect(bad({ Project: "Apron", "Revaluation method": "Closing" })).toThrow(/Revaluation method Closing is not one of/);
    expect(bad({ Project: "Apron", "Opex a year": "lots" })).toThrow(/Opex a year lots is not a number/);
    expect(bad({ Project: "Apron", "Opex from": "next year" })).toThrow(/Opex from next year is not a financial year/);
    expect(bad({ Project: "Apron", "Commissioning date": "30/06/2030" })).toThrow(/Commissioning date 30\/06\/2030 should look like 2030-06-30/);
  });
  it("leaves a projects file with an error out, with the error on it, and prices the capex as it is", () => {
    const app = bundledAppState("ridgeway");
    const src = app.sources[PROJECTS]!;
    const raw = src.raw.map((r, i) => (i === 1 ? ["No such project", ...r.slice(1)] : r));
    const { model, status } = toModelState({ ...app, sources: { ...app.sources, [PROJECTS]: { ...src, raw } } });
    expect(model.datasets[PROJECTS]!.rows).toEqual([]);
    expect(status[PROJECTS]!.issues.at(-1)!.message).toMatch(/the capex has no project called "No such project"/);
    expect(toModelState(app).model.datasets[PROJECTS]!.rows.length).toBe(5);
  });
});

describe("assumptions applied to the capex (covers CALC-PROJ-002)", () => {
  it("leaves the model unchanged without a projects file", () => {
    const s = state(null);
    expect(applyProjects(s)).toBe(s);
  });
  it("moves the project's rows to its class, pool and commissioning date, and a life of its own to a copy of the class", () => {
    const out = applyProjects(state([{ Project: "Apron", "Asset class": "buildings", Pool: "Terminal", "Commissioning date": "2031-06-30", "Life years": "20" }]));
    const rows = out.datasets.capex!.rows.filter((r) => r.Project === "Apron");
    expect(rows.map((r) => [r["Class group"], r["Asset class"], r.Pool, r["Commissioning date"]])).toEqual(Array(3).fill(["Buildings", projectClassName("Buildings", 20), "Terminal", "2031-06-30"]));
    expect(out.datasets.capex!.rows.find((r) => r.Project === "Gate")).toEqual(capex.rows[2]);
    const copy = out.datasets.asset_classes!.rows.filter((r) => r["Asset class"] === "Buildings (20 years)");
    expect(copy).toEqual([{ "Class group": "Buildings", "Asset class": "Buildings (20 years)", "Life years": 20, Method: "Straight line", Revalued: "N" }]);
    // A class that is not depreciated becomes straight line with the life given.
    const land = applyProjects(state([{ Project: "Gate", "Asset class": "Land", "Life years": "30" }]));
    expect(land.datasets.asset_classes!.rows.at(-1)).toMatchObject({ "Asset class": "Land (30 years)", Method: "Straight line", "Life years": 30 });
    expect(() => applyProjects(state([{ Project: "Gate", "Asset class": "Hangars" }]))).toThrow(/Gate's asset class Hangars is not in asset_classes/);
  });
  it("adds a revaluation rule for the project after the file's own rows", () => {
    const own = table(REVALUATIONS, [{ Dimension: "All", Value: null, Index: null, Method: "None", From: null, To: null }]);
    const out = applyProjects(state([{ Project: "Apron", "Revaluation index": "CPI" }, { Project: "Gate", "Revaluation index": "None" }], { [REVALUATIONS]: own }));
    expect(out.datasets[REVALUATIONS]!.rows.map((r) => [r.Dimension, r.Value, r.Index, r.Method])).toEqual([
      ["All", null, null, "None"],
      ["Asset", "Apron", "CPI", "Opening"],
      ["Asset", "Gate", null, "None"],
    ]);
    // Without a revaluations file one is made with the project's rule alone.
    const made = applyProjects(state([{ Project: "Gate", "Revaluation method": "Opening and additions" }]));
    expect(made.datasets[REVALUATIONS]!.rows).toEqual([{ Dimension: "Asset", Value: "Gate", Index: null, Method: "Opening and additions", From: null, To: null }]);
  });
});

describe("opex a project adds (covers CALC-PROJ-003)", () => {
  const params = parameterLookup(table("p", [
    ...["Base", "Lean"].map((v) => ({ Version: v, FY: "All years", Parameter: "WACC", Value: "0.08" })),
    ...[2029, 2030, 2031, 2032, 2033].flatMap((y) => ["Base", "Lean"].map((v) => ({ Version: v, FY: `FY${y}`, Parameter: "CPI", Value: "0.02" }))),
  ], ["Value"]));
  const esc = escalatorLookup(params, undefined, undefined);
  const capexFy = table("c", capex.rows.map((r) => ({ ...r, FY: `FY${Number(String(r.Date).slice(0, 4)) + 1}` })), ["Amount"]);
  it("starts the year after commissioning and grows by its escalator, else its pool's method; none where the project totals zero", () => {
    const list = readProjects(projects([{ Project: "Apron", "Opex a year": "10", "Opex escalator": "2%" }, { Project: "Gate", "Opex a year": "4", "Opex pool": "Commercial", "Opex from": "FY2032" }]), capex)!;
    const rows = projectOpex(list, capexFy, params.versions, 2033, 6, esc, () => "CPI");
    expect(rows.map((r) => [r.version, r.project, r.pool, r.fy, r.amount.toString()])).toEqual([
      ["Base", "Apron", "Airfield", 2031, "10"],
      ["Base", "Apron", "Airfield", 2032, "10.2"],
      ["Base", "Apron", "Airfield", 2033, "10.404"],
      ["Base", "Gate", "Commercial", 2032, "4"],
      ["Base", "Gate", "Commercial", 2033, "4.08"],
    ]);
    // A manual pool's method is Flat.
    const flat = projectOpex(list.slice(1), capexFy, ["Base"], 2033, 6, esc, () => "manual");
    expect(flat.map((r) => r.amount.toString())).toEqual(["4", "4"]);
  });
  it("joins the opex forecast as a Capex projects line in the Ridgeway demo", () => {
    const e = new Engine(modelNodes(ridgeway.datasets));
    expect(e.run(ridgeway).errors).toEqual({});
    const lines = e.result("opex_forecast").rows.filter((r) => r.Division === "Capex projects" && r.Version === "Major redevelopment");
    expect(lines.slice(0, 2).map((r) => [r.Department, r["Cost centre"], r.Pool, r.FY])).toEqual([
      ["4.2.02 Terminal extension", "4.2.02 Terminal extension", "Floorplate", "FY2033"],
      ["4.2.02 Terminal extension", "4.2.02 Terminal extension", "Floorplate", "FY2034"],
    ]);
    expect(lines[0]!.Amount).toBe("650");
    expect(new Decimal(String(lines[1]!.Amount)).gt(650)).toBe(true);
    // Minimal capex has no terminal programme, so no line.
    expect(e.result("opex_forecast").rows.some((r) => r.Division === "Capex projects" && r.Version === "Minimal capex")).toBe(false);
  });
});

const ridgeway = toModelState(bundledAppState("ridgeway")).model;
function ridgewayRun() {
  const e = new Engine(modelNodes(ridgeway.datasets));
  expect(e.run(ridgeway).errors).toEqual({});
  return e;
}

describe("project impacts (covers CALC-PROJ-004, CALC-PROJ-005, CALC-PROJ-006)", () => {
  const e = ridgewayRun();
  const impacts = e.result(PROJECT_IMPACTS);
  const roll = e.result("asset_roll");
  const params = parameterLookup(e.result(inputNodeId("parameters")));
  const V = "Major redevelopment";
  const row = (project: string, fy: string) => impacts.rows.find((r) => r.Version === V && r.Project === project && r.FY === fy)!;
  const d = (v: unknown) => new Decimal(String(v ?? "0"));

  it("builds each project's revenue requirement from its own asset lines, opex, return and tax (CALC-PROJ-004)", () => {
    const P = "4.2.02 Terminal extension";
    const r = row(P, "FY2034");
    const lines = roll.rows.filter((x) => x.Version === V && x.Asset === P && x.FY === "FY2034" && x.Source === "Capital plan");
    const sum = (c: string) => lines.reduce((s, x) => s.plus(d(x[c])), new Decimal(0));
    expect(r.Plan).toBe("Terminal Programme");
    expect(r.Status).toBe("Committed");
    expect(d(r["Opening value"]).eq(sum("Opening"))).toBe(true);
    expect(d(r.Depreciation).eq(sum("Depreciation"))).toBe(true);
    const wacc = params.need(V, "FY2034", "WACC");
    expect(d(r["Return on capital"]).eq(wacc.times(sum("Opening")))).toBe(true);
    const t = params.get(V, "FY2034", "Tax rate") ?? new Decimal(0);
    const notional = params.get(V, "FY2034", "Notional interest");
    const interest = notional?.isZero() ? new Decimal(0) : (params.get(V, "FY2034", "Leverage") ?? new Decimal(0)).times(params.get(V, "FY2034", "Cost of debt") ?? 0).times(sum("Opening"));
    const tax = t.dividedBy(new Decimal(1).minus(t)).times(d(r["Return on capital"]).minus(d(r.Revaluation)).minus(interest).plus(d(r.Depreciation)).minus(sum("Tax depreciation")));
    expect(d(r.Tax).minus(tax).abs().lt("1e-9")).toBe(true);
    expect(d(r["Revenue requirement"]).minus(d(r.Opex).plus(d(r.Depreciation)).minus(d(r.Revaluation)).plus(d(r["Return on capital"])).plus(d(r.Tax))).abs().lt("1e-20")).toBe(true);
    expect(d(r.Opex).gt(650)).toBe(true);
    // Spend is the capex by spend year; a project with nothing in the version has no rows.
    const spend = impacts.rows.filter((x) => x.Version === V && x.Project === P).reduce((s, x) => s.plus(d(x.Spend)), new Decimal(0));
    const cap = e.result(inputNodeId("capex")).rows.filter((x) => x.Version === V && x.Project === P).reduce((s, x) => s.plus(d(x.Amount)), new Decimal(0));
    expect(spend.eq(cap)).toBe(true);
    expect(impacts.rows.some((x) => x.Version === "Minimal capex" && x.Project === P)).toBe(false);
  });
  it("applies the file's life and revaluation to the project's lines (CALC-PROJ-002 end to end)", () => {
    const taxiway = roll.rows.filter((x) => x.Version === V && x.Asset === "4.1.01 Apron and taxiway link" && x.FY === "FY2033");
    expect(taxiway.length).toBeGreaterThan(0);
    for (const x of taxiway) expect([String(x["Asset class"]), String(x["Useful life"])]).toEqual([expect.stringMatching(/ \(50 years\)$/), "50"]);
    expect(d(row("4.2.03 Gate lounge expansion", "FY2036").Revaluation).gt(0)).toBe(true);
    expect(d(row("4.2.01 Check-in hall upgrade", "FY2032").Revaluation).isZero()).toBe(true);
  });
  it("charges the share of each pool the charges recover, per passenger (CALC-PROJ-005)", () => {
    // Commercial capex (the forecourt and ground transport) is carried by no charge.
    const commercial = row("4.3.01 Forecourt and ground transport", "FY2032");
    expect(d(commercial["Revenue requirement"]).gt(0)).toBe(true);
    expect(d(commercial["Charged revenue requirement"]).isZero()).toBe(true);
    const r = row("4.2.02 Terminal extension", "FY2034");
    const pax = e.result(inputNodeId("traffic")).rows.filter((x) => x.Version === V && x.FY === "FY2034").reduce((s, x) => s.plus(d(x.Passengers)), new Decimal(0));
    expect(d(r["Per passenger"]).eq(d(r["Charged revenue requirement"]).times(1000).dividedBy(pax))).toBe(true);
    expect(d(r["Charged revenue requirement"]).lt(d(r["Revenue requirement"]))).toBe(true);
  });
  it("gives every year of a period the period's charged requirement over its passengers (CALC-PROJ-006)", () => {
    const P = "4.2.01 Check-in hall upgrade";
    const years = impacts.rows.filter((x) => x.Version === V && x.Project === P && x.Period === "PSE5");
    expect(years.map((x) => x.FY)).toEqual(["FY2029", "FY2030", "FY2031", "FY2032", "FY2033"]);
    const pax = e.result(inputNodeId("traffic")).rows.filter((x) => x.Version === V && years.some((y) => y.FY === x.FY)).reduce((s, x) => s.plus(d(x.Passengers)), new Decimal(0));
    const charged = years.reduce((s, x) => s.plus(d(x["Charged revenue requirement"])), new Decimal(0));
    for (const y of years) expect(d(y["Period average per passenger"]).eq(charged.times(1000).dividedBy(pax))).toBe(true);
    expect(row(P, "FY2039")["Period average per passenger"]).toBeNull(); // after the last pricing period
  });

  it("lists the register largest spend first with its assumptions and period prices (covers UI-PROJ-002)", () => {
    const reg = projectRegister(impacts, e.result(inputNodeId("capex")), e.result(inputNodeId("asset_classes")), V)!;
    expect(reg.periods).toEqual(["PSE4", "PSE5", "PSE6"]);
    const spends = reg.lines.map((l) => Number(l.spend));
    expect(spends).toEqual([...spends].sort((a, b) => b - a));
    const taxiway = reg.lines.find((l) => l.project === "4.1.01 Apron and taxiway link")!;
    expect(taxiway).toMatchObject({ plan: "Terminal Programme", status: "Proposed", assetClass: "Lighting (50 years), Taxiways & Aprons (50 years)", life: "50", pool: "Airfield", commissioned: "FY2032", revaluation: "As its class" });
    expect(reg.lines.find((l) => l.project === "4.2.03 Gate lounge expansion")!.revaluation).toBe("CPI, Opening");
    expect(reg.lines.find((l) => l.project === "4.2.02 Terminal extension")!.opex).toBe("650");
    const stage1 = impacts.rows.find((x) => x.Version === V && x.Project === "4.2.01 Check-in hall upgrade" && x.Period === "PSE5")!;
    expect(reg.lines.find((l) => l.project === "4.2.01 Check-in hall upgrade")!.perPassenger.PSE5).toBe(new Decimal(String(stage1["Period average per passenger"])).toString());
    expect(projectRegister(impacts, undefined, undefined, "No such version")).toBeNull();
  });
  it("groups the register by plan as compact rows for a phone (covers UI-PROJ-005)", () => {
    const reg = projectRegister(impacts, e.result(inputNodeId("capex")), e.result(inputNodeId("asset_classes")), V)!;
    const groups = registerByPlan(reg);
    expect(groups.map((g) => g.plan).sort()).toEqual([...new Set(reg.lines.map((l) => l.plan))].sort());
    expect(groups.flatMap((g) => g.lines).length).toBe(reg.lines.length);
    const spends = groups.map((g) => Number(g.spend));
    expect(spends).toEqual([...spends].sort((a, b) => b - a));
    for (const g of groups) {
      expect(d(g.spend).eq(g.lines.reduce((s, l) => s.plus(l.spend), new Decimal(0)))).toBe(true);
      for (const p of reg.periods) expect(d(g.perPassenger[p] ?? "0").toFixed(12)).toBe(g.lines.reduce((s, l) => s.plus(l.perPassenger[p] ?? "0"), new Decimal(0)).toFixed(12));
    }
    const columns = pricedPeriods(reg);
    expect(columns).toEqual(reg.periods.filter((p) => reg.lines.some((l) => Number(l.perPassenger[p] ?? 0) !== 0)));
    const html = renderToStaticMarkup(createElement(ProjectCards, { reg }));
    expect(html).toContain("<small>4.2.02</small><b>Terminal extension</b>");
    for (const p of reg.periods) expect(html.includes(`<small>${p} $/pax</small>`), p).toBe(columns.includes(p));
    // The name stays while the figures slide.
    expect(readFileSync("src/app/styles.css", "utf8")).toMatch(/\.project-name \{ position: sticky; left: 0;/);
    expect(html.match(/<details/g)!.length).toBe(reg.lines.length);
    expect(html).toContain("<dt>Pool</dt><dd>Airfield</dd>");
  });
  it("splits a project's code from its name and shortens spend (covers UI-PROJ-005)", () => {
    expect(projectCode("1.1.07a Check-in Upgrade")).toEqual({ code: "1.1.07a", name: "Check-in Upgrade" });
    expect(projectCode("FA001420 Land - Lot 6")).toEqual({ code: "FA001420", name: "Land - Lot 6" });
    for (const n of ["Apron", "2030 runway works", "FY2030 renewals", "1.1.02"]) expect(projectCode(n)).toEqual({ code: "", name: n });
    expect([shortSpend("125040"), shortSpend("450"), shortSpend("0")]).toEqual(["$125.0m", "$450k", "$0k"]);
  });
  it("keeps the projects that match a search and every filter (covers UI-PROJ-006)", () => {
    const reg = projectRegister(impacts, e.result(inputNodeId("capex")), e.result(inputNodeId("asset_classes")), V, e.result("allocation"))!;
    const names = (search: string, filters: Record<string, string[]> = {}) => filterRegister(reg, search, filters).lines.map((l) => l.project);
    expect(filterRegister(reg, " ", {})).toBe(reg);
    expect(names("EXTENSION terminal")).toContain("4.2.02 Terminal extension");
    expect(names("4.2.02")).toEqual(["4.2.02 Terminal extension"]);
    expect(names("no such project")).toEqual([]);
    const defs = registerFilterDefs(reg);
    expect(defs.map((d) => d.column)).toEqual(["Plan", "Allocator (pool)", "End point", "Group", "Stream", "Class group", "Asset class", "Status", "Commissioned"]);
    // A project of two asset classes is found by either.
    for (const c of ["Lighting (50 years)", "Taxiways & Aprons (50 years)"]) expect(names("", { "Asset class": [c] })).toContain("4.1.01 Apron and taxiway link");
    // By allocator, and by the end points it shares costs to.
    expect(filterRegister(reg, "", { "Allocator (pool)": ["Airfield"] }).lines).toEqual(reg.lines.filter((l) => l.pool.split(", ").includes("Airfield")));
    expect(names("", { "End point": ["Airfield turboprop"] })).toContain("4.1.01 Apron and taxiway link");
    expect(names("", { "End point": ["Airfield turboprop"] }).length).toBeLessThan(reg.lines.length);
    const both = filterRegister(reg, "", { Status: ["Committed"], Plan: ["Terminal Programme"] });
    expect(both.lines.length).toBeGreaterThan(0);
    expect(both.lines).toEqual(reg.lines.filter((l) => l.status === "Committed" && l.plan === "Terminal Programme"));
    expect(both.periods).toEqual(reg.periods);
    expect(registerByPlan(both)[0]!.spend).toBe(both.lines.reduce((s, l) => s.plus(l.spend), new Decimal(0)).toString());
    expect(names("", { Status: [] })).toEqual([]);
    expect(liveFilters(defs, { Status: ["Gone"], Plan: ["Terminal Programme", "Gone"], "End point": [] })).toEqual({ Plan: ["Terminal Programme", "Gone"], "End point": [] });
    // A heading every project shares has no filter.
    expect(registerFilterDefs(both).map((d) => d.column)).not.toContain("Status");
    expect(readFileSync("src/app/components/next/next.css", "utf8")).toMatch(/\.next-glance :is\([^)]*\.register-tools\) \{ display: none; \}/);
  });
  it("folds a plan's projects under its heading, the totals staying (covers UI-PROJ-007)", () => {
    const reg = projectRegister(impacts, e.result(inputNodeId("capex")), e.result(inputNodeId("asset_classes")), V)!;
    const groups = registerByPlan(reg), shut = groups[0]!;
    const draw = (folded: Set<string>) => renderToStaticMarkup(createElement(ProjectCards, { reg, folded }));
    const open = draw(new Set()), html = draw(new Set([shut.plan]));
    expect(open).not.toContain('aria-expanded="false"');
    expect(html.match(/aria-expanded="false"/g)!.length).toBe(1);
    expect(html.match(/<details/g)!.length).toBe(reg.lines.length - shut.lines.length);
    expect(html).toContain(`${shut.lines.length} project`);
    expect(html).toContain(`<small>Spend</small>${shortSpend(shut.spend)}`);
  });
  it("draws the 15 projects adding most, a bar per period (covers UI-PROJ-003)", () => {
    const reg = projectRegister(impacts, e.result(inputNodeId("capex")), e.result(inputNodeId("asset_classes")), V)!;
    const data = projectPriceData(reg)!;
    expect(data.categories.length).toBe(15);
    expect(data.series.map((s) => s.name)).toEqual(["PSE4", "PSE5", "PSE6"]);
    const sums = data.categories.map((_, i) => data.series.reduce((s, x) => s + Number(x.values[i] ?? 0), 0));
    expect(sums).toEqual([...sums].sort((a, b) => b - a));
    expect(projectPriceData(null)).toBeNull();
    // A phone's chart: the five largest, then every other project as one bar that adds to the rest.
    const small = projectPriceData(reg, 5, true)!;
    expect(small.categories.slice(0, 5)).toEqual(data.categories.slice(0, 5));
    expect(small.categories[5]).toBe(`Other (${reg.lines.length - 5})`);
    const all = projectPriceData(reg, reg.lines.length)!;
    for (const s of small.series) {
      const whole = all.series.find((x) => x.name === s.name)!.values.reduce((t, v) => t + Number(v ?? 0), 0);
      expect(s.values.reduce((t, v) => t + Number(v ?? 0), 0)).toBeCloseTo(whole, 6);
    }
  });
});

describe("Ridgeway without the projects file", () => {
  it("prices the Minimal versions the same with and without it (CALC-PROJ-002)", () => {
    const run = (s: ModelState) => { const e = new Engine(modelNodes(s.datasets)); expect(e.run(s).errors).toEqual({}); return e.result("average_price").rows.filter((r) => String(r.Version).startsWith("Minimal")); };
    const app = bundledAppState("ridgeway");
    const without = run(toModelState({ ...app, sources: Object.fromEntries(Object.entries(app.sources).filter(([k]) => k !== PROJECTS)) }).model);
    expect(JSON.stringify(run(ridgeway))).toBe(JSON.stringify(without));
  }, 120_000); // two full Ridgeway runs (sixteen years, three periods)
});

describe("test a project without a file (covers CALC-PROJ-007, CALC-SANDBOX-003, UI-PROJ-004)", () => {
  it("gives a model with capex projects empty projects and revaluations tables that change no result", () => {
    const app = bundledAppState("portcalder");
    const model = toModelState(app).model;
    expect(model.datasets.projects!.rows).toEqual([]);
    expect(model.datasets.revaluations!.rows).toEqual([]);
    expect(withProjectTables({ datasets: {}, settings: {} }).datasets).toEqual({});
    const run = (s: ModelState) => { const e = new Engine(modelNodes(s.datasets)); expect(e.run(s).errors).toEqual({}); return JSON.stringify(e.result("average_price").rows); };
    const { projects: _p, revaluations: _r, ...rest } = model.datasets;
    expect(run(model)).toBe(run({ ...model, datasets: rest }));
  });
  it("reads the form, naming each problem", () => {
    const form = { ...blankForm("Buildings / Buildings", "Floorplate"), name: "Hangar", spend: { 2029: "1,000", 2030: "500" }, opex: "40", revaluation: "CPI" };
    expect(formProject(form, ["Gate"])).toEqual({ problems: [], project: { project: "Hangar", classGroup: "Buildings", assetClass: "Buildings", pool: "Floorplate", commissioningFY: 2030, spend: [{ fy: 2029, amount: "1000" }, { fy: 2030, amount: "500" }], opexAYear: "40", revaluation: "CPI" } });
    expect(formProject({ ...form, name: "gate" }, ["Gate"]).problems).toEqual(['The capex already has a project called "gate"']);
    expect(formProject({ ...form, spend: {} }, []).problems).toEqual(["Enter its spend in at least one year"]);
    expect(formProject({ ...form, spend: { 2029: "lots" }, life: "2.5", opex: "-1" }, []).problems).toEqual(['Spend "lots" in FY2029 is not an amount', "Enter its spend in at least one year", 'Life "2.5" is not a whole number of years', 'Opex "-1" is not an amount']);
    expect(formProject({ ...form, commissioned: "2029" }, []).problems).toEqual(["Commissioned in FY2029, before its last spend in FY2030"]);
  });
  it("prices the version with the project, its opex and revaluation, and shows its own price and the change", async () => {
    const model = ridgeway;
    const V = "Minimal capex";
    const tp = formProject({ ...blankForm("Buildings / Buildings", "Floorplate"), name: "Hangar", spend: { 2029: "8000" }, opex: "100", revaluation: "CPI" }, []).project!;
    const messages: WorkerMessage[] = [];
    const handle = createEngineHost({ post: (m) => messages.push(m), pause: async () => {}, now: () => 0 });
    await handle({ type: "mix", id: 1, channel: "project-test", model, mixes: testMixes(V, tp), nodes: ["project_impacts", "average_price", "opex_forecast", "asset_roll"] });
    const done = messages.at(-1) as MixesMessage;
    expect(done.error).toBeUndefined();
    const res = done.runs[0]!.results;
    // CALC-SANDBOX-003: its opex from the year after commissioning, and its revaluation by CPI.
    expect(res.opex_forecast!.rows.find((r) => r.Version === WITH_TEST && r["Cost centre"] === "Hangar" && r.FY === "FY2030")!.Amount).toBe("100");
    expect(new Decimal(String(res.asset_roll!.rows.find((r) => r.Version === WITH_TEST && r.Asset === "Hangar" && r.FY === "FY2031")!.Revaluation)).gt(0)).toBe(true);
    const own = ridgewayRun();
    const result = testResult(V, "Hangar", own.result("average_price"), res)!;
    expect(result.periods.map((p) => p.period)).toEqual(["PSE4", "PSE5", "PSE6"]);
    // PSE4's prices are fixed (Ridgeway's past_prices), so the project only moves the later periods
    for (const p of result.periods.filter((x) => x.period !== "PSE4")) {
      expect(new Decimal(p.own!).gt(0)).toBe(true);
      expect(new Decimal(p.change!).eq(new Decimal(p.with!).minus(p.without!))).toBe(true);
      expect(new Decimal(p.change!).gt(0)).toBe(true);
    }
    expect(result.byYear.series.map((s) => s.name)).toEqual(["The project on its own", "Change in the average price"]);
    expect(new Decimal(result.charged).lte(result.requirement)).toBe(true);
    expect(testResult(V, "Nothing", own.result("average_price"), res)).toBeNull();
  });
});

describe("projects that differ by option (covers CALC-PROJ-008)", () => {
  it("gives one option its own project life, leaving the others as they were", () => {
    const app = bundledAppState("ridgeway");
    const src = app.sources;
    const addColumn = (raw: string[][], name: string, value: (r: string[], i: number) => string) => raw.map((r, i) => [...r, i === 0 ? name : value(r, i)]);
    const projects = addColumn(src.projects!.raw, "Version", () => "Actuals");
    projects.push(projects[0]!.map((h) => (h === "Project" ? "4.1.01 Apron and taxiway link" : h === "Life years" ? "80" : h === "Version" ? "Long taxiway" : "")));
    const pricingsRaw = src.pricings!.raw;
    const nameCol = pricingsRaw[0]!.indexOf("Pricing");
    const pricings = addColumn(pricingsRaw, "Projects", (r) => (r[nameCol] === "Major high growth" ? "Long taxiway" : ""));
    const versions = [...src.versions!.raw, ["Long taxiway", "Actuals", "Parallel taxiway at 80 years", ""]];
    const marked = (s: typeof src.projects, name: string, role: "version" | "attribute") => ({ ...s!.marking, columns: [...s!.marking.columns, { name, role, type: "string" as const }] });
    const changed = { ...app, sources: { ...src,
      projects: { ...src.projects!, raw: projects, marking: marked(src.projects, "Version", "version") },
      pricings: { ...src.pricings!, raw: pricings, marking: marked(src.pricings, "Projects", "attribute") },
      versions: { ...src.versions!, raw: versions },
    } };
    const { model, status } = toModelState(changed);
    expect(Object.values(status).flatMap((x) => x.issues.filter((i) => i.level === "error"))).toEqual([]);
    const capexClass = (v: string) => [...new Set(model.datasets.capex!.rows.filter((r) => r.Version === v && r.Project === "4.1.01 Apron and taxiway link").map((r) => String(r["Asset class"])))];
    expect(capexClass("Major high growth").length).toBeGreaterThan(0);
    expect(capexClass("Major high growth").every((c) => c.endsWith("(80 years)"))).toBe(true);
    expect(capexClass("Major redevelopment").every((c) => c.endsWith("(50 years)"))).toBe(true);
    const e = new Engine(modelNodes(model.datasets));
    e.run(model);
    const dep = (v: string) => e.result(PROJECT_IMPACTS).rows.filter((r) => r.Version === v && r.Project === "4.1.01 Apron and taxiway link").reduce((s, r) => s.plus(String(r.Depreciation ?? 0)), new Decimal(0));
    expect(dep("Major high growth").lt(dep("Major redevelopment"))).toBe(true);
    // Without a pricings file a Version column is an error.
    expect(() => applyProjects({ datasets: { capex: model.datasets.capex!, projects: { ...model.datasets.projects! } }, settings: {} })).toThrow(/needs a pricings file/);
  }, 120_000);
});
