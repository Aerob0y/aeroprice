/** Throwaway: every part of the pages UI with Ridgeway's figures. Opened at /pages-gallery.html in the dev server; not part of the app. */
import { useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Table } from "../../../contracts/table.js";
import { decodeSnapshot } from "../../../engine/snapshot.js";
import { projectRegister, type ProjectLine } from "../../../graphing/projectRegister.js";
import { bundledResults } from "../../southlake.js";
import { dollars, dollarTick } from "../../pages/figure.js";
import "../../styles.css";
import { Figure, type FigureProps } from "./Figure.js";
import { Card, DataTable, Fact, FigureCard, PeriodTiles, Receipt, Segmented, Stepper, StepsCard, type Column } from "./parts.js";
import { Stage } from "./Stage.js";

const A = "Minimal capex", B = "Last plan";
const money = dollars(2), tick = dollarTick;
const txt = (v: unknown) => String(v ?? "");

function App(props: { results: Record<string, Table> }) {
  const T = (id: string) => props.results[id]!.rows, avg = T("average_price").filter((r) => r.Version === A);
  const years = avg.map((r) => txt(r.FY)), bands = [...new Set(avg.map((r) => txt(r.Period)))].map((period) => ({ period, years: avg.filter((r) => r.Period === period).map((r) => txt(r.FY)) }));
  const by = (id: string, v: string, col: string, over: readonly string[], keep: (r: Table["rows"][number]) => boolean = () => true, scale = 1) => over.map((fy) => T(id).filter((r) => r.Version === v && r.FY === fy && keep(r)).reduce((a, r) => a + Number(r[col] ?? 0), 0) / scale);
  const price = (v: string) => years.map((fy) => Number(T("average_price").find((r) => r.Version === v && r.FY === fy)!["Average price"]));
  const [cut, setCut] = useState("total"), [costCut, setCostCut] = useState("division"), [growth, setGrowth] = useState(1), [period, setPeriod] = useState("PSE5"), [opex, setOpex] = useState(0), [later, setLater] = useState(1), [wacc, setWacc] = useState(-0.25);
  const mine = by("input:traffic", A, "Passengers", years, undefined, 1e6), theirs = by("input:traffic", B, "Passengers", years, undefined, 1e6);
  let m = 1;
  const trial = mine.map((v, i) => v * (m *= i < 3 ? 1 : 1 + growth / 100));
  const markets = ["Domestic", "International", "General aviation"], airlines = [...new Set(T("input:traffic").map((r) => txt(r.Airline)))];
  const cutTo = (col: string, names: readonly string[]) => names.map((name) => ({ name, role: "part" as const, values: by("input:traffic", A, "Passengers", years, (r) => r[col] === name, 1e6) }));
  const pax: FigureProps = { title: "Passengers", unit: "million", sub: `${A} against ${B}`, x: years, bands, fmt: (v) => v.toFixed(2), axis: (v) => String(+v.toFixed(2)), stacked: cut !== "total",
    series: [...(cut === "total" ? [{ name: A, role: "shown" as const, values: mine }] : cutTo(cut === "market" ? "Market" : "Airline", cut === "market" ? markets : airlines)), { name: B, role: "against" as const, values: theirs }, ...(cut === "total" && growth ? [{ name: "Your changes", role: "trial" as const, values: trial }] : [])] };
  const divisions = [...new Set(T("opex_forecast").map((r) => txt(r.Division)))];
  const costs: FigureProps = { title: "Running costs (opex)", unit: "$ million", sub: `${A} against ${B}`, x: years, bands, stacked: true, fmt: (v) => v.toFixed(1), axis: (v) => String(+v.toFixed(1)),
    series: [...divisions.map((name) => ({ name, role: "part" as const, values: by("opex_forecast", A, "Amount", years, (r) => r.Division === name, 1e3) })).filter((s) => s.values.some((v) => v)), { name: B, role: "against", values: by("opex_forecast", B, "Amount", years, undefined, 1e3) }] };
  const prices: FigureProps = { title: "The price each year", unit: "$ per passenger", sub: `${A} against ${B}`, x: years, bands, breaks: true, fmt: money, axis: tick, series: [{ name: A, kind: "line", role: "shown", values: price(A), color: "#0E6B6B" }, { name: B, role: "against", values: price(B) }] };
  const blocks: [string, string, string, string][] = [["Opex", "Running costs", "opex", "Costs"], ["Depreciation", "Assets wearing out", "depreciation", "Projects"], ["Return on capital", "Return on investment", "WACC", "Rules"], ["Tax", "Tax", "", ""], ["Other revenue", "Less other income", "", ""], ["Revaluation", "Less rise in asset values", "revaluation", "Rules"]];
  const part = (v: string, block: string, over: readonly string[]) => T("price_build_up").filter((r) => r.Version === v && r.Block === block && over.includes(txt(r.FY))).reduce((a, r) => { const vol = T("prices").find((q) => q.Version === v && q.FY === r.FY && q.Charge === r.Charge)!; return a + Number(r["Part of price"]) * Number(vol.Volume); }, 0);
  const seats = (v: string, over: readonly string[]) => T("average_price").filter((r) => r.Version === v && over.includes(txt(r.FY))).reduce((a, r) => a + Number(r.Passengers), 0);
  const level = (v: string, over: readonly string[]) => T("average_price").filter((r) => r.Version === v && over.includes(txt(r.FY))).reduce((a, r) => a + Number(r.Revenue) * 1000, 0) / seats(v, over);
  const on = bands.find((b) => b.period === period)!.years, scaleOf = (v: string) => level(v, on) / (blocks.reduce((a, [b]) => a + part(v, b, on), 0) / seats(v, on) || 1);
  const amount = (v: string, b: string) => (part(v, b, on) / seats(v, on)) * scaleOf(v);
  const made: FigureProps = { title: "What the price is made of", unit: "$ per passenger", sub: A, x: years, bands, stacked: true, fmt: money, axis: tick, series: blocks.map(([b, name]) => ({ name, role: "part" as const, values: years.map((fy) => part(A, b, [fy]) / seats(A, [fy])) })) };
  const y19 = Array.from({ length: 19 }, (_, i) => `FY${2025 + i}`), lens = [1, 3, 3, 3, 3, 3, 3];
  let from = 0;
  const b7 = lens.map((n, i) => ({ period: `PSE${i + 3}`, years: y19.slice(from, (from += n)) }));
  const wave = (a: number, g: number, k: number) => y19.map((_, i) => a * (1 + g * i) + Math.sin(i * k) * a * 0.06);
  const long: FigureProps = { title: "Running costs, nineteen years", unit: "$ million", sub: "a made-up airport", x: y19, bands: b7, stacked: true, fmt: (v) => v.toFixed(1), axis: (v) => String(v), series: [...["Terminal operations", "Airfield", "Security screening", "Corporate", "Commercial", "Utilities", "Property", "Technology"].map((name, k) => ({ name, role: "part" as const, values: wave(9 - k, 0.03 + k * 0.004, k + 1) })), { name: "Last plan", role: "against", values: wave(39, 0.05, 0.6) }] };
  const longLines: FigureProps = { title: "Price, nineteen years", unit: "$ per passenger", sub: "a made-up airport", x: y19, bands: b7, breaks: true, fmt: money, axis: tick, series: [{ name: "Shown scenario", kind: "line", role: "shown", values: y19.map((_, i) => 14 + Math.floor((i + 2) / 3) * 1.3 + ((i + 2) % 3) * 0.3) }, { name: "Another scenario with a long name", role: "against", values: y19.map((_, i) => 13 + Math.floor((i + 2) / 3) * 1.7 + ((i + 2) % 3) * 0.35) }] };

  const reg = projectRegister(props.results.project_impacts, props.results["input:capex"], props.results["input:asset_classes"], A, props.results.allocation)!, reg2 = projectRegister(props.results.project_impacts, props.results["input:capex"], props.results["input:asset_classes"], B, props.results.allocation)!;
  const other = new Map(reg2.lines.map((l) => [l.project, l]));
  const [off, setOff] = useState<ReadonlySet<string>>(new Set(["1.1.01 Runway reseal"])), [open, setOpen] = useState<string | null>(null);
  const adds = (l: ProjectLine, p: string) => Number(l.perPassenger[p] ?? 0), spend = (l: ProjectLine) => Number(l.spend) / 1000, most = Math.max(...reg.lines.flatMap((l) => reg.periods.map((p) => adds(l, p))));
  const split = (n: string) => { const s = /^([\d.]+)\s+(.*)$/.exec(n); return s ? <><small className="g-code">{s[1]}</small> {s[2]}</> : n; };
  const cols: Column<ProjectLine>[] = [
    { key: "name", head: "Project", cell: (l) => split(l.project), sort: (l) => l.project, width: 260 },
    { key: "cost", head: "Cost", unit: "$m", align: "right", cell: (l) => spend(l).toFixed(1), sort: spend },
    { key: "year", head: "Opens", align: "right", cell: (l) => l.commissioned.split(", ")[0], sort: (l) => l.commissioned },
    ...reg.periods.map((p): Column<ProjectLine> => ({ key: p, head: p, unit: "$", over: "Adds per passenger", align: "right", cell: (l) => (adds(l, p) ? adds(l, p).toFixed(2) : null), bar: (l) => adds(l, p) / most, sort: (l) => adds(l, p) })),
    { key: "other", head: `In ${B}`, cell: (l) => { const o = other.get(l.project); return !o ? "Not in it" : Math.abs(spend(o) - spend(l)) > 0.05 ? `$${spend(o).toFixed(1)}m` : o.commissioned !== l.commissioned ? o.commissioned : "Same"; } },
  ];
  const total = (ls: readonly ProjectLine[]) => ({ cost: ls.reduce((a, l) => a + spend(l), 0).toFixed(1), ...Object.fromEntries(reg.periods.map((p) => [p, ls.reduce((a, l) => a + adds(l, p), 0).toFixed(2)])) });
  const tickFor = (ls: readonly ProjectLine[], label: string) => <input type="checkbox" aria-label={label} checked={ls.every((l) => !off.has(l.project))} onChange={() => setOff((was) => { const next = new Set(was), all = ls.every((l) => !was.has(l.project)); for (const l of ls) { if (all) next.add(l.project); else next.delete(l.project); } return next; })} />;
  const S = (p: { id: string; h?: number | string; children: ReactNode }) => <div id={p.id} className="g-sec" style={{ height: p.h }}>{p.children}</div>;
  const opts = [{ id: "total", name: "Total" }, { id: "market", name: "Market" }, { id: "airline", name: "Airline" }];
  const price5 = level(A, on), priceB = level(B, on);
  const bars14: Column<number>[] = [{ key: "n", head: "Charge", cell: (r) => ["Airfield domestic jet passenger", "Airfield international passenger", "Terminal turboprop passenger", "Helicopter landing", "GA fixed wing landing"][r] }, ...years.map((y, i): Column<number> => ({ key: y, head: y, unit: "$", over: bands.find((b) => b.years.includes(y))!.period, align: "right", cell: (r) => (r === 3 && i < 2 ? null : (6.5 + r * 3.1 + i * 0.4).toFixed(2)), sort: (r) => r }))];
  return <div className="g">
    <style>{`.g{padding:16px 20px;display:flex;flex-direction:column;gap:16px;max-width:1920px;margin:0 auto}.g-sec{display:flex;gap:16px;min-width:0}.g-sec>*{min-width:0}.g-col{flex-direction:column}.g-code{color:var(--quiet);font-size:12px}.g-grow{display:flex}.g-grow input{position:absolute;padding:0;text-align:center;font-size:12.5px;font-weight:600;height:30px;border:1.5px solid #4C6C9C;border-radius:6px}.g-box{background:#fff;border:1px solid var(--line);border-radius:12px;padding:12px;display:flex;flex:1;flex-direction:column;gap:8px}.g-spend{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:24px}@media(max-width:699px){.g{padding:12px 0;gap:12px}.g-sec{flex-direction:column;height:auto!important}.g-sec>.pg-card{min-height:380px}.g-box{border:0;border-radius:0}.g-spend{grid-template-columns:minmax(0,1fr)}}`}</style>
    <S id="fact"><Fact>The price is <b>{money(price5)}</b> a passenger in {period}, <b>{money(Math.abs(price5 - priceB))}</b> {price5 < priceB ? "less" : "more"} than in {B}.</Fact></S>
    <PeriodTiles label="Average price per passenger" picked={period} onPick={setPeriod} tiles={bands.map((b) => { const a = level(A, b.years), c = level(B, b.years), d = +a.toFixed(2) - +c.toFixed(2); return { period: b.period, years: `${b.years[0]} to ${b.years[b.years.length - 1]}`, value: money(a), line: `${B} ${money(c)}, ${Math.abs(d) < 0.005 ? "the same" : `${d > 0 ? "+" : "−"}${money(Math.abs(d))}`}` }; })} />
    <S id="pax" h={560}>
      <FigureCard tone="cause" {...pax} cut={{ label: "Cut by", options: opts, value: cut, onChange: setCut }} onPack={() => undefined} under={(at) => <div style={{ position: "relative", height: 36 }}>{at.slot > 36 && years.map((y, i) => <input key={y} aria-label={`Growth ${y}`} defaultValue={`${(2 + i * 0.3).toFixed(1)}%`} style={{ position: "absolute", left: at.x(i) - at.slot * 0.4, width: at.slot * 0.8, top: 2, height: 30, padding: 0, textAlign: "center", fontSize: 12.5, fontWeight: 600, border: "1.5px solid #4C6C9C", borderRadius: 6 }} />)}</div>}>
        <div style={{ marginTop: 10 }}><Stepper label="Growth every year" value={growth} onChange={setGrowth} unit="%" step={0.5} min={-20} max={20} /></div>
      </FigureCard>
      <FigureCard tone="effect" {...prices} />
    </S>
    <S id="costs" h={520}><FigureCard {...costs} cut={{ label: "Cut by", value: costCut, onChange: setCostCut, options: [{ id: "total", name: "Total" }, { id: "division", name: "Division" }, { id: "pool", name: "Cost pool" }, { id: "per", name: "Per passenger" }] }} onPack={() => undefined} /><FigureCard tone="cause" {...long} cut={{ label: "Cut by", value: costCut, onChange: setCostCut, options: [{ id: "total", name: "Total" }, { id: "division", name: "Division" }, { id: "pool", name: "Cost pool" }, { id: "per", name: "Per passenger" }] }} /></S>
    <S id="long" h={440}><FigureCard {...longLines} /><FigureCard title="Price by kind of passenger" unit="$ per passenger" sub="what each pays" x={["Domestic jet", "International", "Turboprop", "Scenic and helicopter operators"]} fmt={money} axis={tick} series={[{ name: A, role: "shown", values: [14.2, 24.9, 9.1, -3.2] }, { name: B, role: "against", values: [15, 23, 9.5, -2] }]} /></S>
    <S id="stage" h={640}><Stage figures={[
      { id: "receipt", title: "What the price pays for", render: (small) => small ? <Figure {...made} small title="What the price pays for" /> : <Card tone="effect" title={`What ${money(price5)} pays for`} sub={`$ per passenger, ${period}`}><Receipt fmt={money} shown={A} against={B} total={{ name: "The price", value: price5, against: priceB }} rows={blocks.map(([b, name, term, page], k) => ({ name, term: term || undefined, value: amount(A, b), against: amount(B, b), less: k > 3, page, onOpen: page ? () => undefined : undefined }))} /></Card> },
      { id: "price", title: "The price each year", render: (small) => <FigureCard {...prices} small={small} /> },
      { id: "made", title: "What it is made of each year", render: (small) => <FigureCard {...made} small={small} /> },
      { id: "pax", title: "Passengers", render: (small) => <FigureCard {...pax} small={small} /> },
    ]} /></S>
    <S id="under" h={640}><Stage side="under" figures={[{ id: "costs", title: "Running costs", render: (small) => <FigureCard {...costs} small={small} /> }, { id: "long", title: "Nineteen years", render: (small) => <FigureCard {...long} small={small} /> }, { id: "pax", title: "Passengers", render: (small) => <FigureCard {...pax} small={small} /> }]} /></S>
    <S id="steps" h={460}><StepsCard tone="effect" title="From Last plan to Minimal capex" unit="$ per passenger" sub={period} from={{ name: B, value: 20.96 }} to={{ name: A, value: 19.46 }} fmt={money} onPack={() => undefined} steps={[["Passengers", -0.85], ["Running costs", 0.42], ["Projects", -1.92], ["Who pays what", 0], ["Return and rules", 0.65], ["Other income", 0.2]].map(([name, value]) => ({ name: name as string, value: value as number, onOpen: () => undefined }))} /></S>
    <S id="table"><Card title="Each project's share of the price" sub={`${A} against ${B}`}>
      <DataTable columns={cols} rows={[...reg.lines].sort((a, b) => adds(b, "PSE5") - adds(a, "PSE5"))} rowKey={(l) => l.project} tall="720px" total={{ name: `All ${reg.lines.length} projects`, ...total(reg.lines) }}
        group={{ of: (l) => l.plan, noun: "projects", cells: (_, ls) => total(ls), lead: (g, ls) => tickFor(ls, `All of ${g}`), rest: { is: (l) => reg.periods.every((p) => Math.abs(adds(l, p)) < 0.01), name: (n) => `${n} smaller projects`, cells: (ls) => total(ls) } }}
        lead={(l) => tickFor([l], l.project)} faded={(l) => off.has(l.project)} onRow={(l) => setOpen(open === l.project ? null : l.project)} open={open}
        renderOpen={(l) => <div className="g-spend"><div style={{ height: 230, display: "flex" }}><Figure title="What is spent" unit="$ million" x={y19.slice(0, 14)} fmt={(v) => v.toFixed(1)} series={[{ name: "Spent", role: "shown", values: y19.slice(0, 14).map((fy) => T("project_impacts").filter((r) => r.Version === A && r.Project === l.project && r.FY === fy).reduce((a, r) => a + Number(r.Spend) / 1000, 0)) }]} /></div><div style={{ display: "grid", gap: 10, alignContent: "start" }}><Stepper label="Later by" value={later} onChange={setLater} unit="years" min={-3} max={10} /><Stepper label="Cost" value={opex} onChange={setOpex} unit="%" step={5} min={-100} /></div></div>} />
    </Card></S>
    <S id="small"><Card title="Five rows, fourteen columns" sub="$"><DataTable columns={bars14} rows={[0, 1, 2, 3, 4]} rowKey={String} total={Object.fromEntries(years.map((y) => [y, "63.50"]))} /></Card></S>
    <S id="controls">
      <div className="g-box"><Stepper label="All running costs" value={opex} onChange={setOpex} unit="%" min={-100} max={100} /><Stepper label="Opens later by" value={later} onChange={setLater} unit="years" min={-5} max={10} /><Stepper label="Return on investment (WACC)" value={wacc} onChange={setWacc} unit="points" step={0.25} /><Stepper label="Nothing changed" value={0} onChange={() => undefined} unit="%" /></div>
      <div className="g-box"><Segmented label="Cut by" options={opts} value={cut} onChange={setCut} /><div style={{ width: 210 }}><Segmented label="Cut by" options={[...opts, { id: "aircraft", name: "Aircraft size" }]} value={cut} onChange={setCut} /></div></div>
      <Card tone="cause" title="Blue" sub="what you change" actions={<Segmented label="Cut by" options={opts} value={cut} onChange={setCut} />} /><Card tone="effect" title="Teal" sub="what comes of it" actions={<Segmented label="Cut by" options={opts} value={cut} onChange={setCut} />} />
    </S>
    <div id="tiles7"><PeriodTiles label="Price" picked="PSE7" onPick={() => undefined} tiles={b7.map((b, i) => ({ period: b.period, years: b.years.length > 1 ? `${b.years[0]} to ${b.years[b.years.length - 1]}` : b.years[0]!, value: money(14.5 + i * 1.3), line: `Last plan ${money(14.2 + i * 1.5)}` }))} /></div>
  </div>;
}

void (async () => {
  await Promise.all(["400 12px Inter", "600 12px Inter", "600 16px 'Inter Tight'"].map((f) => document.fonts.load(f))).catch(() => undefined);
  const results = Object.fromEntries((await decodeSnapshot((await bundledResults("ridgeway"))!)).map((e) => [e.id, e.table]));
  createRoot(document.getElementById("root")!).render(<App results={results} />);
})();
