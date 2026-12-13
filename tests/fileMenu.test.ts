/** The landing page and the File menu: what they offer and when the app opens on the landing page. */
import { describe, expect, it } from "vitest";
import { fileMenuItems, LANDING_DEMOS, LANDING_EXAMPLES, LANDING_TEST_AIRPORT, landingOffer, openingTab, opensOnLanding, statusLine } from "../src/app/fileMenu.js";
import { BUNDLED_AIRPORTS } from "../src/app/southlake.js";

describe("landing page (covers UI-003)", () => {
  it("opens with no model unless the address names another tab, and offers every demonstration model", () => {
    expect(opensOnLanding(undefined)).toBe(true);
    expect(opensOnLanding("start")).toBe(true);
    expect(opensOnLanding("views")).toBe(false);
    expect(opensOnLanding("ds:prices")).toBe(false);
    expect(LANDING_DEMOS.map((d) => d.id).sort()).toEqual(BUNDLED_AIRPORTS.map((a) => a.id).sort());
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
  it("offers to open a saved model when none has been opened here before", () => {
    expect(landingOffer(undefined)).toEqual({ kind: "open" });
    expect(landingOffer({ names: [] })).toEqual({ kind: "open" });
  });
  it("offers the last model by name, reloading it straight away where a handle was kept", () => {
    expect(landingOffer({ names: ["southlake.aero"] })).toEqual({ kind: "last", label: "southlake.aero", reload: false });
    const handle = { name: "southlake.aero", getFile: async () => new File([""], "southlake.aero") };
    expect(landingOffer({ names: ["southlake.aero"], handles: [handle] })).toEqual({ kind: "last", label: "southlake.aero", reload: true });
  });
});

describe("landing page example airports (covers UI-LAND-001)", () => {
  it("shows a card for each demonstration airport, then Southlake Regional as the small test airport", () => {
    expect(LANDING_EXAMPLES.map((e) => e.id)).toEqual(["ridgeway", "portcalder"]);
    expect(LANDING_EXAMPLES.map((e) => e.name)).toEqual(["Ridgeway Alpine", "Port Calder International"]);
    for (const e of LANDING_EXAMPLES) {
      expect(e.kind.length).toBeGreaterThan(0);
      expect(e.about.length).toBeGreaterThan(0);
      expect(e.facts.length).toBeGreaterThanOrEqual(2);
    }
    expect(LANDING_TEST_AIRPORT).toBe("southlake");
    expect(LANDING_DEMOS.map((d) => d.id)).toEqual(["ridgeway", "portcalder", "southlake"]);
  });
});

describe("the tab a model opens on (covers UI-OPEN-001)", () => {
  it("opens a saved model or an example on Overview, and an empty model on Data", () => {
    expect(openingTab("open")).toBe("overview");
    expect(openingTab("demo")).toBe("overview");
    expect(openingTab("new")).toBe("data");
  });
});

describe("one top bar and a status bar at the foot (covers UI-HEAD-001)", () => {
  it("says calculating, or up to date with the run's time in ms or seconds", () => {
    expect(statusLine(true, 120)).toBe("Calculating…");
    expect(statusLine(false, undefined)).toBe("");
    expect(statusLine(false, 412.4)).toBe("Up to date · 412 ms");
    expect(statusLine(false, 80741)).toBe("Up to date · 80.7 s");
  });
});
