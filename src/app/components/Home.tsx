/**
 * Home (UI-HOME-001 to 003): the page a model opens on. The model as a flow of icon boxes, each opening its page. On a
 * phone the bands stack as lists of boxes with no arrows.
 */
import type { CSSProperties } from "react";
import { HOME_ARROWS, HOME_BANDS, HOME_BOXES, HOME_GRID, homeTab, type HomeArea, type HomeBox, type HomeLink } from "../home.js";
import "./home.css";

const at = ({ x, y, w, h }: HomeArea) => ({ "--x": x, "--y": y, "--w": w, "--h": h }) as CSSProperties;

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
    <button key={b.id} className={`home-box home-${b.kind} tone-${b.tone}`} style={at(b)} onClick={() => props.go(b.opens, homeTab(b.opens))}>
      <span className="home-icon"><svg viewBox="0 0 48 48" aria-hidden="true" dangerouslySetInnerHTML={{ __html: b.icon }} /></span>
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
            {band.area && <div className="home-area" style={at(band.area)} />}
            {boxes.filter((b) => b.band === band.id).map(draw)}
          </section>
        ))}
        <svg className="home-arrows" viewBox={`0 0 ${HOME_GRID.w} ${HOME_GRID.h}`} aria-hidden="true">
          <defs>{["", "-amber"].map((t) => <marker key={t} id={`home-arrow${t}`} className={`line${t}`} orient="auto" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="14" refX="7" refY="7"><path d="M1 2L7 7L1 12" /></marker>)}</defs>
          {HOME_ARROWS.map((a) => <path key={a.path} className={a.tone ? `line line-${a.tone}` : "line"} d={a.path} markerEnd={`url(#home-arrow${a.tone ? `-${a.tone}` : ""})`} />)}
        </svg>
      </div>
    </div>
  );
}
