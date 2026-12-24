/**
 * How it works as an airport drawing and the model's rows (docs/modules/ui/spec.md UI-FLOW-005 to 007), checked
 * against the engine on Southlake Regional and both demonstration airports.
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Decimal } from "../src/calc/decimal.js";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { FLOW_BOXES } from "../src/app/flow.js";
import { AIRPORT_PARTS, chargeParts, precedents, rowParts, rowsFor, SECTIONS, SHEET_ROWS, sheetData, sheetRow, showValue, unitLabel, workedSum } from "../src/app/modelSheet.js";
import { HowItWorks, MiniGraph } from "../src/app/components/HowItWorks.js";
import { airportState } from "./airports.js";
import { southlakeState } from "./southlake.js";

const run = (state: ReturnType<typeof southlakeState>) => {
  const nodes = modelNodes(state.datasets);
  const e = new Engine(nodes);
  const report = e.run(state);
  if (Object.keys(report.errors).length) throw new Error(JSON.stringify(report.errors));
  const results: Record<string, Table> = {};
  for (const n of nodes) { try { results[n.id] = e.result(n.id); } catch { /* built on demand */ } }
  return { nodes, results };
};
const models = { southlake: run(southlakeState()), ridgeway: run(airportState("ridgeway")), portcalder: run(airportState("portcalder")) };

describe("the model's rows as data", () => {
  it("name engine nodes, rows above them, parts of the drawing and flow boxes (covers UI-FLOW-005)", () => {
    const { nodes } = models.southlake;
    const reads = new Map(nodes.map((n) => [n.id, n.reads.nodes]));
    const upstream = (id: string, seen = new Set<string>()): Set<string> => {
      if (seen.has(id)) return seen;
      seen.add(id);
      for (const r of reads.get(id) ?? []) upstream(r, seen);
      return seen;
    };
    expect(new Set(SHEET_ROWS.map((r) => r.id)).size).toBe(SHEET_ROWS.length);
    const parts = new Set(AIRPORT_PARTS.map((p) => p.id));
    const drawing = readFileSync("src/app/components/AirportMap.tsx", "utf8");
    for (const p of parts) expect(drawing, p).toContain(`  ${p}: <>`);
    for (const scope of ["all", "charge"] as const) {
      const rows = rowsFor(scope);
      // Sections in the order the engine works: inputs, allocation, asset base, building blocks, the charge's part, prices.
      const order = Object.keys(SECTIONS);
      const seen = rows.map((r) => order.indexOf(r.section));
      expect(seen).toEqual([...seen].sort((a, b) => a - b));
      rows.forEach((r, i) => {
        for (const n of r.nodes) expect(nodes.some((x) => x.id === n), `${r.id}: ${n}`).toBe(true);
        expect(FLOW_BOXES.some((b) => b.id === r.box), r.id).toBe(true);
        for (const p of rowParts(r, null)) expect(parts.has(p), `${r.id}: ${p}`).toBe(true);
        for (const p of rowParts(r, "MCTOW", "Landing 30t and over")) expect(parts.has(p), `${r.id}: ${p}`).toBe(true);
        expect(!!r.input).toBe(["volume", "opexAll", "capexAll", "wacc", "cpi", "taxRate", "share"].includes(r.id));
        for (const p of precedents(r)) {
          const at = rows.findIndex((x) => x.id === p);
          // The opening value is last year's closing value: the one row that looks down the sheet.
          if (r.id === "open") expect(p).toBe("close");
          else expect(at, `${r.id} uses ${p}`).toBeGreaterThanOrEqual(0), expect(at, `${r.id} uses ${p}`).toBeLessThan(i);
          // ...and follows the engine: the row's nodes are, or read, the nodes of the rows it uses.
          const pr = rows[at]!;
          expect(r.nodes.some((n) => pr.nodes.some((m) => upstream(n).has(m))), `${r.id} <- ${p}`).toBe(true);
        }
      });
    }
  });
});

