/**
 * ComCom alignment checks (spec CALC-CC). Node "comcom_checks": for each priced version and
 * global pricing period, one row per check of how the model's treatments line up with the
 * Commerce Commission's price-setting disclosure (Airports ID pricing templates, 26 May 2026,
 * schedules 18 and 19, and the Airport Services ID Determination 2010).
 *
 * Status is "Aligned" (matches the template's default or identity), "Differs" (does not; the
 * row says by how much where it can), "Explain" (allowed, but the template asks for an
 * explanation in its Commentary) or "Info" (shown for the record, no ComCom default).
 *
 * The IRR check re-times the model's own cash flows on the default dates (revenue 148 and
 * expenditure 182 days before year end, opening value on the period's first day, closing on its
 * last) and solves the XIRR, whatever timing the model priced on, so a model priced mid-year
 * shows the IRR the template would disclose.
 */
import type { CalcNode } from "../../contracts/node.js";
import type { Table } from "../../contracts/table.js";
import { Decimal } from "../decimal.js";
import { parameterLookup } from "../parameters.js";
import { earlierKey, intSetting, parseEarlier, settingAt } from "../settings.js";
import { fyLabel } from "../time.js";
import { allocatedId } from "./allocation.js";
import { ASSET_ROLL } from "./assetRoll.js";
import { BUILDING_BLOCKS } from "./buildingBlocks.js";
import { ALL_YEARS, inputNodeId } from "./inputs.js";
import { PERIODS, TIMING_EARLIER, TIMING_SETTINGS, timesFor, timingAt, timingLabel } from "./periods.js";
import { PRICES } from "./prices.js";

export const COMCOM_CHECKS = "comcom_checks";
/** ComCom's default cash-flow timing: days before year end (ID Determination, "default cash flow timing assumption"). */
export const COMCOM_REVENUE_DAYS = 148;
export const COMCOM_EXPENDITURE_DAYS = 182;
/** NPV at WACC ($000) within which the IRR check is Aligned: the templates' own NPV check tolerance. */
export const COMCOM_NPV_TOLERANCE = "0.01";

const ZERO = new Decimal(0);
const ONE = new Decimal(1);
const EXACT = new Decimal("1e-20");
const PROFILES = ["Straight", "Tilted", "Level", "Indexed"] as const;

interface Flow {
  t: Decimal;
  amount: Decimal;
}

/** NPV of flows at rate r, and its derivative in r. */
function npv(flows: Flow[], r: Decimal): { value: Decimal; slope: Decimal } {
  const g = ONE.plus(r);
  let value = ZERO;
  let slope = ZERO;
  for (const f of flows) {
    const term = f.amount.dividedBy(g.pow(f.t));
    value = value.plus(term);
    slope = slope.minus(term.times(f.t).dividedBy(g));
  }
  return { value, slope };
}

/**
 * The internal rate of return of the flows (XIRR), by Newton's method from `start`, or null
 * when it does not converge (CALC-CC-003). Fixed iteration rules, so every engine gives the same digits.
 */
export function xirr(flows: Flow[], start: Decimal): Decimal | null {
  let r = start;
  for (let i = 0; i < 60; i++) {
    const { value, slope } = npv(flows, r);
    if (slope.isZero()) return null;
    const step = value.dividedBy(slope);
    r = r.minus(step);
    if (r.lte(-1)) return null;
    if (step.abs().lt("1e-24")) return r;
  }
  return null;
}

type Row = Table["rows"][number];
const dec = (v: unknown) => (v === null || v === undefined ? ZERO : new Decimal(String(v)));
const pct = (d: Decimal) => `${d.times(100).toDecimalPlaces(4).toString()}%`;

