/**
 * The explorer's filter bar (GRA-FLT): one summary pill per filter, each opening the control that suits it (chips,
 * a tick list with search, a grouped tree, or a year range). On a phone the pills stack as rows and each control
 * opens as a sheet from the bottom of the screen (styles.css). The choices themselves are in src/graphing/filters.ts.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Table } from "../../contracts/table.js";
import {
  buildTree, filterSummary, moveYearHandle, searchTree, SEARCH_FROM, setTicked, tickState, treeValues, yearsSummary,
  type FilterDef, type TreeNode,
} from "../../graphing/filters.js";

/** True on screens 700 px or wider; follows the window as it is resized. */
export function useWide(min = 700): boolean {
  const query = `(min-width: ${min}px)`;
  const get = () => typeof window === "undefined" || typeof window.matchMedia !== "function" || window.matchMedia(query).matches;
  const [wide, setWide] = useState(get);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const m = window.matchMedia(query);
    const on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return wide;
}

/** A button that opens a panel below it (a sheet on a phone); a click outside, Escape or Done closes it. */
export function Popover(props: {
  label: ReactNode;
  className?: string | undefined;
  title?: string | undefined;
  /** Extra class for the panel (e.g. "wide" for the tree). */
  panelClass?: string | undefined;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <span className="pop-wrap">
      <button className={`${props.className ?? ""}${open ? " open" : ""}`} aria-expanded={open} title={props.title} onClick={() => setOpen(!open)}>
        {props.label}
      </button>
      {open && (
        <>
          <div className="pop-back" onClick={close} />
          <div className={`pop ${props.panelClass ?? ""}`} role="dialog" onKeyDown={(e) => e.key === "Escape" && close()}>
            {props.children(close)}
          </div>
        </>
      )}
    </span>
  );
}

/** The years pill: from and to, with one two-handled slider. */
export interface YearsControl {
  all: string[];
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}

export function FilterBar(props: {
  table: Table;
  defs: FilterDef[];
  filters: Record<string, string[]>;
  onFilter: (column: string, selected: string[] | null) => void;
  /** The x axis is FY: the years pill sets the chart's year range instead of a filter. */
  years?: YearsControl | null;
  onReset?: () => void;
  /** Phone: pills stack as full-width rows. */
  stacked?: boolean;
}) {
  const shown = props.defs.filter((d) => d.kind !== "hidden");
  const active = shown.some((d) => d.kind !== "years" && d.column !== "Version" && props.filters[d.column]) || (props.years && (props.years.from !== props.years.all[0] || props.years.to !== props.years.all[props.years.all.length - 1]));
  return (
    <div className={props.stacked ? "filter-bar stacked" : "filter-bar"}>
      {!props.stacked && <span className="filter-bar-label">Filters</span>}
      {shown.map((d) => {
        const sel = props.filters[d.column] ?? null;
        if (d.kind === "years") {
          const y: YearsControl = props.years ?? {
            all: d.values,
            from: sel?.[0] ?? d.values[0]!,
            to: sel?.[sel.length - 1] ?? d.values[d.values.length - 1]!,
            onChange: (f, t) => {
              const a = d.values.indexOf(f), b = d.values.indexOf(t);
              const next = d.values.slice(Math.min(a, b), Math.max(a, b) + 1);
              props.onFilter(d.column, next.length === d.values.length ? null : next);
            },
          };
          const narrow = y.from !== y.all[0] || y.to !== y.all[y.all.length - 1];
          return (
            <Popover key={d.column} className={narrow ? "pill on" : "pill"} label={<Pill label={d.label === "FY" ? "Years" : d.label} value={narrow ? yearsSummary(y.from, y.to) : "All"} />}>
              {(close) => <YearsPicker years={y} close={close} />}
            </Popover>
          );
        }
        const summary = filterSummary(d.values, sel);
        const on = summary !== "All";
        return (
          <Popover key={d.column} className={on ? "pill on" : "pill"} label={<Pill label={d.label} value={summary} />} panelClass={d.kind === "tree" ? "wide" : undefined}>
            {(close) =>
              d.kind === "chips" ? (
                <ChipPicker def={d} selected={sel} onChange={(s) => props.onFilter(d.column, s)} close={close} />
              ) : d.kind === "tree" ? (
                <TreePicker table={props.table} def={d} selected={sel} onChange={(s) => props.onFilter(d.column, s)} close={close} />
              ) : (
                <ListPicker def={d} selected={sel} onChange={(s) => props.onFilter(d.column, s)} close={close} />
              )
            }
          </Popover>
        );
      })}
      {active && props.onReset && <button className="link reset" onClick={props.onReset}>Reset filters</button>}
    </div>
  );
}

