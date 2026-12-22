/**
 * What-if questions as typed (UI-SANDBOX-001, 003): each question is a set of changes to the chosen version (another
 * traffic, opex, capex or parameters version; traffic, opex or capex up or down by a %; WACC or CPI up or down by
 * percentage points; and the finer changes of a sandbox draft: pricing periods, growth by year, capex group and project
 * edits, test projects), turned into a mixed run. Questions live only in the page's memory, never in the model or the
 * save file. Pure.
 */
import DecimalBase from "decimal.js";
import { inputVersionOf, readPricings } from "../calc/pricings.js";
import { resolveVersion, VERSION_COLUMN, versionChain } from "../calc/versions.js";
import { namedChangeLabel, type NamedChange, type RunMix } from "../contracts/run.js";
import { COMCOM_AIRPORTS, impliedRiskFree, waccChange, type WaccInputs } from "../calc/wacc.js";
import { RECORD } from "./wacc.js";
import type { ModelState } from "../contracts/state.js";
import { inputName } from "./inputVersions.js";
import type { AskedQuestion } from "../graphing/whatIf.js";
import { draftChanges, emptyDraft, type SandboxDraft } from "./sandboxDraft.js";

/** The inputs a question can take from another version, with the words the page uses. */
export const SWAP_INPUTS = [
  { dataset: "traffic", name: "Traffic" },
  { dataset: "opex", name: "Opex" },
  { dataset: "capex", name: "Capex" },
  { dataset: "parameters", name: "Parameters" },
] as const;
export type SwapInput = (typeof SWAP_INPUTS)[number]["dataset"];

/** The inputs a question can move up or down by a %. */
export const SCALE_INPUTS = ["traffic", "opex", "capex"] as const;
export type ScaleInput = (typeof SCALE_INPUTS)[number];

export interface Question {
  id: number;
  /** As typed; blank names the question by its changes. */
  name: string;
  /** Input version per input; blank keeps the version's own. */
  from: Partial<Record<SwapInput, string>>;
  /** % up or down per input, as typed. */
  scale: Partial<Record<ScaleInput, string>>;
  /** Percentage points added to WACC and CPI, as typed. */
  wacc: string;
  cpi: string;
  /** The finer changes: pricing periods, growth by year, capex edits, test projects. */
  more: SandboxDraft;
  /** Named inputs set by value (UI-SANDBOX-009); absent in questions made before them. */
  named?: NamedInput[];
}

/** The named inputs a question can set by value (UI-SANDBOX-009). */
export const NAMED_KINDS = [
  { kind: "assetBeta", name: "Asset beta", unit: "" },
  { kind: "leverage", name: "Leverage", unit: "%" },
  { kind: "riskFree", name: "Risk-free rate", unit: "%" },
  { kind: "tamrp", name: "TAMRP", unit: "%" },
  { kind: "debtPremium", name: "Debt premium", unit: "%" },
  { kind: "classLife", name: "Asset class life", unit: "years" },
  { kind: "projectLife", name: "Project life", unit: "years" },
  { kind: "commissioning", name: "Project commissioned in", unit: "FY" },
] as const;
export type NamedKind = (typeof NAMED_KINDS)[number]["kind"];
const WACC_KINDS: Partial<Record<NamedKind, keyof Omit<WaccInputs, "percentile">>> = { assetBeta: "assetBeta", leverage: "leverage", riskFree: "riskFree", tamrp: "tamrp", debtPremium: "debtPremium" };
export const isWaccKind = (k: NamedKind) => k in WACC_KINDS;

/** One named input as typed: what, which class or project (blank for a WACC input), and the value. */
export interface NamedInput {
  kind: NamedKind;
  target: string;
  value: string;
}

/** A named input in words: "Asset beta 0.60", "Leverage 30%", "Terminal over 30 years"; null until it is complete. */
export function namedWords(n: NamedInput): string | null {
  const v = clean(n.value).replace(/^FY/i, "");
  if (!v || !NUMBER.test(v)) return null;
  if (isWaccKind(n.kind)) {
    const k = NAMED_KINDS.find((x) => x.kind === n.kind)!;
    return `${k.name} ${v}${k.unit}`;
  }
  if (!n.target) return null;
  const c = namedChange(n);
  return c ? namedChangeLabel(c) : null;
}

