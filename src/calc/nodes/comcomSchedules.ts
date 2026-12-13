/**
 * ComCom disclosure schedules (spec CALC-SCHED). Nodes "comcom_s18", "comcom_s19" and "comcom_s20" fill the Commerce
 * Commission's airport price-setting disclosure templates (Airports ID pricing templates, 26 May 2026) from the
 * model's results, for each priced version and global pricing period:
 *
 * - S18, the total asset base revenue requirement: every end point a charge recovers, whichever period prices it;
 * - S19, the pricing asset base revenue requirement: the end points priced in the period;
 * - S20, the demand forecast: passengers and landings by year.
 *
 * Each row is one cell of the template, named by its section, its template row ("Line") and its column, so the
 * layout can be read back into the template or shown as a table. Lines the model has no figures for (busy-hour
 * demand, assets held for future use, carry-forward adjustments beyond zero, capex and opex categories) are left
 * out or shown as zero where the template's sums need them; see the module spec for the list.
 *
 * The IRR proof follows the template: the period's flows on the default dates (revenue 148 and expenditure 182 days
 * before each year end, the opening investment value on the period's first day, the closing one on its last), the
 * XIRR of those flows, and their NPV at the post-tax WACC.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { parameterLookup } from "../parameters.js";
import { intSetting } from "../settings.js";
import { dayNumber, fyLabel, isoDate, lastDayOfMonth } from "../time.js";
import { allocatedId, ASSET_TOTALS } from "./allocation.js";
import { BUILDING_BLOCKS } from "./buildingBlocks.js";
import { COMCOM_EXPENDITURE_DAYS, COMCOM_NPV_TOLERANCE, COMCOM_REVENUE_DAYS, npv, xirr, type Flow } from "./comcomChecks.js";
import { inputNodeId } from "./inputs.js";
import { PERIODS, TIMING_EARLIER, TIMING_SETTINGS, timesFor, timingAt } from "./periods.js";
import { PRICES } from "./prices.js";

export const COMCOM_S18 = "comcom_s18";
export const COMCOM_S19 = "comcom_s19";
export const COMCOM_S20 = "comcom_s20";
/** How many capital expenditure projects S18(xi) names before the rest go to "Other capital expenditure". */
export const KEY_PROJECTS = 12;
/** Column names for cells that are not a year. */
export const FIRST_DAY = "First day of pricing period";
export const LAST_DAY = "Last day of pricing period";
export const VALUE = "Value";

const ZERO = new Decimal(0);
const dec = (v: unknown) => (v === null || v === undefined || v === "" ? ZERO : new Decimal(String(v)));
type Row = Table["rows"][number];
const COMCOM_TIMING = { timing: "days" as const, revenueDays: COMCOM_REVENUE_DAYS, expenditureDays: COMCOM_EXPENDITURE_DAYS };

/** The columns every schedule table has. */
const COLUMNS: Table["columns"] = [
  { name: "Version", role: "dimension", type: "string" },
  { name: "Period", role: "dimension", type: "string" },
  { name: "Schedule", role: "dimension", type: "string" },
  { name: "Section", role: "dimension", type: "string" },
  { name: "Line", role: "dimension", type: "string" },
  { name: "Column", role: "dimension", type: "string" },
  { name: "Item", role: "attribute", type: "string" },
  { name: "Date", role: "attribute", type: "string" },
  { name: "Value", role: "fact", type: "decimal", aggregation: { kind: "none" } },
  { name: "Text", role: "attribute", type: "string" },
  { name: "Unit", role: "attribute", type: "string" },
];

/** Collects a schedule's cells in template order. */
function writer(rows: Table["rows"], version: string, period: string, schedule: string) {
  return (section: string, line: string, item: string, column: string, value: Decimal | null, opts: { date?: string | null; text?: string | null; unit?: string } = {}) =>
    rows.push({ Version: version, Period: period, Schedule: schedule, Section: section, Line: line, Column: column, Item: item, Date: opts.date ?? null, Value: value === null ? null : value.toString(), Text: opts.text ?? null, Unit: opts.unit ?? "$000" });
}

/** Global pricing periods with their years, in time order. */
function globalPeriods(table: Table): Array<[string, number[]]> {
  const periods = new Map<string, number[]>();
  for (const p of table.rows) {
    if (p.Period === null || p.Period === undefined) continue;
    periods.set(String(p.Period), [...(periods.get(String(p.Period)) ?? []), Number(String(p.FY).slice(2))]);
  }
  return [...periods].sort(([, a], [, b]) => a[0]! - b[0]!);
}

