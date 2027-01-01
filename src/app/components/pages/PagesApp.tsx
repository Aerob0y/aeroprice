/** The open page of the pages UI, with the answer panel beside it where it has one (UI-PG-002, UI-PG-012, UI-PG-015). */
import type { ComponentType } from "react";
import type { PageDef, PageId } from "../../pages/pages.js";
import type { Workspace } from "../../pages/workspace.js";
import { Answer, AnswerStrip } from "./Answer.js";
import { CostsPage } from "./CostsPage.js";
import { ANSWER_BESIDE, useNarrower } from "./Frame.js";
import { MoreDetail, type MoreDetailProps } from "./MoreDetail.js";
import { MovedPage } from "./MovedPage.js";
import { PassengersPage } from "./PassengersPage.js";
import { PricePage } from "./PricePage.js";
import { ProjectsPage } from "./ProjectsPage.js";
import { RulesPage } from "./RulesPage.js";

const VIEWS: Readonly<Record<Exclude<PageId, "more">, ComponentType<{ ws: Workspace }>>> = { price: PricePage, passengers: PassengersPage, costs: CostsPage, projects: ProjectsPage, rules: RulesPage, moved: MovedPage };

export function PagesApp(props: { page: PageDef; ws: Workspace; detail: Pick<MoreDetailProps, "custom" | "gear" | "shown"> }) {
  const { page, ws } = props, narrow = useNarrower(ANSWER_BESIDE);
  if (page.id === "more") return <div className="pg-page"><MoreDetail results={ws.results} go={ws.go} {...props.detail} /></div>;
  const View = VIEWS[page.id];
  return (
    <div className={page.answer ? "pg-page pg-with-answer" : "pg-page"}>
      <div className="pg-main-col"><View ws={ws} /></div>
      {page.answer && !narrow && <aside className="pg-aside"><Answer ws={ws} /></aside>}
    </div>
  );
}

/** What stays at the foot of the screen under a page (UI-PG-012): the answer's strip where there is no room beside it. */
export function PagesFoot(props: { page: PageDef; ws: Workspace }) {
  const narrow = useNarrower(ANSWER_BESIDE);
  return props.page.answer && narrow ? <AnswerStrip ws={props.ws} /> : null;
}
