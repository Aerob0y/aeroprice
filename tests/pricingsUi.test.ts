/** Pricings in the app: the grouped picker, Made of, swaps, renames, base case and starting a pricings file. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { applyEdit, toModelState, type AppState, type Edit } from "../src/state/app.js";
import { bundledAppState } from "../src/app/southlake.js";
import { compareEdits, copyEdits, freshName, inputChoices, madeOf, makeBaseEdits, newOptionEdits, pathEdits, planEdits, pricingGroups, pricingsOf, renameEdits, showEdits, startPricingsSource, swapEdits, waccText } from "../src/app/pricings.js";
import { saveWhatIfEdits } from "../src/app/capexWhatIf.js";
import { reviewerModel } from "../src/app/share.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { VersionsPage } from "../src/app/components/Pricings.js";
import { addPlanEdits } from "../src/app/periodPlans.js";

const AT = "2026-12-14T00:00:00Z";
const run = (s: AppState, edits: Edit[]) => edits.reduce((x, e) => applyEdit(x, e, AT), s);
const pricingRow = (s: AppState, name: string) => {
  const raw = s.sources.pricings!.raw;
  const h = raw[0]!;
  const r = raw.find((x) => x[h.indexOf("Pricing")] === name);
  return r ? Object.fromEntries(h.map((c, i) => [c, r[i]])) : undefined;
};

describe("pricings in the app", () => {
  const ridgeway = bundledAppState("ridgeway");
  const { model, raw } = toModelState(ridgeway);

  it("groups the picker as base case, options and past pricings (covers UI-PRICING-001)", () => {
    const shown = model.datasets.versions!.rows.map((r) => String(r.Version));
    expect(pricingGroups(model.datasets.versions, [...shown, "Elsewhere"])).toEqual([
      { label: "Base case", options: ["Minimal capex"] },
      { label: "Options", options: ["Minimal high growth", "Minimal negative growth", "Major redevelopment", "Major high growth", "Major negative growth", "Major on last plan traffic", "Major tilted overall", "Major tilted per asset"] },
      { label: "Past pricings", options: ["Last plan"] },
      { label: "Other", options: ["Elsewhere"] },
    ]);
    // Versions that are not pricings are not grouped.
    expect(pricingGroups(raw.datasets.versions, ["Actuals"])).toBeNull();
  });

  it("lists what a pricing is made of, with the versions that hold each input (covers UI-PRICING-002)", () => {
    const lines = madeOf(raw, "Major on last plan traffic");
    expect(lines.map((l) => [l.column, l.version])).toEqual([
      ["Opex", "Major redevelopment"], ["Capex", "Major redevelopment"], ["Traffic", "Last plan"], ["Parameters", "Minimal capex"], ["Other inputs", "Major redevelopment"],
    ]);
    expect(lines[1]!.choices).toEqual(["Minimal capex", "Major redevelopment", "Last plan"]);
    expect(madeOf(raw, "No such pricing")).toEqual([]);
  });

  it("swaps any pricing's input in place, the base case and a past pricing included, with no copy (covers UI-PRICING-002)", () => {
    const count = (s: AppState) => s.sources.pricings!.raw.length;
    for (const name of ["Major redevelopment", "Minimal capex", "Last plan"]) {
      const swap = swapEdits(ridgeway, name, "Traffic", "Minimal high growth");
      expect(swap.show).toBe(name);
      const after = run(ridgeway, swap.edits);
      expect(pricingRow(after, name)!.Traffic).toBe("Minimal high growth");
      expect(count(after)).toBe(count(ridgeway));
    }
    expect(freshName(ridgeway, "Minimal capex")).toBe("Minimal capex 2");
  });

  it("never changes a pricing's picks from a chart page and changes them on Pricings and versions (covers UI-PRICING-002)", () => {
    const app = readFileSync("src/app/App.tsx", "utf8");
    // The chart page's Versions box only looks (UI-LAB-013): its picks are page state, never an edit.
    const box = app.slice(app.indexOf("const [swapState"), app.indexOf("const ctx: StoryContext"));
    expect(box).toContain("setSwapState");
    expect(box).not.toMatch(/swapEdits|apply\(/);
    expect(app).not.toContain("<MadeOf");
    const pricings = pricingsOf(raw)!;
    const page = (editable: boolean) => renderToStaticMarkup(createElement(VersionsPage, { raw, pricings, error: null, editable, onShow: () => {}, onStart: () => null, onRename: () => null, onMakeBase: () => {} }));
    const options = pricings.filter((p) => p.status === "Option").length;
    expect(page(true).match(/>Make base case<\/button>/g)).toHaveLength(options);
    expect(page(true).match(/>Rename<\/button>/g)).toHaveLength(pricings.length);
    expect(page(false)).not.toContain("Make base case");
  });

  it("renames a pricing with what is compared with it, and makes an option the base case (covers UI-PRICING-002)", () => {
    const renamed = run(ridgeway, renameEdits(ridgeway, "Minimal capex", "Current base"));
    expect(pricingRow(renamed, "Current base")).toBeDefined();
    expect(pricingRow(renamed, "Major redevelopment")!["Compare with"]).toBe("Current base");
    expect(() => renameEdits(ridgeway, "Minimal capex", "Last plan")).toThrow(/already a pricing/);
    expect(() => renameEdits(ridgeway, "Minimal capex", " ")).toThrow(/name/);
    const based = run(ridgeway, makeBaseEdits(ridgeway, "Major redevelopment", "2026-12-14"));
    expect(pricingRow(based, "Major redevelopment")!.Status).toBe("Base case");
    expect(pricingRow(based, "Minimal capex")).toMatchObject({ Status: "Set", "Set on": "2026-12-14" });
    const v = toModelState(based).model.datasets.versions!.rows;
    expect(v.find((r) => r.Role === "Previous plan")!.Version).toBe("Minimal capex");
  });

  it("shows the pricings as columns read down, and each input's versions with how many pricings use them (covers UI-PRICING-003)", () => {
    const html = renderToStaticMarkup(createElement(VersionsPage, { raw, pricings: pricingsOf(raw), error: null, editable: true, onShow: () => {}, onStart: () => null, onSwap: () => {} }));
    const heads = [...html.matchAll(/<button class="link pricing-name"[^>]*>([^<]+)<\/button>/g)].map((m) => m[1]);
    expect(heads).toEqual(["Minimal capex", "Minimal high growth", "Minimal negative growth", "Major redevelopment", "Major high growth", "Major negative growth", "Major on last plan traffic", "Major tilted overall", "Major tilted per asset", "Last plan"]);
    expect(html).toMatch(/<td colSpan="8" class="group-option">Options<\/td>/i);
    expect(html).toContain('<span class="status">Set 2025-05-01</span>');
    for (const t of ["What it is made of", "Comparison"]) expect(html).toContain(t);
    // The Traffic row: the base case's own, Last plan differs; Last plan's opex is the base case's (grey).
    const row = (label: string) => html.slice(html.indexOf(`<th scope="row">${label}`), html.indexOf("</tr>", html.indexOf(`<th scope="row">${label}`)));
    const cells = (label: string) => [...row(label).matchAll(/<td class="([^"]+)">/g)].map((m) => m[1]);
    expect(cells("Traffic")[0]).toBe("is-base");
    expect(cells("Traffic")[9]).toBe("differs");
    expect(cells("Opex")[9]).toBe("same");
    expect(row("Traffic")).toContain('aria-label="Last plan Traffic"');
    // Versions of each input: counts, the actuals as a shared base, and versions no pricing uses.
    expect(html).toContain("Versions of each input");
    expect(html).toContain("Passenger forecasts (Traffic)");
    expect(html).toMatch(/<span class="version-chip">Last plan<b>2 pricings<\/b><\/span>/);
    expect(html).toMatch(/<span class="version-chip unused">Major high growth<b>not used<\/b><\/span>/);
    expect(html).toMatch(/<span class="version-chip under">Actuals<b>shared base<\/b><\/span>/);
    expect(html).not.toContain(" rows</span>");
    expect(html).not.toContain("Start pricings");
    const bad = renderToStaticMarkup(createElement(VersionsPage, { raw, pricings: null, error: "pricings: oops", editable: true, onShow: () => {}, onStart: () => null }));
    expect(bad).toContain("The pricings file has an error");
    expect(bad).toContain("Start pricings from these versions");
  });

  it("marks each pricing Primary or Secondary and switches it in place (covers UI-PRICING-006)", () => {
    const html = renderToStaticMarkup(createElement(VersionsPage, { raw, pricings: pricingsOf(raw), error: null, editable: true, onShow: () => {}, onStart: () => null, onShowAs: () => {} }));
    expect(html.match(/★ Primary<\/button>/g)).toHaveLength(3);
    expect(html.match(/☆ Secondary<\/button>/g)).toHaveLength(7);
    const read = renderToStaticMarkup(createElement(VersionsPage, { raw, pricings: pricingsOf(raw), error: null, editable: false, onShow: () => {}, onStart: () => null, onShowAs: () => {} }));
    expect(read).not.toContain("★ Primary</button>");
    expect(read).toContain("★ Primary</span>");
    // An option made Primary is written; switched back, its default is written as blank. Nothing is copied.
    let s = run(ridgeway, showEdits(ridgeway, "Minimal high growth", "Primary").edits);
    expect(pricingRow(s, "Minimal high growth")!.Show).toBe("Primary");
    expect(pricingsOf(toModelState(s).raw)!.find((p) => p.name === "Minimal high growth")!.show).toBe("Primary");
    s = run(s, showEdits(s, "Minimal high growth", "Secondary").edits);
    expect(pricingRow(s, "Minimal high growth")!.Show).toBe("");
    s = run(s, showEdits(s, "Last plan", "Secondary").edits);
    expect(pricingRow(s, "Last plan")!.Show).toBe("Secondary");
    expect(s.sources.pricings!.raw.length).toBe(ridgeway.sources.pricings!.raw.length);
    // What a pricing is compared with is chosen in place too.
    s = run(s, compareEdits(s, "Major high growth", "Minimal capex").edits);
    expect(pricingRow(s, "Major high growth")!["Compare with"]).toBe("Minimal capex");
    expect(() => compareEdits(s, "Last plan", "Last plan")).toThrow(/itself/);
  });

  it("offers only an input's own versions on the Traffic, Opex and Capex pages (covers UI-PRICING-005)", () => {
    const shown = model.datasets.versions!.rows.map((r) => String(r.Version));
    const traffic = inputChoices(raw, model.datasets.versions, shown, "traffic")!;
    expect(traffic.map((c) => [c.label, c.show])).toEqual([
      ["Minimal capex", "Minimal capex"], ["Minimal high growth", "Minimal high growth"], ["Minimal negative growth", "Minimal negative growth"], ["Last plan", "Last plan"],
    ]);
    expect(traffic[0]!.members).toEqual(["Minimal capex", "Major redevelopment", "Major tilted overall", "Major tilted per asset"]);
    expect(traffic[3]!.members).toEqual(["Major on last plan traffic", "Last plan"]);
    expect(inputChoices(raw, model.datasets.versions, shown, "capex")!.map((c) => c.label)).toEqual(["Minimal capex", "Major redevelopment", "Last plan"]);
    // Without pricings, each version is grouped under its nearest version holding rows of that input.
    const pc = toModelState(bundledAppState("portcalder"));
    const priced = ["Minimal capex", "Minimal high growth", "Major redevelopment", "Major high growth"];
    const opex = inputChoices(pc.raw, pc.model.datasets.versions, priced, "opex")!;
    expect(opex.map((c) => [c.label, c.members])).toEqual([["Minimal capex", ["Minimal capex", "Minimal high growth"]], ["Major redevelopment", ["Major redevelopment", "Major high growth"]]]);
    expect(inputChoices(raw, model.datasets.versions, shown, "charges")).toBeNull();
  });

  it("starts a pricings file from the versions with every result the same (covers UI-PRICING-004)", () => {
    const southlake = bundledAppState("southlake");
    const before = toModelState(southlake).model;
    const engine = new Engine(modelNodes(before.datasets));
    expect(engine.run(before).errors).toEqual({});
    const priced = [...new Set(engine.result("prices").rows.map((r) => String(r.Version)))];
    const source = startPricingsSource(before, priced);
    expect(source.raw[0]).toEqual(["Pricing", "Status", "Set on", "Compare with", "Description", "Other inputs", "Opex", "Capex", "Traffic", "Parameters"]);
    expect(source.raw.slice(1).map((r) => [r[0], r[1], r[3]])).toEqual([
      ["Base", "Base case", ""], ["Board", "Option", "Base"], ["Washup", "Option", "Board"], ["High pax", "Option", "Base"], ["Tilt -2%", "Option", "Base"],
    ]);
    const started = run(southlake, [{ kind: "addSource", dataset: "pricings", source }]);
    const after = toModelState(started);
    expect(after.status.pricings!.issues).toEqual([]);
    const e2 = new Engine(modelNodes(after.model.datasets));
    expect(e2.run(after.model).errors).toEqual({});
    const rows = (t: Table) => t.rows.map((r) => JSON.stringify(r)).sort();
    for (const node of ["prices", "building_blocks", "comparison"]) expect(rows(e2.result(node))).toEqual(rows(engine.result(node)));
  }, 60_000);

  it("keeps a capex what-if on a pricing as a capex version and a new option (covers UI-CAPEX-WHATIF-002)", () => {
    const pricings = pricingsOf(raw);
    const steps = saveWhatIfEdits(ridgeway, raw, "Major on last plan traffic", [{ column: "Group", name: "Terminal", scale: "2" }], "Bigger terminal", "test", pricings);
    expect(steps.map((s) => s.kind)).toEqual(["addRows", "addRows", "addRow"]);
    const saved = run(ridgeway, steps);
    expect(saved.sources.versions!.raw.at(-1)!.slice(0, 2)).toEqual(["Bigger terminal", "Major redevelopment"]);
    expect(pricingRow(saved, "Bigger terminal")).toMatchObject({ Status: "Option", "Compare with": "Major on last plan traffic", Capex: "Bigger terminal", Traffic: "Last plan" });
    const next = toModelState(saved);
    expect(next.status.pricings!.issues).toEqual([]);
    expect(next.model.datasets.versions!.rows.map((r) => r.Version)).toContain("Bigger terminal");
  });

  it("cuts a reviewer file to the chosen pricings and the input versions they use (covers STO-REV-001)", () => {
    const cut = reviewerModel(ridgeway, model.datasets.versions, ["Major on last plan traffic"], []);
    expect(cut.sources.pricings!.raw.slice(1).map((r) => r[0])).toEqual(["Major on last plan traffic"]);
    // Compare with names a pricing left out, so it is blanked.
    expect(pricingRow(cut, "Major on last plan traffic")!["Compare with"]).toBe("");
    const kept = new Set(cut.sources.versions!.raw.slice(1).map((r) => r[0]));
    for (const v of ["Actuals", "Minimal capex", "Major redevelopment", "Last plan"]) expect(kept.has(v)).toBe(true);
    expect(kept.has("Minimal high growth")).toBe(false);
    const { model: m, status } = toModelState(cut);
    expect(status.pricings!.issues).toEqual([]);
    expect(m.datasets.versions!.rows.map((r) => r.Version)).toEqual(["Major on last plan traffic"]);
  });
});


describe("options table (covers UI-OPT-001)", () => {
  const ridgeway = bundledAppState("ridgeway");
  const short = "PSE4: FY2027-FY2029; PSE5: FY2030-FY2034";

  it("makes a new option from the base case and gives it a periods plan and its own traffic, without editing a file", () => {
    const made = newOptionEdits(ridgeway);
    expect(made.show).toBe("New option");
    let s = run(ridgeway, made.edits);
    expect(pricingRow(s, "New option")).toMatchObject({ Status: "Option", "Compare with": "Minimal capex" });
    // A copy starts with Show blank (CALC-PRICING-009): a new option is a secondary scenario.
    expect(pricingRow(s, "New option")!.Show ?? "").toBe("");
    const copy = copyEdits(ridgeway, "Major redevelopment");
    expect(pricingRow(ridgeway, "Major redevelopment")!.Show).toBe("Primary");
    expect(pricingRow(run(ridgeway, copy.edits), copy.show)!.Show).toBe("");
    s = run(s, addPlanEdits(s, short, "Short first").edits);
    // An option changes in place, and the Pricing periods column is added.
    const periods = planEdits(s, "New option", "Short first");
    expect(periods.show).toBe("New option");
    s = run(s, periods.edits);
    expect(pricingRow(s, "New option")!["Pricing periods"]).toBe("Short first");
    expect(pricingRow(s, "Minimal capex")!["Pricing periods"]).toBe("");
    const traffic = swapEdits(s, "New option", "Traffic", "Minimal high growth");
    s = run(s, traffic.edits);
    expect(pricingRow(s, "New option")!.Traffic).toBe("Minimal high growth");
    expect(toModelState(s).status.pricings!.issues).toEqual([]);
    expect(toModelState(s).model.scenarios!["New option"]!.pricing.pricingPeriods).toBe(short);
    // The base case changes in place too, with no copy; blank goes back to its settings' periods.
    const rows = s.sources.pricings!.raw.length;
    const fromBase = planEdits(s, "Minimal capex", "Short first");
    expect(fromBase.show).toBe("Minimal capex");
    s = run(s, fromBase.edits);
    expect(pricingRow(s, "Minimal capex")!["Pricing periods"]).toBe("Short first");
    expect(s.sources.pricings!.raw.length).toBe(rows);
    s = run(s, planEdits(s, "New option", "").edits);
    expect(toModelState(s).model.scenarios?.["New option"]?.pricing.pricingPeriods).toBeUndefined();
    expect(toModelState(s).model.scenarios!["Minimal capex"]!.pricing.pricingPeriods).toBe(short);
  });

  it("draws drop-downs, a plan drop-down per pricing with no periods editor, the WACC and + New option when editable", () => {
    let s = run(ridgeway, addPlanEdits(ridgeway, short, "Short first").edits);
    s = run(s, planEdits(s, "Minimal high growth", "Short first").edits);
    const { model, raw } = toModelState(s);
    const html = renderToStaticMarkup(createElement(VersionsPage, {
      raw, pricings: pricingsOf(raw), error: null, editable: true, onShow: () => {}, onStart: () => null,
      onSwap: () => {}, onPlan: () => {}, onNewOption: () => {}, plans: [{ name: "Short first" }], openPlans: () => {},
      periodsOf: (p: string) => ({ text: String(model.scenarios?.[p]?.pricing.pricingPeriods ?? model.settings.pricingPeriods ?? ""), own: false }),
      waccOf: () => "7.4%",
    }));
    expect(html).toContain("+ New option");
    expect(html).toContain('aria-label="Minimal capex Traffic"');
    expect(html).toContain('aria-label="Minimal capex pricing periods"');
    expect(html).toContain("Not from a plan");
    expect(html).toContain('<option value="Short first" selected="">Short first</option>');
    expect(html).toContain("PSE4 3 years, PSE5 5 years");
    expect(html).toContain("Edit plans…");
    expect(html).toContain("period-bands");
    expect(html).not.toContain("Years…");
    expect(html).not.toContain("period-strip");
    expect(html).toContain("7.4%");
    expect(waccText({ name: "p", columns: [], rows: [{ Version: "A", FY: "All years", Parameter: "WACC", Value: "0.0742" }] } as unknown as Table, "A")).toBe("7.42%");
  });
});

describe("price path per option (covers UI-OPT-003)", () => {
  it("adds the Price path column when missing and changes any pricing in place", () => {
    const ridgeway = bundledAppState("ridgeway");
    expect(ridgeway.sources.pricings!.raw[0]).not.toContain("Price path");
    const first = pathEdits(ridgeway, "Minimal high growth", "price_real");
    expect(first.show).toBe("Minimal high growth");
    let s = run(ridgeway, first.edits);
    expect(pricingRow(s, "Minimal high growth")!["Price path"]).toBe("price_real");
    expect(pricingRow(s, "Minimal capex")!["Price path"]).toBe("");
    const fromBase = pathEdits(s, "Minimal capex", "revenue_nominal");
    expect(fromBase.show).toBe("Minimal capex");
    s = run(s, fromBase.edits);
    expect(pricingRow(s, "Minimal capex")).toMatchObject({ "Price path": "revenue_nominal", Status: "Base case" });
    const { model, raw } = toModelState(s);
    expect(model.datasets.price_paths!.rows.filter((r) => r.Target).map((r) => [r.Version, r.Target])).toEqual([["Minimal capex", "revenue_nominal"], ["Minimal high growth", "price_real"]]);
    const html = renderToStaticMarkup(createElement(VersionsPage, { raw, pricings: pricingsOf(raw), error: null, editable: true, onShow: () => {}, onStart: () => null, onPath: () => {} }));
    expect(html).toContain('aria-label="Minimal high growth price path"');
    expect(html).toContain("Price rising with CPI");
  });
});
