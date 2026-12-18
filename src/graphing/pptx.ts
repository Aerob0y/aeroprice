/**
 * The Key charts pack as a PowerPoint file (GRA-PACK-002): one 16:9 slide per pack slide, in order. A chart slide has
 * its takeaway title and subtitle as editable text boxes, the chart as a real PowerPoint chart with its data
 * embedded where it can be (GRA-PACK-007), else as a picture in the full-width chart box
 * (12.5 x 5.2 in, its shape kept), and the section and source in the footer; a table slide has a real, editable
 * PowerPoint table in the same box (GRA-PACK-004); a section slide is a divider with the section's name. House style: Inter Tight titles in off-black, Inter body text in grey, white slides. Pure: the
 * pictures come in as PNG bytes, the file goes out as bytes.
 */
import { exhibitBox, fitBox, pointsBox, tableColumnShares, tableFontSize, type PackSlide, type PackTable } from "./pack.js";
import { zip } from "./zip.js";
import { chartPartXml, chartWorkbook, type NativeChart } from "./pptxChart.js";
import type { PackTemplate } from "./pptxTemplate.js";

export interface PackPicture {
  png: Uint8Array;
  /** The picture's size in pixels, for its shape. */
  width: number;
  height: number;
}

const EMU = 914400;
const emu = (inches: number) => Math.round(inches * EMU);
// PowerPoint's own 16:9 size, exactly.
const SLIDE_W = 12192000;
const SLIDE_H = 6858000;
const TITLE = "222326";
const MUTED = "64676C";
const ACCENT = "0E6B6B";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function rels(items: { id: string; type: string; target: string }[]): string {
  return `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map((r) => `<Relationship Id="${r.id}" Type="${REL}/${r.type}" Target="${r.target}"/>`).join("")}</Relationships>`;
}

