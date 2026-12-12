/**
 * What-if sandbox tab (UI-SANDBOX-001 to 003): try pricing periods, traffic growth, capex changes and test projects on
 * the chosen version without saving anything. The changes run in the background as mixed runs and are drawn as the
 * price per passenger against the version.
 */
import DecimalBase from "decimal.js";
import { useMemo, useState, type ReactNode } from "react";
import { capexEditLabel, GROWTH_MEASURES, type CapexEdit } from "../../contracts/run.js";
import type { ModelState } from "../../contracts/state.js";
import type { Table } from "../../contracts/table.js";
import { versionTrafficTotals } from "../../calc/sandbox.js";
import { effectiveScenario } from "../../calc/versions.js";
import { capexTargets } from "../../graphing/capexWhatIf.js";
import { SANDBOX, SANDBOX_NODES, sandboxData, sandboxRuns } from "../../graphing/sandbox.js";
import type { VersionPick } from "../../graphing/views.js";
import { OTHER_COLOUR } from "./Chart.js";
import { SERIES } from "../theme.js";
import type { RunMixes } from "../useEngine.js";
import { flagsFrom, flagsText, moveFlag, periodOf, setEnd, toggleFlag, type PeriodFlags } from "../periodFlags.js";
import { blankTestRow, draftChanges, type Measure, type SandboxDraft, type TestRow } from "../sandboxDraft.js";
import { Pick, useMixRuns, ViewCard } from "./Views.js";
import type { Decorate } from "./Views.js";

type Results = Readonly<Record<string, Table>>;

const signed = (v: string | null) => {
  if (v === null) return "–";
  const n = Number(v);
  return `${n > 0 ? "+" : n < 0 ? "-" : ""}$${Math.abs(n).toFixed(2)}`;
};
const pct = (d: DecimalBase) => `${d.times(100).toDecimalPlaces(1).toString()}%`;

const PERIOD_COLOURS = [SERIES.teal, SERIES.navy, SERIES.ochre];

function Section({ title, children, hint }: { title: string; children: ReactNode; hint?: string }) {
  return (
    <section className="panel sandbox-section">
      <h3>{title}</h3>
      {hint && <p className="hint">{hint}</p>}
      {children}
    </section>
  );
}

/** UI-SANDBOX-002: the pricing periods as flags on a strip of years; drag a flag, click a year, or use arrow keys. */
function PeriodStrip({ flags, years, onChange }: { flags: PeriodFlags; years: number[]; onChange: (f: PeriodFlags) => void }) {
  const [dragging, setDragging] = useState<number | null>(null);
  const endOptions = Array.from({ length: 12 }, (_, i) => flags.starts[flags.starts.length - 1]! + i);
  return (
    <>
      <div className="period-strip" role="list" aria-label="Pricing periods by year">
        {years.map((fy) => {
          const at = periodOf(flags, fy);
          const flag = flags.starts.indexOf(fy);
          return (
            <div
              key={fy}
              role="listitem"
              className={`period-year${at >= 0 ? " priced" : ""}`}
              style={at >= 0 ? { borderBottomColor: PERIOD_COLOURS[at % PERIOD_COLOURS.length] } : undefined}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); if (dragging !== null) onChange(moveFlag(flags, dragging, fy)); setDragging(null); }}
            >
              {flag >= 0 ? (
                <button
                  className="period-flag"
                  draggable
                  title="Drag to another year, or use the arrow keys. Click to take this period start away."
                  aria-label={`${flags.names[flag]} starts FY${fy}. Arrow keys move it; Enter takes it away.`}
                  style={{ background: PERIOD_COLOURS[flag % PERIOD_COLOURS.length] }}
                  onDragStart={(e) => { setDragging(fy); e.dataTransfer.setData("text/plain", String(fy)); }}
                  onDragEnd={() => setDragging(null)}
                  onClick={() => onChange(toggleFlag(flags, fy))}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); onChange(moveFlag(flags, fy, fy + (e.key === "ArrowLeft" ? -1 : 1))); }
                  }}
                >⚑ {flags.names[flag]}</button>
              ) : (
                <button className="period-add link" title={`Start a new pricing period in FY${fy}`} aria-label={`Start a new pricing period in FY${fy}`} onClick={() => onChange(toggleFlag(flags, fy))}>+</button>
              )}
              <span className="period-fy">FY{fy}</span>
            </div>
          );
        })}
      </div>
      <div className="row">
        <Pick label="Last period ends" value={`FY${flags.end}`} options={endOptions.map((y) => `FY${y}`)} onChange={(v) => onChange(setEnd(flags, Number(v.slice(2))))} />
        <span className="hint">{flagsText(flags)}</span>
      </div>
    </>
  );
}

