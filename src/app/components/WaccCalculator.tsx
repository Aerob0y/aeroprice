/**
 * WACC calculator step (UI-WACC-001, UI-WACC-002): the risk-free rate from the Reserve Bank's B2 daily rates file,
 * the Commission's cost of capital build-up for airports, and "Use in forecast", which writes the WACC into the
 * chosen version's parameters for one pricing period. The rates file is read in the browser and never saved.
 */
import { useMemo, useState } from "react";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../../calc/decimal.js";
import { COMCOM_AIRPORTS, isoBefore, PERCENTILE_Z, riskFreeRate, waccBuildUp, type RiskFreeResult, type WaccInputs, type WaccResult } from "../../calc/wacc.js";
import { parseCsv } from "../../inputs/csv.js";
import { readRbnzB2, type Rbnz } from "../../inputs/rbnz.js";
import { readXlsx } from "../../inputs/xlsx.js";
import type { VersionPick } from "../../graphing/views.js";
import { fyStart, RECORD, type WaccBasis } from "../wacc.js";

type Results = Readonly<Record<string, Table>>;

/** Keep the calculated WACC in the chosen version for a period's years; returns an error message or null. */
export type UseWacc = (version: string, fys: number[], inputs: WaccInputs, result: WaccResult, basis: WaccBasis) => string | null;

const RBNZ_PAGE = "https://www.rbnz.govt.nz/statistics/series/exchange-and-interest-rates/wholesale-interest-rates";

/** Rates are typed and shown in percent; the calculation takes decimals. */
const RATE_FIELDS = ["debtPremium", "debtIssuance", "tamrp", "corporateTax", "investorTax"] as const;
const LABELS: Record<keyof Omit<WaccInputs, "percentile">, string> = {
  riskFree: "Risk-free rate (%)",
  debtPremium: "Debt premium (%)",
  debtIssuance: "Debt issuance costs (%)",
  leverage: "Leverage (%)",
  assetBeta: "Asset beta",
  tamrp: "TAMRP (%)",
  corporateTax: "Corporate tax rate (%)",
  investorTax: "Investor tax rate (%)",
  standardError: "Standard error of the WACC",
};
const pct = (s: string) => {
  try {
    return new Decimal(s).times(100).toString();
  } catch {
    return s;
  }
};
const dec = (s: string) => new Decimal(s.trim() === "" ? "x" : s.trim()).dividedBy(100).toString();
const show = (d: Decimal | undefined | null) => (d ? `${d.times(100).toFixed(2)}%` : "–");

/** The pricing periods and their years, from the `periods` result. */
export function pricingPeriods(periods: Table | undefined): { name: string; fys: number[] }[] {
  const byName = new Map<string, number[]>();
  for (const r of periods?.rows ?? []) {
    if (r.Period === null || r.Period === undefined || r.Period === "") continue;
    const fy = Number(String(r.FY).replace(/^FY/, ""));
    byName.set(String(r.Period), [...(byName.get(String(r.Period)) ?? []), fy]);
  }
  return [...byName.entries()].map(([name, fys]) => ({ name, fys: [...new Set(fys)].sort((a, b) => a - b) })).sort((a, b) => a.fys[0]! - b.fys[0]!);
}

/** The calculator's starting inputs (percent text for rates): the version's record rows, else the Commission's. */
export function startingInputs(parameters: Table | undefined, version: string, fy: number): Record<keyof WaccInputs, string> {
  const value = (name: string) => {
    const rows = (parameters?.rows ?? []).filter((r) => String(r.Version) === version && r.Parameter === name && r.Value !== null && r.Value !== undefined);
    const r = rows.find((x) => x.FY === `FY${fy}`) ?? rows.find((x) => x.FY === "All years");
    return r ? String(r.Value) : undefined;
  };
  const c = COMCOM_AIRPORTS;
  return {
    riskFree: pct(value(RECORD.riskFree) ?? ""),
    debtPremium: pct(value(RECORD.debtPremium) ?? c.debtPremium),
    debtIssuance: pct(value(RECORD.debtIssuance) ?? c.debtIssuance),
    leverage: pct((value(RECORD.riskFree) !== undefined ? value("Leverage") : undefined) ?? c.leverage),
    assetBeta: value(RECORD.assetBeta) ?? c.assetBeta,
    tamrp: pct(value(RECORD.tamrp) ?? c.tamrp),
    corporateTax: pct(value("Tax rate") ?? c.corporateTax),
    investorTax: pct(value(RECORD.investorTax) ?? c.investorTax),
    standardError: value(RECORD.standardError) ?? c.standardError,
    percentile: value(RECORD.percentile) ?? String(c.percentile),
  };
}

