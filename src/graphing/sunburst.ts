/**
 * Opex as rings (GRA-SUN-001 to 005): one version's opex over a pricing period, the largest groups of its cost hierarchy
 * round the centre and each ring outside splitting the one inside it. Pure: the sums are exact, and the drawing's angles
 * and labels are worked out here so they can be tested; `components/OpexSunburst.tsx` draws them.
 */
import DecimalBase from "decimal.js";
import type { ChartData } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import { naturalSort } from "./aggregate.js";

const Decimal = DecimalBase.clone({ precision: 80 });
type Decimal = InstanceType<typeof Decimal>;

export interface SunNode {
  name: string;
  /** The names from the top down to this one; empty for the whole. */
  path: string[];
  /** The sum over the years, exact. */
  value: string;
  /** The sum in each year, aligned to the years asked for. */
  years: string[];
  /** Largest first. */
  children: SunNode[];
}

/** The columns the rings follow, inside out: the table's first hierarchy, else its first dimension that is not a version or pool. */
export function ringLevels(table: Table): string[] {
  const h = table.hierarchies?.find((x) => x.name === "Cost structure") ?? table.hierarchies?.[0];
  if (h) return h.levels;
  const d = table.columns.find((c) => c.role === "dimension" && !["Version", "FY", "Pool", "End point"].includes(c.name));
  return d ? [d.name] : [];
}

/**
 * GRA-SUN-001: a version's amounts over `fys`, summed up the hierarchy; with `endPoints`, only those end points' rows. A
 * blank level, or one that repeats the name over it, adds no ring. Null when there is nothing to add up.
 */
export function sunTree(table: Table, version: string, fys: readonly string[], endPoints: readonly string[] | null = null, measure = "Amount"): SunNode | null {
  const levels = ringLevels(table), at = new Map(fys.map((y, i) => [y, i])), ends = endPoints && new Set(endPoints);
  interface Sum { name: string; path: string[]; years: Decimal[]; kids: Map<string, Sum> }
  const make = (name: string, path: string[]): Sum => ({ name, path, years: fys.map(() => new Decimal(0)), kids: new Map() });
  const whole = make("", []);
  let any = false;
  for (const r of table.rows) {
    const i = at.get(String(r.FY));
    const v = r[measure];
    if (i === undefined || v === null || v === undefined || String(r.Version) !== version || (ends && !ends.has(String(r["End point"])))) continue;
    any = true;
    const amount = new Decimal(String(v));
    let node = whole;
    node.years[i] = node.years[i]!.plus(amount);
    for (const level of levels) {
      const name = r[level] === null || r[level] === undefined ? "" : String(r[level]).trim();
      if (name === "" || name === node.name) continue;
      const kid = node.kids.get(name) ?? make(name, [...node.path, name]);
      node.kids.set(name, kid);
      node = kid;
      node.years[i] = node.years[i]!.plus(amount);
    }
  }
  if (!any) return null;
  const done = (s: Sum): SunNode & { sum: Decimal } => {
    const sum = s.years.reduce((a, b) => a.plus(b), new Decimal(0));
    const children = [...s.kids.values()].map(done).sort((a, b) => b.sum.cmp(a.sum) || naturalSort(a.name, b.name));
    return { name: s.name, path: s.path, value: sum.toString(), years: s.years.map(String), children, sum };
  };
  const strip = ({ name, path, value, years, children }: SunNode): SunNode => ({ name, path, value, years, children: children.map(strip) });
  return strip(done(whole));
}

/** The part of the tree at a path; the deepest part of the path that is there, so a kept path outlives a change of data. */
export function nodeAt(tree: SunNode, path: readonly string[]): SunNode {
  let node = tree;
  for (const name of path) {
    const next = node.children.find((c) => c.name === name);
    if (!next || !next.children.length) break;
    node = next;
  }
  return node;
}

export interface Arc {
  node: SunNode;
  /** The ring, from 0 at the centre. */
  ring: number;
  /** Clockwise from the top, in radians. */
  from: number;
  to: number;
}

/**
 * GRA-SUN-002: the slices of every ring. A slice's angle is its share of the slice inside it, so each ring sits under its
 * own group. A line that comes to zero or less (a recharge, a credit) has no slice: it is taken off its group's amount,
 * and the group's other slices share the group's angle in proportion.
 */
