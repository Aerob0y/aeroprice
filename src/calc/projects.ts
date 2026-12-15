/**
 * Capex projects (spec CALC-PROJ). An optional `projects` input file holds the assumptions of each capex project, one
 * row per project, matched to the capex file's rows by `Project` (not case sensitive):
 *
 *   Project             the capex project (required); every row must name a project the capex file has
 *   Version             optional (CALC-PROJ-008): with a pricings file, a version's own assumptions, so options can
 *                       differ in a project's life or commissioning; read with inheritance like any versioned input
 *   Description, Status free text carried to the project impacts (e.g. "Committed", "Proposed")
 *   Class group,        moves every capex row of the project to that asset class (Class group is needed only when two
 *   Asset class         groups hold a class of that name)
 *   Pool                the cost pool that allocates it to charges
 *   Commissioning date  replaces every row's commissioning date
 *   Life years          its own life: the rows move to a copy of their class named "<class> (<n> years)" with that life
 *   Revaluation index,  a revaluation rule for the project alone (CALC-REVAL-001, Dimension Asset), added after the
 *   Revaluation method  revaluations file's rows so it wins; Index None is Method None
 *   Opex a year         opex the project adds ($000 in its first year), from `Opex from` (FY2031; default the year
 *   Opex pool           after its last commissioning year in the version), in `Opex pool` (default its Pool, else the
 *   Opex from           pool of its largest capex row), growing by `Opex escalator` (default the way its pool's opex is
 *   Opex escalator      forecast); added to the opex forecast by `projectOpex`
 *
 * `applyProjects` makes the capex, asset class and revaluation changes on the model before it is priced; without a
 * projects file the model is unchanged. The opex is added inside the engine (it needs escalators by version).
 */
import type { ModelState } from "../contracts/state.js";
import type { Cell, Table } from "../contracts/table.js";
import { Decimal } from "./decimal.js";
import type { Escalators } from "./escalators.js";
import { REVALUATION_METHODS, REVALUATIONS } from "./revaluations.js";
import { financialYearOf } from "./time.js";

export const PROJECTS = "projects";
/** The columns a projects file may have. */
export const PROJECT_COLUMNS = [
  "Project", "Description", "Status", "Class group", "Asset class", "Pool", "Commissioning date", "Life years",
  "Revaluation index", "Revaluation method", "Opex a year", "Opex pool", "Opex from", "Opex escalator", "Note", "Version", "Tilt",
] as const;
/** The first opex dimension of the rows `projectOpex` adds; the others hold the project's name. */
export const PROJECT_OPEX_GROUP = "Capex projects";

export interface ProjectAssumptions {
  project: string;
  /** The version (pricing) these assumptions are for; null for every version (CALC-PROJ-008). */
  version: string | null;
  description: string | null;
  status: string | null;
  classGroup: string | null;
  assetClass: string | null;
  pool: string | null;
  commissioningDate: string | null;
  lifeYears: number | null;
  revaluationIndex: string | null;
  revaluationMethod: string | null;
  opexAYear: Decimal | null;
  opexPool: string | null;
  opexFrom: number | null;
  opexEscalator: string | null;
  /** Chosen for the asset tilt (CALC-TILT-005): Yes, No, or blank (null). */
  tilt: boolean | null;
}

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const orNull = (v: unknown) => text(v) || null;

/** The class a project with its own life is filed under, e.g. "Buildings (30 years)". */
export const projectClassName = (assetClass: string, life: number) => `${assetClass} (${life} years)`;

/**
 * CALC-PROJ-001: the assumptions of a `projects` table, in file order. An unknown column, a blank or repeated project,
 * a project the capex does not have, a life that is not a whole number above 0, an unknown revaluation method, an opex
 * amount that is not a number or a From that is not a financial year is an error naming the row. Not `strict` (inside
 * the engine, where a what-if run may remove a project), a project the capex does not have is left out instead.
 */
