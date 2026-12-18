/**
 * The app's model state and the edits that change it.
 *
 * The state keeps each uploaded file's raw cells and the user's marking of them,
 * not just the resulting table, so a marking can be changed later and a saved
 * file holds everything needed to rebuild the model. Every change is an Edit,
 * applied by `applyEdit` (pure) and recorded in the edit log.
 */
import { z } from "zod";
import { Scenario } from "../contracts/scenario.js";
import { Isolate, RunMix } from "../contracts/run.js";
import { ChartSpec, isFreeChart, isSection, isText, KeyChart, KeyPoint, PanelLayout } from "../contracts/chart.js";
import { Question } from "../contracts/questions.js";
import { DatasetMarking } from "../contracts/marking.js";
import { SettingValue, type ModelState } from "../contracts/state.js";
import type { Table } from "../contracts/table.js";
import { applyMarking, type Issue } from "../inputs/marking.js";
import { applyPricings, PRICINGS } from "../calc/pricings.js";
import { withVersionPeriods } from "../calc/versions.js";
import { LEGACY_WASHUP_SETTINGS, legacyWashupRows, WASHUP_COLUMNS, WASHUPS } from "../calc/washups.js";
import { applyProjects, PROJECTS, withProjectTables } from "../calc/projects.js";
import { withKeptOptions, type KeptOption } from "../calc/keep.js";
import { FORMAT_VERSION, openAero } from "../storage/aero.js";

export const Source = z.object({
  /** Where it came from, e.g. "opex.csv" or "Budget.xlsx > Opex". */
  fileName: z.string(),
  /** Raw cells, header row first, all text. */
  raw: z.array(z.array(z.string())),
  marking: DatasetMarking,
});
export type Source = z.infer<typeof Source>;

/**
 * The airport's own look for presentation mode (UI-PRES-001): the name to show, a logo as a data URL (PNG, JPEG or
 * SVG), and two colours. Kept in the save file (STO-PRES-001); older files have none.
 */
export const Branding = z.object({
  title: z.string().max(80).optional(),
  logo: z.string().regex(/^data:image\/(png|jpeg|svg\+xml);base64,[A-Za-z0-9+/=]+$/).optional(),
  primary: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});
export type Branding = z.infer<typeof Branding>;

/** One dated step of the consultation timeline (STO-TIME-001): a name and a date, "2027-03-31". */
export const TimelineStep = z.object({ name: z.string().min(1).max(120), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });
export type TimelineStep = z.infer<typeof TimelineStep>;

/** The Isolate choices on Revenue and Prices (UI-ISO-001): a rule per part and whether to compare with the version in full (STO-ISO-001). */
export const IsolateChoice = z.object({ rules: Isolate, full: z.boolean() });
export type IsolateChoice = z.infer<typeof IsolateChoice>;

/** A What-if question kept as an option (CALC-KEEP-001): its name, the version it came from and its mix. */
export const KeptOptionSchema = z.object({ name: z.string().min(1).max(120), base: z.string().min(1), mix: RunMix });

/**
 * What a pricing was when it was set (CALC-SET-001, STO-SET-001): its prices by year and charge, and a fingerprint of
 * each input it was priced on and of its settings, so the reproduce check can say what was edited since.
 */
export const SetRecordSchema = z.object({
  pricing: z.string().min(1),
  on: z.string(),
  prices: z.array(z.object({ fy: z.string(), charge: z.string(), price: z.string() })),
  inputs: z.record(z.string(), z.string()),
  settings: z.string(),
});
export type SetRecord = z.infer<typeof SetRecordSchema>;

