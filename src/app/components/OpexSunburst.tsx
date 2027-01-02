/**
 * Opex breakdown (GRA-SUN-001 to 005, UI-SUN-001, 002): a pricing period's opex as rings, the largest groups round the
 * centre and each ring outside splitting the one inside it. A press on a slice opens it as the whole; the centre goes back.
 */
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import type { Table } from "../../contracts/table.js";
import { naturalSort, toCsv } from "../../graphing/aggregate.js";
import { chartSheet, chartWorkbookPlan, writeChartWorkbook } from "../../graphing/chartExcel.js";
import { chartSize, deskPairHeight, glanceChartHeight, LOW_GLANCE_CHART, phonePairHeight } from "../../graphing/chartSize.js";
import { exportFileName } from "../../graphing/context.js";
import { arcPath, nodeAt, ringLevels, sunArcs, sunCredits, sunData, sunLayout, sunTree, type Arc, type SunNode } from "../../graphing/sunburst.js";
import { distinctValues, pricedEndPoints, pricingPeriodYears, type VersionPick } from "../../graphing/views.js";
import { shortYears } from "../../graphing/years.js";
import { ChartExportContext, inStyle } from "../chartStyle.js";
import { PeriodsContext } from "../periodShade.js";
import { svgPicture } from "../svgPicture.js";
import { FONTS, INK } from "../theme.js";
import { deskOf, DownloadIcon, groupColours, usePhone } from "./Chart.js";
import { saveFile, today } from "./DownloadImage.js";
import { Menu } from "./Menu.js";
import { aboveGraph, CardControls, GlanceCardContext, GlanceContext, PairContext, ShowAsContext, usePairNeeds, wordsWidth } from "./next/pair.js";
import type { ViewOptions } from "./PricingBridge.js";
import { copyImage } from "./TableCopy.js";
import { Numbers, Pick } from "./Views.js";

const ALL = "All opex", CHARGED = "Airlines' share", ALL_YEARS = "All years";
const SIZE = 12;
const measure = (text: string, size: number) => wordsWidth(text, size, 500);

/** A colour mixed with white: the further out a ring, the paler. */
function paler(hex: string, part: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `#${[16, 8, 0].map((s) => Math.round(((n >> s) & 255) + (255 - ((n >> s) & 255)) * part).toString(16).padStart(2, "0")).join("")}`;
}
/** Dark or white words on a colour, whichever stands out more. */
function wordsOn(hex: string): string {
  const light = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
  const l = light(hex);
  return 1.05 / (l + 0.05) >= (l + 0.05) / (light(INK.offBlack) + 0.05) ? INK.white : INK.offBlack;
}
const PALER = [0, 0.38, 0.62, 0.76, 0.84];

function pathOf(v: ViewOptions[string] | undefined): string[] {
  try {
    const p: unknown = JSON.parse(String(v ?? "[]"));
    return Array.isArray(p) ? p.map(String) : [];
  } catch {
    return [];
  }
}

