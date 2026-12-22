import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HomePage } from "../src/app/components/Home.js";
import { HOME_ARROWS, HOME_BANDS, HOME_BOXES, HOME_DETAIL, HOME_GRID, homeSize, homeTab } from "../src/app/home.js";
import { groupOf, parseStoryTab, screenOfPage, topic } from "../src/app/story.js";

const render = (props: Partial<Parameters<typeof HomePage>[0]> = {}) =>
  renderToStaticMarkup(createElement(HomePage, { name: "Southlake", versions: ["Base", "Major"], version: "Major", setVersion: () => {}, go: () => {}, ...props }));

describe("Home", () => {
  it("shows three bands of boxes, an icon and a name each, opening pages on the top bar (covers UI-HOME-001)", () => {
    const inBand = (id: string, group?: string) => HOME_BOXES.filter((b) => b.band === id && b.group === group).map((b) => b.label);
    expect(HOME_BANDS.map((b) => b.label)).toEqual(["What goes in", "What comes out", "Compare and share"]);
    expect(inBand("inputs")).toEqual(["Passengers", "Operating costs", "Capital plan", "Building projects", "Existing assets", "Revaluation", "Depreciation", "Disposals", "Useful lives", "Remaining lives"]);
    expect(inBand("inputs", "share")).toEqual(["Opex allocation", "Asset allocation"]);
    expect(inBand("out")).toEqual(["Revenue needed", "Prices"]);
    expect(inBand("inputs", "choices")).toEqual(["Pricing options", "Return allowed", "Pricing periods"]);
    expect(inBand("compare")).toEqual(["What changed", "What if…", "Other airports", "Your pack"]);
    for (const b of HOME_BOXES) {
      if ("topic" in b.opens) {
        expect(parseStoryTab(homeTab(b.opens)), b.id).toEqual({ topic: b.opens.topic, step: 1 });
        expect(topic(b.opens.topic).steps.length).toBeGreaterThan(0);
        expect(groupOf(b.opens.topic)).toBeDefined();
      } else expect(screenOfPage(b.opens.page), b.id).not.toBeNull();
    }
    const html = render();
    expect((html.match(/class="home-box( small)?"/g) ?? []).length).toBe(HOME_BOXES.length);
    expect(readFileSync("src/app/App.tsx", "utf8")).toContain('tab === "home" && loaded && <HomePage');
  });

  it("joins the boxes in the model's order, with none overlapping (covers UI-HOME-002)", () => {
    const joins = HOME_ARROWS.map((a) => `${a.from}>${a.to}`);
    expect(joins).toEqual(["passengers>prices", "opex>opexAllocation", "opexAllocation>revenue", "revenue>prices", "capex>assets", "capex>projects", "assets>assetAllocation", "assetAllocation>revenue", "wacc>revenue", "periods>prices"]);
    // Each arrow leaves its first box's edge and ends just short of its last box's.
    const box = (id: string) => HOME_BOXES.find((b) => b.id === id)!;
    const near = (id: string, [x, y]: number[]) => { const b = box(id); return x! >= b.x - 10 && x! <= b.x + homeSize(b).w + 10 && y! >= b.y - 10 && y! <= b.y + homeSize(b).h + 10; };
    for (const a of HOME_ARROWS) {
      let at = [0, 0];
      const points: number[][] = [];
      for (const [, c, n] of a.path.matchAll(/([MHV])([\d ]+)/g)) {
        const v = n!.trim().split(" ").map(Number);
        at = c === "M" ? v : c === "H" ? [v[0]!, at[1]!] : [at[0]!, v[0]!];
        points.push(at);
      }
      expect(near(a.from, points[0]!) && near(a.to, points.at(-1)!), a.path).toBe(true);
    }
    for (const b of HOME_BOXES) {
      const band = HOME_BANDS.find((x) => x.id === b.band)!;
      expect(band.areas.some((a) => b.x >= a.x && b.y >= a.y && b.x + homeSize(b).w <= a.x + a.w && b.y + homeSize(b).h <= a.y + a.h), b.id).toBe(true);
      for (const o of HOME_BOXES) if (o !== b) expect(o.x >= b.x + homeSize(b).w || b.x >= o.x + homeSize(o).w || o.y >= b.y + homeSize(b).h || b.y >= o.y + homeSize(o).h, `${b.id} ${o.id}`).toBe(true);
    }
    // The small asset boxes share a panel with one arrow into the existing assets.
    const d = HOME_DETAIL.area;
    expect(HOME_DETAIL.into).toBe("assets");
    for (const id of HOME_DETAIL.boxes) expect(box(id).small && box(id).x >= d.x && box(id).y >= d.y && box(id).x + homeSize(box(id)).w <= d.x + d.w && box(id).y + homeSize(box(id)).h <= d.y + d.h, id).toBe(true);
    for (const x of HOME_BANDS.flatMap((b) => b.areas)) expect(x.x + x.w <= HOME_GRID.w && x.y + x.h <= HOME_GRID.h).toBe(true);
    expect(render()).toContain("÷ passengers");
    expect(readFileSync("src/app/components/home.css", "utf8")).toContain(".home-arrows { display: none; }");
  });

  it("is headed by the model's name and a picker of the pricing shown (covers UI-HOME-003)", () => {
    const html = render();
    expect(html).toContain("<h1>Southlake</h1>");
    expect(html).toContain('<option selected="">Major</option>');
    expect(render({ versions: ["Base"] })).not.toContain("<select");
    expect(render({ shown: (l) => !("page" in l && l.page === "airports") })).not.toContain("Other airports");
  });
});
