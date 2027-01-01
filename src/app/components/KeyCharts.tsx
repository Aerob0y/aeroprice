/**
 * The Key charts page (UI-STORY-005, UI-KEY-001 to 003): the airport's own charts in page order, each with move up and
 * down, rename, remove and a short note; section headings whose charts sit on slides of the section's panel layout;
 * and each section's slides downloaded as PowerPoint-sized pictures.
 */
import * as echarts from "echarts";
import { useRef, useState, type ReactNode } from "react";
import { isSavedView, isText, type ChartSpec, type KeyChart, type KeySection, type KeyText, type PanelLayout, type SavedView } from "../../contracts/chart.js";
import { numberedPoints, parsePoints, pointsText } from "../../graphing/points.js";
import type { Edit } from "../../state/app.js";
import { keyGroups, LAYOUTS, SLIDE, slideBoxes, slideFileName, type KeyEntry, type KeyGroup } from "../keyCharts.js";
import { FONTS, INK } from "../theme.js";
import { pngDataUrlWithDensity, SLIDE_PPI } from "./imageExport.js";
import { saveFile } from "./DownloadImage.js";
import { Menu } from "./Menu.js";
import { savedViewHeading } from "./Story.js";
import { packFileName, packSlides, packTable, type PackTable } from "../../graphing/pack.js";
import { chartExcelFileName, chartSheet, chartWorkbookPlan, tableSheet, writeChartWorkbook } from "../../graphing/chartExcel.js";
import { chartSources } from "./Chart.js";
import { readGrid } from "./TableCopy.js";
import { PACK_PICTURE, svgPicture } from "../svgPicture.js";
import { buildPptx, type PackPicture } from "../../graphing/pptx.js";
import { nativeChartOf, type NativeChart } from "../../graphing/pptxChart.js";
import { withDrawnSeries } from "../../graphing/mixed.js";
import { readTemplate } from "../../graphing/pptxTemplate.js";
import { fromBase64, toBase64, type KeptTemplate } from "../packTemplate.js";
import { buildPdf, type PdfPicture } from "../../graphing/pdf.js";
import { STARTER_PACKS, starterPack, type StarterPackId } from "../starterPacks.js";

export interface KeyChartsProps {
  charts: readonly KeyChart[];
  apply: (e: Edit) => void;
  /** Draw a free chart (the chart builder) without its panel. */
  drawFree: (c: ChartSpec) => ReactNode;
  /** Draw a saved view in its panel, with these controls in its heading row. */
  drawView: (v: SavedView, controls: ReactNode) => ReactNode;
  /** A new section's id (the app's clock); tests pass a fixed one. */
  newId?: () => string;
  /** The model's name, for the pack's file name and title, and the source line for its footers. */
  modelName?: string;
  sourceNote?: string;
  /** The PowerPoint template the pack uses, and how to set or clear it (GRA-PACK-008). */
  template?: KeptTemplate | undefined;
  onTemplate?: ((t: KeptTemplate | null) => void) | undefined;
  /** The version drawn and the compared-with version, for the views a starter pack adds (UI-KEY-007). */
  pick?: { version: string; baseline: string | null };
  /** False in presentation mode (UI-PRES-001): no moving, renaming, removing, sections or note editing; notes still show. */
  editable?: boolean;
}

/** Move up, move down, rename and remove for one entry (UI-KEY-002). */
function Controls(props: { entry: KeyChart; index: number; count: number; apply: (e: Edit) => void; onRename: () => void }) {
  const { entry, index, apply } = props;
  return (
    <span className="key-controls">
      <button className="link" title="Move up" aria-label="Move up" disabled={index === 0} onClick={() => apply({ kind: "moveChart", id: entry.id, to: index - 1 })}>↑</button>
      <button className="link" title="Move down" aria-label="Move down" disabled={index === props.count - 1} onClick={() => apply({ kind: "moveChart", id: entry.id, to: index + 1 })}>↓</button>
      <button className="link" onClick={props.onRename}>Rename</button>
      <button className="link" onClick={() => apply({ kind: "removeChart", id: entry.id })}>Remove</button>
    </span>
  );
}

