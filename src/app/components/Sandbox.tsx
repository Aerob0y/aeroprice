/**
 * What-if tab (UI-SANDBOX-001 to 004): questions about the chosen version, each a set of changes (another traffic,
 * opex, capex or parameters version; traffic, opex or capex up or down by a %; WACC or CPI by percentage points;
 * pricing periods moved; growth by year; capex groups and projects moved, scaled or removed; test projects), run side
 * by side in the background and compared with the version by pricing period: revenue per passenger, aero revenue,
 * passengers and assets commissioned, each charge's price at the start of each period, and the assets commissioned by
 * class group. Nothing is saved.
 */
import DecimalBase from "decimal.js";
import { useMemo, useState, type ReactNode } from "react";
import { capexEditLabel, GROWTH_MEASURES, type CapexEdit } from "../../contracts/run.js";
import type { ModelState } from "../../contracts/state.js";
import type { Table } from "../../contracts/table.js";
import { versionTrafficTotals } from "../../calc/sandbox.js";
import { effectiveScenario } from "../../calc/versions.js";
import { capexTargets } from "../../graphing/capexWhatIf.js";
import { change, chargePrices, chargeYearGrid, commissionedTable, cumulativeSteps, impactData, periodSummary, WHAT_IF_NODES, whatIfLines, whatIfRuns, type AskedQuestion, type PeriodFigures } from "../../graphing/whatIf.js";
import type { VersionPick } from "../../graphing/views.js";
import { OTHER_COLOUR, SERIES_COLOURS } from "./Chart.js";
import { BRICK, SERIES } from "../theme.js";
import type { RunMixes } from "../useEngine.js";
import { flagsFrom, flagsText, moveFlag, periodOf, setEnd, toggleFlag, type PeriodFlags } from "../periodFlags.js";
import { blankTestRow, type Measure, type SandboxDraft, type TestRow } from "../sandboxDraft.js";
import { askedQuestions, blankQuestion, cumulativeQuestions, isWaccKind, NAMED_KINDS, type NamedInput, type NamedKind, describeQuestion, everyVersion, inputVersions, newQuestions, ownInputVersion, PRESETS, SCALE_INPUTS, sensitivityQuestions, SWAP_INPUTS, type Question, type SwapInput, type WhatIfDraft } from "../whatIf.js";
import { Pick, signedDollars as signedDollarsN, signedMillions, millions, dollars as dollarsN, useMixRuns, ViewCard, waterfallDecorate } from "./Views.js";
import type { Decorate } from "./Views.js";

type Results = Readonly<Record<string, Table>>;

const pct = (d: DecimalBase) => `${d.times(100).toDecimalPlaces(1).toString()}%`;

const PERIOD_COLOURS = [SERIES.teal, SERIES.navy, SERIES.ochre];

function Section({ title, children, hint }: { title: string; children: ReactNode; hint?: string }) {
  return (
    <section className="sandbox-section">
      <h3>{title}</h3>
      {hint && <p className="hint">{hint}</p>}
      {children}
    </section>
  );
}