/** A class life, project life or commissioning year as the run's change (CALC-NAMED-001); null for a WACC input or an unreadable one. */
function namedChange(n: NamedInput): NamedChange | null {
  const v = Number(clean(n.value).replace(/^FY/i, ""));
  if (!Number.isInteger(v) || v <= 0 || !n.target) return null;
  if (n.kind === "classLife") {
    const [group, cls] = n.target.includes(" / ") ? n.target.split(" / ") as [string, string] : [undefined, n.target];
    return { kind: "classLife", assetClass: cls, ...(group ? { classGroup: group } : {}), years: v };
  }
  if (n.kind === "projectLife") return { kind: "projectLife", project: n.target, years: v };
  if (n.kind === "commissioning") return { kind: "commissioning", project: n.target, fy: v };
  return null;
}

/**
 * The WACC build-up of a version as its parameters give it (CALC-NAMED-002): the calculator's record rows where kept,
 * else the Commission's airport inputs, its own Leverage and Tax rate, and, without a recorded risk-free rate, the
 * one its WACC implies. Rates are decimals. Null without a WACC.
 */
export function versionWaccInputs(raw: ModelState, version: string): { inputs: WaccInputs; basis: "post-tax" | "vanilla"; implied: boolean } | null {
  const t = raw.datasets.parameters;
  if (!t) return null;
  const pv = ownInputVersion(raw, version, "parameters") ?? version;
  let rows: ModelState["datasets"][string]["rows"];
  try {
    rows = raw.datasets.versions ? resolveVersion(t, raw.datasets.versions, pv).rows : t.rows.filter((r) => String(r[VERSION_COLUMN]) === pv);
  } catch {
    return null;
  }
  // Each parameter's undated row, else its earliest.
  const value = (name: string) => {
    const mine = rows.filter((r) => String(r.Parameter) === name && r.Value !== null && r.Value !== undefined && String(r.Value).trim() !== "");
    const undated = mine.find((r) => !r.Date);
    const first = [...mine].sort((a, b) => String(a.Date ?? "").localeCompare(String(b.Date ?? "")))[0];
    const r = undated ?? first;
    return r ? String(r.Value) : undefined;
  };
  const wacc = value("WACC");
  if (wacc === undefined) return null;
  const c = COMCOM_AIRPORTS;
  const rest = {
    debtPremium: value(RECORD.debtPremium) ?? c.debtPremium,
    debtIssuance: value(RECORD.debtIssuance) ?? c.debtIssuance,
    leverage: value("Leverage") ?? c.leverage,
    assetBeta: value(RECORD.assetBeta) ?? c.assetBeta,
    tamrp: value(RECORD.tamrp) ?? c.tamrp,
    corporateTax: value("Tax rate") ?? c.corporateTax,
    investorTax: value(RECORD.investorTax) ?? c.investorTax,
    standardError: value(RECORD.standardError) ?? c.standardError,
    percentile: Number(value(RECORD.percentile) ?? c.percentile),
  };
  const basis = value("Notional interest") === "1" ? "vanilla" : "post-tax";
  const recorded = value(RECORD.riskFree);
  try {
    const riskFree = recorded ?? impliedRiskFree(rest, wacc, basis).toString();
    return { inputs: { ...rest, riskFree }, basis, implied: recorded === undefined };
  } catch {
    return null;
  }
}

export interface WhatIfDraft {
  questions: Question[];
  nextId: number;
  /** Each question starts from the one before (UI-SANDBOX-008); off asks each of the version alone. */
  cumulative?: boolean;
}

export const emptyWhatIf = (): WhatIfDraft => ({ questions: [], nextId: 1 });

export const blankQuestion = (id: number): Question => ({ id, name: "", from: {}, scale: {}, wacc: "", cpi: "", more: emptyDraft(), named: [] });

const NUMBER = /^[+-]?\d+(\.\d+)?$/;
const clean = (t: string | undefined) => (t ?? "").trim().replace(/%$/, "").replace(/\s*(pts?|points?)$/i, "").trim();
const signed = (t: string) => (t.startsWith("-") ? `−${t.slice(1)}` : t.startsWith("+") ? t : `+${t}`);
const LABEL: Record<ScaleInput, string> = { traffic: "Traffic", opex: "Opex", capex: "Capex" };

/** The real versions of an input (UI-VER-001), in the versions list's order (UI-SANDBOX-003). */
export function inputVersions(raw: ModelState, dataset: string): string[] {
  const t = raw.datasets[dataset];
  if (!t?.columns.some((c) => c.name === VERSION_COLUMN)) return [];
  const own = new Set(t.rows.map((r) => String(r[VERSION_COLUMN])).filter((v) => inputName(raw, dataset, v) === v));
  const listed = (raw.datasets.versions?.rows ?? []).map((r) => String(r.Version));
  return [...listed.filter((v) => own.has(v)), ...[...own].filter((v) => !listed.includes(v)).sort()];
}

