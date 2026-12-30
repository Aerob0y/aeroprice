/** The Money carried page (UI-CARRY-001). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { carriesNothing, MoneyCarriedPage, valueWords } from "../src/app/components/MoneyCarried.js";
import { placeOf } from "../src/app/next.js";
import { southlakeResults } from "./pages.js";

describe("Money carried page (covers UI-CARRY-001)", () => {
  it("lists each charge's carried amounts with the value check in words, under Results", () => {
    const results = southlakeResults();
    const html = renderToStaticMarkup(createElement(MoneyCarriedPage, { results, pick: { version: "Base", baseline: "High pax" }, bar: null }));
    expect(html).toContain("Money carried between years");
    expect(html).toContain("High pax");
    expect(placeOf("carried")?.place.id).toBe("results");
    const row = (held: string, owed: string, left: string) => ({ "Held back": held, "Owed at the end": owed, "Value left": left });
    expect(valueWords(row("0", "0", "0"))).toBe("Nothing held back");
    expect(valueWords(row("500", "0", "0.1"))).toBe("Neutral: all of it is recovered");
    expect(valueWords(row("500", "1200", "0"))).toBe("Neutral if the $1.20m still owed at the end is recovered");
    expect(valueWords(row("500", "0", "40"))).toMatch(/^Not neutral/);
  });

  it("says nothing is carried in place of a table of zeros, the i beside the title (covers UI-CARRY-002)", () => {
    const results = southlakeResults();
    const html = renderToStaticMarkup(createElement(MoneyCarriedPage, { results, pick: { version: "Base", baseline: null }, bar: null }));
    expect(html).toContain('<div class="title-note"><h2>Money carried between years</h2><details class="about-note">');
    expect(results.value_check!.rows.filter((r) => r.Version === "Base").every(carriesNothing)).toBe(html.includes("Nothing carried."));
    const held = { ...results, value_check: { ...results.value_check!, rows: results.value_check!.rows.map((r, i) => (i === 0 ? { ...r, "Held back": "500", "Owed at the end": "1200" } : r)) } };
    const shown = renderToStaticMarkup(createElement(MoneyCarriedPage, { results: held, pick: { version: String(held.value_check.rows[0]!.Version), baseline: null }, bar: null }));
    expect(shown).not.toContain("Nothing carried.");
    expect(shown).toContain("Neutral if the $1.20m still owed at the end is recovered");
    expect(carriesNothing({ "Held back": "0.2", "Owed at the end": "0", "Value left": "0" })).toBe(true);
    expect(carriesNothing({ "Held back": "0", "Owed at the end": "0", "Value left": "40" })).toBe(false);
  });
});