export const Edit = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("addSource"), dataset: z.string().min(1), source: Source }),
  z.object({ kind: z.literal("removeSource"), dataset: z.string() }),
  z.object({ kind: z.literal("setMarking"), dataset: z.string(), marking: DatasetMarking }),
  z.object({ kind: z.literal("setCell"), dataset: z.string(), row: z.number().int().min(1), col: z.number().int().min(0), value: z.string() }),
  z.object({ kind: z.literal("addRow"), dataset: z.string(), cells: z.array(z.string()) }),
  z.object({ kind: z.literal("addRows"), dataset: z.string(), rows: z.array(z.array(z.string())).min(1) }),
  z.object({ kind: z.literal("deleteRow"), dataset: z.string(), row: z.number().int().min(1) }),
  z.object({ kind: z.literal("setSetting"), key: z.string(), value: SettingValue }),
  z.object({ kind: z.literal("setScenario"), version: z.string().min(1), scenario: Scenario }),
  // A source figure typed against an input control total (INP-CTRL-002); blank removes it.
  z.object({ kind: z.literal("setControl"), key: z.string().min(1), value: z.string() }),
  z.object({ kind: z.literal("saveChart"), chart: KeyChart }),
  z.object({ kind: z.literal("removeChart"), id: z.string() }),
  z.object({ kind: z.literal("setReason"), key: z.string().min(1).max(300), text: z.string().max(2000) }),
  z.object({ kind: z.literal("setBranding"), branding: Branding.nullable() }),
  // The consultation timeline's steps (STO-TIME-001); an empty list clears it.
  z.object({ kind: z.literal("setTimeline"), steps: z.array(TimelineStep).max(40) }),
  // The Isolate choices (STO-ISO-001); null clears them.
  z.object({ kind: z.literal("setIsolate"), isolate: IsolateChoice.nullable() }),
  // Keep a What-if question as an option, or drop a kept one (UI-SANDBOX-007).
  z.object({ kind: z.literal("keepOption"), option: KeptOptionSchema }),
  z.object({ kind: z.literal("dropKept"), name: z.string() }),
  // Record a set pricing's prices and input fingerprints (CALC-SET-001), replacing any earlier record of it.
  z.object({ kind: z.literal("recordSet"), record: SetRecordSchema }),
  // The question log (STO-QLOG-001).
  z.object({ kind: z.literal("askQuestion"), question: Question }),
  z.object({ kind: z.literal("answerQuestion"), id: z.string(), answer: z.string(), by: z.string(), on: z.string() }),
  z.object({ kind: z.literal("removeQuestion"), id: z.string() }),
  /** Move a Key charts entry to a place in the page order, counted from 0 (UI-KEY-002). */
  z.object({ kind: z.literal("moveChart"), id: z.string(), to: z.number().int().min(0) }),
  /** Rename a Key charts entry, set its note (blank removes it), or a section's panel layout (UI-KEY-002, UI-KEY-003). */
  z.object({ kind: z.literal("editKeyChart"), id: z.string(), title: z.string().optional(), note: z.string().optional(), layout: PanelLayout.optional(), points: z.array(KeyPoint).optional() }),
  /** Pin a chart page's Main charts, in order (UI-LAB-007, STO-MAIN-001); null goes back to the page's own. */
  z.object({ kind: z.literal("setMainCharts"), topic: z.string().min(1), ids: z.array(z.string()).nullable() }),
  /** Keep a chart page chart as changed, by "<tab>|<chart>" (UI-LAB-006, STO-MAIN-001); null reverts it to its defaults. */
  z.object({ kind: z.literal("keepChart"), key: z.string().min(1), spec: ChartSpec.nullable() }),
  /** Add a chart to a chart page's Custom charts, or take one off by id (UI-LAB-006, STO-MAIN-001). */
  z.object({ kind: z.literal("addCustomChart"), topic: z.string().min(1), chart: ChartSpec }),
  z.object({ kind: z.literal("removeCustomChart"), topic: z.string().min(1), id: z.string() }),
]);
export type Edit = z.infer<typeof Edit>;

export const LogEntry = z.object({ at: z.string(), edit: Edit });
export type LogEntry = z.infer<typeof LogEntry>;

