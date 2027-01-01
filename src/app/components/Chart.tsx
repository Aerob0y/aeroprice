/**
 * Draws chart data with ECharts: zoom (wheel, drag; no slider, GRA-022), hover tooltip, legend
 * toggles; images are saved with the Download image form (imageExport.ts). Clicking a bar or point calls onPick with its series name,
 * which the explorer uses to drill down. Styling follows docs/style.md (GRA-020): Inter, horizontal soft gridlines,
 * the legend below the plot so it never overlaps the data.
 */
import { withDrawnSeries } from "../../graphing/mixed.js";
import { aboveGraph, GlanceCardContext, GlanceContext, linesOf, PAIR, PairContext, pairTitle, rowsOf, sharedStep, usePairNeeds, wordsWidth, yearStep, type PairShared } from "./next/pair.js";
import * as echarts from "echarts";
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Menu } from "./Menu.js";
import type { ChartData } from "../../contracts/chart.js";
import { totals } from "../../graphing/totals.js";
import { axisScale, isRate, moneyBasis, splitUnit, type AxisScale } from "../../graphing/units.js";
import { FONTS, INK, SERIES, WARM_GREY } from "../theme.js";
import { isPhone, lineKeys, noLabels, phoneFold, phoneOption, PHONE_SERIES, PHONE_WIDTH, canFold, otherSeries } from "../../graphing/phone.js";
import { DrillContext } from "../drill.js";
import { ChartExportContext, inStyle } from "../chartStyle.js";
import { chartWords, FULL_NAMES, withChartNames } from "../chartNames.js";
import { PeriodsContext } from "../periodShade.js";
import { withDefaultBands } from "../../graphing/periodBands.js";
import { exportFileName } from "../../graphing/context.js";
import { DownloadImage, saveFile, today } from "./DownloadImage.js";
import { copyImage } from "./TableCopy.js";
import { categoryHeader, chartExcelFileName, chartSheet, chartWorkbookPlan, writeChartWorkbook } from "../../graphing/chartExcel.js";
import { toCsv } from "../../graphing/aggregate.js";
import { shortYears, shortYearsIn } from "../../graphing/years.js";
import { chartSize, deskPairHeight, glanceChartHeight, LOW_GLANCE_CHART, phonePairHeight } from "../../graphing/chartSize.js";

export const DownloadIcon = () => <span className="next-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" /></svg></span>;

/** The toolbar's download arrow (a custom ECharts toolbox icon). */
const DOWNLOAD_ICON = "path://M12 3v12M6 10l6 6 6-6M4 20h16";
/** A small grid: the chart's numbers as a spreadsheet. */
const SHEET_ICON = "path://M4 4h16v16H4zM4 10h16M4 15h16M10 4v16";
/** A padlock, shut while the axes are locked and open while they follow the data (GRA-LOCK-001). */
const LOCK_ICON = "path://M8 11V7a4 4 0 0 1 8 0v4M5 11h14v10H5z";
const UNLOCK_ICON = "path://M8 11V7a4 4 0 0 1 7.5-2M5 11h14v10H5z";
/** A page with comma-separated lines: the chart's numbers as CSV. */
/** Two sheets, one over the other: Copy image (UI-COPY-002). */
const COPY_ICON = "path://M9 9h11v11H9zM5 15H4V4h11v1";
const CSV_ICON = "path://M6 3h9l4 4v14H6zM15 3v4h4M9 11h7M9 14h7M9 17h7";

/** Categorical colours in fixed order (house style, docs/style.md). A 9th series folds into "Other". */
export const SERIES_COLOURS: string[] = Object.values(SERIES);
const MAX_SERIES = 8;
/** The class groups keep the same colour in every chart (GRA-007), taken from the palette above. */
export const FIXED_COLOURS: Record<string, string> = {
  Terminal: SERIES.navy,
  Airfield: SERIES.teal,
  Commercial: SERIES.ochre,
  Landside: SERIES.slate,
  Utilities: SERIES.olive,
  Corporate: SERIES.mauve,
};
/** "Other" is a neutral grey, so it never looks like one of the named series. */
export const OTHER_COLOUR = WARM_GREY;
const isOther = (group: string) => /^Other \(\d+\)$/.test(group);

/**
 * A colour for each group. Class groups take their fixed colours. The rest take the remaining colours in the order
 * of every value the series could take before filters (the domain), so a series keeps its colour when a filter removes
 * others; when the domain has more values than colours, they go in the order shown instead.
 */
export function groupColours(shown: string[], domain: string[] = shown): Map<string, string> {
  const named = shown.filter((g) => !isOther(g));
  const fullDomain = named.every((g) => domain.includes(g)) ? domain : named;
  const used = new Set(fullDomain.filter((g) => FIXED_COLOURS[g]).map((g) => FIXED_COLOURS[g]!));
  const free = SERIES_COLOURS.filter((c) => !used.has(c));
  const restDomain = fullDomain.filter((g) => !FIXED_COLOURS[g]);
  const order = restDomain.length <= free.length ? restDomain : named.filter((g) => !FIXED_COLOURS[g]);
  const palette = free.length ? free : SERIES_COLOURS;
  return new Map(shown.map((g) => [g, isOther(g) ? OTHER_COLOUR : (FIXED_COLOURS[g] ?? palette[order.indexOf(g) % palette.length]!)]));
}

/** The colour group of a series: its own name, or the series value shared by every version of it. */
const groupOf = (s: ChartData["series"][number]) => s.group ?? s.name;

/** Keeps the first 7 groups and folds the rest into "Other", separately for each version (versions are never added); series that cannot be added are all kept (GRA-FOLD-001). */
export function foldOther(data: ChartData, type?: ChartType): ChartData {
  const groups = [...new Set(data.series.map(groupOf))];
  if (groups.length <= MAX_SERIES || !canFold(data, type)) return data;
  const keepGroups = new Set(groups.slice(0, MAX_SERIES - 1));
  const keep = data.series.filter((s) => keepGroups.has(groupOf(s)));
  const rest = data.series.filter((s) => !keepGroups.has(groupOf(s)));
  return { ...data, series: [...keep, ...otherSeries(data, rest, groups.length - keepGroups.size, type)] };
}

/** Dash patterns for versions other than the chosen one, in order (GRA-005: chosen solid, others dashed). */
const DASHES: (number[] | "solid")[] = [[8, 4], [2, 3], [10, 3, 2, 3], [4, 4]];
const BASELINE_DASH = [6, 4];

/**
 * Colour, dash and stack for each series. Every version of a series shares its colour; the chosen version is solid
 * and the others are dashed (lines) or faded (bars); each version stacks on its own, so versions are never added.
 * The baseline version is a thinner dashed line in the series' colour, left out of the legend (GRA-008).
 */
export function seriesStyles(data: ChartData, type: "bar" | "stacked" | "line" | "area") {
  const groups = [...new Set(data.series.map(groupOf))];
  const colours = groupColours(groups, data.domain?.groups);
  const baseline = data.versions?.baseline;
  const others = (data.versions?.list ?? []).filter((v) => v !== data.versions?.primary && v !== baseline);
  const versionOrder = data.domain?.versions.length ? data.domain.versions : (data.versions?.list ?? []);
  return data.series.map((s) => {
    // Bars cannot be dashed: a single total split only by version takes one colour per version instead.
    const byVersionColour = groups.length === 1 && s.version !== undefined && (type === "bar" || type === "stacked");
    const colour = byVersionColour ? SERIES_COLOURS[versionOrder.indexOf(s.version!) % SERIES_COLOURS.length]! : colours.get(groupOf(s))!;
    const isBaseline = baseline !== undefined && s.version === baseline;
    const secondary = s.version !== undefined && s.version !== data.versions?.primary && !isBaseline;
    const dash = isBaseline ? BASELINE_DASH : secondary ? DASHES[others.indexOf(s.version!) % DASHES.length]! : ("solid" as const);
    return { colour, secondary, baseline: isBaseline, dash, stack: `total:${s.version ?? ""}` };
  });
}

type ChartType = "bar" | "stacked" | "line" | "area";

/** The gap between bars: 20% of each category's width (GRA-026). */
export const BAR_GAP = "20%";

/**
 * Stacked bars with the largest series at the bottom (GRA-025): series are ordered by their total across the chart
 * in the chosen version (every version when none is chosen), largest first, so ECharts stacks them largest to
 * smallest; every version of a series stays together, and "Other" stays last. Other chart types keep their order.
 */
