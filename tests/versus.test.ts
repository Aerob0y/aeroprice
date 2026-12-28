/** What the foot bar's Compare offers and runs (UI-NEXT-026). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { mixState } from "../src/calc/versions.js";
import { modelNodes } from "../src/calc/registry.js";
import { runMix } from "../src/engine/mix.js";
import { Engine } from "../src/engine/engine.js";
import { CompareList } from "../src/app/components/next/Shell.js";
import { byYear } from "../src/app/next.js";
import { pricingsOf } from "../src/app/pricings.js";
import { bundledAppState } from "../src/app/southlake.js";
import { mergeSwapped } from "../src/app/versionSwap.js";
import { compareGroups, versusLines, versusMix } from "../src/app/versus.js";
import { toModelState } from "../src/state/app.js";

const { model, raw } = toModelState(bundledAppState("ridgeway"));
const base = pricingsOf(raw)!.find((p) => p.status === "Base case")!.name;
const scenarios = pricingsOf(raw)!.map((p) => ({ label: p.name, show: p.name, tags: [], base: p.name === base, note: null }));
const lines = versusLines(raw, base);
const groups = (section: string | null, versus: Parameters<typeof compareGroups>[0]["versus"] = null) => compareGroups({ lines, scenarios, base, section, compared: scenarios.find((s) => s.label !== base)!.label, versus });

describe("the foot bar's Compare (covers UI-NEXT-026)", () => {
  it("puts the open section's versions first, then the scenarios, then the other inputs' versions", () => {
    expect(groups("opex").map((g) => g.heading).slice(0, 2)).toEqual(["Opex versions", "Scenarios"]);
    expect(groups("traffic")[0]!.heading).toBe("Traffic versions");
    expect(groups("opex").slice(2).map((g) => g.heading)).toContain("Traffic versions");
    expect(groups(null)[0]!.heading).toBe("Scenarios");
    // The base and what it uses already are not offered.
    for (const g of groups("opex")) for (const i of g.items) expect(i.versus ? lines.find((l) => l.dataset === i.versus!.dataset)!.own : base).not.toBe(i.label);
    // Nor are the actuals, which hold no forecast.
    expect(groups("opex").flatMap((g) => g.items).map((i) => i.label)).not.toContain("Actuals");
    // One line is marked: the scenario, or the input version in its place.
    expect(groups("opex").flatMap((g) => g.items).filter((i) => i.on)).toHaveLength(1);
    const first = groups("opex")[0]!.items[0]!;
    expect(groups("opex", first.versus).flatMap((g) => g.items).filter((i) => i.on)).toEqual([{ ...first, on: true }]);
    const html = renderToStaticMarkup(createElement(CompareList, { groups: groups("opex"), none: false, pick: () => {} }));
    expect(html.indexOf("Opex versions")).toBeLessThan(html.indexOf("Scenarios"));
    expect(html).toContain("Nothing");
  });

  it("offers inputs with versions where the model has no pricings", () => {
    const { pricings: _, ...datasets } = raw.datasets;
    const own = versusLines({ ...raw, datasets } as typeof raw, String(raw.datasets.versions!.rows[0]!.Version));
    expect(own.map((l) => l.column)).toEqual(["Traffic", "Opex", "Capex"]);
  });

  it("runs the base with that one input swapped, and nothing else", () => {
    const line = lines.find((l) => l.dataset === "opex")!, version = line.choices.find((v) => v !== line.own)!;
    const mix = versusMix(raw, base, lines, { dataset: "opex", version })!;
    expect(mix).toMatchObject({ base, label: `Opex: ${version}` });
    expect(Object.keys(mix.tables!)).toEqual(["opex"]);
    expect(versusMix(raw, base, lines, { dataset: "opex", version: line.own })).toBeNull();
    expect(versusMix(raw, base, lines, { dataset: "opex", version: "Gone" })).toBeNull();
    const engine = new Engine(modelNodes(model.datasets)), first = engine.run(model);
    expect(first.errors).toEqual({});
    const results = Object.fromEntries(engine.order.filter((id) => engine.has(id)).map((id) => [id, engine.result(id)]));
    const seen = mergeSwapped(results, runMix(new Engine(modelNodes(model.datasets)), model, mix, mixState).results);
    const pax = (v: string) => [...byYear(seen.average_price, v, "Passengers").values()], price = (v: string) => [...byYear(seen.average_price, v, "Average price").values()];
    expect(pax(mix.label!)).toEqual(pax(base));
    expect(price(mix.label!)).not.toEqual(price(base));
  });
});
