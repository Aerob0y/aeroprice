/**
 * The shown scenario's pricing periods, for every chart by year to shade behind its data, each with its last
 * year (UI-NEXT-008). Null,
 * where a chart's own choice is not to shade, leaves it plain.
 */
import { createContext } from "react";

export const PeriodsContext = createContext<readonly { period: string; at: string; to?: string }[] | null>(null);
