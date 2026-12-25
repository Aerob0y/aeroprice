/** Kept answers are the ones that would be worked out again (ENG-029). */
import { describe, expect, it } from "vitest";
import { inputNodeId } from "../src/calc/nodes/inputs.js";
import { Decimal } from "../src/calc/decimal.js";
import { fastPow } from "../src/calc/fastPow.js";
import { keepAnswers, keptPow } from "../src/calc/keptPow.js";
import { existingTotals, keptRolls, rerun } from "../src/calc/nodes/washup.js";
import { WASHUPS_NODE } from "../src/calc/nodes/washups.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { southlakeState } from "./southlake.js";

describe("kept answers (covers ENG-029)", () => {
  it("gives a power exactly as worked out afresh, working each out once", () => {
    let worked = 0;
    const pow = keepAnswers((x, e) => { worked++; return x.pow(e); });
    for (let k = 0; k < 3; k++) for (const [x, e] of [["1.075", "2.5"], ["1.075", "3"], ["1.02", "2.5"]] as const) {
      expect(pow(new Decimal(x), new Decimal(e)).toString()).toBe(new Decimal(x).pow(e).toString());
      expect(keptPow(new Decimal(x), new Decimal(e)).toString()).toBe(new Decimal(x).pow(e).toString());
    }
    expect(worked).toBe(3);
  });

  it("gives the faster power exactly as Decimal does, for rates and dates of every size used", () => {
    // A fixed list, so the test is the same every time: rates from -40% to 90%, days from -4 to 60 years.
    for (let i = 0; i < 400; i++) {
      const x = new Decimal("0.6").plus(new Decimal(i * 7919 % 1300).div(1000)).plus(new Decimal(i % 3 ? i : 0).div("7e15"));
      const e = new Decimal(i * 104729 % 23360 - 1460).div(i % 2 ? 365 : 400);
      expect(fastPow(x, e).toString(), `${x}^${e}`).toBe(x.pow(e).toString());
    }
  });

  it("gives a wash-up re-run the same revenue whether or not it shares lines with the one before", () => {
    const state = southlakeState();
    const nodes = modelNodes(state.datasets);
    const engine = new Engine(nodes);
    expect(engine.run(state).errors).toEqual({});
    const reads = nodes.find((n) => n.id === WASHUPS_NODE)!.reads;
    const inputs = {
      datasets: Object.fromEntries(reads.datasets.map((d) => [d, state.datasets[d]!])),
      settings: Object.fromEntries([...reads.settings, ...(reads.optionalSettings ?? [])].filter((s) => state.settings[s] !== undefined).map((s) => [s, state.settings[s]!])),
      nodes: Object.fromEntries(reads.nodes.map((n) => [n, engine.result(n)])),
    };
    const capex = engine.result(inputNodeId("capex")).rows;
    const priced = String(capex[0]!.Version), project = String(capex[0]!.Project);
    const existing = existingTotals(inputs, priced), kept = keptRolls();
    const text = (m: Map<string, Decimal>) => [...m].map(([k, v]) => `${k}=${v.toString()}`);
    const seen = new Set<string>();
    for (const [scale, move] of [["1", 0], ["1.5", 0], ["0.8", 1], ["1", 0], ["1", 2]] as const) {
      const edits = new Map([[project, { move, scale: new Decimal(scale) }]]);
      const shared = text(rerun(inputs, priced, edits, true, existing, kept));
      expect(shared).toEqual(text(rerun(inputs, priced, edits, true, existing)));
      seen.add(shared.join());
    }
    // The re-runs are not all alike, so the test would see a line kept by mistake.
    expect(seen.size).toBe(4);
  });
});
