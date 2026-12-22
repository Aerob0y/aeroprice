/**
 * Home (UI-HOME-001 to 003): the model as a flow of boxes, everything typed in (the airline share and the pricing
 * choices too) on one ground, then what comes out; each box an icon and a name that opens its page. Positions are on a 1376 by 604 grid. Pure, so every link
 * can be checked without a browser.
 */
import { storyTab, type ScreenPage, type TopicId } from "./story.js";

export type HomeBandId = "inputs" | "out" | "compare";
export type HomeGroupId = "share" | "choices";
export type HomeLink = { topic: TopicId } | { page: ScreenPage };

export interface HomeBox {
  id: string;
  band: HomeBandId;
  /** A named group inside the band. */
  group?: HomeGroupId;
  label: string;
  /** Left and top edges on the grid; a box is HOME_BOX in size unless it is small. */
  x: number;
  y: number;
  w?: number;
  small?: boolean;
  /** The icon's drawing, inside a 48 by 48 view. */
  icon: string;
  opens: HomeLink;
}

export interface HomeArea { x: number; y: number; w: number; h: number }
export interface HomeLabel { label: string; x: number; y: number }
export interface HomeBand extends HomeLabel {
  id: HomeBandId;
  /** The rectangles that together make the band's ground. */
  areas: readonly HomeArea[];
  groups?: readonly (HomeLabel & { id: HomeGroupId })[];
}

export const HOME_GRID = { w: 1376, h: 604 };
export const HOME_BOX = { w: 184, h: 88 };
export const HOME_SMALL_H = 34;
export const homeSize = (b: HomeBox) => ({ w: b.w ?? HOME_BOX.w, h: b.small ? HOME_SMALL_H : HOME_BOX.h });

/** The panel behind the small boxes that feed the existing assets, joined to them by one arrow. */
export const HOME_DETAIL = {
  area: { x: 226, y: 370, w: 444, h: 86 }, into: "assets", path: "M340 370V344",
  boxes: ["revaluation", "depreciation", "disposals", "usefulLives", "remainingLives"],
};

export const HOME_BANDS: readonly HomeBand[] = [
  {
    id: "inputs", label: "What goes in", x: 16, y: 6,
    // The airline share and the pricing choices are typed in too (Michael 2026-12-22), so one ground holds them all.
    areas: [{ x: 0, y: 0, w: 680, h: 604 }, { x: 0, y: 464, w: 1144, h: 140 }],
    groups: [{ id: "share", label: "Airline share", x: 480, y: 122 }, { id: "choices", label: "Pricing choices", x: 16, y: 476 }],
  },
  { id: "out", label: "What comes out", x: 712, y: 122, areas: [{ x: 696, y: 118, w: 448, h: 138 }] },
  { id: "compare", label: "Compare and share", x: 1176, y: 122, areas: [{ x: 1160, y: 118, w: 216, h: 486 }] },
];

const PIE = '<path d="M24 6a18 18 0 1 0 18 18H24z"/><path d="M30 4a16 16 0 0 1 14 14H30z"/>';

