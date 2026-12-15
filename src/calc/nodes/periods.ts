/**
 * Pricing periods and cash-flow timing (spec CALC-PER). Node "periods": one row
 * per financial year of the time grid, naming the pricing period it falls in
 * (if any), its year within that period, and how far into the period its cash
 * flows are taken to arrive, for discounting.
 *
 * Settings:
 *   pricingPeriods  "PSE4: FY2028-FY2032; PSE5: FY2033-FY2037" (one or more, ";" between)
 *   cashFlowTiming  "mid-year" (cash flows half way through each year), "end-year", or
 *                   "days": the Commerce Commission pricing template timing, where revenue
 *                   arrives revenueDaysBeforeYearEnd days (default 148) and expenditure
 *                   expenditureDaysBeforeYearEnd days (default 182) before each year end,
 *                   the opening value on the period's first day and the closing value on
 *                   its last day, with time = days elapsed / 365 as Excel XIRR counts it.
 *
 * Times, in years from the period's first day:
 *   Discount years     when the year's revenue arrives
 *   Expenditure years  when the year's opex, capex and tax are paid
 *   Opening years      the first day of the year (0 for the period's first year)
 *   Closing years      the last day of the year
 * Mid-year and end-year: revenue and expenditure at year in period - 0.5 (or - 0), opening at
 * year in period - 1 and closing at year in period.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import type { SettingValue } from "../../contracts/state.js";
import { Decimal } from "../decimal.js";
import { inputNodeId } from "./inputs.js";
import { parameterLookup } from "../parameters.js";
import { VERSION_PERIODS_SETTING } from "../versions.js";
import { intSetting, parseEarlier, settingAt, stringSetting } from "../settings.js";
import { dayNumber, fyLabel, lastDayOfMonth } from "../time.js";

export const PERIODS = "periods";

export interface PricingPeriod {
  name: string;
  first: number;
  /** The last year priced: the period's own last year, or lastFY when the period runs past the model end. */
  last: number;
  /** The last year as written; later than `last` when the period is truncated (spec CALC-PER-004). */
  declaredLast: number;
}

/** Parse the pricingPeriods setting. */
export function parsePeriods(text: string, firstFY: number, lastFY: number, what = "pricingPeriods"): PricingPeriod[] {
  const out: PricingPeriod[] = [];
  for (const part of text.split(";").map((p) => p.trim()).filter((p) => p !== "")) {
    const m = /^(.+?):\s*FY(\d{4})\s*-\s*FY(\d{4})$/.exec(part);
    if (!m) throw new Error(`${what}: "${part}" should look like "PSE4: FY2028-FY2032"`);
    const declaredLast = Number(m[3]);
    const p = { name: m[1]!.trim(), first: Number(m[2]), last: Math.min(declaredLast, lastFY), declaredLast };
    if (declaredLast < p.first) throw new Error(`${what}: ${p.name} ends before it starts`);
    // A period that starts inside the model but runs past its end is truncated at lastFY, without a warning (CALC-PER-004).
    if (p.first < firstFY || p.first > lastFY) throw new Error(`${what}: ${p.name} runs outside the model years FY${firstFY}-FY${lastFY}`);
    const clash = out.find((q) => p.first <= q.last && q.first <= p.last);
    if (clash) throw new Error(`${what}: ${p.name} overlaps ${clash.name}`);
    if (out.some((q) => q.name === p.name)) throw new Error(`${what}: ${p.name} is named twice`);
    out.push(p);
  }
  return out;
}

export const TIMINGS = ["mid-year", "end-year", "days"] as const;

export function timingOffset(timing: string): Decimal {
  if (timing === "mid-year") return new Decimal("0.5");
  if (timing === "end-year") return new Decimal(1);
  throw new Error(`cashFlowTiming must be "mid-year", "end-year" or "days", got "${timing}"`);
}

/** A whole number of days before year end, from 0 to 364. */
function daysValue(v: unknown, key: string): number {
  if (typeof v !== "number" || !Number.isInteger(v)) throw new Error(`${key} must be a whole number, got ${String(v)}`);
  if (v < 0 || v > 364) throw new Error(`${key} must be from 0 to 364 days, got ${v}`);
  return v;
}

const YEAR_DAYS = new Decimal(365);
const years = (days: number) => new Decimal(days).dividedBy(YEAR_DAYS);

export interface YearTimes {
  /** Revenue, expenditure, the year's opening and its closing, in years from the period's first day. */
  rev: Decimal;
  exp: Decimal;
  open: Decimal;
  close: Decimal;
}

/** The settings that time cash flows (also read by `prices` for charges with their own periods). */
export const TIMING_SETTINGS = ["yearEndMonth", "cashFlowTiming", "revenueDaysBeforeYearEnd", "expenditureDaysBeforeYearEnd"] as const;
/** Earlier treatments of the timing settings (CALC-SPLIT-001), read when set. */
export const TIMING_EARLIER = ["cashFlowTimingEarlier", "revenueDaysBeforeYearEndEarlier", "expenditureDaysBeforeYearEndEarlier"] as const;

/** The timing a period starting in financial year `first` is priced on (CALC-SPLIT-002). */
export interface PeriodTiming {
  timing: (typeof TIMINGS)[number];
  revenueDays: number | null;
  expenditureDays: number | null;
}

export function timingAt(settings: Parameters<typeof intSetting>[0], first: number): PeriodTiming {
  const timing = String(settingAt(settings, "cashFlowTiming", first));
  if (!(TIMINGS as readonly string[]).includes(timing)) throw new Error(`cashFlowTiming must be "mid-year", "end-year" or "days", got "${timing}"`);
  if (timing !== "days") return { timing: timing as PeriodTiming["timing"], revenueDays: null, expenditureDays: null };
  return {
    timing: "days",
    revenueDays: daysValue(settingAt(settings, "revenueDaysBeforeYearEnd", first), "revenueDaysBeforeYearEnd"),
    expenditureDays: daysValue(settingAt(settings, "expenditureDaysBeforeYearEnd", first), "expenditureDaysBeforeYearEnd"),
  };
}

