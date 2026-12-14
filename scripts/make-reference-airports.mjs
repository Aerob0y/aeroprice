/**
 * Writes docs/reference/comcom/reference-airports.csv: a small extract of the Commerce Commission's airport information
 * disclosure database (docs/reference/comcom/) for Auckland, Wellington and Christchurch, every actual disclosure
 * year it holds. These are public regulatory figures, shown on the Other airports page for comparison only: never
 * defaults, test data or golden results (see docs/reference/comcom/README.md).
 *
 * One row per airport, disclosure year, measure and part:
 *   Passengers (Domestic, International)                       schedule 17a
 *   Revenue from charges (Airfield, Terminal)                  schedule 17a
 *   Landings (International, Domestic 30t and over, Domestic 3t to 30t)  schedule 16a
 *   Regulatory income, Opex, Depreciation, Asset base (Airfield, Aircraft and freight, Terminal)  schedule 7
 *   Opex by cost type (Corporate overheads, Asset management and airport operations, Asset maintenance)  schedule 6a
 * Run: node scripts/make-reference-airports.mjs
 */
import { writeFileSync } from "node:fs";
import ExcelJS from "exceljs";

const DIR = new URL("../docs/reference/comcom/", import.meta.url);
const SOURCE = "Regulated-airports-information-disclosure-database-to-December-2025.xlsx";
const OUT = "reference-airports.csv";

const AIRPORTS = { "Auckland Airport": "AKL", "Wellington Airport": "WLG", "Christchurch Airport": "CHC" };
const ACTIVITY = {
  "Airfield Activities": "Airfield",
  "Aircraft and Freight Activities": "Aircraft and freight",
  "Specified Passenger Terminal Activities": "Terminal",
};
const S7 = {
  "Total regulatory income": ["Regulatory income", "$000"],
  "Total operational expenditure": ["Opex", "$000"],
  "Regulatory depreciation": ["Depreciation", "$000"],
  "RAB value": ["Asset base", "$000"],
};
const COST_TYPES = ["Corporate overheads", "Asset management and airport operations", "Asset maintenance"];
const LANDINGS = {
  "International air passenger service landings": "International",
  "Domestic air passenger service landings - 30 MCTOW or more": "Domestic 30t and over",
  "Domestic air passenger service landings - 3 to 30 MCTOW": "Domestic 3t to 30t",
};

/** Which measure and part a database row adds to, or null. */
function classify(schedule, category, sub, description) {
  if (schedule.startsWith("17a")) {
    if (category === "Passenger numbers") return ["Passengers", /international/i.test(description) ? "International" : "Domestic", "passengers"];
    if (category === "Revenue from charges") return ["Revenue from charges", /terminal/i.test(description) ? "Terminal" : "Airfield", "$000"];
    return null;
  }
  if (schedule.startsWith("16a")) {
    const part = LANDINGS[category];
    return part && sub === "Number of landings" && description === "Total" ? ["Landings", part, "landings"] : null;
  }
  if (schedule.startsWith("7:")) {
    const part = ACTIVITY[category];
    const m = S7[description];
    return part && m ? [m[0], part, m[1]] : null;
  }
  if (schedule.startsWith("6a")) {
    return category === "Operational expenditure" && sub === "Actual for Current Disclosure Year" && COST_TYPES.includes(description)
      ? ["Opex by cost type", description, "$000"]
      : null;
  }
  return null;
}

const text = (v) => (v === null || v === undefined ? "" : typeof v === "object" && "richText" in v ? v.richText.map((t) => t.text).join("") : String(v)).trim();
/** The streaming reader gives dates as Excel serial day numbers. */
const isoDate = (v) => (v instanceof Date ? v : new Date(Math.round((Number(v) - 25569) * 86400000))).toISOString().slice(0, 10);

const totals = new Map();
const reader = new ExcelJS.stream.xlsx.WorkbookReader(new URL(SOURCE, DIR).pathname, { sharedStrings: "cache", worksheets: "emit" });
for await (const sheet of reader) {
  // Only the Database sheet has rows naming an airport (the streaming reader does not know sheet names yet).
  for await (const row of sheet) {
    const v = row.values; // 1-based: Airport, Disclosure year, Actual or forecast, Schedule reference, Schedule, Section, Category, Sub-category, Description, Period beginning, Period ending, Units, Value
    const code = AIRPORTS[text(v[1])];
    if (!code || text(v[3]) !== "Actual") continue;
    const hit = classify(text(v[6]), text(v[7]), text(v[8]), text(v[9]));
    if (!hit) continue;
    const value = typeof v[13] === "number" ? v[13] : Number(text(v[13]));
    if (!Number.isFinite(value)) continue;
    const [measure, part, unit] = hit;
    const key = [code, text(v[2]), measure, part].join("|");
    const prev = totals.get(key);
    totals.set(key, { code, year: Number(text(v[2])), end: isoDate(v[11]), measure, part, unit, value: (prev?.value ?? 0) + value });
  }
}

const ORDER = ["Passengers", "Landings", "Revenue from charges", "Regulatory income", "Opex", "Opex by cost type", "Depreciation", "Asset base"];
const rows = [...totals.values()].sort((a, b) =>
  a.code.localeCompare(b.code) || a.year - b.year || ORDER.indexOf(a.measure) - ORDER.indexOf(b.measure) || a.part.localeCompare(b.part));
const round = (r) => (r.unit === "$000" ? (Math.round(r.value * 1000) / 1000).toString() : Math.round(r.value).toString());
const csv = [
  "Airport,FY,Period end,Measure,Part,Value,Unit",
  ...rows.map((r) => [r.code, `FY${r.year}`, r.end, r.measure, r.part, round(r), r.unit].join(",")),
].join("\n") + "\n";
writeFileSync(new URL(OUT, DIR), csv);
console.log(`Wrote ${rows.length} rows to docs/reference/comcom/${OUT}`);
