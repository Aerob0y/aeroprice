/** The pages' figure (UI-PG-020 to UI-PG-027): what it is worked out from, and what it draws. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Figure, StepsFigure, type FigureProps } from "../src/app/components/pages/Figure.js";
import { axisTicks, CAUSE, DOWN, dollars, drawFigure, drawSteps, figureKey, figureTable, labelsAt, readAt, signed, stackOrder, stepsLieDown, tableCsv, UP, wrapName, type FigureData, type Mark, type StepsData } from "../src/app/pages/figure.js";
import { SERIES, WARM_GREY } from "../src/app/theme.js";

const years = (n: number, from = 2026) => Array.from({ length: n }, (_, i) => `FY${from + i}`);
const x = years(6), bands = [{ period: "PSE4", years: x.slice(0, 2) }, { period: "PSE5", years: x.slice(2) }];
const stack: FigureData = { title: "Running costs", unit: "$ million", sub: "Plan A against Plan B", x, bands, stacked: true, fmt: (v) => v.toFixed(1), series: [
  { name: "Airfield", role: "part", values: [1, 1, 1, 1, 1, 1] }, { name: "Terminal", role: "part", values: [4, 4, 5, 5, 6, 6] }, { name: "Rents", role: "part", values: [-2, -2, -2, -2, -2, -2] }, { name: "Plan B", role: "against", values: [4, 4, 4, 4, 4, null] }] };
const rects = (m: readonly Mark[], series: string) => m.filter((r) => r.k === "rect" && r.series === series) as Extract<Mark, { k: "rect" }>[];
const texts = (m: readonly Mark[]) => m.flatMap((t) => (t.k === "text" ? [t.text] : []));

describe("the value axis (covers UI-PG-020)", () => {
  it("starts at zero on round steps, four or five gridlines", () => {
    expect(axisTicks(0, 18.6)).toEqual([0, 5, 10, 15, 20]);
    expect(axisTicks(12, 19)).toEqual([0, 5, 10, 15, 20]);
    for (let high = 0.013; high < 5e6; high *= 1.37) {
      const t = axisTicks(0, high);
      expect(t[0]).toBe(0);
      expect(t[t.length - 1]!).toBeGreaterThanOrEqual(high * (1 - 1e-9));
      expect([4, 5]).toContain(t.length);
    }
  });
  it("goes below zero only for values below it", () => {
    const t = axisTicks(-3, 18);
    expect(t[0]!).toBeLessThanOrEqual(-3);
    expect(t).toContain(0);
    expect(t.length).toBeLessThanOrEqual(6);
  });
  it("passes over steps whose labels read alike, and copes with nothing", () => {
    const label = (v: number) => `$${Math.round(v)}m`, t = axisTicks(0, 3.3, 4, label);
    expect(new Set(t.map(label)).size).toBe(t.length);
    expect(axisTicks(0, 0)).toEqual([0, 1]);
  });
});

describe("year labels (covers UI-PG-021)", () => {
  it("writes all where they fit, else thins evenly and keeps each period's first", () => {
    expect(labelsAt(5, 50, 40)).toEqual([0, 1, 2, 3, 4]);
    expect(labelsAt(9, 21, 40)).toEqual([0, 2, 4, 6, 8]);
    const kept = labelsAt(13, 21, 40, [0, 3, 8]);
    for (const s of [0, 3, 8]) expect(kept).toContain(s);
    kept.forEach((k, i) => { if (i) expect((k - kept[i - 1]!) * 21).toBeGreaterThanOrEqual(40); });
  });
  it("names every period's first year among nineteen on a phone", () => {
    const all = years(19, 2025), lens = [1, 3, 3, 3, 3, 3, 3];
    let at = 0;
    const seven = lens.map((n, i) => ({ period: `PSE${i + 3}`, years: all.slice(at, (at += n)) }));
    for (const w of [300, 336]) {
      const t = texts(drawFigure({ ...stack, x: all, bands: seven, series: [{ name: "A", values: all.map(() => 5) }] }, w, 240).marks);
      for (const b of seven.slice(1)) expect(t).toContain(b.years[0]!.slice(-2));
    }
  });
});

describe("the drawing (covers UI-PG-022)", () => {
  const d = drawFigure(stack, 600, 300);
  it("stacks largest at the bottom, parts below zero under it, with a fifth between bars", () => {
    expect(stackOrder(stack.series.slice(0, 3)).map((s) => s.name)).toEqual(["Terminal", "Rents", "Airfield"]);
    const big = rects(d.marks, "Terminal")[0]!, small = rects(d.marks, "Airfield")[0]!, off = rects(d.marks, "Rents")[0]!;
    expect(small.y).toBeLessThan(big.y);
    expect(big.y + big.h).toBeLessThanOrEqual(d.y(0) + 0.1);
    expect(off.y).toBeCloseTo(d.y(0), 0);
    expect(big.w / d.slot).toBeCloseTo(0.8, 2);
  });
  it("shades and names the periods, and draws the compared scenario dashed and unstacked", () => {
    expect(texts(d.marks)).toEqual(expect.arrayContaining(["PSE4", "PSE5"]));
    const line = d.marks.find((m) => m.k === "path" && m.series === "Plan B") as Extract<Mark, { k: "path" }>;
    expect(line).toMatchObject({ stroke: WARM_GREY, dash: "6 4" });
    expect(line.d).toContain(` ${Math.round(d.y(4) * 10) / 10}`);
    expect(rects(d.marks, "Plan B")).toEqual([]);
  });
  it("draws the trial in blue over the bars", () => {
    const m = drawFigure({ ...stack, stacked: false, series: [{ name: "A", role: "shown", values: [1, 2, 3, 4, 5, 6] }, { name: "Trial", role: "trial", values: [1, 2, 4, 5, 6, 7] }] }, 600, 300).marks;
    const at = m.findIndex((k) => k.k === "path" && k.series === "Trial");
    expect(m[at]).toMatchObject({ stroke: CAUSE });
    expect(at).toBeGreaterThan(m.findIndex((k) => k.k === "rect" && k.series === "A"));
  });
  it("starts a price afresh in each period, and levels a line over names", () => {
    const moves = (p: Partial<FigureData>) => ((drawFigure({ ...stack, stacked: false, series: [{ name: "P", kind: "line", values: [1, 2, 3, 4, 5, 6] }], ...p }, 600, 300).marks.find((m) => m.k === "path") as { d: string }).d.match(/M/g) ?? []).length;
    expect([moves({}), moves({ breaks: true }), moves({ bands: [], x: ["a", "b", "c", "d", "e", "f"] })]).toEqual([1, 2, 6]);
  });
});

describe("the key and the reading (covers UI-PG-023, UI-PG-025)", () => {
  it("gives each series its value in the last year it has one, and the total", () => {
    const k = figureKey(stack);
    expect(k.at).toBe("FY2031");
    expect(k.items.map((i) => [i.name, i.mark, i.value, i.at])).toEqual([["Terminal", "box", 6, undefined], ["Rents", "box", -2, undefined], ["Airfield", "box", 1, undefined], ["Total", "none", 5, undefined], ["Plan B", "dash", 4, "FY2030"]]);
    const html = renderToStaticMarkup(<Figure {...(stack as FigureProps)} onPick={() => undefined} />);
    expect(html).toMatch(/<ul class="pg-key"><li class="pg-key-at">FY31<\/li><li><button><i class="pg-swatch pg-swatch-box"/);
    expect(html).toMatch(/Plan B<\/span> <b>4\.0<\/b><small>FY30<\/small>/);
    expect(renderToStaticMarkup(<Figure {...stack} series={stack.series.slice(0, 1)} />)).not.toContain("pg-key");
  });
  it("reads a year from the top of the stack down", () => {
    expect(readAt(stack, 2).map((k) => [k.name, k.value])).toEqual([["Airfield", 1], ["Rents", -2], ["Terminal", 5], ["Total", 4], ["Plan B", 4]]);
    const html = renderToStaticMarkup(<Figure {...stack} />);
    expect(html).toMatch(/role="slider"[^>]*aria-label="Running costs, by year"/);
  });
});

describe("large and small (covers UI-PG-024)", () => {
  it("draws the small one as the large one, without numbers or key", () => {
    const big = drawFigure(stack, 400, 200), small = drawFigure({ ...stack, small: true }, 400, 200), share = (d: typeof big, s: string) => rects(d.marks, s).map((r) => Math.round((r.h / (d.foot - d.top)) * 50));
    expect(texts(small.marks)).toEqual(["PSE4", "PSE5", "FY2026", "FY2031"]);
    expect(share(small, "Terminal")).toEqual(share(big, "Terminal"));
    const html = renderToStaticMarkup(<Figure {...stack} small />);
    expect(html).toContain("<h3>Running costs</h3><p>$ million, Plan A against Plan B</p>");
    expect(html).not.toMatch(/pg-key|role="slider"|<button/);
  });
  it("wraps names before shortening them", () => {
    expect(wrapName("Assets wearing out", 75, 12)).toEqual(["Assets", "wearing out"]);
    expect(wrapName("Extraordinarily", 40, 12)[0]).toMatch(/…$/);
  });
});

describe("the figure's table (covers UI-PG-026)", () => {
  it("has a row for each series, a column for each year and a stack's total", () => {
    const t = figureTable(stack);
    expect(t.head).toEqual(x);
    expect(t.rows.map((r) => r.name)).toEqual(["Terminal", "Rents", "Airfield", "Total", "Plan B"]);
    expect(t.rows[3]).toEqual({ name: "Total", values: [3, 3, 4, 4, 5, 5], total: true });
  });
  it("writes CSV with years in full, blanks for nothing and names kept as words", () => {
    const csv = tableCsv({ title: "T", sub: "", unit: "$m", head: ["FY2028", "FY2029"], rows: [{ name: "Fees, \"other\"", values: [0.1 + 0.2, null] }, { name: "=SUM(A1)", values: [-1, 2] }] });
    expect(csv).toBe("$m,FY2028,FY2029\n\"Fees, \"\"other\"\"\",0.3,\n'=SUM(A1),-1,2\n");
  });
});

describe("steps (covers UI-PG-027)", () => {
  const p: StepsData = { title: "From B to A", from: { name: "B", value: 20 }, to: { name: "A", value: 19 }, fmt: dollars(2), steps: [{ name: "Passengers", value: -2, onOpen: () => undefined }, { name: "Running costs", value: 1 }, { name: "Who pays", value: 0 }] };
  it("stands totals on zero and each step where the last ended", () => {
    const d = drawSteps(p, 900, 300), r = d.marks.filter((m) => m.k === "rect") as Extract<Mark, { k: "rect" }>[];
    expect(r.map((b) => b.fill)).toEqual([SERIES.navy, DOWN, UP, WARM_GREY, SERIES.navy]);
    expect(r[0]!.y + r[0]!.h).toBeCloseTo(r[4]!.y + r[4]!.h, 0);
    expect(r[1]!.y).toBeCloseTo(r[0]!.y, 0);
    expect(r[2]!.y + r[2]!.h).toBeCloseTo(r[1]!.y + r[1]!.h, 0);
    expect(texts(d.marks)).toEqual(expect.arrayContaining(["$20.00", "−$2.00", "+$1.00", "$0.00", "Running costs"]));
    expect(signed(-0.001, dollars(2))).toBe("$0.00");
  });
  it("lies on its side where it is narrow, names whole", () => {
    expect([stepsLieDown(p, 900), stepsLieDown(p, 340)]).toEqual([false, true]);
    const d = drawSteps(p, 340, 230);
    expect(d.side).toBe(true);
    expect(texts(d.marks)).toEqual(expect.arrayContaining(["Passengers", "Running costs", "Who pays"]));
  });
  it("makes a step that opens something a button", () => {
    const html = renderToStaticMarkup(<StepsFigure {...p} />);
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Open Passengers, −$2.00"');
  });
});
