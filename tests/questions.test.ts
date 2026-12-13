/** The question log against charts (STO-QLOG-001 to 003, UI-QLOG-001). */
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { Question } from "../src/contracts/questions.js";
import { newQuestion, questionsOn } from "../src/app/questions.js";
import { applyEdit, emptyState, openAppState, type AppState } from "../src/state/app.js";
import { saveAero } from "../src/storage/aero.js";
import { LOG_COLUMNS, questionLogCsv, questionLogRows, questionLogXlsx } from "../src/storage/questionLog.js";
import { buildShare, generateSigningKey, signShare, verifyShare } from "../src/storage/share.js";

const AT = "2026-12-13T00:00:00Z";
const ask = (s: AppState, q: Omit<Question, "id" | "version"> & { version?: string }) => applyEdit(s, newQuestion(s.questions ?? [], q), AT);

function logged(): AppState {
  let s = emptyState("Ridgeway Alpine");
  s = ask(s, { chart: "st:prices:2", chartTitle: "Prices: Per passenger", version: "Minimal capex", question: "Why does the price fall in FY2033?", askedBy: "Alpine Air", askedOn: "2026-12-10" });
  s = ask(s, { chart: "st:revenue:3", chartTitle: "Revenue: Assumptions", question: "=Is the WACC final?", askedBy: "Summit Airways", askedOn: "2026-12-09" });
  return applyEdit(s, { kind: "answerQuestion", id: "q1", answer: "PSE5 starts with a lower asset base.", by: "Ridgeway Airport", on: "2026-12-12" }, AT);
}

describe("question log in the save file", () => {
  it("asks, answers, clears and removes by edit, and survives save and open; older files have none (covers STO-QLOG-001)", async () => {
    const s = logged();
    expect(s.questions!.map((q) => q.id)).toEqual(["q1", "q2"]);
    expect(s.questions![0]).toMatchObject({ answer: "PSE5 starts with a lower asset base.", answeredBy: "Ridgeway Airport", answeredOn: "2026-12-12", version: "Minimal capex" });
    expect(s.questions![1]!.version).toBeUndefined();
    expect(s.log.map((l) => l.edit.kind)).toEqual(["askQuestion", "askQuestion", "answerQuestion"]);
    const text = await saveAero(s, "correct horse", "test", 1000);
    expect(text).not.toContain("WACC");
    const opened = await openAppState(text, "correct horse", AT);
    expect(opened.state.questions).toEqual(s.questions);
    expect(opened.added).toEqual([]);
    const cleared = applyEdit(s, { kind: "answerQuestion", id: "q1", answer: " ", by: "x", on: "2026-12-13" }, AT);
    expect(cleared.questions![0]!.answer).toBeUndefined();
    expect(cleared.questions![0]!.answeredBy).toBeUndefined();
    expect(applyEdit(s, { kind: "removeQuestion", id: "q1" }, AT).questions!.map((q) => q.id)).toEqual(["q2"]);
    expect(() => applyEdit(s, { kind: "answerQuestion", id: "q9", answer: "a", by: "b", on: "c" }, AT)).toThrow(/No such question/);
    // A file saved before the log: no questions list, and it opens as it was.
    const old = emptyState("Old");
    const back = await openAppState(await saveAero(old, "correct horse", "test", 1000), "correct horse", AT);
    expect(back.state.questions).toBeUndefined();
    expect(back.added).toEqual([]);
  });
});

describe("question log in a share file", () => {
  it("goes in only when sent, inside the signed content (covers STO-QLOG-002)", async () => {
    const s = logged();
    const req = { audience: "airline" as const, airport: "Ridgeway Alpine", versions: ["Minimal capex"], engineVersion: "t", createdAt: AT };
    expect(buildShare({}, req).payload.questions).toBeUndefined();
    expect(buildShare({}, { ...req, questions: [] }).payload.questions).toBeUndefined();
    const { payload } = buildShare({}, { ...req, questions: s.questions! });
    expect(payload.questions).toEqual(s.questions);
    const key = await generateSigningKey();
    const text = await signShare(payload, key.privateKey);
    expect((await verifyShare(text, key.keyId)).payload.questions).toEqual(s.questions);
    const file = JSON.parse(text);
    file.content = file.content.replace("Why does the price fall", "Why does the price rise");
    await expect(verifyShare(JSON.stringify(file), key.keyId)).rejects.toThrow();
  });
});

describe("consultation log export", () => {
  it("exports CSV and xlsx, oldest first, with blank answers while unanswered (covers STO-QLOG-003)", async () => {
    const s = logged();
    const rows = questionLogRows(s.questions!);
    expect(rows.map((r) => r[0])).toEqual(["Revenue: Assumptions", "Prices: Per passenger"]);
    expect(rows[0]!.slice(5)).toEqual(["", "", ""]);
    const csv = questionLogCsv(s.questions!).split("\r\n");
    expect(csv[0]).toBe(LOG_COLUMNS.join(","));
    expect(csv[1]).toBe(`Revenue: Assumptions,,"'=Is the WACC final?",Summit Airways,2026-12-09,,,`);
    expect(csv[2]).toBe("Prices: Per passenger,Minimal capex,Why does the price fall in FY2033?,Alpine Air,2026-12-10,PSE5 starts with a lower asset base.,Ridgeway Airport,2026-12-12");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await questionLogXlsx(s.questions!)).buffer as ArrayBuffer);
    const ws = wb.getWorksheet("Question log")!;
    const sheet: string[][] = [];
    ws.eachRow((r) => sheet.push((r.values as unknown[]).slice(1).map((v) => (v === null || v === undefined ? "" : String(v)))));
    expect(sheet[0]).toEqual([...LOG_COLUMNS]);
    expect(sheet[2]).toEqual(rows[1]);
    expect(sheet[1]!.slice(0, 5)).toEqual(rows[0]!.slice(0, 5));
  });
});

describe("questions panel", () => {
  it("lists a step's own questions and numbers new ones past ids in use (covers UI-QLOG-001)", () => {
    const s = applyEdit(logged(), { kind: "removeQuestion", id: "q1" }, AT);
    expect(questionsOn(s.questions!, "st:revenue:3").map((q) => q.id)).toEqual(["q2"]);
    expect(questionsOn(s.questions!, "st:prices:2")).toEqual([]);
    const e = newQuestion(s.questions!, { chart: "st:prices:2", chartTitle: "Prices: Per passenger", version: "", question: "Why?", askedBy: "", askedOn: "2026-12-13" });
    expect(e.kind === "askQuestion" && e.question.id).toBe("q3");
    expect(e.kind === "askQuestion" && "version" in e.question).toBe(false);
  });
});
