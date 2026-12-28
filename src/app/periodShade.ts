/**
 * The shown scenario's pricing periods, for every chart by year to shade behind its data (UI-NEXT-008). The new look
 * gives them, each with its last year; null, as in the current look or where a chart's own choice is not to shade, leaves charts plain.
 */
import { createContext, useContext } from "react";

export const PeriodsContext = createContext<readonly { period: string; at: string; to?: string }[] | null>(null);

/** True on a page of the new look. */
export const useNewLook = (): boolean => useContext(PeriodsContext) !== null;
