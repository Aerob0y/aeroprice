/**
 * Pricings in the app: the "Made of" list under the version picker (UI-PRICING-002) and the Pricings and versions
 * page (UI-PRICING-003, UI-PRICING-004, UI-PRICING-006).
 */
import { About } from "./About.js";
import { useEffect, useState, type ReactNode } from "react";
import type { ResetAsk } from "../reset.js";
import { inputVersionOf, PRICING_META, type Pricing, type PricingShow } from "../../calc/pricings.js";
import { versionChain } from "../../calc/versions.js";
import type { ModelState } from "../../contracts/state.js";
import { madeOf, owners, PATH_CHOICES, type MadeOfLine } from "../pricings.js";
import { inputName } from "../inputVersions.js";
import type { ReproduceResult } from "../reproduce.js";
import { useNewLook } from "../periodShade.js";
import type { ChartNameLine } from "../chartNames.js";
import { shortNames } from "../shortNames.js";
import { flagsFrom, type PeriodFlags } from "../periodFlags.js";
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

/** A pricing's Rename, and Make base case for an option, under its name at the top of its column (UI-PRICING-003). */
function PricingTools(props: { pricing: string; option: boolean; onRename: (name: string) => string | null; onMakeBase: () => void }) {
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const commit = () => { if (name === null) return; const err = props.onRename(name); setError(err); if (!err) setName(null); };
  return (
    <div className="option-tools">
      {name === null
        ? <><button className="link" onClick={() => setName(props.pricing)}>Rename</button>{props.option && <button className="link" onClick={props.onMakeBase} title="The current base case becomes a past pricing">Make base case</button>}</>
        : <span className="made-of-name">
            <input aria-label={`New name for ${props.pricing}`} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setName(null); }} />
            <button disabled={!name.trim() || name.trim() === props.pricing} onClick={commit}>Rename</button>
            <button className="link" onClick={() => { setName(null); setError(null); }}>Cancel</button>
          </span>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

/** The periods as coloured bands, one per period, as wide as its years (UI-OPT-001). */
function PeriodBands(props: { text: string }) {
  let f: PeriodFlags;
  try { f = flagsFrom(props.text); } catch { return null; }
  if (!f.starts.length) return null;
  const spans = f.starts.map((s, i) => ({ name: f.names[i]!, first: s, last: i + 1 < f.starts.length ? f.starts[i + 1]! - 1 : f.end }));
  return (
    <div className="period-bands" aria-hidden="true">
      {spans.map((p, i) => (
        <span key={p.name + p.first} className={`band band-${i % 4}`} style={{ flexGrow: p.last - p.first + 1 }} title={`${p.name}: FY${p.first}-FY${p.last}`}>{p.name}</span>
      ))}
    </div>
  );
}

/**
 * A value as a drop-down that reads as text (UI-PRICING-003): the text wraps in the cell, with the drop-down laid over
 * it, so a long version name is read in full (or `text` in its place); grey when it is the base case's, marked when it differs.
 */
function Pick(props: { label: string; text?: string | undefined; value: string; choices: readonly { value: string; label: string }[]; onChange: (v: string) => void }) {
  const shown = props.text ?? props.choices.find((c) => c.value === props.value)?.label ?? (props.value || "(none)");
  return (
    <span className="cell-pick">
      <span className="cell-pick-text">{shown}<span className="caret" aria-hidden="true">▾</span></span>
      <select aria-label={props.label} value={props.value} onChange={(e) => props.onChange(e.target.value)}>
        {props.choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        {!props.choices.some((c) => c.value === props.value) && <option value={props.value}>{props.value || "(none)"}</option>}
      </select>
    </span>
  );
}

/** The inputs whose versions are named on this page (UI-VER-003). */
const NAMED_HERE = ["traffic", "opex", "capex"];

/** An input version's name on its chip, clicked to type another (UI-VER-003). */
function ChipName(props: { name: string; onRename: (name: string) => string | null }) {
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const close = () => { setName(null); setError(null); };
  const commit = () => { const err = props.onRename(name ?? ""); if (err) setError(err); else close(); };
  if (name === null) return <button className="chip-name" title="Rename" onClick={() => setName(props.name)}>{props.name}</button>;
  return (
    <span className="made-of-name">
      <input autoFocus aria-label={`New name for ${props.name}`} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") close(); }} />
      <button disabled={!name.trim() || name.trim() === props.name} onClick={commit}>Rename</button>
      <button className="link" onClick={close}>Cancel</button>
      {error && <span className="error">{error}</span>}
    </span>
  );
}

/** Which versions of each input exist, ordered as the versions list, and which a version builds on. */
function inputVersionChips(raw: ModelState, pricings: readonly Pricing[] | null, dataset: string): { version: string; used: number; under: boolean }[] {
  const versions = raw.datasets.versions;
  if (!versions) return [];
  // Each real version once (UI-VER-001): one that only repeats another is that other version.
  const listed = owners(raw, dataset);
  const chain = (v: string) => { try { return versionChain(versions, v); } catch { return [v]; } };
  // The versions further up the chain of the one a pricing uses (the actuals, say) are a shared base, not unused.
  const used = new Map(listed.map((v) => [v, 0]));
  const under = new Set<string>();
  for (const p of pricings ?? []) {
    const pick = inputVersionOf(p, dataset);
    if (!pick) continue;
    const name = inputName(raw, dataset, pick);
    if (!used.has(name)) continue;
    used.set(name, used.get(name)! + 1);
    for (const v of chain(name)) if (v !== name && used.has(v)) under.add(v);
  }
  return listed.map((v) => ({ version: v, used: used.get(v)!, under: under.has(v) }));
}

const INPUT_TITLES: Record<string, string> = { traffic: "Passenger forecasts (Traffic)", opex: "Opex forecasts", capex: "Capital plans (Capex)" };

/**
 * The Pricings and versions page (UI-PRICING-003, UI-PRICING-004, UI-OPT-001): the pricings as columns, grouped Base
 * case, Options, Past pricings, each read down: what it is made of, how it is priced, what it is compared with and, for
 * a past pricing, its check. A value the same as the base case's is grey and one that differs is marked; every change
 * is made to that pricing in place. Then each input's versions as chips with how many pricings use each.
 */
export function VersionsPage(props: {
  raw: ModelState;
  pricings: Pricing[] | null;
  /** The pricings file's error, when it has one. */
  error: string | null;
  editable: boolean;
  onShow: (pricing: string) => void;
  onStart: () => string | null;
  /** The switches each pricing sets in place (UI-OPT-001): swap an input version, choose a periods plan, add an option. */
  onSwap?: (pricing: string, column: string, version: string) => void;
  /** Choose the named periods plan a pricing is priced over (UI-OPT-001); "" for its settings' periods. */
  onPlan?: (pricing: string, plan: string) => void;
  /** The named periods plans to choose from (UI-OPT-002), and the page that edits them. */
  plans?: readonly { name: string }[];
  openPlans?: () => void;
  onNewOption?: () => void;
  onPath?: (pricing: string, target: string) => void;
  /** Mark a pricing Primary or Secondary (UI-PRICING-006), and choose what it is compared with. */
  onShowAs?: (pricing: string, show: PricingShow) => void;
  onCompare?: (pricing: string, compareWith: string) => void;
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
  /** A pricing's name and whether an option becomes the base case (UI-PRICING-003): changed here, never from a chart page. */
  onRename?: (pricing: string, name: string) => string | null;
  onMakeBase?: (pricing: string) => void;
  /** Name one input's version (UI-VER-003), and hold each repeated version once (UI-VER-004; absent with none). */
  onRenameInput?: (dataset: string, version: string, name: string) => string | null;
  onMergeRepeats?: (() => void) | undefined;
  /** What charts call each scenario and version (UI-CNAME-001), and giving one a chart name; "" for the automatic one. */
  chartNames?: readonly ChartNameLine[];
  onChartName?: (name: string, chartName: string) => string | null;
  /** Annual reset (UI-RESET-001): make the reset option; the traffic versions to pick from; set Charged to in place. */
  onReset?: (pricing: string, ask: ResetAsk) => string | null;
  trafficVersions?: readonly string[];
  onChargedTo?: (pricing: string, fy: string) => void;
  /** What moved next year's price for a pricing charged to a year (UI-RESET-001), drawn by the app. */
  resetSummary?: (pricing: Pricing) => ReactNode;
}) {
  const { raw, pricings } = props;
  const [startError, setStartError] = useState<string | null>(null);
  // The new look (UI-NEXT-011): short names, a value like the base case's as "Same", and rows alike everywhere put away.
  const tidy = useNewLook();
  const [everyRow, setEveryRow] = useState(false);
  const short = tidy ? shortNames(pricings?.map((p) => p.name) ?? []) : (n: string) => n;
  let putAway = 0;
  /** A row, unless every scenario has the same there and the rows alike are put away. */
  const row = (alike: boolean, node: ReactNode) => { if (!tidy || !alike) return node; putAway++; return everyRow ? node : null; };
  const versions = raw.datasets.versions;
  const inputs = Object.keys(raw.datasets).filter((d) => d !== "versions" && d !== "pricings" && raw.datasets[d]!.columns.some((c) => c.name === "Version")).sort();
  const columns = pricings && raw.datasets.pricings ? raw.datasets.pricings.columns.map((c) => c.name).filter((c) => !(PRICING_META as readonly string[]).includes(c)) : [];
  const hasOther = !!raw.datasets.pricings?.columns.some((c) => c.name === "Other inputs");
  const base = pricings?.find((p) => p.status === "Base case") ?? null;
  const order = (p: Pricing) => (p.status === "Base case" ? 0 : p.status === "Option" ? 1 : 2);
  const sorted = pricings ? [...pricings].sort((a, b) => order(a) - order(b) || (a.status === "Set" ? (b.setOn ?? "").localeCompare(a.setOn ?? "") : 0)) : [];
  const groups = [
    { key: "base", label: "Base case", n: sorted.filter((p) => p.status === "Base case").length },
    { key: "option", label: "Options", n: sorted.filter((p) => p.status === "Option").length },
    { key: "set", label: "Past pricings", n: sorted.filter((p) => p.status === "Set").length },
  ].filter((g) => g.n > 0);
  const kind = (p: Pricing) => (p.status === "Base case" ? "base" : p.status === "Set" ? "set" : "option");
  const edit = props.editable;
  // A cell's class: the base case's own, the same as the base case's (grey) or different (marked).
  const tone = (p: Pricing, same: boolean) => (p === base ? "is-base" : same ? "same" : "differs");
  const madeOfLines = new Map(sorted.map((p) => [p.name, madeOf(raw, p.name)]));
  const like = (p: Pricing, same: boolean) => (tidy && same && p !== base ? "Same" : undefined);
  const inputRow = (column: string, label: string, valueOf: (p: Pricing) => string, hint?: string) => row(!!base && sorted.every((p) => valueOf(p) === valueOf(base)),
    <tr key={column}>
      <th scope="row">{label}{hint && !tidy && <span className="row-hint">{hint}</span>}</th>
      {sorted.map((p) => {
        const v = valueOf(p);
        const line = madeOfLines.get(p.name)?.find((l) => l.column === column);
        return (
          <td key={p.name} className={tone(p, !!base && v === valueOf(base))}>
            {edit && props.onSwap && line
              ? <Pick label={`${p.name} ${column}`} text={like(p, !!base && v === valueOf(base))} value={v} choices={line.choices.map((c) => ({ value: c, label: c }))} onChange={(nv) => props.onSwap!(p.name, column, nv)} />
              : like(p, !!base && v === valueOf(base)) ?? (v || "(none)")}
          </td>
        );
      })}
    </tr>,
  );
  const toolsOf = (p: Pricing) => <>
    {edit && props.onRename && props.onMakeBase && <PricingTools pricing={p.name} option={p.status === "Option"} onRename={(n) => props.onRename!(p.name, n)} onMakeBase={() => props.onMakeBase!(p.name)} />}
    {edit && props.onReset && p.status !== "Set" && <ResetTool pricing={p} used={inputName(raw, "traffic", inputVersionOf(p, "traffic") ?? "")} years={props.years ?? []} traffic={props.trafficVersions ?? []} onReset={(ask) => props.onReset!(p.name, ask)} />}
  </>;
  const span = sorted.length + 1;
  const section = (title: string, hint?: string) => <tr className="grid-section"><td colSpan={span}>{title}{hint && !tidy && <span className="row-hint"> {hint}</span>}</td></tr>;
  const inputVersions = () => <>
    {edit && props.onMergeRepeats && <p><button onClick={props.onMergeRepeats} title="Point every pricing at the version it really uses and drop the copies. No price changes.">Merge repeated versions</button></p>}
    <table className="input-versions">
      <tbody>
        {inputs.map((d) => {
          const chips = inputVersionChips(raw, pricings, d);
          if (!chips.length) return null;
          return (
            <tr key={d}>
              <th scope="row">{(tidy ? undefined : INPUT_TITLES[d]) ?? nice(d)}</th>
              <td>
                {chips.map((c) => (
                  <span key={c.version} className={`version-chip${pricings && !c.used ? (c.under ? " under" : " unused") : ""}`}>
                    {edit && pricings && props.onRenameInput && NAMED_HERE.includes(d)
                      ? <ChipName key={c.version} name={c.version} onRename={(n) => props.onRenameInput!(d, c.version, n)} />
                      : c.version}
                    {pricings && <b>{c.used ? tidy ? c.used : `${c.used} ${c.used === 1 ? "pricing" : "pricings"}` : c.under ? "shared base" : "not used"}</b>}
                  </span>
                ))}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </>;
  const hasPast = !!props.setCheck && sorted.some((p) => p.status === "Set");
  return (
    <section className="panel versions-page">
      <h2>{tidy ? "Scenarios" : "Pricings and versions"}</h2>
      {props.error && <p className="error">The pricings file has an error, so the versions are priced as they are: {props.error}</p>}
      {pricings ? (
        <>
          {edit && props.onNewOption && <p><button onClick={props.onNewOption}>+ New {tidy ? "scenario" : "option"}</button></p>}
          <div className="table-scroll">
            <table className="pricings-grid" style={{ minWidth: `${8.5 + sorted.length * 7.5}rem` }}>
              <thead>
                <tr className="grid-groups"><td />{groups.map((g) => <td key={g.key} colSpan={g.n} className={`group-${g.key}`}>{g.label}</td>)}</tr>
                <tr className="grid-heads">
                  <td />
                  {sorted.map((p) => (
                    <th key={p.name} scope="col" className={`head-${kind(p)}`}>
                      {!tidy && <span className="status">{p.status === "Set" ? `Set${p.setOn ? ` ${p.setOn}` : ""}` : p.status}</span>}
                      <button className="link pricing-name" title={p.description ?? `Show ${p.name} on the charts`} onClick={() => props.onShow(p.name)}>{short(p.name)}</button>
                      {edit && props.onShowAs
                        ? <button className={`show-as show-${p.show.toLowerCase()}`} aria-label={`${p.name} is ${p.show}; switch`} title={p.show === "Primary" ? "Shown on the Overview and charts at first. Click to make it Secondary." : "Hidden at first. Click to make it Primary."} onClick={() => props.onShowAs!(p.name, p.show === "Primary" ? "Secondary" : "Primary")}>{p.show === "Primary" ? "★" : "☆"}{!tidy && ` ${p.show}`}</button>
                        : <span className={`show-as show-${p.show.toLowerCase()}`}>{p.show === "Primary" ? "★" : "☆"}{!tidy && ` ${p.show}`}</span>}
                      {tidy ? edit && <details className="head-edit"><summary>Edit</summary>{toolsOf(p)}</details> : toolsOf(p)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {!tidy && section("What it is made of", "one version of each input")}
                {columns.map((c) => inputRow(c, c, (p) => madeOfLines.get(p.name)?.find((l) => l.column === c)?.version ?? ""))}
                {hasOther && inputRow("Other inputs", "Other inputs", (p) => p.other ?? "", "every input without its own row")}
                {!tidy && (props.periodsOf || props.onPath || props.waccOf) && section("How it is priced")}
                {props.periodsOf && row(!!base && sorted.every((p) => props.periodsOf!(p.name).text === props.periodsOf!(base.name).text && (p.periods ?? "") === (base.periods ?? "")), (
                  <tr>
                    <th scope="row"><Glossed text="Pricing periods" />{edit && props.openPlans && <button className="link row-link" onClick={props.openPlans} title="Name and edit the sets of pricing periods to choose from">Edit plans…</button>}</th>
                    {sorted.map((p) => {
                      const own = props.periodsOf!(p.name);
                      const same = !!base && own.text === props.periodsOf!(base.name).text;
                      return (
                        <td key={p.name} className={tone(p, same)}>
                          <div className="periods-cell">
                            {edit && props.onPlan
                              ? <Pick label={`${p.name} pricing periods`} text={like(p, same && (p.periods ?? "") === (base?.periods ?? ""))} value={p.periods ?? ""} choices={[...(p.periods ? [] : [{ value: "", label: "Not from a plan" }]), ...(props.plans ?? []).map((x) => ({ value: x.name, label: x.name }))]} onChange={(v) => props.onPlan!(p.name, v)} />
                              : <span>{p.periods ?? "Not from a plan"}</span>}
                            {like(p, same) === undefined && <PeriodBands text={own.text} />}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {props.onPath && row(!!base && sorted.every((p) => (p.path ?? "") === (base.path ?? "")), (
                  <tr>
                    <th scope="row">Price path</th>
                    {sorted.map((p) => (
                      <td key={p.name} className={tone(p, !!base && (p.path ?? "") === (base.path ?? ""))}>
                        {edit
                          ? <Pick label={`${p.name} price path`} text={like(p, !!base && (p.path ?? "") === (base.path ?? ""))} value={p.path ?? ""} choices={PATH_CHOICES} onChange={(v) => props.onPath!(p.name, v)} />
                          : PATH_CHOICES.find((c) => c.value === (p.path ?? ""))?.label ?? p.path}
                      </td>
                    ))}
                  </tr>
                ))}
                {(props.onChargedTo || sorted.some((p) => p.chargedTo)) && row(sorted.every((p) => (p.chargedTo ?? "") === (sorted[0]!.chargedTo ?? "")), (
                  <tr>
                    <th scope="row">Charged to{!tidy && <span className="row-hint">years kept at the compared pricing&apos;s prices</span>}</th>
                    {sorted.map((p) => (
                      <td key={p.name} className={tone(p, !!base && (p.chargedTo ?? "") === (base.chargedTo ?? ""))}>
                        {edit && props.onChargedTo && p.compareWith
                          ? <Pick label={`${p.name} charged to`} text={like(p, !!base && (p.chargedTo ?? "") === (base.chargedTo ?? ""))} value={p.chargedTo ?? ""} choices={[{ value: "", label: "Not reset" }, ...(props.years ?? []).map((y) => ({ value: `FY${y}`, label: `FY${y}` }))]} onChange={(v) => props.onChargedTo!(p.name, v)} />
                          : p.chargedTo ?? <span className="none">–</span>}
                      </td>
                    ))}
                  </tr>
                ))}
                {props.waccOf && row(!!base && sorted.every((p) => props.waccOf!(p.name) === props.waccOf!(base.name)), (
                  <tr>
                    <th scope="row">WACC</th>
                    {sorted.map((p) => (
                      <td key={p.name} className={tone(p, !!base && props.waccOf!(p.name) === props.waccOf!(base.name))}>
                        {edit && props.onWacc ? <WaccCell text={like(p, !!base && props.waccOf!(p.name) === props.waccOf!(base.name)) ?? props.waccOf!(p.name) ?? ""} pricing={p.name} params={props.paramsOf?.(p.name) ?? p.name} years={props.years ?? []} onSet={(r, fy) => props.onWacc!(p.name, r, fy)} /> : props.waccOf!(p.name) ?? ""}
                      </td>
                    ))}
                  </tr>
                ))}
                {!tidy && section("Comparison")}
                <tr>
                  <th scope="row">Compared with{!tidy && <span className="row-hint">on the charts and for wash-ups</span>}</th>
                  {sorted.map((p) => (
                    <td key={p.name} className="plain">
                      {edit && props.onCompare
                        ? <Pick label={`${p.name} compared with`} value={p.compareWith ?? ""} choices={[{ value: "", label: "Nothing" }, ...sorted.filter((x) => x !== p).map((x) => ({ value: x.name, label: short(x.name) }))]} onChange={(v) => props.onCompare!(p.name, v)} />
                        : p.compareWith ? short(p.compareWith) : "Nothing"}
                    </td>
                  ))}
                </tr>
                {hasPast && !tidy && section("Check")}
                {hasPast && (
                  <tr>
                    <th scope="row">Set prices</th>
                    {sorted.map((p) => <td key={p.name} className="plain check">{p.status === "Set" ? <PastCheck pricing={p} editable={edit} check={props.setCheck!} onRecord={props.onRecord} onCopy={props.onCopy} /> : <span className="none">–</span>}</td>)}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {putAway > 0 && <p><button className="link" aria-expanded={everyRow} onClick={() => setEveryRow(!everyRow)}>{everyRow ? "Hide what is the same in every scenario" : `Show ${putAway} more, the same in every scenario`}</button></p>}
          {props.resetSummary && sorted.filter((p) => p.chargedTo && p.compareWith).map((p) => <div key={p.name} className="reset-summary">{props.resetSummary!(p)}</div>)}
        </>
      ) : (
        <>
          <About>Each version below holds a whole set of inputs. To mix and match opex, capex, traffic and parameter versions, start a pricings file: every priced version becomes a pricing that uses its own inputs, so no number changes, and each input can then be swapped on its own.</About>
          {edit && versions && <p><button onClick={() => setStartError(props.onStart())}>Start pricings from these versions</button></p>}
          {startError && <p className="error">{startError}</p>}
        </>
      )}
      {edit && props.onChartName && !!props.chartNames?.length && <details className="more-versions"><summary>Chart names</summary><ChartNamesTable lines={props.chartNames} onSet={props.onChartName} /></details>}
      {versions && (
        <>
          {tidy ? <details className="more-versions"><summary>Input versions</summary>{inputVersions()}</details> : <><h3>Versions of each input</h3>{inputVersions()}</>}
        </>
      )}
    </section>
  );
}

/** Every scenario and input version with the short name charts give it, typed over the automatic one (UI-CNAME-001). */
function ChartNamesTable(props: { lines: readonly ChartNameLine[]; onSet: (name: string, chartName: string) => string | null }) {
  const groups = [["scenario", "Scenarios"], ["version", "Input versions"]] as const;
  return (
    <table className="chart-names">
      {groups.map(([kind, title]) => {
        const lines = props.lines.filter((l) => l.kind === kind);
        return lines.length > 0 && (
          <tbody key={kind}>
            <tr><th scope="col">{title}</th><th scope="col">Chart name</th></tr>
            {lines.map((l) => <tr key={l.name}><td>{l.name}</td><td><ChartNameBox line={l} onSet={props.onSet} /></td></tr>)}
          </tbody>
        );
      })}
    </table>
  );
}

function ChartNameBox(props: { line: ChartNameLine; onSet: (name: string, chartName: string) => string | null }) {
  const { line } = props;
  const [value, setValue] = useState(line.typed);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setValue(line.typed); setError(null); }, [line.typed]);
  const commit = () => setError(value.trim() === line.typed ? null : props.onSet(line.name, value));
  return <>
    <input aria-label={`Chart name for ${line.name}`} value={value} placeholder={line.auto} onChange={(e) => setValue(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") { setValue(line.typed); setError(null); } }} />
    {error && <span className="error">{error}</span>}
  </>;
}

const money = (n: number) => `$${n.toFixed(2)}`;

/**
 * A past pricing's check (UI-PAST-001), in its column: its reproduce check (CALC-SET-001), a button to record its set
 * prices when none are, and "Copy and change" (UI-PAST-002), which adds a copy as an option compared with it.
 */
function PastCheck(props: { pricing: Pricing; editable: boolean; check: (pricing: string) => ReproduceResult | null; onRecord: ((pricing: string) => void) | undefined; onCopy: ((pricing: string) => void) | undefined }) {
  const p = props.pricing, tidy = useNewLook();
  const r = props.check(p.name);
  const named = (d: string) => `${nice(d)}${inputVersionOf(p, d) ? ` (${inputVersionOf(p, d)})` : ""}`;
  const edited = r ? [...r.edited.map(named), ...(r.settingsChanged ? ["its settings"] : [])] : [];
  const top = r?.moved[0];
  return (
    <div className={r ? (r.reproduces ? "repro ok" : "repro moved") : "repro none"}>
      {!r && <span>{tidy ? "Not recorded" : "No set prices recorded yet, so it can't be checked."}</span>}
      {r && r.reproduces && <span>✓ Reproduces its set prices (recorded {r.on}).</span>}
      {r && !r.reproduces && (
        <span>
          ✗ Doesn't reproduce its set prices (recorded {r.on}): {r.moved.length} {r.moved.length === 1 ? "price has" : "prices have"} moved
          {top && <>, the most {top.charge} in {top.fy}, {money(top.recorded)} then, {top.now === null ? "not priced now" : `${money(top.now)} now`}</>}.{" "}
          {edited.length ? <>Edited since it was set: {edited.join(", ")}.</> : <>No input it uses has been edited, so a change in how the model works moved it.</>}
        </span>
      )}
      {props.editable && props.onRecord && (!r || !r.reproduces) && <button onClick={() => props.onRecord!(p.name)}>{r ? "Record today's prices as set" : tidy ? "Record" : "Record set prices now"}</button>}
      {props.editable && props.onCopy && <button onClick={() => props.onCopy!(p.name)}>Copy and change</button>}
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

/**
 * "Reset for next year…" under a pricing's name (UI-RESET-001): the last year charged, a traffic version and a new WACC
 * or risk-free rate from the next year; Make the reset adds the option in one step.
 */
function ResetTool(props: { pricing: Pricing; used: string; years: readonly number[]; traffic: readonly string[]; onReset: (ask: ResetAsk) => string | null }) {
  const p = props.pricing;
  const [open, setOpen] = useState(false);
  const thisYear = new Date().getFullYear();
  const [charged, setCharged] = useState<number>(() => props.years.includes(thisYear) ? thisYear : (props.years[0] ?? thisYear));
  const [traffic, setTraffic] = useState(props.used);
  const [rateKind, setRateKind] = useState<"wacc" | "riskFree">("riskFree");
  const [pct, setPct] = useState("");
  const [error, setError] = useState<string | null>(null);
  if (!open) return <div className="option-tools"><button className="link" onClick={() => setOpen(true)} title="Keep the prices charged so far, take new passengers and WACC, and price the rest of the period again">Reset for next year…</button></div>;
  const make = () => {
    const t = pct.trim().replace(/%$/, "");
    if (t && !Number.isFinite(Number(t))) { setError("Type the rate as a percentage, e.g. 4.5"); return; }
    const rate = t ? String(Number((Number(t) / 100).toFixed(6))) : "";
    const err = props.onReset({ chargedTo: charged, ...(traffic ? { traffic } : {}), ...(rate ? (rateKind === "wacc" ? { wacc: rate } : { riskFree: rate }) : {}) });
    setError(err);
    if (!err) { setOpen(false); setPct(""); }
  };
  return (
    <div className="reset-tool">
      <label>Charged to <select aria-label={`${p.name} reset charged to`} value={charged} onChange={(e) => setCharged(Number(e.target.value))}>{props.years.map((y) => <option key={y} value={y}>FY{y}</option>)}</select></label>
      {props.traffic.length > 0 && <label>Traffic <select aria-label={`${p.name} reset traffic`} value={traffic} onChange={(e) => setTraffic(e.target.value)}>{[...new Set([traffic, ...props.traffic])].filter(Boolean).map((v) => <option key={v} value={v}>{v}</option>)}</select></label>}
      <label>
        <select aria-label={`${p.name} reset rate`} value={rateKind} onChange={(e) => setRateKind(e.target.value as "wacc" | "riskFree")}><option value="riskFree">Risk-free rate</option><option value="wacc">WACC</option></select>{" "}
        <input aria-label={`${p.name} reset rate %`} inputMode="decimal" size={5} placeholder="% (blank: same)" value={pct} onChange={(e) => setPct(e.target.value)} />
      </label>
      <span className="hint">From FY{charged + 1}. Makes an option compared with {p.name}; {p.name} is not changed.</span>
      <span><button onClick={make}>Make the reset</button> <button className="link" onClick={() => { setOpen(false); setError(null); }}>Cancel</button></span>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
