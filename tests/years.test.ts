import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { jsx, jsxs } from "../src/app/display/jsx-runtime.js";
import { chartOption } from "../src/app/components/Chart.js";
import type { ChartData, KeyChart } from "../src/contracts/chart.js";
import { packSlides } from "../src/graphing/pack.js";
import { shortYears, shortYearsIn } from "../src/graphing/years.js";
import { renderPage, southlakeResults } from "./pages.js";

const html = (type: string, props: Record<string, unknown>) => renderToStaticMarkup(jsx(type as "b", props as never));

describe("years in text (covers GRA-YEAR-001)", () => {
  it("writes them with two digits", () => {
    expect(shortYears("PSE4: FY2028-FY2032")).toBe("PSE4: FY28-FY32");
    expect(shortYears("Charged to FY 2021, from 2021-07-01")).toBe("Charged to FY21, from 2021-07-01");
    expect(shortYears("FY20285 and XFY2028")).toBe("FY20285 and XFY2028");
  });
  it("keeps the format to type in full", () => {
    for (const t of ["Pricing periods (e.g. PSE4: FY2028-FY2032)", `From "2O31" should look like FY2033`]) expect(shortYears(t)).toBe(t);
  });
});

describe("years on charts and slides (covers GRA-YEAR-002)", () => {
  const data: ChartData = { categories: ["FY2027", "FY2028"], series: [{ name: "Opex", values: ["1", "2"] }], unit: "$000" } as ChartData;
  it("shortens the axis, title, marks and tooltips together, and not the data", () => {
    const base = { ...chartOption(data, "bar", "Opex to FY2028", "$000", false), mark: [{ xAxis: "FY2028" }], tip: (p: { name: string }) => `${p.name}: FY2028` };
    const o = shortYearsIn(base);
    expect(o.xAxis.data).toEqual(["FY27", "FY28"]);
    expect(o.title.text).toBe("Opex to FY28");
    expect(o.mark).toEqual([{ xAxis: "FY28" }]);
    expect(o.tip({ name: "FY27" })).toBe("FY27: FY28");
    expect(data.categories).toEqual(["FY2027", "FY2028"]);
  });
  it("shortens a slide's words but not its id", () => {
    const chart = { id: "x:FY2028", title: "Prices rise in FY2028", points: [{ text: "Stage 2 opens in FY2028" }] } as unknown as KeyChart;
    const s = packSlides([chart], () => true).slides[0]!;
    expect(s).toMatchObject({ id: "x:FY2028", title: "Prices rise in FY28" });
    expect(s.points![0]!.text).toBe("Stage 2 opens in FY28");
  });
});

describe("years on pages (covers UI-YEAR-001)", () => {
  it("shortens text, year numbers after FY, and spoken labels", () => {
    expect(renderToStaticMarkup(jsxs("th", { children: ["PSE4 (FY", 2028, "–FY", 2032, ")"] }))).toBe("<th>PSE4 (FY28–FY32)</th>");
    expect(html("button", { title: "Start in FY2028", "aria-label": "FY2028", children: "+" })).toBe(`<button title="Start in FY28" aria-label="FY28">+</button>`);
  });
  it("keeps what a control holds in full", () => {
    expect(html("option", { children: "FY2028" })).toBe(`<option value="FY2028">FY28</option>`);
    expect(html("option", { value: "FY2028", children: "FY2028" })).toBe(`<option value="FY2028">FY28</option>`);
    expect(html("input", { defaultValue: "FY2028", placeholder: "FY2028" })).toBe(`<input placeholder="FY2028" value="FY2028"/>`);
    expect(html("td", { "data-exact": "", children: "FY2028" })).toContain(">FY2028<");
  });
  it("leaves no full year in the text of a results page", () => {
    const page = renderPage("prices", 1, southlakeResults());
    expect(page).toMatch(/FY\d\d\b/);
    expect(page.replace(/<[^>]*>/g, " ")).not.toMatch(/FY20\d\d/);
  });
});
