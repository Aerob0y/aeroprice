/**
 * How prices are set (UI-FLOW-001 to 004): the pricing chain drawn as boxes and arrows, kept as data so the same chain
 * can be drawn on the page, written into the docs as a Mermaid diagram, and later laid out in a spreadsheet. Each box
 * names the engine nodes (and, where one column is meant, the column) that hold its numbers, and the story step or
 * dataset a click opens. Pure, so the chain can be checked against the engine's own dependencies.
 */
import { storyTab, topic, type TopicId } from "./story.js";

export type StageId = "inputs" | "base" | "allocation" | "blocks" | "requirement" | "prices" | "results";

export interface FlowStage {
  id: StageId;
  /** The column heading. */
  name: string;
}

/** Where a click on a box goes: a story step, or a dataset under Explore. */
export type FlowLink = { topic: TopicId; step: number } | { dataset: string };

export interface FlowBox {
  id: string;
  stage: StageId;
  /** Its row on the page grid, from 0 at the top (halves allowed), placed so arrows that skip a stage run through empty rows. */
  row: number;
  /** The box's label, a few words. */
  label: string;
  /** A short second line inside the box. */
  sub: string;
  /** What happens here, in a sentence or two, shown on hover and in the phone list. */
  detail: string;
  /** The engine nodes whose results this box is (inputs are `input:<dataset>`). */
  nodes: string[];
  /** The result column this box is, where it is one column of its node (a building block). */
  column?: string;
  /** What a click opens. */
  opens: FlowLink;
  /** Typed in by the airport rather than calculated. */
  input?: boolean;
  /** One of the chain's main results, drawn with a heavier outline. */
  key?: boolean;
}

export interface FlowEdge {
  from: string;
  to: string;
}

export const FLOW_STAGES: readonly FlowStage[] = [
  { id: "inputs", name: "What the airport plans" },
  { id: "base", name: "Volumes and asset base" },
  { id: "allocation", name: "Allocation" },
  { id: "blocks", name: "Building blocks" },
  { id: "requirement", name: "Revenue requirement" },
  { id: "prices", name: "Prices" },
  { id: "results", name: "What it means" },
];