export const AppState = z.object({
  name: z.string(),
  sources: z.record(z.string(), Source),
  settings: z.record(z.string(), SettingValue),
  scenarios: z.record(z.string(), Scenario).default({}),
  /** Source figures typed against input control totals, by line key (INP-CTRL-002); older files have none. */
  controls: z.record(z.string(), z.string()).optional(),
  /** Questions asked against charts, with their answers (STO-QLOG-001); files saved before the log have none. */
  questions: z.array(Question).optional(),
  /** Key charts in page order: free charts and ready-made story views (UI-KEY-001). */
  charts: z.array(KeyChart),
  log: z.array(LogEntry),
  /** The airport's reasons on judgement settings (UI-REASON-001), by key (`src/app/reasons.ts`); older files have none. */
  reasons: z.record(z.string(), z.string()).optional(),
  branding: Branding.optional(),
  /** The consultation timeline (STO-TIME-001), typed once and drawn by its view; older files have none. */
  timeline: z.array(TimelineStep).optional(),
  /** The Isolate choices on Revenue and Prices (STO-ISO-001); older files have none. */
  isolate: IsolateChoice.optional(),
  /** Each chart page's pinned Main charts, by tab, in order (UI-LAB-007, STO-MAIN-001); older files have none. */
  mainCharts: z.record(z.string(), z.array(z.string())).optional(),
  /** Chart page charts kept as changed, by "<tab>|<chart>" (UI-LAB-006, STO-MAIN-001); older files have none. */
  keptCharts: z.record(z.string(), ChartSpec).optional(),
  /** Each chart page's own Custom charts, by tab, in order (UI-LAB-006, STO-MAIN-001); older files have none. */
  customCharts: z.record(z.string(), z.array(ChartSpec)).optional(),
  /** What-if questions kept as options (CALC-KEEP-001, STO-KEEP-001); older files have none. */
  kept: z.array(KeptOptionSchema).optional(),
  /** What each set pricing was when it was set (CALC-SET-001, STO-SET-001); older files have none. */
  setRecords: z.array(SetRecordSchema).optional(),
  /**
   * The airport's private key for signing share files (STO-SIGNKEY-001): made on the first share, kept only in the encrypted
   * save file, outside the edit log so Undo never loses it.
   */
  /**
   * The PowerPoint template the pack uses (GRA-PACK-008, STO-TPL-001): its file name and bytes in base64. Kept like the
   * signing key, outside the edit log, so a large file is stored once; older files have none.
   */
  packTemplate: z.object({ name: z.string().min(1), data: z.string().regex(/^[A-Za-z0-9+/=]*$/) }).optional(),
  signingKey: z.object({ kty: z.literal("EC"), crv: z.literal("P-256"), x: z.string(), y: z.string(), d: z.string() }).passthrough().optional(),
});
export type AppState = z.infer<typeof AppState>;

export const emptyState = (name = "New model"): AppState => ({
  name,
  sources: {},
  settings: { yearEndMonth: 6, firstFY: 2026, lastFY: 2032, pricingPeriods: "Period 1: FY2028-FY2032", cashFlowTiming: "mid-year", revenueDaysBeforeYearEnd: 148, expenditureDaysBeforeYearEnd: 182, priceEscalation: "CPI", firstYearDepreciation: "next-year" },
  scenarios: {},
  charts: [],
  log: [],
});

function need(state: AppState, dataset: string): Source {
  const s = state.sources[dataset];
  if (!s) throw new Error(`No dataset called "${dataset}"`);
  return s;
}

