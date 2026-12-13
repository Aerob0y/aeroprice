/** Excel export of every result (GRA-XLSX-001 to 004, UI-XLSX-001). */
import ExcelJS from "exceljs";
import { beforeAll, describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import type { Table } from "../src/contracts/table.js";
import { Engine } from "../src/engine/engine.js";
import { excelFileName, excelValue, ROWS_PER_SHEET, sheetName, workbookPlan, writeWorkbook, type ExcelOptions } from "../src/graphing/excel.js";
import { nodeTitle } from "../src/app/names.js";
import { southlakeState } from "./southlake.js";

const OPTS: ExcelOptions = { model: "Southlake Regional", engineVersion: "0.3.0", versions: ["Base", "Board"], exactText: false, exportedAt: "2026-12-13 09:00", title: nodeTitle };

let results: Record<string, Table>;
beforeAll(() => {
  const state = southlakeState();
  const engine = new Engine(modelNodes(state.datasets));
  expect(engine.run(state).errors).toEqual({});
  results = Object.fromEntries(engine.order.filter((n) => engine.has(n)).map((n) => [n, engine.result(n)]));
});

describe("Excel workbook layout (covers GRA-XLSX-001)", () => {
  it("opens on a contents sheet that lists every sheet after it, results before input datasets", async () => {
    const plan = workbookPlan(results, OPTS);
    expect(plan.contents.lines.map((l) => l[0])).toEqual(["Model", "Engine", "Versions", "Exported", "Numbers"]);
    expect(plan.contents.lines[2]![1]).toBe("Base, Board");
    expect(plan.contents.sheets.map((s) => s.sheet)).toEqual(plan.sheets.map((s) => s.name));
    const firstInput = plan.sheets.findIndex((s) => s.node.startsWith("input:"));
    expect(firstInput).toBeGreaterThan(0);
    expect(plan.sheets.slice(firstInput).every((s) => s.node.startsWith("input:"))).toBe(true);
    expect(new Set(plan.sheets.map((s) => s.node))).toEqual(new Set(Object.keys(results)));

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await writeWorkbook(plan)).buffer as ArrayBuffer);
    expect(wb.worksheets[0]!.name).toBe("Contents");
    expect(wb.worksheets.slice(1).map((w) => w.name)).toEqual(plan.sheets.map((s) => s.name));
    const link = wb.worksheets[0]!.getRow(9).getCell(1).value as { hyperlink: string };
    expect(link.hyperlink).toBe(`#'${plan.sheets[0]!.name}'!A1`);
    expect(excelFileName("Southlake: Regional?")).toBe("Southlake Regional results.xlsx");
  });
});

describe("Excel result sheets (covers GRA-XLSX-002, UI-XLSX-001)", () => {
  it("keeps only the chosen versions where a table has a Version column, and every row where it has none", () => {
    const plan = workbookPlan(results, OPTS);
    const prices = plan.sheets.find((s) => s.node === "prices")!;
    const v = prices.header.indexOf("Version");
    expect(new Set(prices.rows.map((r) => r[v]))).toEqual(new Set(["Base", "Board"]));
    expect(prices.rows.length).toBe(results.prices!.rows.filter((r) => r.Version === "Base" || r.Version === "Board").length);
    const noVersion = Object.entries(results).find(([, t]) => !t.columns.some((c) => c.name === "Version") && t.rows.length)!;
    expect(plan.sheets.find((s) => s.node === noVersion[0])!.rows.length).toBe(noVersion[1].rows.length);
    expect(workbookPlan(results, { ...OPTS, versions: [] }).sheets.find((s) => s.node === "prices")!.rows.length).toBe(results.prices!.rows.length);
  });

  it("puts units in the header and runs a long table on over more sheets", () => {
    const t: Table = { name: "big", columns: [{ name: "Amount", role: "fact", type: "decimal", unit: "NZD" }], rows: Array.from({ length: ROWS_PER_SHEET + 5 }, () => ({ Amount: "1" })) };
    const plan = workbookPlan({ big: t }, OPTS);
    expect(plan.sheets.map((s) => [s.name, s.rows.length, s.header])).toEqual([
      ["Big 1", ROWS_PER_SHEET, ["Amount (NZD)"]],
      ["Big 2", 5, ["Amount (NZD)"]],
    ]);
  });
});

describe("Excel numbers (covers GRA-XLSX-003)", () => {
  it("writes decimals as numbers, or as exact text when asked, and reads back the same in Excel", async () => {
    expect(excelValue("12.345678901234567890123", "decimal", false)).toBe(12.345678901234567);
    expect(excelValue("12.345678901234567890123", "decimal", true)).toBe("12.345678901234567890123");
    expect(excelValue("42", "integer", true)).toBe(42);
    expect(excelValue("FY2026", "date", false)).toBe("FY2026");
    expect(excelValue(null, "decimal", false)).toBeNull();
    expect(excelValue("", "string", false)).toBeNull();

    const plan = workbookPlan({ prices: results.prices! }, OPTS);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await writeWorkbook(plan)).buffer as ArrayBuffer);
    const ws = wb.worksheets[1]!;
    const table = results.prices!;
    const col = table.columns.findIndex((c) => c.type === "decimal");
    const kept = table.rows.filter((r) => r.Version === "Base" || r.Version === "Board");
    for (let i = 0; i < 20; i++) {
      const want = kept[i]![table.columns[col]!.name];
      const got = ws.getRow(i + 2).getCell(col + 1).value;
      if (want === null || want === "") expect(got).toBeNull();
      else expect(got).toBe(Number(want));
    }
    expect(ws.getRow(1).getCell(1).font?.bold).toBe(true);
  });
});

describe("Excel sheet names (covers GRA-XLSX-004)", () => {
  it("strips characters Excel refuses, keeps to 31 characters and makes names unique", () => {
    const taken = new Set<string>(["contents"]);
    expect(sheetName("Assets allocated: by [pool]/class?", taken)).toBe("Assets allocated by pool class");
    expect(sheetName("A very long result name that runs on and on", taken)).toBe("A very long result name that ru");
    expect(sheetName("A very long result name that runs on and on", taken)).toBe("A very long result name tha (2)");
    expect(sheetName("Contents", taken)).toBe("Contents table");
    expect(sheetName("history", taken)).toBe("history table");
    expect(sheetName("assets allocated by pool class", taken)).toBe("assets allocated by pool cl (2)");
  });
});
