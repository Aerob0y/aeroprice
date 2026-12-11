/** Saved pricing assumptions for a version. Absent keys inherit from its parent or model settings. */
import { z } from "zod";

export const PricingAssumptions = z.object({
  cashFlowTiming: z.enum(["mid-year", "end-year", "days"]).optional(),
  priceEscalation: z.enum(["CPI", "Flat"]).optional(),
  pricingPeriods: z.string().min(1).optional(),
  revenueDaysBeforeYearEnd: z.number().int().min(0).max(364).optional(),
  expenditureDaysBeforeYearEnd: z.number().int().min(0).max(364).optional(),
}).strict();
export type PricingAssumptions = z.infer<typeof PricingAssumptions>;

export const Scenario = z.object({ pricing: PricingAssumptions.default({}) }).strict();
export type Scenario = z.infer<typeof Scenario>;

export interface EffectiveScenario {
  /** Original version selected for each versioned dataset, or shared for an unversioned dataset. */
  datasets: Record<string, string>;
  /** Effective convention values and where the explicit choice came from. */
  pricing: Record<string, { value: string | number; source: string }>;
  /** Common values shared by every scenario in the model. */
  common: Record<string, string | number | boolean>;
}
