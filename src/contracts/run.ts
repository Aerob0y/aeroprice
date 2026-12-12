/**
 * Contract: run request for a mixed state.
 * A mix prices the model with every dataset from one base version except the
 * datasets named in `from`, which come from the version given for each. For
 * example `{ base: "Board", from: { traffic: "High pax" } }` is Board's model
 * with High pax traffic. Results of a mixed run carry the mix's label in place of
 * the version, so they can sit beside normal results.
 */
import { z } from "zod";
import { PricingAssumptions, type EffectiveScenario } from "./scenario.js";
import type { ModelState } from "./state.js";
import type { Table } from "./table.js";

const DECIMAL = /^[+-]?\d+(\.\d+)?$/;

/**
 * A decision switch changed on its own ("Try the alternative"): every parameter row of the mixed state named in
 * `names` (each name also matching `<name>: <anything>` and `<name> <anything>`) is taken out, then the matching
 * rows of version `from` (resolved with inheritance) are put in, then each of `values` is set as one undated row.
 * Values are exact decimal strings.
 */
export const RunSwitch = z
  .object({
    names: z.array(z.string().min(1)).min(1),
    from: z.string().min(1).optional(),
    values: z.record(z.string().min(1), z.string().regex(DECIMAL)).default({}),
  })
  .strict();
export type RunSwitch = z.input<typeof RunSwitch>;

/**
 * A capex what-if edit (issue #52): every capex row whose `column` ("Group" or "Project") equals `name` is removed,
 * or has its spend and commissioning dates moved by `shiftYears` whole years and its Amount times `scale` (an exact
 * decimal string, "0.5" is half). Edits apply in order to the resolved capex of the mix.
 */
export const CapexEdit = z
  .object({
    column: z.enum(["Group", "Project"]),
    name: z.string().min(1),
    shiftYears: z.number().int().optional(),
    scale: z.string().regex(DECIMAL).optional(),
    remove: z.boolean().optional(),
  })
  .strict();
export type CapexEdit = z.infer<typeof CapexEdit>;

/** A capex edit in words, e.g. "Terminal +1y x0.5" or "1.1.01 Runway removed". */
export function capexEditLabel(e: CapexEdit): string {
  if (e.remove) return `${e.name} removed`;
  const parts = [e.shiftYears ? `${e.shiftYears > 0 ? "+" : ""}${e.shiftYears}y` : "", e.scale !== undefined ? `x${e.scale}` : ""].filter(Boolean);
  return [e.name, ...(parts.length ? parts : ["unchanged"])].join(" ");
}

export const RunMix = z.object({
  /** The version every dataset comes from unless `from` names it. */
  base: z.string().min(1),
  /** Dataset name to the version it is taken from instead. */
  from: z.record(z.string().min(1), z.string().min(1)).default({}),
  /** Name for the mix's results. Defaults to `mixLabel`. */
  label: z.string().min(1).optional(),
  /** Explicit convention overrides for this run, after the base scenario. */
  pricing: PricingAssumptions.optional(),
  /** One decision switch changed and nothing else (CALC-SWITCH-001). */
  switch: RunSwitch.optional(),
  /**
   * Sensitivity shifts on the mixed state, as exact decimal strings: `wacc` and `cpi` are added to every WACC and CPI
   * parameter row (0.01 is one percentage point), `traffic` scales every traffic volume by (1 + traffic), so -0.1 is
   * 10% less traffic. Absent means unchanged.
   */
  shift: z
    .object({
      wacc: z.string().regex(DECIMAL).optional(),
      cpi: z.string().regex(DECIMAL).optional(),
      traffic: z.string().regex(DECIMAL).optional(),
    })
    .strict()
    .optional(),
  /** Capex what-if edits on the mixed state (CALC-WHATIF-001); absent or empty means the capex is unchanged. */
  capex: z.array(CapexEdit).optional(),
});
export type RunMix = z.input<typeof RunMix>;

/**
 * The label of a mix: the base version, then each dataset taken from another version, by dataset name, e.g.
 * "Board + traffic from High pax". A mix with nothing taken from another version is labelled with the base alone.
 */
export function mixLabel(mix: RunMix): string {
  const m = RunMix.parse(mix);
  if (m.label) return m.label;
  const swaps = Object.keys(m.from)
    .sort()
    .filter((d) => m.from[d] !== m.base)
    .map((d) => `${d} from ${m.from[d]}`);
  const pricing = Object.keys(m.pricing ?? {}).sort().map((key) => `${key}=${String(m.pricing![key as keyof typeof m.pricing])}`);
  const sw = m.switch ? [m.switch.from ? `${m.switch.names.join(", ")} from ${m.switch.from}` : "", ...Object.keys(m.switch.values).sort().map((k) => `${k} ${m.switch!.values[k]!}`)].filter(Boolean) : [];
  const shifts = (["wacc", "cpi", "traffic"] as const).filter((k) => m.shift?.[k] !== undefined).map((k) => `${k} ${m.shift![k]!.startsWith("-") ? "" : "+"}${m.shift![k]!}`);
  const capex = (m.capex ?? []).map(capexEditLabel);
  return [m.base, ...swaps, ...pricing, ...shifts, ...capex, ...sw].join(" + ");
}

/**
 * Turns a model state and a mix into a state holding the one version `label`, each versioned dataset resolved
 * from the version the mix takes it from. Calculation provides it, because it owns version inheritance.
 */
export type MixState = (state: ModelState, mix: RunMix, label: string) => ModelState;

/** The result of a mixed run. */
export interface MixedRun {
  label: string;
  mix: RunMix;
  scenario: EffectiveScenario;
  /** One result Table per node that has one; version columns hold `label`. */
  results: Record<string, Table>;
  /** Nodes that failed, with the message. */
  errors: Record<string, string>;
}
