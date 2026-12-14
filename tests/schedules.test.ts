/** ComCom disclosure schedules S18 to S20 (spec CALC-SCHED, UI-SCHED-001). Southlake Regional only. */
import { describe, expect, it } from "vitest";
import { Decimal } from "../src/calc/decimal.js";
import { allocatedId } from "../src/calc/nodes/allocation.js";
import { COMCOM_CHECKS } from "../src/calc/nodes/comcomChecks.js";
import { COMCOM_S18, COMCOM_S19, COMCOM_S20, FIRST_DAY, KEY_PROJECTS, LAST_DAY, VALUE } from "../src/calc/nodes/comcomSchedules.js";
import { PRICES } from "../src/calc/nodes/prices.js";
import { modelNodes } from "../src/calc/registry.js";
import { dayNumber, isoDate } from "../src/calc/time.js";
import type { SettingValue } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { scheduleCell, scheduleCsv, scheduleFor } from "../src/app/schedules.js";
import { topic } from "../src/app/story.js";
import { southlakeState } from "./southlake.js";

function run(settings: Record<string, SettingValue> = {}) {
  const base = southlakeState();
  const state = { ...base, settings: { ...base.settings, ...settings } };
  const engine = new Engine(modelNodes(state.datasets));
  const report = engine.run(state);
  expect(report.errors).toEqual({});
  return engine;
}
const days = run({ cashFlowTiming: "days" });
const mid = run({ cashFlowTiming: "mid-year" });

type Row = Table["rows"][number];
const rowsOf = (e: Engine, node: string, version = "Base") => e.result(node).rows.filter((r) => r.Version === version);
const cell = (rows: Row[], section: string, line: string, column: string) => {
  const found = rows.filter((r) => r.Section === section && r.Line === line && r.Column === column);
  expect(found, `${section} line ${line} ${column}`).toHaveLength(1);
  return found[0]!;
};
const val = (rows: Row[], section: string, line: string, column: string) => new Decimal(String(cell(rows, section, line, column).Value));
const years = (rows: Row[], section: string, line: string) => rows.filter((r) => r.Section === section && r.Line === line && /^FY/.test(String(r.Column))).map((r) => String(r.Column));
const close = (a: Decimal, b: Decimal, tol = "1e-12") => expect(a.minus(b).abs().lte(tol), `${a.toString()} vs ${b.toString()}`).toBe(true);

