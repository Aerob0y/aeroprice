/**
 * Story pages (UI-STORY-001 to 004): a story tab's numbered steps over one chart, with Back and Next, and the Overview
 * page that draws one step from each stage of the chain.
 */
import { Glossed } from "./Glossary.js";
import { useMemo, useState, type ReactNode } from "react";
import type { ChartSpec, SavedView } from "../../contracts/chart.js";
import type { Table } from "../../contracts/table.js";
import { distinctValues, type VersionPick } from "../../graphing/views.js";
import { findSavedStep, isDecision, isReadyMade, nextStep, OVERVIEW, PRESET_NODE, presetSpec, previousStep, savedViewOf, storyTab, topic, TOPICS, type StepChart, type TopicId } from "../story.js";
import type { RunMixes } from "../useEngine.js";
import { defaultSpec, Explorer } from "./Explorer.js";
import { DecisionStep } from "./Decision.js";
import { DecisionSummary } from "./DecisionSummary.js";
import type { PricingOf } from "../../graphing/decisionSummary.js";
import { StoryView, type SaveWhatIf } from "./Views.js";
import { StepReasons } from "./Reasons.js";
import { stepReasonKinds } from "../reasons.js";
import { Drillable } from "./Drill.js";
import { DRILL_NODE } from "../drill.js";
import type { UseWacc } from "./WaccCalculator.js";
import type { Question } from "../../contracts/questions.js";
import type { Edit } from "../../state/app.js";
import { QuestionsPanel } from "./Questions.js";
import { stepAnswer } from "../answers.js";

type Results = Readonly<Record<string, Table>>;

export interface StoryContext {
  results: Results;
  pick: VersionPick;
  runMixes?: RunMixes | undefined;
  versioned: string[];
  yearEndMonth?: number | undefined;
  sourceNote: string;
  cpi?: Table | null | undefined;
  /** Open the free chart builder on this chart (Explore). */
  onExplore: (spec: ChartSpec) => void;
  /** Add a chart to Key charts. */
  onSave: (spec: ChartSpec) => void;
  /** Add a ready-made step, with the versions it is drawn with, to Key charts (UI-KEY-001). */
  onSaveView?: ((view: SavedView) => void) | undefined;
  /** Keep a capex what-if as a new version (UI-CAPEX-WHATIF-002). */
  onSaveWhatIf?: SaveWhatIf | undefined;
  /** Keep a calculated WACC in a version's parameters (UI-WACC-002). */
  onUseWacc?: UseWacc | undefined;
  /** Open another tab (a check's setting or dataset). */
  go?: ((tab: string) => void) | undefined;
  /** A version's pricing assumptions as its mixed runs use them (the decision summary). */
  pricing?: PricingOf | undefined;
  /** What each result is built from, as the engine reads it (drill-through, UI-DRILL-002). */
  reads?: Readonly<Record<string, readonly string[]>> | undefined;
  /** The question log and how to change it (UI-QLOG-001); no panel when missing. */
  questions?: { list: readonly Question[]; apply: (e: Edit) => void; model: string } | undefined;
}

/** A preset step: the free chart builder, set up for the question; changes stay until the version changes. */
function PresetChart({ preset, ctx, title }: { preset: Extract<StepChart, { kind: "preset" }>["preset"]; ctx: StoryContext; title: string }) {
  const node = PRESET_NODE[preset];
  const table = ctx.results[node];
  const start = useMemo(() => {
    if (!table) return null;
    const versions = table.columns.some((c) => c.name === "Version") ? distinctValues(table, "Version") : [];
    return presetSpec(preset, defaultSpec(table, node, title), ctx.pick, versions);
  }, [table, node, preset, title, ctx.pick]);
  const [edited, setEdited] = useState<{ from: ChartSpec; spec: ChartSpec } | null>(null);
  if (!table || !start) return <p className="hint">No results for this step yet.</p>;
  const spec = edited && edited.from === start ? edited.spec : start;
  return (
    <>
      <div className="row story-actions">
        <span className="spacer" />
        <button className="link" onClick={() => ctx.onSave({ ...spec, id: `${node}:story:${preset}:${spec.title}` })}>☆ Add to Key charts</button>
        <button className="link" onClick={() => ctx.onExplore(spec)}>Open in Explore</button>
      </div>
      <Explorer table={table} spec={spec} yearEndMonth={ctx.yearEndMonth} sourceNote={ctx.sourceNote} cpi={ctx.cpi} guided onChange={(s) => setEdited({ from: start, spec: s })} />
    </>
  );
}

/** A step's chart, inside a drill-through card where its result is known (UI-DRILL-001). */
export function StepChartView({ chart, ctx, title }: { chart: StepChart; ctx: StoryContext; title: string }) {
  const name = chart.kind === "preset" ? chart.preset : chart.kind === "view" ? chart.name : null;
  const node = name ? DRILL_NODE[name] : undefined;
  const inner = <StepChartInner chart={chart} ctx={ctx} title={title} />;
  return node ? <Drillable node={node} results={ctx.results} reads={ctx.reads} version={ctx.pick.version} go={ctx.go}>{inner}</Drillable> : inner;
}

