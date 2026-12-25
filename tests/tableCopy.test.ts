/** Read a table off the page and copy a chart (docs/modules/ui/spec.md UI-COPY-001, 002). */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chartOption, withDownload } from "../src/app/components/Chart.js";
import { copyImage, readGrid } from "../src/app/components/TableCopy.js";

/** A stand-in for a table on the page: only what `readGrid` reads. */
function fakeTable(o: { caption?: string; head: (string | { text: string; span: number } | { input: string } | { picked: string })[][]; body: (string | { text: string; span: number } | { input: string } | { picked: string })[][] }): HTMLTableElement {
  const tHead = o.head.length ? {} : null;
  const cell = (c: string | { text: string; span: number } | { input: string } | { picked: string }) => {
    if (typeof c === "string") return { colSpan: 1, textContent: c, querySelector: () => null };
    if ("span" in c) return { colSpan: c.span, textContent: c.text, querySelector: () => null };
    if ("input" in c) return { colSpan: 1, textContent: "", querySelector: () => ({ value: c.input }) };
    return { colSpan: 1, textContent: "ab", querySelector: () => Object.assign(Object.create(FakeSelect.prototype), { selectedOptions: [{ textContent: c.picked }] }) };
  };
  const row = (parent: unknown) => (cells: Parameters<typeof cell>[0][]) => ({ cells: cells.map(cell), parentElement: parent });
  return { tHead, caption: o.caption ? { textContent: o.caption } : null, rows: [...o.head.map(row(tHead)), ...o.body.map(row({})), { cells: [], parentElement: {} }] } as unknown as HTMLTableElement;
}
class FakeSelect {}

afterEach(() => vi.unstubAllGlobals());

describe("reading a table and copying a chart", () => {
  it("reads boxes, lists and spanned cells as shown, with no copy button over tables (covers UI-COPY-001)", () => {
    vi.stubGlobal("HTMLSelectElement", FakeSelect);
    const read = readGrid(fakeTable({ caption: "Charges", head: [[{ text: "Prices", span: 2 }, "Unit"], ["FY2027", "FY2028", ""]], body: [[{ input: "12.5" }, "13", { picked: "Per passenger" }]] }));
    expect(read).toEqual({ caption: "Charges", head: [["Prices", "", "Unit"], ["FY2027", "FY2028", ""]], body: [["12.5", "13", "Per passenger"]] });
    // With no header the first row is one.
    expect(readGrid(fakeTable({ head: [], body: [["Year", "Price"], ["FY2027", "12"]] }))).toEqual({ caption: "", head: [["Year", "Price"]], body: [["FY2027", "12"]] });
    expect(readFileSync("src/app/App.tsx", "utf8")).not.toContain("TableCopy");
  });

  it("offers Copy image on a chart's toolbar and copies a PNG without a network request (covers UI-COPY-002)", async () => {
    const data = { categories: ["FY2027", "FY2028"], series: [{ name: "A", values: ["1", "2"] }], seriesColumn: null };
    let copies = 0;
    const tools = withDownload(chartOption(data, "bar", "Chart", undefined, false), () => {}, () => {}, () => {}, () => copies++).toolbox.feature as unknown as Record<string, { title: string; onclick: () => void }>;
    expect(Object.keys(tools)).toEqual(["myDownload", "myExcel", "myCsv", "myCopy"]);
    expect(tools.myCopy!.title).toBe("Copy image");
    tools.myCopy!.onclick();
    expect(copies).toBe(1);
    expect(Object.keys(withDownload(chartOption(data, "bar", "Chart", undefined, false), () => {}).toolbox.feature)).toEqual(["myDownload"]);
    const written: Record<string, Blob>[] = [];
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    vi.stubGlobal("ClipboardItem", class { constructor(public items: Record<string, Blob>) { written.push(items); } });
    vi.stubGlobal("navigator", { clipboard: { write: async () => {} } });
    await copyImage(`data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64")}`);
    expect(written[0]!["image/png"]!.type).toBe("image/png");
    expect(new Uint8Array(await written[0]!["image/png"]!.arrayBuffer())).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
    expect(fetched).not.toHaveBeenCalled();
    vi.stubGlobal("ClipboardItem", undefined);
    await expect(copyImage("data:image/png;base64,AA==")).rejects.toThrow("use Download image instead");
    const chart = readFileSync("src/app/components/Chart.tsx", "utf8");
    expect(chart).toContain('excludeComponents: ["toolbox", "dataZoom"] }))');
    expect(chart).toContain("Copied the chart as a picture.");
    // Off on a phone, with the other toolbar buttons.
    expect(chart).toContain("const shownOption = phone ? kept : withDownload(");
  });
});