async function readRates(file: File): Promise<Rbnz> {
  if (/\.csv$/i.test(file.name)) return readRbnzB2(parseCsv(await file.text()));
  const sheets = await readXlsx(await file.arrayBuffer());
  const errors: string[] = [];
  for (const s of [...sheets].sort((a, b) => (a.name === "Data" ? -1 : b.name === "Data" ? 1 : 0))) {
    try {
      return readRbnzB2(s.rows);
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  throw new Error(errors[0] ?? "The file has no sheets");
}

export function WaccCalculator({ results, pick, onUseWacc, yearEndMonth }: { results: Results; pick: VersionPick; onUseWacc?: UseWacc | undefined; yearEndMonth?: number | undefined }) {
  const periods = useMemo(() => pricingPeriods(results.periods), [results.periods]);
  const [periodName, setPeriodName] = useState<string | null>(null);
  const period = periods.find((p) => p.name === periodName) ?? periods[0];
  const yem = yearEndMonth ?? 6;
  const waccDate = period ? fyStart(period.fys[0]!, yem) : null;
  const key = `${pick.version}|${period?.name ?? ""}`;
  const [edited, setEdited] = useState<{ key: string; values: Record<keyof WaccInputs, string> } | null>(null);
  const start = useMemo(() => startingInputs(results["input:parameters"], pick.version, period?.fys[0] ?? 0), [results, pick.version, period]);
  const typed = edited && edited.key === key ? edited.values : start;
  const set = (k: keyof WaccInputs, v: string) => setEdited({ key, values: { ...typed, [k]: v } });
  const [rates, setRates] = useState<{ name: string; data: Rbnz } | null>(null);
  const [months, setMonths] = useState(3);
  const [term, setTerm] = useState(5);
  const [basis, setBasis] = useState<WaccBasis>("post-tax");
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  const rf = useMemo((): { r: RiskFreeResult | null; error: string | null } => {
    if (!rates || !waccDate) return { r: null, error: null };
    try {
      return { r: riskFreeRate(rates.data.days, { waccDate, months, termYears: term }), error: null };
    } catch (e) {
      return { r: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [rates, waccDate, months, term]);

  // A blank risk-free rate takes the one from the file.
  const values = useMemo(() => (typed.riskFree.trim() === "" && rf.r ? { ...typed, riskFree: rf.r.rate.times(100).toString() } : typed), [typed, rf.r]);
  const calc = useMemo((): { inputs: WaccInputs | null; result: WaccResult | null; error: string | null } => {
    try {
      const inputs: WaccInputs = {
        riskFree: dec(values.riskFree),
        leverage: dec(values.leverage),
        assetBeta: new Decimal(values.assetBeta.trim()).toString(),
        standardError: new Decimal(values.standardError.trim()).toString(),
        percentile: Number(values.percentile),
        ...Object.fromEntries(RATE_FIELDS.map((k) => [k, dec(values[k])])),
      } as WaccInputs;
      return { inputs, result: waccBuildUp(inputs), error: null };
    } catch (e) {
      return { inputs: null, result: null, error: values.riskFree.trim() === "" ? "Load the Reserve Bank's B2 file, or type a risk-free rate." : e instanceof Error ? e.message.replace(/^\[DecimalError\].*/, "Every input must be a number.") : String(e) };
    }
  }, [values]);

  const current = useMemo(() => {
    if (!period) return null;
    const rows = (results["input:parameters"]?.rows ?? []).filter((r) => String(r.Version) === pick.version && r.Parameter === "WACC");
    const at = (fy: number) => rows.find((r) => r.FY === `FY${fy}`) ?? rows.find((r) => r.FY === "All years");
    const vals = [...new Set(period.fys.map((fy) => at(fy)?.Value).filter((v) => v !== null && v !== undefined).map(String))];
    return vals.length ? vals.map((v) => show(new Decimal(v))).join(", ") : null;
  }, [results, pick.version, period]);

  if (!periods.length) return <p className="hint">This model has no pricing periods, so there is no WACC date. Set the pricing periods in Settings.</p>;

  const load = async (file: File | undefined) => {
    if (!file) return;
    setMessage(null);
    try {
      setRates({ name: file.name, data: await readRates(file) });
    } catch (e) {
      setRates(null);
      setMessage({ error: true, text: e instanceof Error ? e.message : String(e) });
    }
  };
  const fromFile = () => rf.r && set("riskFree", rf.r.rate.times(100).toString());
  const wacc = calc.result ? (basis === "post-tax" ? calc.result.postTaxAt : calc.result.vanillaAt) : null;
  const apply = () => {
    if (!onUseWacc || !calc.inputs || !calc.result || !period) return;
    const err = onUseWacc(pick.version, period.fys, calc.inputs, calc.result, basis);
    setMessage(err ? { error: true, text: err } : { error: false, text: `${pick.version} now prices ${period.name} at a ${basis} WACC of ${show(wacc)}. Undo puts it back.` });
  };

  return (
    <section className="panel view wacc-calculator">
      <p className="hint">
        The Commission's method (Airport Services IMs, clause 5.3): the {term}-year government bond yield, interpolated between the two bonds maturing either side of {term} years out, annualised, and averaged over each business day of the {months} months before the WACC date. Download table B2 "Daily wholesale interest rates" (xlsx) from the{" "}
        <a href={RBNZ_PAGE} target="_blank" rel="noreferrer">Reserve Bank</a> and load it here; it stays in your browser.
      </p>
      <div className="row wacc-controls">
        <label>Pricing period{" "}
          <select value={period?.name} onChange={(e) => setPeriodName(e.target.value)}>
            {periods.map((p) => <option key={p.name} value={p.name}>{p.name} (FY{p.fys[0]}–FY{p.fys[p.fys.length - 1]})</option>)}
          </select>
        </label>
        <span className="hint">WACC date {waccDate}</span>
        <label>Average over{" "}
          <select value={months} onChange={(e) => setMonths(Number(e.target.value))}>
            {[1, 3, 6, 12].map((m) => <option key={m} value={m}>{m} month{m > 1 ? "s" : ""}{m === 3 ? " (ComCom)" : ""}</option>)}
          </select>
        </label>
        <label>Term{" "}
          <select value={term} onChange={(e) => setTerm(Number(e.target.value))}>
            {[3, 4, 5, 7, 10].map((t) => <option key={t} value={t}>{t} years{t === 5 ? " (ComCom)" : ""}</option>)}
          </select>
        </label>
        <label className="file">B2 rates file <input type="file" accept=".xlsx,.csv" onChange={(e) => void load(e.target.files?.[0])} /></label>
      </div>
      {rates && <p className="hint">{rates.name}: {rates.data.bonds.length} government bonds, {rates.data.first} to {rates.data.last}.</p>}
      {rf.error && <div className="issue error">{rf.error}</div>}
      {rf.r && (
        <div className="wacc-rf">
          <p>
            Risk-free rate <strong>{show(rf.r.rate)}</strong> from {rf.r.days} business days, {rf.r.firstDay} to {rf.r.lastDay}.{" "}
            {values.riskFree !== rf.r.rate.times(100).toString() && <button className="link" onClick={fromFile}>Use this rate</button>}
          </p>
          {rf.r.provisional && <div className="issue warning">Provisional: the Commission will average {months} months to {isoBefore(waccDate!)}, which is after the last day in the file, so the latest {months} months stand in for it. Load a later file nearer the time to firm it up.</div>}
          <details>
            <summary>Daily yields</summary>
            <div className="table-wrap">
              <table className="numbers">
                <thead><tr><th>Day</th><th>{term}-year yield (semi-annual)</th><th>Annualised</th></tr></thead>
                <tbody>{rf.r.daily.map((d) => <tr key={d.date}><td>{d.date}</td><td className="num">{d.interpolated.toFixed(4)}%</td><td className="num">{d.annual.times(100).toFixed(4)}%</td></tr>)}</tbody>
              </table>
            </div>
          </details>
        </div>
      )}
      <div className="wacc-grid">
        <table className="decision-options">
          <thead><tr><th>Input</th><th>Value</th></tr></thead>
          <tbody>
            {(Object.keys(LABELS) as (keyof typeof LABELS)[]).map((k) => (
              <tr key={k}><td>{LABELS[k]}</td><td><input className="num" inputMode="decimal" value={values[k]} onChange={(e) => set(k, e.target.value)} /></td></tr>
            ))}
            <tr><td>Percentile</td><td>
              <select value={values.percentile} onChange={(e) => set("percentile", e.target.value)}>
                {Object.keys(PERCENTILE_Z).map((p) => <option key={p} value={p}>{p === "50" ? "50th (mid-point)" : `${p}th`}</option>)}
              </select>
            </td></tr>
          </tbody>
        </table>
        <table className="decision-options">
          <thead><tr><th>Result</th><th>Value</th></tr></thead>
          <tbody>
            <tr><td>Equity beta</td><td className="num">{calc.result?.equityBeta.toFixed(2) ?? "–"}</td></tr>
            <tr><td>Cost of debt</td><td className="num">{show(calc.result?.costOfDebt)}</td></tr>
            <tr><td>Cost of equity</td><td className="num">{show(calc.result?.costOfEquity)}</td></tr>
            <tr><td>Vanilla WACC (mid-point)</td><td className="num">{show(calc.result?.vanilla)}</td></tr>
            <tr><td>Post-tax WACC (mid-point)</td><td className="num">{show(calc.result?.postTax)}</td></tr>
            {values.percentile !== "50" && <tr><td>{basis === "post-tax" ? "Post-tax" : "Vanilla"} WACC, {values.percentile}th percentile</td><td className="num">{show(wacc)}</td></tr>}
            <tr><td>{pick.version}'s WACC now, {period?.name}</td><td className="num">{current ?? "–"}</td></tr>
          </tbody>
        </table>
      </div>
      {calc.error && <p className="hint">{calc.error}</p>}
      <p className="hint">Defaults are the Commission's airport parameters ([2026] NZCC 30, as at 1 July 2026). Its draft 2026 amendment proposes asset beta 0.62, leverage 29% and standard error 0.0202; the final decision is expected in early 2027.</p>
      <div className="row">
        <label><input type="radio" checked={basis === "post-tax"} onChange={() => setBasis("post-tax")} /> Post-tax WACC, tax without interest (ComCom's IRR test)</label>
        <label><input type="radio" checked={basis === "vanilla"} onChange={() => setBasis("vanilla")} /> Vanilla WACC, tax with notional interest</label>
      </div>
      <p className="hint">Both give the same revenue requirement; they differ in the rate prices are discounted and checked at. Post-tax is what the Commission compares an airport's IRR with.</p>
      {onUseWacc && (
        <div className="row">
          <button className="primary" disabled={!calc.result} onClick={apply}>Use {show(wacc)} in {pick.version} for {period?.name}</button>
        </div>
      )}
      {message && <div className={message.error ? "issue error" : "issue ok"}>{message.text}</div>}
    </section>
  );
}
