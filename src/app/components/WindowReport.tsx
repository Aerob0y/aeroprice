/**
 * Any years (UI-WIN-001): pick a first and last year and see, for the chosen pricing and the compared-with one, what is
 * commissioned in those years and the prices in each, with an Excel download.
 */
import { useMemo, useState, type ReactNode } from "react";
import type { Table } from "../../contracts/table.js";
import type { VersionPick } from "../../graphing/views.js";
import { reportYears, windowReport, windowSheet } from "../windowReport.js";

const money = (v: number) => `$${(v / 1000).toLocaleString("en-NZ", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}m`;
const price = (v: number | null | undefined) => (v === null || v === undefined ? "–" : `$${v.toFixed(2)}`);

function saveFile(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function WindowReportPage({ results, pick, bar, yearEndMonth }: { results: Readonly<Record<string, Table | undefined>>; pick: VersionPick; bar: ReactNode; yearEndMonth: number }) {
  const years = useMemo(() => reportYears(results), [results]);
  const [first, setFirst] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const from = first && years.includes(first) ? first : (years[0] ?? "");
  const to = last && years.includes(last) && last >= from ? last : (years.at(-1) ?? "");
  const report = useMemo(() => windowReport(results, pick.version, pick.baseline, from, to, yearEndMonth), [results, pick.version, pick.baseline, from, to, yearEndMonth]);
  const exportXlsx = async () => {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(`${from} to ${to}`);
    for (const r of windowSheet(report)) ws.addRow(r);
    ws.getColumn(1).width = 40;
    saveFile(`Years ${from} to ${to} - ${pick.version}.xlsx`, new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  };
  if (!years.length) return <><section className="panel">{bar}</section><p className="hint">{pick.version} has no prices yet.</p></>;
  const groups = [...new Set(report.runs.flatMap((r) => r.byGroup.map((g) => g.group)))];
  return (
    <div className="window-page">
      <section className="panel">{bar}</section>
      <section className="panel">
        <h2>Any years</h2>
        <p className="hint">What is built in the years you pick, and what prices are in each of them, for {pick.version}{pick.baseline ? ` and ${pick.baseline}` : ""}.</p>
        <div className="row">
          <label>From <select aria-label="First year" value={from} onChange={(e) => setFirst(e.target.value)}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
          <label>to <select aria-label="Last year" value={to} onChange={(e) => setLast(e.target.value)}>{years.filter((y) => y >= from).map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
          <span className="spacer" />
          <button onClick={() => void exportXlsx()}>Download Excel</button>
        </div>
        <h3>Assets commissioned</h3>
        <table className="numbers">
          <thead><tr><th />{report.runs.map((r) => <th key={r.version}>{r.version}</th>)}</tr></thead>
          <tbody>
            <tr className="total"><th scope="row">All assets</th>{report.runs.map((r) => <td key={r.version}>{money(r.commissioned)}</td>)}</tr>
            {groups.map((g) => <tr key={g}><th scope="row">{g}</th>{report.runs.map((r) => <td key={r.version}>{money(r.byGroup.find((x) => x.group === g)?.amount ?? 0)}</td>)}</tr>)}
          </tbody>
        </table>
        {report.runs.map((r) => r.projects.length > 0 && (
          <div key={r.version}>
            <h4>Largest projects: {r.version}</h4>
            <ol className="window-projects">{r.projects.map((p) => <li key={p.name}>{p.name} <span className="hint">{money(p.amount)}</span></li>)}</ol>
          </div>
        ))}
        <h3>Prices</h3>
        {report.runs.map((r) => (
          <div key={r.version} className="table-scroll">
            <table className="numbers">
              <caption>{r.version}</caption>
              <thead><tr><th />{report.years.map((fy) => <th key={fy}>{fy}</th>)}</tr></thead>
              <tbody>
                <tr className="total"><th scope="row">Average per passenger</th>{report.years.map((fy) => <td key={fy}>{price(r.average[fy])}</td>)}</tr>
                {r.charges.map((c) => <tr key={c.charge}><th scope="row">{c.charge} <span className="hint">{c.basis}</span></th>{report.years.map((fy) => <td key={fy}>{price(c.prices[fy])}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
        ))}
      </section>
    </div>
  );
}