export const comcomChecksNode: CalcNode = {
  id: COMCOM_CHECKS,
  version: 1,
  reads: {
    datasets: [],
    settings: ["firstYearDepreciation", ...TIMING_SETTINGS],
    optionalSettings: [...TIMING_EARLIER, "firstYearDepreciationEarlier"],
    nodes: [PRICES, BUILDING_BLOCKS, allocatedId(ASSET_ROLL), PERIODS, inputNodeId("parameters")],
  },
  run({ settings, nodes }) {
    const yem = intSetting(settings, "yearEndMonth");
    const paramTable = nodes[inputNodeId("parameters")]!;
    const params = parameterLookup(paramTable);

    // Global pricing periods and their years.
    const periods = new Map<string, number[]>();
    for (const p of nodes[PERIODS]!.rows) {
      if (p.Period === null || p.Period === undefined) continue;
      periods.set(String(p.Period), [...(periods.get(String(p.Period)) ?? []), Number(String(p.FY).slice(2))]);
    }

    // Revenue per version, period and year; and the end points priced in each.
    const revenue = new Map<string, Decimal>();
    const ends = new Map<string, Set<string>>();
    const priced = new Set<string>();
    for (const r of nodes[PRICES]!.rows) {
      const k = JSON.stringify([r.Version, r.Period, r.FY]);
      revenue.set(k, (revenue.get(k) ?? ZERO).plus(dec(r.Revenue)).plus(dec(r["Other revenue"])));
      const ek = JSON.stringify([r.Version, r.Period]);
      ends.set(ek, (ends.get(ek) ?? new Set()).add(String(r.Recovers)));
      priced.add(String(r.Version));
    }
    const blocks = new Map<string, Row>();
    for (const r of nodes[BUILDING_BLOCKS]!.rows) blocks.set(JSON.stringify([r.Version, r.FY, r["End point"]]), r);
    const FIELDS = ["Opening", "Closing", "Additions", "Revaluation", "Depreciation", "Disposals"] as const;
    const assets = new Map<string, Record<(typeof FIELDS)[number], Decimal>>();
    for (const r of nodes[allocatedId(ASSET_ROLL)]!.rows) {
      const k = JSON.stringify([r.Version, r.FY, r["End point"]]);
      const rec = assets.get(k) ?? (Object.fromEntries(FIELDS.map((f) => [f, ZERO])) as Record<(typeof FIELDS)[number], Decimal>);
      for (const f of FIELDS) rec[f] = rec[f].plus(dec(r[f]));
      assets.set(k, rec);
    }
    const noAssets = Object.fromEntries(FIELDS.map((f) => [f, ZERO])) as Record<(typeof FIELDS)[number], Decimal>;

    /** The earlier-treatment setting a value in year `fy` comes from, or the setting itself. */
    const source = (key: string, fy: number) => (parseEarlier(settings, key).some((t) => fy <= t.to) ? earlierKey(key) : key);

    const rows: Table["rows"] = [];
    const push = (version: string, period: string, check: string, topic: string, comcom: string, model: string, status: string, setting: string | null, values: { model?: Decimal | undefined; comcom?: Decimal | undefined; npv?: Decimal | undefined }, reference: string) =>
      rows.push({
        Version: version,
        Period: period,
        Check: check,
        Topic: topic,
        "ComCom expects": comcom,
        "Model uses": model,
        Status: status,
        Setting: setting,
        "Model value": values.model?.toString() ?? null,
        "ComCom value": values.comcom?.toString() ?? null,
        Difference: values.model && values.comcom ? values.model.minus(values.comcom).toString() : null,
        "NPV at WACC": values.npv?.toString() ?? null,
        Reference: reference,
      });

    const comcomTiming = { timing: "days" as const, revenueDays: COMCOM_REVENUE_DAYS, expenditureDays: COMCOM_EXPENDITURE_DAYS };
    const ordered = [...periods].sort(([, a], [, b]) => a[0]! - b[0]!);
    for (const version of params.versions.filter((v) => priced.has(v))) {
      for (const [period, years] of ordered) {
        const first = years[0]!;
        const fys = years.map(fyLabel);
        const t = timingAt(settings, first);
        const timingSetting = source("cashFlowTiming", first);

        // CC-01 and CC-02: cash-flow timing against the default assumption (CALC-CC-002).
        for (const [check, what, key, comcomDays, days] of [
          ["CC-01", "Revenue timing", "revenueDaysBeforeYearEnd", COMCOM_REVENUE_DAYS, t.revenueDays],
          ["CC-02", "Expenditure timing", "expenditureDaysBeforeYearEnd", COMCOM_EXPENDITURE_DAYS, t.expenditureDays],
        ] as const) {
          const status = t.timing !== "days" ? "Differs" : days === comcomDays ? "Aligned" : "Explain";
          push(version, period, check, what, `${comcomDays} days before year end`, t.timing === "days" ? `${days} days before year end` : t.timing, status,
            t.timing === "days" ? source(key, first) : timingSetting,
            { model: days === null ? undefined : new Decimal(days), comcom: new Decimal(comcomDays) },
            "S18(v), S19(iv); ID Determination: default cash flow timing assumption; explain any other assumption in Commentary");
        }

        // CC-03: post-tax IRR of the period's cash flows on the default dates, against the WACC (CALC-CC-003).
        const wacc = params.need(version, fys[0]!, "WACC");
        const endPoints = [...(ends.get(JSON.stringify([version, period])) ?? [])];
        const sum = (fy: string, f: (typeof FIELDS)[number]) => endPoints.reduce((s, e) => s.plus((assets.get(JSON.stringify([version, fy, e])) ?? noAssets)[f]), ZERO);
        const block = (fy: string, col: string) => endPoints.reduce((s, e) => s.plus(dec(blocks.get(JSON.stringify([version, fy, e]))?.[col])), ZERO);
        const flows: Flow[] = [{ t: ZERO, amount: sum(fys[0]!, "Opening").negated() }];
        years.forEach((fy, i) => {
          const label = fys[i]!;
          const at = timesFor(comcomTiming, yem, first, fy);
          if (i > 0) flows.push({ t: at.open, amount: sum(label, "Opening").minus(sum(fys[i - 1]!, "Closing")).negated() });
          flows.push({ t: at.rev, amount: revenue.get(JSON.stringify([version, period, label])) ?? ZERO });
          const spend = block(label, "Opex").plus(block(label, "Tax")).plus(sum(label, "Additions")).minus(sum(label, "Disposals"));
          flows.push({ t: at.exp, amount: spend.negated() });
          if (i === years.length - 1) flows.push({ t: at.close, amount: sum(label, "Closing") });
        });
        const atWacc = npv(flows, wacc).value;
        const irr = xirr(flows, wacc);
        const aligned = atWacc.abs().lt(COMCOM_NPV_TOLERANCE);
        push(version, period, "CC-03", "Post-tax IRR at ComCom timing", `IRR = post-tax WACC (${pct(wacc)})`, irr ? `IRR ${pct(irr)}` : "IRR not found", aligned ? "Aligned" : "Differs", null,
          { model: irr ?? undefined, comcom: wacc, npv: atWacc },
          "S18(i), S19(i): forecast post-tax IRR by XIRR on the default dates; explain any difference from the WACC in Commentary");

        // CC-04: asset base roll-forward identity per year (CALC-CC-004).
        let worst = ZERO;
        years.forEach((_, i) => {
          const fy = fys[i]!;
          const adjustment = i === 0 ? ZERO : sum(fy, "Opening").minus(sum(fys[i - 1]!, "Closing"));
          const opening = i === 0 ? sum(fy, "Opening") : sum(fys[i - 1]!, "Closing");
          const rolled = opening.minus(sum(fy, "Depreciation")).plus(sum(fy, "Revaluation")).plus(sum(fy, "Additions")).minus(sum(fy, "Disposals")).plus(adjustment);
          const gap = rolled.minus(sum(fy, "Closing")).abs();
          if (gap.gt(worst)) worst = gap;
        });
        push(version, period, "CC-04", "Asset base roll-forward", "closing = opening - depreciation + revaluations + assets commissioned - disposals + cost allocation adjustment", worst.lte(EXACT) ? "rolls forward exactly" : `largest gap ${worst.toString()} ($000)`,
          worst.lte(EXACT) ? "Aligned" : "Differs", null, { model: worst, comcom: ZERO }, "S18(viii), S19(vii): forecast asset base");

        // CC-05: revaluation by CPI (CALC-CC-005).
        const departures: string[] = [];
        for (const r of paramTable.rows) {
          if (String(r.Version) !== version || r.Value === null || r.Value === undefined) continue;
          const name = String(r.Parameter);
          const dated = String(r.FY ?? ALL_YEARS);
          const inPeriod = dated === ALL_YEARS ? fys : fys.filter((f) => f === dated);
          if (inPeriod.length === 0) continue;
          if ((name === "Revalue" || name.startsWith("Revalue: ")) && dec(r.Value).isZero()) departures.push(`${name} off (${dated})`);
          if (name === "Revaluation rate" || name.startsWith("Revaluation rate: ")) {
            const off = inPeriod.filter((f) => !dec(r.Value).equals(params.get(version, f, "CPI") ?? ZERO));
            if (off.length) departures.push(`${name} ${pct(dec(r.Value))} not CPI (${off.join(", ")})`);
          }
        }
        push(version, period, "CC-05", "Revaluation", "assets revalued each year by CPI (indexed revaluation)", departures.length ? departures.join("; ") : "CPI", departures.length ? "Differs" : "Aligned", null, {},
          "S18(xv) forecast revaluations: value of any forecast revaluations not consistent with IMs; forecast pricing CPI used");

        // CC-06: depreciation profile (CALC-CC-006).
        const profile = PROFILES.find((p) => params.get(version, ALL_YEARS, `Asset profile: ${p}`)?.equals(1)) ?? "Straight";
        push(version, period, "CC-06", "Depreciation profile", "straight line, or an alternative methodology explained", profile === "Straight" ? "straight line" : `${profile.toLowerCase()} profile`, profile === "Straight" ? "Aligned" : "Explain", null, {},
          "S19(vii) Commentary: description and explanation of the depreciation methodology applied");

        // CC-07: one WACC for the period (CALC-CC-007).
        const waccs = [...new Set(fys.map((f) => params.need(version, f, "WACC").toString()))];
        push(version, period, "CC-07", "Cost of capital", "one post-tax WACC at the price setting event", waccs.length === 1 ? `WACC ${pct(wacc)} every year` : `WACC varies (${waccs.map((w) => pct(new Decimal(w))).join(", ")}); the period is discounted at ${pct(wacc)}`,
          waccs.length === 1 ? "Aligned" : "Explain", null, { comcom: wacc }, "S18(vi): post-tax WACC at price setting event; explain differences from the forecast cost of capital");

        // CC-08: first-year depreciation convention for capex commissioned in the period (CALC-CC-008).
        const conventions = [...new Set(years.map((fy) => String(settingAt(settings, "firstYearDepreciation", fy))))];
        const conventionSource = [...new Set(years.map((fy) => source("firstYearDepreciation", fy)))].join(", ");
        push(version, period, "CC-08", "First-year depreciation", "no template default; disclose the methodology", conventions.join(", "), "Info", conventionSource, {},
          "S19(vii) Commentary: depreciation methodology");

        // CC-09: the timing the period was priced on, for the record (CALC-CC-002).
        push(version, period, "CC-09", "Pricing timing", `days (${COMCOM_REVENUE_DAYS} revenue, ${COMCOM_EXPENDITURE_DAYS} expenditure)`, timingLabel(t),
          t.timing === "days" && t.revenueDays === COMCOM_REVENUE_DAYS && t.expenditureDays === COMCOM_EXPENDITURE_DAYS ? "Aligned" : t.timing === "days" ? "Explain" : "Differs", timingSetting, {},
          "S18(v), S19(iv): cash flow timing assumptions");
      }
    }
    const money = (name: string) => ({ name, role: "fact" as const, type: "decimal" as const, unit: "$000" });
    return {
      name: COMCOM_CHECKS,
      columns: [
        { name: "Version", role: "dimension", type: "string" },
        { name: "Period", role: "dimension", type: "string" },
        { name: "Check", role: "dimension", type: "string" },
        { name: "Topic", role: "attribute", type: "string" },
        { name: "ComCom expects", role: "attribute", type: "string" },
        { name: "Model uses", role: "attribute", type: "string" },
        { name: "Status", role: "attribute", type: "string" },
        { name: "Setting", role: "attribute", type: "string" },
        { name: "Model value", role: "fact", type: "decimal" },
        { name: "ComCom value", role: "fact", type: "decimal" },
        { name: "Difference", role: "fact", type: "decimal" },
        money("NPV at WACC"),
        { name: "Reference", role: "attribute", type: "string" },
      ],
      rows,
    };
  },
};
