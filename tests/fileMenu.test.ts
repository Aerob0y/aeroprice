/** The landing page and the File menu: what they offer and when the app opens on the landing page. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dataMenuItems, showsDataMenu, LANDING_DEMOS, LANDING_EXAMPLES, ABOUT_STEPS, ABOUT_PRINCIPLES, landingOffer, openingTab, opensOnLanding, statusLine } from "../src/app/fileMenu.js";
import { BUNDLED_AIRPORTS } from "../src/app/southlake.js";

describe("landing page (covers UI-003)", () => {
  it("opens with no model unless the address names another tab, and offers every demonstration model", () => {
    expect(opensOnLanding(undefined)).toBe(true);
    expect(opensOnLanding("start")).toBe(true);
    expect(opensOnLanding("about")).toBe(true);
    expect(opensOnLanding("views")).toBe(false);
    expect(opensOnLanding("ds:prices")).toBe(false);
    expect(BUNDLED_AIRPORTS.map((a) => a.id)).toEqual(expect.arrayContaining(LANDING_DEMOS.map((d) => d.id)));
  });
});

describe("Data menu (covers UI-004)", () => {
  it("is hidden while the landing page shows", () => {
    expect(showsDataMenu(true)).toBe(false);
    expect(showsDataMenu(false)).toBe(true);
  });
  it("holds new, open, save, the share files, the demonstration models, templates, then the Input data, Settings and Audit pages, in that order", () => {
    const items = dataMenuItems(true);
    expect(items.map((i) => i.action.kind)).toEqual(["new", "open", "save", "excel", "share", "share", "share", "openShare", ...BUNDLED_AIRPORTS.map(() => "demo"), "templates", "go", "go", "go", "go"]);
    expect(items.slice(-4).map((i) => [i.label, i.action])).toEqual([
      ["Input data", { kind: "go", tab: "data" }],
      ["Pricings and versions", { kind: "go", tab: "versions" }],
      ["Settings", { kind: "go", tab: "settings" }],
      ["Audit", { kind: "go", tab: "audit" }],
    ]);
    expect(items.filter((i) => i.action.kind === "demo").map((i) => i.label)).toEqual(["Demo: Southlake Regional", "Demo: Ridgeway Alpine", "Demo: Port Calder International"]);
    expect(items.every((i) => !i.disabled)).toBe(true);
  });

  it("disables Save, making share files and the pages until a model is loaded", () => {
    expect(dataMenuItems(false).filter((i) => i.disabled).map((i) => i.action.kind)).toEqual(["save", "excel", "share", "share", "share", "go", "go", "go", "go"]);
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
  it("shows a picture card for each demonstration airport with three figures and no description, and no Southlake Regional", () => {
    expect(LANDING_EXAMPLES.map((e) => e.id)).toEqual(["ridgeway", "portcalder"]);
    expect(LANDING_EXAMPLES.map((e) => e.name)).toEqual(["Ridgeway Alpine", "Port Calder International"]);
    for (const e of LANDING_EXAMPLES) {
      expect(e.kind.split(" ").length).toBeLessThanOrEqual(2);
      expect(e.stats.map((s) => s.label)).toEqual(["passengers", "assets", "versions"]);
      expect(e).not.toHaveProperty("about");
    }
    expect(LANDING_DEMOS.map((d) => d.id)).toEqual(["ridgeway", "portcalder"]);
  });
});

describe("About page (covers UI-ABOUT-001)", () => {
  it("has four steps and three principles, each one short line", () => {
    expect(ABOUT_STEPS.map((s) => s.title)).toEqual(["Assets and traffic", "Revenue requirement", "Prices", "Options"]);
    expect(ABOUT_PRINCIPLES.map((p) => p.title)).toEqual(["Private", "Repeatable", "Comparable"]);
    for (const x of [...ABOUT_STEPS, ...ABOUT_PRINCIPLES]) expect(x.note.split(" ").length).toBeLessThanOrEqual(9);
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
  it("has How it works at the right and no Present or Undo button on the bar", () => {
    const app = readFileSync("src/app/App.tsx", "utf8");
    const bar = app.slice(app.indexOf('<header className="topbar">'), app.indexOf("</header>"));
    expect(bar.indexOf(">How it works</button>")).toBeGreaterThan(bar.indexOf("</nav>}"));
    expect(bar).not.toContain(">Present</button>");
    expect(bar).not.toContain(">Undo</button>");
  });
});
