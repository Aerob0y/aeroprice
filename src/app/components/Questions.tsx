/** The question log's export (STO-QLOG-003), used by the share file viewer: CSV or Excel, named after the model and today. */
import type { Question } from "../../contracts/questions.js";
import { questionLogCsv, questionLogXlsx } from "../../storage/questionLog.js";

const today = () => new Date().toISOString().slice(0, 10);

function save(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Export the whole log as CSV or xlsx, named after the model and today. */
export function exportLog(questions: readonly Question[], model: string, as: "csv" | "xlsx") {
  const base = `${model.replace(/[^\w -]+/g, "").trim() || "model"} question log ${today()}`;
  if (as === "csv") save(`${base}.csv`, questionLogCsv(questions), "text/csv");
  else void questionLogXlsx(questions).then((b) => save(`${base}.xlsx`, b as BlobPart, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
}
