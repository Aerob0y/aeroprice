/**
 * The named views from the chart catalogue, each a ready-made chart on the engine's results with its own small set of
 * controls, drawn as story steps (`../story.ts`). One version bar applies to every view. Each view keeps Export CSV and
 * Show numbers, so its sums can be checked.
 */
import type { ModelState } from "../../contracts/state.js";
import { useDemand } from "../demand.js";
import { WaccCalculator, type UseWacc } from "./WaccCalculator.js";
import { SettingWhatIf } from "./Decision.js";
import { escalatorLines, settingRows, type PricingAssumptions } from "../../graphing/pricingSettings.js";
import { escalatorIndexData, assetLivesData, escalatorRateData, periodRevenueData, waccByYearData } from "../../graphing/indexViews.js";
import { Glossed } from "./Glossary.js";
import type * as echarts from "echarts";
import DecimalBase from "decimal.js";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { ChartData, ChartSpec } from "../../contracts/chart.js";
import type { Table } from "../../contracts/table.js";
import { aggregate, drillState, naturalSort, toCsv } from "../../graphing/aggregate.js";
import { capexGroupChangeSpec, capexGroupSpec, capexTimingTable, categoryBridgeData, pricesInYearSpec, yearEndMonthOf, type CapexTiming, capexMovedData, FALL, MOVED_THRESHOLD, RISE, TOTAL, washupMovedData, changeSpec, POOL_ASSETS, POOL_OPEX, poolCarriesData, poolRoutes, poolSplitSpec, pricedSharePoolSpec, assetClassSpec, assetClassTable, assetRollData, averagePriceSpec, buildingBlocksData, CASH_NET, cashFiguresCsv, cashFiguresData, revenueBilledSpec, CLOSING, needsOwnAxis, NEW_CAPEX, OPENING, capexProjectsData, capexTotalData, labelFits, largestProjectsData, MAJOR_PROJECT, distinctValues, movementsData, PAX_PER_MOVEMENT, OPEX_REAL, opexPerPassengerData, opexShareSpec, opexSpec, PER_PAX_REAL, periodCallouts, periodStarts, pricedEndPoints, pricePathSpec, REQUIREMENT, type VersionPick, AERO_MEASURES, aeroShareData, chargeCostsSpec, PRICED_PART, assetWaterfallData, pricingPeriodYears } from "../../graphing/views.js";
import { Chart, OTHER_COLOUR, SERIES_COLOURS } from "./Chart.js";
import { JudgementReasons, ReasonNote } from "./Reasons.js";
import { reasonKey } from "../reasons.js";
import { BACKGROUND_GREYS, INK, SERIES } from "../theme.js";
import type { RunMix, MixedRun } from "../../contracts/run.js";
import { averagePriceMeasure, BRIDGE_FALL, BRIDGE_RISE, BRIDGE_TOTAL, bridgeData, bridgeRuns, CAPEX_EFFECT, capexPaxData, capexPaxRuns, chargePriceMeasure, PASSENGER_EFFECT } from "../../graphing/bridge.js";
import type { RunMixes } from "../useEngine.js";
import { defaultVersionPick, type ViewName } from "../story.js";
import { ParametersView } from "./ParametersView.js";
import { Assumptions } from "./Assumptions.js";
import { DEFAULT_SIZES, SENS_DOWN, SENS_UP, sensitivityRuns, tornadoData } from "../../graphing/sensitivity.js";
import { capexTargets, noEdits, WHAT_IF, whatIfData, whatIfRuns } from "../../graphing/capexWhatIf.js";
import { wholePlanEdits, withoutPlanData, withoutPlanRuns, WITHOUT_PLAN } from "../../graphing/withoutPlan.js";
import { capexEffects, effectRuns, INTERACTION, rankedEffects, type EffectLevel } from "../../graphing/capexEffect.js";
import { capexEditLabel, type CapexEdit } from "../../contracts/run.js";
import { checksFor, checksSummary, settingFieldId, type CheckLink } from "../checks.js";
import { airlineChanges, airlinePaidSpec, airlineYears } from "../../graphing/airlines.js";
import { SCHEDULES, scheduleCsv, scheduleFor, type ScheduleId } from "../schedules.js";
import { inputChoices, pricingGroups, type PickGroup } from "../pricings.js";
import { comparedVersions, comparisonYears, requirementBridgeData, sideBySide, TOTAL_REVENUE } from "../../graphing/scenarios.js";

type Results = Readonly<Record<string, Table>>;
type Option = echarts.EChartsOption;
export type Decorate = (option: Option, data: ChartData) => Option;

const fmt = (v: string | null) => (v === null ? "" : Number(v).toLocaleString("en-NZ", { maximumFractionDigits: 2 }));
const seriesList = (o: Option) => (Array.isArray(o.series) ? o.series : o.series ? [o.series] : []) as Record<string, unknown>[];

/**
 * Period boundaries (GRA-PRICE-002): a dotted vertical line at the first year of each pricing period, labelled with the
 * period's name, on the first series so it is drawn once.
 */
export function withPeriodMarks(starts: { period: string; at: string }[]): Decorate {
  return (option, data) => {
    const marks = starts.filter((s) => data.categories.includes(s.at));
    if (!marks.length) return option;
    const series = seriesList(option).map((s, i) =>
      i === 0
        ? {
            ...s,
            markLine: {
              silent: true,
              symbol: "none",
              lineStyle: { type: "dotted", color: INK.muted, width: 1 },
              label: { position: "end", color: INK.muted, formatter: (p: { name?: string }) => p.name ?? "" },
              data: marks.map((m) => ({ xAxis: m.at, name: m.period })),
            },
          }
        : s,
    );
    // Room above the plot for the period names, so they never sit on the subtitle (GRA-PRICE-002).
    const grid = option.grid as { top?: number } | undefined;
    return { ...option, series, grid: { ...grid, top: Math.max(grid?.top ?? 0, 80) } } as Option;
  };
}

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
      const label = (v: number, year: string) => {
        const lines = said.get(year);
        if (!lines) return { show: true, position: "top", formatter: () => money(v) };
        return {
          show: true, position: "top", distance: 8, align: "center", lineHeight: 15,
          backgroundColor: "#ffffff", borderColor: INK.muted, borderWidth: 1, borderRadius: 3, padding: [4, 6],
          formatter: () => [money(v), ...lines].join("\n"),
        };
      };
      return {
        ...s,
        data: values.map((v, j) => (v !== null && (at.has(data.categories[j]!) || said.has(data.categories[j]!)) ? { value: v, label: label(v, data.categories[j]!) } : v)),
      };
    });
    return { ...marked, series } as Option;
  };
}

const dollars = (v: number) => `$${v.toFixed(2)}`;
/** Totals and requirement lines. */
const DARK = INK.offBlack;

