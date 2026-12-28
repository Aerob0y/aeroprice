/**
 * The chart page a story tab opens on (UI-LAB-001 to 006): three panels side by side. The left panel holds the page's settings
 * (Key charts, the versions or pricings as a list, Main charts, All charts, then Change this chart) and hides with a button.
 * The middle panel draws the chosen version's chart. The right panel starts folded and opens to compare: the
 * compared-with version's own chart on the same scale, or the difference between the two.
 */
import { About } from "./About.js";
import { dollarsPerUnit } from "../../graphing/mixed.js";
import type * as echarts from "echarts";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { ChartData, ChartSpec, ChartView, KeyChart } from "../../contracts/chart.js";
import type { Edit } from "../../state/app.js";
import type { Table } from "../../contracts/table.js";
import { aggregate, columnValues, drillState } from "../../graphing/aggregate.js";
import { chartContext, subtitleWords } from "../../graphing/context.js";
import { filterDefs } from "../../graphing/filters.js";
import { applyView, updateView, viewOf, type Shown } from "../../graphing/options.js";
import { isPassengers, tableUnitWords } from "../../graphing/chartTable.js";
import { CUSTOM, customChart, customCharts, keptKey, keyChartTag, mainCharts, openingStep, partCharts, partMains, searchCharts, togglePin, viewName } from "../chartPage.js";
import { activeSwaps, type SwapLine } from "../versionSwap.js";
import { specOnLines } from "../inputVersions.js";
import { chartForStep, compareGap, compareSpec, everyVersionSpec, entryChart, labKeyChart, labStartSpec, labStory, mainSpec, keyTitle, isOwnTitle, pageChart, pageCharts, panelTitles, openLabKeyChart, storyMove, sameColours, sharedAxis, type CompareMode, type PageChart, type SpecChart, type StepItem, type StoryEntry, type TableItem, alignYears, hasPage, type OtherTab } from "../chartPage.js";
import { isSavedView, isSection, type SavedView } from "../../contracts/chart.js";
import { savedViewOf, topic, TOPICS, type TopicId } from "../story.js";
import { nodeTitle } from "../names.js";
import { isOnDemand, useDemand } from "../demand.js";
import { Chart } from "./Chart.js";
import { PeriodsContext } from "../periodShade.js";
import { homeCharts, onYears, type SecondChart, type TopicPart } from "../next.js";
import { PriceGraph } from "./next/PriceGraph.js";
import { UnderPair } from "./next/PriceGraph.js";
import { ChangeIcon, CompareIcon, EffectIcon, HoldIcon, intoRow, OtherIcon, PackIcon, PriceIcon, TableButton } from "./next/Shell.js";
import { PairProvider, ShowAsContext } from "./next/pair.js";
import { ChartNotes, LabelsPick, PeriodsPick, SeriesTicks, viewDecorate } from "./ChartOptions.js";
import { ChartTableView, TableChoices } from "./ChartTable.js";
import { periodFirstYears } from "../../graphing/categoryPrices.js";
import { airlinePeriods, type AirlinePeriodLine } from "../../graphing/airlines.js";
import { PriceSolveTable } from "./PriceSolve.js";
import { agreementPeriods } from "../../graphing/agreements.js";
import DecimalBase from "decimal.js";
import { defaultSpec, fmtIn, tableCellIn } from "./Explorer.js";
import { FilterBar } from "./FilterBar.js";
import { StepChartView, type StoryContext } from "./Story.js";
import type { VersionListModel } from "./Views.js";
import "./chartPage.css";
import { Glossed } from "./Glossary.js";

/** Taller than a story chart: the page gives the chart the screen. */

type Decorate = (option: echarts.EChartsOption, data: ChartData) => echarts.EChartsOption;
/** The most versions Every version draws before the rest fold into "Other" (UI-LAB-012). */
const MAX_EVERY = 7;

/**
 * UI-LAB-008: line up the first chart and the comparison chart. Whatever sits above each (a breadcrumb, a note, the
 * comparison's switches) the higher chart is pushed down so both plots start at the same height.
 */
export function useAlignedCharts(): [RefObject<HTMLDivElement | null>, RefObject<HTMLDivElement | null>] {
  const left = useRef<HTMLDivElement | null>(null);
  const right = useRef<HTMLDivElement | null>(null);
  const align = () => {
    const a = left.current, b = right.current;
    if (a) a.style.paddingTop = "0px";
    if (b) b.style.paddingTop = "0px";
    if (!a || !b) return;
    // Stacked panels (narrow screens) sit one under the other: nothing to line up.
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    if (ra.right > rb.left && rb.right > ra.left) return;
    const gap = Math.round(ra.top - rb.top);
    if (gap > 0) b.style.paddingTop = `${gap}px`;
    else if (gap < 0) a.style.paddingTop = `${-gap}px`;
  };
  useLayoutEffect(align);
  // A new width (window, panels opened or folded) can wrap the text above a chart: line them up again.
  useEffect(() => {
    let width = -1;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0]?.contentRect.width ?? 0);
      if (w !== width) { width = w; align(); }
    });
    ro.observe(document.body);
    return () => ro.disconnect();
  }, []);
  return [left, right];
}

/** The new look's Change button shows the section itself, so it starts unfolded (UI-NEXT-004). */
const openSections = (el: HTMLDivElement | null) => el?.querySelectorAll("details").forEach((d) => { if (d.classList.contains("lab-change")) d.open = true; });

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
function decorateWith(view: ChartView, axis: { min: number; max: number } | null, labels: Parameters<typeof viewDecorate>[1] = {}): Decorate | undefined {
  const own = viewDecorate(view, labels);
  if (!axis) return own;
  return (option, data) => {
    const o = own ? own(option, data) : option;
    const fix = (a: object) => ({ ...a, min: axis.min, max: axis.max, scale: false });
    return { ...o, yAxis: (Array.isArray(o.yAxis) ? o.yAxis.map(fix) : fix(o.yAxis ?? {})) as NonNullable<echarts.EChartsOption["yAxis"]> };
  };
}

