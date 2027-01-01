/** Price (UI-PG-015): a stand-in until the page is built, the price of each pricing period across the page. */
import type { Workspace } from "../../pages/workspace.js";
import { ComparedLine, PeriodAnswers } from "./Answer.js";

export function PricePage(props: { ws: Workspace }) {
  const { ws } = props;
  return (
    <section className="pg-stand pg-stand-effect pg-stand-price">
      <header><h2>Average price</h2><ComparedLine ws={ws} /></header>
      <PeriodAnswers ws={ws} trial={false} />
    </section>
  );
}
