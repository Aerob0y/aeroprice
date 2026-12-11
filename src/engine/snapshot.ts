/**
 * Engine snapshots (ENG-022): the engine's cached results written out as compressed bytes, so a model that has not
 * changed opens without being recalculated. Each entry keeps the node's input hash, so a later engine reuses it only
 * when the node's inputs, settings, version and upstream results are exactly as they were (ENG-005); anything else
 * runs again. The bytes hold model results, so they are only shipped for the fictional bundled demos (UI-005).
 *
 * Layout: gzip of JSON `{ format: 1, nodes: [...] }`, each table stored by column (much smaller than rows).
 */
import { Table, type Cell } from "../contracts/table.js";

export interface SnapshotEntry {
  id: string;
  inputHash: string;
  outputHash: string;
  table: Table;
}

const SNAPSHOT_FORMAT = 1;

interface StoredNode {
  id: string;
  inputHash: string;
  outputHash: string;
  name: string;
  columns: Table["columns"];
  hierarchies?: Table["hierarchies"];
  rows: number;
  data: Cell[][];
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

export async function encodeSnapshot(entries: readonly SnapshotEntry[]): Promise<Uint8Array> {
  const nodes: StoredNode[] = entries.map(({ id, inputHash, outputHash, table }) => {
    const stored: StoredNode = {
      id,
      inputHash,
      outputHash,
      name: table.name,
      columns: table.columns,
      rows: table.rows.length,
      data: table.columns.map((c) => table.rows.map((r) => r[c.name] ?? null)),
    };
    if (table.hierarchies) stored.hierarchies = table.hierarchies;
    return stored;
  });
  return pipe(new TextEncoder().encode(JSON.stringify({ format: SNAPSHOT_FORMAT, nodes })), new CompressionStream("gzip"));
}

/** Read snapshot bytes back into entries. Throws on bytes that are not a snapshot of this format. */
export async function decodeSnapshot(bytes: Uint8Array): Promise<SnapshotEntry[]> {
  const parsed = JSON.parse(new TextDecoder().decode(await pipe(bytes, new DecompressionStream("gzip")))) as { format?: number; nodes?: StoredNode[] };
  if (parsed.format !== SNAPSHOT_FORMAT || !Array.isArray(parsed.nodes)) throw new Error("Not an engine snapshot this version can read");
  return parsed.nodes.map((n) => {
    const names = n.columns.map((c) => c.name);
    const rows: Table["rows"] = new Array(n.rows);
    // Each row starts as a copy of one blank row, so all rows share a shape and are quick to build.
    const blank: Record<string, Cell> = Object.fromEntries(names.map((name) => [name, null]));
    for (let i = 0; i < n.rows; i++) {
      const row = { ...blank };
      for (let c = 0; c < names.length; c++) row[names[c]!] = n.data[c]![i] ?? null;
      rows[i] = row;
    }
    const table = Table.parse({ name: n.name, columns: n.columns, rows: [], ...(n.hierarchies ? { hierarchies: n.hierarchies } : {}) });
    table.rows = rows;
    return { id: n.id, inputHash: n.inputHash, outputHash: n.outputHash, table };
  });
}

/** Bytes as base64 text, and back (for snapshots carried inside a script or a JSON file). */
export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