export function OpexSunburst({ results, pick, options, onOptions }: { results: Readonly<Record<string, Table>>; pick: VersionPick; options?: ViewOptions | undefined; onOptions?: ((o: ViewOptions) => void) | undefined }) {
  // The period, whose opex and the slice opened are kept with a view made from this step (UI-SUN-002).
  const [own, setOwn] = useState<ViewOptions>({});
  const opts = options ?? own;
  const setOpts = (o: ViewOptions) => (onOptions ? onOptions({ ...opts, ...o }) : setOwn({ ...opts, ...o }));
  const allocated = results["allocated:opex"], all = results.opex_forecast ?? results["input:opex"];
  const priced = useMemo(() => pricedEndPoints(results.prices), [results.prices]);
  const canCharge = !!allocated && priced.length > 0;
  const charged = canCharge && opts.opexScope === "charged";
  const table = charged ? allocated : all;
  const periods = useMemo(() => pricingPeriodYears(results.average_price ?? results.prices, pick.version), [results.average_price, results.prices, pick.version]);
  const every = useMemo(() => (all ? distinctValues(all, "FY").filter((y) => /^FY\d{4}$/.test(y)) : []), [all]);
  const chosen = opts.opexPeriod === ALL_YEARS ? undefined : periods.find((p) => p.period === opts.opexPeriod) ?? periods[0];
  const label = chosen?.period ?? ALL_YEARS, fys = chosen?.fys ?? every;
  const tree = useMemo(() => (table ? sunTree(table, pick.version, fys, charged ? priced : null) : null), [table, pick.version, fys, charged, priced]);
  const unit = table?.columns.find((c) => c.name === "Amount")?.unit ?? null;
  const data = useMemo(() => (tree ? sunData(tree, fys, unit) : null), [tree, fys, unit]);
  // A group keeps its colour whatever the period, as on the other opex charts.
  const groups = useMemo(() => (all ? distinctValues(all, ringLevels(all)[0] ?? "Version").sort(naturalSort) : []), [all]);

  const as = useContext(ShowAsContext), offer = as?.offer, has = !!data;
  useEffect(() => { if (!offer || !has) return; offer(true); return () => offer(false); }, [offer, has]);

  const span = fys.length > 1 ? `${shortYears(fys[0]!)} to ${shortYears(fys.at(-1)!)}` : shortYears(fys[0] ?? "");
  return (
    <section className="panel view">
      <CardControls>
        {periods.length > 0 && <Pick label="Pricing period" value={label} options={[...periods.map((p) => p.period), ALL_YEARS]} onChange={(v) => setOpts({ opexPeriod: v })} />}
        {canCharge && <Pick label="Opex" value={charged ? CHARGED : ALL} options={[ALL, CHARGED]} onChange={(v) => setOpts({ opexScope: v === CHARGED ? "charged" : "all" })} />}
      </CardControls>
      {!tree || !data ? <p className="hint">No opex for {pick.version} in these years.</p>
        : as?.table ? <Numbers data={data} />
          : <Rings tree={tree} root={nodeAt(tree, pathOf(opts.opexInto))} open={(path) => setOpts({ opexInto: JSON.stringify(path) })} groups={groups} unit={unit} data={data} title={`Opex breakdown, ${label}`} words={[span, charged ? "airlines' share" : "all opex"]} version={pick.version} />}
    </section>
  );
}

