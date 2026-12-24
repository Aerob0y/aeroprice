/**
 * The shown scenario's pricing periods, for every chart by year to shade behind its data (UI-NEXT-008). The new look
 * gives them; null, as in the current look or where a chart's own choice is not to shade, leaves charts plain.
 */
import { createContext } from "react";

export const PeriodsContext = createContext<readonly { period: string; at: string }[] | null>(null);