/** Apply one edit, returning a new state. The old state is not changed. `at` is the time to record in the log. */
export function applyEdit(state: AppState, edit: Edit, at: string): AppState {
  const e = Edit.parse(edit);
  const next: AppState = structuredClone(state);
  switch (e.kind) {
    case "addSource":
      if (next.sources[e.dataset]) throw new Error(`There is already a dataset called "${e.dataset}"`);
      next.sources[e.dataset] = { ...e.source, marking: { ...e.source.marking, dataset: e.dataset } };
      break;
    case "removeSource":
      need(next, e.dataset);
      delete next.sources[e.dataset];
      next.charts = next.charts.filter((c) => !isFreeChart(c) || c.node !== `input:${e.dataset}`);
      break;
    case "setMarking":
      need(next, e.dataset).marking = { ...e.marking, dataset: e.dataset };
      break;
    case "setCell": {
      const src = need(next, e.dataset);
      const row = src.raw[e.row];
      if (!row) throw new Error(`Row ${e.row + 1} does not exist`);
      if (e.col >= row.length) throw new Error(`Column ${e.col + 1} does not exist`);
      row[e.col] = e.value;
      break;
    }
    case "addRow": {
      const src = need(next, e.dataset);
      const width = src.raw[0]?.length ?? 0;
      src.raw.push(Array.from({ length: width }, (_, i) => e.cells[i] ?? ""));
      break;
    }
    case "addRows": {
      const src = need(next, e.dataset);
      const width = src.raw[0]?.length ?? 0;
      for (const cells of e.rows) src.raw.push(Array.from({ length: width }, (_, i) => cells[i] ?? ""));
      break;
    }
    case "deleteRow": {
      const src = need(next, e.dataset);
      if (!src.raw[e.row]) throw new Error(`Row ${e.row + 1} does not exist`);
      src.raw.splice(e.row, 1);
      break;
    }
    case "setSetting":
      next.settings[e.key] = e.value;
      break;
    case "setScenario":
      next.scenarios[e.version] = e.scenario;
      break;
    case "setControl": {
      const controls = { ...(next.controls ?? {}) };
      if (e.value.trim()) controls[e.key] = e.value.trim();
      else delete controls[e.key];
      next.controls = controls;
      break;
    }
    case "saveChart": {
      const i = next.charts.findIndex((c) => c.id === e.chart.id);
      if (i >= 0) next.charts[i] = e.chart;
      else next.charts.push(e.chart);
      break;
    }
    case "removeChart":
      next.charts = next.charts.filter((c) => c.id !== e.id);
      break;
    case "setReason": {
      const reasons = { ...(next.reasons ?? {}) };
      if (e.text.trim()) reasons[e.key] = e.text.trim();
      else delete reasons[e.key];
      if (Object.keys(reasons).length) next.reasons = reasons;
      else delete next.reasons;
      break;
    }
    case "keepOption": {
      const kept = next.kept ?? [];
      if (kept.some((k) => k.name === e.option.name)) throw new Error(`There is already an option called "${e.option.name}"`);
      next.kept = [...kept, e.option];
      break;
    }
    case "dropKept":
      next.kept = (next.kept ?? []).filter((k) => k.name !== e.name);
      if (!next.kept.length) delete next.kept;
      break;
    case "recordSet":
      next.setRecords = [...(next.setRecords ?? []).filter((r) => r.pricing !== e.record.pricing), e.record];
      break;
    case "setIsolate":
      // Only rules that pick something or include are kept; nothing left and comparing in full is no choice at all.
      if (e.isolate && (e.isolate.full === false || Object.values(e.isolate.rules).some((r) => r && (r.mode === "include" || r.picks.length)))) {
        next.isolate = { full: e.isolate.full, rules: Object.fromEntries(Object.entries(e.isolate.rules).filter(([, r]) => r && (r.mode === "include" || r.picks.length))) };
      } else delete next.isolate;
      break;
    case "setBranding":
      if (e.branding) next.branding = e.branding;
      else delete next.branding;
      break;
    case "setTimeline":
      if (e.steps.length) next.timeline = e.steps;
      else delete next.timeline;
      break;
    case "askQuestion":
      if ((next.questions ?? []).some((q) => q.id === e.question.id)) throw new Error("That question is already in the log");
      next.questions = [...(next.questions ?? []), e.question];
      break;
    case "answerQuestion": {
      const q = (next.questions ?? []).find((x) => x.id === e.id);
      if (!q) throw new Error("No such question in the log");
      if (e.answer.trim()) Object.assign(q, { answer: e.answer, answeredBy: e.by, answeredOn: e.on });
      else (delete q.answer, delete q.answeredBy, delete q.answeredOn);
      break;
    }
    case "removeQuestion":
      next.questions = (next.questions ?? []).filter((q) => q.id !== e.id);
      break;
    case "moveChart": {
      const i = next.charts.findIndex((c) => c.id === e.id);
      if (i < 0) throw new Error("That chart is not on Key charts");
      const [entry] = next.charts.splice(i, 1);
      next.charts.splice(Math.min(e.to, next.charts.length), 0, entry!);
      break;
    }
    case "setMainCharts": {
      const main = { ...(next.mainCharts ?? {}) };
      if (e.ids) main[e.topic] = [...new Set(e.ids)];
      else delete main[e.topic];
      if (Object.keys(main).length) next.mainCharts = main;
      else delete next.mainCharts;
      break;
    }
    case "keepChart": {
      const kept = { ...(next.keptCharts ?? {}) };
      if (e.spec) kept[e.key] = e.spec;
      else delete kept[e.key];
      if (Object.keys(kept).length) next.keptCharts = kept;
      else delete next.keptCharts;
      break;
    }
    case "addCustomChart": {
      const all = { ...(next.customCharts ?? {}) };
      const list = all[e.topic] ?? [];
      if (list.some((c) => c.id === e.chart.id)) throw new Error("That chart is already in Custom");
      all[e.topic] = [...list, e.chart];
      next.customCharts = all;
      break;
    }
    case "removeCustomChart": {
      const all = { ...(next.customCharts ?? {}) };
      const list = (all[e.topic] ?? []).filter((c) => c.id !== e.id);
      if (list.length) all[e.topic] = list;
      else delete all[e.topic];
      if (Object.keys(all).length) next.customCharts = all;
      else delete next.customCharts;
      break;
    }
    case "editKeyChart": {
      const c = next.charts.find((x) => x.id === e.id);
      if (!c) throw new Error("That chart is not on Key charts");
      if (e.title !== undefined) {
        if (!e.title.trim()) throw new Error("A name cannot be blank");
        c.title = e.title.trim();
      }
      if (e.note !== undefined) {
        if (e.note.trim()) c.note = e.note.trim();
        else delete c.note;
      }
      if (e.layout !== undefined) {
        if (!isSection(c)) throw new Error("Only a section has a panel layout");
        c.layout = e.layout;
      }
      if (e.points !== undefined) {
        // Bullet points for the entry's slide (UI-KEY-005): none removes them; a text slide always keeps its list.
        if (isSection(c)) throw new Error("A section heading has no points");
        if (e.points.length || isText(c)) c.points = e.points;
        else delete c.points;
      }
      break;
    }
  }
  next.log.push({ at, edit: e });
  return next;
}