export function Sandbox({ model, pick, bar, results, runMixes, draft, setDraft }: {
  model: ModelState;
  pick: VersionPick;
  bar: ReactNode;
  results: Results;
  runMixes?: RunMixes | undefined;
  draft: SandboxDraft;
  setDraft: (d: SandboxDraft) => void;
}) {
  const version = pick.version;
  const first = Number(model.settings.firstFY ?? 0);
  const last = Number(model.settings.lastFY ?? 0);
  const years = useMemo(() => (first && last >= first ? Array.from({ length: last - first + 1 }, (_, i) => first + i) : []), [first, last]);
  const own = useMemo(() => {
    try {
      const v = effectiveScenario(model, { base: version }).pricing.pricingPeriods?.value;
      return v === undefined ? "" : flagsText(flagsFrom(String(v)));
    } catch {
      return "";
    }
  }, [model, version]);
  const flags = draft.periods ?? (own ? flagsFrom(own) : null);

  // Traffic: the version's own growth, shown faintly in each box.
  const totals = useMemo(() => { try { return versionTrafficTotals(model, version); } catch { return null; } }, [model, version]);
  const growthYears = years.filter((fy) => totals && GROWTH_MEASURES.some((m) => totals[m]!.has(fy) && totals[m]!.get(fy - 1)?.isZero() === false));
  const ownGrowth = (m: Measure, fy: number) => {
    const a = totals?.[m]?.get(fy - 1);
    const b = totals?.[m]?.get(fy);
    return a && b && !a.isZero() ? pct(new DecimalBase(b.toString()).dividedBy(a.toString()).minus(1)) : "";
  };
  const setGrowth = (m: Measure, fy: number, v: string) => setDraft({ ...draft, growth: { ...draft.growth, [m]: { ...draft.growth[m], [fy]: v } } });
  const fillGrowth = (m: Measure, v: string) => setDraft({ ...draft, growth: { ...draft.growth, [m]: Object.fromEntries(growthYears.map((fy) => [fy, v])) } });

  // Capex changes on the version's own projects.
  const targets = useMemo(() => capexTargets(results["input:capex"], version), [results, version]);
  const options = [...targets.groups.map((g) => `Group: ${g}`), ...targets.projects.map((p) => `Project: ${p}`)];
  const [target, setTarget] = useState("");
  const chosen = options.includes(target) ? target : (options[0] ?? "");
  const [shift, setShift] = useState("0");
  const [scale, setScale] = useState("100");
  const [remove, setRemove] = useState(false);
  const [capexProblem, setCapexProblem] = useState<string | null>(null);
  const addCapex = () => {
    if (!chosen) return;
    const [kind, ...rest] = chosen.split(": ");
    const years = Math.trunc(Number(shift) || 0);
    const s = scale.trim() === "" ? "100" : scale.trim();
    if (!/^\d+(\.\d+)?$/.test(s)) return setCapexProblem(`Scale "${scale}" is not a percentage`);
    const factor = new DecimalBase(s).dividedBy(100).toString();
    const edit: CapexEdit = { column: kind === "Group" ? "Group" : "Project", name: rest.join(": "), ...(remove ? { remove: true } : { ...(years ? { shiftYears: years } : {}), ...(factor !== "1" ? { scale: factor } : {}) }) };
    setCapexProblem(null);
    setDraft({ ...draft, capex: [...draft.capex, edit] });
  };

  // Test projects: asset classes, their lives and the cost pools the model uses.
  const classes = model.datasets.asset_classes?.rows ?? [];
  const classNames = classes.map((r) => `${String(r["Class group"])} / ${String(r["Asset class"])}`);
  const lifeOf = (cls: string) => {
    const r = classes.find((x) => `${String(x["Class group"])} / ${String(x["Asset class"])}` === cls);
    return r && r["Life years"] !== null && r["Life years"] !== undefined && String(r["Life years"]) !== "" ? String(r["Life years"]) : "no";
  };
  const pools = useMemo(() => {
    const s = new Set<string>();
    for (const d of ["capex", "assets"]) for (const r of model.datasets[d]?.rows ?? []) if (r.Pool) s.add(String(r.Pool));
    for (const r of model.datasets.allocators?.rows ?? []) { if (r.From) s.add(String(r.From)); if (r.To) s.add(String(r.To)); }
    return [...s].sort();
  }, [model]);
  const poolFor = (cls: string) => {
    const [g, ...rest] = cls.split(" / ");
    const counts = new Map<string, number>();
    for (const r of model.datasets.capex?.rows ?? []) if (String(r["Class group"]) === g && String(r["Asset class"]) === rest.join(" / ") && r.Pool) counts.set(String(r.Pool), (counts.get(String(r.Pool)) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? pools[0] ?? "";
  };
  const unit = model.datasets.capex?.columns.find((c) => c.name === "Amount")?.unit ?? "";
  const money = /000$/.test(unit) ? "$000" : "$";
  const setTest = (i: number, t: TestRow) => setDraft({ ...draft, tests: draft.tests.map((x, j) => (j === i ? t : x)) });
  const addTest = () => { const cls = classNames.find((c) => c.startsWith("Buildings")) ?? classNames[0] ?? ""; setDraft({ ...draft, tests: [...draft.tests, { ...blankTestRow(cls, poolFor(cls)), name: `Test project ${draft.tests.length + 1}` }] }); };

  // The run: only when asked, so typing does not start the model each key press.
  const { changes, problems } = useMemo(() => draftChanges(draft, own), [draft, own]);
  const [applied, setApplied] = useState<{ version: string; key: string } | null>(null);
  const key = JSON.stringify(changes);
  const ran = applied && applied.version === version ? (JSON.parse(applied.key) as typeof changes) : null;
  const runs = useMemo(() => (ran ? sandboxRuns(version, ran) : null), [ran ? applied!.key : "", version]); // eslint-disable-line react-hooks/exhaustive-deps
  const asked = useMixRuns(runMixes, "sandbox", runs, SANDBOX_NODES);
  const { data, error } = useMemo(() => {
    try {
      return { data: asked.runs && ran ? sandboxData(version, ran, asked.runs.map((r) => r.results)) : null, error: null };
    } catch (e) {
      return { data: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [asked.runs, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const stale = !!ran && applied!.key !== key;
  const decorate = useMemo<Decorate>(() => (option) => {
    const series = ((option as { series?: { name?: string }[] }).series ?? []).map((s) => (s.name === SANDBOX ? { ...s, itemStyle: { color: SERIES.teal }, lineStyle: { color: SERIES.teal, width: 2 } } : { ...s, itemStyle: { color: OTHER_COLOUR }, lineStyle: { color: OTHER_COLOUR, width: 2, type: [8, 4] } }));
    return { ...option, series, yAxis: { ...((option as { yAxis?: object }).yAxis ?? {}), scale: true } } as typeof option;
  }, []);
  const nothing = !runs && !!ran;
  const hint = !runMixes
    ? "Background runs are not available here."
    : !ran ? "Change anything below, then press Run what-if."
    : nothing ? "The what-if changes nothing yet."
    : asked.busy ? `Running the model ${runs!.length === 3 ? "three times" : "twice"} in the background…`
    : stale ? "You have changed the boxes since this ran: press Run what-if again."
    : "";

  return (
    <div className="sandbox">
      {bar}
      <section className="panel">
        <h2>What-if sandbox</h2>
        <p className="hint">Try changes on {version || "the chosen version"} without typing up a new version. Nothing here is saved to the model or the save file; it is gone when you close the page or press Clear all.</p>
        <div className="row">
          <button className="primary" onClick={() => setApplied({ version, key })} disabled={!runMixes || problems.length > 0}>Run what-if</button>
          <button onClick={() => { setDraft({ periods: null, growth: { Passengers: {}, Movements: {}, MCTOW: {} }, capex: [], tests: [] }); setApplied(null); }}>Clear all</button>
        </div>
        {problems.map((p) => <div key={p} className="issue error">{p}</div>)}
      </section>

      <ViewCard
        title="Price per passenger: what-if"
        data={ran && runs ? (data?.lines ?? null) : null}
        error={ran && runs ? (error ?? asked.error) : null}
        type="line"
        unit={data ? `$ per passenger · ${version} dashed grey, the what-if in teal` : undefined}
        decorate={decorate}
        fold={false}
        extra={data && (
          <div className="table-wrap">
            <table className="numbers">
              <thead><tr><th>$ per passenger</th>{data.years.map((y) => <th key={y}>{y}</th>)}</tr></thead>
              <tbody>{data.rows.map((r) => <tr key={r.name}><td>{r.name}</td>{r.values.map((v, i) => <td key={i} className="num">{signed(v)}</td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
        note={data && !stale ? `The what-if re-prices ${version} with only the changes below. "Test projects add" is what the test projects alone add to the price per passenger. Capex paid for by landing charges moves landing prices, not the price per passenger.` : hint}
      />

      <Section title="Pricing periods" hint={own ? `Drag a flag to move the start of a period, click + on a year to start a new period there, click a flag to take it away. ${version}'s own: ${own}.` : "This model has no pricing periods set."}>
        {flags && <PeriodStrip flags={flags} years={years} onChange={(f) => setDraft({ ...draft, periods: f })} />}
        {draft.periods && <button className="link" onClick={() => setDraft({ ...draft, periods: null })}>Back to {version}'s own periods</button>}
      </Section>

      <Section title="Traffic growth" hint={`Type a growth % on the year before for any year; blank years keep ${version}'s own growth (shown in grey), from the new level. "All years" fills the row.`}>
        <div className="table-wrap">
          <table className="numbers sandbox-grid">
            <thead><tr><th>Growth %</th><th>All years</th>{growthYears.map((fy) => <th key={fy}>FY{fy}</th>)}</tr></thead>
            <tbody>
              {GROWTH_MEASURES.map((m) => (
                <tr key={m}>
                  <td>{m}</td>
                  <td><input aria-label={`${m} growth, all years`} inputMode="decimal" size={5} onBlur={(e) => { if (e.target.value.trim()) { fillGrowth(m, e.target.value.trim()); e.target.value = ""; } }} /></td>
                  {growthYears.map((fy) => (
                    <td key={fy}><input aria-label={`${m} growth in FY${fy}`} inputMode="decimal" size={5} placeholder={ownGrowth(m, fy)} value={draft.growth[m][fy] ?? ""} onChange={(e) => setGrowth(m, fy, e.target.value)} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Capex changes" hint={`Move, scale or remove ${version}'s own groups and projects.`}>
        <div className="controls">
          <Pick label="Group or project" value={chosen} options={options} onChange={setTarget} />
          <label>Move years <input type="number" step={1} value={shift} disabled={remove} onChange={(e) => setShift(e.target.value)} style={{ width: "4em" }} /></label>
          <label>Scale % <input type="number" min={0} value={scale} disabled={remove} onChange={(e) => setScale(e.target.value)} style={{ width: "5em" }} /></label>
          <label><input type="checkbox" checked={remove} onChange={(e) => setRemove(e.target.checked)} /> Remove</label>
          <button onClick={addCapex} disabled={!chosen}>Add</button>
        </div>
        {capexProblem && <p className="hint">{capexProblem}</p>}
        {draft.capex.length > 0 && (
          <ul className="what-if-edits" aria-label="Capex changes">
            {draft.capex.map((e, i) => <li key={i}>{e.column} {capexEditLabel(e)} <button className="link" aria-label={`Undo ${capexEditLabel(e)}`} onClick={() => setDraft({ ...draft, capex: draft.capex.filter((_, j) => j !== i) })}>✕</button></li>)}
          </ul>
        )}
      </Section>

      <Section title="Test projects" hint={`What would a new project cost passengers? Enter its spend by year (${money}), pick an asset class, change its life if you like, and pick the cost pool that decides how it is allocated to charges. It is commissioned at the end of the year you choose, else its last spend year.`}>
        {draft.tests.length > 0 && (
          <div className="table-wrap">
            <table className="numbers sandbox-grid">
              <thead><tr><th>Project</th><th>Asset class</th><th>Life (years)</th><th>Cost pool</th>{years.map((fy) => <th key={fy}>FY{fy}</th>)}<th>Commissioned</th><th /></tr></thead>
              <tbody>
                {draft.tests.map((t, i) => (
                  <tr key={i}>
                    <td><input aria-label="Project name" value={t.name} size={16} onChange={(e) => setTest(i, { ...t, name: e.target.value })} /></td>
                    <td><select aria-label="Asset class" value={t.cls} onChange={(e) => setTest(i, { ...t, cls: e.target.value, pool: t.pool || poolFor(e.target.value) })}>{classNames.map((c) => <option key={c}>{c}</option>)}</select></td>
                    <td><input aria-label="Life in years" inputMode="numeric" size={4} placeholder={lifeOf(t.cls)} value={t.life} onChange={(e) => setTest(i, { ...t, life: e.target.value })} /></td>
                    <td><select aria-label="Cost pool" value={t.pool} onChange={(e) => setTest(i, { ...t, pool: e.target.value })}>{pools.map((p) => <option key={p}>{p}</option>)}</select></td>
                    {years.map((fy) => <td key={fy}><input aria-label={`Spend in FY${fy}`} inputMode="decimal" size={6} value={t.spend[fy] ?? ""} onChange={(e) => setTest(i, { ...t, spend: { ...t.spend, [fy]: e.target.value } })} /></td>)}
                    <td><select aria-label="Commissioned" value={t.commissioned} onChange={(e) => setTest(i, { ...t, commissioned: e.target.value })}><option value="">Last spend year</option>{years.map((fy) => <option key={fy} value={String(fy)}>FY{fy}</option>)}</select></td>
                    <td><button className="link" aria-label={`Remove ${t.name}`} onClick={() => setDraft({ ...draft, tests: draft.tests.filter((_, j) => j !== i) })}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <button onClick={addTest} disabled={!classNames.length}>Add a test project</button>
      </Section>
    </div>
  );
}
