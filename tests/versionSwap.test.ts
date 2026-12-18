import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { mixState } from "../src/calc/versions.js";
import { VersionSwapBox } from "../src/app/components/ChartPage.js";
import { activeSwaps, mergeSwapped, swapLabel, swapLines, swapMix } from "../src/app/versionSwap.js";
import { pricingsOf } from "../src/app/pricings.js";
import { bundledAppState } from "../src/app/southlake.js";
import { toModelState } from "../src/state/app.js";

describe("looking at a pricing with other versions (covers UI-LAB-013)", () => {
  const { model, raw } = toModelState(bundledAppState("ridgeway"));
  const pricing = pricingsOf(raw)!.find((p) => p.status === "Base case")!.name;
  const lines = swapLines(raw, pricing);

  it("lists each input the pricing names, with its own version and the choices", () => {
    expect(lines.map((l) => l.column)).toEqual(["Opex", "Capex", "Traffic", "Parameters"]);
    for (const l of lines) expect(l.choices).toContain(l.own);
    expect(lines.some((l) => l.dataset === null as unknown)).toBe(false);
  });

  it("runs the pricing with the picked input's rows, named for the swap, and nothing when the picks are its own", () => {
    const traffic = lines.find((l) => l.dataset === "traffic")!;
    const other = traffic.choices.find((v) => v !== traffic.own)!;
    expect(swapMix(raw, pricing, lines, {})).toBeNull();
    expect(swapMix(raw, pricing, lines, { traffic: traffic.own })).toBeNull();
    const mix = swapMix(raw, pricing, lines, { traffic: other })!;
    expect(mix.base).toBe(pricing);
    expect(mix.label).toBe(`${pricing} with Traffic: ${other}`);
    expect(mix.tables!.traffic!.version).toBe(other);
    expect(mix.tables!.traffic!.rows.length).toBeGreaterThan(0);
    expect(Object.keys(mix.tables!)).toEqual(["traffic"]);
    expect(activeSwaps(lines, { traffic: other, opex: lines[0]!.own }).map((l) => l.dataset)).toEqual(["traffic"]);
    expect(swapLabel(pricing, lines, { traffic: other, capex: "X" })).toBe(`${pricing} with Capex: X, Traffic: ${other}`);
    // The mixed state carries the picked version's traffic under the run's name.
    const state = mixState(model, mix, mix.label!);
    expect(state.datasets.traffic!.rows.every((r) => r.Version === mix.label)).toBe(true);
  });

  it("adds the run's rows to the versioned results only", () => {
    const results = {
      prices: { columns: [{ name: "Version", role: "dimension" }, { name: "Price", role: "fact" }], rows: [{ Version: "A", Price: 1 }] },
      cpi: { columns: [{ name: "Year", role: "dimension" }], rows: [{ Year: 2026 }] },
    } as never;
    const merged = mergeSwapped(results, { prices: { columns: [], rows: [{ Version: "A with Traffic: B", Price: 2 }] }, cpi: { columns: [], rows: [{ Year: 1 }] } } as never);
    expect(merged.prices!.rows).toHaveLength(2);
    expect(merged.cpi!.rows).toHaveLength(1);
  });

  it("draws chips per input, the pricing's own light and the one looked at strong, and says nothing is changed", () => {
    const traffic = lines.find((l) => l.dataset === "traffic")!;
    const other = traffic.choices.find((v) => v !== traffic.own)!;
    const draw = (picks: Record<string, string>) => renderToStaticMarkup(createElement(VersionSwapBox, { pricing, lines, picks, pick: () => {}, reset: () => {}, status: { running: false, error: null } }));
    const plain = draw({});
    expect(plain).toContain(`<button type="button" class="own on" aria-pressed="true" title="${pricing} uses ${traffic.own}">${traffic.own}</button>`);
    expect(plain).not.toContain("lab-swap-note");
    const swapped = draw({ traffic: other });
    expect(swapped).toMatch(new RegExp(`class="own" aria-pressed="false"[^>]*>${traffic.own}<`));
    expect(swapped).toMatch(new RegExp(`class="on" aria-pressed="true"[^>]*>${other}<`));
    expect(swapped).toContain("laid over it, dashed. Nothing in");
    expect(swapped).toContain(`Back to ${pricing}&#x27;s own`);
  });

  it("lays the pricing over the chart and keeps the picks out of the save file", () => {
    const page = readFileSync("src/app/components/ChartPage.tsx", "utf8");
    expect(page).toMatch(/props\.overlay && ctx\.pick\.baseline[^\n]*baseline: ctx\.pick\.baseline/);
    const app = readFileSync("src/app/App.tsx", "utf8");
    expect(app).toMatch(/pick: \{ version: swMix\.label!, baseline: pick\.version \}/);
    expect(app).toContain("overlay={!!swResults}");
    expect(app).toContain("useState<{ pricing: string; picks: Record<string, string> }>");
  });
});
