/**
 * What every page of the pages UI is handed (UI-PG-005): the results, the two scenarios, the trial and its answer, and
 * the ways to change the model, move between pages and add to the pack. `App.tsx` builds the one there is.
 */
import type { ChartSpec, SavedView } from "../../contracts/chart.js";
import type { ModelState } from "../../contracts/state.js";
import type { Table } from "../../contracts/table.js";
import type { Edit } from "../../state/app.js";
import type { StoryContext } from "../components/Story.js";
import type { VersionItem } from "../versionList.js";
import type { AnswerRow, Trial } from "./trial.js";

/** The trial's run: the tables asked for, each holding the one version TRIAL ("Your trial"). */
export interface Tried {
  /** Null with no trial, before its first answer and after a failed run; the last answer while a newer one is worked out. */
  results: Readonly<Record<string, Table>> | null;
  /** Whether what is shown is behind the changes made. */
  busy: boolean;
  error: string | null;
}

export interface Workspace {
  /** Every result of the model, each scenario under `Version`. */
  results: Readonly<Record<string, Table>>;
  /** The model as priced (what a mixed run starts from), and as the input files have it. */
  model: ModelState;
  raw: ModelState;
  /** The scenario shown and the one it is compared with. */
  shown: string;
  against: string | null;
  /** A scenario's short name, for charts, keys and tight places. */
  nameOf: (scenario: string) => string;
  /** The shown scenario's pricing periods and the years priced in each ("FY2029"). */
  periods: readonly { period: string; years: readonly string[] }[];
  /** The shown scenario's trial; another scenario's is kept until it is shown again. */
  trial: Trial;
  setTrial: (next: Trial) => void;
  /** UI-PG-051: names of the projects typed in the other scenarios' trials, which one typed here may not have. */
  elsewhere?: readonly string[] | undefined;
  tried: Tried;
  /** UI-PG-058: why no change can be tried on the shown scenario (its prices depend on another's), else null. Then the trial is empty and stays so. */
  barred: string | null;
  /**
   * UI-PG-065: the pricing period the reader picked, by name, kept from page to page so one question keeps one answer; null until
   * one is picked, and again where the shown scenario has no such period.
   */
  period: string | null;
  pickPeriod: (period: string | null) => void;
  /** UI-PG-066: a page's edits that are typed but not yet in the trial, in words; while there are any the trial is not kept. */
  hold: string | null;
  setHold: (why: string | null) => void;
  /** Ask for tables from the trial's run beside `average_price`; gives back how to stop. Pages use `useTrialTables`. */
  want: (tables: readonly string[]) => () => void;
  answer: readonly AnswerRow[];
  /** Keep the trial as a scenario; a problem in words, or null once it is being priced. Null for a read-only file or while presenting. */
  keep: ((name: string) => string | null) | null;
  /** The name being kept, until its prices are in and it is shown. */
  keeping: string | null;
  /** A free name for the trial. */
  suggestName: () => string;
  apply: (edit: Edit) => void;
  applyAll: (edits: readonly Edit[]) => string | null;
  /** How many times the model has changed while the app is open, so a page can tell its own last change from any other (UI-PG-RULE-020). */
  step: number;
  undo: (() => void) | null;
  /** Open a page ("pg:costs") or a classic tab, at one of its charts when given. */
  go: (tab: string, chart?: string) => void;
  pack: (item: ChartSpec | SavedView) => void;
  /** For the classic views a page reuses. */
  ctx: StoryContext;
  /** Under 700px wide. */
  phone: boolean;
  /** UI-PG-055: the model is being priced again, so what is on screen is behind it. */
  busy: boolean;
  /** Where a figure comes from, written on what is taken away from the app: the model's name and the engine. */
  source: string;
  readOnly: boolean;
  presenting: boolean;
}

/** One scenario in a picker's list; a kept one can be removed there. */
export interface ScenarioChoice { name: string; note: string | null; kept: boolean }
export interface ScenarioGroup { heading: string; items: ScenarioChoice[] }

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "set 2025-05-01" as "Set 1 May 2025". */
function noteOf(note: string | null): string | null {
  const m = /^set (\d{4})-(\d{2})-(\d{2})$/.exec(note ?? "");
  return m && MONTHS[Number(m[2]) - 1] ? `Set ${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : note === "outturn" ? "Outturn" : null;
}

/** UI-PG-006: the scenarios under the headings of the pickers' lists, a kept one under Your scenarios whatever else it is. */
export function scenarioGroups(items: readonly VersionItem[], kept: readonly string[]): ScenarioGroup[] {
  const mine = new Set(kept);
  const heading = (i: VersionItem) => (mine.has(i.label) ? "Your scenarios" : i.base ? "Base case" : i.note === "option" ? "Options" : i.note ? "Set and past" : "Scenarios");
  return ["Base case", "Options", "Your scenarios", "Set and past", "Scenarios"].map((h) => ({
    heading: h, items: items.filter((i) => heading(i) === h).map((i) => ({ name: i.label, note: noteOf(i.note), kept: mine.has(i.label) })),
  })).filter((g) => g.items.length);
}
