/**
 * Change tables between two pricings (GRA-CHANGE-001 to 003, UI-CHANGE-001): capex by project and year, opex lines,
 * allocator shares and passengers by category, the compared pricing against the chosen one with what was added,
 * removed, moved or changed marked. Drawn as tables so they go into the pack as table slides.
 */
import { isPassengers, passengerScale } from "../../graphing/chartTable.js";
import { About } from "./About.js";
import { useMemo, useState, type ReactNode } from "react";
import type { Table } from "../../contracts/table.js";
import { ALL_CAPEX, PRICED_CAPEX, scopedCapex, type CapexScope } from "../../graphing/capexScope.js";
import { beforeAfterLines, changeTable, type ChangeTable } from "../../graphing/changeTables.js";
import { naturalSort } from "../../graphing/aggregate.js";
import { capexTimingTable, distinctValues, pricedEndPoints, yearEndMonthOf, type CapexTiming, type VersionPick } from "../../graphing/views.js";
import type { ViewOptions } from "./PricingBridge.js";
import { Pick, splitColumns } from "./Views.js";

type Results = Readonly<Record<string, Table>>;
export type ChangeKind = "capex" | "opex" | "traffic" | "allocation";

const whole = (v: string | null) => (v === null ? "" : Number(v).toLocaleString("en-NZ", { maximumFractionDigits: Math.abs(Number(v)) < 10 && !Number.isInteger(Number(v)) ? 1 : 0 }));
const signedWhole = (v: string | null) => (v === null ? "" : Number(v) === 0 ? "–" : `${Number(v) > 0 ? "+" : ""}${whole(v)}`);
const pct = (v: string | null) => (v === null ? "" : `${(Number(v) * 100).toLocaleString("en-NZ", { maximumFractionDigits: 1 })}%`);
const signedPct = (v: string | null) => (v === null ? "" : Number(v) === 0 ? "–" : `${Number(v) > 0 ? "+" : ""}${(Number(v) * 100).toLocaleString("en-NZ", { maximumFractionDigits: 1 })} pts`);
const share = (before: string | null, change: string | null) => (before === null || change === null || Number(before) === 0 ? "" : `${Number(change) > 0 ? "+" : ""}${((Number(change) / Number(before)) * 100).toLocaleString("en-NZ", { maximumFractionDigits: 1 })}%`);

const TITLES: Record<ChangeKind, string> = { capex: "Capex change by project", opex: "Opex change by line", traffic: "Traffic change by category", allocation: "Allocator shares before and after" };

