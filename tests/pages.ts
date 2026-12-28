/** Draw a tab's chart page (UI-LAB-001) on Southlake Regional, as the app does, for the page tests. */
import type { KeyChart } from "../src/contracts/chart.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Table } from "../src/contracts/table.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { ChartPage } from "../src/app/components/ChartPage.js";
import type { StoryContext } from "../src/app/components/Story.js";
import type { TopicId } from "../src/app/story.js";
import { southlakeState } from "./southlake.js";

const state = southlakeState();
const engine = new Engine(modelNodes(state.datasets));
const report = engine.run(state);

/** Every result the engine gives for Southlake (nodes built on demand left out). */
export function southlakeResults(): Record<string, Table> {
  const out: Record<string, Table> = {};
  for (const id of [...report.ran, ...report.reused]) {
    try { out[id] = engine.result(id); } catch { /* built on demand, or failed: left out */ }
  }
  return out;
}

export function renderPage(id: TopicId, step: number, results: Record<string, Table>, pick: { version: string; baseline: string | null } = { version: "Base", baseline: "High pax" }, list: KeyChart[] = [], extra: Record<string, unknown> = {}): string {
  const ctx: StoryContext = { results, pick, versioned: [], sourceNote: "", yearEndMonth: 6, onExplore: () => {}, onSave: () => {} };
  return renderToStaticMarkup(createElement(ChartPage, { topic: id, step, ctx, setPick: () => {}, keyCharts: { list, apply: () => {}, editable: true }, next: { input: true, second: "price", setSecond: () => {}, effect: () => null, bar: null }, go: () => {}, ...extra }));
}
