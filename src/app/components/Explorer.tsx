/**
 * Explore one result table: pick the measure, the x axis, how to split it
 * (a dimension or a hierarchy you can drill into), the versions and filters,
 * and the chart type. Shows the chart and the numbers behind it.
 */
import { useMemo, useRef, useState } from "react";
import type { ChartData, ChartSpec } from "../../contracts/chart.js";
import { periodFirstYears } from "../../graphing/categoryPrices.js";
import type { Table } from "../../contracts/table.js";
import { aggregate, BLANK, columnValues, drillState, naturalSort, toCsv } from "../../graphing/aggregate.js";
import { totals } from "../../graphing/totals.js";
import { isRate, measureIsRate, rowUnit } from "../../graphing/units.js";
import { filledSeries, isPassengers, tableFigures } from "../../graphing/chartTable.js";
import Decimal from "decimal.js";
import { chartContext, exportFileName, subtitleWords } from "../../graphing/context.js";
import { downloadChartData, type ChartImageSource } from "./Chart.js";
import { applyView, besideSpec, isMoney, setBeside, setLinkYears, updateView, viewOf } from "../../graphing/options.js";
import { ChartPane } from "./ChartOptions.js";
import { DownloadImage, today } from "./DownloadImage.js";
import { FilterBar, Popover, useWide } from "./FilterBar.js";
import { chartSummary, compareChoice, filterDefs, filtersSummary, withCompareChoice, yearsSummary } from "../../graphing/filters.js";

/** A number with thousands separators; an empty cell shows "–" so missing never looks like zero. */
const fmt = (v: string | null) => (v === null ? "–" : Number(v).toLocaleString("en-NZ", { maximumFractionDigits: 2 }));

/** A stored rate or share (a fraction) as a percentage with at least one decimal: "0.28" -> "28.0%". Exact. */
export function pct(v: string | null): string {
  if (v === null) return "–";
  const n = new Decimal(v).times(100);
  const decimals = Math.max(1, Math.min(6, n.decimalPlaces()));
  return `${Number(n.toFixed(decimals)).toLocaleString("en-NZ", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}%`;
}

/** A cell in its unit: rates and shares as %, the rest as numbers. */
export const fmtIn = (unit: string | null | undefined) => (isRate(unit) && !String(unit).includes("%") ? pct : fmt);

/** A table's cell in its unit: rates as `fmtIn`, the rest as narrow as `values`, all the table's figures, allow (GRA-TABLE-005, 006). */
export const tableCellIn = (unit: string | null | undefined, values: readonly (string | null)[]) => {
  if (isRate(unit)) return fmtIn(unit);
  const { cell } = tableFigures(unit, values);
  return (v: string | null) => (v === null ? "–" : cell(v));
};