const FIELDS = ["Opening", "Closing", "Additions", "Revaluation", "Depreciation", "Disposals"] as const;
type Field = (typeof FIELDS)[number];

/** Asset totals, building blocks and prices indexed for summing over a set of end points. */
function indexResults(nodes: Readonly<Record<string, Table>>) {
  const assets = new Map<string, Row>();
  for (const r of nodes[ASSET_TOTALS]!.rows) assets.set(JSON.stringify([r.Version, r.FY, r["End point"]]), r);
  const blocks = new Map<string, Row>();
  for (const r of nodes[BUILDING_BLOCKS]!.rows) blocks.set(JSON.stringify([r.Version, r.FY, r["End point"]]), r);
  const priceRows = nodes[PRICES]!.rows;
  const priced = [...new Set(priceRows.map((r) => String(r.Version)))];
  /** End points priced in each version's period, and every end point any charge recovers per version. */
  const inPeriod = new Map<string, Set<string>>();
  const charged = new Map<string, Set<string>>();
  for (const r of priceRows) {
    const k = JSON.stringify([r.Version, r.Period]);
    inPeriod.set(k, (inPeriod.get(k) ?? new Set()).add(String(r.Recovers)));
    charged.set(String(r.Version), (charged.get(String(r.Version)) ?? new Set()).add(String(r.Recovers)));
  }
  const asset = (version: string, fy: string, ends: string[], f: Field) => ends.reduce((s, e) => s.plus(dec(assets.get(JSON.stringify([version, fy, e]))?.[f])), ZERO);
  const hasAssets = (version: string, fy: string, ends: string[]) => ends.some((e) => assets.has(JSON.stringify([version, fy, e])));
  const block = (version: string, fy: string, ends: string[], col: string) => ends.reduce((s, e) => s.plus(dec(blocks.get(JSON.stringify([version, fy, e]))?.[col])), ZERO);
  /** Charge revenue and other revenue in a year, from the period's own price rows (inside) or every other period's (outside). */
  const revenue = (version: string, period: string, fy: string, inside: boolean) => {
    let charges = ZERO;
    let other = ZERO;
    for (const r of priceRows) {
      if (r.Version !== version || r.FY !== fy || (String(r.Period) === period) !== inside) continue;
      charges = charges.plus(dec(r.Revenue));
      other = other.plus(dec(r["Other revenue"]));
    }
    return { charges, other };
  };
  const sorted = (s: Set<string> | undefined) => [...(s ?? [])].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return {
    priced,
    endsInPeriod: (version: string, period: string) => sorted(inPeriod.get(JSON.stringify([version, period]))),
    endsCharged: (version: string) => sorted(charged.get(version)),
    asset,
    hasAssets,
    block,
    revenue,
  };
}

/** Day numbers and dates of a period's cash flows on the template's default timing. */
function periodDates(yem: number, years: number[]) {
  const yearEnd = (y: number) => dayNumber(lastDayOfMonth(y, yem));
  const first = years[0]!;
  return {
    firstDay: isoDate(yearEnd(first - 1) + 1),
    lastDay: isoDate(yearEnd(years[years.length - 1]!)),
    yearStart: (fy: number) => isoDate(yearEnd(fy - 1) + 1),
    yearEnd: (fy: number) => isoDate(yearEnd(fy)),
    revenue: (fy: number) => isoDate(yearEnd(fy) - COMCOM_REVENUE_DAYS),
    expenditure: (fy: number) => isoDate(yearEnd(fy) - COMCOM_EXPENDITURE_DAYS),
  };
}

interface YearFigures {
  fy: number;
  label: string;
  opening: Decimal;
  closing: Decimal;
  depreciation: Decimal;
  revaluation: Decimal;
  additions: Decimal;
  disposals: Decimal;
  /** Change from the previous year's closing value to this year's opening (cost allocation), zero in the first year. */
  adjustment: Decimal;
  opex: Decimal;
  tax: Decimal;
  revenue: Decimal;
}

/**
 * The template's IRR sections (S18(i)-(ii), S19(i)) for one period over a set of end points: the cash flows, their
 * XIRR, the NPV at the IRR and at the WACC, and each year's annual and period-to-date IRR (CALC-SCHED-002, 003).
 */
