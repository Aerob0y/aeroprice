/** Real, editable PowerPoint charts in the pack (docs/modules/graphing/spec.md GRA-PACK-007). */
import JSZip from "jszip";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { ChartData } from "../src/contracts/chart.js";
import { chartOption, chartScale, retotal } from "../src/app/components/Chart.js";
import { buildPptx } from "../src/graphing/pptx.js";
import { chartPartXml, chartWorkbook, columnName, hexOf, nativeChartOf } from "../src/graphing/pptxChart.js";
import { withLines, withRightAxis } from "../src/graphing/mixed.js";
import { withNotes } from "../src/graphing/notes.js";
import { withPeriodBands } from "../src/graphing/periodBands.js";

const years = ["FY2026", "FY2027", "FY2028"];
const data: ChartData = {
  categories: years,
  series: [{ name: "Airfield", values: ["1200", "3400", null] }, { name: "Terminal", values: ["800", "900", "1000"] }, { name: "Per pax", values: ["2", "2.5", "3"] }],
  seriesColumn: "Group",
  unit: "$000",
};

/** Every tag closed in order: the XML is well formed (no DOM parser in the test runner). */
function wellFormed(xml: string): boolean {
  const stack: string[] = [];
  for (const m of xml.replace(/<\?xml[^>]*\?>/, "").matchAll(/<(\/?)([A-Za-z][\w:.-]*)[^>]*?(\/?)>/g)) {
    if (m[3] === "/") continue;
    if (m[1] === "/") { if (stack.pop() !== m[2]) return false; } else stack.push(m[2]!);
  }
  return stack.length === 0;
}

