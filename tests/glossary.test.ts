/**
 * Plain language and the glossary (docs/modules/ui/spec.md UI-PLAIN-001, UI-GLOSS-001 to 003): no engine node ids in
 * what a reader sees outside Explore, and every pricing term defined on hover or focus.
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { modelNodes } from "../src/calc/registry.js";
import { FLOW_BOXES, FLOW_STAGES } from "../src/app/flow.js";
import { findTerm, GLOSSARY, glossSplit, tipPosition, type GlossPart } from "../src/app/glossary.js";
import { nodeTitle } from "../src/app/names.js";
import { OVERVIEW, TOPICS } from "../src/app/story.js";
import { Glossed, GlossaryList, GlossaryTip, Term } from "../src/app/components/Glossary.js";
import { southlakeState } from "./southlake.js";

const state = southlakeState();
const ids = modelNodes(state.datasets).map((n) => n.id);
// Ids that read as ordinary words ("prices", "volumes") can't be told from text; the rest look like code.
const codeIds = ids.filter((id) => /[_:]/.test(id));
const codeLike = (text: string) => codeIds.filter((id) => new RegExp(`(^|[^\\w:])${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\w])`).test(text));

/** Every string literal in a source file that has a space in it, i.e. words a reader might see. */
function prose(file: string): string[] {
  const src = readFileSync(file, "utf8").split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*\*)/.test(l)).join("\n");
  // Template literals one line at a time, with their \${...} code taken out.
  return [...src.matchAll(/"([^"\n]*)"|`([^`\n]*)`/g)].map((m) => m[1] ?? (m[2] ?? "").replace(/\$\{[^}]*\}/g, "")).filter((s) => s.includes(" "));
}

describe("plain language", () => {
  it("names no engine node in story, flow, view or Audit text (covers UI-PLAIN-001)", () => {
    expect(codeIds.length).toBeGreaterThan(5);
    const reader = [
      ...TOPICS.flatMap((t) => [t.name, ...t.steps.flatMap((s) => [s.short, s.question])]),
      ...OVERVIEW.map((o) => o.question),
      ...FLOW_STAGES.map((s) => s.name),
      ...FLOW_BOXES.flatMap((b) => [b.label, b.sub, b.detail]),
    ];
    for (const t of reader) expect(codeLike(t), t).toEqual([]);
    for (const f of ["src/app/components/Views.tsx", "src/app/components/Story.tsx", "src/app/App.tsx"]) {
      for (const t of prose(f)) {
        expect(/calculation nodes?\b/i.test(t), `${f}: ${t}`).toBe(false);
        expect(codeLike(t), `${f}: ${t}`).toEqual([]);
      }
    }
    // Explore lists, error banners and the Audit tab name results through nodeTitle.
    for (const id of ids) expect(nodeTitle(id), id).not.toMatch(/[_:]/);
    expect(nodeTitle("asset_roll")).toBe("Asset roll-forward");
    expect(nodeTitle("input:asset_classes")).toBe("Asset classes");
    expect(nodeTitle("allocated:opex")).toBe("Opex allocated");
    const app = readFileSync("src/app/App.tsx", "utf8");
    expect(app).toContain("result.report.ran.map(nodeTitle)");
    expect(app).toContain("result.report.reused.map(nodeTitle)");
  });
});

const text = (parts: GlossPart[]) => parts.map((p) => (typeof p === "string" ? p : p.text)).join("");
const terms = (parts: GlossPart[]) => parts.flatMap((p) => (typeof p === "string" ? [] : [p.term.term]));

