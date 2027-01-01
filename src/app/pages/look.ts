/**
 * Which UI the app shows (UI-PG-001): the pages UI or the classic one, kept in this browser. Pure over the store given,
 * so it can be tested without a browser.
 */
export type Look = "pages" | "classic";
export const LOOK_KEY = "aeroprice.look";

/** The look kept in the browser (UI-PG-001); the pages UI when there is none or it cannot be read. */
export function readLook(store: Pick<Storage, "getItem"> | undefined): Look {
  try {
    return store?.getItem(LOOK_KEY) === "classic" ? "classic" : "pages";
  } catch {
    return "pages";
  }
}

export function writeLook(store: Pick<Storage, "setItem"> | undefined, look: Look): void {
  try {
    store?.setItem(LOOK_KEY, look);
  } catch {
    // Private windows may refuse storage; the app then opens on the pages UI next time.
  }
}
