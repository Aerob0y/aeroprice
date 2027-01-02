/** A chart page's Overview: all its graphs together (docs/modules/ui/spec.md UI-NEXT-027). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hasPage, OVERVIEW } from "../src/app/chartPage.js";
import { itemTab, opensPage, PLACES } from "../src/app/next.js";
import { storyTab } from "../src/app/story.js";
import { glanceCardHeight, glanceChartHeight, GLANCE_EDGE } from "../src/graphing/chartSize.js";
import { lowGlanceOption } from "../src/app/components/Chart.js";
import { renderPage, southlakeResults } from "./pages.js";

const results = southlakeResults();
const page = (id: "traffic" | "opex" | "prices", extra: Record<string, unknown> = {}) => renderPage(id, 1, results, undefined, [], { openOn: OVERVIEW, ...extra });
const cards = (html: string) => [...html.matchAll(/<section class="next-card" aria-label="([^"]+)"><button class="next-unseen">/g)].map((m) => m[1]);
const bar = (html: string) => [...html.slice(html.indexOf('aria-label="Charts"'), html.indexOf(">All charts (")).matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map((m) => m[1]);

describe("a page's Overview (covers UI-NEXT-027)", () => {
  it("shows every graph of the bar, in its order, with no prices beside them", () => {
    for (const id of ["traffic", "opex", "prices"] as const) {
      const html = page(id), names = bar(html);
      expect(names[0], id).toBe("Overview");
      expect(names.length, id).toBeGreaterThan(2);
      expect(cards(html), id).toEqual(names.slice(1));
      expect(html).toContain('aria-current="true">Overview</button>');
      expect(html).not.toContain('aria-label="Second chart"');
    }
    // A graph opened has the second chart, and Overview still leads the bar.
    const one = renderPage("traffic", 1, results);
    expect(one).toContain('aria-label="Second chart"');
    expect(bar(one)[0]).toBe("Overview");
    expect(cards(one)).toEqual([]);
  });

  it("is left out where the bar has one graph", () => {
    const html = page("traffic", { mainCharts: ["Movements|Market"] });
    expect(bar(html)).toEqual(["Movements by Market"]);
    expect(html).toContain('aria-label="Second chart"');
  });

  it("opens from the menu, not from a link to one chart", () => {
    for (const i of PLACES.flatMap((p) => p.items)) expect(opensPage(itemTab(i)), i.name).toBe(i.kind === "topic" && hasPage(i.id));
    expect(opensPage(storyTab("opex", 3))).toBe(false);
  });

  it("is two wide, then one, and lets the page scroll", () => {
    const css = readFileSync("src/app/components/next/next.css", "utf8");
    expect(css).toContain(".next-glance { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));");
    expect(css).toContain("@media (max-width: 899px) { .next-glance { grid-template-columns: minmax(0, 1fr); } }");
    expect(readFileSync("src/app/components/Chart.tsx", "utf8")).toContain("glance ? { ...noLabels(worded), dataZoom: [], toolbox: { ...worded.toolbox, show: false } }");
  });
});

describe("four graphs on one screen (covers UI-NEXT-032)", () => {
  it("ends two rows of cards at the foot bar", () => {
    for (const [win, settings, under] of [[1067, false, 64], [1067, true, 126], [780, false, 64]] as const) {
      const card = glanceCardHeight(win, 97, 4, 810, settings), foot = 97 + card * 2 + 16 + under;
      expect(foot).toBeLessThanOrEqual(win);
      expect(foot).toBeGreaterThan(win - 2);
    }
    // Later rows are as tall; two graphs alone have the screen; a short window scrolls.
    expect(glanceCardHeight(1067, 97, 7, 810)).toBe(glanceCardHeight(1067, 97, 4, 810));
    expect(glanceCardHeight(1067, 97, 2, 810)).toBe(500);
    expect(glanceCardHeight(500, 97, 4, 810)).toBe(236);
  });

  it("draws a graph no taller than its card", () => {
    expect(glanceChartHeight(445, 0, 438)).toBe(445 - GLANCE_EDGE);
    expect(glanceChartHeight(500, 0, 438)).toBe(438);
    expect(glanceChartHeight(445, 30, 438)).toBe(385);
    // Too far down its card to fit: its usual height, and the card shows its top.
    expect(glanceChartHeight(300, 200, 330)).toBe(330);
  });

  it("keeps room for the plot of a low graph, its long key on one line", () => {
    const option = (n: number) => ({ title: { text: "Each charge", subtext: "$ per passenger" }, legend: {}, grid: { top: 80, bottom: 40 }, series: Array.from({ length: n }, (_, i) => ({ name: `Airfield domestic jet passenger ${i}`, type: "line" })) });
    const long = lowGlanceOption(option(6), 500) as unknown as { grid: { top: number; bottom: number }; legend: { show?: boolean } };
    expect(long.legend.show).toBe(false);
    expect(long.grid.top + long.grid.bottom).toBeLessThan(90);
    expect((lowGlanceOption(option(2), 500) as unknown as { legend: { show?: boolean } }).legend.show).not.toBe(false);
  });
});