describe("the airport follows the charge", () => {
  it("lights only the parts a charge pays for (covers UI-FLOW-005)", () => {
    expect(chargeParts("MCTOW", "Landing 30t and over")).toEqual(["runway", "taxiway", "apron", "tower", "aircraft"]);
    expect(chargeParts("Movements", "Helicopter landing")).toEqual(["helipad", "aircraft"]);
    expect(chargeParts("Passengers", "International passenger")).toContain("international");
    expect(chargeParts("Passengers", "International passenger")).not.toContain("domestic");
    // A landing charge's revenue required lights the airfield, not the terminal gates or the check-in desks.
    const req = rowParts(sheetRow("req"), "MCTOW", "Landing 30t and over");
    expect(req).toContain("runway");
    for (const p of ["domestic", "international", "leases"] as const) expect(req).not.toContain(p);
    expect(rowParts(sheetRow("price"), "MCTOW", "Landing 30t and over")).toEqual(chargeParts("MCTOW", "Landing 30t and over"));
    // Tax shares nothing with the airfield, so it keeps the airport office; whole-airport inputs and pools keep theirs.
    expect(rowParts(sheetRow("tax"), "MCTOW", "Landing 30t and over")).toEqual(["office"]);
    expect(rowParts(sheetRow("opexAll"), "MCTOW", "Landing 30t and over")).toEqual(sheetRow("opexAll").parts);
    expect(rowParts(sheetRow("opexShare"), "MCTOW", "Landing 30t and over")).toEqual(sheetRow("opexShare").parts);
    // Every charge together keeps each row's own parts.
    expect(rowParts(sheetRow("req"), null, null)).toEqual(sheetRow("req").parts);
  });
});

describe("the sheet's numbers", () => {
  const near = (a: Decimal, b: Decimal) => a.minus(b).abs().lte(b.abs().times("1e-12").plus("1e-12"));
  it.each(Object.keys(models))("come from the engine and add up on %s (covers UI-FLOW-006)", (id) => {
    const { results } = models[id as keyof typeof models];
    const first = sheetData(results, null, null, null)!;
    expect(first).not.toBeNull();
    // The first pricing period by default, its years in order; a period the charge does not have falls back to it.
    expect(first.periods.length).toBeGreaterThan(0);
    expect(first.period).toBe(first.periods[0]);
    expect(sheetData(results, first.version, null, "no such period")!.period).toBe(first.period);
    expect(first.years).toEqual([...first.years].sort());
    const prices = results.prices!;
    for (const charge of [null, ...first.charges]) {
      for (const period of first.periods) {
        const s = sheetData(results, first.version, charge, period)!;
        if (charge && !s.periods.includes(period)) continue;
        const source = charge ? prices.rows.filter((r) => r.Charge === charge) : results.average_price!.rows;
        expect(s.years).toEqual([...new Set(source.filter((r) => r.Version === s.version && r.Period === period).map((r) => String(r.FY)))].sort());
        for (const r of s.rows) {
          s.years.forEach((fy, i) => {
            const v = s.values[r.id]![i];
            if (r.id !== "check" && r.id !== "share") expect(v, `${r.id} ${fy}`).not.toBeNull();
            if (!r.calc || v === null || v === undefined) return;
            const got = r.calc((p) => s.values[p]![i] ?? new Decimal(0));
            expect(near(got, v!), `${id} ${charge ?? "all"} ${r.id} ${fy}: ${got} vs ${v}`).toBe(true);
          });
          if (r.unit === "money" && !["open", "close", "check"].includes(r.id)) {
            expect(near(s.totals[r.id]!, s.values[r.id]!.reduce<Decimal>((t, x) => t.plus(x ?? 0), new Decimal(0)))).toBe(true);
          }
        }
        // The check is the confirmation's revenue recovery residual, and the prices pass it, unless the period's prices
        // are all fixed at what was charged (CALC-PAST-001: Ridgeway's PSE4), when they need not recover the requirement.
        expect(s.totals.check).not.toBeNull();
        const fixed = prices.rows.filter((r) => r.Version === s.version && r.Period === period && (!charge || r.Charge === charge));
        if (fixed.length && fixed.every((r) => r.Locked === "Yes")) continue;
        expect(s.totals.check!.abs().lt("0.001"), `${id} ${charge} ${period}`).toBe(true);
      }
    }
    expect(showValue("money", new Decimal("12345.6"))).toBe("12.3");
    expect(showValue("money", new Decimal("-1300"))).toBe("−1.3");
    expect(showValue("rate", new Decimal("0.0735"))).toBe("7.35%");
    expect(showValue("price", new Decimal("8.2"))).toBe("$8.20");
    expect(showValue("volume", new Decimal("2123087"))).toBe("2.12m");
    expect(sheetData({}, null, null, null)).toBeNull();
    // The asset base's total column is where the period starts and ends.
    expect(first.totals.open!.eq(first.values.open![0]!)).toBe(true);
    expect(first.totals.close!.eq(first.values.close![first.years.length - 1]!)).toBe(true);
    // Units name what a volume counts; a negative after + is written as its sign.
    expect(unitLabel(sheetRow("volume"), null)).toBe("passengers");
    expect(unitLabel(sheetRow("volume"), "MCTOW")).toBe("tonnes");
    expect(unitLabel(sheetRow("volume"), "Movements")).toBe("movements");
    const sums: Record<string, string> = { opex: "12.1", bbDepreciation: "7.5", bbRevaluation: "−1.0", ret: "9.8", tax: "2.2", other: "−2.2" };
    expect(workedSum(sheetRow("req"), (id) => sums[id]!)).toBe("12.1 + 7.5 − 1.0 + 9.8 + 2.2 − 2.2");
    expect(workedSum(sheetRow("bbRevaluation"), () => "−1.3")).toBe("+ 1.3");
  });
});