describe("glossary", () => {
  it("defines every term the app uses (covers UI-GLOSS-001)", () => {
    const need = ["Aeronautical", "Allocation", "Asset base", "Asset beta", "Asset class", "Base case", "Building block", "Capex", "Charge volume", "Commerce Commission", "Commissioning",
      "Compared-with version", "Cost of debt", "Cost of equity", "CPI", "Debt premium", "Depreciation", "End point", "Escalator", "Input methodologies", "IRR", "Leverage", "MCTOW", "Movement",
      "Opex", "Other revenue", "Percentile", "Pool", "Post-tax WACC", "Price path", "Priced share", "Pricing period", "PSE", "Remaining life", "Return on capital", "Revaluation",
      "Revenue requirement", "Risk-free rate", "Roll-forward", "TAMRP", "Tilt", "Till", "Useful life", "Vanilla WACC", "Version", "WACC", "Wash-up", "WIP return"];
    const have = GLOSSARY.map((t) => t.term);
    for (const n of need) expect(have).toContain(n);
    expect(new Set(have).size).toBe(have.length);
    // No spelling is shared by two terms, and the list stays alphabetical.
    const spellings = GLOSSARY.flatMap((t) => [t.term, ...(t.also ?? [])].map((x) => x.toLowerCase()));
    expect(new Set(spellings).size).toBe(spellings.length);
    expect(have).toEqual([...have].sort((x, y) => x.localeCompare(y, "en", { sensitivity: "base" })));
    for (const t of GLOSSARY) {
      expect(t.definition.length, t.term).toBeGreaterThan(30);
      expect(codeLike(t.definition), t.term).toEqual([]);
    }
  });

  it("marks each term's first use, leaving the text unchanged, and shows it on hover or focus (covers UI-GLOSS-002)", () => {
    const s = "Priced end points carry the pool's opex; the WACC sets the return, and opex again stays plain in PSE4.";
    const parts = glossSplit(s);
    expect(text(parts)).toBe(s);
    expect(terms(parts)).toEqual(["End point", "Pool", "Opex", "WACC", "PSE"]);
    expect(terms(glossSplit("The revenue requirement line"))).toEqual(["Revenue requirement"]);
    expect(terms(glossSplit("Wash-ups and the WIP return; tilted? no: tilt"))).toEqual(["Wash-up", "WIP return", "Tilt"]);
    expect(terms(glossSplit("until the stillness"))).toEqual([]);
    expect(glossSplit("")).toEqual([]);
    // Every story and Overview question keeps its words.
    for (const q of [...TOPICS.flatMap((t) => t.steps.map((x) => x.question)), ...OVERVIEW.map((o) => o.question)]) expect(text(glossSplit(q))).toBe(q);

    expect(terms(glossSplit("The vanilla WACC and the post-tax WACC; the WACC, the WACC"))).toEqual(["Vanilla WACC", "Post-tax WACC", "WACC"]);
    expect(terms(glossSplit("What changed from the compared-with version?"))).toEqual(["Compared-with version"]);
    expect(terms(glossSplit("How much is depreciated each year by asset class?"))).toEqual(["Depreciation", "Asset class"]);

    const html = renderToStaticMarkup(createElement(Glossed, { text: "The WACC and the WACC" }));
    expect(html.match(/class="term"/g)).toHaveLength(1);
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('data-term="WACC"');
    expect(html).toContain(`aria-label="WACC: ${GLOSSARY.find((t) => t.term === "WACC")!.definition}"`);
    // Where it is used.
    const uses: [string, string][] = [
      ["src/app/components/Story.tsx", "<Glossed text={s.question} />"],
      ["src/app/components/Overview.tsx", "<Glossed text={o.question} />"],
      ["src/app/components/Views.tsx", "<Glossed text={props.note} />"],
      ["src/app/components/ChartPage.tsx", "<Glossed text={item?.question ?? t.name} />"],
      ["src/app/components/ChartPage.tsx", "<Glossed text={otherItem?.question ?? \"\"} />"],
      ["src/app/components/ChartPage.tsx", "<Glossed text={g} />"],
      ["src/app/components/HowItWorks.tsx", "<Glossed text={row.detail} />"],
      ["src/app/components/HowItWorks.tsx", "<Glossed text={strip(row.label)} />"],
      ["src/app/components/HowItWorks.tsx", "<Glossed text={r.label} />"],
      ["src/app/components/WaccCalculator.tsx", "<Glossed text={r.name} />"],
      ["src/app/components/WaccCalculator.tsx", "<Glossed text={r.key === \"percentile\""],
      ["src/app/components/Assumptions.tsx", "<Glossed text={title} />"],
      ["src/app/components/Pricings.tsx", "<Glossed text=\"Each row is a pricing"],
      ["src/app/components/Isolate.tsx", "<Glossed text={`${rule.mode"],
    ];
    for (const [f, use] of uses) expect(readFileSync(f, "utf8"), f).toContain(use);
  });

  it("pops up the definition on hover, focus or tap, unclipped and inside the window (covers UI-GLOSS-004)", () => {
    // Below the term when there is room, nudged in from the right edge.
    expect(tipPosition({ left: 900, top: 100, bottom: 120 }, { width: 300, height: 80 }, { width: 1000, height: 800 })).toEqual({ left: 692, top: 126, above: false });
    // Above it near the foot of the window.
    expect(tipPosition({ left: 20, top: 700, bottom: 720 }, { width: 300, height: 80 }, { width: 1000, height: 800 })).toEqual({ left: 20, top: 614, above: true });
    // Never off the left edge, even on a narrow phone.
    expect(tipPosition({ left: 2, top: 10, bottom: 30 }, { width: 340, height: 120 }, { width: 360, height: 640 }).left).toBe(8);
    expect(findTerm("ComCom")?.term).toBe("Commerce Commission");
    expect(findTerm("nothing")).toBeUndefined();
    // A hand-written term (a table label) is marked the same way; an unknown one is left plain.
    expect(renderToStaticMarkup(createElement(Term, { name: "TAMRP" }))).toContain('data-term="TAMRP"');
    expect(renderToStaticMarkup(createElement(Term, { name: "Nothing here" }))).toBe("Nothing here");
    // Nothing shows until a term is pointed at.
    expect(renderToStaticMarkup(createElement(GlossaryTip))).toBe("");
    const tip = readFileSync("src/app/components/Glossary.tsx", "utf8");
    for (const e of ["pointerover", "pointerout", "focusin", "focusout", "click", "keydown"]) expect(tip).toContain(`addEventListener("${e}"`);
    expect(tip).toContain('e.key === "Escape"');
    expect(tip).toContain('window.addEventListener("scroll", close, true)');
    expect(readFileSync("src/app/main.tsx", "utf8")).toContain("<GlossaryTip />");
    const css = readFileSync("src/app/styles.css", "utf8");
    expect(css).toMatch(/\.glossary-tip \{[^}]*position: fixed;[^}]*z-index: 1000/);
    expect(css).not.toContain("content: attr(data-def)");
  });

  it("lists every term on How it works (covers UI-GLOSS-003)", () => {
    const html = renderToStaticMarkup(createElement(GlossaryList));
    for (const t of GLOSSARY) {
      expect(html).toContain(`<dt>${t.term}</dt>`);
    }
    expect(readFileSync("src/app/components/HowItWorks.tsx", "utf8")).toContain("<GlossaryList />");
  });
});
