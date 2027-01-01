/** A chart as a table (docs/modules/graphing/spec.md GRA-TABLE-001 to 004, docs/modules/ui/spec.md UI-TABLE-001). */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Decimal } from "../src/calc/decimal.js";
import { ChartSpec, ChartView, type ChartData } from "../src/contracts/chart.js";
import { ChartTableView } from "../src/app/components/ChartTable.js";
import { aggregate, toCsv } from "../src/graphing/aggregate.js";
import { changeFrom, chartTable, fixed, growthAlong, isPassengers, emptyRow, filledSeries, passengerScale, shadeOf, signedPct, tableFigures, tableScale } from "../src/graphing/chartTable.js";
import { southlakeState } from "./southlake.js";

const opex = southlakeState().datasets.opex!;
const spec = (version: string): ChartSpec => ChartSpec.parse({ id: "o", title: "Opex", node: "input:opex", measure: "Amount", x: "Date", series: "Pool", filters: { Version: [version] }, type: "stacked" });
const yearEnd = 6;
const base = aggregate(opex, spec("Base"), { yearEndMonth: yearEnd });
const sum = (values: (string | null)[]) => values.reduce((t, v) => (v === null ? t : t.plus(v)), new Decimal(0));
const rows = (t: ReturnType<typeof chartTable>, kind: string) => t.rows.filter((r) => r.kind === kind);