/** "mid-year", "end-year" or "days (148 revenue, 182 expenditure)". */
export function timingLabel(t: PeriodTiming): string {
  return t.timing === "days" ? `days (${t.revenueDays} revenue, ${t.expenditureDays} expenditure)` : t.timing;
}

/** Time year `fy` of a period starting in `first` under one timing (CALC-PER-001, CALC-PER-003). */
export function timesFor(t: PeriodTiming, yearEndMonth: number, first: number, fy: number): YearTimes {
  if (t.timing !== "days") {
    const offset = timingOffset(t.timing);
    const i = fy - first;
    return { rev: offset.plus(i), exp: offset.plus(i), open: new Decimal(i), close: new Decimal(i + 1) };
  }
  const yearEnd = (y: number) => dayNumber(lastDayOfMonth(y, yearEndMonth));
  const start = yearEnd(first - 1) + 1;
  const end = yearEnd(fy);
  return { rev: years(end - t.revenueDays! - start), exp: years(end - t.expenditureDays! - start), open: years(yearEnd(fy - 1) + 1 - start), close: years(end - start) };
}

/**
 * A function timing year `fy` of period `p` under the timing settings (CALC-PER-001, CALC-PER-003);
 * a period takes the treatment in force in its first year (CALC-SPLIT-002).
 */
export function periodClock(settings: Parameters<typeof intSetting>[0]): (p: PricingPeriod, fy: number) => YearTimes {
  const yem = intSetting(settings, "yearEndMonth");
  // Check the settings once, so a bad value fails even with no periods.
  timingAt(settings, Number.MAX_SAFE_INTEGER);
  for (const key of ["cashFlowTiming", "revenueDaysBeforeYearEnd", "expenditureDaysBeforeYearEnd"]) for (const t of parseEarlier(settings, key)) timingAt(settings, t.to);
  return (p, fy) => timesFor(timingAt(settings, p.first), yem, p.first, fy);
}

export { VERSION_PERIODS_SETTING };

/** The pricingPeriods text each version is priced on: its own, else the model's. */
export function versionPeriodsText(settings: Readonly<Record<string, SettingValue>>): (version: string) => string {
  const model = stringSetting(settings, "pricingPeriods");
  const raw = settings[VERSION_PERIODS_SETTING];
  const own: Record<string, string> = raw === undefined || raw === "" ? {} : (JSON.parse(String(raw)) as Record<string, string>);
  return (version) => own[version] ?? model;
}

/** The periods rows of one version (CALC-PER-006); a table without versions holds every version's. */
export function periodRows(table: Table, version: string): Table["rows"] {
  if (!table.columns.some((c) => c.name === "Version")) return table.rows;
  return table.rows.filter((r) => r.Version === version);
}

/** A version's pricing periods with their years, in time order (CALC-PER-006). */
export function periodYears(table: Table, version: string): Array<[string, number[]]> {
  const out = new Map<string, number[]>();
  for (const p of periodRows(table, version)) {
    if (p.Period === null || p.Period === undefined) continue;
    out.set(String(p.Period), [...(out.get(String(p.Period)) ?? []), Number(String(p.FY).slice(2))]);
  }
  return [...out].sort(([, a], [, b]) => a[0]! - b[0]!);
}

export const periodsNode: CalcNode = {
  id: PERIODS,
  version: 5,
  reads: {
    datasets: [],
    settings: ["firstFY", "lastFY", "pricingPeriods", ...TIMING_SETTINGS],
    optionalSettings: [...TIMING_EARLIER, VERSION_PERIODS_SETTING],
    nodes: [inputNodeId("parameters")],
  },
  run({ settings, nodes }) {
    const first = intSetting(settings, "firstFY");
    const last = intSetting(settings, "lastFY");
    const textOf = versionPeriodsText(settings);
    // The model's own periods are checked even when every version has its own.
    parsePeriods(stringSetting(settings, "pricingPeriods"), first, last);
    const clock = periodClock(settings);
    const rows: Table["rows"] = [];
    for (const version of parameterLookup(nodes[inputNodeId("parameters")]!).versions) {
      const text = textOf(version);
      const periods = parsePeriods(text, first, last, text === stringSetting(settings, "pricingPeriods") ? "pricingPeriods" : `${version}: pricing periods`);
      for (let fy = first; fy <= last; fy++) {
        const p = periods.find((q) => fy >= q.first && fy <= q.last);
        const t = p ? clock(p, fy) : null;
        rows.push({
          Version: version,
          FY: fyLabel(fy),
          Period: p ? p.name : null,
          "Year in period": p ? fy - p.first + 1 : null,
          "Discount years": t ? t.rev.toString() : null,
          "Expenditure years": t ? t.exp.toString() : null,
          "Opening years": t ? t.open.toString() : null,
          "Closing years": t ? t.close.toString() : null,
          "Cash-flow timing": p ? timingLabel(timingAt(settings, p.first)) : null,
        });
      }
    }
    const time = (name: string) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "years" });
    return {
      name: PERIODS,
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "FY", role: "dimension", type: "string" },
        { name: "Period", role: "attribute", type: "string" },
        { name: "Year in period", role: "fact", type: "integer" },
        time("Discount years"),
        time("Expenditure years"),
        time("Opening years"),
        time("Closing years"),
        { name: "Cash-flow timing", role: "attribute", type: "string" },
      ],
      rows,
    };
  },
};
