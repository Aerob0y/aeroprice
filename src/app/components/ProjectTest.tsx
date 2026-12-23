/**
 * Test a project (UI-PROJ-004): type a new project on the What-if tab and see what it would price at on the chosen
 * version, without a file and without saving. It runs in the background as a what-if test project.
 */
import { About } from "./About.js";
import { useMemo, useState } from "react";
import type { Table } from "../../contracts/table.js";
import type { VersionPick } from "../../graphing/views.js";
import { blankForm, formProject, testMixes, testResult, type ProjectForm } from "../projectTest.js";
import type { RunMixes } from "../useEngine.js";
import { useMixRuns, ViewCard } from "./Views.js";

type Results = Readonly<Record<string, Table>>;
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const dollars = (v: string | null) => (v === null ? "–" : `$${Number(v).toFixed(2)}`);
const signed = (v: string | null) => (v === null ? "–" : `${Number(v) > 0 ? "+" : Number(v) < 0 ? "-" : ""}$${Math.abs(Number(v)).toFixed(2)}`);

export function ProjectTest({ results, pick, runMixes }: { results: Results; pick: VersionPick; runMixes?: RunMixes | undefined }) {
  const capex = results["input:capex"];
  const classes = results["input:asset_classes"]?.rows ?? [];
  const classNames = classes.map((r) => `${text(r["Class group"])} / ${text(r["Asset class"])}`);
  const lifeOf = (cls: string) => text(classes.find((r) => `${text(r["Class group"])} / ${text(r["Asset class"])}` === cls)?.["Life years"]) || "no";
  const pools = useMemo(() => {
    const s = new Set<string>();
    for (const r of capex?.rows ?? []) if (text(r.Pool)) s.add(text(r.Pool));
    for (const r of results["input:allocators"]?.rows ?? []) { if (text(r.From)) s.add(text(r.From)); if (text(r.To)) s.add(text(r.To)); }
    return [...s].sort();
  }, [capex, results["input:allocators"]]); // eslint-disable-line react-hooks/exhaustive-deps
  const poolFor = (cls: string) => {
    const counts = new Map<string, number>();
    for (const r of capex?.rows ?? []) if (`${text(r["Class group"])} / ${text(r["Asset class"])}` === cls && text(r.Pool)) counts.set(text(r.Pool), (counts.get(text(r.Pool)) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? pools[0] ?? "";
  };
  const years = useMemo(() => [...new Set((results.average_price?.rows ?? []).map((r) => Number(text(r.FY).slice(2))))].filter((y) => y > 0).sort((a, b) => a - b), [results.average_price]);
  const existing = useMemo(() => [...new Set((capex?.rows ?? []).map((r) => text(r.Project)))], [capex]);
  const start = classNames.find((c) => c.startsWith("Buildings")) ?? classNames[0] ?? "";
  const [form, setForm] = useState<ProjectForm>(() => blankForm(start, poolFor(start)));
  const [asked, setAsked] = useState<{ version: string; form: ProjectForm } | null>(null);
  const { project, problems } = useMemo(() => formProject(form, existing), [form, existing]);
  const live = asked && asked.version === pick.version ? formProject(asked.form, existing).project : null;
  const mixes = useMemo(() => (live ? testMixes(pick.version, live) : null), [live && JSON.stringify(live), pick.version]); // eslint-disable-line react-hooks/exhaustive-deps
  const { runs, error, busy } = useMixRuns(runMixes, "project-test", mixes, ["project_impacts", "average_price"]);
  const result = useMemo(() => (live && runs?.[0] ? testResult(pick.version, live.project, results.average_price, runs[0].results) : null), [runs, live && live.project, pick.version, results.average_price]); // eslint-disable-line react-hooks/exhaustive-deps
  const stale = !!asked && JSON.stringify(asked.form) !== JSON.stringify(form);
  const set = (p: Partial<ProjectForm>) => setForm({ ...form, ...p });
  const unit = capex?.columns.find((c) => c.name === "Amount")?.unit ?? "";
  const money = /000$/.test(unit) ? "$000" : "$";

  return (
    <div className="project-test">
      <section className="panel">
        <About>Try a project that is not in the capex: enter its spend by year ({money}), its asset class and cost pool, and any opex it adds a year once commissioned. It is priced on {pick.version} as a what-if and never saved; to keep it, add it to the capex and projects files.</About>
        <div className="row" style={{ flexWrap: "wrap", gap: "0.75rem" }}>
          <label>Name <input aria-label="Project name" value={form.name} size={20} onChange={(e) => set({ name: e.target.value })} /></label>
          <label>Asset class <select aria-label="Asset class" value={form.cls} onChange={(e) => set({ cls: e.target.value, pool: poolFor(e.target.value) || form.pool })}>{classNames.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label>Life (years) <input aria-label="Life in years" inputMode="numeric" size={4} placeholder={lifeOf(form.cls)} value={form.life} onChange={(e) => set({ life: e.target.value })} /></label>
          <label>Cost pool <select aria-label="Cost pool" value={form.pool} onChange={(e) => set({ pool: e.target.value })}>{pools.map((p) => <option key={p}>{p}</option>)}</select></label>
          <label>Commissioned <select aria-label="Commissioned" value={form.commissioned} onChange={(e) => set({ commissioned: e.target.value })}><option value="">Last spend year</option>{years.map((fy) => <option key={fy} value={String(fy)}>FY{fy}</option>)}</select></label>
          <label>Opex a year ({money}) <input aria-label="Opex a year" inputMode="decimal" size={6} value={form.opex} onChange={(e) => set({ opex: e.target.value })} /></label>
          <label>Opex grows by <input aria-label="Opex escalator" size={10} placeholder="its pool" value={form.opexEscalator} onChange={(e) => set({ opexEscalator: e.target.value })} /></label>
          <label>Revaluation <select aria-label="Revaluation" value={form.revaluation} onChange={(e) => set({ revaluation: e.target.value })}><option value="">As its class</option><option value="None">None</option><option value="CPI">CPI</option></select></label>
        </div>
        <div className="table-wrap">
          <table className="numbers sandbox-grid">
            <thead><tr><th>Spend</th>{years.map((fy) => <th key={fy}>FY{fy}</th>)}</tr></thead>
            <tbody><tr><td>{money}</td>{years.map((fy) => <td key={fy}><input aria-label={`Spend in FY${fy}`} inputMode="decimal" size={6} value={form.spend[fy] ?? ""} onChange={(e) => set({ spend: { ...form.spend, [fy]: e.target.value } })} /></td>)}</tr></tbody>
          </table>
        </div>
        {problems.length > 0 && Object.values(form.spend).some((v) => v.trim() !== "") && <ul className="issue warn">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        <div className="row">
          <button className="primary" disabled={!project || !runMixes} onClick={() => setAsked({ version: pick.version, form })}>Price it</button>
          {busy && <span className="hint">Pricing…</span>}
          {stale && !busy && <span className="hint">Changed since priced: press Price it again.</span>}
          {asked && <button className="link" onClick={() => setAsked(null)}>Clear</button>}
        </div>
        {error && <div className="issue error">{error}</div>}
      </section>
      {result && (
        <ViewCard
          title={`${live!.project} on ${pick.version}`}
          type="line"
          unit="$ per passenger"
          data={result.byYear}
          fold={false}
          note="The project on its own is the part of its revenue requirement the charges carry, per passenger. The change in the average price is the whole model priced with the project less without it, after smoothing."
          extra={
            <table className="numbers">
              <thead><tr><th>Pricing period</th><th>On its own (level, per passenger)</th><th>Average price without it</th><th>With it</th><th>Change</th></tr></thead>
              <tbody>
                {result.periods.map((p) => <tr key={p.period}><td>{p.period}</td><td>{dollars(p.own)}</td><td>{dollars(p.without)}</td><td>{dollars(p.with)}</td><td>{signed(p.change)}</td></tr>)}
                <tr><td colSpan={5} className="hint">Revenue requirement over the years {Number(result.requirement).toLocaleString("en-NZ", { maximumFractionDigits: 0 })} {money}, of which the charges carry {Number(result.charged).toLocaleString("en-NZ", { maximumFractionDigits: 0 })}.</td></tr>
              </tbody>
            </table>
          }
        />
      )}
    </div>
  );
}
