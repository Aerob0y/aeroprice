/**
 * Share files from the Data menu (UI-SHARE-001 to 003): what the share dialog offers, the file's name, and the
 * preview. The preview is drawn from the share file's own content, by the same function the receiver's viewer uses,
 * so what the airport previews is exactly what the receiver sees. Pure, so it can be tested without a browser.
 */
import { REFERENCE_RESULTS } from "../graphing/referenceChecks.js";
import { isSection, type ChartSpec } from "../contracts/chart.js";
import type { Cell, Table } from "../contracts/table.js";
import type { Audience, SharePayload } from "../storage/share.js";
import type { Question } from "../contracts/questions.js";
import { ASSUMPTION_TABLES } from "../graphing/assumptions.js";
import { toModelState, type AppState } from "../state/app.js";
import { PRICINGS } from "../calc/pricings.js";
import { pricingsOf } from "./pricings.js";
import { versionColumnName } from "../inputs/marking.js";
import { versionChain } from "../calc/versions.js";
import { nodeTitle } from "./names.js";
import { defaultVersionPick } from "./story.js";

/** The results a share file is cut from that the engine sends only when asked (ENG-026): the asset roll-forward. */
export const SHARE_DEMANDS = ["asset_roll"];

/** The words for each audience, in the dialog and the viewer. */
export const AUDIENCE_NAMES: Record<Audience, { title: string; note: string }> = {
  airline: {
    title: "Airline share file",
    note: "Prices, revenue and volumes per charge, the revenue requirement by block, assets by class and opex by pool, with the charts you choose.",
  },
  published: {
    title: "Published prices file",
    note: "Published charges, the price of each charge and the average price per passenger. No charts.",
  },
  reviewer: {
    title: "Reviewer file",
    note: "The whole model for the chosen versions, opened read-only with every story tab: no Data, Settings, edits or saving.",
  },
};

/**
 * The Key charts an airline file can carry: free charts only (a ready-made story view is drawn from the full model,
 * which the file does not hold).
 */
export function shareableCharts(charts: readonly unknown[]): ChartSpec[] {
  return charts.filter((c): c is ChartSpec => !!c && typeof c === "object" && typeof (c as ChartSpec).node === "string" && typeof (c as ChartSpec).measure === "string");
}

/** The versions a share can hold (those with prices), and the one ticked when the dialog opens: the base case. */
export function shareVersions(results: Readonly<Record<string, Table>>, versions: Table | undefined): { all: string[]; first: string[] } {
  const all = [...new Set((results.prices?.rows ?? []).map((r) => String(r.Version)))];
  const { version } = defaultVersionPick(versions, all);
  return { all, first: version ? [version] : [] };
}

/** The download name: "<airport> airline 2026-12-13.aeroshare". */
export function shareFileName(airport: string, audience: Audience, createdAt: string): string {
  const name = airport.replace(/[^\w -]+/g, "").trim() || "model";
  return `${name} ${audience} ${createdAt.slice(0, 10)}.aeroshare`;
}

/** One table as the viewer shows it. */
export interface PreviewTable {
  name: string;
  title: string;
  columns: string[];
  rows: Cell[][];
}

/** Everything the receiver sees, in the order shown. */
export interface SharePreview {
  title: string;
  airport: string;
  versions: string[];
  createdAt: string;
  tables: PreviewTable[];
  charts: ChartSpec[];
  /** A reviewer file: the datasets it carries (it opens as the whole model, not as tables). */
  datasets?: string[];
  /** The versions whose airline assumptions page the file can draw (UI-SHARE-005): an airline file holding the parameters. */
  assumptions: string[];
  /** The question log the airport sent with the file, oldest first (STO-QLOG-002, UI-SHARE-005); empty when none. */
  questions: Question[];
}

/**
 * The share dialog's choice to send the question log (UI-SHARE-006): offered for an airline or reviewer file when the
 * log has any questions, unticked to start; null when not offered.
 */
export function questionLogOffer(audience: Audience, questions: readonly Question[]): string | null {
  if (audience === "published" || !questions.length) return null;
  const answered = questions.filter((q) => q.answer?.trim()).length;
  return `Include the question log (${questions.length} question${questions.length === 1 ? "" : "s"}, ${answered} answered)`;
}

