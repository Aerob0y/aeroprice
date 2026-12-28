/** The site map (UI-SITE-001): every page under its place, and with Charts on, every chart under its page. */
import { useMemo, useState } from "react";
import type { ChartSpec } from "../../../contracts/chart.js";
import type { Table } from "../../../contracts/table.js";
import type { PlaceItem } from "../../next.js";
import { siteMap, sitePage } from "../../siteMap.js";
import type { TopicId } from "../../story.js";

export function SiteMap(props: {
  results: Readonly<Record<string, Table>>;
  custom?: Partial<Record<TopicId, readonly ChartSpec[]>> | undefined;
  /** The pages behind the settings button this reader may open. */
  gear: readonly PlaceItem[];
  shown: (tab: string) => boolean;
  go: (tab: string, chart?: string) => void;
}) {
  const [charts, setCharts] = useState(false);
  const places = useMemo(() => siteMap(props.results, props.custom), [props.results, props.custom]);
  const all = [...places, ...(props.gear.length ? [{ name: "Settings", pages: props.gear.map((g) => sitePage(g, props.results)) }] : [])];
  return (
    <div className="site-map">
      <label className="site-map-charts"><input type="checkbox" checked={charts} onChange={(e) => setCharts(e.target.checked)} /> Charts</label>
      <div className={charts ? "site-map-places with-charts" : "site-map-places"}>
        {all.map((p) => (
          <section key={p.name} aria-label={p.name}>
            <h2>{p.name}</h2>
            <ul>
              {p.pages.filter((g) => props.shown(g.tab)).map((g) => (
                <li key={g.name}>
                  <button className="site-map-page" onClick={() => props.go(g.tab)}>{g.name}</button>
                  {charts && g.charts.length > 0 && <ul>{g.charts.map((c) => <li key={c.id}><button className="site-map-chart" onClick={() => props.go(g.tab, c.id)}>{c.name}</button></li>)}</ul>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
