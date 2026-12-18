/**
 * Audience share files. A share file holds only what one audience may see, cut from the full model's results, and
 * is signed with the airport's key so the receiver can check who made it and that nothing was changed.
 *
 * Restriction comes from what the file contains: each audience has a fixed list of tables and the columns kept from
 * each. A column not on the list is never written. Dropping a dimension column (an asset, a cost centre) adds up the
 * rows that differ only in it, so an airline sees assets by class and opex by pool, not line by line.
 *
 * Signing uses Web Crypto ECDSA P-256 with SHA-256. The file carries the public key and its key id (a SHA-256
 * fingerprint); the receiver compares the key id with the one the airport gave them by another route. Nothing is sent
 * anywhere.
 */
import DecimalBase from "decimal.js";
import type { Question } from "../contracts/questions.js";
import { isFreeChart, isSection, isText, type ChartSpec, type KeyChart, type KeySection } from "../contracts/chart.js";
import type { Cell, Table } from "../contracts/table.js";

/** Sums of rows added up in a share file: wide enough that a sum of model decimals is exact. */
const Decimal = DecimalBase.clone({ precision: 80, toExpNeg: -40, toExpPos: 40 });
type Decimal = InstanceType<typeof Decimal>;

export const SHARE_FORMAT = "aero-share";
export const SHARE_FORMAT_VERSION = 1;

/**
 * Who a share file is for. A reviewer file (STO-REV-001) holds the whole model, cut to the chosen versions, and opens
 * read-only; the others hold only their audience's tables.
 */
export type Audience = "airline" | "published" | "reviewer";

/**
 * One table an audience may see: the columns kept, in order. `allFacts` also keeps every fact column. `only` keeps just
 * the rows whose column holds the value (an airline's own lines).
 */
interface TableView {
  table: string;
  keep: string[];
  allFacts?: boolean;
  only?: { column: string; value: string };
}

const ASSET_MONEY = ["Opening", "Additions", "Revaluation", "Depreciation", "Disposals", "Closing"];

/**
 * What each audience may see. Asset lines are in an airline view only when asked for. What each airline pays
 * (`airline_charges`) is in an airline view only for the airline it is made for, and only that airline's lines (STO-008).
 */
export function audienceTables(audience: Audience, options: { assetLines?: boolean; airline?: string } = {}): TableView[] {
  // A reviewer file carries the model itself, not result tables: it is recalculated on open.
  if (audience === "reviewer") return [];
  if (audience === "published") {
    return [
      { table: "published_charges", keep: ["Version", "FY", "Published charge", "Basis", "Components", "Price"] },
      { table: "prices", keep: ["Version", "Period", "FY", "Charge", "Basis", "Price"] },
      { table: "average_price", keep: ["Version", "FY", "Period", "Average price"] },
    ];
  }
  return [
    {
      table: "prices",
      keep: ["Version", "Period", "FY", "Charge", "Recovers", "Basis", "Price", "Revenue", "Revenue requirement", "Other revenue", "Volume", "Price index", "Tilt"],
    },
    { table: "published_charges", keep: ["Version", "FY", "Published charge", "Basis", "Components", "Price"] },
    { table: "average_price", keep: ["Version", "FY", "Period", "Average price", "Revenue", "Passengers"] },
    {
      table: "building_blocks",
      keep: ["Version", "FY", "End point", "Revenue requirement", "Opex", "Depreciation", "Revaluation", "Return on capital", "Tax", "Other revenue", "Opening asset value", "Closing asset value"],
    },
    { table: "charge_volumes", keep: ["Version", "FY", "Charge", "Recovers", "Basis", "Volume"] },
    // The airline assumptions page (STO-005, GRA-ASSUME-003): WACC and its parts, CPI, and how each class is depreciated.
    { table: "input:parameters", keep: ["Version", "FY", "Parameter", "Value", "Unit"] },
    { table: "input:asset_classes", keep: ["Class group", "Asset class", "Life years", "Method", "Revalued"] },
    {
      table: "asset_roll",
      keep: options.assetLines ? ["Version", "FY", "Asset", "Class group", "Asset class", "Pool", ...ASSET_MONEY] : ["Version", "FY", "Class group", "Asset class", ...ASSET_MONEY],
    },
    { table: "opex_forecast", keep: ["Version", "FY", "Date", "Pool"], allFacts: true },
    ...(options.airline
      ? [{ table: "airline_charges", keep: ["Version", "Period", "FY", "Airline", "Charge", "Basis", "Price", "Volume", "Paid"], only: { column: "Airline", value: options.airline } }]
      : []),
  ];
}

/** The content of a share file, before signing. */
export interface SharePayload {
  audience: Audience;
  /** The airport or model name, as the airport chose to show it. */
  airport: string;
  /** The versions shared; every row of every table is from one of these. */
  versions: string[];
  engineVersion: string;
  createdAt: string;
  tables: Table[];
  /** Questions on charts and their answers, when the airport chose to send its log (STO-QLOG-002). */
  questions?: Question[];
  /**
   * Key charts that can be drawn from the tables in the file (airline view only), in page order, with their notes and
   * the section headings that still hold a chart; or the chosen Key charts (reviewer).
   */
  charts: (ChartSpec | KeySection)[];
  /** A reviewer file only: the model, cut to the chosen versions, with no signing key or edit log (STO-REV-001). */
  model?: unknown;
}