function Pill(props: { label: string; value: string }) {
  return (
    <>
      <span className="pill-label">{props.label}</span> <span className="pill-value">{props.value}</span> <span aria-hidden="true">▾</span>
    </>
  );
}

function Head(props: { title: string; close: () => void; children?: ReactNode }) {
  return (
    <div className="pop-head">
      <strong>{props.title}</strong>
      <span className="spacer" />
      {props.children}
    </div>
  );
}

function Foot(props: { text: string; close: () => void }) {
  return (
    <div className="pop-foot">
      <span className="hint">{props.text}</span>
      <span className="spacer" />
      <button className="primary" onClick={props.close}>Done</button>
    </div>
  );
}

const ticked = (values: string[], sel: string[] | null) => `${sel ? values.filter((v) => sel.includes(v)).length : values.length} of ${values.length} ticked`;

function ChipPicker(props: { def: FilterDef; selected: string[] | null; onChange: (s: string[] | null) => void; close: () => void }) {
  const { def, selected } = props;
  const isOn = (v: string) => !selected || selected.includes(v);
  return (
    <>
      <Head title={def.label} close={props.close}>
        <button className="link" onClick={() => props.onChange(null)}>All</button>
      </Head>
      <div className="chips">
        {def.values.map((v) => (
          <button key={v} className={isOn(v) ? "chip on" : "chip"} aria-pressed={isOn(v)} onClick={() => props.onChange(setTicked(selected, def.values, [v], !isOn(v)))}>{v}</button>
        ))}
      </div>
      <Foot text={ticked(def.values, selected)} close={props.close} />
    </>
  );
}

function ListPicker(props: { def: FilterDef; selected: string[] | null; onChange: (s: string[] | null) => void; close: () => void }) {
  const { def, selected } = props;
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const list = q ? def.values.filter((v) => v.toLowerCase().includes(q)) : def.values;
  const isOn = (v: string) => !selected || selected.includes(v);
  return (
    <>
      <Head title={def.label} close={props.close}>
        <button className="link" onClick={() => props.onChange(null)}>All</button>
      </Head>
      {def.values.length > SEARCH_FROM && <Search value={query} onChange={setQuery} label={`Search ${def.label}`} />}
      {q && <SearchActions matches={list} selected={selected} values={def.values} onChange={props.onChange} />}
      <ul className="tick-list">
        {list.map((v) => (
          <li key={v}>
            <label>
              <input type="checkbox" checked={isOn(v)} onChange={() => props.onChange(setTicked(selected, def.values, [v], !isOn(v)))} />
              <span className="tick-name">{v}</span>
            </label>
            <button className="link only" onClick={() => props.onChange(setTicked([], def.values, [v], true))}>only</button>
          </li>
        ))}
        {!list.length && <li className="hint">Nothing matches.</li>}
      </ul>
      <Foot text={ticked(def.values, selected)} close={props.close} />
    </>
  );
}

function Search(props: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="pop-search">
      <span className="hint">{props.label} by name or code</span>
      <input type="search" autoFocus value={props.value} placeholder="e.g. reseal or 1.1" onChange={(e) => props.onChange(e.target.value)} />
    </label>
  );
}

function SearchActions(props: { matches: string[]; selected: string[] | null; values: string[]; onChange: (s: string[] | null) => void }) {
  const { matches } = props;
  return (
    <div className="pop-actions">
      <span className="hint">{matches.length} match{matches.length === 1 ? "" : "es"}</span>
      <button className="link" disabled={!matches.length} onClick={() => props.onChange(setTicked(props.selected, props.values, matches, true))}>Tick matches</button>
      <button className="link" disabled={!matches.length} onClick={() => props.onChange(setTicked([], props.values, matches, true))}>Only matches</button>
      <button className="link" disabled={!matches.length} onClick={() => props.onChange(setTicked(props.selected, props.values, matches, false))}>Untick matches</button>
    </div>
  );
}

