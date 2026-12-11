/** The landing page and the File menu: what they offer and when the app opens on the landing page. */
import { describe, expect, it } from "vitest";
import { fileMenuItems, LANDING_DEMOS, landingOffer, opensOnLanding } from "../src/app/fileMenu.js";
import { BUNDLED_AIRPORTS } from "../src/app/southlake.js";

describe("landing page (covers UI-003)", () => {
  it("opens with no model unless the address names another tab, and offers every demonstration model", () => {
    expect(opensOnLanding(undefined)).toBe(true);
    expect(opensOnLanding("start")).toBe(true);
    expect(opensOnLanding("views")).toBe(false);
    expect(opensOnLanding("ds:prices")).toBe(false);
    expect(LANDING_DEMOS.map((d) => d.id)).toEqual(BUNDLED_AIRPORTS.map((a) => a.id));
  });
});

describe("File menu (covers UI-004)", () => {
  it("holds new, open, save, the demonstration models and templates, in that order", () => {
    const items = fileMenuItems(true);
    expect(items.map((i) => i.action.kind)).toEqual(["new", "open", "save", ...BUNDLED_AIRPORTS.map(() => "demo"), "templates"]);
    expect(items.filter((i) => i.action.kind === "demo").map((i) => i.label)).toEqual(["Demo: Southlake Regional", "Demo: Ridgeway Alpine", "Demo: Port Calder International"]);
    expect(items.every((i) => !i.disabled)).toBe(true);
  });

  it("disables Save until a model is loaded", () => {
    expect(fileMenuItems(false).filter((i) => i.disabled).map((i) => i.action.kind)).toEqual(["save"]);
  });
});

describe("landing page offers the last model (covers UI-LAST-001)", () => {
  it("offers the demonstration models only when no saved model has been opened", () => {
    expect(landingOffer(undefined)).toEqual({ kind: "demos" });
    expect(landingOffer({ names: [] })).toEqual({ kind: "demos" });
  });
  it("offers the last model by name, reloading it straight away where a handle was kept", () => {
    expect(landingOffer({ names: ["southlake.aero"] })).toEqual({ kind: "last", label: "southlake.aero", reload: false });
    const handle = { name: "southlake.aero", getFile: async () => new File([""], "southlake.aero") };
    expect(landingOffer({ names: ["southlake.aero"], handles: [handle] })).toEqual({ kind: "last", label: "southlake.aero", reload: true });
  });
});