function irrSections(put: ReturnType<typeof writer>, s: string, yem: number, years: number[], figures: YearFigures[], wacc: Decimal, openingLabel: string, annual: boolean) {
  const dates = periodDates(yem, years);
  const first = years[0]!;
  const sec = `${s}(i)`;
  const opening = figures[0]!.opening;
  const closing = figures[figures.length - 1]!.closing;
  put(sec, "6", openingLabel, FIRST_DAY, opening, { date: dates.firstDay });
  put(sec, "7", "Forecast opening carry forward adjustment", FIRST_DAY, ZERO, { date: dates.firstDay });
  put(sec, "8", "Opening investment value", FIRST_DAY, opening, { date: dates.firstDay });
  for (const f of figures) put(sec, "9", s === "18" ? "Forecast total revenue requirement" : "Forecast revenue for services applicable to price setting event", f.label, f.revenue, { date: dates.revenue(f.fy) });
  for (const f of figures) put(sec, "10", "Forecast assets commissioned", f.label, f.additions, { date: dates.expenditure(f.fy) });
  for (const f of figures) put(sec, "11", "Forecast cash flow from asset disposals", f.label, f.disposals, { date: dates.expenditure(f.fy) });
  for (const f of figures) put(sec, "12", "Forecast operational expenditure", f.label, f.opex, { date: dates.expenditure(f.fy) });
  for (const f of figures) put(sec, "13", "Forecast unlevered tax", f.label, f.tax, { date: dates.expenditure(f.fy) });
  for (const f of figures.slice(1)) put(sec, "13a", "Forecast adjustment resulting from cost allocation (model addition, on the year's first day)", f.label, f.adjustment, { date: dates.yearStart(f.fy) });
  put(sec, "14", "Forecast closing asset base", LAST_DAY, closing, { date: dates.lastDay });
  put(sec, "15", "Forecast closing carry forward adjustment", LAST_DAY, ZERO, { date: dates.lastDay });
  put(sec, "16", "Forecast closing investment value", LAST_DAY, closing, { date: dates.lastDay });

  // The flows: on the first day, at expenditure dates, at revenue dates, at later years' starts and on the last day.
  const flows: Flow[] = [];
  const at = (fy: number) => timesFor(COMCOM_TIMING, yem, first, fy);
  put(sec, "17", "Forecast net cash flows", FIRST_DAY, opening.negated(), { date: dates.firstDay });
  flows.push({ t: ZERO, amount: opening.negated() });
  for (const f of figures) {
    const spend = f.additions.minus(f.disposals).plus(f.opex).plus(f.tax).negated();
    put(sec, "18", "Forecast net cash flows", f.label, spend, { date: dates.expenditure(f.fy) });
    flows.push({ t: at(f.fy).exp, amount: spend });
  }
  for (const f of figures) {
    put(sec, "19", "Forecast net cash flows", f.label, f.revenue, { date: dates.revenue(f.fy) });
    flows.push({ t: at(f.fy).rev, amount: f.revenue });
  }
  for (const f of figures.slice(1)) flows.push({ t: at(f.fy).open, amount: f.adjustment.negated() });
  put(sec, "20", "Forecast net cash flows", LAST_DAY, closing, { date: dates.lastDay });
  flows.push({ t: at(years[years.length - 1]!).close, amount: closing });

  const irr = xirr(flows, wacc);
  const atWacc = npv(flows, wacc).value;
  put(sec, "21", "Forecast post-tax IRR", FIRST_DAY, irr, { date: dates.firstDay, unit: "rate", text: irr ? null : "IRR not found" });
  put(sec, "22", "NPV value", FIRST_DAY, irr ? npv(flows, irr).value : null, { date: dates.firstDay });
  put(sec, "23", "NPV check", FIRST_DAY, null, { date: dates.firstDay, text: irr && npv(flows, irr).value.abs().lt(COMCOM_NPV_TOLERANCE) ? "OK" : "ERROR", unit: "" });
  put(sec, "23a", "Post-tax WACC (model addition)", FIRST_DAY, wacc, { unit: "rate" });
  put(sec, "23b", "NPV at post-tax WACC (model addition; zero when IRR = WACC)", FIRST_DAY, atWacc);
  put(sec, "23c", "IRR proof (model addition)", FIRST_DAY, null, { text: atWacc.abs().lt(COMCOM_NPV_TOLERANCE) ? "IRR = WACC" : "IRR differs from WACC", unit: "" });

  if (!annual) return;
  // 18(ii): each year's own IRR (opening investment at its start, closing value at its end), and the IRR from the period's start.
  const sec2 = `${s}(ii)`;
  figures.forEach((f, i) => {
    const t0 = at(f.fy).open;
    const spend = (x: YearFigures) => x.additions.minus(x.disposals).plus(x.opex).plus(x.tax).negated();
    const yearFlows: Flow[] = [
      { t: ZERO, amount: f.opening.negated() },
      { t: at(f.fy).exp.minus(t0), amount: spend(f) },
      { t: at(f.fy).rev.minus(t0), amount: f.revenue },
      { t: at(f.fy).close.minus(t0), amount: f.closing },
    ];
    const toDate: Flow[] = [{ t: ZERO, amount: opening.negated() }];
    figures.slice(0, i + 1).forEach((x, j) => {
      if (j > 0) toDate.push({ t: at(x.fy).open, amount: x.adjustment.negated() });
      toDate.push({ t: at(x.fy).exp, amount: spend(x) }, { t: at(x.fy).rev, amount: x.revenue });
    });
    toDate.push({ t: at(f.fy).close, amount: f.closing });
    put(sec2, "28", "Forecast closing asset base", f.label, f.closing);
    put(sec2, "30", "Forecast closing investment value", f.label, f.closing);
    put(sec2, "31", "Forecast post-tax IRR - annual", f.label, xirr(yearFlows, wacc), { unit: "rate" });
    put(sec2, "32", "Forecast post-tax IRR - period to date", f.label, xirr(toDate, wacc), { unit: "rate" });
  });
}

