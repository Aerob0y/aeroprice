/** The Costs page (UI-PG-COST-001 to 008), on Ridgeway Alpine run through the engine. */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CostsPage } from "../src/app/components/pages/CostsPage.js";
import { allCosts, average, chargedEach, chargedShare, costFact, costSeries, divisionLines, perPassenger, type CostCut } from "../src/app/pages/costs.js";
import { drawnYears, yearSums, YOURS } from "../src/app/pages/passengers.js";
import { emptyTrial, pricedPeriods, setDivision, trialMix, type Trial } from "../src/app/pages/trial.js";
import type { Workspace } from "../src/app/pages/workspace.js";
import { bundledAppState } from "../src/app/southlake.js";
import { shiftGrowth, TRIAL, trialBase } from "../src/app/tryIt.js";
import { modelNodes } from "../src/calc/registry.js";
import { mixState } from "../src/calc/versions.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { runMix } from "../src/engine/mix.js";
import { toModelState } from "../src/state/app.js";

const SHOWN = "Minimal capex", OTHER = "Last plan", BUILDS = "Major redevelopment";
const { model, raw } = toModelState(bundledAppState("ridgeway")), engine = new Engine(modelNodes(model.datasets));
engine.run(model);
const results = Object.fromEntries(["opex_forecast", "opex_per_passenger", "opex_share", "input:traffic", "average_price"].map((id) => [id, engine.result(id)])) as Record<string, Table>;
const forecast = results.opex_forecast!, each = results.opex_per_passenger!, periods = pricedPeriods(results.average_price, SHOWN), years = drawnYears(periods, forecast, SHOWN);
const side = (v: string) => ({ name: v, costs: allCosts(forecast, v, years), passengers: yearSums(results["input:traffic"], v, "Passengers", years) });
const own = side(SHOWN), theirs = side(OTHER), divisions = divisionLines(forecast, SHOWN, years);
const near = (a: readonly (number | null)[], b: readonly (number | null)[]) => a.forEach((v, i) => expect(v!).toBeCloseTo(b[i]!, 6));
const tryOut = (trial: Trial) => { const r = runMix(engine, model, trialMix(model, SHOWN, trial)!, mixState); expect(r.errors).toEqual({}); return r.results as Record<string, Table>; };
const after = (r: Record<string, Table>) => ({ costs: allCosts(r.opex_forecast, TRIAL, years), passengers: yearSums(r.opex_per_passenger, TRIAL, "Passengers", years) });
const series = (cut: CostCut, trial: ReturnType<typeof after> | null = null) => costSeries(forecast, SHOWN, years, cut, divisions, own, theirs, trial);
const ws = (over: Partial<Workspace> = {}): Workspace => ({ results, model, raw, shown: SHOWN, against: OTHER, nameOf: (s: string) => s, periods, trial: emptyTrial, setTrial: () => undefined, want: () => () => undefined, go: () => undefined, tried: { results: null, busy: false, error: null }, ctx: {}, readOnly: false, presenting: false, ...over }) as unknown as Workspace;
const page = (over?: Partial<Workspace>) => html(<CostsPage ws={ws(over)} />), text = (s: string) => s.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
const css = readFileSync("src/app/components/pages/costs.css", "utf8"), source = readFileSync("src/app/components/pages/CostsPage.tsx", "utf8");

