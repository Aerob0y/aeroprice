/** Every input file has a template sheet with an example row (DATA-003). */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { Table } from "../src/contracts/table.js";
import { modelNodes } from "../src/calc/registry.js";
import { EXAMPLES, INPUT_FILES } from "../src/inputs/catalogue.js";
import { airportState } from "./airports.js";

const names = new Set(INPUT_FILES.map((f) => f.name));

describe("a template for every input file (covers DATA-003)", () => {
  it("lists every file the bundled airports carry and every dataset the calculation reads", () => {
    const datasets: Record<string, Table> = { ...airportState("ridgeway").datasets };
    for (const [name, e] of Object.entries(EXAMPLES)) {
      datasets[name] = { name, columns: e.columns.map((c) => ({ ...c })), rows: [Object.fromEntries(e.columns.map((c, i) => [c.name, e.row[i] === "" ? null : e.row[i]]))] } as Table;
    }
    const read = new Set<string>();
    for (const n of modelNodes(datasets)) {
      n.reads.datasets.forEach((d) => read.add(d));
      if (n.id.startsWith("input:")) read.add(n.id.slice("input:".length));
    }
    for (const airport of ["southlake", "ridgeway", "portcalder"]) {
      const m = JSON.parse(readFileSync(new URL(`../data/${airport}/marking.json`, import.meta.url), "utf8")) as Record<string, unknown>;
      Object.keys(m).forEach((d) => read.add(d));
    }
    expect([...read].filter((d) => !names.has(d)).sort()).toEqual([]);
    expect(INPUT_FILES.every((f) => f.purpose.length > 10 && f.purpose.length < 120)).toBe(true);
  });

  it("gives each file a sheet with its columns and at least one example row, and says what it is for", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(fileURLToPath(new URL("../templates/southlake-templates.xlsx", import.meta.url)));
    for (const f of INPUT_FILES) {
      const ws = wb.getWorksheet(f.name);
      expect(ws, f.name).toBeDefined();
      expect(ws!.actualRowCount, f.name).toBeGreaterThanOrEqual(2);
    }
    const readme: string[] = [];
    wb.getWorksheet("Read me")!.eachRow((r) => readme.push(String(r.getCell(1).value ?? "") + "|" + String(r.getCell(2).value ?? "")));
    for (const f of INPUT_FILES) expect(readme.some((l) => l.startsWith(`${f.name}|`) && l.includes(f.purpose)), f.name).toBe(true);
  });
});
