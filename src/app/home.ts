/**
 * Home (UI-NEXT-003): the model as boxes that each open a page, with one graph beside them. Six big boxes, two rows of
 * three, lead into prices, each with its small ones under it; the pages to compare and share sit under the graph.
 * Positions are on a 1376 by 616 grid. Pure, so every link can be checked without a browser.
 */
import { storyTab } from "./story.js";

export type HomeBandId = "inputs" | "out" | "compare";
export type HomeKind = "card" | "pill" | "round";
export type HomeTone = "blue" | "teal" | "solid" | "plain";
/** The charts Home's one graph can show. */
export type HomeChartId = "passengers" | "costs" | "assets" | "capital" | "revenue" | "prices";

export interface HomeArea { x: number; y: number; w: number; h: number }

export interface HomeBox extends HomeArea {
  id: string;
  band: HomeBandId;
  kind: HomeKind;
  tone: HomeTone;
  label: string;
  /** The icon's drawing, inside a 48 by 48 view. */
  icon: string;
  /** The tab it opens; no two boxes open the same one (UI-SITE-002). */
  tab: string;
  /** What the graph shows while the pointer is on the box; the boxes that compare and share have none. */
  chart: HomeChartId | null;
}

export const HOME_GRID = { w: 1376, h: 616 };
/** The graph's place on the grid, right of the boxes. */
export const HOME_GRAPH: HomeArea = { x: 880, y: 4, w: 496, h: 456 };

/** The bands, named for screen readers only. */
export const HOME_BANDS: readonly { id: HomeBandId; label: string; area?: HomeArea }[] = [
  { id: "inputs", label: "What goes in" },
  { id: "out", label: "What comes out" },
  { id: "compare", label: "Compare and share", area: { x: 880, y: 480, w: 496, h: 136 } },
];

