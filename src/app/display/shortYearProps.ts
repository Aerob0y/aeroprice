/**
 * Every element the app draws goes through here on its way to React (UI-YEAR-001), so a financial year reads FY28 on
 * every page without each page asking for it. Only text and text attributes change: what a control holds (`value`,
 * `defaultValue`) and `placeholder` stay as the model has them. An element marked `data-exact` keeps its text as it is.
 */
import { Fragment } from "react";
import { shortYearPieces, shortYears } from "../../graphing/years.js";

const TEXT_ATTRIBUTES = ["title", "aria-label", "aria-valuetext", "alt", "label"] as const;

type Props = Record<string, unknown>;

export function shortYearProps(type: unknown, props: unknown): unknown {
  if ((typeof type !== "string" && type !== Fragment) || !props || typeof props !== "object") return props;
  const p = props as Props;
  if ("data-exact" in p) return props;
  const change: Props = {};
  const { children } = p;
  if (typeof children === "string") {
    const short = shortYears(children);
    if (short !== children) change.children = short;
  } else if (Array.isArray(children)) {
    const short = shortYearPieces(children);
    if (short !== children) change.children = short;
  }
  // An option with no value of its own is its text, so the full year is kept as its value.
  if (type === "option" && "children" in change && p.value === undefined) change.value = Array.isArray(children) ? children.join("") : children;
  if (typeof type === "string") {
    for (const a of TEXT_ATTRIBUTES) {
      const v = p[a];
      if (typeof v === "string" && shortYears(v) !== v) change[a] = shortYears(v);
    }
  }
  return Object.keys(change).length ? { ...p, ...change } : props;
}
