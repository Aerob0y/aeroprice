/**
 * Chart views: the named charts of the catalogue (docs/modules/graphing/catalogue.md), each built from result
 * tables with the same exact sums and filters as `aggregate`. Pure: no model values beyond sums, filters, sorting
 * and the choice of what to draw. Ratios and indexes come from calculation nodes, never from here.
 */
import type { ChartData, ChartSpec } from "../contracts/chart.js";
import type { Table } from "../contracts/table.js";
import Decimal from "decimal.js";
import { aggregate, BLANK, financialYearLabel, naturalSort } from "./aggregate.js";
import { BRIDGE_FALL, BRIDGE_RISE, BRIDGE_TOTAL } from "./bridge.js";

/** The version picked for a view and an optional baseline to compare it with (drawn dashed or faded). */
export interface VersionPick {
  version: string;
  baseline: string | null;
}

const text = (v: unknown) => (v === null || v === undefined ? BLANK : String(v));

/** Distinct values of a column, in natural order. */
export function distinctValues(table: Table, col: string): string[] {
  if (!table.columns.some((c) => c.name === col)) return [];
  return [...new Set(table.rows.map((r) => text(r[col])))].sort(naturalSort);
}

/** The version filter of a view: the chosen version first (drawn solid), then the baseline. */
export function versionFilter(pick: VersionPick): string[] {
  return pick.baseline && pick.baseline !== pick.version ? [pick.version, pick.baseline] : [pick.version];
}

/** The first year of each pricing period in a table with Period and FY columns, in time order. */
export function periodStarts(table: Table, x = "FY"): { period: string; at: string }[] {
  const first = new Map<string, string>();
  for (const r of table.rows) {
    if (r.Period === null || r.Period === undefined) continue;
    const p = String(r.Period), fy = text(r[x]);
    const cur = first.get(p);
    if (cur === undefined || naturalSort(fy, cur) < 0) first.set(p, fy);
  }
  return [...first].map(([period, at]) => ({ period, at })).sort((a, b) => naturalSort(a.at, b.at));
}

/**
 * The period lines to draw on a chart with these categories (GRA-PRICE-008): one line per year, however many periods
 * start in it, labelled with their names ("A, B" or "A, B +2" past two), and a label row (0 or 1) that moves a label up
 * a row when the line before it on its row is within `gap` categories, so close labels never sit on each other.
 */
export function periodMarks(starts: { period: string; at: string }[], categories: readonly string[], gap = 3): { at: string; label: string; periods: string[]; row: number }[] {
  const byYear = new Map<string, string[]>();
  for (const s of starts) {
    if (!categories.includes(s.at)) continue;
    const names = byYear.get(s.at) ?? [];
    if (!names.includes(s.period)) names.push(s.period);
    byYear.set(s.at, names);
  }
  const lastOnRow: number[] = [-Infinity, -Infinity];
  return [...byYear].sort((a, b) => categories.indexOf(a[0]) - categories.indexOf(b[0])).map(([at, periods]) => {
    const i = categories.indexOf(at);
    const row = i - lastOnRow[0]! >= gap ? 0 : i - lastOnRow[1]! >= gap ? 1 : lastOnRow[0]! <= lastOnRow[1]! ? 0 : 1;
    lastOnRow[row] = i;
    const label = periods.length > 2 ? `${periods.slice(0, 2).join(", ")} +${periods.length - 2}` : periods.join(", ");
    return { at, label, periods, row };
  });
}

/** The Item of `period_steps` rows for the average price per passenger (CALC-STEP-001). */
export const STEP_AVERAGE = "Average per passenger";

const signedPercent = (rate: unknown) => {
  const p = new Decimal(String(rate)).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  return `${p.isNegative() ? "-" : "+"}${p.abs().toString()}%`;
};

/**
 * The period-start callouts on the average price chart (UI-BASE-002): for the chosen version, at each period's first
 * year, the average price per passenger's change from the year before and the charge whose price moved most, from
 * `period_steps` (the changes are the node's; this only picks and words them).
 */
export function periodCallouts(steps: Table | undefined, version: string): { at: string; lines: string[] }[] {
  if (!steps) return [];
  const byYear = new Map<string, { average?: Table["rows"][number]; top?: Table["rows"][number] }>();
  for (const r of steps.rows) {
    if (r.Version !== version) continue;
    const at = text(r.FY);
    const c = byYear.get(at) ?? {};
    if (r.Item === STEP_AVERAGE) c.average = r;
    else if (!c.top || new Decimal(String(r.Change)).abs().gt(new Decimal(String(c.top.Change)).abs())) c.top = r;
    byYear.set(at, c);
  }
  return [...byYear].sort((a, b) => naturalSort(a[0], b[0])).filter(([, c]) => c.average || c.top).map(([at, c]) => {
    const r = c.average ?? c.top!;
    const lines = [`${text(r.Period)} starts`];
    if (c.average) lines.push(`${signedPercent(c.average.Change)} a passenger`);
    if (c.top) lines.push(`${text(c.top.Item)} ${signedPercent(c.top.Change)}`);
    return { at, lines };
  });
}

/** End points recovered by at least one charge: the `Recovers` values of the prices result. */
export function pricedEndPoints(prices: Table | undefined): string[] {
  return prices ? distinctValues(prices, "Recovers").filter((e) => e !== BLANK) : [];
}

const spec = (p: Omit<ChartSpec, "id" | "drill" | "filters" | "type"> & Partial<ChartSpec>): ChartSpec => ({
  id: `view:${p.node}:${p.measure}`,
  drill: null,
  filters: {},
  type: "line",
  ...p,
});

