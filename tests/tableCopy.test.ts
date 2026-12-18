/** Copy a table or a chart (docs/modules/graphing/spec.md GRA-COPY-001, docs/modules/ui/spec.md UI-COPY-001, 002). */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chartOption, withDownload } from "../src/app/components/Chart.js";
import { copyImage, copyTable, readGrid } from "../src/app/components/TableCopy.js";
import { tableHtml, tableText, type TableGrid } from "../src/graphing/tableCopy.js";

const grid: TableGrid = {
  caption: "Price per passenger, Ridgeway <draft>",
  head: [["Category", "Version", "P1 (FY2027)"]],
  body: [
    ["Domestic\tjet", "Base", "$12.50"],
    ["International", "Board & airline", "1,234"],
    ["Regional\nturboprop", "Base", "–"],
  ],
};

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

describe("copying a table or a chart", () => {
  it("gives a table as tab-separated text and as an HTML table, cells as shown (covers GRA-COPY-001)", () => {
    expect(tableText(grid)).toBe("Category\tVersion\tP1 (FY2027)\nDomestic jet\tBase\t$12.50\nInternational\tBoard & airline\t1,234\nRegional turboprop\tBase\t–");
    const html = tableHtml(grid);
    expect(html.startsWith("<table><caption>Price per passenger, Ridgeway &lt;draft&gt;</caption><thead><tr><th>Category</th>")).toBe(true);
    expect(html).toContain("<td>Board &amp; airline</td>");
    // Numbers are set right, so a spreadsheet takes them as numbers; text and dashes are left as they are.
    expect(html).toContain('<td style="text-align:right">$12.50</td>');
    expect(html).toContain('<td style="text-align:right">1,234</td>');
    expect(html).toContain("<td>–</td>");
    expect(html.match(/<tr>/g)).toHaveLength(4);
    expect(tableHtml({ caption: "", head: [], body: [["a"]] })).toBe("<table><tbody><tr><td>a</td></tr></tbody></table>");
  });

  it("copies the table the pointer is in, reading boxes, lists and spanned cells (covers UI-COPY-001)", async () => {
    vi.stubGlobal("HTMLSelectElement", FakeSelect);
    const read = readGrid(fakeTable({ caption: "Charges", head: [[{ text: "Prices", span: 2 }, "Unit"], ["FY2027", "FY2028", ""]], body: [[{ input: "12.5" }, "13", { picked: "Per passenger" }]] }));
    expect(read).toEqual({ caption: "Charges", head: [["Prices", "", "Unit"], ["FY2027", "FY2028", ""]], body: [["12.5", "13", "Per passenger"]] });
    // With no header the first row is one.
    expect(readGrid(fakeTable({ head: [], body: [["Year", "Price"], ["FY2027", "12"]] }))).toEqual({ caption: "", head: [["Year", "Price"]], body: [["FY2027", "12"]] });
    // Both kinds go on the clipboard together; text alone where the browser has no ClipboardItem.
    const written: Record<string, Blob>[] = [];
    let plain = "";
    vi.stubGlobal("ClipboardItem", class { constructor(public items: Record<string, Blob>) { written.push(items); } });
    vi.stubGlobal("navigator", { clipboard: { write: async () => {}, writeText: async (t: string) => { plain = t; } } });
    await copyTable(fakeTable({ head: [["Year", "Price"]], body: [["FY2027", "12"]] }));
    expect(Object.keys(written[0]!)).toEqual(["text/html", "text/plain"]);
    expect(await written[0]!["text/plain"]!.text()).toBe("Year\tPrice\nFY2027\t12");
    expect(await written[0]!["text/html"]!.text()).toContain("<th>Year</th>");
    vi.stubGlobal("ClipboardItem", undefined);
    await copyTable(fakeTable({ head: [["Year"]], body: [["FY2027"]] }));
    expect(plain).toBe("Year\nFY2027");
    // One layer serves every table, mounted once by the app.
    const layer = readFileSync("src/app/components/TableCopy.tsx", "utf8");
    expect(layer).toContain('document.addEventListener("pointerover", over)');
    expect(layer).toContain('document.addEventListener("focusin", over)');
    expect(layer).toContain('{said ?? "Copy table"}');
    expect(readFileSync("src/app/App.tsx", "utf8")).toContain("<TableCopyLayer />");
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