export interface ShareRequest {
  audience: Audience;
  airport: string;
  /** The versions to share, e.g. ["Board"]. At least one. */
  versions: string[];
  engineVersion: string;
  createdAt: string;
  /** The question log to send with the file (STO-QLOG-002); left out when empty. */
  questions?: Question[];
  /** Key charts chosen to go with an airline view, in page order. */
  charts?: KeyChart[];
  /** Keep asset lines (not only classes) in an airline view. */
  assetLines?: boolean;
  /** A reviewer file only: the model to carry, already cut to the chosen versions. */
  model?: unknown;
  /** The airline an airline view is made for: its own lines of what each airline pays go in, no other airline's. */
  airline?: string;
}

const isBlank = (v: Cell | undefined) => v === null || v === undefined || v === "";

/** One table cut down to the kept columns and versions; rows that now look the same are added up. */
function cutTable(source: Table, view: TableView, versions: Set<string>): Table {
  const keep = source.columns.filter((c) => view.keep.includes(c.name) || (view.allFacts && c.role === "fact"));
  const facts = keep.filter((c) => c.role === "fact");
  const keys = keep.filter((c) => c.role !== "fact");
  const hasVersion = source.columns.some((c) => c.name === "Version");
  const groups = new Map<string, Record<string, Cell>[]>();
  for (const row of source.rows) {
    if (hasVersion && !versions.has(String(row.Version))) continue;
    if (view.only && String(row[view.only.column]) !== view.only.value) continue;
    const k = JSON.stringify(keys.map((c) => row[c.name] ?? null));
    const g = groups.get(k);
    if (g) g.push(row);
    else groups.set(k, [row]);
  }
  const rows: Record<string, Cell>[] = [];
  for (const g of groups.values()) {
    const out: Record<string, Cell> = {};
    for (const c of keys) out[c.name] = g[0]![c.name] ?? null;
    for (const c of facts) {
      if (g.length === 1) {
        out[c.name] = g[0]![c.name] ?? null;
        continue;
      }
      const vals = g.map((r) => r[c.name]).filter((v) => !isBlank(v));
      if (!vals.length) out[c.name] = null;
      else {
        const total = vals.reduce<Decimal>((t, v) => t.plus(new Decimal(String(v))), new Decimal(0));
        out[c.name] = c.type === "integer" ? total.toNumber() : total.toString();
      }
    }
    rows.push(out);
  }
  const names = new Set(keep.map((c) => c.name));
  const hierarchies = (source.hierarchies ?? []).filter((h) => h.levels.every((l) => names.has(l)));
  return { name: source.name, columns: keep, rows, ...(hierarchies.length ? { hierarchies } : {}) };
}

/** Whether a chart can be drawn from the share file's tables and versions alone. */
function chartFits(chart: ChartSpec, tables: Map<string, Table>, versions: Set<string>): boolean {
  const t = tables.get(chart.node);
  if (!t) return false;
  const cols = new Set(t.columns.map((c) => c.name));
  const used = [chart.measure, chart.x, ...(chart.series ? [chart.series] : []), ...Object.keys(chart.filters ?? {})];
  if (!used.every((c) => cols.has(c))) return false;
  if (chart.drill && !(t.hierarchies ?? []).some((h) => h.name === chart.drill!.hierarchy)) return false;
  const others = [chart.baseline, chart.compare?.baseline, chart.options?.beside?.versions ?? []].flat().filter((v): v is string => !!v);
  return others.every((v) => versions.has(v));
}

/**
 * Build the content of a share file for one audience from the full model's results (node id to result Table).
 * Returns the payload and the titles of chosen charts left out because the file cannot draw them.
 */
export function buildShare(results: Record<string, Table>, req: ShareRequest): { payload: SharePayload; leftOut: string[] } {
  if (!req.versions.length) throw new Error("Choose at least one version to share");
  const versions = new Set(req.versions);
  const tables = new Map<string, Table>();
  for (const view of audienceTables(req.audience, { assetLines: req.assetLines === true, ...(req.airline ? { airline: req.airline } : {}) })) {
    const t = results[view.table];
    if (t) tables.set(view.table, cutTable(t, view, versions));
  }
  // Free charts go in only when the file can draw them. Ready-made views read results the file does not carry, so they
  // never go in. A heading goes in only when a chart under it does.
  const chosen = req.audience === "airline" ? (req.charts ?? []) : [];
  const charts: (ChartSpec | KeySection)[] = [];
  if (req.audience === "reviewer") {
    // A reviewer file recalculates the whole model, so every chosen chart can be drawn.
    for (const c of req.charts ?? []) if (isSection(c) || isFreeChart(c)) charts.push(c);
  } else {
    let heading: KeySection | null = null;
    for (const c of chosen) {
      if (isSection(c)) heading = c;
      else if (isFreeChart(c) && chartFits(c, tables, versions)) {
        if (heading) charts.push(heading);
        heading = null;
        charts.push(c);
      }
    }
  }
  const kept = new Set(charts.map((c) => c.id));
  // Text slides are not charts: a share file never carries them, and they are not named as charts left out.
  const leftOut = (req.charts ?? []).filter((c) => !isSection(c) && !isText(c) && !kept.has(c.id)).map((c) => c.title);
  if (req.audience === "reviewer" && req.model === undefined) throw new Error("A reviewer file needs the model");
  return {
    payload: {
      audience: req.audience,
      airport: req.airport,
      versions: [...req.versions],
      engineVersion: req.engineVersion,
      createdAt: req.createdAt,
      tables: [...tables.values()],
      charts,
      ...(req.questions?.length ? { questions: req.questions.map((q) => ({ ...q })) } : {}),
      ...(req.audience === "reviewer" ? { model: req.model } : {}),
    },
    leftOut,
  };
}