describe("ComCom disclosure schedules", () => {
  it("fills S18, S19 and S20 per priced version and period, S19 over the period's end points and S18 over every charged one (covers CALC-SCHED-001)", () => {
    const priced = [...new Set(days.result(PRICES).rows.map((r) => String(r.Version)))].sort();
    for (const node of [COMCOM_S18, COMCOM_S19, COMCOM_S20]) {
      const t = days.result(node);
      expect(t.columns.map((c) => c.name)).toEqual(["Version", "Period", "Schedule", "Section", "Line", "Column", "Item", "Date", "Value", "Text", "Unit"]);
      expect([...new Set(t.rows.map((r) => String(r.Version)))].sort()).toEqual(priced);
      expect([...new Set(t.rows.map((r) => String(r.Period)))]).toEqual(["PSE4"]);
      const ids = t.rows.map((r) => JSON.stringify([r.Version, r.Period, r.Section, r.Line, r.Column]));
      expect(new Set(ids).size).toBe(ids.length);
      for (const r of t.rows) if (/[a-z]$/.test(String(r.Line)) && r.Section !== "18(v)" && r.Section !== "19(iv)") expect(String(r.Item)).toMatch(/model addition/);
    }
    const s19 = rowsOf(days, COMCOM_S19);
    const s18 = rowsOf(days, COMCOM_S18);
    const inPeriod = [...new Set(days.result(PRICES).rows.filter((r) => r.Version === "Base" && r.Period === "PSE4").map((r) => String(r.Recovers)))].sort();
    expect(cell(s19, "19", "0", VALUE).Text).toBe(inPeriod.join(", "));
    expect(String(cell(s18, "18", "0", VALUE).Text).split(", ")).toEqual([...inPeriod, "Baggage levy"].sort());
  });

  it("lays out the period's flows on the default dates and proves IRR = WACC when priced on them (covers CALC-SCHED-002)", () => {
    const s19 = rowsOf(days, COMCOM_S19);
    const wacc = val(s19, "19(i)", "23a", FIRST_DAY);
    close(val(s19, "19(i)", "21", FIRST_DAY), wacc);
    expect(cell(s19, "19(i)", "23", FIRST_DAY).Text).toBe("OK");
    expect(cell(s19, "19(i)", "23c", FIRST_DAY).Text).toBe("IRR = WACC");
    expect(cell(s19, "19(i)", "6", FIRST_DAY).Date).toBe("2027-07-01");
    expect(cell(s19, "19(i)", "9", "FY2028").Date).toBe(isoDate(dayNumber("2028-06-30") - 148));
    expect(cell(s19, "19(i)", "12", "FY2028").Date).toBe(isoDate(dayNumber("2028-06-30") - 182));
    expect(cell(s19, "19(i)", "16", LAST_DAY).Date).toBe("2032-06-30");
    // Net cash flows: line 18 = -commissioned + disposals - opex - tax; line 17 = -opening investment; line 20 = closing.
    for (const fy of years(s19, "19(i)", "18")) {
      const l = (line: string) => val(s19, "19(i)", line, fy);
      close(l("18"), l("10").negated().plus(l("11")).minus(l("12")).minus(l("13")));
      close(l("19"), l("9"));
    }
    close(val(s19, "19(i)", "17", FIRST_DAY), val(s19, "19(i)", "8", FIRST_DAY).negated());
    close(val(s19, "19(i)", "20", LAST_DAY), val(s19, "19(i)", "16", LAST_DAY));
    // Same IRR as the alignment check CC-03, on both timings.
    for (const e of [days, mid]) {
      const cc03 = e.result(COMCOM_CHECKS).rows.find((r) => r.Version === "Base" && r.Period === "PSE4" && r.Check === "CC-03")!;
      close(val(rowsOf(e, COMCOM_S19), "19(i)", "21", FIRST_DAY), new Decimal(String(cc03["Model value"])));
    }
    const m = rowsOf(mid, COMCOM_S19);
    expect(cell(m, "19(i)", "23c", FIRST_DAY).Text).toBe("IRR differs from WACC");
    expect(val(m, "19(i)", "23b", FIRST_DAY).abs().gt("0.01")).toBe(true);
    expect(cell(m, "19(i)", "23", FIRST_DAY).Text).toBe("OK");
  });

  it("gives annual and period-to-date IRRs, the last equal to the period's (covers CALC-SCHED-003)", () => {
    const s18 = rowsOf(days, COMCOM_S18);
    const fys = years(s18, "18(ii)", "31");
    expect(fys).toEqual(["FY2028", "FY2029", "FY2030", "FY2031", "FY2032"]);
    for (const fy of fys) {
      expect(cell(s18, "18(ii)", "31", fy).Value).not.toBeNull();
      close(val(s18, "18(ii)", "28", fy), val(s18, "18(viii)", "108", fy));
    }
    close(val(s18, "18(ii)", "32", "FY2032"), val(s18, "18(i)", "21", FIRST_DAY));
    close(val(s18, "18(ii)", "32", "FY2028"), val(s18, "18(ii)", "31", "FY2028"));
  });

  it("states the timing assumptions beside the defaults, and dates by calendar arithmetic (covers CALC-SCHED-004)", () => {
    for (const [e, airport] of [[days, "148"], [mid, null]] as const) {
      const s = rowsOf(e, COMCOM_S18);
      expect(cell(s, "18(v)", "56", VALUE).Text).toBe("2027-06-30");
      expect(cell(s, "18(v)", "57", VALUE).Text).toBe("2027-07-01");
      expect(cell(s, "18(v)", "61", VALUE).Value).toBe(airport);
      expect(cell(s, "18(v)", "61d", VALUE).Value).toBe("148");
      expect(cell(s, "18(v)", "63d", VALUE).Value).toBe("182");
      if (!airport) expect(cell(s, "18(v)", "61", VALUE).Text).toMatch(/mid-year/);
    }
    for (const d of ["1970-01-01", "2000-02-29", "2027-07-01", "2028-02-29", "2100-03-01", "1969-12-31"]) expect(isoDate(dayNumber(d))).toBe(d);
  });

  it("splits revenue and rolls the asset base as the template does (covers CALC-SCHED-005)", () => {
    const s18 = rowsOf(days, COMCOM_S18);
    const s19 = rowsOf(days, COMCOM_S19);
    const prices = days.result(PRICES).rows.filter((r) => r.Version === "Base");
    let outside = new Decimal(0);
    for (const fy of years(s19, "19(v)", "61")) {
      const inPeriod = prices.filter((r) => r.FY === fy && r.Period === "PSE4");
      close(val(s19, "19(v)", "61", fy), inPeriod.reduce((s, r) => s.plus(String(r.Revenue)), new Decimal(0)));
      close(val(s19, "19(v)", "62", fy), inPeriod.reduce((s, r) => s.plus(String(r["Other revenue"])), new Decimal(0)));
      const v = (line: string) => val(s19, "19(v)", line, fy);
      close(v("64"), v("61").plus(v("62")).plus(v("63")));
      close(v("69"), v("64").minus(v("65")).minus(v("66")).minus(v("67")).plus(v("68")));
      const t = (line: string) => val(s18, "18(vi)", line, fy);
      close(t("73"), t("70").plus(t("71")).plus(t("72")));
      close(t("70"), v("64"));
      close(t("78"), t("73").minus(t("74")).minus(t("75")).minus(t("76")).plus(t("77")));
      close(t("73"), val(s18, "18(i)", "9", fy));
      outside = outside.plus(t("72"));
    }
    expect(outside.gt(0)).toBe(true);
    for (const [s, sec, open, roll] of [[s18, "18", "18(vii)", "18(viii)"], [s19, "19", "19(vi)", "19(vii)"]] as const) {
      const lines = sec === "18" ? ["102", "103", "104", "105", "106", "107", "108"] : ["90", "91", "92", "93", "94", "95", "96"];
      const fys = years(s, roll, lines[6]!);
      expect(fys[0]).toBe("FY2027");
      for (const fy of fys) {
        const l = (i: number) => val(s, roll, lines[i]!, fy);
        close(l(6), l(0).minus(l(1)).plus(l(2)).plus(l(3)).minus(l(4)).plus(l(5)), "1e-20");
      }
      const openLines = sec === "18" ? ["91", "96", "97"] : ["79", "84", "85"];
      close(val(s, open, openLines[2]!, VALUE), val(s, `${sec}(i)`, "6", FIRST_DAY));
      close(val(s, open, openLines[2]!, VALUE), val(s, open, openLines[0]!, VALUE).plus(val(s, open, openLines[1]!, VALUE)));
      close(val(s, open, openLines[0]!, VALUE), val(s, roll, lines[6]!, "FY2027"));
    }
  });

  it("shows carry-forward adjustments as zero (covers CALC-SCHED-006)", () => {
    const s18 = rowsOf(days, COMCOM_S18);
    const s19 = rowsOf(days, COMCOM_S19);
    for (const line of ["37", "38", "39", "40"]) expect(val(s18, "18(iii)", line, VALUE).isZero()).toBe(true);
    for (const line of ["28", "29", "30", "31"]) expect(val(s19, "19(ii)", line, VALUE).isZero()).toBe(true);
    expect(val(s18, "18(iv)", "46", VALUE).isZero()).toBe(true);
    expect(val(s19, "19(iii)", "37", VALUE).isZero()).toBe(true);
    expect(val(s19, "19(i)", "7", FIRST_DAY).isZero()).toBe(true);
  });

  it("names the largest capex projects, totals capex and opex and gives CPI and revaluations (covers CALC-SCHED-007)", () => {
    const s18 = rowsOf(days, COMCOM_S18);
    const ends = new Set(String(cell(s18, "18", "0", VALUE).Text).split(", "));
    const capex = days.result(allocatedId("capex")).rows.filter((r) => r.Version === "Base" && ends.has(String(r["End point"])));
    const projectLines = [...new Set(s18.filter((r) => r.Section === "18(xi)" && Number(r.Line) < 158).map((r) => String(r.Line)))];
    expect(projectLines.length).toBeLessThanOrEqual(KEY_PROJECTS);
    const totals = projectLines.map((l) => years(s18, "18(xi)", l).reduce((s, fy) => s.plus(val(s18, "18(xi)", l, fy)), new Decimal(0)));
    for (let i = 1; i < totals.length; i++) expect(totals[i]!.lte(totals[i - 1]!)).toBe(true);
    for (const fy of years(s18, "18(xi)", "159")) {
      close(val(s18, "18(xi)", "159", fy), capex.filter((r) => r.FY === fy).reduce((s, r) => s.plus(String(r.Amount)), new Decimal(0)));
      close(val(s18, "18(xi)", "159", fy), [...projectLines, "158"].reduce((s, l) => s.plus(val(s18, "18(xi)", l, fy)), new Decimal(0)));
      close(val(s18, "18(xii)", "169", fy), val(s18, "18(vi)", "74", fy));
      close(val(s18, "18(xiv)", "190", fy), val(s18, "18(viii)", "104", fy));
      expect(cell(s18, "18(xiv)", "181", fy).Value).not.toBeNull();
    }
  });

  it("gives passengers, landings and MCTOW from the version's traffic (covers CALC-SCHED-008)", () => {
    const s20 = rowsOf(days, COMCOM_S20);
    const traffic = days.result("input:traffic").rows.filter((r) => r.Version === "Base");
    for (const fy of years(s20, "20a", "14+17")) {
      const sum = (f: string, keep: (r: Row) => boolean = () => true) => traffic.filter((r) => r.FY === fy && keep(r)).reduce((s, r) => s.plus(String(r[f] ?? 0)), new Decimal(0));
      close(val(s20, "20a", "14+17", fy), sum("Passengers"));
      close(val(s20, "20a", "12+15", fy), sum("Passengers", (r) => r.Market === "Domestic"));
      close(val(s20, "20a", "13+16", fy), sum("Passengers", (r) => r.Market === "International"));
      close(val(s20, "20b", "30", fy), sum("Movements"));
      close(val(s20, "20b", "34", fy), sum("MCTOW"));
      const bands = s20.filter((r) => r.Column === fy && String(r.Line).startsWith("27-29."));
      expect(bands.length).toBe(3);
      close(bands.reduce((s, r) => s.plus(String(r.Value)), new Decimal(0)), val(s20, "20b", "30", fy));
      close(val(s20, "20b", "35", fy).plus(val(s20, "20b", "36", fy)).plus(val(s20, "20b", "37", fy)), val(s20, "20b", "30", fy));
      close(val(s20, "20b", "38", fy).plus(val(s20, "20b", "39", fy)).plus(val(s20, "20b", "40", fy)), val(s20, "20b", "34", fy));
    }
  });
});