export function largestFirst(data: ChartData, type: ChartType): ChartData {
  if (type !== "stacked") return data;
  const primary = data.versions?.primary;
  const size = new Map<string, number>();
  for (const s of data.series) {
    if (primary !== undefined && s.version !== undefined && s.version !== primary) continue;
    const t = s.values.reduce((a, v) => a + (v === null || v === undefined ? 0 : Number(v)), 0);
    size.set(groupOf(s), (size.get(groupOf(s)) ?? 0) + t);
  }
  const rank = (s: ChartData["series"][number]) => (isOther(groupOf(s)) ? -Infinity : (size.get(groupOf(s)) ?? -Infinity));
  const series = data.series.map((s, i) => ({ s, i })).sort((a, b) => rank(b.s) - rank(a.s) || a.i - b.i).map(({ s }) => s);
  return { ...data, series };
}

/**
 * The axis scale for chart data, chosen from the largest value the axis must reach (the largest stack when the chart
 * stacks) and the smallest non-zero value (so no rate shows as 0.0%).
 */
export function chartScale(data: ChartData, type: ChartType, unit: string | null | undefined): AxisScale {
  const stacked = type === "stacked" || type === "area";
  const styles = seriesStyles(data, type);
  let largest = 0;
  let smallest = 0;
  const stacks = new Map<string, { pos: number; neg: number }>();
  data.series.forEach((s, i) => {
    s.values.forEach((v, c) => {
      if (v === null) return;
      const n = Number(v);
      if (n !== 0 && (smallest === 0 || Math.abs(n) < smallest)) smallest = Math.abs(n);
      if (!stacked) return void (largest = Math.max(largest, Math.abs(n)));
      const key = `${styles[i]!.stack}|${c}`;
      const t = stacks.get(key) ?? { pos: 0, neg: 0 };
      if (n > 0) t.pos += n;
      else t.neg -= n;
      stacks.set(key, t);
    });
  });
  for (const t of stacks.values()) largest = Math.max(largest, t.pos, t.neg);
  return axisScale(unit, largest, smallest);
}

/** A value in an axis scale, with thousands separators; a rate or share reads as a percentage ("28.0%"). */
export function scaled(v: number, scale: AxisScale): string {
  if (scale.label === "%") return `${(v * scale.factor).toLocaleString("en-NZ", { minimumFractionDigits: scale.decimals, maximumFractionDigits: scale.decimals })}%`;
  return (v * scale.factor).toLocaleString("en-NZ", { minimumFractionDigits: scale.fixed ? scale.decimals : 0, maximumFractionDigits: scale.decimals });
}

/** A value with its unit, for tooltips: "$12.3m"-style scales keep the label after the number; % is already in it. */
export function withUnit(v: number, scale: AxisScale): string {
  return scale.label === "%" ? scaled(v, scale) : `${scaled(v, scale)} ${scale.label}`.trim();
}

/** Legend item sizes (px): icon, gap after the icon, gap between items, row height, and text width per character. */
const LEGEND = { icon: 12, gap: 5, between: 10, row: 22, char: 6.6 };

/**
 * How many rows a wrapping legend needs at a width (GRA-LEGEND-001): items packed left to right, each the icon, a gap,
 * its text (an estimate of `char` px per character at `fontSize` 12, scaled for other sizes) and the gap to the next.
 */
export function legendRows(names: readonly string[], width: number, fontSize = 12): number {
  if (!names.length) return 0;
  const room = Math.max(1, width);
  let rows = 1;
  let used = 0;
  for (const n of names) {
    // Measured where the page can, so long names are not given rows they do not take (GRA-LEGEND-002); a line's mark is wider than a box.
    const words = typeof document === "undefined" ? n.length * LEGEND.char * (fontSize / 12) : wordsWidth(n, fontSize) + 8;
    const w = LEGEND.icon + LEGEND.gap + words + LEGEND.between;
    if (used > 0 && used + w > room) { rows++; used = 0; }
    used += w;
  }
  return rows;
}

/**
 * The option with its wrapping legend given room (GRA-LEGEND-001): a plain legend, and the plot's bottom margin raised
 * to hold every row at the chart's width, so the legend never pages ("1/2") and never covers the plot.
 */
/** About how many lines a text takes at a width, by whole words. */
function textLines(text: string, width: number, size: number): number {
  let lines = 1, used = 0;
  for (const word of text.split(" ")) {
    const w = (word.length + 1) * size * 0.54;
    if (used && used + w > width) { lines++; used = 0; }
    used += w;
  }
  return lines;
}

/**
 * GRA-STYLE-005: a title and its subtitle stop short of the toolbar's buttons and run onto more lines where they are
 * longer, never cut, with the plot moved down to make the room. Applied with fitLegend, so a new width fits it again.
 */
export function fitTitle<T>(option: T, width: number): T {
  const o = option as { grid?: { top?: number }; title?: { text?: string; subtext?: string; textStyle?: Record<string, unknown>; subtextStyle?: Record<string, unknown> }; toolbox?: { show?: boolean; feature?: Record<string, unknown> } };
  const buttons = o.toolbox && o.toolbox.show !== false ? Object.keys(o.toolbox.feature ?? {}).length : 0;
  // On a phone, which has no buttons, a title that fits stays as it is.
  const none = !buttons;
  if (!o.title || !width || (none && o.toolbox?.show !== false)) return option;
  const room = Math.max(80, width - buttons * 26 - 16), fit = { width: room, overflow: "break" };
  const extra = (textLines(o.title.text ?? "", room, 16) - 1) * 18 + (textLines(o.title.subtext ?? "", room, 12) - 1) * 14;
  if (none && !extra) return option;
  return { ...option, ...(extra ? { grid: { ...(o.grid ?? {}), top: (o.grid?.top ?? 0) + extra } } : {}), title: { ...o.title, textStyle: { ...(o.title.textStyle ?? {}), ...fit }, subtextStyle: { ...(o.title.subtextStyle ?? {}), ...fit } } } as T;
}

export function fitLegend<T>(option: T, width: number): T {
  const o = option as { legend?: { show?: boolean; type?: string; data?: unknown[]; textStyle?: { fontSize?: number }; formatter?: unknown }; grid?: Record<string, unknown>; series?: { name?: string }[] };
  const legend = o.legend;
  if (!legend || legend.show === false || !width) return option;
  const raw = (legend.data ?? (o.series ?? []).map((s) => s.name)).map((d) => (typeof d === "string" ? d : String((d as { name?: string })?.name ?? "")));
  const names = typeof legend.formatter === "function" ? raw.map((n) => String((legend.formatter as (x: string) => string)(n))) : raw;
  const rows = legendRows(names, width - 16, legend.textStyle?.fontSize ?? 12);
  const bottom = Math.max(Number(o.grid?.bottom ?? 0), 12 + rows * LEGEND.row);
  return { ...option, legend: { ...legend, type: "plain" }, grid: { ...(o.grid ?? {}), bottom } } as T;
}