/** C01: one line per charge of the chosen basis, price by FY; the baseline's lines dashed (GRA-PRICE-001). */
export function pricePathSpec(pick: VersionPick, basis: string): ChartSpec {
  return spec({ title: "Price per unit", node: "prices", measure: "Price", x: "FY", series: "Charge", filters: { Version: versionFilter(pick), Basis: [basis] } });
}

/** C02: the average price per passenger from the `average_price` node, one line per version (GRA-PRICE-003). */
export function averagePriceSpec(pick: VersionPick): ChartSpec {
  return spec({ title: "Average price per passenger", node: "average_price", measure: "Average price", x: "FY", series: null, filters: { Version: versionFilter(pick) } });
}

/** The parts of the revenue requirement, in stacking order (C04). Revaluation and Other revenue are negative in `building_blocks`. */
export const BLOCKS = ["Opex", "Depreciation", "Return on capital", "Tax", "Revaluation", "Other revenue"] as const;
export const REQUIREMENT = "Revenue requirement";

/** Lay several one-series chart data side by side on the union of their categories. */
function combine(parts: { name: string; data: ChartData }[], seriesColumn: string | null): ChartData {
  const categories = [...new Set(parts.flatMap((p) => p.data.categories))].sort(naturalSort);
  const series = parts.map(({ name, data }) => {
    const only = data.series[0];
    return { name, values: categories.map((c) => (only ? (only.values[data.categories.indexOf(c)] ?? null) : null)) };
  });
  return { categories, series, seriesColumn, versions: null };
}

/**
 * C04: required revenue by building block for the chosen version, summed over the given end points: one series per
 * block, then the requirement, then the baseline's requirement when a baseline is chosen.
 */
export function buildingBlocksData(table: Table, pick: VersionPick, endPoints: string[]): ChartData {
  const one = (measure: string, version: string) =>
    aggregate(table, spec({ title: "Required revenue", node: table.name, measure, x: "FY", series: null, filters: { Version: [version], "End point": endPoints } }));
  const parts = [...BLOCKS, REQUIREMENT].map((m) => ({ name: m, data: one(m, pick.version) }));
  if (pick.baseline && pick.baseline !== pick.version) parts.push({ name: `${REQUIREMENT} (${pick.baseline})`, data: one(REQUIREMENT, pick.baseline) });
  return combine(parts, "Building block");
}

/** Revenue billed by charge (#62): price x volume per charge from `prices`, stacked, for the chosen version only. */
export function revenueBilledSpec(pick: VersionPick): ChartSpec {
  return spec({ title: "Revenue billed by charge", node: "prices", measure: "Revenue", x: "FY", series: "Charge", type: "stacked", filters: { Version: [pick.version] } });
}

/** The cash in and out of `cash_figures`, in drawing order; outflows are drawn below zero. */
export const CASH_IN = ["Revenue billed", "Other revenue"] as const;
export const CASH_OUT = ["Opex", "Capex", "Tax"] as const;
export const CASH_NET = "Cash before financing";

/**
 * Cash figures (#62) for the chosen version: revenue billed and other revenue above zero, opex, capex and tax below
 * zero, and cash before financing (the bars' sum) as a line.
 */
export function cashFiguresData(table: Table, pick: VersionPick): ChartData {
  const one = (measure: string) => aggregate(table, spec({ title: "Cash figures", node: table.name, measure, x: "FY", series: null, filters: { Version: [pick.version] } }));
  const negate = (d: ChartData): ChartData => ({ ...d, series: d.series.map((x) => ({ ...x, values: x.values.map((v) => (v === null ? null : new Decimal(v).negated().toString())) })) });
  return combine(
    [...CASH_IN.map((m) => ({ name: m, data: one(m) })), ...CASH_OUT.map((m) => ({ name: m, data: negate(one(m)) })), { name: CASH_NET, data: one(CASH_NET) }],
    "Cash figure",
  );
}

/** Every version and year of `cash_figures` as one CSV (positive amounts, $000), for the airport's own funding model. */
export function cashFiguresCsv(table: Table): string {
  const cols = ["Version", "FY", ...CASH_IN, ...CASH_OUT, CASH_NET];
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const head = cols.map((c, i) => (i < 2 ? c : `${c} ($000)`)).map(esc).join(",");
  const rows = [...table.rows]
    .sort((a, b) => naturalSort(String(a.Version), String(b.Version)) || naturalSort(String(a.FY), String(b.FY)))
    .map((r) => cols.map((c) => esc(r[c] === null || r[c] === undefined ? "" : String(r[c]))).join(","));
  return [head, ...rows].join("\n") + "\n";
}

/** C09: opex by FY split by the cost structure (Division, then drill down), all opex or only priced opex. */
export function opexSpec(pick: VersionPick, priced: string[] | null, path: string[]): ChartSpec {
  return spec({
    title: priced ? "Priced opex" : "All opex",
    node: priced ? "allocated:opex" : "input:opex",
    measure: "Amount",
    x: "FY",
    series: null,
    type: "stacked",
    drill: { hierarchy: "Cost structure", path },
    filters: { Version: versionFilter(pick), ...(priced ? { "End point": priced } : {}) },
  });
}

/** C10: the priced share of each division's opex, from the `opex_share` node, one line per division. */
export function opexShareSpec(pick: VersionPick): ChartSpec {
  return spec({ title: "Priced share of opex", node: "opex_share", measure: "Priced share", x: "FY", series: "Division", filters: { Version: versionFilter(pick) } });
}

