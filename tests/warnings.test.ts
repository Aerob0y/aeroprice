/** The warnings flag on the top bar (UI-WARN-001). */
import { describe, expect, it } from "vitest";
import { flagState, warningList } from "../src/app/warnings.js";

const title = (n: string) => (n === "horizon_checks" ? "Horizon checks" : n);
const report = {
  horizon_checks: [
    "The opex for Pre-conflict traffic stops in FY2035, before the last priced year FY2039",
    "The assets for Base stop in FY2036, before the last priced year FY2039",
  ],
  other: ["Something else", "Something else"],
};

describe("warnings sit in a closable flag (covers UI-WARN-001)", () => {
  it("lists each warning once, named by its node", () => {
    const list = warningList(report, title);
    expect(list.map((w) => w.text)).toEqual([
      "Horizon checks: The opex for Pre-conflict traffic stops in FY2035, before the last priced year FY2039",
      "Horizon checks: The assets for Base stop in FY2036, before the last priced year FY2039",
      "other: Something else",
    ]);
    expect(warningList(undefined, title)).toEqual([]);
  });
  it("hides the flag with no warnings and counts the ones still open", () => {
    expect(flagState([], new Set()).shown).toBe(false);
    const list = warningList(report, title);
    const s = flagState(list, new Set([list[0]!.key]));
    expect(s).toMatchObject({ shown: true, allClosed: false });
    expect(s.open.map((w) => w.key)).toEqual([list[1]!.key, list[2]!.key]);
    expect(s.closed.map((w) => w.key)).toEqual([list[0]!.key]);
  });
  it("keeps the flag, greyed, once every warning is closed", () => {
    const list = warningList(report, title);
    const s = flagState(list, new Set(list.map((w) => w.key)));
    expect(s).toMatchObject({ shown: true, allClosed: true });
    expect(s.open).toEqual([]);
  });
  it("shows a closed warning again when its words change", () => {
    const before = warningList(report, title);
    const closed = new Set([before[0]!.key]);
    const after = warningList({ horizon_checks: ["The opex for Pre-conflict traffic stops in FY2037, before the last priced year FY2039"] }, title);
    expect(flagState(after, closed).open).toHaveLength(1);
  });
});
