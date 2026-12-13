/**
 * The landing page and the File menu (UI-003, UI-004, UI-LAND-001). The app opens on a landing page with three parts:
 * your own model, the example airports, and templates to start your own. The File menu on the top bar holds the same
 * choices once a model is open. Pure, so the menu and the first page can be tested without a browser.
 */
import { canReload, recentLabel, type RecentFiles } from "./recentFile.js";
import { BUNDLED_AIRPORTS, type BundledAirport } from "./southlake.js";

export type FileAction =
  | { kind: "new" }
  | { kind: "open" }
  | { kind: "save" }
  | { kind: "demo"; id: BundledAirport }
  | { kind: "templates" };

export interface FileMenuItem {
  label: string;
  action: FileAction;
  /** Items in the same group sit together; a rule separates groups. */
  group: "file" | "demo" | "help";
  disabled?: boolean;
}

/** The File menu, in the order shown. Save needs a model to save. */
export function fileMenuItems(modelLoaded: boolean): FileMenuItem[] {
  return [
    { label: "New empty model", action: { kind: "new" }, group: "file" },
    { label: "Open saved model (.aero)…", action: { kind: "open" }, group: "file" },
    { label: "Save as .aero…", action: { kind: "save" }, group: "file", disabled: !modelLoaded },
    ...BUNDLED_AIRPORTS.map((a): FileMenuItem => ({ label: `Demo: ${a.name.replace(/ \(.*\)$/, "")}`, action: { kind: "demo", id: a.id }, group: "demo" })),
    { label: "Download templates…", action: { kind: "templates" }, group: "help" },
  ];
}

/**
 * The example airports the landing page shows as cards (UI-LAND-001): the two demonstration airports, each with what
 * kind of airport it is and what it shows. Southlake Regional, the small test airport, is a line under them.
 */
export interface LandingExample {
  id: BundledAirport;
  name: string;
  kind: string;
  about: string;
  facts: string[];
}

export const LANDING_EXAMPLES: LandingExample[] = [
  {
    id: "ridgeway",
    name: "Ridgeway Alpine",
    kind: "Tourist airport",
    about: "About 2 million passengers a year, with a peak season, jets, turboprops, scenic flights and many helicopters.",
    facts: ["Passenger charges and landing by weight", "About 400 assets, two capital plans", "Seven versions to compare"],
  },
  {
    id: "portcalder",
    name: "Port Calder International",
    kind: "Large hub",
    about: "About 20 million passengers a year through three terminals, from the A380 to light aircraft and freighters.",
    facts: ["Airfield and terminal charged separately", "About 450 assets, two capital plans", "Seven versions to compare"],
  },
];

/** The small test airport offered under the example cards. */
export const LANDING_TEST_AIRPORT: BundledAirport = "southlake";

/** Every bundled airport the landing page offers: the example cards, then the test airport. */
export const LANDING_DEMOS = [...LANDING_EXAMPLES.map((e) => e.id), LANDING_TEST_AIRPORT].map((id) => ({ id, label: BUNDLED_AIRPORTS.find((a) => a.id === id)!.name }));

/**
 * The tab a model opens on (UI-OPEN-001): a saved model or an example opens on Overview, its summary; an empty model
 * opens on Data, since there is nothing to summarise until files are added.
 */
export function openingTab(kind: "open" | "demo" | "new"): "overview" | "data" {
  return kind === "new" ? "data" : "overview";
}

/**
 * Whether the app opens on the landing page with no model loaded. A link or reload that names another tab
 * (GRA-OPT-003) opens Southlake Regional on that tab instead, as before, so the link still shows what it showed.
 */
export function opensOnLanding(addressTab: string | null | undefined): boolean {
  return !addressTab || addressTab === "start";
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