export const PER_PAX = "Opex per passenger";
export const PER_PAX_REAL = "Opex per passenger (first-year $)";
export const OPEX_REAL = "Priced opex (first-year $)";

/** C11: from the `opex_per_passenger` node for the chosen version: nominal and real opex per passenger, and real priced opex. */
export function opexPerPassengerData(table: Table, version: string): ChartData {
  const one = (measure: string) => aggregate(table, spec({ title: "Opex per passenger", node: table.name, measure, x: "FY", series: null, filters: { Version: [version] } }));
  return combine(
    [
      { name: PER_PAX, data: one("Opex per passenger") },
      { name: PER_PAX_REAL, data: one("Opex per passenger (real)") },
      { name: OPEX_REAL, data: one("Priced opex (real)") },
    ],
    null,
  );
}

export const PAX_PER_MOVEMENT = "Passengers per movement";

/**
 * Traffic "Movements" step: the chosen version's movements by FY stacked by market, with passengers per movement
 * (all passengers over all movements in the year, exact) as a line, and the baseline's as a second line when one is
 * chosen. A year with no movements has no value on the line.
 */
export function movementsData(table: Table, pick: VersionPick): ChartData {
  const bars = aggregate(table, spec({ title: "Movements", node: table.name, measure: "Movements", x: "FY", series: "Market", type: "stacked", filters: { Version: [pick.version] } }));
  const perMovement = (version: string) => {
    const one = (measure: string) => aggregate(table, spec({ title: measure, node: table.name, measure, x: "FY", series: null, filters: { Version: [version] } }));
    const pax = one("Passengers"), moves = one("Movements");
    const at = (d: ChartData, c: string) => d.series[0]?.values[d.categories.indexOf(c)] ?? null;
    return bars.categories.map((c) => {
      const p = at(pax, c), m = at(moves, c);
      return p === null || m === null || new Decimal(m).isZero() ? null : new Decimal(p).div(m).toString();
    });
  };
  const lines = [{ name: PAX_PER_MOVEMENT, values: perMovement(pick.version) }];
  if (pick.baseline && pick.baseline !== pick.version) lines.push({ name: `${PAX_PER_MOVEMENT} (${pick.baseline})`, values: perMovement(pick.baseline) });
  return { ...bars, series: [...bars.series, ...lines] };
}

/** C12: the default size, in the table's money unit ($000), from which a project is drawn on its own. */
export const MAJOR_PROJECT = "5000";
const CALL_OUT = "Call out";
const flagged = (v: unknown) => v !== null && v !== undefined && /^(y|yes|true|1|x)$/i.test(String(v).trim());

export interface CapexProjects {
  data: ChartData;
  /** Names of the "<Group> other" series (smaller projects, drawn hatched). */
  minor: string[];
}

/**
 * C12: capex of one version by FY, one segment per major project (total over the years shown at least `threshold`,
 * or flagged in an optional `Call out` column) and one "<Group> other" segment per group for the rest. Segments are
 * ordered by group, majors before the group's other, majors largest first. Every segment carries its group, so a
 * group keeps one colour. Only years with capex are shown.
 */
export function capexProjectsData(table: Table, version: string, threshold: string = MAJOR_PROJECT): CapexProjects {
  const rows = table.rows.filter((r) => text(r.Version) === version && r.Amount !== null && r.Amount !== undefined);
  const byProject = new Map<string, { group: string; project: string; total: Decimal; flag: boolean; years: Map<string, Decimal> }>();
  for (const r of rows) {
    const group = text(r.Group), project = text(r.Project), fy = text(r.FY);
    const key = JSON.stringify([group, project]);
    const p = byProject.get(key) ?? { group, project, total: new Decimal(0), flag: false, years: new Map() };
    p.total = p.total.plus(String(r.Amount));
    p.flag ||= flagged(r[CALL_OUT]);
    p.years.set(fy, (p.years.get(fy) ?? new Decimal(0)).plus(String(r.Amount)));
    byProject.set(key, p);
  }
  const categories = [...new Set(rows.map((r) => text(r.FY)))].sort(naturalSort);
  const groups = [...new Set([...byProject.values()].map((p) => p.group))].sort(naturalSort);
  const series: ChartData["series"] = [];
  const minor: string[] = [];
  for (const group of groups) {
    const list = [...byProject.values()].filter((p) => p.group === group);
    const isMajor = (p: (typeof list)[number]) => p.flag || p.total.gte(threshold);
    const majors = list.filter(isMajor).sort((a, b) => b.total.comparedTo(a.total) || naturalSort(a.project, b.project));
    for (const p of majors) series.push({ name: p.project, group, values: categories.map((c) => p.years.get(c)?.toString() ?? null) });
    const rest = list.filter((p) => !isMajor(p));
    if (rest.length) {
      const name = `${group} other`;
      minor.push(name);
      series.push({
        name,
        group,
        values: categories.map((c) => {
          const vals = rest.map((p) => p.years.get(c)).filter((v): v is Decimal => v !== undefined);
          return vals.length ? vals.reduce((t, v) => t.plus(v), new Decimal(0)).toString() : null;
        }),
      });
    }
  }
  return { data: { categories, series, seriesColumn: "Project", versions: null }, minor };
}

/** The capex total by FY of a version (for the baseline's dashed total line). */
export function capexTotalData(table: Table, version: string): ChartData {
  return aggregate(table, spec({ title: "Capex", node: table.name, measure: "Amount", x: "FY", series: null, filters: { Version: [version] } }));
}

