/** The question log's pure helpers (UI-QLOG-001): the questions on one chart, and the edit that asks a new one. */
import type { Question } from "../contracts/questions.js";
import type { Edit } from "../state/app.js";

/** The questions asked about one chart, in the order asked. */
export function questionsOn(questions: readonly Question[], chart: string): Question[] {
  return questions.filter((q) => q.chart === chart);
}

/** The edit that adds a question, with the next free id ("q1", "q2", ...); a blank version is left out. */
export function newQuestion(questions: readonly Question[], q: Omit<Question, "id" | "version"> & { version?: string | undefined }): Edit {
  const used = new Set(questions.map((x) => x.id));
  let n = questions.length + 1;
  while (used.has(`q${n}`)) n++;
  const { version, ...rest } = q;
  return { kind: "askQuestion", question: { id: `q${n}`, ...rest, ...(version ? { version } : {}) } };
}