/** A saved file once opened: its state brought up to date, and the settings that had to be added. */
export interface Opened {
  state: AppState;
  /** The format version the file was saved in. */
  formatVersion: number;
  /** Settings the file lacked, filled from the defaults of a new model. Empty for a current file. */
  added: { key: string; value: SettingValue }[];
}

/**
 * Steps that bring a saved state from one format version to the next, run on the
 * decrypted JSON before it is checked. Keyed by the version a step starts from.
 */
const MIGRATIONS: Record<number, (raw: unknown) => unknown> = {
  // 1 -> 2: same shape. Version 1 files can lack the pricing settings; upgradeState fills them.
  1: (raw) => raw,
  // 2 -> 3: scenarios are optional in old saves; the parser supplies an empty set.
  2: (raw) => raw,
  // 3 -> 4: Key charts can also hold ready-made story views; every older chart is a free chart and keeps its shape.
  3: (raw) => raw,
  // 4 -> 5: Key charts can hold section headings and notes; older entries keep their shape.
  4: (raw) => raw,
  // 5 -> 6: Key charts entries can carry bullet points, and Key charts can hold text slides; older entries keep their shape.
  5: (raw) => raw,
};

/**
 * Bring a decrypted state saved in `formatVersion` up to date: run each format
 * step, check the shape, then add any setting a new model has and the file lacks,
 * with its default, as a logged setSetting edit at time `at`. A current, complete
 * state comes back unchanged.
 */
export function upgradeState(raw: unknown, formatVersion: number, at: string): Opened {
  if (formatVersion > FORMAT_VERSION) throw new Error("This file was saved by a newer version of the app");
  let data = raw;
  for (let v = formatVersion; v < FORMAT_VERSION; v++) {
    const step = MIGRATIONS[v];
    if (!step) throw new Error(`Files in format version ${v} can no longer be opened`);
    data = step(data);
  }
  let state = AppState.parse(data);
  const defaults = emptyState().settings;
  const added: Opened["added"] = [];
  for (const key of Object.keys(defaults).sort()) {
    if (key in state.settings) continue;
    const value = defaults[key]!;
    state = applyEdit(state, { kind: "setSetting", key, value }, at);
    added.push({ key, value });
  }
  return { state: upgradeWashups(state, at), formatVersion, added };
}