/**
 * GRC-12c: whether a segment's label fits inside it: the segment's share of the tallest year's total, times the plot
 * height, must be at least the text height.
 */
export function labelFits(value: number, tallest: number, plotHeight: number, textHeight = 14): boolean {
  return tallest > 0 && value > 0 && (value / tallest) * plotHeight >= textHeight;
}

/** C13: the twelve largest projects of a version over the years shown, largest first: their total and the part allocated to priced end points. */
export function largestProjectsData(capex: Table, allocated: Table | undefined, version: string, priced: string[], limit = 12): ChartData {
  const totals = aggregate(capex, spec({ title: "Largest projects", node: capex.name, measure: "Amount", x: "Project", series: null, filters: { Version: [version] } }));
  const total = totals.series[0];
  const ranked = total
    ? totals.categories
        .map((c, i) => ({ c, v: new Decimal(total.values[i] ?? "0") }))
        .sort((a, b) => b.v.comparedTo(a.v) || naturalSort(a.c, b.c))
        .slice(0, limit)
    : [];
  const categories = ranked.map((r) => r.c);
  const pricedData = allocated
    ? aggregate(allocated, spec({ title: "Largest projects", node: allocated.name, measure: "Amount", x: "Project", series: null, filters: { Version: [version], "End point": priced } }))
    : null;
  const pricedAt = (c: string) => {
    const i = pricedData ? pricedData.categories.indexOf(c) : -1;
    return i < 0 ? (pricedData ? "0" : null) : (pricedData!.series[0]?.values[i] ?? null);
  };
  return {
    categories,
    series: [
      { name: "Total", values: ranked.map((r) => r.v.toString()) },
      { name: "Priced", values: categories.map(pricedAt) },
    ],
    seriesColumn: null,
    versions: null,
  };
}

// ---------------------------------------------------------------- Assets (C15, C16)

/** C15: the movements of the asset base, in drawing order: up (additions, revaluation), then down. */
export const ROLL_UP = ["Additions", "Revaluation"] as const;
export const ROLL_DOWN = ["Depreciation", "Disposals"] as const;
export const OPENING = "Opening";
export const CLOSING = "Closing";

/** A one-series chart data with every value's sign turned round (for movements drawn below zero). */
function negated(data: ChartData): ChartData {
  return { ...data, series: data.series.map((s) => ({ ...s, values: s.values.map((v) => (v === null ? null : new Decimal(v).isZero() ? "0" : new Decimal(v).negated().toString())) })) };
}

/**
 * C15: the asset base roll-forward of the chosen version by FY, all assets or (with `endPoints`) the allocated asset
 * base of those end points: additions and revaluation as they are, depreciation and disposals below zero, then the
 * opening and closing values, then the baseline's closing when a baseline is chosen (GRA-AST-001).
 */
export function assetRollData(table: Table, pick: VersionPick, endPoints: string[] | null): ChartData {
  const one = (measure: string, version: string) =>
    aggregate(table, spec({ title: "Asset base roll-forward", node: table.name, measure, x: "FY", series: null, filters: { Version: [version], ...(endPoints ? { "End point": endPoints } : {}) } }));
  const parts = [
    ...ROLL_UP.map((m) => ({ name: m, data: one(m, pick.version) })),
    ...ROLL_DOWN.map((m) => ({ name: m, data: negated(one(m, pick.version)) })),
    { name: OPENING, data: one(OPENING, pick.version) },
    { name: CLOSING, data: one(CLOSING, pick.version) },
  ];
  if (pick.baseline && pick.baseline !== pick.version) parts.push({ name: `${CLOSING} (${pick.baseline})`, data: one(CLOSING, pick.baseline) });
  return combine(parts, "Movement");
}

/** C15 waterfall: the step for the change in allocated shares between years (priced end points only). */
export const SHARE_CHANGES = "Allocation share changes";

/**
 * The pricing periods of one version, in order, each with its financial years, from any result with Version, FY and
 * Period columns (such as `average_price`). Years outside a pricing period are left out.
 */
export function pricingPeriodYears(table: Table | undefined, version: string): { period: string; fys: string[] }[] {
  if (!table) return [];
  const out = new Map<string, Set<string>>();
  for (const r of table.rows) {
    if (text(r.Version) !== version || r.Period === null || r.Period === undefined) continue;
    const p = String(r.Period);
    out.set(p, (out.get(p) ?? new Set()).add(text(r.FY)));
  }
  return [...out]
    .map(([period, fys]) => ({ period, fys: [...fys].sort(naturalSort) }))
    .sort((a, b) => naturalSort(a.fys[0]!, b.fys[0]!));
}

/**
 * C15 as a waterfall (GRA-AST-003): for one version over the financial years `fys`, the first year's opening asset base,
 * then the additions and revaluation over those years as rises and the depreciation and disposals as falls, to the last
 * year's closing. All assets, or (with `endPoints`) the asset base allocated to those end points, where shares can move
 * between years: that change is one more step, "Allocation share changes", when it is not zero, so the steps always add
 * exactly from opening to closing. Uses the price bridge's series names, so its waterfall drawing applies.
 */