describe("real PowerPoint charts", () => {
  it("reads bars, a line on the right axis, colours and the axis scale from the drawn chart, leaving marks out (covers GRA-PACK-007)", () => {
    const scale = chartScale(data, "stacked", "$000");
    let o = chartOption(data, "stacked", "Capex", undefined, false);
    o = retotal(withRightAxis(withLines(o, ["Per pax"]), ["Per pax"]), data, "stacked", undefined);
    const marked = withPeriodBands(withNotes(o, data, [{ at: "FY2027", text: "Peak" }]), years, [{ period: "PSE4", at: "FY2026" }], { mode: "each" });
    const c = nativeChartOf(marked, scale)!;
    expect(c.categories).toEqual(years);
    expect(c.series.map((s) => [s.name, s.kind, s.right])).toEqual([["Airfield", "bar", false], ["Terminal", "bar", false], ["Per pax", "line", true]]);
    expect(c.stacked).toBe(true);
    // $000 drawn in $m to one decimal: 1200 is 1.2; a missing value stays blank.
    expect(scale.factor).toBe(0.001);
    expect(c.series[0]!.values).toEqual([1.2, 3.4, null]);
    expect(c.format).toBe("#,##0.0");
    // A view's own right axis (not labelled as the left one) keeps its numbers as they are.
    const own = { ...o, yAxis: [(o.yAxis as unknown as object[])[0], { type: "value", axisLabel: {} }] };
    const ownChart = nativeChartOf(own, scale)!;
    expect(ownChart.series[2]!.values).toEqual([2, 2.5, 3]);
    expect(ownChart.rightFormat).toBe("#,##0.0#");
    expect(c.series.every((s) => /^[0-9A-F]{6}$/.test(s.colour))).toBe(true);
    expect(hexOf("rgba(14, 107, 107, 0.5)")).toBe("0E6B6B");
    expect(hexOf("transparent")).toBeNull();
    expect(columnName(0)).toBe("A");
    expect(columnName(26)).toBe("AA");
  });

  it("keeps charts drawn their own way as pictures (covers GRA-PACK-007)", () => {
    const base = chartOption(data, "bar", "Capex", undefined, false);
    const waterfall = { ...base, series: [{ name: "Helper", type: "bar", stack: "w", itemStyle: { color: "transparent" }, data: [0, 1, 2] }, ...(base.series as object[])] };
    expect(nativeChartOf(waterfall)).toBeNull();
    expect(nativeChartOf({ ...base, xAxis: { type: "value" }, yAxis: { type: "category", data: years } })).toBeNull();
    expect(nativeChartOf({ ...base, series: [{ name: "A", type: "bar", stack: "1", data: [1, 2, 3] }, { name: "B", type: "bar", stack: "2", data: [1, 2, 3] }] })).toBeNull();
    expect(nativeChartOf({ ...base, series: [{ name: "P", type: "scatter", data: [[1, 2]] }] })).toBeNull();
  });

  it("writes a chart part, its embedded workbook and the slide's chart frame, byte for byte the same each time (covers GRA-PACK-007)", async () => {
    const o = withRightAxis(withLines(chartOption(data, "stacked", "Capex", undefined, false), ["Per pax"]), ["Per pax"]);
    const c = nativeChartOf(o, chartScale(data, "stacked", "$000"))!;
    const part = chartPartXml(c);
    expect(wellFormed(part)).toBe(true);
    expect(part).toContain('<c:grouping val="stacked"/>');
    expect(part).toContain("<c:lineChart>");
    expect(part).toContain('<c:axPos val="r"/>');
    expect(part).toContain("<c:f>Sheet1!$A$2:$A$4</c:f>");
    expect(part).toContain("<c:f>Sheet1!$D$2:$D$4</c:f>");
    expect(part).toContain('<c:externalData r:id="rId1">');
    // The embedded workbook holds the same numbers at the cells the chart points at.
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(chartWorkbook(c) as unknown as ArrayBuffer);
    const sheet = book.getWorksheet("Sheet1")!;
    expect(sheet.getCell("B1").value).toBe("Airfield");
    expect(sheet.getCell("A3").value).toBe("FY2027");
    expect(sheet.getCell("B3").value).toBe(3.4);
    expect(sheet.getCell("B4").value).toBeNull();
    // The right axis is labelled in the left axis' scale (GRA-MIX-002), so its numbers are too.
    expect(sheet.getCell("D4").value).toBe(0.003);

    const slides = [{ kind: "chart" as const, id: "c1", title: "Capex peaks in FY2027", subtitle: "$m", section: "" }];
    const natives = new Map([["c1", c]]);
    const bytes = buildPptx(slides, new Map(), { title: "t", source: "" }, natives);
    expect(buildPptx(slides, new Map(), { title: "t", source: "" }, natives)).toEqual(bytes);
    const z = await JSZip.loadAsync(bytes);
    const slide = await z.file("ppt/slides/slide1.xml")!.async("string");
    expect(wellFormed(slide)).toBe(true);
    expect(slide).toContain("<a:t>$m</a:t>");
    const untitled = await JSZip.loadAsync(buildPptx([{ ...slides[0]!, subtitle: "" }], new Map(), { title: "t", source: "" }, natives));
    expect(await untitled.file("ppt/slides/slide1.xml")!.async("string")).toContain(`<a:t>${c.caption.split(" · ")[0]}`);
    expect(slide).toContain('<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">');
    expect(await z.file("ppt/slides/_rels/slide1.xml.rels")!.async("string")).toContain('Target="../charts/chart1.xml"');
    expect(await z.file("ppt/charts/_rels/chart1.xml.rels")!.async("string")).toContain('Target="../embeddings/Microsoft_Excel_Worksheet1.xlsx"');
    expect(z.file("ppt/embeddings/Microsoft_Excel_Worksheet1.xlsx")).not.toBeNull();
    const types = await z.file("[Content_Types].xml")!.async("string");
    expect(types).toContain('PartName="/ppt/charts/chart1.xml"');
    expect(types).toContain('Extension="xlsx"');
    expect(z.file(/^ppt\/media\//)).toHaveLength(0);
  });
});