/** The ECharts option for chart data (already folded). Pure, so the house rules can be tested without a browser. */
export function chartOption(data: ChartData, type: ChartType, title: string, unit: string | undefined, pickable: boolean, context: string[] = []) {
  const styles = seriesStyles(data, type);
  const single = data.series.length === 1;
  const stacked = type === "stacked" || type === "area";
  const isLine = type === "line" || type === "area";
  const baseline = data.versions?.baseline;
  // A view's unit may carry words after it ("$000 · priced end points"): the axis is scaled by the unit alone (GRA-009).
  const parts = splitUnit(unit ?? data.unit);
  const scale = chartScale(data, type, parts.unit);
  const basis = moneyBasis(parts.unit);
  const unitText = `${[scale.label, parts.words].filter(Boolean).join(" ")}${basis ? `, ${basis}` : ""}`;
  const versionNote = data.versions && data.versions.list.length > (baseline ? 2 : 1) ? `Solid: ${data.versions.primary}; dashed or faded: other versions` : "";
  return {
    textStyle: { fontFamily: FONTS.body, color: INK.body },
    color: SERIES_COLOURS,
    animation: false,
    title: {
      text: title,
      left: 0,
      top: 0,
      textStyle: { fontSize: 16, fontWeight: 600, color: INK.offBlack, fontFamily: FONTS.title },
      // What the chart shows (GRA-015): unit, then versions, drill path and filters, then how it is drawn.
      subtext: [unitText, ...parts.rest, ...context, data.cumulative ? "cumulative" : "", versionNote, baseline ? `Dashed: baseline (${baseline})` : ""].filter(Boolean).join(" · "),
      subtextStyle: { color: INK.muted, fontSize: 12 },
    },
    legend: single
      ? { show: false }
      : {
          // Wraps onto as many rows as it needs, never paged (GRA-LEGEND-001); `fitLegend` makes room for the rows.
          type: "plain",
          bottom: 0,
          left: 0,
          right: 0,
          icon: "roundRect",
          itemWidth: 12,
          itemHeight: 12,
          textStyle: { color: INK.body },
          // The baseline is explained in the subtitle, not the legend.
          // Series with no value in the chart are left out, so the legend never lists what is not drawn (GRA-023).
          data: data.series.filter((s, i) => !styles[i]!.baseline && hasValue(s)).map((s) => s.name),
        },
    tooltip: {
      trigger: isLine ? "axis" : "item",
      axisPointer: { type: isLine ? "line" : "shadow" },
      backgroundColor: INK.white,
      borderColor: INK.rule,
      borderWidth: 1,
      textStyle: { color: INK.offBlack, fontSize: 12, fontFamily: FONTS.body },
      valueFormatter: (v: unknown) => (v === null || v === undefined ? "–" : withUnit(Number(v), scale)),
    },
    toolbox: {
      right: 0,
      top: 0,
      // Only the download buttons (added by withDownload); no Zoom, Undo zoom or Reset buttons (GRA-022).
      feature: {},
    },
    grid: { left: 8, right: 16, top: 56, bottom: single ? 12 : 40, containLabel: true },
    // Zoom by wheel or drag and reset with a double-click; no slider under the chart (GRA-022).
    dataZoom: [{ type: "inside" }],
    xAxis: { type: "category", data: data.categories, axisTick: { show: false }, axisLine: { lineStyle: { color: INK.axis } }, axisLabel: { color: INK.muted }, splitLine: { show: false } },
    yAxis: {
      type: "value",
      // Horizontal gridlines only, in the soft rule; no y-axis line (docs/style.md).
      splitLine: { show: true, lineStyle: { color: INK.softRule, width: 1 } },
      axisLine: { show: false },
      // One unit per axis (named in the subtitle); counts in the millions stay compact.
      axisLabel: {
        color: INK.muted,
        formatter: (v: number) =>
          scale.factor === 1 && Math.abs(v) >= 1e6 ? v.toLocaleString("en-NZ", { notation: "compact" }) : scaled(v, { ...scale, fixed: false }),
      },
    },
    series: [...data.series.map((s, i) => {
      const { colour, secondary, baseline: isBaseline, dash, stack } = styles[i]!;
      // A series left out of the legend (no non-zero value, GRA-024) is not drawn either, so no line is unlabelled.
      const values = s.values.map((v) => (v === null || (!isBaseline && !hasValue(s)) ? null : Number(v)));
      if (isBaseline) {
        // The baseline is a thin dashed line in the series' colour, stacked on its own when the chart stacks.
        return {
          name: s.name,
          type: "line",
          stack: stacked ? stack : undefined,
          data: values,
          itemStyle: { color: colour },
          lineStyle: { color: colour, width: 1.5, type: dash },
          showSymbol: false,
          emphasis: { focus: "series" },
          cursor: pickable ? "pointer" : "default",
        };
      }
      return {
        name: s.name,
        type: isLine ? "line" : "bar",
        // One stack per version, so versions sit side by side and are never stacked on each other.
        stack: stacked ? stack : undefined,
        areaStyle: type === "area" ? { opacity: secondary ? 0.25 : 0.85 } : undefined,
        data: values,
        // A gap of 20% of each category's width between bars (and 20% of a bar between versions side by side).
        barCategoryGap: BAR_GAP,
        barGap: BAR_GAP,
        // A negative bar keeps its series' own fill (GRA-006): no inverse colour, same colour either side of zero.
        itemStyle: isLine
          ? { color: colour }
          : { color: colour, opacity: secondary ? 0.45 : 1, borderRadius: 0, borderColor: INK.white, borderWidth: stacked ? 1 : 0 },
        lineStyle: { color: colour, width: data.versions ? (secondary ? 1.5 : 2.5) : 2, type: dash },
        symbolSize: 8,
        showSymbol: isLine && data.categories.length <= 24,
        emphasis: { focus: "series" },
        cursor: pickable ? "pointer" : "default",
      };
    }), ...(type === "stacked" && !isRate(parts.unit) ? totalLabels(data, styles, scale) : [])],
  };
}

/** True when a series has at least one value that is not empty or zero. */
const hasValue = (s: ChartData["series"][number]) => s.values.some((v) => v !== null && v !== undefined && Number(v) !== 0);

const isTotal = (s: { name?: unknown; silent?: unknown }) => s.silent === true && /^Total( \(.*\))?$/.test(String(s.name));

/**
 * After a view has redrawn some series as lines (a requirement line, a closing balance), the totals over the stacks
 * SHALL add up only the bars still drawn in each stack (GRA-012), so they are rebuilt from the series left as bars.
 */
export function retotal(option: ReturnType<typeof chartOption>, data: ChartData, type: ChartType, unit: string | undefined): ReturnType<typeof chartOption> {
  const all = option.series as { name?: unknown; type?: unknown; stack?: unknown; silent?: unknown }[];
  if (!all.some(isTotal)) return option;
  const drawn = new Set(all.filter((s) => !isTotal(s) && s.type === "bar" && s.stack !== undefined).map((s) => String(s.name)));
  const bars = { ...data, series: data.series.filter((s) => drawn.has(s.name)) };
  const styles = seriesStyles(bars, type);
  const scale = chartScale(data, type, splitUnit(unit ?? data.unit).unit);
  // Bars drawn across have their total past the end, not over the row above.
  const across = (option.yAxis as { type?: string } | undefined)?.type === "category";
  const labels = totalLabels(bars, styles, scale).map((s) => (across ? { ...s, label: { ...s.label, position: "right" } } : s));
  return { ...option, series: [...all.filter((s) => !isTotal(s)), ...labels] as typeof option.series };
}

/**
 * A total over each stacked bar (small, grey): an empty bar on top of each stack whose label is the stack's exact
 * total. Each version keeps its own stack and total; a baseline line has none.
 */
function totalLabels(data: ChartData, styles: ReturnType<typeof seriesStyles>, scale: AxisScale) {
  const bars = data.series.filter((_, i) => !styles[i]!.baseline);
  return totals({ ...data, series: bars }).byCategory.map(({ version, values }) => ({
    name: `Total${version === null ? "" : ` (${version})`}`,
    type: "bar",
    stack: `total:${version ?? ""}`,
    data: values.map(() => 0),
    // Sit on top of the positive part of the stack, not under a negative segment drawn last.
    stackStrategy: "positive",
    silent: true,
    tooltip: { show: false },
    itemStyle: { color: "transparent" },
    labelLayout: { hideOverlap: true },
    label: {
      show: true,
      position: "top",
      color: INK.muted,
      fontSize: 10,
      formatter: (p: { dataIndex: number }) => (values[p.dataIndex] === null ? "" : scaled(Number(values[p.dataIndex]), scale)),
    },
  }));
}

/**
 * The same room for the value axis' labels on every chart (UI-NEXT-009), so charts of one width start and end their
 * years at the same point. A chart with bars on their side, or a second value axis, keeps its own.
 */
export function evenLeft<T>(option: T): T {
  const y = (option as { yAxis?: { type?: string; axisLabel?: object } }).yAxis;
  return !y || Array.isArray(y) || y.type !== "value" ? option : { ...option, yAxis: { ...y, axisTick: { show: false }, axisLabel: { ...(y.axisLabel ?? {}), width: LABEL_ROOM } } };
}

/** The value labels' room evenLeft gives, and the margins Home's graphs have (NextHome's HomeGraph). */
const LABEL_ROOM = 48, PLOT = { left: 46, right: 10, yearLabels: 22 };

/**
 * A chart by year that evenLeft marked, its plot set to the margins of Home's graphs, so it lines up with the price beside it
 * (UI-NEXT-009, 015). Applied last, once the legend has its rows: the years' own labels then need room under the plot.
 */
