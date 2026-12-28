/**
 * Pricing periods shaded on a chart by year (GRA-BAND-001, 002): each period as a band across its years with its
 * name on top, or every year outside one chosen period shaded, so the period being consulted on stands out. Pure, so
 * the bands can be tested without a browser; the chart components add them to the ECharts option.
 */

/** How a chart shows pricing periods: each period shaded in turn, the years outside `period` shaded, or none. */
export type PeriodShading = { mode: "each" } | { mode: "none" } | { mode: "outside"; period: string };

export interface PeriodBand {
  period: string;
  /** Index of the band's first and last category on the axis. */
  from: number;
  to: number;
}

/**
 * The periods as bands over the chart's categories: each period runs from its first year to the year before the next
 * period starts (the last to its own last year where that is given as `to`, else to the end of the axis). Starts not on the axis are dropped; years before the first start
 * belong to no band.
 */
export function periodBands(starts: readonly { period: string; at: string; to?: string }[], categories: readonly string[]): PeriodBand[] {
  const on = starts
    .map((s) => ({ period: s.period, i: categories.indexOf(s.at), to: s.to }))
    .filter((s) => s.i >= 0)
    .sort((a, b) => a.i - b.i)
    // Two periods starting in the same year keep the first.
    .filter((s, k, all) => k === 0 || all[k - 1]!.i !== s.i);
  return on.map((s, k) => ({ period: s.period, from: s.i, to: k + 1 < on.length ? on[k + 1]!.i - 1 : s.to === undefined ? categories.length - 1 : Math.max(s.i, categories.reduce((last, c, i) => (c <= s.to! ? i : last), s.i)) }));
}

/** Light shading for a band, and the grey for years outside the consulted period. */
export const BAND_FILL = "rgba(14, 107, 107, 0.07)";
export const OUTSIDE_FILL = "rgba(100, 103, 108, 0.14)";

/** The name of the empty series that carries the bands; it is never in the legend. */
export const BAND_SERIES = "Pricing periods";

export interface Area {
  from: number;
  to: number;
  name: string;
  fill: string;
}

/**
 * GRA-BAND-001, 002: the areas to shade, as category indexes widened by half a category each side so neighbouring
 * bands meet. "each": every other period shaded, starting with the first, each named; "outside": every year that is
 * not in `period` shaded grey, and `period` named. An unknown period shades nothing.
 */
export function bandAreas(bands: readonly PeriodBand[], categories: readonly string[], shading: PeriodShading): Area[] {
  if (shading.mode === "none") return [];
  if (shading.mode === "each") return bands.map((b, k) => ({ from: b.from - 0.5, to: b.to + 0.5, name: b.period, fill: k % 2 === 0 ? BAND_FILL : "rgba(0, 0, 0, 0)" }));
  const focus = bands.find((b) => b.period === shading.period);
  if (!focus) return [];
  const out: Area[] = [{ from: focus.from - 0.5, to: focus.to + 0.5, name: focus.period, fill: "rgba(0, 0, 0, 0)" }];
  if (focus.from > 0) out.unshift({ from: -0.5, to: focus.from - 0.5, name: "", fill: OUTSIDE_FILL });
  if (focus.to < categories.length - 1) out.push({ from: focus.to + 0.5, to: categories.length - 0.5, name: "", fill: OUTSIDE_FILL });
  return out;
}

/** Pricing periods shaded on the chart (GRA-BAND-001, 002), through `withAreas`. */
export function withPeriodBands<T extends { series?: unknown; grid?: unknown; xAxis?: unknown; dataZoom?: unknown }>(option: T, categories: readonly string[], starts: readonly { period: string; at: string; to?: string }[], shading: PeriodShading): T {
  return withAreas(option, categories, bandAreas(periodBands(starts, categories), categories, shading), BAND_SERIES);
}

/**
 * Each pricing period shaded on any chart by year, unless it shades them already (UI-NEXT-008). A chart that names the
 * periods itself keeps its own names. Charts not by year, and bars lying on their side, are left as they are.
 */
export function withDefaultBands<T extends { series?: unknown; grid?: unknown; xAxis?: unknown; dataZoom?: unknown }>(option: T, categories: readonly string[], starts: readonly { period: string; at: string; to?: string }[]): T {
  const x = option.xAxis as { type?: string } | undefined;
  const series = (Array.isArray(option.series) ? option.series : []) as { name?: unknown; markLine?: unknown }[];
  if (!x || Array.isArray(x) || x.type !== "category" || Array.isArray(option.grid) || !categories.length || !categories.every((c) => /^FY\d{4}$/.test(c)) || series.some((s) => s.name === BAND_SERIES)) return option;
  const drawn = JSON.stringify(series.map((s) => s.markLine ?? null));
  const areas = bandAreas(periodBands(starts, categories), categories, { mode: "each" });
  return withAreas(option, categories, areas.map((a) => (drawn.includes(`"${a.name}`) ? { ...a, name: "" } : a)), BAND_SERIES);
}

/**
 * Areas across the chart's years, added as an empty series named `name`, last so every other series keeps its
 * place, drawn behind the data, out of the legend and tooltip, with room above the plot for their names. A category
 * axis can only place an area at a year's centre, so the series sits on a second, hidden x axis that runs by value
 * from half a year before the first year to half a year after the last, exactly under the years; zooming moves both
 * axes. No area leaves the option as it is.
 */
export function withAreas<T extends { series?: unknown; grid?: unknown; xAxis?: unknown; dataZoom?: unknown }>(option: T, categories: readonly string[], areas: readonly Area[], name: string): T {
  if (!areas.length) return option;
  const series = (Array.isArray(option.series) ? option.series : []) as unknown[];
  const axes = Array.isArray(option.xAxis) ? (option.xAxis as unknown[]) : [option.xAxis ?? {}];
  const index = axes.length;
  const hidden = { type: "value", show: false, min: -0.5, max: categories.length - 0.5, axisPointer: { show: false } };
  const band = {
    name,
    type: "line",
    xAxisIndex: index,
    data: [],
    silent: true,
    z: 0,
    tooltip: { show: false },
    markArea: {
      silent: true,
      label: { position: "top", color: "#64676C", fontSize: 11, distance: 12 },
      data: areas.map((a) => [{ xAxis: a.from, name: a.name, itemStyle: { color: a.fill } }, { xAxis: a.to }]),
    },
  };
  const zooms = (Array.isArray(option.dataZoom) ? option.dataZoom : option.dataZoom ? [option.dataZoom] : []) as Record<string, unknown>[];
  const dataZoom = zooms.map((z) => ({ ...z, xAxisIndex: [...axes.map((_, i) => i), index] }));
  const grid = (option.grid ?? {}) as { top?: number };
  // The names sit above the plot; a little more room keeps them clear of the title.
  return { ...option, xAxis: [...axes, hidden], series: [...series, band], ...(zooms.length ? { dataZoom } : {}), grid: { ...grid, top: Math.max(grid.top ?? 0, 80) } };
}
