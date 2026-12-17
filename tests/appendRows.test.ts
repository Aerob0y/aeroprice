/** Adding an uploaded file's rows to an input already in the model (spec UI-DATA-002). */
import { describe, expect, it } from "vitest";
import { appendEdits, appendTargets } from "../src/app/appendRows.js";
import type { Source } from "../src/state/app.js";

const src = (raw: string[][]): Source => ({ fileName: "x.csv", raw, marking: { dataset: "x", columns: [], hierarchies: [] } as unknown as Source["marking"] });

describe("add rows to an existing input", () => {
  const sources = {
    parameters: src([["Version", "Date", "Parameter", "Value", "Unit"], ["Base", "", "WACC", "0.07", "rate"]]),
    wacc_rows: src([[" value", "Parameter", "Version", "DATE"], ["0.0829", "WACC", "Base", "2028-07-01"], ["", "", "", ""]]),
    traffic: src([["Version", "Date", "Passengers"]]),
  };

  it("offers only datasets holding every column, and moves each cell by column name as one step (covers UI-DATA-002)", () => {
    expect(appendTargets(sources, "wacc_rows")).toEqual(["parameters"]);
    expect(appendTargets(sources, "traffic")).toEqual([]);
    expect(appendEdits(sources, "wacc_rows", "parameters")).toEqual([
      { kind: "addRows", dataset: "parameters", rows: [["Base", "2028-07-01", "WACC", "0.0829", ""]] },
      { kind: "removeSource", dataset: "wacc_rows" },
    ]);
    expect(() => appendEdits(sources, "parameters", "wacc_rows")).toThrow(/columns/);
  });
});