/** The boxes, top to bottom within each stage. */
export const FLOW_BOXES: readonly FlowBox[] = [
  // What the airport plans: the datasets typed in or uploaded on the Data tab.
  { id: "traffic", stage: "inputs", row: 0, label: "Traffic forecast", sub: "Passengers, movements", input: true, nodes: ["input:traffic"], opens: { topic: "traffic", step: 1 },
    detail: "Passengers and aircraft movements by year, market and aircraft type, for each forecast version." },
  { id: "capex", stage: "inputs", row: 1, label: "Capital plan", sub: "Projects and timing", input: true, nodes: ["input:capex"], opens: { topic: "capex", step: 1 },
    detail: "The projects the airport plans to build, what they cost and when they are commissioned. Spending counts in prices from commissioning." },
  { id: "assets", stage: "inputs", row: 2, label: "Assets today", sub: "Register and classes", input: true, nodes: ["input:assets", "input:asset_classes"], opens: { topic: "assets", step: 1 },
    detail: "The asset register at the start: each asset's value and class, and each class's life and depreciation method." },
  { id: "opex", stage: "inputs", row: 3, label: "Operating costs", sub: "Opex, forecast on", input: true, nodes: ["input:opex", "opex_forecast"], opens: { topic: "opex", step: 1 },
    detail: "What it costs to run the airport, by division and pool. Years after the entered ones are forecast from CPI and passenger growth." },
  { id: "other_revenue", stage: "inputs", row: 4, label: "Other revenue", sub: "Regulated, not a charge", input: true, nodes: ["input:other_revenue"], opens: { dataset: "input:other_revenue" },
    detail: "Regulated revenue that is not one of the priced charges. It is netted off, so the charges need to recover less." },
  { id: "allocators", stage: "inputs", row: 5, label: "Allocation rules", sub: "Who uses what", input: true, nodes: ["input:allocators"], opens: { topic: "allocation", step: 2 },
    detail: "How each cost pool's costs and assets are shared between end points: the priced charges, and the airport's own unpriced activities." },
  { id: "rates", stage: "inputs", row: 6, label: "Rates", sub: "WACC, CPI, tax", input: true, nodes: ["input:parameters", "cpi_index"], opens: { topic: "wacc", step: 2 },
    detail: "The allowed return (WACC), inflation, the tax rate and the other rates the chain uses, by version and year." },

  // Volumes and the asset base.
  { id: "volumes", stage: "base", row: 0, label: "Charge volumes", sub: "What charges are set on", nodes: ["charge_volumes"], opens: { topic: "traffic", step: 6 },
    detail: "Traffic turned into the volume each charge is set on: passengers, aircraft movements or tonnes of MCTOW, for the markets, aircraft and times the charge covers." },
  { id: "asset_base", stage: "base", row: 1.5, label: "Asset base", sub: "Rolled forward each year", key: true, nodes: ["asset_roll"], opens: { topic: "assets", step: 2 },
    detail: "Each year: opening value, plus commissioned capex, plus revaluation by CPI, less depreciation, gives the closing value." },

  // Allocation.
  { id: "allocation", stage: "allocation", row: 3.5, label: "Aeronautical share", sub: "Costs and assets to charges", nodes: ["allocation", "allocated:opex", "allocated:asset_roll", "asset_totals", "allocated:other_revenue"], opens: { topic: "allocation", step: 1 },
    detail: "The allocation rules send opex, the asset base and other revenue from each pool to the end points. Only the priced share goes on to set prices." },

  // Building blocks: one column of the building_blocks node each.
  { id: "bb_opex", stage: "blocks", row: 1.5, label: "Opex", sub: "Priced share", nodes: ["building_blocks"], column: "Opex", opens: { topic: "opex", step: 2 },
    detail: "The priced share of operating costs, recovered year by year." },
  { id: "bb_depreciation", stage: "blocks", row: 2.5, label: "Depreciation", sub: "Less revaluation", nodes: ["building_blocks"], column: "Depreciation", opens: { topic: "capexAllocation", step: 4 },
    detail: "The return of capital: the asset base's depreciation for the year, less its revaluation gain so inflation is not paid for twice." },
  { id: "bb_return", stage: "blocks", row: 3.5, label: "Return on capital", sub: "WACC × asset base", nodes: ["building_blocks"], column: "Return on capital", opens: { topic: "wacc", step: 1 },
    detail: "The return on capital: the allowed return (WACC) times the opening value of the priced asset base." },
  { id: "bb_tax", stage: "blocks", row: 4.5, label: "Tax", sub: "On the return earned", nodes: ["building_blocks"], column: "Tax", opens: { topic: "revenue", step: 1 },
    detail: "The tax the airport pays on the return, after tax depreciation and any tax losses carried forward." },
  { id: "bb_other", stage: "blocks", row: 5.5, label: "Less other revenue", sub: "Netted off", nodes: ["building_blocks"], column: "Other revenue", opens: { dataset: "input:other_revenue" },
    detail: "The priced share of other regulated revenue, taken off what the charges must recover." },

  // The revenue requirement.
  { id: "requirement", stage: "requirement", row: 3.5, label: "Revenue required", sub: "Sum of the blocks", key: true, nodes: ["building_blocks"], column: "Revenue requirement", opens: { topic: "revenue", step: 1 },
    detail: "Opex + depreciation − revaluation + return on capital + tax − other revenue, for each year and charge: what the charges must earn." },

  // Prices, then what they mean for airlines and the options.
  { id: "prices", stage: "prices", row: 3.5, label: "Price per charge", sub: "Smoothed over the period", key: true, nodes: ["periods", "prices", "price_path"], opens: { topic: "prices", step: 1 },
    detail: "Each charge's share of the revenue required, spread over its pricing period: the first price is set so that the present value of revenue equals the present value of the requirement, then rises each year by CPI and any tilt." },
  { id: "per_passenger", stage: "results", row: 2, label: "Per passenger", sub: "Average price", nodes: ["average_price"], opens: { topic: "prices", step: 2 },
    detail: "All aeronautical revenue divided by passengers: the simplest way to see what airlines pay." },
  { id: "build_up", stage: "results", row: 3, label: "What's in the price", sub: "Price by block", nodes: ["price_build_up"], opens: { topic: "prices", step: 3 },
    detail: "Each price split into the building blocks it pays for: how much is opex, depreciation, return and tax." },
  { id: "checks", stage: "results", row: 4, label: "Checks", sub: "Return and ComCom", nodes: ["confirmation", "comcom_checks", "horizon_checks", "residual_rab"], opens: { topic: "prices", step: 5 },
    detail: "Proof that the prices earn exactly the allowed return over each period, how the model's treatments line up with ComCom's disclosure checks, and warnings where the forecast horizon falls short." },

  { id: "options", stage: "results", row: 5, label: "Options compared", sub: "Versions side by side", nodes: ["comparison"], opens: { dataset: "comparison" },
    detail: "Each version's prices and revenue against its base: what a different plan, forecast or rate does to what airlines pay." },
];

