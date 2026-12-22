/**
 * Home (UI-HOME-001 to 003): the model as building blocks. Costs and assets make the revenue
 * needed, which with passengers makes prices. The pricing choices and the pages to compare and share sit in two bands below. Each
 * box is an icon and a name that opens its page. Positions are on a 1376 by 616 grid. Pure, so every link can be checked
 * without a browser.
 */
import { storyTab, type ScreenPage, type TopicId } from "./story.js";

export type HomeBandId = "inputs" | "out" | "choices" | "compare";
export type HomeKind = "card" | "pill" | "round" | "disc";
export type HomeTone = "blue" | "teal" | "solid" | "amber" | "lilac";
export type HomeLink = { topic: TopicId; step?: number } | { page: ScreenPage };

export interface HomeArea { x: number; y: number; w: number; h: number }

export interface HomeBox extends HomeArea {
  id: string;
  band: HomeBandId;
  kind: HomeKind;
  tone: HomeTone;
  label: string;
  /** The icon's drawing, inside a 48 by 48 view. */
  icon: string;
  opens: HomeLink;
}

export const HOME_GRID = { w: 1376, h: 616 };

/** The bands, named for screen readers only; the bottom two have a ground. */
export const HOME_BANDS: readonly { id: HomeBandId; label: string; area?: HomeArea }[] = [
  { id: "inputs", label: "What goes in" },
  { id: "out", label: "What comes out" },
  { id: "choices", label: "Pricing choices", area: { x: 0, y: 480, w: 840, h: 136 } },
  { id: "compare", label: "Compare and share", area: { x: 864, y: 480, w: 512, h: 136 } },
];

