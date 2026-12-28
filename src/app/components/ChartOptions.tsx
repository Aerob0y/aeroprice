/**
 * The Chart options panel (catalogue C25) and a chart drawn with it: series and version pickers, years with a range
 * slider with two handles, index from a year, today's dollars, axis range, legend, and the Compare switch. The transforms themselves
 * are in src/graphing/options.ts; this file is the form and the two drawing options (legend, axis) that ECharts
 * applies through the chart's `decorate` hook, so the shared chart code is unchanged.
 */
import type * as echarts from "echarts";
import { useContext, useMemo, useState, type ReactNode } from "react";
import type { ChartData, ChartView, KeyPoint } from "../../contracts/chart.js";
import { MAX_PICK, optionsSummary, pickedSeries, seriesGroups, toggleSeries, type Shown } from "../../graphing/options.js";
import { Chart, chartScale, scaled, type ChartImageSource } from "./Chart.js";
import { ChartTableView, TableChoices } from "./ChartTable.js";
import { LABEL_MODES, withValueLabels, type LabelMode } from "../../graphing/labels.js";
import { splitUnit } from "../../graphing/units.js";
import { withMarkers } from "../../graphing/points.js";
import { withPeriodBands, type PeriodShading } from "../../graphing/periodBands.js";
import { dollarsPerUnit, perPassengerValues, withComparedLine, withLines, withPerPassenger, withRightAxis } from "../../graphing/mixed.js";
import { withHighlight, withNotes, withSpans } from "../../graphing/notes.js";
import { Popover, YearSlider } from "./FilterBar.js";

type Decorate = (option: echarts.EChartsOption, data: ChartData) => echarts.EChartsOption;

/**
 * Legend off, "Auto" axis range and value labels (GRA-LABEL-003), as a change to the ECharts option; undefined when
 * all are at their defaults. Labels are written in the axis' own scale; `labels` gives the unit when the chart was
 * given one and the first year of each pricing period for the "periods" choice.
 */
