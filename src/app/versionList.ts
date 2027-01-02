/**
 * The chart page's list of versions (UI-LAB-009): what used to hide in the Versions drop-downs, shown as a list. On an
 * input page (Traffic, Opex, Capex) it lists that input's versions, each with the pricings that use it; on every later
 * page it lists the pricings, grouped as the base case, options and past pricings. Pure: the page draws it.
 */
import type { ModelState } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import { madeOf, owners, type InputChoice, type PickGroup } from "./pricings.js";

/** What an input's versions are called on its page, in plain words (UI-LAB-009). */
export const INPUT_LIST_NAME: Readonly<Record<string, string>> = {
  traffic: "Passenger forecasts",
  opex: "Opex forecasts",
  capex: "Capital plans",
};

/** One line of the list. */
export interface VersionItem {
  /** What the line is called: an input version, or a pricing. */
  label: string;
  /** The priced version shown when this line is picked; null for an input version no pricing uses (it can't be charted). */
  show: string | null;
  /** On an input page, the pricings that use this input version ("in RPP"); on a results page, none. */
  tags: string[];
  /** The base case uses it (input page) or is it (results page). */
  base: boolean;
  /** A short word under the name: "option", "set 2022-12-01", "not in a pricing". */
  note: string | null;
}

/** The whole list: its heading, its lines, and which line is shown and which compared with. */
export interface VersionList {
  kind: "input" | "pricing" | "version";
  heading: string;
  items: VersionItem[];
  /** The label of the line shown, and of the line compared with (null for none). */
  shown: string | null;
  compared: string | null;
}

/**
 * An input page's list (UI-LAB-009): each input version a priced version uses, tagged with the pricings that use it
 * (from `inputChoices`, UI-PRICING-005), then the input's other versions as "not in a pricing", all in the versions
 * list's order.
 */
export function inputVersionList(raw: ModelState, dataset: string, choices: readonly InputChoice[], base: string | null, pick: { version: string; baseline: string | null }): VersionList {
  const order = (raw.datasets.versions?.rows ?? []).map((r) => String(r.Version));
  const rank = (s: string) => (order.includes(s) ? order.indexOf(s) : order.length);
  const items: VersionItem[] = choices.map((c) => ({ label: c.label, show: c.show, tags: [...c.members], base: !!base && c.members.includes(base), note: null }));
  const used = new Set(choices.map((c) => c.label));
  for (const v of owners(raw, dataset)) if (!used.has(v)) items.push({ label: v, show: null, tags: [], base: false, note: "not in a pricing" });
  items.sort((a, b) => rank(a.label) - rank(b.label));
  const of = (v: string | null) => (v === null ? null : choices.find((c) => c.members.includes(v))?.label ?? null);
  const shown = of(pick.version);
  const compared = of(pick.baseline);
  return { kind: "input", heading: INPUT_LIST_NAME[dataset] ?? `${dataset.replace(/^./, (c) => c.toUpperCase())} versions`, items, shown, compared: compared === shown ? null : compared };
}

/**
 * A results page's list (UI-LAB-009): the pricings grouped as the picker's groups (UI-PRICING-001), a set pricing
 * noting when it was set; without pricings, the priced versions as they are.
 */
export function pricingList(groups: readonly PickGroup[] | null, versions: readonly string[], table: Table | undefined, pick: { version: string; baseline: string | null }): VersionList {
  const setOn = (v: string) => String(table?.rows.find((r) => String(r.Version) === v)?.["Set on"] ?? "").trim();
  const note: Record<string, (v: string) => string | null> = {
    "Base case": () => null,
    Options: () => "option",
    "Past pricings": (v) => (setOn(v) ? `set ${setOn(v)}` : "past pricing"),
    Outturns: () => "outturn",
    Other: () => null,
  };
  const items: VersionItem[] = groups
    ? groups.flatMap((g) => g.options.map((v) => ({ label: v, show: v, tags: [], base: g.label === "Base case", note: note[g.label]?.(v) ?? null })))
    : versions.map((v) => ({ label: v, show: v, tags: [], base: false, note: null }));
  return { kind: groups ? "pricing" : "version", heading: groups ? "Pricings" : "Versions", items, shown: pick.version, compared: pick.baseline };
}

/**
 * The picks of one pricing that differ from another's (UI-LAB-009): the pricings file columns whose version is not the
 * same in both. Empty without a compared-with pricing.
 */
export function differingPicks(raw: ModelState, pricing: string, other: string | null): Set<string> {
  if (!other || other === pricing) return new Set();
  const theirs = new Map(madeOf(raw, other).map((l) => [l.column, l.version]));
  if (!theirs.size) return new Set();
  return new Set(madeOf(raw, pricing).filter((l) => theirs.has(l.column) && theirs.get(l.column) !== l.version).map((l) => l.column));
}
