/** Notes on a chart (docs/modules/graphing/spec.md GRA-NOTE-001..003; ui/spec.md UI-NOTE-001). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ChartView, type ChartData } from "../src/contracts/chart.js";
import { chartOption } from "../src/app/components/Chart.js";
import { viewDecorate } from "../src/app/components/ChartOptions.js";
import { BAND_FILL } from "../src/graphing/periodBands.js";
import { FADED, NOTES_SERIES, SPAN_FILL, SPANS_SERIES, spanAreas, withHighlight, withNotes, withSpans } from "../src/graphing/notes.js";
import { phoneOption } from "../src/graphing/phone.js";

const years = ["FY2026", "FY2027", "FY2028", "FY2029"];
const data: ChartData = { categories: years, series: [{ name: "Domestic", values: ["100", "110", "120", "130"] }, { name: "International", values: ["50", "60", "70", "-5"] }], seriesColumn: "Market", unit: "pax" };
type S = { name: string; type: string; data: unknown[]; label?: { formatter: (p: { dataIndex: number }) => string } };
const seriesOf = (o: { series?: unknown }) => o.series as S[];
const base = () => chartOption(data, "stacked", "Passengers", undefined, false);

describe("notes on a chart", () => {
  it("draws a note above a pointer at its year, on the data or at its own value (covers GRA-NOTE-001)", () => {
    const out = withNotes(base(), data, [{ at: "FY2027", text: "New route" }, { at: "FY2029", text: "Covid", value: 40 }, { at: "FY2040", text: "Off the axis" }]);
    const notes = seriesOf(out).find((s) => s.name === NOTES_SERIES)!;
    // On top of the stack (110 + 60), and at the note's own value; the year off the axis is left out.
    expect(notes.data).toEqual([["FY2027", 170], ["FY2029", 40]]);
    expect(notes.label!.formatter({ dataIndex: 1 })).toBe("Covid");
    // A negative part of a stack does not lower the top: FY2029's top is 130.
    expect((seriesOf(withNotes(base(), data, [{ at: "FY2029", text: "x" }])).find((s) => s.name === NOTES_SERIES)!.data)).toEqual([["FY2029", 130]]);
    const b = base();
    expect(withNotes(b, data, [{ at: "FY2040", text: "x" }])).toBe(b);
  });

  it("shades spans of years edge to edge, named, unlike the pricing period bands (covers GRA-NOTE-002)", () => {
    expect(spanAreas([{ from: "FY2028", to: "FY2027", text: "Build" }, { from: "FY2020", to: "FY2027" }], years)).toEqual([{ from: 0.5, to: 2.5, name: "Build", fill: SPAN_FILL }]);
    expect(SPAN_FILL).not.toBe(BAND_FILL);
    const out = withSpans(base(), years, [{ from: "FY2027", to: "FY2028", text: "Build" }]);
    const span = (out.series as { name: string; xAxisIndex?: number; markArea?: unknown }[]).find((s) => s.name === SPANS_SERIES)!;
    expect(span.xAxisIndex).toBe(1);
    expect((out as unknown as { legend: { data: string[] } }).legend.data).toEqual(["Domestic", "International"]);
  });

  it("fades the other years' bars when a year is highlighted, and drops notes on a phone (covers GRA-NOTE-003)", () => {
    const out = withHighlight(base(), years, "FY2028");
    const dom = seriesOf(out).find((s) => s.name === "Domestic")!;
    expect(dom.data[2]).toBe(120);
    expect(dom.data[0]).toEqual({ value: 100, itemStyle: { opacity: FADED } });
    const b = base();
    expect(withHighlight(b, years, "FY2040")).toBe(b);
    const noted = withSpans(withNotes(base(), data, [{ at: "FY2027", text: "New route" }]), years, [{ from: "FY2027", to: "FY2028" }]);
    const phone = phoneOption(noted, years.length);
    expect(seriesOf(phone).some((s) => s.name === NOTES_SERIES || s.name === SPANS_SERIES)).toBe(false);
  });

  it("offers notes, shading and a highlight kept with the view (covers UI-NOTE-001)", () => {
    const view = ChartView.parse({ notes: [{ at: "FY2027", text: "New route" }], shade: [{ from: "FY2027", to: "FY2028" }], highlight: "FY2028" });
    const out = viewDecorate(view)!(base() as never, data);
    const names = seriesOf(out).map((s) => s.name);
    expect(names).toContain(NOTES_SERIES);
    expect(names).toContain(SPANS_SERIES);
    expect(seriesOf(out).find((s) => s.name === "Domestic")!.data[0]).toMatchObject({ itemStyle: { opacity: FADED } });
    for (const f of ["src/app/components/ChartPage.tsx", "src/app/components/ChartOptions.tsx"]) expect(readFileSync(f, "utf8")).toContain("<ChartNotes");
    const ui = readFileSync("src/app/components/ChartOptions.tsx", "utf8");
    for (const words of ["Notes on the chart", "Add note", "Shade years", "Highlight"]) expect(ui).toContain(words);
  });
});
