/**
 * What moved it (UI-PG-MOVED-001 to 006): why the price differs, as one picture stepping from one price to the other, between
 * the two scenarios or between one pricing period and the next, with what was different going in beside it.
 */
import { useContext, useMemo, useState } from "react";
import { bridgeMixes, bridgeSteps } from "../../../graphing/pricingBridge.js";
import { signed, toCent } from "../../pages/figure.js";
import { mostMoved, periodPairs, periodSteps, scenarioSteps, wentIn, type Between, type MoveStep } from "../../pages/moved.js";
import { money, priceParts } from "../../pages/price.js";
import { aloneMix, cannotStep, priceGap, pricesAlone } from "../../pages/trial.js";
import { periodWords } from "../../pages/words.js";
import type { Workspace } from "../../pages/workspace.js";
import { useMixRuns } from "../Views.js";
import { Card, FigureCard, PageContext, PeriodTiles, Segmented, StepsCard } from "./parts.js";
import { Stage, type StageFigure } from "./Stage.js";
import "./moved.css";

/** UI-PG-MOVED-007: what is said where an end, run alone, is not itself and the model does not say why. */
const UNCHECKED = "The steps between these cannot be worked out here yet. The price of one of them also depends on another scenario.";
/** A price's move as a tile's figure, a rise in ochre (UI-PG-MOVED-002). */
const Move = ({ from, to }: { from: number; to: number }) => { const gap = priceGap(from, to); return <span className={gap > 0 ? "pg-moved-up" : gap < 0 ? "pg-moved-down" : undefined}>{gap ? signed(gap, money) : "No change"}</span>; };

