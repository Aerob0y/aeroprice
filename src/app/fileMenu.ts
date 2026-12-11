/**
 * The landing page and the File menu (UI-003, UI-004). The app opens on a short landing page whose one choice is a
 * demonstration model; everything else that used to sit on the Start page (empty model, open, save, templates) is in
 * the File menu on the top bar. Pure, so the menu and the first page can be tested without a browser.
 */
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

/** The demonstration models the landing page offers in its drop-down, first one chosen. */
export const LANDING_DEMOS = BUNDLED_AIRPORTS.map((a) => ({ id: a.id, label: a.name }));

/**
 * Whether the app opens on the landing page with no model loaded. A link or reload that names another tab
 * (GRA-OPT-003) opens Southlake Regional on that tab instead, as before, so the link still shows what it showed.
 */
export function opensOnLanding(addressTab: string | null | undefined): boolean {
  return !addressTab || addressTab === "start";
}