export const HOME_BOXES: readonly HomeBox[] = [
  { id: "passengers", band: "inputs", label: "Passengers", x: 16, y: 24, opens: { topic: "traffic" }, icon: '<circle cx="24" cy="12" r="6"/><path d="M12 42v-8a12 12 0 0 1 24 0v8"/><path d="M34 20l8-4M42 16l-2 6"/>' },
  { id: "opex", band: "inputs", label: "Operating costs", x: 16, y: 144, opens: { topic: "opex" }, icon: '<circle cx="24" cy="24" r="16"/><path d="M29 18c-1-2-3-3-5-3-3 0-5 2-5 4s2 3 5 4 5 2 5 4-2 4-5 4c-2 0-4-1-5-3M24 12v3M24 33v3"/>' },
  { id: "capex", band: "inputs", label: "Capital plan", x: 16, y: 248, opens: { topic: "capex" }, icon: '<rect x="9" y="9" width="30" height="34" rx="3"/><path d="M18 5h12v8H18zM17 35v-7M24 35V20M31 35v-11"/>' },
  { id: "projects", band: "inputs", label: "Building projects", x: 16, y: 376, w: 184, small: true, opens: { topic: "projects" }, icon: '<path d="M8 42h32M14 42V10h4v32M18 10h22l-6 6M14 10L8 16"/><path d="M34 16v8"/><rect x="30" y="24" width="8" height="6"/>' },
  { id: "assets", band: "inputs", label: "Existing assets", x: 248, y: 248, opens: { topic: "assets" }, icon: '<path d="M6 42h36M10 42V20l14-10 14 10v22"/><path d="M18 42V28h12v14M18 22h12"/>' },
  { id: "revaluation", band: "inputs", label: "Revaluation", x: 232, y: 376, w: 140, small: true, opens: { topic: "revaluation" }, icon: '<path d="M6 36l12-12 8 8 16-20M30 12h12v12"/>' },
  { id: "depreciation", band: "inputs", label: "Depreciation", x: 378, y: 376, w: 140, small: true, opens: { topic: "depreciation" }, icon: '<path d="M6 12l12 12 8-8 16 20M30 36h12V24"/>' },
  { id: "disposals", band: "inputs", label: "Disposals", x: 524, y: 376, w: 140, small: true, opens: { topic: "disposals" }, icon: '<path d="M22 8H8v32h14M18 24h24M32 14l10 10-10 10"/>' },
  { id: "usefulLives", band: "inputs", label: "Useful lives", x: 232, y: 416, w: 213, small: true, opens: { topic: "usefulLives" }, icon: '<circle cx="24" cy="24" r="18"/><path d="M24 12v12l8 6"/>' },
  { id: "remainingLives", band: "inputs", label: "Remaining lives", x: 451, y: 416, w: 213, small: true, opens: { topic: "remainingLives" }, icon: '<path d="M12 6h24M12 42h24M15 6c0 10 18 12 18 18S15 32 15 42M33 6c0 10-18 12-18 18s18 8 18 18"/>' },
  { id: "opexAllocation", band: "inputs", group: "share", label: "Opex allocation", x: 480, y: 144, opens: { topic: "allocation" }, icon: PIE },
  { id: "assetAllocation", band: "inputs", group: "share", label: "Asset allocation", x: 480, y: 248, opens: { topic: "capexAllocation" }, icon: PIE },
  { id: "revenue", band: "out", label: "Revenue needed", x: 712, y: 144, opens: { topic: "revenue" }, icon: '<path d="M8 40h32"/><rect x="11" y="26" width="6" height="14"/><rect x="21" y="18" width="6" height="22"/><rect x="31" y="10" width="6" height="30"/>' },
  { id: "prices", band: "out", label: "Prices", x: 944, y: 144, opens: { topic: "prices" }, icon: '<path d="M6 24L24 6h16v16L22 40z"/><circle cx="32" cy="14" r="3"/>' },
  { id: "pricings", band: "inputs", group: "choices", label: "Pricing options", x: 16, y: 500, opens: { page: "versions" }, icon: '<path d="M8 14h32M8 24h32M8 34h32"/><circle cx="16" cy="14" r="4" fill="#fff"/><circle cx="32" cy="24" r="4" fill="#fff"/><circle cx="22" cy="34" r="4" fill="#fff"/>' },
  { id: "wacc", band: "inputs", group: "choices", label: "Return allowed", x: 712, y: 500, opens: { topic: "wacc" }, icon: '<path d="M12 36L36 12"/><circle cx="15" cy="15" r="5"/><circle cx="33" cy="33" r="5"/>' },
  { id: "periods", band: "inputs", group: "choices", label: "Pricing periods", x: 944, y: 500, opens: { page: "periods" }, icon: '<rect x="6" y="10" width="36" height="32" rx="3"/><path d="M6 20h36M16 6v8M32 6v8M14 28h6M28 28h6M14 35h6"/>' },
  { id: "changes", band: "compare", label: "What changed", x: 1176, y: 144, opens: { topic: "changes" }, icon: '<path d="M6 38h8V24h8v-8h8v-6h8v28"/><path d="M6 38h36"/>' },
  { id: "whatif", band: "compare", label: "What if…", x: 1176, y: 263, opens: { page: "whatif" }, icon: '<path d="M17 17a7 7 0 1 1 10 6c-2 1-3 2-3 5"/><circle cx="24" cy="36" r="1.5" fill="currentColor"/><circle cx="24" cy="24" r="19"/>' },
  { id: "airports", band: "compare", label: "Other airports", x: 1176, y: 381, opens: { page: "airports" }, icon: '<path d="M24 6l4 14 14 4-14 4-4 14-4-14-14-4 14-4z"/>' },
  { id: "pack", band: "compare", label: "Your pack", x: 1176, y: 500, opens: { page: "keycharts" }, icon: '<rect x="6" y="8" width="36" height="24" rx="2"/><path d="M24 32v8M16 42h16M12 26l8-8 6 6 10-10"/>' },
];

/** The arrows between boxes, each with its line on the grid. The Compare and share boxes are joined to nothing. */
export const HOME_ARROWS: readonly { from: string; to: string; path: string; plain?: boolean }[] = [
  { from: "passengers", to: "prices", path: "M200 68H1036V136" },
  { from: "opex", to: "opexAllocation", path: "M200 188H472" },
  { from: "opexAllocation", to: "revenue", path: "M664 188H704" },
  { from: "revenue", to: "prices", path: "M896 188H936" },
  { from: "capex", to: "assets", path: "M200 292H240" },
  // Building projects are an offshoot of the capital plan, not a step after it.
  { from: "capex", to: "projects", path: "M108 336V376", plain: true },
  { from: "assets", to: "assetAllocation", path: "M432 292H472" },
  { from: "assetAllocation", to: "revenue", path: "M664 292H773V240" },
  { from: "wacc", to: "revenue", path: "M835 500V240" },
  { from: "periods", to: "prices", path: "M1036 500V240" },
];

/** The tab a box opens. */
export function homeTab(link: HomeLink): string {
  return "topic" in link ? storyTab(link.topic, 1) : link.page;
}
