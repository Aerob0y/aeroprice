/**
 * Pricings in the app: the "Made of" list under the version picker (UI-PRICING-002) and the Versions page
 * (UI-PRICING-003, UI-PRICING-004).
 */
import { useEffect, useState } from "react";
import { datasetOfColumn, inputVersionOf, PRICING_META, type Pricing } from "../../calc/pricings.js";
import { versionChain } from "../../calc/versions.js";
import type { ModelState } from "../../contracts/state.js";
import { madeOf, PATH_CHOICES, type MadeOfLine } from "../pricings.js";
import type { ReproduceResult } from "../reproduce.js";
import { planSummary } from "../periodPlans.js";
import { Glossed } from "./Glossary.js";

const nice = (dataset: string) => dataset.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/**
 * What the chosen pricing is made of (UI-PRICING-002): a drop-down per input, a name box and "Make base case" for an
 * option, and a link to the Versions page. Read-only readers see the versions as text.
 */
export function MadeOf(props: {
  pricing: Pricing;
  lines: MadeOfLine[];
  editable: boolean;
  onSwap: (column: string, version: string) => void;
  onRename: (name: string) => string | null;
  onMakeBase: () => void;
  openVersions: () => void;
  /** The pricings file columns whose pick differs from the compared-with pricing's, marked "differs" (UI-LAB-009). */
  differs?: ReadonlySet<string>;
}) {
  const { pricing, lines } = props;
  const [name, setName] = useState(pricing.name);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setName(pricing.name); setError(null); }, [pricing.name]);
  const status = pricing.status === "Set" ? `Set${pricing.setOn ? ` ${pricing.setOn}` : ""}` : pricing.status;
  return (
    <div className="made-of" aria-label={`${pricing.name} is made of`}>
      <div className="made-of-head">
        <span className={`badge status-${pricing.status === "Base case" ? "base" : pricing.status === "Set" ? "set" : "option"}`}>{status}</span>
        <span className="hint">Made of</span>
      </div>
      <ul>
        {lines.map((l) => (
          <li key={l.column}>
            <span className="made-of-input">{l.dataset ? nice(l.dataset) : "Other inputs"}{props.differs?.has(l.column) && <span className="made-of-differs" title="Not the same as the pricing compared with">differs</span>}</span>
            {props.editable
              ? <select aria-label={`${l.column} version`} value={l.version} onChange={(e) => props.onSwap(l.column, e.target.value)}>
                  {!l.version && <option value="">(none)</option>}
                  {l.choices.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              : <span>{l.version || "(none)"}</span>}
          </li>
        ))}
      </ul>
      {props.editable && pricing.status !== "Option" && <p className="hint">Changing an input makes a new option; {pricing.name} stays as it is.</p>}
      {props.editable && pricing.status === "Option" && (
        <div className="made-of-name">
          <input aria-label="Pricing name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") setError(props.onRename(name)); }} />
          <button disabled={name.trim() === pricing.name} onClick={() => setError(props.onRename(name))}>Rename</button>
          <button className="link" onClick={props.onMakeBase} title="The current base case becomes a past pricing">Make base case</button>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      <button className="link" onClick={props.openVersions}>{props.editable ? "All pricings and versions" : "Change these on Options > Pricings and versions"}</button>
    </div>
  );
}