export function evenPlot<T>(option: T): T {
  const o = option as { yAxis?: { axisLabel?: { width?: number } }; xAxis?: { data?: unknown[] } | { data?: unknown[] }[]; grid?: { bottom?: number } };
  const years = (Array.isArray(o.xAxis) ? o.xAxis[0] : o.xAxis)?.data;
  if (Array.isArray(o.yAxis) || o.yAxis?.axisLabel?.width !== LABEL_ROOM || !years?.length || !years.every((y) => /^FY\d{2,4}$/.test(String(y)))) return option;
  return { ...option, grid: { ...(o.grid ?? {}), left: PLOT.left, right: PLOT.right, bottom: Number(o.grid?.bottom ?? 0) + PLOT.yearLabels, containLabel: false } };
}

/**
 * A chart's subtitle without what the page says around it (UI-NEXT-016): no scenario names, no "by Market", no list of a
 * bridge's steps, no dashed line the key names, and nothing on what a colour or line means (UI-NEXT-028). Units, years and filters stay.
 */
/** Words that say what a colour or a kind of line means (UI-NEXT-028): the key and the chart say it on the page. */
const MARK_WORDS = /^(grey|dashed|solid|hatched|colours|right axis|priced|line): /i;

export function plainSubtitle<T>(option: T, scenarios?: ReadonlySet<string>): T {
  const o = option as { title?: { subtext?: string } };
  if (!o.title?.subtext) return option;
  const known = (p: string) => !!scenarios?.size && (scenarios.has(p) || p.split(", ").every((n) => scenarios.has(n)));
  return { ...option, title: { ...o.title, subtext: o.title.subtext.split(" · ").filter((p) => !known(p) && !MARK_WORDS.test(p) && !/^dashed: baseline/.test(p) && !(p.startsWith("dashed: ") && known(p.slice(8))) && !/^(by [^:]+|in this order: .*)$/.test(p)).join(" · ") } };
}

/** Words without the marks that would start a style in ECharts' rich text. */
const plainText = (t: string) => t.replace(/[{}|]/g, " ");

/** A title on one line of a phone (UI-SITE-004): smaller where it is long, then without the scenarios after its last commas. */
export function lineTitle(title: string, width: number): { text: string; size: number } {
  const size = (text: string) => [15, 14, 13].find((s) => wordsWidth(text, s, 600, FONTS.title) <= width);
  const parts = title.split(", ");
  for (let n = parts.length; n > 0; n--) {
    const text = parts.slice(0, n).join(", "), fits = size(text);
    if (fits) return { text, size: fits };
  }
  return { text: title, size: 13 };
}

/**
 * A phone chart that shares the screen with another (UI-NEXT-019): the unit beside the title where both fit on one
 * line, and no spare room over the plot.
 */
export function lowOption<T>(option: T, width: number): T {
  const o = option as { title?: { text?: string; subtext?: string; textStyle?: object }; grid?: object };
  const text = o.title?.text ?? "", unit = o.title?.subtext ?? "";
  const one = !unit || wordsWidth(text, 15, 600, FONTS.title) + wordsWidth(unit, 12) + 20 <= width;
  // On one line where it can be (UI-SITE-004); a title still too long runs onto the next, never cut.
  const line = lineTitle(text, width - 8);
  const titleRows = one && unit ? 1 : Math.max(1, rowsOf(line.text.split(" ").map((x) => wordsWidth(x, line.size, 600, FONTS.title)), width - 8, 4.5));
  const title = o.title && one && unit
    ? { ...o.title, top: 0, padding: [5, 0], subtext: "", text: `{name|${plainText(text)}}  {unit|${plainText(unit)}}`, textStyle: { ...(o.title.textStyle ?? {}), rich: { name: { fontFamily: FONTS.title, fontSize: 15, fontWeight: 600, color: INK.offBlack }, unit: { fontFamily: FONTS.body, fontSize: 12, fontWeight: 400, color: INK.muted } } } }
    : o.title && { ...o.title, top: 0, padding: [5, 0], itemGap: 3, text: line.text, textStyle: { ...(o.title.textStyle ?? {}), fontSize: line.size, lineHeight: 18, width: width - 8, overflow: "break" } };
  return {
    ...option,
    ...(title ? { title } : {}),
    grid: { ...(o.grid ?? {}), top: (one ? 46 : 64) + (titleRows - 1) * 18 },
  } as T;
}
/** The height of the key under a chart on a phone (px): one line, which slides sideways. styles.css has the same number. */
export const PHONE_KEY = 26;

/** A phone chart whose key is the page's own sliding line (GRA-PHONE-004), not drawn in the picture: one row of room for it. */
export function slideKey<T>(option: T): T {
  const o = option as { legend?: object; grid?: object };
  const some = keyNames(option).length > 0;
  return { ...option, ...(some ? { legend: { ...o.legend, show: false } } : {}), grid: { ...(o.grid ?? {}), bottom: some ? PHONE_KEY + 2 : 4 } };
}

/** A low graph on an Overview (UI-NEXT-032): title and unit on one line clear of the periods' names, and a key of over two lines as one that slides, so the plot keeps its room. */
export const slides = (option: unknown, width: number): boolean => legendRows(keyNames(option), width - 16) > 2;
export function lowGlanceOption<T>(option: T, width: number): T {
  const low = lowOption(option, width) as T & { grid?: { top?: number } };
  const clear = { ...low, grid: { ...low.grid, top: Number(low.grid?.top ?? 46) + 6 } };
  return stepNames(evenPlot(slides(option, width) ? slideKey(clear) : fitLegend(clear, width)), width);
}

/** One name in a phone chart's key: the series, its words there, and how it is drawn. */
export interface KeyMark { series: string; name: string; color: string; mark: "box" | "line" | "dash" }

/** The key of an option, in its legend's order, with each series' colour as drawn. */
export function keyMarks(option: unknown, colour: (series: string, index: number) => string): KeyMark[] {
  const o = option as { legend?: { data?: unknown[] }; series?: { name?: string; type?: string; areaStyle?: unknown; lineStyle?: { type?: unknown } }[] };
  const series = o.series ?? [];
  const raw = (o.legend?.data ?? series.map((s) => s.name)).map((d) => (typeof d === "string" ? d : String((d as { name?: string } | undefined)?.name ?? "")));
  return keyNames(option).flatMap((name, i) => {
    const at = series.findIndex((s) => s.name === raw[i]), s = series[at];
    if (!s) return [];
    const line = s.type === "line" && !s.areaStyle;
    return [{ series: raw[i]!, name, color: colour(raw[i]!, at), mark: line ? (s.lineStyle?.type && s.lineStyle.type !== "solid" ? "dash" : "line") : "box" }];
  });
}

/** Where two cards side by side start and what they hold besides their charts, to size the charts to the screen (UI-NEXT-023). */
interface Desk { window: number; top: number; others: number; settings: boolean }
export function deskOf(card: HTMLElement): Desk {
  const others = [...(card.parentElement?.children ?? [])].map((c) => {
    const el = c.querySelector(".chart-frame, .next-aligned");
    if (!el) return 0;
    const box = el.getBoundingClientRect(), edge = parseFloat(getComputedStyle(c).paddingBottom) || 0;
    let below = 0;
    for (let n: Element = el; n !== c; n = n.parentElement!) for (const s of n.parentElement!.children) {
      const r = s.getBoundingClientRect();
      if (s !== n && r.height && r.top >= box.bottom - 1) below = Math.max(below, r.bottom - box.bottom);
    }
    return box.top - c.getBoundingClientRect().top + below + edge;
  });
  return { window: document.documentElement.clientHeight, top: Math.round(card.getBoundingClientRect().top + window.scrollY), others: Math.ceil(Math.max(0, ...others)), settings: !!card.closest(".next-topic.with-row") };
}

/** The names in an option's key, as they are written there. */
function keyNames(option: unknown): string[] {
  const { legend, series } = option as { legend?: { show?: boolean; data?: unknown[]; formatter?: unknown }; series?: { name?: string }[] };
  if (!legend || legend.show === false) return [];
  const raw = (legend.data ?? (series ?? []).map((s) => s.name)).map((d) => (typeof d === "string" ? d : String((d as { name?: string } | undefined)?.name ?? "")));
  return typeof legend.formatter === "function" ? raw.map((n) => String((legend.formatter as (x: string) => string)(n))) : raw;
}

type YearAxis = { data?: unknown[]; axisLabel?: object };

/**
 * A chart beside another (UI-NEXT-021): the title on one line where a smaller size allows it, stopping short of the
 * buttons, the subtitle under it across the chart, and the plot and key where the two share them.
 */
