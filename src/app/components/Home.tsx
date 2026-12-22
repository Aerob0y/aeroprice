/**
 * Home (UI-HOME-001 to 003): the page a model opens on. The model as a flow of icon boxes, each opening its page. On a
 * phone the bands stack as lists of boxes with no arrows.
 */
import { Fragment, type CSSProperties } from "react";
import { HOME_ARROWS, HOME_BANDS, HOME_BOXES, HOME_DETAIL, HOME_GRID, homeSize, homeTab, type HomeBox, type HomeLink } from "../home.js";
import "./home.css";

const at = (v: Record<string, number>) => Object.fromEntries(Object.entries(v).map(([k, n]) => [`--${k}`, n])) as CSSProperties;

export function HomePage(props: {
  name: string;
  versions: readonly string[];
  version: string;
  setVersion: (v: string) => void;
  /** False for a page this view hides (presentation mode hides Other airports). */
  shown?: (link: HomeLink) => boolean;
  go: (link: HomeLink, tab: string) => void;
}) {
  const boxes = HOME_BOXES.filter((b) => props.shown?.(b.opens) ?? true);
  const draw = (b: HomeBox) => (
    <button key={b.id} className={b.small ? "home-box small" : "home-box"} style={at({ x: b.x, y: b.y, ...homeSize(b) })} onClick={() => props.go(b.opens, homeTab(b.opens))}>
      <svg viewBox="0 0 48 48" aria-hidden="true" dangerouslySetInnerHTML={{ __html: b.icon }} />
      <span>{b.label}</span>
    </button>
  );
  return (
    <div className="home-page">
      <div className="home-head">
        <h1>{props.name}</h1>
        {props.versions.length > 1 && (
          <label>Showing
            <select value={props.version} onChange={(e) => props.setVersion(e.target.value)}>
              {props.versions.map((v) => <option key={v}>{v}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="home-flow">
        {HOME_BANDS.map((band) => (
          <section key={band.id} className={`home-band home-${band.id}`} aria-label={band.label}>
            {band.areas.map((a, i) => <div key={i} className="home-area" style={at({ ...a })} />)}
            {band.id === "inputs" && <div className="home-area home-detail" style={at(HOME_DETAIL.area)} />}
            <h2 style={at({ x: band.x, y: band.y })}>{band.label}</h2>
            {boxes.filter((b) => b.band === band.id && !b.group).map(draw)}
            {band.groups?.map((g) => (
              <Fragment key={g.id}>
                <h3 style={at({ x: g.x, y: g.y })}>{g.label}</h3>
                {boxes.filter((b) => b.group === g.id).map(draw)}
              </Fragment>
            ))}
          </section>
        ))}
        <svg className="home-arrows" viewBox={`0 0 ${HOME_GRID.w} ${HOME_GRID.h}`} aria-hidden="true">
          <defs><marker id="home-arrow" orient="auto" markerWidth="5" markerHeight="5" refX="2" refY="2"><path d="M0 0L4 2L0 4Z" /></marker></defs>
          {HOME_ARROWS.map((a) => <path key={`${a.from}-${a.to}`} className="line" d={a.path} markerEnd={a.plain ? undefined : "url(#home-arrow)"} />)}
          <path className="line" d={HOME_DETAIL.path} markerEnd="url(#home-arrow)" />
          <text x="1048" y="100">÷ passengers</text>
        </svg>
      </div>
    </div>
  );
}
