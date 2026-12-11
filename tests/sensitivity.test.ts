/** Sensitivities (issue #51): WACC, CPI and traffic moved down and up on price per passenger, as a tornado. */
import { describe, expect, it } from "vitest";
import { mixState, shiftInputs } from "../src/calc/versions.js";
import { mixLabel } from "../src/contracts/run.js";
import type { Table } from "../src/contracts/table.js";
import { createEngineHost, type MixesMessage, type WorkerMessage } from "../src/app/engineHost.js";
import { DEFAULT_SIZES, SENS_DOWN, SENS_UP, sensitivityRuns, tornadoData } from "../src/graphing/sensitivity.js";
import { southlakeState } from "./southlake.js";
import { airportState } from "./airports.js";

const t = (name: string, cols: string[], rows: Record<string, unknown>[]): Table =>
  ({ name, columns: cols.map((c) => ({ name: c, role: "fact", type: "decimal" })), rows }) as unknown as Table;

describe("sensitivity shifts on a mixed state", () => {
  it("adds to WACC and CPI rows, scales traffic, and labels the mix (covers CALC-VER-012)", () => {
    const params = t("parameters", ["Parameter", "FY", "Value"], [
      { Parameter: "WACC", FY: null, Value: 0.0742 },
      { Parameter: "CPI", FY: "FY2027", Value: "0.02" },
      { Parameter: "Revaluation rate", FY: "FY2027", Value: 0.03 },
      { Parameter: "Tax rate", FY: null, Value: 0.28 },
    ]);
    const traffic = t("traffic", ["Passengers", "Movements", "MCTOW"], [{ Passengers: 1005, Movements: 15, MCTOW: 2.5 }]);
    const out = shiftInputs({ parameters: params, traffic }, { wacc: "0.01", cpi: "-0.01", traffic: "-0.1" });
    expect(out.parameters!.rows.map((r) => r.Value)).toEqual([0.0842, "0.01", 0.03, 0.28]);
    // 904.5 rounds half up to 905, 13.5 to 14; a part volume stays exact.
    expect(out.traffic!.rows[0]).toEqual({ Passengers: 905, Movements: 14, MCTOW: 2.25 });
    expect(params.rows[0]!.Value).toBe(0.0742);
    expect(() => shiftInputs({ traffic }, { traffic: "-1.5" })).toThrow(/negative/);
    expect(mixLabel({ base: "Board", shift: { wacc: "0.01", traffic: "-0.1" } })).toBe("Board + wacc +0.01 + traffic -0.1");

    // On the real model: Board's WACC rows move by one point, traffic by 10%.
    const state = southlakeState();
    const plain = mixState(state, { base: "Board" }, "Board");
    const moved = mixState(state, { base: "Board", shift: { wacc: "0.01", traffic: "0.1" } }, "x");
    const wacc = (s: typeof plain) => s.datasets.parameters!.rows.filter((r) => r.Parameter === "WACC").map((r) => Number(r.Value));
    expect(wacc(moved)).toEqual(wacc(plain).map((v) => Number((v + 0.01).toFixed(6))));
    const pax = (s: typeof plain) => s.datasets.traffic!.rows.reduce((n, r) => n + Number(r.Passengers ?? 0), 0);
    expect(pax(moved) / pax(plain)).toBeCloseTo(1.1, 4);
  });
});

/** Run the sensitivity mixes through the engine worker, as the app does. */
async function sensitivities(model: ReturnType<typeof southlakeState>, version: string) {
  const messages: WorkerMessage[] = [];
  const handle = createEngineHost({ post: (m) => messages.push(m), pause: async () => {}, now: () => 0 });
  const runs = sensitivityRuns(version);
  await handle({ type: "mix", id: 1, channel: "sensitivity", model, mixes: runs.map((r) => r.mix), nodes: ["average_price"] });
  const done = messages.at(-1) as MixesMessage;
  expect(done.error).toBeUndefined();
  return { runs, results: done.runs.map((r) => r.results), handle, messages };
}

