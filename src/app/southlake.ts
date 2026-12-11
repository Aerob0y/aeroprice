/**
 * The bundled airports, so the app opens with no upload: Southlake Regional (the small dummy airport the tests are
 * built on) and two demonstration airports (Ridgeway Alpine, Port Calder International). All are fictional.
 */
import { DatasetMarking } from "../contracts/marking.js";
import { parseCsv } from "../inputs/csv.js";
import { emptyState, type AppState } from "../state/app.js";

const csv = import.meta.glob("../../data/*/*.csv", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const json = import.meta.glob("../../data/*/{marking,settings}.json", { import: "default", eager: true }) as Record<string, unknown>;
export const southlakeCsvUrls = import.meta.glob("../../data/southlake/*.csv", { query: "?url", import: "default", eager: true }) as Record<string, string>;
export { default as templateXlsxUrl } from "../../templates/southlake-templates.xlsx?url";

/** The airports the landing page and File menu offer, in the order shown. */
export const BUNDLED_AIRPORTS = [
  { id: "southlake", name: "Southlake Regional (dummy data)", button: "Open Southlake Regional (dummy airport)" },
  { id: "ridgeway", name: "Ridgeway Alpine (demonstration)", button: "Open Ridgeway Alpine (tourist airport demo)" },
  { id: "portcalder", name: "Port Calder International (demonstration)", button: "Open Port Calder International (large airport demo)" },
] as const;
export type BundledAirport = (typeof BUNDLED_AIRPORTS)[number]["id"];

/** A bundled airport's data, settings and column marking as a fresh app state. */
export function bundledAppState(id: BundledAirport): AppState {
  const airport = BUNDLED_AIRPORTS.find((a) => a.id === id)!;
  const base = `../../data/${id}/`;
  const marking = json[`${base}marking.json`] as Record<string, { file: string }> | undefined;
  const settings = json[`${base}settings.json`] as AppState["settings"] | undefined;
  if (!marking || !settings) throw new Error(`Missing marking or settings for ${id}`);
  const state = emptyState(airport.name);
  state.settings = { ...settings };
  for (const [dataset, m] of Object.entries(marking)) {
    const text = csv[`${base}${m.file}`];
    if (text === undefined) throw new Error(`Missing ${id}/${m.file}`);
    state.sources[dataset] = { fileName: m.file, raw: parseCsv(text), marking: DatasetMarking.parse({ ...m, dataset }) };
  }
  return state;
}

export function southlakeAppState(): AppState {
  return bundledAppState("southlake");
}