/** One period's year figures over a set of end points. */
function yearFigures(ix: ReturnType<typeof indexResults>, version: string, period: string, years: number[], ends: string[], withOutside: boolean): YearFigures[] {
  return years.map((fy, i) => {
    const label = fyLabel(fy);
    const a = (f: Field) => ix.asset(version, label, ends, f);
    const inside = ix.revenue(version, period, label, true);
    const outside = withOutside ? ix.revenue(version, period, label, false) : { charges: ZERO, other: ZERO };
    return {
      fy,
      label,
      opening: a("Opening"),
      closing: a("Closing"),
      depreciation: a("Depreciation"),
      revaluation: a("Revaluation"),
      additions: a("Additions"),
      disposals: a("Disposals"),
      adjustment: i === 0 ? ZERO : a("Opening").minus(ix.asset(version, fyLabel(fy - 1), ends, "Closing")),
      opex: ix.block(version, label, ends, "Opex"),
      tax: ix.block(version, label, ends, "Tax"),
      revenue: inside.charges.plus(inside.other).plus(outside.charges).plus(outside.other),
    };
  });
}

/** The timing assumptions section (S18(v), S19(iv)): the airport's days and the default (CALC-SCHED-004). */
function timingSection(put: ReturnType<typeof writer>, sec: string, lines: [string, string, string, string, string], settings: Parameters<typeof intSetting>[0], years: number[], yem: number) {
  const t = timingAt(settings, years[0]!);
  const dates = periodDates(yem, years);
  put(sec, lines[0], "Year of most recent annual disclosure (year ended)", VALUE, null, { text: dates.yearEnd(years[0]! - 1), unit: "date" });
  put(sec, lines[1], "First day of pricing period", VALUE, null, { text: dates.firstDay, unit: "date" });
  const airport = (days: number | null) => (t.timing === "days" && days !== null ? new Decimal(days) : null);
  const note = t.timing === "days" ? null : `priced ${t.timing}; no days before year end`;
  put(sec, lines[2], "Cash flow timing - revenues: Airport assumption", VALUE, airport(t.revenueDays), { text: note, unit: "days" });
  put(sec, `${lines[2]}d`, "Cash flow timing - revenues: Default assumption", VALUE, new Decimal(COMCOM_REVENUE_DAYS), { unit: "days" });
  put(sec, lines[3], "Cash flow timing - expenditure: Airport assumption", VALUE, airport(t.expenditureDays), { text: note, unit: "days" });
  put(sec, `${lines[3]}d`, "Cash flow timing - expenditure: Default assumption", VALUE, new Decimal(COMCOM_EXPENDITURE_DAYS), { unit: "days" });
}

