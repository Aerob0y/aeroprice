/**
 * A client's PowerPoint template for the pack (GRA-PACK-008): a .pptx or .potx read once, whose slide masters,
 * layouts, theme (colours and fonts), master pictures (the logo) and slide size the pack then uses instead of the
 * house style. The template's own slides are left out. Reading is the only async step (the browser's own inflate);
 * `buildPptx` then writes the pack with the template synchronously.
 */

export interface PackTemplate {
  /** Slide size in EMU. */
  width: number;
  height: number;
  /** The parts carried into the pack (masters, layouts, themes, their pictures and rels), by path. */
  parts: Map<string, Uint8Array>;
  /** Content type entries for the carried parts: Default by extension, Override by part name. */
  defaults: Map<string, string>;
  overrides: Map<string, string>;
  /** The slide masters, in order: their id in presentation.xml and their path. */
  masters: { id: string; target: string }[];
  /** The presentation's theme path, if it names one. */
  theme: string | null;
  /** presentation.xml's default text style, carried as is. */
  defaultTextStyle: string;
  /** The layout pack slides use (a "Title Only" layout when there is one), as a path. */
  layout: string;
  /** The theme's heading and body fonts, for the pack's own text boxes. */
  fonts: { major: string; minor: string };
}

/** Read a ZIP (stored or deflated entries) through its central directory: path to bytes. */
export async function unzipAsync(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error("This is not a PowerPoint file (no ZIP directory found).");
  const count = v.getUint16(end + 10, true);
  let at = v.getUint32(end + 16, true);
  const out = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let k = 0; k < count; k++) {
    if (v.getUint32(at, true) !== 0x02014b50) throw new Error("The PowerPoint file is damaged.");
    const method = v.getUint16(at + 10, true);
    const size = v.getUint32(at + 20, true);
    const nameLen = v.getUint16(at + 28, true), extraLen = v.getUint16(at + 30, true), commentLen = v.getUint16(at + 32, true);
    const local = v.getUint32(at + 42, true);
    const name = dec.decode(bytes.subarray(at + 46, at + 46 + nameLen));
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = bytes.subarray(start, start + size);
    if (!name.endsWith("/")) {
      if (method === 0) out.set(name, raw.slice());
      else if (method === 8) out.set(name, await inflate(raw));
      else throw new Error(`The PowerPoint file uses a compression this app cannot read (${name}).`);
    }
    at += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

async function inflate(raw: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([raw as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const text = (b: Uint8Array | undefined) => (b ? new TextDecoder().decode(b) : "");
const attr = (tag: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? null;

/** The relationships of a part: id, type (last word) and target, resolved against the part's folder. */
function relsOf(files: Map<string, Uint8Array>, part: string): { id: string; type: string; target: string; external: boolean }[] {
  const slash = part.lastIndexOf("/");
  const dir = part.slice(0, slash + 1), base = part.slice(slash + 1);
  const xml = text(files.get(`${dir}_rels/${base}.rels`));
  return [...xml.matchAll(/<Relationship\b[^>]*>/g)].map((m) => {
    const t = m[0];
    const target = attr(t, "Target") ?? "";
    const external = attr(t, "TargetMode") === "External";
    return { id: attr(t, "Id") ?? "", type: (attr(t, "Type") ?? "").split("/").pop() ?? "", target: external ? target : resolve(dir, target), external };
  });
}

function resolve(dir: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = (dir + target).split("/");
  const out: string[] = [];
  for (const p of parts) { if (p === "..") out.pop(); else if (p !== "." && p !== "") out.push(p); }
  return out.join("/");
}

/**
 * Read a template (GRA-PACK-008). Carries the slide masters the presentation names, every part they reach through
 * their relationships (layouts, themes, pictures), never the template's slides, notes or charts.
 */
export async function readTemplate(bytes: Uint8Array): Promise<PackTemplate> {
  const files = await unzipAsync(bytes);
  const pres = text(files.get("ppt/presentation.xml"));
  if (!pres) throw new Error("This file has no presentation in it: load a PowerPoint .pptx or .potx.");
  const presRels = relsOf(files, "ppt/presentation.xml");
  const byId = new Map(presRels.map((r) => [r.id, r]));
  const masters = [...pres.matchAll(/<p:sldMasterId\b[^>]*>/g)].flatMap((m) => {
    const rid = attr(m[0], "r:id"), id = attr(m[0], "id");
    const r = rid ? byId.get(rid) : undefined;
    return r && id ? [{ id, target: r.target }] : [];
  });
  if (!masters.length) throw new Error("This template has no slide master.");
  const size = /<p:sldSz\b[^>]*>/.exec(pres)?.[0] ?? "";
  const width = Number(attr(size, "cx") ?? 12192000), height = Number(attr(size, "cy") ?? 6858000);
  const theme = presRels.find((r) => r.type === "theme")?.target ?? null;
  // Every part reachable from the masters (and the presentation's theme), skipping slides and their kin.
  const keep = new Set<string>();
  const skip = /^(slide|notesSlide|notesMaster|handoutMaster|chart|package|oleObject|comments)$/;
  const visit = (part: string) => {
    if (keep.has(part) || !files.has(part)) return;
    keep.add(part);
    for (const r of relsOf(files, part)) if (!r.external && !skip.test(r.type)) visit(r.target);
  };
  for (const m of masters) visit(m.target);
  if (theme) visit(theme);
  const parts = new Map<string, Uint8Array>();
  for (const p of keep) {
    parts.set(p, files.get(p)!);
    const slash = p.lastIndexOf("/");
    const relPath = `${p.slice(0, slash + 1)}_rels/${p.slice(slash + 1)}.rels`;
    if (files.has(relPath)) parts.set(relPath, files.get(relPath)!);
  }
  const types = text(files.get("[Content_Types].xml"));
  const defaults = new Map([...types.matchAll(/<Default\b[^>]*>/g)].map((m) => [attr(m[0], "Extension")!.toLowerCase(), attr(m[0], "ContentType")!] as [string, string]));
  const overrides = new Map([...types.matchAll(/<Override\b[^>]*>/g)].map((m) => [attr(m[0], "PartName")!.replace(/^\//, ""), attr(m[0], "ContentType")!] as [string, string]).filter(([p]) => parts.has(p)));
  // The layout for pack slides: the first master's "Title Only" layout, else its first layout with a title.
  const layouts = relsOf(files, masters[0]!.target).filter((r) => r.type === "slideLayout").map((r) => r.target);
  const typeOf = (l: string) => attr(/<p:sldLayout\b[^>]*>/.exec(text(files.get(l)))?.[0] ?? "", "type");
  const layout = layouts.find((l) => typeOf(l) === "titleOnly") ?? layouts.find((l) => /<p:ph\b[^>]*type="(title|ctrTitle)"/.test(text(files.get(l)))) ?? layouts[0];
  if (!layout) throw new Error("This template's slide master has no layouts.");
  const themeXml = text(files.get(theme ?? "")) || text(files.get(relsOf(files, masters[0]!.target).find((r) => r.type === "theme")?.target ?? ""));
  const font = (kind: string) => new RegExp(`<a:${kind}Font>\\s*<a:latin typeface="([^"]*)"`).exec(themeXml)?.[1] ?? "";
  const defaultTextStyle = /<p:defaultTextStyle>[\s\S]*?<\/p:defaultTextStyle>/.exec(pres)?.[0] ?? "";
  return { width, height, parts, defaults, overrides, masters, theme, defaultTextStyle, layout, fonts: { major: font("major") || "Calibri", minor: font("minor") || "Calibri" } };
}
