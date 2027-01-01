/**
 * A chart shown as a table (GRA-TABLE-001 to 007, UI-TABLE-001): the same numbers with the series as rows and the
 * years as columns, a total, the growth a year and, against a compared pricing, the change in value and per cent.
 */
import Decimal from "decimal.js";
import type { ChartData, ChartView } from "../../contracts/chart.js";
import { chartTable, emptyRow, fixed, shadeOf, signedPct, tableFigures, tableScale, type ChartTableRow } from "../../graphing/chartTable.js";
import { isRate, splitUnit } from "../../graphing/units.js";

export function ChartTableView(props: { data: ChartData; compared?: ChartData | null; comparedName?: string | null; title: string; options: NonNullable<ChartView["table"]> }) {
  const table = chartTable(props.data, props.compared ?? null, props.comparedName ?? null);
  const unit = splitUnit(table.unit).unit;
  const rate = isRate(unit);
  const scale = tableScale(table.unit, props.options.scale ?? "auto");
  const figures = tableFigures(table.unit, table.rows.flatMap((r) => (r.kind === "growth" || r.kind === "changePct" ? [] : r.values)));
  // A series with nothing in it in any version has no row, unless none has anything (GRA-TABLE-007).
  const filled = new Set(table.rows.filter((r) => r.kind === "series" && !emptyRow(table.unit, r.values)).map((r) => r.name));
  const rows = filled.size ? table.rows.filter((r) => r.kind !== "series" || filled.has(r.name)) : table.rows;
  const plain = (v: string) =>
    scale ? fixed(new Decimal(v).times(scale.factor), scale.decimals)
    : rate ? `${fixed(new Decimal(v).times(unit.includes("%") ? 1 : 100), 1)}%`
    : figures.cell(v);
  const cell = (r: ChartTableRow, v: string | null) => {
    if (r.kind === "growth" || r.kind === "changePct") return signedPct(v);
    if (v === null) return "–";
    const text = plain(v);
    return r.kind === "change" && !text.startsWith("-") && !/^[0.,%]*$/.test(text) ? `+${text}` : text;
  };
  const shade = (r: ChartTableRow, v: string | null) => (props.options.shade && r.kind === "series" && v !== null ? { background: `rgba(14, 107, 107, ${(0.04 + 0.36 * shadeOf(v, table)).toFixed(3)})` } : undefined);
  const words = scale?.words ?? (rate ? "%" : figures.words);
  return (
    <div className="table-wrap chart-table">
      <table className="numbers">
        <caption>{props.title}{words ? ` · values in ${words}` : ""}</caption>
        <thead>
          <tr>
            <th>{table.corner}</th>
            {table.versioned && <th>Version</th>}
            {table.categories.map((c) => <th key={c} className="num">{c}</th>)}
            {table.totalColumn && <th className="num">Total</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={r.kind === "total" ? "total" : r.kind === "series" ? undefined : "derived"}>
              <th scope="row">{r.name}</th>
              {table.versioned && <td>{r.version ?? ""}</td>}
              {r.values.map((v, j) => <td key={j} className="num" style={shade(r, v)}>{cell(r, v)}</td>)}
              {table.totalColumn && <td className="num total">{r.kind === "growth" ? "" : r.total === null ? (r.kind === "changePct" ? "" : "–") : cell(r, r.total)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The table choices under "Show as a table": shading by size, and for money $000 or $m (GRA-TABLE-004). */
export function TableChoices(props: { value: ChartView["table"]; unit: string | null | undefined; onChange: (v: ChartView["table"]) => void; className?: string }) {
  const { value, onChange } = props;
  const money = !!tableScale(props.unit, "millions");
  return (
    <>
      <label className={props.className}><input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked ? {} : undefined)} /> Show as a table</label>
      {value && <label className={props.className}><input type="checkbox" checked={!!value.shade} onChange={(e) => { const { shade: _s, ...rest } = value; onChange(e.target.checked ? { ...rest, shade: true } : rest); }} /> Shade cells by size</label>}
      {value && money && (
        <label className={props.className}>
          Money in{" "}
          <select value={value.scale ?? "auto"} onChange={(e) => { const { scale: _s, ...rest } = value; onChange(e.target.value === "auto" ? rest : { ...rest, scale: e.target.value as "thousands" | "millions" }); }}>
            <option value="auto">Automatic</option>
            <option value="thousands">$000</option>
            <option value="millions">$m</option>
          </select>
        </label>
      )}
    </>
  );
}