/**
 * The input version a priced version uses for a dataset: with pricings the one the pricing names, else the version
 * itself or its nearest parent holding rows of that input. Null when it cannot be told.
 */
export function ownInputVersion(raw: ModelState, version: string, dataset: string): string | null {
  try {
    const p = readPricings(raw)?.find((x) => x.name === version);
    if (p) { const v = inputVersionOf(p, dataset); return v === null ? null : inputName(raw, dataset, v); }
  } catch {
    return null;
  }
  const own = new Set((raw.datasets[dataset]?.rows ?? []).map((r) => String(r[VERSION_COLUMN])));
  const versions = raw.datasets.versions;
  if (!versions) return own.has(version) ? version : null;
  try {
    const nearest = [...versionChain(versions, version)].reverse().find((v) => own.has(v));
    return nearest === undefined ? null : inputName(raw, dataset, nearest);
  } catch {
    return null;
  }
}

/** A question's changes in words, e.g. "Traffic from High growth · Traffic −10% · WACC +1 pt". */
export function describeQuestion(q: Question, own: Partial<Record<SwapInput, string | null>> = {}): string {
  const parts: string[] = [];
  for (const s of SWAP_INPUTS) {
    const v = q.from[s.dataset]?.trim();
    if (v && v !== own[s.dataset]) parts.push(`${s.name} from ${v}`);
  }
  for (const s of SCALE_INPUTS) {
    const t = clean(q.scale[s]);
    if (t && NUMBER.test(t) && !new DecimalBase(t).isZero()) parts.push(`${LABEL[s]} ${signed(t)}%`);
  }
  for (const [k, w] of [["wacc", "WACC"], ["cpi", "CPI"]] as const) {
    const t = clean(q[k]);
    if (t && NUMBER.test(t) && !new DecimalBase(t).isZero()) parts.push(`${w} ${signed(t)} pt`);
  }
  for (const n of q.named ?? []) {
    const w = namedWords(n);
    if (w) parts.push(w);
  }
  const m = q.more;
  if (m.periods) parts.push("periods moved");
  if (Object.values(m.growth).some((g) => Object.values(g).some((x) => x.trim() !== ""))) parts.push("growth by year");
  if (m.capex.length) parts.push(`${m.capex.length} capex change${m.capex.length > 1 ? "s" : ""}`);
  if (m.tests.some((t) => Object.values(t.spend).some((x) => x.trim() !== ""))) parts.push(`${m.tests.length} test project${m.tests.length > 1 ? "s" : ""}`);
  return parts.join(" · ");
}

/**
 * UI-SANDBOX-003: the questions as runs of `version`: each one's mix (input versions other than the version's own
 * taken from the model before pricing, each % and points as an exact shift, then the sandbox draft's changes) and its
 * name (as typed, else its changes in words), with a plain problem for each box that cannot be read. A question that
 * changes nothing, or whose name is taken by the version or another question, is a problem.
 */
