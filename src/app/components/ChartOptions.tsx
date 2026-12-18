/**
 * The Chart options panel (catalogue C25) and a chart drawn with it: series and version pickers, years with a range
 * slider with two handles, index from a year, today's dollars, axis range, legend, and the Compare switch. The transforms themselves
 * are in src/graphing/options.ts; this file is the form and the two drawing options (legend, axis) that ECharts
 * applies through the chart's `decorate` hook, so the shared chart code is unchanged.
 */
import type * as echarts from "echarts";
import { useMemo, type ReactNode } from "react";
import type { ChartData, ChartView, KeyPoint } from "../../contracts/chart.js";
import { MAX_PICK, optionsSummary, pickedSeries, seriesGroups, toggleSeries, type Shown } from "../../graphing/options.js";
import { Chart, chartScale, scaled, type ChartImageSource } from "./Chart.js";
import { ChartTableView, TableChoices } from "./ChartTable.js";
import { LABEL_MODES, withValueLabels, type LabelMode } from "../../graphing/labels.js";
import { splitUnit } from "../../graphing/units.js";
import { withMarkers } from "../../graphing/points.js";
import { withPeriodBands, type PeriodShading } from "../../graphing/periodBands.js";
import { withComparedLine, withLines, withRightAxis } from "../../graphing/mixed.js";
import { Popover, YearSlider } from "./FilterBar.js";

type Decorate = (option: echarts.EChartsOption, data: ChartData) => echarts.EChartsOption;

/**
 * Legend off, "Auto" axis range and value labels (GRA-LABEL-003), as a change to the ECharts option; undefined when
 * all are at their defaults. Labels are written in the axis' own scale; `labels` gives the unit when the chart was
 * given one and the first year of each pricing period for the "periods" choice.
 */
export function viewDecorate(view: ChartView, labels: { unit?: string | undefined; periodStarts?: readonly { period: string; at: string }[] | undefined; points?: readonly KeyPoint[] | undefined; compared?: { data: ChartData; name: string } | null | undefined } = {}): Decorate | undefined {
  const marked = !!labels.points?.some((p) => p.at);
  const banded = !!view.periods && !!labels.periodStarts?.length;
  const mixed = !!view.lines?.length || !!view.right?.length || (!!view.comparedLine && !!labels.compared);
  if (view.legend !== false && view.axis !== "auto" && !view.labels && !marked && !banded && !mixed) return undefined;
  return (option, data) => {
    let out = { ...option };
    // Bars as lines, a right-hand axis and the compared pricing's total (GRA-MIX-001..003), before labels and marks.
    if (view.lines?.length) out = withLines(out, view.lines);
    if (view.right?.length) out = withRightAxis(out, view.right);
    if (view.comparedLine && labels.compared) out = withComparedLine(out, data.categories, labels.compared.data, labels.compared.name);
    // The numbers of the chart's marked points (GRA-POINT-002), over everything else.
    if (marked) out.series = withMarkers(out, data, labels.points).series as NonNullable<echarts.EChartsOption["series"]>;
    if (view.labels) {
      const first = (Array.isArray(out.series) ? out.series[0] : undefined) as { type?: string; stack?: unknown; areaStyle?: unknown } | undefined;
      const type = first?.type === "bar" ? (first.stack !== undefined ? "stacked" : "bar") : first?.areaStyle ? "area" : "line";
      const scale = { ...chartScale(data, type, splitUnit(labels.unit ?? data.unit).unit), fixed: true };
      out.series = withValueLabels({ series: out.series }, data, view.labels, (v) => scaled(v, scale), (labels.periodStarts ?? []).map((p) => p.at)).series as NonNullable<echarts.EChartsOption["series"]>;
    }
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
  const value = !props.value ? "none" : props.value.mode === "each" ? "each" : `outside:${props.value.period}`;
  return (
    <label className={props.className}>
      Pricing periods{" "}
      <select value={value} onChange={(e) => {
        const v = e.target.value;
        props.onChange(v === "none" ? undefined : v === "each" ? { mode: "each" } : { mode: "outside", period: v.slice("outside:".length) });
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
  const decorate = useMemo(() => viewDecorate(view, { unit: shown.unit ?? undefined, points: props.points, periodStarts: isYears ? props.periodStarts : undefined }), [view.legend, view.axis, view.labels, JSON.stringify(view.periods ?? null), JSON.stringify(view.lines ?? null), JSON.stringify(view.right ?? null), shown.unit, JSON.stringify(props.points ?? []), JSON.stringify(props.periodStarts ?? []), isYears]); // eslint-disable-line react-hooks/exhaustive-deps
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
