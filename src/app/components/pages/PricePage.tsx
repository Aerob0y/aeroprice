/**
 * Price, the home page (UI-PG-PRICE-001 to 007): a tile for each pricing period, and for the one picked the price as a
 * receipt, with the price, what it is made of and the passengers by year beside it. It shows the scenario as it stands;
 * a trial is the frame's to show.
 */
import { useMemo, useState } from "react";
import { SERIES } from "../../theme.js";
import { dollarTick, toCent } from "../../pages/figure.js";
import { averageSeries, CUTS, gapWords, money, openingPeriod, pageName, partSeries, priceParts, receiptLines, type Cut } from "../../pages/price.js";
import { periodWords } from "../../pages/words.js";
import { isEmpty, type AnswerRow } from "../../pages/trial.js";
import type { Workspace } from "../../pages/workspace.js";
import { savedViewOf } from "../../story.js";
import { Card, FigureCard, PeriodTiles, ReceiptCard } from "./parts.js";
import { Stage, type StageFigure } from "./Stage.js";
import "./price.css";

const cent = toCent;
/** A price beside the compared one, under it on its tile (UI-PG-PRICE-001). */
function Gap(props: { row: AnswerRow; against: string }) {
  const { lead, rest, gap } = gapWords(props.row, props.against);
  return <>{lead && <><b className={gap > 0 ? "pg-price-up" : "pg-price-down"}>{lead}</b> </>}{rest}</>;
}

export function PricePage(props: { ws: Workspace }) {
  const { ws } = props, { results, shown, against } = ws;
  // UI-PG-065: the period picked is the workspace's, so it is the same one on What moved it and back here.
  const picked = ws.period, setPicked = ws.pickPeriod, [cut, setCut] = useState<Cut>("kind"), [presses, setPresses] = useState(0);
  const mine = useMemo(() => Object.fromEntries(CUTS.map((c) => [c.id, priceParts(results, shown, c.id)])), [results, shown]);
  const theirs = useMemo(() => Object.fromEntries(CUTS.map((c) => [c.id, against ? priceParts(results, against, c.id) : null])), [results, against]);
  const years = useMemo(() => ws.periods.flatMap((p) => p.years), [ws.periods]);
  const byYear = useMemo(() => {
    const line = (col: "Average price" | "Passengers", per: number, kind: "bar" | "line", color?: string) => [
      { name: shown, role: "shown" as const, kind, color, values: averageSeries(results.average_price, shown, col, years, per) },
      ...(against ? [{ name: against, role: "against" as const, values: averageSeries(results.average_price, against, col, years, per) }] : []),
    ];
    return { price: line("Average price", 1, "line", SERIES.teal), made: mine.kind ? partSeries(mine.kind, years) : [], passengers: line("Passengers", 1e6, "bar") };
  }, [results, shown, against, years, mine]);

  const period = ws.periods.find((p) => p.period === picked) ?? ws.periods.find((p) => p.period === openingPeriod(ws.periods, ws.ctx.actualYears?.["input:traffic"]));
  const row = ws.answer.find((r) => r.period === period?.period);
  if (!row || !period) return <div className="pg-price-page"><Card tone="effect" title="The price" sub={`$ per passenger, ${shown}`}><p className="pg-price-none">{`${shown || "This model"} has no prices yet.`}</p></Card></div>;

  // Only a cut whose parts make the price is offered (UI-PG-PRICE-003).
  const cuts = CUTS.map((c) => ({ ...c, lines: receiptLines(mine[c.id]!, row, theirs[c.id] ?? null, period.years, c.id) })).filter((c) => c.lines);
  const now = cuts.find((c) => c.id === cut) ?? cuts[0], lines = now?.lines ?? [], price = money(row.shown);
  const pair = against && row.against !== null ? against : null, sides = pair ? `${shown} against ${pair}` : shown;
  const title = now?.id === "charge" ? `The charges that make up ${price}` : `What ${price} pays for`;
  // With changes being tried this page is still the scenario as it is kept, and says so where the figures are.
  const spread = now?.id === "charge" ? "spread over every passenger, " : "", sub = `${spread}${periodWords(period)}, ${sides}${isEmpty(ws.trial) ? "" : ", without your changes"}`;
  const receipt = (small: boolean) => (
    <ReceiptCard tone="effect" small={small} title={title} unit="$ per passenger" sub={sub} subSmall={period.period} fmt={money} shown={ws.nameOf(shown)} against={pair ? ws.nameOf(pair) : undefined} fullNames={{ shown, against: pair ?? undefined }}
      cut={cuts.length > 1 ? { label: "Cut by", options: cuts, value: now!.id, onChange: (id) => setCut(id as Cut) } : undefined} total={{ name: "The price", value: cent(row.shown), against: pair ? cent(row.against!) : undefined }}
      rows={lines.map((l) => ({ name: l.name, term: l.term, value: l.value, against: pair ? l.against : undefined, color: l.color, page: pageName(l.page), onOpen: l.page ? () => ws.go(l.page!) : undefined }))} />
  );
  const common = { x: years, bands: ws.periods }, both = against ? `${shown} against ${against}` : shown;
  const figures: StageFigure[] = [
    { id: "receipt", title, render: receipt },
    { id: "price", title: "The price each year", render: (small) => <FigureCard tone="effect" small={small} title="The price each year" unit="$ per passenger" sub={both} {...common} breaks fmt={money} axis={dollarTick} series={byYear.price} onPack={() => ws.pack(savedViewOf("prices", 2, { version: shown, baseline: against }))} /> },
    ...(byYear.made.length ? [{ id: "made", title: "What the price is made of, each year", render: (small: boolean) => <FigureCard tone="effect" small={small} title="What the price is made of, each year" unit="$ per passenger" sub={shown} {...common} stacked fmt={money} axis={dollarTick} series={byYear.made} /> }] : []),
    { id: "passengers", title: "Passengers", render: (small) => <FigureCard small={small} title="Passengers" unit="million" sub={both} {...common} fmt={(v) => v.toFixed(2)} axis={(v) => String(Number(v.toFixed(2)))} series={byYear.passengers} /> },
  ];
  return (
    <div className="pg-price-page">
      <PeriodTiles label="Average price per passenger" picked={row.period} onPick={(p) => { setPicked(p); setPresses(presses + 1); }}
        tiles={ws.answer.map((r) => ({ period: r.period, years: r.years, value: money(r.shown), line: against ? <Gap row={r} against={against} /> : undefined }))} />
      {/* A period picked brings its receipt back to the large spot. */}
      <Stage key={presses} figures={figures} />
    </div>
  );
}