export function viewDecorate(view: ChartView, labels: { unit?: string | undefined; periodStarts?: readonly { period: string; at: string }[] | undefined; points?: readonly KeyPoint[] | undefined; compared?: { data: ChartData; name: string } | null | undefined; actuals?: readonly string[] | undefined; passengers?: ReadonlyMap<string, string> | null | undefined } = {}): Decorate | undefined {
  const marked = !!labels.points?.some((p) => p.at);
  const banded = !!view.periods && view.periods.mode !== "none" && !!labels.periodStarts?.length;
  const mixed = !!view.lines?.length || !!view.right?.length || (!!view.comparedLine && !!labels.compared) || (!!view.perPassenger && !!labels.passengers);
  const noted = !!view.notes?.length || !!view.shade?.length || !!view.highlight;
  const actuals = labels.actuals?.length ? labels.actuals : null;
  if (view.legend !== false && view.axis !== "auto" && !view.labels && !marked && !banded && !mixed && !noted && !view.boldSeries && !actuals) return undefined;
  return (option, data) => {
    let out = { ...option };
    // Bars as lines, a right-hand axis and the compared pricing's total (GRA-MIX-001..003), before labels and marks.
    if (view.lines?.length) out = withLines(out, view.lines);
    if (view.right?.length) out = withRightAxis(out, view.right);
    if (view.comparedLine && labels.compared) out = withComparedLine(out, data.categories, labels.compared.data, labels.compared.name);
    // The total per passenger on its own right-hand axis (GRA-MIX-005), only for money.
    const dollars = dollarsPerUnit(labels.unit ?? data.unit);
    if (view.perPassenger && labels.passengers && dollars !== null) out = withPerPassenger(out, perPassengerValues(data, labels.passengers, dollars));
    // One year highlighted (GRA-NOTE-003).
    if (view.highlight) out = withHighlight(out, data.categories, view.highlight);
    // The shown version bold, the others thinner (GRA-BOLD-001).
    if (view.boldSeries) out.series = withBoldSeries(out.series, view.boldSeries) as NonNullable<echarts.EChartsOption["series"]>;
    // Actual years shaded and named, the forecast after them (UI-ACT-001).
    if (actuals) {
      out.series = withActuals(out.series, data.categories, actuals) as NonNullable<echarts.EChartsOption["series"]>;
      // Room for the two words over the tallest bar and its number (UI-SITE-004).
      if (!Array.isArray(out.yAxis)) out.yAxis = { ...out.yAxis, boundaryGap: [0, "12%"] } as NonNullable<echarts.EChartsOption["yAxis"]>;
    }
    // The numbers of the chart's marked points (GRA-POINT-002), over everything else.
    if (marked) out.series = withMarkers(out, data, labels.points).series as NonNullable<echarts.EChartsOption["series"]>;
    if (view.labels) {
      const first = (Array.isArray(out.series) ? out.series[0] : undefined) as { type?: string; stack?: unknown; areaStyle?: unknown } | undefined;
      const type = first?.type === "bar" ? (first.stack !== undefined ? "stacked" : "bar") : first?.areaStyle ? "area" : "line";
      const scale = { ...chartScale(data, type, splitUnit(labels.unit ?? data.unit).unit), fixed: true };
      out.series = withValueLabels({ series: out.series }, data, view.labels, (v) => scaled(v, scale), (labels.periodStarts ?? []).map((p) => p.at)).series as NonNullable<echarts.EChartsOption["series"]>;
    }
    // Notes with a pointer and shaded spans of years (GRA-NOTE-001, 002), after the data and labels.
    if (view.notes?.length) out.series = withNotes(out, data, view.notes).series as NonNullable<echarts.EChartsOption["series"]>;
    if (view.shade?.length) out = withSpans(out, data.categories, view.shade);
    // Pricing periods shaded (GRA-BAND-001), last, so the data series keep their places.
    if (banded) {
      const shaded = withPeriodBands({ series: out.series, grid: out.grid, xAxis: out.xAxis, dataZoom: out.dataZoom }, data.categories, labels.periodStarts!, view.periods!);
      out.series = shaded.series as NonNullable<echarts.EChartsOption["series"]>;
      out.grid = shaded.grid as NonNullable<echarts.EChartsOption["grid"]>;
      out.xAxis = shaded.xAxis as NonNullable<echarts.EChartsOption["xAxis"]>;
      out.dataZoom = shaded.dataZoom as NonNullable<echarts.EChartsOption["dataZoom"]>;
    }
    if (view.legend === false) out.legend = { show: false };
    if (view.axis === "auto") {
      const fit = (a: object) => ({ ...a, scale: true });
      out.yAxis = (Array.isArray(out.yAxis) ? out.yAxis.map(fit) : fit(out.yAxis ?? {})) as NonNullable<echarts.EChartsOption["yAxis"]>;
    }
    return out;
  };
}

type LooseSeries = Record<string, unknown> & { name?: unknown; type?: unknown };

/** GRA-BOLD-001: the named series drawn thick and in front, every other line thinner and paler. */
export function withBoldSeries(series: unknown, name: string): LooseSeries[] {
  const list = (Array.isArray(series) ? series : series ? [series] : []) as LooseSeries[];
  return list.map((s) => {
    const on = String(s.name) === name;
    const line = (s.lineStyle ?? {}) as object;
    return s.type === "line"
      ? { ...s, z: on ? 5 : 2, lineStyle: { ...line, width: on ? 3.5 : 1.5, opacity: on ? 1 : 0.6 }, emphasis: { focus: "series" } }
      : { ...s, itemStyle: { ...((s.itemStyle ?? {}) as object), opacity: on ? 1 : 0.55 } };
  });
}

/**
 * UI-ACT-001: the actual years shaded on the first series, labelled "Actuals", from the first to the last of them that
 * the chart draws, with "Forecast" over the rest; unchanged when the chart draws none of them.
 */