/** In reading order: where the boxes stack on a phone, each main box's small ones come right after it. */
export const HOME_BOXES: readonly HomeBox[] = [
  { id: "opex", band: "inputs", kind: "card", tone: "blue", label: "Operating costs", x: 232, y: 120, w: 190, h: 72, tab: storyTab("opex", 1), chart: "costs", icon: '<circle cx="24" cy="24" r="16"/><path d="M29 18c-1-2-3-3-5-3-3 0-5 2-5 4s2 3 5 4 5 2 5 4-2 4-5 4c-2 0-4-1-5-3M24 12v3M24 33v3"/>' },
  { id: "escalators", band: "inputs", kind: "pill", tone: "blue", label: "Escalators", x: 232, y: 198, w: 190, h: 28, tab: storyTab("escalators", 1), chart: "costs", icon: '<path d="M6 40h9v-9h9v-9h9v-9h9"/><path d="M8 24L22 10M13 9h10v10"/>' },
  // The allocators are read as the pool split: where each pool sends its costs.
  { id: "allocators", band: "inputs", kind: "pill", tone: "blue", label: "Opex allocators", x: 232, y: 232, w: 190, h: 28, tab: storyTab("allocation", 2), chart: "costs", icon: '<circle cx="10" cy="24" r="5"/><circle cx="38" cy="10" r="5"/><circle cx="38" cy="38" r="5"/><path d="M15 22l18-10M15 26l18 10"/>' },
  // The asset base page opens on what is owned today here, and on its roll-forward from the Asset base box.
  { id: "existing", band: "inputs", kind: "card", tone: "blue", label: "Existing assets", x: 8, y: 120, w: 190, h: 72, tab: storyTab("assets", 1), chart: "assets", icon: '<path d="M6 42h36M10 42V20l14-10 14 10v22"/><path d="M18 42V28h12v14M18 22h12"/>' },
  { id: "remainingLives", band: "inputs", kind: "pill", tone: "blue", label: "Remaining lives", x: 8, y: 198, w: 190, h: 28, tab: storyTab("remainingLives", 1), chart: "assets", icon: '<path d="M12 6h24M12 42h24M15 6c0 10 18 12 18 18S15 32 15 42M33 6c0 10-18 12-18 18s18 8 18 18"/>' },
  { id: "assetAllocation", band: "inputs", kind: "pill", tone: "blue", label: "Asset allocation", x: 8, y: 232, w: 190, h: 28, tab: storyTab("capexAllocation", 1), chart: "assets", icon: '<path d="M24 6a18 18 0 1 0 18 18H24z"/><path d="M30 4a16 16 0 0 1 14 14H30z"/>' },
  { id: "capex", band: "inputs", kind: "card", tone: "blue", label: "Capital plan", x: 8, y: 306, w: 190, h: 72, tab: storyTab("capex", 1), chart: "capital", icon: '<rect x="9" y="9" width="30" height="34" rx="3"/><path d="M18 5h12v8H18zM17 35v-7M24 35V20M31 35v-11"/>' },
  { id: "projects", band: "inputs", kind: "pill", tone: "blue", label: "Building projects", x: 8, y: 384, w: 190, h: 28, tab: storyTab("projects", 1), chart: "capital", icon: '<path d="M8 42h32M14 42V10h4v32M18 10h22l-6 6M14 10L8 16"/><path d="M34 16v8"/><rect x="30" y="24" width="8" height="6"/>' },
  { id: "usefulLives", band: "inputs", kind: "pill", tone: "blue", label: "Useful lives", x: 8, y: 418, w: 190, h: 28, tab: storyTab("usefulLives", 1), chart: "capital", icon: '<circle cx="24" cy="24" r="18"/><path d="M24 12v12l8 6"/>' },
  { id: "assets", band: "inputs", kind: "card", tone: "blue", label: "Asset base", x: 232, y: 306, w: 190, h: 72, tab: storyTab("assets", 2), chart: "assets", icon: '<path d="M24 6l18 9-18 9-18-9zM6 24l18 9 18-9M6 33l18 9 18-9"/>' },
  { id: "revaluation", band: "inputs", kind: "pill", tone: "blue", label: "Revaluation", x: 232, y: 384, w: 190, h: 28, tab: storyTab("revaluation", 1), chart: "assets", icon: '<path d="M6 36l12-12 8 8 16-20M30 12h12v12"/>' },
  { id: "depreciation", band: "inputs", kind: "pill", tone: "blue", label: "Depreciation", x: 232, y: 418, w: 190, h: 28, tab: storyTab("depreciation", 1), chart: "assets", icon: '<path d="M6 12l12 12 8-8 16 20M30 36h12V24"/>' },
  { id: "disposals", band: "inputs", kind: "pill", tone: "blue", label: "Disposals", x: 232, y: 452, w: 190, h: 28, tab: storyTab("disposals", 1), chart: "assets", icon: '<path d="M22 8H8v32h14M18 24h24M32 14l10 10-10 10"/>' },
  { id: "passengers", band: "inputs", kind: "card", tone: "blue", label: "Traffic", x: 456, y: 120, w: 190, h: 72, tab: storyTab("traffic", 1), chart: "passengers", icon: '<circle cx="24" cy="12" r="6"/><path d="M12 42v-8a12 12 0 0 1 24 0v8"/><path d="M34 20l8-4M42 16l-2 6"/>' },
  { id: "movements", band: "inputs", kind: "pill", tone: "blue", label: "Movements", x: 456, y: 198, w: 190, h: 28, tab: storyTab("traffic", 4), chart: "passengers", icon: '<path d="M4 28l40-14-12 26-8-10zM24 30v12"/>' },
  { id: "units", band: "inputs", kind: "pill", tone: "blue", label: "Pricing units", x: 456, y: 232, w: 190, h: 28, tab: storyTab("traffic", 6), chart: "passengers", icon: '<path d="M8 14h32v20H8zM16 14v8M24 14v11M32 14v8"/>' },
  { id: "revenue", band: "out", kind: "pill", tone: "teal", label: "Revenue needed", x: 686, y: 375, w: 170, h: 28, tab: storyTab("revenue", 1), chart: "revenue", icon: '<path d="M8 40h32"/><rect x="11" y="26" width="6" height="14"/><rect x="21" y="18" width="6" height="22"/><rect x="31" y="10" width="6" height="30"/>' },
  { id: "prices", band: "out", kind: "round", tone: "solid", label: "Prices", x: 696, y: 174, w: 150, h: 150, tab: storyTab("prices", 1), chart: "prices", icon: '<path d="M6 24L24 6h16v16L22 40z"/><circle cx="32" cy="14" r="3"/>' },
  { id: "pack", band: "compare", kind: "card", tone: "plain", label: "Pack", x: 1132, y: 554, w: 244, h: 62, tab: "keycharts", chart: null, icon: '<rect x="6" y="8" width="36" height="24" rx="2"/><path d="M24 32v8M16 42h16M12 26l8-8 6 6 10-10"/>' },
  { id: "pricings", band: "inputs", kind: "card", tone: "blue", label: "Pricing options", x: 456, y: 306, w: 190, h: 72, tab: "periods", chart: "prices", icon: '<path d="M8 14h32M8 24h32M8 34h32"/><circle cx="16" cy="14" r="4" fill="#fff"/><circle cx="32" cy="24" r="4" fill="#fff"/><circle cx="22" cy="34" r="4" fill="#fff"/>' },
  { id: "periods", band: "inputs", kind: "pill", tone: "blue", label: "Pricing periods", x: 456, y: 384, w: 190, h: 28, tab: storyTab("pricingPeriods", 1), chart: "prices", icon: '<rect x="6" y="10" width="36" height="32" rx="3"/><path d="M6 20h36M16 6v8M32 6v8M14 28h6M28 28h6M14 35h6"/>' },
  { id: "changes", band: "compare", kind: "card", tone: "plain", label: "What changed", x: 880, y: 480, w: 244, h: 62, tab: storyTab("changes", 1), chart: null, icon: '<path d="M6 38h8V24h8v-8h8v-6h8v28"/><path d="M6 38h36"/>' },
  { id: "whatif", band: "compare", kind: "card", tone: "plain", label: "What if", x: 1132, y: 480, w: 244, h: 62, tab: "whatif", chart: null, icon: '<path d="M17 17a7 7 0 1 1 10 6c-2 1-3 2-3 5"/><circle cx="24" cy="36" r="1.5" fill="currentColor"/><circle cx="24" cy="24" r="19"/>' },
  { id: "airports", band: "compare", kind: "card", tone: "plain", label: "Other airports", x: 880, y: 554, w: 244, h: 62, tab: "airports", chart: null, icon: '<path d="M24 6l4 14 14 4-14 4-4 14-4-14-14-4 14-4z"/>' },
  { id: "tilt", band: "inputs", kind: "pill", tone: "blue", label: "Tilt and wash-ups", x: 456, y: 418, w: 190, h: 28, tab: "tilt", chart: "prices", icon: '<path d="M6 40h36M6 34L40 10M31 9l10 0-2 10"/>' },
  // Last, so it follows the other two under Pricing options where the boxes stack on a phone.
  { id: "wacc", band: "inputs", kind: "pill", tone: "blue", label: "Return allowed", x: 456, y: 452, w: 190, h: 28, tab: storyTab("wacc", 1), chart: "revenue", icon: '<path d="M12 36L36 12"/><circle cx="15" cy="15" r="5"/><circle cx="33" cy="33" r="5"/>' },
];

/** Each row of three runs into prices; a line between two boxes of a row has no arrowhead. */
export const HOME_ARROWS: readonly { path: string; plain?: boolean }[] = [
  { path: "M202 156H228M426 156H452M202 342H228M426 342H452", plain: true },
  { path: "M650 342H658Q666 342 666 334V249", plain: true },
  { path: "M650 156H658Q666 156 666 164V249H676" },
];