export function ChangeTableView(props: { kind: ChangeKind; results: Results; pick: VersionPick; options?: ViewOptions | undefined; onOptions?: ((o: ViewOptions) => void) | undefined }) {
  const { kind, results, pick } = props;
  const [own, setOwn] = useState<ViewOptions>({});
  const opts = props.options ?? own;
  const setOpts = (o: ViewOptions) => (props.onOptions ? props.onOptions({ ...opts, ...o }) : setOwn({ ...opts, ...o }));
  const baseline = pick.baseline && pick.baseline !== pick.version ? pick.baseline : null;

  const yem = yearEndMonthOf(results.timegrid) ?? 6;
  const priced = useMemo(() => pricedEndPoints(results.prices), [results.prices]);
  const scope: CapexScope = opts.scope === PRICED_CAPEX && results["allocated:capex"] ? PRICED_CAPEX : ALL_CAPEX;
  const timing: CapexTiming = opts.timing === "commissioning" ? "commissioning" : "spend";
  const table = useMemo(() => {
    if (kind === "capex") {
      const t = scopedCapex(results["input:capex"], results["allocated:capex"], priced, scope);
      return t ? capexTimingTable(t, timing, yem) : undefined;
    }
    return results[kind === "opex" ? "input:opex" : kind === "traffic" ? "input:traffic" : "input:allocators"];
  }, [kind, results, priced, scope, timing, yem]);

  const splits = kind === "allocation" ? [] : splitColumns(table);
  const defaultBy = kind === "capex" ? "Project" : kind === "opex" ? "Division" : "Market";
  const by = splits.includes(String(opts.by)) ? String(opts.by) : splits.includes(defaultBy) ? defaultBy : (splits[0] ?? defaultBy);
  const facts = table?.columns.filter((c) => c.role === "fact").map((c) => c.name) ?? [];
  const measure = kind === "traffic" ? (facts.includes(String(opts.measure)) ? String(opts.measure) : "Passengers") : kind === "allocation" ? "Share" : "Amount";
  const years = table ? distinctValues(table, "FY").sort(naturalSort) : [];
  const from = years.includes(String(opts.from)) ? String(opts.from) : (years[0] ?? "");
  const to = years.includes(String(opts.to)) ? String(opts.to) : (years.at(-1) ?? "");
  const shown = years.filter((y) => naturalSort(y, from) >= 0 && naturalSort(y, to) <= 0);
  const fy = years.includes(String(opts.fy)) ? String(opts.fy) : (years[0] ?? "");

  const built = useMemo((): { table: ChangeTable | null; error: string | null } => {
    if (!table || !baseline) return { table: null, error: null };
    try {
      return kind === "allocation"
        ? { table: changeTable(table, { measure, by: ["From", "To"], baseline, version: pick.version, years: [fy], additive: false }), error: null }
        : { table: changeTable(table, { measure, by, baseline, version: pick.version, years: shown }), error: null };
    } catch (e) {
      return { table: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [table, baseline, pick.version, kind, measure, by, fy, shown.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  const t = built.table;
  const [onlyChanged, setOnlyChanged] = useState(true);
  const rows = t ? (onlyChanged ? t.rows.filter((r) => r.status !== "Same") : t.rows) : [];
  // Passengers in millions, or in thousands where the largest change is too small to read in them (GRA-TABLE-005).
  const passengers = kind === "traffic" && isPassengers(measure);
  const scale = passengerScale(rows.flatMap((r) => r.change));
  const count = (v: string | null) => (passengers && v !== null ? scale.cell(v) : whole(v));
  const signedCount = (v: string | null) => (!passengers || v === null ? signedWhole(v) : Number(v) === 0 ? "–" : `${Number(v) > 0 ? "+" : ""}${scale.cell(v)}`);
  const unit = passengers ? scale.words : kind === "traffic" ? measure.toLowerCase() : kind === "allocation" ? "share" : "$000";
  const range = from === to ? from : `${from} to ${to}`;
  const title = baseline ? `${TITLES[kind]}: ${baseline} to ${pick.version}` : TITLES[kind];

  let body: ReactNode = null;
  if (t && kind === "traffic") {
    const keys = new Set(rows.map((r) => r.key));
    const lines = beforeAfterLines({ ...t, rows: t.rows.filter((r) => keys.has(r.key)) });
    body = (
      <table className="numbers change-table">
        <thead><tr><th>{by}</th><th>Pricing</th>{t.columns.map((c) => <th key={c}>{c}</th>)}<th>Total</th></tr></thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={`${l.key}|${l.line}|${i}`} className={l.line === "Difference" ? "difference" : l.key === "Total" ? "total" : undefined}>
              <th scope="row">{l.line === t.baseline ? l.key : ""}</th>
              <td>{l.line}</td>
              {l.values.map((v, j) => <td key={j} className="num">{l.line === "Difference" ? signedCount(v) : count(v)}</td>)}
              <td className="num">{l.line === "Difference" ? signedCount(l.total) : count(l.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  } else if (t && kind === "allocation") {
    body = (
      <table className="numbers change-table">
        <thead><tr><th>From → To</th><th>Status</th><th>{t.baseline}</th><th>{t.version}</th><th>Change</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={`status-${r.status.toLowerCase()}`}>
              <th scope="row">{r.key}</th><td>{r.status}</td>
              <td className="num">{pct(r.before[0] ?? null)}</td><td className="num">{pct(r.after[0] ?? null)}</td><td className="num">{signedPct(r.change[0] ?? null)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  } else if (t) {
    // With only changed rows shown, years in which nothing changed are left out too.
    const keepCol = t.columns.map((_, j) => !onlyChanged || rows.some((r) => r.change[j] !== null && Number(r.change[j]) !== 0));
    const all = [...rows, ...(t.total ? [t.total] : [])].map((r) => ({ ...r, change: r.change.filter((_, j) => keepCol[j]) }));
    const cols = t.columns.filter((_, j) => keepCol[j]);
    body = (
      <table className="numbers change-table">
        <thead><tr><th>{by}</th><th>Status</th><th>{t.baseline}</th><th>{t.version}</th><th>Change</th><th>%</th>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>
          {all.map((r, i) => (
            <tr key={r.key + i} className={i === all.length - 1 && t.total ? "total" : `status-${r.status.toLowerCase()}`}>
              <th scope="row">{r.key}</th><td>{i === all.length - 1 && t.total ? "" : r.status}</td>
              <td className="num">{whole(r.totalBefore)}</td><td className="num">{whole(r.totalAfter)}</td><td className="num">{signedWhole(r.totalChange)}</td><td className="num">{share(r.totalBefore, r.totalChange)}</td>
              {r.change.map((v, j) => <td key={j} className="num">{signedWhole(v)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  return (
    <section className="panel view">
      <div className="controls">
        {kind !== "allocation" && <Pick label="Rows by" value={by} options={splits} onChange={(v) => setOpts({ by: v })} />}
        {kind === "traffic" && <Pick label="Measure" value={measure} options={facts} onChange={(v) => setOpts({ measure: v })} />}
        {kind === "capex" && <Pick label="Scope" value={scope} options={results["allocated:capex"] ? [ALL_CAPEX, PRICED_CAPEX] : [ALL_CAPEX]} onChange={(v) => setOpts({ scope: v })} />}
        {kind === "capex" && <Pick label="Count capex" value={timing === "spend" ? "When spent (cashflow)" : "When commissioned"} options={["When spent (cashflow)", "When commissioned"]} onChange={(v) => setOpts({ timing: v.startsWith("When spent") ? "spend" : "commissioning" })} />}
        {kind === "allocation" ? <Pick label="Year" value={fy} options={years} onChange={(v) => setOpts({ fy: v })} /> : (
          <>
            <Pick label="From" value={from} options={years} onChange={(v) => setOpts({ from: v })} />
            <Pick label="To" value={to} options={years} onChange={(v) => setOpts({ to: v })} />
          </>
        )}
        <label><input type="checkbox" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} /> Only rows that changed</label>
      </div>
      <h3 className="view-title">{title}</h3>
      {built.error && <div className="issue error">{built.error}</div>}
      {!baseline && <p className="hint">Choose a pricing to compare with.</p>}
      {baseline && !table && <p className="hint">This model has no {kind === "allocation" ? "allocators" : kind} input.</p>}
      {t && <p className="hint">{unit} · {kind === "allocation" ? fy : range}{kind === "capex" ? `, counted ${timing === "spend" ? "when spent" : "when commissioned"}` : ""}</p>}
      {body && <div className="table-wrap">{body}</div>}
      {t && kind !== "allocation" && kind !== "traffic" && <About>Added: only in {pick.version}. Removed: only in {baseline}. Moved: the same total in other years. The year columns show the change. The total matches the {kind} waterfall over the same years.</About>}
    </section>
  );
}