/** The opening asset base section (S18(vii), S19(vi)): from the last year before the period to its first day (CALC-SCHED-005). */
function openingRabSection(put: ReturnType<typeof writer>, sec: string, first: number, lines: string[], ix: ReturnType<typeof indexResults>, version: string, ends: string[], label: string) {
  const before = fyLabel(first - 1);
  const opening = ix.asset(version, fyLabel(first), ends, "Opening");
  const prior = ix.hasAssets(version, before, ends) ? ix.asset(version, before, ends, "Closing") : opening;
  put(sec, lines[0]!, `${label} as at the end of ${before}`, VALUE, prior);
  put(sec, lines[1]!, "Forecast depreciation", VALUE, ZERO);
  put(sec, lines[2]!, "Forecast revaluations", VALUE, ZERO);
  put(sec, lines[3]!, "Assets commissioned", VALUE, ZERO);
  put(sec, lines[4]!, "Asset disposals", VALUE, ZERO);
  put(sec, lines[5]!, "Forecast adjustment resulting from cost allocation", VALUE, opening.minus(prior));
  put(sec, lines[6]!, `Estimate of ${label.toLowerCase()} at start of price setting event`, VALUE, opening);
}

/** The forecast asset base roll-forward (S18(viii), S19(vii)), from the year before the period when the model has it (CALC-SCHED-005). */
function assetBaseSection(put: ReturnType<typeof writer>, sec: string, lines: string[], ix: ReturnType<typeof indexResults>, version: string, years: number[], ends: string[], label: string) {
  const all = ix.hasAssets(version, fyLabel(years[0]! - 1), ends) ? [years[0]! - 1, ...years] : years;
  all.forEach((fy, i) => {
    const l = fyLabel(fy);
    const a = (f: Field) => ix.asset(version, l, ends, f);
    const previous = i === 0 ? a("Opening") : ix.asset(version, fyLabel(fy - 1), ends, "Closing");
    put(sec, lines[0]!, `${label}—previous year`, l, previous);
    put(sec, lines[1]!, "Forecast depreciation", l, a("Depreciation"));
    put(sec, lines[2]!, "Forecast revaluations", l, a("Revaluation"));
    put(sec, lines[3]!, "Assets commissioned", l, a("Additions"));
    put(sec, lines[4]!, "Asset disposals", l, a("Disposals"));
    put(sec, lines[5]!, "Forecast adjustment resulting from cost allocation", l, a("Opening").minus(previous));
    put(sec, lines[6]!, label, l, a("Closing"));
  });
}

const PRICING_READS = {
  datasets: [] as string[],
  settings: [...TIMING_SETTINGS],
  optionalSettings: [...TIMING_EARLIER],
  nodes: [PRICES, BUILDING_BLOCKS, ASSET_TOTALS, PERIODS, inputNodeId("parameters")],
};