export function askedQuestions(raw: ModelState, version: string, ownPeriods: string, draft: WhatIfDraft): { asked: AskedQuestion[]; problems: string[] } {
  const problems: string[] = [];
  const asked: AskedQuestion[] = [];
  const own = Object.fromEntries(SWAP_INPUTS.map((s) => [s.dataset, ownInputVersion(raw, version, s.dataset)])) as Partial<Record<SwapInput, string | null>>;
  draft.questions.forEach((q, i) => {
    const words = describeQuestion(q, own);
    const typed = q.name.trim();
    let name = typed || words || `Question ${i + 1}`;
    // An automatic name already taken is numbered, "WACC −1 pt (2)"; only a typed name used twice is a problem.
    if (!typed) for (let n = 2; name === version || asked.some((a) => a.name === name); n++) name = `${words || `Question ${i + 1}`} (${n})`;
    const before = problems.length;
    const mix: RunMix = { base: version };
    const tables: NonNullable<RunMix["tables"]> = {};
    for (const s of SWAP_INPUTS) {
      const v = q.from[s.dataset]?.trim();
      if (!v || v === own[s.dataset]) continue;
      const t = raw.datasets[s.dataset];
      if (!t) { problems.push(`${name}: the model has no ${s.name.toLowerCase()} input`); continue; }
      try {
        const rows = raw.datasets.versions ? resolveVersion(t, raw.datasets.versions, v).rows : t.rows.filter((r) => String(r[VERSION_COLUMN]) === v);
        tables[s.dataset] = { version: v, rows };
      } catch (e) {
        problems.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (Object.keys(tables).length) mix.tables = tables;
    const shift: NonNullable<RunMix["shift"]> = {};
    for (const s of SCALE_INPUTS) {
      const t = clean(q.scale[s]);
      if (!t) continue;
      if (!NUMBER.test(t)) { problems.push(`${name}: ${LABEL[s].toLowerCase()} "${q.scale[s]}" is not a percentage`); continue; }
      const f = new DecimalBase(t).dividedBy(100);
      if (f.lt(-1)) { problems.push(`${name}: ${LABEL[s].toLowerCase()} cannot fall by more than 100%`); continue; }
      if (!f.isZero()) shift[s] = f.toString();
    }
    for (const [k, w] of [["wacc", "WACC"], ["cpi", "CPI"]] as const) {
      const t = clean(q[k]);
      if (!t) continue;
      if (!NUMBER.test(t)) { problems.push(`${name}: ${w} "${q[k]}" is not a number of percentage points`); continue; }
      const f = new DecimalBase(t).dividedBy(100);
      if (!f.isZero()) shift[k] = f.toString();
    }
    // Named inputs by value (UI-SANDBOX-009): a WACC build-up input moves the WACC by what the build-up says; leverage
    // is also set as the version's Leverage; lives and commissioning years go to the run as named changes.
    const named: NamedChange[] = [];
    let waccBase: ReturnType<typeof versionWaccInputs> | undefined;
    for (const n of q.named ?? []) {
      const kind = NAMED_KINDS.find((k) => k.kind === n.kind)!;
      const t = clean(n.value).replace(/^FY/i, "");
      if (!t) continue;
      if (!NUMBER.test(t)) { problems.push(`${name}: ${kind.name.toLowerCase()} "${n.value}" is not a number`); continue; }
      const input = WACC_KINDS[n.kind];
      if (input) {
        waccBase = waccBase === undefined ? versionWaccInputs(raw, version) : waccBase;
        if (!waccBase) { problems.push(`${name}: ${version} has no WACC in its parameters to change`); continue; }
        const v = kind.unit === "%" ? new DecimalBase(t).dividedBy(100).toString() : t;
        try {
          const d = waccChange(waccBase.inputs, input, v, waccBase.basis);
          if (!d.isZero()) shift.wacc = new DecimalBase(shift.wacc ?? "0").plus(d.toString()).toString();
          if (n.kind === "leverage") mix.switch = { names: ["Leverage"], values: { Leverage: v } };
        } catch (e) {
          problems.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
        }
        continue;
      }
      if (!n.target) { problems.push(`${name}: pick the ${n.kind === "classLife" ? "asset class" : "project"} for ${kind.name.toLowerCase()}`); continue; }
      const c = namedChange(n);
      if (!c) { problems.push(`${name}: ${kind.name.toLowerCase()} "${n.value}" must be a whole number${n.kind === "commissioning" ? " year, e.g. 2031" : " of years"}`); continue; }
      named.push(c);
    }
    if (named.length) mix.named = named;
    if (Object.keys(shift).length) mix.shift = shift;
    const { changes, problems: more } = draftChanges(q.more, ownPeriods);
    problems.push(...more.map((p) => `${name}: ${p}`));
    if (changes.pricingPeriods !== undefined) mix.pricing = { pricingPeriods: changes.pricingPeriods };
    if (changes.growth.length) mix.growth = changes.growth;
    if (changes.capex.length) mix.capex = changes.capex;
    if (changes.testProjects.length) mix.testProjects = changes.testProjects;
    if (problems.length > before) return;
    if (Object.keys(mix).length === 1) { problems.push(`${name}: change something, or remove the question`); return; }
    if (name === version || asked.some((a) => a.name === name)) { problems.push(`Questions need different names: "${name}" is used twice`); return; }
    asked.push({ name, mix, id: q.id });
  });
  return { asked, problems };
}

/** A ready-made question (UI-SANDBOX-003): what its button says and the question it adds. */
export interface Preset {
  label: string;
  make: (id: number) => Question;
}

const preset = (label: string, set: Partial<Question>): Preset => ({ label, make: (id) => ({ ...blankQuestion(id), ...set }) });

/** The ready-made questions: passengers, WACC, capex and opex up and down. */
export const PRESETS: Preset[] = [
  preset("Traffic −10%", { scale: { traffic: "-10" } }),
  preset("Traffic +10%", { scale: { traffic: "10" } }),
  preset("WACC −1 pt", { wacc: "-1" }),
  preset("WACC +1 pt", { wacc: "1" }),
  preset("Capex −20%", { scale: { capex: "-20" } }),
  preset("Capex +20%", { scale: { capex: "20" } }),
  preset("Opex +10%", { scale: { opex: "10" } }),
  preset("CPI +1 pt", { cpi: "1" }),
];

/**
 * The sensitivities (UI-SANDBOX-005): WACC and CPI a point down and up, traffic 10% down and up, capex 20% down and up
 * and opex 10% down and up, each its own question.
 */
export const SENSITIVITIES: Preset[] = [
  preset("WACC −1 pt", { wacc: "-1" }),
  preset("WACC +1 pt", { wacc: "1" }),
  preset("CPI −1 pt", { cpi: "-1" }),
  preset("CPI +1 pt", { cpi: "1" }),
  preset("Traffic −10%", { scale: { traffic: "-10" } }),
  preset("Traffic +10%", { scale: { traffic: "10" } }),
  preset("Capex −20%", { scale: { capex: "-20" } }),
  preset("Capex +20%", { scale: { capex: "20" } }),
  preset("Opex −10%", { scale: { opex: "-10" } }),
  preset("Opex +10%", { scale: { opex: "10" } }),
];

/**
 * UI-SANDBOX-003: the questions a button would add, less any the draft already asks with the same changes, so a
 * ready-made question clicked twice is added once.
 */
export function newQuestions(draft: WhatIfDraft, qs: readonly Question[]): Question[] {
  const asked = new Set(draft.questions.map((q) => describeQuestion({ ...q, name: "" })));
  return qs.filter((q) => !asked.has(describeQuestion(q)));
}

/** UI-SANDBOX-005: the sensitivities as questions numbered from `id`, leaving out any the draft already asks (same changes). */
export function sensitivityQuestions(draft: WhatIfDraft, id: number): Question[] {
  const asked = new Set(draft.questions.map((q) => describeQuestion(q)));
  return SENSITIVITIES.filter((p) => !asked.has(p.label)).map((p, i) => p.make(id + i));
}

/** UI-SANDBOX-003: one question per other version of an input ("every other traffic version"), numbered from `id`. */
export function everyVersion(raw: ModelState, version: string, dataset: SwapInput, id: number): Question[] {
  const own = ownInputVersion(raw, version, dataset);
  return inputVersions(raw, dataset).filter((v) => v !== own).map((v, i) => ({ ...blankQuestion(id + i), from: { [dataset]: v } }));
}

/**
 * UI-SANDBOX-008: the questions run cumulatively, each starting from the one before: question k's mix holds the
 * changes of questions 1 to k. A later question's input version replaces an earlier one's (and the % or points an
 * earlier question moved that input by, since they applied to the input it replaces); % changes of the same input
 * compound ((1 + a) x (1 + b) - 1), WACC and CPI points add, a later pricing periods choice wins, and growth rates,
 * capex edits and test projects follow on in order. Names are kept.
 */
export function cumulativeQuestions(asked: readonly AskedQuestion[]): AskedQuestion[] {
  const out: AskedQuestion[] = [];
  let acc: RunMix = { base: asked[0]?.mix.base ?? "" };
  for (const q of asked) {
    const m = q.mix;
    const tables = { ...(acc.tables ?? {}), ...(m.tables ?? {}) };
    const shift: NonNullable<RunMix["shift"]> = { ...(acc.shift ?? {}) };
    // A swapped input drops the earlier moves of it.
    for (const d of Object.keys(m.tables ?? {})) {
      if (d === "parameters") { delete shift.wacc; delete shift.cpi; }
      else delete shift[d as ScaleInput];
    }
    for (const [k, v] of Object.entries(m.shift ?? {}) as [keyof NonNullable<RunMix["shift"]>, string][]) {
      const before = shift[k];
      if (before === undefined) shift[k] = v;
      else if (k === "wacc" || k === "cpi") shift[k] = new DecimalBase(before).plus(v).toString();
      else shift[k] = new DecimalBase(before).plus(1).times(new DecimalBase(v).plus(1)).minus(1).toString();
    }
    const next: RunMix = { base: m.base };
    if (Object.keys(tables).length) next.tables = tables;
    if (Object.keys(shift).length) next.shift = shift;
    const pricing = m.pricing ?? acc.pricing;
    if (pricing) next.pricing = pricing;
    // A later leverage replaces an earlier one.
    const sw = m.switch ?? acc.switch;
    if (sw) next.switch = sw;
    for (const k of ["growth", "capex", "testProjects", "named"] as const) {
      const list = [...((acc[k] as unknown[] | undefined) ?? []), ...((m[k] as unknown[] | undefined) ?? [])];
      if (list.length) (next as Record<string, unknown>)[k] = list;
    }
    acc = next;
    out.push({ ...q, mix: next });
  }
  return out;
}
