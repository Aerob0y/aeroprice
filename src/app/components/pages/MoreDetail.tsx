/** More detail (UI-PG-014): every classic page under its place, searched by typing, each opening inside the frame. */
import { useMemo, useState } from "react";
import type { ChartSpec } from "../../../contracts/chart.js";
import type { Table } from "../../../contracts/table.js";
import type { PlaceItem } from "../../next.js";
import { detailIndex, searchDetail } from "../../pages/detail.js";
import type { TopicId } from "../../story.js";

export interface MoreDetailProps {
  results: Readonly<Record<string, Table>>;
  custom?: Partial<Record<TopicId, readonly ChartSpec[]>> | undefined;
  /** The settings pages this reader may open, and whether any other is shown. */
  gear: readonly PlaceItem[];
  shown: (tab: string) => boolean;
  go: (tab: string, chart?: string) => void;
}

export function MoreDetail(props: MoreDetailProps) {
  const { results, custom, gear, shown } = props, [query, setQuery] = useState("");
  const index = useMemo(() => detailIndex(results, custom, gear, shown), [results, custom, gear, shown]);
  const found = useMemo(() => searchDetail(index, query), [index, query]);
  return (
    <div className="pg-detail">
      <label className="pg-search"><span>Search pages and charts</span><input type="search" value={query} autoComplete="off" onChange={(e) => setQuery(e.target.value)} /></label>
      {!found.length && <p className="pg-empty">{`Nothing matches "${query.trim()}".`}</p>}
      <div className="pg-places">
        {found.map((p) => (
          <section key={p.name} aria-label={p.name}>
            <h2>{p.name}</h2>
            <ul>{p.pages.map((g) => (
              <li key={g.tab}>
                <button className="pg-detail-page" onClick={() => props.go(g.tab)}><b>{g.name}</b><span>{g.question}</span></button>
                {g.charts.length > 0 && <ul>{g.charts.map((c) => <li key={c.id}><button onClick={() => props.go(g.tab, c.id)}>{c.name}</button></li>)}</ul>}
              </li>
            ))}</ul>
          </section>
        ))}
      </div>
    </div>
  );
}