/** Node "comcom_s19": Schedule 19, the pricing asset base revenue requirement (CALC-SCHED-001 to 006). */
export const comcomS19Node: CalcNode = {
  id: COMCOM_S19,
  version: 1,
  reads: PRICING_READS,
  run({ settings, nodes }) {
    const yem = intSetting(settings, "yearEndMonth");
    const params = parameterLookup(nodes[inputNodeId("parameters")]!);
    const ix = indexResults(nodes);
    const rows: Table["rows"] = [];
    for (const version of params.versions.filter((v) => ix.priced.includes(v))) {
      for (const [period, years] of globalPeriods(nodes[PERIODS]!)) {
        const ends = ix.endsInPeriod(version, period);
        if (!ends.length) continue;
        const put = writer(rows, version, period, "S19");
        const wacc = params.need(version, fyLabel(years[0]!), "WACC");
        const figures = yearFigures(ix, version, period, years, ends, false);
        put("19", "0", "End points priced in the period (model addition)", VALUE, null, { text: ends.join(", "), unit: "" });
        irrSections(put, "19", yem, years, figures, wacc, "Opening asset base (applicable to price setting)", false);
        for (const [line, item] of [["28", "Default revaluation gain/loss adjustment"], ["29", "Risk allocation adjustment"], ["30", "Other carry forward adjustments"], ["31", "Forecast opening carry forward adjustment"]] as const) put("19(ii)", line, item, VALUE, ZERO);
        put("19(iii)", "37", "Total forecast closing carry forward adjustment", VALUE, ZERO);
        timingSection(put, "19(iv)", ["47", "48", "52", "54", ""], settings, years, yem);
        for (const f of figures) {
          const r = ix.revenue(version, period, f.label, true);
          put("19(v)", "61", "Forecast revenue from airport activity charges applicable to the price setting event", f.label, r.charges);
          put("19(v)", "62", "Forecast lease, rental and concession income (applicable to the price setting event)", f.label, r.other);
          put("19(v)", "63", "Forecast other operating revenue (applicable to the price setting event)", f.label, ZERO);
          put("19(v)", "64", "Forecast pricing revenue for services applicable to the price setting event", f.label, f.revenue);
          put("19(v)", "65", "Forecast operational expenditure", f.label, f.opex);
          put("19(v)", "66", "Forecast depreciation", f.label, f.depreciation);
          put("19(v)", "67", "Forecast unlevered tax", f.label, f.tax);
          put("19(v)", "68", "Forecast revaluations", f.label, f.revaluation);
          put("19(v)", "69", "Forecast regulatory profit / (loss)", f.label, f.revenue.minus(f.opex).minus(f.depreciation).minus(f.tax).plus(f.revaluation));
          put("19(v)", "70", "Forecast cost of capital", f.label, params.need(version, f.label, "WACC"), { unit: "rate" });
          put("19(v)", "71", "Forecast pricing revenue requirement (excluding forecast revenue from assets held for future use)", f.label, r.charges);
          put("19(v)", "72", "Forecast revenues from assets held for future use charges", f.label, ZERO);
          put("19(v)", "73", "Forecast pricing revenue requirement from airport charges (including forecast assets held for future use revenue)", f.label, r.charges);
        }
        openingRabSection(put, "19(vi)", years[0]!, ["79", "80", "81", "82", "83", "84", "85"], ix, version, ends, "Regulated asset base (applicable to price setting)");
        assetBaseSection(put, "19(vii)", ["90", "91", "92", "93", "94", "95", "96"], ix, version, years, ends, "Forecast pricing asset base");
      }
    }
    return { name: COMCOM_S19, columns: COLUMNS, rows };
  },
};