export function MovedPage(props: { ws: Workspace }) {
  const { ws } = props, { results, shown, against, answer } = ws, { runMixes } = ws.ctx;
  const [wanted, setWanted] = useState<Between>("scenarios"), [picked, setPicked] = useState<string | null>(null), [presses, setPresses] = useState(0);
  const between: Between = against ? wanted : "periods", page = useContext(PageContext);

  // The classic bridge's own runs (GRA-PBRIDGE-001, 002); they hold every period, so picking another asks for nothing.
  const steps = useMemo(() => bridgeSteps((ws.ctx.versioned ?? []).filter((d) => d !== "pricings")), [ws.ctx.versioned]);
  // UI-PG-MOVED-007: the steps are runs of one scenario with another's inputs, so each end must be priced on its own inputs alone.
  // What the model says of them is asked first (UI-PG-058); then each end is run alone, unchanged, beside the steps and checked.
  const versions = ws.model.datasets.versions, withheld = useMemo(() => (against ? cannotStep(versions, against, shown) : null), [versions, against, shown]);
  const bridge = useMemo(() => (against && !withheld ? bridgeMixes(against, shown, steps) : null), [against, shown, steps, withheld]);
  const mixes = useMemo(() => (bridge && against ? [...bridge, aloneMix(against), aloneMix(shown)] : null), [bridge, against, shown]);
  const asked = useMixRuns(runMixes, "pages-moved", mixes, ["average_price"]);
  const stages = useMemo(() => (asked.runs && bridge ? asked.runs.slice(0, bridge.length) : null), [asked.runs, bridge]);
  const alone = useMemo(() => {
    if (!asked.runs || !bridge || !against) return null;
    const [theirs, mine] = asked.runs.slice(bridge.length).map((r) => r.results.average_price);
    return pricesAlone(results.average_price, against, theirs) && pricesAlone(results.average_price, shown, mine);
  }, [asked.runs, bridge, results.average_price, against, shown]);
  const parts = useMemo(() => priceParts(results, shown, "kind"), [results, shown]);
  const inputs = useMemo(() => (against ? wentIn(results, shown, against) : []), [results, shown, against]);

  const yearsOf = (p: string) => ws.periods.find((x) => x.period === p)?.years ?? [];
  const pairs = useMemo(() => periodPairs(answer), [answer]);
  // UI-PG-065: between scenarios the period is the one picked anywhere; between periods a pair is this page's own.
  const pick = (key: string) => { if (between === "scenarios") ws.pickPeriod(key); else setPicked(key); setPresses(presses + 1); };
  const open = (list: readonly MoveStep[]) => list.map((s) => ({ name: s.name, value: s.value, onOpen: s.page ? () => ws.go(s.page!) : undefined }));
  const cent = toCent;

  let body: React.ReactNode;
  if (between === "scenarios" && against) {
    const row = answer.find((r) => r.period === ws.period) ?? mostMoved(answer.filter((r) => r.against !== null), (r) => priceGap(r.against!, r.shown)) ?? answer[0];
    const found = row && row.against !== null && stages && alone ? scenarioSteps(results.average_price, stages, steps, against, shown, yearsOf(row.period)) : null;
    // UI-PG-MOVED-008: the steps are on their way, in, or not to be had; until they are in, nothing of the card is taken away as if they were.
    const state: "none" | "withheld" | "failed" | "pending" | "ready" = !row || row.against === null ? "none" : withheld || alone === false ? "withheld" : asked.error || (stages && !found) || !runMixes ? "failed" : !stages ? "pending" : "ready";
    const say = state === "withheld" ? withheld ?? UNCHECKED : state === "failed" ? "The steps could not be worked out" : state === "pending" ? "Working out the steps…" : state === "ready" && !found!.length ? "Nothing moved it" : null;
    const title = `From ${against} to ${shown}`, sub = row ? periodWords({ period: row.period, years: yearsOf(row.period) }) : "";
    const figures: StageFigure[] = !row || row.against === null ? [] : [
      { id: "steps", title, render: (small) => (
        <PageContext.Provider value={state === "pending" ? { ...page, busy: true } : page}>
          <StepsCard tone="effect" small={small} title={title} unit="$ per passenger" sub={sub} fmt={money} from={{ name: ws.nameOf(against), value: cent(row.against!) }} to={{ name: ws.nameOf(shown), value: cent(row.shown) }} steps={open(found ?? [])}>
            {say && <p className={state === "withheld" ? "pg-moved-say pg-moved-withheld" : "pg-moved-say"} role="status">{say}</p>}
          </StepsCard>
        </PageContext.Provider>) },
      ...inputs.map((f): StageFigure => ({ id: f.id, title: f.title, render: (small) => <FigureCard small={small} title={f.title} unit={f.unit} sub={`${shown} against ${against}`} x={f.x} bands={ws.periods} fmt={f.fmt} axis={f.axis} series={f.series} /> })),
    ];
    body = <>
      {answer.length > 0 && <PeriodTiles label={`The move from ${against} to ${shown}, $ per passenger`} picked={row?.period} onPick={pick}
        tiles={answer.map((r) => ({ period: r.period, years: r.years, value: r.against === null ? "–" : <Move from={r.against} to={r.shown} />, line: r.against === null ? `${against} has no price for these years` : `${money(r.against)} to ${money(r.shown)}` }))} />}
      {figures.length ? <Stage key={presses} figures={figures} /> : <Card tone="effect" title={title} sub={`$ per passenger${sub && `, ${sub}`}`}><p className="pg-moved-none">{row ? `${against} has no price for these years.` : `${shown || "This model"} has no prices yet.`}</p></Card>}
    </>;
  } else {
    const pair = pairs.find((p) => p.key === picked) ?? mostMoved(pairs, (p) => priceGap(p.from.shown, p.to.shown));
    const found = pair ? periodSteps(parts, pair.from, yearsOf(pair.from.period), pair.to, yearsOf(pair.to.period)) : null;
    const say = !pair || found?.length ? null : found ? "Nothing moved it" : "The steps could not be worked out";
    body = pair ? <>
      <PeriodTiles label={`The move from one period to the next, $ per passenger, ${shown}`} picked={pair.key} onPick={pick}
        tiles={pairs.map((p) => ({ period: p.key, years: "", value: <Move from={p.from.shown} to={p.to.shown} />, line: `${money(p.from.shown)} to ${money(p.to.shown)}` }))} />
      <StepsCard tone="effect" title={`From ${pair.key}`} unit="$ per passenger" sub={shown} fmt={money} from={{ name: `${pair.from.period}, ${pair.from.years}`, value: cent(pair.from.shown) }} to={{ name: `${pair.to.period}, ${pair.to.years}`, value: cent(pair.to.shown) }} steps={open(found ?? [])}>
        {say && <p className="pg-moved-say" role="status">{say}</p>}
      </StepsCard>
    </> : <Card tone="effect" title="One period and the next" sub={`$ per passenger, ${shown}`}><p className="pg-moved-none">{answer.length ? `${shown} has one pricing period.` : `${shown || "This model"} has no prices yet.`}</p></Card>;
  }
  return (
    <div className="pg-moved-page">
      {against && <div className="pg-moved-choice"><Segmented label="Compare" value={between} onChange={(b) => { setWanted(b); setPicked(null); }} options={[{ id: "scenarios", name: `From ${ws.nameOf(against)} to ${ws.nameOf(shown)}` }, { id: "periods", name: "One period and the next" }]} /></div>}
      {body}
    </div>
  );
}
