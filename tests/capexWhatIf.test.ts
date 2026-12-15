/** Capex what-if (issue #52): shift, scale or remove projects or groups as a temporary scenario, or keep it as a version. */
import { describe, expect, it } from "vitest";
import { capexVersionRows, editCapex, shiftDate } from "../src/calc/capexEdits.js";
import { mixState, resolveVersion } from "../src/calc/versions.js";
import { mixLabel, type CapexEdit, type RunMix } from "../src/contracts/run.js";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { createEngineHost, type MixesMessage, type WorkerMessage } from "../src/app/engineHost.js";
import { saveWhatIfEdits } from "../src/app/capexWhatIf.js";
import { bundledAppState } from "../src/app/southlake.js";
import { capexTargets, noEdits, WHAT_IF, whatIfData, whatIfRuns } from "../src/graphing/capexWhatIf.js";
import { applyEdit, toModelState } from "../src/state/app.js";
import { pricingsOf } from "../src/app/pricings.js";
import { topic, WHATIF_CAPEX_TOOLS } from "../src/app/story.js";
import { southlakeState } from "./southlake.js";

const capex = (rows: Record<string, unknown>[]): Table =>
  ({
    name: "capex",
    columns: [
      { name: "Date", role: "date", type: "date" },
      { name: "Group", role: "dimension", type: "string" },
      { name: "Project", role: "dimension", type: "string" },
      { name: "Amount", role: "fact", type: "decimal" },
      { name: "Commissioning date", role: "attribute", type: "date" },
    ],
    rows,
  }) as unknown as Table;

const rows = [
  { Date: "2027-07-01", Group: "Terminal", Project: "T1", Amount: "1000", "Commissioning date": "2028-02-29" },
  { Date: "2028-07-01", Group: "Terminal", Project: "T1", Amount: "333.3", "Commissioning date": "2028-02-29" },
  { Date: "2027-07-01", Group: "Airfield", Project: "A1", Amount: "500", "Commissioning date": "2028-06-30" },
];

async function runMixes(model: ModelState, mixes: RunMix[]) {
  const messages: WorkerMessage[] = [];
  const handle = createEngineHost({ post: (m) => messages.push(m), pause: async () => {}, now: () => 0 });
  await handle({ type: "mix", id: 1, channel: "capex-what-if", model, mixes, nodes: ["average_price"] });
  const done = messages.at(-1) as MixesMessage;
  expect(done.error).toBeUndefined();
  return done.runs.map((r) => r.results);
}

describe("capex edits on a mixed state", () => {
  it("shifts dates by whole years, scales Amount exactly, removes rows, and labels the mix (covers CALC-WHATIF-001)", () => {
    expect(shiftDate("2028-02-29", 1)).toBe("2029-02-28");
    expect(shiftDate("2028-02-29", 4)).toBe("2032-02-29");
    expect(shiftDate("2027-07-01", -2)).toBe("2025-07-01");
    const t = capex(rows);
    const out = editCapex(t, [{ column: "Project", name: "T1", shiftYears: 1, scale: "0.5" }, { column: "Group", name: "Airfield", remove: true }]);
    expect(out.rows).toEqual([
      { Date: "2028-07-01", Group: "Terminal", Project: "T1", Amount: "500", "Commissioning date": "2029-02-28" },
      { Date: "2029-07-01", Group: "Terminal", Project: "T1", Amount: "166.65", "Commissioning date": "2029-02-28" },
    ]);
    expect(t.rows).toEqual(rows);
    expect(() => editCapex(t, [{ column: "Project", name: "Nope", remove: true }])).toThrow(/no project called "Nope"/);
    expect(() => editCapex(t, [{ column: "Project", name: "T1", scale: "-1" }])).toThrow(/below zero/);
    expect(mixLabel({ base: "Board", capex: [{ column: "Group", name: "Terminal", shiftYears: 1, scale: "0.5" }, { column: "Project", name: "A1", remove: true }] })).toBe("Board + Terminal +1y x0.5 + A1 removed");

    // On Southlake: only Board's capex moves; the rest of the mixed state is Board's own.
    const state = southlakeState();
    const plain = mixState(state, { base: "Board" }, "Board");
    const project = String(plain.datasets.capex!.rows[0]!.Project);
    const gone = mixState(state, { base: "Board", capex: [{ column: "Project", name: project, remove: true }] }, "x");
    expect(gone.datasets.capex!.rows.some((r) => r.Project === project)).toBe(false);
    expect(gone.datasets.capex!.rows.length).toBe(plain.datasets.capex!.rows.filter((r) => r.Project !== project).length);
    expect(gone.datasets.traffic!.rows.length).toBe(plain.datasets.traffic!.rows.length);
  });

  it("writes a child version whose capex resolves to the edited capex (covers CALC-WHATIF-002)", () => {
    const versions = { name: "versions", columns: [{ name: "Version", role: "dimension", type: "string" }, { name: "Parent", role: "dimension", type: "string" }], rows: [{ Version: "Base", Parent: null }] } as unknown as Table;
    const versioned = { ...capex(rows.map((r) => ({ Version: "Base", ...r }))), columns: [{ name: "Version", role: "dimension", type: "string" }, ...capex([]).columns] } as Table;
    const state: ModelState = { datasets: { capex: versioned, versions }, settings: {} };
    const edits: CapexEdit[] = [{ column: "Project", name: "T1", shiftYears: 1 }, { column: "Project", name: "A1", remove: true }];
    const child = capexVersionRows(state, "Base", edits, "Base what-if");
    const withChild: Table = { ...versioned, rows: [...versioned.rows, ...child] };
    const allVersions: Table = { ...versions, rows: [...versions.rows, { Version: "Base what-if", Parent: "Base" }] };
    const resolved = resolveVersion(withChild, allVersions, "Base what-if").rows.filter((r) => Number(r.Amount) !== 0);
    const expected = editCapex(resolveVersion(versioned, versions, "Base"), edits).rows;
    const key = (r: Record<string, unknown>) => `${String(r.Date)} ${String(r.Project)}`;
    expect(resolved.map(key).sort()).toEqual(expected.map(key).sort());
    expect(child.every((r) => r.Version === "Base what-if")).toBe(true);
    expect(() => capexVersionRows(state, "Base", edits, "Base")).toThrow(/already a version/);
  });
});

