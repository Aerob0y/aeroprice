/** A chart's data as Excel, and the Key charts pack as one workbook (#164). */
import { readFileSync } from "node:fs";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { ChartData } from "../src/contracts/chart.js";
import { chartOption, withDownload } from "../src/app/components/Chart.js";
import { CHART_SHEET_ROWS, chartExcelFileName, chartSheet, chartWorkbookPlan, tableSheet, writeChartWorkbook } from "../src/graphing/chartExcel.js";
import { packTable } from "../src/graphing/pack.js";

const data: ChartData = {
  categories: ["FY2027", "FY2028", "FY2029"],
  series: [
    { name: "Terminal", values: ["1234.5678", null, "-12"] },
    { name: "Airfield", values: ["0.000001", "99", "100.25"] },
  ],
  seriesColumn: "Group",
  unit: "$000",
};
const opts = { title: "Capex by group", subtitle: "$m · Base", source: "Source: Southlake Regional" };

describe("a chart's data as Excel", () => {
  it("lays the numbers out under the title, subtitle and source, categories as rows and series as columns (covers GRA-XLSX-005)", async () => {
    const sheet = chartSheet(data, opts);
    expect(sheet.header).toEqual(["Financial year", "Terminal ($000)", "Airfield ($000)"]);
    expect(sheet.rows).toEqual([["FY2027", 1234.5678, 0.000001], ["FY2028", null, 99], ["FY2029", -12, 100.25]]);
    expect(chartSheet({ ...data, categories: ["PSE4 (FY2027–FY2031)", "PSE5 (FY2032–FY2036)", "x"].slice(0, 2), series: [] }, opts).header[0]).toBe("Pricing period");
    expect(chartSheet({ ...data, categories: ["Airline A"], series: [], unit: null }, opts).header).toEqual(["Category"]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await writeChartWorkbook(chartWorkbookPlan([sheet]))).buffer as ArrayBuffer);
    const ws = wb.worksheets[0]!;
    expect(ws.getCell(CHART_SHEET_ROWS.title, 1).value).toBe("Capex by group");
    expect(ws.getCell(CHART_SHEET_ROWS.subtitle, 1).value).toBe("$m · Base");
    expect(ws.getCell(CHART_SHEET_ROWS.source, 1).value).toBe("Source: Southlake Regional");
    expect([1, 2, 3].map((c) => ws.getCell(CHART_SHEET_ROWS.header, c).value)).toEqual(sheet.header);
    expect(ws.getCell(CHART_SHEET_ROWS.firstData, 2).value).toBe(1234.5678);
    expect(typeof ws.getCell(CHART_SHEET_ROWS.firstData + 2, 3).value).toBe("number");
    expect(ws.getCell(CHART_SHEET_ROWS.firstData + 1, 2).value).toBeNull();
  });

  it("gives one chart a sheet of its own, and a pack a contents sheet and a numbered sheet per chart in order (covers GRA-XLSX-006)", async () => {
    const one = chartWorkbookPlan([chartSheet(data, opts)]);
    expect(one.contents).toBeNull();
    expect(one.sheets.map((s) => s.name)).toEqual(["Capex by group"]);
    const titles = ["Average price per passenger", "Capex by group: a very long title that runs past the limit", "Capex by group"];
    const pack = chartWorkbookPlan(titles.map((title) => chartSheet(data, { ...opts, title })), { name: "Southlake: Key charts", exportedAt: "2026-12-14 09:00" });
    expect(pack.sheets.map((s) => s.name)).toEqual(["1 Average price per passenger", "2 Capex by group a very long ti", "3 Capex by group"]);
    expect(pack.sheets.every((s) => s.name.length <= 31)).toBe(true);
    expect(pack.contents!.sheets.map((s) => s.title)).toEqual(titles);
    expect(pack.contents!.lines[0]).toEqual(["Pack", "Southlake: Key charts"]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await writeChartWorkbook(pack)).buffer as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Contents", ...pack.sheets.map((s) => s.name)]);
    expect(wb.worksheets[2]!.getCell(1, 1).value).toBe(titles[1]);
    expect(chartExcelFileName("Southlake: Key charts data")).toBe("Southlake Key charts data.xlsx");
    const keys = readFileSync("src/app/components/KeyCharts.tsx", "utf8");
    expect(keys).toContain("chartWorkbookPlan(sheets, { name: `${name}: Key charts`");
    expect(keys).toContain("Left out of the workbook (no chart or table to take)");
  });

  it("gives a kept table a sheet of its own, plain numbers as numbers (covers GRA-XLSX-008)", async () => {
    const table = packTable(["Project", "Opens", "Cost", "Share"], [["Terminal", "FY2028", "1,250.5", "62%"], ["Apron", "FY2027", "-8", ""]]);
    const sheet = tableSheet(table, { title: "Project register", subtitle: "", source: "Source: aeroprice" });
    expect(sheet.header).toEqual(["Project", "Opens", "Cost", "Share"]);
    expect(sheet.rows).toEqual([["Terminal", "FY2028", 1250.5, "62%"], ["Apron", "FY2027", -8, null]]);
    const plan = chartWorkbookPlan([chartSheet(data, opts), sheet], { name: "Southlake: Key charts", exportedAt: "2026-12-17 09:00" });
    expect(plan.sheets.map((s) => s.name)).toEqual(["1 Capex by group", "2 Project register"]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await writeChartWorkbook(plan)).buffer as ArrayBuffer);
    const ws = wb.getWorksheet("2 Project register")!;
    expect(ws.getCell(1, 1).value).toBe("Project register");
    expect(ws.getCell(CHART_SHEET_ROWS.header, 3).value).toBe("Cost");
    expect(ws.getCell(CHART_SHEET_ROWS.firstData, 3).value).toBe(1250.5);
    expect(ws.getCell(CHART_SHEET_ROWS.firstData, 4).value).toBe("62%");
    const keys = readFileSync("src/app/components/KeyCharts.tsx", "utf8");
    expect(keys).toContain("tableSheet(whole,");
  });

  it("offers Download data (Excel) beside Download image on every chart (covers GRA-XLSX-007)", () => {
    const base = chartOption(data, "bar", "Capex", undefined, false);
    let excel = 0;
    const tools = withDownload(base, () => {}, () => excel++).toolbox.feature as unknown as Record<string, { title: string; onclick: () => void }>;
    expect(Object.keys(tools)).toEqual(["myDownload", "myExcel"]);
    expect(tools.myExcel!.title).toBe("Download data (Excel)");
    tools.myExcel!.onclick();
    expect(excel).toBe(1);
    const chart = readFileSync("src/app/components/Chart.tsx", "utf8");
    expect(chart).toContain("withDownload(withLock(kept, !!lock.current, () => toggleLock.current()), () => openDownload.current(), () => saveExcel.current(), () => saveCsv.current(), () => copyPicture.current())");
    // The first chart of a page with its own download menu gets the toolbar too.
    expect(chart).toContain("const shownOption = phone ? kept :");
    expect(readFileSync("src/app/components/ChartPage.tsx", "utf8")).not.toContain("<summary>Download</summary>");
    expect(readFileSync("src/app/components/Explorer.tsx", "utf8")).toContain(">Data (Excel)</button>");
    expect(readFileSync("src/app/components/KeyCharts.tsx", "utf8")).toContain('label: "Data (Excel)", pick: () => void downloadPackData()');
  });

  it("offers Download data (CSV) beside Download image and data (Excel) on every chart (covers GRA-CSV-001)", () => {
    const base = chartOption(data, "bar", "Capex", undefined, false);
    let csv = 0;
    const tools = withDownload(base, () => {}, () => {}, () => csv++).toolbox.feature as unknown as Record<string, { title: string; onclick: () => void }>;
    expect(Object.keys(tools)).toEqual(["myDownload", "myExcel", "myCsv"]);
    expect(tools.myCsv!.title).toBe("Download data (CSV)");
    tools.myCsv!.onclick();
    expect(csv).toBe(1);
    expect(readFileSync("src/app/components/Chart.tsx", "utf8")).toContain("toCsv(data, categoryHeader(data))");
  });
});