function TreePicker(props: { table: Table; def: FilterDef; selected: string[] | null; onChange: (s: string[] | null) => void; close: () => void }) {
  const { def, selected } = props;
  const [query, setQuery] = useState("");
  const [g, setG] = useState(0);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const grouping = def.groupings[g] ?? null;
  const tree = useMemo(() => buildTree(props.table, def.column, grouping, def.values), [props.table, def.column, def.values, grouping]);
  const searching = query.trim() !== "";
  const shown = useMemo(() => searchTree(tree, query), [tree, query]);
  const toggleOpen = (key: string) => {
    const next = new Set(open);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setOpen(next);
  };
  const row = (n: TreeNode, depth: number): ReactNode => {
    const leaf = n.children.length === 0;
    const st = tickState(n, selected);
    const expanded = searching || open.has(n.key);
    const count = leaf ? null : `${selected ? n.values.filter((v) => selected.includes(v)).length : n.values.length} of ${n.values.length}`;
    return (
      <li key={n.key}>
        <div className={leaf ? "tree-row leaf" : "tree-row group"} style={{ paddingLeft: 4 + depth * 18 }}>
          {leaf ? (
            <span className="twisty" />
          ) : (
            <button className="twisty" aria-label={expanded ? `Close ${n.label}` : `Open ${n.label}`} aria-expanded={expanded} onClick={() => toggleOpen(n.key)}>
              {expanded ? "▾" : "▸"}
            </button>
          )}
          <label>
            <input
              type="checkbox"
              checked={st === "on"}
              ref={(el) => {
                if (el) el.indeterminate = st === "part";
              }}
              onChange={() => props.onChange(setTicked(selected, def.values, n.values, st !== "on"))}
            />
            <span className="tick-name">{n.label}</span>
          </label>
          {count && <span className="tree-count">{count}</span>}
        </div>
        {!leaf && expanded && <ul>{n.children.map((c) => row(c, depth + 1))}</ul>}
      </li>
    );
  };
  return (
    <>
      <Head title={def.label} close={props.close}>
        {def.groupings.length > 1 && (
          <label className="group-by">
            Group by{" "}
            <select value={g} onChange={(e) => setG(Number(e.target.value))}>
              {def.groupings.map((x, i) => <option key={x.name} value={i}>{x.name}</option>)}
            </select>
          </label>
        )}
      </Head>
      <Search value={query} onChange={setQuery} label={`Search ${def.label}`} />
      {searching ? (
        <SearchActions matches={treeValues(shown)} selected={selected} values={def.values} onChange={props.onChange} />
      ) : (
        <div className="pop-actions">
          <button className="link" onClick={() => props.onChange(null)}>Tick all</button>
          <button className="link" onClick={() => props.onChange([])}>Clear</button>
          <button className="link" onClick={() => setOpen(new Set(open.size ? [] : allGroupKeys(tree)))}>{open.size ? "Close all" : "Open all"}</button>
        </div>
      )}
      <ul className="tree">{shown.map((n) => row(n, 0))}</ul>
      {!shown.length && <p className="hint">Nothing matches.</p>}
      <Foot text={ticked(def.values, selected)} close={props.close} />
    </>
  );
}

function allGroupKeys(nodes: readonly TreeNode[]): string[] {
  return nodes.flatMap((n) => (n.children.length ? [n.key, ...allGroupKeys(n.children)] : []));
}

function YearsPicker(props: { years: YearsControl; close: () => void }) {
  const { all, from, to, onChange } = props.years;
  const fi = Math.max(0, all.indexOf(from)), ti = Math.max(0, all.indexOf(to));
  return (
    <>
      <Head title="Years" close={props.close}>
        <button className="link" onClick={() => onChange(all[0]!, all[all.length - 1]!)}>All</button>
      </Head>
      <div className="years">
        <label>From <select value={from} onChange={(e) => onChange(e.target.value, all[Math.max(ti, all.indexOf(e.target.value))]!)}>{all.map((y) => <option key={y}>{y}</option>)}</select></label>
        <label>to <select value={to} onChange={(e) => onChange(all[Math.min(fi, all.indexOf(e.target.value))]!, e.target.value)}>{all.map((y) => <option key={y}>{y}</option>)}</select></label>
      </div>
      <YearSlider all={all} from={from} to={to} onChange={onChange} />
      <Foot text={yearsSummary(from, to)} close={props.close} />
    </>
  );
}

/** One slider with two handles for the first and last year (GRA-022); a handle stops at the other one. */
export function YearSlider(props: { all: string[]; from: string; to: string; onChange: (from: string, to: string) => void }) {
  const { all, from, to } = props;
  const last = Math.max(1, all.length - 1);
  const fi = Math.max(0, all.indexOf(from)), ti = Math.max(0, all.indexOf(to));
  const move = (handle: "first" | "last", i: number) => {
    const next = moveYearHandle(all, from, to, handle, i);
    props.onChange(next.from, next.to);
  };
  return (
    <span className="year-range">
      <span className="year-range-track" aria-hidden="true">
        <span className="year-range-fill" style={{ left: `${(fi / last) * 100}%`, right: `${100 - (ti / last) * 100}%` }} />
      </span>
      <input type="range" aria-label="First year" aria-valuetext={from} style={fi === ti && ti === all.length - 1 ? { zIndex: 2 } : undefined} min={0} max={all.length - 1} value={fi} onChange={(e) => move("first", Number(e.target.value))} />
      <input type="range" aria-label="Last year" aria-valuetext={to} min={0} max={all.length - 1} value={ti} onChange={(e) => move("last", Number(e.target.value))} />
    </span>
  );
}
