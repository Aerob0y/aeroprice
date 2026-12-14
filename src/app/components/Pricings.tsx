/**
 * Pricings in the app: the "Made of" list under the version picker (UI-PRICING-002) and the Versions page
 * (UI-PRICING-003, UI-PRICING-004).
 */
import { useEffect, useState } from "react";
import { datasetOfColumn, inputVersionOf, PRICING_META, type Pricing } from "../../calc/pricings.js";
import { versionChain } from "../../calc/versions.js";
import type { ModelState } from "../../contracts/state.js";
import type { MadeOfLine } from "../pricings.js";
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
            <span className="made-of-input">{l.dataset ? nice(l.dataset) : "Other inputs"}</span>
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
      <button className="link" onClick={props.openVersions}>All pricings and versions</button>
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
  return (
    <section className="panel versions-page">
      <h2>Pricings and versions</h2>
      {props.error && <p className="error">The pricings file has an error, so the versions are priced as they are: {props.error}</p>}
      {pricings ? (
        <>
          <p className="hint"><Glossed text="Each pricing names the version of each input it uses. Highlighted cells differ from the base case. A pricing is only a recipe: editing an input version changes every pricing that uses it." /></p>
          <div className="table-scroll">
            <table className="numbers pricings-grid">
              <thead>
                <tr><th>Pricing</th><th>Status</th>{columns.map((c) => <th key={c}>{c}</th>)}{raw.datasets.pricings!.columns.some((c) => c.name === "Other inputs") && <th>Other inputs</th>}<th>Compared with</th></tr>
              </thead>
              <tbody>
                {sorted.map((p) => (
                  <tr key={p.name} className={p.status === "Base case" ? "base" : undefined}>
                    <th scope="row"><button className="link" title={p.description ?? undefined} onClick={() => props.onShow(p.name)}>{p.name}</button></th>
                    <td>{p.status === "Set" ? `Set${p.setOn ? ` ${p.setOn}` : ""}` : p.status}</td>
                    {columns.map((c) => {
                      const d = datasetOfColumn(c);
                      const v = inputVersionOf(p, d) ?? "";
                      const differs = !!base && p !== base && v !== (inputVersionOf(base, d) ?? "");
                      return <td key={c} className={differs ? "differs" : undefined}>{v}</td>;
                    })}
                    {raw.datasets.pricings!.columns.some((c) => c.name === "Other inputs") && <td className={base && p !== base && p.other !== base.other ? "differs" : undefined}>{p.other ?? ""}</td>}
                    <td>{p.compareWith ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