/** A name box shown while renaming; Enter or leaving the box keeps the name, Escape drops it. */
function RenameBox(props: { value: string; onDone: (title: string | null) => void }) {
  const [text, setText] = useState(props.value);
  return (
    <input
      className="key-rename"
      aria-label="Name"
      autoFocus
      onFocus={(e) => e.target.select()}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") props.onDone(text);
        if (e.key === "Escape") props.onDone(null);
      }}
      onBlur={() => props.onDone(text)}
    />
  );
}

/** The short note under a chart, kept when the box is left (UI-KEY-002). */
function NoteBox(props: { entry: KeyChart; apply: (e: Edit) => void }) {
  const [text, setText] = useState(props.entry.note ?? "");
  return (
    <textarea
      className="key-note"
      rows={2}
      aria-label="Note"
      placeholder="Add a note: the point this chart makes"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (text.trim() !== (props.entry.note ?? "")) props.apply({ kind: "editKeyChart", id: props.entry.id, note: text });
      }}
    />
  );
}

/**
 * The entry's bullet points for its slide (UI-KEY-005), typed one a line and kept when the box is left. On a free
 * chart a line starting with a place in square brackets is numbered and marked on the chart.
 */
function PointsBox(props: { entry: ChartSpec | SavedView | KeyText; apply: (e: Edit) => void }) {
  const { entry } = props;
  const markers = !isSavedView(entry) && !isText(entry);
  const saved = pointsText(entry.points);
  const [text, setText] = useState(saved);
  return (
    <textarea
      className="key-note key-points-box"
      rows={isText(entry) ? 5 : 3}
      aria-label="Points"
      placeholder={isText(entry) ? "The slide's points, one a line" : markers ? "Points beside the chart on its slide, one a line. Start a line with [FY2028] to number it and mark that year on the chart." : "Points beside the chart on its slide, one a line"}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const points = parsePoints(text, markers);
        if (pointsText(points) !== saved) props.apply({ kind: "editKeyChart", id: entry.id, points });
      }}
    />
  );
}

/** The entry's points as its slide lists them: a number for a marked point, a bullet for the rest. */
function PointsList(props: { entry: ChartSpec | SavedView | KeyText }) {
  const shown = numberedPoints(props.entry.points, !isSavedView(props.entry) && !isText(props.entry));
  if (!shown.length) return null;
  return <ul className="key-points">{shown.map((p, i) => <li key={i} className={p.n === null ? undefined : "numbered"}>{p.n !== null && <b>{p.n}</b>}{p.text}</li>)}</ul>;
}