export function pairOption<T>(option: T, width: number, height: number, shared: PairShared): { option: T; top: number; key: number; size: number } {
  const o = option as { grid?: object; title?: { text?: string; subtext?: string; textStyle?: object; subtextStyle?: object }; toolbox?: { show?: boolean; feature?: object }; legend?: { show?: boolean } };
  const buttons = o.toolbox && o.toolbox.show !== false ? Object.keys(o.toolbox.feature ?? {}).length : 0;
  const room = Math.max(80, width - buttons * 26 - 8);
  const head = pairTitle(o.title?.text ?? "", o.title?.subtext ?? "", room, width);
  const names = keyNames(option);
  const own = names.length ? rowsOf(names.map((n) => 12 + 5 + wordsWidth(n, 12)), width - 4, 10) * PAIR.row : 0;
  const top = Math.max(head.top, shared.top), key = Math.max(own, shared.key);
  const plot = evenPlot({ ...option, grid: { ...(o.grid ?? {}), top, bottom: key } }) as T & { grid: { containLabel?: boolean }; xAxis?: YearAxis | YearAxis[] };
  const byYear = plot.grid.containLabel === false;
  const everyFew = (x: YearAxis): YearAxis => ({ ...x, axisLabel: { ...(x.axisLabel ?? {}), interval: yearStep(x.data?.length ?? 1, width - PLOT.left - PLOT.right) - 1 } });
  return {
    top: head.top,
    key: own,
    size: head.size,
    option: {
      ...plot,
      ...(o.title ? { title: { ...o.title, top: 0, padding: 0, itemGap: PAIR.gap, textStyle: { ...(o.title.textStyle ?? {}), fontSize: Math.min(head.size, shared.size ?? head.size), lineHeight: PAIR.title, width: room, overflow: "break" }, subtextStyle: { ...(o.title.subtextStyle ?? {}), fontSize: 12, lineHeight: PAIR.sub, width: width - 4, overflow: "break" } } } : {}),
      // The buttons on the title's line, clear of the subtitle.
      ...(o.toolbox ? { toolbox: { ...o.toolbox, top: -8 } } : {}),
      ...(names.length ? { legend: { ...o.legend, type: "plain", top: height - key, bottom: "auto", padding: 0, itemGap: 10 } } : {}),
      ...(byYear ? { xAxis: Array.isArray(plot.xAxis) ? plot.xAxis.map(everyFew) : plot.xAxis && everyFew(plot.xAxis) } : {}),
    },
  };
}

/** The ends of the value axis as drawn; null where there is not one from zero. */
function drawnLines(c: echarts.ECharts, option: unknown): { low: number; high: number } | null {
  if (Array.isArray((option as { yAxis?: unknown }).yAxis) || (option as { yAxis?: { type?: string } }).yAxis?.type !== "value") return null;
  const scale = (c as unknown as { getModel: () => { getComponent: (t: string, i: number) => { axis?: { scale?: { getExtent: () => [number, number] } } } | undefined } }).getModel().getComponent("yAxis", 0)?.axis?.scale;
  const [low, high] = scale?.getExtent() ?? [1, 0];
  return low <= 0 && high >= 0 && high > low ? { low, high } : null;
}

/** On a phone, the years named at the same steps and size as on the graph beside it (UI-NEXT-021). */
function evenYears<T>(option: T, width: number): T {
  const x = (option as { xAxis?: YearAxis | YearAxis[] }).xAxis;
  if (!x || !(Array.isArray(x) ? x[0] : x)?.data?.every((y) => /^FY\d{2,4}$/.test(String(y)))) return option;
  const one = (a: YearAxis): YearAxis => (a.data ? { ...a, axisLabel: { ...(a.axisLabel ?? {}), fontSize: 12, hideOverlap: false, interval: yearStep(a.data.length, width - PLOT.left - PLOT.right) - 1 } } : a);
  return { ...option, xAxis: Array.isArray(x) ? x.map(one) : one(x) };
}

/** A bridge's few steps are all named on a phone, each on as many lines as its bar's width needs (GRA-PHONE-004). */
export function stepNames<T>(option: T, width: number): T {
  const o = option as { toolbox?: { show?: boolean }; xAxis?: YearAxis & { axisLabel?: { overflow?: string; fontSize?: number } } };
  const n = o.xAxis?.data?.length ?? 0, each = n ? Math.floor((width - 56) / n) - 4 : 0;
  if (o.toolbox?.show !== false || o.xAxis?.axisLabel?.overflow !== "break" || each < 44) return option;
  return { ...option, xAxis: { ...o.xAxis, axisLabel: { ...o.xAxis.axisLabel, interval: 0, hideOverlap: false, width: each, fontSize: 12 } } };
}

/** An option fitted to the width it is drawn at: its title and key given their lines, and its plot lined up. */
const fitWidth = <T,>(option: T, width: number, phone: boolean, low: boolean): T => stepNames(evenPlot(low ? evenYears(slideKey(lowOption(option, width)), width) : fitTitle(phone ? slideKey(option) : fitLegend(option, width), width)), width);

/** A phone chart with the screen's height to itself: its title still on one line; one too long for that is left to wrap. */
function phoneTitle<T>(option: T, width: number): T {
  const o = option as { title?: { text?: string; textStyle?: object } };
  if (!o.title || !width) return option;
  const line = lineTitle(o.title.text ?? "", width - 16);
  if (wordsWidth(line.text, line.size, 600, FONTS.title) > width - 16) return option;
  return { ...option, title: { ...o.title, text: line.text, textStyle: { ...(o.title.textStyle ?? {}), fontSize: line.size } } };
}

/**
 * A chart in the style of Home's graph (UI-NEXT-012): a larger title, plain lines without a ring on every year, and no
 * words under the title for what the scenario bar already says.
 */
export function homeStyle<T>(option: T, phone = false): T {
  const o = option as { title?: { subtext?: string; textStyle?: object }; series?: { type?: string }[] };
  const subtext = (o.title?.subtext ?? "").split(" · ").filter((p) => !/^(Solid: |Dashed: baseline )/.test(p)).join(" · ");
  return {
    ...option,
    ...(o.title ? { title: { ...o.title, subtext, textStyle: { ...(o.title.textStyle ?? {}), fontSize: phone ? 15 : 20 } } } : {}),
    ...(Array.isArray(o.series) ? { series: o.series.map((s) => (s.type === "line" ? { ...s, showSymbol: false } : s)) } : {}),
  };
}

/** What the Download image form reads from the chart on the page: its option and the zoom range shown. */
/** Each chart on the page by its element, so a page (Key charts) can read every chart's numbers (GRA-XLSX-006). */
export const chartSources = new WeakMap<Element, { current: ChartImageSource | null }>();

export interface ChartImageSource {
  option: () => ReturnType<typeof chartOption>;
  /** The numbers drawn (before a phone folds series away), for Download data (Excel) (GRA-XLSX-005). */
  data: () => ChartData;
  zoom: () => { start: number; end: number; from: string; to: string } | null;
  /** The value axis' scale, for a real PowerPoint chart in the axis' own unit (GRA-PACK-007). */
  scale?: () => AxisScale;
  /** The title and subtitle with full names, for the numbers' downloads, and the chart name of a series (UI-CNAME-003). */
  fullTitle?: () => { text?: string; subtext?: string };
  word?: (name: string) => string;
}

