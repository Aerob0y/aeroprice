/**
 * The Key charts pack (docs/modules/graphing/spec.md GRA-PACK-001 to 003, docs/modules/ui/spec.md UI-KEY-004).
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ChartSpec, KeyChart } from "../src/contracts/chart.js";
import { fitBox, isNumberCell, PACK_CHART_BOX, PACK_TABLE_ROWS, packFileName, packSlides, packTable, tableColumnShares, tableFontSize } from "../src/graphing/pack.js";
import { buildPptx } from "../src/graphing/pptx.js";
import { buildPdf, helveticaWidth, pdfText, wrapText } from "../src/graphing/pdf.js";
import { crc32, zip } from "../src/graphing/zip.js";
import { KeyChartsPage } from "../src/app/components/KeyCharts.js";

const free = (id: string, note?: string): ChartSpec => ({ id, title: `Chart ${id}`, node: "x", measure: "m", x: "FY", series: null, filters: {}, drill: null, type: "line", ...(note ? { note } : {}) });
const charts: KeyChart[] = [
  free("a", "Prices rise 4% a year"),
  { kind: "section", id: "s1", title: "Capex", layout: "2x1", note: "What the airport builds" },
  free("b"),
  { kind: "view", id: "v", title: "Checks", topic: "prices", step: { kind: "view", name: "comcomChecks" }, version: "Base", baseline: null },
  { kind: "section", id: "s2", title: "Empty", layout: "1x1" },
  { kind: "section", id: "s3", title: "Tables only", layout: "1x1" },
  { kind: "view", id: "t", title: "Decisions", topic: "options", step: { kind: "summary" }, version: "Base", baseline: null },
];

/** Read a stored (uncompressed) ZIP: name to bytes, checking each CRC. */
function unzip(bytes: Uint8Array): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>();
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 0;
  while (v.getUint32(at, true) === 0x04034b50) {
    expect(v.getUint16(at + 8, true)).toBe(0);
    const crc = v.getUint32(at + 14, true);
    const size = v.getUint32(at + 18, true);
    const nameLen = v.getUint16(at + 26, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 30, at + 30 + nameLen));
    const data = bytes.subarray(at + 30 + nameLen, at + 30 + nameLen + size);
    expect(crc32(data)).toBe(crc);
    out.set(name, data);
    at += 30 + nameLen + size;
  }
  expect(v.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
  expect(v.getUint16(bytes.length - 12, true)).toBe(out.size);
  return out;
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const text = (b: Uint8Array | undefined) => new TextDecoder().decode(b);

describe("Key charts pack", () => {
  it("runs in page order, sections as dividers, notes as takeaway titles, leaving out what has no chart (covers GRA-PACK-001)", () => {
    const { slides, leftOut } = packSlides(charts, (id) => id !== "v" && id !== "t");
    expect(slides.map((s) => [s.kind, s.title, s.subtitle, s.section])).toEqual([
      ["chart", "Prices rise 4% a year", "Chart a", ""],
      ["section", "Capex", "What the airport builds", "Capex"],
      ["chart", "Chart b", "", "Capex"],
    ]);
    expect(leftOut).toEqual(["Checks", "Decisions"]);
    expect(packSlides(charts, () => true, (c) => `#${c.id}`).slides.map((s) => s.title)).toEqual(["Prices rise 4% a year", "Capex", "#b", "#v", "Tables only", "#t"]);
    expect(packFileName("Southlake Regional (draft)", "pptx")).toBe("Southlake-Regional-draft-key-charts.pptx");
    expect(fitBox(PACK_CHART_BOX, 1200, 1200)).toMatchObject({ height: 5.2, width: 5.2, y: PACK_CHART_BOX.y });
    expect(fitBox(PACK_CHART_BOX, 2500, 520).width).toBeCloseTo(12.5);
  });

  it("turns a view that shows a table into table slides, a long table continuing with its header (covers GRA-PACK-001)", () => {
    const projects = packTable(["Project", "Opens", "Cost ($m)"], [["Terminal <east>", "FY2028", "42.5"], ["Apron", "FY2027", "(1,200)"], ["Car park", "–", ""]]);
    expect(projects.numeric).toEqual([false, false, true]);
    expect(packTable(["A"], [["x", "  two   words "]])).toEqual({ header: ["A", ""], rows: [["x", "two words"]], numeric: [false, false] });
    expect(["$12.50", "-4.1%", "1,234", "(30)", "0.5pp"].every(isNumberCell)).toBe(true);
    expect(["FY2028", "n/a", "12 to 14", ""].some(isNumberCell)).toBe(false);
    const long = packTable(["Year", "Price"], Array.from({ length: PACK_TABLE_ROWS * 2 + 1 }, (_, i) => [`FY${2026 + i}`, String(10 + i)]));
    const tables = new Map([["v", projects], ["t", long]]);
    const { slides, leftOut } = packSlides(charts, (id) => id === "a", undefined, (id) => tables.get(id));
    expect(leftOut).toEqual(["Chart b"]);
    expect(slides.map((s) => [s.kind, s.title, s.part ?? "", s.table?.rows.length ?? 0])).toEqual([
      ["chart", "Prices rise 4% a year", "", 0],
      ["section", "Capex", "", 0],
      ["table", "Checks", "", 3],
      ["section", "Tables only", "", 0],
      ["table", "Decisions", "1 of 3", 14],
      ["table", "Decisions", "2 of 3", 14],
      ["table", "Decisions", "3 of 3", 1],
    ]);
    expect(slides[5]!.table!.header).toEqual(["Year", "Price"]);
    expect(slides[5]!.table!.rows[0]).toEqual(["FY2040", "24"]);
    // An entry whose table has no rows is still left out.
    expect(packSlides(charts, () => false, undefined, () => packTable(["A"], [])).leftOut).toHaveLength(4);
  });

  it("writes a table slide as a real PowerPoint table (covers GRA-PACK-004)", () => {
    const table = packTable(["Project", "Opens", "Cost ($m)"], [["Terminal <east>", "FY2028", "42.5"], ["Apron & taxiway", "FY2027", "8.0"]]);
    const { slides } = packSlides([{ kind: "view", id: "v", title: "Project register", topic: "capex", step: { kind: "view", name: "projects" }, version: "Base", baseline: null, note: "Two projects carry the plan" }], () => false, undefined, () => table);
    const xml = text(unzip(buildPptx(slides, new Map(), { title: "t", source: "Source: aeroprice" })).get("ppt/slides/slide1.xml"));
    expect(xml).toContain('<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">');
    expect(xml).not.toContain("<p:pic>");
    expect(xml.match(/<a:gridCol /g)).toHaveLength(3);
    expect(xml.match(/<a:tr /g)).toHaveLength(3);
    expect(xml).toContain("<a:t>Two projects carry the plan</a:t>");
    expect(xml).toContain("<a:t>Terminal &lt;east&gt;</a:t>");
    expect(xml).toContain("<a:t>Apron &amp; taxiway</a:t>");
    // The header is bold in the title font; the number column is set right, the others left.
    expect(xml).toMatch(/<a:pPr algn="l"\/><a:r><a:rPr lang="en-NZ" sz="1200" b="1" dirty="0">.*?<a:latin typeface="Inter Tight"\/><\/a:rPr><a:t>Project<\/a:t>/);
    expect(xml).toMatch(/<a:pPr algn="r"\/><a:r><a:rPr lang="en-NZ" sz="1200" dirty="0">.*?<a:latin typeface="Inter"\/><\/a:rPr><a:t>42\.5<\/a:t>/);
    // Columns fill the 12.5 in box, the widest text getting the widest column.
    const widths = [...xml.matchAll(/<a:gridCol w="(\d+)"\/>/g)].map((m) => Number(m[1]));
    expect(Math.abs(widths.reduce((a, b) => a + b, 0) - 12.5 * 914400)).toBeLessThan(3);
    expect(widths[0]).toBeGreaterThan(widths[1]!);
    expect(tableColumnShares(table).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect([3, 8, 11, 14, 20].map(tableFontSize)).toEqual([12, 11, 10, 9, 8]);
    const long = packSlides([{ kind: "view", id: "v", title: "Prices", topic: "prices", step: { kind: "view", name: "x" }, version: "Base", baseline: null }], () => false, undefined, () => packTable(["Year"], Array.from({ length: 15 }, (_, i) => [`FY${2026 + i}`]))).slides;
    expect(text(unzip(buildPptx(long, new Map(), { title: "t", source: "" })).get("ppt/slides/slide2.xml"))).toContain("<a:t>Table 2 of 2</a:t>");
  });

  it("writes a table slide's rows as real text in the PDF (covers GRA-PACK-005)", () => {
    const table = packTable(["Project", "Cost ($m)"], [["Terminal (east)", "42.5"], [`A very long project name ${"that cannot fit ".repeat(12)}`, "8.0"]]);
    const { slides } = packSlides([{ kind: "view", id: "v", title: "Project register", topic: "capex", step: { kind: "view", name: "projects" }, version: "Base", baseline: null }], () => false, undefined, () => table);
    const s = new TextDecoder("latin1").decode(buildPdf(slides, new Map(), { title: "t", source: "" }));
    expect(s).toContain("/Count 1");
    expect(s).toMatch(/\/F2 12 Tf [\d. ]+ rg [\d.]+ [\d.]+ Td \(Project\) Tj/);
    expect(s).toContain("(Terminal \\(east\\)) Tj");
    expect(s).toMatch(/\(A very long project name[^)]*\.\.\.\) Tj/);
    // The number column ends at the box's right edge less its padding: 30 pt + 900 pt - 4 pt.
    const x = Number(/([\d.]+) [\d.]+ Td \(42\.5\) Tj/.exec(s)![1]);
    expect(x + helveticaWidth("42.5") * 12).toBeCloseTo(0.417 * 72 + 12.5 * 72 - 4, 1);
    expect(s.match(/ l S\n/g)).toHaveLength(3);
    expect(s).not.toContain("/Subtype /Image");
  });

  it("writes a PowerPoint file with one 16:9 slide each, editable titles and the chart pictures (covers GRA-PACK-002)", () => {
    const { slides } = packSlides(charts, (id) => id === "a" || id === "b");
    const pictures = new Map([["a", { png: PNG, width: 2500, height: 1000 }]]);
    const bytes = buildPptx(slides, pictures, { title: "Southlake: Key charts", source: "Source: aeroprice" });
    expect(buildPptx(slides, pictures, { title: "Southlake: Key charts", source: "Source: aeroprice" })).toEqual(bytes);
    const files = unzip(bytes);
    expect([...files.keys()].slice(0, 2)).toEqual(["[Content_Types].xml", "_rels/.rels"]);
    const pres = text(files.get("ppt/presentation.xml"));
    expect(pres).toContain('<p:sldSz cx="12192000" cy="6858000"/>');
    expect(pres.match(/<p:sldId /g)).toHaveLength(3);
    const types = text(files.get("[Content_Types].xml"));
    for (let i = 1; i <= 3; i++) {
      expect(types).toContain(`/ppt/slides/slide${i}.xml`);
      expect(files.has(`ppt/slides/slide${i}.xml`)).toBe(true);
    }
    const first = text(files.get("ppt/slides/slide1.xml"));
    expect(first).toContain('<p:cNvSpPr txBox="1"/>');
    expect(first).toContain("<a:t>Prices rise 4% a year</a:t>");
    expect(first).toContain("<a:t>Chart a</a:t>");
    expect(first).toContain('r:embed="rId2"');
    expect(text(files.get("ppt/slides/_rels/slide1.xml.rels"))).toContain("../media/image1.png");
    expect(files.get("ppt/media/image1.png")).toEqual(PNG);
    // Full-width box, 12.5 in, shape kept.
    expect(first).toContain(`<a:ext cx="${12.5 * 914400}" cy="${5 * 914400}"/>`);
    expect(text(files.get("ppt/slides/slide2.xml"))).toContain("<a:t>Capex</a:t>");
    // A chart slide with no picture keeps its title, and no picture part.
    expect(text(files.get("ppt/slides/slide3.xml"))).not.toContain("<p:pic>");
    expect(text(files.get("ppt/slides/slide3.xml"))).toContain("<a:t>Capex  ·  Source: aeroprice</a:t>");
    expect(buildPptx([{ kind: "chart", id: "x", title: "A < B & C", subtitle: "", section: "" }], new Map(), { title: "t", source: "" }).length).toBeGreaterThan(0);
    expect(text(unzip(buildPptx([{ kind: "chart", id: "x", title: "A < B & C", subtitle: "", section: "" }], new Map(), { title: "t", source: "" })).get("ppt/slides/slide1.xml"))).toContain("A &lt; B &amp; C");
  });

  it("writes a PDF with one 16:9 page each, real text and the chart pictures (covers GRA-PACK-003)", () => {
    const { slides } = packSlides(charts, (id) => id === "a" || id === "b");
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const bytes = buildPdf(slides, new Map([["a", { jpeg, width: 1200, height: 500 }]]), { title: "Southlake (draft)", source: "Source: aeroprice" });
    const s = new TextDecoder("latin1").decode(bytes);
    expect(s.startsWith("%PDF-1.4\n")).toBe(true);
    expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(s).toContain("/Count 3");
    expect(s.match(/\/MediaBox \[0 0 960 540\]/g)).toHaveLength(3);
    expect(s).toContain("(Prices rise 4% a year) Tj");
    expect(s).toContain("/Title (Southlake \\(draft\\))");
    expect(s.match(/\/Subtype \/Image/g)).toHaveLength(1);
    expect(s).toContain("/Filter /DCTDecode");
    // The cross-reference table points at each object.
    const xref = s.slice(s.indexOf("xref\n"));
    const offsets = [...xref.matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    offsets.forEach((o, i) => expect(s.slice(o, o + 12).startsWith(`${i + 1} 0 obj`)).toBe(true));
    expect(Number(s.slice(s.lastIndexOf("startxref\n") + 10).trim().split("\n")[0])).toBe(s.indexOf("xref\n"));
    expect(pdfText("a(b)\\ – é 😀")).toBe("a\\(b\\)\\\\ - \\351 ?");
    expect(wrapText("one two three four", 9)).toEqual(["one two", "three", "four"]);
  });

  it("offers PowerPoint and PDF downloads on Key charts (covers UI-KEY-004)", () => {
    const html = renderToStaticMarkup(createElement(KeyChartsPage, { charts, apply: () => {}, drawFree: () => null, drawView: () => null }));
    // One Download button holds the three (UI-NEXT-029).
    expect(html).toMatch(/<button class="menu-button" aria-haspopup="menu" aria-expanded="false">Download /);
    expect(readFileSync("src/app/components/KeyCharts.tsx", "utf8")).toMatch(/label: "PowerPoint",[^}]*downloadPack\("pptx"\)[^]*label: "PDF",[^}]*downloadPack\("pdf"\)/);
    const empty = renderToStaticMarkup(createElement(KeyChartsPage, { charts: [], apply: () => {}, drawFree: () => null, drawView: () => null }));
    expect(empty).toMatch(/<button class="menu-button" aria-haspopup="menu" aria-expanded="false" disabled="">Download /);
    expect(zip([]).length).toBe(22);
  });
});
