/**
 * The named views from the chart catalogue, each a ready-made chart on the engine's results with its own small set of
 * controls, drawn as story steps (`../story.ts`). One version bar applies to every view. Each view keeps Export CSV and
 * Show numbers, so its sums can be checked.
 */
import { CardControls, rowsOf, ShowAsContext, wordsWidth } from "./next/pair.js";
import { filledSeries, tableFigures } from "../../graphing/chartTable.js";
import { About } from "./About.js";
import type { ModelState } from "../../contracts/state.js";
import { useDemand } from "../demand.js";
import { WaccCalculator, type UseWacc } from "./WaccCalculator.js";
import { escalatorIndexData, assetLivesData, disposalSaleData, escalatorRateData, periodRevenueData, waccByYearData } from "../../graphing/indexViews.js";
import { periodPriceData, periodRows, type PeriodFigures, type PeriodRow } from "../../graphing/periodView.js";
import { ChartExportContext } from "../chartStyle.js";
import { COMPARED, SHOWN } from "./next/Shell.js";
import { Glossed } from "./Glossary.js";
import { revenueSplitData } from "../../graphing/revenueSplit.js";
import { ALL_CAPEX, capexPeriodTotals, PRICED_CAPEX, scopedCapex, type CapexPeriodTotals, type CapexScope } from "../../graphing/capexScope.js";
import { categoryBars, categoryFirstYears, categoryPriceData, categoryStack, categoryStackChart, periodFirstYears } from "../../graphing/categoryPrices.js";
import { LABEL_STYLE, labelSide, withValueLabels } from "../../graphing/labels.js";
import { withComparedLine } from "../../graphing/mixed.js";
import { washupPaymentData, washupPeriodData, washupPriceData, washupYearData } from "../../graphing/washupViews.js";
import type * as echarts from "echarts";
import DecimalBase from "decimal.js";
import { Fragment, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { ChartData, ChartSpec } from "../../contracts/chart.js";
import type { Table } from "../../contracts/table.js";
import { aggregate, drillState, naturalSort, toCsv } from "../../graphing/aggregate.js";
import { PricesNow, PriceTable } from "./next/PriceGraph.js";
import { capexGroupChangeSpec, capexGroupSpec, capexTimingTable, categoryBridgeData, yearEndMonthOf, type CapexTiming, capexMovedData, FALL, MOVED_THRESHOLD, RISE, TOTAL, washupMovedData, changeSpec, POOL_ASSETS, POOL_OPEX, poolCarriesData, poolRoutes, poolSplitSpec, pricedSharePoolSpec, pricedSharePoolYearSpec, assetClassSpec, assetClassTable, assetRollData, averagePriceSpec, buildingBlocksData, CASH_NET, cashFiguresCsv, cashFiguresData, revenueBilledSpec, CLOSING, needsOwnAxis, NEW_CAPEX, OPENING, capexProjectsData, capexTotalData, labelFits, largestProjectsData, MAJOR_PROJECT, distinctValues, movementsSpec, OPEX_REAL, opexPerPassengerData, opexShareSpec, opexSpec, PER_PAX_REAL, periodCallouts, periodMarks, periodStarts, versionFilter, pricedEndPoints, pricePathSpec, REQUIREMENT, type VersionPick, AERO_MEASURES, aeroShareData, chargeCostsSpec, PRICED_PART, assetWaterfallData, pricingPeriodYears } from "../../graphing/views.js";
import { isPhone } from "../../graphing/phone.js";
import { Chart, OTHER_COLOUR, SERIES_COLOURS, usePhone } from "./Chart.js";
import { JudgementReasons, ReasonNote } from "./Reasons.js";
import { reasonKey } from "../reasons.js";
import { BACKGROUND_GREYS, INK, SERIES } from "../theme.js";
import type { RunMix, MixedRun } from "../../contracts/run.js";
import { BRIDGE_FALL, BRIDGE_RISE, BRIDGE_TOTAL, CAPEX_EFFECT, capexPaxData, capexPaxRuns, PASSENGER_EFFECT } from "../../graphing/bridge.js";
import type { RunMixes } from "../useEngine.js";
import { defaultVersionPick, type ViewName } from "../story.js";
import { ParametersView } from "./ParametersView.js";
import { Assumptions } from "./Assumptions.js";
import { filterRegister, liveFilters, pricedPeriods, registerByPlan, registerFilterDefs, projectPriceData, projectRegister, shortSpend, type ProjectLine, type ProjectRegister } from "../../graphing/projectRegister.js";
import { amountOf, projectSpend, spendColumns } from "../../graphing/projectSpend.js";
import { FilterBar } from "./FilterBar.js";
import { ProjectCards } from "./ProjectCards.js";
import { ProjectTest } from "./ProjectTest.js";
import { PricingBridgeView, type ViewOptions } from "./PricingBridge.js";
import { OpexSunburst } from "./OpexSunburst.js";
import { YearByChargeView } from "./YearByCharge.js";
import { CapitalPlanView } from "./CapitalPlan.js";
import { TimelineView } from "./Timeline.js";
import { AirportDrawingView, ModelRowsView, WaccBuildUpView } from "./MethodViews.js";
import { ExplainerView } from "./Explainer.js";
import type { TimelineStep } from "../../graphing/timeline.js";
import { ChangeTableView } from "./ChangeTables.js";
import { WhyMoved } from "./WhyMoved.js";
import { capexTargets, noEdits, WHAT_IF, whatIfData, whatIfRuns } from "../../graphing/capexWhatIf.js";
import { capexEffects, effectRuns, INTERACTION, rankedEffects, type EffectLevel } from "../../graphing/capexEffect.js";
import { capexEditLabel, type CapexEdit } from "../../contracts/run.js";
import { checksFor, checksSummary, settingFieldId, type CheckLink } from "../checks.js";
import { SCHEDULES, scheduleCsv, scheduleFor, type ScheduleId } from "../schedules.js";
import { inputChoices, pricingGroups, type PickGroup } from "../pricings.js";
import { inputVersionList, pricingList, type VersionList } from "../versionList.js";

type Results = Readonly<Record<string, Table>>;
type Option = echarts.EChartsOption;
/** A view's own marks; `height` is the chart's height in px as drawn (GRA-SIZE-001). */
export type Decorate = (option: Option, data: ChartData, height?: number, width?: number) => Option;

const fmt = (v: string | null) => (v === null ? "" : Number(v).toLocaleString("en-NZ", { maximumFractionDigits: 2 }));
const seriesList = (o: Option) => (Array.isArray(o.series) ? o.series : o.series ? [o.series] : []) as Record<string, unknown>[];

/**
 * Period boundaries (GRA-PRICE-002): a dotted vertical line at the first year of each pricing period, labelled with the
 * period's name, on the first series so it is drawn once.
 */
export function withPeriodMarks(starts: { period: string; at: string }[]): Decorate {
  return (option, data) => {
    // One line per year, close labels on a second row (GRA-PRICE-008).
    const marks = periodMarks(starts, data.categories);
    if (!marks.length) return option;
    const rows = marks.some((m) => m.row === 1) ? 2 : 1;
    const series = seriesList(option).map((s, i) =>
      i === 0
        ? {
            ...s,
            markLine: {
              silent: true,
              symbol: "none",
              lineStyle: { type: "dotted", color: INK.muted, width: 1 },
              label: { position: "end", color: INK.muted, formatter: (p: { name?: string }) => p.name ?? "" },
              data: marks.map((m) => ({ xAxis: m.at, name: m.label, ...(m.row ? { label: { distance: 5 + ROW_HEIGHT * m.row } } : {}) })),
            },
          }
        : s,
    );
    // Room above the plot for the period names, so they never sit on the subtitle (GRA-PRICE-002).
    const grid = option.grid as { top?: number } | undefined;
    return { ...option, series, grid: { ...grid, top: Math.max(grid?.top ?? 0, 80 + ROW_HEIGHT * (rows - 1)) } } as Option;
  };
}

/** Height of a second row of period names. */
const ROW_HEIGHT = 16;

/**
 * Data labels on the first year of each period, for the chosen (solid) series only. Where `callouts` has lines for that
 * year (the price change as the period starts, UI-BASE-002), the label is a boxed callout with them under the price.
 */
export function withPeriodLabels(starts: { period: string; at: string }[], money: (v: number) => string, callouts: { at: string; lines: string[] }[] = []): Decorate {
  const marks = withPeriodMarks(starts);
  return (option, data) => {
    const at = new Set(starts.map((s) => s.at));
    const said = new Map(callouts.map((c) => [c.at, c.lines]));
    const primary = data.versions?.primary;
    const marked = marks(option, data);
    const series = seriesList(marked).map((s, i) => {
      const own = data.series[i];
      if (!own || (own.version !== undefined && own.version !== primary)) return s;
      const values = s.data as (number | null)[];
      // A plain label sits clear of the other versions' lines (GRA-LABEL-002): above its point when this line is the
      // upper one there, below when another line runs above it; labels that would still overlap are hidden.
      const others = seriesList(marked).map((o, k) => (k < data.series.length && o.type !== "bar" && Array.isArray(o.data) ? (o.data as unknown[]) : null));
      const label = (v: number, year: string, j: number) => {
        const lines = said.get(year);
        if (!lines) return { show: true, position: labelSide(i, others.map((o, k) => (k === i ? v : typeof o?.[j] === "number" ? (o[j] as number) : null))), formatter: () => money(v), ...LABEL_STYLE };
        return {
          show: true, position: "top", distance: 8, align: "center", lineHeight: 15,
          backgroundColor: "#ffffff", borderColor: INK.muted, borderWidth: 1, borderRadius: 3, padding: [4, 6],
          formatter: () => [money(v), ...lines].join("\n"),
        };
      };
      return {
        ...s,
        labelLayout: { hideOverlap: true },
        data: values.map((v, j) => (v !== null && (at.has(data.categories[j]!) || said.has(data.categories[j]!)) ? { value: v, label: label(v, data.categories[j]!, j) } : v)),
      };
    });
    return { ...marked, series } as Option;
  };
}

export const dollars = (v: number) => `$${v.toFixed(2)}`;
/** Totals and requirement lines. */
const DARK = INK.offBlack;

/** Apply several decorations in order. */
const chain = (...steps: Decorate[]): Decorate => (option, data, height) => steps.reduce((o, d) => d(o, data, height), option);

/** Draw the named series as lines over the bars (not stacked), in one colour; `dashed` ones dashed and thinner. */
export function withLines(lines: { name: string; colour: string; dashed?: boolean; yAxisIndex?: number }[]): Decorate {
  return (option) => {
    const series = seriesList(option).map((s) => {
      const l = lines.find((x) => x.name === s.name);
      if (!l) return s;
      return {
        ...s,
        type: "line",
        stack: undefined,
        z: 5,
        ...(l.yAxisIndex !== undefined ? { yAxisIndex: l.yAxisIndex } : {}),
        itemStyle: { color: l.colour },
        lineStyle: { color: l.colour, width: l.dashed ? 1.5 : 2.5, type: l.dashed ? [8, 4] : "solid" },
        showSymbol: true,
        symbolSize: 6,
      };
    });
    return { ...option, series } as Option;
  };
}

function download(name: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** One view: title, its controls, the chart, and the numbers behind it. */
export function ViewCard(props: {
  title: string;
  note?: string;
  controls?: ReactNode;
  data: ChartData | null;
  error?: string | null;
  type: ChartSpec["type"];
  unit?: string | undefined;
  x?: string;
  decorate?: Decorate | undefined;
  fold?: boolean;
  onPick?: ((series: string) => void) | undefined;
  /** A height set by the chart's rows (horizontal bars); without it the height follows the width (GRA-SIZE-001). */
  rows?: number;
  /** Shown under the chart (e.g. a small table). */
  extra?: ReactNode;
  /** What the table button shows in place of the chart's own numbers. */
  table?: ReactNode;
  /** In place of the chart and its note where there is nothing to draw. */
  empty?: ReactNode;
}) {
  const [numbers, setNumbers] = useState(false);
  const { data } = props;
  // The Chart and Table buttons over the first chart show the numbers in its place (UI-NEXT-021).
  const as = useContext(ShowAsContext), offer = as?.offer, has = !!data;
  useEffect(() => { if (!offer || !has) return; offer(true); return () => offer(false); }, [offer, has]);
  return (
    <section className="panel view">
      {props.controls && <CardControls>{props.controls}</CardControls>}
      {props.error && <div className="issue error">{props.error}</div>}
      {!data && !props.error && (props.empty ?? <p className="hint">No results for this view yet.</p>)}
      {data && as?.table && (props.table ?? <Numbers data={data} />)}
      {data && !as?.table && (
        <Chart data={data} type={props.type} title={props.title} unit={props.unit} decorate={props.decorate} fold={props.fold ?? true} onPick={props.onPick} rows={props.rows} />
      )}
      {data && props.extra}
      {props.note && !props.empty && (data ? <About><Glossed text={props.note} /></About> : <p className="hint"><Glossed text={props.note} /></p>)}
      {data && (
        <div className="actions view-actions">
          <button onClick={() => download(`${props.title}.csv`, toCsv(data, props.x ?? "FY"))}>Export CSV</button>
          <button onClick={() => setNumbers(!numbers)}>{numbers ? "Hide numbers" : "Show numbers"}</button>
        </div>
      )}
      {numbers && data && (props.table ?? <Numbers data={data} />)}
    </section>
  );
}

export function Numbers({ data }: { data: ChartData }) {
  const figures = tableFigures(data.unit, data.series.flatMap((s) => s.values));
  return (
    <div className="table-wrap">
      <table className="numbers">
        {figures.short && <caption>Values in {figures.words}</caption>}
        <thead>
          <tr>
            <th>{data.seriesColumn ?? ""}</th>
            {data.versions && <th>Version</th>}
            {data.categories.map((c) => <th key={c}>{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {filledSeries(data.unit, data.series).map((s) => (
            <tr key={s.name}>
              <td>{s.group ?? s.name}</td>
              {data.versions && <td>{s.version}</td>}
              {s.values.map((v, i) => <td key={i} className="num">{v === null ? "" : figures.cell(v)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pick(props: { label: string; value: string; options: string[]; onChange: (v: string) => void; none?: string; groups?: PickGroup[] | null }) {
  const groups = props.groups?.map((g) => ({ ...g, options: g.options.filter((o) => props.options.includes(o)) })).filter((g) => g.options.length);
  return (
    <label>
      {props.label}
      <select value={props.value} onChange={(e) => props.onChange(e.target.value)}>
        {props.none !== undefined && <option value="">{props.none}</option>}
        {groups
          ? groups.map((g) => <optgroup key={g.label} label={g.label}>{g.options.map((o) => <option key={o} value={o}>{o}</option>)}</optgroup>)
          : props.options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  );
}

/** Aggregate safely: a view with a missing node or column shows a message instead of breaking the page. */
function useAggregate(table: Table | undefined, spec: ChartSpec): { data: ChartData | null; error: string | null } {
  return useMemo(() => {
    if (!table) return { data: null, error: null };
    try {
      return { data: aggregate(table, spec), error: null };
    } catch (e) {
      return { data: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [table, spec]);
}

const unitOf = (table: Table | undefined, measure: string) => table?.columns.find((c) => c.name === measure)?.unit;

// ---------------------------------------------------------------- Prices

/** C01: price per unit over time, one line per charge, period starts marked. */
function PricePath({ results, pick }: { results: Results; pick: VersionPick }) {
  const table = results.prices;
  const bases = table ? distinctValues(table, "Basis") : [];
  const [basis, setBasis] = useState("Passengers");
  const chosen = bases.includes(basis) ? basis : (bases[0] ?? basis);
  const spec = useMemo(() => pricePathSpec(pick, chosen), [pick, chosen]);
  const { data, error } = useAggregate(table, spec);
  // Only the periods of the charges drawn: the chosen versions on this basis (GRA-PRICE-008).
  const decorate = useMemo(() => {
    if (!table) return undefined;
    const versions = versionFilter(pick);
    return withPeriodMarks(periodStarts({ ...table, rows: table.rows.filter((r) => versions.includes(String(r.Version)) && r.Basis === chosen) }));
  }, [table, pick, chosen]);
  return (
    <ViewCard
      title="Price per unit"
      controls={<Pick label="Charged per" value={chosen} options={bases} onChange={setBasis} />}
      data={data}
      error={error}
      type="line"
      unit={`$ per ${chosen === "Passengers" ? "passenger" : chosen === "MCTOW" ? "tonne MCTOW" : chosen === "Movements" ? "movement" : chosen}`}
      decorate={decorate}
      note="Dotted lines mark the first year of each pricing period. One basis at a time, so units never mix."
    />
  );
}

/** C02: average price per passenger, from the average_price node. */
function AveragePrice({ results, pick }: { results: Results; pick: VersionPick }) {
  const table = results.average_price;
  const spec = useMemo(() => averagePriceSpec(pick), [pick]);
  const { data, error } = useAggregate(table, spec);
  const steps = results.period_steps;
  const decorate = useMemo(() => (table ? withPeriodLabels(periodStarts(table), dollars, periodCallouts(steps, pick.version)) : undefined), [table, steps, pick.version]);
  return (
    <ViewCard
      title="Average price per passenger"
      data={data}
      error={error}
      type="line"
      unit="$ per passenger · passenger charges weighted by their passengers"
      decorate={decorate}
      note="Revenue of all passenger charges over their passengers, by year. Boxes show how prices move as each pricing period starts: the average, and the charge that moves most."
    />
  );
}

/**
 * Price per passenger by category across runs (GRA-CAT-001 to 003): one small panel per passenger category, a line per
 * version, the chosen version solid with its price labelled at the start of each pricing period, then a table of each
 * category's price in the first year of each of the chosen version's periods.
 */
/** A total label over each stacked bar (GRA-CAT-005): an invisible last series carrying the sum. */
function withStackTotals(option: Option, data: ChartData): Option {
  const series = Array.isArray(option.series) ? option.series : [];
  const totals = data.categories.map((_, i) => data.series.reduce((t, s) => t + (s.values[i] === null || s.values[i] === undefined ? 0 : Number(s.values[i])), 0));
  const stack = (series[0] as { stack?: string } | undefined)?.stack ?? "total";
  const top = { name: "Total", type: "bar", stack, data: totals.map(() => 0), itemStyle: { color: "transparent" }, tooltip: { show: false }, label: { show: true, position: "top", ...LABEL_STYLE, fontWeight: "bold", formatter: (p: { dataIndex: number }) => dollars(totals[p.dataIndex]!) } };
  return { ...option, series: [...series, top] as NonNullable<Option["series"]> };
}

/** GRA-CAT-005: the grouped summary of charges: each category's charges under their group, a subtotal per group and the total. */
function CategoryStackTable({ stack, version, year }: { stack: NonNullable<ReturnType<typeof categoryStack>>; version: string; year: string }) {
  const money = (v: string) => `$${Number(v).toFixed(2)}`;
  return (
    <div className="table-wrap">
      <table className="numbers">
        <caption>Summary of charges per passenger, {version}, {year}</caption>
        <thead><tr><th>Category</th>{stack.grouped && <th>Group</th>}<th>Charge</th><th>Price</th></tr></thead>
        <tbody>
          {stack.categories.flatMap((c) => [
            ...c.parts.flatMap((p, k) => [
              ...p.charges.map((ch, i) => (
                <tr key={`${c.category}|${p.name}|${ch.charge}`}>
                  <th scope="row">{i === 0 && k === 0 ? c.category : ""}</th>
                  {stack.grouped && <td>{i === 0 ? p.name : ""}</td>}
                  <td>{ch.charge}</td>
                  <td className="num">{money(ch.price)}</td>
                </tr>
              )),
              ...(stack.grouped && p.charges.length > 1 ? [<tr key={`${c.category}|${p.name}|sub`} className="subtotal"><th scope="row" /><td colSpan={2}>{p.name} subtotal</td><td className="num">{money(p.price)}</td></tr>] : []),
            ]),
            <tr key={`${c.category}|total`} className="total"><th scope="row" /><td colSpan={stack.grouped ? 2 : 1}><b>{c.category} total</b></td><td className="num"><b>{money(c.total)}</b></td></tr>,
          ])}
        </tbody>
      </table>
    </div>
  );
}

function CategoryPrices({ results, pick, options, onOptions }: { results: Results; pick: VersionPick; options?: ViewOptions | undefined; onOptions?: ((o: ViewOptions) => void) | undefined }) {
  const [runs, setRuns] = useState<"compared" | "all">("compared");
  const all = useMemo(() => (results.prices ? distinctValues(results.prices, "Version") : []), [results.prices]);
  const versions = useMemo(() => (runs === "all" ? [pick.version, ...all.filter((v) => v !== pick.version)] : versionFilter(pick)), [runs, all, pick]);
  const data = useMemo(() => categoryPriceData(results.prices, results.published_charges, versions), [results.prices, results.published_charges, versions]);
  const table = useMemo(() => categoryFirstYears(results.prices, results.published_charges, versions), [results.prices, results.published_charges, versions]);
  const starts = useMemo(() => periodFirstYears(results.prices, pick.version), [results.prices, pick.version]);
  const decorate = useMemo(() => withPeriodLabels(starts, dollars), [starts]);
  // GRA-CAT-004, UI-CAT-002: bars for one pricing period's first year, each bar labelled.
  // The choice of shape and period is kept with a view made from this step (UI-CAT-003).
  const [own, setOwn] = useState<ViewOptions>({});
  const opts = options ?? own;
  const setOpts = (o: ViewOptions) => (onOptions ? onOptions({ ...opts, ...o }) : setOwn({ ...opts, ...o }));
  // The page opens on one graph of every category (UI-NEXT-012); a graph each is one of its choices.
  const shape = opts.categoryShow === "bars" || opts.categoryShow === "stack" ? opts.categoryShow : opts.categoryShow !== "lines" ? "one" : "lines";
  const period = typeof opts.categoryPeriod === "string" ? opts.categoryPeriod : "";
  const setPeriod = (v: string) => setOpts({ categoryPeriod: v });
  const shownPeriod = starts.some((s) => s.period === period) ? period : (starts[0]?.period ?? "");
  // GRA-CAT-006: with a compared pricing, it can be a dashed line over the chosen pricing's bars (the default).
  const baseline = pick.baseline && pick.baseline !== pick.version && runs === "compared" ? pick.baseline : null;
  const asLine = !!baseline && opts.categoryCompared !== "bars";
  const bars = useMemo(() => (shape === "bars" ? categoryBars(results.prices, results.published_charges, asLine ? [pick.version] : versions, shownPeriod) : null), [shape, results.prices, results.published_charges, versions, shownPeriod, asLine, pick.version]);
  const comparedBars = useMemo(() => (shape === "bars" && asLine && baseline ? categoryBars(results.prices, results.published_charges, [baseline], shownPeriod) : null), [shape, asLine, baseline, results.prices, results.published_charges, shownPeriod]);
  const barLabels = useMemo<Decorate>(() => (o, d) => {
    const labelled = withValueLabels(o, d, "all", dollars);
    return comparedBars && baseline ? withComparedLine(labelled, d.categories, comparedBars, baseline) : labelled;
  }, [comparedBars, baseline]);
  // GRA-CAT-005: the chosen version's price per category in that year as a stack of its charges or groups.
  const stackYear = starts.find((s) => s.period === shownPeriod)?.at ?? "";
  const stack = useMemo(() => (shape === "stack" && stackYear ? categoryStack(results.prices, results.published_charges, results.charge_groups, pick.version, stackYear) : null), [shape, stackYear, results.prices, results.published_charges, results.charge_groups, pick.version]);
  const stackData = useMemo(() => (stack ? categoryStackChart(stack) : null), [stack]);
  const stackLabels = useMemo<Decorate>(() => (o, d) => withStackTotals(withValueLabels(o, d, "all", dollars), d), []);
  const SHAPES = [["one", "All prices"], ["lines", "A graph each"], ["bars", "Bars"], ["stack", "What each adds"]] as const;
  const controls = (
    <>
      <div className="segmented" role="group" aria-label="Show">{SHAPES.map(([v, name]) => <button key={v} className={v === shape ? "on" : undefined} aria-pressed={v === shape} onClick={() => setOpts({ categoryShow: v })}>{name}</button>)}</div>
      {(shape === "lines" || shape === "bars") && <Pick label="Runs" value={runs === "all" ? "Every version" : "Chosen and compared-with"} options={["Chosen and compared-with", "Every version"]} onChange={(v) => setRuns(v === "Every version" ? "all" : "compared")} />}
      {(shape === "bars" || shape === "stack") && starts.length > 0 && <Pick label="Pricing period" value={shownPeriod} options={starts.map((s) => s.period)} onChange={setPeriod} />}
      {shape === "bars" && baseline && <Pick label={baseline} value={asLine ? "A line over the bars" : "Bars beside"} options={["A line over the bars", "Bars beside"]} onChange={(v) => setOpts({ categoryCompared: v === "Bars beside" ? "bars" : "line" })} />}
    </>
  );
  if (!data) return <ViewCard title="Price per passenger by category" controls={controls} data={null} type="line" note="Needs a charge on a passenger basis." />;
  const money = (v: string | null) => (v === null ? "–" : `$${Number(v).toFixed(2)}`);
  return (
    <section className="panel view">
      <CardControls>{controls}</CardControls>
      {shape === "one" ? <PricesNow results={results} pick={pick} /> : shape === "stack" ? (
        <>
          <ViewCard title={`Price per passenger by category, ${pick.version}, ${stackYear}`} data={stackData} type="stacked" unit="$ per passenger" decorate={stackLabels} {...(stackData ? {} : { note: "The chosen version has no passenger charges that year." })} />
          {stack && <CategoryStackTable stack={stack} version={pick.version} year={stackYear} />}
        </>
      ) : shape === "bars" ? (
        <ViewCard title={`Price per passenger by category, ${shownPeriod} (${starts.find((s) => s.period === shownPeriod)?.at ?? ""})`} data={bars} type="bar" unit="$ per passenger" decorate={barLabels} {...(bars ? {} : { note: "The chosen version has no pricing periods." })} />
      ) : (
        <div className="small-charts">
          {data.panels.map((p) => (
            <ViewCard key={p.category} title={p.category} data={p.data} type="line" unit="$ per passenger" decorate={decorate} />
          ))}
        </div>
      )}
      {shape !== "one" && <About>
        <Glossed text={shape === "stack" ? (stack?.grouped ? "Each category's price as the sum of its charges, stacked by the charges' Group, with the total on top." : "Each category's price as the sum of its charges, with the total on top. Give charges a Group in the charges file to stack by group.") : shape === "bars" ? (asLine ? `Each category's price in the first year of the pricing period, ${pick.version} as labelled bars and ${baseline} as the dashed line.` : "Each category's price in the first year of the pricing period, one bar per version, each labelled.") : data.source === "published"
          ? "Each published charge on a passenger basis: the charges it adds (for example airfield and terminal) summed, by year. Solid: the chosen version, labelled at the start of each pricing period; dashed: the other versions."
          : "Each passenger charge by year (no published charges add charges together). Solid: the chosen version, labelled at the start of each pricing period; dashed: the other versions."} />
      </About>}
      {runs === "compared" && shape !== "stack" && table && table.periods.length > 0 ? <PriceTable table={table} pick={pick} /> : shape !== "stack" && table && table.periods.length > 0 && (
        <div className="table-wrap">
          <table className="numbers">
            <caption>Price per passenger in the first year of each pricing period of {pick.version}</caption>
            <thead><tr><th>Category</th><th>Version</th>{table.periods.map((p) => <th key={p.period}>{p.period} ({p.at})</th>)}</tr></thead>
            <tbody>
              {table.lines.map((l) => (
                <tr key={`${l.category}|${l.version}`}>
                  <th scope="row">{l.category}</th>
                  <td>{l.version}</td>
                  {l.values.map((v, i) => <td key={table.periods[i]!.period} className="num">{money(v)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Price bridge and capex against passengers (C05, C06)

/** Ask the engine worker for mixed runs (ENG-019) and keep the newest answer; null while none is asked for. */
export function useMixRuns(runMixes: RunMixes | undefined, channel: string, mixes: RunMix[] | null, nodes: string[]) {
  const [state, setState] = useState<{ key: string; runs: MixedRun[] | null; error: string | null }>({ key: "", runs: null, error: null });
  const key = mixes ? JSON.stringify(mixes) : "";
  useEffect(() => {
    if (!runMixes || !mixes) return;
    let live = true;
    setState({ key, runs: null, error: null });
    void runMixes(channel, mixes, nodes).then((m) => {
      if (!live || m.cancelled) return;
      setState({ key, runs: m.error ? null : m.runs, error: m.error ?? null });
    });
    return () => {
      live = false;
    };
  }, [runMixes, channel, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = state.key === key;
  return { runs: current ? state.runs : null, error: current ? state.error : null, busy: !!mixes && !!runMixes && (!current || (!state.runs && !state.error)) };
}

export const signedDollars = (v: number) => `${v > 0 ? "+" : v < 0 ? "-" : ""}$${Math.abs(v).toFixed(Math.abs(v) < 0.01 && v !== 0 ? 4 : 2)}`;

/** One bar of a waterfall: a total from zero, or a step from the level before it. */
interface FallBar { name: string; total: number | null; step: number | null }

/** Text sizes of a waterfall drawn across (px): the names down the side (as a phone draws them), the amounts past the bars. */
const ACROSS = { name: 13, line: 15, amount: 12 };

/**
 * How a waterfall is drawn across (GRA-WATERFALL-002): how wide its names may be, and its bars, the smallest steps
 * added into "Other (n)" just before the last total where there are more bars than rows `height` px has room for.
 */
export function fallAcross(bars: readonly FallBar[], width: number, height: number): { bars: FallBar[]; names: number } {
  const wide = (t: string) => wordsWidth(t, ACROSS.name);
  const names = Math.ceil(Math.min(Math.max(...bars.map((b) => wide(b.name))) + 4, width * 0.4));
  const lines = bars.map((b) => rowsOf(b.name.split(" ").map(wide), names, wide(" ")));
  // A row is as tall as two names one above the other need, so a long name among short ones costs half a line.
  const beside = Math.max(1, ...lines.slice(1).map((n, i) => (n + lines[i]!) / 2));
  const room = Math.max(4, Math.floor(height / (beside * ACROSS.line + 2)));
  const steps = bars.filter((b) => b.step !== null);
  const few = room - (bars.length - steps.length) - 1;
  if (bars.length <= room || few < 1) return { bars: [...bars], names };
  const small = new Set([...steps].sort((a, b) => Math.abs(b.step!) - Math.abs(a.step!)).slice(few));
  const kept = bars.filter((b) => !small.has(b));
  const last = kept.length - (kept[kept.length - 1]?.total != null ? 1 : 0);
  const other: FallBar = { name: `Other (${small.size})`, total: null, step: [...small].reduce((t, b) => t + b.step!, 0) };
  return { bars: [...kept.slice(0, last), other, ...kept.slice(last)], names };
}

/**
 * A waterfall drawing with its own label formats (GRA-WATERFALL-001). The first and last bars (series "Price") are
 * totals from zero in a dark colour; each step floats on an invisible base from the level before it to the level
 * after it, rises and falls in their own colours, with signed labels and no legend. Where the amounts side by side
 * would run into each other it is drawn across, one row per step (GRA-WATERFALL-002).
 */
export const waterfallDecorate = (total: (v: number) => string, step: (v: number) => string): Decorate => (option, data, height = 0, width = 0) => {
  const valueOf = (name: string, i: number) => {
    const v = data.series.find((s) => s.name === name)?.values[i];
    return v === null || v === undefined ? null : Number(v);
  };
  const all: FallBar[] = data.categories.map((name, i) => {
    const t = valueOf(BRIDGE_TOTAL, i);
    return { name, total: t, step: t !== null ? null : valueOf(BRIDGE_RISE, i) ?? valueOf(BRIDGE_FALL, i) };
  });
  const amount = (b: FallBar | undefined) => (!b ? "" : b.total !== null ? total(b.total) : b.step !== null ? step(b.step) : "");
  const amounts = all.map((b) => wordsWidth(amount(b), ACROSS.amount));
  const each = (width - 56) / Math.max(1, all.length);
  const clash = amounts.some((w, i) => i > 0 && (w + amounts[i - 1]!) / 2 + 4 > each);
  // On a phone the names under the bars need room too (GRA-PHONE-004).
  const word = Math.max(0, ...all.flatMap((b) => b.name.split(" ").map((w) => wordsWidth(w, ACROSS.name))));
  const across = width > 0 && (clash || (isPhone(width) && each - 4 < Math.max(44, word)));
  const fitted = across ? fallAcross(all, width, height - 92) : null;
  const bars = fitted?.bars ?? all;
  let level = 0;
  const base: (number | null)[] = [];
  const heights = new Map<string, (number | null)[]>([[BRIDGE_TOTAL, []], [BRIDGE_RISE, []], [BRIDGE_FALL, []]]);
  bars.forEach((b, i) => {
    for (const h of heights.values()) h.push(null);
    if (b.total !== null) {
      level = b.total;
      base.push(0);
      heights.get(BRIDGE_TOTAL)![i] = b.total;
    } else if (b.step !== null) {
      base.push(Math.min(level, level + b.step));
      heights.get(b.step < 0 ? BRIDGE_FALL : BRIDGE_RISE)![i] = Math.abs(b.step);
      level += b.step;
    } else base.push(null);
  });
  const colours: Record<string, string> = { [BRIDGE_TOTAL]: SERIES.navy, [BRIDGE_RISE]: SERIES.teal, [BRIDGE_FALL]: SERIES.ochre };
  const series = [
    { name: "base", type: "bar", stack: "bridge", data: base, silent: true, itemStyle: { color: "transparent" }, tooltip: { show: false } },
    ...seriesList(option)
      .filter((s) => heights.has(String(s.name)))
      .map((s) => {
        const name = String(s.name);
        return {
          ...s,
          type: "bar",
          stack: "bridge",
          barMaxWidth: 64,
          // A small step is still a bar to see, never a hairline (GRA-WATERFALL-003).
          ...(name === BRIDGE_TOTAL ? {} : { barMinHeight: 3 }),
          data: heights.get(name),
          itemStyle: { ...(s.itemStyle as object), color: colours[name], borderRadius: 0 },
          label: {
            show: true,
            // A bridge's few values stay on a phone (GRA-PHONE-003).
            onPhone: true,
            position: across ? "right" : "top",
            color: DARK,
            formatter: (p: { dataIndex: number }) => (heights.get(name)![p.dataIndex] == null ? "" : amount(bars[p.dataIndex])),
          },
        };
      }),
  ];
  const drawn = {
    ...option,
    series,
    legend: { show: false },
    tooltip: {
      trigger: "item",
      formatter: (p: { seriesName?: string; dataIndex: number; name?: string }) => {
        const text = heights.get(String(p.seriesName))?.[p.dataIndex] == null ? "" : amount(bars[p.dataIndex]);
        return text && `${escapeHtml(p.name ?? "")}: ${text}`;
      },
    },
    dataZoom: [],
  };
  if (!fitted) return {
    ...drawn,
    xAxis: { ...(option.xAxis as object), axisLabel: { interval: 0, width: 110, overflow: "break" } },
    yAxis: { ...(option.yAxis as object), scale: true },
  } as Option;
  const cat = option.xAxis as Record<string, unknown>;
  const val = option.yAxis as Record<string, unknown>;
  return {
    ...drawn,
    // Every bar has its amount, so the numbers along the foot, and their lines, give their room to the rows.
    xAxis: { ...val, scale: true, splitLine: { show: false }, axisLabel: { ...(val.axisLabel as object), show: false } },
    yAxis: { ...cat, data: bars.map((b) => b.name), inverse: true, axisLabel: { ...(cat.axisLabel as object), interval: 0, width: fitted.names, overflow: "break", lineHeight: ACROSS.line } },
    // Room for the longest amount past the longest bar.
    grid: { ...(option.grid as object), left: 8, right: Math.ceil(Math.max(...bars.map((b) => wordsWidth(amount(b), ACROSS.amount)))) + 12 },
  } as Option;
};

interface MixViewProps {
  results: Results;
  pick: VersionPick;
  runMixes?: RunMixes | undefined;
  versioned: string[];
}

const effectText = (v: string | null) => (v === null ? "–" : signedDollars(Number(v)));

/** C06: the average price per passenger with capex and traffic each from the chosen version or the baseline. */
function CapexPax({ results, pick, runMixes }: MixViewProps) {
  const b = pick.baseline;
  const runs = useMemo(() => (b ? capexPaxRuns(pick.version, b) : null), [b, pick.version]);
  const mixes = useMemo(() => (runs ? runs.map((r) => r.mix) : null), [runs]);
  const asked = useMixRuns(runMixes, "capex-pax", mixes, ["average_price"]);
  const built = useMemo(() => {
    try {
      return { data: runs && asked.runs ? capexPaxData(runs, asked.runs.map((r) => r.results)) : null, error: null };
    } catch (e) {
      return { data: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [runs, asked.runs]);
  const decorate = useMemo<Decorate>(() => (option) => {
    const styles = runs ? runs.map((r) => ({ name: r.name, colour: r.cell.startsWith("this capex") ? SERIES_COLOURS[0]! : OTHER_COLOUR, dashed: r.cell.endsWith("baseline traffic") })) : [];
    const series = seriesList(option).map((s) => {
      const st = styles.find((x) => x.name === s.name);
      return st ? { ...s, itemStyle: { color: st.colour }, lineStyle: { color: st.colour, width: 2, type: st.dashed ? [8, 4] : "solid" } } : s;
    });
    return { ...option, series, yAxis: { ...(option.yAxis as object), scale: true } } as Option;
  }, [runs]);
  const starts = results.average_price ? periodStarts(results.average_price).map((p) => p.at) : [];
  const effects = built.data?.effects;
  const shownYears = effects ? (effects.categories.filter((c) => starts.includes(c)).length ? effects.categories.filter((c) => starts.includes(c)) : effects.categories) : [];
  const extra = effects ? (
    <div className="table-wrap">
      <table className="numbers">
        <thead>
          <tr><th>$ per passenger</th>{shownYears.map((y) => <th key={y}>{y}</th>)}</tr>
        </thead>
        <tbody>
          {effects.series.map((s) => (
            <tr key={s.name}>
              <td>{s.name}</td>
              {shownYears.map((y) => <td key={y} className="num">{effectText(s.values[effects.categories.indexOf(y)] ?? null)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : null;
  const hint = !runMixes ? "Mixed runs are not available here." : !b ? "Choose a baseline at the top to split the change into a capex effect and a passenger effect." : asked.busy ? "Running the model four times…" : "";
  return (
    <ViewCard
      title="Capex against passengers"
      data={built.data?.lines ?? null}
      error={built.error ?? asked.error}
      type="line"
      unit={b ? `$ per passenger · grey: ${b} capex · dashed: ${b} traffic` : undefined}
      decorate={decorate}
      fold={false}
      extra={extra}
      note={built.data ? `${PASSENGER_EFFECT}: (${pick.version} capex, ${pick.version} traffic) less (${pick.version} capex, ${b} traffic). ${CAPEX_EFFECT}: (${pick.version} capex, ${pick.version} traffic) less (${b} capex, ${pick.version} traffic). The table shows the first year of each pricing period.` : hint}
    />
  );
}

// ---------------------------------------------------------------- Capex what-if (C31)

/** Keep a what-if as a new version: returns an error message, or null when saved. */
export type SaveWhatIf = (base: string, edits: CapexEdit[], name: string) => string | null;

const WHATIF_NODES = ["average_price"];

/**
 * C31: pick a group or project, move it whole years, scale it or remove it; the edits make a temporary scenario run in
 * the background (never saved unless the user saves it as a version), with the price per passenger against the version.
 */
function CapexWhatIf({ results, pick, runMixes, onSaveWhatIf }: MixViewProps & { onSaveWhatIf?: SaveWhatIf | undefined }) {
  const targets = useMemo(() => capexTargets(results["input:capex"], pick.version), [results, pick.version]);
  const options = [...targets.groups.map((g) => `Group: ${g}`), ...targets.projects.map((p) => `Project: ${p}`)];
  const [target, setTarget] = useState("");
  const chosen = options.includes(target) ? target : (options[0] ?? "");
  const [shift, setShift] = useState("0");
  const [scale, setScale] = useState("100");
  const [remove, setRemove] = useState(false);
  // Edits belong to the version they were made on; changing version starts afresh.
  const [held, setHeld] = useState<{ version: string; edits: CapexEdit[] }>({ version: pick.version, edits: [] });
  const edits = held.version === pick.version ? held.edits : [];
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const add = () => {
    if (!chosen) return;
    const [kind, ...rest] = chosen.split(": ");
    const years = Math.trunc(Number(shift) || 0);
    const pct = scale.trim() === "" ? "100" : scale.trim();
    if (!/^\d+(\.\d+)?$/.test(pct)) return setMessage(`Scale "${scale}" is not a percentage`);
    const factor = new DecimalBase(pct).dividedBy(100).toString();
    const edit: CapexEdit = { column: kind === "Group" ? "Group" : "Project", name: rest.join(": "), ...(remove ? { remove: true } : { ...(years ? { shiftYears: years } : {}), ...(factor !== "1" ? { scale: factor } : {}) }) };
    setMessage(null);
    setHeld({ version: pick.version, edits: [...edits, edit] });
  };
  const drop = (i: number) => setHeld({ version: pick.version, edits: edits.filter((_, j) => j !== i) });
  const live = !noEdits(edits);
  const runs = useMemo(() => (live ? whatIfRuns(pick.version, edits) : null), [live, pick.version, edits]);
  const asked = useMixRuns(runMixes, "capex-what-if", runs, WHATIF_NODES);
  const { data, error } = useMemo(() => {
    try {
      return { data: asked.runs ? whatIfData(pick.version, asked.runs.map((r) => r.results)) : null, error: null };
    } catch (e) {
      return { data: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [asked.runs, pick.version]);
  const starts = results.average_price ? periodStarts({ ...results.average_price, rows: results.average_price.rows.filter((r) => r.Version === pick.version) }).map((p) => p.at) : [];
  const shown = data ? (data.change.filter((c) => starts.includes(c.fy)).length ? data.change.filter((c) => starts.includes(c.fy)) : data.change) : [];
  const decorate = useMemo<Decorate>(() => (option) => {
    const series = seriesList(option).map((s) => (s.name === WHAT_IF ? { ...s, itemStyle: { color: SERIES.teal }, lineStyle: { color: SERIES.teal, width: 2 } } : { ...s, itemStyle: { color: OTHER_COLOUR }, lineStyle: { color: OTHER_COLOUR, width: 2, type: [8, 4] } }));
    return { ...option, series, yAxis: { ...(option.yAxis as object), scale: true } } as Option;
  }, []);
  const save = () => {
    if (!onSaveWhatIf) return;
    const wanted = name.trim() || `${pick.version} what-if`;
    const err = onSaveWhatIf(pick.version, edits, wanted);
    if (err) setMessage(err);
    else {
      setMessage(`Saved as version "${wanted}".`);
      setHeld({ version: pick.version, edits: [] });
      setName("");
    }
  };
  const extra = (
    <>
      {data && (
        <div className="table-wrap">
          <table className="numbers">
            <thead><tr><th>$ per passenger</th>{shown.map((c) => <th key={c.fy}>{c.fy}</th>)}</tr></thead>
            <tbody><tr><td>What-if less {pick.version}</td>{shown.map((c) => <td key={c.fy} className="num">{effectText(c.value)}</td>)}</tr></tbody>
          </table>
        </div>
      )}
      {edits.length > 0 && (
        <ul className="what-if-edits" aria-label="What-if changes">
          {edits.map((e, i) => <li key={i}>{e.column} {capexEditLabel(e)} <button className="link" aria-label={`Undo ${capexEditLabel(e)}`} onClick={() => drop(i)}>✕</button></li>)}
        </ul>
      )}
      {edits.length > 0 && (
        <div className="row">
          {onSaveWhatIf && (
            <>
              <label>New version <input value={name} placeholder={`${pick.version} what-if`} onChange={(e) => setName(e.target.value)} /></label>
              <button onClick={save} disabled={!live}>Save as version</button>
            </>
          )}
          <button onClick={() => { setHeld({ version: pick.version, edits: [] }); setMessage(null); }}>Discard</button>
        </div>
      )}
      {message && <p className="hint">{message}</p>}
    </>
  );
  const hint = !runMixes ? "Mixed runs are not available here." : !options.length ? `${pick.version} has no capex projects.` : !live ? "Pick a group or project, move it, scale it or remove it, and press Add." : asked.busy ? "Running the model twice in the background…" : "";
  return (
    <ViewCard
      title="Capex what-if"
      controls={
        <>
          <Pick label="Group or project" value={chosen} options={options} onChange={setTarget} />
          <label>Move years <input type="number" step={1} value={shift} disabled={remove} onChange={(e) => setShift(e.target.value)} style={{ width: "4em" }} /></label>
          <label>Scale % <input type="number" min={0} value={scale} disabled={remove} onChange={(e) => setScale(e.target.value)} style={{ width: "5em" }} /></label>
          <label><input type="checkbox" checked={remove} onChange={(e) => setRemove(e.target.checked)} /> Remove</label>
          <button onClick={add} disabled={!chosen}>Add</button>
        </>
      }
      data={live ? (data?.lines ?? null) : null}
      error={live ? (error ?? asked.error) : null}
      type="line"
      unit={data ? `$ per passenger · ${pick.version} dashed grey, the what-if in teal` : undefined}
      decorate={decorate}
      fold={false}
      extra={extra}
      note={data ? `The what-if re-prices ${pick.version} with only these capex changes. It is not saved unless you save it as a version. Capex paid for by landing charges moves landing prices, not the price per passenger.` : hint}
    />
  );
}

// ---------------------------------------------------------------- Price effect per capex project (C32)

/**
 * C32 drawing: ranked horizontal bars, largest effect on top, rises in teal, falls in ochre, the interaction bar grey,
 * signed $ labels.
 */
export const rankedEffectDecorate: Decorate = (option, data) => {
  const values = [...(data.series[0]?.values ?? [])].reverse();
  const names = [...data.categories].reverse();
  return {
    ...option,
    series: [{
      name: data.series[0]?.name ?? "",
      type: "bar",
      barMaxWidth: 28,
      data: values.map((v, i) => ({ value: v === null ? null : Number(v), itemStyle: { color: names[i] === INTERACTION ? OTHER_COLOUR : Number(v) < 0 ? SERIES.ochre : SERIES.teal } })),
      label: { show: true, position: "right", color: DARK, formatter: (p: { value: number | null }) => (p.value === null ? "" : signedDollars(p.value)) },
    }],
    legend: { show: false },
    tooltip: { trigger: "item", formatter: (p: { name?: string; value?: number }) => `${escapeHtml(p.name ?? "")}: ${signedDollars(Number(p.value ?? 0))} per passenger` },
    xAxis: { type: "value", axisLabel: { formatter: (v: number) => signedDollars(v) }, splitLine: { lineStyle: { color: BACKGROUND_GREYS[1] } } },
    yAxis: { type: "category", data: names, axisLabel: { interval: 0, width: 220, overflow: "break" } },
    grid: { ...((option as { grid?: object }).grid ?? {}), containLabel: true },
    dataZoom: [],
  } as Option;
};

const EFFECT_NODES = ["average_price"];

/** C32: the price per passenger each capex group or project adds, ranked, from background runs without each one. */
function CapexEffect({ results, pick, runMixes }: MixViewProps) {
  const [level, setLevel] = useState<EffectLevel>("Group");
  const targets = useMemo(() => capexTargets(results["input:capex"], pick.version), [results, pick.version]);
  const names = level === "Group" ? targets.groups : targets.projects;
  const own = results.average_price ? { ...results.average_price, rows: results.average_price.rows.filter((r) => r.Version === pick.version) } : null;
  const years = own ? distinctValues(own, "FY") : [];
  const starts = own ? periodStarts(own).map((p) => p.at).filter((s) => years.includes(s)) : [];
  const [year, setYear] = useState("");
  const fy = years.includes(year) ? year : (starts[0] ?? years[0] ?? "");
  const [stopped, setStopped] = useState<string | null>(null);
  const key = `${pick.version}|${level}`;
  const off = stopped === key;
  const mixes = useMemo(() => (off || !names.length ? null : effectRuns(pick.version, level, names)), [off, pick.version, level, names]);
  const asked = useMixRuns(runMixes, "capex-effect", mixes, EFFECT_NODES);
  const built = useMemo(() => {
    try {
      const e = asked.runs ? capexEffects(pick.version, names, asked.runs.map((r) => r.results)) : null;
      return { e, data: e && fy ? rankedEffects(e, fy) : null, error: null };
    } catch (err) {
      return { e: null, data: null, error: err instanceof Error ? err.message : String(err) };
    }
  }, [asked.runs, pick.version, names, fy]);
  const stop = () => {
    setStopped(key);
    if (runMixes) void runMixes("capex-effect", [], []);
  };
  const cols = starts.length ? starts : years;
  const e = built.e;
  const order = built.data ? built.data.categories.filter((c) => c !== INTERACTION) : [];
  const at = (values: string[], fyCol: string) => (e ? (values[e.years.indexOf(fyCol)] ?? null) : null);
  const extra = e && (
    <div className="table-wrap">
      <table className="numbers">
        <thead><tr><th>$ per passenger, from</th>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>
          {order.map((n) => {
            const it = e.items.find((x) => x.name === n)!;
            return <tr key={n}><td>{n}</td>{cols.map((c) => <td key={c} className="num">{effectText(at(it.values, c))}</td>)}</tr>;
          })}
          <tr><td>{INTERACTION}</td>{cols.map((c) => <td key={c} className="num">{effectText(at(e.interaction, c))}</td>)}</tr>
          <tr><th>Whole plan</th>{cols.map((c) => <th key={c} className="num">{effectText(at(e.total, c))}</th>)}</tr>
        </tbody>
      </table>
    </div>
  );
  const runsText = `${names.length + 2} runs`;
  const hint = !runMixes ? "Mixed runs are not available here." : !names.length ? `${pick.version} has no capex projects.` : off ? "Stopped. Press Run to calculate the price effects." : asked.busy ? `Running the model ${runsText} in the background…` : "";
  return (
    <ViewCard
      title="Price effect of each capex project"
      controls={
        <>
          <Pick label="Level" value={level} options={["Group", "Project"]} onChange={(v) => setLevel(v as EffectLevel)} />
          <Pick label="Year" value={fy} options={years} onChange={setYear} />
          {runMixes && names.length > 0 && (off ? <button onClick={() => setStopped(null)}>Run</button> : asked.busy ? <button onClick={stop}>Stop</button> : null)}
        </>
      }
      data={built.data}
      error={built.error ?? asked.error}
      type="bar"
      unit={built.data ? `$ per passenger added in ${fy} · ${pick.version}` : undefined}
      decorate={rankedEffectDecorate}
      fold={false}
      x={level}
      rows={Math.max(300, 28 * (built.data?.categories.length ?? 0) + 80)}
      extra={extra}
      note={built.data ? `Each bar is ${pick.version}'s price per passenger less the same version with that ${level.toLowerCase()}'s capex removed. Interaction is what the bars do not add up to against removing the whole plan at once. Nothing is saved. Capex paid for by landing charges moves landing prices, not the price per passenger.` : hint}
    />
  );
}

// ---------------------------------------------------------------- Prices with and without the capital plan (C33)

// ---------------------------------------------------------------- Required revenue

/** Run a pure view builder safely: a missing node or column shows a message instead of breaking the page. */
function useBuilt(build: () => ChartData | null, deps: unknown[]): { data: ChartData | null; error: string | null } {
  return useMemo(() => {
    try {
      return { data: build(), error: null };
    } catch (e) {
      return { data: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}

const ALL_PRICED = "";

/** C04: the revenue requirement stacked by building block, the requirement as a line on top, baseline dashed. */
function RequiredRevenue({ results, pick }: { results: Results; pick: VersionPick }) {
  const table = results.building_blocks;
  const priced = useMemo(() => pricedEndPoints(results.prices), [results.prices]);
  const ends = table ? distinctValues(table, "End point") : [];
  const [end, setEnd] = useState(ALL_PRICED);
  const chosen = end !== ALL_PRICED && ends.includes(end) ? end : ALL_PRICED;
  const { data, error } = useBuilt(() => (table ? buildingBlocksData(table, pick, chosen === ALL_PRICED ? priced : [chosen]) : null), [table, pick, chosen, priced]);
  const decorate = useMemo(
    () => withLines([{ name: REQUIREMENT, colour: DARK }, ...(pick.baseline ? [{ name: `${REQUIREMENT} (${pick.baseline})`, colour: DARK, dashed: true }] : [])]),
    [pick.baseline],
  );
  return (
    <ViewCard
      title="Required revenue by building block"
      controls={<Pick label="End point" value={chosen} options={ends} onChange={setEnd} none={`All priced end points (${priced.length})`} />}
      data={data}
      error={error}
      type="stacked"
      unit={`$000 · ${chosen === ALL_PRICED ? "priced end points" : chosen} · revaluation below zero${pick.baseline ? " · dashed: baseline requirement" : ""}`}
      decorate={decorate}
      fold={false}
      note="The bars add up to the revenue requirement line in every year. Priced end points are those a charge recovers."
    />
  );
}

// ---------------------------------------------------------------- Revenue billed and cash figures (#62)

/** Revenue billed by charge: price x volume for each charge, stacked, in the chosen version. */
/**
 * The revenue requirement split (GRA-RRS-001, 002): opex, existing assets and new capex stacked for the chosen version
 * with the baseline's stack beside it, by year or by pricing period, over the priced end points.
 */
function RevenueSplit({ results, pick }: { results: Results; pick: VersionPick }) {
  const [by, setBy] = useState("Pricing period");
  const priced = useMemo(() => pricedEndPoints(results.prices), [results.prices]);
  const periods = useMemo(() => pricingPeriodYears(results.average_price, pick.version), [results.average_price, pick.version]);
  const byPeriod = by === "Pricing period" && periods.length > 0;
  const { data, error } = useBuilt(() => revenueSplitData(results.revenue_split, versionFilter(pick), priced, byPeriod ? periods : null), [results.revenue_split, pick, priced, byPeriod, periods]);
  return (
    <ViewCard
      title={`Revenue requirement: opex, existing assets and new capex${pick.baseline ? `, ${pick.version} and ${pick.baseline}` : `, ${pick.version}`}`}
      controls={<Pick label="By" value={by} options={["Pricing period", "Year"]} onChange={setBy} />}
      data={data}
      error={error}
      type="stacked"
      x={byPeriod ? "Period" : "FY"}
      unit={`$000 · priced end points${byPeriod ? ` · ${pick.version}'s pricing periods` : ""}${pick.baseline ? " · faded: baseline" : ""}`}
      fold={false}
      note="The parts add up to the revenue requirement. Existing assets are the asset register's depreciation, return and tax less their revaluation; new capex the same for the capital plan. Tax is shared between them in proportion to each one's taxable base. Other revenue is below zero."
    />
  );
}

function RevenueBilled({ results, pick }: { results: Results; pick: VersionPick }) {
  const spec = useMemo(() => revenueBilledSpec(pick), [pick]);
  const { data, error } = useAggregate(results.prices, spec);
  return (
    <ViewCard
      title="Revenue billed by charge"
      data={data}
      error={error}
      type="stacked"
      unit={`$000 · ${pick.version} · nominal`}
      fold={false}
      note="What the charges bill airlines each year: price times volume, every charge. Over a pricing period it recovers the revenue requirement in present value, not year by year."
    />
  );
}

/** Cash figures for the airport's own funding model: cash in and out of the priced business, and the net before financing. */
function CashFigures({ results, pick }: { results: Results; pick: VersionPick }) {
  const table = results.cash_figures;
  const { data, error } = useBuilt(() => (table ? cashFiguresData(table, pick) : null), [table, pick]);
  const decorate = useMemo(() => withLines([{ name: CASH_NET, colour: DARK }]), []);
  return (
    <ViewCard
      title="Cash figures for the funding model"
      data={data}
      error={error}
      type="stacked"
      unit={`$000 · ${pick.version} · nominal · priced end points · cash out below zero`}
      decorate={decorate}
      fold={false}
      extra={table && <div className="actions"><button onClick={() => download("cash figures, all versions.csv", cashFiguresCsv(table))}>Export cash figures, all versions (CSV)</button></div>}
      note="Revenue billed, other revenue, opex, capex in the year it is spent and the tax allowance, for the priced (aeronautical) business. Funding and debt (borrowing, gearing, interest cover) are assessed outside aeroprice: use these figures in the airport's own funding model."
    />
  );
}

// ---------------------------------------------------------------- Opex

/** C09: opex by division, priced only or all, click a bar to drill into the cost structure. */
function OpexByDivision({ results, pick }: { results: Results; pick: VersionPick }) {
  const priced = useMemo(() => pricedEndPoints(results.prices), [results.prices]);
  const [scope, setScope] = useState<"Priced opex" | "All opex">("Priced opex");
  const [path, setPath] = useState<string[]>([]);
  const isPriced = scope === "Priced opex";
  const table = isPriced ? results["allocated:opex"] : results["input:opex"];
  const spec = useMemo(() => opexSpec(pick, isPriced ? priced : null, path), [pick, isPriced, priced, path]);
  const { data, error } = useAggregate(table, spec);
  const state = useMemo(() => {
    try {
      return table ? drillState(table, spec) : null;
    } catch {
      return null;
    }
  }, [table, spec]);
  const depth = state?.levels ? state.levels.indexOf(state.seriesColumn!) : 0;
  const onPick = state && !state.atBottom && data ? (name: string) => {
    const s = data.series.find((x) => x.name === name);
    setPath([...path.slice(0, depth), s?.group ?? name]);
  } : undefined;
  return (
    <ViewCard
      title={isPriced ? "Priced opex by division" : "All opex by division"}
      controls={
        <>
          <Pick label="Show" value={scope} options={["Priced opex", "All opex"]} onChange={(v) => setScope(v as typeof scope)} />
          <span className="crumbs">
            <button className="link" onClick={() => setPath([])}>All divisions</button>
            {path.map((m, i) => (
              <span key={i}> › <button className="link" onClick={() => setPath(path.slice(0, i + 1))}>{m}</button></span>
            ))}
            {state?.atBottom && <span className="hint"> · lowest level</span>}
          </span>
        </>
      }
      data={data}
      error={error}
      type="stacked"
      unit={`$000 · ${isPriced ? "opex allocated to priced end points" : "all opex, before allocation"}`}
      onPick={onPick}
    />
  );
}

const percent = (v: number) => `${(v * 100).toFixed(Math.abs(v) < 0.01 && v !== 0 ? 2 : 1)}%`;

/** Show a 0-1 share as a percentage on the axis and in the tooltip. */
const asPercent: Decorate = (option) => ({
  ...option,
  yAxis: { ...(option.yAxis as object), axisLabel: { formatter: percent } },
  tooltip: { ...(option.tooltip as object), valueFormatter: (v: unknown) => (v === null || v === undefined ? "–" : percent(Number(v))) },
}) as Option;

/** C10: priced share of each division's opex over time, from the `opex_share` node. */
function OpexShare({ results, pick }: { results: Results; pick: VersionPick }) {
  const table = results.opex_share;
  const spec = useMemo(() => opexShareSpec(pick), [pick]);
  const { data, error } = useAggregate(table, spec);
  return (
    <ViewCard
      title="Priced share of opex"
      data={data}
      error={error}
      type="line"
      unit="% of each division's opex that reaches priced end points"
      decorate={asPercent}
      note="A year with no opex in a division shows a gap."
    />
  );
}

/** Two value axes: left for $ per passenger, right for $000. */
const twoAxes: Decorate = (option) => {
  const left = option.yAxis as object;
  return { ...option, yAxis: [{ ...left }, { ...left, position: "right" }] } as Option;
};

/** C11: opex per passenger, nominal and in first-year dollars, and priced opex in first-year dollars on the right. */
function OpexPerPassenger({ results, pick }: { results: Results; pick: VersionPick }) {
  const table = results.opex_per_passenger;
  const { data, error } = useBuilt(() => (table ? opexPerPassengerData(table, pick.version) : null), [table, pick.version]);
  const decorate = useMemo(
    () => chain(twoAxes, withLines([{ name: PER_PAX_REAL, colour: SERIES_COLOURS[0]!, dashed: true }, { name: OPEX_REAL, colour: SERIES_COLOURS[1]!, yAxisIndex: 1 }])),
    [],
  );
  return (
    <ViewCard
      title="Opex per passenger, nominal and real"
      data={data}
      error={error}
      type="line"
      unit={`$ per passenger · ${pick.version} · priced opex · dashed: real, first-year dollars · right axis: priced opex in first-year $000`}
      decorate={decorate}
      fold={false}
      note="Real values divide by the CPI index, 1 in the first model year."
    />
  );
}

// ---------------------------------------------------------------- Capex

/** Dark text on light fills, white on dark ones. */
export function textOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.6 ? INK.offBlack : INK.white;
}

const HATCH = { symbol: "rect", dashArrayX: [1, 0], dashArrayY: [2, 4], rotation: -0.785, color: "rgba(255,255,255,0.55)" };

/** The narrowest bar (px) a project's name is written in. */
const NAMED_BAR = 80;

/**
 * C12 drawing: wide bars, smaller projects hatched (ECharts decal), a major project's name inside its segment when it
 * fits (GRA-CAPEX-003), and a legend of groups only.
 */
export function capexDecorate(minor: string[]): Decorate {
  return (option, data, height = 460, width = 900) => {
    // A name needs a bar wide enough to read it in; the bars take four fifths of the plot (UI-SITE-004).
    const barWidth = Math.min(140, ((width - 60) / Math.max(1, data.categories.length)) * 0.8);
    // The plot is the chart less its title and legend margins.
    const plotHeight = height - 56 - 80;
    const isMinor = new Set(minor);
    const totals = data.categories.map((_, i) => data.series.reduce((t, s) => t + (s.group && s.values[i] ? Math.max(0, Number(s.values[i])) : 0), 0));
    const tallest = Math.max(0, ...totals);
    const firstOfGroup = new Map<string, string>();
    for (const s of data.series) if (s.group && !firstOfGroup.has(s.group)) firstOfGroup.set(s.group, s.name);
    const groupByName = new Map([...firstOfGroup].map(([g, n]) => [n, g]));
    const series = seriesList(option).map((s) => {
      const own = data.series.find((x) => x.name === s.name);
      if (!own?.group) return s;
      const colour = ((s.itemStyle as { color?: string } | undefined)?.color) ?? DARK;
      const style = { ...(s.itemStyle as object), ...(isMinor.has(own.name) ? { decal: HATCH } : {}) };
      const values = s.data as (number | null)[];
      return {
        ...s,
        barMaxWidth: 140,
        barCategoryGap: "20%",
        itemStyle: style,
        data: isMinor.has(own.name)
          ? values
          : values.map((v) => (v !== null && barWidth >= NAMED_BAR && labelFits(v, tallest, plotHeight) ? { value: v, label: { show: true, position: "inside", color: textOn(colour), overflow: "truncate", width: Math.min(120, barWidth - 8), formatter: () => own.name } } : v)),
      };
    });
    const legend = { ...(option.legend as object), data: [...firstOfGroup.values(), ...data.series.filter((s) => !s.group).map((s) => s.name)], formatter: (n: string) => groupByName.get(n) ?? n };
    return { ...option, series, legend } as Option;
  };
}

/** C12: capex by year and project, major projects named, the rest of each group hatched; the baseline total dashed. */
function CapexByProject({ results, pick }: { results: Results; pick: VersionPick }) {
  // Scope and timing (GRA-CAPEX-008): all capex by year of spend by default, or the priced share, or when commissioned.
  const [scope, setScope] = useState<CapexScope>(ALL_CAPEX);
  const [timing, setTiming] = useState<CapexTiming>("spend");
  const priced = useMemo(() => pricedEndPoints(results.prices), [results.prices]);
  const yem = yearEndMonthOf(results.timegrid) ?? 6;
  const usePriced = scope === PRICED_CAPEX && !!results["allocated:capex"];
  const table = useMemo(() => {
    const scoped = scopedCapex(results["input:capex"], results["allocated:capex"], priced, scope);
    return scoped ? capexTimingTable(scoped, timing, yem) : undefined;
  }, [results, priced, scope, timing, yem]);
  const [threshold, setThreshold] = useState(MAJOR_PROJECT);
  const { data, error } = useBuilt(() => {
    if (!table) return null;
    const own = capexProjectsData(table, pick.version, /^\d+(\.\d+)?$/.test(threshold) ? threshold : MAJOR_PROJECT);
    if (!pick.baseline) return { ...own.data, minor: own.minor };
    const base = capexTotalData(table, pick.baseline);
    const categories = [...new Set([...own.data.categories, ...base.categories])].sort(naturalSort);
    const at = (d: ChartData, values: (string | null)[]) => categories.map((c) => (d.categories.includes(c) ? (values[d.categories.indexOf(c)] ?? null) : null));
    return {
      ...own.data,
      categories,
      series: [...own.data.series.map((s) => ({ ...s, values: at(own.data, s.values) })), { name: `Total (${pick.baseline})`, values: at(base, base.series[0]?.values ?? []) }],
      minor: own.minor,
    };
  }, [table, pick, threshold]);
  const words = timing === "spend" ? "by year of spend" : "by year commissioned";
  const minor = (data as { minor?: string[] } | null)?.minor ?? [];
  const decorate = useMemo(
    () => chain(capexDecorate(minor), withLines(pick.baseline ? [{ name: `Total (${pick.baseline})`, colour: DARK, dashed: true }] : [])),
    [minor.join("|"), pick.baseline], // eslint-disable-line react-hooks/exhaustive-deps
  );
  return (
    <ViewCard
      title={`What's being built${usePriced ? ", priced share" : ""}`}
      controls={
        <>
          <label>
            Name projects from ($000)
            <input type="number" min="0" step="500" value={threshold} onChange={(e) => setThreshold(e.target.value)} style={{ width: "7em" }} />
          </label>
          <Pick label="Count capex" value={timing === "spend" ? "When spent (cashflow)" : "When commissioned"} options={["When spent (cashflow)", "When commissioned"]} onChange={(v) => setTiming(v.startsWith("When spent") ? "spend" : "commissioning")} />
          <Pick label="Scope" value={scope} options={results["allocated:capex"] ? [ALL_CAPEX, PRICED_CAPEX] : [ALL_CAPEX]} onChange={(v) => setScope(v as CapexScope)} />
        </>
      }
      data={data}
      error={error}
      type="stacked"
      unit={`$000 ${words} · ${pick.version}${usePriced ? " · priced share" : ""} · colours: project group · hatched: smaller projects${pick.baseline ? " · dashed: baseline total" : ""}`}
      decorate={decorate}
      fold={false}
      note={`Projects of $${Number(threshold || MAJOR_PROJECT) / 1000}m or more over the years shown, or marked in an optional "Call out" column of capex, are named. Only years with capex are shown.`}
    />
  );
}

/** Horizontal bars: categories down the side, largest at the top, long names on two lines. */
export const horizontal: Decorate = (option) => {
  const cat = option.xAxis as Record<string, unknown>;
  const val = option.yAxis as Record<string, unknown>;
  return {
    ...option,
    xAxis: { ...val },
    yAxis: { ...cat, inverse: true, axisLabel: { width: 220, overflow: "break" } },
    dataZoom: [],
    // Room at the right for half of the last number along the foot (UI-SITE-004).
    grid: { ...(option.grid as object), bottom: 48, left: 12, right: 28 },
  } as Option;
};

/** C13: the twelve largest projects, total and priced part. */
function LargestProjects({ results, pick }: { results: Results; pick: VersionPick }) {
  const capex = results["input:capex"];
  const allocated = results["allocated:capex"];
  const priced = useMemo(() => pricedEndPoints(results.prices), [results.prices]);
  const { data, error } = useBuilt(() => (capex ? largestProjectsData(capex, allocated, pick.version, priced) : null), [capex, allocated, pick.version, priced]);
  return (
    <ViewCard
      title="Largest projects"
      data={data}
      error={error}
      type="bar"
      unit={`$000 over all years · ${pick.version} · priced: allocated to end points a charge recovers`}
      decorate={horizontal}
      fold={false}
      x="Project"
      rows={460}
    />
  );
}

/** "+$1.6m" / "-$0.4m" from a $000 value, for the bar labels of C14. */
export const signedMillions = (v: number) => `${v > 0 ? "+" : v < 0 ? "-" : ""}$${Math.abs(v / 1000).toLocaleString("en-NZ", { maximumFractionDigits: Math.abs(v) < 100 ? 3 : 1 })}m`;
const MOVED_COLOURS: Record<string, string> = { [FALL]: SERIES.ochre, [RISE]: SERIES.teal, [TOTAL]: DARK };

/**
 * C14 drawing: falls, rises and the total share one stack (one bar per category), each in its own colour, a signed
 * label past the end of every bar, and the project names down the side, where they have room.
 */
export const movedDecorate: Decorate = (option, data, height, width) => {
  const series = seriesList(option).map((s) => {
    const colour = MOVED_COLOURS[String(s.name)];
    if (!colour) return s;
    return {
      ...s,
      stack: "moved",
      barMaxWidth: 48,
      itemStyle: { ...(s.itemStyle as object), color: colour, borderRadius: 0 },
      label: { show: true, position: "outside", color: DARK, fontSize: 11, formatter: (p: { value?: unknown }) => (p.value === null || p.value === undefined ? "" : signedMillions(Number(p.value))) },
    };
  });
  const x = option.xAxis as Record<string, unknown>;
  const across = horizontal({
    ...option,
    series,
    xAxis: { ...x, axisLine: { ...(x.axisLine as object), onZero: false } },
    yAxis: { ...(option.yAxis as object), splitLine: { show: true, lineStyle: { color: INK.softRule } } },
  } as Option, data, height, width);
  // The signed amounts stand past the bars' ends.
  return { ...across, grid: { ...(across.grid as object), right: 56 } } as Option;
};

const PLAIN = "Capex amount";
const WASHED = "Value at next reset (wash-up)";

/**
 * C14: which projects' capex changed between this version and the baseline (plain difference of input:capex), or
 * each project's capex wash-up carried to the next reset (the washups file's first capex wash-up), sorted low to high with a total bar.
 */
function CapexMoved({ results, pick }: { results: Results; pick: VersionPick }) {
  const capex = results["input:capex"];
  const washup = results.washups;
  const [measure, setMeasure] = useState(PLAIN);
  const [byYear, setByYear] = useState(true);
  const [threshold, setThreshold] = useState(MOVED_THRESHOLD);
  const limit = /^\d+(\.\d+)?$/.test(threshold) ? threshold : MOVED_THRESHOLD;
  const plain = measure === PLAIN;
  const { data, error } = useBuilt(
    () => (plain ? (capex ? capexMovedData(capex, pick, byYear, limit) : null) : washup ? washupMovedData(washup, pick.version, byYear, limit) : null),
    [plain, capex, washup, pick, byYear, limit],
  );
  const washed = !plain && data ? (data as ReturnType<typeof washupMovedData>) : null;
  const small = (data as { small?: number } | null)?.small ?? 0;
  const what = plain
    ? pick.baseline ? `${pick.version} less ${pick.baseline}` : ""
    : washed ? `${washed.washup}: ${pick.version} washed up against ${washed.base ?? "its base"} · carried to ${washed.dueFrom.join(", ")}` : "";
  const hint = plain
    ? pick.baseline ? null : "Choose a baseline at the top to see which projects changed."
    : washup ? (washed ? null : `${pick.version} has no capex wash-up: it is not a priced version with a comparison base, or no project qualifies.`) : "No wash-up results (the model needs a washups file and a versions dataset with parents).";
  return (
    <ViewCard
      title="Capex moved between versions"
      controls={
        <>
          <Pick label="Show" value={measure} options={washup ? [PLAIN, WASHED] : [PLAIN]} onChange={setMeasure} />
          <label>
            <input type="checkbox" checked={byYear} onChange={(e) => setByYear(e.target.checked)} /> One bar per project and year
          </label>
          <label>
            Bar from ($000)
            <input type="number" min="0" step="50" value={threshold} onChange={(e) => setThreshold(e.target.value)} style={{ width: "6em" }} />
          </label>
        </>
      }
      data={data}
      error={error}
      type="bar"
      unit={`$000 · ${what}${plain ? "" : " · positive: refund to users"}`}
      decorate={movedDecorate}
      fold={false}
      x={byYear ? "Project and year" : "Project"}
      rows={460}
      note={!data ? (hint ?? "") : `Sorted low to high; the total includes ${small ? `${small} change${small === 1 ? "" : "s"} of $${Number(limit) / 1000}m or less without a bar of ${small === 1 ? "its" : "their"} own` : "every change"}.${plain ? "" : " Each project's bar moves it alone; the total moves them all together, so the bars need not add to it."}`}
    />
  );
}

// ---------------------------------------------------------------- Assets

/** Keep the named series in the data (numbers, CSV, tooltip) but do not draw them or list them in the legend. */
export function withHidden(names: string[]): Decorate {
  return (option, data) => {
    const series = seriesList(option).map((s) =>
      names.includes(String(s.name)) ? { ...s, type: "line", stack: undefined, symbol: "none", showSymbol: false, lineStyle: { opacity: 0 }, itemStyle: { opacity: 0 }, silent: true } : s,
    );
    const legend = { ...(option.legend as object), data: data.series.map((s) => s.name).filter((n) => !names.includes(n)) };
    return { ...option, series, legend } as Option;
  };
}

const PRICED_SCOPE = "Priced end points";
const ALL_ASSETS = "All assets";

const OVER_PERIOD = "Over a pricing period";
const BY_YEAR = "Year by year";
const ROLL_ALL_YEARS = "All years";

/**
 * C15: how today's assets and capex become the new asset base. Opens as a waterfall over one pricing period (opening,
 * additions, revaluation, depreciation, disposals, closing; GRA-AST-003); "Year by year" shows each year's movements.
 */
function AssetRoll({ results, pick }: { results: Results; pick: VersionPick }) {
  const [show, setShow] = useState(OVER_PERIOD);
  const priced = useMemo(() => pricedEndPoints(results.prices), [results.prices]);
  const [scope, setScope] = useState(ALL_ASSETS);
  const isPriced = scope === PRICED_SCOPE;
  const table = results.asset_totals;
  const periods = useMemo(() => pricingPeriodYears(results.average_price ?? results.prices, pick.version), [results.average_price, results.prices, pick.version]);
  const allYears = useMemo(() => (table ? distinctValues(table, "FY") : []), [table]);
  const [period, setPeriod] = useState("");
  const chosen = periods.find((p) => p.period === period) ?? periods[0];
  const fys = period === ROLL_ALL_YEARS || !chosen ? allYears : chosen.fys;
  const built = useBuilt(() => (table && fys.length ? assetWaterfallData(table, pick.version, isPriced ? priced : null, fys) : null), [table, pick.version, isPriced, priced, fys]);
  const waterfall = useMemo(() => waterfallDecorate(millions, signedMillions), []);
  const showPick = <Pick label="Show" value={show} options={[OVER_PERIOD, BY_YEAR]} onChange={setShow} />;
  const scopePick = <Pick label="Assets" value={scope} options={[ALL_ASSETS, PRICED_SCOPE]} onChange={setScope} />;
  if (show === OVER_PERIOD) {
    const label = period === ROLL_ALL_YEARS || !chosen ? ROLL_ALL_YEARS : chosen.period;
    const span = fys.length ? (fys.length === 1 ? fys[0] : `${fys[0]} to ${fys.at(-1)}`) : "";
    return (
      <ViewCard
        title="Asset base over the pricing period"
        controls={
          <>
            {showPick}
            <Pick label="Period" value={label} options={[...periods.map((p) => p.period), ROLL_ALL_YEARS]} onChange={setPeriod} />
            {scopePick}
          </>
        }
        data={built.data}
        error={built.error}
        type="stacked"
        x="Step"
        unit={`$000 · ${pick.version} · ${span} · ${isPriced ? "asset base allocated to priced end points" : "all assets"}`}
        decorate={waterfall}
        fold={false}
        note={`Opening asset base at the start of ${fys[0] ?? "the period"}, plus capex commissioned and revaluation, less depreciation and disposals, to the closing asset base at the end of ${fys.at(-1) ?? "the period"}.${isPriced ? " Allocated shares can change between years; that change is its own step, so the steps add exactly." : ""}`}
      />
    );
  }
  return <AssetRollByYear table={table} pick={pick} isPriced={isPriced} priced={priced} controls={<>{showPick}{scopePick}</>} />;
}

/** C15 year by year: additions and revaluation up, depreciation and disposals down, closing as a line. */
function AssetRollByYear({ table, pick, isPriced, priced, controls }: { table: Table | undefined; pick: VersionPick; isPriced: boolean; priced: string[]; controls: ReactNode }) {
  // The totals by end point (a few hundred rows) give the same sums as every asset line, all or priced only.
  const { data, error } = useBuilt(() => (table ? assetRollData(table, pick, isPriced ? priced : null) : null), [table, pick, isPriced, priced]);
  const baseClosing = pick.baseline ? `${CLOSING} (${pick.baseline})` : null;
  const ownAxis = data ? needsOwnAxis(data, [OPENING, CLOSING, ...(baseClosing ? [baseClosing] : [])]) : false;
  const decorate = useMemo(() => {
    const axis = ownAxis ? 1 : undefined;
    const at = axis === undefined ? {} : { yAxisIndex: axis };
    // Opening rides on the closing line's axis (hidden), so it never stretches the movements' axis.
    const lines = [{ name: OPENING, colour: DARK, ...at }, { name: CLOSING, colour: DARK, ...at }, ...(baseClosing ? [{ name: baseClosing, colour: DARK, dashed: true, ...at }] : [])];
    return chain(...(ownAxis ? [twoAxes] : []), withLines(lines), withHidden([OPENING]));
  }, [ownAxis, baseClosing]);
  return (
    <ViewCard
      title="Asset base roll-forward"
      controls={controls}
      data={data}
      error={error}
      type="stacked"
      unit={`$000 · ${pick.version} · ${isPriced ? "asset base allocated to priced end points" : "all assets"} · depreciation and disposals below zero${ownAxis ? " · closing on the right axis" : ""}${baseClosing ? " · dashed: baseline closing" : ""}`}
      decorate={decorate}
      fold={false}
      note="Opening + additions + revaluation - depreciation - disposals = closing in every year (opening is in the numbers and CSV)."
    />
  );
}

/** C16: closing asset base by class group, click to drill into asset classes, new capex optionally as its own class. */
function AssetClasses({ results, pick }: { results: Results; pick: VersionPick }) {
  const priced = useMemo(() => pricedEndPoints(results.prices), [results.prices]);
  const [scope, setScope] = useState(ALL_ASSETS);
  const [separate, setSeparate] = useState(false);
  const [path, setPath] = useState<string[]>([]);
  const isPriced = scope === PRICED_SCOPE;
  useDemand(isPriced ? "allocated:asset_roll" : "asset_roll");
  const raw = isPriced ? results["allocated:asset_roll"] : results.asset_roll;
  const table = useMemo(() => (raw ? assetClassTable(raw, separate) : undefined), [raw, separate]);
  const spec = useMemo(() => assetClassSpec(pick, isPriced ? priced : null, path), [pick, isPriced, priced, path]);
  const { data, error } = useAggregate(table, spec);
  const state = useMemo(() => {
    try {
      return table ? drillState(table, spec) : null;
    } catch {
      return null;
    }
  }, [table, spec]);
  const depth = state?.levels ? state.levels.indexOf(state.seriesColumn!) : 0;
  const onPick = state && !state.atBottom && data ? (name: string) => {
    const s = data.series.find((x) => x.name === name);
    setPath([...path.slice(0, depth), s?.group ?? name]);
  } : undefined;
  return (
    <ViewCard
      title="Asset base by class"
      controls={
        <>
          <Pick label="Assets" value={scope} options={[ALL_ASSETS, PRICED_SCOPE]} onChange={(v) => { setScope(v); setPath([]); }} />
          <label>
            <input type="checkbox" checked={separate} onChange={(e) => { setSeparate(e.target.checked); setPath([]); }} /> {NEW_CAPEX} as its own class
          </label>
          <span className="crumbs">
            <button className="link" onClick={() => setPath([])}>All class groups</button>
            {path.map((m, i) => (
              <span key={i}> › <button className="link" onClick={() => setPath(path.slice(0, i + 1))}>{m}</button></span>
            ))}
            {state?.atBottom && <span className="hint"> · lowest level</span>}
          </span>
        </>
      }
      data={data}
      error={error}
      type="stacked"
      unit={`$000 closing value · ${isPriced ? "allocated to priced end points" : "all assets"}${separate ? ` · ${NEW_CAPEX}: everything from the capital plan` : ""}`}
      onPick={onPick}
    />
  );
}

// ---------------------------------------------------------------- Allocation

/** Greys for end points no charge recovers, so the priced share stands out (C17). */
const UNPRICED_GREYS = BACKGROUND_GREYS;
const escapeHtml = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * C17 drawing: horizontal 100% bars, priced end points in the series colours and the others in grey, the share axis
 * in percent, and a tooltip listing the routes from the pool to the end point.
 */
function poolSplitDecorate(priced: string[], routes: Map<string, { route: string; share: string }[]>): Decorate {
  return (option, data) => {
    const flipped = horizontal(option, data);
    const pricedNames = data.series.map((s) => s.name).filter((n) => priced.includes(n));
    const greyNames = data.series.map((s) => s.name).filter((n) => !priced.includes(n));
    const colourOf = (n: string) => (priced.includes(n) ? SERIES_COLOURS[pricedNames.indexOf(n) % SERIES_COLOURS.length]! : UNPRICED_GREYS[greyNames.indexOf(n) % UNPRICED_GREYS.length]!);
    // Every bar adds to 100%, so no total is written beside it.
    const series = seriesList(flipped).filter((s) => !(s.silent === true && String(s.name).startsWith("Total"))).map((s) => ({ ...s, barMaxWidth: 28, itemStyle: { ...(s.itemStyle as object), color: colourOf(String(s.name)), opacity: 1 } }));
    const tooltip = {
      trigger: "item",
      formatter: (p: { name?: string; seriesName?: string; value?: unknown }) => {
        const pool = p.name ?? "", end = p.seriesName ?? "";
        const list = routes.get(JSON.stringify([pool, end])) ?? [];
        const lines = list.length > 1 || (list[0] && list[0].route.split(" > ").length > 2) ? list.map((r) => `${escapeHtml(r.route)}: ${percent(Number(r.share))}`) : [];
        return [`<b>${escapeHtml(pool)} → ${escapeHtml(end)}</b>: ${percent(Number(p.value ?? 0))}`, ...lines].join("<br/>");
      },
    };
    return { ...flipped, series, tooltip, xAxis: { ...(flipped.xAxis as object), max: 1, axisLabel: { formatter: percent, alignMaxLabel: "right" } } } as Option;
  };
}

/** One year picker shared by the allocation views that show a single year. */
function YearPick(props: { years: string[]; value: string; onChange: (v: string) => void }) {
  return <Pick label="Year" value={props.value} options={props.years} onChange={props.onChange} />;
}

/** C17: for one year, how each pool splits between end points; non-priced end points in grey. */
function PoolSplit({ results, pick, fy, years, setFy }: AllocationProps) {
  const table = results.allocation;
  const priced = useMemo(() => pricedEndPoints(results.prices), [results.prices]);
  const spec = useMemo(() => poolSplitSpec(pick.version, fy), [pick.version, fy]);
  const { data, error } = useAggregate(table, spec);
  const decorate = useMemo(() => poolSplitDecorate(priced, table ? poolRoutes(table, pick.version, fy) : new Map()), [priced, table, pick.version, fy]);
  return (
    <ViewCard
      title="Where each pool sends its costs"
      controls={<YearPick years={years} value={fy} onChange={setFy} />}
      data={data}
      error={error}
      type="stacked"
      unit={`share of each pool · ${pick.version} · ${fy} · grey: end points no charge recovers`}
      decorate={decorate}
      fold={false}
      x="Pool"
      rows={Math.max(300, 120 + 36 * (data?.categories.length ?? 0))}
      note="Every pool's bar adds to 100%. Hover a segment for the route(s) the cost takes. Pools are every place that passes cost on, including those in between."
    />
  );
}

/** C18: priced share of each pool over time (or the share to one chosen end point). */
function PoolPricedShare({ results, pick }: AllocationProps) {
  const table = results.allocation;
  const priced = useMemo(() => pricedEndPoints(results.prices), [results.prices]);
  const ends = table ? distinctValues(table, "End point") : [];
  const [end, setEnd] = useState(ALL_PRICED);
  const chosen = end !== ALL_PRICED && ends.includes(end) ? end : ALL_PRICED;
  const spec = useMemo(() => pricedSharePoolSpec(pick, chosen === ALL_PRICED ? priced : [chosen]), [pick, chosen, priced]);
  const { data, error } = useAggregate(table, spec);
  return (
    <ViewCard
      title={chosen === ALL_PRICED ? "Priced share by pool" : `Share to ${chosen} by pool`}
      controls={<Pick label="Share to" value={chosen} options={ends} onChange={setEnd} none={`Priced end points (${priced.length})`} />}
      data={data}
      error={error}
      type="line"
      unit={`% of each pool · ${chosen === ALL_PRICED ? "to end points a charge recovers" : `to ${chosen}`}`}
      decorate={asPercent}
      note="A pool with no share to these end points in any year shown has no line."
    />
  );
}

/** GRA-POOLSHARE-001: for one year, the aeronautical (priced) share of each pool, one bar per pool. */
function PoolShareYear({ results, pick, fy, years, setFy }: AllocationProps) {
  const table = results.allocation;
  const priced = useMemo(() => pricedEndPoints(results.prices), [results.prices]);
  const spec = useMemo(() => pricedSharePoolYearSpec(pick.version, fy, priced), [pick.version, fy, priced]);
  const { data, error } = useAggregate(table, spec);
  return (
    <ViewCard
      title="Aeronautical share by pool"
      controls={<YearPick years={years} value={fy} onChange={setFy} />}
      data={data}
      error={error}
      type="bar"
      unit={`% of each pool to end points a charge recovers · ${pick.version} · ${fy}`}
      decorate={chain(asPercent, horizontal)}
      fold={false}
      x="Pool"
      rows={Math.max(300, 120 + 36 * (data?.categories.length ?? 0))}
      note="A pool with no share to a priced end point that year has no bar."
    />
  );
}

/** C19: for one year, the opex and closing asset value that flow through each pool. */
function PoolCarries({ results, pick, fy, years, setFy, only }: AllocationProps & { only?: typeof POOL_OPEX | typeof POOL_ASSETS | undefined }) {
  const opex = only === POOL_ASSETS ? undefined : results["allocated:opex"];
  // A pool's assets are the same whether summed before or after they are spread to end points (allocation keeps every total).
  useDemand(only === POOL_OPEX ? null : "asset_roll");
  const assets = only === POOL_OPEX ? undefined : results.asset_roll;
  const { data, error } = useBuilt(() => (opex || assets ? poolCarriesData(opex, assets, pick.version, fy, only) : null), [opex, assets, pick.version, fy, only]);
  return (
    <ViewCard
      title="How much each pool carries"
      controls={<YearPick years={years} value={fy} onChange={setFy} />}
      data={data}
      error={error}
      type="bar"
      unit={`$000 · ${pick.version} · ${fy} · ${only ? only.toLowerCase() : `${POOL_OPEX.toLowerCase()} and ${POOL_ASSETS.toLowerCase()}`} booked to each pool`}
      decorate={horizontal}
      fold={false}
      x="Pool"
      rows={Math.max(300, 120 + 48 * (data?.categories.length ?? 0))}
      note={`Sorted ${only ? "largest first" : "by opex plus asset value"}. A pool with no allocator rows keeps its own cost (Southlake: Commercial).`}
    />
  );
}

/**
 * Aeronautical share (#37): two bars per year, the asset base and opex, each split into the share a charge recovers
 * (in the series colours) and the share no charge recovers (grey), each bar adding to 100%; the tooltip gives the $m.
 */
function aeroShareDecorate(amounts: Map<string, string>): Decorate {
  return (option) => {
    const measureOf = (n: string) => n.split(" · ")[0]!;
    const series = seriesList(option)
      .filter((s) => !(s.silent === true && String(s.name).startsWith("Total")))
      .map((s) => {
        const name = String(s.name);
        const m = Math.max(0, AERO_MEASURES.indexOf(measureOf(name) as (typeof AERO_MEASURES)[number]));
        const priced = name.endsWith(` · ${PRICED_PART}`);
        const colour = priced ? SERIES_COLOURS[m % SERIES_COLOURS.length]! : UNPRICED_GREYS[m % UNPRICED_GREYS.length]!;
        return { ...s, stack: measureOf(name), itemStyle: { ...(s.itemStyle as object), color: colour, opacity: 1 } };
      })
      // The priced part always sits at the bottom of its bar, whichever part is larger.
      .sort((a: Record<string, unknown>, b: Record<string, unknown>) => Number(!String(a.name).endsWith(` · ${PRICED_PART}`)) - Number(!String(b.name).endsWith(` · ${PRICED_PART}`)));
    const tooltip = {
      trigger: "item",
      formatter: (p: { name?: string; seriesName?: string; value?: unknown }) => {
        const amount = amounts.get(JSON.stringify([p.seriesName ?? "", p.name ?? ""]));
        const dollars = amount === undefined ? "" : ` · $${(Number(amount) / 1000).toLocaleString("en-NZ", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}m`;
        return `<b>${escapeHtml(p.seriesName ?? "")}</b>, ${escapeHtml(p.name ?? "")}: ${percent(Number(p.value ?? 0))}${dollars}`;
      },
    };
    return { ...option, series, tooltip, yAxis: { ...(option.yAxis as object), max: 1, axisLabel: { formatter: percent } } } as Option;
  };
}

/** Aeronautical share (#37): how much of the asset base and opex a charge recovers, by year. */
function AeroShare({ results, pick, only }: { results: Results; pick: VersionPick; only?: (typeof AERO_MEASURES)[number] }) {
  const table = results.aero_share;
  const built = useMemo(() => (table ? aeroShareData(table, pick.version, only ? [only] : AERO_MEASURES) : null), [table, pick.version, only]);
  const decorate = useMemo(() => aeroShareDecorate(built?.amounts ?? new Map()), [built]);
  return (
    <ViewCard
      title="How much is aeronautical"
      data={built && built.categories.length ? built : null}
      type="stacked"
      unit={`% of ${only === "Opex" ? "opex" : only ? "the closing asset base" : "the closing asset base and of opex"} · ${pick.version} · grey: not recovered by any charge`}
      decorate={decorate}
      fold={false}
      note={`${only ? "" : "Left bar each year: the closing asset base. Right bar: opex. "}The coloured part reaches end points a charge recovers. Hover a part for its value in $m.`}
    />
  );
}

/** Which charge carries what (#37): the asset base or opex each charge recovers, by year. */
function ChargeCosts({ results, pick, measure }: { results: Results; pick: VersionPick; measure: (typeof AERO_MEASURES)[number] }) {
  const spec = useMemo(() => chargeCostsSpec(pick, measure), [pick, measure]);
  const { data, error } = useAggregate(results.charge_costs, spec);
  return (
    <ViewCard
      title={spec.title}
      data={data}
      error={error}
      type="stacked"
      unit={`$000 · ${pick.version} · ${measure === AERO_MEASURES[0] ? "closing value, nominal" : "nominal"}`}
      fold={false}
      note="Each charge carries its share of the end point it recovers; charges that share an end point split it by their Share. Costs no charge recovers are left out."
    />
  );
}

interface AllocationProps {
  results: Results;
  pick: VersionPick;
  fy: string;
  years: string[];
  setFy: (fy: string) => void;
}

// ---------------------------------------------------------------- Change from baseline

/** Movements by market (GRA-TRAF-001), as a kept view or the starter pack draws it. */
function Movements({ results, pick }: { results: Results; pick: VersionPick }) {
  const spec = useMemo(() => movementsSpec(pick), [pick]);
  const { data, error } = useAggregate(results["input:traffic"], spec);
  return <ViewCard title="Movements by Market" data={data} error={error} type="stacked" unit={`movements · ${pick.version}`} fold={false} />;
}

/** C08: traffic of the chosen version less the baseline, by year and market (or another split), negatives filled. */
function TrafficChange({ results, pick }: { results: Results; pick: VersionPick }) {
  const table = results["input:traffic"];
  const facts = table ? table.columns.filter((c) => c.role === "fact").map((c) => c.name) : [];
  const splits = table ? table.columns.filter((c) => c.role === "dimension" && c.name !== "Version" && c.name !== "FY").map((c) => c.name) : [];
  const [measure, setMeasure] = useState("Passengers");
  const [split, setSplit] = useState("Market");
  const m = facts.includes(measure) ? measure : (facts[0] ?? measure);
  const by = splits.includes(split) ? split : "";
  const spec = useMemo(() => changeSpec(pick, "input:traffic", m, by || null), [pick, m, by]);
  const built = useBuilt(() => (table && spec ? aggregate(table, spec) : null), [table, spec]);
  return (
    <ViewCard
      title={`Change in ${m.toLowerCase()} from baseline`}
      controls={
        <>
          <Pick label="Measure" value={m} options={facts} onChange={setMeasure} />
          <Pick label="Split by" value={by} options={splits} onChange={setSplit} none="Nothing (total)" />
        </>
      }
      data={built.data}
      error={built.error}
      type="bar"
      unit={pick.baseline ? `${unitOf(table, m) ?? m} · ${pick.version} less ${pick.baseline} · below zero: lower than the baseline` : undefined}
      note={pick.baseline ? "Any chart on a results tab can show this too: Show > Change from <version>." : "Choose a baseline at the top to see the change from it."}
    />
  );
}

// ---------------------------------------------------------------- Scenario comparison

export const millions = (v: number) => `$${(v / 1000).toLocaleString("en-NZ", { maximumFractionDigits: 1 })}m`;


// ---------------------------------------------------------------- Pack views: prices in a year, capex by group, version bridges (C27-C29)

/** The dimension columns a table can be split by: not Version, FY, End point or allocation steps. */
export const splitColumns = (t: Table | undefined) =>
  t ? t.columns.filter((c) => c.role === "dimension" && !["Version", "FY", "Pool", "End point"].includes(c.name) && !c.name.startsWith("Step ")).map((c) => c.name) : [];

/** C27: capex by group, counted when spent or when commissioned, all or the part allocated to priced end points, with the change from the baseline. */
function CapexByGroup({ results, pick }: { results: Results; pick: VersionPick }) {
  const [timing, setTiming] = useState<CapexTiming>("commissioning");
  const [scope, setScope] = useState<CapexScope>(ALL_CAPEX);
  const priced = useMemo(() => pricedEndPoints(results.prices), [results.prices]);
  const yem = yearEndMonthOf(results.timegrid) ?? 6;
  const usePriced = scope === PRICED_CAPEX && !!results["allocated:capex"];
  const raw = usePriced ? results["allocated:capex"] : results["input:capex"];
  const table = useMemo(() => (raw ? capexTimingTable(raw, timing, yem) : undefined), [raw, timing, yem]);
  const node = usePriced ? "allocated:capex" : "input:capex";
  const spec = useMemo(() => capexGroupSpec(pick, node, usePriced ? priced : null), [pick, node, usePriced, priced]);
  const change = useMemo(() => capexGroupChangeSpec(pick, node, usePriced ? priced : null), [pick, node, usePriced, priced]);
  const main = useAggregate(table, spec);
  const diff = useBuilt(() => (table && change ? aggregate(table, change) : null), [table, change]);
  // Totals by pricing period (GRA-CAPEX-009), over the same rows the chart draws.
  const periods = useMemo(() => pricingPeriodYears(results.average_price, pick.version), [results.average_price, pick.version]);
  const totals = useMemo(() => {
    const scoped = table ? scopedCapex(table, table, priced, usePriced ? PRICED_CAPEX : ALL_CAPEX) : undefined;
    return scoped && periods.length ? capexPeriodTotals(scoped, periods, pick.version, pick.baseline) : null;
  }, [table, priced, usePriced, periods, pick.version, pick.baseline]);
  const words = timing === "spend" ? "by year of spend (cashflow)" : "by year commissioned";
  const controls = (
    <>
      <Pick label="Count capex" value={timing === "spend" ? "When spent (cashflow)" : "When commissioned"} options={["When spent (cashflow)", "When commissioned"]} onChange={(v) => setTiming(v.startsWith("When spent") ? "spend" : "commissioning")} />
      <Pick label="Scope" value={scope} options={results["allocated:capex"] ? [ALL_CAPEX, PRICED_CAPEX] : [ALL_CAPEX]} onChange={(v) => setScope(v as CapexScope)} />
    </>
  );
  return (
    <>
      <ViewCard
        title={`Capex by group, ${timing === "spend" ? "cashflow" : "commissioning"}${usePriced ? ", priced share" : ""}`}
        controls={controls}
        data={main.data}
        error={main.error}
        type="stacked"
        unit={`$000 ${words} · ${usePriced ? "allocated to end points a charge recovers" : "all capex"}`}
        note="Commissioning is when an asset enters the asset base and starts to be priced; cashflow is when the money is spent. The priced share is the part the allocation sends to end points a charge recovers."
        extra={totals && <PeriodTotals totals={totals} caption={`Capex ${words} by pricing period of ${pick.version}, $000${usePriced ? ", priced share" : ""}`} />}
      />
      {pick.baseline && (
        <ViewCard
          title={`Capex change from ${pick.baseline}, ${timing === "spend" ? "cashflow" : "commissioning"}`}
          data={diff.data}
          error={diff.error}
          type="stacked"
          unit={`$000 ${words} · ${pick.version} less ${pick.baseline} · above zero: more than the baseline`}
        />
      )}
    </>
  );
}

/** Capex totals by pricing period (GRA-CAPEX-009): the chosen version, the baseline and the difference. */
function PeriodTotals({ totals, caption }: { totals: CapexPeriodTotals; caption: string }) {
  const money = (v: string) => Number(v).toLocaleString("en-NZ", { maximumFractionDigits: 0 });
  return (
    <div className="table-wrap">
      <table className="numbers">
        <caption>{caption}</caption>
        <thead><tr><th />{totals.periods.map((p) => <th key={p.period}>{p.period} ({p.from}–{p.to})</th>)}<th>All periods</th></tr></thead>
        <tbody>
          {totals.lines.map((l, i) => (
            <tr key={l.name} className={i === 2 ? "total" : undefined}>
              <th scope="row">{l.name}</th>
              {l.values.map((v, j) => <td key={totals.periods[j]!.period} className="num">{money(v)}</td>)}
              <td className="num">{money(l.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A bridge whose two totals have no step between them (GRA-WATERFALL-003). */
export const sameTotals = (data: ChartData): boolean => data.categories.length <= 2;

/**
 * C28: a waterfall from the baseline's total to the chosen version's, one step per category, for opex or capex, over
 * a range of years (GRA-BRIDGE-001).
 */
function VersionBridge({ results, pick, kind }: { results: Results; pick: VersionPick; kind: "opex" | "capex" }) {
  const [scope, setScope] = useState("All");
  const [timing, setTiming] = useState<CapexTiming>("commissioning");
  const priced = useMemo(() => pricedEndPoints(results.prices), [results.prices]);
  const yem = yearEndMonthOf(results.timegrid) ?? 6;
  const allocated = results[`allocated:${kind}`];
  const usePriced = scope === PRICED_CAPEX && !!allocated;
  const raw = usePriced ? allocated : results[`input:${kind}`];
  const table = useMemo(() => (raw && kind === "capex" ? capexTimingTable(raw, timing, yem) : raw), [raw, kind, timing, yem]);
  const splits = splitColumns(table);
  const [split, setSplit] = useState(kind === "opex" ? "Division" : "Group");
  const by = splits.includes(split) ? split : (splits[0] ?? split);
  const years = table ? distinctValues(table, "FY") : [];
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const f = years.includes(from) ? from : (years[0] ?? "");
  const t = years.includes(to) ? to : (years.at(-1) ?? "");
  const fys = useMemo(() => years.filter((y) => naturalSort(y, f) >= 0 && naturalSort(y, t) <= 0), [years.join("|"), f, t]); // eslint-disable-line react-hooks/exhaustive-deps
  const built = useBuilt(
    () => (table && pick.baseline ? categoryBridgeData(table, "Amount", by, pick.baseline, pick.version, usePriced ? { "End point": priced } : {}, fys) : null),
    [table, pick, by, usePriced, priced, fys],
  );
  const decorate = useMemo(() => waterfallDecorate(millions, signedMillions), []);
  const what = kind === "opex" ? "Opex" : `Capex, ${timing === "spend" ? "cashflow" : "commissioning"}`;
  // With no step between the two totals there is nothing to draw; a page's Overview leaves the card out (GRA-WATERFALL-003).
  const same = !!pick.baseline && !!built.data && sameTotals(built.data);
  return (
    <ViewCard
      title={`${what}: ${pick.baseline ?? "baseline"} to ${pick.version}`}
      controls={
        <>
          <Pick label="Steps by" value={by} options={splits} onChange={setSplit} />
          <Pick label="Scope" value={scope} options={allocated ? ["All", PRICED_CAPEX] : ["All"]} onChange={setScope} />
          {kind === "capex" && <Pick label="Count capex" value={timing === "spend" ? "When spent (cashflow)" : "When commissioned"} options={["When spent (cashflow)", "When commissioned"]} onChange={(v) => setTiming(v.startsWith("When spent") ? "spend" : "commissioning")} />}
          <Pick label="From" value={f} options={years} onChange={setFrom} />
          <Pick label="To" value={t} options={years} onChange={setTo} />
        </>
      }
      data={pick.baseline && !same ? built.data : null}
      empty={same ? <p className="hint no-change">No change.</p> : undefined}
      error={built.error}
      type="stacked"
      x="Step"
      unit={`$000 · ${f === t ? f : `${f} to ${t}`} · ${usePriced ? "allocated to end points a charge recovers" : `all ${kind}`}`}
      decorate={decorate}
      fold={false}
      note={pick.baseline ? `Each step is one ${by.toLowerCase()}'s change; the steps add exactly from ${pick.baseline}'s total to ${pick.version}'s.` : "Choose a baseline at the top to see what moved between it and the chosen version."}
    />
  );
}

// ---------------------------------------------------------------- The tab

/**
 * The version bar (UI-STORY-003): one version and one "compared with" version for every story step and Overview. It
 * opens on the base case against the previous plan (UI-BASE-001), and again whenever another model (`modelKey`) loads.
 */
export function useVersionBar(
  results: Results,
  versionsTable?: Table,
  modelKey = "",
  input?: { raw: ModelState; dataset: string; name: string } | null,
): { pick: VersionPick; bar: ReactNode; setPick: (p: VersionPick) => void; label: (v: string) => string; scoped: boolean; list: VersionListModel } {
  const versions = useMemo(() => {
    const t = results.prices ?? results.building_blocks ?? results["input:opex"];
    return t ? distinctValues(t, "Version") : [];
  }, [results]);
  const start = useMemo(() => defaultVersionPick(versionsTable, versions), [versionsTable, versions]);
  // Pricings are grouped as the base case, options and past pricings (UI-PRICING-001).
  const groups = useMemo(() => pricingGroups(versionsTable, versions), [versionsTable, versions]);
  // A page about one input offers that input's versions only (UI-PRICING-005).
  const choices = useMemo(() => (input ? inputChoices(input.raw, versionsTable, versions, input.dataset) : null), [input?.raw, input?.dataset, versionsTable, versions]);
  // The reader's own choice, kept for the model it was made in; null for "None" as the compared-with version.
  const [choice, setChoice] = useState<{ key: string; version?: string; baseline?: string | null }>({ key: modelKey });
  const own = choice.key === modelKey ? choice : { key: modelKey };
  const v = own.version !== undefined && versions.includes(own.version) ? own.version : start.version;
  const b = own.baseline === undefined || (own.baseline !== null && !versions.includes(own.baseline)) ? start.baseline : own.baseline;
  const pick = useMemo<VersionPick>(() => ({ version: v, baseline: b && b !== v ? b : null }), [v, b]);
  const groupOf = (x: string | null) => (x === null || !choices ? null : choices.find((c) => c.members.includes(x)) ?? null);
  const label = (x: string) => groupOf(x)?.label ?? x;
  const mine = groupOf(v);
  const theirs = groupOf(pick.baseline);
  const bar = choices && input && mine ? (
    <div className="controls version-bar">
      <Pick label={`${input.name} version`} value={mine.label} options={choices.map((c) => c.label)} onChange={(x) => setChoice({ ...own, key: modelKey, version: choices.find((c) => c.label === x)?.show ?? v })} />
      <Pick label="Compared with" value={theirs && theirs !== mine ? theirs.label : ""} options={choices.filter((c) => c !== mine).map((c) => c.label)} onChange={(x) => setChoice({ ...own, key: modelKey, baseline: x ? choices.find((c) => c.label === x)?.show ?? null : null })} none="None" />
    </div>
  ) : (
    <div className="controls version-bar">
      <Pick label={groups ? "Pricing" : "Version"} value={v} options={versions} groups={groups} onChange={(x) => setChoice({ ...own, key: modelKey, version: x })} />
      <Pick label="Compared with" value={pick.baseline ?? ""} options={versions.filter((x) => x !== v)} groups={groups} onChange={(x) => setChoice({ ...own, key: modelKey, baseline: x || null })} none="None" />
    </div>
  );
  // Set both at once, as when a saved view is opened (UI-LAB-005).
  const setPick = (p: VersionPick) => setChoice({ key: modelKey, version: p.version, baseline: p.baseline });
  const scoped = !!(choices && input && mine);
  // On an input page a compared-with version using the same input version compares nothing, so none is shown.
  const drop = scoped && theirs === mine && pick.baseline !== null;
  const shownPick = useMemo<VersionPick>(() => (drop ? { version: pick.version, baseline: null } : pick), [drop, pick]);
  // The same choices as a list for the chart page's side panel (UI-LAB-009).
  const listData = useMemo(
    () => (scoped && input ? inputVersionList(input.raw, input.dataset, choices!, start.version, shownPick) : pricingList(groups, versions, versionsTable, shownPick)),
    [scoped, input?.raw, input?.dataset, choices, start.version, shownPick, groups, versions, versionsTable], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const showOf = (label: string) => listData.items.find((i) => i.label === label)?.show ?? null;
  const list: VersionListModel = {
    ...listData,
    choose: (label) => { const x = showOf(label); if (x) setChoice({ ...own, key: modelKey, version: x, baseline: b === x ? null : b }); },
    compare: (label) => setChoice({ ...own, key: modelKey, baseline: label === null ? null : showOf(label) }),
  };
  return { pick: shownPick, bar, setPick, label, scoped, list };
}

/** The chart page's list of versions or pricings (UI-LAB-009), with how to show one and compare with another. */
export type VersionListModel = VersionList & { choose: (label: string) => void; compare: (label: string | null) => void };

/** One allocation view with its own year (the three shared one year on the old Key charts page). */
function AllocationStep({ results, pick, which, only }: { results: Results; pick: VersionPick; which: "split" | "share" | "shareYear" | "carries"; only?: typeof POOL_OPEX | typeof POOL_ASSETS | undefined }) {
  const years = useMemo(() => (results.allocation ? distinctValues(results.allocation, "FY") : []), [results.allocation]);
  const [year, setYear] = useState("");
  const fy = years.includes(year) ? year : (years[0] ?? "");
  const props = { results, pick, fy, years, setFy: setYear };
  return which === "split" ? <PoolSplit {...props} /> : which === "share" ? <PoolPricedShare {...props} /> : which === "shareYear" ? <PoolShareYear {...props} /> : <PoolCarries {...props} only={only} />;
}

const LIGHT_WORD: Record<string, string> = { green: "Aligned", amber: "Explain", red: "Differs", grey: "Info" };

/** The Checks step (UI-CHECKS-001): ComCom checks and the return confirmation per period, with a light and a link each. */
function ComcomChecks({ results, pick, go }: { results: Results; pick: VersionPick; go?: ((tab: string) => void) | undefined }) {
  const periods = useMemo(() => checksFor(results.comcom_checks, results.confirmation, pick.version), [results.comcom_checks, results.confirmation, pick.version]);
  const open = (to: CheckLink) => {
    if (!go) return;
    if ("dataset" in to) return go(`ds:${to.dataset}`);
    go("settings");
    setTimeout(() => {
      const el = typeof document === "undefined" ? null : document.getElementById(settingFieldId(to.setting));
      el?.scrollIntoView({ block: "center" });
      el?.querySelector<HTMLElement>("input, select")?.focus();
    }, 50);
  };
  if (!periods.length) return <p className="hint">No checks for {pick.version}: checks are run for priced versions only.</p>;
  const csv = () => {
    const head = ["Period", "Check", "Topic", "ComCom expects", "Model uses", "Status", "Why", "Set by"];
    const q = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const lines = periods.flatMap((p) => p.rows.map((r) => [p.period, r.check, r.topic, r.expects, r.uses, r.status, r.why ?? "", r.setBy.map((s) => s.label).join("; ")].map(q).join(",")));
    download(`ComCom checks ${pick.version}.csv`, [head.join(","), ...lines].join("\n"));
  };
  return (
    <section className="panel checks">
      <About>How {pick.version}'s treatments line up with the Commerce Commission's price-setting disclosure (ID pricing template, schedules 18 and 19), and proof that the prices earn the allowed return. Green is aligned, amber is allowed but needs explaining in the template's Commentary, red differs, grey is for the record.</About>
      {periods.map((p) => (
        <div key={p.period}>
          <h3>{p.period} <span className="badge">{checksSummary(p.rows)}</span></h3>
          <table className="numbers checks-table">
            <thead><tr><th>Status</th><th>Check</th><th>ComCom expects</th><th>Model uses</th><th>Set by</th></tr></thead>
            <tbody>
              {p.rows.map((r) => (
                <tr key={r.check}>
                  <td><span className={`light ${r.light}`} aria-hidden="true" /> {LIGHT_WORD[r.light]}</td>
                  <td><strong>{r.topic}</strong> <span className="badge">{r.check}</span>{r.why && <div className="why">{r.why}</div>}{r.light === "amber" && <ReasonNote k={reasonKey.check(pick.version, p.period, r.check)} label={r.topic} />}</td>
                  <td>{r.expects}</td>
                  <td>{r.uses}</td>
                  <td>{r.setBy.map((s) => <button key={s.label} className="link" disabled={!go} onClick={() => open(s.opens)}>{s.label}</button>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <JudgementReasons version={pick.version} />
      <div className="row"><span className="spacer" /><button onClick={csv}>Export CSV</button></div>
    </section>
  );
}

/**
 * The search, filters and Collapse all above a register of projects (UI-PROJ-006, UI-PROJ-007), with the projects they
 * keep and the plans folded away. `extra` stands before the filters.
 */
function useRegisterTools(all: ProjectRegister | null, table: Table | undefined, extra?: ReactNode) {
  const phone = usePhone();
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Record<string, string[]>>({});
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const defs = useMemo(() => (all ? registerFilterDefs(all) : []), [all]);
  const live = useMemo(() => liveFilters(defs, filters), [defs, filters]);
  const reg = useMemo(() => all && filterRegister(all, search, live), [all, search, live]);
  const plans = reg ? registerByPlan(reg).map((g) => g.plan) : [];
  const allFolded = plans.every((p) => folded.has(p));
  const tools = (
    <div className="register-tools">
      {/* A search opens every plan, so nothing it finds is folded away. */}
      <input type="search" aria-label="Search projects" placeholder="Search" value={search} onChange={(e) => { setSearch(e.target.value); setFolded(new Set()); }} />
      {extra}
      {phone && plans.length > 1 && <button onClick={() => setFolded(new Set(allFolded ? [] : plans))}>{allFolded ? "Expand all" : "Collapse all"}</button>}
      {table && all && all.lines.length > 1 && (
        <FilterBar
          table={table}
          defs={defs}
          filters={live}
          onFilter={(column, on) => setFilters(on ? { ...live, [column]: on } : Object.fromEntries(Object.entries(live).filter(([c]) => c !== column)))}
          onReset={() => setFilters({})}
        />
      )}
    </div>
  );
  const count = all && reg && reg.lines.length < all.lines.length && <p className="hint register-count">{reg.lines.length ? `${reg.lines.length} of ${all.lines.length} projects` : "No projects match."}</p>;
  const onFold = (plan: string) => setFolded(new Set(folded.has(plan) ? [...folded].filter((p) => p !== plan) : [...folded, plan]));
  return { reg, phone, tools, count, folded, onFold };
}

/**
 * The Projects tab's register (UI-PROJ-002): each capex project of the version with its assumptions as priced and the
 * level price per passenger it adds in each pricing period, largest spend first, with Export CSV; on a phone, compact
 * rows by plan (UI-PROJ-005) that fold (UI-PROJ-007). A search and filters narrow both, and the CSV (UI-PROJ-006).
 */
function ProjectRegisterView({ results, pick }: { results: Results; pick: VersionPick }) {
  const all = useMemo(() => projectRegister(results.project_impacts, results["input:capex"], results["input:asset_classes"], pick.version, results.allocation), [results.project_impacts, results["input:capex"], results["input:asset_classes"], pick.version, results.allocation]);
  const { reg, phone, tools, count, folded, onFold } = useRegisterTools(all, results.project_impacts);
  if (!all || !reg) return <p className="hint">No capex projects for {pick.version}: project impacts are worked out for priced versions with a capital plan and passenger traffic.</p>;
  const money = (v: string) => Number(v).toLocaleString("en-NZ", { maximumFractionDigits: 0 });
  const dollars = (v: string | null) => (v === null ? "" : `$${Number(v).toLocaleString("en-NZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  const head = ["Project", "Plan", "Status", "Spend ($000)", "Spent", "Commissioned", "Asset class", "Life (years)", "Pool", "Revaluation", "Opex a year ($000)", ...reg.periods.map((p) => `${p} per passenger ($)`)];
  const csv = () => {
    const q = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const lines = reg.lines.map((l) => [l.project, l.plan, l.status, l.spend, l.spent, l.commissioned, l.assetClass, l.life, l.pool, l.revaluation, l.opex, ...reg.periods.map((p) => l.perPassenger[p] ?? "")].map(q).join(","));
    download(`Projects ${pick.version}.csv`, [head.map(q).join(","), ...lines].join("\n"));
  };
  return (
    <section className="panel">
      <About>Each project on its own: its return, depreciation, tax and any opex it adds, less revaluation, for the part the charges carry, as a level price per passenger over each pricing period (before smoothing). A projects input file sets a project's status, class, life, pool, commissioning date, revaluation and the opex it adds; without one each project is priced as the capex file has it.</About>
      {tools}
      {count}
      {phone && <ProjectCards reg={reg} columns={pricedPeriods(all)} folded={folded} onFold={onFold} />}
      {/* Kept but not shown on a phone: the pack reads the register from it (GRA-PACK-004). */}
      <div className="table-wrap" hidden={phone}>
        <table className="numbers">
          <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>
            {reg.lines.map((l) => (
              <tr key={l.project}>
                <td><strong>{l.project}</strong>{l.description && <div className="why">{l.description}</div>}</td>
                <td>{l.plan}</td>
                <td>{l.status}</td>
                <td>{money(l.spend)}</td>
                <td>{l.spent}</td>
                <td>{l.commissioned}</td>
                <td>{l.assetClass}</td>
                <td>{l.life}</td>
                <td>{l.pool}</td>
                <td>{l.revaluation}</td>
                <td>{l.opex}</td>
                {reg.periods.map((p) => <td key={p}>{dollars(l.perPassenger[p] ?? null)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row"><span className="spacer" /><button onClick={csv}>Export CSV</button></div>
    </section>
  );
}

/**
 * Cashflow by project and Commissioned by project (UI-CAPPLAN-002): the capital plan laid out as the project register,
 * each project's amount in every year or pricing period under its plan.
 */
function ProjectSpendView({ results, pick, timing, options, onOptions }: { results: Results; pick: VersionPick; timing: CapexTiming; options?: ViewOptions | undefined; onOptions?: ((o: ViewOptions) => void) | undefined }) {
  const capex = results["input:capex"], yem = yearEndMonthOf(results.timegrid) ?? 6;
  const spend = useMemo(() => projectSpend(capex, results.project_impacts, results["input:asset_classes"], pick.version, timing, yem, results.allocation), [capex, results.project_impacts, results["input:asset_classes"], pick.version, timing, yem, results.allocation]);
  const [own, setOwn] = useState<ViewOptions>({});
  const opts = options ?? own;
  const by = opts.columns === "periods" ? "periods" : "years";
  const setBy = (columns: string) => (onOptions ? onOptions({ ...opts, columns }) : setOwn({ ...own, columns }));
  const columns = useMemo(() => (spend ? spendColumns(spend, by, pricingPeriodYears(results.average_price, pick.version)) : []), [spend, by, results.average_price, pick.version]);
  const swap = <select aria-label="Columns" value={by} onChange={(e) => setBy(e.target.value)}><option value="years">By year</option><option value="periods">By pricing period</option></select>;
  const { reg, phone, tools, count, folded, onFold } = useRegisterTools(spend?.register ?? null, capex, swap);
  if (!spend || !reg) return <p className="hint">{pick.version} has no capex projects.</p>;
  const figures = (lines: readonly ProjectLine[]) => [amountOf(spend, lines), ...columns.map((c) => amountOf(spend, lines, c))];
  const short = (v: string) => (Number(v) === 0 ? "\u2013" : shortSpend(v));
  const money = (v: string) => (Number(v) === 0 ? "\u2013" : Number(v).toLocaleString("en-NZ", { maximumFractionDigits: 0 }));
  const cells = (lines: readonly ProjectLine[]) => figures(lines).map((v, i) => <td key={i} className="num">{money(v)}</td>);
  const what = timing === "spend" ? "Cashflow" : "Commissioned";
  const csv = () => {
    const q = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const head = ["Project", "Plan", "Total ($000)", ...columns.map((c) => `${c.label} ($000)`)];
    download(`${what} by project ${pick.version}.csv`, [head, ...reg.lines.map((l) => [l.project, l.plan, ...figures([l])])].map((r) => r.map(q).join(",")).join("\n"));
  };
  return (
    <section className="panel">
      {tools}
      {count}
      {phone && <ProjectCards reg={reg} amounts={{ labels: columns.map((c) => c.label), of: (lines) => figures(lines).map(short) }} folded={folded} onFold={onFold} />}
      {/* Kept but not shown on a phone: the pack reads the table (GRA-PACK-004). */}
      <div className="table-wrap project-spend" hidden={phone}>
        <table className="numbers capital-plan">
          <caption>{what} by project, {pick.version}, $000</caption>
          <thead><tr><th>Project</th><th>Total</th>{columns.map((c) => <th key={c.label}>{c.label}</th>)}</tr></thead>
          <tbody>
            {registerByPlan(reg).map((g) => (
              <Fragment key={g.plan}>
                <tr className="total"><th scope="row"><b>{g.plan}</b></th>{cells(g.lines)}</tr>
                {g.lines.map((l) => <tr key={l.project}><th scope="row">{l.project}</th>{cells([l])}</tr>)}
              </Fragment>
            ))}
            <tr className="total"><th scope="row"><b>Total</b></th>{cells(reg.lines)}</tr>
          </tbody>
        </table>
      </div>
      <div className="row"><span className="spacer" /><button onClick={csv}>Export CSV</button></div>
    </section>
  );
}

/** UI-PROJ-003: the projects that add most to the price per passenger, a bar per pricing period. */
function ProjectPrice({ results, pick }: { results: Results; pick: VersionPick }) {
  // A phone has room for the five largest and the rest as one bar.
  const phone = usePhone();
  const { data, error } = useBuilt(() => projectPriceData(projectRegister(results.project_impacts, results["input:capex"], results["input:asset_classes"], pick.version), phone ? 5 : 15, phone), [results.project_impacts, results["input:capex"], results["input:asset_classes"], pick.version, phone]);
  return <ViewCard title={`Projects adding most to the price per passenger, ${pick.version}`} data={data} error={error} type="bar" unit="$ per passenger, level over each pricing period" decorate={horizontal} fold={false} x="Project" rows={phone ? 250 : 460} note="Each project on its own, before smoothing: the part of its revenue requirement the charges carry over the period, per passenger." />;
}

/** The Disclosure step (UI-SCHED-001): ComCom disclosure schedules S18 to S20 for the chosen version, laid out as in the template. */
function Disclosure({ results, pick }: { results: Results; pick: VersionPick }) {
  const [which, setWhich] = useState<ScheduleId>("S19");
  const schedule = SCHEDULES.find((s) => s.id === which)!;
  useDemand(schedule.node);
  const table = results[schedule.node];
  const periods = useMemo(() => scheduleFor(table, pick.version), [table, pick.version]);
  return (
    <section className="panel checks">
      <About>The Commerce Commission's price-setting disclosure templates (Airports ID pricing templates, 26 May 2026) filled from {pick.version}'s results. Line numbers are the template's rows; lines marked "model addition" are not in the template. The IRR uses the template's default dates (revenue 148 and expenditure 182 days before each year end), whatever timing the prices were set on.</About>
      <div className="row">
        <label>Schedule <select value={which} onChange={(e) => setWhich(e.target.value as ScheduleId)}>{SCHEDULES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <span className="spacer" />
        <button disabled={!periods.length} onClick={() => download(`${which} ${pick.version}.csv`, scheduleCsv(table, pick.version))}>Export CSV</button>
      </div>
      {!periods.length && <p className="hint">{table ? `No disclosure schedules for ${pick.version}: they are filled for priced versions only.` : "Building this table…"}</p>}
      {periods.map((p) => (
        <div key={p.period}>
          <h3>{p.period}</h3>
          <div className="table-scroll">
            <table className="numbers checks-table schedule-table">
              <thead><tr><th>Section</th><th>Line</th><th>Item</th>{p.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>
                {p.lines.map((l) => (
                  <tr key={`${l.section}|${l.line}|${l.item}`}>
                    <td>{l.section}</td><td>{l.line}</td><td>{l.item}</td>
                    {p.columns.map((c) => <td key={c}>{l.cells[c] ?? ""}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </section>
  );
}

/**
 * Each pricing period as one block over its own years (UI-INDEX-007): the years' bars drawn with no gap between them,
 * every other period a little paler, each period's total at the foot of its block, and the compared scenario's
 * total as a dashed step.
 */
function periodBlocks(periods: readonly { fys: string[] }[], compared: ChartData | null, name: string | null): Decorate {
  return (option, data, _height, width = 600) => {
    const year = (width - 60) / Math.max(1, data.categories.length);
    const of = data.categories.map((fy) => periods.findIndex((p) => p.fys.includes(fy)));
    // The period's price stands at the foot of its block, clear of the compared line: on its middle year, half a year on where it has an even number.
    const words = (i: number) => {
      const p = periods[of[i]!], first = p ? data.categories.indexOf(p.fys[0]!) : -1;
      if (!p || i !== first + Math.floor((p.fys.length - 1) / 2) || data.series.every((s) => s.values[i] === null)) return { show: false };
      const total = data.series.reduce((t, s) => t + Number(s.values[i] ?? 0), 0), room = year * p.fys.length;
      return { show: room >= 14, onPhone: true, formatter: room >= 44 ? dollars(total) : `${room >= 24 ? "$" : ""}${Math.round(total)}`, position: "insideBottom", distance: 6, offset: [p.fys.length % 2 ? 0 : year / 2, 0], ...LABEL_STYLE, color: "#fff", textBorderWidth: 0, fontWeight: "bold" };
    };
    const bars = seriesList(option).filter((s) => !(s.silent === true && String(s.name).startsWith("Total"))).map((s, k) => ({
      ...s, barCategoryGap: "0%", barWidth: "100%", barMaxWidth: undefined,
      data: (s.data as unknown[]).map((d, i) => ({ value: d !== null && typeof d === "object" ? (d as { value: unknown }).value : d, itemStyle: { opacity: of[i]! % 2 ? 0.88 : 1, borderWidth: 0 }, label: k === 0 ? words(i) : { show: false } })),
    }));
    const out = compared && name ? withComparedLine({ ...option, series: bars } as Option, data.categories, compared, name) : ({ ...option, series: bars } as Option);
    return { ...out, series: seriesList(out).map((s, i) => (i >= bars.length ? { ...s, step: "middle", symbol: "none" } : s)) } as Option;
  };
}

/** UI-INDEX-008: a row a period, the compared scenario's figure over the same years under each. */
function PeriodTable({ rows, pick }: { rows: readonly PeriodRow[]; pick: VersionPick }) {
  const called = useContext(ChartExportContext).names, names = called?.of ?? ((n: string) => n);
  const compared = pick.baseline && pick.baseline !== pick.version ? pick.baseline : null;
  const pct = (v: number, places = 1) => `${(v * 100).toFixed(places)}%`;
  const COLUMNS: [string, (f: PeriodFigures) => string][] = [
    ["Average price", (f) => (f.price === null ? "–" : `$${f.price.toFixed(2)}`)],
    ["Change", (f) => (f.change === null ? "–" : `${f.change > 0 ? "+" : ""}${pct(f.change)}`)],
    ["Passenger revenue, $m", (f) => (f.revenue === null ? "–" : f.revenue.toFixed(1))],
    ["Passengers a year, m", (f) => (f.passengers === null ? "–" : f.passengers.toFixed(2))],
    ["New assets, $m", (f) => (f.assets === null ? "–" : f.assets.toFixed(1))],
    ["WACC", (f) => (f.wacc === null ? "–" : pct(f.wacc.low, 2) === pct(f.wacc.high, 2) ? pct(f.wacc.low, 2) : `${pct(f.wacc.low, 2)}–${pct(f.wacc.high, 2)}`)],
  ];
  return (
    <div className="table-wrap">
      <table className="next-price-table period-table">
        <thead><tr><th><span title={pick.version} style={{ color: SHOWN }}>{names(pick.version)}</span>{compared && <small title={compared} style={{ color: COMPARED }}>{names(compared)}</small>}</th>{COLUMNS.map(([name]) => <th key={name}>{name}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.period}>
              <th scope="row">{r.period}<small>{r.first === r.last ? r.first : `${r.first}–${r.last}`}</small></th>
              {COLUMNS.map(([name, say]) => <td key={name}>{say(r.shown)}{r.compared && <small style={{ color: COMPARED }}>{say(r.compared)}</small>}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The average price in each pricing period and what it pays for (UI-INDEX-007), its figures behind the table button (UI-INDEX-008). */
function PricingPeriods({ results, pick }: { results: Results; pick: VersionPick }) {
  const { average_price, building_blocks, prices } = results, baseline = pick.baseline && pick.baseline !== pick.version ? pick.baseline : null;
  const data = useMemo(() => periodPriceData(results, pick.version), [average_price, building_blocks, prices, pick.version]);
  const decorate = useMemo(() => periodBlocks(pricingPeriodYears(average_price, pick.version), baseline ? periodPriceData(results, baseline) : null, baseline), [average_price, building_blocks, prices, pick.version, baseline]);
  const rows = useMemo(() => periodRows(results, pick.version, baseline), [average_price, results.asset_totals, results["input:parameters"], pick.version, baseline]);
  return <ViewCard title={`Average price by pricing period, ${pick.version}`} type="stacked" unit="$ per passenger" fold={false} data={data} decorate={decorate} table={<PeriodTable rows={rows} pick={pick} />} note="The passenger charges' revenue over each period, divided by its passengers, and split as the revenue the charges' end points need over the same years. Charges on aircraft are not in it." />;
}

/** A story step's ready-made view, by name (UI-STORY-001). */
/** What the wash-up charts are drawn from (UI-WASHUP-001). */
const WASHUP_NOTE = (_results: Readonly<Record<string, Table>>) =>
  "Each wash-up in the washups input file, this version against the version it is compared with (what was priced), carried to the start of the next period. Positive is a refund to airlines. Without a washups file there is nothing to draw.";

export function StoryView({ name, results, pick, runMixes, versioned = [], onSaveWhatIf, onUseWacc, yearEndMonth, go, waccScenarios, nzRegulation = true, options, onOptions, timeline, onTimeline }: { name: ViewName; options?: ViewOptions | undefined; onOptions?: ((o: ViewOptions) => void) | undefined; timeline?: readonly TimelineStep[] | undefined; onTimeline?: ((steps: TimelineStep[]) => void) | undefined; results: Results; pick: VersionPick; runMixes?: RunMixes | undefined; versioned?: string[]; onSaveWhatIf?: SaveWhatIf | undefined; onUseWacc?: UseWacc | undefined; yearEndMonth?: number | undefined; go?: ((tab: string) => void) | undefined; waccScenarios?: readonly (readonly string[])[] | undefined; nzRegulation?: boolean | undefined }) {
  const p = { results, pick };
  switch (name) {
    case "trafficChange": return <TrafficChange {...p} />;
    case "movements": return <Movements {...p} />;
    case "opexByDivision": return <OpexByDivision {...p} />;
    case "opexShare": return <OpexShare {...p} />;
    case "opexPerPassenger": return <OpexPerPassenger {...p} />;
    case "opexBridge": return <VersionBridge {...p} kind="opex" />;
    case "opexBreakdown": return <OpexSunburst {...p} options={options} onOptions={onOptions} />;
    case "capexByGroup": return <CapexByGroup {...p} />;
    case "capexByProject": return <><CapexByProject {...p} /><LargestProjects {...p} /></>;
    case "capexPax": return <CapexPax {...p} runMixes={runMixes} versioned={versioned} />;
    case "capexMoved": return <><CapexMoved {...p} /><VersionBridge {...p} kind="capex" /></>;
    case "assetClasses": return <AssetClasses {...p} />;
    case "assetRoll": return <AssetRoll {...p} />;
    case "poolSplit": return <AllocationStep {...p} which="split" />;
    case "poolPricedShare": return <AllocationStep {...p} which="share" />;
    case "poolShareYear": return <AllocationStep {...p} which="shareYear" />;
    case "poolCarries": return <AllocationStep {...p} which="carries" only={POOL_OPEX} />;
    case "poolCarriesAssets": return <AllocationStep {...p} which="carries" only={POOL_ASSETS} />;
    case "aeroShare": return <AeroShare {...p} only="Opex" />;
    case "aeroShareAssets": return <AeroShare {...p} only="Asset base" />;
    case "chargeCosts": return <ChargeCosts {...p} measure="Opex" />;
    case "assetsByCharge": return <ChargeCosts {...p} measure="Asset base" />;
    case "requiredRevenue": return <RequiredRevenue {...p} />;
    case "revenueBilled": return <RevenueBilled {...p} />;
    case "revenueSplit": return <RevenueSplit {...p} />;
    case "yearByCharge": return <YearByChargeView {...p} options={options} onOptions={onOptions} />;
    case "cashFigures": return <CashFigures {...p} />;
    case "pricingPeriods": return <PricingPeriods {...p} />;
    case "parameters": {
      const table = results["input:parameters"];
      return table ? <ParametersView table={table} node="input:parameters" /> : <p className="hint">No parameters in this model.</p>;
    }
    case "pricePath": return <PricePath {...p} />;
    case "averagePrice": return <AveragePrice {...p} />;
    case "categoryPrices": return <CategoryPrices {...p} options={options} onOptions={onOptions} />;
    case "capexEffect": return <CapexEffect {...p} runMixes={runMixes} versioned={versioned} />;
    case "capexWhatIf": return <CapexWhatIf {...p} runMixes={runMixes} versioned={versioned} onSaveWhatIf={onSaveWhatIf} />;
    case "comcomChecks": return <ComcomChecks {...p} go={go} />;
    // NZ regulation off (UI-SET-003): no disclosure schedules, and the WACC calculator without the Commission's columns or B2 rates.
    case "disclosure": return nzRegulation ? <Disclosure {...p} /> : <p className="hint">The Commerce Commission's disclosure schedules are for New Zealand airports. Turn NZ regulation on in Settings to show them.</p>;
    case "waccCalculator": return <WaccCalculator {...p} onUseWacc={onUseWacc} yearEndMonth={yearEndMonth} scenarios={waccScenarios} nz={nzRegulation} />;
    case "waccByYear": return <ViewCard title={`WACC by year, ${pick.version}`} type="line" unit="rate" data={waccByYearData(results["input:parameters"], results.average_price, pick.version)} note="Each year's own WACC, else the version's WACC for all years. Work one out on WACC scenarios." />;
    case "periodRevenue": return <ViewCard title={`Revenue requirement by pricing period, ${pick.version}`} type="bar" x="Period" data={periodRevenueData(results.building_blocks, results.average_price, pricedEndPoints(results.prices), pick.version)} note="The revenue requirement of the priced end points, summed over each period's years." />;
    case "escalatorRates": return <ViewCard title={`Escalator rates, ${pick.version}`} type="line" unit="rate" fold={false} data={escalatorRateData(results.escalator_rates, pick.version)} note="Each escalator's growth each year: CPI, each traffic measure, and any from the escalators file or named in Settings. A gap is a year it cannot be worked out, e.g. past the traffic forecast." />;
    case "escalatorIndex": return <ViewCard title={`Escalator indices, ${pick.version}`} type="line" unit="index" fold={false} data={escalatorIndexData(results.escalator_rates, pick.version)} note="Each escalator compounded from 1 in the year before its first rate, so 1.25 means a forecast grown by it is 25% higher by that year." />;
    case "revaluationByClass": { const d = assetLivesData(results.asset_lives, pick.version, "Revaluation", "Class group"); return <ViewCard title={`Revaluation by class group, ${pick.version}`} type="stacked" unit={d?.unit ?? undefined} data={d} note="The revaluation added to the asset base each year, existing assets and the capital plan together. A revaluations input file sets which index revalues each part, how, and in which years." />; }
    case "revaluationRate": { const d = assetLivesData(results.asset_lives, pick.version, "Revaluation rate", "Class group"); return <ViewCard title={`Revaluation rate by class group, ${pick.version}`} type="line" unit={d?.unit ?? undefined} data={d} note="Each class group's revaluation over the value it was worked on, so classes on different indices show their own rates; a gap is a year nothing in it is revalued." />; }
    case "depreciationByClass": { const d = assetLivesData(results.asset_lives, pick.version, "Depreciation", "Class group"); return <ViewCard title={`Depreciation by class group, ${pick.version}`} type="stacked" unit={d?.unit ?? undefined} data={d} note="The depreciation of existing assets and the capital plan each year." />; }
    case "livesEnding": { const d = assetLivesData(results.asset_lives, pick.version, "Gross value ending", "Class group"); return <ViewCard title={`Gross value reaching end of life, ${pick.version}`} type="stacked" unit={d?.unit ?? undefined} data={d} note="The gross value in service of the assets whose useful life runs out in the year: a guide to what may need replacing. Assets reaching end of life lists how many." />; }
    case "usefulLifeByClass": { const d = assetLivesData(results.asset_lives, pick.version, "Average useful life", "Class group"); return <ViewCard title={`Average useful life by class group, ${pick.version}`} type="line" unit={d?.unit ?? undefined} data={d} note="Each class's useful life, averaged over the assets still being depreciated, weighted by their gross value in service." />; }
    case "usefulLifeByPool": { const d = assetLivesData(results.asset_lives, pick.version, "Average useful life", "Pool"); return <ViewCard title={`Average useful life by pool, ${pick.version}`} type="line" unit={d?.unit ?? undefined} data={d} note="Useful lives averaged over each pool's assets still being depreciated, weighted by their gross value in service." />; }
    case "remainingLifeByClass": { const d = assetLivesData(results.asset_lives, pick.version, "Average remaining life", "Class group"); return <ViewCard title={`Average remaining life by class group, ${pick.version}`} type="line" unit={d?.unit ?? undefined} data={d} note="Years of depreciation left at the start of each year, averaged over the assets still being depreciated and weighted by their gross value in service." />; }
    case "remainingLifeByPool": { const d = assetLivesData(results.asset_lives, pick.version, "Average remaining life", "Pool"); return <ViewCard title={`Average remaining life by pool, ${pick.version}`} type="line" unit={d?.unit ?? undefined} data={d} note="Years of depreciation left at the start of each year in each pool, weighted by gross value in service." />; }
    case "washupsByPeriod": return <ViewCard title={`Wash-ups carried to the next period, ${pick.version}`} type="stacked" x="Period" unit="$000" data={washupPeriodData(results, pick.version)} note={WASHUP_NOTE(results)} />;
    case "washupsByYear": return <ViewCard title={`Wash-ups by year earned, ${pick.version}`} type="stacked" unit="$000" data={washupYearData(results, pick.version)} note="Each year's revenue collected beyond (or short of) what was priced, after the wash-up's trigger, share, direction and limits, before carrying to the next period. Positive is a refund to airlines." />;
    case "washupPayments": return <ViewCard title={`Wash-up payments by year paid, ${pick.version}`} type="stacked" unit="$000" data={washupPaymentData(results, pick.version)} note="When each wash-up is paid: at the start of the next period, spread over it, or the year after each year, as the washups file's Paid says. Positive is a refund to airlines." />;
    case "washupPrices": return <ViewCard title={`Price change from wash-up payments, ${pick.version}`} type="line" unit="$ per unit of basis" data={washupPriceData(results, pick.version)} note={results.washup_payments ? "Every wash-up's payment in a year over that year's volume, for each charge: a refund lowers the price. Years past the traffic forecast have no volume and are left out." : "Needs a washups input file: it gives each wash-up's payment timing."} />;
    case "disposalsByClass": { const d = assetLivesData(results.asset_lives, pick.version, "Disposals", "Class group"); return <ViewCard title={`Disposals by class group, ${pick.version}`} type="stacked" unit={d?.unit ?? undefined} data={d} note="The value assets leave the asset base at when sold, scrapped or demolished: their opening value less that year's depreciation, not revalued that year. A disposals input file names what leaves, when, how much of it and for what; the asset register's Disposal date takes all of an asset." />; }
    case "disposalGain": { const d = disposalSaleData(results.asset_lives, pick.version); return <ViewCard title={`Disposals, sale proceeds and gain or loss, ${pick.version}`} type="bar" unit={d?.unit ?? undefined} data={d} note="Each year with a disposal: the value it left the asset base at, what it sold for, and the difference. A gain or loss is only counted on a sale to another party, not to a related party or another regulated supplier, and not where the disposals file gives no proceeds. Proceeds do not change prices: the asset base falls by the value disposed of." />; }
    case "assumptions": return <Assumptions {...p} go={go} />;
    case "projectRegister": return <ProjectRegisterView {...p} />;
    case "airportDrawing": return <AirportDrawingView />;
    case "modelRows": return <ModelRowsView {...p} />;
    case "waccBuildUp": return <WaccBuildUpView {...p} />;
    case "explainer": return <ExplainerView {...p} options={options} onOptions={onOptions} />;
    case "timeline": return <TimelineView steps={timeline ?? []} onSteps={onTimeline} />;
    case "capitalPlan": return <CapitalPlanView {...p} options={options} onOptions={onOptions} />;
    case "projectCashflow": return <ProjectSpendView {...p} timing="spend" options={options} onOptions={onOptions} />;
    case "projectCommissioned": return <ProjectSpendView {...p} timing="commissioning" options={options} onOptions={onOptions} />;
    case "projectPrice": return <ProjectPrice {...p} />;
    case "projectTest": return <ProjectTest {...p} runMixes={runMixes} />;
    case "changeCapex": return <ChangeTableView {...p} kind="capex" options={options} onOptions={onOptions} />;
    case "changeOpex": return <ChangeTableView {...p} kind="opex" options={options} onOptions={onOptions} />;
    case "changeTraffic": return <ChangeTableView {...p} kind="traffic" options={options} onOptions={onOptions} />;
    case "changeAllocation": return <ChangeTableView {...p} kind="allocation" options={options} onOptions={onOptions} />;
    case "whyMoved": return <WhyMoved {...p} go={go} />;
    case "pricingBridge": return <PricingBridgeView {...p} runMixes={runMixes} versioned={versioned} options={options} onOptions={onOptions} />;
  }
}
