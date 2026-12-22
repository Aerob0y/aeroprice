import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HomePage } from "../src/app/components/Home.js";
import { HOME_ARROWS, HOME_BANDS, HOME_BOXES, HOME_GRID, HOME_SIGNS, homeTab } from "../src/app/home.js";
import { groupOf, parseStoryTab, screenOfPage, topic } from "../src/app/story.js";

const render = (props: Partial<Parameters<typeof HomePage>[0]> = {}) =>
  renderToStaticMarkup(createElement(HomePage, { name: "Southlake", versions: ["Base", "Major"], version: "Major", setVersion: () => {}, go: () => {}, ...props }));

describe("Home", () => {
  it("shows the model as blocks, an icon and a name each, opening pages on the top bar (covers UI-HOME-001)", () => {
    const inBand = (id: string, ...kinds: string[]) => HOME_BOXES.filter((b) => b.band === id && kinds.includes(b.kind)).map((b) => b.label);
    expect(inBand("inputs", "card", "round")).toEqual(["Operating costs", "Opex allocation", "Capital plan", "Existing assets", "Asset allocation", "Passengers"]);
    expect(inBand("inputs", "pill")).toEqual(["Escalators", "Opex allocators", "Building projects", "Revaluation", "Depreciation", "Disposals", "Useful lives", "Remaining lives"]);
    expect(inBand("out", "round")).toEqual(["Revenue needed", "Prices"]);
    expect(inBand("choices", "dial")).toEqual(["Pricing options", "Return allowed", "Pricing periods"]);
    expect(inBand("compare", "disc")).toEqual(["What changed", "What if", "Other airports", "Your pack"]);
    for (const b of HOME_BOXES) {
      if ("topic" in b.opens) {
        expect(parseStoryTab(homeTab(b.opens)), b.id).toEqual({ topic: b.opens.topic, step: b.opens.step ?? 1 });
        expect(topic(b.opens.topic).steps.length).toBeGreaterThanOrEqual(b.opens.step ?? 1);
        expect(groupOf(b.opens.topic)).toBeDefined();
      } else expect(screenOfPage(b.opens.page), b.id).not.toBeNull();
    }
    const html = render();
    expect((html.match(/class="home-box /g) ?? []).length).toBe(HOME_BOXES.length);
    expect(html).not.toMatch(/<h[23]|<p/);
    expect(readFileSync("src/app/App.tsx", "utf8")).toContain('tab === "home" && loaded && <HomePage');
  });

  it("joins the blocks in the model's order and divides by passengers, with none overlapping (covers UI-HOME-002)", () => {
    expect(HOME_ARROWS.map((a) => `${a.from.join("+")}>${a.to}`)).toEqual(["opex>opexAllocation", "capex>assets", "assets>assetAllocation", "opexAllocation+assetAllocation>revenue"]);
    const box = (id: string) => HOME_BOXES.find((b) => b.id === id)!;
    // The sum reads left to right on one line: revenue needed ÷ passengers = prices.
    expect(HOME_SIGNS.map((s) => `${s.after}${s.sign}${s.before}`)).toEqual(["revenue÷passengers", "passengers=prices"]);
    for (const s of HOME_SIGNS) {
      expect(s.x > box(s.after).x + box(s.after).w && s.x < box(s.before).x, s.sign).toBe(true);
      for (const id of [s.after, s.before]) expect(box(id).y + box(id).h / 2, id).toBe(s.y);
    }
    for (const b of HOME_BOXES) {
      const a = HOME_BANDS.find((x) => x.id === b.band)!.area ?? { x: 0, y: 0, ...HOME_GRID };
      expect(b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h, b.id).toBe(true);
      for (const o of HOME_BOXES) if (o !== b) expect(o.x >= b.x + b.w || b.x >= o.x + o.w || o.y >= b.y + b.h || b.y >= o.y + o.h, `${b.id} ${o.id}`).toBe(true);
    }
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