export function Chart(props: {
  data: ChartData;
  type: "bar" | "stacked" | "line" | "area";
  title: string;
  unit?: string | undefined;
  onPick?: ((series: string) => void) | undefined;
  /**
   * A height in px set by the chart's rows (horizontal bars: one row per project, pool or category). Without it the
   * height follows the width by the screen ratio (GRA-SIZE-001 to 004).
   */
  rows?: number | undefined;
  /** Versions, drill path and filters in words, shown in the subtitle. */
  context?: string[] | undefined;
  /**
   * Filled with a way to read the chart for the Download image form, for a page that offers the form itself (Explore,
   * the three-panel pages). Without it the chart offers Download image from its own toolbar (GRA-STYLE-004).
   */
  imageSource?: { current: ChartImageSource | null } | undefined;
  /** Fold series beyond the eighth into "Other" (default true). Views that colour their own series turn it off. */
  fold?: boolean;
  /**
   * Last step before drawing: a view adds its own marks (period lines, overlay lines, hatching) to the option. The
   * chart's height and width in px are passed for marks that need to know how much room a bar has.
   */
  decorate?: ((option: echarts.EChartsOption, data: ChartData, height: number, width: number) => echarts.EChartsOption) | undefined;
}) {
  const el = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  const pick = useRef(props.onPick);
  const shown = useRef<ChartData | null>(null);
  // The option last drawn, before its legend was fitted to the width.
  const drawn = useRef<unknown>(null);
  // How the option is fitted to a width: by itself, as one of two on a phone (UI-NEXT-019), or beside another (UI-NEXT-021).
  const fit = useRef<(option: unknown, width: number) => unknown>((o) => o);
  const pair = useContext(PairContext), say = usePairNeeds();
  const beside = useRef(false);
  // A phone's key, and the series a tap on it has put away.
  const [key, setKey] = useState<KeyMark[]>([]);
  const [off, setOff] = useState<string[]>([]);
  const tapKey = (name: string) => {
    chart.current?.dispatchAction({ type: "legendToggleSelect", name });
    setOff((k) => (k.includes(name) ? k.filter((n) => n !== name) : [...k, name]));
  };
  const drawnTop = useRef<number | undefined>(undefined);
  const drawnBottom = useRef<number | undefined>(undefined);
  pick.current = props.onPick;
  // Under 700 px wide the phone rules apply (GRA-PHONE-001 to 004): fewer series, larger text.
  const phone = usePhone();
  // On a card that offers drill-through (UI-DRILL-001), a click also opens the rows behind the value.
  const periods = useContext(PeriodsContext);
  const glance = useContext(GlanceContext), glanceCard = useContext(GlanceCardContext), drills = useContext(DrillContext);
  const drillTo = glance ? null : drills;
  const drill = useRef(drillTo);
  drill.current = drillTo;
  // The airport's chart colours and ratios from the input files (GRA-STYLE-003), and the source line for images.
  const { style, sourceNote, share, names = FULL_NAMES, scenarios } = useContext(ChartExportContext);
  // The chart's size (GRA-SIZE-001 to 004): its height follows the width it has by the screen ratio, capped by the
  // window's height, and it is narrowed (centred) rather than drawn wider than the widest ratio.
  const [space, setSpace] = useState<{ width: number; window: number; pair: number | null; desk: Desk | null; above: number }>({ width: 0, window: typeof window === "undefined" ? 900 : window.innerHeight, pair: null, desk: null, above: 0 });
  // The row of buttons over a chart that has a card to itself: its downloads and lock go there (UI-NEXT-004).
  const [row, setRow] = useState<Element | null>(null);
  // Before the page is painted, so a chart never shows at one height and then jumps to another.
  useLayoutEffect(() => {
    const f = frame.current;
    if (!f) return;
    const measure = () => setSpace((s) => {
      const width = Math.round(f.clientWidth), win = window.innerHeight;
      // One of a page's two cards: on a phone both fit the screen, whatever else this one holds (UI-NEXT-019). The
      // page's own height stays put while a phone's address bar slides away, so the charts do not jump on a scroll.
      const card = f.closest<HTMLElement>(".next-pair > .next-card");
      const alone = !!card && card.querySelectorAll(".chart-frame").length === 1;
      const desk = alone && !isPhone(window.innerWidth) ? deskOf(card) : null;
      const pair = card && alone ? phonePairHeight(document.documentElement.clientHeight, card.offsetHeight - f.offsetHeight, !!f.closest(".next-topic.with-row")) : null;
      const above = aboveGraph(f);
      return s.width === width && s.window === win && s.above === above && s.pair === pair && JSON.stringify(s.desk) === JSON.stringify(desk) ? s : { width, window: win, pair, desk, above };
    });
    const measureRow = () => { const card = f.closest(".next-pair > .next-card"); setRow(card && card.querySelectorAll(".chart-frame").length === 1 ? card.querySelector(":scope > .next-tools") : null); };
    const all = () => { measure(); measureRow(); };
    all();
    const ro = new ResizeObserver(all);
    ro.observe(f);
    const card = f.closest(".next-pair > .next-card");
    if (card) ro.observe(card);
    // A row of settings that comes or goes under the charts changes the room they have.
    const under = f.closest(".next-topic")?.querySelector(":scope > .next-side");
    if (under) ro.observe(under);
    window.addEventListener("resize", measure);
    return () => { ro.disconnect(); window.removeEventListener("resize", measure); };
  }, []);
  const fits = chartSize(space.width, space.window, { screen: style.screen, rows: props.rows, phone, share });
  // A chart by several others keeps room for its words, so its plot is not squashed (UI-NEXT-009).
  const paired = phone && props.rows === undefined ? space.pair : null;
  const desk = pair?.side && !phone && props.rows === undefined ? space.desk : null;
  const usual = desk ? { width: space.width, height: deskPairHeight(desk.window, desk.top, desk.others, space.width, Math.max(fits.height, 330), desk.settings) } : paired !== null ? { ...fits, height: paired } : periods && !phone && props.rows === undefined ? { ...fits, height: Math.max(fits.height, 330) } : fits;
  // On an Overview two to a row, no taller than its card, which leaves room for a second row (UI-NEXT-032).
  const size = glanceCard === null || phone ? usual : { width: space.width, height: glanceChartHeight(glanceCard, space.above, usual.height) };
  const lowGlance = glanceCard !== null && !phone && size.height < LOW_GLANCE_CHART;
  const ownSource = useRef<ChartImageSource | null>(null);
  const source = props.imageSource ?? ownSource;
  const [download, setDownload] = useState(false);
  // The axes as locked by the padlock (GRA-LOCK-001): the value axes' ranges and the categories along x, kept while
  // the chart is changed; null while they follow the data.
  const lock = useRef<AxisLock | null>(null);
  const [locked, setLocked] = useState(false);
  const toggleLock = useRef(() => {});
  toggleLock.current = () => {
    const c = chart.current;
    if (lock.current || !c || !shown.current) { lock.current = null; setLocked(false); return; }
    lock.current = readLock(c, shown.current.categories);
    setLocked(true);
  };
  const openDownload = useRef(() => setDownload(true));
  // A small chart's own buttons show while the pointer is over it; where nothing can hover they always show.
  const over = useRef(typeof window !== "undefined" && !!window.matchMedia?.("(hover: none)").matches);
  const hover = (on: boolean) => {
    if (glance || phone || row || !periods || lock.current || window.matchMedia("(hover: none)").matches) return;
    over.current = on;
    chart.current?.setOption({ toolbox: { iconStyle: { opacity: on ? 1 : 0 } } });
  };
  const fileBase = () => exportFileName(props.title || "chart", props.context ?? [], today(), "x").replace(/\.x$/, "");
  const saveExcel = useRef(() => {});
  saveExcel.current = () => {
    const src = source.current;
    if (src) void downloadChartData(src, fileBase(), sourceNote);
  };
  const saveCsv = useRef(() => {});
  saveCsv.current = () => {
    const src = source.current;
    if (src) downloadChartCsv(src, fileBase());
  };

  // Copy image (UI-COPY-002): the chart as drawn, without its buttons, on white at twice the screen's sharpness.
  const [copied, setCopied] = useState<string | null>(null);
  const copyPicture = useRef(() => {});
  copyPicture.current = () => {
    const c = chart.current;
    if (!c) return;
    const say = (text: string) => { setCopied(text); setTimeout(() => setCopied(null), 2500); };
    copyImage(c.getDataURL({ type: "png", pixelRatio: 2, backgroundColor: INK.white, excludeComponents: ["toolbox", "dataZoom"] }))
      .then(() => say("Copied the chart as a picture."), (e) => say(e instanceof Error && /cannot copy/.test(e.message) ? e.message : "The chart could not be copied: use Download image instead."));
  };

  useEffect(() => {
    if (!el.current) return;
    const c = echarts.init(el.current, undefined, { renderer: "canvas" });
    chart.current = c;
    chartSources.set(el.current, source);
    // A double-click on the chart shows every category again after a wheel or drag zoom (GRA-022).
    c.getZr().on("dblclick", () => c.dispatchAction({ type: "dataZoom", start: 0, end: 100 }));
    c.on("click", (p) => {
      const s = p.seriesIndex === undefined ? undefined : shown.current?.series[p.seriesIndex];
      // Small steps added together have no one row behind them (GRA-WATERFALL-002).
      if (isOther(String(p.name))) return;
      if (s) pick.current?.(groupOf(s));
      const cats = shown.current?.categories ?? [];
      const category = cats.find((x) => shortYears(x) === p.name) ?? (p.dataIndex !== undefined ? cats[p.dataIndex] : undefined);
      if (s) drill.current?.({ category, series: groupOf(s), version: s.version });
    });
    // A new width can need more or fewer legend rows (GRA-LEGEND-001).
    const resize = new ResizeObserver(() => {
      if (drawn.current && el.current) {
        const fitted = fit.current(drawn.current, el.current.clientWidth) as { grid?: { top?: number; bottom?: number }; title?: unknown; legend?: unknown; xAxis?: unknown };
        // Only the plot's margins and the title's width change, merged in, so a zoom is kept.
        if (fitted.grid?.bottom !== drawnBottom.current || fitted.grid?.top !== drawnTop.current) { drawnBottom.current = fitted.grid?.bottom; drawnTop.current = fitted.grid?.top; c.setOption({ grid: fitted.grid ?? {} } as echarts.EChartsOption); }
        if (fitted.title) c.setOption({ title: fitted.title, ...(beside.current ? { legend: fitted.legend, xAxis: fitted.xAxis } : {}) } as echarts.EChartsOption);
      }
      c.resize();
    });
    resize.observe(el.current);
    // A phone can drop a canvas's picture while the browser is in the background, leaving the chart blank: draw it all
    // again when the picture is given back and when the page is shown (GRA-REDRAW-001). The events do not bubble.
    const redraw = () => { if (!document.hidden) repaint(c); };
    const box = el.current;
    box.addEventListener("contextrestored", redraw, true);
    document.addEventListener("visibilitychange", redraw);
    return () => {
      box.removeEventListener("contextrestored", redraw, true);
      document.removeEventListener("visibilitychange", redraw);
      resize.disconnect();
      c.dispose();
    };
  }, []);

  useEffect(() => {
    const c = chart.current;
    if (!c) return;
    // Locked axes keep the categories they had (GRA-LOCK-001): values on others are left out, missing ones blank.
    const byYear = props.data.categories.length > 0 && props.data.categories.every((x) => /^FY\d{4}$/.test(x));
    const years = pair && props.rows === undefined && byYear ? pair.shared.years : null;
    const own = lock.current ? onCategories(props.data, lock.current.categories) : years ? onCategories(props.data, years) : props.data;
    const folded = props.fold === false ? own : foldOther(own, props.type);
    const data = largestFirst(phone && props.fold !== false ? phoneFold(folded, PHONE_SERIES, props.type) : folded, props.type);
    shown.current = data;
    const base = chartOption(data, props.type, props.title, props.unit, !!pick.current || !!drill.current, props.context);
    // A view adds its own marks (period lines, overlay lines, hatching) as the last step.
    // The decorated option keeps the house-rule option's shape (decorators only add marks), so the image export can read it.
    const desk = props.decorate ? retotal(props.decorate(base as unknown as echarts.EChartsOption, data, size.height, size.width || space.width) as unknown as typeof base, data, props.type, props.unit) : base;
    // Every chart is drawn in the airport's colours when the input files set them (GRA-STYLE-003).
    const styled = inStyle(desk, style);
    // Years read FY28 on the page and in every picture and slide made from it (GRA-YEAR-002).
    // Scenarios and versions under their chart names (UI-CNAME-003); a series that is not one keeps its own.
    const plain = new Set(data.seriesColumn && data.seriesColumn !== "Version" ? data.series.filter((s) => s.version === undefined).map((s) => s.name) : []);
    const short = withChartNames(styled, names, plain);
    const sized = phone ? phoneOption(short, data.categories.length) : short;
    // The pricing periods are shaded behind every chart by year, and every plot lines up (UI-NEXT-008, 009).
    const option = shortYearsIn(periods ? homeStyle(evenLeft(withDefaultBands(sized, data.categories, periods)), phone) : sized);
    const scale = chartScale(data, props.type, splitUnit(props.unit ?? data.unit).unit);
    // Every chart offers Download image, data (Excel) and data (CSV) from its toolbar, off on a phone (GRA-STYLE-004, GRA-CSV-001).
    // On the page the scenario bar and the legend say it already; a picture or slide keeps the words (UI-NEXT-016).
    const worded = periods ? plainSubtitle(option, scenarios) : option;
    // On a page's Overview a chart is a picture to press: no zoom to catch the wheel, no buttons (UI-NEXT-027).
    // Nor a value on every bar: those wait on the chart's own page (UI-NEXT-028).
    const said = glance ? { ...noLabels(worded), dataZoom: [], toolbox: { ...worded.toolbox, show: false } } as typeof worded : worded;
    const kept = lock.current ? withAxes(said, lock.current) : said;
    const withTools = () => withDownload(withLock(kept, !!lock.current, () => toggleLock.current()), () => openDownload.current(), () => saveExcel.current(), () => saveCsv.current(), () => copyPicture.current());
    // They are one button in the row over the chart, or, on one of several small charts, show under the pointer.
    const shownOption = phone ? kept : row ? { ...kept, toolbox: { ...kept.toolbox, show: false } } as typeof kept : periods && !lock.current ? { ...withTools(), toolbox: { ...withTools().toolbox, iconStyle: { opacity: over.current ? 1 : 0 } } } as typeof kept : withTools();
    const wide = el.current?.clientWidth ?? 0;
    const aligned = pair && !phone && pair.side && props.rows === undefined ? pair.shared : null;
    beside.current = !!aligned;
    // Last of all the key draws a line for a line and dashes for a dashed one (GRA-LEGEND-002).
    fit.current = (o, w) => lineKeys(aligned ? pairOption(o, w, size.height, aligned).option : lowGlance ? lowGlanceOption(o, w) : fitWidth(phone && paired === null ? phoneTitle(o, w) : o, w, phone, paired !== null));
    const fitted = fit.current(shownOption, wide) as typeof shownOption;
    c.setOption(fitted, { notMerge: true });
    // On a phone the key is a line of the page's own under the plot, which slides (GRA-PHONE-004); drawn afresh, all show.
    const marks = phone || (lowGlance && slides(shownOption, wide)) ? keyMarks(shownOption, (_, seriesIndex) => String(c.getVisual({ seriesIndex }, "color") ?? INK.muted)) : [];
    setKey((k) => (JSON.stringify(k) === JSON.stringify(marks) ? k : marks));
    setOff((k) => (k.length ? [] : k));
    if (pair && props.rows === undefined) {
      const needs = aligned ? pairOption(shownOption, wide, size.height, aligned) : { top: 0, key: 0, size: undefined };
      const y = lock.current ? null : drawnLines(c, fitted);
      say({ years: byYear ? props.data.categories : null, top: needs.top, key: needs.key, span: y, height: size.height, ...(needs.size ? { size: needs.size } : {}) });
      if (aligned?.lines && y) {
        const lines = linesOf(y.low, aligned.lines), step = sharedStep(y.low, y.high, lines);
        c.setOption({ yAxis: { min: 0 - lines.down * step, max: lines.up * step, interval: step } });
      }
    }
    drawn.current = shownOption;
    drawnTop.current = (fitted as { grid?: { top?: number } }).grid?.top;
    drawnBottom.current = (fitted as { grid?: { bottom?: number } }).grid?.bottom;
    source.current = {
      option: () => option,
      data: () => folded,
      scale: () => scale,
      fullTitle: () => shortYearsIn({ title: { text: String(styled.title?.text ?? ""), subtext: String(styled.title?.subtext ?? "") } }).title,
      word: chartWords(styled, names, plain),
      zoom: () => {
        const z = (c.getOption() as { dataZoom?: { start?: number; end?: number; startValue?: number; endValue?: number }[] }).dataZoom?.[0];
        const start = z?.start ?? 0, end = z?.end ?? 100;
        if (start <= 0 && end >= 100) return null;
        const last = data.categories.length - 1;
        const from = data.categories[Math.max(0, Math.min(last, z?.startValue ?? Math.round((start / 100) * last)))]!;
        const to = data.categories[Math.max(0, Math.min(last, z?.endValue ?? Math.round((end / 100) * last)))]!;
        return { start, end, from: shortYears(from), to: shortYears(to) };
      },
    };
  }, [glance, props.data, props.type, props.title, props.unit, (props.context ?? []).join("\u0000"), props.fold, props.decorate, phone, style, names, scenarios, locked, periods, paired, lowGlance, pair, row, props.rows, props.decorate || pair ? size.height : 0, props.decorate ? space.width : 0]);

  return (
    <>
      <div ref={frame} className="chart-frame" onMouseEnter={() => hover(true)} onMouseLeave={() => hover(false)}>
        <div ref={el} className="chart" style={{ height: size.height, width: size.width && size.width < space.width ? size.width : "100%" }} />
        {key.length > 0 && <div className="chart-key slide-key" role="group" aria-label="Key">{key.map((k) => <button key={k.series} aria-pressed={!off.includes(k.series)} onClick={() => tapKey(k.series)}><i className={k.mark} style={{ color: k.color }} />{k.name}</button>)}</div>}
      </div>
      {row && !phone && createPortal(
        <Menu className={locked ? "next-more-tools on" : "next-more-tools"} title="Download, copy or lock" label={<DownloadIcon />} choices={[
          { key: "image", label: "Download image", pick: () => openDownload.current() },
          { key: "excel", label: "Download data (Excel)", pick: () => saveExcel.current() },
          { key: "csv", label: "Download data (CSV)", pick: () => saveCsv.current() },
          { key: "copy", label: "Copy image", pick: () => copyPicture.current() },
          { key: "lock", label: locked ? "Unlock the axes" : "Lock the axes", group: "lock", on: locked, pick: () => toggleLock.current() },
        ]} />, row)}
      {copied && <p className="hint chart-copied" role="status">{copied}</p>}
      {download && (
        <DownloadImage source={source} fileName={fileBase()} sourceNote={sourceNote} onClose={() => setDownload(false)} />
      )}
    </>
  );
}