export function assetWaterfallData(table: Table, version: string, endPoints: string[] | null, fys: string[]): ChartData {
  const years = [...fys].sort(naturalSort);
  const first = years[0], last = years.at(-1);
  const sums = new Map<string, Decimal>();
  const add = (k: string, v: unknown) => {
    if (v !== null && v !== undefined) sums.set(k, (sums.get(k) ?? new Decimal(0)).plus(String(v)));
  };
  for (const r of table.rows) {
    if (text(r.Version) !== version || (endPoints && !endPoints.includes(text(r["End point"])))) continue;
    const fy = text(r.FY);
    if (!years.includes(fy)) continue;
    if (fy === first) add(OPENING, r[OPENING]);
    if (fy === last) add(CLOSING, r[CLOSING]);
    for (const m of [...ROLL_UP, ...ROLL_DOWN]) add(m, r[m]);
  }
  const get = (k: string) => sums.get(k) ?? new Decimal(0);
  const steps: { name: string; d: Decimal }[] = [...ROLL_UP.map((m) => ({ name: m, d: get(m) })), ...ROLL_DOWN.map((m) => ({ name: m, d: get(m).negated() }))];
  const moved = steps.reduce((t, s) => t.plus(s.d), get(OPENING));
  const shares = get(CLOSING).minus(moved);
  if (endPoints && !shares.isZero()) steps.push({ name: SHARE_CHANGES, d: shares });
  const n = steps.length;
  const categories = first && last ? [`${OPENING} ${first}`, ...steps.map((s) => s.name), `${CLOSING} ${last}`] : [];
  const at = (f: (j: number) => string | null) => categories.map((_, j) => f(j));
  const step = (j: number, rise: boolean) => {
    const s = j > 0 && j <= n ? steps[j - 1]! : null;
    return s && (rise ? !s.d.isNegative() : s.d.isNegative()) ? s.d.toString() : null;
  };
  return {
    categories,
    series: [
      { name: BRIDGE_TOTAL, values: at((j) => (j === 0 ? get(OPENING).toString() : j === n + 1 ? get(CLOSING).toString() : null)) },
      { name: BRIDGE_RISE, values: at((j) => step(j, true)) },
      { name: BRIDGE_FALL, values: at((j) => step(j, false)) },
    ],
    seriesColumn: "Step",
    versions: null,
  };
}

/**
 * Whether the named line series should go on their own (right) axis: their largest size is more than `ratio` times
 * the tallest stack of the other series, above or below zero (C15: "a right axis if the scale differs by more than 5x").
 */
export function needsOwnAxis(data: ChartData, lines: string[], ratio = 5): boolean {
  const num = (v: string | null | undefined) => (v === null || v === undefined ? 0 : Number(v));
  const isLine = (name: string) => lines.includes(name);
  const lineMax = Math.max(0, ...data.series.filter((s) => isLine(s.name)).flatMap((s) => s.values.map((v) => Math.abs(num(v)))));
  const stacks = data.categories.map((_, i) => {
    const vals = data.series.filter((s) => !isLine(s.name)).map((s) => num(s.values[i]));
    return Math.max(vals.filter((v) => v > 0).reduce((t, v) => t + v, 0), -vals.filter((v) => v < 0).reduce((t, v) => t + v, 0));
  });
  const stackMax = Math.max(0, ...stacks);
  return stackMax > 0 && lineMax > ratio * stackMax;
}

export const NEW_CAPEX = "New capex";
/** The `Source` of asset roll rows that come from the capital plan (see the asset_roll node). */
export const FROM_CAPEX = "Capital plan";

/**
 * C16: the asset roll with every capital-plan row moved into one class "New capex" at each level of the Asset classes
 * hierarchy (GRA-AST-002), so new capex is one series whatever its class. With `separate` off the table is unchanged.
 */
export function assetClassTable(table: Table, separate: boolean): Table {
  if (!separate) return table;
  return { ...table, rows: table.rows.map((r) => (r.Source === FROM_CAPEX ? { ...r, "Class group": NEW_CAPEX, "Asset class": NEW_CAPEX } : r)) };
}

/** C16: closing asset base by FY split by Class group, click to drill into Asset class; all assets or priced end points. */
export function assetClassSpec(pick: VersionPick, endPoints: string[] | null, path: string[]): ChartSpec {
  return spec({
    title: "Asset base by class",
    node: endPoints ? "allocated:asset_roll" : "asset_roll",
    measure: CLOSING,
    x: "FY",
    series: null,
    type: "stacked",
    drill: { hierarchy: "Asset classes", path },
    filters: { Version: versionFilter(pick), ...(endPoints ? { "End point": endPoints } : {}) },
  });
}

// ---------------------------------------------------------------- Allocation (C17, C18, C19)

/** C17: for one version and year, each pool's share to each end point (one bar per pool, one series per end point). */
export function poolSplitSpec(version: string, fy: string): ChartSpec {
  return spec({ title: "Where each pool sends its costs", node: "allocation", measure: "Share", x: "Pool", series: "End point", type: "stacked", filters: { Version: [version], FY: [fy] } });
}

/**
 * C17 tooltip: the routes from a pool to an end point (Step 1 > Step 2 > ...) with the share each carries, for one
 * version and year, keyed by `JSON.stringify([pool, endPoint])`, routes in the order of the result.
 */
export function poolRoutes(table: Table, version: string, fy: string): Map<string, { route: string; share: string }[]> {
  const steps = table.columns.filter((c) => c.name.startsWith("Step ")).map((c) => c.name);
  const out = new Map<string, { route: string; share: string }[]>();
  for (const r of table.rows) {
    if (text(r.Version) !== version || text(r.FY) !== fy) continue;
    const key = JSON.stringify([text(r.Pool), text(r["End point"])]);
    const route = [text(r.Pool), ...steps.map((s) => r[s]).filter((v) => v !== null && v !== undefined).map(String)].join(" > ");
    out.set(key, [...(out.get(key) ?? []), { route, share: String(r.Share ?? "0") }]);
  }
  return out;
}