export function KeyChartsPage(props: KeyChartsProps) {
  const { charts, apply } = props;
  const [renaming, setRenaming] = useState<string | null>(null);
  const groups = keyGroups(charts);
  const index = (id: string) => charts.findIndex((c) => c.id === id);
  const rename = (entry: KeyChart) => (title: string | null) => {
    setRenaming(null);
    if (title !== null && title.trim() && title.trim() !== entry.title) apply({ kind: "editKeyChart", id: entry.id, title });
  };
  const editable = props.editable ?? true;
  const controls = (entry: KeyChart) => !editable ? null : <Controls entry={entry} index={index(entry.id)} count={charts.length} apply={apply} onRename={() => setRenaming(entry.id)} />;
  const addSection = () => {
    const id = props.newId ? props.newId() : `section:${Date.now()}`;
    apply({ kind: "saveChart", chart: { kind: "section", id, title: "New section", layout: "1x1" } });
    setRenaming(id);
  };

  // A template is read when it is loaded, so a file that is not a PowerPoint is refused there and then (GRA-PACK-008).
  const loadTemplate = async (file: File) => {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await readTemplate(bytes);
      props.onTemplate?.({ name: file.name, data: toBase64(bytes) });
      setPackNote(`PowerPoint packs now use ${file.name}.`);
    } catch (e) {
      setPackNote(e instanceof Error ? e.message : String(e));
    }
  };

  // A starter pack (UI-KEY-007) goes after what is already on the page; a view already there moves into the pack.
  const addStarter = (id: StarterPackId) => {
    if (!props.pick) return;
    let n = 0;
    const stamp = Date.now();
    const next = props.newId ?? (() => `starter:${stamp}:${n++}`);
    const ids = new Set(charts.map((c) => c.id));
    for (const c of starterPack(id, props.pick, next)) {
      if (ids.has(c.id)) apply({ kind: "removeChart", id: c.id });
      apply({ kind: "saveChart", chart: c });
    }
  };

  const addText = () => {
    const id = props.newId ? props.newId() : `text:${Date.now()}`;
    apply({ kind: "saveChart", chart: { kind: "text", id, title: "New text slide", points: [] } });
    setRenaming(id);
  };

  const entry = (c: KeyEntry) => {
    const naming = renaming === c.id ? <RenameBox value={c.title} onDone={rename(c)} /> : null;
    // A text slide (UI-KEY-005): its title, then its points to type; no chart and no takeaway note.
    if (isText(c)) {
      return (
        <div key={c.id} className="key-item key-text" data-key-item={c.id}>
          <section className="panel">
            <div className="row">{naming ?? <><h2 className="story-question">{c.title}</h2><span className="spacer" />{controls(c)}</>}</div>
            {editable ? <PointsBox key={`${c.id}:${pointsText(c.points)}`} entry={c} apply={apply} /> : <PointsList entry={c} />}
          </section>
        </div>
      );
    }
    const body = isSavedView(c)
      ? props.drawView(c, naming ?? controls(c))
      : (
        <section className="panel">
          <div className="row">{naming ?? <><span className="spacer" />{controls(c)}</>}</div>
          {props.drawFree(c)}
        </section>
      );
    return (
      <div key={c.id} className="key-item" data-key-item={c.id}>
        {body}
        {editable ? <NoteBox key={`${c.id}:${c.note ?? ""}`} entry={c} apply={apply} /> : c.note && <p className="hint">{c.note}</p>}
        {editable ? <PointsBox key={`${c.id}:points:${pointsText(c.points)}`} entry={c} apply={apply} /> : <PointsList entry={c} />}
      </div>
    );
  };

  const page = useRef<HTMLDivElement>(null);
  const [packNote, setPackNote] = useState<string | null>(null);
  /**
   * The pack's numbers as one workbook (GRA-XLSX-006): a contents sheet, then each chart's sheet in pack order, from
   * the same slides the PowerPoint takes, so a template can link to fixed cells.
   */
  async function downloadPackData() {
    setPackNote(null);
    try {
      const root = page.current;
      if (!root) return;
      const sourceOf = (id: string) => {
        const host = root.querySelector<HTMLElement>(`[data-key-item="${CSS.escape(id)}"] [_echarts_instance_]`);
        return host ? (chartSources.get(host)?.current ?? undefined) : undefined;
      };
      // The workbook takes each table whole on one sheet, so only a table's first slide makes a sheet.
      const { slides, leftOut } = packSlides(charts, (id) => !!sourceOf(id), (c) => (isSavedView(c) ? savedViewHeading(c) : c.title), (id) => tableOf(root, id));
      const source = `Source: ${props.sourceNote ?? "aeroprice"}`;
      const sheets = slides.flatMap((sl) => {
        if (sl.kind === "table") {
          const whole = sl.part && !sl.part.startsWith("1 of") ? undefined : tableOf(root, sl.id);
          return whole ? [tableSheet(whole, { title: sl.subtitle || sl.title, subtitle: "", source })] : [];
        }
        const src = sl.kind === "chart" ? sourceOf(sl.id) : undefined;
        if (!src) return [];
        const o = { title: src.fullTitle?.() ?? (src.option() as { title?: { text?: string; subtext?: string } }).title };
        return [chartSheet(withDrawnSeries(src.data(), src.option()), { title: o.title?.text || sl.title, subtitle: o.title?.subtext ?? "", source })];
      });
      if (!sheets.length) throw new Error("Nothing on this page has numbers to export yet.");
      const name = props.modelName ?? "aeroprice";
      const bytes = await writeChartWorkbook(chartWorkbookPlan(sheets, { name: `${name}: Key charts`, exportedAt: new Date().toISOString().slice(0, 16).replace("T", " ") }));
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      saveFile(chartExcelFileName(`${name} Key charts data`), url);
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      if (leftOut.length) setPackNote(`Left out of the workbook (no chart or table to take): ${leftOut.join(", ")}.`);
    } catch (e) {
      setPackNote(e instanceof Error ? e.message : String(e));
    }
  }

  async function downloadPack(format: "pptx" | "pdf") {
    setPackNote(null);
    try {
      const root = page.current;
      if (!root) return;
      const chartOf = (id: string) => {
        const host = root.querySelector<HTMLElement>(`[data-key-item="${CSS.escape(id)}"] [_echarts_instance_]`);
        return host ? echarts.getInstanceByDom(host) : undefined;
      };
      // A drawing marked for the pack (GRA-PACK-010) is a picture slide like a chart.
      const svgOf = (id: string) => root.querySelector<SVGSVGElement>(`[data-key-item="${CSS.escape(id)}"] ${PACK_PICTURE}`) ?? undefined;
      const { slides, leftOut } = packSlides(charts, (id) => !!chartOf(id) || !!svgOf(id), (c) => (isSavedView(c) ? savedViewHeading(c) : c.title), (id) => tableOf(root, id));
      if (!slides.some((sl) => sl.kind !== "section")) throw new Error("Nothing on this page can be put in a pack yet.");
      const name = props.modelName ?? "aeroprice";
      const source = props.sourceNote ? `Source: ${props.sourceNote}` : "Source: aeroprice";
      let bytes: Uint8Array;
      if (format === "pptx") {
        const pictures = new Map<string, PackPicture>();
        for (const sl of slides) {
          const chart = sl.kind === "chart" ? chartOf(sl.id) : undefined;
          if (chart) pictures.set(sl.id, { png: dataUrlBytes(chart.getDataURL({ type: "png", pixelRatio: 2, backgroundColor: INK.white, excludeComponents: ["toolbox", "dataZoom"] })), width: chart.getWidth(), height: chart.getHeight() });
          const svg = !chart && sl.kind === "chart" ? svgOf(sl.id) : undefined;
          if (svg) {
            const p = await svgPicture(svg);
            pictures.set(sl.id, { png: dataUrlBytes(p.dataUrl), width: p.width, height: p.height });
          }
        }
        // Real, editable charts where the drawn chart can be one (GRA-PACK-007); the picture stays for the rest.
        const natives = new Map<string, NativeChart>();
        for (const sl of slides) {
          const chart = sl.kind === "chart" ? chartOf(sl.id) : undefined;
          const host = chart?.getDom();
          const drawn = host ? chartSources.get(host)?.current : null;
          const native = drawn ? nativeChartOf(drawn.option(), drawn.scale?.(), drawn.word) : null;
          if (native) natives.set(sl.id, native);
        }
        const template = props.template ? await readTemplate(fromBase64(props.template.data)) : null;
        bytes = buildPptx(slides, pictures, { title: `${name}: Key charts`, source, template }, natives);
      } else {
        const pictures = new Map<string, PdfPicture>();
        for (const sl of slides) {
          const chart = sl.kind === "chart" ? chartOf(sl.id) : undefined;
          if (chart) pictures.set(sl.id, await jpegOf(chart.getDataURL({ type: "png", pixelRatio: 2, backgroundColor: INK.white, excludeComponents: ["toolbox", "dataZoom"] })));
          const svg = !chart && sl.kind === "chart" ? svgOf(sl.id) : undefined;
          if (svg) pictures.set(sl.id, await jpegOf((await svgPicture(svg)).dataUrl));
        }
        bytes = buildPdf(slides, pictures, { title: `${name}: Key charts`, source });
      }
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: format === "pptx" ? "application/vnd.openxmlformats-officedocument.presentationml.presentation" : "application/pdf" }));
      saveFile(packFileName(name, format), url);
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      if (leftOut.length) setPackNote(`Left out of the pack (no chart or table to take): ${leftOut.join(", ")}.`);
    } catch (e) {
      setPackNote(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="saved key-charts" ref={page}>
      <div className="row">
        {!charts.length && <p className="hint">No charts in the pack yet.</p>}
        <span className="spacer" />
        {editable && <button className="link" onClick={addSection}>＋ Section heading</button>}
        {editable && <button className="link" onClick={addText}>＋ Text slide</button>}
        {editable && props.pick && (
          <label className="starter-pack">
            <select aria-label="Add a starter pack" value="" onChange={(e) => { if (e.target.value) addStarter(e.target.value as StarterPackId); }}>
              <option value="">＋ Starter pack…</option>
              {STARTER_PACKS.map((p) => <option key={p.id} value={p.id} title={p.about}>{p.name}{p.compares && !props.pick?.baseline ? " (pick a version to compare with)" : ""}</option>)}
            </select>
          </label>
        )}
        {editable && props.onTemplate && (props.template
          ? <span className="pack-template" title="PowerPoint packs use this template's slide master, layouts, fonts and colours">Template: {props.template.name} <button className="link" aria-label="Stop using the template" onClick={() => { props.onTemplate?.(null); setPackNote("PowerPoint packs are back in the house style."); }}>×</button></span>
          : <label className="link pack-template" title="Load a .pptx or .potx: the pack then uses its slide master, layouts, fonts and colours">PowerPoint template…<input type="file" accept=".pptx,.potx" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void loadTemplate(f); }} /></label>)}
        {/* One button for the three downloads (UI-NEXT-029). */}
        <Menu className="pack-downloads" label="Download" disabled={!charts.length} choices={[
          { key: "pptx", label: "PowerPoint", pick: () => void downloadPack("pptx") },
          { key: "pdf", label: "PDF", pick: () => void downloadPack("pdf") },
          { key: "data", label: "Data (Excel)", pick: () => void downloadPackData() },
        ]} />
      </div>
      {packNote && <p className="hint">{packNote}</p>}
      {groups.map((g, gi) => (
        <div key={g.section?.id ?? `top:${gi}`} className="key-group">
          {g.section && <SectionHead section={g.section} group={g} renaming={renaming === g.section.id} onRename={rename(g.section)} controls={controls(g.section)} apply={apply} />}
          {g.slides.map((slide, si) => (
            <div key={si} className={`key-slide layout-${g.layout}`} data-slide={`${gi}:${si}`}>
              {slide.map(entry)}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function SectionHead(props: { section: KeySection; group: KeyGroup; renaming: boolean; onRename: (t: string | null) => void; controls: ReactNode; apply: (e: Edit) => void }) {
  const { section, group } = props;
  const head = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState<string | null>(null);
  async function download() {
    setErr(null);
    try {
      const root = head.current?.parentElement;
      if (!root) return;
      const slides = [...root.querySelectorAll<HTMLElement>(".key-slide")];
      for (let i = 0; i < slides.length; i++) {
        const url = await slideImage(group, i, slides[i]!);
        const a = document.createElement("a");
        a.href = url;
        a.download = slideFileName(group, i);
        a.click();
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <div className="key-section" ref={head}>
      <div className="row">
        {props.renaming ? <RenameBox value={section.title} onDone={props.onRename} /> : <h2>{section.title}</h2>}
        <span className="spacer" />
        {props.controls && <label className="hint">
          Slides{" "}
          <select value={section.layout} onChange={(e) => props.apply({ kind: "editKeyChart", id: section.id, layout: e.target.value as PanelLayout })}>
            {(Object.keys(LAYOUTS) as PanelLayout[]).map((l) => <option key={l} value={l}>{l} · {LAYOUTS[l].label}</option>)}
          </select>
        </label>}
        <button className="link" disabled={!group.slides.length} onClick={() => void download()}>Download slides</button>
        {!props.renaming && props.controls}
      </div>
      {section.note && <p className="hint">{section.note}</p>}
      {err && <p className="issue error">{err}</p>}
    </div>
  );
}

/** Wrap text to lines that fit a width on a canvas. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

const load = (url: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error("A chart could not be drawn into the slide"));
  img.src = url;
});

/**
 * One slide as a PNG (UI-KEY-003): the section's name on top, then each chart on the page drawn into its box with its
 * note under it, on a 13.33 x 7.5 in slide at 96 px per inch (twice as sharp), so it pastes full-slide in PowerPoint.
 */
async function slideImage(group: KeyGroup, index: number, el: HTMLElement): Promise<string> {
  const ratio = 2;
  const canvas = document.createElement("canvas");
  canvas.width = SLIDE.width * ratio;
  canvas.height = SLIDE.height * ratio;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot draw images");
  ctx.scale(ratio, ratio);
  ctx.fillStyle = INK.white;
  ctx.fillRect(0, 0, SLIDE.width, SLIDE.height);
  ctx.fillStyle = INK.offBlack;
  ctx.font = `600 26px ${FONTS.title}`;
  ctx.textBaseline = "top";
  ctx.fillText(group.section?.title ?? "Key charts", SLIDE.margin, SLIDE.margin);
  const boxes = slideBoxes(group.layout);
  const items = group.slides[index] ?? [];
  const cells = [...el.querySelectorAll<HTMLElement>("[data-key-item]")];
  for (let i = 0; i < items.length; i++) {
    const box = boxes[i]!;
    const host = cells[i]?.querySelector<HTMLElement>("[_echarts_instance_]");
    const chart = host ? echarts.getInstanceByDom(host) : undefined;
    if (chart) {
      const img = await load(chart.getDataURL({ type: "png", pixelRatio: ratio, backgroundColor: INK.white, excludeComponents: ["toolbox", "dataZoom"] }));
      const scale = Math.min(box.chart.width / img.width, box.chart.height / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, box.chart.x + (box.chart.width - w) / 2, box.chart.y + (box.chart.height - h) / 2, w, h);
    }
    const note = items[i]!.note;
    if (note) {
      ctx.fillStyle = INK.muted;
      ctx.font = `14px ${FONTS.body}`;
      wrap(ctx, note, box.note.width).slice(0, 2).forEach((line, n) => ctx.fillText(line, box.note.x, box.note.y + 4 + n * 18));
    }
  }
  return pngDataUrlWithDensity(canvas.toDataURL("image/png"), SLIDE_PPI * ratio);
}

/**
 * The table a Key charts entry shows, read as drawn (GRA-PACK-004): the last header row as the header (the first row
 * when the table has no header), and every other row as the body.
 */
function tableOf(root: HTMLElement, id: string): PackTable | undefined {
  const el = root.querySelector<HTMLTableElement>(`[data-key-item="${CSS.escape(id)}"] table`);
  if (!el) return undefined;
  const grid = readGrid(el);
  const header = grid.head[grid.head.length - 1];
  if (!header || !grid.body.length) return undefined;
  // The caption stays off the slide, so a scale that is not the stored one goes in the first header cell (GRA-TABLE-005).
  const scale = /values in (?:(thousand|million) (.+)|(\S* ?\$?m))$/i.exec(grid.caption ?? "");
  const head = scale ? [`${header[0] ?? ""} (${scale[3] ?? `${scale[1]!.toLowerCase() === "million" ? "m" : "000"} ${scale[2]}`})`.trim(), ...header.slice(1)] : header;
  return packTable(head, grid.body);
}

/** The bytes of a data URL. */
function dataUrlBytes(url: string): Uint8Array {
  return Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0));
}

/** A PNG data URL as a JPEG on white, for the PDF pack. */
async function jpegOf(url: string): Promise<PdfPicture> {
  const img = await load(url);
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot draw images");
  ctx.fillStyle = INK.white;
  ctx.fillRect(0, 0, img.width, img.height);
  ctx.drawImage(img, 0, 0);
  return { jpeg: dataUrlBytes(canvas.toDataURL("image/jpeg", 0.92)), width: img.width, height: img.height };
}
