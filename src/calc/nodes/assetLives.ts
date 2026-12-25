/**
 * Asset lives and revaluation summary (spec CALC-LIFE-002). Node "asset_lives": the asset roll-forward added up by
 * version, year, class group, asset class, pool and source, for the Index tabs' Revaluation, Depreciation, Useful
 * lives and Remaining lives charts:
 *   - Revaluation and the value it was worked on ("Revalued value"), with "Revaluation rate" their pooled ratio;
 *   - Depreciation;
 *   - "Lives ending", the lines whose life runs out in the year, and "Gross value ending", their gross value in
 *     service that year (opening gross + additions + revaluation);
 *   - "Life value", the gross value in service of the lines still being depreciated (remaining life above 0 at the
 *     start of the year), and the remaining and useful lives weighted by it, so "Average remaining life" and
 *     "Average useful life" are value-weighted averages that pool correctly over any grouping;
 *   - Disposals, their sale proceeds and the gain or loss on disposal (CALC-DISP-004).
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { runsByVersion } from "../sharedRows.js";
import { ASSET_ROLL } from "./assetRoll.js";

export const ASSET_LIVES = "asset_lives";
const ZERO = new Decimal(0);
const ONE = new Decimal(1);
const KEYS = ["Version", "FY", "Class group", "Asset class", "Pool", "Source"] as const;
const SUMS = ["Opening", "Additions", "Revaluation", "Revalued value", "Depreciation", "Closing", "Lives ending", "Gross value ending", "Life value", "Remaining life x value", "Useful life x value", "Disposals", "Disposal proceeds", "Gain on disposal"] as const;

export const assetLivesNode: CalcNode = {
  id: ASSET_LIVES,
  version: 2,
  late: true,
  reads: { datasets: [], settings: [], nodes: [ASSET_ROLL] },
  run({ nodes }) {
    type Groups = Map<string, { key: Table["rows"][number]; sums: Decimal[] }>;
    // Versions share most of their lines' values, so each value text is read as a Decimal once.
    const read = new Map<unknown, Decimal>();
    const dec = (v: unknown) => {
      let d = read.get(v);
      if (d === undefined) read.set(v, (d = v === null || v === undefined || v === "" ? ZERO : new Decimal(String(v))));
      return d;
    };
    const addLine = (groups: Groups, r: Table["rows"][number]) => {
      const k = KEYS.map((c) => (r[c] === null || r[c] === undefined ? "\u0001" : String(r[c]))).join("\u0000");
      let g = groups.get(k);
      if (!g) {
        g = { key: Object.fromEntries(KEYS.map((c) => [c, r[c] ?? null])), sums: SUMS.map(() => ZERO) };
        groups.set(k, g);
      }
      const inService = dec(r["Opening gross"]).plus(dec(r.Additions)).plus(dec(r.Revaluation));
      const ends = Number(r["Life ends"] ?? 0) === 1;
      const remaining = r["Remaining life"] === null || r["Remaining life"] === undefined ? null : dec(r["Remaining life"]);
      const live = remaining !== null && remaining.gt(ZERO);
      const add = [
        dec(r.Opening), dec(r.Additions), dec(r.Revaluation), dec(r["Revalued value"]), dec(r.Depreciation), dec(r.Closing),
        ends ? ONE : ZERO, ends ? inService : ZERO,
        live ? inService : ZERO, live ? remaining.times(inService) : ZERO, live && r["Useful life"] !== null ? dec(r["Useful life"]).times(inService) : ZERO,
        dec(r.Disposals), dec(r["Disposal proceeds"]), dec(r["Gain on disposal"]),
      ];
      // Adding zero leaves a sum as it is, so it is skipped.
      for (let i = 0; i < add.length; i++) if (!add[i]!.isZero()) g.sums[i] = g.sums[i]!.plus(add[i]!);
    };
    const source = nodes[ASSET_ROLL]!.rows;
    const groups: { key: Table["rows"][number]; sums: Decimal[] }[] = [];
    const byVersion = runsByVersion(source);
    // A run of lines that repeats another version's adds up to the same groups (ENG-031). A run holds one Source
    // (existing or planned), which is one of the keys, so runs never share a group.
    if (byVersion) {
      const done = new Map<number, Groups>();
      for (const { version, runs } of byVersion) {
        for (const run of runs) {
          let g = done.get(run.content);
          if (!g) {
            done.set(run.content, (g = new Map()));
            for (let i = run.start; i < run.end; i++) addLine(g, source[i]!);
          }
          for (const { key, sums } of g.values()) groups.push({ key: { ...key, Version: version }, sums });
        }
      }
    } else {
      const all: Groups = new Map();
      for (const r of source) addLine(all, r);
      groups.push(...all.values());
    }
    const ratio = (n: Decimal, d: Decimal) => (d.isZero() ? null : n.dividedBy(d).toString());
    const rows: Table["rows"] = groups.map(({ key, sums }) => {
      const at = (name: (typeof SUMS)[number]) => sums[SUMS.indexOf(name)]!;
      return {
        ...key,
        ...Object.fromEntries(SUMS.map((n, i) => [n, sums[i]!.toString()])),
        "Revaluation rate": ratio(at("Revaluation"), at("Revalued value")),
        "Average remaining life": ratio(at("Remaining life x value"), at("Life value")),
        "Average useful life": ratio(at("Useful life x value"), at("Life value")),
      };
    });
    const money = (name: string) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "$000" });
    return {
      name: ASSET_LIVES,
      columns: [
        ...KEYS.map((name) => ({ name, role: "dimension" as const, type: "string" as const })),
        money("Opening"),
        money("Additions"),
        money("Revaluation"),
        money("Revalued value"),
        money("Depreciation"),
        money("Closing"),
        { name: "Lives ending", role: "fact", type: "integer", unit: "assets" },
        money("Gross value ending"),
        money("Life value"),
        { name: "Remaining life x value", role: "fact", type: "decimal", unit: "value-weighted years" },
        { name: "Useful life x value", role: "fact", type: "decimal", unit: "value-weighted years" },
        money("Disposals"),
        money("Disposal proceeds"),
        money("Gain on disposal"),
        { name: "Revaluation rate", role: "fact", type: "decimal", unit: "rate", aggregation: { kind: "ratio", numerator: "Revaluation", denominator: "Revalued value", scale: 1 } },
        { name: "Average remaining life", role: "fact", type: "decimal", unit: "years", aggregation: { kind: "ratio", numerator: "Remaining life x value", denominator: "Life value", scale: 1 } },
        { name: "Average useful life", role: "fact", type: "decimal", unit: "years", aggregation: { kind: "ratio", numerator: "Useful life x value", denominator: "Life value", scale: 1 } },
      ],
      rows,
      hierarchies: [{ name: "Asset classes", levels: ["Class group", "Asset class"] }],
    };
  },
};
