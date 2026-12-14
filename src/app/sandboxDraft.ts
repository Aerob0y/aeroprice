/**
 * The what-if sandbox as typed (UI-SANDBOX-001): boxes of text the user fills in, turned into the changes a mixed run
 * carries. Lives only in the page's memory; it is never written to the model or the save file. Pure.
 */
import DecimalBase from "decimal.js";
import { GROWTH_MEASURES, type CapexEdit, type TestProject, type TrafficGrowth } from "../contracts/run.js";
import { flagsText, type PeriodFlags } from "./periodFlags.js";

/** The finer changes of one what-if question, as a mixed run carries them. */
export interface SandboxChanges {
  /** The pricingPeriods text to use, or undefined to keep the version's own. */
  pricingPeriods?: string | undefined;
  growth: TrafficGrowth[];
  capex: CapexEdit[];
  testProjects: TestProject[];
}

export type Measure = (typeof GROWTH_MEASURES)[number];

/** One line of the test project sheet. */
export interface TestRow {
  name: string;
  /** "Class group / Asset class". */
  cls: string;
  /** Life in years; blank keeps the class's life. */
  life: string;
  pool: string;
  /** Spend by financial year, as typed. */
  spend: Record<number, string>;
  /** Commissioning financial year, as typed; blank means the last spend year. */
  commissioned: string;
}

export interface SandboxDraft {
  /** Moved pricing period flags; null keeps the version's own periods. */
  periods: PeriodFlags | null;
  /** Growth % by measure and financial year, as typed. */
  growth: Record<Measure, Record<number, string>>;
  capex: CapexEdit[];
  tests: TestRow[];
}

export const emptyDraft = (): SandboxDraft => ({ periods: null, growth: { Passengers: {}, Movements: {}, MCTOW: {} }, capex: [], tests: [] });

export const blankTestRow = (cls = "", pool = ""): TestRow => ({ name: "", cls, life: "", pool, spend: {}, commissioned: "" });

const NUMBER = /^-?\d+(\.\d+)?$/;
const percent = (text: string) => new DecimalBase(text).dividedBy(100).toString();

/**
 * UI-SANDBOX-001: the changes the draft makes, and a plain problem for each box that cannot be read. Blank boxes change
 * nothing; a test project line with no spend is left out; periods equal to the version's own are no change.
 */
export function draftChanges(d: SandboxDraft, ownPeriods: string): { changes: SandboxChanges; problems: string[] } {
  const problems: string[] = [];
  const growth: TrafficGrowth[] = [];
  for (const m of GROWTH_MEASURES) {
    for (const [fy, raw] of Object.entries(d.growth[m] ?? {}).sort()) {
      const text = raw.trim().replace(/%$/, "").trim();
      if (text === "") continue;
      if (!NUMBER.test(text)) { problems.push(`${m} growth in FY${fy}: "${raw}" is not a percentage`); continue; }
      growth.push({ measure: m, fy: Number(fy), rate: percent(text) });
    }
  }
  const testProjects: TestProject[] = [];
  d.tests.forEach((t, i) => {
    const who = t.name.trim() || `Test project ${i + 1}`;
    const spend: TestProject["spend"] = [];
    for (const [fy, raw] of Object.entries(t.spend).sort()) {
      const text = raw.trim().replace(/,/g, "");
      if (text === "") continue;
      if (!NUMBER.test(text) || text.startsWith("-")) { problems.push(`${who}: spend "${raw}" in FY${fy} is not an amount`); continue; }
      if (new DecimalBase(text).isZero()) continue;
      spend.push({ fy: Number(fy), amount: text });
    }
    if (!spend.length) return;
    const [classGroup, ...rest] = t.cls.split(" / ");
    const assetClass = rest.join(" / ");
    if (!classGroup || !assetClass) { problems.push(`${who}: choose an asset class`); return; }
    const life = t.life.trim();
    if (life !== "" && !/^\d+$/.test(life)) { problems.push(`${who}: life "${t.life}" is not a whole number of years`); return; }
    if (life !== "" && Number(life) < 1) { problems.push(`${who}: life must be at least one year`); return; }
    const last = Math.max(...spend.map((s) => s.fy));
    const com = t.commissioned.trim() === "" ? last : Number(t.commissioned);
    if (!Number.isInteger(com)) { problems.push(`${who}: choose a commissioning year`); return; }
    if (com < last) { problems.push(`${who}: commissioned in FY${com}, before its last spend in FY${last}`); return; }
    testProjects.push({ project: who, classGroup, assetClass, ...(life !== "" ? { lifeYears: Number(life) } : {}), ...(t.pool ? { pool: t.pool } : {}), commissioningFY: com, spend });
  });
  const names = testProjects.map((t) => t.project);
  const twice = names.filter((n, i) => names.indexOf(n) !== i);
  if (twice.length) problems.push(`Test projects need different names: "${twice[0]}" is used twice`);
  const periods = d.periods ? flagsText(d.periods) : undefined;
  return {
    changes: { ...(periods !== undefined && periods !== ownPeriods ? { pricingPeriods: periods } : {}), growth, capex: [...d.capex], testProjects },
    problems,
  };
}