/** An editable text box. */
function textBox(id: number, name: string, box: { x: number; y: number; w: number; h: number }, text: string, o: { size: number; bold?: boolean; color: string; font: string; anchor?: "t" | "b" | "ctr" }): string {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${esc(name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>`
    + `<p:spPr><a:xfrm><a:off x="${emu(box.x)}" y="${emu(box.y)}"/><a:ext cx="${emu(box.w)}" cy="${emu(box.h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>`
    + `<p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="${o.anchor ?? "t"}"><a:normAutofit/></a:bodyPr><a:lstStyle/>`
    + `<a:p><a:r><a:rPr lang="en-NZ" sz="${o.size * 100}"${o.bold ? ' b="1"' : ""} dirty="0"><a:solidFill><a:srgbClr val="${o.color}"/></a:solidFill><a:latin typeface="${o.font}"/></a:rPr><a:t>${esc(text)}</a:t></a:r></a:p></p:txBody></p:sp>`;
}

const RULE = "D9D9D6";
const TABLE_ROW_IN = 0.33;

/**
 * A real PowerPoint table (GRA-PACK-004): editable cells in the house fonts, the header in bold over an accent rule,
 * a thin rule under each row, numbers set right, no fill.
 */
function tableXml(id: number, table: PackTable, box: { x: number; y: number; width: number }): string {
  const size = tableFontSize(table.header.length) * 100;
  const widths = tableColumnShares(table).map((sh) => emu(box.width * sh));
  const rowH = emu(TABLE_ROW_IN);
  const cell = (text: string, col: number, header: boolean) =>
    `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="${table.numeric[col] ? "r" : "l"}"/><a:r><a:rPr lang="en-NZ" sz="${size}"${header ? ' b="1"' : ""} dirty="0"><a:solidFill><a:srgbClr val="${TITLE}"/></a:solidFill><a:latin typeface="${header ? "Inter Tight" : "Inter"}"/></a:rPr><a:t>${esc(text)}</a:t></a:r></a:p></a:txBody>`
    + `<a:tcPr marL="45720" marR="45720" marT="27432" marB="27432" anchor="ctr"><a:lnL w="0"><a:noFill/></a:lnL><a:lnR w="0"><a:noFill/></a:lnR><a:lnT w="0"><a:noFill/></a:lnT>`
    + `<a:lnB w="${header ? 19050 : 6350}"><a:solidFill><a:srgbClr val="${header ? ACCENT : RULE}"/></a:solidFill></a:lnB><a:noFill/></a:tcPr></a:tc>`;
  const row = (cells: string[], header: boolean) => `<a:tr h="${rowH}">${cells.map((c, i) => cell(c, i, header)).join("")}</a:tr>`;
  const height = rowH * (table.rows.length + 1);
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>`
    + `<p:xfrm><a:off x="${emu(box.x)}" y="${emu(box.y)}"/><a:ext cx="${widths.reduce((a, b) => a + b, 0)}" cy="${height}"/></p:xfrm>`
    + `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/><a:tblGrid>${widths.map((w) => `<a:gridCol w="${w}"/>`).join("")}</a:tblGrid>`
    + `${row(table.header, true)}${table.rows.map((r) => row(r, false)).join("")}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
}

/**
 * The slide's bullet points as one editable text box (GRA-PACK-007): a paragraph a point with a hanging indent, a
 * bullet for a plain point and its bold number (then a tab, so its text lines up with the rest) for a point marked on
 * the chart.
 */
function pointsXml(id: number, s: PackSlide): string {
  const box = pointsBox(s);
  const sz = box.size * 100;
  const run = (text: string, o: { bold?: boolean; color: string }) => `<a:r><a:rPr lang="en-NZ" sz="${sz}"${o.bold ? ' b="1"' : ""} dirty="0"><a:solidFill><a:srgbClr val="${o.color}"/></a:solidFill><a:latin typeface="Inter"/></a:rPr><a:t xml:space="preserve">${esc(text)}</a:t></a:r>`;
  const paras = (s.points ?? []).map((p) =>
    `<a:p><a:pPr marL="285750" indent="-285750"><a:spcAft><a:spcPts val="900"/></a:spcAft>${p.n === null ? `<a:buClr><a:srgbClr val="${ACCENT}"/></a:buClr><a:buFont typeface="Arial"/><a:buChar char="&#8226;"/>` : "<a:buNone/>"}</a:pPr>`
    + `${p.n === null ? "" : run(`${p.n}\t`, { bold: true, color: ACCENT })}${run(p.text, { color: TITLE })}</a:p>`).join("");
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Points"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>`
    + `<p:spPr><a:xfrm><a:off x="${emu(box.x)}" y="${emu(box.y)}"/><a:ext cx="${emu(box.width)}" cy="${emu(box.height)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>`
    + `<p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="t"><a:normAutofit/></a:bodyPr><a:lstStyle/>${paras}</p:txBody></p:sp>`;
}

/** The slide's title as the layout's title placeholder, so the template's title style applies (GRA-PACK-008). */
function titlePlaceholder(id: number, title: string, box: { x: number; y: number; w: number; h: number }, anchor: "t" | "b"): string {
  // In the house title's place, shrinking to fit, so a large template title never runs into the subtitle.
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Title"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>`
    + `<p:spPr><a:xfrm><a:off x="${emu(box.x)}" y="${emu(box.y)}"/><a:ext cx="${emu(box.w)}" cy="${emu(box.h)}"/></a:xfrm></p:spPr>`
    + `<p:txBody><a:bodyPr lIns="0" tIns="0" rIns="0" bIns="0" anchor="${anchor}"><a:normAutofit/></a:bodyPr><a:lstStyle/><a:p><a:pPr algn="l"/><a:r><a:rPr lang="en-NZ" dirty="0"/><a:t>${esc(title)}</a:t></a:r></a:p></p:txBody></p:sp>`;
}

/**
 * A slide drawn for the house size, moved onto a template (GRA-PACK-008): the house fonts and colours become the
 * template's theme fonts and colours, and on a slide of another size every shape but the title sits in one group
 * scaled to it.
 */
function onTemplate(xml: string, t: PackTemplate): string {
  let out = xml
    .replace(/typeface="Inter Tight"/g, 'typeface="+mj-lt"')
    .replace(/typeface="Inter"/g, 'typeface="+mn-lt"')
    .replace(new RegExp(`<a:srgbClr val="${TITLE}"/>`, "g"), '<a:schemeClr val="tx1"/>')
    .replace(new RegExp(`<a:srgbClr val="${MUTED}"/>`, "g"), '<a:schemeClr val="tx1"><a:lumMod val="65000"/><a:lumOff val="35000"/></a:schemeClr>')
    .replace(new RegExp(`<a:srgbClr val="${ACCENT}"/>`, "g"), '<a:schemeClr val="accent1"/>');
  if (t.width === SLIDE_W && t.height === SLIDE_H) return out;
  const head = '<p:grpSpPr/>';
  const at = out.indexOf(head) + head.length;
  const end = out.indexOf("</p:spTree>");
  const body = out.slice(at, end);
  const title = /<p:sp><p:nvSpPr><p:cNvPr id="\d+" name="Title"\/><p:cNvSpPr><a:spLocks[\s\S]*?<\/p:sp>/.exec(body)?.[0] ?? "";
  const rest = body.replace(title, "");
  if (!rest) return out;
  const sx = t.width / SLIDE_W, sy = t.height / SLIDE_H;
  const placed = title.replace(/<a:off x="(\d+)" y="(\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"\/>/, (_m, x: string, y: string, w: string, h: string) => `<a:off x="${Math.round(+x * sx)}" y="${Math.round(+y * sy)}"/><a:ext cx="${Math.round(+w * sx)}" cy="${Math.round(+h * sy)}"/>`);
  const group = `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="90" name="Exhibit"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${t.width}" cy="${t.height}"/><a:chOff x="0" y="0"/><a:chExt cx="${SLIDE_W}" cy="${SLIDE_H}"/></a:xfrm></p:grpSpPr>${rest}</p:grpSp>`;
  out = out.slice(0, at) + placed + group + out.slice(end);
  return out;
}

/** The house series colours, in the order of the house theme's accents 1 to 6. */
const HOUSE_ACCENTS = ["12243D", "0E6B6B", "C8781E", "6C8EBF", "7E8C3A", "9B5C7E"];

/**
 * A real chart on a template (GRA-PACK-008): the theme's body font, and each house series colour as the template's
 * accent in the same place, so the chart takes the client's colours; any other colour (a chart_style colour, a faded
 * version) is kept as drawn.
 */
function chartOnTemplate(xml: string): string {
  let out = xml.replace(/typeface="Inter"/g, 'typeface="+mn-lt"');
  HOUSE_ACCENTS.forEach((c, i) => { out = out.replace(new RegExp(`<a:srgbClr val="${c}"/>`, "g"), `<a:schemeClr val="accent${i + 1}"/>`); });
  return out;
}

function slideXml(s: PackSlide, picture: PackPicture | undefined, source: string, native: NativeChart | undefined = undefined, templated = false): string {
  const shapes: string[] = [];
  if (s.kind === "section") {
    shapes.push(`<p:sp><p:nvSpPr><p:cNvPr id="2" name="Rule"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${emu(0.417)}" y="${emu(3.2)}"/><a:ext cx="${emu(1.2)}" cy="${emu(0.06)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${ACCENT}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`);
    shapes.push(templated ? titlePlaceholder(3, s.title, { x: 0.417, y: 3.4, w: 12.5, h: 1.0 }, "t") : textBox(3, "Title", { x: 0.417, y: 3.4, w: 12.5, h: 1.0 }, s.title, { size: 36, bold: true, color: TITLE, font: "Inter Tight" }));
    if (s.subtitle) shapes.push(textBox(4, "Subtitle", { x: 0.417, y: 4.45, w: 12.5, h: 0.8 }, s.subtitle, { size: 16, color: MUTED, font: "Inter" }));
  } else {
    shapes.push(templated ? titlePlaceholder(2, s.title, { x: 0.417, y: 0.4, w: 12.5, h: 0.75 }, "b") : textBox(2, "Title", { x: 0.417, y: 0.4, w: 12.5, h: 0.75 }, s.title, { size: 26, bold: true, color: TITLE, font: "Inter Tight", anchor: "b" }));
    // A real chart has no title of its own, so what the drawn chart said under its title (its unit) goes here.
    const under = [s.subtitle || native?.caption || "", s.part ? `Table ${s.part}` : ""].filter(Boolean).join("  ·  ");
    if (under) shapes.push(textBox(3, "Subtitle", { x: 0.417, y: 1.15, w: 12.5, h: 0.35 }, under, { size: 14, color: MUTED, font: "Inter" }));
    const box = exhibitBox(s);
    if (s.kind === "table" && s.table) shapes.push(tableXml(4, s.table, box));
    if (s.points?.length) shapes.push(pointsXml(6, s));
    if (native) {
      // A real chart (GRA-PACK-007) fills the exhibit box; its data is in the embedded workbook.
      shapes.push(`<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="Chart" descr="${esc(s.subtitle || s.title)}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>`
        + `<p:xfrm><a:off x="${emu(box.x)}" y="${emu(box.y)}"/><a:ext cx="${emu(box.width)}" cy="${emu(box.height)}"/></p:xfrm>`
        + `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId2"/></a:graphicData></a:graphic></p:graphicFrame>`);
    } else if (picture) {
      const f = fitBox(box, picture.width, picture.height);
      shapes.push(`<p:pic><p:nvPicPr><p:cNvPr id="4" name="Chart" descr="${esc(s.subtitle || s.title)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>`
        + `<p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>`
        + `<p:spPr><a:xfrm><a:off x="${emu(f.x)}" y="${emu(f.y)}"/><a:ext cx="${emu(f.width)}" cy="${emu(f.height)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`);
    }
    const foot = [s.section, source].filter(Boolean).join("  ·  ");
    if (foot) shapes.push(textBox(5, "Footer", { x: 0.417, y: 7.0, w: 12.5, h: 0.3 }, foot, { size: 9, color: MUTED, font: "Inter" }));
  }
  return `${XML}<p:sld ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapes.join("")}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
}

const THEME = `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="aeroprice"><a:themeElements>`
  + `<a:clrScheme name="aeroprice"><a:dk1><a:srgbClr val="222326"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="12243D"/></a:dk2><a:lt2><a:srgbClr val="FAFAF8"/></a:lt2>`
  + `<a:accent1><a:srgbClr val="12243D"/></a:accent1><a:accent2><a:srgbClr val="0E6B6B"/></a:accent2><a:accent3><a:srgbClr val="C8781E"/></a:accent3><a:accent4><a:srgbClr val="6C8EBF"/></a:accent4><a:accent5><a:srgbClr val="7E8C3A"/></a:accent5><a:accent6><a:srgbClr val="9B5C7E"/></a:accent6>`
  + `<a:hlink><a:srgbClr val="0E6B6B"/></a:hlink><a:folHlink><a:srgbClr val="5FA19C"/></a:folHlink></a:clrScheme>`
  + `<a:fontScheme name="aeroprice"><a:majorFont><a:latin typeface="Inter Tight"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Inter"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>`
  + `<a:fmtScheme name="aeroprice"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>`
  + `<a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>`
  + `<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>`
  + `<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>`
  + `</a:themeElements></a:theme>`;

const EMPTY_TREE = '<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>';
const MASTER = `${XML}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>`
  + `<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>`
  + `<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="2600"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="1400"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1400"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`;
const LAYOUT = `${XML}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank">${EMPTY_TREE.slice("<p:cSld>".length)}<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

/**
 * Build the .pptx bytes. `pictures` holds each chart slide's picture by slide id; a chart slide without one keeps
 * its title only. `source` goes in every chart slide's footer.
 */
export function buildPptx(slides: readonly PackSlide[], pictures: ReadonlyMap<string, PackPicture>, o: { title: string; source: string; template?: PackTemplate | null | undefined }, natives: ReadonlyMap<string, NativeChart> = new Map()): Uint8Array {
  const t = o.template ?? null;
  const media = (i: number) => (t ? `pack-image${i + 1}.png` : `image${i + 1}.png`);
  const files: { name: string; data: Uint8Array | string }[] = [];
  const n = slides.length;
  const slideFiles: { name: string; data: string }[] = [];
  const charts: number[] = [];
  slides.forEach((s, i) => {
    const native = s.kind === "chart" ? natives.get(s.id) : undefined;
    const pic = s.kind === "chart" && !native ? pictures.get(s.id) : undefined;
    const r = [{ id: "rId1", type: "slideLayout", target: t ? `../${t.layout.slice("ppt/".length)}` : "../slideLayouts/slideLayout1.xml" }];
    if (native) {
      const k = charts.length + 1;
      charts.push(k);
      files.push({ name: `ppt/charts/chart${k}.xml`, data: t ? chartOnTemplate(chartPartXml(native)) : chartPartXml(native) });
      files.push({ name: `ppt/charts/_rels/chart${k}.xml.rels`, data: rels([{ id: "rId1", type: "package", target: `../embeddings/Microsoft_Excel_Worksheet${k}.xlsx` }]) });
      files.push({ name: `ppt/embeddings/Microsoft_Excel_Worksheet${k}.xlsx`, data: chartWorkbook(native) });
      r.push({ id: "rId2", type: "chart", target: `../charts/chart${k}.xml` });
    } else if (pic) {
      files.push({ name: `ppt/media/${media(i)}`, data: pic.png });
      r.push({ id: "rId2", type: "image", target: `../media/${media(i)}` });
    }
    const xml = slideXml(s, pic, o.source, native, !!t);
    slideFiles.push({ name: `ppt/slides/slide${i + 1}.xml`, data: t ? onTemplate(xml, t) : xml });
    slideFiles.push({ name: `ppt/slides/_rels/slide${i + 1}.xml.rels`, data: rels(r) });
  });
  const own = `<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>`
    + `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>`
    + Array.from({ length: n }, (_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join("")
    + charts.map((k) => `<Override PartName="/ppt/charts/chart${k}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`).join("");
  const baseDefaults = new Map([["rels", "application/vnd.openxmlformats-package.relationships+xml"], ["xml", "application/xml"], ["png", "image/png"], ["xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"]]);
  const types = t
    ? `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
      + [...new Map([...t.defaults, ...baseDefaults])].sort(([a], [b]) => (a < b ? -1 : 1)).map(([e, c]) => `<Default Extension="${esc(e)}" ContentType="${esc(c)}"/>`).join("")
      + own.replace(`<Override PartName="/docProps/core.xml"`, `${[...t.overrides].sort(([a], [b]) => (a < b ? -1 : 1)).map(([p, c]) => `<Override PartName="/${esc(p)}" ContentType="${esc(c)}"/>`).join("")}<Override PartName="/docProps/core.xml"`)
      + `</Types>`
    : `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/>`
      + `<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>`
      + `<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>`
      + `<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>`
      + `<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>`
      + own.slice(own.indexOf(`<Override PartName="/docProps/core.xml"`))
      + `</Types>`;
  // With a template its masters come first, then its theme, then the slides; without one, the house master and theme.
  const masters = t ? t.masters : [{ id: "2147483648", target: "ppt/slideMasters/slideMaster1.xml" }];
  const themeAt = masters.length + 1;
  const firstSlide = masters.length + (t && !t.theme ? 1 : 2);
  const presentation = `${XML}<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst>${masters.map((m, i) => `<p:sldMasterId id="${m.id}" r:id="rId${i + 1}"/>`).join("")}</p:sldMasterIdLst>`
    + `<p:sldIdLst>${Array.from({ length: n }, (_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + firstSlide}"/>`).join("")}</p:sldIdLst>`
    + `<p:sldSz cx="${t ? t.width : SLIDE_W}" cy="${t ? t.height : SLIDE_H}"/><p:notesSz cx="6858000" cy="9144000"/>${t ? t.defaultTextStyle : ""}</p:presentation>`;
  const presRels = rels([
    ...masters.map((m, i) => ({ id: `rId${i + 1}`, type: "slideMaster", target: m.target.slice("ppt/".length) })),
    ...(t && !t.theme ? [] : [{ id: `rId${themeAt}`, type: "theme", target: t ? t.theme!.slice("ppt/".length) : "theme/theme1.xml" }]),
    ...Array.from({ length: n }, (_, i) => ({ id: `rId${i + firstSlide}`, type: "slide", target: `slides/slide${i + 1}.xml` })),
  ]);
  const core = `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(o.title)}</dc:title><dc:creator>aeroprice</dc:creator></cp:coreProperties>`;
  return zip([
    { name: "[Content_Types].xml", data: types },
    { name: "_rels/.rels", data: rels([{ id: "rId1", type: "officeDocument", target: "ppt/presentation.xml" }, { id: "rId2", type: "metadata/core-properties", target: "docProps/core.xml" }]).replace(`${REL}/metadata/core-properties`, "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties") },
    { name: "docProps/core.xml", data: core },
    { name: "ppt/presentation.xml", data: presentation },
    { name: "ppt/_rels/presentation.xml.rels", data: presRels },
    ...(t
      ? [...t.parts].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, data]) => ({ name, data }))
      : [
          { name: "ppt/slideMasters/slideMaster1.xml", data: MASTER },
          { name: "ppt/slideMasters/_rels/slideMaster1.xml.rels", data: rels([{ id: "rId1", type: "slideLayout", target: "../slideLayouts/slideLayout1.xml" }, { id: "rId2", type: "theme", target: "../theme/theme1.xml" }]) },
          { name: "ppt/slideLayouts/slideLayout1.xml", data: LAYOUT },
          { name: "ppt/slideLayouts/_rels/slideLayout1.xml.rels", data: rels([{ id: "rId1", type: "slideMaster", target: "../slideMasters/slideMaster1.xml" }]) },
          { name: "ppt/theme/theme1.xml", data: THEME },
        ]),
    ...slideFiles,
    ...files,
  ]);
}
