/** The Checks step of the Prices story (docs/modules/ui/spec.md UI-CHECKS-001), on Southlake Regional. */
import { describe, expect, it } from "vitest";
import { COMCOM_CHECKS } from "../src/calc/nodes/comcomChecks.js";
import { CONFIRMATION } from "../src/calc/nodes/confirmation.js";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { checksFor, checksSummary, CONFIRMATION_CHECK, LIGHTS, SETTING_LABELS } from "../src/app/checks.js";
import { FLOW_BOXES } from "../src/app/flow.js";
import { parseStoryTab, storyTab, topic } from "../src/app/story.js";
import { southlakeState } from "./southlake.js";

const state = southlakeState();
const engine = new Engine(modelNodes(state.datasets));
engine.run(state);
const comcom = engine.result(COMCOM_CHECKS);
const confirmation = engine.result(CONFIRMATION);

describe("the Checks step", () => {
  it("comes just before Disclosure in the Prices story, and the How it works Checks box opens it (covers UI-CHECKS-001)", () => {
    const steps = topic("prices").steps;
    const at = steps.findIndex((s) => s.chart.kind === "view" && s.chart.name === "comcomChecks");
    expect(steps[at + 1]!.chart).toEqual({ kind: "view", name: "disclosure" });
    expect(topic("prices").datasets).toContain(COMCOM_CHECKS);
    const box = FLOW_BOXES.find((b) => b.id === "checks")!;
    expect(box.nodes).toContain(COMCOM_CHECKS);
    expect(box.opens).toEqual(parseStoryTab(storyTab("prices", at + 1)));
  });

  it("lists the confirmation then CC-01 to CC-09 per period, with a light, a reason when not aligned and a link (covers UI-CHECKS-001)", () => {
    const periods = checksFor(comcom, confirmation, "Base");
    const global = [...new Set(comcom.rows.filter((r) => r.Version === "Base").map((r) => String(r.Period)))];
    const confirmed = [...new Set(confirmation.rows.filter((r) => r.Version === "Base").map((r) => String(r.Period)))];
    expect(periods.map((p) => p.period)).toEqual([...global, ...confirmed.filter((p) => !global.includes(p))]);
    for (const p of periods) {
      const cc = global.includes(p.period) ? ["CC-01", "CC-02", "CC-03", "CC-04", "CC-05", "CC-06", "CC-07", "CC-08", "CC-09"] : [];
      expect(p.rows.map((r) => r.check)).toEqual([CONFIRMATION_CHECK, ...cc]);
      expect(p.rows[0]!.light).not.toBe("red");
      for (const r of p.rows) {
        expect(r.light).toBe(LIGHTS[r.status]);
        expect(r.why === null).toBe(r.status === "Aligned");
        expect(r.setBy.length).toBeGreaterThan(0);
        for (const s of r.setBy) if ("setting" in s.opens) expect(SETTING_LABELS[s.opens.setting.replace(/Earlier$/, "")]).toBeDefined();
      }
      expect(checksSummary(p.rows)).toMatch(/^\d+ (aligned|to explain|differ|for the record)/);
    }
    expect(checksFor(comcom, confirmation, "No such version")).toEqual([]);
  });

  it("says why for Explain and Differs rows and turns red when the return fails (covers UI-CHECKS-001)", () => {
    const row = (check: string, status: string, uses: string, extra: Record<string, string> = {}) => ({ Version: "V", Period: "P", Check: check, Topic: check, "ComCom expects": "148 days before year end", "Model uses": uses, Status: status, Setting: "revenueDaysBeforeYearEnd", ...extra });
    const cc: Table = { name: COMCOM_CHECKS, columns: comcom.columns, rows: [row("CC-01", "Explain", "120 days before year end"), row("CC-01b", "Differs", "mid-year", { Setting: "cashFlowTiming, cashFlowTimingEarlier" })] };
    const conf: Table = { name: CONFIRMATION, columns: confirmation.columns, rows: [{ Version: "V", Period: "P", "End point": "Airfield", Pass: "No", "Return pass": "No", "Revenue recovery pass": "No", Difference: "12.5", "Return residual": "12.5" }, { Version: "V", Period: "Q", "End point": "Airfield", Pass: "Yes", "Return pass": "No", "Revenue recovery pass": "Yes", "Return residual": "3", "Return timing basis": "mid-year" }] };
    const [p, q] = checksFor(cc, conf, "V");
    expect(q!.rows[0]!.light).toBe("amber");
    expect(q!.rows[0]!.why).toMatch(/mid-year cash-flow dates.*\$3k/);
    const [ret, explain, differs] = p!.rows;
    expect(ret!.light).toBe("red");
    expect(ret!.why).toMatch(/1 of 1 end points.*\$12\.5k/);
    expect(explain!.why).toMatch(/120 days before year end.*Commentary/);
    expect(explain!.setBy).toEqual([{ label: "Revenue days before year end", opens: { setting: "revenueDaysBeforeYearEnd" } }]);
    expect(differs!.light).toBe("red");
    expect(differs!.setBy.map((s) => s.label)).toEqual(["Cash flows arrive", "Cash flows arrive (earlier years)"]);
  });
});