export function defaultSpec(table: Table, node: string, title: string): ChartSpec {
  if (node === "price_build_up") return priceBuildUpSpec(table, title);
  if (node === "price_path") return pricePathSpec(table, title);
  const facts = table.columns.filter((c) => c.role === "fact");
  const dims = table.columns.filter((c) => c.role === "dimension" && c.name !== "Version" && c.name !== "FY");
  const versions = distinct(table, "Version");
  const prefer = versions.find((v) => v === "Base") ?? versions[0];
  const endPoints = table.columns.some((c) => c.name === "End point");
  const h = endPoints ? undefined : table.hierarchies?.[0];
  const pools = node === "allocation" ? distinct(table, "Pool") : [];
  const measure = facts[0]?.name ?? "";
  // Rates and shares are never added up by default (GRA-017): lines, or side-by-side bars.
  const rate = measure !== "" && measureIsRate(table, measure);
  // A measure whose unit is read from a column other than Basis (e.g. "see Unit") starts on that column's first value (GRA-010).
  const unitColumn = measure !== "" ? rowUnit(table, measure).column : null;
  const units = unitColumn && unitColumn !== "Basis" ? distinct(table, unitColumn) : [];
  const firstUnit = units.find((u) => /000$/.test(u)) ?? units[0];
  if (node === "input:allocators" && table.columns.some((c) => c.name === "From") && table.columns.some((c) => c.name === "To")) {
    // One pool's shares by destination, one bar per year (or "All years"): never two years or pools added.
    const from = distinct(table, "From")[0];
    return {
      id: `${node}:${Date.now()}`, title, node, measure, x: "To", series: "FY",
      filters: { ...(prefer ? { Version: [prefer] } : {}), ...(from ? { From: [from] } : {}) },
      drill: null, type: "bar",
    };
  }
  return {
    id: `${node}:${Date.now()}`,
    title,
    node,
    measure,
    x: table.columns.some((c) => c.name === "FY") ? "FY" : (dims[0]?.name ?? ""),
    series: endPoints ? "End point" : h ? null : (dims.find((d) => d.name !== "FY")?.name ?? null),
    filters: {
      ...(prefer ? { Version: [prefer] } : {}),
      ...(pools[0] ? { Pool: [pools[0]] } : {}),
      // Never stack different units: charge volumes start on passenger charges only.
      ...(node === "charge_volumes" || node === "prices" ? { Basis: ["Passengers"] } : {}),
      ...(unitColumn && firstUnit !== undefined ? { [unitColumn]: [firstUnit] } : {}),
    },
    drill: h ? { hierarchy: h.name, path: [] } : null,
    // Prices are rates: never stack them.
    type: node === "prices" || node === "periods" || rate ? "line" : "stacked",
  };
}

/** The spec with the running total on or off; `cumulative` is left out when off, as in older saved charts. */
function withCumulative(spec: ChartSpec, on: boolean): ChartSpec {
  const { cumulative: _old, ...rest } = spec;
  return on ? { ...rest, cumulative: true } : rest;
}

/**
 * Preset for "What's in the price" (chart C03, GRA-018): one charge's price stacked by building block, by FY.
 * Revaluation is negative, so it stacks below zero; the stack's total is the price.
 */
export function priceBuildUpSpec(table: Table, title: string): ChartSpec {
  const versions = distinct(table, "Version");
  const version = versions.find((v) => v === "Base") ?? versions[0];
  // The first passenger charge priced in every year (not a levy that starts later), else the first passenger charge, else the first charge.
  const pax = [...new Set(table.rows.filter((r) => r.Basis === "Passengers").map((r) => String(r.Charge)))].sort(naturalSort);
  const zeroSomewhere = new Set(table.rows.filter((r) => r.Version === version && Number(r.Price) === 0).map((r) => String(r.Charge)));
  const charge = pax.find((c) => !zeroSomewhere.has(c)) ?? pax[0] ?? distinct(table, "Charge")[0];
  return {
    id: `price_build_up:${Date.now()}`,
    title,
    node: "price_build_up",
    measure: "Part of price",
    x: "FY",
    series: "Block",
    filters: { ...(version ? { Version: [version] } : {}), ...(charge ? { Charge: [charge] } : {}) },
    drill: null,
    type: "stacked",
  };
}

/**
 * Preset for "Balance carried forward" (chart C23, GRA-019): the price path balance by FY, stacked by end point,
 * for the first version on a path other than the model's (else Base, else the first version).
 */
export function pricePathSpec(table: Table, title: string): ChartSpec {
  const onPath = [...new Set(table.rows.filter((r) => r.Target !== "model").map((r) => String(r.Version)))].sort(naturalSort);
  const versions = distinct(table, "Version");
  const version = onPath[0] ?? versions.find((v) => v === "Base") ?? versions[0];
  return {
    id: `price_path:${Date.now()}`,
    title,
    node: "price_path",
    measure: "Closing balance",
    x: "FY",
    series: "End point",
    filters: version ? { Version: [version] } : {},
    drill: null,
    type: "stacked",
  };
}