describe("a chart as a table", () => {
  it("gives the chart's own numbers with exact totals by row and by column (covers GRA-TABLE-001)", () => {
    const t = chartTable(base);
    expect(t.categories).toEqual(base.categories);
    expect(t.corner).toBe("Pool");
    expect(rows(t, "series").map((r) => r.name)).toEqual(base.series.map((s) => s.name));
    rows(t, "series").forEach((r, i) => {
      expect(r.values).toEqual(base.series[i]!.values);
      expect(new Decimal(r.total!).equals(sum(r.values))).toBe(true);
    });
    const total = rows(t, "total")[0]!;
    t.categories.forEach((_, c) => expect(new Decimal(total.values[c]!).equals(sum(base.series.map((s) => s.values[c] ?? null)))).toBe(true));
    // The corner adds up both ways, and to the input file's own sum for the version.
    expect(new Decimal(total.total!).equals(sum(rows(t, "series").map((r) => r.total)))).toBe(true);
    expect(new Decimal(total.total!).equals(sum(opex.rows.filter((r) => r.Version === "Base").map((r) => String(r.Amount))))).toBe(true);
    expect(t.totalColumn).toBe(true);
    // One series has no Total row; rates are never totalled, along or across (GRA-017).
    const one: ChartData = { categories: ["FY2027", "FY2028"], series: [{ name: "Passengers", values: ["100", "110"] }], seriesColumn: null, unit: "passengers" };
    expect(chartTable(one).rows.map((r) => r.kind)).toEqual(["series", "growth"]);
    const rate: ChartData = { categories: ["FY2027", "FY2028"], series: [{ name: "A", values: ["0.07", "0.08"] }, { name: "B", values: ["0.05", "0.06"] }], seriesColumn: "Scenario", unit: "rate", aggregation: { kind: "none", acrossCategories: false, acrossSeries: false } };
    const r = chartTable(rate);
    expect(r.rows.map((x) => x.kind)).toEqual(["series", "series"]);
    expect(r.totalColumn).toBe(false);
    // A running total's Total column is its last value, not the sum of them.
    expect(chartTable({ ...one, cumulative: true }).rows[0]!.total).toBe("110");
    // Kept with the chart, so Key charts and the pack draw the table.
    expect(ChartView.parse({ table: { shade: true, scale: "millions" } }).table).toEqual({ shade: true, scale: "millions" });
    expect(ChartView.parse({}).table).toBeUndefined();
    expect(readFileSync("src/app/components/ChartOptions.tsx", "utf8")).toContain("? <ChartTableView data={shown.data} title={props.title} options={view.table} />");
  });

  it("gives growth a year under each version's rows (covers GRA-TABLE-002)", () => {
    expect(growthAlong(["100", "110", null, "120", "0", "5"])).toEqual([null, "0.1", null, null, "-1", null]);
    const t = chartTable(base);
    const total = rows(t, "total")[0]!, growth = rows(t, "growth")[0]!;
    expect(growth.values[0]).toBeNull();
    for (let c = 1; c < t.categories.length; c++) expect(new Decimal(growth.values[c]!).plus(1).times(total.values[c - 1]!).minus(total.values[c]!).abs().lt("1e-9")).toBe(true);
    expect(growth.total).toBeNull();
    expect(signedPct("0.0512")).toBe("+5.1%");
    expect(signedPct("-0.25")).toBe("-25.0%");
    expect(signedPct("0.0001")).toBe("0.0%");
    expect(signedPct("-0.0001")).toBe("0.0%");
    expect(signedPct(null)).toBe("");
    const one: ChartData = { categories: ["FY2027", "FY2028"], series: [{ name: "Net debt", values: ["100", "110"] }], seriesColumn: null, unit: "$000", cumulative: true };
    expect(chartTable(one).rows.map((r) => r.kind)).toEqual(["series"]);
    expect(chartTable({ ...one, cumulative: false, unit: "share" }).rows.map((r) => r.kind)).toEqual(["series"]);
  });

  it("ends with the change from the compared pricing, in value and per cent, adding up exactly (covers GRA-TABLE-003)", () => {
    // Southlake passengers by market: the Base forecast against the High pax one.
    const traffic = southlakeState().datasets.traffic!;
    const pax = (version: string) => aggregate(traffic, ChartSpec.parse({ id: "p", title: "Passengers", node: "input:traffic", measure: "Passengers", x: "Date", series: "Market", filters: { Version: [version] }, type: "stacked" }), { yearEndMonth: yearEnd });
    const mineData = pax("Base"), high = pax("High pax");
    const t = chartTable(mineData, high, "High pax");
    const [change, pct] = [rows(t, "change")[0]!, rows(t, "changePct")[0]!];
    expect(change.name).toBe("Change from High pax");
    expect(pct.name).toBe("Change from High pax (%)");
    // A forecast with one market has no Total row: its only series is its line.
    const lineRow = (tb: ReturnType<typeof chartTable>) => rows(tb, "total")[0] ?? rows(tb, "series")[0]!;
    const mine = lineRow(t), theirs = lineRow(chartTable(high));
    let shared = 0;
    let otherSum = new Decimal(0);
    t.categories.forEach((fy, c) => {
      const o = high.categories.indexOf(fy);
      const other = o < 0 ? null : theirs.values[o]!;
      if (other === null) return expect(change.values[c]).toBeNull();
      shared++;
      otherSum = otherSum.plus(other);
      expect(new Decimal(change.values[c]!).equals(new Decimal(mine.values[c]!).minus(other))).toBe(true);
      expect(new Decimal(pct.values[c]!).times(other).minus(change.values[c]!).abs().lt("1e-9")).toBe(true);
    });
    expect(shared).toBeGreaterThan(0);
    // The change row adds up exactly to its Total, over the years both forecasts have.
    expect(new Decimal(change.total!).equals(sum(change.values))).toBe(true);
    expect(new Decimal(pct.total!).times(otherSum).minus(change.total!).abs().lt("1e-9")).toBe(true);
    expect(changeFrom(["10", null, "5"], ["8", "1", "0"])).toEqual({ value: ["2", null, "5"], pct: ["0.25", null, null] });
    // A baseline drawn in the chart itself is compared the same way; a year the other lacks is blank, not shifted.
    const both: ChartData = {
      categories: ["FY2027", "FY2028"], seriesColumn: "Version", unit: "$000", versions: { list: ["Base", "Board"], primary: "Base", baseline: "Board" },
      series: [{ name: "Base", version: "Base", values: ["100", "120"] }, { name: "Board", version: "Board", values: ["80", "100"] }],
    };
    const b = chartTable(both);
    expect(b.versioned).toBe(true);
    expect(b.rows.map((r) => `${r.kind}:${r.name}`)).toEqual(["series:Base", "growth:Growth a year", "series:Board", "growth:Growth a year", "change:Change from Board", "changePct:Change from Board (%)"]);
    expect(rows(b, "change")[0]).toMatchObject({ values: ["20", "20"], total: "40" });
    expect(rows(b, "changePct")[0]!.values).toEqual(["0.25", "0.2"]);
    expect(signedPct(rows(b, "changePct")[0]!.total)).toBe("+22.2%");
    // A running total compares its last values; an average price (a pooled ratio) the two pooled totals.
    expect(rows(chartTable({ ...both, cumulative: true }), "change")[0]!.total).toBe("20");
    const ratio = (n: string[], name: string): ChartData["series"][number] => ({ name, version: name, values: n.map((x) => new Decimal(x).div(10).toString()), ratioParts: { numerator: n, denominator: ["10", "10"], scale: 1 } });
    const prices: ChartData = { ...both, unit: "$ per passenger", aggregation: { kind: "ratio", acrossCategories: true, acrossSeries: true }, series: [ratio(["100", "140"], "Base"), ratio(["80", "100"], "Board")] };
    expect(rows(chartTable(prices), "change")[0]).toMatchObject({ values: ["2", "4"], total: "3" });
    const shifted = chartTable({ ...both, series: [both.series[0]!], versions: null }, { ...both, categories: ["FY2028", "FY2029"], series: [both.series[1]!], versions: null });
    expect(rows(shifted, "change")[0]!.values).toEqual([null, "40"]);
    expect(chartTable(base).rows.some((r) => r.kind === "change")).toBe(false);
  });

  it("offers shading by size and money in $000 or $m (covers GRA-TABLE-004)", () => {
    expect(tableScale("$000", "millions")).toMatchObject({ decimals: 1, words: "$m" });
    expect(tableScale("$000", "millions")!.factor.toString()).toBe("0.001");
    expect(tableScale("$", "thousands")!.factor.toString()).toBe("0.001");
    expect(tableScale("NZD000", "thousands")).toMatchObject({ decimals: 0, words: "$000" });
    expect(tableScale("first-year $000", "millions")!.words).toBe("$m");
    expect(tableScale("$000", "auto")).toBeNull();
    expect(tableScale("$ per passenger", "millions")).toBeNull();
    expect(tableScale("passengers", "thousands")).toBeNull();
    expect(tableScale("rate", "millions")).toBeNull();
    expect(fixed(new Decimal("-1234567.891"), 1)).toBe("-1,234,567.9");
    expect(fixed(new Decimal("999.5"), 0)).toBe("1,000");
    expect(fixed(new Decimal("-0.04"), 1)).toBe("0.0");
    const data: ChartData = { categories: ["FY2027", "FY2028"], seriesColumn: "Pool", unit: "$000", series: [{ name: "Airfield", values: ["1500", "3000"] }, { name: "Terminal", values: ["-6000", null] }] };
    const t = chartTable(data);
    expect([shadeOf("1500", t), shadeOf("3000", t), shadeOf("-6000", t), shadeOf(null, t)]).toEqual([0.25, 0.5, 1, 0]);
    const html = renderToStaticMarkup(createElement(ChartTableView, { data, title: "Opex by pool", options: { shade: true, scale: "millions" } }));
    expect(html).toContain("<caption>Opex by pool · values in $m</caption>");
    expect(html).toContain('<th scope="row">Airfield</th><td class="num" style="background:rgba(14, 107, 107, 0.130)">1.5</td>');
    expect(html).toContain('<td class="num" style="background:rgba(14, 107, 107, 0.400)">-6.0</td><td class="num">–</td>');
    // Totals, growth and change rows are not shaded.
    expect(html).toContain('<tr class="total"><th scope="row">Total</th><td class="num">-4.5</td><td class="num">3.0</td><td class="num total">-1.5</td></tr>');
    expect(html).toContain('<tr class="derived"><th scope="row">Growth a year</th><td class="num"></td><td class="num">-166.7%</td><td class="num total"></td></tr>');
    const plain = renderToStaticMarkup(createElement(ChartTableView, { data, title: "Opex by pool", options: {} }));
    expect(plain).toContain("values in $ thousands");
    expect(plain).toContain('<td class="num">1,500</td>');
    expect(plain).not.toContain("background");
    const rate: ChartData = { categories: ["FY2027"], series: [{ name: "WACC", values: ["0.0735"] }], seriesColumn: null, unit: "rate" };
    expect(renderToStaticMarkup(createElement(ChartTableView, { data: rate, title: "WACC", options: { scale: "millions" } }))).toContain('<td class="num">7.4%</td>');
  });

  it("writes passengers in millions, or thousands when few, and says so (covers GRA-TABLE-005)", () => {
    const data: ChartData = { categories: ["FY2027", "FY2028"], seriesColumn: "Market", unit: "passengers", series: [{ name: "Domestic", values: ["2345678", "2400000"] }, { name: "International", values: ["25300", null] }] };
    const html = renderToStaticMarkup(createElement(ChartTableView, { data, title: "Passengers", options: {} }));
    expect(html).toContain("<caption>Passengers · values in million passengers</caption>");
    expect(html).toContain('<th scope="row">Domestic</th><td class="num">2.35</td><td class="num">2.40</td><td class="num total">4.75</td>');
    expect(html).toContain('<th scope="row">International</th><td class="num">0.03</td><td class="num">–</td>');
    const few = passengerScale(["25300", "950", null]);
    expect([few.words, few.short, few.cell("25300")]).toEqual(["thousand passengers", "000", "25.3"]);
    expect([isPassengers("passengers"), isPassengers("passengers per movement"), isPassengers("movements"), isPassengers("$ per passenger"), isPassengers(null)]).toEqual([true, false, false, false, false]);
    expect(toCsv(data, "FY")).toContain("2345678");
    expect(readFileSync("src/app/components/PriceSolve.tsx", "utf8")).toContain("inThousands(v)");
  });

  it("writes other figures as short as they can be read (covers GRA-TABLE-006)", () => {
    const as = (unit: string, values: string[]) => { const f = tableFigures(unit, values); return [f.words, f.short, ...values.map(f.cell)]; };
    expect(as("$ per passenger", ["12.5", "1234.567"])).toEqual(["$ per passenger", null, "12.50", "1,234.57"]);
    expect(as("$000", ["318330.36", "894"])).toEqual(["$m", "$m", "318.3", "0.9"]);
    expect(as("$000", ["31330.36", "894.4"])).toEqual(["$ thousands", null, "31,330", "894"]);
    expect(as("tonnes", ["3456789", "12000"])).toEqual(["thousand tonnes", "000", "3,457", "12"]);
    expect(as("movements", ["45678"])).toEqual(["movements", null, "45,678"]);
    expect(as("years", ["12.345", "8"])).toEqual(["years", null, "12.35", "8"]);
  });

  it("leaves out a series with nothing in it (covers GRA-TABLE-007)", () => {
    const row = (name: string, values: (string | null)[], group?: string) => ({ name, values, ...(group ? { group } : {}) });
    expect([emptyRow("passengers", ["12", "0", null]), emptyRow("passengers", ["4000"]), emptyRow("$000", ["0.4"]), emptyRow("$000", ["0", null])]).toEqual([true, false, false, true]);
    // Kept for every version where any version has a figure, and all kept where none has.
    expect(filledSeries("$000", [row("A v1", ["0"], "A"), row("A v2", ["5"], "A"), row("B", ["0"])]).map((s) => s.name)).toEqual(["A v1", "A v2"]);
    expect(filledSeries("$000", [row("B", ["0"])])).toHaveLength(1);
    const html = renderToStaticMarkup(createElement(ChartTableView, { data: { categories: ["FY2027"], seriesColumn: "Market", unit: "passengers", series: [row("Domestic", ["2000000"]), row("General aviation", ["0"])] }, title: "Passengers", options: {} }));
    expect(html).toContain("Domestic");
    expect(html).not.toContain("General aviation");
  });

  it("offers Show as a table on the chart pages and keeps it with the chart (covers UI-TABLE-001)", () => {
    const page = readFileSync("src/app/components/ChartPage.tsx", "utf8");
    expect(page).toContain('<TableChoices className="lab-check" value={view.table} unit={shown?.data.unit} onChange={(table) => onView({ table })} />');
    expect(page).toContain('? <ChartTableView data={shown.data} compared={rightOpen && !tabView && mode === "forecast" ? (shownOther?.data ?? null) : null} comparedName={ctx.pick.baseline} title={titles.main} options={view.table} />');
    expect(page).toContain("? <ChartTableView data={shownOther.data} title={titles.other} options={view.table} />");
    expect(page.indexOf("<LabelsPick")).toBeLessThan(page.indexOf("<TableChoices"));
    const choices = readFileSync("src/app/components/ChartTable.tsx", "utf8");
    for (const words of ["Show as a table", "Shade cells by size", "Money in", "Automatic"]) expect(choices).toContain(words);
    expect(readFileSync("src/app/components/ChartOptions.tsx", "utf8")).toContain("<TableChoices value={view.table}");
    const kept = ChartSpec.parse({ id: "c", title: "t", node: "n", measure: "m", x: "FY", series: null, options: { table: { scale: "thousands" } } });
    expect(kept.options?.table).toEqual({ scale: "thousands" });
  });
});