export function readProjects(table: Table | undefined, capex: Table | undefined, strict = true): ProjectAssumptions[] | null {
  if (!table) return null;
  for (const c of table.columns) {
    if (!(PROJECT_COLUMNS as readonly string[]).includes(c.name)) throw new Error(`projects: column ${c.name} is not one of ${PROJECT_COLUMNS.join(", ")}`);
  }
  const known = new Map((capex?.rows ?? []).map((r) => [text(r.Project).toLowerCase(), text(r.Project)]));
  const seen = new Set<string>();
  const out: ProjectAssumptions[] = [];
  table.rows.forEach((r, i) => {
    const where = `projects row ${i + 2}`;
    const name = text(r.Project);
    if (name === "") throw new Error(`${where}: give the Project`);
    const project = known.get(name.toLowerCase());
    if (project === undefined) {
      // Inside the engine a what-if run may have removed the project: its row is left out.
      if (!strict) return;
      throw new Error(`${where}: the capex has no project called "${name}"`);
    }
    const version = orNull(r.Version);
    const key = `${version ?? ""}|${project.toLowerCase()}`;
    if (seen.has(key)) throw new Error(`${where}: ${project} is listed twice${version ? ` for ${version}` : ""}`);
    seen.add(key);
    const lifeText = text(r["Life years"]);
    const life = lifeText === "" ? null : Number(lifeText);
    if (life !== null && !(Number.isInteger(life) && life > 0)) throw new Error(`${where}: Life years ${lifeText} should be a whole number of years above 0`);
    const index = orNull(r["Revaluation index"]);
    let method = orNull(r["Revaluation method"]);
    if (method !== null) {
      const m = REVALUATION_METHODS.find((x) => x.toLowerCase() === method!.toLowerCase());
      if (!m) throw new Error(`${where}: Revaluation method ${method} is not one of ${REVALUATION_METHODS.join(", ")}`);
      method = m;
    }
    const opexText = text(r["Opex a year"]);
    let opex: Decimal | null = null;
    if (opexText !== "") {
      try {
        opex = new Decimal(opexText);
      } catch {
        throw new Error(`${where}: Opex a year ${opexText} is not a number`);
      }
    }
    const fromText = text(r["Opex from"]);
    const fm = /^(?:FY)?(\d{4})$/i.exec(fromText);
    if (fromText !== "" && !fm) throw new Error(`${where}: Opex from ${fromText} is not a financial year; write it like FY2031`);
    const tiltText = text(r.Tilt).toLowerCase();
    if (tiltText !== "" && tiltText !== "yes" && tiltText !== "no") throw new Error(`${where}: Tilt ${text(r.Tilt)} should be Yes, No or blank`);
    const date = orNull(r["Commissioning date"]);
    if (date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`${where}: Commissioning date ${date} should look like 2030-06-30`);
    out.push({
      project,
      version,
      description: orNull(r.Description),
      status: orNull(r.Status),
      classGroup: orNull(r["Class group"]),
      assetClass: orNull(r["Asset class"]),
      pool: orNull(r.Pool),
      commissioningDate: date,
      lifeYears: life,
      revaluationIndex: index,
      revaluationMethod: method,
      opexAYear: opex,
      opexPool: orNull(r["Opex pool"]),
      opexFrom: fm ? Number(fm[1]) : null,
      opexEscalator: orNull(r["Opex escalator"]),
      tilt: tiltText === "" ? null : tiltText === "yes",
    });
  });
  return out;
}

/** A project's assumptions for a version: the version's own row, else the row for every version (CALC-PROJ-008). */
export function assumptionsFor(list: readonly ProjectAssumptions[], version: string, project: string): ProjectAssumptions | undefined {
  const name = project.toLowerCase();
  return list.find((p) => p.version === version && p.project.toLowerCase() === name) ?? list.find((p) => p.version === null && p.project.toLowerCase() === name);
}

/** How a project's own revaluation reads: "CPI, Opening", "None", or "As its class" when the file sets none. */
export function revaluationLabel(p: ProjectAssumptions | undefined): string {
  if (!p || (p.revaluationIndex === null && p.revaluationMethod === null)) return "As its class";
  if (p.revaluationIndex?.toLowerCase() === "none" || p.revaluationMethod === "None") return "None";
  return `${p.revaluationIndex ?? "Model rate"}, ${p.revaluationMethod ?? "Opening"}`;
}

const sameType = (like: Cell | undefined, value: number): Cell => (typeof like === "string" ? String(value) : value);

/**
 * CALC-PROJ-002: the model with each project's assumptions applied to its capex rows (asset class, pool, commissioning
 * date, its own life as a copy of the class) and a revaluation rule per project that sets one, after the revaluations
 * file's own rows. An asset class not in asset_classes (or named in two groups with no Class group) is an error.
 */