/** C18: the share of each pool that reaches the given end points (default: priced ones), by FY, one line per pool. */
export function pricedSharePoolSpec(pick: VersionPick, endPoints: string[]): ChartSpec {
  return spec({ title: "Priced share by pool", node: "allocation", measure: "Share", x: "FY", series: "Pool", filters: { Version: versionFilter(pick), "End point": endPoints } });
}

/**
 * GRA-POOLSHARE-001: for one version and year, the share of each pool that reaches the given end points (the priced
 * ones: the aeronautical share), one bar per pool.
 */
export function pricedSharePoolYearSpec(version: string, fy: string, endPoints: string[]): ChartSpec {
  return spec({ title: "Aeronautical share by pool", node: "allocation", measure: "Share", x: "Pool", series: null, type: "bar", filters: { Version: [version], FY: [fy], "End point": endPoints } });
}

export const POOL_OPEX = "Opex";
export const POOL_ASSETS = "Closing asset value";

/**
 * C19: for one version and year, the opex and the closing asset value booked to each pool (opex from the allocated
 * results summed over end points, assets from the asset roll-forward, whose pool totals allocation keeps), pools sorted by the two added together, largest first.
 */
export function poolCarriesData(opex: Table | undefined, assets: Table | undefined, version: string, fy: string, only?: typeof POOL_OPEX | typeof POOL_ASSETS | undefined): ChartData {
  const one = (t: Table | undefined, measure: string) =>
    t ? aggregate(t, spec({ title: "How much each pool carries", node: t.name, measure, x: "Pool", series: null, type: "bar", filters: { Version: [version], FY: [fy] } })) : null;
  // `only` keeps one of the two (Opex allocation shows opex, Capex allocation the asset value).
  const parts = [{ name: POOL_OPEX, data: only === POOL_ASSETS ? null : one(opex, "Amount") }, { name: POOL_ASSETS, data: only === POOL_OPEX ? null : one(assets, CLOSING) }].filter((p) => !only || p.name === only);
  const at = (d: ChartData | null, c: string) => {
    const i = d ? d.categories.indexOf(c) : -1;
    return i < 0 ? null : (d!.series[0]?.values[i] ?? null);
  };
  const pools = [...new Set(parts.flatMap((p) => p.data?.categories ?? []))];
  const total = (c: string) => parts.reduce((t, p) => t.plus(at(p.data, c) ?? "0"), new Decimal(0));
  const categories = pools.sort((a, b) => total(b).comparedTo(total(a)) || naturalSort(a, b));
  return { categories, series: parts.map((p) => ({ name: p.name, values: categories.map((c) => at(p.data, c)) })), seriesColumn: null, versions: null };
}

/** The two measures of `aero_share` (CALC-AERO-001), in drawing order. */
export const AERO_MEASURES = ["Asset base", "Opex"] as const;
export const PRICED_PART = "priced";
export const NOT_PRICED_PART = "not priced";

/** "Asset base · priced": a series of the aeronautical share chart; its measure is the text before " · ". */
export const aeroSeriesName = (measure: string, part: string) => `${measure} · ${part}`;

/**
 * Aeronautical share (#37): for the chosen version, two bars per FY, the asset base and opex, each split into the
 * share priced (recovered by a charge) and not priced, so each bar adds to 100%. `amounts` holds the $000 behind
 * each value, keyed by `JSON.stringify([series, FY])`, for the tooltip.
 */
export function aeroShareData(table: Table, version: string, measures: readonly string[] = AERO_MEASURES): ChartData & { amounts: Map<string, string> } {
  const rows = table.rows.filter((r) => text(r.Version) === version);
  const categories = [...new Set(rows.map((r) => text(r.FY)))].sort(naturalSort);
  const amounts = new Map<string, string>();
  const series = measures.flatMap((measure) =>
    ([[PRICED_PART, "Priced"], [NOT_PRICED_PART, "Not priced"]] as const).map(([part, column]) => {
      const name = aeroSeriesName(measure, part);
      const values = categories.map((fy) => {
        const r = rows.find((x) => text(x.FY) === fy && text(x.Measure) === measure);
        if (!r) return null;
        const total = new Decimal(String(r.Total ?? "0"));
        amounts.set(JSON.stringify([name, fy]), String(r[column] ?? "0"));
        return total.isZero() ? null : new Decimal(String(r[column] ?? "0")).dividedBy(total).toString();
      });
      return { name, values };
    }),
  );
  return { categories, series, seriesColumn: null, versions: null, amounts };
}

/** Which charge carries what (#37): the chosen version's asset base or opex (`charge_costs`) by FY, stacked by charge. */
export function chargeCostsSpec(pick: VersionPick, measure: string): ChartSpec {
  return spec({ title: `${measure} carried by each charge`, node: "charge_costs", measure, x: "FY", series: "Charge", type: "stacked", filters: { Version: [pick.version] } });
}

// ---------------------------------------------------------------- Change from baseline (C08)

/**
 * C08: traffic (or any table with FY and Version) as the chosen version less the baseline, by FY and the split
 * column, through the ChartSpec `compare` option (GRA-CMP-001). Null when no baseline is chosen.
 */
