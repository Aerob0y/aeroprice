import { readdirSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { About } from "../src/app/components/About.js";
import { ViewCard } from "../src/app/components/Views.js";

describe("helper text", () => {
  it("sits behind an i that starts closed, and leaves the pages (covers UI-TEXT-001)", () => {
    expect(renderToStaticMarkup(createElement(About, null, "How it reads"))).toMatch(/^<details class="about-note"><summary aria-label="About this"[^>]*>i<\/summary>/);
    // A view with nothing to draw still says why on the page.
    expect(renderToStaticMarkup(createElement(ViewCard, { title: "T", data: null, type: "line", note: "Needs a charge." }))).toContain('<p class="hint">Needs a charge.');
    const dir = "src/app/components/";
    const source = [...readdirSync(dir).filter((f) => f.endsWith(".tsx")).map((f) => dir + f), "src/app/App.tsx"].map((f) => readFileSync(f, "utf8")).join("\n");
    // Long fixed sentences on a page belong behind the i; these few give a state and its reason.
    const long = [...source.matchAll(/<p className="hint">([^<{]{90,})<\/p>/g)].map((m) => m[1]);
    const states = ["This period isn't the plain sum", "The Commerce Commission's disclosure schedules", "This model has no pricing periods"];
    expect(long.filter((l) => !states.some((t) => l!.startsWith(t)))).toEqual([]);
    for (const gone of ["Set up a chart, then", "Pin charts under", "click a bar to drill down", "Each column is a pricing."]) expect(source).not.toContain(gone);
  });
});