export function withActuals(series: unknown, categories: readonly string[], actuals: readonly string[]): LooseSeries[] {
  const list = (Array.isArray(series) ? series : series ? [series] : []) as LooseSeries[];
  const shown = categories.filter((c) => actuals.includes(c));
  if (!shown.length || !list.length) return list;
  const first = shown[0]!;
  const last = shown[shown.length - 1]!;
  const after = categories.slice(categories.indexOf(last) + 1);
  const area = [
    [{ name: "Actuals", xAxis: first, itemStyle: { color: "rgba(120,120,120,0.10)" }, label: { show: true, position: "insideTop", color: "#555", fontSize: 11 } }, { xAxis: last }],
    ...(after.length ? [[{ name: "Forecast", xAxis: after[0], itemStyle: { color: "rgba(0,0,0,0)" }, label: { show: true, position: "insideTop", color: "#555", fontSize: 11 } }, { xAxis: after[after.length - 1] }]] : []),
  ];
  return list.map((s, i) => (i === 0 ? { ...s, markArea: { silent: true, data: area } } : s));
}

/** The Labels choice (GRA-LABEL-001): none, every value, first and last, or, where the page has pricing periods, their starts. */
export function LabelsPick(props: { value: LabelMode | undefined; onChange: (v: LabelMode | undefined) => void; periods: boolean; className?: string }) {
  return (
    <label className={props.className}>
      Labels{" "}
      <select value={props.value ?? "none"} onChange={(e) => props.onChange(e.target.value === "none" ? undefined : (e.target.value as LabelMode))}>
        {LABEL_MODES.filter((m) => props.periods || m.value !== "periods" || props.value === "periods").map((m) => <option key={m.value} value={m.value}>{m.name}</option>)}
      </select>
    </label>
  );
}

/**
 * The pricing periods choice (GRA-BAND-001, UI-BAND-001): none, each period shaded, or the years outside one period
 * shaded. Offered only where the chart runs by year and the chosen pricing has periods.
 */
export function PeriodsPick(props: { value: PeriodShading | undefined; periods: readonly string[]; onChange: (v: PeriodShading | undefined) => void; className?: string }) {
  // Charts shade the periods by themselves (UI-NEXT-008), so leaving the choice out means shaded.
  const value = !props.value ? "each" : props.value.mode !== "outside" ? props.value.mode : `outside:${props.value.period}`;
  return (
    <label className={props.className}>
      Pricing periods{" "}
      <select value={value} onChange={(e) => {
        const v = e.target.value;
        props.onChange(v === "none" ? { mode: "none" } : v === "each" ? undefined : { mode: "outside", period: v.slice("outside:".length) });
      }}>
        <option value="none">Not shaded</option>
        <option value="each">Shade each period</option>
        {props.periods.map((p) => <option key={p} value={`outside:${p}`}>Shade all but {p}</option>)}
      </select>
    </label>
  );
}

/**
 * The series drawn as lines, or read on the right-hand axis (UI-MIX-001): a drop-down with a tick box per series;
 * none ticked leaves the choice out of the view.
 */
export function SeriesTicks(props: { label: string; all: readonly string[]; value: readonly string[] | undefined; onChange: (v: string[] | undefined) => void; className?: string }) {
  const ticked = new Set(props.value ?? []);
  const head = ticked.size ? [...ticked].join(", ") : "none";
  return (
    <details className={`picker ${props.className ?? ""}`}>
      <summary>{props.label}: {head} ▾</summary>
      <div className="picker-list">
        {props.all.map((name) => (
          <label key={name}>
            <input type="checkbox" checked={ticked.has(name)} onChange={() => {
              const next = props.all.filter((n) => (n === name ? !ticked.has(n) : ticked.has(n)));
              props.onChange(next.length ? next : undefined);
            }} /> {name}
          </label>
        ))}
      </div>
    </details>
  );
}

