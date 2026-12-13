/**
 * Presentation mode (UI-PRES-001 to 003): the model shown to others in the airport's own look, without the controls
 * that change or reveal how it is built. Pure, so the rules can be tested without a browser.
 */
import type { Branding } from "../state/app.js";

/** The largest logo kept in the save file, in bytes. */
export const LOGO_MAX_BYTES = 200_000;
const LOGO_TYPES = ["image/png", "image/jpeg", "image/svg+xml"];

/** Why a logo file cannot be used, or null when it can. */
export function logoProblem(type: string, bytes: number): string | null {
  if (!LOGO_TYPES.includes(type)) return "Use a PNG, JPEG or SVG logo.";
  if (bytes > LOGO_MAX_BYTES) return `The logo is ${Math.ceil(bytes / 1000)} KB; use one under ${LOGO_MAX_BYTES / 1000} KB.`;
  return null;
}

/** Relative luminance of a #RRGGBB colour (WCAG). */
function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}

/** White or near-black, whichever reads better on the colour. */
export function textOn(hex: string): string {
  const l = luminance(hex);
  return (1.05) / (l + 0.05) >= (l + 0.05) / (0.05 + luminance("#222326")) ? "#FFFFFF" : "#222326";
}

/** A light tint of a colour (mixed 80% with white), for active and selected marks. */
export function tint(hex: string): string {
  return `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.2 + 255 * 0.8).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

/**
 * The page colours in presentation mode (UI-PRES-002): the top bar in the airport's primary colour with readable text
 * on it, links, active tabs and highlights in its accent colour. Colours not set keep the house style.
 */
export function brandVars(b: Branding | undefined): Record<string, string> {
  const vars: Record<string, string> = {};
  if (b?.primary) Object.assign(vars, { "--brand": b.primary, "--brand-on": textOn(b.primary) });
  if (b?.accent) Object.assign(vars, { "--accent": b.accent, "--accent-tint": tint(b.accent) });
  return vars;
}

/** The name shown in presentation mode: the branding's title, else the model's name without notes in brackets. */
export function presentedName(b: Branding | undefined, modelName: string): string {
  return b?.title?.trim() || modelName.replace(/\s*\(.*\)\s*$/, "").trim() || modelName;
}

/** What shows on screen, in presentation mode or not (UI-PRES-001). */
export interface Chrome {
  /** The Data menu: files, Input data (with its upload and Remove buttons), Settings and Audit. */
  dataMenu: boolean;
  undo: boolean;
  /** The Guided / Explore switch and Explore's dataset lists, which name results and columns as built. */
  explore: boolean;
  /** Add to Key charts, Open in Explore and Remove on Key charts. */
  chartEdits: boolean;
  /** The status bar with the model's file name and calculation time. */
  statusBar: boolean;
  /** Engine warnings for the modeller. */
  warnings: boolean;
}

export function chrome(presenting: boolean): Chrome {
  const show = !presenting;
  return { dataMenu: show, undo: show, explore: show, chartEdits: show, statusBar: show, warnings: show };
}