/** The arrows: each one is a path the engine's numbers take (checked against the engine's own dependencies). */
export const FLOW_EDGES: readonly FlowEdge[] = [
  { from: "traffic", to: "volumes" },
  { from: "capex", to: "asset_base" },
  { from: "assets", to: "asset_base" },
  { from: "asset_base", to: "allocation" },
  { from: "opex", to: "allocation" },
  { from: "other_revenue", to: "allocation" },
  { from: "allocators", to: "allocation" },
  { from: "allocation", to: "bb_opex" },
  { from: "allocation", to: "bb_depreciation" },
  { from: "allocation", to: "bb_return" },
  { from: "allocation", to: "bb_tax" },
  { from: "allocation", to: "bb_other" },
  { from: "rates", to: "bb_return" },
  { from: "rates", to: "bb_tax" },
  { from: "bb_opex", to: "requirement" },
  { from: "bb_depreciation", to: "requirement" },
  { from: "bb_return", to: "requirement" },
  { from: "bb_tax", to: "requirement" },
  { from: "bb_other", to: "requirement" },
  { from: "requirement", to: "prices" },
  { from: "volumes", to: "prices" },
  { from: "prices", to: "per_passenger" },
  { from: "prices", to: "build_up" },
  { from: "prices", to: "checks" },
  { from: "prices", to: "options" },
];

export function flowBox(id: string): FlowBox {
  return FLOW_BOXES.find((b) => b.id === id)!;
}

/** The page address a box opens: a story step (`st:<tab>:<step>`) or a dataset under Explore (`ds:<node>`). */
export function flowTab(link: FlowLink): string {
  return "dataset" in link ? `ds:${link.dataset}` : storyTab(link.topic, link.step);
}

/** What a click opens, in words ("Capex: Investment"). */
export function opensLabel(link: FlowLink, title: (node: string) => string): string {
  if ("dataset" in link) return `${title(link.dataset)} (Explore)`;
  const t = topic(link.topic);
  return `${t.name}: ${t.steps[link.step - 1]!.short}`;
}

/** Every box upstream and downstream of one box, itself included: what a hover lights up. */
export function connected(id: string): Set<string> {
  const out = new Set([id]);
  const walk = (at: string, dir: "from" | "to") => {
    for (const e of FLOW_EDGES) {
      const [a, b] = dir === "to" ? [e.from, e.to] : [e.to, e.from];
      if (a === at && !out.has(b)) { out.add(b); walk(b, dir); }
    }
  };
  walk(id, "to");
  walk(id, "from");
  return out;
}

/** The boxes one box feeds, and the boxes that feed it. */
export function neighbours(id: string): { feeds: FlowBox[]; from: FlowBox[] } {
  return {
    feeds: FLOW_EDGES.filter((e) => e.from === id).map((e) => flowBox(e.to)),
    from: FLOW_EDGES.filter((e) => e.to === id).map((e) => flowBox(e.from)),
  };
}

// Layout for the page diagram, in SVG units.
export const BOX_W = 148;
export const BOX_H = 50;
const GAP_X = 52;
const GAP_Y = 14;
const TOP = 34;

export interface FlowLayout {
  width: number;
  height: number;
  stages: { id: StageId; name: string; x: number }[];
  boxes: (FlowBox & { x: number; y: number })[];
  edges: (FlowEdge & { path: string })[];
}

/**
 * Where everything sits: one column per stage, each box on its row. An arrow is a curve across the gap before its end
 * box; one that skips stages first runs straight along its start box's row, which the rows keep clear of other boxes.
 */
export function flowLayout(): FlowLayout {
  const col = (b: FlowBox) => FLOW_STAGES.findIndex((s) => s.id === b.stage);
  const place = (b: FlowBox) => ({ x: col(b) * (BOX_W + GAP_X), y: TOP + b.row * (BOX_H + GAP_Y) });
  const boxes = FLOW_BOXES.map((b) => ({ ...b, ...place(b) }));
  const at = new Map(boxes.map((b) => [b.id, b]));
  const edges = FLOW_EDGES.map((e) => {
    const a = at.get(e.from)!;
    const b = at.get(e.to)!;
    const y1 = a.y + BOX_H / 2;
    const y2 = b.y + BOX_H / 2;
    const x2 = b.x;
    const x1 = x2 - GAP_X;
    const c = GAP_X / 2;
    const run = a.x + BOX_W < x1 ? `H${x1} ` : "";
    return { ...e, path: `M${a.x + BOX_W},${y1} ${run}C${x1 + c},${y1} ${x2 - c},${y2} ${x2},${y2}` };
  });
  return {
    width: FLOW_STAGES.length * BOX_W + (FLOW_STAGES.length - 1) * GAP_X,
    height: Math.max(...boxes.map((b) => b.y + BOX_H)) + 10,
    stages: FLOW_STAGES.map((st, i) => ({ id: st.id, name: st.name, x: i * (BOX_W + GAP_X) })),
    boxes,
    edges,
  };
}

/** The chain as a Mermaid flowchart, one subgraph per stage, for the docs (UI-FLOW-004). */
export function flowMermaid(): string {
  const lines = ["flowchart LR"];
  for (const s of FLOW_STAGES) {
    lines.push(`  subgraph stage_${s.id}[${s.name}]`);
    for (const b of FLOW_BOXES.filter((x) => x.stage === s.id)) lines.push(`    ${b.id}[${b.label}]`);
    lines.push("  end");
  }
  for (const e of FLOW_EDGES) lines.push(`  ${e.from} --> ${e.to}`);
  return lines.join("\n");
}
