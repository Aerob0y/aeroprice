/** Presentation mode: the airport's look, kept in the save file, without admin controls (UI-PRES-001, UI-PRES-002, STO-PRES-001). */
import { describe, expect, it } from "vitest";
import { applyEdit, emptyState, openAppState, type Branding } from "../src/state/app.js";
import { saveAero } from "../src/storage/aero.js";
import { bundledAppState } from "../src/app/southlake.js";
import { brandVars, chrome, logoProblem, LOGO_MAX_BYTES, presentedName, textOn, tint } from "../src/app/presentation.js";

const LOGO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const AT = "2026-12-13T00:00:00Z";

describe("presentation mode hides the admin controls (covers UI-PRES-001)", () => {
  it("hides the Data menu, Undo, Explore, chart editing, the status bar and warnings, and shows them all otherwise", () => {
    expect(chrome(true)).toEqual({ dataMenu: false, undo: false, explore: false, chartEdits: false, statusBar: false, warnings: false });
    expect(Object.values(chrome(false)).every(Boolean)).toBe(true);
  });
  it("names the airport without the model's notes in brackets, or by the branding's own title", () => {
    expect(presentedName(undefined, "Ridgeway Alpine (demonstration)")).toBe("Ridgeway Alpine");
    expect(presentedName({ title: "Ridgeway Airport" }, "Ridgeway Alpine (demonstration)")).toBe("Ridgeway Airport");
    expect(presentedName({ title: "  " }, "Port Calder International")).toBe("Port Calder International");
  });
});

describe("the airport's look (covers UI-PRES-002)", () => {
  it("colours the top bar with readable text on it, and links and active marks in the accent", () => {
    expect(brandVars({ primary: "#12243D", accent: "#C8102E" })).toEqual({ "--brand": "#12243D", "--brand-on": "#FFFFFF", "--accent": "#C8102E", "--accent-tint": tint("#C8102E") });
    expect(textOn("#FFD200")).toBe("#222326");
    expect(tint("#000000")).toBe("#CCCCCC");
    expect(brandVars(undefined)).toEqual({});
    expect(brandVars({ accent: "#0E6B6B" })).toEqual({ "--accent": "#0E6B6B", "--accent-tint": tint("#0E6B6B") });
  });
  it("takes PNG, JPEG or SVG logos under the size limit only", () => {
    expect(logoProblem("image/png", 1000)).toBeNull();
    expect(logoProblem("image/svg+xml", LOGO_MAX_BYTES)).toBeNull();
    expect(logoProblem("image/gif", 1000)).toMatch(/PNG, JPEG or SVG/);
    expect(logoProblem("image/jpeg", LOGO_MAX_BYTES + 1)).toMatch(/under 200 KB/);
  });
});

describe("the look is kept in the save file (covers STO-PRES-001)", () => {
  const look: Branding = { title: "Ridgeway Airport", logo: LOGO, primary: "#12243D", accent: "#C8102E" };
  it("survives save and open, and a file without one opens with none", async () => {
    const state = applyEdit(bundledAppState("ridgeway"), { kind: "setBranding", branding: look }, AT);
    const reopened = (await openAppState(await saveAero(state, "password1", "test", 1000), "password1", AT)).state;
    expect(reopened.branding).toEqual(look);
    const plain = (await openAppState(await saveAero(emptyState(), "password1", "test", 1000), "password1", AT)).state;
    expect(plain.branding).toBeUndefined();
    expect(applyEdit(state, { kind: "setBranding", branding: null }, AT).branding).toBeUndefined();
  });
  it("refuses a logo that is not an image data URL and colours that are not #RRGGBB", () => {
    expect(() => applyEdit(emptyState(), { kind: "setBranding", branding: { logo: "https://example.com/logo.png" } }, AT)).toThrow();
    expect(() => applyEdit(emptyState(), { kind: "setBranding", branding: { primary: "red" } }, AT)).toThrow();
  });
});