/**
 * Save a chart's numbers as an xlsx workbook of one sheet (GRA-XLSX-005, 006): its title and subtitle as drawn, the
 * source line, then the categories as rows and the series as columns.
 */
export async function downloadChartData(src: ChartImageSource, fileBase: string, sourceNote: string): Promise<void> {
  const o = { title: src.fullTitle?.() ?? (src.option() as { title?: { text?: string; subtext?: string } }).title };
  const sheet = chartSheet(withDrawnSeries(src.data(), src.option()), { title: o.title?.text ?? fileBase, subtitle: o.title?.subtext ?? "", source: `Source: ${sourceNote}` });
  const bytes = await writeChartWorkbook(chartWorkbookPlan([sheet]));
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  saveFile(chartExcelFileName(fileBase), url);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Save the numbers a chart draws as CSV (GRA-CSV-001), laid out as the page's Chart data (CSV) (GRA-003, GRA-011). */
export function downloadChartCsv(src: ChartImageSource, fileBase: string): void {
  // What the chart draws, lines its data does not hold included (GRA-MIX-004).
  const data = withDrawnSeries(src.data(), src.option());
  const url = URL.createObjectURL(new Blob([toCsv(data, categoryHeader(data))], { type: "text/csv" }));
  saveFile(`${fileBase}.csv`, url);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The option with Download image, data (Excel) and data (CSV) buttons on the chart's toolbar (GRA-STYLE-004). */
export function withDownload<T>(option: T, onClick: () => void, onExcel?: () => void, onCsv?: () => void, onCopy?: () => void): T {
  const o = option as { toolbox?: { show?: boolean; feature?: Record<string, unknown> } };
  if (!o.toolbox || o.toolbox.show === false) return option;
  // Beside it, Download data (Excel) (GRA-XLSX-005).
  const excel = onExcel ? { myExcel: { show: true, title: "Download data (Excel)", icon: SHEET_ICON, onclick: onExcel } } : {};
  // And Download data (CSV) (GRA-CSV-001).
  const csv = onCsv ? { myCsv: { show: true, title: "Download data (CSV)", icon: CSV_ICON, onclick: onCsv } } : {};
  // Last, Copy image (UI-COPY-002).
  const copy = onCopy ? { myCopy: { show: true, title: "Copy image", icon: COPY_ICON, onclick: onCopy } } : {};
  // Titles show as a tooltip, so "Download image" is not cut off at the chart's right edge.
  return { ...o, toolbox: { ...o.toolbox, showTitle: false, tooltip: { show: true, formatter: (p: { title?: string }) => p.title ?? "" }, feature: { ...(o.toolbox.feature ?? {}), myDownload: { show: true, title: "Download image", icon: DOWNLOAD_ICON, onclick: onClick }, ...excel, ...csv, ...copy } } } as T;
}

/** The axes as locked (GRA-LOCK-001): each value axis's range, the categories along x and the zoom shown. */
export interface AxisLock {
  y: { min: number; max: number }[];
  categories: string[];
  zoom: { start: number; end: number } | null;
}

/** Read the axes as drawn now, to lock them (GRA-LOCK-001). */
function readLock(c: echarts.ECharts, categories: string[]): AxisLock {
  const model = (c as unknown as { getModel: () => { getComponent: (t: string, i: number) => { axis?: { scale?: { getExtent: () => [number, number] } } } | undefined } }).getModel();
  const y: { min: number; max: number }[] = [];
  for (let i = 0; i < 4; i++) {
    const ext = model.getComponent("yAxis", i)?.axis?.scale?.getExtent();
    if (!ext) break;
    y.push({ min: ext[0], max: ext[1] });
  }
  const z = (c.getOption() as { dataZoom?: { start?: number; end?: number }[] }).dataZoom?.[0];
  const zoom = z && ((z.start ?? 0) > 0 || (z.end ?? 100) < 100) ? { start: z.start ?? 0, end: z.end ?? 100 } : null;
  return { y, categories: [...categories], zoom };
}

/** The data laid on the locked categories (GRA-LOCK-001): a category the lock lacks is left out, one the data lacks is blank. */
export function onCategories(data: ChartData, categories: readonly string[]): ChartData {
  if (categories.length === data.categories.length && categories.every((c, i) => c === data.categories[i])) return data;
  const at = categories.map((c) => data.categories.indexOf(c));
  const pick = <V,>(values: readonly (V | null)[]) => at.map((i) => (i < 0 ? null : (values[i] ?? null)));
  return {
    ...data,
    categories: [...categories],
    series: data.series.map((s) => ({
      ...s,
      values: pick(s.values),
      ...(s.ratioParts ? { ratioParts: { ...s.ratioParts, numerator: pick(s.ratioParts.numerator), denominator: pick(s.ratioParts.denominator) } } : {}),
    })),
  };
}

/** The option with its value axes fixed to the locked ranges and the locked zoom (GRA-LOCK-001). */
export function withAxes<T>(option: T, lock: AxisLock): T {
  const o = option as { yAxis?: unknown; dataZoom?: unknown };
  const fix = (a: object, i: number) => (lock.y[i] ? { ...a, min: lock.y[i]!.min, max: lock.y[i]!.max, scale: false } : a);
  const yAxis = Array.isArray(o.yAxis) ? o.yAxis.map((a, i) => fix(a as object, i)) : o.yAxis ? fix(o.yAxis as object, 0) : o.yAxis;
  const dataZoom = lock.zoom && Array.isArray(o.dataZoom) ? o.dataZoom.map((z) => ({ ...(z as object), start: lock.zoom!.start, end: lock.zoom!.end })) : o.dataZoom;
  return { ...option, yAxis, ...(dataZoom !== undefined ? { dataZoom } : {}) } as T;
}

/** The padlock on the chart's toolbar, left of Download image (GRA-LOCK-001). */
export function withLock<T>(option: T, locked: boolean, onClick: () => void): T {
  const o = option as { toolbox?: { show?: boolean; feature?: Record<string, unknown> } };
  if (!o.toolbox || o.toolbox.show === false) return option;
  const lockButton = { show: true, title: locked ? "Unlock the axes" : "Lock the axes as they are", icon: locked ? LOCK_ICON : UNLOCK_ICON, onclick: onClick, ...(locked ? { iconStyle: { borderColor: "#C08A12", borderWidth: 1.6 } } : {}) };
  return { ...o, toolbox: { ...o.toolbox, feature: { myLock: lockButton, ...(o.toolbox.feature ?? {}) } } } as T;
}

/** Draws every layer of a chart again, though nothing in it has changed (GRA-REDRAW-001). */
export function repaint(c: Pick<echarts.ECharts, "getZr">): void {
  (c.getZr() as unknown as { painter: { refresh: (opt: { paintAll: boolean }) => void } }).painter.refresh({ paintAll: true });
}

/** Whether the screen is phone-sized (narrower than PHONE_WIDTH), following rotation and resizing. */
export function usePhone(): boolean {
  const query = `(max-width: ${PHONE_WIDTH - 1}px)`;
  const [phone, setPhone] = useState(() => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const m = window.matchMedia(query);
    const on = () => setPhone(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return phone && isPhone(typeof window === "undefined" ? PHONE_WIDTH : window.innerWidth);
}
