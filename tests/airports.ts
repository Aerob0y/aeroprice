/** Load a bundled airport (Southlake Regional or a demonstration airport) from data/<id> through the Inputs module. */
import { readFileSync } from "node:fs";
import type { ModelState } from "../src/contracts/state.js";
import type { Table } from "../src/contracts/table.js";
import { loadCsv } from "../src/inputs/load.js";

const dir = (id: string) => new URL(`../data/${id}/`, import.meta.url);

export function airportMarking(id: string): Record<string, { file: string; dataset: string }> {
  return JSON.parse(readFileSync(new URL("marking.json", dir(id)), "utf8"));
}

export function airportDatasets(id: string): Record<string, Table> {
  const out: Record<string, Table> = {};
  for (const [name, marking] of Object.entries(airportMarking(id))) {
    const { table, issues } = loadCsv(readFileSync(new URL(marking.file, dir(id)), "utf8"), marking);
    const errors = issues.filter((i) => i.level === "error");
    if (!table || errors.length) throw new Error(`${id} ${name}: ${errors.map((e) => `row ${e.row} ${e.message}`).join("; ")}`);
    out[name] = table;
  }
  return out;
}

export function airportState(id: string): ModelState {
  return { datasets: airportDatasets(id), settings: JSON.parse(readFileSync(new URL("settings.json", dir(id)), "utf8")) };
}