export function changeSpec(pick: VersionPick, node: string, measure: string, series: string | null): ChartSpec | null {
  if (!pick.baseline || pick.baseline === pick.version) return null;
  return spec({ title: "Change from baseline", node, measure, x: "FY", series, type: "bar", filters: { Version: [pick.version] }, compare: { baseline: pick.baseline, mode: "difference" } });
}

// ---------------------------------------------------------------- Capex moved between versions (C14)

export const FALL = "Fall";
export const RISE = "Rise";
export const TOTAL = "Total";
/** C14: the default size of change, in the table's money unit ($000), below which a project has no bar of its own. */
export const MOVED_THRESHOLD = "100";

/** C14 bars: what each bar is and its value, and the total of every change including those too small for a bar. */
export interface MovedBars extends ChartData {
  /** How many changes are below the threshold: in the total, without a bar of their own. */
  small: number;
}

/**
 * C14: one bar per change whose size is above `threshold`, sorted from most negative to most positive, then a total
 * bar. Falls, rises and the total are three series (one value per bar), so they take their own colours and the
 * numbers table and CSV read the same.
 */
export function movedBars(changes: Map<string, Decimal>, total: Decimal, threshold: string): MovedBars {
  const limit = new Decimal(threshold).abs();
  const all = [...changes].filter(([, v]) => !v.isZero());
  const shown = all.filter(([, v]) => v.abs().gt(limit)).sort((a, b) => a[1].comparedTo(b[1]) || naturalSort(a[0], b[0]));
  const categories = [...shown.map(([k]) => k), TOTAL];
  const pick = (keep: (v: Decimal) => boolean) => [...shown.map(([, v]) => (keep(v) ? v.toString() : null)), null];
  return {
    categories,
    series: [
      { name: FALL, values: pick((v) => v.isNegative()) },
      { name: RISE, values: pick((v) => v.isPositive()) },
      { name: TOTAL, values: [...shown.map(() => null), total.toString()] },
    ],
    seriesColumn: "Change",
    versions: null,
    small: all.length - shown.length,
  };
}

const barName = (project: string, fy: string | null) => (fy === null ? project : `${project} · ${fy}`);

/**
 * C14, plain difference (GRA-CAPEX-005): capex of this version less the baseline's, by project (keyed by Group and
 * Project label as `aggregate` gives it: the Project column) and, with `byYear`, by project and FY, through the
 * `compare` option of `aggregate` (GRA-CMP-001). The total is the sum of every change.
 */
export function capexMovedData(capex: Table, pick: VersionPick, byYear: boolean, threshold: string = MOVED_THRESHOLD): MovedBars | null {
  if (!pick.baseline || pick.baseline === pick.version) return null;
  const diff = aggregate(
    capex,
    spec({ title: "Capex moved", node: capex.name, measure: "Amount", x: "Project", series: byYear ? "FY" : null, type: "bar", filters: { Version: [pick.version] }, compare: { baseline: pick.baseline, mode: "difference" } }),
  );
  const changes = new Map<string, Decimal>();
  let total = new Decimal(0);
  for (const s of diff.series) {
    diff.categories.forEach((project, i) => {
      const v = s.values[i];
      if (v === null || v === undefined) return;
      changes.set(barName(project, byYear ? s.name : null), new Decimal(v));
      total = total.plus(v);
    });
  }
  return movedBars(changes, total, threshold);
}

const CARRIED = "Carried to next period";

/**
 * C14, value at the next reset (GRA-CAPEX-006): from the `washups` node for one version, the first capex wash-up in the
 * washups file (by file order), each project's amount carried to the start of the next period (by project, or by
 * project and FY with `byYear`), and a total bar of their sum. `base` is the version it is washed up against and
 * `washup` the wash-up's name.
 */
export function washupMovedData(washups: Table, version: string, byYear: boolean, threshold: string = MOVED_THRESHOLD): (MovedBars & { base: string | null; dueFrom: string[]; washup: string }) | null {
  const capex = washups.rows.filter((r) => text(r.Input).startsWith("Capex") && text(r.Project) !== "");
  const name = capex.length ? text(capex[0]!["Wash-up"]) : null;
  const rows = capex.filter((r) => text(r["Wash-up"]) === name && text(r.Version) === version);
  if (!name || !rows.length) return null;
  const changes = new Map<string, Decimal>();
  let total = new Decimal(0);
  for (const r of rows) {
    const v = new Decimal(String(r[CARRIED] ?? "0"));
    total = total.plus(v);
    const key = barName(text(r.Project), byYear ? text(r.FY) : null);
    changes.set(key, (changes.get(key) ?? new Decimal(0)).plus(v));
  }
  const bases = [...new Set(rows.map((r) => text(r["Base version"])))];
  const dueFrom = [...new Set(rows.map((r) => text(r["Due from"])))].sort(naturalSort);
  return { ...movedBars(changes, total, threshold), base: bases.length === 1 ? bases[0]! : null, dueFrom, washup: name };
}

// ---------------------------------------------------------------- Capex by group, cashflow or commissioning (C27)

/** C27: when capex counts: the year it is spent (its Date) or the year it is commissioned (its Commissioning date). */
export type CapexTiming = "spend" | "commissioning";
export const COMMISSIONING_DATE = "Commissioning date";
/** The FY label of capex rows with no commissioning date, in the commissioning view. */
export const NOT_COMMISSIONED = "No commissioning date";

