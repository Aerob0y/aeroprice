/**
 * Real, editable PowerPoint charts for the pack (GRA-PACK-007): a chart drawn as bars, stacked bars, lines, areas or
 * bars with lines (a right-hand axis included) is read from its drawn chart option and written as a native chart
 * part, with its numbers in an embedded workbook, so the chart's data, colours and labels can be edited in
 * PowerPoint. A chart drawn its own way (a waterfall, a horizontal bar, more than one stack, points) is not
 * convertible and stays a picture. Pure: option in, XML and bytes out.
 */
import { zip } from "./zip.js";

export interface NativeSeries {
  name: string;
  /** In the axis' own scale (the subtitle's unit), blank where the chart has no value. */
  values: (number | null)[];
  /** RRGGBB. */
  colour: string;
  kind: "bar" | "line" | "area";
  right: boolean;
  dashed: boolean;
}

export interface NativeChart {
  categories: string[];
  series: NativeSeries[];
  /** Bars stacked (one stack), or side by side. */
  stacked: boolean;
  /** Areas stacked. */
  stackedAreas: boolean;
  /** Excel number format for values and the axis ("#,##0.0"). */
  format: string;
  /** What the drawn chart said under its title (unit, versions, how drawn): the slide's subtitle when it has none. */
  caption: string;
  /** The right-hand axis' number format: the left one's when it shares its scale. */
  rightFormat: string;
  /** Value labels on every bar or point. */
  labels: boolean;
}

type Loose = Record<string, unknown>;
/** Series that are marks drawn over a chart, not data: totals over stacks, pricing period bands, notes, numbered points. */
const MARK_SERIES = new Set(["Pricing periods", "Shaded years", "Chart notes", "Numbered points"]);
const FALLBACK = ["12243D", "0E6B6B", "C8781E", "6C8EBF", "7E8C3A", "9B5C7E", "64676C"];

const first = (v: unknown): Loose | undefined => (Array.isArray(v) ? (v[0] as Loose | undefined) : (v as Loose | undefined));

/** "#0E6B6B", "#0e6b6b", "rgb(14, 107, 107)" or "rgba(…)" as RRGGBB; null for anything else (gradients, "transparent"). */
export function hexOf(colour: unknown): string | null {
  if (typeof colour !== "string") return null;
  const c = colour.trim();
  let m = /^#([0-9a-f]{6})$/i.exec(c);
  if (m) return m[1]!.toUpperCase();
  m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(c);
  if (m) return `${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`.toUpperCase();
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(c);
  if (rgb && (rgb[4] === undefined || Number(rgb[4]) > 0)) return [rgb[1], rgb[2], rgb[3]].map((x) => Math.min(255, Number(x)).toString(16).padStart(2, "0")).join("").toUpperCase();
  return null;
}

/** The Excel number format for values shown to `decimals` places. */
export function numberFormat(decimals: number): string {
  return decimals > 0 ? `#,##0.${"0".repeat(Math.min(decimals, 6))}` : "#,##0";
}

/**
 * The native chart for a drawn chart option, or null when the chart is drawn its own way and stays a picture.
 * `word` gives a series or category its chart name (UI-CNAME-003).
 * `scale` is the axis' scale (values are multiplied by its factor, as the axis labels are).
 */