/* ---------- Signing ---------- */

const ECDSA = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIGN = { name: "ECDSA", hash: "SHA-256" } as const;
const enc = new TextEncoder();
const toB64 = (b: Uint8Array) => {
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s);
};
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** The public part of a P-256 key, as JWK. */
export interface PublicKeyJwk {
  kty: "EC";
  crv: "P-256";
  x: string;
  y: string;
}

const publicPart = (jwk: JsonWebKey): PublicKeyJwk => {
  if (jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.x || !jwk.y) throw new Error("Not a P-256 signing key");
  return { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y };
};

/** The key id: SHA-256 of the public key's JWK (fields in a fixed order), as hex. The receiver checks this. */
export async function keyId(jwk: JsonWebKey): Promise<string> {
  const p = publicPart(jwk);
  const text = JSON.stringify({ crv: p.crv, kty: p.kty, x: p.x, y: p.y });
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text)));
  return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A new airport signing key. Keep `privateKey` secret (e.g. in the encrypted save file); give out `keyId`. */
export async function generateSigningKey(): Promise<{ privateKey: JsonWebKey; publicKey: PublicKeyJwk; keyId: string }> {
  const pair = (await crypto.subtle.generateKey(ECDSA, true, ["sign", "verify"])) as CryptoKeyPair;
  const privateKey = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const publicKey = publicPart(await crypto.subtle.exportKey("jwk", pair.publicKey));
  return { privateKey, publicKey, keyId: await keyId(publicKey) };
}

export interface ShareFile {
  format: typeof SHARE_FORMAT;
  formatVersion: number;
  audience: Audience;
  signature: { name: "ECDSA"; namedCurve: "P-256"; hash: "SHA-256"; keyId: string; publicKey: PublicKeyJwk; value: string };
  /** The payload as JSON text, exactly as signed. */
  content: string;
}

/** Sign a share payload with the airport's private key (JWK), giving the share file's text. */
export async function signShare(payload: SharePayload, privateKey: JsonWebKey): Promise<string> {
  const publicKey = publicPart(privateKey);
  const key = await crypto.subtle.importKey("jwk", privateKey, ECDSA, false, ["sign"]);
  const content = JSON.stringify(payload);
  const sig = new Uint8Array(await crypto.subtle.sign(SIGN, key, enc.encode(content)));
  const file: ShareFile = {
    format: SHARE_FORMAT,
    formatVersion: SHARE_FORMAT_VERSION,
    audience: payload.audience,
    signature: { name: "ECDSA", namedCurve: "P-256", hash: "SHA-256", keyId: await keyId(publicKey), publicKey, value: toB64(sig) },
    content,
  };
  return JSON.stringify(file, null, 1);
}

/**
 * Open a share file: refuse it unless the signature checks against the key it names, and, when `trustedKeyId` is
 * given, unless that key is the one the airport gave out. Returns the payload and the signer's key id.
 */
export async function verifyShare(text: string, trustedKeyId?: string): Promise<{ payload: SharePayload; keyId: string }> {
  let file: ShareFile;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error("This is not a share file");
  }
  if (file?.format !== SHARE_FORMAT || typeof file.content !== "string" || !file.signature) throw new Error("This is not a share file");
  if (file.formatVersion > SHARE_FORMAT_VERSION) throw new Error("This share file was made by a newer version of the app");
  const id = await keyId(file.signature.publicKey);
  if (id !== file.signature.keyId) throw new Error("The share file's key id does not match its key");
  if (trustedKeyId !== undefined && id !== trustedKeyId.toLowerCase()) throw new Error("This share file was not signed by the expected key");
  const key = await crypto.subtle.importKey("jwk", file.signature.publicKey, ECDSA, false, ["verify"]);
  let ok = false;
  try {
    ok = await crypto.subtle.verify(SIGN, key, fromB64(file.signature.value) as BufferSource, enc.encode(file.content) as BufferSource);
  } catch {
    ok = false;
  }
  if (!ok) throw new Error("The share file's signature does not check: it has been changed or was not signed with this key");
  const payload = JSON.parse(file.content) as SharePayload;
  if (payload.audience !== file.audience) throw new Error("The share file's audience does not match its content");
  return { payload, keyId: id };
}