/** The year-end month of the model, from the `timegrid` result (the month of its first year end); null when not run. */
export function yearEndMonthOf(timegrid: Table | undefined): number | null {
  const end = timegrid?.rows[0]?.yearEnd;
  const m = end === null || end === undefined ? null : /^\d{4}-(\d{2})-\d{2}$/.exec(String(end));
  return m ? Number(m[1]) : null;
}

/**
 * C27: capex rows (from `input:capex` or `allocated:capex`) counted in the year they are spent, as given, or in the
 * financial year of their commissioning date (GRA-CAPEX-007). Amounts are unchanged, so a version's total over all
 * years is the same either way.
 */
export function capexTimingTable(table: Table, timing: CapexTiming, yearEndMonth: number): Table {
  if (timing === "spend") return table;
  return {
    ...table,
    rows: table.rows.map((r) => {
      const d = r[COMMISSIONING_DATE];
      return { ...r, FY: d === null || d === undefined || d === "" ? NOT_COMMISSIONED : financialYearLabel(String(d), yearEndMonth) };
    }),
  };
}

/** C27: capex by FY stacked by Group for the chosen version (and the baseline faded beside it), all or priced end points. */
export function capexGroupSpec(pick: VersionPick, node: string, priced: string[] | null): ChartSpec {
  return spec({
    title: "Capex by group",
    node,
    measure: "Amount",
    x: "FY",
    series: "Group",
    type: "stacked",
    filters: { Version: versionFilter(pick), ...(priced ? { "End point": priced } : {}) },
  });
}

/** C27: the chosen version less the baseline by FY and Group (GRA-CMP-001); null with no baseline. */
export function capexGroupChangeSpec(pick: VersionPick, node: string, priced: string[] | null): ChartSpec | null {
  if (!pick.baseline || pick.baseline === pick.version) return null;
  return spec({
    title: "Capex change from baseline",
    node,
    measure: "Amount",
    x: "FY",
    series: "Group",
    type: "bar",
    filters: { Version: [pick.version], ...(priced ? { "End point": priced } : {}) },
    compare: { baseline: pick.baseline, mode: "difference" },
  });
}

// ---------------------------------------------------------------- Between two versions, by category (C28)

/**
 * C28: a waterfall from version `a`'s total to version `b`'s, one step per value of `column` (b's sum less a's, a
 * value missing on one side counted as zero), over the rows matching `filters` and, when given, the financial years
 * `fys` (GRA-BRIDGE-001). Steps are in order of size, largest rise first and largest fall last, with zero steps left
 * out, so they add exactly from a's total to b's. Uses the price bridge's series names, so its waterfall drawing applies.
 */
export function categoryBridgeData(table: Table, measure: string, column: string, a: string, b: string, filters: Record<string, string[]> = {}, fys: string[] | null = null): ChartData {
  const keep = (r: Table["rows"][number], version: string) =>
    text(r.Version) === version &&
    (fys === null || fys.includes(text(r.FY))) &&
    Object.entries(filters).every(([col, vals]) => vals.includes(text(r[col])));
  const sums = (version: string) => {
    const out = new Map<string, Decimal>();
    for (const r of table.rows) {
      if (!keep(r, version) || r[measure] === null || r[measure] === undefined) continue;
      const k = text(r[column]);
      out.set(k, (out.get(k) ?? new Decimal(0)).plus(String(r[measure])));
    }
    return out;
  };
  const sa = sums(a), sb = sums(b);
  const total = (m: Map<string, Decimal>) => [...m.values()].reduce((t, v) => t.plus(v), new Decimal(0));
  const steps = [...new Set([...sa.keys(), ...sb.keys()])]
    .map((k) => ({ k, d: (sb.get(k) ?? new Decimal(0)).minus(sa.get(k) ?? new Decimal(0)) }))
    .filter((x) => !x.d.isZero())
    .sort((x, y) => y.d.comparedTo(x.d) || naturalSort(x.k, y.k));
  const n = steps.length;
  const categories = [a, ...steps.map((x) => x.k), b];
  const at = (f: (j: number) => string | null) => categories.map((_, j) => f(j));
  const unit = table.columns.find((c) => c.name === measure)?.unit;
  return {
    categories,
    series: [
      { name: BRIDGE_TOTAL, values: at((j) => (j === 0 ? total(sa).toString() : j === n + 1 ? total(sb).toString() : null)) },
      { name: BRIDGE_RISE, values: at((j) => (j > 0 && j <= n && steps[j - 1]!.d.isPositive() ? steps[j - 1]!.d.toString() : null)) },
      { name: BRIDGE_FALL, values: at((j) => (j > 0 && j <= n && steps[j - 1]!.d.isNegative() ? steps[j - 1]!.d.toString() : null)) },
    ],
    seriesColumn: "Step",
    versions: null,
    ...(unit ? { unit } : {}),
  };
}

// ---------------------------------------------------------------- Prices in one year, by version (C29)

/**
 * C29: for one financial year, one bar per charge of the chosen basis (or per published charge), one series per
 * version shown, the chosen version first (GRA-PRICE-007). Versions sit side by side and are never added (GRA-004).
 */
export function pricesInYearSpec(versions: string[], fy: string, basis: string, published: boolean): ChartSpec {
  return published
    ? spec({ title: "Prices in one year", node: "published_charges", measure: "Price", x: "Published charge", series: "Version", type: "bar", filters: { Version: versions, FY: [fy], Basis: [basis] } })
    : spec({ title: "Prices in one year", node: "prices", measure: "Price", x: "Charge", series: "Version", type: "bar", filters: { Version: versions, FY: [fy], Basis: [basis] } });
}