/** UI-SANDBOX-002: the pricing periods as flags on a strip of years; drag a flag, click a year, or use arrow keys. */
export function PeriodStrip({ flags, years, onChange }: { flags: PeriodFlags; years: number[]; onChange: (f: PeriodFlags) => void }) {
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


/** The finer changes of one question (UI-SANDBOX-001, 002): pricing periods, growth by year, capex edits, test projects. */
function MoreChanges({ model, version, results, years, own, draft, setDraft }: {
  model: ModelState;
  version: string;
  results: Results;
  years: number[];
  own: string;
  draft: SandboxDraft;
  setDraft: (d: SandboxDraft) => void;
}) {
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

  return (
    <div className="what-if-more">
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

/** Money in the prices' or capex's unit as "$12.3m" (from $000) or "$12,300". */
function money(v: string | null | undefined, unit: string): string {
  if (v === null || v === undefined) return "–";
  const n = Number(v) * (/000$/.test(unit) ? 1000 : 1);
  const a = Math.abs(n);
  const text = a >= 1e9 ? `$${(a / 1e9).toFixed(2)}bn` : a >= 1e6 ? `$${(a / 1e6).toFixed(1)}m` : a >= 1e3 ? `$${(a / 1e3).toFixed(0)}k` : `$${a.toFixed(0)}`;
  return n < 0 ? `-${text}` : text;
}
const dollars = (v: string | null | undefined) => (v === null || v === undefined ? "–" : `$${Number(v).toFixed(2)}`);
const count = (v: string | null | undefined) => {
  if (v === null || v === undefined) return "–";
  const n = Number(v);
  return n >= 1e6 ? `${(n / 1e6).toFixed(2)}m` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : n.toFixed(0);
};
const change1 = (f: string | null) => {
  if (f === null) return "";
  const n = Number(f) * 100;
  if (Math.abs(n) < 0.05) return "0.0%";
  return `${n > 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}%`;
};

/** The measures the period summary can show. */
const MEASURES = [
  { key: "perPassenger", label: "Aero revenue per passenger" },
  { key: "revenue", label: "Aero revenue" },
  { key: "passengers", label: "Passengers" },
  { key: "commissioned", label: "Assets commissioned" },
] as const;
type MeasureKey = (typeof MEASURES)[number]["key"];

/** One question as a card of boxes (UI-SANDBOX-003). */
/** Named inputs set by value (UI-SANDBOX-009): a WACC build-up input, a class or project life, a commissioning year. */
function NamedInputs({ q, targets, onChange }: { q: Question; targets: { classes: string[]; projects: string[] }; onChange: (q: Question) => void }) {
  const list = q.named ?? [];
  const set = (i: number, n: NamedInput) => onChange({ ...q, named: list.map((x, j) => (j === i ? n : x)) });
  return (
    <div className="what-if-named">
      {list.map((n, i) => {
        const k = NAMED_KINDS.find((x) => x.kind === n.kind)!;
        const options = n.kind === "classLife" ? targets.classes : n.kind === "projectLife" || n.kind === "commissioning" ? targets.projects : [];
        return (
          <div className="row" key={i}>
            <select aria-label="Named input" value={n.kind} onChange={(e) => set(i, { kind: e.target.value as NamedKind, target: "", value: "" })}>
              {NAMED_KINDS.map((x) => <option key={x.kind} value={x.kind}>{x.name}</option>)}
            </select>
            {!isWaccKind(n.kind) && (
              <select aria-label={n.kind === "classLife" ? "Asset class" : "Project"} value={n.target} onChange={(e) => set(i, { ...n, target: e.target.value })}>
                <option value="">{n.kind === "classLife" ? "Pick an asset class" : "Pick a project"}</option>
                {options.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            )}
            <input aria-label={`${k.name} value`} inputMode="decimal" size={7} placeholder={k.kind === "assetBeta" ? "0.60" : k.unit === "%" ? "%" : k.unit === "FY" ? "2031" : "years"} value={n.value} onChange={(e) => set(i, { ...n, value: e.target.value })} />
            <span className="hint">{k.unit === "FY" ? "financial year" : k.unit}</span>
            <button className="link" aria-label={`Remove ${k.name}`} onClick={() => onChange({ ...q, named: list.filter((_, j) => j !== i) })}>✕</button>
          </div>
        );
      })}
      <button className="link" onClick={() => onChange({ ...q, named: [...list, { kind: "assetBeta", target: "", value: "" }] })}>+ Set a named input (asset beta, leverage, risk-free rate, a class or project life, a commissioning year)</button>
    </div>
  );
}

function QuestionCard({ q, index, version, own, choices, onChange, onRemove, onCopy, onKeep, more, targets }: {
  targets: { classes: string[]; projects: string[] };
  q: Question;
  index: number;
  version: string;
  own: Partial<Record<SwapInput, string | null>>;
  choices: Partial<Record<SwapInput, string[]>>;
  onChange: (q: Question) => void;
  onRemove: () => void;
  onCopy: () => void;
  /** Keep the question as an option (UI-SANDBOX-007); absent while it cannot be run. */
  onKeep?: (() => void) | undefined;
  more: ReactNode;
}) {
  const words = describeQuestion(q, own);
  const moreUsed = describeQuestion({ ...q, from: {}, scale: {}, wacc: "", cpi: "", named: [] });
  return (
    <section className="panel what-if-question" style={{ borderLeftColor: SERIES_COLOURS[(index + 1) % SERIES_COLOURS.length] }}>
      <div className="what-if-q-head">
        <input aria-label="Question name" className="what-if-q-name" value={q.name} placeholder={words || `Question ${index + 1}: change something below`} onChange={(e) => onChange({ ...q, name: e.target.value })} />
        {onKeep && <button className="link" onClick={onKeep} title="Keep this question as an option: it joins the Options table and every chart, and is saved with the model">Keep as option</button>}
        <button className="link" onClick={onCopy} title="Copy this question">Copy</button>
        <button className="link" onClick={onRemove} aria-label={`Remove ${q.name || words || `question ${index + 1}`}`}>✕</button>
      </div>
      <div className="what-if-levers">
        {SWAP_INPUTS.filter((s) => (choices[s.dataset]?.length ?? 0) > 1).map((s) => (
          <label key={s.dataset}>
            {s.name} version
            <select value={q.from[s.dataset] ?? ""} onChange={(e) => onChange({ ...q, from: { ...q.from, [s.dataset]: e.target.value } })}>
              <option value="">{own[s.dataset] ? `${own[s.dataset]} (${version}'s own)` : `${version}'s own`}</option>
              {choices[s.dataset]!.filter((v) => v !== own[s.dataset]).map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </label>
        ))}
        {SCALE_INPUTS.map((s) => (
          <label key={s}>
            {s === "traffic" ? "Traffic" : s === "opex" ? "Opex" : "Capex"} ± %
            <input inputMode="decimal" size={6} placeholder="0" value={q.scale[s] ?? ""} onChange={(e) => onChange({ ...q, scale: { ...q.scale, [s]: e.target.value } })} />
          </label>
        ))}
        <label>WACC ± points<input inputMode="decimal" size={6} placeholder="0" value={q.wacc} onChange={(e) => onChange({ ...q, wacc: e.target.value })} /></label>
        <label>CPI ± points<input inputMode="decimal" size={6} placeholder="0" value={q.cpi} onChange={(e) => onChange({ ...q, cpi: e.target.value })} /></label>
      </div>
      <NamedInputs q={q} targets={targets} onChange={onChange} />
      <details className="what-if-details">
        <summary>Pricing periods, growth by year, capex projects and test projects{moreUsed ? `: ${moreUsed}` : ""}</summary>
        {more}
      </details>
    </section>
  );
}

export function WhatIf({ model, raw, pick, bar, results, runMixes, draft, setDraft, onKeep, kept, onDropKept }: {
  model: ModelState;
  raw: ModelState;
  pick: VersionPick;
  bar: ReactNode;
  results: Results;
  runMixes?: RunMixes | undefined;
  draft: WhatIfDraft;
  setDraft: (d: WhatIfDraft) => void;
  /** Keep a question as an option, and the options kept so far (UI-SANDBOX-007). */
  onKeep?: ((q: AskedQuestion) => void) | undefined;
  kept?: readonly { name: string; base: string }[] | undefined;
  onDropKept?: ((name: string) => void) | undefined;
}) {
  const version = pick.version;
  const first = Number(model.settings.firstFY ?? 0);
  const last = Number(model.settings.lastFY ?? 0);
  const yem = Number(model.settings.yearEndMonth ?? 6);
  const years = useMemo(() => (first && last >= first ? Array.from({ length: last - first + 1 }, (_, i) => first + i) : []), [first, last]);
  const ownPeriods = useMemo(() => {
    try {
      const v = effectiveScenario(model, { base: version }).pricing.pricingPeriods?.value;
      return v === undefined ? "" : flagsText(flagsFrom(String(v)));
    } catch {
      return "";
    }
  }, [model, version]);
  const own = useMemo(() => Object.fromEntries(SWAP_INPUTS.map((s) => [s.dataset, ownInputVersion(raw, version, s.dataset)])) as Partial<Record<SwapInput, string | null>>, [raw, version]);
  // What a named input can pick (UI-SANDBOX-009): the asset classes (group / class) and the version's capex projects.
  const targets = useMemo(() => ({
    classes: [...new Set((model.datasets.asset_classes?.rows ?? []).filter((r) => !/ \((test, )?\d+ years\)$/.test(String(r["Asset class"]))).map((r) => `${String(r["Class group"])} / ${String(r["Asset class"])}`))],
    projects: [...new Set((model.datasets.capex?.rows ?? []).filter((r) => String(r.Version) === version && r.Project).map((r) => String(r.Project)))].sort(),
  }), [model, version]);
  const choices = useMemo(() => Object.fromEntries(SWAP_INPUTS.map((s) => [s.dataset, inputVersions(raw, s.dataset)])) as Partial<Record<SwapInput, string[]>>, [raw]);

  const add = (qs: Question[]) => {
    const fresh = newQuestions(draft, qs).map((q, i) => ({ ...q, id: draft.nextId + i }));
    if (fresh.length) setDraft({ ...draft, questions: [...draft.questions, ...fresh], nextId: draft.nextId + fresh.length });
  };
  const setQ = (i: number, q: Question) => setDraft({ ...draft, questions: draft.questions.map((x, j) => (j === i ? q : x)) });

  // The runs: only when asked, so typing does not start the model each key press.
  const { asked: alone, problems } = useMemo(() => askedQuestions(raw, version, ownPeriods, draft), [raw, version, ownPeriods, draft]);
  // Questions that build on each other (UI-SANDBOX-008) run with every earlier question's changes too.
  const cumulative = !!draft.cumulative;
  const asked = useMemo(() => (cumulative ? cumulativeQuestions(alone) : alone), [alone, cumulative]);
  const key = JSON.stringify({ asked, cumulative });
  const [applied, setApplied] = useState<{ version: string; key: string } | null>(null);
  const ranKey = applied && applied.version === version ? (JSON.parse(applied.key) as { asked: typeof asked; cumulative: boolean }) : null;
  const ran = ranKey?.asked ?? null;
  const ranCumulative = !!ranKey?.cumulative;
  const runs = useMemo(() => (ran ? whatIfRuns(version, ran) : null), [ran ? applied!.key : "", version]); // eslint-disable-line react-hooks/exhaustive-deps
  const got = useMixRuns(runMixes, "whatif", runs, WHAT_IF_NODES);
  const labels = useMemo(() => (runs ? runs.map((r) => String(r.label)) : []), [runs]);
  const out = useMemo(() => {
    try {
      if (!got.runs) return { data: null, error: null };
      const res = got.runs.map((r) => r.results);
      return { data: { lines: whatIfLines(labels, res), summary: periodSummary(labels, res, yem), charges: chargePrices(labels, res), grid: chargeYearGrid(labels, res, ranCumulative), res }, error: null };
    } catch (e) {
      return { data: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [got.runs, labels, yem, ranCumulative]);
  const [gridCharge, setGridCharge] = useState("");
  const stale = !!ran && applied!.key !== key;
  const colourOf = (name: string) => (name === version ? OTHER_COLOUR : SERIES_COLOURS[labels.indexOf(name) % SERIES_COLOURS.length]!);
  const decorate = useMemo<Decorate>(() => (option) => {
    const series = ((option as { series?: { name?: string }[] }).series ?? []).map((s) => {
      const c = s.name === version ? OTHER_COLOUR : SERIES_COLOURS[labels.indexOf(String(s.name)) % SERIES_COLOURS.length]!;
      return { ...s, itemStyle: { color: c }, lineStyle: { color: c, width: 2, ...(s.name === version ? { type: [8, 4] } : {}) } };
    });
    return { ...option, series, yAxis: { ...((option as { yAxis?: object }).yAxis ?? {}), scale: true } } as typeof option;
  }, [labels, version]);
  const [measure, setMeasure] = useState<MeasureKey>("perPassenger");
  const [period, setPeriod] = useState("");
  // Horizontal bars, largest move at the top, rises and falls in their own colours (UI-SANDBOX-005).
  const tornado = useMemo<Decorate>(() => (option) => {
    const o = option as { xAxis?: object; yAxis?: object; series?: { data?: unknown[] }[] };
    const colour = (v: unknown) => {
      const n = Number(typeof v === "object" && v !== null && "value" in v ? (v as { value: unknown }).value : v);
      return n > 0 ? BRICK : SERIES.teal;
    };
    const series = (o.series ?? []).map((sr) => ({ ...sr, data: (sr.data ?? []).map((v) => ({ value: typeof v === "object" && v !== null && "value" in v ? (v as { value: unknown }).value : v, itemStyle: { color: colour(v) } })), label: { show: true, position: "right", formatter: (p: { value: number }) => `${p.value > 0 ? "+" : ""}${Math.abs(p.value) >= 100 ? p.value.toFixed(0) : p.value.toFixed(2)}` } }));
    return { ...option, xAxis: { ...(o.yAxis ?? {}), type: "value" }, yAxis: { ...(o.xAxis ?? {}), type: "category", inverse: true }, series, legend: { show: false } } as typeof option;
  }, []);
  const [builtFor, setBuiltFor] = useState("");
  const revenueUnit = results.prices?.columns.find((c) => c.name === "Revenue")?.unit ?? "$000";
  const capexUnit = model.datasets.capex?.columns.find((c) => c.name === "Amount")?.unit ?? "$000";
  const show = (f: PeriodFigures | null, k: MeasureKey) => {
    if (!f) return "–";
    if (k === "perPassenger") return dollars(f.perPassenger);
    if (k === "passengers") return count(f.passengers);
    return money(f[k], k === "revenue" ? revenueUnit : capexUnit);
  };
  const hint = !runMixes
    ? "Background runs are not available here."
    : !draft.questions.length ? "Add a question: pick a ready-made one or start a blank one, then press Run."
    : !ran ? "Press Run to price every question."
    : got.busy ? `Running the model ${runs!.length} times in the background…`
    : stale ? "You have changed the questions since they ran: press Run again."
    : "";
  const data = ran && runs ? out.data : null;
  // Opens on the first period where a question moves the measure (a set period with locked prices moves nothing).
  const moving = data ? data.summary.periods.find((_, i) => data.summary.rows.some((r) => (r.cells[i]?.[measure] ?? null) !== (data.summary.rows[0]!.cells[i]?.[measure] ?? null))) : undefined;
  const impactPeriod = data ? (data.summary.periods.includes(period) ? period : moving ?? data.summary.periods[0] ?? "") : "";
  const builtRun = labels.includes(builtFor) ? builtFor : version;
  const built = data ? commissionedTable(data.res[labels.indexOf(builtRun)], yem) : null;

  return (
    <div className="sandbox what-if">
      {bar}
      <section className="panel">
        <h2>What-if</h2>
        <p className="hint">Ask questions of {version || "the chosen version"}: each question is a set of changes, priced beside {version} and compared by pricing period. Nothing here is saved to the model or the save file; it goes when you close the page or press Clear all.</p>
        <div className="what-if-presets" role="group" aria-label="Add a question">
          <button onClick={() => setDraft({ ...draft, questions: [...draft.questions, blankQuestion(draft.nextId)], nextId: draft.nextId + 1 })}>+ Blank question</button>
          <button onClick={() => add(sensitivityQuestions(draft, draft.nextId))} title="WACC and CPI ±1 point, traffic ±10%, capex ±20%, opex ±10%, each its own question">+ Sensitivities</button>
          {PRESETS.map((p) => <button key={p.label} onClick={() => add([p.make(draft.nextId)])}>+ {p.label}</button>)}
          {SWAP_INPUTS.filter((s) => (choices[s.dataset]?.length ?? 0) > 1).map((s) => (
            <button key={s.dataset} onClick={() => add(everyVersion(raw, version, s.dataset, draft.nextId))}>+ Every other {s.name.toLowerCase()} version</button>
          ))}
        </div>
        <div className="row">
          <button className="primary" onClick={() => setApplied({ version, key })} disabled={!runMixes || problems.length > 0 || !asked.length}>Run {asked.length > 1 ? `${asked.length} questions` : "what-if"}</button>
          <button onClick={() => { setDraft({ ...draft, questions: [], nextId: draft.nextId, cumulative }); setApplied(null); }} disabled={!draft.questions.length}>Clear all</button>
          <label title="Question 2 starts from question 1's changes, question 3 from both, and so on; the steps then add up to the last question">
            <input type="checkbox" checked={cumulative} onChange={(e) => setDraft({ ...draft, cumulative: e.target.checked })} /> Each question builds on the one before
          </label>
          {hint && <span className="hint">{hint}</span>}
        </div>
        {problems.map((p) => <div key={p} className="issue error">{p}</div>)}
      </section>

      {kept && kept.length > 0 && (
        <section className="panel what-if-kept">
          <h3>Kept as options</h3>
          <ul>
            {kept.map((k) => (
              <li key={k.name}>{k.name} <span className="hint">from {k.base}</span>{onDropKept && <> <button className="link" onClick={() => onDropKept(k.name)} aria-label={`Remove the kept option ${k.name}`}>Remove</button></>}</li>
            ))}
          </ul>
        </section>
      )}
      <div className="what-if-questions">
        {draft.questions.map((q, i) => (
          <QuestionCard
            key={q.id}
            q={q}
            index={i}
            version={version}
            own={own}
            choices={choices}
            onChange={(n) => setQ(i, n)}
            onRemove={() => setDraft({ ...draft, questions: draft.questions.filter((_, j) => j !== i) })}
            onCopy={() => setDraft({ ...draft, questions: [...draft.questions, { ...q, id: draft.nextId, name: q.name ? `${q.name} (copy)` : "" }], nextId: draft.nextId + 1 })}
            onKeep={onKeep && asked.some((a) => a.id === q.id) ? () => onKeep(asked.find((a) => a.id === q.id)!) : undefined}
            targets={targets}
            more={<MoreChanges model={model} version={version} results={results} years={years} own={ownPeriods} draft={q.more} setDraft={(m) => setQ(i, { ...q, more: m })} />}
          />
        ))}
      </div>

      {(ran || out.error || got.error) && (
        <>
          <section className="panel view">
            <div className="controls">
              <Pick label="Show" value={MEASURES.find((m) => m.key === measure)!.label} options={MEASURES.map((m) => m.label)} onChange={(v) => setMeasure(MEASURES.find((m) => m.label === v)!.key)} />
            </div>
            <h3>By pricing period</h3>
            {(out.error || got.error) && <div className="issue error">{out.error ?? got.error}</div>}
            {data ? (
              <div className="table-wrap">
                <table className="numbers what-if-periods">
                  <thead><tr><th>{MEASURES.find((m) => m.key === measure)!.label}</th>{data.summary.periods.map((p) => <th key={p}>{p}</th>)}</tr></thead>
                  <tbody>
                    {data.summary.rows.map((r, ri) => (
                      <tr key={r.name}>
                        <td><span className="swatch" style={{ background: colourOf(r.name) }} /> {r.name}</td>
                        {r.cells.map((c, ci) => {
                          const base = data.summary.rows[0]!.cells[ci];
                          const prev = r.cells.slice(0, ci).reverse().find((x) => x);
                          const vsBase = ri > 0 ? change(base?.[measure] ?? null, c?.[measure] ?? null) : null;
                          const vsPrev = change(prev?.[measure] ?? null, c?.[measure] ?? null);
                          return (
                            <td key={ci} className="num" title={c ? c.years : undefined}>
                              <strong>{show(c, measure)}</strong>
                              {c && <div className="what-if-change">{vsBase !== null && <span>{change1(vsBase)} on {version}</span>}{vsPrev !== null && <span>{change1(vsPrev)} on the period before</span>}<span>{c.years}</span></div>}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="hint">{hint || "No results yet."}</p>}
            <p className="hint">Aero revenue is every charge's revenue; per passenger it is that revenue over the passengers, so landing charges count too. Assets commissioned is capex by the year it is commissioned (its spend date where none is given). Each period covers its own years in each question.</p>
          </section>

          {data && impactPeriod && (
            <ViewCard
              title={`What moves ${MEASURES.find((m) => m.key === measure)!.label.toLowerCase()} most: ${impactPeriod}`}
              controls={<Pick label="Period" value={impactPeriod} options={data.summary.periods} onChange={setPeriod} />}
              data={impactData(data.summary, impactPeriod, measure, measure === "perPassenger" ? "$ per passenger" : measure === "passengers" ? "passengers" : measure === "revenue" ? revenueUnit : capexUnit)}
              type="bar"
              unit={`change on ${version}, ${measure === "perPassenger" ? "$ per passenger" : measure === "passengers" ? "passengers" : measure === "revenue" ? revenueUnit : capexUnit} · rises red, falls teal`}
              decorate={tornado}
              fold={false}
              height={Math.max(220, 60 + 34 * (labels.length - 1))}
            />
          )}

          {data && ranCumulative && impactPeriod && (() => {
            const unit = measure === "perPassenger" ? "$ per passenger" : measure === "passengers" ? "passengers" : measure === "revenue" ? revenueUnit : capexUnit;
            const steps = cumulativeSteps(data.summary, impactPeriod, measure, unit);
            const money = measure === "revenue" || measure === "commissioned";
            const fmt = measure === "perPassenger" ? dollarsN : money ? millions : (v: number) => v.toLocaleString("en-NZ", { maximumFractionDigits: 0 });
            const sfmt = measure === "perPassenger" ? signedDollarsN : money ? signedMillions : (v: number) => `${v > 0 ? "+" : ""}${v.toLocaleString("en-NZ", { maximumFractionDigits: 0 })}`;
            return (
              <ViewCard
                title={`Each question's step, building on the one before: ${MEASURES.find((m) => m.key === measure)!.label.toLowerCase()}, ${impactPeriod}`}
                controls={<Pick label="Period" value={impactPeriod} options={data.summary.periods} onChange={setPeriod} />}
                data={steps}
                type="stacked"
                x="Step"
                unit={`${unit} · from ${version} through each question in order to the last`}
                decorate={waterfallDecorate(fmt, sfmt)}
                fold={false}
                note="Each step is the question's figure less the question before it, so they add exactly to the last question's figure. The steps depend on the order the questions are in."
              />
            );
          })()}

          {data && (
            <section className="panel view">
              <div className="controls"><Pick label="Charge" value={gridCharge} none="Every charge" options={[...new Set(data.grid.lines.map((l) => l.charge))]} onChange={setGridCharge} /></div>
              <h3>Each charge by year{ranCumulative ? ", each question building on the one before" : ""}</h3>
              <div className="table-wrap">
                <table className="numbers what-if-grid">
                  <thead><tr><th>Charge</th><th>Question</th>{data.grid.years.map((y) => <th key={y}>{y}</th>)}</tr></thead>
                  <tbody>
                    {data.grid.lines.filter((l) => !gridCharge || l.charge === gridCharge).map((l, i) => (
                      <tr key={`${l.charge}|${l.name}|${l.kind}`} className={l.kind === "difference" ? "difference" : l.name === version && i > 0 ? "group-start" : undefined}>
                        <td>{l.name === version && l.kind === "price" ? <><strong>{l.charge}</strong><div className="hint">per {l.basis.toLowerCase() || "unit"}</div></> : ""}</td>
                        <td>{l.kind === "price" ? <><span className="swatch" style={{ background: colourOf(l.name) }} /> {l.name}</> : ranCumulative ? "step" : `less ${version}`}</td>
                        {l.values.map((v, j) => <td key={j} className="num">{v === null ? "–" : l.kind === "difference" ? (Number(v) === 0 ? "–" : signedDollarsN(Number(v))) : `$${Number(v).toFixed(2)}`}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="hint">{ranCumulative ? "Under each question, its step: its price less the question before it (the first less the version)." : `Under each question, its price less ${version}'s.`}</p>
            </section>
          )}

          <ViewCard
            title="Average price per passenger"
            data={data?.lines ?? null}
            type="line"
            unit={data ? `$ per passenger (passenger charges) · ${version} dashed grey` : undefined}
            decorate={decorate}
            fold={false}
          />

          {data && (
            <section className="panel view">
              <h3>Prices per charge at the start of each period</h3>
              <div className="table-wrap">
                <table className="numbers">
                  <thead><tr><th>Charge</th><th>Question</th>{data.charges.periods.map((p) => <th key={p}>{p}</th>)}</tr></thead>
                  <tbody>
                    {data.charges.rows.map((r, i) => {
                      const base = data.charges.rows.find((x) => x.charge === r.charge && x.name === version);
                      return (
                        <tr key={`${r.charge}|${r.name}`} className={r.name === version && i > 0 ? "group-start" : undefined}>
                          <td>{r.name === version ? <><strong>{r.charge}</strong><div className="hint">per {r.basis.toLowerCase() || "unit"}</div></> : ""}</td>
                          <td><span className="swatch" style={{ background: colourOf(r.name) }} /> {r.name}</td>
                          {r.values.map((v, j) => {
                            const d = r.name === version ? null : change(base?.values[j] ?? null, v);
                            return <td key={j} className="num">{v === null ? "–" : `$${Number(v).toFixed(2)}`}{d !== null && <div className="what-if-change"><span>{change1(d)}</span></div>}</td>;
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {data && built && (
            <section className="panel view">
              <div className="controls"><Pick label="For" value={builtRun} options={labels} onChange={setBuiltFor} /></div>
              <h3>Assets commissioned by pricing period</h3>
              <div className="table-wrap">
                <table className="numbers">
                  <thead><tr><th>Class group</th>{built.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                  <tbody>{built.rows.map((r) => <tr key={r.name} className={r.name === "Total" ? "total" : undefined}><td>{r.name}</td>{r.values.map((v, j) => <td key={j} className="num">{money(v, capexUnit)}</td>)}</tr>)}</tbody>
                </table>
              </div>
              <p className="hint">Capex in {builtRun} by the financial year it is commissioned, so a question that moves, scales or swaps capex shows its own.</p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