/** What a share file shows its receiver, read only from the file's content (UI-SHARE-002). */
export function sharePreview(payload: SharePayload): SharePreview {
  return {
    title: AUDIENCE_NAMES[payload.audience].title,
    airport: payload.airport,
    versions: [...payload.versions],
    createdAt: payload.createdAt,
    tables: payload.tables.map((t) => ({
      name: t.name,
      title: nodeTitle(t.name),
      columns: t.columns.map((c) => c.name),
      rows: t.rows.map((r) => t.columns.map((c) => r[c.name] ?? null)),
    })),
    charts: payload.charts.filter((c): c is ChartSpec => !isSection(c)),
    assumptions: payload.audience === "airline" && payload.tables.some((t) => t.name === ASSUMPTION_TABLES[0]) ? [...payload.versions] : [],
    questions: (payload.questions ?? []).map((q) => ({ ...q })),
    ...(payload.audience === "reviewer" ? { datasets: Object.keys((payload.model as { sources?: object } | undefined)?.sources ?? {}).sort() } : {}),
  };
}

/**
 * The model a reviewer file carries (STO-REV-001): the chosen versions and the versions they inherit from, every
 * other version's rows taken out of every versioned dataset (rows with no version, shared by all, stay); their saved
 * scenarios; the chosen Key charts; settings as they are. No edit log and no signing key. With pricings, the chosen
 * pricings and the input versions they use.
 */
export function reviewerModel(state: AppState, versionsTable: Table | undefined, versions: string[], charts: ChartSpec[], name = state.name): AppState {
  // With pricings (CALC-PRICING-002) the chosen versions are pricings: the file keeps those pricings and every input
  // version they use, with the versions those inherit from.
  const raw = state.sources[PRICINGS] ? toModelState(state).raw : null;
  const pricings = raw ? pricingsOf(raw)?.filter((p) => versions.includes(p.name)) ?? null : null;
  const used = pricings ? [...new Set(pricings.flatMap((p) => [p.other, ...Object.values(p.from)].filter((v): v is string => v !== null)))] : versions;
  const table = pricings ? raw!.datasets.versions : versionsTable;
  const keep = new Set(used.flatMap((v) => (table ? versionChain(table, v) : [v])));
  const sources: AppState["sources"] = {};
  for (const [dataset, src] of Object.entries(state.sources)) {
    // Another model's figures are only for the check on this computer (STO-REFCHK-001).
    if (dataset === REFERENCE_RESULTS) continue;
    if (dataset === PRICINGS && pricings) {
      const header = (src.raw[0] ?? []).map((h) => h.trim());
      const [at, cw] = [header.indexOf("Pricing"), header.indexOf("Compare with")];
      const rows = src.raw.slice(1).filter((r) => versions.includes((r[at] ?? "").trim())).map((r) => (cw >= 0 && !versions.includes((r[cw] ?? "").trim()) ? r.map((c, i) => (i === cw ? "" : c)) : r));
      sources[dataset] = { ...src, raw: [src.raw[0] ?? [], ...rows] };
      continue;
    }
    const name = versionColumnName(src.marking);
    const col = name === undefined ? -1 : (src.raw[0] ?? []).findIndex((h) => h.trim() === name);
    const rows = col < 0 ? src.raw.slice(1) : src.raw.slice(1).filter((r) => {
      const v = (r[col] ?? "").trim();
      return v === "" || keep.has(v);
    });
    sources[dataset] = { ...src, raw: [src.raw[0] ?? [], ...rows] };
  }
  const scenarios = Object.fromEntries(Object.entries(state.scenarios).filter(([v]) => keep.has(v)));
  return { name, sources, settings: { ...state.settings }, scenarios, charts: [...charts], log: [], ...(state.reasons ? { reasons: { ...state.reasons } } : {}) };
}

/**
 * Put the airport's signing key on every state in the Undo history (STO-SIGNKEY-001), so undoing an edit never drops the key
 * and every later share file is signed with the same key id.
 */
export function withSigningKey<S extends { signingKey?: unknown }>(history: readonly S[], key: NonNullable<S["signingKey"]>): S[] {
  return history.map((s) => ({ ...s, signingKey: key }));
}