/** Node "comcom_s18": Schedule 18, the total asset base revenue requirement (CALC-SCHED-001 to 007). */
export function makeComcomS18Node(capex: boolean): CalcNode {
  return {
    id: COMCOM_S18,
    version: 1,
    reads: { ...PRICING_READS, nodes: [...PRICING_READS.nodes, ...(capex ? [allocatedId("capex")] : [])] },
    run({ settings, nodes }) {
      const yem = intSetting(settings, "yearEndMonth");
      const params = parameterLookup(nodes[inputNodeId("parameters")]!);
      const ix = indexResults(nodes);
      const capexRows = capex ? nodes[allocatedId("capex")]!.rows : [];
      const rows: Table["rows"] = [];
      for (const version of params.versions.filter((v) => ix.priced.includes(v))) {
        const ends = ix.endsCharged(version);
        for (const [period, years] of globalPeriods(nodes[PERIODS]!)) {
          if (!ix.endsInPeriod(version, period).length) continue;
          const put = writer(rows, version, period, "S18");
          const wacc = params.need(version, fyLabel(years[0]!), "WACC");
          const figures = yearFigures(ix, version, period, years, ends, true);
          put("18", "0", "End points in the total asset base (model addition)", VALUE, null, { text: ends.join(", "), unit: "" });
          irrSections(put, "18", yem, years, figures, wacc, "Opening RAB", true);
          for (const [line, item] of [["37", "Default revaluation gain/loss adjustment"], ["38", "Risk allocation adjustment"], ["39", "Other carry forward adjustments"], ["40", "Forecast opening carry forward adjustment"]] as const) put("18(iii)", line, item, VALUE, ZERO);
          put("18(iv)", "46", "Total forecast closing carry forward adjustment", VALUE, ZERO);
          timingSection(put, "18(v)", ["56", "57", "61", "63", ""], settings, years, yem);
          for (const f of figures) {
            const inside = ix.revenue(version, period, f.label, true);
            const outside = ix.revenue(version, period, f.label, false);
            put("18(vi)", "70", "Forecast revenue for services applicable to the price setting event (excluding forecast assets held for future use revenue)", f.label, inside.charges.plus(inside.other));
            put("18(vi)", "71", "Forecast lease, rental and concession income (not applicable to the price setting event)", f.label, outside.other);
            put("18(vi)", "72", "Forecast other operating revenue (not applicable to the price setting event)", f.label, outside.charges);
            put("18(vi)", "73", "Forecast total revenue requirement (excluding assets held for future use revenue)", f.label, f.revenue);
            put("18(vi)", "74", "Forecast operational expenditure", f.label, f.opex);
            put("18(vi)", "75", "Forecast depreciation", f.label, f.depreciation);
            put("18(vi)", "76", "Forecast unlevered tax", f.label, f.tax);
            put("18(vi)", "77", "Forecast revaluations", f.label, f.revaluation);
            put("18(vi)", "78", "Forecast regulatory profit / (loss)", f.label, f.revenue.minus(f.opex).minus(f.depreciation).minus(f.tax).plus(f.revaluation));
            put("18(vi)", "79", "Forecast cost of capital", f.label, params.need(version, f.label, "WACC"), { unit: "rate" });
            put("18(vi)", "83", "Forecast total revenue requirement (excluding assets held for future use revenue)", f.label, f.revenue);
            put("18(vi)", "84", "Forecast assets held for future use revenue", f.label, ZERO);
            put("18(vi)", "85", "Forecast total revenue requirement (including forecast assets held for future use revenue)", f.label, f.revenue);
          }
          put("18(vi)", "80", "Post-tax WACC at price setting event", VALUE, wacc, { unit: "rate" });
          openingRabSection(put, "18(vii)", years[0]!, ["91", "92", "93", "94", "95", "96", "97"], ix, version, ends, "Regulatory asset base");
          assetBaseSection(put, "18(viii)", ["102", "103", "104", "105", "106", "107", "108"], ix, version, years, ends, "Forecast asset base");
          if (capex) capexSection(put, capexRows, version, years, ends);
          for (const f of figures) put("18(xii)", "169", "Forecast operational expenditure", f.label, f.opex);
          for (const f of figures) {
            put("18(xiv)", "181", "Forecast pricing CPI (%)", f.label, params.get(version, f.label, "CPI") ?? null, { unit: "rate" });
            put("18(xiv)", "190", "Total forecast revaluations", f.label, f.revaluation);
          }
        }
      }
      return { name: COMCOM_S18, columns: COLUMNS, rows };
    },
  };
}

/**
 * S18(xi): capital expenditure in each year of the period over the total asset base's end points, the largest
 * KEY_PROJECTS projects by spend over the period named, the rest as Other capital expenditure (CALC-SCHED-007).
 */
function capexSection(put: ReturnType<typeof writer>, capexRows: Table["rows"], version: string, years: number[], ends: string[]) {
  const labels = years.map(fyLabel);
  const endSet = new Set(ends);
  const spend = new Map<string, Map<string, Decimal>>();
  for (const r of capexRows) {
    if (r.Version !== version || !labels.includes(String(r.FY)) || !endSet.has(String(r["End point"]))) continue;
    const project = String(r.Project ?? "(no project)");
    const byYear = spend.get(project) ?? new Map<string, Decimal>();
    byYear.set(String(r.FY), (byYear.get(String(r.FY)) ?? ZERO).plus(dec(r.Amount)));
    spend.set(project, byYear);
  }
  const total = (m: Map<string, Decimal>) => [...m.values()].reduce((s, v) => s.plus(v), ZERO);
  const ranked = [...spend].sort(([a, x], [b, y]) => {
    const c = total(y).comparedTo(total(x));
    return c !== 0 ? c : a < b ? -1 : a > b ? 1 : 0;
  });
  const key = ranked.slice(0, KEY_PROJECTS);
  const rest = ranked.slice(KEY_PROJECTS);
  key.forEach(([project, byYear], i) => {
    for (const l of labels) put("18(xi)", String(146 + i), project, l, byYear.get(l) ?? ZERO);
  });
  for (const l of labels) {
    put("18(xi)", "158", "Other capital expenditure", l, rest.reduce((s, [, m]) => s.plus(m.get(l) ?? ZERO), ZERO));
    put("18(xi)", "159", "Total capital expenditure", l, ranked.reduce((s, [, m]) => s.plus(m.get(l) ?? ZERO), ZERO));
  }
}

