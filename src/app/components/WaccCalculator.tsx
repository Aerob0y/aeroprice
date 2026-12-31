/**
 * WACC calculator step (UI-WACC-001, UI-WACC-002): the risk-free rate from the Reserve Bank's B2 daily rates file,
 * the Commission's cost of capital build-up for airports, and "Use in forecast", which writes the WACC into the
 * chosen version's parameters for one pricing period. The rates file is read in the browser and never saved.
 */
import { About } from "./About.js";
import { useMemo, useState } from "react";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../../calc/decimal.js";
import { COMCOM_AIRPORTS, isoBefore, PERCENTILE_Z, riskFreeRate, waccBuildUp, type RiskFreeResult, type WaccInputs, type WaccResult } from "../../calc/wacc.js";
import { parseCsv } from "../../inputs/csv.js";
import { readRbnzB2, type Rbnz } from "../../inputs/rbnz.js";
import { readXlsx } from "../../inputs/xlsx.js";
import type { VersionPick } from "../../graphing/views.js";
import { fyStart, RECORD, waccBuildUpLines, type WaccBasis } from "../wacc.js";
import { INPUT_ROWS, monthlyWacc, readScenarios, RESULT_ROWS, scenarioColumns, scenarioTable, showInput, showResult, STATED, type InputKey, type Scenario } from "../waccScenarios.js";
import type { ChartData } from "../../contracts/chart.js";
import { Chart } from "./Chart.js";
import { bondMarksDecorate, bondYieldData, waccByYearData } from "../../graphing/indexViews.js";
import { Glossed } from "./Glossary.js";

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
/** This model's inputs as decimal text for the scenario table; a box that cannot be read is left blank. */
function modelDecimals(v: Record<keyof WaccInputs, string>): Record<InputKey, string> {
  const out = {} as Record<InputKey, string>;
  for (const r of INPUT_ROWS) {
    try {
      out[r.key] = r.key === "percentile" ? v.percentile : r.rate ? dec(v[r.key]) : new Decimal(v[r.key].trim()).toString();
    } catch {
      out[r.key] = "";
    }
  }
  return out;
}
const csvCell = (c: string) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c);
function saveFile(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
const show = (d: Decimal | undefined | null) => (d ? `${d.times(100).toFixed(2)}%` : "–");

/** The pricing periods and their years, from the `periods` result: the given version's own (CALC-PER-006), else all. */
export function pricingPeriods(periods: Table | undefined, version?: string): { name: string; fys: number[] }[] {
  const byName = new Map<string, number[]>();
  const mine = (periods?.rows ?? []).filter((r) => version === undefined || r.Version === undefined || r.Version === version);
  for (const r of mine.length ? mine : periods?.rows ?? []) {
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

export function WaccCalculator({ results, pick, onUseWacc, yearEndMonth, scenarios, nz = true }: { results: Results; pick: VersionPick; onUseWacc?: UseWacc | undefined; yearEndMonth?: number | undefined; scenarios?: readonly (readonly string[])[] | undefined; nz?: boolean | undefined }) {
  const periods = useMemo(() => pricingPeriods(results.periods, pick.version), [results.periods, pick.version]);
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

  // The risk-free rate the version's WACC stands on, shown in the box while none is typed or loaded (UI-WACC-007).
  const inUse = useMemo(() => {
    const line = waccBuildUpLines(results["input:parameters"], pick.version)?.lines.find((l) => l.name === "Risk-free rate");
    try { return line ? new Decimal(line.value).times(100).toDecimalPlaces(2).toString() : undefined; } catch { return undefined; }
  }, [results, pick.version]);
  const current = useMemo(() => {
    if (!period) return null;
    const rows = (results["input:parameters"]?.rows ?? []).filter((r) => String(r.Version) === pick.version && r.Parameter === "WACC");
    const at = (fy: number) => rows.find((r) => r.FY === `FY${fy}`) ?? rows.find((r) => r.FY === "All years");
    const vals = [...new Set(period.fys.map((fy) => at(fy)?.Value).filter((v) => v !== null && v !== undefined).map(String))];
    return vals.length ? vals.map((v) => show(new Decimal(v))).join(", ") : null;
  }, [results, pick.version, period]);

  // The scenario table (UI-WACC-003 to 005): this model's inputs, the Commission's, then the scenarios file's.
  const file = useMemo((): { list: Scenario[]; error: string | null } => {
    try {
      return { list: readScenarios(scenarios), error: null };
    } catch (e) {
      return { list: [], error: e instanceof Error ? e.message : String(e) };
    }
  }, [scenarios]);
  const columns = useMemo(() => scenarioColumns(modelDecimals(values), file.list, nz), [values, file.list, nz]);
  const [charted, setCharted] = useState("This model");
  const chartCol = columns.find((c) => c.scenario.name === charted) ?? columns[0]!;
  // The rate chart (GRA-BOND-001, 002): more terms, a moving average, the averaging window and the version's WACC.
  const [moreTerms, setMoreTerms] = useState<number[]>([]);
  const [moving, setMoving] = useState(0);
  const [showModel, setShowModel] = useState(true);
  const modelWacc = useMemo(() => {
    const d = waccByYearData(results["input:parameters"], results.average_price, pick.version);
    const s = d?.series.find((x) => x.name === "WACC");
    return d && s ? Object.fromEntries(d.categories.map((fy, i) => [fy, s.values[i]]).filter(([, v]) => v !== null)) as Record<string, string> : null;
  }, [results, pick.version]);
  const monthly = useMemo((): ChartData | null => {
    if (!rates) return null;
    const points = monthlyWacc(rates.data.days, term, chartCol.inputs);
    if (!points.length) return null;
    const others = moreTerms.filter((t) => t !== term).sort((a, b) => a - b);
    const terms = [{ term, months: points.map((p) => ({ month: p.month, rate: p.riskFree.toDecimalPlaces(6).toString() })) }, ...others.map((t) => ({ term: t, months: monthlyWacc(rates.data.days, t, chartCol.inputs).map((p) => ({ month: p.month, rate: p.riskFree.toDecimalPlaces(6).toString() })) }))];
    return bondYieldData({ terms, wacc: points.map((p) => ({ month: p.month, postTax: p.postTax?.toString() ?? null })), scenario: chartCol.scenario.name, movingMonths: moving, modelWacc: showModel && modelWacc ? { version: pick.version, byYear: modelWacc } : null, yearEndMonth: yem });
  }, [rates, term, chartCol, moreTerms, moving, showModel, modelWacc, pick.version, yem]);
  const marks = useMemo(() => (rf.r && waccDate ? bondMarksDecorate({ from: rf.r.firstDay ?? rf.r.from, to: rf.r.lastDay ?? rf.r.to, waccDate }) : undefined), [rf.r, waccDate]);
  const table = scenarioTable(columns);
  const exportCsv = () => saveFile(`WACC scenarios - ${pick.version}.csv`, new Blob([table.map((r) => r.map(csvCell).join(",")).join("\n")], { type: "text/csv" }));
  const exportXlsx = async () => {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("WACC scenarios");
    for (const r of table) ws.addRow(r);
    ws.getRow(1).font = { bold: true };
    ws.getColumn(1).width = 34;
    for (let i = 2; i <= table[0]!.length; i++) ws.getColumn(i).width = 22;
    saveFile(`WACC scenarios - ${pick.version}.xlsx`, new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  };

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
      {nz && <About>
        The Commission's method (Airport Services IMs, clause 5.3): the {term}-year government bond yield, interpolated between the two bonds maturing either side of {term} years out, annualised, and averaged over each business day of the {months} months before the WACC date. Download table B2 "Daily wholesale interest rates" (xlsx) from the{" "}
        <a href={RBNZ_PAGE} target="_blank" rel="noreferrer">Reserve Bank</a> and load it here; it stays in your browser.
      </About>}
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
        {nz && <label className="file-button">Load interest rates<input type="file" accept=".xlsx,.csv" onChange={(e) => void load(e.target.files?.[0])} /></label>}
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
      <div className="table-wrap wacc-table-wrap">
        <table className="numbers wacc-scenarios">
          <thead>
            <tr>
              <th>Input</th>
              {columns.map((c) => (
                <th key={c.scenario.name}>
                  {/* The heading itself picks the scenario the chart draws (UI-WACC-007). */}
                  <button className={c === chartCol ? "chart-pick on" : "chart-pick"} aria-pressed={c === chartCol} title="Draw this scenario on the chart" onClick={() => setCharted(c.scenario.name)}>{c.scenario.name}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {INPUT_ROWS.map((r) => (
              <tr key={r.key}>
                <td><Glossed text={r.key === "percentile" ? "Percentile" : LABELS[r.key as keyof typeof LABELS]} /></td>
                {columns.map((c) => (
                  <td key={c.scenario.name} className={c.borrowed.includes(r.key) ? "num borrowed" : "num"} title={c.borrowed.includes(r.key) ? "Not in this scenario: this model's value" : undefined}>
                    {c.scenario.source === "model"
                      ? r.key === "percentile"
                        ? <select value={values.percentile} onChange={(e) => set("percentile", e.target.value)}>
                            {Object.keys(PERCENTILE_Z).map((p) => <option key={p} value={p}>{p === "50" ? "50th (mid-point)" : `${p}th`}</option>)}
                          </select>
                        : <input className="num" inputMode="decimal" value={values[r.key]} placeholder={r.key === "riskFree" ? inUse : undefined} onChange={(e) => set(r.key, e.target.value)} />
                      : showInput(r.key, c.inputs[r.key])}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="wacc-results-head"><th>Result</th>{columns.map((c) => <th key={c.scenario.name}>{c.scenario.name}</th>)}</tr>
            {RESULT_ROWS.filter((r) => r.key !== "stated" || columns.some((c) => c.scenario.stated)).map((r) => (
              <tr key={r.key} className={r.key === (basis === "post-tax" ? "postTaxAt" : "vanillaAt") ? "wacc-headline" : ""}>
                <td><Glossed text={r.name} /></td>
                {columns.map((c) => <td key={c.scenario.name} className="num">{showResult(r.key, c)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">{pick.version}'s WACC now, {period?.name}: <strong>{current ?? "–"}</strong>.</p>
      <About>Add reference scenarios (other airports, your last pricing) as an optional <code>wacc_scenarios</code> input file with the columns Scenario, Parameter and Value: a parameter named as in this table ({INPUT_ROWS.map((r) => r.name).join(", ")}, or {STATED}), rates as decimals (0.0435). It stays in your browser.</About>
      {file.error && <div className="issue error">{file.error}</div>}
      <div className="row"><span className="spacer" /><button onClick={exportCsv}>Export CSV</button><button onClick={() => void exportXlsx()}>Export Excel</button></div>
      {rates && (
        <div className="row wacc-controls">
          <span>Also draw</span>
          {[3, 4, 5, 7, 10].filter((t) => t !== term).map((t) => (
            <label key={t}><input type="checkbox" checked={moreTerms.includes(t)} onChange={(e) => setMoreTerms(e.target.checked ? [...moreTerms, t] : moreTerms.filter((x) => x !== t))} /> {t}-year</label>
          ))}
          <label>Moving average{" "}
            <select value={moving} onChange={(e) => setMoving(Number(e.target.value))}>
              {[0, 3, 6, 12].map((m) => <option key={m} value={m}>{m ? `${m} months` : "None"}</option>)}
            </select>
          </label>
          {modelWacc && <label><input type="checkbox" checked={showModel} onChange={(e) => setShowModel(e.target.checked)} /> {pick.version}'s WACC by year</label>}
        </div>
      )}
      {monthly
        ? <Chart data={monthly} type="line" title={`Risk-free rate and WACC, ${chartCol.scenario.name}`} unit="rate" decorate={marks as never} context={[`Monthly average of the ${term}-year government bond yield, and the WACC it gives with ${chartCol.scenario.name}'s other inputs${rf.r ? `; shaded: the ${months} months averaged for ${period?.name}` : ""}`]} fold={false} />
        : <p className="hint">No Reserve Bank B2 file is loaded.</p>}
      {calc.error && <p className="hint">{calc.error}</p>}
      <About><Glossed text="Defaults are the Commerce Commission's airport parameters ([2026] NZCC 30, as at 1 July 2026). Its draft 2026 amendment proposes asset beta 0.62, leverage 29% and standard error 0.0202; the final decision is expected in early 2027." /></About>
      <div className="row">
        <label><input type="radio" checked={basis === "post-tax"} onChange={() => setBasis("post-tax")} /> Post-tax WACC, tax without interest (ComCom's IRR test)</label>
        <label><input type="radio" checked={basis === "vanilla"} onChange={() => setBasis("vanilla")} /> Vanilla WACC, tax with notional interest</label>
      </div>
      <About><Glossed text="Vanilla and post-tax WACC give the same revenue requirement; they differ in the rate prices are discounted and checked at. Post-tax is what the Commission compares an airport's IRR with." /></About>
      {onUseWacc && (
        <div className="row">
          <button className="primary" disabled={!calc.result} onClick={apply}>Use {show(wacc)} in {pick.version} for {period?.name}</button>
        </div>
      )}
      {message && <div className={message.error ? "issue error" : "issue ok"}>{message.text}</div>}
    </section>
  );
}