export function applyProjects(state: ModelState): ModelState {
  const capex = state.datasets.capex;
  const list = readProjects(state.datasets[PROJECTS], capex);
  if (!list || !capex) return state;
  if (list.some((p) => p.version !== null) && !state.datasets.pricings) {
    throw new Error("projects: a Version column needs a pricings file, so each option's capex is its own (Options > Pricings and versions > Start pricings)");
  }
  const classes = state.datasets.asset_classes;
  const has = (c: string) => capex.columns.some((x) => x.name === c);
  const newClasses: Table["rows"] = [];
  const classRow = (group: string, cls: string) => [...(classes?.rows ?? []), ...newClasses].find((r) => text(r["Class group"]) === group && text(r["Asset class"]) === cls);
  const rows = capex.rows.map((r) => {
    const p = assumptionsFor(list, text(r.Version), text(r.Project));
    if (!p) return r;
    const out = { ...r };
    if (p.assetClass !== null) {
      const matches = (classes?.rows ?? []).filter((c) => text(c["Asset class"]).toLowerCase() === p.assetClass!.toLowerCase() && (p.classGroup === null || text(c["Class group"]).toLowerCase() === p.classGroup.toLowerCase()));
      if (!matches.length) throw new Error(`projects: ${p.project}'s asset class ${p.classGroup ? `${p.classGroup} / ` : ""}${p.assetClass} is not in asset_classes`);
      if (matches.length > 1) throw new Error(`projects: ${p.project}'s asset class ${p.assetClass} is in more than one class group; give its Class group`);
      out["Class group"] = text(matches[0]!["Class group"]);
      out["Asset class"] = text(matches[0]!["Asset class"]);
    }
    if (p.pool !== null && has("Pool")) out.Pool = p.pool;
    if (p.commissioningDate !== null) out["Commissioning date"] = p.commissioningDate;
    if (p.lifeYears !== null) {
      const group = text(out["Class group"]);
      const cls = text(out["Asset class"]);
      const base = classRow(group, cls);
      if (!base) throw new Error(`projects: ${p.project}'s asset class ${group} / ${cls} is not in asset_classes`);
      const name = projectClassName(cls, p.lifeYears);
      if (!classRow(group, name)) {
        newClasses.push({ ...base, "Asset class": name, "Life years": sameType(base["Life years"], p.lifeYears), ...(text(base.Method) === "None" ? { Method: "Straight line" } : {}) });
      }
      out["Asset class"] = name;
    }
    return out;
  });
  // Projects chosen for the asset tilt (CALC-TILT-005): every capex row says whether its project is.
  const tilting = list.some((p) => p.tilt === true);
  const tilted = tilting ? rows.map((r) => ({ ...r, Tilt: assumptionsFor(list, text(r.Version), text(r.Project))?.tilt === true ? "Yes" : "No" })) : rows;
  const columns = tilting && !has("Tilt") ? [...capex.columns, { name: "Tilt", role: "attribute" as const, type: "string" as const }] : capex.columns;
  const datasets: Record<string, Table> = { ...state.datasets, capex: { ...capex, columns, rows: tilted } };
  if (newClasses.length && classes) datasets.asset_classes = { ...classes, rows: [...classes.rows, ...newClasses] };
  const rules = list.filter((p) => p.revaluationIndex !== null || p.revaluationMethod !== null);
  if (rules.length) {
    let reval: Table = state.datasets[REVALUATIONS] ?? {
      name: REVALUATIONS,
      columns: ["Dimension", "Value", "Index", "Method", "From", "To"].map((name) => ({ name, role: name === "Dimension" || name === "Value" ? ("dimension" as const) : ("attribute" as const), type: "string" as const })),
      rows: [],
    };
    // A version's own rule needs a Version column: rows without one then apply to every version (CALC-PROJ-008).
    const versioned = rules.some((p) => p.version !== null);
    if (versioned && !reval.columns.some((c) => c.name === "Version")) {
      const all = (state.datasets.versions?.rows ?? []).map((r) => text(r.Version));
      reval = { ...reval, columns: [...reval.columns, { name: "Version", role: "dimension", type: "string" }], rows: reval.rows.flatMap((r) => all.map((v) => ({ ...r, Version: v }))) };
    }
    const blank = Object.fromEntries(reval.columns.map((c) => [c.name, null])) as Record<string, Cell>;
    const added = rules.map((p) => {
      const none = p.revaluationIndex !== null && p.revaluationIndex.toLowerCase() === "none";
      return { ...blank, Dimension: "Asset", Value: p.project, Index: none ? null : p.revaluationIndex, Method: none ? "None" : (p.revaluationMethod ?? "Opening"), ...(p.version !== null ? { Version: p.version } : {}) };
    });
    datasets[REVALUATIONS] = { ...reval, rows: [...reval.rows, ...added] };
  }
  return { ...state, datasets };
}