function Rings(props: { tree: SunNode; root: SunNode; open: (path: string[]) => void; groups: string[]; unit: string | null; data: ReturnType<typeof sunData>; title: string; words: string[]; version: string }) {
  const { tree, root, groups, unit } = props;
  const frame = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null);
  const phone = usePhone(), glance = useContext(GlanceContext), glanceCard = useContext(GlanceCardContext), pair = useContext(PairContext), say = usePairNeeds(), onPage = useContext(PeriodsContext) !== null;
  const { style, sourceNote, share, names } = useContext(ChartExportContext);
  const [size, setSize] = useState({ width: 640, height: 400 });
  const [row, setRow] = useState<Element | null>(null);
  const [over, setOver] = useState<{ arc: Arc; x: number; y: number } | null>(null);
  // Beside the same rings for the shown scenario, the compared one says which it is.
  const [compared, setCompared] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const side = !!pair?.side;
  // The room the other charts have in the same card (GRA-SIZE-001, UI-NEXT-019, UI-NEXT-023).
  useLayoutEffect(() => {
    const f = frame.current;
    if (!f) return;
    const card = f.closest<HTMLElement>(".next-pair > .next-card");
    const read = () => {
      const width = Math.max(200, Math.round(f.clientWidth)), fits = chartSize(width, window.innerHeight, { screen: style.screen, phone, share }).height;
      let height = fits;
      if (card && phone) height = phonePairHeight(document.documentElement.clientHeight, card.offsetHeight - f.offsetHeight, !!f.closest(".next-topic.with-row"));
      else if (card && side) { const d = deskOf(card); height = deskPairHeight(d.window, d.top, d.others, width, Math.max(fits, 330), d.settings); }
      else if (glanceCard !== null) height = glanceChartHeight(glanceCard, aboveGraph(f), fits);
      setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
      setCompared(!!f.closest(".lab-right"));
      setRow(card?.querySelector(":scope > .next-tools") ?? null);
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(f);
    if (card) ro.observe(card);
    window.addEventListener("resize", read);
    return () => { ro.disconnect(); window.removeEventListener("resize", read); };
  }, [phone, side, share, style, glanceCard]);

  const { width, height } = size;
  const total = Number(root.value), per = /000$/.test(unit ?? "") ? 1e3 : 1e6;
  const money = (v: string | number) => { const m = Number(v) / per; return `${m < 0 ? "-" : ""}$${Math.abs(m).toLocaleString("en-NZ", { minimumFractionDigits: 1, maximumFractionDigits: Math.abs(m) < 1 ? 2 : 1 })}m`; };
  const percent = (part: string, whole: string) => { const p = (Number(part) / Number(whole)) * 100; return `${p.toFixed(p < 10 ? 1 : 0)}%`; };
  const colours = useMemo(() => {
    const own = groupColours(tree.children.map((c) => c.name), groups);
    return new Map([...own].map(([g, c]) => [g, inStyle({ c }, style).c]));
  }, [tree, groups, style]);
  const fill = (a: Arc) => paler(colours.get(a.node.path[0]!) ?? INK.muted, PALER[Math.min(a.node.path.length - 1, PALER.length - 1)]!);

  const small = phone || (glanceCard !== null && height < LOW_GLANCE_CHART), titleSize = small ? 15 : 20, head = small ? 40 : 54;
  const credits = useMemo(() => sunCredits(root), [root]);
  // What has no slice of its own is named under the rings, on as many lines as it takes.
  const under = useMemo(() => {
    if (!credits.length) return [];
    const lines: string[] = [];
    credits.map((c, i) => `${i ? "" : "Taken off: "}${c.name} ${money(c.value)}${i < credits.length - 1 ? "," : ""}`).forEach((t) => {
      const now = lines.at(-1);
      if (now !== undefined && measure(`${now} ${t}`, 11) <= width - 8) lines[lines.length - 1] = `${now} ${t}`;
      else lines.push(t);
    });
    return lines;
  }, [credits, width, per]); // eslint-disable-line react-hooks/exhaustive-deps
  const arcs = useMemo(() => sunArcs(root), [root]);
  // The largest groups are always named: a key of them under the rings, with their shares, while the whole is shown.
  const key = useMemo(() => {
    if (root.path.length) return { items: [], rows: 0 };
    let x = 0, y = 0;
    const items = arcs.filter((a) => a.ring === 0).map((arc) => {
      const share = percent(arc.node.value, root.value), named = wordsWidth(`${arc.node.name} `, 12, 400), wide = 16 + named + wordsWidth(share, 12, 600) + 14;
      if (x > 0 && x + wide > width) { x = 0; y++; }
      const at = { arc, share, x, y };
      x += wide;
      return at;
    });
    return { items, rows: items.length ? y + 1 : 0 };
  }, [arcs, root, width]);
  const foot = under.length * 14 + key.rows * 18 + (under.length || key.rows ? 8 : 0);
  const room = Math.max(120, height - head - foot);
  const layout = useMemo(
    () => sunLayout(arcs, width, room, { side: (a) => `${a.node.name} ${money(a.node.value)}`, share: (a) => percent(a.node.value, root.value) }, phone ? 11 : SIZE, measure),
    [arcs, width, room, phone, per, root], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const cx = width / 2, cy = head + room / 2, hole = layout.edges[0]!;
  useEffect(() => say({ years: null, top: 68, key: 24, span: null, height, size: titleSize }), [say, height, titleSize]);

  const subtitle = [`$m, total over ${props.words[0]}`, ...props.words.slice(1)].join(" · "), scenario = ` · ${names?.of(props.version) ?? props.version}`;
  const title = root.path.length ? `${props.title}: ${root.path.join(" › ")}` : props.title;
  const shownTitle = [titleSize, titleSize - 2, titleSize - 4, 12].find((s) => wordsWidth(title, s, 600, FONTS.title) <= width - 8) ?? 12;
  const base = () => exportFileName(title, [...props.words, props.version], today(), "x").replace(/\.x$/, "");
  const tell = (text: string) => { setNote(text); setTimeout(() => setNote(null), 2500); };
  const saveBytes = (name: string, body: BlobPart, type: string) => { const url = URL.createObjectURL(new Blob([body], { type })); saveFile(name, url); setTimeout(() => URL.revokeObjectURL(url), 10_000); };
  // The page's scenario bar names the scenario; a picture taken from the page carries it (UI-NEXT-016).
  const picture = async () => {
    const named = svg.current!.querySelector<SVGElement>(".sunburst-scenario")!, was = named.style.display;
    named.style.display = "";
    const made = svgPicture(svg.current!);
    named.style.display = was;
    return (await made).dataUrl;
  };
  const excel = async () => saveBytes(`${base()}.xlsx`, (await writeChartWorkbook(chartWorkbookPlan([chartSheet(props.data, { title: props.title, subtitle: subtitle + scenario, source: `Source: ${sourceNote}` })]))) as BlobPart, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  const failed = (e: unknown) => tell(e instanceof Error ? e.message : String(e));

  const back = root.path.length ? () => { setOver(null); props.open(root.path.slice(0, -1)); } : null;
  const point = (arc: Arc) => (e: PointerEvent) => {
    if (glance) return;
    const box = frame.current!.getBoundingClientRect();
    setOver({ arc, x: e.clientX - box.left, y: e.clientY - box.top });
  };
  const press = (arc: Arc) => { if (!glance && arc.node.children.length) { setOver(null); props.open(arc.node.path); } };
  const keys = (go: () => void) => (e: { key: string; preventDefault: () => void }) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } };
  const midSize = phone ? 11 : 13;
  const middle = [...(root.name ? [root.name] : []), money(total)].filter((t) => measure(t, midSize) <= hole * 1.85);
  const parent = over && nodeAt(tree, over.arc.node.path.slice(0, -1));

  return (
    <div ref={frame} className="chart-frame sunburst" onPointerLeave={() => setOver(null)}>
      <svg ref={svg} width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-label={title} data-pack-picture="opex-breakdown" fontFamily={FONTS.body}>
        <text x={2} y={titleSize} fontSize={shownTitle} fontWeight={600} fontFamily={FONTS.title} fill={INK.offBlack}>{title}</text>
        <text x={2} y={titleSize + 17} fontSize={12} fill={INK.muted}>{subtitle}<tspan className="sunburst-scenario" style={onPage && !compared ? { display: "none" } : undefined}>{scenario}</tspan></text>
        <g transform={`translate(${cx} ${cy})`}>
          {layout.side.map((s) => {
            const mid = (s.arc.from + s.arc.to) / 2, r = layout.radius, x = s.right ? 1 : -1;
            return (
              <g key={s.arc.node.path.join("\u0000")}>
                <polyline points={`${r * Math.sin(mid)},${-r * Math.cos(mid)} ${(r + 8) * Math.sin(mid)},${-(r + 8) * Math.cos(mid)} ${x * (r + 20)},${s.y}`} fill="none" stroke={INK.axis} strokeWidth={1} />
                <text x={x * (r + 24)} y={s.y + 4} fontSize={SIZE} textAnchor={s.right ? "start" : "end"} fill={INK.body}>{s.text}</text>
              </g>
            );
          })}
          {arcs.map((a) => {
            const opens = !glance && a.node.children.length > 0, name = `${a.node.name}, ${money(a.node.value)}`;
            return (
              <path key={a.node.path.join("\u0000")} d={arcPath(a.from, a.to, layout.edges[a.ring]!, layout.edges[a.ring + 1]!)} fill={fill(a)} stroke={INK.white} strokeWidth={1.5} opacity={over && over.arc.node !== a.node ? 0.8 : 1}
                style={opens ? { cursor: "pointer" } : undefined} onPointerMove={point(a)} onPointerDown={point(a)} onClick={() => press(a)}
                {...(opens ? { role: "button", tabIndex: 0, "aria-label": `Open ${name}`, onKeyDown: keys(() => press(a)) } : { "aria-label": name })} />
            );
          })}
          {layout.labels.map(({ arc, label }) => (
            <text key={arc.node.path.join("\u0000")} transform={`translate(${label.x} ${label.y}) rotate(${label.turn})`} textAnchor="middle" fontSize={phone ? 11 : SIZE} fontWeight={arc.ring === 0 ? 600 : 500} fill={wordsOn(fill(arc))} pointerEvents="none">
              {label.lines.map((t, i) => <tspan key={i} x={0} y={(i - (label.lines.length - 1) / 2) * (phone ? 13.2 : SIZE * 1.2) + 4}>{t}</tspan>)}
            </text>
          ))}
          <g {...(back && !glance ? { role: "button", tabIndex: 0, "aria-label": "Back out one ring", onClick: back, onKeyDown: keys(back), style: { cursor: "pointer" } } : {})}>
            <circle r={Math.max(0, hole - 2)} fill={INK.white} />
            {middle.map((t, i) => <text key={i} y={(i - (middle.length - 1) / 2) * (midSize + 4) + 4} fontSize={midSize} fontWeight={600} textAnchor="middle" fill={INK.offBlack}>{t}</text>)}
          </g>
        </g>
        {key.items.map((k) => (
          <g key={k.arc.node.name} transform={`translate(${k.x + 2} ${height - (key.rows - k.y) * 18 + 13})`}>
            <rect width={10} height={10} y={-9} rx={2} fill={fill(k.arc)} />
            <text x={16} fontSize={12} fill={INK.body}>{k.arc.node.name} <tspan fontWeight={600}>{k.share}</tspan></text>
          </g>
        ))}
        {under.map((t, i) => <text key={i} x={width / 2} y={height - foot + 18 + i * 14} fontSize={11} textAnchor="middle" fill={INK.muted}>{t}</text>)}
      </svg>
      {back && !glance && <button className="link sunburst-back" onClick={back}>‹ {root.path.length > 1 ? root.path.at(-2) : ALL}</button>}
      {over && parent && (
        <div className="sunburst-tip" style={{ left: Math.max(0, Math.min(over.x + 14, width - 236)), ...(over.y > height / 2 ? { bottom: height - over.y + 12 } : { top: over.y + 14 }) }}>
          <b>{over.arc.node.name}</b>
          <span>{money(over.arc.node.value)}</span>
          <span>{percent(over.arc.node.value, tree.value)} of {props.words[1]}</span>
          {parent.path.length > 0 && <span>{percent(over.arc.node.value, parent.value)} of {parent.name}</span>}
        </div>
      )}
      {row && !phone && createPortal(
        <Menu className="next-more-tools" title="Download or copy" label={<DownloadIcon />} choices={[
          { key: "image", label: "Download image", pick: () => void picture().then((url) => saveFile(`${base()}.png`, url), failed) },
          { key: "excel", label: "Download data (Excel)", pick: () => void excel().catch(failed) },
          { key: "csv", label: "Download data (CSV)", pick: () => saveBytes(`${base()}.csv`, toCsv(props.data, "FY"), "text/csv") },
          { key: "copy", label: "Copy image", pick: () => void picture().then(copyImage).then(() => tell("Copied the chart as a picture."), failed) },
        ]} />, row)}
      {note && <p className="hint chart-copied" role="status">{note}</p>}
    </div>
  );
}
