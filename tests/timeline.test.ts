/** The consultation timeline (GRA-TIME-001, 002, STO-TIME-001, UI-TIME-001). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { timelineData, timelineDecorate, timelineProblem } from "../src/graphing/timeline.js";
import { applyEdit, emptyState, openAppState } from "../src/state/app.js";
import { saveAero } from "../src/storage/aero.js";
import { topic } from "../src/app/story.js";
import { TimelineView } from "../src/app/components/Timeline.js";

const AT = "2026-12-18T00:00:00Z";
const STEPS = [
  { name: "Final decision", date: "2027-06-30" },
  { name: "Consultation opens", date: "2027-03-01" },
  { name: "Airline meeting", date: "2027-04-15" },
];

describe("consultation timeline", () => {
  it("lists the steps in date order with readable dates, and finds problems (covers GRA-TIME-001)", () => {
    const d = timelineData(STEPS)!;
    expect(d.categories).toEqual(["1 Mar 2027", "15 Apr 2027", "30 Jun 2027"]);
    expect(d.series).toEqual([{ name: "Step", values: ["1", "1", "1"] }]);
    expect(timelineData([])).toBeNull();
    expect(timelineProblem({ name: "", date: "2027-01-01" })).toMatch(/name/);
    expect(timelineProblem({ name: "x", date: "2027-02-30" })).toMatch(/real date/);
    expect(timelineProblem({ name: "x", date: "" })).toMatch(/not a date/);
    expect(timelineProblem(STEPS[0]!)).toBeNull();
  });

  it("draws one labelled line with no value axis (covers GRA-TIME-002)", () => {
    const o = timelineDecorate(STEPS)({ series: [{ name: "Step", data: [1, 1, 1] }], legend: { show: true } }) as { legend: { show: boolean }; yAxis: { show: boolean }; series: { type: string; label: { formatter: (p: { dataIndex: number }) => string } }[] };
    expect([o.legend.show, o.yAxis.show, o.series[0]!.type]).toEqual([false, false, "line"]);
    expect([0, 1, 2].map((i) => o.series[0]!.label.formatter({ dataIndex: i }))).toEqual(["Consultation opens", "Airline meeting", "Final decision"]);
  });

  it("is kept in the save file and set in one edit (covers STO-TIME-001)", async () => {
    const set = applyEdit(emptyState(), { kind: "setTimeline", steps: STEPS }, AT);
    expect(set.timeline).toEqual(STEPS);
    expect(set.log).toHaveLength(1);
    const reopened = (await openAppState(await saveAero(set, "password1", "test", 1000), "password1", AT)).state;
    expect(reopened.timeline).toEqual(STEPS);
    expect(applyEdit(set, { kind: "setTimeline", steps: [] }, AT).timeline).toBeUndefined();
    expect(() => applyEdit(set, { kind: "setTimeline", steps: [{ name: "x", date: "soon" }] }, AT)).toThrow();
  });

  it("ends the Pricing periods page, with a table to type the steps (covers UI-TIME-001)", () => {
    expect(topic("pricingPeriods").steps.at(-1)).toMatchObject({ short: "Consultation timeline", chart: { kind: "view", name: "timeline" } });
    const editable = renderToStaticMarkup(createElement(TimelineView, { steps: STEPS, onSteps: () => {} }));
    expect(editable).toContain("Save the timeline");
    expect(editable).toContain('value="Airline meeting"');
    const readOnly = renderToStaticMarkup(createElement(TimelineView, { steps: [] }));
    expect(readOnly).toContain("No timeline yet.");
    expect(readOnly).not.toContain("Save the timeline");
  });
});
