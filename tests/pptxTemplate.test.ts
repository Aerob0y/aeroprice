/**
 * A client's PowerPoint template for the pack (docs/modules/graphing/spec.md GRA-PACK-008; storage/spec.md
 * STO-TPL-001), with a small fictional Southlake Regional template in tests/fixtures.
 */
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { buildPptx } from "../src/graphing/pptx.js";
import type { PackSlide } from "../src/graphing/pack.js";
import { readTemplate } from "../src/graphing/pptxTemplate.js";
import type { NativeChart } from "../src/graphing/pptxChart.js";
import { fromBase64, toBase64, withPackTemplate } from "../src/app/packTemplate.js";
import { AppState, applyEdit, emptyState } from "../src/state/app.js";

const fixture = new Uint8Array(readFileSync("tests/fixtures/southlake-template.pptx"));
const slides: PackSlide[] = [
  { kind: "section", id: "s", title: "Revenue", subtitle: "", section: "" },
  { kind: "chart", id: "c", title: "Prices rise in FY2029", subtitle: "$ per passenger", section: "Revenue" },
];
const T = "2026-12-18T00:00:00Z";

describe("PowerPoint template", () => {
  it("reads the masters, layouts, theme, logo and size, never the template's slides (covers GRA-PACK-008)", async () => {
    const t = await readTemplate(fixture);
    expect(t.masters.map((m) => m.target)).toEqual(["ppt/slideMasters/slideMaster1.xml"]);
    expect(t.width).toBe(12191695);
    expect(t.fonts).toEqual({ major: "Georgia", minor: "Verdana" });
    expect(new TextDecoder().decode(t.parts.get(t.layout))).toContain('type="titleOnly"');
    expect(new TextDecoder().decode(t.parts.get("ppt/slideMasters/slideMaster1.xml"))).toContain("SOUTHLAKE");
    expect([...t.parts.keys()].some((p) => p.startsWith("ppt/slides/"))).toBe(false);
    await expect(readTemplate(new TextEncoder().encode("not a PowerPoint"))).rejects.toThrow(/not a PowerPoint/);
  });

  it("writes the pack on the template: its master, title placeholders, theme fonts and size (covers GRA-PACK-008)", async () => {
    const t = await readTemplate(fixture);
    const bytes = buildPptx(slides, new Map(), { title: "t", source: "Source: aeroprice", template: t });
    expect(buildPptx(slides, new Map(), { title: "t", source: "Source: aeroprice", template: t })).toEqual(bytes);
    const z = await JSZip.loadAsync(bytes);
    const pres = await z.file("ppt/presentation.xml")!.async("string");
    expect(pres).toContain('<p:sldSz cx="12191695" cy="6858000"/>');
    expect(pres).toContain("<p:defaultTextStyle>");
    const theme = await z.file("ppt/theme/theme1.xml")!.async("string");
    expect(theme).toContain("Southlake Regional");
    const slide = await z.file("ppt/slides/slide2.xml")!.async("string");
    expect(slide).toContain('<p:ph type="title"/>');
    expect(slide).toContain('typeface="+mn-lt"');
    expect(slide).not.toContain('typeface="Inter');
    // Another size: everything but the title in one group scaled to the slide.
    expect(slide).toContain('<a:chExt cx="12192000" cy="6858000"/>');
    expect(await z.file("ppt/slides/_rels/slide2.xml.rels")!.async("string")).toContain(`Target="../${t.layout.slice(4)}"`);
    const types = await z.file("[Content_Types].xml")!.async("string");
    for (const p of t.overrides.keys()) expect(types).toContain(`PartName="/${p}"`);
    expect(types).toContain('Extension="jpeg"');
    // A real chart takes the template's accents for the house colours, and keeps any other colour.
    const chart: NativeChart = { categories: ["FY2026"], series: [{ name: "A", values: [1], colour: "12243D", kind: "bar", right: false, dashed: false }, { name: "B", values: [2], colour: "ABCDEF", kind: "bar", right: false, dashed: false }], caption: "", stacked: true, stackedAreas: false, format: "#,##0", rightFormat: "#,##0", labels: false };
    const withChart = await JSZip.loadAsync(buildPptx(slides, new Map(), { title: "t", source: "", template: t }, new Map([["c", chart]])));
    const part = await withChart.file("ppt/charts/chart1.xml")!.async("string");
    expect(part).toContain('<a:schemeClr val="accent1"/>');
    expect(part).toContain('<a:srgbClr val="ABCDEF"/>');
    expect(part).not.toContain('typeface="Inter"');
    // Without a template the house style is unchanged.
    const house = await JSZip.loadAsync(buildPptx(slides, new Map(), { title: "t", source: "Source: aeroprice" }));
    expect(await house.file("ppt/slides/slide2.xml")!.async("string")).toContain('typeface="Inter Tight"');
    expect(buildPptx(slides, new Map(), { title: "t", source: "Source: aeroprice", template: null })).toEqual(buildPptx(slides, new Map(), { title: "t", source: "Source: aeroprice" }));
  });

  it("keeps the template in the state outside the edit log, on every undo step (covers STO-TPL-001)", () => {
    const data = toBase64(fixture);
    expect(fromBase64(data)).toEqual(fixture);
    let history = [emptyState(), applyEdit(emptyState(), { kind: "setSetting", key: "firstFY", value: 2027 }, T)];
    history = withPackTemplate(history, { name: "southlake-template.pptx", data });
    expect(history.every((s) => s.packTemplate?.name === "southlake-template.pptx")).toBe(true);
    expect(AppState.parse(history[1]).packTemplate?.data).toBe(data);
    // An edit keeps it, and the log never holds the file.
    const next = applyEdit(history[1]!, { kind: "setSetting", key: "lastFY", value: 2040 }, T);
    expect(next.packTemplate?.data).toBe(data);
    expect(JSON.stringify(next.log)).not.toContain(data.slice(0, 40));
    expect(withPackTemplate(history, null).every((s) => !("packTemplate" in s))).toBe(true);
  });
});
