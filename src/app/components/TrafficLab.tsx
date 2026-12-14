/**
 * The trial Traffic page (UI-LAB-001 to 004): three panels side by side. The left panel holds the page's settings
 * (versions, the chart list, the chart's own settings, then options, numbers and downloads) and hides with a button.
 * The middle panel draws the chosen version's chart. The right panel starts folded and opens to compare: the
 * compared-with version's own chart on the same scale, or the difference between the two.
 */
import type * as echarts from "echarts";
import { useMemo, useRef, useState, type ReactNode } from "react";
import type { ChartData, ChartSpec, ChartView, KeyChart } from "../../contracts/chart.js";
import type { Edit } from "../../state/app.js";
import type { Table } from "../../contracts/table.js";
import { aggregate, columnValues, toCsv } from "../../graphing/aggregate.js";
import { chartContext, exportFileName, subtitleWords } from "../../graphing/context.js";
import { filterDefs } from "../../graphing/filters.js";
import { applyView, updateView, viewOf, type Shown } from "../../graphing/options.js";
import { isRate, unitWords } from "../../graphing/units.js";
import { compareGap, compareSpec, labChart, labKeyChart, labStartSpec, labStory, LAB_CHARTS, mainSpec, keyTitle, isOwnTitle, panelTitles, openLabKeyChart, storyMove, sameColours, sharedAxis, type CompareMode } from "../trafficLab.js";
import { Chart, type ChartImageSource } from "./Chart.js";
import { viewDecorate } from "./ChartOptions.js";
import { DownloadImage, today } from "./DownloadImage.js";
import { defaultSpec, fmtIn } from "./Explorer.js";
import { FilterBar } from "./FilterBar.js";
import type { StoryContext } from "./Story.js";
import "./trafficLab.css";

/** Taller than a story chart: the page gives the chart the screen. */
const CHART_HEIGHT = 540;

type Decorate = (option: echarts.EChartsOption, data: ChartData) => echarts.EChartsOption;

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Aggregate a spec, catching the errors a chart can meet (a missing column, the same version twice). */
function build(table: Table | undefined, spec: ChartSpec | null, yearEndMonth: number | undefined): { data: ChartData | null; error: string | null } {
  if (!table || !spec) return { data: null, error: null };
  try {
    return { data: aggregate(table, spec, { yearEndMonth }), error: null };
  } catch (e) {
    return { data: null, error: e instanceof Error ? e.message : String(e) };
  }
}

/** The view's legend and axis settings, then the shared value axis when there is one. */
function decorateWith(view: ChartView, axis: { min: number; max: number } | null): Decorate | undefined {
  const own = viewDecorate(view);
  if (!axis) return own;
  return (option, data) => {
    const o = own ? own(option, data) : option;
    const fix = (a: object) => ({ ...a, min: axis.min, max: axis.max, scale: false });
    return { ...o, yAxis: (Array.isArray(o.yAxis) ? o.yAxis.map(fix) : fix(o.yAxis ?? {})) as NonNullable<echarts.EChartsOption["yAxis"]> };
  };
}

