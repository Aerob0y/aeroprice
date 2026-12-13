/**
 * Share files from the Data menu (UI-SHARE-001 to 003): what the share dialog offers, the file's name, and the
 * preview. The preview is drawn from the share file's own content, by the same function the receiver's viewer uses,
 * so what the airport previews is exactly what the receiver sees. Pure, so it can be tested without a browser.
 */
import type { ChartSpec } from "../contracts/chart.js";
import type { Cell, Table } from "../contracts/table.js";
import type { Audience, SharePayload } from "../storage/share.js";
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
    charts: payload.charts,
  };
}

/**
 * Put the airport's signing key on every state in the Undo history (STO-SIGNKEY-001), so undoing an edit never drops the key
 * and every later share file is signed with the same key id.
 */
export function withSigningKey<S extends { signingKey?: unknown }>(history: readonly S[], key: NonNullable<S["signingKey"]>): S[] {
  return history.map((s) => ({ ...s, signingKey: key }));
}