describe("the How it works page", () => {
  it("draws the airport and the rows with one selection, a formula bar and its chart (covers UI-FLOW-007)", () => {
    const { results } = models.ridgeway;
    const html = renderToStaticMarkup(createElement(HowItWorks, { results, version: "", setVersion: () => {}, go: () => {}, title: (n: string) => n }));
    for (const p of AIRPORT_PARTS) expect(html).toContain(`data-part="${p.id}"`);
    // It opens on Return on capital: its parts lit, WACC and the opening asset base named in the formula bar in two
    // colours and outlined in the same colours in the sheet, the year's sum shown with its numbers.
    expect(html).toContain('class="airport-map lit"');
    expect(html).toMatch(/class="part kind-airfield on" data-part="runway"/);
    expect(html).not.toMatch(/class="part kind-commercial on"/);
    expect(html).toContain('<b class="pre-1">WACC</b>');
    expect(html).toContain('<b class="pre-2">Opening asset base</b>');
    expect(html).toMatch(/class="n pre pre-1"/);
    expect(html).toMatch(/class="n pre pre-2"/);
    expect(html).toMatch(/class="n cur"/);
    expect(html).toMatch(/FY\d\d: [\d.]+% × [\d.]+ = [\d.]+/);
    expect(html).toContain("Open WACC: ");
    expect(html).toContain("Back");
    expect(html).toContain("All charges (average per passenger)");
    expect(html).toContain("Words used here");
    // Every row of the sheet is there, under its section.
    const s = sheetData(results, null, null, null)!;
    // Row labels mark glossary terms (UI-GLOSS-002); without the marks each label reads as it is.
    const plain = html.replace(/<span class="term"[^>]*>([^<]*)<\/span>/g, "$1");
    for (const r of s.rows) expect(plain).toContain(`>${r.label.replace("&", "&amp;")}</td>`);
    // No heading or introduction; Back and Next sit on the left above the airport, the model starts at the top on the right.
    expect(html).not.toContain("How prices are set");
    expect(html.indexOf('class="how-step"')).toBeGreaterThan(html.indexOf('class="how-left"'));
    expect(html.indexOf('class="how-step"')).toBeLessThan(html.indexOf("airport-map"));
    expect(html.indexOf("how-sheet")).toBeGreaterThan(html.indexOf("how-caption"));
    // The explanation comes before the airport; the total column says what it is; the glossary folds (open off phones).
    expect(html.indexOf("how-caption")).toBeLessThan(html.indexOf("airport-map"));
    expect(html).toMatch(/<th>PSE\d total<\/th>/);
    expect(html).toContain('<details class="how-gloss" open=""><summary>Words used here</summary>');
    const css = readFileSync("src/app/styles.css", "utf8");
    expect(css).toContain("grid-template-columns: minmax(320px, 500px) minmax(0, max-content)");
    expect(css).toMatch(/@media \(min-width: 1600px\) \{\n {2}\.how-grid \{ grid-template-columns: minmax\(320px, 500px\) minmax\(0, max-content\) minmax\(360px, 1fr\)/);
    expect(css).toContain("@media (max-width: 600px) { .how-table .u { display: none; }");
    // The tab sits at the right of the top bar; the Old chain tab is gone.
    const app = readFileSync("src/app/App.tsx", "utf8");
    expect(app).toContain('tab === "flow" && <HowItWorks');
    // Full width: the page's main area drops its usual cap.
    expect(app).toContain('tab === "flow" ? "how-main"');
    expect(readFileSync("src/app/styles.css", "utf8")).toContain("main.how-main { max-width: none; }");
    expect(app).not.toContain("FlowGuide");
    expect(app).not.toContain('open("chain")');
  });
});

describe("the mini graph under the airport", () => {
  it("opens on the chain drawn small, and shows a row by year, the revenue required stacked (covers UI-FLOW-008)", () => {
    const { results } = models.ridgeway;
    const html = renderToStaticMarkup(createElement(HowItWorks, { results, version: "", setVersion: () => {}, go: () => {}, title: (n: string) => n }));
    // It opens on the chain, lit for Return on capital: its box marked, Traffic forecast not lit.
    expect(html.indexOf("mini-chain")).toBeGreaterThan(html.indexOf("airport-map"));
    expect(html).toContain('aria-pressed="true">The chain</button>');
    expect(html).toMatch(/class="box on here" transform/);
    expect(html).toMatch(/class="box input" transform="translate\(0,34\)"/);
    expect(html).toContain("<tspan");
    const data = sheetData(results, null, null, null)!;
    const row = data.rows.find((r) => r.id === "req")!;
    const pre = precedents(row);
    const bars = renderToStaticMarkup(createElement(MiniGraph, { view: "row", setView: () => {}, row, data, colour: (id: string) => pre.indexOf(id) + 1, onBox: () => {} }));
    expect(bars).toContain("mini-bars");
    for (let n = 1; n <= 6; n++) expect(bars).toContain(`class="bar pre-${n}"`);
    for (const v of data.values.req!) expect(bars).toContain(`>${showValue("money", v)}</text>`);
    for (const fy of data.years) expect(bars).toContain(`>${fy.replace("FY20", "FY")}</text>`);
    // The check has no yearly numbers, so it keeps the chain.
    const check = data.rows.find((r) => r.id === "check")!;
    expect(renderToStaticMarkup(createElement(MiniGraph, { view: "row", setView: () => {}, row: check, data, colour: () => 0, onBox: () => {} }))).toContain("mini-chain");
    // On a phone the chain is too small to read: the row shows by year instead, and nothing for the check.
    const phone = renderToStaticMarkup(createElement(MiniGraph, { view: "chain", setView: () => {}, row, data, colour: () => 0, onBox: () => {}, narrow: true }));
    expect(phone).toContain("mini-bars");
    expect(phone).not.toContain("mini-chain");
    expect(renderToStaticMarkup(createElement(MiniGraph, { view: "chain", setView: () => {}, row: check, data, colour: () => 0, onBox: () => {}, narrow: true }))).toBe("");
    // Picking anything switches to the row; a section heading goes back to the chain.
    const src = readFileSync("src/app/components/HowItWorks.tsx", "utf8");
    expect(src.match(/setView\("row"\)/g)!.length).toBeGreaterThanOrEqual(5);
    expect(src).toContain('title="Show the whole chain" onClick={() => setView("chain")}');
  });
});
