/** A picture of a chart for the row under a topic's main one (UI-NEXT-004): its own figures, drawn small, no words. */
import { useMemo } from "react";
import type { ChartSpec } from "../../../contracts/chart.js";
import type { Table } from "../../../contracts/table.js";
import { aggregate } from "../../../graphing/aggregate.js";
import { labStartSpec, mainSpec, type PageChart } from "../../chartPage.js";
import { defaultSpec } from "../Explorer.js";
import { MiniChart } from "./MiniChart.js";

/** A ready-made chart or a table has no figures of its own to draw small: a plain picture of its kind. */
const Glyph = ({ table }: { table: boolean }) => (
  <svg className="mini-chart next-glyph" viewBox="0 0 160 80" aria-hidden="true">
    {table ? <path d="M30 18h100v46H30zM30 33h100M30 49h100M63 18v46M97 18v46" /> : <path d="M28 66h104M36 66V38h14v28M60 38V24h14v14M84 24v16h14V24M108 66V32h14v34" />}
  </svg>
);

export function ChartThumb(props: { chart: PageChart; table: Table | undefined; kept?: ChartSpec | undefined; version: string; yearEndMonth: number | undefined }) {
  const { chart, table, kept, version } = props;
  const drawn = useMemo(() => {
    if (chart.kind !== "spec" || !table) return null;
    try {
      const start = kept ?? labStartSpec(chart, defaultSpec(table, chart.node, chart.name), table.columns.filter((c) => c.role === "fact").map((c) => c.name));
      const spec = mainSpec(start, chart, version, table.columns.some((c) => c.name === "Version"));
      const data = aggregate(table, spec, { yearEndMonth: props.yearEndMonth });
      const series = data.series.map((s) => ({ name: s.name, values: s.values.map((v) => (v === null ? null : Number(v))) }));
      return series.length && data.categories.length ? { categories: data.categories, series, lines: spec.type === "line" } : null;
    } catch { return null; }
  }, [chart, table, kept, version, props.yearEndMonth]);
  if (!drawn) return <Glyph table={chart.kind === "table"} />;
  return <MiniChart w={160} h={80} label={chart.name} years={drawn.categories} {...(drawn.lines ? { lines: drawn.series.map((s) => ({ ...s, width: 2 })) } : { bars: drawn.series })} />;
}
