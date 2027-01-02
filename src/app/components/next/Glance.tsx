/**
 * A page's first choice, Overview (UI-NEXT-027): every graph of its bar at once, two to a row and one on a narrow screen,
 * each a press away from its own page beside the prices. Also how a chart the page builds is drawn away from its own page,
 * here and in the second space (UI-NEXT-015).
 */
import type * as echarts from "echarts";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import type { ChartData, ChartSpec, ChartView, SavedView } from "../../../contracts/chart.js";
import type { Table } from "../../../contracts/table.js";
import { aggregate, columnValues } from "../../../graphing/aggregate.js";
import { periodFirstYears } from "../../../graphing/categoryPrices.js";
import { chartContext, subtitleWords } from "../../../graphing/context.js";
import { GLANCE_EDGE, glanceCardHeight, LOW_GLANCE_CHART } from "../../../graphing/chartSize.js";
import { applyView, viewOf } from "../../../graphing/options.js";
import { compareSpec, isOwnTitle, labStartSpec, mainSpec, type PageChart, type SpecChart, type TableItem } from "../../chartPage.js";
import { isOnDemand, useDemand } from "../../demand.js";
import { specOnLines } from "../../inputVersions.js";
import { Chart } from "../Chart.js";
import { viewDecorate } from "../ChartOptions.js";
import { ChartTableView } from "../ChartTable.js";
import { defaultSpec } from "../Explorer.js";
import { StepChartView, type StoryContext } from "../Story.js";
import { GlanceCardContext, GlanceContext } from "./pair.js";

export type Decorate = (option: echarts.EChartsOption, data: ChartData) => echarts.EChartsOption;

/** Aggregate a spec, catching the errors a chart can meet (a missing column, the same version twice). */
export function build(table: Table | undefined, spec: ChartSpec | null, yearEndMonth: number | undefined): { data: ChartData | null; error: string | null } {
  if (!table || !spec) return { data: null, error: null };
  try {
    return { data: aggregate(table, spec, { yearEndMonth }), error: null };
  } catch (e) {
    return { data: null, error: e instanceof Error ? e.message : String(e) };
  }
}

/** The view's legend and axis settings, then the shared value axis when there is one. */
export function decorateWith(view: ChartView, axis: { min: number; max: number } | null, labels: Parameters<typeof viewDecorate>[1] = {}): Decorate | undefined {
  const own = viewDecorate(view, labels);
  if (!axis) return own;
  return (option, data) => {
    const o = own ? own(option, data) : option;
    const fix = (a: object) => ({ ...a, min: axis.min, max: axis.max, scale: false });
    return { ...o, yAxis: (Array.isArray(o.yAxis) ? o.yAxis.map(fix) : fix(o.yAxis ?? {})) as NonNullable<echarts.EChartsOption["yAxis"]> };
  };
}

/**
 * A chart the page builds, as it starts (or as `kept`), for one version. With a `baseline` the compared scenario is
 * dashed on it: its lines on a chart of lines, else its total, given in `compared`.
 */
export function drawAlone(chart: SpecChart, table: Table, pick: { version: string; baseline: string | null }, yearEndMonth: number | undefined, kept?: ChartSpec) {
  const measures = table.columns.filter((c) => c.role === "fact").map((c) => c.name);
  const versioned = table.columns.some((c) => c.name === "Version");
  const alone = mainSpec(kept ?? labStartSpec(chart, defaultSpec(table, chart.node, chart.name), measures), chart, pick.version, versioned);
  const baseline = versioned && !chart.allVersions && pick.baseline !== pick.version ? pick.baseline : null;
  const spec = baseline && alone.type === "line" ? { ...alone, baseline } : alone;
  const other = baseline && alone.type !== "line" ? compareSpec(alone, chart, { version: pick.version, baseline }, "forecast", versioned) : null;
  const total = other && build(table, other, yearEndMonth).data;
  return { spec, ...build(table, spec, yearEndMonth), compared: total && baseline ? { data: total, name: baseline } : null };
}

