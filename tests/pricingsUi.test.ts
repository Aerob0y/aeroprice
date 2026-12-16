/** Pricings in the app: the grouped picker, Made of, swaps, renames, base case and starting a pricings file. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { applyEdit, toModelState, type AppState, type Edit } from "../src/state/app.js";
import { bundledAppState } from "../src/app/southlake.js";
import { freshName, inputChoices, madeOf, makeBaseEdits, newOptionEdits, pathEdits, periodsEdits, pricingGroups, pricingsOf, renameEdits, startPricingsSource, swapEdits, waccText } from "../src/app/pricings.js";
import { saveWhatIfEdits } from "../src/app/capexWhatIf.js";
import { reviewerModel } from "../src/app/share.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { VersionsPage } from "../src/app/components/Pricings.js";
import { flagsFrom, flagsText, modelYears, toggleFlag } from "../src/app/periodFlags.js";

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

  it("swaps an option's input in place and copies the base case or a past pricing into a new option (covers UI-PRICING-002)", () => {
    const inPlace = swapEdits(ridgeway, "Major redevelopment", "Traffic", "Minimal high growth");
    expect(inPlace.show).toBe("Major redevelopment");
    expect(pricingRow(run(ridgeway, inPlace.edits), "Major redevelopment")!.Traffic).toBe("Minimal high growth");
    const copy = swapEdits(ridgeway, "Minimal capex", "Capex", "Major redevelopment");
    expect(copy.show).toBe("Minimal capex option");
    const after = run(ridgeway, copy.edits);
    expect(pricingRow(after, "Minimal capex")!.Capex).toBe("Minimal capex");
    expect(pricingRow(after, "Minimal capex option")).toMatchObject({ Status: "Option", "Compare with": "Minimal capex", Capex: "Major redevelopment", Traffic: "Minimal capex" });
    expect(freshName(after, "Minimal capex option")).toBe("Minimal capex option 2");
    // The new option is priced.
    expect(toModelState(after).model.datasets.versions!.rows.map((r) => r.Version)).toContain("Minimal capex option");
  });

  it("shows a pricing's picks read-only on chart pages and changes them on Pricings and versions (covers UI-PRICING-002)", () => {
    const app = readFileSync("src/app/App.tsx", "utf8");
    const panel = app.slice(app.indexOf("const madeOfPanel"), app.indexOf(") : null;", app.indexOf("const madeOfPanel")));
    expect(panel).toContain("editable={false}");
    expect(panel).not.toContain("swapEdits");
    const pricings = pricingsOf(raw)!;
    const page = (editable: boolean) => renderToStaticMarkup(createElement(VersionsPage, { raw, pricings, error: null, editable, onShow: () => {}, onStart: () => null, onRename: () => null, onMakeBase: () => {} }));
    const options = pricings.filter((p) => p.status === "Option").length;
    expect(page(true).match(/>Make base case<\/button>/g)).toHaveLength(options);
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

  it("shows the pricings as a grid and each input's versions with the pricings that use them (covers UI-PRICING-003)", () => {
    const html = renderToStaticMarkup(createElement(VersionsPage, { raw, pricings: pricingsOf(raw), error: null, editable: true, onShow: () => {}, onStart: () => null }));
    const rows = [...html.matchAll(/<tr( class="base")?><th scope="row"><button[^>]*>([^<]+)<\/button>/g)].map((m) => m[2]);
    expect(rows).toEqual(["Minimal capex", "Minimal high growth", "Minimal negative growth", "Major redevelopment", "Major high growth", "Major negative growth", "Major on last plan traffic", "Major tilted overall", "Major tilted per asset", "Last plan"]);
    expect(html).toContain("<td>Set 2022-12-01</td>");
    // Last plan's traffic differs from the base case; its opex does not.
    expect(html).toMatch(/Last plan<\/button><\/th><td>Set 2022-12-01<\/td><td>Minimal capex<\/td><td class="differs">Last plan<\/td>/);
    expect(html).toContain("<h4>Traffic</h4>");
    expect(html).toMatch(/Last plan<\/span> <span class="hint">\d+ rows<\/span><span class="used-by"> used by Major on last plan traffic, Last plan<\/span>/);
    expect(html).not.toContain("Start pricings");
    const bad = renderToStaticMarkup(createElement(VersionsPage, { raw, pricings: null, error: "pricings: oops", editable: true, onShow: () => {}, onStart: () => null }));
    expect(bad).toContain("The pricings file has an error");
    expect(bad).toContain("Start pricings from these versions");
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

  it("makes a new option from the base case and gives it its own periods and traffic, without editing a file", () => {
    const made = newOptionEdits(ridgeway);
    expect(made.show).toBe("New option");
    let s = run(ridgeway, made.edits);
    expect(pricingRow(s, "New option")).toMatchObject({ Status: "Option", "Compare with": "Minimal capex" });
    // An option changes in place.
    const own = "PSE4: FY2027-FY2029; PSE5: FY2030-FY2034";
    const periods = periodsEdits(s, "New option", own);
    expect(periods.show).toBe("New option");
    s = run(s, periods.edits);
    expect(s.scenarios["New option"]!.pricing.pricingPeriods).toBe(own);
    const traffic = swapEdits(s, "New option", "Traffic", "High growth");
    s = run(s, traffic.edits);
    expect(pricingRow(s, "New option")!.Traffic).toBe("High growth");
    const { model } = toModelState(s);
    expect(model.scenarios!["New option"]!.pricing.pricingPeriods).toBe(own);
    // The base case is kept: its periods make a new option, and blank goes back to the model's.
    const fromBase = periodsEdits(s, "Minimal capex", own);
    expect(fromBase.show).toBe("Minimal capex option");
    s = run(s, fromBase.edits);
    expect(s.scenarios["Minimal capex"]).toBeUndefined();
    s = run(s, periodsEdits(s, "New option", "").edits);
    expect(s.scenarios["New option"]!.pricing.pricingPeriods).toBeUndefined();
    // Renaming carries the pricing's own settings.
    s = run(s, renameEdits(s, "Minimal capex option", "Short periods"));
    expect(toModelState(s).model.scenarios!["Short periods"]!.pricing.pricingPeriods).toBe(own);
  });

  it("draws drop-downs, a periods box, the WACC and + New option when editable", () => {
    const { model, raw } = toModelState(ridgeway);
    const html = renderToStaticMarkup(createElement(VersionsPage, {
      raw, pricings: pricingsOf(raw), error: null, editable: true, onShow: () => {}, onStart: () => null,
      onSwap: () => {}, onPeriods: () => {}, onNewOption: () => {},
      periodsOf: (p: string) => ({ text: String(model.scenarios?.[p]?.pricing.pricingPeriods ?? model.settings.pricingPeriods ?? ""), own: false }),
      waccOf: () => "7.4%",
    }));
    expect(html).toContain("+ New option");
    expect(html).toContain('aria-label="Minimal capex Traffic"');
    expect(html).toContain('aria-label="Minimal capex pricing periods"');
    expect(html).toContain("7.4%");
    expect(waccText({ name: "p", columns: [], rows: [{ Version: "A", FY: "All years", Parameter: "WACC", Value: "0.0742" }] } as unknown as Table, "A")).toBe("7.42%");
  });
});

describe("pricing periods by clicking years (covers UI-OPT-002)", () => {
  it("offers the strip of years, and a click on a year gives a 3-year option beside the 5-year base case", () => {
    const ridgeway = bundledAppState("ridgeway");
    const { model, raw } = toModelState(ridgeway);
    const base = String(model.settings.pricingPeriods);
    const html = renderToStaticMarkup(createElement(VersionsPage, {
      raw, pricings: pricingsOf(raw), error: null, editable: true, onShow: () => {}, onStart: () => null,
      onSwap: () => {}, onPeriods: () => {}, onNewOption: () => {},
      periodsOf: () => ({ text: base, own: false }), years: modelYears(model.settings),
    }));
    expect(html).toContain("Years…");
    expect(modelYears(model.settings)).toEqual(Array.from({ length: 12 }, (_, i) => 2026 + i));
    // A click on FY2031 starts a period there: PSE4 runs three years.
    const clicked = flagsText(toggleFlag(flagsFrom(base), 2031));
    expect(clicked.startsWith("PSE4: FY2028-FY2030; ")).toBe(true);
    const made = periodsEdits(ridgeway, "Minimal high growth", clicked);
    const s = run(ridgeway, made.edits);
    const priced = toModelState(s).model;
    const e = new Engine(modelNodes(priced.datasets));
    e.run(priced);
    const firstPeriod = (v: string) => e.result("periods").rows.filter((r) => r.Version === v && r.Period === "PSE4").map((r) => String(r.FY));
    expect(firstPeriod("Minimal high growth")).toEqual(["FY2028", "FY2029", "FY2030"]);
    expect(firstPeriod("Minimal capex")).toEqual(["FY2028", "FY2029", "FY2030", "FY2031", "FY2032"]);
  }, 120_000);
});

describe("price path per option (covers UI-OPT-003)", () => {
  it("adds the Price path column when missing, changes an option in place and the base case by a new option", () => {
    const ridgeway = bundledAppState("ridgeway");
    expect(ridgeway.sources.pricings!.raw[0]).not.toContain("Price path");
    const first = pathEdits(ridgeway, "Minimal high growth", "price_real");
    expect(first.show).toBe("Minimal high growth");
    let s = run(ridgeway, first.edits);
    expect(pricingRow(s, "Minimal high growth")!["Price path"]).toBe("price_real");
    expect(pricingRow(s, "Minimal capex")!["Price path"]).toBe("");
    const fromBase = pathEdits(s, "Minimal capex", "revenue_nominal");
    expect(fromBase.show).toBe("Minimal capex option");
    s = run(s, fromBase.edits);
    expect(pricingRow(s, "Minimal capex option")).toMatchObject({ "Price path": "revenue_nominal", Status: "Option", "Compare with": "Minimal capex" });
    const { model, raw } = toModelState(s);
    expect(model.datasets.price_paths!.rows.filter((r) => r.Target).map((r) => [r.Version, r.Target])).toEqual([["Minimal high growth", "price_real"], ["Minimal capex option", "revenue_nominal"]]);
    const html = renderToStaticMarkup(createElement(VersionsPage, { raw, pricings: pricingsOf(raw), error: null, editable: true, onShow: () => {}, onStart: () => null, onPath: () => {} }));
    expect(html).toContain('aria-label="Minimal high growth price path"');
    expect(html).toContain("Price rising with CPI");
  });
});
