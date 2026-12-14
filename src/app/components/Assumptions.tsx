/**
 * The airline assumptions page (UI-ASSUME-001, GRA-ASSUME-001 to 003): one page an airline reads first, the return
 * allowed and its parts, the opening asset base by class, opex growth, the traffic forecast and revaluation and
 * depreciation, each with a link to the step that charts it. `AssumptionCards` draws from tables alone, so an airline
 * share file's tables draw the same page (without links, as a share file has no story).
 */
import Decimal from "decimal.js";
import { useMemo, type ReactNode } from "react";
import type { Table } from "../../contracts/table.js";
import { assumptionsPage, type ParameterLine, type Span, type YearGrowth } from "../../graphing/assumptions.js";
import { naturalSort } from "../../graphing/aggregate.js";
import { isRate } from "../../graphing/units.js";
import { useDemand } from "../demand.js";
import { ASSUMPTION_LINKS, stepOf, storyTab } from "../story.js";
import { fmtIn } from "./Explorer.js";
import { Glossed } from "./Glossary.js";

type Results = Readonly<Record<string, Table>>;
type Section = keyof typeof ASSUMPTION_LINKS;

const money = (v: string) => `$${(Number(v) / 1000).toLocaleString("en-NZ", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}m`;
const count = (v: string) => (Number(v) / 1e6).toLocaleString("en-NZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "m";
const growth = (v: string | null) => {
  if (v === null) return "–";
  const n = Number(v) * 100;
  return `${n >= 0 ? "+" : "−"}${Math.abs(n).toLocaleString("en-NZ", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
};
const years = (s: Span) => (s.from === s.to ? s.from : `${s.from} to ${s.to}`);
const value = (l: ParameterLine, v: string) => (isRate(l.unit) || l.unit === "share" ? fmtIn("rate")(v) : fmtIn(l.unit)(v));

/** Many runs (CPI by year): the lowest to highest value and the years, the runs one by one on hover. */
function SpanRange({ line }: { line: ParameterLine }) {
  const sorted = line.spans.map((s) => s.value).sort((a, b) => Number(a) - Number(b));
  const all = line.spans.map((s) => `${years(s)}: ${value(line, s.value)}`).join("\n");
  return <div title={all}><span className="num">{value(line, sorted[0]!)} to {value(line, sorted[sorted.length - 1]!)}</span> <span className="hint">by year, {line.spans[0]!.from} to {line.spans[line.spans.length - 1]!.to}</span></div>;
}

function Spans({ lines }: { lines: ParameterLine[] }) {
  return (
    <table className="assume-table">
      <tbody>
        {lines.map((l) => (
          <tr key={l.parameter}>
            <th scope="row">{l.parameter}</th>
            <td>{l.spans.length > 3 ? <SpanRange line={l} /> : l.spans.map((s) => <div key={s.from}><span className="num">{value(l, s.value)}</span> <span className="hint">{years(s)}</span></div>)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Growth({ rows, show, average }: { rows: YearGrowth[]; show: (v: string) => string; average: string | null }) {
  return (
    <>
      <table className="assume-table">
        <thead><tr><th>Year</th><th className="num">Total</th><th className="num">Change</th></tr></thead>
        <tbody>
          {rows.map((r) => <tr key={r.fy}><td>{r.fy}</td><td className="num">{show(r.value)}</td><td className="num">{growth(r.growth)}</td></tr>)}
        </tbody>
      </table>
      {average !== null && <p className="assume-headline">{growth(average)} a year on average</p>}
    </>
  );
}

/** Opening asset base added up by class group (exact: the amounts are model decimals). */
function byGroup(rows: { group: string; opening: string }[]): { group: string; opening: string }[] {
  const out = new Map<string, Decimal>();
  for (const r of rows) out.set(r.group, (out.get(r.group) ?? new Decimal(0)).plus(r.opening));
  return [...out].map(([group, v]) => ({ group, opening: v.toString() }));
}

/** The page's cards for one version, from tables alone; `open` (when given) opens a section's story step. */
export function AssumptionCards({ tables, version, open }: { tables: Readonly<Record<string, Table | undefined>>; version: string; open?: ((section: Section) => void) | undefined }) {
  const page = useMemo(() => assumptionsPage(tables, version), [tables, version]);
  const card = (section: Section, title: string, body: ReactNode) => (
    <section className="card assume-card" key={section}>
      <header className="row">
        <h3><Glossed text={title} /></h3>
        <span className="spacer" />
        {open && <button className="link" onClick={() => open(section)}>See the chart</button>}
      </header>
      {body}
    </section>
  );
  const none = <p className="hint">Not in this model.</p>;
  const groups = page.depreciation ? [...new Set(page.depreciation.classes.map((c) => c.group))].sort(naturalSort) : [];
  return (
    <div className="assume-grid">
      {card("returnLines", "Return allowed (WACC)", page.returnLines.length ? <Spans lines={page.returnLines} /> : none)}
      {card("assetBase", page.assetBase ? `Opening asset base, ${page.assetBase.fy}` : "Opening asset base", page.assetBase ? (
        <>
          <p className="assume-headline">{money(page.assetBase.total)}</p>
          <table className="assume-table">
            <tbody>
              {byGroup(page.assetBase.rows).map((g) => <tr key={g.group}><td>{g.group}</td><td className="num">{money(g.opening)}</td></tr>)}
              <tr className="total"><td>Total</td><td className="num">{money(page.assetBase.total)}</td></tr>
            </tbody>
          </table>
          <details>
            <summary className="hint">By asset class</summary>
            <table className="assume-table">
              <tbody>
                {page.assetBase.rows.map((r) => <tr key={`${r.group}|${r.assetClass}`}><td>{r.group}</td><td>{r.assetClass}</td><td className="num">{money(r.opening)}</td></tr>)}
              </tbody>
            </table>
          </details>
        </>
      ) : none)}
      {card("opex", "Opex growth", page.opex ? <Growth rows={page.opex.years} show={money} average={page.opex.average} /> : none)}
      {card("traffic", "Traffic forecast", page.traffic ? (
        <>
          <p className="hint">Passengers, from the {page.traffic.source}</p>
          <Growth rows={page.traffic.years} show={count} average={page.traffic.average} />
        </>
      ) : none)}
      {card("depreciation", "Revaluation and depreciation", page.depreciation ? (
        <>
          {page.depreciation.rates.length > 0 && <Spans lines={page.depreciation.rates} />}
          <p className="hint">Revalued: {page.depreciation.classes.filter((c) => c.revalued).map((c) => c.assetClass).join(", ") || "none"}</p>
          <details>
          <summary className="hint">Life and method by asset class</summary>
          <table className="assume-table">
            <thead><tr><th>Asset class</th><th className="num">Life (years)</th><th>Method</th><th>Revalued</th></tr></thead>
            <tbody>
              {groups.flatMap((g) => page.depreciation!.classes.filter((c) => c.group === g).map((c) => (
                <tr key={`${g}|${c.assetClass}`}><td>{c.assetClass === g ? c.assetClass : `${g}: ${c.assetClass}`}</td><td className="num">{c.life || "–"}</td><td>{c.method}</td><td>{c.revalued ? "Yes" : "No"}</td></tr>
              )))}
            </tbody>
          </table>
          </details>
        </>
      ) : none)}
    </div>
  );
}

/** The story step: the chosen version's assumptions from the model's results, each card linking to its step. */
export function Assumptions({ results, pick, go }: { results: Results; pick: { version: string }; go?: ((tab: string) => void) | undefined }) {
  useDemand("asset_roll");
  const open = go ? (section: Section) => {
    const at = stepOf(ASSUMPTION_LINKS[section]);
    if (at) go(storyTab(at.topic, at.step));
  } : undefined;
  return (
    <section className="card">
      <h2>Key assumptions: {pick.version}</h2>
      <p className="hint">What an airline reads first. The same page opens from an airline share file.</p>
      <AssumptionCards tables={results} version={pick.version} open={open} />
    </section>
  );
}
