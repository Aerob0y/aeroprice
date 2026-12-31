/**
 * What the foot bar's Compare offers (UI-NEXT-026): the versions of the input the open page is about, then the scenarios
 * those are packaged into, and no other input's versions. An input's version is compared as the base scenario with only that input swapped,
 * run beside the model and never saved. Pure: the bar draws it and the app runs it.
 */
import type { RunMix } from "../contracts/run.js";
import type { ModelState } from "../contracts/state.js";
import { historyVersions } from "./actuals.js";
import { inputName } from "./inputVersions.js";
import { placeOf } from "./next.js";
import { owners } from "./pricings.js";
import type { VersionItem } from "./versionList.js";
import { swapLines, swapMix, type SwapLine } from "./versionSwap.js";

/** One input taken from another version. */
export interface Versus { dataset: string; version: string }

export interface CompareItem {
  label: string;
  /** A short word beside the name: "option", "set 2022-12-01". */
  note: string | null;
  /** The input version it stands for; null for a whole scenario. */
  versus: Versus | null;
  on: boolean;
}
export interface CompareGroup { heading: string; items: CompareItem[] }

const NAMES: readonly (readonly [string, string])[] = [["traffic", "Traffic"], ["opex", "Opex"], ["capex", "Capex"]];

/**
 * The inputs the base can take from another version: the pricings file's, or without one the inputs with versions. The
 * actuals are not among the choices: they hold no forecast, so prices run on them would mean nothing.
 */
export function versusLines(raw: ModelState, base: string): SwapLine[] {
  const past = new Set(historyVersions(raw));
  return inputLines(raw, base).map((l) => ({ ...l, choices: l.choices.filter((v) => v === l.own || !past.has(v)) }));
}

function inputLines(raw: ModelState, base: string): SwapLine[] {
  const own = swapLines(raw, base);
  if (own.length || !base) return own;
  return NAMES.flatMap(([dataset, column]) => {
    const choices = owners(raw, dataset);
    return choices.length ? [{ column, dataset, own: inputName(raw, dataset, base), choices }] : [];
  });
}

/** What the comparison is called on charts: the input and its version, under the version's chart name. */
export function versusLabel(lines: readonly SwapLine[], versus: Versus, short: (name: string) => string = (n) => n): string {
  return `${lines.find((l) => l.dataset === versus.dataset)?.column ?? versus.dataset}: ${short(versus.version)}`;
}

/** The run behind it; null where the base already uses that version, or no longer has it to choose. */
export function versusMix(raw: ModelState, base: string, lines: readonly SwapLine[], versus: Versus | null, short?: (name: string) => string): RunMix | null {
  if (!versus || !lines.some((l) => l.dataset === versus.dataset && l.choices.includes(versus.version))) return null;
  const mix = swapMix(raw, base, lines, { [versus.dataset]: versus.version });
  return mix && { ...mix, label: versusLabel(lines, versus, short) };
}

/** The input whose versions a page's Compare lists: its place's, the parameters on Pricing (the return, the tilt), else none. */
export function compareSection(tab: string): string | null {
  const place = placeOf(tab)?.place;
  return place?.dataset ?? (place?.id === "pricing" ? "parameters" : null);
}

/**
 * The list, in order. The base itself and the versions it already uses are left out, and so is a group with nothing in it.
 * Another input's version shows only while it is what is compared with, so the list always marks what the charts draw.
 */
export function compareGroups(at: { lines: readonly SwapLine[]; scenarios: readonly VersionItem[]; base: string; section: string | null; compared: string | null; versus: Versus | null }): CompareGroup[] {
  const input = (l: SwapLine): CompareGroup => ({
    heading: `${l.column} versions`,
    items: l.choices.filter((v) => v !== l.own).map((v) => ({ label: v, note: null, versus: { dataset: l.dataset, version: v }, on: at.versus?.dataset === l.dataset && at.versus.version === v })),
  });
  const mine = at.lines.filter((l) => l.dataset === at.section).map(input);
  const chosen = at.lines.filter((l) => l.dataset !== at.section).map(input).map((g) => ({ ...g, items: g.items.filter((i) => i.on) }));
  const whole: CompareGroup = {
    heading: "Scenarios",
    items: at.scenarios.filter((i) => i.show !== null && i.label !== at.base).map((i) => ({ label: i.label, note: i.note, versus: null, on: !at.versus && i.label === at.compared })),
  };
  return [...mine, whole, ...chosen].filter((g) => g.items.length > 0);
}