function distinct(table: Table, col: string): string[] {
  if (!table.columns.some((c) => c.name === col)) return [];
  return [...new Set(table.rows.map((r) => (r[col] === null ? BLANK : String(r[col]))))].sort(naturalSort);
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function Explorer(props: {
  /** The prices result, for shading the drawn version's pricing periods (GRA-BAND-001). */
  prices?: Table | undefined;
  table: Table;
  spec: ChartSpec;
  onChange: (s: ChartSpec) => void;
  onSave?: (s: ChartSpec) => void;
  /** The model's financial-year end month: date columns are grouped by financial year (GRA-014). */
  yearEndMonth?: number | undefined;
  /** For the source line of a downloaded image: "aeroprice, <file name>, engine <version>". */
  sourceNote?: string | undefined;
  /** The cpi_index result, for Today's dollars (C25). */
  cpi?: Table | null | undefined;
  /** A story step (UI-STORY-003): the chart first, its settings folded under "Change this chart". */
  guided?: boolean | undefined;
}) {
  const { table, spec, onChange } = props;
  const options = { yearEndMonth: props.yearEndMonth };
  const [showTable, setShowTable] = useState(false);
  const [showImage, setShowImage] = useState(false);
  const imageSource = useRef<ChartImageSource | null>(null);
  const facts = table.columns.filter((c) => c.role === "fact");
  const dims = table.columns.filter((c) => c.role === "dimension" || c.role === "attribute");
  const hierarchies = table.hierarchies ?? [];
  const wide = useWide();
  const defs = useMemo(
    () =>
      filterDefs(table, (col) => columnValues(table, col, options)).map((d) =>
        table.columns.find((c) => c.name === d.column)?.type === "date" && props.yearEndMonth ? { ...d, label: `${d.label} (FY)` } : d,
      ),
    [table, props.yearEndMonth], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const { data, error, drill } = useMemo(() => {
    try {
      return { data: aggregate(table, spec, options), drill: drillState(table, spec), error: null };
    } catch (e) {
      return { data: null, drill: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [table, spec, props.yearEndMonth]);

  const set = (patch: Partial<ChartSpec>) => onChange({ ...spec, ...patch });
  const splitValue = spec.drill ? `h:${spec.drill.hierarchy}` : spec.series ? `d:${spec.series}` : "";
  const versions = distinct(table, "Version");
  // What the chart shows, in words: subtitle and file names (GRA-015).
  const context = subtitleWords(spec, chartContext(spec, data, (col) => columnValues(table, col, options)));
  // Rates and shares read as % and are never totalled (GRA-017).
  const rate = isRate(data?.unit);
    const fileName = (ext: string) => exportFileName(spec.title, context, today(), ext);
  // Chart options (C25): the second chart of Compare, and each chart's own options applied to its sums.
  const twin = useMemo(() => besideSpec(spec), [spec]);
  const twinData = useMemo(() => {
    if (!twin) return null;
    try {
      return { data: aggregate(table, twin, options), error: null };
    } catch (e) {
      return { data: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [table, twin, props.yearEndMonth]);

  // The unit the options start from: the rows' own unit (per row for "by basis" or "see Unit"), else the column's.
  const unit = data?.unit ?? facts.find((f) => f.name === spec.measure)?.unit;
  const isYears = spec.x === "FY";
  const allVersions = distinct(table, "Version");
  const versionOf = (d: ChartData, s: ChartSpec) => d.difference?.version ?? d.versions?.primary ?? s.filters.Version?.[0] ?? "Base";
  const show = (d: ChartData, s: ChartSpec, which: "main" | "beside") => applyView(d, viewOf(spec, which), { x: s.x, unit, cpi: props.cpi, version: versionOf(d, s) });
  const shown = data ? show(data, spec, "main") : null;
  const twinShown = twin && twinData?.data ? show(twinData.data, twin, "beside") : null;
  const pane = (which: "main" | "beside", raw: ChartData, s: ChartSpec, sh: NonNullable<typeof shown>) => (
    <ChartPane
      context={which === "main" ? context : undefined}
      imageSource={which === "main" ? imageSource : undefined}
      points={which === "main" ? spec.points : undefined}
      periodStarts={props.prices ? periodFirstYears(props.prices, versionOf(raw, s)) : undefined}
      raw={raw}
      shown={sh}
      view={viewOf(spec, which)}
      onView={(patch) => onChange(updateView(spec, which, patch))}
      versions={{
        all: allVersions,
        selected: s.filters.Version ?? allVersions,
        onChange: (next) =>
          which === "main"
            ? set({ filters: { ...spec.filters, Version: next } })
            : onChange({ ...spec, options: { ...spec.options, beside: { ...spec.options!.beside!, versions: next } } }),
      }}
      isYears={isYears}
      canReal={isYears && isMoney(unit) && !!props.cpi}
      type={spec.type}
      title={which === "main" ? spec.title : `${spec.title} (compare)`}
      unitNote={raw.difference ? `change: ${raw.difference.version} less ${raw.difference.baseline}` : undefined}
      onPick={
        spec.drill && drill && !drill.atBottom
          ? (name) => set({ drill: { ...spec.drill!, path: [...spec.drill!.path.slice(0, drill.levels!.indexOf(drill.seriesColumn!)), name] } })
          : undefined
      }
      inFilterBar={which === "main"}
      tools={which === "main" ? tools : undefined}
      extra={
        which === "main" && (
          <>
            <label>
              <input type="checkbox" checked={!!spec.cumulative} onChange={(e) => onChange(withCumulative(spec, e.target.checked))} />
              Cumulative
            </label>
            <label>
              <input type="checkbox" checked={!!twin} onChange={(e) => onChange(setBeside(spec, e.target.checked))} />
              Compare side by side
            </label>
            {twin && (
              <label>
                <input type="checkbox" checked={!!spec.options?.beside?.linkYears} onChange={(e) => onChange(setLinkYears(spec, e.target.checked))} />
                Link years
              </label>
            )}
          </>
        )
      }
    />
  );
  // The numbers table and CSV show what the main chart draws, after its options.
  const shownData = shown?.data ?? data;
  const figures = shownData?.series.flatMap((s) => s.values) ?? [];
  const cell = tableCellIn(shownData?.unit, figures);
  const filled = new Set(shownData ? filledSeries(shownData.unit, shownData.series) : []);
  const tableTotals = useMemo(() => (shownData ? totals(shownData) : null), [shownData]);
  const totalAlong = !rate && shownData?.aggregation?.acrossCategories !== false;
  const totalAcross = !rate && shownData?.aggregation?.acrossSeries !== false;

  // Years: with FY across, the pill sets the chart's year range (GRA-OPT-005); otherwise it filters FY.
  const mainView = viewOf(spec, "main");
  const yearsCtl =
    isYears && data && data.categories.length > 1
      ? {
          all: data.categories,
          from: mainView.years?.from ?? data.categories[0]!,
          to: mainView.years?.to ?? data.categories[data.categories.length - 1]!,
          onChange: (f: string, t: string) => {
            const all = data.categories;
            onChange(updateView(spec, "main", { years: f === all[0] && t === all[all.length - 1] ? null : { from: f, to: t } }));
          },
        }
      : null;
  const narrowYears = yearsCtl && (yearsCtl.from !== yearsCtl.all[0] || yearsCtl.to !== yearsCtl.all[yearsCtl.all.length - 1]) ? yearsSummary(yearsCtl.from, yearsCtl.to) : null;
  const setFilter = (column: string, sel: string[] | null) => {
    const filters = { ...spec.filters };
    if (sel === null) delete filters[column];
    else filters[column] = sel;
    set({ filters });
  };
  const resetFilters = () => {
    // Keep the version: a chart always shows one, and the default spec chose it.
    const filters = spec.filters.Version ? { Version: spec.filters.Version } : {};
    onChange(yearsCtl ? updateView({ ...spec, filters }, "main", { years: null }) : { ...spec, filters });
  };
  const tools = (
    <>
      <button className="tool" onClick={() => setShowTable(!showTable)} aria-pressed={showTable}>Numbers</button>
      <Popover className="tool" label={<>Download <span aria-hidden="true">▾</span></>} panelClass="menu-pop">
        {(close) => (
          <div className="pop-menu">
            <button disabled={!data} onClick={() => { setShowImage(true); close(); }}>Image (PNG or SVG)…</button>
            <button disabled={!data} onClick={() => { if (data) download(fileName("csv"), toCsv(shownData!, spec.x), "text/csv"); close(); }}>Data (CSV)</button>
            <button disabled={!data} onClick={() => { if (imageSource.current) void downloadChartData(imageSource.current, fileName("x").replace(/\.x$/, ""), props.sourceNote ?? "aeroprice"); close(); }}>Data (Excel)</button>
          </div>
        )}
      </Popover>
      {props.onSave && <button className="tool primary" onClick={() => props.onSave!(spec)}>Save chart</button>}
    </>
  );
  const chartTypes: [ChartSpec["type"], string, string][] = [["stacked", "Stacked", "Stacked bars"], ["bar", "Bars", "Side-by-side bars"], ["line", "Lines", "Lines"], ["area", "Area", "Stacked area"]];
  // What to chart, read as a sentence (GRA-FLT-004): Show <measure> by <x> split by <split> as <type> compared with <...>.
  const sentence = (
    <div className="sentence">
      <label>
        <span>Show</span>
        <select value={spec.measure} onChange={(e) => set({ measure: e.target.value })}>
          {facts.map((f) => <option key={f.name}>{f.name}</option>)}
        </select>
      </label>
      <label>
        <span>by</span>
        <select value={spec.x} onChange={(e) => set({ x: e.target.value })}>
          {dims.map((d) => <option key={d.name}>{d.name}</option>)}
        </select>
      </label>
      <label>
        <span>split by</span>
        <select
          value={splitValue}
          onChange={(e) => {
            const v = e.target.value;
            if (v.startsWith("h:")) set({ drill: { hierarchy: v.slice(2), path: [] }, series: null });
            else set({ drill: null, series: v ? v.slice(2) : null });
          }}
        >
          <option value="">Nothing (total)</option>
          {hierarchies.map((h) => <option key={h.name} value={`h:${h.name}`}>{h.name} (drill down)</option>)}
          {dims.map((d) => <option key={d.name} value={`d:${d.name}`}>{d.name}</option>)}
        </select>
      </label>
      <div className="sentence-part">
        <span>as</span>
        <div className="segmented" role="group" aria-label="Chart type">
          {chartTypes.map(([t, short, long]) => (
            <button key={t} title={long} aria-pressed={spec.type === t} className={spec.type === t ? "on" : undefined} onClick={() => set({ type: t })}>{short}</button>
          ))}
        </div>
      </div>
      {versions.length > 1 && (
        <label>
          <span>compared with</span>
          <select value={compareChoice(spec)} onChange={(e) => onChange(withCompareChoice(spec, e.target.value))}>
            <option value="">Nothing</option>
            <optgroup label="Draw as a dashed line">
              {versions.map((v) => <option key={`l${v}`} value={`line:${v}`}>{v} (dashed line)</option>)}
            </optgroup>
            <optgroup label="Show the change from">
              {versions.map((v) => <option key={`c${v}`} value={`change:${v}`}>Change from {v}</option>)}
            </optgroup>
          </select>
        </label>
      )}
    </div>
  );
  const filterBar = (
    <FilterBar table={table} defs={defs} filters={spec.filters} onFilter={setFilter} years={yearsCtl} onReset={resetFilters} stacked={!wide} />
  );
  const fsum = filtersSummary(defs, spec, narrowYears);
  const breadcrumb = spec.drill && drill && (
    <div className="breadcrumb">
      <button className="link" onClick={() => set({ drill: { ...spec.drill!, path: [] } })}>All {spec.drill.hierarchy}</button>
      {spec.drill.path.map((m, i) => (
        <span key={i}>
          {" › "}
          <button className="link" onClick={() => set({ drill: { ...spec.drill!, path: spec.drill!.path.slice(0, i + 1) } })}>{m}</button>
        </span>
      ))}
      {drill.atBottom && <span className="hint"> · lowest level</span>}
    </div>
  );
  const charts = (
    <>
      {error && <div className="issue error">{error}</div>}
      <div className={twin ? "compare-grid" : undefined}>
        {data && shown && pane("main", data, spec, shown)}
        {twinData?.error && <div className="issue error">{twinData.error}</div>}
        {twin && twinData?.data && twinShown && pane("beside", twinData.data, twin, twinShown)}
      </div>
    </>
  );

  return (
    <div className={wide ? "explorer" : "explorer phone"}>
      {wide && props.guided ? (
        <>
          {breadcrumb}
          {charts}
          <details className="fold">
            <summary><span className="fold-title">Change this chart</span><span className="fold-sum">{chartSummary(spec)}</span></summary>
            {sentence}
            {filterBar}
          </details>
        </>
      ) : wide ? (
        <>
          {sentence}
          {filterBar}
          {breadcrumb}
          {charts}
        </>
      ) : (
        <>
          {/* Phone (GRA-FLT-005): the chart first, then the settings as panels that open and close. */}
          {breadcrumb}
          {charts}
          <details className="fold">
            <summary>
              <span className="fold-title">Chart</span>
              <span className="fold-sum">{chartSummary(spec)}</span>
            </summary>
            {sentence}
          </details>
          <details className="fold">
            <summary>
              <span className="fold-title">Filters {fsum.count > 0 && <span className="badge-count">{fsum.count}</span>}</span>
              <span className="fold-sum">{fsum.text}</span>
            </summary>
            {filterBar}
          </details>
        </>
      )}

      {data?.allYears && (
        <p className="all-years hint">
          <strong>All years</strong> (rows without a year; a year's own row wins):{" "}
          {data.series.map((s, i) => (data.allYears![i] === null ? null : `${s.name} ${fmtIn(data.unit)(data.allYears![i]!)}`)).filter(Boolean).join(" · ")}
        </p>
      )}

      {showImage && data && (
        <DownloadImage source={imageSource} fileName={fileName("x").replace(/\.x$/, "")} sourceNote={props.sourceNote ?? "aeroprice"} onClose={() => setShowImage(false)} />
      )}

      {showTable && shownData && (
        <div className="table-wrap">
          <table className="numbers">
            {shownData.unit && <caption>Values in {tableFigures(shownData.unit, figures).words}</caption>}
            <thead>
              <tr>
                <th>{shownData.seriesColumn ?? ""}</th>
                {shownData.versions && <th>Version</th>}
                {shownData.allYears && <th>All years</th>}
                {shownData.categories.map((c) => <th key={c}>{c}</th>)}
                {totalAlong && <th>Total</th>}
              </tr>
            </thead>
            <tbody>
              {/* Several versions: one row per series and version, never added together. */}
              {shownData.series.map((s, r) => (filled.has(s) || (shownData.allYears?.[r] ?? null) !== null) && (
                <tr key={s.name}>
                  <td>{s.group ?? s.name}</td>
                  {shownData.versions && <td>{s.version}</td>}
                  {shownData.allYears && <td className="num">{cell(shownData.allYears[r] ?? null)}</td>}
                  {s.values.map((v, i) => <td key={i} className="num">{cell(v)}</td>)}
                  {totalAlong && <td className="num total">{cell(tableTotals?.bySeries[r] ?? null)}</td>}
                </tr>
              ))}
            </tbody>
            <tfoot>
              {/* One Total row per version: versions are never added together. */}
              {totalAcross && tableTotals?.byCategory.map((t) => (
                <tr key={t.version ?? ""} className="total">
                  <td>Total</td>
                  {shownData.versions && <td>{t.version}</td>}
                  {shownData.allYears && <td />}
                  {t.values.map((v, i) => <td key={i} className="num">{cell(v)}</td>)}
                  {totalAlong && <td className="num">{cell(t.total)}</td>}
                </tr>
              ))}
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