/**
 * Node "comcom_s20": Schedule 20, the demand forecast for each priced version and period, from that version's
 * traffic (CALC-SCHED-008). The model's movements are taken as landings, as landing charges are levied on them.
 */
export const comcomS20Node: CalcNode = {
  id: COMCOM_S20,
  version: 1,
  reads: { datasets: [], settings: [], nodes: [PRICES, PERIODS, inputNodeId("traffic"), inputNodeId("parameters")] },
  run({ nodes }) {
    const params = parameterLookup(nodes[inputNodeId("parameters")]!);
    const priced = new Set(nodes[PRICES]!.rows.map((r) => String(r.Version)));
    const traffic = nodes[inputNodeId("traffic")]!;
    const has = (c: string) => traffic.columns.some((x) => x.name === c);
    const rows: Table["rows"] = [];
    const sorted = (xs: Iterable<string>) => [...new Set(xs)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    for (const version of params.versions.filter((v) => priced.has(v))) {
      const mine = traffic.rows.filter((r) => r.Version === version);
      for (const [period, years] of globalPeriods(nodes[PERIODS]!)) {
        const put = writer(rows, version, period, "S20");
        const labels = years.map(fyLabel);
        const sum = (fy: string, fact: string, keep: (r: Row) => boolean) => (has(fact) ? mine.filter((r) => r.FY === fy && keep(r)).reduce((s, r) => s.plus(dec(r[fact])), ZERO) : null);
        const market = (r: Row) => String(r.Market ?? "");
        const other = (r: Row) => market(r) !== "Domestic" && market(r) !== "International";
        const bands = has("Weight band") ? sorted(mine.map((r) => String(r["Weight band"] ?? "(no weight band)"))) : [];
        const band = (b: string) => (r: Row) => String(r["Weight band"] ?? "(no weight band)") === b;
        for (const l of labels) {
          const p = (keep: (r: Row) => boolean) => ({ unit: "passengers" as const, value: sum(l, "Passengers", keep) });
          for (const [line, item, keep] of [
            ["12+15", "Number of passengers during year: Domestic (inbound and outbound together)", (r: Row) => market(r) === "Domestic"],
            ["13+16", "Number of passengers during year: International (inbound and outbound together)", (r: Row) => market(r) === "International"],
            ["14+17", "Number of passengers during year: Total (inbound and outbound together)", () => true],
          ] as const) {
            const v = p(keep);
            put("20a", line, item, l, v.value, { unit: v.unit });
          }
          bands.forEach((b, i) => put("20b", `27-29.${i + 1}`, `Landings during year (total number of aircraft): ${b}`, l, sum(l, "Movements", band(b)), { unit: "landings" }));
          put("20b", "30", "Landings during year (total number of aircraft): Total", l, sum(l, "Movements", () => true), { unit: "landings" });
          bands.forEach((b, i) => put("20b", `31-33.${i + 1}`, `Landings during year (total MCTOW in tonnes): ${b}`, l, sum(l, "MCTOW", band(b)), { unit: "tonnes" }));
          put("20b", "34", "Landings during year (total MCTOW in tonnes): Total", l, sum(l, "MCTOW", () => true), { unit: "tonnes" });
          put("20b", "35", "Landings during year (total number of aircraft): Air passenger services—international", l, sum(l, "Movements", (r) => market(r) === "International"), { unit: "landings" });
          put("20b", "36", "Landings during year (total number of aircraft): Air passenger services—domestic", l, sum(l, "Movements", (r) => market(r) === "Domestic"), { unit: "landings" });
          put("20b", "37", "Landings during year (total number of aircraft): Other aircraft", l, sum(l, "Movements", other), { unit: "landings" });
          put("20b", "38", "Landings during year (total MCTOW in tonnes): Air passenger services—international", l, sum(l, "MCTOW", (r) => market(r) === "International"), { unit: "tonnes" });
          put("20b", "39", "Landings during year (total MCTOW in tonnes): Air passenger services—domestic", l, sum(l, "MCTOW", (r) => market(r) === "Domestic"), { unit: "tonnes" });
          put("20b", "40", "Landings during year (total MCTOW in tonnes): Other aircraft", l, sum(l, "MCTOW", other), { unit: "tonnes" });
        }
      }
    }
    return { name: COMCOM_S20, columns: COLUMNS, rows };
  },
};

/** Exported for tests: the ISO dates the schedules put on a period's cash flows. */
export const scheduleDates = periodDates;