describe("capex what-if view", () => {
  it("lists a version's groups and projects and asks for the version and the what-if (covers GRA-WHATIF-001)", () => {
    const t = { ...capex([]), columns: [{ name: "Version", role: "dimension", type: "string" }, ...capex([]).columns], rows: [{ Version: "A", ...rows[0] }, { Version: "B", ...rows[2] }] } as Table;
    expect(capexTargets(t, "A")).toEqual({ groups: ["Terminal"], projects: ["T1"] });
    const edits: CapexEdit[] = [{ column: "Group", name: "Terminal", scale: "1.2" }];
    expect(whatIfRuns("Board", edits).map(mixLabel)).toEqual(["Board", "Board + Terminal x1.2"]);
    expect(noEdits([])).toBe(true);
    expect(noEdits([{ column: "Group", name: "Terminal", scale: "1" }])).toBe(true);
    expect(noEdits(edits)).toBe(false);
  });

  for (const id of ["southlake", "ridgeway", "portcalder"] as const) {
    it(`shift, scale and remove change ${id}'s price per passenger, and a saved version prices the same (covers GRA-WHATIF-002, UI-CAPEX-WHATIF-002, STATE-004)`, async () => {
      const app = bundledAppState(id);
      const before = app.sources.capex!.raw.length;
      const { model, raw } = toModelState(app);
      const version = id === "southlake" ? "Board" : "Major redevelopment";
      const targets = capexTargets(mixState(model, { base: version }, version).datasets.capex, version);
      // Terminal capex is recovered by passenger charges, so it moves the price per passenger (CALC-AVG-001).
      expect(targets.groups).toContain("Terminal");
      const group = "Terminal";
      const shift: CapexEdit[] = [{ column: "Group", name: group, shiftYears: 2 }];
      const scale: CapexEdit[] = [{ column: "Group", name: group, scale: "2" }];
      const remove: CapexEdit[] = [{ column: "Group", name: group, remove: true }];
      const results = await runMixes(model, [{ base: version }, { base: version, capex: shift }, { base: version, capex: scale }, { base: version, capex: remove }]);
      for (const i of [1, 2, 3]) {
        const d = whatIfData(version, [results[0]!, results[i]!]);
        expect(d.lines.series.map((s) => s.name)).toEqual([version, WHAT_IF]);
        expect(d.change.length).toBe(d.lines.categories.length);
        // The change is the what-if less the version, exactly, and somewhere it is not zero.
        d.change.forEach((c, j) => expect(Number(c.value)).toBeCloseTo(Number(d.lines.series[1]!.values[j]) - Number(d.lines.series[0]!.values[j]), 9));
        expect(d.change.some((c) => Number(c.value) !== 0)).toBe(true);
      }
      // Doubling a group's capex raises the price somewhere and removing it lowers it somewhere.
      expect(whatIfData(version, [results[0]!, results[2]!]).change.some((c) => Number(c.value) > 0)).toBe(true);
      expect(whatIfData(version, [results[0]!, results[3]!]).change.some((c) => Number(c.value) < 0)).toBe(true);

      // Nothing is saved by running; saving writes a version line and capex rows, and the new version prices as the what-if.
      expect(toModelState(app).model.datasets.versions!.rows.length).toBe(model.datasets.versions!.rows.length);
      // Ridgeway is priced by pricings, so the what-if is kept as a capex version and a new pricing (CALC-PRICING-002).
      const pricings = pricingsOf(raw);
      const steps = saveWhatIfEdits(app, pricings ? raw : model, version, scale, "Kept what-if", "test", pricings);
      expect(steps.map((s) => s.kind)).toEqual(pricings ? ["addRows", "addRows", "addRow"] : ["addRows", "addRows"]);
      const saved = steps.reduce((s, e) => applyEdit(s, e, "2026-12-11T00:00:00Z"), app);
      expect(saved.log.length).toBe(app.log.length + steps.length);
      expect(app.sources.capex!.raw.length).toBe(before);
      expect(saved.sources.capex!.raw.length).toBeGreaterThan(before);
      const next = toModelState(saved);
      expect(Object.values(next.status).flatMap((s) => s.issues.filter((i) => i.level === "error"))).toEqual([]);
      const [own, kept] = await runMixes(next.model, [{ base: version, capex: scale }, { base: "Kept what-if" }]);
      const a = whatIfData(version, [results[0]!, own!]).lines.series[1]!.values;
      const b = whatIfData("Kept what-if", [kept!, kept!]).lines.series[0]!.values;
      expect(b).toEqual(a);
    }, 60_000);
  }
});

describe("capex what-if step", () => {
  it("is a capex what-if on the What-if tab, not a Capex step (covers UI-CAPEX-WHATIF-001)", () => {
    expect(WHATIF_CAPEX_TOOLS.map((s) => s.chart)).toContainEqual({ kind: "view", name: "capexWhatIf" });
    expect(topic("capex").steps.map((s) => s.chart)).not.toContainEqual({ kind: "view", name: "capexWhatIf" });
  });
});
