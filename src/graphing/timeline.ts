/**
 * The consultation timeline (GRA-TIME-001, 002): a few dated steps (name and date) drawn in date order as a strip,
 * each point labelled with its name and date. Pure: the steps come from the save file (STO-TIME-001).
 */
import type { ChartData } from "../contracts/chart.js";

export interface TimelineStep {
  name: string;
  /** "2027-03-31". */
  date: string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2027-03-31" as "31 Mar 2027"; the text as typed when it is not a date. */
export function timelineDate(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return date;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/** A plain problem with a step as typed, or null when it can be drawn. */
export function timelineProblem(step: { name: string; date: string }): string | null {
  if (!step.name.trim()) return "Give the step a name.";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(step.date.trim());
  if (!m) return `"${step.date}" is not a date; pick one.`;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3])) return `"${step.date}" is not a real date.`;
  return null;
}

/** The steps in date order (ties keep the order typed). */
export const sortedTimeline = (steps: readonly TimelineStep[]): TimelineStep[] => steps.map((s, i) => ({ s, i })).sort((a, b) => (a.s.date < b.s.date ? -1 : a.s.date > b.s.date ? 1 : a.i - b.i)).map((x) => x.s);

/**
 * GRA-TIME-001: the timeline as chart data: one category per step in date order ("31 Mar 2027"), one series "Step"
 * at 1 for each, so the strip exports to CSV, Excel and the pack like any chart; null with no steps.
 */
export function timelineData(steps: readonly TimelineStep[]): ChartData | null {
  if (!steps.length) return null;
  const sorted = sortedTimeline(steps);
  return {
    categories: sorted.map((s) => timelineDate(s.date)),
    series: [{ name: "Step", values: sorted.map(() => "1") }],
    seriesColumn: null,
    unit: null,
    aggregation: { kind: "none", acrossCategories: false, acrossSeries: false },
  };
}

type Option = Record<string, unknown>;

/**
 * GRA-TIME-002: draws the strip: no value axis or grid lines, the dates along the bottom, a marker per step on one
 * line, and each step's name above its marker.
 */
export function timelineDecorate(steps: readonly TimelineStep[]) {
  const names = sortedTimeline(steps).map((s) => s.name);
  return (option: Option): Option => {
    const series = (option.series as Option[] | undefined) ?? [];
    return {
      ...option,
      legend: { show: false },
      yAxis: { type: "value", show: false, min: 0, max: 2 },
      series: series.map((s) => ({
        ...s,
        type: "line",
        symbol: "circle",
        symbolSize: 14,
        lineStyle: { width: 4 },
        label: { show: true, position: "top", distance: 12, formatter: (p: { dataIndex: number }) => names[p.dataIndex] ?? "", width: 140, overflow: "break" },
        tooltip: { valueFormatter: () => "" },
      })),
    };
  };
}