export function nativeChartOf(option: unknown, scale: { factor: number; decimals: number } = { factor: 1, decimals: 2 }, word: (name: string) => string = (n) => n): NativeChart | null {
  const o = option as Loose;
  const x = first(o.xAxis), y = first(o.yAxis);
  if (!x || x.type !== "category" || !Array.isArray(x.data)) return null;
  if (y && y.type !== undefined && y.type !== "value") return null;
  // A right-hand axis labelled as the left one is (GRA-MIX-002) shares its scale; a view's own right axis does not.
  const yAxes = (Array.isArray(o.yAxis) ? o.yAxis : [o.yAxis]) as (Loose | undefined)[];
  const rightShared = !!yAxes[1] && yAxes[1]!.axisLabel === yAxes[0]?.axisLabel;
  const categories = (x.data as unknown[]).map((c) => String(c && typeof c === "object" && "value" in (c as Loose) ? (c as Loose).value : c)).map(word);
  const palette = (Array.isArray(o.color) ? o.color : []) as unknown[];
  const all = (Array.isArray(o.series) ? o.series : []) as Loose[];
  const series: NativeSeries[] = [];
  const stacks = new Set<string>();
  let areaStacked = false;
  let labels = false;
  for (const [i, s] of all.entries()) {
    if (s.silent === true || MARK_SERIES.has(String(s.name))) continue;
    if (s.type !== "bar" && s.type !== "line") return null;
    if (Number(s.xAxisIndex ?? 0) !== 0) return null;
    const style = (s.itemStyle ?? {}) as Loose;
    // A waterfall's invisible helper bars cannot be drawn natively.
    if (style.color === "transparent" || (typeof style.color === "string" && /rgba\([^)]*,\s*0\s*\)/.test(style.color))) return null;
    if (!Array.isArray(s.data)) return null;
    const axis = Number(s.yAxisIndex ?? 0);
    const onRight = axis >= 1;
    // Only the first right axis can share the left one's scale; a further one (the per-passenger line) has its own.
    const factor = !onRight || (axis === 1 && rightShared) ? scale.factor : 1;
    const values: (number | null)[] = [];
    for (const d of s.data as unknown[]) {
      if (Array.isArray(d)) return null;
      const v = d !== null && typeof d === "object" ? (d as Loose).value : d;
      values.push(v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v) * factor);
    }
    const area = s.type === "line" && !!s.areaStyle;
    if (s.type === "bar" && s.stack !== undefined) stacks.add(String(s.stack));
    if (area && s.stack !== undefined) areaStacked = true;
    if ((s.label as Loose | undefined)?.show === true) labels = true;
    const line = (s.lineStyle ?? {}) as Loose;
    const colour = hexOf(style.color) ?? hexOf(line.color) ?? hexOf(palette[i % Math.max(palette.length, 1)]) ?? FALLBACK[series.length % FALLBACK.length]!;
    series.push({ name: word(String(s.name ?? `Series ${series.length + 1}`)), values: values.slice(0, categories.length), colour, kind: s.type === "bar" ? "bar" : area ? "area" : "line", right: onRight, dashed: line.type === "dashed" || line.type === "dotted" });
  }
  // Bars in more than one stack (versions side by side, each stacked) have no native form.
  if (!series.length || stacks.size > 1) return null;
  // A right axis with its own scale gets a format of its own: whole numbers when large, else up to two decimals.
  const rightValues = series.filter((s) => s.right).flatMap((s) => s.values).filter((v): v is number => v !== null);
  const rightFormat = rightShared || !rightValues.length ? numberFormat(scale.decimals) : Math.max(...rightValues.map(Math.abs)) >= 100 ? "#,##0" : "#,##0.0#";
  const caption = String((first(o.title)?.subtext as string | undefined) ?? "");
  return { categories, series, caption, stacked: stacks.size === 1, stackedAreas: areaStacked, format: numberFormat(scale.decimals), rightFormat, labels };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** A spreadsheet column's letters: 0 is A, 26 is AA. */
