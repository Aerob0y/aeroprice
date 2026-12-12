/**
 * Contract: daily government bond yields, as read from the Reserve Bank's B2 table (Inputs) and used by the WACC
 * calculator (Calculation). Dates are ISO strings; yields are percent text exactly as published.
 */

/** One bond's yield (% a year, semi-annual, as published) on one day. */
export interface BondYield {
  /** Maturity, an ISO date. */
  maturity: string;
  /** Yield in percent, e.g. "4.23". */
  yield: string;
}

export interface YieldDay {
  date: string;
  bonds: readonly BondYield[];
}
