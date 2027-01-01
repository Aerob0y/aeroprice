/** The pages' small parts (UI-PG-028 to UI-PG-038, 043, 045 to 049, 052 to 054). */
import { readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Card, DataTable, FigureCard, FigureNumbers, HoldButton, PeriodTiles, Receipt, ReceiptCard, Segmented, ShareMenu, Stepper, StepsCard, Tick, type Column } from "../src/app/components/pages/parts.js";
import { fileName } from "../src/app/components/pages/picture.js";
import { Stage } from "../src/app/components/pages/Stage.js";
import { dollars, drawReceipt, figureTable, heldStep, readStep, receiptAmount, receiptScale, receiptTable, sortRows, stepText, swapped, tableLines } from "../src/app/pages/figure.js";

const money = dollars(2), none = () => undefined;
const css = readFileSync("src/app/components/pages/parts.css", "utf8");

describe("cards and share", () => {
  it("has one button in words (covers UI-PG-028)", () => {
    const out = html(<ShareMenu title="Passengers" numbers={() => ({ title: "", sub: "", unit: "", head: [], rows: [] })} />);
    expect(out).toContain('aria-haspopup="menu" aria-expanded="false" aria-label="Share Passengers"');
    expect(out).toContain(">Share</span>");
    expect(fileName("Price: FY2028/29?")).toBe("Price FY28 29");
    const src = readFileSync("src/app/components/pages/parts.tsx", "utf8");
    for (const w of ["Download picture", "Copy picture", "Download numbers", "Add to pack"]) expect(src).toContain(`name: "${w}"`);
  });
  it("puts the subtitle under the title, on the bar of its tone (covers UI-PG-029)", () => {
    expect(html(<Card tone="cause" title="Passengers" sub="million">x</Card>)).toBe('<section class="pg-card pg-cause" aria-label="Passengers"><header><div class="pg-card-head"><h2>Passengers</h2><p>million</p></div></header><div class="pg-card-body">x</div></section>');
    for (const t of ["--pg-cause: #2F5488", "--pg-cause-tint: #E6EDF6", "--pg-effect: #0E6B6B", "--pg-effect-tint: #E3EFEE", "--pg-up: #C8781E"]) expect(css).toContain(t);
  });
  it("keeps the title's width, its controls dropping under it, and lies flat on another card (covers UI-PG-045)", () => {
    expect(css).toMatch(/\.pg-card > header \{[^}]*flex-wrap: wrap/);
    expect(css).toMatch(/\.pg-card-head \{[^}]*min-width: min\(100%, 230px\)/);
    expect(css).toMatch(/\.pg-card-head p \{ width: 0; min-width: 100%/);
    expect(html(<Card flat title="A">x</Card>)).toContain('class="pg-card pg-plain pg-flat"');
    expect(css).toMatch(/\.pg-flat \{ border: 0;[^}]*background: none/);
    expect(html(<FigureCard flat title="A" x={["FY2026"]} fmt={String} series={[{ name: "A", values: [1] }]} />)).toContain("pg-flat");
  });
  it("gives every control a thumb's height on a phone (covers UI-PG-049)", () => {
    const phone = css.slice(css.indexOf("@media (max-width: 699px)")), frame = readFileSync("src/app/components/pages/frame.css", "utf8"), small = frame.slice(frame.indexOf("@media (max-width: 699px)"));
    for (const c of [".pg-button", ".pg-seg button", ".pg-seg-list select", ".pg-menu button", ".pg-key button", ".pg-step button", ".pg-table thead button"]) expect(phone, c).toMatch(new RegExp(`${c.replace(/\./g, "\\.")}[^{}]*\\{[^}]*min-height: 44px`));
    for (const c of [".pg-pages button", ".pg-pick-both", ".menu-button", ".pg-trying .pg-act", ".next-row .tab"]) expect(small, c).toMatch(new RegExp(`${c.replace(/\./g, "\\.")}[^{}]*\\{[^}]*min-height: 44px`));
    expect(phone).toMatch(/\.pg-table \{ --row: 44px/);
  });
  it("offers what it is cut by, Chart or Table, and Share; small, the figure alone (covers UI-PG-032)", () => {
    const f = { title: "Passengers", unit: "million", x: ["FY2026", "FY2027"], fmt: String, bands: [{ period: "PSE4", years: ["FY2026", "FY2027"] }], series: [{ name: "A", values: [1, 2] }, { name: "B", role: "against" as const, values: [1, null] }] };
    const out = html(<FigureCard {...f} cut={{ label: "Cut by", value: "a", onChange: none, options: [{ id: "a", name: "Total" }, { id: "b", name: "Market" }] }} />);
    expect(out).toMatch(/aria-label="Cut by".*Total.*Market.*aria-label="Show as".*Chart.*Table.*Share/);
    expect(out).not.toContain("<h3>");
    expect(html(<FigureCard {...f} small />)).not.toMatch(/pg-card|<button/);
    expect(html(<StepsCard title="S" from={{ name: "B", value: 2 }} to={{ name: "A", value: 1 }} steps={[{ name: "x", value: -1 }]} fmt={money} />)).toContain("Show as");
    const table = html(<FigureNumbers table={figureTable(f)} fmt={f.fmt} bands={f.bands} />);
    expect(table).toMatch(/PSE4.*FY26.*FY27.*<th scope="row"[^>]*>A<\/th>.*>1<.*>2<.*>B<.*–/);
  });
});

describe("choices and steppers", () => {
  it("writes a choice out in words, with a labelled list ready (covers UI-PG-031)", () => {
    const out = html(<Segmented label="Cut by" options={[{ id: "a", name: "Total" }, { id: "b", name: "Market" }]} value="b" onChange={none} />);
    expect(out).toContain('<div class="pg-seg" role="group" aria-label="Cut by"><button aria-pressed="false">Total</button><button aria-pressed="true">Market</button></div>');
    expect(readFileSync("src/app/components/pages/parts.tsx", "utf8")).toMatch(/pg-seg-list"><span>\{props\.label\}<\/span><select/);
  });
  it("reads what is typed and writes the sign (covers UI-PG-030)", () => {
    expect(["5", "5%", "+5", "-5", "−5", "− 5 %", "2 years", ".5", "1.25 points"].map(readStep)).toEqual([5, 5, 5, -5, -5, -5, 2, 0.5, 1.25]);
    expect(["", "-", "five", "5-", "1.2.3"].map(readStep)).toEqual([null, null, null, null, null]);
    expect([stepText(5, "%"), stepText(-5, "%"), stepText(0, "%"), stepText(1, "years"), stepText(-2, "years"), stepText(0.5, "points", 0.25), stepText(1, "%", 0.5)]).toEqual(["+5%", "−5%", "0%", "+1 year", "−2 years", "+0.50 points", "+1.0%"]);
    expect([heldStep(0.1 + 0.2), heldStep(12, -5, 10), heldStep(-9, -5)]).toEqual([0.3, 10, -5]);
    const out = html(<Stepper label="Later by" value={10} onChange={none} unit="years" max={10} />);
    expect(out).toMatch(/aria-label="Later by: down 1 year">−<.*value="\+10 years".*aria-label="Later by: up 1 year" disabled=""/);
    // Held, either button goes on by itself (HoldButton).
    expect(out.match(/class="pg-hold"/g)).toHaveLength(2);
    expect(html(<HoldButton label="Up" act={none} className="x">+</HoldButton>)).toBe('<button class="pg-hold x" aria-label="Up">+</button>');
  });
  it("is narrower, unsigned or at rest on a value of its own where asked (covers UI-PG-046)", () => {
    const cost = (value: number) => html(<Stepper label="Cost" value={value} onChange={none} unit="%" unsigned unchanged={100} size="small" />);
    expect(cost(80)).toMatch(/pg-stepper-small.*pg-changed.*value="80%"/);
    expect(cost(100)).toContain('value="100%"');
    expect(cost(100)).not.toContain("pg-changed");
    expect(html(<Stepper label="Cost" value={0} onChange={none} />)).not.toContain("pg-changed");
    expect([stepText(80, "%", 1, false), stepText(-5, "%", 1, false)]).toEqual(["80%", "−5%"]);
    // The label read out belongs to the stepper's own box, so it can never widen a page.
    expect(css).toMatch(/\.pg-stepper \{ position: relative/);
  });
  it("is on, off or part, and part is said (covers UI-PG-048)", () => {
    const tick = (state: "on" | "off" | "part") => html(<Tick state={state} label="All of Plan" onChange={none} />);
    expect(tick("on")).toBe('<input type="checkbox" aria-label="All of Plan" checked=""/>');
    expect(tick("off")).not.toMatch(/checked/);
    expect(tick("part")).toMatch(/aria-checked="mixed"/);
    // Pressed, `part` and `off` both ask for all of them.
    expect(readFileSync("src/app/components/pages/parts.tsx", "utf8")).toContain('onChange={() => props.onChange(state !== "on")}');
  });
});

interface R { name: string; plan: string; cost: number | null }
const rows: R[] = [{ name: "a", plan: "One", cost: 2 }, { name: "b", plan: "Two", cost: null }, { name: "c", plan: "One", cost: 10 }, { name: "d", plan: "One", cost: 0.1 }, { name: "e", plan: "One", cost: 0.2 }];
const columns: Column<R>[] = [{ key: "name", head: "Project", cell: (r) => r.name }, { key: "cost", head: "Cost", unit: "$m", align: "right", over: "Money", cell: (r) => r.cost?.toFixed(1), bar: (r) => (r.cost ?? 0) / 10, sort: (r) => r.cost }];

describe("the table", () => {
  it("sorts by a column either way, blanks last (covers UI-PG-033)", () => {
    expect(sortRows(rows, (r) => r.cost, true).map((r) => r.name)).toEqual(["c", "a", "e", "d", "b"]);
    expect(sortRows(rows, (r) => r.cost, false).map((r) => r.name)).toEqual(["d", "e", "a", "c", "b"]);
    expect(sortRows(["P10", "P2"], (r) => r, false)).toEqual(["P2", "P10"]);
  });
  it("puts units in the heading, a bar beside the number, a dash for nothing and the total at the foot (covers UI-PG-033)", () => {
    const out = html(<DataTable columns={columns} rows={rows} rowKey={(r) => r.name} total={{ cost: "12.3" }} />);
    expect(out).toMatch(/<th scope="colgroup"[^>]*><span class="pg-over">Money<\/span>/);
    expect(out).toContain("Cost<small>$m</small>");
    expect(out).toMatch(/<i style="width:20%"><\/i><\/span><span style="min-width:4ch">2\.0</);
    expect(out).toContain('<span class="pg-none">–</span>');
    expect(out).toMatch(/<tfoot><tr><th scope="row" class="pg-first">Total<\/th><td class="pg-num pg-edge">.*12\.3/);
    for (const rule of [/\.pg-table thead \{ position: sticky; top: 0/, /\.pg-first \{ position: sticky; left/, /\.pg-table tfoot \{ position: sticky; bottom: 0/, /tabular-nums/]) expect(css).toMatch(rule);
  });
  it("gives a column the width asked for and shares the rest (covers UI-PG-047)", () => {
    const sized = html(<DataTable columns={[{ ...columns[0]!, width: 150 }, { ...columns[1]!, size: 80 }, { key: "x", head: "X", cell: () => null, size: "18%" }]} rows={rows} rowKey={(r) => r.name} lead={() => null} />);
    expect(sized).toContain('<table style="table-layout:fixed;min-width:272px"><colgroup><col style="width:42px"/><col/><col style="width:80px"/><col style="width:18%"/></colgroup>');
    expect(html(<DataTable columns={columns} rows={rows} rowKey={(r) => r.name} />)).not.toContain("colgroup>");
  });
  it("groups rows with a count and a fold, smaller ones in one line (covers UI-PG-034)", () => {
    const group = { of: (r: R) => r.plan, rest: (r: R) => (r.cost ?? 0) < 1 }, kinds = (...sets: ReadonlySet<string>[]) => tableLines(rows, group, ...sets).map((l) => (l.kind === "row" ? l.row.name : `${l.kind} ${l.group} ${l.rows.length}`));
    expect(kinds()).toEqual(["group One 4", "a", "c", "rest One 2", "group Two 1", "b"]);
    expect(kinds(new Set(["Two"]), new Set(["One"]))).toEqual(["group One 4", "a", "c", "rest One 2", "d", "e", "group Two 1"]);
  });
  it("opens a row in place, strikes out one left out and has room for a tick (covers UI-PG-034)", () => {
    const out = html(<DataTable columns={columns} rows={rows} rowKey={(r) => r.name} onRow={none} open="a" renderOpen={(r) => <em>{`more on ${r.name}`}</em>} faded={(r) => r.name === "c"} lead={(r) => <input type="checkbox" aria-label={r.name} readOnly checked />}
      group={{ of: (r) => r.plan, noun: "projects", cells: (_, l) => ({ cost: String(l.length * 100) }), rest: { is: (r) => (r.cost ?? 0) < 1, name: (n) => `${n} smaller projects` } }} />);
    expect(out).toContain("<em>more on a</em>");
    expect(out).toMatch(/class="pg-press pg-faded pg-in"/);
    expect(out).toMatch(/One <small>4 projects<\/small>.*400.*2 smaller projects.*Two <small>1 project<\/small>/);
    expect(out).toContain('<td class="pg-lead"><label><input');
    expect(out).toContain('<button class="pg-row-name" aria-expanded="true">a</button>');
  });
  it("counts a group in the page's words, or not at all (covers UI-PG-052)", () => {
    const out = html(<DataTable columns={columns} rows={rows} rowKey={(r) => r.name} group={{ of: (r) => r.plan, noun: "projects", count: (g, l) => (g === "One" ? `3 of ${l.length} in` : null) }} />);
    expect(out).toContain("<span>One <small>3 of 4 in</small></span>");
    expect(out).toContain("<span>Two</span>");
  });
  it("draws a row as left out or as quiet (covers UI-PG-053)", () => {
    const out = html(<DataTable columns={columns} rows={rows.slice(0, 3)} rowKey={(r) => r.name} look={(r) => (r.name === "a" ? "out" : r.name === "b" ? "quiet" : undefined)} />);
    expect(out).toMatch(/<tr class="pg-faded"><th[^>]*>a<.*<tr class="pg-quiet"><th[^>]*>b<.*<tr><th[^>]*>c</);
    expect(css).toMatch(/\.pg-quiet > :not\(\.pg-lead\) \{ color: var\(--quiet\); \}/);
  });
  it("lets bars fill their column or lie under the number (covers UI-PG-054)", () => {
    expect(html(<DataTable columns={columns} rows={rows} rowKey={(r) => r.name} bars="under" />)).toMatch(/class="pg-table pg-bars-under"/);
    expect(html(<DataTable columns={columns} rows={rows} rowKey={(r) => r.name} />)).not.toContain("pg-bars");
    expect(css).toMatch(/\.pg-bars-fill \.pg-bar \{ flex: 1 1 0/);
    expect(css).toMatch(/\.pg-bars-under \.pg-bar \{ position: absolute/);
    expect(html(<DataTable columns={[{ ...columns[0]!, width: 150 }, { ...columns[1]!, size: "clamp(60px, 10cqw, 90px)" }]} rows={rows} rowKey={(r) => r.name} />)).toContain('<col style="width:clamp(60px, 10cqw, 90px)"/>');
    expect(css).toMatch(/\.pg-table-box \{[^}]*container-type: inline-size/);
  });
});

describe("receipt, fact, tiles and stage", () => {
  const parts = [{ name: "Running costs", term: "opex", value: 9, against: 10, onOpen: none, page: "Costs" }, { name: "Less other income", value: 2, against: -1, less: true }];
  it("draws every part on one scale, what is taken off to the left of zero (covers UI-PG-035)", () => {
    expect([receiptAmount({ less: true }, 2), receiptAmount({ less: true }, -2), receiptAmount({}, -2)]).toEqual([-2, -2, -2]);
    const s = receiptScale(parts);
    expect([s.zero, s.of(9), s.of(-2)]).toEqual([2 / 12, 9 / 12, 2 / 12]);
    const out = html(<Receipt rows={parts} fmt={money} shown="A" against="B" total={{ name: "The price", value: 7, against: 9 }} />);
    expect(out).toMatch(/<button class="pg-receipt-row">.*Running costs<small> \(opex\)<\/small>.*\$9\.00.*\$10\.00.*Costs<svg/);
    expect(out).toContain('<b class="pg-receipt-value">−$2.00</b><span class="pg-receipt-against">−$1.00</span>');
    expect(out).toMatch(/pg-receipt-total.*The price.*\$7\.00.*\$9\.00/);
  });
  it("never folds a figure, and fills the height there is (covers UI-PG-035)", () => {
    expect(css).toMatch(/\.pg-receipt-value \{[^}]*white-space: nowrap/);
    expect(css).toMatch(/\.pg-receipt-against \{[^}]*white-space: nowrap/);
    // Three lines in the 900 by 500 it is taken to have until it is laid out: tall ones, so larger type.
    expect(html(<Receipt rows={parts} fmt={money} total={{ name: "The price", value: 7 }} />)).toContain("pg-receipt-mid");
    expect(html(<Receipt rows={Array.from({ length: 12 }, (_, i) => ({ name: `Part ${i}`, value: i }))} fmt={money} />)).not.toMatch(/pg-receipt-(mid|large)/);
  });
  it("stands on a card with Share, and small is names and bars alone (covers UI-PG-043)", () => {
    const receipt = { rows: parts, fmt: money, shown: "A", against: "B", total: { name: "The price", value: 7, against: 9 } };
    expect(html(<ReceiptCard title="What it pays for" unit="$" cut={{ label: "Cut by", value: "a", onChange: none, options: [{ id: "a", name: "Kind" }, { id: "b", name: "Charge" }] }} {...receipt} />)).toMatch(/aria-label="Cut by".*Kind.*Charge.*aria-label="Share What it pays for".*pg-receipt-row/);
    const small = html(<ReceiptCard small title="What it pays for" sub="PSE4" {...receipt} />);
    expect(small).toMatch(/<h3>What it pays for<\/h3><p>PSE4<\/p>.*<li><span>Running costs<\/span><span class="pg-receipt-bar">/);
    expect(small).not.toMatch(/\$|<button|pg-card/);
    const t = receiptTable({ ...receipt, title: "T" }), said = drawReceipt(receipt, 960, 440).flatMap((m) => (m.k === "text" ? [m.text] : []));
    expect([t.head, t.rows]).toEqual([["A", "B"], [{ name: "Running costs (opex)", values: [9, 10] }, { name: "Less other income", values: [-2, -1] }, { name: "The price", values: [7, 9], total: true }]]);
    for (const w of ["A", "B", "Less other income", "$9.00", "$10.00", "−$2.00", "−$1.00", "$7.00"]) expect(said).toContain(w);
    // With nothing compared there is one column.
    expect(receiptTable({ rows: [{ name: "x", value: 1 }], fmt: money, shown: "A", title: "T" })).toMatchObject({ head: ["A"], rows: [{ values: [1] }] });
    expect(html(<ReceiptCard title="T" rows={[]} fmt={money} />)).not.toContain("Share");
  });
  it("swaps a small figure into the large spot and back (covers UI-PG-036)", () => {
    const home = ["a", "b", "c", "d"], once = swapped(home, "b", home), twice = swapped(once, "d", home);
    expect([once, twice, swapped(twice, "a", home)]).toEqual([["b", "a", "c", "d"], ["d", "a", "c", "b"], home]);
    const out = html(<Stage main="b" figures={["a", "b", "c", "d", "e"].map((id) => ({ id, title: id.toUpperCase(), render: (small: boolean) => `${id}:${small}` }))} />);
    expect(out).toContain('<div class="pg-stage-main">b:false</div>');
    expect(out.match(/aria-label="Show \w large"/g)).toEqual(['aria-label="Show A large"', 'aria-label="Show C large"', 'aria-label="Show D large"']);
  });
  it("has no headline sentence for a page to put over its content (covers UI-PG-037)", () => {
    const dir = "src/app/components/pages", files = readdirSync(dir).filter((f) => /\.(tsx|css)$/.test(f)).map((f) => readFileSync(`${dir}/${f}`, "utf8"));
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) expect(f).not.toMatch(/pg-fact|<Fact[ >]/);
  });
  it("gives each period a tile and marks the picked one (covers UI-PG-038)", () => {
    const out = html(<PeriodTiles label="Price" picked="PSE5" onPick={none} tiles={[{ period: "PSE4", years: "FY2026 to FY2028", value: "$15.83" }, { period: "PSE5", years: "FY2029 to FY2033", value: "$19.46", line: "B $20.96" }]} />);
    expect(out).toContain('<b>PSE4</b> <span>FY26 to FY28</span></span><strong>$15.83</strong></button>');
    expect(out).toMatch(/aria-pressed="true" data-picked="true">.*PSE5.*B \$20\.96/);
    // An even share of the row, and never less than its figures on one line.
    expect(css).toMatch(/\.pg-tiles \{[^}]*grid-auto-columns: minmax\(min-content, 1fr\)[^}]*overflow-x: auto/);
    expect(css).toMatch(/\.pg-tile strong \{[^}]*white-space: nowrap/);
    expect(html(<PeriodTiles label="Price" tiles={[{ period: "P1", years: "", value: "1", line: "$20.96 to $19.46" }, { period: "P2", years: "", value: "1", line: "$1.50 less than Last plan ($20.96)" }]} />).match(/pg-tile-whole/g)).toHaveLength(1);
  });
});
