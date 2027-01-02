/** The Price page (UI-PG-PRICE-001 to 008), on Ridgeway Alpine. */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PeriodAnswer } from "../src/app/components/pages/Answer.js";
import { PricePage } from "../src/app/components/pages/PricePage.js";
import { CUTS, gapWords, MOST_LINES, openingPeriod, partPrice, partSeries, priceParts, receiptLines, toCents, type Cut } from "../src/app/pages/price.js";
import { dollars, drawReceipt, receiptTable } from "../src/app/pages/figure.js";
import { answerRows, emptyTrial, pricedPeriods } from "../src/app/pages/trial.js";
import type { Workspace } from "../src/app/pages/workspace.js";
import { bundledAppState } from "../src/app/southlake.js";
import { modelNodes } from "../src/calc/registry.js";
import { Engine } from "../src/engine/engine.js";
import { toModelState } from "../src/state/app.js";

const SHOWN = "Minimal capex", OTHER = "Last plan";
const { model, raw } = toModelState(bundledAppState("ridgeway")), engine = new Engine(modelNodes(model.datasets));
engine.run(model);
const results = Object.fromEntries(["average_price", "prices", "price_build_up", "revenue_split"].map((id) => [id, engine.result(id)!]));
const periods = pricedPeriods(results.average_price, SHOWN), answer = answerRows(results.average_price, SHOWN, null, OTHER);
const workspace = (w: Partial<Workspace> = {}): Workspace => ({
  results, model, raw, shown: SHOWN, against: OTHER, nameOf: (n: string) => n, periods, trial: emptyTrial, setTrial: () => {}, tried: { results: null, busy: false, error: null }, want: () => () => {}, answer,
  keep: null, keeping: null, suggestName: () => "x", apply: () => {}, applyAll: () => null, undo: null, go: () => {}, pack: () => {}, ctx: {} as never, phone: false, readOnly: false, presenting: false, busy: false, source: "", step: 0, barred: null, period: null, pickPeriod: () => undefined, hold: null, setHold: () => undefined, ...w,
});
const words = (s: string) => s.replace(/<svg.*?<\/svg>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const cents = (v: number) => Math.round(v * 100);
const lines = (i: number, cut: Cut, shown = SHOWN, other = OTHER) => receiptLines(priceParts(results, shown, cut), answerRows(results.average_price, shown, null, other)[i]!, priceParts(results, other, cut), periods[i]!.years, cut)!;

describe("Price", () => {
  it("has a tile a period, compared in the answer panel's own words, whatever is tried (covers UI-PG-PRICE-001)", () => {
    const page = words(html(<PricePage ws={workspace()} />));
    for (const r of answer) {
      const { lead, rest } = gapWords(r, OTHER), panel = words(html(<PeriodAnswer row={r} against={OTHER} trial={false} />));
      expect(panel).toContain(`${lead} ${rest}`.trim());
      expect(page).toContain(`$${r.shown.toFixed(2)} ${lead} ${rest}`.replace(/\s+/g, " "));
    }
    expect(page).toContain("$1.50 less than Last plan ($20.96)");
    expect(gapWords({ shown: 2, against: null }, OTHER).rest).toBe("Last plan has no price for these years");
    expect(gapWords({ shown: 2, against: 2.001 }, OTHER).rest).toBe("The same as Last plan ($2.00)");
    // With changes being tried the page is still the scenario as it is kept, and its receipt says so; nothing else differs.
    const trying = html(<PricePage ws={workspace({ answer: answer.map((r) => ({ ...r, tried: 1 })), trial: { ...emptyTrial, costs: 5 } })} />);
    expect(trying).toContain(", without your changes");
    expect(trying.replaceAll(", without your changes", "")).toBe(html(<PricePage ws={workspace()} />));
    expect(words(html(<PricePage ws={workspace({ against: null })} />))).not.toMatch(/than|against/);
  });

  it("opens on the first period that is not all actual (covers UI-PG-PRICE-002)", () => {
    expect(openingPeriod(periods)).toBe("PSE4");
    expect(openingPeriod(periods, ["FY2026", "FY2027"])).toBe("PSE4");
    expect(openingPeriod(periods, ["FY2026", "FY2027", "FY2028"])).toBe("PSE5");
    expect(openingPeriod(periods, periods.flatMap((p) => p.years))).toBe("PSE4");
    expect(openingPeriod([])).toBeUndefined();
    const at = html(<PricePage ws={workspace({ ctx: { actualYears: { "input:traffic": ["FY2026", "FY2027", "FY2028"] } } as never })} />);
    expect(at).toMatch(/aria-pressed="true" data-picked="true"[^>]*><span[^>]*><b>PSE5/);
    expect(at).toContain("What $19.46 pays for");
  });

  it("cuts the revenue the average price is made of, each way to the same price (covers UI-PG-PRICE-003)", () => {
    for (const version of [SHOWN, OTHER, "Major negative growth"]) for (const { id } of CUTS) {
      const parts = priceParts(results, version, id)!;
      for (const r of results.average_price!.rows.filter((x) => x.Version === version)) expect(parts.parts.reduce((a, p) => a + partPrice(parts, p, [String(r.FY)]), 0)).toBeCloseTo(Number(r["Average price"]), 9);
    }
    const kind = priceParts(results, SHOWN, "kind")!, age = priceParts(results, SHOWN, "age")!, of = (p: typeof kind, id: string) => partPrice(p, p.parts.find((x) => x.id === id)!, periods[1]!.years);
    for (const id of ["Opex", "Other revenue"]) expect(of(age, id)).toBeCloseTo(of(kind, id), 9);
    // One charge's own share of its price, by hand.
    const one = results.price_build_up!.rows.filter((r) => r.Version === SHOWN && r.FY === "FY2029" && r.Basis === "Passengers" && r.Block === "Tax");
    const volume = (charge: unknown) => Number(results.prices!.rows.find((r) => r.Version === SHOWN && r.FY === "FY2029" && r.Charge === charge)!.Volume);
    expect(1000 * kind.parts.find((p) => p.id === "Tax")!.revenue.get("FY2029")!).toBeCloseTo(one.reduce((a, r) => a + Number(r["Part of price"]) * volume(r.Charge), 0), 2);
    expect(priceParts({ average_price: results.average_price!, prices: results.prices! }, SHOWN, "kind")).toBeNull();
    const wrong = { ...priceParts(results, SHOWN, "charge")!, parts: priceParts(results, SHOWN, "charge")!.parts.slice(1) };
    expect(receiptLines(wrong, answer[0]!, null, periods[0]!.years, "charge")).toBeNull();
    // With no build-up the other cuts stand, and only they are offered.
    const without = html(<PricePage ws={workspace({ results: { average_price: results.average_price!, prices: results.prices!, revenue_split: results.revenue_split! } })} />);
    expect(without).toContain("Old and new");
    expect(without).not.toContain("Kind of cost");
    // A price with nothing to share it by is a part of its own.
    const bare = { ...results, price_build_up: { ...results.price_build_up!, rows: results.price_build_up!.rows.map((r) => (r.FY === "FY2029" ? { ...r, "Part of price": "0" } : r)) } };
    expect(priceParts(bare, SHOWN, "kind")!.parts.at(-1)!.name).toBe("Not split");
  });

  it("writes lines that add to the tile's price to the cent (covers UI-PG-PRICE-004)", () => {
    for (const shown of [SHOWN, "Major negative growth"]) for (const { id } of CUTS) for (const i of periods.keys()) {
      const list = lines(i, id, shown), row = answerRows(results.average_price, shown, null, OTHER)[i]!;
      expect(list.reduce((a, l) => a + cents(l.value), 0)).toBe(cents(Number(row.shown.toFixed(2))));
      expect(list.reduce((a, l) => a + cents(l.against!), 0)).toBe(cents(Number(row.against!.toFixed(2))));
      const parts = priceParts(results, shown, id)!;
      for (const l of list) { const p = parts.parts.find((x) => x.id === l.id); if (p) expect(Math.abs(l.value - partPrice(parts, p, periods[i]!.years))).toBeLessThan(0.0101); }
    }
    expect(lines(1, "kind").map((l) => l.name)).toEqual(["Running costs", "Assets wearing out", "Return on investment", "Tax", "Less other income", "Less rise in asset values"]);
    expect(lines(1, "age").map((l) => l.name)).toEqual(["Running costs", "Assets the airport already has", "New projects", "Less other income"]);
    expect(toCents([1 / 3, 1 / 3, 1 / 3], 1)).toEqual([0.34, 0.33, 0.33]);
    expect(toCents([0.005, 0, -0.004], 0.001)!.reduce((a, b) => a + cents(b), 0)).toBe(0);
    expect(toCents([1, 2], 4)).toBeNull();
    const many = { revenue: new Map([["FY2029", 12]]), passengers: new Map([["FY2029", 1000]]), parts: Array.from({ length: 12 }, (_, i) => ({ id: `c${i}`, name: `c${i}`, color: "", revenue: new Map([["FY2029", i === 0 ? 0 : 12 / 11]]) })) };
    const folded = receiptLines(many, { shown: 12, against: null }, null, ["FY2029"], "charge")!;
    expect([folded.length, folded.at(-1)!.name]).toEqual([MOST_LINES, "4 smaller charges"]);
    expect(folded.reduce((a, l) => a + cents(l.value), 0)).toBe(1200);
    const page = words(html(<PricePage ws={workspace()} />));
    expect(page).toContain("What $15.83 pays for $ per passenger, PSE4, FY26 to FY28, Minimal capex against Last plan");
    expect(page).toContain("The price $15.83 $15.82");
    // Where the compared scenario's parts do not make its price, its lines are left blank: never written as nothing.
    const apart = answer.map((r) => ({ ...r, against: r.against === null ? null : r.against + 1 }));
    expect(receiptLines(priceParts(results, SHOWN, "kind"), apart[0]!, priceParts(results, OTHER, "kind"), periods[0]!.years, "kind")!.map((l) => l.against)).toEqual([null, null, null, null, null, null]);
    const blank = html(<PricePage ws={workspace({ answer: apart })} />), theirs = [...blank.matchAll(/<span class="pg-receipt-against">(.*?)<\/span>/g)].map((m) => words(m[1]!));
    expect(theirs).toEqual([...Array.from({ length: theirs.length - 1 }, () => "–"), "$16.82"]);
    expect(theirs.length).toBeGreaterThan(4);
  });

  it("opens the page a part is changed on, by name (covers UI-PG-PRICE-005)", () => {
    // Only to a page where the part itself is changed: most of what wears out is already built, and no page changes a rise in asset values.
    expect(lines(1, "kind").map((l) => l.page)).toEqual(["pg:costs", undefined, "pg:rules", undefined, undefined, undefined]);
    const out = html(<PricePage ws={workspace()} />), rows = out.match(/<button class="pg-receipt-row">.*?<\/button>/g)!.map(words);
    expect(rows.map((r) => r.split(" ").at(-1))).toEqual(["Costs", "Rules"]);
    // The return is an amount here, so it is not called by the name of the rate.
    expect(lines(1, "kind").find((l) => l.name === "Return on investment")!.term).toBe("return on capital");
    expect(words(out)).not.toContain("WACC");
  });

  it("stands the years beside it, made of the receipt's parts (covers UI-PG-PRICE-006)", () => {
    const years = periods.flatMap((p) => p.years), series = partSeries(priceParts(results, SHOWN, "kind")!, years);
    years.forEach((fy, i) => expect(series.reduce((a, s) => a + s.values[i]!, 0)).toBeCloseTo(Number(results.average_price!.rows.find((r) => r.Version === SHOWN && r.FY === fy)!["Average price"]), 2));
    const colour = new Map(series.map((s) => [s.name, s.color]));
    for (const l of lines(0, "kind").filter((x) => !x.name.startsWith("Less"))) expect(colour.get(l.name)).toBe(l.color);
    const out = html(<PricePage ws={workspace()} />);
    for (const t of ["The price each year", "What the price is made of, each year", "Passengers"]) expect(out).toContain(`aria-label="Show ${t} large"`);
  });

  it("shares the receipt as it is on the page (covers UI-PG-PRICE-007)", () => {
    const list = lines(1, "kind"), receipt = { rows: list, fmt: dollars(2), total: { name: "The price", value: Number(answer[1]!.shown.toFixed(2)), against: Number(answer[1]!.against!.toFixed(2)) }, shown: SHOWN, against: OTHER }, t = receiptTable({ ...receipt, title: "What $19.46 pays for" });
    expect(t.head).toEqual([SHOWN, OTHER]);
    expect(t.rows[0]).toEqual({ name: "Running costs (opex)", values: [list[0]!.value, list[0]!.against] });
    expect(t.rows.at(-1)).toEqual({ name: "The price", values: [19.46, 20.96], total: true });
    const said = drawReceipt(receipt, 960, 440).flatMap((m) => (m.k === "text" ? [m.text] : []));
    for (const l of list) expect(said).toContain(`${l.value < 0 ? "−" : ""}$${Math.abs(l.value).toFixed(2)}`);
    expect(html(<PricePage ws={workspace()} />)).toContain('aria-label="Share What $15.83 pays for"');
  });

  it("fits the screen and still draws with no prices (covers UI-PG-PRICE-008)", () => {
    for (const f of ["price", "moved"]) { const css = readFileSync(`src/app/components/pages/${f}.css`, "utf8"); expect(css).toContain("height: calc(var(--pg-h, 100vh) - 40px)"); expect(css).toMatch(/max-width: 699px\) \{\s+\.app \.pg-\w+-page \{ height: auto/); }
    expect(words(html(<PricePage ws={workspace({ results: {}, periods: [], answer: [] })} />))).toContain("Minimal capex has no prices yet.");
    expect(() => html(<PricePage ws={workspace({ results: {} })} />)).not.toThrow();
    expect(words(html(<PricePage ws={workspace({ answer: answerRows(results.average_price, SHOWN, null, "Gone"), against: "Gone" })} />))).toContain("Gone has no price for these years");
  });
});