function StepChartInner({ chart, ctx, title }: { chart: StepChart; ctx: StoryContext; title: string }) {
  if (chart.kind === "preset") return <PresetChart key={chart.preset} preset={chart.preset} ctx={ctx} title={title} />;
  if (chart.kind === "summary") return <DecisionSummary results={ctx.results} pick={ctx.pick} runMixes={ctx.runMixes} pricing={ctx.pricing} go={ctx.go} />;
  if (chart.kind === "decision") return <DecisionStep key={chart.decision} id={chart.decision} results={ctx.results} pick={ctx.pick} runMixes={ctx.runMixes} />;
  return <StoryView key={chart.name} name={chart.name} results={ctx.results} pick={ctx.pick} runMixes={ctx.runMixes} versioned={ctx.versioned} onSaveWhatIf={ctx.onSaveWhatIf} onUseWacc={ctx.onUseWacc} yearEndMonth={ctx.yearEndMonth} go={ctx.go} />;
}

/** The one-line answer under a step's question (UI-STORY-012), when the results give one. */
function Answer({ chart, ctx }: { chart: StepChart; ctx: StoryContext }) {
  const text = useMemo(() => stepAnswer(chart, ctx.results, ctx.pick), [chart, ctx.results, ctx.pick]);
  return text ? <p className="story-answer">{text}</p> : null;
}

/** One story tab: the chart picker, the step's question and chart, Back and Next (which cross into the next tab). */
export function StoryPage(props: { topic: TopicId; step: number; ctx: StoryContext; go: (tab: string) => void; nav: ReactNode }) {
  const t = topic(props.topic);
  const s = t.steps[props.step - 1]!;
  const next = nextStep(props.topic, props.step);
  const back = previousStep(props.topic, props.step);
  const label = (to: { topic: TopicId; step: number }) => (to.topic === props.topic ? topic(to.topic).steps[to.step - 1]!.short : topic(to.topic).name);
  return (
    <div className="story">
      {props.nav}
      <h2 className="story-question"><Glossed text={s.question} />{isDecision(s) && <span className="badge-decision">Decision</span>}<StepReasons kinds={stepReasonKinds(props.topic, s.chart)} version={props.ctx.pick.version} /></h2>
      <Answer chart={s.chart} ctx={props.ctx} />
      {isReadyMade(s) && props.ctx.onSaveView && (
        <div className="row story-actions">
          <span className="spacer" />
          <button className="link" onClick={() => props.ctx.onSaveView?.(savedViewOf(props.topic, props.step, props.ctx.pick))}>☆ Add to Key charts</button>
        </div>
      )}
      <StepChartView chart={s.chart} ctx={props.ctx} title={s.short} />
      {props.ctx.questions && <QuestionsPanel key={storyTab(props.topic, props.step)} chart={storyTab(props.topic, props.step)} chartTitle={`${t.name}: ${s.short}`} version={props.ctx.pick.version} questions={props.ctx.questions.list} apply={props.ctx.questions.apply} model={props.ctx.questions.model} />}
      <div className="row story-next">
        {back ? <button className="link" onClick={() => props.go(storyTab(back.topic, back.step))}>← {label(back)}</button> : <span />}
        <span className="spacer" />
        {next && <button className="primary" onClick={() => props.go(storyTab(next.topic, next.step))}>Next: {label(next)} →</button>}
      </div>
    </div>
  );
}

/** Overview (UI-STORY-004): one step from each stage, answer first, each linking to its tab's story. */
export function OverviewPage(props: { ctx: StoryContext; go: (tab: string) => void; bar: ReactNode }) {
  return (
    <div className="story overview">
      <section className="panel">{props.bar}</section>
      <p className="hint overview-guide">New to the model? <button className="link" onClick={() => props.go("flow")}>See how prices are set →</button></p>
      {OVERVIEW.map((o) => {
        const s = topic(o.topic).steps[o.step - 1]!;
        return (
          <section key={o.question} className="overview-card">
            <div className="row">
              <h2 className="story-question"><Glossed text={o.question} /></h2>
              <span className="spacer" />
              <button className="link" onClick={() => props.go(storyTab(o.topic, o.step))}>See the {topic(o.topic).name} story →</button>
            </div>
            <Answer chart={s.chart} ctx={props.ctx} />
            <StepChartView chart={s.chart} ctx={props.ctx} title={s.short} />
          </section>
        );
      })}
    </div>
  );
}

/**
 * A ready-made story view on Key charts (UI-KEY-001): the step's question and chart drawn with the versions it was saved
 * with, whatever the version bar shows, and a link back to its step. A step or version that has gone is named, not drawn.
 */
export function SavedViewPanel(props: { view: SavedView; ctx: StoryContext; known: string[] | undefined; go: (tab: string) => void; controls?: ReactNode }) {
  const { view } = props;
  const found = findSavedStep(view);
  const missing = [view.version, view.baseline].filter((v): v is string => !!v && !!props.known && !props.known.includes(v));
  const versions = view.baseline ? `${view.version} compared with ${view.baseline}` : view.version;
  return (
    <section className="panel">
      <div className="row">
        <h2 className="story-question">{savedViewHeading(view)}</h2>
        <span className="spacer" />
        {found && <button className="link" onClick={() => props.go(storyTab(found.topic, found.step))}>Open step</button>}
        {props.controls}
      </div>
      <p className="hint">{versions}</p>
      {!found ? <p className="hint">The "{view.title}" chart is no longer in the stories.</p>
        : missing.length ? <p className="hint">This model has no version called {missing.map((m) => `"${m}"`).join(" or ")}.</p>
        : <StepChartView chart={found.storyStep.chart} ctx={{ ...props.ctx, pick: { version: view.version, baseline: view.baseline } }} title={found.storyStep.short} />}
    </section>
  );
}

/** A saved view's heading: the step's question, or the name the user gave it on Key charts (UI-KEY-002). */
export function savedViewHeading(view: SavedView): string {
  const found = findSavedStep(view);
  return found && view.title === found.storyStep.short ? found.storyStep.question : view.title;
}