/** An option's Rename and Make base case, under its status on the Pricings and versions page (UI-PRICING-003). */
function OptionTools(props: { pricing: string; onRename: (name: string) => string | null; onMakeBase: () => void }) {
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const commit = () => { if (name === null) return; const err = props.onRename(name); setError(err); if (!err) setName(null); };
  return (
    <div className="option-tools">
      {name === null
        ? <><button className="link" onClick={() => setName(props.pricing)}>Rename</button> · <button className="link" onClick={props.onMakeBase} title="The current base case becomes a past pricing">Make base case</button></>
        : <span className="made-of-name">
            <input aria-label={`New name for ${props.pricing}`} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setName(null); }} />
            <button disabled={!name.trim() || name.trim() === props.pricing} onClick={commit}>Rename</button>
            <button className="link" onClick={() => { setName(null); setError(null); }}>Cancel</button>
          </span>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

/**
 * A pricing's pricing periods (UI-OPT-001): a drop-down of the named plans (UI-OPT-002), with how long each period runs
 * under it. A pricing that names no plan keeps its settings' periods, shown as "Not from a plan" until one is chosen.
 */
function PeriodsCell(props: { pricing: Pricing; text: string; plans: readonly { name: string }[]; onPlan: (plan: string) => void }) {
  const { pricing, plans } = props;
  const value = pricing.periods ?? "";
  return (
    <div className="periods-cell">
      <select aria-label={`${pricing.name} pricing periods`} value={value} onChange={(e) => props.onPlan(e.target.value)}>
        {!value && <option value="">Not from a plan</option>}
        {plans.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
        {value && !plans.some((p) => p.name === value) && <option value={value}>{value}</option>}
      </select>
      <span className="hint">{planSummary(props.text)}</span>
    </div>
  );
}

/** Rows of a dataset per version (own rows only, before inheritance). */
function ownRows(raw: ModelState, dataset: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of raw.datasets[dataset]?.rows ?? []) out.set(String(r.Version), (out.get(String(r.Version)) ?? 0) + 1);
  return out;
}

/**
 * The Versions page (UI-PRICING-003, UI-PRICING-004): the pricings as a grid, one row per pricing and one column per
 * input, each cell differing from the base case highlighted; then each input's versions as a family tree with the
 * pricings that use them. Without a pricings file it shows the versions and offers to start one.
 */
export function VersionsPage(props: {
  raw: ModelState;
  pricings: Pricing[] | null;
  /** The pricings file's error, when it has one. */
  error: string | null;
  editable: boolean;
  onShow: (pricing: string) => void;
  onStart: () => string | null;
  /** The switches each option sets (UI-OPT-001): swap an input version, set pricing periods, add an option. */
  onSwap?: (pricing: string, column: string, version: string) => void;
  /** Choose the named periods plan a pricing is priced over (UI-OPT-001); "" for its settings' periods. */
  onPlan?: (pricing: string, plan: string) => void;
  /** The named periods plans to choose from (UI-OPT-002), and the page that edits them. */
  plans?: readonly { name: string }[];
  openPlans?: () => void;
  onNewOption?: () => void;
  onPath?: (pricing: string, target: string) => void;
  /** A pricing's pricing periods, and whether it sets them itself; its WACC in words, if priced. */
  periodsOf?: (pricing: string) => { text: string; own: boolean };
  waccOf?: (pricing: string) => string | null;
  /** The model years, for the WACC cell's "from" year. */
  years?: number[];
  /** Type a pricing's WACC from a chosen year on (UI-OPT-004); the parameters version it writes to, for the note. */
  onWacc?: (pricing: string, rate: string, fromFY: number) => string | null;
  paramsOf?: (pricing: string) => string;
  /** Past pricings (UI-PAST-001): the reproduce check of a set pricing (null with no record), record it, copy it. */
  setCheck?: (pricing: string) => ReproduceResult | null;
  onRecord?: (pricing: string) => void;
  onCopy?: (pricing: string) => void;
  /** An option's name and whether it becomes the base case (UI-PRICING-003): changed here, never from a chart page. */
  onRename?: (pricing: string, name: string) => string | null;
  onMakeBase?: (pricing: string) => void;
}) {
  const { raw, pricings } = props;
  const [startError, setStartError] = useState<string | null>(null);
  const versions = raw.datasets.versions;
  const inputs = Object.keys(raw.datasets).filter((d) => d !== "versions" && d !== "pricings" && raw.datasets[d]!.columns.some((c) => c.name === "Version")).sort();
  const columns = pricings && raw.datasets.pricings ? raw.datasets.pricings.columns.map((c) => c.name).filter((c) => !(PRICING_META as readonly string[]).includes(c)) : [];
  const base = pricings?.find((p) => p.status === "Base case") ?? null;
  const order = (p: Pricing) => (p.status === "Base case" ? 0 : p.status === "Option" ? 1 : 2);
  const sorted = pricings ? [...pricings].sort((a, b) => order(a) - order(b) || (a.status === "Set" ? (b.setOn ?? "").localeCompare(a.setOn ?? "") : 0)) : [];
  const depth = (v: string) => { try { return versionChain(versions!, v).length - 1; } catch { return 0; } };
  const lines = (pricing: string) => madeOf(raw, pricing);
  // An input cell: a drop-down of the versions holding that input (UI-OPT-001), or the version as text.
  const swapCell = (p: Pricing, column: string, v: string, made: MadeOfLine[]) => {
    const line = made.find((l) => l.column === column);
    if (!props.editable || !props.onSwap || !line) return v;
    return (
      <select aria-label={`${p.name} ${column}`} value={v} onChange={(e) => props.onSwap!(p.name, column, e.target.value)}>
        {!v && <option value="">(none)</option>}
        {line.choices.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
    );
  };
  return (
    <section className="panel versions-page">
      <h2>Pricings and versions</h2>
      {props.error && <p className="error">The pricings file has an error, so the versions are priced as they are: {props.error}</p>}
      {pricings ? (
        <>
          <p className="hint"><Glossed text="Each row is a pricing: the base case, the options and past pricings. Change a cell to change an option; changing the base case or a past pricing makes a new option from it. Highlighted cells differ from the base case. A pricing is only a recipe: editing an input version changes every pricing that uses it." /></p>
          {props.editable && props.onNewOption && <p><button onClick={props.onNewOption}>+ New option</button></p>}
          <div className="table-scroll">
            <table className="numbers pricings-grid">
              <thead>
                <tr><th>Pricing</th><th>Status</th>{columns.map((c) => <th key={c}>{c}</th>)}{raw.datasets.pricings!.columns.some((c) => c.name === "Other inputs") && <th>Other inputs</th>}{props.periodsOf && <th><Glossed text="Pricing periods" />{props.editable && props.openPlans && <> <button className="link" onClick={props.openPlans} title="Name and edit the sets of pricing periods to choose from">Edit…</button></>}</th>}{props.onPath && <th>Price path</th>}{props.waccOf && <th>WACC</th>}<th>Compared with</th></tr>
              </thead>
              <tbody>
                {sorted.map((p) => (
                  <tr key={p.name} className={p.status === "Base case" ? "base" : undefined}>
                    <th scope="row"><button className="link" title={p.description ?? undefined} onClick={() => props.onShow(p.name)}>{p.name}</button></th>
                    <td>{p.status === "Set" ? `Set${p.setOn ? ` ${p.setOn}` : ""}` : p.status}{props.editable && p.status === "Option" && props.onRename && props.onMakeBase && <OptionTools pricing={p.name} onRename={(n) => props.onRename!(p.name, n)} onMakeBase={() => props.onMakeBase!(p.name)} />}</td>
                    {columns.map((c) => {
                      const d = datasetOfColumn(c);
                      const v = inputVersionOf(p, d) ?? "";
                      const differs = !!base && p !== base && v !== (inputVersionOf(base, d) ?? "");
                      return <td key={c} className={differs ? "differs" : undefined}>{swapCell(p, c, v, lines(p.name))}</td>;
                    })}
                    {raw.datasets.pricings!.columns.some((c) => c.name === "Other inputs") && <td className={base && p !== base && p.other !== base.other ? "differs" : undefined}>{swapCell(p, "Other inputs", p.other ?? "", lines(p.name))}</td>}
                    {props.periodsOf && (() => {
                      const own = props.periodsOf(p.name);
                      const differs = !!base && p !== base && own.text !== props.periodsOf(base.name).text;
                      return <td className={differs ? "differs" : undefined}>{props.editable && props.onPlan ? <PeriodsCell pricing={p} text={own.text} plans={props.plans ?? []} onPlan={(plan) => props.onPlan!(p.name, plan)} /> : <>{p.periods ?? own.text}{p.periods && <span className="hint"> {planSummary(own.text)}</span>}</>}</td>;
                    })()}
                    {props.onPath && <td className={base && p !== base && p.path !== base.path ? "differs" : undefined}>{props.editable
                      ? <select aria-label={`${p.name} price path`} value={p.path ?? ""} onChange={(e) => props.onPath!(p.name, e.target.value)}>
                          {PATH_CHOICES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                          {p.path && !PATH_CHOICES.some((c) => c.value === p.path) && <option value={p.path}>{p.path}</option>}
                        </select>
                      : PATH_CHOICES.find((c) => c.value === (p.path ?? ""))?.label ?? p.path}</td>}
                    {props.waccOf && <td className={base && p !== base && props.waccOf(p.name) !== props.waccOf(base.name) ? "differs" : undefined}>{props.editable && props.onWacc ? <WaccCell text={props.waccOf(p.name) ?? ""} pricing={p.name} params={props.paramsOf?.(p.name) ?? p.name} years={props.years ?? []} onSet={(r, fy) => props.onWacc!(p.name, r, fy)} /> : props.waccOf(p.name) ?? ""}</td>}
                    <td>{p.compareWith ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PastPricings pricings={sorted.filter((p) => p.status === "Set")} editable={props.editable} check={props.setCheck} onRecord={props.onRecord} onCopy={props.onCopy} />
        </>
      ) : (
        <>
          <p className="hint">Each version below holds a whole set of inputs. To mix and match opex, capex, traffic and parameter versions, start a pricings file: every priced version becomes a pricing that uses its own inputs, so no number changes, and each input can then be swapped on its own.</p>
          {props.editable && versions && <p><button onClick={() => setStartError(props.onStart())}>Start pricings from these versions</button></p>}
          {startError && <p className="error">{startError}</p>}
        </>
      )}
      {versions && (
        <>
          <h3>Input versions</h3>
          <div className="input-versions">
            {inputs.map((d) => {
              const own = ownRows(raw, d);
              const listed = versions.rows.map((r) => String(r.Version)).filter((v) => own.has(v));
              return (
                <div key={d} className="input-version-card">
                  <h4>{nice(d)}</h4>
                  <ul>
                    {listed.map((v) => {
                      const users = (pricings ?? []).filter((p) => inputVersionOf(p, d) === v).map((p) => p.name);
                      return (
                        <li key={v} style={{ paddingLeft: `${depth(v) * 0.9}rem` }}>
                          <span>{v}</span> <span className="hint">{own.get(v)} rows</span>
                          {users.length > 0 && <span className="used-by"> used by {users.join(", ")}</span>}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

const money = (n: number) => `$${n.toFixed(2)}`;

/**
 * Past pricings (UI-PAST-001): each set pricing with its reproduce check (CALC-SET-001), a button to record its set
 * prices when none are, and "Copy and change" (UI-PAST-002), which adds a copy as an option compared with it.
 */
function PastPricings(props: { pricings: Pricing[]; editable: boolean; check: ((pricing: string) => ReproduceResult | null) | undefined; onRecord: ((pricing: string) => void) | undefined; onCopy: ((pricing: string) => void) | undefined }) {
  if (!props.pricings.length || !props.check) return null;
  return (
    <div className="past-pricings">
      <h3>Past pricings</h3>
      <p className="hint">A set pricing is priced again from its inputs and checked against the prices recorded when it was set.</p>
      <ul>
        {props.pricings.map((p) => {
          const r = props.check!(p.name);
          const named = (d: string) => `${nice(d)}${inputVersionOf(p, d) ? ` (${inputVersionOf(p, d)})` : ""}`;
          const edited = r ? [...r.edited.map(named), ...(r.settingsChanged ? ["its settings"] : [])] : [];
          const top = r?.moved[0];
          return (
            <li key={p.name} className={r ? (r.reproduces ? "repro ok" : "repro moved") : "repro none"}>
              <strong>{p.name}</strong>{" "}
              {!r && <span>No set prices recorded yet, so it can't be checked.</span>}
              {r && r.reproduces && <span>✓ Reproduces its set prices (recorded {r.on}).</span>}
              {r && !r.reproduces && (
                <span>
                  ✗ Doesn't reproduce its set prices (recorded {r.on}): {r.moved.length} {r.moved.length === 1 ? "price has" : "prices have"} moved
                  {top && <>, the most {top.charge} in {top.fy}, {money(top.recorded)} then, {top.now === null ? "not priced now" : `${money(top.now)} now`}</>}.{" "}
                  {edited.length ? <>Edited since it was set: {edited.join(", ")}.</> : <>No input it uses has been edited, so a change in how the model works moved it.</>}
                </span>
              )}
              {props.editable && props.onRecord && (!r || !r.reproduces) && <> <button onClick={() => props.onRecord!(p.name)}>{r ? "Record today's prices as set" : "Record set prices now"}</button></>}
              {props.editable && props.onCopy && <> <button onClick={() => props.onCopy!(p.name)}>Copy and change</button></>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * A pricing's WACC cell (UI-OPT-004): the rate in words, and "Change…" opening a rate in % and a first year; the rate
 * is written to the pricing's parameters version for that year and every later one.
 */
function WaccCell(props: { text: string; pricing: string; params: string; years?: number[]; onSet: (rate: string, fromFY: number) => string | null }) {
  const [open, setOpen] = useState(false);
  const years = props.years ?? [];
  const [pct, setPct] = useState("");
  const [from, setFrom] = useState<number>(years[0] ?? 0);
  const [error, setError] = useState<string | null>(null);
  if (!open) return <>{props.text} <button className="link" onClick={() => setOpen(true)}>Change…</button></>;
  const apply = () => {
    const n = Number(pct.trim().replace(/%$/, ""));
    if (!pct.trim() || !Number.isFinite(n)) { setError("Type the WACC as a percentage, e.g. 8.29"); return; }
    const err = props.onSet(String(Number((n / 100).toFixed(6))), from);
    setError(err);
    if (!err) { setOpen(false); setPct(""); }
  };
  return (
    <span className="wacc-cell">
      <input aria-label={`${props.pricing} WACC %`} inputMode="decimal" size={6} placeholder="%" value={pct} onChange={(e) => setPct(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") apply(); }} />
      {" % from "}
      <select aria-label={`${props.pricing} WACC from year`} value={from} onChange={(e) => setFrom(Number(e.target.value))}>
        {years.map((y) => <option key={y} value={y}>FY{y}</option>)}
      </select>{" "}
      <button onClick={apply}>Set</button> <button className="link" onClick={() => { setOpen(false); setError(null); }}>Cancel</button>
      <span className="hint"> Sets {props.params}&apos;s WACC, so every pricing using it moves.</span>
      {error && <span className="error"> {error}</span>}
    </span>
  );
}