export function sunArcs(root: SunNode): Arc[] {
  const out: Arc[] = [];
  const split = (node: SunNode, ring: number, from: number, to: number) => {
    const drawn = node.children.filter((c) => Number(c.value) > 0);
    const kids = drawn.reduce((a, c) => a + Number(c.value), 0);
    const own = Number(node.value) - node.children.reduce((a, c) => a + Number(c.value), 0);
    // Opex on the group itself, on no line under it, leaves a gap in the next ring.
    const whole = kids + (own > kids * 1e-9 ? own : 0);
    let a = from;
    for (const c of drawn) {
      const b = a + ((to - from) * Number(c.value)) / whole;
      out.push({ node: c, ring, from: a, to: b });
      split(c, ring + 1, a, b);
      a = b;
    }
  };
  if (Number(root.value) > 0) split(root, 0, 0, 2 * Math.PI);
  return out;
}

/** GRA-SUN-003: the amounts below zero with no slice of their own, the highest of each branch, to be named under the rings. */
export function sunCredits(root: SunNode): SunNode[] {
  return root.children.flatMap((c) => (Number(c.value) < 0 ? [c] : sunCredits(c)));
}

/** GRA-SUN-004: the numbers behind the rings: a row per lowest line, a column per year and the period's total. */
export function sunData(root: SunNode, fys: readonly string[], unit: string | null): ChartData {
  const rows: ChartData["series"] = [];
  const walk = (n: SunNode) => {
    if (!n.children.length) { rows.push({ name: n.path.join(" › "), values: [...n.years, n.value] }); return; }
    n.children.forEach(walk);
    const own = [...n.years, n.value].map((v, i) => n.children.reduce((a, c) => a.minus(i < fys.length ? c.years[i]! : c.value), new Decimal(v)));
    if (own.some((v) => !v.isZero())) rows.push({ name: `${n.path.join(" › ") || "All opex"} (on no line below)`, values: own.map(String) });
  };
  walk(root);
  return { categories: [...fys, "Total"], series: rows, seriesColumn: "Opex line", unit, aggregation: { kind: "sum", acrossCategories: false, acrossSeries: true } };
}

// ---------------------------------------------------------------- Where the rings and their words go

export type Measure = (text: string, size: number) => number;

/** The ways to break words over up to `most` lines, fewest lines first, each as even as it can be. */
export function wordLines(text: string, most: number, measure: (t: string) => number): string[][] {
  const words = text.split(/\s+/).filter(Boolean), out: string[][] = [];
  for (let n = 1; n <= Math.min(most, words.length); n++) {
    let best: string[] | null = null, least = Infinity;
    const cut = (start: number, left: number, lines: string[]) => {
      if (left === 1) {
        const all = [...lines, words.slice(start).join(" ")], wide = Math.max(...all.map(measure));
        if (wide < least) { least = wide; best = all; }
        return;
      }
      for (let end = start + 1; end <= words.length - left + 1; end++) cut(end, left - 1, [...lines, words.slice(start, end).join(" ")]);
    };
    cut(0, n, []);
    if (best) out.push(best);
  }
  return out;
}

export interface ArcLabel {
  lines: string[];
  /** The middle of the words, from the centre of the rings, and their turn in degrees. */
  x: number;
  y: number;
  turn: number;
}

const PAD = 4;

/**
 * GRA-SUN-005: a slice's words, along the ring or else out from the centre, whole and inside the slice; null when they do
 * not fit. `extra` is a last line (the share), dropped first.
 */
export function arcLabel(arc: { from: number; to: number }, r0: number, r1: number, name: string, extra: string | null, size: number, measure: Measure): ArcLabel | null {
  const span = arc.to - arc.from, mid = (arc.from + arc.to) / 2, r = (r0 + r1) / 2, line = size * 1.2;
  const chord = (radius: number) => (span >= Math.PI ? 2 * radius : 2 * radius * Math.sin(span / 2));
  const at = (lines: string[], turn: number): ArcLabel => ({ lines, x: r * Math.sin(mid), y: -r * Math.cos(mid), turn });
  const deg = (mid * 180) / Math.PI;
  const ways = wordLines(name, 3, (t) => measure(t, size));
  for (const lines of [...(extra ? ways.map((w) => [...w, extra]) : []), ...ways]) {
    const w = Math.max(...lines.map((t) => measure(t, size))), h = lines.length * line;
    // Along the ring: the block's inner edge within the slice, its outer corners within the ring.
    if (r - h / 2 >= r0 + PAD / 2 && w + 2 * PAD <= chord(r - h / 2) && Math.hypot(r + h / 2, w / 2) <= r1 - PAD / 2) return at(lines, deg > 90 && deg < 270 ? deg - 180 : deg);
    if (w + 2 * PAD <= r1 - r0 && h + 2 <= chord(r0 + PAD)) return at(lines, deg > 180 ? deg + 90 : deg - 90);
  }
  return null;
}

