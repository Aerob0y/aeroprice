/** The Money carried page (UI-CARRY-001). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MoneyCarriedPage, valueWords } from "../src/app/components/MoneyCarried.js";
import { screenOfPage } from "../src/app/story.js";
import { southlakeResults } from "./pages.js";

describe("Money carried page (covers UI-CARRY-001)", () => {
  it("lists each charge's carried amounts with the value check in words, under Results", () => {
    const results = southlakeResults();
    const html = renderToStaticMarkup(createElement(MoneyCarriedPage, { results, pick: { version: "Base", baseline: "High pax" }, bar: null }));
    expect(html).toContain("Money carried between years");
    expect(html).toContain("High pax");
    expect(html).toContain("Nothing held back");
    expect(screenOfPage("carried")?.id).toBe("results");
    const row = (held: string, owed: string, left: string) => ({ "Held back": held, "Owed at the end": owed, "Value left": left });
    expect(valueWords(row("0", "0", "0"))).toBe("Nothing held back");
    expect(valueWords(row("500", "0", "0.1"))).toBe("Neutral: all of it is recovered");
    expect(valueWords(row("500", "1200", "0"))).toBe("Neutral if the $1.20m still owed at the end is recovered");
    expect(valueWords(row("500", "0", "40"))).toMatch(/^Not neutral/);
  });
});
