/**
 * The landing page and the Data menu (UI-003, UI-004, UI-LAND-001). The app opens on a landing page with three parts:
 * your own model, the example airports, and templates to start your own. The Data menu on the top bar holds the same
 * choices once a model is open. Pure, so the menu and the first page can be tested without a browser.
 */
import { canReload, recentLabel, type RecentFiles } from "./recentFile.js";
import { BUNDLED_AIRPORTS, type BundledAirport } from "./southlake.js";
import type { Audience } from "../storage/share.js";

export type FileAction =
  | { kind: "new" }
  | { kind: "open" }
  | { kind: "save" }
  | { kind: "demo"; id: BundledAirport }
  | { kind: "templates" }
  | { kind: "excel" }
  | { kind: "share"; audience: Audience }
  | { kind: "openShare" }
  | { kind: "go"; tab: "data" | "versions" | "settings" | "audit" };

export interface FileMenuItem {
  label: string;
  action: FileAction;
  /** Items in the same group sit together; a rule separates groups. */
  group: "file" | "share" | "demo" | "help" | "go";
  disabled?: boolean;
}

/**
 * The Data menu on the top bar (UI-004), in the order shown: the file choices (with the Excel export, UI-XLSX-001), the share files (UI-SHARE-001), the
 * demonstration models, templates, then the Input data, Pricings and versions, Settings and Audit pages. Save, making a share file and the
 * pages need a model; opening a share file does not.
 */
export function dataMenuItems(modelLoaded: boolean, readOnly = false): FileMenuItem[] {
  // A reviewer file is read-only (UI-SHARE-004): it can't be saved, shared on, or shown as data, settings or audit.
  const editable = modelLoaded && !readOnly;
  return [
    { label: "New empty model", action: { kind: "new" }, group: "file" },
    { label: "Open saved model (.aero)…", action: { kind: "open" }, group: "file" },
    { label: "Save as .aero…", action: { kind: "save" }, group: "file", disabled: !editable },
    { label: "Export results to Excel…", action: { kind: "excel" }, group: "file", disabled: !modelLoaded },
    { label: "Share with an airline…", action: { kind: "share", audience: "airline" }, group: "share", disabled: !editable },
    { label: "Published prices file…", action: { kind: "share", audience: "published" }, group: "share", disabled: !editable },
    { label: "Reviewer file (read-only)…", action: { kind: "share", audience: "reviewer" }, group: "share", disabled: !editable },
    { label: "Open a share file…", action: { kind: "openShare" }, group: "share" },
    ...BUNDLED_AIRPORTS.map((a): FileMenuItem => ({ label: `Demo: ${a.name.replace(/ \(.*\)$/, "")}`, action: { kind: "demo", id: a.id }, group: "demo" })),
    { label: "Download templates…", action: { kind: "templates" }, group: "help" },
    { label: "Input data", action: { kind: "go", tab: "data" }, group: "go", disabled: !editable },
    // Pricings and the input versions they use (UI-PRICING-003); a reviewer may look at it too.
    { label: "Pricings and versions", action: { kind: "go", tab: "versions" }, group: "go", disabled: !modelLoaded },
    { label: "Settings", action: { kind: "go", tab: "settings" }, group: "go", disabled: !editable },
    { label: "Audit", action: { kind: "go", tab: "audit" }, group: "go", disabled: !editable },
  ];
}

/** Whether the top bar shows the Data menu (UI-004): not while the landing page or About shows, as they offer the same choices. */
export function showsDataMenu(onLanding: boolean): boolean {
  return !onLanding;
}

/**
 * The example airports the landing page shows as picture cards (UI-LAND-001): the two demonstration airports, each
 * with a two-word kind and three headline figures instead of a description. Southlake Regional, the small test
 * airport, is a small tile under them.
 */
export interface LandingExample {
  id: BundledAirport;
  name: string;
  kind: string;
  stats: { value: string; label: string }[];
}

export const LANDING_EXAMPLES: LandingExample[] = [
  {
    id: "ridgeway",
    name: "Ridgeway Alpine",
    kind: "Tourist airport",
    stats: [{ value: "2m", label: "passengers" }, { value: "400", label: "assets" }, { value: "7", label: "versions" }],
  },
  {
    id: "portcalder",
    name: "Port Calder International",
    kind: "Large hub",
    stats: [{ value: "20m", label: "passengers" }, { value: "450", label: "assets" }, { value: "7", label: "versions" }],
  },
];

/** The About page (UI-ABOUT-001): four steps and three principles, one short line each. */
export const ABOUT_STEPS: { title: string; note: string }[] = [
  { title: "Assets and traffic", note: "Asset register, capital plan, forecasts" },
  { title: "Revenue requirement", note: "Return, depreciation, opex, tax" },
  { title: "Prices", note: "A price path for each charge" },
  { title: "Options", note: "Versions side by side" },
];
export const ABOUT_PRINCIPLES: { title: string; note: string }[] = [
  { title: "Private", note: "Runs in your browser. Nothing is uploaded." },
  { title: "Repeatable", note: "The same file always gives the same numbers." },
  { title: "Comparable", note: "Switch any pricing choice and compare." },
];

/** Every bundled airport the landing page offers: the two example cards. Southlake Regional is in the Data menu only. */
export const LANDING_DEMOS = LANDING_EXAMPLES.map((e) => ({ id: e.id, label: BUNDLED_AIRPORTS.find((a) => a.id === e.id)!.name }));

/**
 * The tab a model opens on (UI-OPEN-001): a saved model or an example opens on Overview, its summary; an empty model
 * opens on Data, since there is nothing to summarise until files are added.
 */
export function openingTab(kind: "open" | "demo" | "new"): "flow" | "data" {
  // Overview is parked for now (UI-NAV-001), so a model opens on How it works.
  return kind === "new" ? "data" : "flow";
}

/**
 * Whether the app opens on the landing page with no model loaded. A link or reload that names another tab
 * (GRA-OPT-003) opens Southlake Regional on that tab instead, as before, so the link still shows what it showed.
 */
export function opensOnLanding(addressTab: string | null | undefined): boolean {
  return !addressTab || addressTab === "start" || addressTab === "about";
}

/**
 * What the landing page's "Your model" card offers (UI-LAST-001): the last saved model opened in this browser, if
 * there is one, else a button to open a saved model. `reload` says whether the browser kept a handle, so the file needs no picking.
 */
export type LandingOffer = { kind: "last"; label: string; reload: boolean } | { kind: "open" };

export function landingOffer(lastModel: RecentFiles | undefined): LandingOffer {
  const label = recentLabel(lastModel);
  return label ? { kind: "last", label, reload: canReload(lastModel) } : { kind: "open" };
}

/**
 * The status bar's words (UI-HEAD-001): calculating, or up to date with the last run's time, in ms under a second
 * and in seconds (one decimal) above; empty before the first run.
 */
export function statusLine(busy: boolean, ms: number | undefined): string {
  if (busy) return "Calculating…";
  if (ms === undefined) return "";
  return `Up to date · ${ms < 1000 ? `${ms.toFixed(0)} ms` : `${(ms / 1000).toFixed(1)} s`}`;
}