export function columnName(i: number): string {
  let n = i + 1, s = "";
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

const MUTED = "64676C";
const RULE = "E4E4E0";
const text = (size: number, colour: string) => `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${size}"><a:solidFill><a:srgbClr val="${colour}"/></a:solidFill><a:latin typeface="Inter"/></a:defRPr></a:pPr><a:endParaRPr lang="en-NZ"/></a:p></c:txPr>`;

function seriesXml(c: NativeChart, s: NativeSeries, index: number): string {
  const n = c.categories.length;
  const format = s.right ? c.rightFormat : c.format;
  const col = columnName(index + 1);
  const tx = `<c:tx><c:strRef><c:f>Sheet1!$${col}$1</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${esc(s.name)}</c:v></c:pt></c:strCache></c:strRef></c:tx>`;
  const fill = `<a:solidFill><a:srgbClr val="${s.colour}"/></a:solidFill>`;
  const sp = s.kind === "line"
    ? `<c:spPr><a:ln w="28575" cap="rnd">${fill}${s.dashed ? '<a:prstDash val="dash"/>' : ""}<a:round/></a:ln></c:spPr>`
    : `<c:spPr>${fill}<a:ln><a:noFill/></a:ln></c:spPr>`;
  const marker = s.kind === "line" ? `<c:marker><c:symbol val="circle"/><c:size val="5"/><c:spPr>${fill}<a:ln><a:noFill/></a:ln></c:spPr></c:marker>` : "";
  const labels = c.labels ? `<c:dLbls><c:numFmt formatCode="${esc(format)}" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${text(900, MUTED)}<c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>` : "";
  const cat = `<c:cat><c:strRef><c:f>Sheet1!$A$2:$A$${n + 1}</c:f><c:strCache><c:ptCount val="${n}"/>${c.categories.map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`).join("")}</c:strCache></c:strRef></c:cat>`;
  const val = `<c:val><c:numRef><c:f>Sheet1!$${col}$2:$${col}$${n + 1}</c:f><c:numCache><c:formatCode>${esc(format)}</c:formatCode><c:ptCount val="${n}"/>${s.values.map((v, i) => (v === null ? "" : `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`)).join("")}</c:numCache></c:numRef></c:val>`;
  const head = `<c:idx val="${index}"/><c:order val="${index}"/>${tx}${sp}`;
  if (s.kind === "bar") return `<c:ser>${head}<c:invertIfNegative val="0"/>${labels}${cat}${val}</c:ser>`;
  if (s.kind === "area") return `<c:ser>${head}${labels}${cat}${val}</c:ser>`;
  return `<c:ser>${head}${marker}${labels}${cat}${val}<c:smooth val="0"/></c:ser>`;
}

/** The chart part (`ppt/charts/chartN.xml`) for a native chart, its data in the embedded workbook at `rId1`. */
export function chartPartXml(c: NativeChart): string {
  const indexed = c.series.map((s, i) => ({ s, i }));
  const group = (kind: NativeSeries["kind"], right: boolean) => indexed.filter((x) => x.s.kind === kind && x.s.right === right);
  const axes = (right: boolean) => (right ? '<c:axId val="3"/><c:axId val="4"/>' : '<c:axId val="1"/><c:axId val="2"/>');
  const parts: string[] = [];
  for (const right of [false, true]) {
    const bars = group("bar", right), areas = group("area", right), lines = group("line", right);
    if (areas.length) parts.push(`<c:areaChart><c:grouping val="${c.stackedAreas ? "stacked" : "standard"}"/><c:varyColors val="0"/>${areas.map((x) => seriesXml(c, x.s, x.i)).join("")}${axes(right)}</c:areaChart>`);
    if (bars.length) parts.push(`<c:barChart><c:barDir val="col"/><c:grouping val="${c.stacked ? "stacked" : "clustered"}"/><c:varyColors val="0"/>${bars.map((x) => seriesXml(c, x.s, x.i)).join("")}<c:gapWidth val="60"/>${c.stacked ? '<c:overlap val="100"/>' : ""}${axes(right)}</c:barChart>`);
    if (lines.length) parts.push(`<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${lines.map((x) => seriesXml(c, x.s, x.i)).join("")}<c:marker val="1"/>${axes(right)}</c:lineChart>`);
  }
  const line = (colour: string) => `<c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="${colour}"/></a:solidFill></a:ln></c:spPr>`;
  const catAx = (id: number, cross: number, hidden: boolean) => `<c:catAx><c:axId val="${id}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="${hidden ? 1 : 0}"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>${line("BFBFBA")}${text(1000, MUTED)}<c:crossAx val="${cross}"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`;
  const valAx = (id: number, cross: number, right: boolean) => `<c:valAx><c:axId val="${id}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${right ? "r" : "l"}"/>${right ? "" : `<c:majorGridlines>${line(RULE)}</c:majorGridlines>`}<c:numFmt formatCode="${esc(right ? c.rightFormat : c.format)}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${text(1000, MUTED)}<c:crossAx val="${cross}"/><c:crosses val="${right ? "max" : "autoZero"}"/><c:crossBetween val="between"/></c:valAx>`;
  const hasRight = c.series.some((s) => s.right);
  const axesXml = catAx(1, 2, false) + valAx(2, 1, false) + (hasRight ? catAx(3, 4, true) + valAx(4, 3, true) : "");
  const legend = c.series.length > 1 ? `<c:legend><c:legendPos val="b"/><c:overlay val="0"/>${text(1000, "222326")}</c:legend>` : "";
  return `${XML}<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`
    + `<c:date1904 val="0"/><c:roundedCorners val="0"/><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/>${parts.join("")}${axesXml}<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:plotArea>${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>`
    + `<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${text(1000, MUTED)}<c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>`;
}

/**
 * The embedded workbook behind a native chart: one sheet, "Sheet1", with the categories down column A from row 2 and
 * each series in its own column, its name in row 1, exactly the ranges the chart part points at.
 */
export function chartWorkbook(c: NativeChart): Uint8Array {
  const cell = (ref: string, v: string | number | null) => (v === null ? "" : typeof v === "number" ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`);
  const header = `<row r="1">${c.series.map((s, i) => cell(`${columnName(i + 1)}1`, s.name)).join("")}</row>`;
  const rows = c.categories.map((cat, r) => `<row r="${r + 2}">${cell(`A${r + 2}`, cat)}${c.series.map((s, i) => cell(`${columnName(i + 1)}${r + 2}`, s.values[r] ?? null)).join("")}</row>`).join("");
  const sheet = `${XML}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${header}${rows}</sheetData></worksheet>`;
  const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  return zip([
    { name: "[Content_Types].xml", data: `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
    { name: "_rels/.rels", data: `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", data: `${XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${R}"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", data: `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>` },
    { name: "xl/styles.xml", data: `${XML}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs></styleSheet>` },
    { name: "xl/worksheets/sheet1.xml", data: sheet },
  ]);
}
