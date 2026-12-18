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

/** The traffic measures a what-if growth rate can set (CALC-SANDBOX-001). */
export const GROWTH_MEASURES = ["Passengers", "Movements", "MCTOW"] as const;

/**
 * A what-if growth rate (CALC-SANDBOX-001): the measure's total in financial year `fy` is the year before's times
 * (1 + `rate`), an exact decimal string ("0.03" is 3%).
 */
export const TrafficGrowth = z
  .object({
    measure: z.enum(GROWTH_MEASURES),
    fy: z.number().int(),
    rate: z.string().regex(DECIMAL),
  })
  .strict();
export type TrafficGrowth = z.infer<typeof TrafficGrowth>;

/**
 * A test project (CALC-SANDBOX-002): capex that is not in the model, added to a what-if only. Amounts are exact decimal
 * strings in the capex dataset's unit, spent in the financial years given and commissioned at the end of
 * `commissioningFY`. `lifeYears` replaces the asset class's life for this project alone; `pool` is the cost pool the
 * allocation tree takes it from; `opexAYear`, `opexEscalator` and `revaluation` are its projects-file assumptions
 * (CALC-SANDBOX-003).
 */
export const TestProject = z
  .object({
    project: z.string().min(1),
    classGroup: z.string().min(1),
    assetClass: z.string().min(1),
    lifeYears: z.number().int().positive().optional(),
    pool: z.string().min(1).optional(),
    commissioningFY: z.number().int(),
    spend: z.array(z.object({ fy: z.number().int(), amount: z.string().regex(DECIMAL) }).strict()).min(1),
    /** Opex the project adds a year from the year after commissioning (CALC-PROJ-003), in the opex unit. */
    opexAYear: z.string().regex(DECIMAL).optional(),
    /** The escalator its opex grows by; blank follows its pool's opex forecast. */
    opexEscalator: z.string().min(1).optional(),
    /** Its own revaluation index ("None" for none); absent revalues it as its class. */
    revaluation: z.string().min(1).optional(),
  })
  .strict();
export type TestProject = z.infer<typeof TestProject>;

/**
 * The parts of the model an isolate can narrow (CALC-ISO-001): four inputs whose rows are kept or dropped, and two
 * building blocks that are kept or dropped per asset line.
 */
export const ISOLATE_PARTS = ["opex", "capex", "assets", "other_revenue", "depreciation", "revaluation"] as const;
export type IsolatePart = (typeof ISOLATE_PARTS)[number];

/**
 * One part's rule: `include` keeps only what a pick matches, `exclude` drops what a pick matches. A pick names one or
 * more columns and their values (e.g. `{ "Class group": "Land" }` or `{ "Class group": "Land", "Asset class": "Land",
 * "Asset ID": "RA0001" }`); a row matches a pick when every column named holds that value.
 */
export const IsolateRule = z
  .object({
    mode: z.enum(["include", "exclude"]),
    picks: z.array(z.record(z.string().min(1), z.string())),
  })
  .strict();
export type IsolateRule = z.infer<typeof IsolateRule>;

/** An isolate: a rule for each part narrowed; a part not named is left whole. */
export const Isolate = z.object(Object.fromEntries(ISOLATE_PARTS.map((p) => [p, IsolateRule.optional()])) as Record<IsolatePart, z.ZodOptional<typeof IsolateRule>>).strict();
export type Isolate = { [P in IsolatePart]?: IsolateRule | undefined };

/**
 * A what-if on a named input by value (CALC-NAMED-001): an asset class's life (every class of that name, or the one in
 * `classGroup`), a capex project's own life (a copy of its class with that life, as the projects file does), or the
 * financial year a capex project is commissioned in (its commissioning date set to that year's last day; spend kept).
 */
export const NamedChange = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("classLife"), assetClass: z.string().min(1), classGroup: z.string().min(1).optional(), years: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal("projectLife"), project: z.string().min(1), years: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal("commissioning"), project: z.string().min(1), fy: z.number().int() }).strict(),
]);
export type NamedChange = z.infer<typeof NamedChange>;

/** A named change in words: "Terminal over 30 years", "Runway project over 40 years", "Apron commissioned FY2031". */
export function namedChangeLabel(c: NamedChange): string {
  if (c.kind === "classLife") return `${c.assetClass} over ${c.years} years`;
  if (c.kind === "projectLife") return `${c.project} over ${c.years} years`;
  return `${c.project} commissioned FY${c.fy}`;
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
   * 10% less traffic. `opex` and `capex` scale every opex and capex Amount by (1 + shift) the same way (CALC-VER-014).
   * Absent means unchanged.
   */
  shift: z
    .object({
      wacc: z.string().regex(DECIMAL).optional(),
      cpi: z.string().regex(DECIMAL).optional(),
      traffic: z.string().regex(DECIMAL).optional(),
      opex: z.string().regex(DECIMAL).optional(),
      capex: z.string().regex(DECIMAL).optional(),
    })
    .strict()
    .optional(),
  /**
   * Input versions the model is not priced with (CALC-VER-013): each named dataset's rows replace the mixed state's,
   * already resolved, e.g. a traffic version that no pricing uses. Applied before any shift.
   */
  tables: z.record(z.string().min(1), z.object({ version: z.string().min(1), rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()]))) }).strict()).optional(),
  /** Capex what-if edits on the mixed state (CALC-WHATIF-001); absent or empty means the capex is unchanged. */
  capex: z.array(CapexEdit).optional(),
  /** What-if traffic growth rates on the mixed state (CALC-SANDBOX-001), after any shift. */
  growth: z.array(TrafficGrowth).optional(),
  /** Test projects added to the mixed state's capex (CALC-SANDBOX-002), after the capex edits. */
  testProjects: z.array(TestProject).optional(),
  /** Opex, capex, assets and other revenue narrowed, and depreciation and revaluation kept per line (CALC-ISO-001, 002). */
  isolate: Isolate.optional(),
  /** Named inputs set by value (CALC-NAMED-001): class and project lives, commissioning years; after the capex edits. */
  named: z.array(NamedChange).optional(),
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
  const tables = Object.keys(m.tables ?? {}).sort().map((d) => `${d} from ${m.tables![d]!.version}`);
  const shifts = (["wacc", "cpi", "traffic", "opex", "capex"] as const).filter((k) => m.shift?.[k] !== undefined).map((k) => `${k} ${m.shift![k]!.startsWith("-") ? "" : "+"}${m.shift![k]!}`);
  const capex = (m.capex ?? []).map(capexEditLabel);
  const growth = (m.growth ?? []).map((g) => `${g.measure} FY${g.fy} ${g.rate.startsWith("-") ? "" : "+"}${g.rate}`);
  const tests = (m.testProjects ?? []).map((t) => `test ${t.project}`);
  const named = (m.named ?? []).map(namedChangeLabel);
  const isolate = ISOLATE_PARTS.filter((p) => m.isolate?.[p]).map((p) => `${p} ${m.isolate![p]!.mode} ${m.isolate![p]!.picks.length}`);
  return [m.base, ...swaps, ...tables, ...pricing, ...shifts, ...capex, ...growth, ...tests, ...named, ...isolate, ...sw].join(" + ");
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
