/** The open page of the pages UI, with the answer panel beside it where it has one (UI-PG-002, UI-PG-012, UI-PG-015). */
import { useMemo, type ComponentType } from "react";
import type { PageDef, PageId } from "../../pages/pages.js";
import { isEmpty } from "../../pages/trial.js";
import type { Workspace } from "../../pages/workspace.js";
import { Answer, AnswerStrip } from "./Answer.js";
import { CostsPage } from "./CostsPage.js";
import { ANSWER_BESIDE, useNarrower } from "./Frame.js";
import { MoreDetail, type MoreDetailProps } from "./MoreDetail.js";
import { MovedPage } from "./MovedPage.js";
import { PageContext, type PageState } from "./parts.js";
import { PassengersPage } from "./PassengersPage.js";
import { PricePage } from "./PricePage.js";
import { ProjectsPage } from "./ProjectsPage.js";
import { RulesPage } from "./RulesPage.js";

const VIEWS: Readonly<Record<Exclude<PageId, "more">, ComponentType<{ ws: Workspace }>>> = { price: PricePage, passengers: PassengersPage, costs: CostsPage, projects: ProjectsPage, rules: RulesPage, moved: MovedPage };

/** UI-PG-055 to 057: what the parts of a page are told of it. */
export function usePageState(ws: Workspace): PageState {
  const busy = ws.busy || ws.tried.busy || !!ws.keeping, trying = !isEmpty(ws.trial), canPack = !ws.readOnly && !ws.presenting;
  return useMemo(() => ({ busy, source: ws.source, trying, canPack }), [busy, ws.source, trying, canPack]);
}

export function PagesApp(props: { page: PageDef; ws: Workspace; detail: Pick<MoreDetailProps, "custom" | "gear" | "shown"> }) {
  const { page, ws } = props, narrow = useNarrower(ANSWER_BESIDE);
  const state = usePageState(ws);
  if (page.id === "more") return <div className="pg-page"><MoreDetail results={ws.results} go={ws.go} {...props.detail} /></div>;
  const View = VIEWS[page.id];
  return (
    <PageContext.Provider value={state}>
      <div className={page.answer ? "pg-page pg-with-answer" : "pg-page"}>
        {/* UI-PG-059: while a trial is being kept nothing on the page takes a change. */}
        <div className="pg-main-col" inert={!!ws.keeping}><View ws={ws} /></div>
        {page.answer && !narrow && <aside className="pg-aside"><Answer ws={ws} /></aside>}
      </div>
    </PageContext.Provider>
  );
}

/** What stays at the foot of the screen under a page (UI-PG-012): the answer's strip where there is no room beside it. */
export function PagesFoot(props: { page: PageDef; ws: Workspace }) {
  const narrow = useNarrower(ANSWER_BESIDE);
  return props.page.answer && narrow ? <AnswerStrip ws={props.ws} /> : null;
}