export function TrafficLab(props: {
  ctx: StoryContext;
  bar: ReactNode;
  /** Set the version and compared-with version, as when a kept view opens. */
  setPick: (p: { version: string; baseline: string | null }) => void;
  /** Key charts, how to change them, and whether this reader may (UI-LAB-005). */
  keyCharts: { list: readonly KeyChart[]; apply: (e: Edit) => void; editable: boolean };
}) {
  const { ctx } = props;
  const [chartId, setChartId] = useState(LAB_CHARTS[0]!.id);
  const [edits, setEdits] = useState<Record<string, ChartSpec>>({});
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(false);
  const [mode, setMode] = useState<CompareMode>("forecast");
  const [sameScale, setSameScale] = useState(true);
  const [active, setActive] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [numbers, setNumbers] = useState(false);
  const [image, setImage] = useState(false);
  const imageSource = useRef<ChartImageSource | null>(null);

  const chart = labChart(chartId);
  const table = ctx.results[chart.node];
  const ym = ctx.yearEndMonth;
  const hasVersions = !!table?.columns.some((c) => c.name === "Version");
  const start = useMemo(() => {
    if (!table) return null;
    const measures = table.columns.filter((c) => c.role === "fact").map((c) => c.name);
    return labStartSpec(chart, defaultSpec(table, chart.node, chart.name), measures);
  }, [table, chart]);
  const spec = edits[chart.id] ?? start;
  const setSpec = (s: ChartSpec) => setEdits((e) => ({ ...e, [chart.id]: s }));

  const main = spec ? mainSpec(spec, chart, ctx.pick.version, hasVersions) : null;
  const other = spec ? compareSpec(spec, chart, ctx.pick, mode, hasVersions) : null;
  const gap = compareGap(chart, ctx.pick, hasVersions);
  const built = useMemo(() => build(table, main, ym), [table, JSON.stringify(main), ym]); // eslint-disable-line react-hooks/exhaustive-deps
  const builtOther = useMemo(() => build(table, rightOpen ? other : null, ym), [table, rightOpen, JSON.stringify(other), ym]); // eslint-disable-line react-hooks/exhaustive-deps

  const view = spec ? viewOf(spec, "main") : {};
  const unit = built.data?.unit ?? table?.columns.find((c) => c.name === spec?.measure)?.unit;
  const show = (d: ChartData | null, version: string): Shown | null => (d && spec ? applyView(d, view, { x: spec.x, unit, cpi: ctx.cpi, version }) : null);
  const shown = show(built.data, ctx.pick.version);
  const shownOtherRaw = show(builtOther.data, mode === "forecast" ? (ctx.pick.baseline ?? ctx.pick.version) : ctx.pick.version);
  const shownOther = shownOtherRaw && { ...shownOtherRaw, data: sameColours(shownOtherRaw.data, shown?.data ?? null) };
  const axis = rightOpen && mode === "forecast" && sameScale && view.axis !== "auto" && spec ? sharedAxis(shown?.data ?? null, shownOther?.data ?? null, spec.type) : null;
  const decorate = useMemo(() => decorateWith(view, axis), [view.legend, view.axis, axis?.min, axis?.max]); // eslint-disable-line react-hooks/exhaustive-deps

  const valuesOf = (col: string) => (table ? columnValues(table, col, { yearEndMonth: ym }) : []);
  const defs = useMemo(
    () => (table ? filterDefs(table, (col) => columnValues(table, col, { yearEndMonth: ym })).filter((d) => d.column !== "Version" || chart.allVersions) : []),
    [table, ym, chart],
  );
  const set = (patch: Partial<ChartSpec>) => spec && setSpec({ ...spec, ...patch });
  const onView = (patch: Partial<ChartView>) => spec && setSpec(updateView(spec, "main", patch));
  const years = spec?.x === "FY" && built.data && built.data.categories.length > 1 ? built.data.categories : null;
  const yearsCtl = years
    ? {
        all: years,
        from: view.years?.from ?? years[0]!,
        to: view.years?.to ?? years[years.length - 1]!,
        onChange: (f: string, t: string) => onView({ years: f === years[0] && t === years[years.length - 1] ? null : { from: f, to: t } }),
      }
    : null;
  const setFilter = (column: string, sel: string[] | null) => {
    if (!spec) return;
    const filters = { ...spec.filters };
    if (sel === null) delete filters[column];
    else filters[column] = sel;
    set({ filters });
  };

  const context = main ? subtitleWords(main, chartContext(main, built.data, valuesOf)) : [];
  const titles = spec ? panelTitles(spec, chart, ctx.pick, mode, hasVersions) : { main: "", other: "" };
  const otherContext = other ? chartContext(other, builtOther.data, valuesOf) : [];
  const fileName = (s: ChartSpec, ctxWords: string[], ext: string) => exportFileName(s.title, ctxWords, today(), ext);
  const shownUnit = (sh: Shown) => (sh.unit && sh.unit.startsWith("index") ? sh.unit : undefined);

  const facts = table?.columns.filter((c) => c.role === "fact") ?? [];
  const dims = table?.columns.filter((c) => (c.role === "dimension" || c.role === "attribute") && c.name !== "FY") ?? [];
  const types: [ChartSpec["type"], string][] = [["stacked", "Stacked"], ["bar", "Bars"], ["line", "Lines"], ["area", "Area"]];

  // The storyline (UI-LAB-005): this page's own Key charts, in order, each opening the page as it was kept.
  const story = labStory(props.keyCharts.list);
  const at = story.findIndex((c) => c.id === active);
  const openEntry = (entry: ChartSpec) => {
    const o = openLabKeyChart(entry, ctx.pick);
    setChartId(o.chartId);
    setEdits((e) => ({ ...e, [o.chartId]: o.spec }));
    props.setPick(o.pick);
    setRightOpen(o.compare !== "none");
    if (o.compare !== "none") setMode(o.compare);
    setActive(entry.id);
  };
  const addView = () => {
    if (!spec) return;
    const entry = labKeyChart(spec, chart, ctx.pick, rightOpen ? mode : "none", hasVersions, String(Date.now()), name);
    props.keyCharts.apply({ kind: "saveChart", chart: entry });
    setActive(entry.id);
    setName("");
  };
  const move = (id: string, step: -1 | 1) => {
    const to = storyMove(props.keyCharts.list, id, step);
    if (to !== null) props.keyCharts.apply({ kind: "moveChart", id, to });
  };

  const left = (
    <aside className="lab-left" aria-label="Traffic settings">
      <div className="lab-head">
        <strong>Traffic</strong>
        <span className="spacer" />
        <button className="link" onClick={() => setLeftOpen(false)} title="Hide the settings panel">◀ Hide</button>
      </div>

      <details className="lab-section" open>
        <summary>Versions</summary>
        {props.bar}
        <div className="lab-field">
          <span>Compare</span>
          <div className="segmented" role="group" aria-label="Compare">
            <button className={!rightOpen ? "on" : undefined} aria-pressed={!rightOpen} onClick={() => setRightOpen(false)}>None</button>
            <button className={rightOpen && mode === "forecast" ? "on" : undefined} aria-pressed={rightOpen && mode === "forecast"} onClick={() => { setMode("forecast"); setRightOpen(true); }}>Forecast</button>
            <button className={rightOpen && mode === "difference" ? "on" : undefined} aria-pressed={rightOpen && mode === "difference"} onClick={() => { setMode("difference"); setRightOpen(true); }}>Difference</button>
          </div>
        </div>
      </details>

      <details className="lab-section" open>
        <summary>Charts</summary>
        <ul className="lab-charts">
          {LAB_CHARTS.map((c) => (
            <li key={c.id}>
              <button className={c.id === chart.id ? "on" : undefined} aria-current={c.id === chart.id ? "true" : undefined} disabled={!ctx.results[c.node]} onClick={() => setChartId(c.id)}>{c.name}</button>
            </li>
          ))}
        </ul>
      </details>

      <details className="lab-section" open>
        <summary>Key charts</summary>
        {!story.length && <p className="hint">The story you want to tell, one view at a time. Set up a view, then add it here.</p>}
        <ol className="lab-story">
          {story.map((c) => (
            <li key={c.id} className={c.id === active ? "on" : undefined}>
              <button className="lab-story-open" aria-current={c.id === active ? "true" : undefined} onClick={() => openEntry(c)} title="Open this view">{c.title}</button>
              {props.keyCharts.editable && (
                <span className="lab-story-tools">
                  <button className="link" title="Move up" aria-label={`Move ${c.title} up`} disabled={storyMove(props.keyCharts.list, c.id, -1) === null} onClick={() => move(c.id, -1)}>↑</button>
                  <button className="link" title="Move down" aria-label={`Move ${c.title} down`} disabled={storyMove(props.keyCharts.list, c.id, 1) === null} onClick={() => move(c.id, 1)}>↓</button>
                  <button className="link" title="Remove" aria-label={`Remove ${c.title}`} onClick={() => { props.keyCharts.apply({ kind: "removeChart", id: c.id }); if (active === c.id) setActive(null); }}>×</button>
                </span>
              )}
            </li>
          ))}
        </ol>
        {story.length > 1 && (
          <div className="lab-story-nav">
            <button disabled={at <= 0} onClick={() => openEntry(story[at - 1]!)}>◀ Back</button>
            <span className="hint">{at >= 0 ? `${at + 1} of ${story.length}` : `${story.length} views`}</span>
            <button disabled={at >= story.length - 1} onClick={() => openEntry(story[at + 1]!)}>{at < 0 ? "Start ▶" : "Next ▶"}</button>
          </div>
        )}
        {props.keyCharts.editable && (
          <form className="lab-story-form" onSubmit={(e) => { e.preventDefault(); addView(); }}>
            <label className="lab-field">
              <span>Name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder={spec ? (isOwnTitle(spec, chart) ? spec.title : keyTitle(chart, ctx.pick, rightOpen ? mode : "none", hasVersions)) : ""} />
            </label>
            <button type="submit" className="lab-story-add" disabled={!spec || !table}>+ Add this view</button>
          </form>
        )}
      </details>

      {spec && table && (
        <details className="lab-section">
          <summary>Change this chart</summary>
          <label className="lab-field">
            <span>Title</span>
            <input value={isOwnTitle(spec, chart) ? spec.title : ""} placeholder={titles.main} onChange={(e) => set({ title: e.target.value.trim() ? e.target.value : chart.name })} />
          </label>
          <label className="lab-field">
            <span>Subtitle</span>
            <input value={spec.subtitle ?? ""} placeholder={main ? chartContext(main, built.data, valuesOf).join(" · ") : ""} onChange={(e) => { const { subtitle: _s, ...rest } = spec; setSpec(e.target.value ? { ...rest, subtitle: e.target.value } : rest); }} />
          </label>
          <label className="lab-field">
            <span>Show</span>
            <select value={spec.measure} onChange={(e) => set({ measure: e.target.value })}>
              {facts.map((f) => <option key={f.name}>{f.name}</option>)}
            </select>
          </label>
          {!chart.allVersions && (
            <label className="lab-field">
              <span>Split by</span>
              <select value={spec.series ?? ""} onChange={(e) => set({ series: e.target.value || null, drill: null })}>
                <option value="">Nothing (total)</option>
                {dims.filter((d) => d.name !== "Version").map((d) => <option key={d.name}>{d.name}</option>)}
              </select>
            </label>
          )}
          <div className="lab-field">
            <span>As</span>
            <div className="segmented" role="group" aria-label="Chart type">
              {types.map(([t, label]) => <button key={t} className={spec.type === t ? "on" : undefined} aria-pressed={spec.type === t} onClick={() => set({ type: t })}>{label}</button>)}
            </div>
          </div>
          <FilterBar table={table} defs={defs} filters={spec.filters} onFilter={setFilter} years={yearsCtl} onReset={() => setSpec(start ?? spec)} stacked />
        </details>
      )}

      {spec && (
        <details className="lab-section">
          <summary>Options</summary>
          <label className="lab-check"><input type="checkbox" checked={!!spec.cumulative} onChange={(e) => { const { cumulative: _c, ...rest } = spec; setSpec(e.target.checked ? { ...rest, cumulative: true } : rest); }} /> Cumulative</label>
          <label className="lab-check"><input type="checkbox" checked={view.legend !== false} onChange={(e) => onView({ legend: e.target.checked ? undefined : false })} /> Show legend</label>
          <label className="lab-check"><input type="checkbox" checked={view.axis === "auto"} onChange={(e) => onView({ axis: e.target.checked ? "auto" : undefined })} /> Fit the axis to the data</label>
          <label className="lab-check"><input type="checkbox" checked={sameScale} onChange={(e) => setSameScale(e.target.checked)} /> Same scale on both forecasts</label>
        </details>
      )}

      <details className="lab-section">
        <summary>Numbers</summary>
        <label className="lab-check"><input type="checkbox" checked={numbers} onChange={(e) => setNumbers(e.target.checked)} /> Show the numbers under the charts</label>
      </details>

      <details className="lab-section">
        <summary>Downloads</summary>
        <div className="lab-buttons">
          <button disabled={!shown} onClick={() => setImage(true)}>Chart image…</button>
          <button disabled={!shown || !main} onClick={() => shown && main && download(fileName(main, context, "csv"), toCsv(shown.data, main.x))}>Chart data (CSV)</button>
          {rightOpen && other && <button disabled={!shownOther} onClick={() => shownOther && download(fileName(other, otherContext, "csv"), toCsv(shownOther.data, other.x))}>Comparison data (CSV)</button>}
        </div>
      </details>
    </aside>
  );

  const classes = ["lab", leftOpen ? "left-open" : "left-closed", rightOpen ? "right-open" : "right-closed"].join(" ");
  return (
    <div className={classes}>
      {leftOpen ? left : (
        <button className="lab-strip" onClick={() => setLeftOpen(true)} title="Show the settings panel"><span>Settings</span></button>
      )}

      <div className="lab-panel lab-middle">
        <h2 className="story-question">{chart.question}</h2>
        {!table && <p className="hint">No results for this chart yet.</p>}
        {built.error && <div className="issue error">{built.error}</div>}
        {shown && main && (
          <>
            {shown.notes.map((n) => <div key={n} className="issue warning">{n}</div>)}
            <Chart data={shown.data} type={main.type} title={titles.main} unit={shownUnit(shown)} context={context} imageSource={imageSource} decorate={decorate} height={CHART_HEIGHT} />
            {numbers && <Numbers data={shown.data} />}
          </>
        )}
      </div>

      {rightOpen ? (
        <section className="lab-panel lab-right" aria-label="Comparison">
          <div className="lab-head">
            <div className="segmented" role="group" aria-label="Compare as">
              <button className={mode === "forecast" ? "on" : undefined} aria-pressed={mode === "forecast"} onClick={() => setMode("forecast")}>{ctx.pick.baseline ?? "Compared-with"} forecast</button>
              <button className={mode === "difference" ? "on" : undefined} aria-pressed={mode === "difference"} onClick={() => setMode("difference")}>Difference</button>
            </div>
            <span className="spacer" />
            <button className="link" onClick={() => setRightOpen(false)} title="Fold the comparison away">Hide ▶</button>
          </div>
          {gap && <p className="hint">{gap}</p>}
          {builtOther.error && <div className="issue error">{builtOther.error}</div>}
          {shownOther && other && (
            <>
              {shownOther.notes.map((n) => <div key={n} className="issue warning">{n}</div>)}
              <Chart data={shownOther.data} type={other.type} title={titles.other} unit={shownUnit(shownOther)} context={otherContext} decorate={other.compare ? viewDecorate(view) : decorate} height={CHART_HEIGHT} />
              {numbers && <Numbers data={shownOther.data} />}
            </>
          )}
        </section>
      ) : (
        <button className="lab-strip lab-strip-right" onClick={() => setRightOpen(true)} title="Open the comparison"><span>Compare</span></button>
      )}

      {image && main && <DownloadImage source={imageSource} fileName={fileName(main, context, "x").replace(/\.x$/, "")} sourceNote={ctx.sourceNote} onClose={() => setImage(false)} />}
    </div>
  );
}

/** The numbers a chart draws, one row per series, in the chart's unit. */
function Numbers({ data }: { data: ChartData }) {
  const cell = fmtIn(data.unit);
  return (
    <div className="table-wrap">
      <table className="numbers">
        {data.unit && <caption>Values in {isRate(data.unit) ? "%" : unitWords(data.unit)}</caption>}
        <thead>
          <tr>
            <th>{data.seriesColumn ?? ""}</th>
            {data.categories.map((c) => <th key={c}>{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {data.series.map((s) => (
            <tr key={s.name}>
              <td>{s.name}</td>
              {s.values.map((v, i) => <td key={i} className="num">{cell(v)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