describe("Costs", () => {
  it("opens with what the airport costs to run in one sentence (covers UI-PG-COST-001)", () => {
    expect(page().replace(/<[^>]+>/g, "")).toContain("Running the airport costs $33.2m in FY26, rising to $54.4m by FY38, $14.01 a passenger.");
    expect(costFact(["FY2026", "FY2027"], [2, 1], [1e5, null])).toEqual({ from: { year: "FY2026", value: "2.0" }, to: { year: "FY2027", value: "1.0", how: "falling to" }, each: null });
    expect(costFact([], [], [])).toBeNull();
  });

  it("draws the engine's running costs with the compared total dashed (covers UI-PG-COST-002)", () => {
    const total = (v: string) => years.map((fy) => results.opex_share!.rows.filter((r) => r.Version === v && r.FY === fy).reduce((a, r) => a + Number(r["Total opex"]), 0) / 1e3);
    const [mine, other] = series("total");
    expect([mine!.role, other!.role, other!.name]).toEqual(["shown", "against", OTHER]);
    near(mine!.values, total(SHOWN));
    near(other!.values, total(OTHER));
  });

  it("opens by division and is cut four ways, parts adding up and names keeping their colour (covers UI-PG-COST-003)", () => {
    expect(page()).toMatch(/aria-label="Cut by".*aria-pressed="false">Total<.*aria-pressed="true">Division<.*>Cost pool<.*>Per passenger</);
    for (const cut of ["division", "pool", "per"] as const) {
      const parts = series(cut).filter((s) => s.role === "part");
      near(years.map((_, i) => parts.reduce((a, s) => a + (s.values[i] ?? 0), 0)), cut === "per" ? perPassenger(own.costs, own.passengers) : own.costs);
      expect(new Set(parts.map((s) => s.color)).size).toBe(parts.length);
    }
    const colour = (cut: CostCut, name: string) => series(cut).find((s) => s.name === name)!.color;
    for (const name of ["Corporate", "Commercial"]) expect(colour("pool", name)).toBe(colour("division", name));
    near(series("per").at(-1)!.values, perPassenger(theirs.costs, theirs.passengers));
  });

  it("lists each division with its average cost and a stepper, and takes one out (covers UI-PG-COST-004)", () => {
    expect(divisions.map((d) => d.name)).toEqual(["Operations", "Corporate", "Commercial"]);
    expect(divisions.reduce((a, d) => a + average(d.values), 0)).toBeCloseTo(average(own.costs), 6);
    const out = page();
    expect(text(out)).toMatch(/All running costs\|43\.9\|.*Operations\|Take out\|30\.4\|.*Corporate\|Take out\|10\.0\|.*Commercial\|Take out\|3\.4\|/);
    for (const d of ["All running costs", "Operations"]) expect(out).toMatch(new RegExp(`aria-label="${d}: down 1%".*aria-label="${d}: up 1%"`));
    const trial = setDivision(emptyTrial, "Corporate", -100), r = tryOut(trial), gone = page({ trial, tried: { results: r, busy: false, error: null } });
    expect(divisionLines(r.opex_forecast, TRIAL, years).map((d) => d.name)).toEqual(["Operations", "Commercial"]);
    near(after(r).costs, own.costs.map((v, i) => v! - divisions[1]!.values[i]!));
    expect(text(gone)).toMatch(/Corporate\|Put back\|0\.0\|was 10\.0/);
    expect(gone).toMatch(/value="−100%"/);
    expect(source).toContain("LEAST = -100, MOST = 100");
    expect(css).toMatch(/\.pg-costs-rows \{[^}]*overflow-y: auto/);
    expect(source.match(/render: \(small\) => figure\(/g)).toHaveLength(3);
  });

  it("draws the trial's total when costs or passengers move it, and not for the return (covers UI-PG-COST-005)", () => {
    const line = (t: Trial) => series("division", after(tryOut(t))).find((s) => s.role === "trial");
    near(line({ ...emptyTrial, costs: 5 })!.values, own.costs.map((v) => v! * 1.05));
    const base = trialBase(model, SHOWN, results.average_price, ["FY2025"])!, more = line({ ...emptyTrial, growth: shiftGrowth(base, {}, 1) })!;
    expect(more.name).toBe(YOURS);
    expect(more.values.at(-1)!).toBeGreaterThan(own.costs.at(-1)!);
    expect(line({ ...emptyTrial, wacc: 0.25 })).toBeUndefined();
    const trial = { ...emptyTrial, costs: 5 }, busy = page({ trial, tried: { results: tryOut(trial), busy: true, error: null } });
    expect(busy).toMatch(/class="pg-costs" aria-busy="true"/);
    expect(busy).toContain(`data-series="${YOURS}"`);
    expect(busy).toMatch(new RegExp(`<path class="pg-stale"[^>]*data-series="${YOURS}"`));
    expect(page({ trial, tried: { results: tryOut(trial), busy: false, error: null } })).not.toContain("pg-stale");
    expect(css).toMatch(/\[aria-busy="true"\] \.pg-costs-now \{ opacity/);
    // An answer to changes since taken off is not drawn.
    expect(page({ tried: { results: tryOut(trial), busy: false, error: null } })).not.toContain(YOURS);
  });

  it("shows what airlines are charged per passenger and as a share, as the engine has them (covers UI-PG-COST-006)", () => {
    near(chargedEach(each, SHOWN, years), years.map((fy) => Number(each.rows.find((r) => r.Version === SHOWN && r.FY === fy)!["Opex per passenger"])));
    const share = results.opex_share!.rows.filter((r) => r.Version === SHOWN);
    near(chargedShare(each, SHOWN, years, own.costs), years.map((fy) => { const at = share.filter((r) => r.FY === fy), add = (c: string) => at.reduce((a, r) => a + Number(r[c]), 0); return (add("Priced opex") / add("Total opex")) * 100; }));
    for (const t of ["Charged to airlines per passenger", "Share charged to airlines"]) expect(page()).toContain(`aria-label="Show ${t} large"`);
  });

  it("sends the costs projects bring to Projects (covers UI-PG-COST-007)", () => {
    expect(divisionLines(forecast, BUILDS, years).filter((d) => d.fromProjects).map((d) => d.name)).toEqual(["New projects"]);
    const out = page({ shown: BUILDS });
    expect(text(out)).toMatch(/New projects\|0\.3\|Projects\|/);
    expect(out).not.toMatch(/New projects: up|Take out New projects/);
    expect(source).toContain('ws.go("pg:projects")');
  });

  it("is as tall as the page's area and draws with nothing compared or no prices (covers UI-PG-COST-008)", () => {
    expect(css).toMatch(/\.pg-costs \{[^}]*height: calc\(var\(--pg-h, 100vh\) - 40px\)/);
    expect(page({ against: null })).not.toContain("against");
    expect(page({ results: { "input:traffic": results["input:traffic"]!, opex_forecast: forecast }, periods: [] })).toContain("Operations");
    expect(text(page({ results: {}, periods: [], shown: "Nobody", against: null }))).toContain("No figures");
    expect(source).toContain("!ws.readOnly && !ws.presenting");
  });
});