/** One year of a project's opex. */
export interface ProjectOpexRow {
  version: string;
  project: string;
  pool: string;
  fy: number;
  amount: Decimal;
}

/**
 * CALC-PROJ-003: the opex each project with `Opex a year` adds, for every version whose capex has the project with a
 * non-zero total: the amount in `Opex from` (default the year after its last commissioning year in the version), then
 * that year's amount times (1 + its escalator's growth) each year to `lastFY`. The escalator is `Opex escalator`, else
 * `poolMethod(pool)` (the way the pool's opex is forecast; manual means Flat). A From after `lastFY` adds nothing.
 */
export function projectOpex(
  list: readonly ProjectAssumptions[],
  capex: Table,
  versions: readonly string[],
  lastFY: number,
  yearEndMonth: number,
  escalators: Escalators,
  poolMethod: (pool: string) => string,
): ProjectOpexRow[] {
  const out: ProjectOpexRow[] = [];
  for (const p of list) {
    if (p.opexAYear === null) continue;
    for (const version of versions) {
      // A version's own row wins over the row for every version (CALC-PROJ-008).
      if (assumptionsFor(list, version, p.project) !== p) continue;
      const rows = capex.rows.filter((r) => text(r.Version) === version && text(r.Project).toLowerCase() === p.project.toLowerCase());
      const total = rows.reduce((s, r) => s.plus(text(r.Amount) || "0"), new Decimal(0));
      if (!rows.length || total.isZero()) continue;
      const largest = rows.reduce((a, b) => (new Decimal(text(b.Amount) || "0").gt(text(a.Amount) || "0") ? b : a));
      const pool = p.opexPool ?? p.pool ?? orNull(largest.Pool);
      if (pool === null) throw new Error(`projects: ${p.project} adds opex but has no pool; give its Opex pool`);
      const commissioned = rows.map((r) => text(r["Commissioning date"])).filter((d) => d !== "").map((d) => financialYearOf(d, yearEndMonth));
      const from = p.opexFrom ?? (commissioned.length ? Math.max(...commissioned) + 1 : null);
      if (from === null) throw new Error(`projects: ${p.project} adds opex but has no commissioning date in ${version}; give its Opex from`);
      const raw = p.opexEscalator ?? poolMethod(pool);
      const esc = raw === "manual" ? "Flat" : raw;
      let amount = p.opexAYear;
      for (let fy = from; fy <= lastFY; fy++) {
        if (fy > from) {
          try {
            amount = amount.times(escalators.factor(esc, version, fy));
          } catch (e) {
            throw new Error(`projects: ${p.project}'s opex grows with ${esc}, but ${(e as Error).message}`);
          }
        }
        out.push({ version, project: p.project, pool, fy, amount });
      }
    }
  }
  return out;
}

/**
 * CALC-PROJ-007: a model whose capex names projects always has a `projects` and a `revaluations` table, empty where no
 * file gives one, so the opex forecast and the asset roll-forward read them and a what-if test project can add its
 * opex and revaluation (CALC-SANDBOX-003). Empty tables change no result.
 */
export function withProjectTables(state: ModelState): ModelState {
  const capex = state.datasets.capex;
  if (!capex?.columns.some((c) => c.name === "Project")) return state;
  const datasets = { ...state.datasets };
  const strings = (names: string[], dims: string[]) => names.map((name) => ({ name, role: dims.includes(name) ? ("dimension" as const) : ("attribute" as const), type: "string" as const }));
  datasets[PROJECTS] ??= { name: PROJECTS, columns: strings(["Project"], ["Project"]), rows: [] };
  datasets[REVALUATIONS] ??= { name: REVALUATIONS, columns: strings(["Dimension", "Value", "Index", "Method", "From", "To"], ["Dimension", "Value"]), rows: [] };
  return datasets[PROJECTS] === state.datasets[PROJECTS] && datasets[REVALUATIONS] === state.datasets[REVALUATIONS] ? state : { ...state, datasets };
}