function SpecGlance({ chart, ctx, kept }: { chart: SpecChart; ctx: StoryContext; kept: ChartSpec | undefined }) {
  useDemand(chart.node);
  const table = ctx.results[chart.node], { version, baseline } = ctx.pick, ym = ctx.yearEndMonth;
  const drawn = useMemo(() => {
    if (!table) return null;
    // A chart of every version draws each real version of the input once, as on its own page (UI-VER-002).
    const lines = chart.allVersions ? ctx.versionLines?.(chart.node, table) ?? null : null;
    const one = drawAlone(chart, lines?.table ?? table, { version, baseline }, ym, kept && lines ? specOnLines(kept, lines) : kept);
    const { spec } = one, view = viewOf(spec, "main");
    const show = (d: ChartData, of: string) => applyView(d, view, { x: spec.x, unit: d.unit ?? undefined, cpi: ctx.cpi, version: of });
    const shown = one.data && show(one.data, version);
    const years = spec.x === "FY";
    const passengers = new Map((ctx.results.average_price?.rows ?? []).filter((r) => String(r.Version) === version && r.Passengers != null).map((r) => [String(r.FY), String(r.Passengers)]));
    const unit = shown?.unit?.startsWith("index") ? shown.unit : undefined;
    return {
      ...one, view, shown, unit,
      title: isOwnTitle(spec, chart) ? spec.title : chart.name,
      context: subtitleWords(spec, chartContext(spec, one.data, (col) => columnValues(table, col, { yearEndMonth: ym }))),
      decorate: decorateWith(one.compared ? { ...view, comparedLine: true } : view, null, {
        unit, points: spec.points, compared: one.compared && { ...one.compared, data: show(one.compared.data, one.compared.name).data },
        periodStarts: years ? periodFirstYears(ctx.results.prices, version) : undefined,
        actuals: years ? ctx.actualYears?.[chart.node] : undefined,
        passengers: passengers.size ? passengers : null,
      }),
    };
  }, [chart, table, kept, version, baseline, ym, ctx.results, ctx.cpi, ctx.versionLines, ctx.actualYears]);
  if (!drawn) return <p className="hint">{isOnDemand(chart.node) ? "Building this table…" : "No results for this chart yet."}</p>;
  if (drawn.error) return <div className="issue error">{drawn.error}</div>;
  if (!drawn.shown) return null;
  return drawn.view.table
    ? <ChartTableView data={drawn.shown.data} title={drawn.title} options={drawn.view.table} />
    : <Chart data={drawn.shown.data} type={drawn.spec.type} title={drawn.title} unit={drawn.unit} context={drawn.context} decorate={drawn.decorate} />;
}

/**
 * One graph's card: a press anywhere on it opens it, but for its key and other buttons of its own. One longer than a
 * graph (a table, a form) shows its top, fading out, and is only a picture to press; so is one whose graph fills it,
 * without the fade, as what stands under that graph waits on its own page (UI-NEXT-032).
 */
function GlanceCard(props: { name: string; open: () => void; children: ReactNode }) {
  const card = useRef<HTMLElement>(null), body = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(false), [filled, setFilled] = useState(false);
  useEffect(() => {
    if (!card.current || !body.current) return;
    const read = () => {
      if (!card.current || !body.current) return;
      setTall(body.current.offsetHeight > card.current.clientHeight + 1);
      const graph = card.current.closest(".fitted") && body.current.querySelector(".chart-frame");
      setFilled(!!graph && graph.getBoundingClientRect().bottom <= card.current.getBoundingClientRect().bottom);
    };
    const ro = new ResizeObserver(read);
    ro.observe(card.current);
    ro.observe(body.current);
    return () => ro.disconnect();
  }, []);
  const press = (e: MouseEvent<HTMLElement>) => { if (!(e.target as Element).closest("button, a, select, input, label, summary")) props.open(); };
  return (
    <section ref={card} className={tall && !filled ? "next-card tall" : "next-card"} aria-label={props.name} onClick={press}>
      <button className="next-unseen" onClick={props.open}>Open {props.name}</button>
      <div ref={body} inert={tall}>{props.children}</div>
    </section>
  );
}

/** The height of each card, for two rows of them to end at the foot bar; null in one column (UI-NEXT-032). */
function useCardHeight() {
  const grid = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const g = grid.current;
    if (!g) return;
    const two = window.matchMedia("(min-width: 900px)");
    const read = () => {
      const cards = ([...g.children] as HTMLElement[]).filter((c) => c.offsetHeight > 0);
      setHeight(two.matches && cards.length ? glanceCardHeight(document.documentElement.clientHeight, Math.round(g.getBoundingClientRect().top + window.scrollY), cards.length, cards[0]!.offsetWidth, !!g.closest(".next-topic.with-row")) : null);
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(g);
    window.addEventListener("resize", read);
    return () => { ro.disconnect(); window.removeEventListener("resize", read); };
  }, []);
  return { grid, height };
}

/** The graphs of a page together. */
export function Glance(props: {
  charts: readonly PageChart[];
  ctx: StoryContext;
  kept: (chart: PageChart) => ChartSpec | undefined;
  options: NonNullable<SavedView["options"]>;
  table: (item: TableItem) => ReactNode;
  open: (id: string) => void;
}) {
  const { grid, height } = useCardHeight();
  return (
    <GlanceContext.Provider value={true}><GlanceCardContext.Provider value={height}>
      <div ref={grid} className={height ? `next-glance fitted${height - GLANCE_EDGE < LOW_GLANCE_CHART ? " low" : ""}` : "next-glance"} style={height ? { "--card-h": `${height}px`, "--graph-h": `${height - GLANCE_EDGE}px` } as CSSProperties : undefined}>
        {props.charts.map((c) => (
          <GlanceCard key={c.id} name={c.name} open={() => props.open(c.id)}>
            {c.kind === "spec" ? <SpecGlance chart={c} ctx={props.ctx} kept={props.kept(c)} />
              : c.kind === "step" ? <StepChartView chart={c.chart} ctx={{ ...props.ctx, viewOptions: props.options, onViewOptions: undefined }} title={c.name} />
                : props.table(c)}
          </GlanceCard>
        ))}
      </div>
    </GlanceCardContext.Provider></GlanceContext.Provider>
  );
}
