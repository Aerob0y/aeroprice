/** Glossary terms in running text, and the full glossary list (UI-GLOSS-002, 003). */
import { GLOSSARY, glossSplit } from "../glossary.js";

/** `text` with the first use of each glossary term underlined dotted; its definition shows on hover or keyboard focus. */
export function Glossed(props: { text: string }) {
  return (
    <>
      {glossSplit(props.text).map((p, i) =>
        typeof p === "string" ? p : (
          <span key={i} className="term" tabIndex={0} data-def={p.term.definition} aria-label={`${p.text}: ${p.term.definition}`}>{p.text}</span>
        ),
      )}
    </>
  );
}

/** Every term with its definition, as a list a reader can scan. */
export function GlossaryList() {
  return (
    <section className="panel glossary" aria-labelledby="glossary-heading">
      <h2 id="glossary-heading">Words used here</h2>
      <dl>
        {GLOSSARY.map((t) => (
          <div key={t.term}>
            <dt>{t.term}</dt>
            <dd>{t.definition}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
