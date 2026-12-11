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
import { GLOSSARY, glossSplit, type GlossPart } from "../src/app/glossary.js";
import { nodeTitle } from "../src/app/names.js";
import { OVERVIEW, TOPICS } from "../src/app/story.js";
import { Glossed, GlossaryList } from "../src/app/components/Glossary.js";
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
    for (const f of ["src/app/components/Views.tsx", "src/app/components/Story.tsx", "src/app/components/FlowGuide.tsx", "src/app/App.tsx"]) {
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
    const need = ["Asset base", "Building block", "Capex", "Commissioning", "CPI", "End point", "MCTOW", "Opex", "Pool", "Priced share", "PSE", "Revaluation", "Revenue requirement", "Tilt", "Till", "WACC", "Wash-up", "WIP return"];
    const have = GLOSSARY.map((t) => t.term);
    for (const n of need) expect(have).toContain(n);
    expect(new Set(have).size).toBe(have.length);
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

    const html = renderToStaticMarkup(createElement(Glossed, { text: "The WACC and the WACC" }));
    expect(html.match(/class="term"/g)).toHaveLength(1);
    expect(html).toContain('tabindex="0"');
    expect(html).toContain(`data-def="${GLOSSARY.find((t) => t.term === "WACC")!.definition}"`);
    const css = readFileSync("src/app/styles.css", "utf8");
    expect(css).toMatch(/\.term:hover::after, \.term:focus::after \{[^}]*content: attr\(data-def\)/);
    // Where it is used: story and Overview questions, view notes, the How it works introduction.
    const story = readFileSync("src/app/components/Story.tsx", "utf8");
    expect(story).toContain("<Glossed text={s.question} />");
    expect(story).toContain("<Glossed text={o.question} />");
    expect(readFileSync("src/app/components/Views.tsx", "utf8")).toContain("<Glossed text={props.note} />");
    expect(readFileSync("src/app/components/FlowGuide.tsx", "utf8")).toMatch(/<p className="hint"><Glossed text="Read left to right/);
  });

  it("lists every term on How it works (covers UI-GLOSS-003)", () => {
    const html = renderToStaticMarkup(createElement(GlossaryList));
    for (const t of GLOSSARY) {
      expect(html).toContain(`<dt>${t.term}</dt>`);
    }
    expect(readFileSync("src/app/components/FlowGuide.tsx", "utf8")).toContain("<GlossaryList />");
  });
});
