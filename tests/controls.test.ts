/** Input control totals (INP-CTRL-001 to 003, UI-CTRL-001) on both demonstration airports. */
import DecimalBase from "decimal.js";
import { describe, expect, it } from "vitest";
import type { Table } from "../src/contracts/table.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { controlKey, controlStatus, controlSummary, controlTotals, CONTROLS, parseFigure } from "../src/inputs/controls.js";
import { applyEdit, emptyState, openAppState } from "../src/state/app.js";
import { saveAero } from "../src/storage/aero.js";
import { CONTROL_TOTALS } from "../src/app/components/DataTab.js";
import { airportState } from "./airports.js";

const Decimal = DecimalBase.clone({ precision: 80 });
const AT = "2026-12-13T00:00:00Z";

function inputs(id: string): Record<string, Table> {
  const state = airportState(id);
  const e = new Engine(modelNodes(state.datasets));
  e.run(state);
  const out: Record<string, Table> = {};
  for (const c of CONTROLS) out[c.node] = e.result(c.node);
  return out;
}

describe.each(["ridgeway", "portcalder"])("control totals on %s", (id) => {
  const r = inputs(id);
  const tables = controlTotals(r);

  it("adds up each input exactly, by its columns, with totals (covers INP-CTRL-001)", () => {
    expect(tables.map((t) => t.def.id)).toEqual(["assets", "opex", "capex", "passengers"]);
    for (const t of tables) {
      const rows = r[t.def.node]!.rows;
      const all = rows.reduce((s, x) => (x[t.def.measure] === null || x[t.def.measure] === undefined ? s : s.plus(String(x[t.def.measure]))), new Decimal(0));
      const totals = t.lines.filter((l) => l.isTotal);
      expect(totals.reduce((s, l) => s.plus(l.total), new Decimal(0)).toString()).toBe(all.toString());
      expect(t.lines.filter((l) => !l.isTotal).reduce((s, l) => s.plus(l.total), new Decimal(0)).toString()).toBe(all.toString());
      expect(new Set(t.lines.map((l) => l.key)).size).toBe(t.lines.length);
    }
    const opex = tables[1]!;
    const line = opex.lines.find((l) => !l.isTotal)!;
    const want = r["input:opex"]!.rows.filter((x) => x.Version === line.labels[0] && x.FY === line.labels[1]).reduce((s, x) => s.plus(String(x.Amount)), new Decimal(0));
    expect(line?.total).toBe(want.toString());
    expect(opex.lines.find((l) => l.isTotal)!.labels).toEqual([opex.lines[0]!.labels[0], "Total"]);
    expect(tables[0]!.lines[tables[0]!.lines.length - 1]!.labels).toEqual(["Total"]);
    expect(controlTotals({ "input:opex": r["input:opex"] }).map((t) => t.def.id)).toEqual(["opex"]);
  });
});

describe("source figures", () => {
  it("are kept by line key through setControl, survive save and open, and older files have none (covers INP-CTRL-002)", async () => {
    const key = controlKey("opex", ["Minimal capex", "FY2028"]);
    let s = applyEdit(emptyState("Ridgeway"), { kind: "setControl", key, value: " 34,301 " }, AT);
    s = applyEdit(s, { kind: "setControl", key: controlKey("assets", ["Total"]), value: "300873" }, AT);
    expect(s.controls).toEqual({ [key]: "34,301", [controlKey("assets", ["Total"])]: "300873" });
    const opened = await openAppState(await saveAero(s, "correct horse", "t", 1000), "correct horse", AT);
    expect(opened.state.controls).toEqual(s.controls);
    expect(applyEdit(s, { kind: "setControl", key, value: "" }, AT).controls).toEqual({ [controlKey("assets", ["Total"])]: "300873" });
    const old = await openAppState(await saveAero(emptyState("Old"), "correct horse", "t", 1000), "correct horse", AT);
    expect(old.state.controls).toBeUndefined();
    expect(old.added).toEqual([]);
  });

  it("match at the figure's own decimal places, else differ by the total less the figure (covers INP-CTRL-003)", () => {
    expect(controlStatus("300873.06", "300,873")).toEqual({ kind: "matches" });
    expect(controlStatus("300873.06", "300873.1")).toEqual({ kind: "matches" });
    expect(controlStatus("300873.06", "300873.2")).toEqual({ kind: "differs", by: "-0.1" });
    expect(controlStatus("300873.06", "300873.06")).toEqual({ kind: "matches" });
    expect(controlStatus("300873.5", "300873")).toEqual({ kind: "differs", by: "1" });
    expect(controlStatus("1200", "$1 150")).toEqual({ kind: "differs", by: "50" });
    expect(controlStatus("-1234", "(1,234)")).toEqual({ kind: "matches" });
    expect(controlStatus("5", "five")).toEqual({ kind: "invalid" });
    expect(controlStatus("5", "  ")).toEqual({ kind: "unchecked" });
    expect(parseFigure("-$12.5")).toBe("-12.5");
    expect(parseFigure("1e5")).toBeNull();
  });
});

describe("control totals page", () => {
  it("is an Input data entry that is never a dataset name, and counts lines by status (covers UI-CTRL-001)", () => {
    expect(CONTROL_TOTALS.startsWith("#")).toBe(true);
    const lines = [
      { key: "a", labels: ["x"], total: "10", isTotal: false },
      { key: "b", labels: ["y"], total: "20", isTotal: false },
      { key: "c", labels: ["Total"], total: "30", isTotal: true },
    ];
    expect(controlSummary(lines, { a: "10", b: "21" })).toEqual({ matches: 1, differs: 1, unchecked: 1 });
  });
});