export function ChartPage(props: {
  topic: TopicId;
  /** The story step the page was opened on (from 1): the page shows that step's chart. */
  step: number;
  ctx: StoryContext;
  bar: ReactNode;
  /** The input's versions or the pricings as a list (UI-LAB-009); without it the drop-downs in `bar` show. */
  versionList?: VersionListModel;
  /** This page's pinned charts, as kept in the model; absent for the page's own (UI-LAB-007). */
  mainCharts?: readonly string[] | undefined;
  /** Charts kept as changed, by "<tab>|<chart>", and this page's Custom charts (UI-LAB-006). */
  keptCharts?: Readonly<Record<string, ChartSpec>> | undefined;
  customCharts?: readonly ChartSpec[] | undefined;
  /** The Isolate section after Versions, on Revenue and Prices (UI-ISO-001); absent elsewhere. */
  isolate?: ReactNode;
  /** The Versions box under the pricings on a results page (UI-LAB-013); absent elsewhere. */
  swapBox?: ReactNode;
  /** Lay the compared-with version over the main chart, dashed (UI-LAB-013: the pricing under its swapped versions). */
  overlay?: boolean;
  /** A line over the chart saying what it shows, e.g. that the version is isolated (UI-ISO-002). */
  note?: string | null;
  /** The name to show for a version in titles: on an input page, the input version it uses (UI-PRICING-005). */
  versionLabel?: (version: string) => string;
  /** Set the version and compared-with version, as when a kept view opens. */
  setPick: (p: { version: string; baseline: string | null }) => void;
  /** Key charts, how to change them, and whether this reader may (UI-LAB-005). */
  keyCharts: { list: readonly KeyChart[]; apply: (e: Edit) => void; editable: boolean };
  /** The tab's datasets, opened in Explore. */
  datasets?: readonly string[];
  go?: (tab: string) => void;
  /** Another tab sent to the Compare panel from the header, and how to change or clear it (UI-NAV-003). */
  otherTab?: OtherTab | null;
  setOtherTab?: (o: OtherTab | null) => void;
  /**
   * The new look (UI-NEXT-004): the page's chart beside a second one (UI-NEXT-015), the prices unless another is chosen;
   * the choice stays from page to page. `effect` draws what the page's input (or, with no `input`, everything) does to the
   * price, on these years.
   */
  next?: { input: boolean; effect: (years: readonly string[] | null) => ReactNode; second: SecondChart; setSecond: (s: SecondChart) => void; bar: HTMLElement | null; part?: TopicPart | undefined };
}) {
  const { ctx, next } = props;
  // A ready-made chart says it has numbers; the Table button then shows them in its place.
  const [hasNumbers, offerNumbers] = useState(false);
  const [stepTable, setStepTable] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const showAs = useMemo(() => ({ table: stepTable, offer: offerNumbers, slot }), [stepTable, slot]);
  const t = topic(props.topic);
  const whole = useMemo(() => [...pageCharts(props.topic, ctx.results), ...customCharts(props.customCharts, ctx.results)], [props.topic, ctx.results, props.customCharts]);
  // One of the pages a topic is split into lists its own charts; a kept view can still open any (UI-NEXT-020).
  const part = next?.part;
  const list = useMemo(() => (part ? partCharts(whole, part) : whole), [whole, part]);
  const [chosen, setChosen] = useState<{ step: number; id: string } | null>(null);
  // A new step (from Overview or a story link) shows that step's chart; a pick from the list wins until then.
  const chartId = chosen && chosen.step === props.step ? chosen.id : chartForStep(props.topic, props.step === 1 ? openingStep(props.topic) : props.step, list);
  const setChartId = (id: string) => setChosen({ step: props.step, id });
  const [edits, setEdits] = useState<Record<string, ChartSpec>>({});
  const [leftOpen, setLeftOpen] = useState(true);
  // A tab sent from the header opens the Compare panel on it (UI-NAV-003), here and on each tab opened after.
  // The new look has its own choice of second chart: this then opens only for the compared scenario or the difference.
  const [rightOpen, setRightOpen] = useState(!next && !!props.otherTab);
  const [leftSlot, rightSlot] = useAlignedCharts();
  const [mode, setMode] = useState<CompareMode>("forecast");
  const [showTab, setShowTab] = useState(!!props.otherTab);
  const otherKey = props.otherTab && !next ? `${props.otherTab.topic}` : "";
  // The prices page is the price already: beside it stands what makes it.
  const second: SecondChart | null = !next || rightOpen ? null : next.second === "price" && props.topic === "prices" ? "other" : next.second;
  const otherTab: OtherTab | null = props.otherTab ?? (next ? { topic: props.topic === "revenue" ? "opex" : "revenue", chartId: null, version: null } : null);
  useEffect(() => {
    if (!otherKey) { setShowTab(false); return; }
    setShowTab(true);
    setRightOpen(true);
  }, [otherKey]);
  const tabView = next ? second === "other" : rightOpen && showTab && !!otherTab;
  const [sameScale, setSameScale] = useState(true);
  const [active, setActive] = useState<string | null>(null);
  // A ready-made view's own choices (e.g. the bridge's step order, UI-PBRIDGE-001): kept with a view made from it.
  const [viewOpts, setViewOpts] = useState<NonNullable<SavedView["options"]>>(next && props.topic === "changes" ? { measure: "Average price per passenger" } : {});
  // The new look lays the compared scenario over the chart, dashed, until another way to compare is chosen; its charts list
  // and chart options open on a button (UI-NEXT-004).
  const [dashed, setDashed] = useState(true);
  const [panel, setPanel] = useState<"change" | "all" | null>(null);
  // Under the two charts: where a phone puts a chart's own table, so the second chart stays in view (UI-NEXT-019).
  const [under, setUnder] = useState<HTMLElement | null>(null);
  // An open view's chart as it was kept: shown while the view is open, never written into the chart's own changes.
  const [viewSpec, setViewSpec] = useState<{ id: string; chartId: string; spec: ChartSpec } | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const [numbers, setNumbers] = useState(false);
  // The Create view / Edit view form (UI-LAB-005): null when closed, else the entry edited (null id for a new view).
  const [viewForm, setViewForm] = useState<{ id: string | null; view: string; slide: string; title: string; subtitle: string } | null>(null);
  const [allOpen, setAllOpen] = useState(false);
  const [customName, setCustomName] = useState<string | null>(null);

  const item = pageChart(whole.some((c) => c.id === chartId) ? whole : list, chartId);
  const chart: SpecChart | null = item?.kind === "spec" ? item : null;
  const step: StepItem | null = item?.kind === "step" ? item : null;
  const tableItem: TableItem | null = item?.kind === "table" ? item : null;
  const table = chart ? ctx.results[chart.node] : undefined;
  // A chart on a result built only when shown (the asset roll-forward) asks for it (UI-DEMAND-001).
  useDemand(chart?.node);
  const ym = ctx.yearEndMonth;
  const hasVersions = !!table?.columns.some((c) => c.name === "Version");
  // The chart's defaults, and the chart as kept (Keep changes) in the model, which it starts on (UI-LAB-006).
  const defaults = useMemo(() => {
    if (!table || !chart) return null;
    const measures = table.columns.filter((c) => c.role === "fact").map((c) => c.name);
    return labStartSpec(chart, defaultSpec(table, chart.node, chart.name), measures);
  }, [table, chart]);
  const keptHere = chart ? props.keptCharts?.[keptKey(props.topic, chart.id)] : undefined;
  const start = keptHere ?? defaults;
  const inView = !!chart && !!viewSpec && viewSpec.id === active && viewSpec.chartId === chart.id;
  const own = (chart && edits[`${chart.node}|${chart.id}`]) ?? start;
  const spec = inView ? viewSpec!.spec : own;
  const same = (a: ChartSpec | null | undefined, b: ChartSpec | null | undefined) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const unkept = !!chart && !!own && !same(own, start);
  const changed = !!chart && !!own && !same(own, defaults);
  // Changing the chart while a view is open leaves the view: the change is the chart's own, from the view's settings.
  const setSpec = (s: ChartSpec) => {
    if (!chart) return;
    let next = s;
    if (inView) {
      setActive(null);
      // The chart's own title and subtitle, not the view's.
      const { subtitle: _s, ...rest } = s;
      next = { ...rest, title: start?.title ?? chart.name, ...(start?.subtitle ? { subtitle: start.subtitle } : {}) };
    }
    setEdits((e) => ({ ...e, [`${chart.node}|${chart.id}`]: next }));
  };

  // A pricing looked at with other versions (UI-LAB-013): the pricing itself laid over the chart, dashed.
  // Every version on one chart (UI-LAB-011): the measure by version, no right panel.
  const [every, setEvery] = useState(false);
  const dashOn = !!next && dashed && !rightOpen && !every;
  const lay = (m: ChartSpec): ChartSpec => (ctx.pick.baseline && hasVersions && !chart?.allVersions ? { ...m, baseline: ctx.pick.baseline } : m);
  const overlaid = (m: ChartSpec): ChartSpec => (props.overlay && ctx.pick.baseline && hasVersions && !chart?.allVersions ? { ...m, baseline: ctx.pick.baseline } : dashOn && m.type === "line" ? lay(m) : m);
  const everyOn = every && !!chart && hasVersions && !chart.allVersions;
  const other = spec && chart ? compareSpec(spec, chart, ctx.pick, mode, hasVersions) : null;
  const gap = chart ? compareGap(chart, ctx.pick, hasVersions) : step ? stepGap(step, ctx.pick, mode) : tableItem ? tableGap(ctx.pick, mode, tableItem.view) : null;
  // On an input's page a by-version chart draws each real version of that input once (UI-VER-002), those no pricing uses
  // included (UI-ACT-002).
  const byVersion = everyOn || !!chart?.allVersions;
  const lines = useMemo(() => (table && chart && byVersion && (next || props.versionList?.kind === "input") ? ctx.versionLines?.(chart.node, table) ?? null : null), [table, chart?.node, byVersion, props.versionList?.kind, ctx.versionLines]); // eslint-disable-line react-hooks/exhaustive-deps
  const boldVersion = lines?.nameOf(ctx.pick.version) ?? ctx.pick.version;
  const extra = !lines && everyOn && chart ? ctx.extraRows?.[chart.node] : undefined;
  const drawn = useMemo(() => lines?.table ?? (table && extra ? { ...table, rows: [...table.rows, ...extra.rows.map((r) => Object.fromEntries(table.columns.map((c) => [c.name, r[c.name] ?? null])))] } : table), [table, extra, lines]);
  const everyVersions = useMemo(() => (everyOn && drawn ? [...new Set(drawn.rows.map((r) => String(r.Version ?? "")))].filter(Boolean) : []), [everyOn, drawn]);
  // Up to seven versions are drawn at first (more would fold into "Other"): the shown one, the compared-with one, any
  // history version, then the rest in order (UI-LAB-012). Ticking changes it.
  const everyTicked = (spec && lines ? specOnLines(spec, lines) : spec)?.filters.Version ?? (everyVersions.length > MAX_EVERY ? [...new Set([boldVersion, ...(ctx.pick.baseline ? [lines?.nameOf(ctx.pick.baseline) ?? ctx.pick.baseline] : []), ...everyVersions.filter((v) => /^actuals?$/i.test(v)), ...everyVersions])].filter((v) => everyVersions.includes(v)).slice(0, MAX_EVERY) : null);
  const main = spec && chart ? (everyOn ? everyVersionSpec(everyTicked ? { ...spec, filters: { ...spec.filters, Version: everyTicked } } : spec) : overlaid(mainSpec(lines ? specOnLines(spec, lines) : spec, chart, ctx.pick.version, hasVersions))) : null;
  const built = useMemo(() => build(drawn, main, ym), [drawn, JSON.stringify(main), ym]); // eslint-disable-line react-hooks/exhaustive-deps
  const builtOther = useMemo(() => build(table, rightOpen && !tabView ? other : null, ym), [table, rightOpen, tabView, JSON.stringify(other), ym]); // eslint-disable-line react-hooks/exhaustive-deps

  const specView = spec ? viewOf(spec, "main") : {};
  const ownView = dashOn && spec && spec.type !== "line" && !specView.comparedLine ? { ...specView, comparedLine: true } : specView;
  // On Every version the shown version is drawn bold (UI-LAB-012).
  const view = everyOn && !ownView.boldSeries ? { ...ownView, boldSeries: boldVersion } : ownView;
  const unit = built.data?.unit ?? table?.columns.find((c) => c.name === spec?.measure)?.unit;
  const show = (d: ChartData | null, version: string): Shown | null => (d && spec ? applyView(d, view, { x: spec.x, unit, cpi: ctx.cpi, version }) : null);
  const shown = show(built.data, ctx.pick.version);
  const shownOtherRaw = show(builtOther.data, mode === "forecast" ? (ctx.pick.baseline ?? ctx.pick.version) : ctx.pick.version);
  const shownOther = shownOtherRaw && { ...shownOtherRaw, data: sameColours(shownOtherRaw.data, shown?.data ?? null) };
  // The compared pricing's total as a line over this chart (GRA-MIX-003): its forecast, whatever the right panel shows.
  const canLine = !!(spec && chart && ctx.pick.baseline && ctx.pick.baseline !== ctx.pick.version);
  const lineSpec = canLine && view.comparedLine ? compareSpec(spec!, chart!, ctx.pick, "forecast", hasVersions) : null;
  const builtLine = useMemo(() => build(table, lineSpec, ym), [table, JSON.stringify(lineSpec), ym]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownLine = lineSpec ? show(builtLine.data, ctx.pick.baseline!) : null;
  const compared = shownLine ? { data: shownLine.data, name: ctx.pick.baseline! } : null;
  const seriesNames = [...new Set(shown?.data.series.map((s) => s.name) ?? [])];
  const axis = rightOpen && !tabView && mode === "forecast" && sameScale && view.axis !== "auto" && spec ? sharedAxis(shown?.data ?? null, shownOther?.data ?? null, spec.type) : null;
  // The first year of each pricing period of the chosen pricing, for the "Start of each pricing period" labels.
  const periodsHere = useContext(PeriodsContext);
  const periodStarts = useMemo(() => periodFirstYears(ctx.results.prices, ctx.pick.version), [ctx.results.prices, ctx.pick.version]);
  const labelUnit = shown?.unit && shown.unit.startsWith("index") ? shown.unit : undefined;
  // Passengers by year in the shown pricing, for the per-passenger line (GRA-MIX-005).
  const passengers = useMemo(() => {
    const t = ctx.results.average_price;
    const m = new Map<string, string>();
    for (const r of t?.rows ?? []) if (String(r.Version) === ctx.pick.version && r.Passengers !== null && r.Passengers !== undefined) m.set(String(r.FY), String(r.Passengers));
    return m.size ? m : null;
  }, [ctx.results.average_price, ctx.pick.version]);
  const canPerPassenger = spec?.x === "FY" && !!passengers && dollarsPerUnit(shown?.data.unit) !== null;
  // The years a history version holds, marked as actuals on a chart by year (UI-ACT-001).
  const actuals = chart && spec?.x === "FY" ? ctx.actualYears?.[chart.node] : undefined;
  const decorateDeps = [view.legend, view.axis, view.labels, JSON.stringify(view.periods ?? null), JSON.stringify(view.lines ?? null), JSON.stringify(view.right ?? null), JSON.stringify([view.notes, view.shade, view.highlight]), view.boldSeries, actuals, view.perPassenger, passengers, spec?.x, axis?.min, axis?.max, labelUnit, periodStarts, JSON.stringify(spec?.points ?? [])];
  const decorate = useMemo(() => decorateWith(view, axis, { unit: labelUnit, periodStarts: spec?.x === "FY" ? periodStarts : undefined, points: spec?.points, compared, actuals, passengers }), [...decorateDeps, compared?.data, compared?.name]); // eslint-disable-line react-hooks/exhaustive-deps
  // The right panel's chart: the same choices, without the compared line (it would compare the pricing with itself).
  const decorateOther = useMemo(() => decorateWith(view, axis, { unit: labelUnit, periodStarts: spec?.x === "FY" ? periodStarts : undefined, points: spec?.points, actuals }), decorateDeps); // eslint-disable-line react-hooks/exhaustive-deps

  // The other tab's chart (UI-NAV-003): built here so both charts can share the same years.
  const otherList = useMemo(() => (otherTab ? pageCharts(otherTab.topic, ctx.results) : []), [otherTab?.topic, ctx.results]); // eslint-disable-line react-hooks/exhaustive-deps
  const otherItem = otherTab ? pageChart(otherList, otherTab.chartId ?? chartForStep(otherTab.topic, next ? openingStep(otherTab.topic) : 1, otherList)) : null;
  const otherVersion = otherTab?.version ?? ctx.pick.version;
  useDemand(otherItem?.kind === "spec" && (!next || tabView) ? otherItem.node : null);
  const otherBuilt = useMemo(() => {
    if (!tabView || !otherItem || otherItem.kind !== "spec") return null;
    const t2 = ctx.results[otherItem.node];
    if (!t2) return null;
    const measures = t2.columns.filter((c) => c.role === "fact").map((c) => c.name);
    const versioned = t2.columns.some((c) => c.name === "Version");
    const s1 = mainSpec(labStartSpec(otherItem, defaultSpec(t2, otherItem.node, otherItem.name), measures), otherItem, otherVersion, versioned);
    // Both charts of the new look compare: the compared scenario is dashed on this one too.
    const s2 = next && dashed && versioned && !otherItem.allVersions && s1.type === "line" && ctx.pick.baseline && ctx.pick.baseline !== otherVersion ? { ...s1, baseline: ctx.pick.baseline } : s1;
    const b = build(t2, s2, ym);
    return { spec: s2, ...b };
  }, [tabView, otherItem, otherVersion, ctx.results, ym, !!next && dashed, ctx.pick.baseline]);
  // Every page's charts, for the new look's list of them: read once the page has been drawn, as it goes through every result.
  const [listed, setListed] = useState(false);
  useEffect(() => { if (!next || listed) return; const id = setTimeout(() => setListed(true), 300); return () => clearTimeout(id); }, [!!next, listed]); // eslint-disable-line react-hooks/exhaustive-deps
  const everyChart = useMemo(() => (!next ? [] : TOPICS.filter((x) => hasPage(x.id) && (listed || x.id === otherTab?.topic)).map((x) => ({ topic: x.id, name: x.name, charts: pageCharts(x.id, ctx.results) }))), [!!next, listed, otherTab?.topic, ctx.results]); // eslint-disable-line react-hooks/exhaustive-deps
  // The compared scenario's total over a second chart of bars, dashed as on the first (UI-NEXT-021).
  const otherLine = useMemo(() => {
    const s = otherBuilt?.spec, t2 = otherItem?.kind === "spec" ? ctx.results[otherItem.node] : undefined;
    if (!next || !dashed || !s || !t2 || otherItem?.kind !== "spec" || otherItem.allVersions || s.type === "line" || !ctx.pick.baseline || ctx.pick.baseline === otherVersion) return undefined;
    const spec2 = compareSpec(s, otherItem, { version: otherVersion, baseline: ctx.pick.baseline }, "forecast", t2.columns.some((c) => c.name === "Version"));
    const data = spec2 && build(t2, spec2, ym).data;
    return data ? decorateWith({ comparedLine: true }, null, { compared: { data, name: ctx.pick.baseline } }) : undefined;
  }, [otherBuilt, otherItem, otherVersion, ctx.results, ym, !!next && dashed, ctx.pick.baseline]);
  // The price beside the chart, on the same years as it (UI-NEXT-015): the chart's own where some were chosen.
  const priced = useMemo(() => (second === "price" || second === "effect" ? homeCharts(ctx.results, ctx.pick) : null), [second, ctx.results, ctx.pick.version, ctx.pick.baseline]); // eslint-disable-line react-hooks/exhaustive-deps
  const byFy = !!shown && spec?.x === "FY" && !view.table;
  const alignTo: ChartData | null = priced && byFy && !view.years ? { ...shown.data, categories: priced.years, series: [] } : null;
  const [alignedMain, alignedOther] = shown && otherBuilt?.data ? alignYears(shown.data, otherBuilt.data) : [shown && alignTo ? alignYears(shown.data, alignTo)[0] : shown?.data ?? null, otherBuilt?.data ?? null];
  const priceYears = priced && byFy && alignedMain ? alignedMain.categories : null;
  const setOther = (patch: Partial<OtherTab>) => otherTab && props.setOtherTab?.({ ...otherTab, ...patch });

  const valuesOf = (col: string) => (table ? columnValues(col === "Version" && lines ? lines.table : table, col, { yearEndMonth: ym }) : []);
  const defs = useMemo(
    () => (table && chart ? filterDefs(table, (col) => valuesOf(col)).filter((d) => d.column !== "Version" || chart.allVersions) : []),
    [table, ym, chart, lines], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const set = (patch: Partial<ChartSpec>) => spec && setSpec({ ...spec, ...patch });
  const onView = (patch: Partial<ChartView>) => spec && setSpec(updateView(spec, "main", patch));
  const years = spec?.x === "FY" && built.data && built.data.categories.length > 1 ? built.data.categories : null;
  const yearsCtl = years
    ? {
        all: years,
        from: view.years?.from ?? years[0]!,
        to: view.years?.to ?? years[years.length - 1]!,
        onChange: (f: string, to: string) => onView({ years: f === years[0] && to === years[years.length - 1] ? null : { from: f, to } }),
      }
    : null;
  const setFilter = (column: string, sel: string[] | null) => {
    if (!spec) return;
    const filters = { ...spec.filters };
    if (sel === null) delete filters[column];
    else filters[column] = sel;
    set({ filters });
  };
  // Drill-down inside a generated chart (GRA-GEN-001): a click on a member goes one level down its hierarchy.
  const drill = useMemo(() => {
    try { return table && main ? drillState(table, main) : null; } catch { return null; }
  }, [table, JSON.stringify(main)]); // eslint-disable-line react-hooks/exhaustive-deps
  const onDrill = spec?.drill && drill && !drill.atBottom
    ? (member: string) => { set({ drill: { ...spec.drill!, path: [...spec.drill!.path.slice(0, drill.levels!.indexOf(drill.seriesColumn!)), member] } }); }
    : undefined;

  const context = main ? subtitleWords(main, chartContext(main, built.data, valuesOf)) : [];
  // What a ready-made chart or a table offers in place of Change this chart (UI-LAB-004).
  const fixedHint = step ? "This chart is drawn its own way (a bridge, a second axis, a table or a calculator), so it can't be changed here: its own choices sit above it. Every other chart can be." : tableItem ? "A table can't be changed here." : chart ? "This chart's data isn't ready yet." : "Choose a chart from the list.";
  const named = (v: string) => props.versionLabel?.(v) ?? v;
  const titlePick = { version: named(ctx.pick.version), baseline: ctx.pick.baseline === null ? null : named(ctx.pick.baseline) };
  const titles = spec && chart ? panelTitles(spec, chart, titlePick, mode, hasVersions) : { main: "", other: "" };
  const otherContext = other ? chartContext(other, builtOther.data, valuesOf) : [];
  const shownUnit = (sh: Shown) => (sh.unit && sh.unit.startsWith("index") ? sh.unit : undefined);

  const facts = table?.columns.filter((c) => c.role === "fact") ?? [];
  const dims = table?.columns.filter((c) => (c.role === "dimension" || c.role === "attribute") && c.name !== "FY") ?? [];
  const hierarchies = table?.hierarchies ?? [];
  const types: [ChartSpec["type"], string][] = [["stacked", "Stacked"], ["bar", "Bars"], ["line", "Lines"], ["area", "Area"]];

  // The storyline (UI-LAB-005): this page's own Key charts, in order, each opening the page as it was kept.
  const story = labStory(props.keyCharts.list, props.topic, whole);
  const groups = [...new Set(list.map((c) => c.group))];
  const at = story.findIndex((c) => c.id === active);
  const openEntry = (entry: StoryEntry) => {
    setMissing(null);
    if (isSavedView(entry)) {
      const c = entryChart(entry, props.topic, whole);
      if (c) setChartId(c.id);
      setViewOpts(entry.options ?? {});
      props.setPick({ version: entry.version, baseline: entry.baseline });
      setRightOpen(false);
      setActive(entry.id);
      return;
    }
    const o = openLabKeyChart(entry, ctx.pick, whole);
    setChartId(o.chartId);
    if (o.missing) {
      setMissing(`"${entry.title}" draws a column this data no longer has, so the first chart is shown.`);
      setActive(entry.id);
      return;
    }
    const c = whole.find((x) => x.id === o.chartId) as SpecChart;
    setViewSpec({ id: entry.id, chartId: c.id, spec: o.spec! });
    props.setPick(o.pick);
    setRightOpen(o.compare !== "none" && o.compare !== "every");
    setEvery(o.compare === "every");
    if (o.compare === "forecast" || o.compare === "difference") setMode(o.compare);
    setActive(entry.id);
  };
  // Create view (UI-LAB-005): the page as it stands, kept with the view name, slide title, chart name and subtitle typed.
  const newEntry = (): KeyChart | null => {
    if (step) {
      const v = savedViewOf(props.topic, step.step, step.ownCompare ? ctx.pick : { version: ctx.pick.version, baseline: rightOpen && !tabView ? ctx.pick.baseline : null });
      return Object.keys(viewOpts).length ? { ...v, options: viewOpts } : v;
    }
    if (spec && chart) {
      const kept = dashOn && canLine && spec.type !== "line" ? updateView(spec, "main", { comparedLine: true }) : spec;
      return labKeyChart(everyOn && everyTicked ? { ...spec, filters: { ...spec.filters, Version: everyTicked } } : kept, chart, ctx.pick, everyOn ? "every" : rightOpen && !tabView ? mode : dashOn && canLine && spec.type === "line" ? "forecast" : "none", hasVersions, String(Date.now()));
    }
    return null;
  };
  const openForm = (entry: StoryEntry | null) => {
    if (entry) { setViewForm({ id: entry.id, view: entry.view ?? "", slide: entry.note ?? "", title: entry.title, subtitle: isSavedView(entry) ? "" : entry.subtitle ?? "" }); return; }
    const made = newEntry();
    if (!made || isSection(made)) return;
    setViewForm({ id: null, view: "", slide: "", title: made.title, subtitle: spec && !step ? spec.subtitle ?? "" : "" });
  };
  const saveView = () => {
    if (!viewForm) return;
    const base = viewForm.id ? story.find((e) => e.id === viewForm.id) ?? null : newEntry();
    if (!base || isSection(base)) return;
    const { view: _v, note: _n, ...rest } = base as StoryEntry;
    // Editing the open view keeps the choices it now shows (the bridge's order).
    if (isSavedView(rest) && viewForm.id && viewForm.id === active && Object.keys(viewOpts).length) rest.options = viewOpts;
    const entry = {
      ...rest,
      title: viewForm.title.trim() || base.title,
      ...(viewForm.view.trim() ? { view: viewForm.view.trim() } : {}),
      ...(viewForm.slide.trim() ? { note: viewForm.slide.trim() } : {}),
    } as StoryEntry;
    if (!isSavedView(entry)) {
      if (viewForm.subtitle.trim()) entry.subtitle = viewForm.subtitle.trim();
      else delete entry.subtitle;
    }
    props.keyCharts.apply({ kind: "saveChart", chart: entry });
    setViewForm(null);
    if (!viewForm.id) setActive(entry.id);
  };
  const activeEntry = story.find((e) => e.id === active) ?? null;
  // Change this chart's buttons (UI-LAB-006): keep the chart as changed, put it back to its defaults, or add a copy to Custom.
  const keepChanges = () => { if (chart && spec) props.keyCharts.apply({ kind: "keepChart", key: keptKey(props.topic, chart.id), spec }); };
  const revert = () => {
    if (!chart) return;
    setEdits((e) => { const { [`${chart.node}|${chart.id}`]: _x, ...rest } = e; return rest; });
    if (keptHere) props.keyCharts.apply({ kind: "keepChart", key: keptKey(props.topic, chart.id), spec: null });
  };
  const addCustom = () => {
    if (!chart || !spec || customName === null) return;
    const c = customChart(spec, chart, String(Date.now()), customName);
    props.keyCharts.apply({ kind: "addCustomChart", topic: props.topic, chart: c });
    setCustomName(null);
    setChartId(c.id);
  };
  const move = (id: string, by: -1 | 1) => {
    const to = storyMove(props.keyCharts.list, story, id, by);
    if (to !== null) props.keyCharts.apply({ kind: "moveChart", id, to });
  };
  // Main charts (UI-LAB-007): the page's pinned charts, kept in the model; a pin adds or takes one off.
  const mains = part ? partMains(props.topic, list, part, props.mainCharts) : mainCharts(props.topic, list, props.mainCharts);
  const pinned = (c: PageChart) => mains.some((m) => m.id === c.id);
  const pin = (c: PageChart) => props.keyCharts.apply({ kind: "setMainCharts", topic: props.topic, ids: part ? [...mainCharts(props.topic, whole, props.mainCharts).map((m) => m.id).filter((id) => !list.some((m) => m.id === id)), ...togglePin(props.topic, list, mains.map((m) => m.id), c.id)] : togglePin(props.topic, list, props.mainCharts, c.id) });
  const [query, setQuery] = useState("");
  const found = searchCharts(list, query);
  const chartRow = (c: PageChart, where: "main" | "all") => (
    <li key={`${where}|${c.id}`} className="lab-chart-row">
      <button className={c.id === item?.id ? "on" : undefined} aria-current={c.id === item?.id ? "true" : undefined} disabled={c.kind === "spec" && !ctx.results[c.node] && !isOnDemand(c.node)} onClick={() => { setChartId(c.id); setMissing(null); setActive(null); }}>{c.name}</button>
      {props.keyCharts.editable && (() => {
        const on = pinned(c);
        return <button className={on ? "lab-pin on" : "lab-pin"} aria-pressed={on} aria-label={`${on ? "Unpin" : "Pin"} ${c.name}`} title={on ? "Unpin: show it only under View all" : "Pin to the top of Charts"} onClick={() => pin(c)}>📌</button>;
      })()}
      {props.keyCharts.editable && where === "all" && c.group === CUSTOM && <button className="lab-pin lab-remove" aria-label={`Remove ${c.name}`} title="Remove this custom chart" onClick={() => props.keyCharts.apply({ kind: "removeCustomChart", topic: props.topic, id: c.id })}>×</button>}
    </li>
  );
  const pickTo = (version: string) => ({ ...ctx, pick: { version, baseline: null } });

  const allCharts = <>
            <input className="lab-search" type="search" aria-label="Search charts" placeholder="Search charts…" value={query} onChange={(e) => setQuery(e.target.value)} />
            {groups.filter((g) => found.some((c) => c.group === g)).map((g) => (
              <div key={g} className="lab-group">
                <h4 className="lab-group-name"><Glossed text={g} /></h4>
                <ul className="lab-charts">{found.filter((c) => c.group === g).map((c) => chartRow(c, "all"))}</ul>
              </div>
            ))}
            {!found.length && <p className="hint">No chart matches.</p>}
            {props.keyCharts.editable && props.mainCharts && <button className="link" onClick={() => props.keyCharts.apply({ kind: "setMainCharts", topic: props.topic, ids: null })}>Pin this page's own again</button>}
  </>;
  const everyTicks = everyOn && spec && everyVersions.length > 1 && (
          // UI-LAB-012: tick the versions to draw; the ticks are the chart's Version filter, so a kept view keeps them.
          <fieldset className="lab-field every-versions">
            <legend>Versions drawn</legend>
            {everyVersions.map((v) => {
              const ticked = !everyTicked || everyTicked.includes(v);
              return (
                <label key={v} className="lab-check">
                  <input type="checkbox" checked={ticked} onChange={() => {
                    const now = everyVersions.filter((x) => (x === v ? !ticked : !everyTicked || everyTicked.includes(x)));
                    if (!now.length) return;
                    const { Version: _v, ...rest } = spec.filters;
                    setSpec({ ...spec, filters: now.length === everyVersions.length ? rest : { ...rest, Version: now } });
                  }} /> {v === boldVersion ? <b>{v}</b> : v}
                </label>
              );
            })}
          </fieldset>
        );
  const viewsSection = (
      <details className="lab-section lab-key" open>
        <summary>Views</summary>
        <ol className="lab-story">
          {story.map((c) => {
            const tag = keyChartTag(c, whole);
            const nm = viewName(c);
            return (
              <li key={c.id} className={c.id === active ? "on" : undefined}>
                <button className="lab-story-open" aria-current={c.id === active ? "true" : undefined} onClick={() => openEntry(c)} title="Open this view">{nm}</button>
                {tag && <span className="lab-tag" title="The pricing this view speaks for">{tag}</span>}
                {props.keyCharts.editable && (
                  <span className="lab-story-tools">
                    <button className="link" title="Move up" aria-label={`Move ${nm} up`} disabled={storyMove(props.keyCharts.list, story, c.id, -1) === null} onClick={() => move(c.id, -1)}>↑</button>
                    <button className="link" title="Move down" aria-label={`Move ${nm} down`} disabled={storyMove(props.keyCharts.list, story, c.id, 1) === null} onClick={() => move(c.id, 1)}>↓</button>
                    <button className="link" title="Edit this view" aria-label={`Edit ${nm}`} onClick={() => openForm(c)}>✎</button>
                    <button className="link" title="Remove" aria-label={`Remove ${nm}`} onClick={() => { props.keyCharts.apply({ kind: "removeChart", id: c.id }); if (active === c.id) setActive(null); }}>×</button>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
        {story.length > 1 && (
          <div className="lab-story-nav">
            <button disabled={at <= 0} onClick={() => openEntry(story[at - 1]!)}>◀ Back</button>
            <span className="hint">{at >= 0 ? `${at + 1} of ${story.length}` : `${story.length} views`}</span>
            <button disabled={at >= story.length - 1} onClick={() => openEntry(story[at + 1]!)}>{at < 0 ? "Start ▶" : "Next ▶"}</button>
          </div>
        )}
        {props.keyCharts.editable && viewForm && (
          <form className="lab-story-form" onSubmit={(e) => { e.preventDefault(); saveView(); }} aria-label={viewForm.id ? "Edit view" : "Create view"}>
            <label className="lab-field"><span>View name</span><input value={viewForm.view} placeholder={viewForm.title} onChange={(e) => setViewForm({ ...viewForm, view: e.target.value })} /></label>
            <label className="lab-field"><span>Slide title</span><input value={viewForm.slide} placeholder="The point this slide makes" onChange={(e) => setViewForm({ ...viewForm, slide: e.target.value })} /></label>
            <label className="lab-field"><span>Chart name</span><input value={viewForm.title} onChange={(e) => setViewForm({ ...viewForm, title: e.target.value })} /></label>
            {(viewForm.id ? !isSavedView(story.find((x) => x.id === viewForm.id) ?? ({} as StoryEntry)) : !step) && (
              <label className="lab-field"><span>Subtitle</span><input value={viewForm.subtitle} placeholder={main ? chartContext(main, built.data, valuesOf).join(" · ") : ""} onChange={(e) => setViewForm({ ...viewForm, subtitle: e.target.value })} /></label>
            )}
            <div className="lab-buttons-row">
              <button type="submit" className="primary">{viewForm.id ? "Save view" : "Create view"}</button>
              <button type="button" className="link" onClick={() => setViewForm(null)}>Cancel</button>
            </div>
          </form>
        )}
        {props.keyCharts.editable && !viewForm && <button className="lab-story-add" disabled={!item || !!tableItem || (!!chart && (!spec || !table))} onClick={() => openForm(null)}>+ Create view</button>}
      </details>
  );
  const listSection = (
      <details className="lab-section lab-list" open>
        <summary>{props.versionList?.heading ?? "Versions"}</summary>
        {props.versionList ? <VersionListView list={props.versionList} /> : props.bar}
        <div className="lab-field">
          <span>Compare</span>
          <div className="segmented" role="group" aria-label="Compare">
            <button className={!rightOpen && !everyOn ? "on" : undefined} aria-pressed={!rightOpen && !everyOn} onClick={() => { setRightOpen(false); setEvery(false); }}>None</button>
            <button className={rightOpen && !tabView && mode === "forecast" ? "on" : undefined} aria-pressed={rightOpen && !tabView && mode === "forecast"} onClick={() => { setMode("forecast"); setShowTab(false); setRightOpen(true); setEvery(false); }}>Side by side</button>
            <button className={rightOpen && !tabView && mode === "difference" ? "on" : undefined} aria-pressed={rightOpen && !tabView && mode === "difference"} onClick={() => { setMode("difference"); setShowTab(false); setRightOpen(true); setEvery(false); }}>Difference</button>
            {props.otherTab && <button className={tabView ? "on" : undefined} aria-pressed={tabView} title={`Show ${topic(props.otherTab.topic).name} on the right`} onClick={() => { setShowTab(true); setRightOpen(true); }}>{topic(props.otherTab.topic).name}</button>}
            {chart && hasVersions && !chart.allVersions && <button className={everyOn ? "on" : undefined} aria-pressed={everyOn} title="One line per version on this chart" onClick={() => { setEvery(!every); setRightOpen(false); }}>Every version</button>}
          </div>
        </div>
        {everyTicks}
      </details>
  );
  const swapSection = props.swapBox && (
        <details className="lab-section lab-swap-section" open={!next}>
          <summary>{next ? "Try other inputs" : "Versions"}</summary>
          {props.swapBox}
        </details>
      );
  const isolateSection = props.isolate && (
        <details className="lab-section lab-isolate">
          <summary>Isolate</summary>
          {props.isolate}
        </details>
      );
  const chartsSection = (
      <details className="lab-section lab-main" open>
        <summary>Charts</summary>
        <ul className="lab-charts">{mains.map((c) => chartRow(c, "main"))}</ul>
        {!list.length && <p className="hint">No charts yet.</p>}
        {list.length > 0 && <button className="link lab-view-all" aria-expanded={allOpen} onClick={() => setAllOpen(!allOpen)}>{allOpen ? "Show pinned only" : `View all (${list.length})`}</button>}
        {list.length > 0 && (
          <div className="lab-all-list" hidden={!allOpen}>{allCharts}</div>
        )}
      </details>
  );
  const changeSection = (
      <details className="lab-section lab-change">
          <summary>Change this chart</summary>
          {!(spec && table && chart) && <p className="hint">{fixedHint}</p>}
          {spec && table && chart && <>
          <label className="lab-field">
            <span>Show</span>
            <select value={spec.measure} onChange={(e) => set({ measure: e.target.value })}>
              {facts.map((f) => <option key={f.name}>{f.name}</option>)}
            </select>
          </label>
          {!chart.allVersions && (
            <label className="lab-field">
              <span>Split by</span>
              <select value={spec.drill ? `h:${spec.drill.hierarchy}` : spec.series ? `d:${spec.series}` : ""} onChange={(e) => { const v = e.target.value; if (v.startsWith("h:")) set({ drill: { hierarchy: v.slice(2), path: [] }, series: null }); else set({ series: v ? v.slice(2) : null, drill: null }); }}>
                <option value="">Nothing (total)</option>
                {hierarchies.map((h) => <option key={h.name} value={`h:${h.name}`}>{h.levels[0]} (drill down)</option>)}
                {dims.filter((d) => d.name !== "Version").map((d) => <option key={d.name} value={`d:${d.name}`}>{d.name}</option>)}
              </select>
            </label>
          )}
          <div className="lab-field">
            <span>As</span>
            <div className="segmented" role="group" aria-label="Chart type">
              {types.map(([ty, label]) => <button key={ty} className={spec.type === ty ? "on" : undefined} aria-pressed={spec.type === ty} onClick={() => set({ type: ty })}>{label}</button>)}
            </div>
          </div>
          <FilterBar table={table} defs={defs} filters={lines ? specOnLines(spec, lines).filters : spec.filters} onFilter={setFilter} years={yearsCtl} onReset={() => setSpec(start ?? spec)} stacked />
          </>}
          {/* Options sit at the foot of Change this chart (UI-LAB-004). */}
          {chart && <>
          {spec && <>
            <label className="lab-check"><input type="checkbox" checked={!!spec.cumulative} onChange={(e) => { const { cumulative: _c, ...rest } = spec; setSpec(e.target.checked ? { ...rest, cumulative: true } : rest); }} /> Cumulative</label>
            <label className="lab-check"><input type="checkbox" checked={view.legend !== false} onChange={(e) => onView({ legend: e.target.checked ? undefined : false })} /> Show legend</label>
            <label className="lab-check"><input type="checkbox" checked={view.axis === "auto"} onChange={(e) => onView({ axis: e.target.checked ? "auto" : undefined })} /> Fit the axis to the data</label>
            <LabelsPick className="lab-check" value={view.labels} onChange={(labels) => onView({ labels })} periods={spec.x === "FY" && periodStarts.length > 0} />
            <TableChoices className="lab-check" value={view.table} unit={shown?.data.unit} onChange={(table) => onView({ table })} />
            {seriesNames.length > 0 && main?.type !== "line" && <SeriesTicks className="lab-check" label="Draw as lines" all={seriesNames} value={view.lines} onChange={(lines) => onView({ lines })} />}
            {seriesNames.length > 1 && <SeriesTicks className="lab-check" label="Right-hand axis" all={seriesNames} value={view.right} onChange={(right) => onView({ right })} />}
            {shown && <ChartNotes view={view} categories={shown.data.categories} onView={onView} />}
            {canPerPassenger && <label className="lab-check"><input type="checkbox" checked={!!view.perPassenger} onChange={(e) => onView({ perPassenger: e.target.checked || undefined })} /> Per passenger line</label>}
            {canLine && <label className="lab-check"><input type="checkbox" checked={!!view.comparedLine} onChange={(e) => onView({ comparedLine: e.target.checked || undefined })} /> {ctx.pick.baseline} total as a line</label>}
            {spec.x === "FY" && periodStarts.length > 0 && <PeriodsPick className="lab-check" value={view.periods} periods={periodStarts.map((p) => p.period)} onChange={(periods) => onView({ periods })} />}
            <label className="lab-check"><input type="checkbox" checked={sameScale} onChange={(e) => setSameScale(e.target.checked)} /> Same scale on both forecasts</label>
          </>}
          <label className="lab-check"><input type="checkbox" checked={numbers} onChange={(e) => setNumbers(e.target.checked)} /> Show the numbers under the charts</label>
          </>}
          {chart && spec && props.keyCharts.editable && (
            <div className="lab-change-buttons">
              <div className="lab-buttons-row">
                <button className="primary" disabled={!unkept} onClick={keepChanges} title="Keep this chart as it is now, in the model">Keep changes</button>
                <button disabled={!changed && !keptHere} onClick={revert} title="Put this chart back to its defaults">Revert</button>
              </div>
              {customName === null
                ? <button className="lab-story-add" onClick={() => setCustomName("")} title="Add this chart as it is now to the list, under Custom">+ Add to charts</button>
                : <form className="lab-story-form" onSubmit={(e) => { e.preventDefault(); addCustom(); }}>
                    <label className="lab-field"><span>Name in the list</span><input autoFocus value={customName} placeholder={chart.name} onChange={(e) => setCustomName(e.target.value)} /></label>
                    <div className="lab-buttons-row"><button type="submit" className="primary">Add to charts</button><button type="button" className="link" onClick={() => setCustomName(null)}>Cancel</button></div>
                  </form>}
            </div>
          )}
        </details>
  );
  const left = (
    <aside className="lab-left" aria-label={`${t.name} settings`}>
      <div className="lab-head">
        <strong>{t.name}</strong>
        <span className="spacer" />
        <button className="link" onClick={() => setLeftOpen(false)} title="Hide the settings panel">◀ Hide</button>
      </div>
      {/* 1. Views: the views we talk to, each tagged with the pricing it speaks for; made only by Create view (UI-LAB-005). */}
      {viewsSection}
      {/* 2. The input's versions, or the pricings, as a list (UI-LAB-009), then how to compare. */}
      {listSection}
      {swapSection}
      {isolateSection}
      {/* 3. Charts: the pinned charts, then View all for every chart, with search (UI-LAB-007). */}
      {chartsSection}
      {/* Every page shows the same sections; a ready-made chart or table says where its own controls are (UI-LAB-004). */}
      {changeSection}

    </aside>
  );

  const middle = <>
        {/* No heading over a chart; an open view shows its slide title (UI-LAB-005, UI-LAB-006). */}
        {activeEntry?.note && <h2 className="story-question">{activeEntry.note}</h2>}
        {props.note && <p className="lab-note">{props.note}</p>}
        {missing && <div className="issue warning">{missing}</div>}
        {!item && <p className="hint">No charts for this tab yet.</p>}
        {step && <div ref={next ? leftSlot : undefined}><StepChartView key={`${step.id}|${step.ownCompare || !rightOpen ? "" : ctx.pick.baseline}`} chart={step.chart} ctx={{ ...(step.ownCompare || dashOn ? ctx : pickTo(ctx.pick.version)), viewOptions: viewOpts, onViewOptions: setViewOpts }} title={step.name} /></div>}
        {tableItem && (tableItem.view === "priceSolve" ? <PriceSolveTable table={ctx.results[tableItem.node]} version={ctx.pick.version} /> : tableItem.view === "airlinePeriods" ? <AirlinePeriodsTable table={ctx.results[tableItem.node]} version={ctx.pick.version} /> : tableItem.view === "airlineAgreements" ? <AgreementsTable table={ctx.results[tableItem.node]} airlines={ctx.results.airline_charges} version={ctx.pick.version} /> : <ResultTable table={ctx.results[tableItem.node]} version={ctx.pick.version} />)}
        {chart && !table && <p className="hint">{isOnDemand(chart.node) ? "Building this table…" : "No results for this chart yet."}</p>}
        {built.error && <div className="issue error">{built.error}</div>}
        {/* At the top level the new look leaves out "All Market", which opens nothing. */}
        {spec?.drill && drill && (!next || spec.drill.path.length > 0) && (
          <div className="lab-drill">
            <button className="link" onClick={() => set({ drill: { ...spec.drill!, path: [] } })}>All {drill.levels?.[0] ?? spec.drill.hierarchy}</button>
            {spec.drill.path.map((m, i) => <span key={i}> › <button className="link" onClick={() => set({ drill: { ...spec.drill!, path: spec.drill!.path.slice(0, i + 1) } })}>{m}</button></span>)}
            {drill.atBottom && <span className="hint"> · lowest level</span>}
          </div>
        )}
        {shown && main && (
          <>
            {shown.notes.map((n) => <div key={n} className="issue warning">{n}</div>)}
            {/* Show as a table (UI-TABLE-001): the same numbers, with the compared pricing's change when it is side by side. */}
            {view.table
              ? <ChartTableView data={shown.data} compared={rightOpen && !tabView && mode === "forecast" ? (shownOther?.data ?? null) : null} comparedName={ctx.pick.baseline} title={titles.main} options={view.table} />
              : <div ref={leftSlot} className="lab-chart-slot"><Chart data={alignedMain ?? shown.data} type={main.type} title={titles.main} unit={shownUnit(shown)} context={context} decorate={decorate} onPick={onDrill} /></div>}
            {numbers && <Numbers data={shown.data} />}
          </>
        )}
  </>;
  const right = tabView && otherTab ? (
        <section className="lab-panel lab-right lab-other" aria-label="Another tab">
          {!next && <div className="lab-head lab-other-head">
            <select aria-label="Tab on the right" value={otherTab.topic} onChange={(e) => setOther({ topic: e.target.value as TopicId, chartId: null })}>
              {TOPICS.filter((x) => hasPage(x.id)).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            <select aria-label="Chart on the right" value={otherItem?.id ?? ""} onChange={(e) => setOther({ chartId: e.target.value })}>
              {[...new Set(otherList.map((c) => c.group))].map((g) => (
                <optgroup key={g} label={g}>{otherList.filter((c) => c.group === g).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
              ))}
            </select>
            <label className="lab-check" title="Keep this chart on its own version while the version bar changes">
              <input type="checkbox" checked={otherTab.version !== null} onChange={(e) => setOther({ version: e.target.checked ? ctx.pick.version : null })} /> 🔒 {otherTab.version ?? "Hold version"}
            </label>
            <span className="spacer" />
            <button className="link" onClick={() => props.setOtherTab?.(null)} title="Take this tab off the Compare panel">Unpin</button>
            <button className="link" onClick={() => setRightOpen(false)} title="Fold the comparison away">Hide ▶</button>
          </div>}
          {!next && <h3 className="lab-other-question"><Glossed text={otherItem?.question ?? ""} /></h3>}
          {otherItem?.kind === "step" && <div ref={next ? rightSlot : undefined}><StepChartView key={`${otherItem.id}|${otherVersion}`} chart={otherItem.chart} ctx={otherItem.ownCompare || (next && dashed) ? { ...ctx, pick: { version: otherVersion, baseline: ctx.pick.baseline === otherVersion ? null : ctx.pick.baseline } } : pickTo(otherVersion)} title={otherItem.name} /></div>}
          {otherItem?.kind === "table" && <ResultTable table={ctx.results[otherItem.node]} version={otherVersion} />}
          {otherItem?.kind === "spec" && !ctx.results[otherItem.node] && <p className="hint">{isOnDemand(otherItem.node) ? "Building this table…" : "No results for this chart yet."}</p>}
          {otherBuilt?.error && <div className="issue error">{otherBuilt.error}</div>}
          {otherBuilt?.data && alignedOther && otherItem && (
            <div ref={rightSlot} className="lab-chart-slot"><Chart data={alignedOther} type={otherBuilt.spec.type} title={next ? otherItem.name : `${otherItem.name}: ${otherVersion}`} context={chartContext(otherBuilt.spec, otherBuilt.data, () => [])} decorate={otherLine} /></div>
          )}
        </section>
      ) : rightOpen ? (
        <section className="lab-panel lab-right" aria-label="Comparison">
          <div className="lab-head">
            <div className="segmented" role="group" aria-label="Compare as">
              <button className={mode === "forecast" ? "on" : undefined} aria-pressed={mode === "forecast"} onClick={() => setMode("forecast")}>{ctx.pick.baseline ?? "Compared-with"} forecast</button>
              <button className={mode === "difference" ? "on" : undefined} aria-pressed={mode === "difference"} onClick={() => setMode("difference")}>Difference</button>
            </div>
            <span className="spacer" />
            {!next && <button className="link" onClick={() => setRightOpen(false)} title="Fold the comparison away">Hide ▶</button>}
          </div>
          {gap && <p className="hint">{gap}</p>}
          {tableItem && !gap && ctx.pick.baseline && tableItem.view === "airlinePeriods" && <AirlinePeriodsTable table={ctx.results[tableItem.node]} version={mode === "difference" ? ctx.pick.version : ctx.pick.baseline} baseline={mode === "difference" ? ctx.pick.baseline : null} />}
          {tableItem && !gap && ctx.pick.baseline && tableItem.view === "airlineAgreements" && <AgreementsTable table={ctx.results[tableItem.node]} airlines={ctx.results.airline_charges} version={ctx.pick.baseline} />}
          {tableItem && !gap && ctx.pick.baseline && tableItem.view === "priceSolve" && <PriceSolveTable table={ctx.results[tableItem.node]} version={ctx.pick.baseline} />}
          {tableItem && !gap && ctx.pick.baseline && tableItem.view !== "airlinePeriods" && tableItem.view !== "airlineAgreements" && tableItem.view !== "priceSolve" && <ResultTable table={ctx.results[tableItem.node]} version={ctx.pick.baseline} />}
          {step && !gap && ctx.pick.baseline && <StepChartView key={`${step.id}|other|${ctx.pick.baseline}`} chart={step.chart} ctx={pickTo(ctx.pick.baseline)} title={`${step.name}: ${named(ctx.pick.baseline)}`} />}
          {builtOther.error && <div className="issue error">{builtOther.error}</div>}
          {shownOther && other && (
            <>
              {shownOther.notes.map((n) => <div key={n} className="issue warning">{n}</div>)}
              {view.table
                ? <ChartTableView data={shownOther.data} title={titles.other} options={view.table} />
                : <div ref={rightSlot} className="lab-chart-slot"><Chart data={shownOther.data} type={other.type} title={titles.other} unit={shownUnit(shownOther)} context={otherContext} decorate={other.compare ? viewDecorate(view) : decorateOther} /></div>}
              {numbers && <Numbers data={shownOther.data} />}
            </>
          )}
        </section>
      ) : second === "effect" ? <div ref={rightSlot} className="next-fill">{next!.effect(priceYears)}</div>
        : second === "price" ? <div ref={rightSlot} className="next-fill"><PriceGraph charts={priced && priceYears ? onYears(priced, priceYears) : priced} pick={ctx.pick} /></div>
          : null;

  if (next) {
    const compare = everyOn ? "every" : !ctx.pick.baseline ? "none" : rightOpen ? mode : dashed ? "dashed" : "none";
    const setCompare = (v: string) => {
      setDashed(v === "dashed");
      setEvery(v === "every");
      setRightOpen(v === "forecast" || v === "difference");
      if (v === "forecast" || v === "difference") setMode(v);
    };
    const seconds: [SecondChart, string][] = [...(props.topic === "prices" ? [] : [["price", "Prices"] as [SecondChart, string]]), ["effect", next.input ? "Effect on the price" : "Change in the price"]];
    const pickSecond = (v: SecondChart) => { if (rightOpen) { setRightOpen(false); setDashed(true); } next.setSecond(v); };
    // The bar of charts sits with the page's other bars at the top of the screen (UI-NEXT-017).
    const inBar = (bar: ReactNode) => (next.bar ? createPortal(bar, next.bar) : bar);
    const beside = panel === "change" && spec || viewForm;
    return (
      <div className={["next-topic", beside && "with-side", (swapSection || isolateSection || story.length > 0) && "with-row"].filter(Boolean).join(" ")}>
        <div className="next-main">
          {inBar(<div className="next-row next-charts" role="group" aria-label="Charts">
            {mains.map((c) => <button key={c.id} ref={c.id === item?.id ? intoRow : undefined} className={c.id === item?.id ? "tab active" : "tab"} aria-current={c.id === item?.id ? "true" : undefined} disabled={c.kind === "spec" && !ctx.results[c.node] && !isOnDemand(c.node)} onClick={() => { setChartId(c.id); setMissing(null); setActive(null); }}>{c.name}</button>)}
            <button className={panel === "all" ? "tab active" : "tab"} aria-expanded={panel === "all"} onClick={() => setPanel(panel === "all" ? null : "all")}>All charts ({list.length})</button>
          </div>)}
          {panel === "all" && <section className="next-card next-all">{allCharts}</section>}
          <UnderPair.Provider value={under}>
          <PeriodsContext.Provider value={view.periods?.mode === "none" ? null : periodsHere}><PairProvider fixed={byFy && view.years ? alignedMain?.categories ?? null : null}><div className="next-pair">
          <section className="next-card next-chart">
            <div className="next-tools">
              {/* One button flicks between the chart and its numbers: it shows what a press gives. */}
              {spec && <TableButton table={!!view.table} flick={() => onView({ table: view.table ? undefined : {} })} />}
              {step && hasNumbers && <TableButton table={stepTable} flick={() => setStepTable(!stepTable)} />}
              {(chart || (step && !step.ownCompare) || tableItem) && (
                <label className={compare === "none" ? "next-icon next-compare" : "next-icon next-compare on"} title="Compare">
                  <CompareIcon />
                  <select aria-label="Compare" value={compare} onChange={(e) => setCompare(e.target.value)}>
                    <option value="none">None</option>
                    {canLine && hasVersions && !chart?.allVersions && <option value="dashed">Dashed line</option>}
                    {ctx.pick.baseline && <option value="forecast">Side by side</option>}
                    {ctx.pick.baseline && <option value="difference">Difference</option>}
                    {chart && hasVersions && !chart.allVersions && <option value="every">Every scenario</option>}
                  </select>
                </label>
              )}
              {spec && <button className={panel === "change" ? "next-icon on" : "next-icon"} title="Change this chart" aria-label="Change this chart" aria-expanded={panel === "change"} onClick={() => setPanel(panel === "change" ? null : "change")}><ChangeIcon /></button>}
              {props.keyCharts.editable && <button className={viewForm ? "next-icon on" : "next-icon"} title="Add to pack" aria-label="Add to pack" disabled={!item || !!tableItem || (!!chart && (!spec || !table))} onClick={() => (viewForm ? setViewForm(null) : openForm(null))}><PackIcon /></button>}
              <div className="next-slot" ref={setSlot} />
            </div>
            <ShowAsContext.Provider value={showAs}>{middle}</ShowAsContext.Provider>
          </section>
          <section className="next-card next-chart next-second" aria-label="Second chart">
            <div className="next-tools">
              <div className="next-choices" role="group" aria-label="Second chart">
                {seconds.map(([v, name]) => <button key={v} className={second === v ? "next-icon on" : "next-icon"} title={name} aria-label={name} aria-pressed={second === v} onClick={() => pickSecond(v)}>{v === "price" ? <PriceIcon /> : <EffectIcon />}</button>)}
                {/* Any page's chart, from one list laid over its button. */}
                <label className={second === "other" ? "next-icon next-compare on" : "next-icon next-compare"} title={second === "other" && otherItem ? `Another chart: ${otherItem.name}` : "Another chart"}>
                  <OtherIcon />
                  <select aria-label="Another chart" value={second === "other" && otherTab ? `${otherTab.topic}|${otherItem?.id ?? ""}` : ""} onChange={(e) => { const at = e.target.value.indexOf("|"); if (at < 0) return; props.setOtherTab?.({ topic: e.target.value.slice(0, at) as TopicId, chartId: e.target.value.slice(at + 1), version: otherTab?.version ?? null }); pickSecond("other"); }}>
                    {second !== "other" && <option value="">Choose a chart</option>}
                    {everyChart.map((g) => <optgroup key={g.topic} label={g.name}>{g.charts.map((c) => <option key={c.id} value={`${g.topic}|${c.id}`}>{c.name}</option>)}</optgroup>)}
                  </select>
                </label>
              </div>
              {second === "other" && otherTab && <button className={otherTab.version !== null ? "next-icon on" : "next-icon"} title={otherTab.version !== null ? `Held on ${otherTab.version}` : "Hold this chart's scenario"} aria-label="Hold this chart's scenario" aria-pressed={otherTab.version !== null} onClick={() => setOther({ version: otherTab.version === null ? ctx.pick.version : null })}><HoldIcon /></button>}
            </div>
            {right}
          </section>
          </div></PairProvider></PeriodsContext.Provider>
          <div ref={setUnder} className="next-under" />
          </UnderPair.Provider>
        </div>
        <aside className="next-side">
          {/* Opened by Add to pack: the views and their form come to the top. */}
          {viewForm && viewsSection}
          {panel === "change" && spec && <div className="lab-left next-options" ref={openSections}>{changeSection}{everyTicks}</div>}
          <div className="lab-left next-more">{!viewForm && (story.length > 0) && viewsSection}{swapSection}{isolateSection}</div>
        </aside>
      </div>
    );
  }
  const classes = ["lab", leftOpen ? "left-open" : "left-closed", rightOpen ? "right-open" : "right-closed"].join(" ");
  return (
    <div className={classes}>
      {leftOpen ? left : (
        <button className="lab-strip" onClick={() => setLeftOpen(true)} title="Show the settings panel"><span>Settings</span></button>
      )}

      <div className="lab-panel lab-middle">
        {middle}
      </div>

      {right ?? (
        <button className="lab-strip lab-strip-right" onClick={() => setRightOpen(true)} title="Open the comparison"><span>Compare</span></button>
      )}

    </div>
  );
}

/**
 * Why a ready-made step's comparison panel is empty (UI-LAB-002); null when it draws the compared-with version's view.
 * A view that compares the versions itself has none, and Difference is for the page's own charts.
 */
export function stepGap(step: StepItem, pick: { version: string; baseline: string | null }, mode: CompareMode): string | null {
  if (step.ownCompare) return "This chart compares the versions itself.";
  if (!pick.baseline || pick.baseline === pick.version) return "Choose a version to compare with on the left.";
  if (mode === "difference") return "Difference is drawn for the charts this page builds; this chart shows the compared-with version as Forecast.";
  return null;
}

/** Why a table's comparison panel is empty (UI-PAGE-004); null when it shows the compared-with version's rows. */
export function tableGap(pick: { version: string; baseline: string | null }, mode: CompareMode, view?: TableItem["view"]): string | null {
  if (!pick.baseline || pick.baseline === pick.version) return "Choose a version to compare with on the left.";
  if (mode === "difference" && !view) return "A table of checks has no difference; Forecast shows the compared-with version's rows.";
  return null;
}

const MAX_TABLE_ROWS = 200;

/** A result's rows for one version (every row when it has no versions), as a plain table (UI-PAGE-004). */
export function ResultTable({ table, version }: { table: Table | undefined; version: string }) {
  if (!table) return <p className="hint">No results for this table yet.</p>;
  const versioned = table.columns.some((c) => c.name === "Version");
  const rows = versioned ? table.rows.filter((r) => String(r.Version) === version) : table.rows;
  const cols = table.columns.filter((c) => !(versioned && c.name === "Version"));
  if (!rows.length) return <p className="hint">{versioned ? `Nothing to show for ${version}.` : "Nothing to show."}</p>;
  return (
    <div className="table-wrap">
      <table className="numbers">
        <caption>{versioned ? version : ""}</caption>
        <thead><tr>{cols.map((c) => <th key={c.name}>{c.name}{c.role === "fact" && isPassengers(c.unit) ? " (000)" : ""}</th>)}</tr></thead>
        <tbody>
          {rows.slice(0, MAX_TABLE_ROWS).map((r, i) => (
            <tr key={i}>{cols.map((c) => <td key={c.name} className={c.role === "fact" ? "num" : undefined}>{c.role === "fact" && r[c.name] !== null ? tableCellIn(c.unit)(String(r[c.name])) : String(r[c.name] ?? "")}</td>)}</tr>
          ))}
        </tbody>
      </table>
      {rows.length > MAX_TABLE_ROWS && <p className="hint">Showing the first {MAX_TABLE_ROWS} of {rows.length.toLocaleString()} rows.</p>}
    </div>
  );
}

/**
 * What each airline pays by pricing period (GRA-AIR-003, UI-AIR-001): $000 per period and over them, largest payer
 * first, then the total; with `baseline`, the chosen version less that one, and the change over the periods as a share.
 */
export function AirlinePeriodsTable({ table, version, baseline = null }: { table: Table | undefined; version: string; baseline?: string | null }) {
  if (!table) return <p className="hint">No results for this table yet.</p>;
  const t = airlinePeriods(table, version, baseline);
  if (!t.airlines.length) return <p className="hint">Nothing to show for {version}.</p>;
  const money = fmtIn("$000");
  const cell = (v: string | null) => (v === null ? "" : baseline && !v.startsWith("-") && v !== "0" ? `+${money(v)}` : money(v));
  const pct = (v: string | null | undefined) => (v === null || v === undefined ? "" : `${new DecimalBase(v).times(100).toFixed(1).replace(/^(?!-)/, "+")}%`);
  const row = (l: AirlinePeriodLine, total = false) => (
    <tr key={l.airline} className={total ? "total" : undefined}>
      <th scope="row">{l.airline}</th>
      {l.values.map((v, i) => <td key={t.periods[i]} className="num">{cell(v)}</td>)}
      <td className="num">{cell(l.total)}</td>
      {baseline && <td className="num">{pct(l.changePct)}</td>}
    </tr>
  );
  return (
    <div className="table-wrap">
      <table className="numbers">
        <caption>{baseline ? `${version} less ${baseline}, $000` : `${version}, $000`}</caption>
        <thead><tr><th>Airline</th>{t.periods.map((p) => <th key={p}>{p}</th>)}<th>All periods</th>{baseline && <th>Change</th>}</tr></thead>
        <tbody>{t.airlines.map((l) => row(l))}{row(t.total, true)}</tbody>
      </table>
    </div>
  );
}

/**
 * Airline agreements by pricing period (GRA-AGREE-001, UI-AIR-002): each airline and charge on an agreement with its
 * published and agreed price, the revenue at each and the gap, then the period's total and the share of charged
 * passengers on agreements. Prices are still solved as before; a wash-up row may recover the gap.
 */
export function AgreementsTable({ table, airlines, version }: { table: Table | undefined; airlines: Table | undefined; version: string }) {
  if (!table) return <p className="hint">Load an airline agreements file to see prices agreed below the published price.</p>;
  const periods = agreementPeriods(table, airlines, version);
  if (!periods.length) return <p className="hint">No airline agreements in {version}.</p>;
  const money = fmtIn("$000");
  const price = (v: string) => `$${new DecimalBase(v).toFixed(2)}`;
  return (
    <div className="table-wrap">
      <table className="numbers">
        <caption>Airline agreements, {version}: published against agreed, $000</caption>
        <thead><tr><th>Period</th><th>Airline</th><th>Charge</th><th>Published price</th><th>Agreed price</th><th>At published</th><th>At agreed</th><th>Given up</th></tr></thead>
        <tbody>
          {periods.flatMap((p) => [
            ...p.lines.map((l, i) => (
              <tr key={`${p.period}|${l.airline}|${l.charge}`}>
                <th scope="row">{i === 0 ? `${p.period} (${p.years[0]}${p.years.length > 1 ? `–${p.years[p.years.length - 1]}` : ""})` : ""}</th>
                <td>{l.airline}</td>
                <td>{l.charge}</td>
                <td className="num">{price(l.publishedPrice)}</td>
                <td className="num">{price(l.agreedPrice)}</td>
                <td className="num">{money(l.publishedRevenue)}</td>
                <td className="num">{money(l.agreedRevenue)}</td>
                <td className="num">{money(l.gap)}</td>
              </tr>
            )),
            <tr key={`${p.period}|total`} className="total">
              <th scope="row" />
              <td colSpan={4}>{p.period} total{p.passengerShare !== null ? `: ${new DecimalBase(p.passengerShare).times(100).toFixed(1)}% of charged passengers on agreements` : ""}</td>
              <td className="num">{money(p.publishedRevenue)}</td>
              <td className="num">{money(p.agreedRevenue)}</td>
              <td className="num">{money(p.gap)}</td>
            </tr>,
          ])}
        </tbody>
      </table>
      <About>Prices are solved as before: what is given up is under-recovery. A wash-up row with Input "Airline agreements" can recover it in a later period.</About>
    </div>
  );
}

/** The numbers a chart draws, one row per series, in the chart's unit. */
function Numbers({ data }: { data: ChartData }) {
  const cell = tableCellIn(data.unit);
  return (
    <div className="table-wrap">
      <table className="numbers">
        {data.unit && <caption>Values in {tableUnitWords(data.unit)}</caption>}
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

/** What a version is used in (UI-LAB-009): a small stacked-versions icon whose hover or focus lists the pricings using
 * it, "Base case" and any note, so the list itself stays clean. A blank box keeps the columns lined up. */
export function VersionUse({ tags, base, note }: { tags: string[]; base: boolean; note: string | null }) {
  const lines = [...(tags.length > 0 ? [`In ${tags.join(", ")}`] : []), ...(base ? ["Base case"] : []), ...(note ? [note.charAt(0).toUpperCase() + note.slice(1)] : [])];
  if (lines.length === 0) return <span className="lab-use" aria-hidden="true" />;
  const text = lines.join(". ");
  return (
    <span className={`lab-use${tags.length > 0 || base ? " used" : ""}`} tabIndex={0} role="img" aria-label={text}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 1.5 1.5 5 8 8.5 14.5 5Z" fill="currentColor" opacity=".9" /><path d="M2.6 7.6 1.5 8.2 8 11.7l6.5-3.5-1.1-.6L8 10.5Z" fill="currentColor" opacity=".7" /><path d="M2.6 10.8 1.5 11.4 8 14.9l6.5-3.5-1.1-.6L8 13.7Z" fill="currentColor" opacity=".5" /></svg>
      <span className="lab-use-pop" aria-hidden="true">
        {tags.length > 0 && <b>Used in</b>}
        {tags.map((t) => <span key={t}>{t}</span>)}
        {base && <span className="base">Base case</span>}
        {note && <span className="hint">{note.charAt(0).toUpperCase() + note.slice(1)}</span>}
      </span>
    </span>
  );
}

/**
 * The versions or pricings as a list (UI-LAB-009): a Show radio and a compare tick on each line; on an input page the
 * pricings that use each version, on a results page the pricings alone (what the shown one is made of is the Versions box, UI-LAB-013).
 */
export function VersionListView({ list }: { list: VersionListModel }) {
  const group = `show-${list.heading}`;
  return (
    <div className="lab-versions" aria-label={list.heading}>
      <div className="lab-versions-head"><span>Show</span><span>vs</span></div>
      <ul>
        {list.items.map((i) => {
          const shown = i.label === list.shown;
          const compared = i.label === list.compared;
          return (
            <li key={i.label} className={[shown ? "on" : "", i.show === null ? "off" : ""].filter(Boolean).join(" ") || undefined}>
              <label className="lab-version">
                <input type="radio" name={group} checked={shown} disabled={i.show === null} onChange={() => list.choose(i.label)} />
                <span className="lab-version-name">{i.label}</span>
              </label>
              <VersionUse tags={i.tags} base={i.base} note={i.note} />
              <input type="checkbox" className="lab-vs" aria-label={`Compare with ${i.label}`} title={compared ? "Stop comparing" : `Compare with ${i.label}`} checked={compared} disabled={i.show === null || shown} onChange={() => list.compare(compared ? null : i.label)} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * The Versions box on a results page (UI-LAB-013): for each input the shown pricing names, its versions as chips, the
 * pricing's own lightly marked and the one being looked at strongly; picking another runs the pricing with it, and the
 * chart draws that run with the pricing laid over it. Nothing here changes the pricing.
 */
export function VersionSwapBox({ pricing, lines, picks, pick, reset, status }: {
  pricing: string;
  lines: readonly SwapLine[];
  picks: Readonly<Record<string, string>>;
  pick: (dataset: string, version: string) => void;
  reset: () => void;
  status: { running: boolean; error: string | null };
}) {
  const swapped = activeSwaps(lines, picks).length > 0;
  return (
    <div className="lab-swap">
      {lines.map((l) => {
        const at = picks[l.dataset] ?? l.own;
        return (
          <div key={l.dataset} className="lab-swap-input" role="group" aria-label={l.column}>
            <div className="lab-swap-name">{l.column}</div>
            <div className="lab-swap-chips">
              {l.choices.map((v) => (
                <button key={v} type="button" className={[v === l.own ? "own" : "", v === at ? "on" : ""].filter(Boolean).join(" ") || undefined} aria-pressed={v === at} title={v === l.own ? `${pricing} uses ${v}` : `Look at ${pricing} with ${v}`} onClick={() => pick(l.dataset, v)}>{v}</button>
              ))}
            </div>
          </div>
        );
      })}
      {swapped && (
        <p className="hint lab-swap-note">
          {status.running ? "Working out…" : status.error ? <span className="error">{status.error}</span> : null}{" "}
          <button type="button" className="link" onClick={reset}>Back to {pricing}'s own</button>
        </p>
      )}
    </div>
  );
}