describe("sensitivities view", () => {
  it("runs the version, then each driver down and up, and Stop cancels between runs (covers GRA-SENS-001)", async () => {
    const runs = sensitivityRuns("Board");
    expect(runs.map((r) => mixLabel(r.mix))).toEqual([
      "Board",
      "Board + wacc -0.01",
      "Board + wacc +0.01",
      "Board + cpi -0.01",
      "Board + cpi +0.01",
      "Board + traffic -0.1",
      "Board + traffic +0.1",
    ]);
    expect(DEFAULT_SIZES).toEqual({ wacc: "0.01", cpi: "0.01", traffic: "0.1" });

    // A newer (empty) request on the channel, as Stop sends, cancels the running one.
    const messages: WorkerMessage[] = [];
    const handle = createEngineHost({ post: (m) => messages.push(m), pause: async () => {}, now: () => 0 });
    const model = southlakeState();
    const first = handle({ type: "mix", id: 1, channel: "sensitivity", model, mixes: runs.map((r) => r.mix), nodes: ["average_price"] });
    const stop = handle({ type: "mix", id: 2, channel: "sensitivity", model, mixes: [], nodes: [] });
    await Promise.all([first, stop]);
    expect(messages.find((m) => m.id === 1)).toEqual({ type: "mixes", id: 1, channel: "sensitivity", runs: [], ms: 0, cancelled: true });
  });

  it("draws a tornado of the change in average price per passenger, largest swing first (covers GRA-SENS-002)", async () => {
    const { runs, results } = await sensitivities(southlakeState(), "Board");
    const fy = String(results[0]!.average_price!.rows.find((r) => r.Version === "Board" && r["Average price"] !== null)!.FY);
    const { data, base } = tornadoData(runs, results, fy);
    expect(Number(base)).toBeGreaterThan(0);
    expect(data.series.map((s) => s.name)).toEqual([SENS_DOWN, SENS_UP]);
    expect(data.categories.sort()).toEqual(["CPI ± 1 pt", "Traffic ± 10%", "WACC ± 1 pt"]);
    const { data: ordered } = tornadoData(runs, results, fy);
    const swing = (i: number) => Math.abs(Number(ordered.series[0]!.values[i]) - Number(ordered.series[1]!.values[i]));
    expect(swing(0)).toBeGreaterThanOrEqual(swing(1));
    expect(swing(1)).toBeGreaterThanOrEqual(swing(2));
    const at = (name: string, side: number) => Number(ordered.series[side]!.values[ordered.categories.indexOf(name)]);
    // A higher WACC raises the price; more traffic lowers it.
    expect(at("WACC ± 1 pt", 1)).toBeGreaterThan(0);
    expect(at("WACC ± 1 pt", 0)).toBeLessThan(0);
    expect(at("Traffic ± 10%", 1)).toBeLessThan(0);
    expect(at("Traffic ± 10%", 0)).toBeGreaterThan(0);
    // Each bar is exactly the run's price less the base's.
    const price = (i: number) => results[i]!.average_price!.rows.find((r) => String(r.FY) === fy)!["Average price"];
    expect(at("WACC ± 1 pt", 1)).toBeCloseTo(Number(price(2)) - Number(base), 10);
  });

  it.each(["ridgeway", "portcalder"])("gives a tornado for the %s demonstration airport (covers GRA-SENS-002)", async (id) => {
    const { runs, results } = await sensitivities(airportState(id), "Minimal capex");
    const fy = String(results[0]!.average_price!.rows.find((r) => r["Average price"] !== null)!.FY);
    const { data } = tornadoData(runs, results, fy);
    expect(data.categories).toHaveLength(3);
    for (const s of data.series) for (const v of s.values) expect(v).not.toBeNull();
  }, 120_000);
});
