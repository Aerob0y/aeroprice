/**
 * Questions on a chart (UI-QLOG-001): under each story step, the questions asked about it with their answers, a box to
 * ask one (with the asker's name, remembered on this device), a box to answer or change an answer, and the whole log
 * exported as a consultation log (CSV or Excel, STO-QLOG-003). Every change is an edit, so it is undone and saved.
 */
import { useState } from "react";
import type { Question } from "../../contracts/questions.js";
import type { Edit } from "../../state/app.js";
import { questionLogCsv, questionLogXlsx } from "../../storage/questionLog.js";
import { newQuestion, questionsOn } from "../questions.js";

const NAME_KEY = "aeroprice:askedBy";
const remembered = () => {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
};
const remember = (name: string) => {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    /* private mode: not remembered */
  }
};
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

function Answer({ q, apply }: { q: Question; apply: (e: Edit) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(q.answer ?? "");
  const [by, setBy] = useState(q.answeredBy ?? remembered());
  if (!editing) {
    return (
      <div className="q-answer">
        {q.answer ? <p><strong>{q.answeredBy || "Answer"}</strong> <span className="hint">{q.answeredOn}</span><br />{q.answer}</p> : <p className="hint">Not answered yet.</p>}
        <button className="link" onClick={() => setEditing(true)}>{q.answer ? "Change answer" : "Answer"}</button>
        <button className="link" onClick={() => apply({ kind: "removeQuestion", id: q.id })}>Remove</button>
      </div>
    );
  }
  return (
    <div className="q-form">
      <textarea aria-label="Answer" rows={2} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="row">
        <input aria-label="Answered by" placeholder="Your name" value={by} onChange={(e) => setBy(e.target.value)} />
        <span className="spacer" />
        <button onClick={() => setEditing(false)}>Cancel</button>
        <button className="primary" onClick={() => { remember(by.trim()); apply({ kind: "answerQuestion", id: q.id, answer: text.trim(), by: by.trim(), on: today() }); setEditing(false); }}>Save answer</button>
      </div>
    </div>
  );
}

/** The questions panel under one chart. */
export function QuestionsPanel(props: { chart: string; chartTitle: string; version?: string | undefined; questions: readonly Question[]; apply: (e: Edit) => void; model: string }) {
  const here = questionsOn(props.questions, props.chart);
  const [text, setText] = useState("");
  const [by, setBy] = useState(remembered);
  const ask = () => {
    if (!text.trim()) return;
    remember(by.trim());
    apply(newQuestion(props.questions, { chart: props.chart, chartTitle: props.chartTitle, version: props.version, question: text.trim(), askedBy: by.trim(), askedOn: today() }));
    setText("");
  };
  const apply = props.apply;
  return (
    <details className="questions" open={here.length > 0 || undefined}>
      <summary>Questions on this chart ({here.length}){props.questions.length > here.length && <span className="hint"> · {props.questions.length} in the log</span>}</summary>
      <ol className="q-list">
        {here.map((q) => (
          <li key={q.id}>
            <p><strong>{q.askedBy || "Question"}</strong> <span className="hint">{q.askedOn}{q.version ? ` · ${q.version}` : ""}</span><br />{q.question}</p>
            <Answer q={q} apply={apply} />
          </li>
        ))}
      </ol>
      <div className="q-form">
        <textarea aria-label="Question" rows={2} placeholder="Ask a question about this chart" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="row">
          <input aria-label="Asked by" placeholder="Your name" value={by} onChange={(e) => setBy(e.target.value)} />
          <button className="primary" disabled={!text.trim()} onClick={ask}>Ask</button>
          <span className="spacer" />
          {props.questions.length > 0 && (
            <>
              <span className="hint">Export the log:</span>
              <button className="link" onClick={() => exportLog(props.questions, props.model, "csv")}>CSV</button>
              <button className="link" onClick={() => exportLog(props.questions, props.model, "xlsx")}>Excel</button>
            </>
          )}
        </div>
      </div>
    </details>
  );
}
