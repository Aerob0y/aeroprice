/**
 * Build templates/southlake-templates.xlsx from the Southlake Regional CSV files,
 * one sheet per dataset, typed by data/southlake/marking.json; then one sheet with an example row for every other
 * input file the app reads (DATA-003): the first row of the fictional Ridgeway demo's file, else src/inputs/catalogue.ts.
 * Run: npm run templates
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";
import { parseCsv } from "../src/inputs/csv.ts";
import { EXAMPLES, INPUT_FILES } from "../src/inputs/catalogue.ts";

const dir = new URL("../data/southlake/", import.meta.url);
const marking = JSON.parse(readFileSync(new URL("marking.json", dir), "utf8"));
const ridgewayDir = new URL("../data/ridgeway/", import.meta.url);
const ridgeway = JSON.parse(readFileSync(new URL("marking.json", ridgewayDir), "utf8"));
const purpose = Object.fromEntries(INPUT_FILES.map((f) => [f.name, `${f.required ? "" : "Optional. "}${f.purpose}`]));
const out = new URL("../templates/southlake-templates.xlsx", import.meta.url);

const wb = new ExcelJS.Workbook();
wb.creator = "aeroprice";
wb.created = wb.modified = new Date(Date.UTC(2026, 0, 1));

const readme = wb.addWorksheet("Read me");
readme.columns = [{ width: 22 }, { width: 60 }, { width: 90 }];
readme.addRow(["Southlake Regional", "A fictional airport. Each sheet is a template: replace the rows with your own, keep or rename the columns, then mark them on upload."]);
readme.addRow([]);
readme.addRow(["Sheet", "What it is for", "Columns (role, type, unit)"]).font = { bold: true };

/** Every sheet: Southlake's files whole, then an example row for each other input file. */
const sheets = Object.entries(marking).map(([name, m]) => ({ name, columns: m.columns, rows: parseCsv(readFileSync(new URL(m.file, dir), "utf8")) }));
for (const f of INPUT_FILES) {
  if (marking[f.name]) continue;
  const r = ridgeway[f.name];
  if (r) {
    const [header, first] = parseCsv(readFileSync(new URL(r.file, ridgewayDir), "utf8"));
    sheets.push({ name: f.name, columns: r.columns, rows: [header, first] });
  } else if (EXAMPLES[f.name]) {
    const e = EXAMPLES[f.name];
    sheets.push({ name: f.name, columns: e.columns, rows: [e.columns.map((c) => c.name), [...e.row]] });
  } else throw new Error(`No template for ${f.name}`);
}

for (const { name, columns, rows } of sheets) {
  const m = { columns };
  const [header, ...body] = rows;
  const types = header.map((h) => m.columns.find((c) => c.name === h));
  readme.addRow([name, purpose[name] ?? "", types.map((c) => `${c.name} (${c.role}, ${c.type}${c.unit ? `, ${c.unit}` : ""})`).join("; ")]);
  const ws = wb.addWorksheet(name);
  ws.addRow(header).font = { bold: true };
  for (const r of body) {
    ws.addRow(r.map((v, i) => {
      if (v === "") return null;
      const t = types[i]?.type;
      if (t === "integer" || t === "decimal") return Number(v);
      if (t === "date") {
        const [y, mo, d] = v.split("-").map(Number);
        return new Date(Date.UTC(y, mo - 1, d));
      }
      return v;
    }));
  }
  header.forEach((h, i) => {
    const col = ws.getColumn(i + 1);
    col.width = Math.max(12, h.length + 2);
    if (types[i]?.type === "date") col.numFmt = "yyyy-mm-dd";
  });
  ws.views = [{ state: "frozen", ySplit: 1 }];
}
await wb.xlsx.writeFile(fileURLToPath(out));
console.log(`Wrote ${fileURLToPath(out)}`);
