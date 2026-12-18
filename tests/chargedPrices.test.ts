/** Prices actually charged: the past_prices grid on the Pricings and versions page (spec UI-PAST-003). */
import { describe, expect, it } from "vitest";
import { chargedEdits, currentPeriodEnd, fillFromRecord, fyStart, pastYears, readCharged, unversionEdits } from "../src/app/chargedPrices.js";
import type { AppState, Edit, Source } from "../src/state/app.js";

const marking = { dataset: "past_prices", columns: [{ name: "Date", role: "date", type: "date" }], hierarchies: [] } as unknown as Source["marking"];
const src = (raw: string[][]): Source => ({ fileName: "past_prices.csv", raw, marking });
const added = (edits: Edit[]) => (edits.find((e) => e.kind === "addSource") as Extract<Edit, { kind: "addSource" }> | undefined)?.source.raw;

describe("prices actually charged", () => {
  it("dates rows on the first day of the financial year and shows years up to this one (covers UI-PAST-003)", () => {
    expect(fyStart(2021, 6)).toBe("2020-07-01");
    expect(fyStart(2021, 12)).toBe("2021-01-01");
    expect(fyStart(2021, 3)).toBe("2020-04-01");
    expect(pastYears(2019, 2040, "2021-12-16", 6, [])).toEqual([2019, 2020, 2021, 2022]);
    expect(pastYears(2027, 2040, "2026-12-16", 6, [2028])).toEqual([2027, 2028]);
    expect(pastYears(2028, 2040, "2026-12-16", 6, [])).toEqual([]);
    expect(pastYears(2019, 2020, "2026-12-16", 6, [])).toEqual([2019, 2020]);
  });

  it("runs on to the end of the pricing period this year falls in, whose prices are already set (covers UI-PAST-004)", () => {
    const rows = [2026, 2027, 2028, 2029].map((fy) => ({ Version: "Set", Period: fy <= 2028 ? "P1" : "P2", FY: `FY${fy}` }));
    expect(currentPeriodEnd(rows, "Set", "2026-12-16", 6)).toBe(2028);
    expect(currentPeriodEnd(rows, "Other", "2026-12-16", 6)).toBeNull();
    expect(pastYears(2026, 2040, "2026-12-16", 6, [], 2028)).toEqual([2026, 2027, 2028]);
    expect(pastYears(2026, 2027, "2026-12-16", 6, [], 2028)).toEqual([2026, 2027]);
  });

  it("writes, changes and clears a price as one replacing step, keeping Revenue, and refuses text (covers UI-PAST-003)", () => {
    const first = chargedEdits(undefined, 6, [{ fy: 2021, charge: "Intl", price: "$9.50" }]);
    expect(first.map((e) => e.kind)).toEqual(["addSource"]);
    expect(added(first)).toEqual([["Date", "Charge", "Price"], ["2020-07-01", "Intl", "9.50"]]);
    const withRevenue = src([["Date", "Charge", "Price", "Revenue"], ["2020-07-01", "Intl", "9.50", ""], ["2020-07-01", "Dom", "", "120"]]);
    const changed = chargedEdits(withRevenue, 6, [{ fy: 2021, charge: "Intl", price: "10" }, { fy: 2022, charge: "Dom", price: "4" }]);
    expect(changed.map((e) => e.kind)).toEqual(["removeSource", "addSource"]);
    expect(added(changed)).toEqual([["Date", "Charge", "Price", "Revenue"], ["2020-07-01", "Dom", "", "120"], ["2020-07-01", "Intl", "10", ""], ["2021-07-01", "Dom", "4", ""]]);
    const cleared = chargedEdits(src([["Date", "Charge", "Price"], ["2020-07-01", "Intl", "9.50"]]), 6, [{ fy: 2021, charge: "Intl", price: "" }]);
    expect(cleared.map((e) => e.kind)).toEqual(["removeSource"]);
    expect(() => chargedEdits(undefined, 6, [{ fy: 2021, charge: "Intl", price: "nine" }])).toThrow(/"nine" is not a price/);
    const grid = readCharged(withRevenue, 6);
    expect(grid.versioned).toBe(false);
    expect([...grid.prices]).toEqual([["FY2021|Intl", "9.50"]]);
  });

  it("makes a versioned file hold in every pricing, keeping the first row for each year and charge (covers UI-PAST-003)", () => {
    const versioned = src([["Version", "Date", "Charge", "Price", "Revenue"], ["A", "2020-07-01", "Intl", "9", ""], ["B", "2020-07-01", "Intl", "8", ""], ["A", "2020-07-01", "Dom", "", ""]]);
    expect(readCharged(versioned, 6).versioned).toBe(true);
    expect(() => chargedEdits(versioned, 6, [])).toThrow(/Version column/);
    const { edits, dropped } = unversionEdits(versioned, 6);
    expect(dropped).toBe(1);
    expect(added(edits)).toEqual([["Date", "Charge", "Price", "Revenue"], ["2020-07-01", "Intl", "9", ""]]);
  });

  it("fills blank shown years from a set pricing's recorded prices, to the cent (covers UI-PAST-003)", () => {
    const record: NonNullable<AppState["setRecords"]>[number] = {
      pricing: "PSE3", on: "2019-06-01", inputs: {}, settings: "",
      prices: [{ fy: "FY2021", charge: "Intl", price: "9.4351" }, { fy: "FY2021", charge: "Dom", price: "4.2" }, { fy: "FY2022", charge: "Intl", price: "9.995" }, { fy: "FY2030", charge: "Intl", price: "12" }, { fy: "FY2021", charge: "Gone", price: "1" }],
    };
    const grid = readCharged(src([["Date", "Charge", "Price"], ["2020-07-01", "Dom", "4.00"]]), 6);
    expect(fillFromRecord(record, grid, [2021, 2022], ["Intl", "Dom"])).toEqual([
      { fy: 2021, charge: "Intl", price: "9.44" },
      { fy: 2022, charge: "Intl", price: "10.00" },
    ]);
  });
});