export const HOME_BOXES: readonly HomeBox[] = [
  { id: "opex", band: "inputs", kind: "card", tone: "blue", label: "Operating costs", x: 16, y: 10, w: 220, h: 72, opens: { topic: "opex" }, icon: '<circle cx="24" cy="24" r="16"/><path d="M29 18c-1-2-3-3-5-3-3 0-5 2-5 4s2 3 5 4 5 2 5 4-2 4-5 4c-2 0-4-1-5-3M24 12v3M24 33v3"/>' },
  { id: "escalators", band: "inputs", kind: "pill", tone: "blue", label: "Escalators", x: 16, y: 94, w: 134, h: 28, opens: { topic: "escalators" }, icon: '<path d="M6 40h9v-9h9v-9h9v-9h9"/><path d="M8 24L22 10M13 9h10v10"/>' },
  // The allocators are read as the pool split: where each pool sends its costs.
  { id: "allocators", band: "inputs", kind: "pill", tone: "blue", label: "Opex allocators", x: 154, y: 94, w: 134, h: 28, opens: { topic: "allocation", step: 2 }, icon: '<circle cx="10" cy="24" r="5"/><circle cx="38" cy="10" r="5"/><circle cx="38" cy="38" r="5"/><path d="M15 22l18-10M15 26l18 10"/>' },
  // The asset base page opens on what is owned today here, and on its roll-forward from the Asset base box.
  { id: "existing", band: "inputs", kind: "card", tone: "blue", label: "Existing assets", x: 16, y: 180, w: 220, h: 72, opens: { topic: "assets", step: 1 }, icon: '<path d="M6 42h36M10 42V20l14-10 14 10v22"/><path d="M18 42V28h12v14M18 22h12"/>' },
  { id: "remainingLives", band: "inputs", kind: "pill", tone: "blue", label: "Remaining lives", x: 16, y: 262, w: 150, h: 28, opens: { topic: "remainingLives" }, icon: '<path d="M12 6h24M12 42h24M15 6c0 10 18 12 18 18S15 32 15 42M33 6c0 10-18 12-18 18s18 8 18 18"/>' },
  { id: "assetAllocation", band: "inputs", kind: "pill", tone: "blue", label: "Asset allocation", x: 16, y: 298, w: 150, h: 28, opens: { topic: "capexAllocation" }, icon: '<path d="M24 6a18 18 0 1 0 18 18H24z"/><path d="M30 4a16 16 0 0 1 14 14H30z"/>' },
  { id: "capex", band: "inputs", kind: "card", tone: "blue", label: "Capital plan", x: 16, y: 350, w: 220, h: 72, opens: { topic: "capex" }, icon: '<rect x="9" y="9" width="30" height="34" rx="3"/><path d="M18 5h12v8H18zM17 35v-7M24 35V20M31 35v-11"/>' },
  { id: "projects", band: "inputs", kind: "pill", tone: "blue", label: "Building projects", x: 16, y: 432, w: 150, h: 28, opens: { topic: "projects" }, icon: '<path d="M8 42h32M14 42V10h4v32M18 10h22l-6 6M14 10L8 16"/><path d="M34 16v8"/><rect x="30" y="24" width="8" height="6"/>' },
  { id: "usefulLives", band: "inputs", kind: "pill", tone: "blue", label: "Useful lives", x: 172, y: 432, w: 120, h: 28, opens: { topic: "usefulLives" }, icon: '<circle cx="24" cy="24" r="18"/><path d="M24 12v12l8 6"/>' },
  { id: "assets", band: "inputs", kind: "card", tone: "teal", label: "Asset base", x: 280, y: 265, w: 220, h: 72, opens: { topic: "assets", step: 2 }, icon: '<path d="M24 6l18 9-18 9-18-9zM6 24l18 9 18-9M6 33l18 9 18-9"/>' },
  { id: "revaluation", band: "inputs", kind: "pill", tone: "teal", label: "Revaluation", x: 280, y: 349, w: 134, h: 28, opens: { topic: "revaluation" }, icon: '<path d="M6 36l12-12 8 8 16-20M30 12h12v12"/>' },
  { id: "depreciation", band: "inputs", kind: "pill", tone: "teal", label: "Depreciation", x: 418, y: 349, w: 134, h: 28, opens: { topic: "depreciation" }, icon: '<path d="M6 12l12 12 8-8 16 20M30 36h12V24"/>' },
  { id: "disposals", band: "inputs", kind: "pill", tone: "teal", label: "Disposals", x: 280, y: 387, w: 134, h: 28, opens: { topic: "disposals" }, icon: '<path d="M22 8H8v32h14M18 24h24M32 14l10 10-10 10"/>' },
  { id: "passengers", band: "inputs", kind: "card", tone: "blue", label: "Passengers", x: 620, y: 10, w: 220, h: 72, opens: { topic: "traffic" }, icon: '<circle cx="24" cy="12" r="6"/><path d="M12 42v-8a12 12 0 0 1 24 0v8"/><path d="M34 20l8-4M42 16l-2 6"/>' },
  { id: "revenue", band: "out", kind: "card", tone: "teal", label: "Revenue needed", x: 620, y: 189, w: 220, h: 72, opens: { topic: "revenue" }, icon: '<path d="M8 40h32"/><rect x="11" y="26" width="6" height="14"/><rect x="21" y="18" width="6" height="22"/><rect x="31" y="10" width="6" height="30"/>' },
  { id: "prices", band: "out", kind: "round", tone: "solid", label: "Prices", x: 956, y: 125, w: 200, h: 200, opens: { topic: "prices" }, icon: '<path d="M6 24L24 6h16v16L22 40z"/><circle cx="32" cy="14" r="3"/>' },
  { id: "pack", band: "out", kind: "card", tone: "lilac", label: "Pack", x: 1216, y: 189, w: 150, h: 72, opens: { page: "keycharts" }, icon: '<rect x="6" y="8" width="36" height="24" rx="2"/><path d="M24 32v8M16 42h16M12 26l8-8 6 6 10-10"/>' },
  { id: "wacc", band: "choices", kind: "card", tone: "amber", label: "Return allowed", x: 45, y: 512, w: 220, h: 72, opens: { topic: "wacc" }, icon: '<path d="M12 36L36 12"/><circle cx="15" cy="15" r="5"/><circle cx="33" cy="33" r="5"/>' },
  { id: "pricings", band: "choices", kind: "card", tone: "amber", label: "Pricing options", x: 310, y: 512, w: 220, h: 72, opens: { page: "versions" }, icon: '<path d="M8 14h32M8 24h32M8 34h32"/><circle cx="16" cy="14" r="4" fill="#fff"/><circle cx="32" cy="24" r="4" fill="#fff"/><circle cx="22" cy="34" r="4" fill="#fff"/>' },
  { id: "periods", band: "choices", kind: "card", tone: "amber", label: "Pricing periods", x: 575, y: 512, w: 220, h: 72, opens: { page: "periods" }, icon: '<rect x="6" y="10" width="36" height="32" rx="3"/><path d="M6 20h36M16 6v8M32 6v8M14 28h6M28 28h6M14 35h6"/>' },
  { id: "changes", band: "compare", kind: "disc", tone: "lilac", label: "What changed", x: 895, y: 501, w: 150, h: 94, opens: { topic: "changes" }, icon: '<path d="M6 38h8V24h8v-8h8v-6h8v28"/><path d="M6 38h36"/>' },
  { id: "whatif", band: "compare", kind: "disc", tone: "lilac", label: "What if", x: 1045, y: 501, w: 150, h: 94, opens: { page: "whatif" }, icon: '<path d="M17 17a7 7 0 1 1 10 6c-2 1-3 2-3 5"/><circle cx="24" cy="36" r="1.5" fill="currentColor"/><circle cx="24" cy="24" r="19"/>' },
  { id: "airports", band: "compare", kind: "disc", tone: "lilac", label: "Other airports", x: 1195, y: 501, w: 150, h: 94, opens: { page: "airports" }, icon: '<path d="M24 6l4 14 14 4-14 4-4 14-4-14-14-4 14-4z"/>' },
];

/** The arrows, each with its line on the grid; costs and assets bracket into the revenue needed together. */
export const HOME_ARROWS: readonly { from: readonly string[]; to: string; path: string; tone?: "amber" }[] = [
  { from: ["existing", "capex"], to: "assets", path: "M240 216H250Q258 216 258 224V378Q258 386 250 386H240M258 301H275" },
  { from: ["opex", "assets"], to: "revenue", path: "M240 46H514Q532 46 532 64V283Q532 301 514 301H504M532 225H615" },
  { from: ["revenue"], to: "prices", path: "M844 225H935" },
  { from: ["passengers"], to: "prices", path: "M844 46H1034Q1056 46 1056 68V104" },
  { from: ["wacc"], to: "revenue", tone: "amber", path: "M155 508V478Q155 470 163 470H708Q730 470 730 448V267" },
  // Along the top of the pricing choices, up between the two bottom bands and into the foot of prices.
  { from: ["pricings", "periods"], to: "prices", tone: "amber", path: "M685 508V496M420 508V504Q420 496 428 496H844Q852 496 852 488V462Q852 440 874 440H1034Q1056 440 1056 418V347" },
  { from: ["prices"], to: "pack", path: "M1176 225H1211" },
];

/** The tab a box opens. */
export function homeTab(link: HomeLink): string {
  return "topic" in link ? storyTab(link.topic, link.step ?? 1) : link.page;
}