/** Apply several decorations in order. */
const chain = (...steps: Decorate[]): Decorate => (option, data) => steps.reduce((o, d) => d(o, data), option);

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
  height?: number;
  /** Shown under the chart (e.g. a small table). */
  extra?: ReactNode;
}) {
  const [numbers, setNumbers] = useState(false);
  const { data } = props;
  return (
    <section className="panel view">
      {props.controls && <div className="controls">{props.controls}</div>}
      {props.error && <div className="issue error">{props.error}</div>}
      {!data && !props.error && <p className="hint">No results for this view yet.</p>}
      {data && (
        <Chart data={data} type={props.type} title={props.title} unit={props.unit} decorate={props.decorate} fold={props.fold ?? true} onPick={props.onPick} height={props.height ?? 380} />
      )}
      {data && props.extra}
      {props.note && <p className="hint"><Glossed text={props.note} /></p>}
      {data && (
        <div className="actions">
          <button onClick={() => download(`${props.title}.csv`, toCsv(data, props.x ?? "FY"))}>Export CSV</button>
          <button onClick={() => setNumbers(!numbers)}>{numbers ? "Hide numbers" : "Show numbers"}</button>
        </div>
      )}
      {numbers && data && <Numbers data={data} />}
    </section>
  );
}

function Numbers({ data }: { data: ChartData }) {
  return (
    <div className="table-wrap">
      <table className="numbers">
        <thead>
          <tr>
            <th>{data.seriesColumn ?? ""}</th>
            {data.versions && <th>Version</th>}
            {data.categories.map((c) => <th key={c}>{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {data.series.map((s) => (
            <tr key={s.name}>
              <td>{s.group ?? s.name}</td>
              {data.versions && <td>{s.version}</td>}
              {s.values.map((v, i) => <td key={i} className="num">{fmt(v)}</td>)}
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
  const decorate = useMemo(() => (table ? withPeriodMarks(periodStarts(table)) : undefined), [table]);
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

const signedDollars = (v: number) => `${v > 0 ? "+" : v < 0 ? "-" : ""}$${Math.abs(v).toFixed(Math.abs(v) < 0.01 && v !== 0 ? 4 : 2)}`;

/**
 * C05 drawing: a waterfall. The first and last bars (series "Price") are totals from zero in a dark colour; each step
 * floats on an invisible base from the level before it to the level after it, rises and falls in their own colours,
 * with signed labels and no legend.
 */
export const bridgeDecorate: Decorate = (option, data) => waterfallDecorate(dollars, signedDollars)(option, data);

/** A waterfall drawing with its own label formats (the C05 price bridge in $, the requirement bridge in $m). */
export const waterfallDecorate = (total: (v: number) => string, step: (v: number) => string): Decorate => (option, data) => {
  const valueOf = (name: string, i: number) => {
    const v = data.series.find((s) => s.name === name)?.values[i];
    return v === null || v === undefined ? null : Number(v);
  };
  let level = 0;
  const base: (number | null)[] = [];
  const heights = new Map<string, (number | null)[]>([[BRIDGE_TOTAL, []], [BRIDGE_RISE, []], [BRIDGE_FALL, []]]);
  data.categories.forEach((_, i) => {
    const total = valueOf(BRIDGE_TOTAL, i);
    const step = valueOf(BRIDGE_RISE, i) ?? valueOf(BRIDGE_FALL, i);
    for (const h of heights.values()) h.push(null);
    if (total !== null) {
      level = total;
      base.push(0);
      heights.get(BRIDGE_TOTAL)![i] = total;
    } else if (step !== null) {
      base.push(Math.min(level, level + step));
      heights.get(step < 0 ? BRIDGE_FALL : BRIDGE_RISE)![i] = Math.abs(step);
      level += step;
    } else base.push(null);
  });
  const colours: Record<string, string> = { [BRIDGE_TOTAL]: DARK, [BRIDGE_RISE]: SERIES.teal, [BRIDGE_FALL]: SERIES.ochre };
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
          data: heights.get(name),
          itemStyle: { ...(s.itemStyle as object), color: colours[name], borderRadius: 0 },
          label: {
            show: true,
            position: "top",
            color: DARK,
            formatter: (p: { dataIndex: number }) => {
              const v = valueOf(name, p.dataIndex);
              return v === null ? "" : name === BRIDGE_TOTAL ? total(v) : step(v);
            },
          },
        };
      }),
  ];
  return {
    ...option,
    series,
    legend: { show: false },
    tooltip: {
      trigger: "item",
      formatter: (p: { seriesName?: string; dataIndex: number; name?: string }) => {
        const v = valueOf(String(p.seriesName), p.dataIndex);
        return v === null ? "" : `${escapeHtml(p.name ?? "")}: ${p.seriesName === BRIDGE_TOTAL ? total(v) : step(v)}`;
      },
    },
    xAxis: { ...(option.xAxis as object), axisLabel: { interval: 0, width: 110, overflow: "break" } },
    yAxis: { ...(option.yAxis as object), scale: true },
    dataZoom: [],
  } as Option;
};

const AVERAGE = "Average price per passenger";

interface MixViewProps {
  results: Results;
  pick: VersionPick;
  runMixes?: RunMixes | undefined;
  versioned: string[];
}

/** C05: why the price moved from the baseline to the chosen version, one cause at a time, on mixed runs. */
function PriceBridge({ results, pick, runMixes, versioned }: MixViewProps) {
  const charges = results.prices ? distinctValues(results.prices, "Charge") : [];
  const years = results.average_price ? distinctValues(results.average_price, "FY") : results.prices ? distinctValues(results.prices, "FY") : [];
  const [what, setWhat] = useState(AVERAGE);
  const [year, setYear] = useState("");
  const chosen = what === AVERAGE || charges.includes(what) ? what : AVERAGE;
  const fy = years.includes(year) ? year : (years[0] ?? "");
  const a = pick.baseline;
  const runs = useMemo(() => (a ? bridgeRuns(a, pick.version, versioned) : null), [a, pick.version, versioned]);
  const mixes = useMemo(() => (runs ? runs.map((r) => r.mix) : null), [runs]);
  const asked = useMixRuns(runMixes, "bridge", mixes, ["average_price", "prices"]);
  const { data, error } = useBuilt(() => {
    if (!runs || !asked.runs || !fy) return null;
    return bridgeData(runs, asked.runs.map((r) => r.results), chosen === AVERAGE ? averagePriceMeasure(fy) : chargePriceMeasure(chosen, fy), pick.version);
  }, [runs, asked.runs, chosen, fy, pick.version]);
  const hint = !runMixes ? "Mixed runs are not available here." : !a ? "Choose a baseline at the top: the bridge goes from the baseline's price to the chosen version's." : asked.busy ? "Running the model once per step…" : "";
  return (
    <ViewCard
      title="Price bridge"
      controls={
        <>
          <Pick label="Price" value={chosen} options={[AVERAGE, ...charges]} onChange={setWhat} />
          <Pick label="Year" value={fy} options={years} onChange={setYear} />
        </>
      }
      data={data}
      error={error ?? asked.error}
      type="stacked"
      unit={a ? `${chosen === AVERAGE ? "$ per passenger" : `$ per unit · ${chosen}`} · ${fy} · from ${a} to ${pick.version}, one cause at a time` : undefined}
      decorate={bridgeDecorate}
      fold={false}
      x="Step"
      note={data ? "Each step takes that input (and every one before it) from the chosen version and re-prices the model, so the size of a step depends on the order. The steps add up exactly to the change." : hint}
    />
  );
}

const effectText = (v: string | null) => (v === null ? "–" : signedDollars(Number(v)));
const dollarText = (v: string | null | undefined) => (v === null || v === undefined ? "–" : `$${Number(v).toFixed(2)}`);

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
      unit={b ? `$ per passenger · capex and traffic each from ${pick.version} or ${b}, everything else from ${pick.version} · grey: ${b} capex · dashed: ${b} traffic` : undefined}
      decorate={decorate}
      fold={false}
      extra={extra}
      note={built.data ? `${PASSENGER_EFFECT}: (${pick.version} capex, ${pick.version} traffic) less (${pick.version} capex, ${b} traffic). ${CAPEX_EFFECT}: (${pick.version} capex, ${pick.version} traffic) less (${b} capex, ${pick.version} traffic). The table shows the first year of each pricing period.` : hint}
    />
  );
}

// ---------------------------------------------------------------- Sensitivities (C30)

/**
 * C30 drawing: a tornado. Drivers down the side, largest swing on top, the change in price from the version's own as
 * horizontal bars either side of zero, driver down in ochre and up in teal, signed $ labels.
 */
export const tornadoDecorate: Decorate = (option, data) => {
  const colours: Record<string, string> = { [SENS_DOWN]: SERIES.ochre, [SENS_UP]: SERIES.teal };
  const series = data.series.map((s) => ({
    name: s.name,
    type: "bar",
    stack: "tornado",
    barMaxWidth: 36,
    data: [...s.values].reverse().map((v) => (v === null ? null : Number(v))),
    itemStyle: { color: colours[s.name], borderRadius: 0 },
    label: { show: true, position: "outside", color: DARK, formatter: (p: { value: number | null }) => (p.value === null ? "" : signedDollars(p.value)) },
  }));
  return {
    ...option,
    series,
    legend: { show: true, data: [SENS_DOWN, SENS_UP], bottom: 0 },
    tooltip: { trigger: "item", formatter: (p: { seriesName?: string; name?: string; value?: number }) => `${escapeHtml(p.name ?? "")}, ${escapeHtml(String(p.seriesName))}: ${signedDollars(Number(p.value ?? 0))}` },
    xAxis: { type: "value", axisLabel: { formatter: (v: number) => signedDollars(v) }, splitLine: { lineStyle: { color: BACKGROUND_GREYS[1] } } },
    yAxis: { type: "category", data: [...data.categories].reverse(), axisLabel: { interval: 0 } },
    dataZoom: [],
  } as Option;
};

const SENS_NODES = ["average_price"];

/** C30: average price per passenger with WACC, CPI and traffic each moved down and up, run in the background. */
function Sensitivity({ results, pick, runMixes }: MixViewProps) {
  const table = results.average_price;
  const years = table ? distinctValues({ ...table, rows: table.rows.filter((r) => r.Version === pick.version) }, "FY") : [];
  const starts = table ? periodStarts({ ...table, rows: table.rows.filter((r) => r.Version === pick.version) }).map((p) => p.at) : [];
  const [year, setYear] = useState("");
  const fy = years.includes(year) ? year : (starts.find((s) => years.includes(s)) ?? years[0] ?? "");
  const [stopped, setStopped] = useState<string | null>(null);
  const runs = useMemo(() => sensitivityRuns(pick.version, DEFAULT_SIZES), [pick.version]);
  const off = stopped === pick.version;
  const mixes = useMemo(() => (off ? null : runs.map((r) => r.mix)), [runs, off]);
  const asked = useMixRuns(runMixes, "sensitivity", mixes, SENS_NODES);
  const built = useMemo(() => {
    try {
      return { t: asked.runs && fy ? tornadoData(runs, asked.runs.map((r) => r.results), fy, DEFAULT_SIZES) : null, error: null };
    } catch (e) {
      return { t: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [runs, asked.runs, fy]);
  const stop = () => {
    setStopped(pick.version);
    // An empty request on the same channel stops the running one between runs (ENG-019).
    if (runMixes) void runMixes("sensitivity", [], []);
  };
  const hint = !runMixes ? "Mixed runs are not available here." : off ? "Stopped. Press Run to calculate the sensitivities." : asked.busy ? "Running the model seven times in the background…" : "";
  return (
    <ViewCard
      title="Sensitivities"
      controls={
        <>
          <Pick label="Year" value={fy} options={years} onChange={setYear} />
          {runMixes && (off ? <button onClick={() => setStopped(null)}>Run</button> : asked.busy ? <button onClick={stop}>Stop</button> : null)}
        </>
      }
      data={built.t?.data ?? null}
      error={built.error ?? asked.error}
      type="bar"
      unit={built.t ? `change in $ per passenger from ${pick.version}'s ${dollars(Number(built.t.base))} · ${fy}` : undefined}
      decorate={tornadoDecorate}
      fold={false}
      x="Driver"
      note={built.t ? `Each bar re-prices ${pick.version} with one input moved and everything else its own: WACC and CPI by ${Number(DEFAULT_SIZES.wacc) * 100} percentage point in every year, traffic by ${Number(DEFAULT_SIZES.traffic) * 100}% in every year. Nothing is saved. Entered revaluation rates are not moved by CPI.` : hint}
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
    yAxis: { type: "category", data: names, axisLabel: { interval: 0, width: 220, overflow: "truncate" } },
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
      height={Math.max(300, 28 * (built.data?.categories.length ?? 0) + 80)}
      extra={extra}
      note={built.data ? `Each bar is ${pick.version}'s price per passenger less the same version with that ${level.toLowerCase()}'s capex removed. Interaction is what the bars do not add up to against removing the whole plan at once. Nothing is saved. Capex paid for by landing charges moves landing prices, not the price per passenger.` : hint}
    />
  );
}

// ---------------------------------------------------------------- Prices with and without the capital plan (C33)

/** C33: the chosen version's average price per passenger with its capital plan and with the whole plan removed. */
function WithoutPlan({ results, pick, runMixes }: MixViewProps) {
  const edits = useMemo(() => wholePlanEdits(results["input:capex"], pick.version), [results, pick.version]);
  const runs = useMemo(() => (edits.length ? withoutPlanRuns(pick.version, edits) : null), [edits, pick.version]);
  const asked = useMixRuns(runMixes, "without-plan", runs, WHATIF_NODES);
  const { data, error } = useMemo(() => {
    try {
      return { data: asked.runs ? withoutPlanData(pick.version, asked.runs.map((r) => r.results)) : null, error: null };
    } catch (e) {
      return { data: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [asked.runs, pick.version]);
  const starts = results.average_price ? periodStarts({ ...results.average_price, rows: results.average_price.rows.filter((r) => r.Version === pick.version) }).map((p) => p.at) : [];
  const at = (fy: string) => data?.lines.categories.indexOf(fy) ?? -1;
  const cols = data ? (data.added.some((c) => starts.includes(c.fy)) ? starts.filter((s) => at(s) >= 0) : data.lines.categories) : [];
  const decorate = useMemo<Decorate>(() => (option) => {
    const series = seriesList(option).map((s) => (s.name === WITHOUT_PLAN ? { ...s, itemStyle: { color: OTHER_COLOUR }, lineStyle: { color: OTHER_COLOUR, width: 2, type: [8, 4] } } : { ...s, itemStyle: { color: SERIES.teal }, lineStyle: { color: SERIES.teal, width: 2 } }));
    return { ...option, series, yAxis: { ...(option.yAxis as object), scale: true } } as Option;
  }, []);
  const cell = (row: number, fy: string) => data?.lines.series[row]?.values[at(fy)] ?? null;
  const extra = data && (
    <div className="table-wrap">
      <table className="numbers">
        <thead><tr><th>$ per passenger, from</th>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>
          <tr><td>With the plan ({pick.version})</td>{cols.map((c) => <td key={c} className="num">{dollarText(cell(0, c))}</td>)}</tr>
          <tr><td>{WITHOUT_PLAN}</td>{cols.map((c) => <td key={c} className="num">{dollarText(cell(1, c))}</td>)}</tr>
          <tr><th>The plan adds</th>{cols.map((c) => <th key={c} className="num">{effectText(data.added.find((a) => a.fy === c)?.value ?? null)}</th>)}</tr>
        </tbody>
      </table>
    </div>
  );
  const hint = !runMixes ? "Mixed runs are not available here." : !edits.length ? `${pick.version} has no capex projects.` : asked.busy ? "Running the model twice in the background…" : "";
  return (
    <ViewCard
      title="Prices with and without the capital plan"
      data={data?.lines ?? null}
      error={error ?? asked.error}
      type="line"
      unit={data ? `$ per passenger · ${pick.version} in teal, without its capital plan dashed grey` : undefined}
      decorate={decorate}
      fold={false}
      extra={extra}
      note={data ? `The dashed line re-prices ${pick.version} with every capex project removed and everything else unchanged, so the gap is what the capital plan adds. Assets already in the base stay. Nothing is saved. Capex paid for by landing charges moves landing prices, not the price per passenger.` : hint}
    />
  );
}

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
            <span className="hint">{state?.atBottom ? " · lowest level" : " · click a bar to drill down"}</span>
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

/**
 * C12 drawing: wide bars, smaller projects hatched (ECharts decal), a major project's name inside its segment when it
 * fits (GRA-CAPEX-003), and a legend of groups only.
 */
function capexDecorate(minor: string[], plotHeight: number): Decorate {
  return (option, data) => {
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
          : values.map((v) => (v !== null && labelFits(v, tallest, plotHeight) ? { value: v, label: { show: true, position: "inside", color: textOn(colour), overflow: "truncate", width: 120, formatter: () => own.name } } : v)),
      };
    });
    const legend = { ...(option.legend as object), data: [...firstOfGroup.values(), ...data.series.filter((s) => !s.group).map((s) => s.name)], formatter: (n: string) => groupByName.get(n) ?? n };
    return { ...option, series, legend } as Option;
  };
}

/** C12: capex by year and project, major projects named, the rest of each group hatched; the baseline total dashed. */
function CapexByProject({ results, pick }: { results: Results; pick: VersionPick }) {
  const table = results["input:capex"];
  const [threshold, setThreshold] = useState(MAJOR_PROJECT);
  const height = 460;
  const plotHeight = height - 56 - 80;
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
  const minor = (data as { minor?: string[] } | null)?.minor ?? [];
  const decorate = useMemo(
    () => chain(capexDecorate(minor, plotHeight), withLines(pick.baseline ? [{ name: `Total (${pick.baseline})`, colour: DARK, dashed: true }] : [])),
    [minor.join("|"), plotHeight, pick.baseline], // eslint-disable-line react-hooks/exhaustive-deps
  );
  return (
    <ViewCard
      title="What's being built"
      controls={
        <label>
          Name projects from ($000)
          <input type="number" min="0" step="500" value={threshold} onChange={(e) => setThreshold(e.target.value)} style={{ width: "7em" }} />
        </label>
      }
      data={data}
      error={error}
      type="stacked"
      unit={`$000 by year of spend · ${pick.version} · colours: project group · hatched: smaller projects${pick.baseline ? " · dashed: baseline total" : ""}`}
      decorate={decorate}
      fold={false}
      height={height}
      note={`Projects of $${Number(threshold || MAJOR_PROJECT) / 1000}m or more over the years shown, or marked in an optional "Call out" column of capex, are named. Only years with capex are shown.`}
    />
  );
}

/** Horizontal bars: categories down the side, largest at the top, long names cut with an ellipsis. */
const horizontal: Decorate = (option) => {
  const cat = option.xAxis as Record<string, unknown>;
  const val = option.yAxis as Record<string, unknown>;
  return {
    ...option,
    xAxis: { ...val },
    yAxis: { ...cat, inverse: true, axisLabel: { width: 220, overflow: "truncate" } },
    dataZoom: [],
    grid: { ...(option.grid as object), bottom: 48 },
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
      height={460}
    />
  );
}

/** "+$1.6m" / "-$0.4m" from a $000 value, for the bar labels of C14. */
const signedMillions = (v: number) => `${v > 0 ? "+" : v < 0 ? "-" : ""}$${Math.abs(v / 1000).toLocaleString("en-NZ", { maximumFractionDigits: Math.abs(v) < 100 ? 3 : 1 })}m`;
const MOVED_COLOURS: Record<string, string> = { [FALL]: SERIES.ochre, [RISE]: SERIES.teal, [TOTAL]: DARK };

/**
 * C14 drawing: falls, rises and the total share one stack (one bar per category), each in its own colour, a signed
 * label on every bar, and the project names at the bottom of the plot so bars below zero do not hide them.
 */
export const movedDecorate: Decorate = (option) => {
  const series = seriesList(option).map((s) => {
    const colour = MOVED_COLOURS[String(s.name)];
    if (!colour) return s;
    return {
      ...s,
      stack: "moved",
      barMaxWidth: 48,
      itemStyle: { ...(s.itemStyle as object), color: colour, borderRadius: 0 },
      label: { show: true, position: "top", color: DARK, fontSize: 11, formatter: (p: { value?: unknown }) => (p.value === null || p.value === undefined ? "" : signedMillions(Number(p.value))) },
    };
  });
  const x = option.xAxis as Record<string, unknown>;
  return {
    ...option,
    series,
    xAxis: { ...x, axisLine: { ...(x.axisLine as object), onZero: false }, axisLabel: { interval: 0, rotate: 30, width: 200, overflow: "truncate" } },
    yAxis: { ...(option.yAxis as object), splitLine: { show: true, lineStyle: { color: INK.softRule } } },
    dataZoom: [],
  } as Option;
};

const PLAIN = "Capex amount";
const WASHED = "Value at next reset (wash-up)";

/**
 * C14: which projects' capex changed between this version and the baseline (plain difference of input:capex), or
 * each moved project's wash-up carried to the next reset (washup node), sorted low to high with a total bar.
 */
function CapexMoved({ results, pick }: { results: Results; pick: VersionPick }) {
  const capex = results["input:capex"];
  const washup = results.washup;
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
    : washed ? `${pick.version} washed up against ${washed.base ?? "its base"} · carried to ${washed.dueFrom.join(", ")}` : "";
  const hint = plain
    ? pick.baseline ? null : "Choose a baseline at the top to see which projects changed."
    : washup ? (washed ? null : `${pick.version} has no wash-up: it is not a priced version with a comparison base.`) : "No wash-up results (the model needs a versions dataset with parents).";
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
      height={460}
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
            <span className="hint">{state?.atBottom ? " · lowest level" : " · click a bar to drill down"}</span>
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
      height={Math.max(300, 120 + 36 * (data?.categories.length ?? 0))}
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
      height={Math.max(300, 120 + 48 * (data?.categories.length ?? 0))}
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

/** C08: traffic of the chosen version less the baseline, by year and market (or another split), negatives filled. */
const perMovement = (v: unknown) => (v === null || v === undefined ? "–" : `${Number(v).toLocaleString("en-NZ", { maximumFractionDigits: 1 })} passengers per movement`);

/** Passengers per movement on its own right axis, in passengers (not the movements' scale), with its own tooltip. */
const paxPerMovementAxis: Decorate = (option) => {
  const left = option.yAxis as object;
  const right = { type: "value", position: "right", splitLine: { show: false }, axisLine: { show: false }, axisLabel: { color: INK.muted, formatter: (v: number) => v.toLocaleString("en-NZ") } };
  const series = seriesList(option).map((s) => (String(s.name).startsWith(PAX_PER_MOVEMENT) ? { ...s, tooltip: { valueFormatter: perMovement } } : s));
  return { ...option, yAxis: [{ ...left }, right], series } as Option;
};

/** Traffic "Movements" step (GRA-TRAF-001): movements by market, passengers per movement as a line on the right axis. */
function Movements({ results, pick }: { results: Results; pick: VersionPick }) {
  const table = results["input:traffic"];
  const { data, error } = useBuilt(() => (table ? movementsData(table, pick) : null), [table, pick]);
  const baseLine = pick.baseline && pick.baseline !== pick.version ? `${PAX_PER_MOVEMENT} (${pick.baseline})` : null;
  const decorate = useMemo(
    () => chain(withLines([{ name: PAX_PER_MOVEMENT, colour: DARK, yAxisIndex: 1 }, ...(baseLine ? [{ name: baseLine, colour: DARK, dashed: true, yAxisIndex: 1 }] : [])]), paxPerMovementAxis),
    [baseLine],
  );
  return (
    <ViewCard
      title="Movements by market"
      data={data}
      error={error}
      type="stacked"
      unit={`movements · ${pick.version} · line: passengers per movement, right axis${baseLine ? ` · dashed: ${pick.baseline}` : ""}`}
      decorate={decorate}
      fold={false}
      note="Passengers per movement is the year's passengers over its movements: a rising line means larger or fuller aircraft."
    />
  );
}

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

const millions = (v: number) => `$${(v / 1000).toLocaleString("en-NZ", { maximumFractionDigits: 1 })}m`;
const ALL_YEARS = "";
const signedPercent = (v: string | null) => (v === null ? "–" : `${Number(v) > 0 ? "+" : ""}${(Number(v) * 100).toFixed(1)}%`);
const signedFmt = (v: string) => `${Number(v) > 0 ? "+" : ""}${fmt(v)}`;
const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** Step 5 (issue #3): a version beside its base, from the `comparison` node; prices and revenue, then what moved the requirement. */
function ScenarioComparison({ results, pick }: { results: Results; pick: VersionPick }) {
  const table = results.comparison;
  const pairs = useMemo(() => (table ? comparedVersions(table) : []), [table]);
  const [chosenVersion, setVersion] = useState("");
  const version = pairs.some((p) => p.version === chosenVersion) ? chosenVersion : ((pairs.find((p) => p.version === pick.version) ?? pairs[0])?.version ?? "");
  const base = pairs.find((p) => p.version === version)?.base ?? "";
  const years = useMemo(() => (table && version ? comparisonYears(table, version) : []), [table, version]);
  const [chosenFy, setFy] = useState("");
  const fy = years.includes(chosenFy) ? chosenFy : (years[0] ?? "");
  const rows = useMemo(() => (table && version && fy ? sideBySide(table, version, fy) : []), [table, version, fy]);
  const priced = useMemo(() => pricedEndPoints(results.prices), [results.prices]);
  const [bridgeYear, setBridgeYear] = useState(ALL_YEARS);
  const by = years.includes(bridgeYear) ? bridgeYear : ALL_YEARS;
  const bridge = useBuilt(
    () => (table && version ? requirementBridgeData(table, version, priced.length ? priced : null, by === ALL_YEARS ? null : [by]) : null),
    [table, version, priced, by],
  );
  const decorate = useMemo(() => waterfallDecorate(millions, signedMillions), []);
  if (!table) return null;
  if (!pairs.length) return <section className="panel view"><p className="hint">No version has a priced base to compare with yet.</p></section>;
  const exportCsv = () => {
    const head = ["Measure", "Charge", "Unit", base, version, "Difference", "% difference"];
    const body = rows.map((r) => [r.measure, r.item, r.unit, r.base, r.value, r.difference, r.percent ?? ""].map(csvCell).join(","));
    download(`scenario comparison ${version} vs ${base} ${fy}.csv`, [head.map(csvCell).join(","), ...body].join("\n"));
  };
  return (
    <>
      <section className="panel view">
        <div className="controls">
          <Pick label="Version" value={version} options={pairs.map((p) => p.version)} onChange={setVersion} />
          <Pick label="Year" value={fy} options={years} onChange={setFy} />
        </div>
        <p className="hint">{version} is compared with its base, {base}: its parent in versions, or the nearest priced ancestor.</p>
        <div className="table-wrap">
          <table className="numbers">
            <thead>
              <tr><th>Measure</th><th>Charge</th><th>Unit</th><th>{base}</th><th>{version}</th><th>Difference</th><th>% difference</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.measure}:${r.item}`} style={r.item === TOTAL_REVENUE ? { fontWeight: 600 } : undefined}>
                  <td>{r.measure}</td>
                  <td>{r.item}</td>
                  <td>{r.unit}</td>
                  <td className="num">{fmt(r.base)}</td>
                  <td className="num">{fmt(r.value)}</td>
                  <td className="num">{signedFmt(r.difference)}</td>
                  <td className="num">{signedPercent(r.percent)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="actions"><button onClick={exportCsv}>Export CSV</button></div>
      </section>
      <ViewCard
        title="What moved the revenue requirement"
        controls={<Pick label="Years" value={by} options={years} onChange={setBridgeYear} none="All years (sum)" />}
        data={bridge.data}
        error={bridge.error}
        type="stacked"
        x="Step"
        unit={`$000 · ${base} to ${version} · ${priced.length ? "priced end points" : "all end points"} · ${by === ALL_YEARS ? "all years" : by}`}
        decorate={decorate}
        fold={false}
        note="Each step is the change in one building block; the steps add exactly from the base's requirement to the version's. Revaluation and other revenue reduce the requirement."
      />
    </>
  );
}


// ---------------------------------------------------------------- Pack views: prices in a year, capex by group, version bridges (C27-C29)

/** The dimension columns a table can be split by: not Version, FY, End point or allocation steps. */
const splitColumns = (t: Table | undefined) =>
  t ? t.columns.filter((c) => c.role === "dimension" && !["Version", "FY", "Pool", "End point"].includes(c.name) && !c.name.startsWith("Step ")).map((c) => c.name) : [];

/** C29: each charge's price in one year, the versions side by side (GRA-PRICE-007). */
function PricesInYear({ results, pick }: { results: Results; pick: VersionPick }) {
  const table = results.prices;
  const hasPublished = !!results.published_charges;
  const [published, setPublished] = useState(false);
  const usePub = published && hasPublished;
  const source = usePub ? results.published_charges : table;
  const bases = source ? distinctValues(source, "Basis") : [];
  const [basis, setBasis] = useState("Passengers");
  const b = bases.includes(basis) ? basis : (bases[0] ?? basis);
  const years = source ? distinctValues(source, "FY") : [];
  const [fy, setFy] = useState("");
  const y = years.includes(fy) ? fy : (years[Math.min(years.length - 1, Math.floor(years.length / 2))] ?? "");
  const versions = source ? distinctValues(source, "Version") : [];
  const shown = useMemo(() => [pick.version, ...versions.filter((v) => v !== pick.version && (pick.baseline ? v === pick.baseline : true))].filter((v) => versions.includes(v)), [pick, versions.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  const spec = useMemo(() => pricesInYearSpec(shown, y, b, usePub), [shown, y, b, usePub]);
  const { data, error } = useAggregate(source, spec);
  return (
    <ViewCard
      title="Prices in one year"
      controls={
        <>
          <Pick label="Year" value={y} options={years} onChange={setFy} />
          <Pick label="Charged per" value={b} options={bases} onChange={setBasis} />
          {hasPublished && (
            <label className="check">
              <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />
              Published charges
            </label>
          )}
        </>
      }
      data={data}
      error={error}
      type="bar"
      x={usePub ? "Published charge" : "Charge"}
      unit={`$ per ${b === "Passengers" ? "passenger" : b === "MCTOW" ? "tonne MCTOW" : b === "Movements" ? "movement" : b} · ${y}`}
      note={pick.baseline ? `${pick.version} beside ${pick.baseline}.` : "Every version beside the chosen one; choose a baseline at the top to show just the two."}
    />
  );
}

/** What each airline pays (GRA-AIR-001, 002): $000 by airline in a year or a whole pricing period, with each airline's change. */
function AirlineCharges({ results, pick }: { results: Results; pick: VersionPick }) {
  const table = results.airline_charges;
  const years = table ? distinctValues(table, "FY") : [];
  const periods = table ? [...new Set(table.rows.filter((r) => r.Version === pick.version && r.Period !== null).map((r) => String(r.Period)))].sort(naturalSort) : [];
  const [choice, setChoice] = useState("");
  const c = [...periods, ...years].includes(choice) ? choice : (periods[0] ?? years[0] ?? "");
  const inYears = useMemo(() => (table ? airlineYears(table, pick.version, c) : []), [table, pick.version, c]);
  const spec = useMemo(() => airlinePaidSpec(pick, inYears), [pick, inYears]);
  const { data, error } = useAggregate(table, spec);
  const changes = useMemo(() => (table ? airlineChanges(table, pick, inYears) : null), [table, pick, inYears]);
  const span = inYears.length > 1 ? `${c} (${inYears[0]} to ${inYears[inYears.length - 1]})` : c;
  const base = pick.baseline && pick.baseline !== pick.version ? pick.baseline : null;
  if (!table) return <p className="hint">This model's traffic has no Airline column, so what each airline pays can't be shown.</p>;
  const extra = changes ? (
    <div className="table-wrap">
      <table className="numbers">
        <thead>
          <tr><th>$000 · {span}</th><th>{pick.version}</th>{base && <><th>{base}</th><th>Change</th><th>Change %</th></>}</tr>
        </thead>
        <tbody>
          {[...changes.airlines, changes.total].map((r) => (
            <tr key={r.airline} className={r.airline === "Total" ? "total" : undefined}>
              <td>{r.airline}</td>
              <td className="num">{fmt(r.paid)}</td>
              {base && <><td className="num">{fmt(r.before)}</td><td className="num">{r.change === null ? "–" : signedFmt(r.change)}</td><td className="num">{signedPercent(r.changePct)}</td></>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : null;
  return (
    <ViewCard
      title="What each airline pays"
      controls={<Pick label="Years" value={c} options={[...periods, ...years]} onChange={setChoice} />}
      data={data}
      error={error}
      type="bar"
      x="Airline"
      unit={`$000 · ${span} · all charges`}
      extra={extra}
      note={base ? `Each airline's charges under ${pick.version} beside ${base}: price times the airline's own passengers, movements or tonnes.` : "Each airline's charges: price times the airline's own passengers, movements or tonnes. Choose a version to compare with at the top to see each airline's change."}
    />
  );
}

/** C27: capex by group, counted when spent or when commissioned, all or the part allocated to priced end points, with the change from the baseline. */
function CapexByGroup({ results, pick }: { results: Results; pick: VersionPick }) {
  const [timing, setTiming] = useState<CapexTiming>("commissioning");
  const [scope, setScope] = useState("All capex");
  const priced = useMemo(() => pricedEndPoints(results.prices), [results.prices]);
  const yem = yearEndMonthOf(results.timegrid) ?? 6;
  const usePriced = scope === "Priced capex" && !!results["allocated:capex"];
  const raw = usePriced ? results["allocated:capex"] : results["input:capex"];
  const table = useMemo(() => (raw ? capexTimingTable(raw, timing, yem) : undefined), [raw, timing, yem]);
  const node = usePriced ? "allocated:capex" : "input:capex";
  const spec = useMemo(() => capexGroupSpec(pick, node, usePriced ? priced : null), [pick, node, usePriced, priced]);
  const change = useMemo(() => capexGroupChangeSpec(pick, node, usePriced ? priced : null), [pick, node, usePriced, priced]);
  const main = useAggregate(table, spec);
  const diff = useBuilt(() => (table && change ? aggregate(table, change) : null), [table, change]);
  const words = timing === "spend" ? "by year of spend (cashflow)" : "by year commissioned";
  const controls = (
    <>
      <Pick label="Count capex" value={timing === "spend" ? "When spent (cashflow)" : "When commissioned"} options={["When spent (cashflow)", "When commissioned"]} onChange={(v) => setTiming(v.startsWith("When spent") ? "spend" : "commissioning")} />
      <Pick label="Scope" value={scope} options={results["allocated:capex"] ? ["All capex", "Priced capex"] : ["All capex"]} onChange={setScope} />
    </>
  );
  return (
    <>
      <ViewCard
        title={`Capex by group, ${timing === "spend" ? "cashflow" : "commissioning"}`}
        controls={controls}
        data={main.data}
        error={main.error}
        type="stacked"
        unit={`$000 ${words} · ${usePriced ? "allocated to end points a charge recovers" : "all capex"}`}
        note="Commissioning is when an asset enters the asset base and starts to be priced; cashflow is when the money is spent. Priced capex is the part the allocation sends to end points a charge recovers."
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
  const usePriced = scope === "Priced" && !!allocated;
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
  return (
    <ViewCard
      title={`${what}: ${pick.baseline ?? "baseline"} to ${pick.version}`}
      controls={
        <>
          <Pick label="Steps by" value={by} options={splits} onChange={setSplit} />
          <Pick label="Scope" value={scope} options={allocated ? ["All", "Priced"] : ["All"]} onChange={setScope} />
          {kind === "capex" && <Pick label="Count capex" value={timing === "spend" ? "When spent (cashflow)" : "When commissioned"} options={["When spent (cashflow)", "When commissioned"]} onChange={(v) => setTiming(v.startsWith("When spent") ? "spend" : "commissioning")} />}
          <Pick label="From" value={f} options={years} onChange={setFrom} />
          <Pick label="To" value={t} options={years} onChange={setTo} />
        </>
      }
      data={pick.baseline ? built.data : null}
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
): { pick: VersionPick; bar: ReactNode; setPick: (p: VersionPick) => void; label: (v: string) => string; scoped: boolean } {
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
  return { pick: shownPick, bar, setPick, label, scoped };
}

/** One allocation view with its own year (the three shared one year on the old Key charts page). */
function AllocationStep({ results, pick, which, only }: { results: Results; pick: VersionPick; which: "split" | "share" | "carries"; only?: typeof POOL_OPEX | typeof POOL_ASSETS | undefined }) {
  const years = useMemo(() => (results.allocation ? distinctValues(results.allocation, "FY") : []), [results.allocation]);
  const [year, setYear] = useState("");
  const fy = years.includes(year) ? year : (years[0] ?? "");
  const props = { results, pick, fy, years, setFy: setYear };
  return which === "split" ? <PoolSplit {...props} /> : which === "share" ? <PoolPricedShare {...props} /> : <PoolCarries {...props} only={only} />;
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
      <p className="hint">How {pick.version}'s treatments line up with the Commerce Commission's price-setting disclosure (ID pricing template, schedules 18 and 19), and proof that the prices earn the allowed return. Green is aligned, amber is allowed but needs explaining in the template's Commentary, red differs, grey is for the record.</p>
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

/** The Disclosure step (UI-SCHED-001): ComCom disclosure schedules S18 to S20 for the chosen version, laid out as in the template. */
function Disclosure({ results, pick }: { results: Results; pick: VersionPick }) {
  const [which, setWhich] = useState<ScheduleId>("S19");
  const schedule = SCHEDULES.find((s) => s.id === which)!;
  const table = results[schedule.node];
  const periods = useMemo(() => scheduleFor(table, pick.version), [table, pick.version]);
  return (
    <section className="panel checks">
      <p className="hint">The Commerce Commission's price-setting disclosure templates (Airports ID pricing templates, 26 May 2026) filled from {pick.version}'s results. Line numbers are the template's rows; lines marked "model addition" are not in the template. The IRR uses the template's default dates (revenue 148 and expenditure 182 days before each year end), whatever timing the prices were set on.</p>
      <div className="row">
        <label>Schedule <select value={which} onChange={(e) => setWhich(e.target.value as ScheduleId)}>{SCHEDULES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <span className="spacer" />
        <button disabled={!periods.length} onClick={() => download(`${which} ${pick.version}.csv`, scheduleCsv(table, pick.version))}>Export CSV</button>
      </div>
      {!periods.length && <p className="hint">No disclosure schedules for {pick.version}: they are filled for priced versions only.</p>}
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
 * The pricing periods of the chosen version as bands along the years (UI-NAV-002), and the compared-with version's
 * only when they differ; the same periods say so in a line rather than drawing them twice.
 */
function PricingPeriods({ results, pick }: { results: Results; pick: VersionPick }) {
  const table = results.average_price;
  const fys = table ? distinctValues(table, "FY") : [];
  const mine = pricingPeriodYears(table, pick.version);
  const other = pick.baseline && pick.baseline !== pick.version ? pricingPeriodYears(table, pick.baseline) : null;
  const same = other !== null && JSON.stringify(other) === JSON.stringify(mine);
  const strip = (v: string, periods: typeof mine) => (
    <div key={v} className="period-bands">
      <h3>{v}</h3>
      {!periods.length ? <p className="hint">No pricing periods for {v}.</p> : (
        <div className="period-strip" style={{ gridTemplateColumns: `repeat(${fys.length}, minmax(0, 1fr))` }}>
          {periods.map((p, i) => (
            <div key={p.period} className={`period-band band-${i % 4}`} style={{ gridColumn: `${fys.indexOf(p.fys[0]!) + 1} / span ${p.fys.length}` }} title={`${p.period}: ${p.fys[0]} to ${p.fys.at(-1)}`}>
              <b>{p.period}</b> <span>{p.fys[0]}–{p.fys.at(-1)} · {p.fys.length} {p.fys.length === 1 ? "year" : "years"}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
  return (
    <section className="card">
      <p className="hint">Each pricing period sets one path of prices. Change them in a version's pricing settings, or try others on the What-if tab.</p>
      {strip(pick.version, mine)}
      {other && !same && strip(pick.baseline!, other)}
      {same && <p className="hint">{pick.baseline} has the same pricing periods.</p>}
    </section>
  );
}

/**
 * The Pricing tab's Settings page (UI-NAV-004): every lever in words, the chosen version beside the compared-with
 * one, rows that differ marked; WACC, CPI and the other rates by year sit under the table.
 */
function PricingSettings({ results, pick, pricing }: { results: Results; pick: VersionPick; pricing?: PricingAssumptions | undefined }) {
  const b = pick.baseline && pick.baseline !== pick.version ? pick.baseline : null;
  const rows = useMemo(() => settingRows(results["input:parameters"], pricing ?? (() => ({})), pick.version, b), [results, pricing, pick.version, b]);
  const table = results["input:parameters"];
  const csv = () => download(`Pricing settings - ${pick.version}.csv`, [["Setting", pick.version, ...(b ? [b] : [])], ...rows.map((r) => [r.label, r.chosen, ...(b ? [r.compared] : [])])].map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",")).join("\n"));
  return (
    <>
      <section className="card">
        <div className="table-wrap">
          <table className="numbers settings-table">
            <thead><tr><th>Setting</th><th>{pick.version}</th>{b && <th>{b}</th>}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label} className={r.differs ? "differs" : ""}>
                  <td>{r.label}</td><td>{r.chosen}</td>{b && <td>{r.compared}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">{b ? (rows.some((r) => r.differs) ? "Highlighted rows differ between the two versions. " : "The two versions set every lever the same. ") : ""}Try a different setting on the What-if page; work out the WACC on the WACC page.</p>
        <div className="row"><span className="spacer" /><button onClick={csv}>Export CSV</button></div>
      </section>
      <EscalatorRates table={results.escalator_rates} version={pick.version} />
      {table && <details className="card parameters-fold"><summary>Every parameter, year by year</summary><ParametersView table={table} node="input:parameters" /></details>}
    </>
  );
}

/**
 * UI-ESC-001: every escalator's rate by year for the chosen version, folded under the Settings table, with what each
 * escalator setting does; blank where a rate cannot be worked out (e.g. past the traffic forecast).
 */
function EscalatorRates({ table, version }: { table: Table | undefined; version: string }) {
  const { years, lines } = useMemo(() => escalatorLines(table, version), [table, version]);
  if (lines.length === 0) return null;
  return (
    <details className="card parameters-fold">
      <summary>Escalators, year by year</summary>
      <p className="hint">
        An escalator grows a forecast each year: Flat, a rate such as 2%, CPI, a traffic measure (narrow it with a value, e.g. "Passengers: International"), or a series from an escalators file; join parts with " x " to compound them. Opex pools take one as their Method in the opex forecast file; Settings can extend traffic and other revenue past their last year to the last financial year, and revalue assets by one where no rate is given.
      </p>
      <div className="table-wrap">
        <table className="numbers">
          <thead><tr><th>Escalator</th>{years.map((fy) => <th key={fy}>{fy}</th>)}</tr></thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.escalator}><td>{l.escalator}</td>{l.rates.map((r, i) => <td key={years[i]}>{r}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** A story step's ready-made view, by name (UI-STORY-001). */
export function StoryView({ name, results, pick, runMixes, versioned = [], onSaveWhatIf, onUseWacc, yearEndMonth, go, pricing, waccScenarios }: { name: ViewName; results: Results; pick: VersionPick; runMixes?: RunMixes | undefined; versioned?: string[]; onSaveWhatIf?: SaveWhatIf | undefined; onUseWacc?: UseWacc | undefined; yearEndMonth?: number | undefined; go?: ((tab: string) => void) | undefined; pricing?: PricingAssumptions | undefined; waccScenarios?: readonly (readonly string[])[] | undefined }) {
  const p = { results, pick };
  switch (name) {
    case "trafficChange": return <TrafficChange {...p} />;
    case "movements": return <Movements {...p} />;
    case "opexByDivision": return <OpexByDivision {...p} />;
    case "opexShare": return <OpexShare {...p} />;
    case "opexPerPassenger": return <OpexPerPassenger {...p} />;
    case "opexBridge": return <VersionBridge {...p} kind="opex" />;
    case "capexByGroup": return <CapexByGroup {...p} />;
    case "capexByProject": return <><CapexByProject {...p} /><LargestProjects {...p} /></>;
    case "capexPax": return <CapexPax {...p} runMixes={runMixes} versioned={versioned} />;
    case "capexMoved": return <><CapexMoved {...p} /><VersionBridge {...p} kind="capex" /></>;
    case "assetClasses": return <AssetClasses {...p} />;
    case "assetRoll": return <AssetRoll {...p} />;
    case "poolSplit": return <AllocationStep {...p} which="split" />;
    case "poolPricedShare": return <AllocationStep {...p} which="share" />;
    case "poolCarries": return <AllocationStep {...p} which="carries" only={POOL_OPEX} />;
    case "poolCarriesAssets": return <AllocationStep {...p} which="carries" only={POOL_ASSETS} />;
    case "aeroShare": return <AeroShare {...p} only="Opex" />;
    case "aeroShareAssets": return <AeroShare {...p} only="Asset base" />;
    case "chargeCosts": return <ChargeCosts {...p} measure="Opex" />;
    case "assetsByCharge": return <ChargeCosts {...p} measure="Asset base" />;
    case "requiredRevenue": return <RequiredRevenue {...p} />;
    case "revenueBilled": return <RevenueBilled {...p} />;
    case "cashFigures": return <CashFigures {...p} />;
    case "pricingPeriods": return <PricingPeriods {...p} />;
    case "parameters": {
      const table = results["input:parameters"];
      return table ? <ParametersView table={table} node="input:parameters" /> : <p className="hint">No parameters in this model.</p>;
    }
    case "pricePath": return <PricePath {...p} />;
    case "averagePrice": return <AveragePrice {...p} />;
    case "pricesInYear": return <PricesInYear {...p} />;
    case "airlineCharges": return <AirlineCharges {...p} />;
    case "scenarioComparison": return <ScenarioComparison {...p} />;
    case "priceBridge": return <PriceBridge {...p} runMixes={runMixes} versioned={versioned} />;
    case "sensitivity": return <Sensitivity {...p} runMixes={runMixes} versioned={versioned} />;
    case "withoutPlan": return <WithoutPlan {...p} runMixes={runMixes} versioned={versioned} />;
    case "capexEffect": return <CapexEffect {...p} runMixes={runMixes} versioned={versioned} />;
    case "capexWhatIf": return <CapexWhatIf {...p} runMixes={runMixes} versioned={versioned} onSaveWhatIf={onSaveWhatIf} />;
    case "comcomChecks": return <ComcomChecks {...p} go={go} />;
    case "disclosure": return <Disclosure {...p} />;
    case "waccCalculator": return <WaccCalculator {...p} onUseWacc={onUseWacc} yearEndMonth={yearEndMonth} scenarios={waccScenarios} />;
    case "pricingSettings": return <PricingSettings {...p} pricing={pricing} />;
    case "settingWhatIf": return <SettingWhatIf {...p} runMixes={runMixes} />;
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
    case "assumptions": return <Assumptions {...p} go={go} />;
  }
}