/**
 * Notes on the chart (UI-NOTE-001): add a short note at a year (at a value, or on top of the data), shade a span of
 * years with a name, and highlight one year; each note and span can be taken off again. Kept with the view.
 */
export function ChartNotes(props: { view: ChartView; categories: readonly string[]; onView: (patch: Partial<ChartView>) => void; className?: string }) {
  const { view, categories, onView } = props;
  const first = categories[0] ?? "", last = categories[categories.length - 1] ?? "";
  const [note, setNote] = useState({ at: "", text: "", value: "" });
  const [span, setSpan] = useState({ from: "", to: "", text: "" });
  const notes = view.notes ?? [], spans = view.shade ?? [];
  const count = notes.length + spans.length + (view.highlight ? 1 : 0);
  const addNote = () => {
    const text = note.text.trim();
    if (!text) return;
    const value = note.value.trim() === "" ? undefined : Number(note.value);
    onView({ notes: [...notes, { at: note.at || last, text, ...(value !== undefined && Number.isFinite(value) ? { value } : {}) }] });
    setNote({ at: note.at, text: "", value: "" });
  };
  const addSpan = () => {
    const text = span.text.trim();
    onView({ shade: [...spans, { from: span.from || first, to: span.to || last, ...(text ? { text } : {}) }] });
    setSpan({ from: "", to: "", text: "" });
  };
  const years = (value: string, onChange: (v: string) => void, label: string, fallback: string) => (
    <select aria-label={label} value={value || fallback} onChange={(e) => onChange(e.target.value)}>
      {categories.map((c) => <option key={c} value={c}>{c}</option>)}
    </select>
  );
  return (
    <details className={`chart-notes ${props.className ?? ""}`}>
      <summary>Notes on the chart{count ? ` (${count})` : ""} ▾</summary>
      <div className="chart-notes-body">
        {notes.map((n, i) => (
          <div key={`n${i}`} className="chart-note-row"><span>{n.at}: {n.text}{n.value !== undefined ? ` (at ${n.value})` : ""}</span><button type="button" className="link" aria-label={`Take off the note at ${n.at}`} onClick={() => onView({ notes: notes.filter((_, j) => j !== i).length ? notes.filter((_, j) => j !== i) : undefined })}>×</button></div>
        ))}
        <div className="chart-note-add">
          {years(note.at, (at) => setNote({ ...note, at }), "Note's year", last)}
          <input aria-label="Note" placeholder="Note" value={note.text} onChange={(e) => setNote({ ...note, text: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") addNote(); }} />
          <input aria-label="At value (optional)" placeholder="at value" className="chart-note-value" value={note.value} onChange={(e) => setNote({ ...note, value: e.target.value })} />
          <button type="button" onClick={addNote} disabled={!note.text.trim()}>Add note</button>
        </div>
        {spans.map((s, i) => (
          <div key={`s${i}`} className="chart-note-row"><span>Shaded {s.from} to {s.to}{s.text ? `: ${s.text}` : ""}</span><button type="button" className="link" aria-label={`Take off the shading from ${s.from}`} onClick={() => onView({ shade: spans.filter((_, j) => j !== i).length ? spans.filter((_, j) => j !== i) : undefined })}>×</button></div>
        ))}
        <div className="chart-note-add">
          {years(span.from, (from) => setSpan({ ...span, from }), "Shade from", first)}
          {years(span.to, (to) => setSpan({ ...span, to }), "Shade to", last)}
          <input aria-label="Shading name (optional)" placeholder="name (optional)" value={span.text} onChange={(e) => setSpan({ ...span, text: e.target.value })} />
          <button type="button" onClick={addSpan}>Shade years</button>
        </div>
        <label className="chart-note-add">Highlight{" "}
          <select value={view.highlight ?? ""} onChange={(e) => onView({ highlight: e.target.value || undefined })}>
            <option value="">No year</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      </div>
    </details>
  );
}

/** A drop-down button with a tick box per name: at least one stays ticked and at most seven (GRA-OPT-001). */
function Picker(props: { label: string; all: string[]; picked: string[] | null; onChange: (next: string[] | null) => void }) {
  const { all } = props;
  const picked = pickedSeries(props.picked, all);
  const ticked = picked ?? (all.length <= MAX_PICK ? all : []);
  const head = picked ? `${picked[0]}${picked.length > 1 ? ` +${picked.length - 1}` : ""}` : `all (${all.length})`;
  return (
    <details className="picker">
      <summary>{props.label}: {head} ▾</summary>
      <div className="picker-list">
        {all.length > MAX_PICK && <span className="hint">Tick up to {MAX_PICK}</span>}
        {all.map((n) => {
          const on = ticked.includes(n);
          const locked = (on && ticked.length === 1) || (!on && ticked.length >= MAX_PICK);
          return (
            <label key={n} className={locked ? "locked" : undefined}>
              <input type="checkbox" checked={on} disabled={locked} onChange={() => props.onChange(toggleSeries(picked, all, n))} />
              {n}
            </label>
          );
        })}
        {picked && <button className="link" onClick={() => props.onChange(null)}>Show all</button>}
      </div>
    </details>
  );
}

/** One chart with its options panel above it. */
export function ChartPane(props: {
  raw: ChartData;
  shown: Shown;
  view: ChartView;
  onView: (patch: Partial<ChartView>) => void;
  /** Every version in the table, the versions shown, and how to change them; no picker with one version. */
  versions: { all: string[]; selected: string[]; onChange: (next: string[]) => void };
  isYears: boolean;
  canReal: boolean;
  type: "bar" | "stacked" | "line" | "area";
  title: string;
  unitNote?: string | undefined;
  onPick?: ((series: string) => void) | undefined;
  /** Extra controls at the end of the panel (Cumulative, Compare, Link years). */
  extra?: ReactNode;
  /** Buttons after "Options" on the chart's toolbar (Numbers, Download, Save). */
  tools?: ReactNode;
  /** The filter bar already sets the years and versions (the main chart): leave them out of the options. */
  inFilterBar?: boolean;
  /** Versions, drill path and filters in words, for the subtitle (GRA-015). */
  context?: string[] | undefined;
  /** Filled with a way to read the chart for the Download image form (GRA-016). */
  imageSource?: { current: ChartImageSource | null } | undefined;
  /** The chart's bullet points; the marked ones are numbered on the chart (GRA-POINT-002). */
  points?: readonly KeyPoint[] | undefined;
  /** The first year of each pricing period of the version drawn, for the shading (GRA-BAND-001). */
  periodStarts?: readonly { period: string; at: string }[] | undefined;
}) {
  const { raw, shown, view, onView, versions, isYears } = props;
  const groups = seriesGroups(raw);
  const names = [...new Set(shown.data.series.map((s) => s.name))];
  const years = isYears ? raw.categories : [];
  const from = view.years?.from ?? years[0] ?? "";
  const to = view.years?.to ?? years[years.length - 1] ?? "";
  const setYears = (f: string, t: string) => onView({ years: f === years[0] && t === years[years.length - 1] ? null : { from: f, to: t } });
  const decorate = useMemo(() => viewDecorate(view, { unit: shown.unit ?? undefined, points: props.points, periodStarts: isYears ? props.periodStarts : undefined }), [view.legend, view.axis, view.labels, JSON.stringify(view.periods ?? null), JSON.stringify(view.lines ?? null), JSON.stringify(view.right ?? null), JSON.stringify([view.notes, view.shade, view.highlight]), shown.unit, JSON.stringify(props.points ?? []), JSON.stringify(props.periodStarts ?? []), isYears]); // eslint-disable-line react-hooks/exhaustive-deps
  // The axis keeps the data's own unit (scaled by the house rules, GRA-009) unless the values became an index;
  // today's dollars and a difference are said in the subtitle.
  const indexed = !!shown.unit && shown.unit.startsWith("index");
  const real = shown.unit ? / in (\S+) dollars$/.exec(shown.unit) : null;
  const unit = indexed ? shown.unit : undefined;
  const summary = optionsSummary(view, versions.selected, years, isYears);
  const context = [...(props.context ?? []), real ? `in ${real[1]} dollars` : "", props.unitNote ?? ""].filter(Boolean);

  return (
    <div className="chart-pane">
      <div className="chart-tools">
        <Popover className="tool" label={<>Options <span aria-hidden="true">▾</span></>} title={summary}>
          {(close) => (
            <>
        <div className="pop-head"><strong>Chart options</strong><span className="spacer" /><button className="link" onClick={close}>Close</button></div>
        <p className="hint options-summary">{summary}</p>
        <div className="chart-options-body">
          {groups.length > 1 && <Picker label="Series" all={groups} picked={view.series ?? null} onChange={(series) => onView({ series })} />}
          {!props.inFilterBar && versions.all.length > 1 && (
            <Picker label="Versions" all={versions.all} picked={versions.selected.length === versions.all.length ? null : versions.selected} onChange={(next) => versions.onChange(next ?? versions.all)} />
          )}
          {!props.inFilterBar && years.length > 1 && (
            <div className="years">
              <label>From <select value={from} onChange={(e) => setYears(e.target.value, to)}>{years.map((y) => <option key={y}>{y}</option>)}</select></label>
              <label>to <select value={to} onChange={(e) => setYears(from, e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select></label>
              <YearSlider all={years} from={from} to={to} onChange={setYears} />
            </div>
          )}
          {years.length > 1 && (
            <label>
              <input type="checkbox" checked={!!view.indexFrom} onChange={(e) => onView({ indexFrom: e.target.checked ? from : null })} />
              Show as index from{" "}
              <select value={view.indexFrom ?? from} disabled={!view.indexFrom} onChange={(e) => onView({ indexFrom: e.target.value })}>{years.map((y) => <option key={y}>{y}</option>)}</select>
            </label>
          )}
          {props.canReal && (
            <label>
              <input type="checkbox" checked={!!view.real} onChange={(e) => onView({ real: e.target.checked || undefined })} />
              Today's dollars
            </label>
          )}
          <label>
            Axis{" "}
            <select value={view.axis ?? "zero"} onChange={(e) => onView({ axis: e.target.value === "auto" ? "auto" : undefined })}>
              <option value="zero">Start at zero</option>
              <option value="auto">Auto (fit the data)</option>
            </select>
          </label>
          <label>
            <input type="checkbox" checked={view.legend !== false} onChange={(e) => onView({ legend: e.target.checked ? undefined : false })} />
            Show legend
          </label>
          <LabelsPick value={view.labels} onChange={(labels) => onView({ labels })} periods={false} />
          <TableChoices value={view.table} unit={shown.data.unit} onChange={(table) => onView({ table })} />
          {isYears && !!props.periodStarts?.length && <PeriodsPick value={view.periods} periods={props.periodStarts.map((p) => p.period)} onChange={(periods) => onView({ periods })} />}
          {props.type !== "line" && <SeriesTicks label="Draw as lines" all={names} value={view.lines} onChange={(lines) => onView({ lines })} />}
          {names.length > 1 && <SeriesTicks label="Right-hand axis" all={names} value={view.right} onChange={(right) => onView({ right })} />}
          <ChartNotes view={view} categories={shown.data.categories} onView={onView} />
          {props.extra}
        </div>
            </>
          )}
        </Popover>
        {props.tools}
      </div>
      {shown.notes.map((n) => <div key={n} className="issue warning">{n}</div>)}
      {/* A chart kept as a table (GRA-TABLE-001) is drawn as one here too, so Key charts and the pack take the table. */}
      {view.table
        ? <ChartTableView data={shown.data} title={props.title} options={view.table} />
        : <Chart data={shown.data} type={props.type} title={props.title} unit={unit} context={context} imageSource={props.imageSource} onPick={props.onPick} decorate={decorate} />}
    </div>
  );
}