/** How a `washups` source is marked: Wash-up names each row, Note is ignored, every other column is text. */
export function washupsMarking(): DatasetMarking {
  return DatasetMarking.parse({ dataset: WASHUPS, columns: WASHUP_COLUMNS.map((name) => ({ name, role: name === "Note" ? "ignore" : name === "Wash-up" ? "dimension" : "attribute", type: "string" })) });
}

/**
 * One wash-up route (CALC-WASHUPS-007): an older model's wash-up settings become rows of a new `washups` source, so
 * it washes up the same amounts, logged as one edit at `at`; a model that already has a washups file keeps it. The
 * settings are then dropped. A model without them comes back unchanged.
 */
export function upgradeWashups(state: AppState, at: string): AppState {
  const legacy = LEGACY_WASHUP_SETTINGS.filter((k) => k in state.settings);
  if (!legacy.length) return state;
  let next = state;
  const rows = legacyWashupRows(state.settings);
  if (!state.sources[WASHUPS] && rows.length) {
    next = applyEdit(next, { kind: "addSource", dataset: WASHUPS, source: { fileName: "washups.csv", raw: [[...WASHUP_COLUMNS], ...rows], marking: washupsMarking() } }, at);
  }
  const settings = { ...next.settings };
  for (const k of legacy) delete settings[k];
  return { ...next, settings };
}

/** Open an .aero file and bring it up to date (see upgradeState). */
export async function openAppState(text: string, password: string, at: string): Promise<Opened> {
  const { state, envelope } = await openAero(text, password);
  return upgradeState(state, envelope.formatVersion, at);
}

export interface DatasetStatus {
  table: Table | null;
  issues: Issue[];
}

/**
 * Run the Inputs module over every source, then price the model by its pricings when it has a pricings file.
 * `raw` is the model before pricings, with the input versions as they are.
 */
export function toModelState(state: AppState): { model: ModelState; raw: ModelState; status: Record<string, DatasetStatus> } {
  const datasets: Record<string, Table> = {};
  const status: Record<string, DatasetStatus> = {};
  for (const name of Object.keys(state.sources).sort()) {
    const src = state.sources[name]!;
    const result = applyMarking(src.raw, src.marking);
    status[name] = result;
    if (result.table) datasets[name] = result.table;
  }
  const raw: ModelState = { datasets, settings: state.settings, scenarios: state.scenarios };
  // A model with a pricings file is priced by its pricings (CALC-PRICING-002); a pricings file with an error is left
  // out, with the error on it, and the input versions are priced as they are.
  let priced: { model: ModelState; raw: ModelState };
  try {
    priced = { model: applyPricings(raw), raw };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const pricings = status[PRICINGS];
    if (pricings) status[PRICINGS] = { ...pricings, issues: [...pricings.issues, { level: "error", row: 0, message }] };
    const { [PRICINGS]: _left, ...rest } = datasets;
    priced = { model: { ...raw, datasets: rest }, raw: { ...raw, datasets: rest } };
  }
  // What-if questions kept as options (CALC-KEEP-001) join the model last; one that cannot be added is left out with
  // its reason on the versions list.
  const keptIn = (model: ModelState): ModelState => {
    const kept: KeptOption[] = [];
    let out = model;
    for (const k of state.kept ?? []) {
      try {
        out = withKeptOptions(out, [k]);
        kept.push(k);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        const v = status.versions;
        if (v) status.versions = { ...v, issues: [...v.issues, { level: "warning", row: 0, message }] };
      }
    }
    return out;
  };
  // Capex project assumptions (CALC-PROJ-002) apply to the priced model; a projects file with an error is left out,
  // with the error on it, and the capex priced as it is.
  try {
    return { model: ownPeriods(keptIn(withProjectTables(applyProjects(priced.model)))), raw: priced.raw, status };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const projects = status[PROJECTS];
    if (projects) status[PROJECTS] = { ...projects, issues: [...projects.issues, { level: "error", row: 0, message }] };
    const { [PROJECTS]: _gone, ...rest } = priced.model.datasets;
    return { model: ownPeriods(withProjectTables({ ...priced.model, datasets: rest })), raw: priced.raw, status };
  }
}

/** Each version priced on its own pricing periods (CALC-PER-006); saved settings naming no version are left for the run to report. */
function ownPeriods(model: ModelState): ModelState {
  try {
    return withVersionPeriods(model);
  } catch {
    return model;
  }
}