/** Places labels down one side of the rings: as near as they can be to where they point, `gap` apart, within top and bottom. */
export function spreadLabels(wanted: readonly number[], gap: number, top: number, bottom: number): number[] {
  const y = [...wanted];
  for (let i = 0; i < y.length; i++) y[i] = Math.max(y[i]!, i ? y[i - 1]! + gap : top);
  for (let i = y.length - 1; i >= 0; i--) y[i] = Math.min(y[i]!, i === y.length - 1 ? bottom : y[i + 1]! - gap);
  return y;
}

export interface SideLabel {
  arc: Arc;
  text: string;
  right: boolean;
  y: number;
}

export interface SunLayout {
  radius: number;
  /** The inner radius of each ring, then the outer edge of the last. */
  edges: number[];
  labels: { arc: Arc; label: ArcLabel }[];
  /** The last ring's names outside the rings, where there is room beside them. */
  side: SideLabel[];
}

const SIDE_LINE = 16, LEADER = 26;

/**
 * GRA-SUN-005: the rings in a space `width` by `height`. Where there is room beside them the last ring's lines are named
 * outside it, the largest first when not all fit; elsewhere only the names that fit a slice are written.
 */
export function sunLayout(arcs: readonly Arc[], width: number, height: number, words: { side: (a: Arc) => string; share: (a: Arc) => string }, size: number, measure: Measure): SunLayout {
  const rings = Math.max(0, ...arcs.map((a) => a.ring + 1)), last = rings - 1;
  const full = Math.max(40, Math.min(width, height) / 2 - 2);
  const outer = rings > 1 ? arcs.filter((a) => a.ring === last) : [];
  const perSide = Math.max(1, Math.floor((height - 8) / SIDE_LINE));
  const onRight = (a: Arc) => (a.from + a.to) / 2 < Math.PI;
  const named = [true, false].flatMap((right) => outer.filter((a) => onRight(a) === right && a.to - a.from > 0.02).sort((a, b) => b.to - b.from - (a.to - a.from)).slice(0, perSide));
  const widest = Math.max(0, ...named.map((a) => measure(words.side(a), size)));
  const beside = Math.min(full, width / 2 - widest - LEADER - 2);
  const outside = named.length > 0 && beside >= full * 0.7;
  const radius = outside ? beside : full;
  // The last ring is thinner when its names are outside it.
  const hole = radius * (rings > 2 ? 0.24 : 0.34), parts = Array.from({ length: rings }, (_, i) => (outside && i === last ? 0.55 : 1));
  const total = parts.reduce((a, b) => a + b, 0) || 1;
  const edges = parts.reduce((e, p) => [...e, e[e.length - 1]! + ((radius - hole) * p) / total], [hole]);
  const labels = arcs.flatMap((arc) => {
    if (outside && arc.ring === last) return [];
    const label = arcLabel(arc, edges[arc.ring]!, edges[arc.ring + 1]!, arc.node.name, arc.ring === 0 ? words.share(arc) : null, size, measure);
    return label ? [{ arc, label }] : [];
  });
  const side = !outside ? [] : [true, false].flatMap((right) => {
    const mine = named.filter((a) => onRight(a) === right).map((arc) => ({ arc, y: -radius * Math.cos((arc.from + arc.to) / 2) })).sort((a, b) => a.y - b.y);
    const ys = spreadLabels(mine.map((m) => m.y), SIDE_LINE, 8 - height / 2, height / 2 - 8);
    return mine.map((m, i) => ({ arc: m.arc, text: words.side(m.arc), right, y: ys[i]! }));
  });
  return { radius, edges, labels, side };
}

/** A slice as an SVG path about the centre of the rings. */
export function arcPath(from: number, to: number, r0: number, r1: number): string {
  // A whole ring is drawn as two halves: an arc cannot end where it starts.
  if (to - from > 2 * Math.PI - 1e-6) return `${arcPath(from, from + Math.PI, r0, r1)} ${arcPath(from + Math.PI, from + 2 * Math.PI - 2e-6, r0, r1)}`;
  const p = (a: number, r: number) => `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`, big = to - from > Math.PI ? 1 : 0;
  return `M${p(from, r1)} A${r1} ${r1} 0 ${big} 1 ${p(to, r1)} L${p(to, r0)} A${r0} ${r0} 0 ${big} 0 ${p(from, r0)} Z`;
}
