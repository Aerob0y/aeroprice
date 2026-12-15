/** What-if questions kept as options (CALC-KEEP-001, UI-SANDBOX-007, STO-KEEP-001). */
import { describe, expect, it } from "vitest";
import { askedQuestions, blankQuestion, emptyWhatIf } from "../src/app/whatIf.js";
import { bundledAppState } from "../src/app/southlake.js";
import { modelNodes } from "../src/calc/registry.js";
import { withKeptOptions } from "../src/calc/keep.js";
import { mixState } from "../src/calc/versions.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { runMix } from "../src/engine/mix.js";
import { applyEdit, KeptOptionSchema, openAppState, toModelState } from "../src/state/app.js";
import { saveAero } from "../src/storage/aero.js";

const AT = "2026-12-15T00:00:00Z";
const prices = (t: Table, v: string) => t.rows.filter((r) => r.Version === v).map((r) => `${String(r.FY)} ${String(r["Average price"])}`);

describe("a What-if question kept as an option (covers CALC-KEEP-001, UI-SANDBOX-007)", () => {
  it("prices exactly as the question did, compared with the version it came from", () => {
    const app = bundledAppState("ridgeway");
    const { model, raw } = toModelState(app);
    const draft = { ...emptyWhatIf(), questions: [{ ...blankQuestion(1), wacc: "1", scale: { traffic: "-10" } }], nextId: 2 };
    const { asked, problems } = askedQuestions(raw, "Minimal capex", "", draft);
    expect(problems).toEqual([]);
    const q = asked[0]!;
    expect(q.id).toBe(1);
    const asQuestion = runMix(new Engine(modelNodes(model.datasets)), model, q.mix, mixState);
    const kept = applyEdit(app, { kind: "keepOption", option: KeptOptionSchema.parse({ name: q.name, base: "Minimal capex", mix: q.mix }) }, AT);
    const { model: withKept } = toModelState(kept);
    const line = withKept.datasets.versions!.rows.find((r) => r.Version === q.name)!;
    expect(line).toMatchObject({ Parent: null, "Compare with": "Minimal capex", Status: "Option" });
    const e = new Engine(modelNodes(withKept.datasets));
    const report = e.run(withKept);
    expect(report.errors).toEqual({});
    expect(prices(e.result("average_price"), q.name)).toEqual(prices(asQuestion.results.average_price!, asQuestion.label));
    expect(prices(e.result("average_price"), q.name).length).toBeGreaterThan(0);
    // The other pricings are unchanged.
    const before = new Engine(modelNodes(model.datasets));
    before.run(model);
    expect(prices(e.result("average_price"), "Minimal capex")).toEqual(prices(before.result("average_price"), "Minimal capex"));
    // A name already used is refused; Remove takes it away.
    expect(() => applyEdit(kept, { kind: "keepOption", option: KeptOptionSchema.parse({ name: q.name, base: "Minimal capex", mix: q.mix }) }, AT)).toThrow(/already an option/);
    expect(applyEdit(kept, { kind: "dropKept", name: q.name }, AT).kept).toBeUndefined();
    expect(() => withKeptOptions(model, [{ name: "Minimal capex", base: "Minimal capex", mix: q.mix }])).toThrow(/already has that name/);
  }, 180_000);
});

describe("kept options in the save file (covers STO-KEEP-001)", () => {
  it("keeps each option's name, version and mix", async () => {
    const app = bundledAppState("ridgeway");
    const option = KeptOptionSchema.parse({ name: "WACC +1 pt", base: "Minimal capex", mix: { base: "Minimal capex", shift: { wacc: "0.01" } } });
    const kept = applyEdit(app, { kind: "keepOption", option }, AT);
    const reopened = (await openAppState(await saveAero(kept, "password1", "test", 1000), "password1", AT)).state;
    expect(reopened.kept).toEqual([option]);
    expect(app.kept).toBeUndefined();
  });
});