describe("the Disclosure step", () => {
  it("ends the Prices story's chain steps (only By category follows) and lays each schedule out by period with years in order (covers UI-SCHED-001)", () => {
    const steps = topic("prices").steps;
    expect(steps[steps.length - 2]!.chart).toEqual({ kind: "view", name: "disclosure" });
    for (const node of [COMCOM_S18, COMCOM_S19, COMCOM_S20]) expect(topic("prices").datasets).toContain(node);
    const periods = scheduleFor(days.result(COMCOM_S19), "Base");
    expect(periods.map((p) => p.period)).toEqual(["PSE4"]);
    expect(periods[0]!.columns).toEqual([VALUE, FIRST_DAY, "FY2027", "FY2028", "FY2029", "FY2030", "FY2031", "FY2032", LAST_DAY]);
    expect(periods[0]!.lines[0]!.line).toBe("0");
    expect(periods[0]!.lines.find((l) => l.line === "21")!.cells[FIRST_DAY]).toMatch(/^\d+\.\d{2}%$/);
    expect(scheduleFor(days.result(COMCOM_S19), "Actuals")).toEqual([]);
    expect(scheduleCell("1234.56", null, "$000")).toBe("1,234.6");
    expect(scheduleCell("0.0742", null, "rate")).toBe("7.42%");
    expect(scheduleCell(null, "OK", "")).toBe("OK");
    const csv = scheduleCsv(days.result(COMCOM_S19), "Base").split("\n");
    expect(csv[0]).toBe("Period,Schedule,Section,Line,Item,Column,Date,Value,Text,Unit");
    expect(csv.length - 1).toBe(rowsOf(days, COMCOM_S19).length);
  });
});
