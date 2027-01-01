/**
 * The small parts the pages are built from (UI-PG-026 to UI-PG-039): cards, the switch of words, the stepper, Share, a figure
 * on its card, the table, the receipt, the headline fact and the pricing periods' tiles. None knows which page it is on.
 */
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { drawFigure, drawSteps, figureKey, figureTable, heldStep, readStep, receiptAmount, receiptScale, signed, sortRows, stepsTable, stepText, subtitle, tableCsv, tableLines, type FigureTable, type ReceiptRow, type TableLine } from "../../pages/figure.js";
import { SERIES } from "../../theme.js";
import { Figure, StepsFigure, ToneContext, useSize, type FigureProps, type StepsFigureProps, type Tone } from "./Figure.js";
import { copyPicture, PICTURE, saveCsv, savePicture, type Picture } from "./picture.js";
import "./parts.css";

export type { Tone };

export interface CardProps {
  tone?: Tone | undefined;
  title: string;
  /** Under the title, quieter: the unit and what is compared. */
  sub?: string | undefined;
  /** At the right of the heading. */
  actions?: ReactNode;
  children?: ReactNode;
}
/** UI-PG-029: a card with a title and a subtitle under it: a coloured bar for what is changed and what comes of it, white for the rest. */
export function Card(props: CardProps) {
  const tone = props.tone ?? "plain";
  return (
    <ToneContext.Provider value={tone}>
      <section className={`pg-card pg-${tone}`} aria-label={props.title}>
        <header><div className="pg-card-head"><h2>{props.title}</h2>{props.sub && <p>{props.sub}</p>}</div>{props.actions && <div className="pg-card-acts">{props.actions}</div>}</header>
        <div className="pg-card-body">{props.children}</div>
      </section>
    </ToneContext.Provider>
  );
}

export interface SegmentedProps<Id extends string = string> {
  /** What is chosen: "Cut by". Read out, and written before the list when there is no room for the words. */
  label: string;
  options: readonly { id: Id; name: string }[];
  value: Id;
  onChange: (id: Id) => void;
}
/** UI-PG-031: a choice written out in words in one control, or a labelled list where the words do not fit. */
export function Segmented<Id extends string>(props: SegmentedProps<Id>) {
  const box = useRef<HTMLDivElement>(null), ghost = useRef<HTMLDivElement>(null), [tight, setTight] = useState(false);
  // An unseen copy of the words, always there, says how wide they are, so the switch never flickers between its two forms.
  useLayoutEffect(() => {
    const read = () => { if (box.current && ghost.current && box.current.clientWidth > 0) setTight(ghost.current.scrollWidth > box.current.clientWidth + 1); };
    read();
    const ro = new ResizeObserver(read);
    if (box.current) ro.observe(box.current);
    if (ghost.current) for (const el of ghost.current.children) ro.observe(el);
    return () => ro.disconnect();
  }, [props.options]);
  return (
    <div className="pg-seg-box" ref={box}>
      <div className="pg-seg pg-seg-ghost" ref={ghost} aria-hidden="true">{props.options.map((o) => <span key={o.id}>{o.name}</span>)}</div>
      {tight
        ? <label className="pg-seg-list"><span>{props.label}</span><select value={props.value} onChange={(e) => props.onChange(e.target.value as Id)}>{props.options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
        : <div className="pg-seg" role="group" aria-label={props.label}>{props.options.map((o) => <button key={o.id} aria-pressed={o.id === props.value} onClick={() => props.onChange(o.id)}>{o.name}</button>)}</div>}
    </div>
  );
}

export interface StepperProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  /** "%", "years", "points". */
  unit?: string | undefined;
  step?: number | undefined;
  min?: number | undefined;
  max?: number | undefined;
  /** The label is read out but not written, where a row already names it. */
  bare?: boolean | undefined;
  disabled?: boolean | undefined;
}
/** UI-PG-030: a change as a number between a minus and a plus: pressed, typed, or moved with the arrow keys. */
export function Stepper(props: StepperProps) {
  const { value, step = 1, min, max, unit } = props, id = useId(), [text, setText] = useState<string | null>(null), before = useRef(value);
  const set = (v: number) => { const next = heldStep(v, min, max); if (next !== value) props.onChange(next); };
  const move = (by: number) => { setText(null); set(value + by * step); };
  const done = () => { if (text !== null) { const v = readStep(text); if (v !== null) set(v); } setText(null); };
  return (
    <div className="pg-stepper">
      <label htmlFor={id} className={props.bare ? "pg-unseen" : undefined}>{props.label}</label>
      <div className={value ? "pg-step pg-changed" : "pg-step"}>
        <button aria-label={`${props.label}: down ${stepText(step, unit, step).slice(1)}`} disabled={props.disabled || (min !== undefined && value <= min)} onClick={() => move(-1)}>−</button>
        <input id={id} inputMode="text" autoComplete="off" disabled={props.disabled} value={text ?? stepText(value, unit, step)} style={{ width: `${Math.max(unit === "%" || !unit ? 7 : unit.length + 6, stepText(value, unit, step).length + 2)}ch` }}
          onFocus={(e) => { before.current = value; setText(stepText(value, "", step)); const el = e.target; requestAnimationFrame(() => el.select()); }}
          onChange={(e) => { setText(e.target.value); const v = readStep(e.target.value); if (v !== null && v === heldStep(v, min, max)) set(v); }}
          onBlur={done}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); else if (e.key === "Escape") { e.preventDefault(); setText(stepText(before.current, "", step)); set(before.current); } else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); const by = e.key === "ArrowUp" ? step : -step; setText(stepText(heldStep(value + by, min, max), "", step)); set(value + by); } }} />
        <button aria-label={`${props.label}: up ${stepText(step, unit, step).slice(1)}`} disabled={props.disabled || (max !== undefined && value >= max)} onClick={() => move(1)}>+</button>
      </div>
    </div>
  );
}

export interface ShareMenuProps {
  title: string;
  /** The picture to save or copy, made when it is asked for; without it only the numbers are offered. */
  picture?: (() => Picture) | undefined;
  numbers?: (() => FigureTable) | undefined;
  onPack?: (() => void) | undefined;
}
/** UI-PG-028: one button, "Share", with what can be done written out in words. */
export function ShareMenu(props: ShareMenuProps) {
  const [open, setOpen] = useState(false), [said, setSaid] = useState<string | null>(null), box = useRef<HTMLDivElement>(null), { picture, numbers, onPack } = props;
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    box.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  useEffect(() => { if (said === null) return; const t = setTimeout(() => setSaid(null), 2500); return () => clearTimeout(t); }, [said]);
  const close = () => { setOpen(false); box.current?.querySelector("button")?.focus(); };
  const keys = (e: KeyboardEvent) => {
    if (!open) return;
    const items = [...(box.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])], i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "Tab") setOpen(false);
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus(); }
  };
  const act = (run: () => void | Promise<void>, done: string) => async () => { close(); try { await run(); setSaid(done); } catch { setSaid("Did not work"); } };
  const items = [
    ...(picture ? [{ name: "Download picture", run: act(() => savePicture(picture()), "Saved") }, { name: "Copy picture", run: act(() => copyPicture(picture()), "Copied") }] : []),
    ...(numbers ? [{ name: "Download numbers", run: act(() => { const t = numbers(); saveCsv(t.title, tableCsv(t)); }, "Saved") }] : []),
    ...(onPack ? [{ name: "Add to pack", run: act(onPack, "Added") }] : []),
  ];
  return (
    <div className="pg-share" ref={box} onKeyDown={keys}>
      <button className="pg-button" aria-haspopup="menu" aria-expanded={open} aria-label={said ? undefined : `Share ${props.title}`} onClick={() => setOpen(!open)}><span aria-live="polite">{said ?? "Share"}</span></button>
      {open && <div className="pg-menu" role="menu" aria-label={`Share ${props.title}`}>{items.map((i) => <button key={i.name} role="menuitem" tabIndex={-1} onClick={() => void i.run()}>{i.name}</button>)}</div>}
    </div>
  );
}

const SHOW = [{ id: "chart", name: "Chart" }, { id: "table", name: "Table" }] as const;
interface CardExtras {
  tone?: Tone | undefined;
  /** What the figure can be cut by, as a switch in the heading. */
  cut?: SegmentedProps | undefined;
  /** More of the page's own in the heading, before the rest. */
  actions?: ReactNode;
  onPack?: (() => void) | undefined;
  /** Under the chart or the table, inside the card: a page's own controls. */
  children?: ReactNode;
}
function ChartCard(props: CardExtras & { title: string; sub: string; chart: ReactNode; numbers: () => FigureTable; table: () => ReactNode; picture: () => Picture }) {
  const [show, setShow] = useState<"chart" | "table">("chart");
  return (
    <Card tone={props.tone} title={props.title} sub={props.sub} actions={<>
      {props.actions}
      {props.cut && <Segmented {...props.cut} />}
      <div className="pg-card-fixed"><Segmented label="Show as" options={SHOW} value={show} onChange={setShow} /><ShareMenu title={props.title} picture={props.picture} numbers={props.numbers} onPack={props.onPack} /></div>
    </>}>
      {show === "chart" ? props.chart : props.table()}
      {props.children}
    </Card>
  );
}

/** A figure's numbers as the page's table: a row for each series, the years under their pricing period. */
export function FigureNumbers(props: { table: FigureTable; fmt: (v: number) => string; bands?: FigureProps["bands"] }) {
  const { table, fmt, bands } = props, total = table.rows.find((r) => r.total);
  type Row = FigureTable["rows"][number];
  const columns: Column<Row>[] = [{ key: "name", head: "", unit: table.unit, cell: (r) => r.name }, ...table.head.map((x, i): Column<Row> => ({ key: x, head: x, over: bands?.find((b) => b.years.includes(x))?.period, align: "right", cell: (r) => { const v = r.values[i]; return typeof v === "number" ? fmt(v) : null; } }))];
  return <DataTable rows={table.rows} rowKey={(r) => r.name} columns={columns} strong={(r) => !!r.total && r === total} />;
}

export type FigureCardProps = Omit<FigureProps, "bare"> & CardExtras;
/** UI-PG-032: a figure on its card with what it is cut by, Chart or Table, and Share; small, the figure alone. */
export function FigureCard(props: FigureCardProps) {
  const { tone, cut, actions, onPack, children, ...fig } = props;
  if (fig.small) return <Figure {...fig} />;
  const numbers = () => figureTable(fig);
  return <ChartCard {...{ tone, cut, actions, onPack, children }} title={fig.title} sub={subtitle(fig)} chart={<Figure {...fig} bare />} numbers={numbers} table={() => <FigureNumbers table={numbers()} fmt={fig.fmt} bands={fig.bands} />}
    picture={() => ({ title: fig.title, sub: fig.sub, unit: fig.unit, w: PICTURE.w, h: PICTURE.h, marks: drawFigure(fig, PICTURE.w, PICTURE.h).marks, ...(fig.series.length > 1 ? { key: { ...figureKey(fig), fmt: fig.fmt } } : {}) })} />;
}
export type StepsCardProps = Omit<StepsFigureProps, "bare"> & CardExtras;
/** UI-PG-032: steps on the same card. */
export function StepsCard(props: StepsCardProps) {
  const { tone, cut, actions, onPack, children, ...fig } = props;
  if (fig.small) return <StepsFigure {...fig} />;
  const ends = new Set([0, fig.steps.length + 1]);
  return <ChartCard {...{ tone, cut, actions, onPack, children }} title={fig.title} sub={subtitle(fig)} chart={<StepsFigure {...fig} bare />} numbers={() => stepsTable(fig)}
    table={() => { const rows = stepsTable(fig).rows.map((r, i) => ({ ...r, i })); return <DataTable rows={rows} rowKey={(r) => String(r.i)} strong={(r) => ends.has(r.i)} columns={[{ key: "name", head: "", cell: (r) => r.name }, { key: "value", head: "Value", unit: fig.unit, align: "right", cell: (r) => (ends.has(r.i) ? fig.fmt(r.values[0]!) : signed(r.values[0]!, fig.fmt)) }]} />; }}
    picture={() => ({ title: fig.title, sub: fig.sub, unit: fig.unit, w: PICTURE.w, h: PICTURE.h, marks: drawSteps(fig, PICTURE.w, PICTURE.h).marks })} />;
}

export interface Column<Row> {
  key: string;
  head: string;
  /** The unit, small under the heading, so the cells hold only numbers. */
  unit?: string | undefined;
  /** A heading over neighbouring columns with the same one. */
  over?: string | undefined;
  align?: "left" | "right" | undefined;
  cell: (row: Row) => ReactNode;
  /** 0 to 1: a thin bar beside the number. */
  bar?: ((row: Row) => number | null) | undefined;
  sort?: ((row: Row) => number | string | null) | undefined;
  /** The least width, px. */
  width?: number | undefined;
}
export interface TableGroup<Row> {
  of: (row: Row) => string;
  name?: ((group: string, rows: readonly Row[]) => ReactNode) | undefined;
  /** A group's own figures, by column key. */
  cells?: ((group: string, rows: readonly Row[]) => Readonly<Record<string, ReactNode>>) | undefined;
  lead?: ((group: string, rows: readonly Row[]) => ReactNode) | undefined;
  /** What its count counts: "projects". */
  noun?: string | undefined;
  /** Folded when the table opens. */
  folded?: ((group: string) => boolean) | undefined;
  /** The rows small enough to share one line that opens on a click, and what that line says. */
  rest?: { is: (row: Row) => boolean; name: (count: number) => string; cells?: ((rows: readonly Row[]) => Readonly<Record<string, ReactNode>>) | undefined; lead?: ((rows: readonly Row[]) => ReactNode) | undefined } | undefined;
}
export interface DataTableProps<Row> {
  columns: readonly Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  group?: TableGroup<Row> | undefined;
  /** A row at the foot, by column key; the first column says "Total" unless given. */
  total?: Readonly<Record<string, ReactNode>> | undefined;
  /** The key of the row opened in place, and what it opens to. */
  open?: string | null | undefined;
  renderOpen?: ((row: Row) => ReactNode) | undefined;
  onRow?: ((row: Row) => void) | undefined;
  faded?: ((row: Row) => boolean) | undefined;
  strong?: ((row: Row) => boolean) | undefined;
  lead?: ((row: Row) => ReactNode) | undefined;
  /** The tallest the table's box may be, as CSS: the page's height less what is over and under it unless given. */
  tall?: string | undefined;
}

const words = (v: ReactNode): string | null => (typeof v === "string" ? v : typeof v === "number" ? String(v) : null);
const none = (v: ReactNode) => v === null || v === undefined || v === "" || v === false;
/** UI-PG-033, 034: a table whose numbers can be read: units in the headings, heading, first column and total always in view. */
export function DataTable<Row>(props: DataTableProps<Row>) {
  const { columns, rows, rowKey, group } = props, [sort, setSort] = useState<{ key: string; down: boolean } | null>(null);
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set()), [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const flip = (was: ReadonlySet<string>, g: string) => { const next = new Set(was); if (!next.delete(g)) next.add(g); return next; };
  const by = columns.find((c) => c.key === sort?.key)?.sort, sorted = by ? sortRows(rows, by, sort!.down) : rows;
  const folded = new Set(group ? rows.map(group.of).filter((g) => (group.folded?.(g) ?? false) !== flipped.has(g)) : []);
  const lines = tableLines(sorted, group && { of: group.of, rest: group.rest?.is }, folded, opened, rows);
  // Numbers beside a bar all take the room of the longest, so the bars of a column end at one line.
  const room = useMemo(() => new Map(columns.filter((c) => c.bar).map((c) => [c.key, Math.max(1, ...[...rows.map(c.cell), ...(props.total ? [props.total[c.key]] : [])].map((v) => words(v)?.length ?? 0))])), [columns, rows, props.total]);
  const box = useRef<HTMLDivElement>(null), [more, setMore] = useState({ left: false, right: false, down: false }), [foot, setFoot] = useState(0), [held, setHeld] = useState(0);
  const look = () => { const b = box.current; if (!b) return; const next = { left: b.scrollLeft > 1, right: b.scrollLeft + b.clientWidth < b.scrollWidth - 1, down: b.scrollTop + b.clientHeight < b.scrollHeight - 1 }; setMore((was) => (was.left === next.left && was.right === next.right && was.down === next.down ? was : next)); setFoot(b.querySelector("tfoot")?.offsetHeight ?? 0); setHeld(((b.querySelector<HTMLElement>("thead tr:last-child > .pg-first")?.offsetWidth ?? 0) + (b.querySelector<HTMLElement>("thead .pg-lead")?.offsetWidth ?? 0))); };
  useLayoutEffect(() => { look(); const ro = new ResizeObserver(look); if (box.current) { ro.observe(box.current); if (box.current.firstElementChild) ro.observe(box.current.firstElementChild); } return () => ro.disconnect(); }, []);
  const hasLead = !!(props.lead || group?.lead), span = columns.length + (hasLead ? 1 : 0), overs: { name: string | undefined; span: number }[] = [];
  for (const c of columns) { const last = overs[overs.length - 1]; if (last && last.name === c.over && c !== columns[1]) last.span++; else overs.push({ name: c.over, span: 1 }); }
  // The first column stays put, so its heading is never joined to the next one's.
  const grouped = overs.some((o) => o.name), edge = new Set<string>();
  { let i = 0; for (const [k, o] of overs.entries()) { if (k > 0 && o.name !== overs[k - 1]!.name) edge.add(columns[i]!.key); i += o.span; } }
  const side = (c: Column<Row>, i: number) => [c.align === "right" ? "pg-num" : "", i === 0 ? "pg-first" : "", grouped && edge.has(c.key) ? "pg-edge" : ""].filter(Boolean).join(" ") || undefined;
  const cell = (c: Column<Row>, v: ReactNode, bar?: number | null) => {
    const shown = none(v) ? <span className="pg-none">–</span> : v;
    if (!c.bar) return shown;
    return <span className="pg-barred"><span className="pg-bar" aria-hidden="true">{typeof bar === "number" && bar > 0 && <i style={{ width: `${Math.min(1, bar) * 100}%` }} />}</span><span style={{ minWidth: `${room.get(c.key)}ch` }}>{shown}</span></span>;
  };
  const press = (row: Row) => (e: MouseEvent) => { if (!(e.target as Element).closest("button, input, select, a, label, textarea")) props.onRow!(row); };
  const lead = (v: ReactNode) => hasLead && <td className="pg-lead">{none(v) ? null : <label>{v}</label>}</td>;
  const line = (l: TableLine<Row>) => {
    if (l.kind === "row") {
      const k = rowKey(l.row), isOpen = props.open === k, name = (v: ReactNode) => (props.onRow ? <button className="pg-row-name" aria-expanded={props.renderOpen ? isOpen : undefined} onClick={() => props.onRow!(l.row)}>{v}</button> : v);
      return <Fragment key={`r|${l.group ?? ""}|${k}`}>
        <tr className={[props.onRow ? "pg-press" : "", props.faded?.(l.row) ? "pg-faded" : "", props.strong?.(l.row) ? "pg-strong" : "", isOpen ? "pg-opened" : "", l.group !== null ? "pg-in" : ""].filter(Boolean).join(" ") || undefined} onClick={props.onRow && press(l.row)}>
          {lead(props.lead?.(l.row))}
          {columns.map((c, i) => { const v = cell(c, c.cell(l.row), c.bar?.(l.row)); return i === 0 ? <th key={c.key} scope="row" className={side(c, i)}>{name(v)}</th> : <td key={c.key} className={side(c, i)}>{v}</td>; })}
        </tr>
        {isOpen && props.renderOpen && <tr className="pg-open"><td colSpan={span}><div className="pg-open-in">{props.renderOpen(l.row)}</div></td></tr>}
      </Fragment>;
    }
    const isGroup = l.kind === "group", r = group!.rest, own = isGroup ? group!.cells?.(l.group, l.rows) : r?.cells?.(l.rows);
    return <tr key={`${l.kind}|${l.group}`} className={isGroup ? "pg-group" : "pg-rest"}>
      {lead(isGroup ? group!.lead?.(l.group, l.rows) : r?.lead?.(l.rows))}
      {columns.map((c, i) => (i === 0
        ? <th key={c.key} scope="row" className={side(c, i)}><button className="pg-fold" aria-expanded={l.open} onClick={() => (isGroup ? setFlipped((f) => flip(f, l.group)) : setOpened((o) => flip(o, l.group)))}><Chevron />{isGroup ? <span>{group!.name?.(l.group, l.rows) ?? l.group} <small>{l.rows.length}{group!.noun ? ` ${l.rows.length === 1 ? group!.noun.replace(/s$/, "") : group!.noun}` : ""}</small></span> : <span>{r!.name(l.rows.length)}</span>}</button></th>
        : <td key={c.key} className={side(c, i)}>{own && c.key in own ? cell(c, own[c.key]) : null}</td>))}
    </tr>;
  };
  const heading = (c: Column<Row>) => <>{c.head || <span className="pg-unseen">Name</span>}{c.unit && <small>{c.unit}</small>}</>;
  return (
    <div className={`pg-table${more.left ? " pg-more-left" : ""}${more.right ? " pg-more-right" : ""}${more.down ? " pg-more-down" : ""}${hasLead ? " pg-has-lead" : ""}`} style={{ ...(props.tall ? { "--pg-tall": props.tall } : {}), "--pg-foot": `${foot}px`, "--pg-side": `${held}px` } as CSSProperties}>
      <div className="pg-table-box" ref={box} onScroll={look} tabIndex={more.right || more.down || more.left ? 0 : undefined} role="region" aria-label="Table">
        <table>
          <thead>
            {grouped && <tr className="pg-overs">{hasLead && <td className="pg-lead" />}{overs.map((o, i) => (i === 0 && !o.name ? <td key={i} className="pg-first" colSpan={o.span} /> : <th key={i} scope={o.name ? "colgroup" : undefined} colSpan={o.span} className={[i === 0 ? "pg-first" : "", i > 0 && o.name !== overs[i - 1]!.name ? "pg-edge" : ""].filter(Boolean).join(" ") || undefined}>{o.name && <span className="pg-over">{o.name}</span>}</th>))}</tr>}
            <tr>{hasLead && <td className="pg-lead" />}{columns.map((c, i) => {
              const on = sort?.key === c.key;
              return <th key={c.key} scope="col" className={side(c, i)} data-least={c.width ? "" : undefined} style={c.width ? { "--least": `${c.width}px` } as CSSProperties : undefined} aria-sort={on ? (sort.down ? "descending" : "ascending") : undefined}>
                {c.sort ? <button onClick={() => setSort(on ? { key: c.key, down: !sort.down } : { key: c.key, down: typeof rows.map(c.sort!).find((v) => v !== null) === "number" })}>{heading(c)}<i aria-hidden="true">{on ? (sort.down ? "▼" : "▲") : ""}</i></button> : heading(c)}
              </th>;
            })}</tr>
          </thead>
          <tbody>{lines.map(line)}</tbody>
          {props.total && <tfoot><tr>{hasLead && <td className="pg-lead" />}{columns.map((c, i) => (i === 0 ? <th key={c.key} scope="row" className={side(c, i)}>{props.total![c.key] ?? "Total"}</th> : <td key={c.key} className={side(c, i)}>{c.key in props.total! ? cell(c, props.total![c.key]) : null}</td>))}</tr></tfoot>}
        </table>
      </div>
    </div>
  );
}
const Chevron = () => <svg className="pg-chevron" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M3 1l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;

export interface ReceiptProps {
  rows: readonly ReceiptRow[];
  fmt: (v: number) => string;
  total?: { name: string; value: number; against?: number | null | undefined } | undefined;
  /** The two scenarios' names, over their columns. */
  shown?: string | undefined;
  against?: string | undefined;
}
const taken = (v: number, fmt: (v: number) => string) => (v < 0 ? `−${fmt(-v)}` : fmt(v));
/** UI-PG-035: a price as a receipt: a bar for each part on one scale, its figure, the compared one, and the page where it can be changed. */
export function Receipt(props: ReceiptProps) {
  const { rows, fmt, total } = props, scale = receiptScale(rows), two = props.against !== undefined || rows.some((r) => r.against !== undefined), go = rows.some((r) => r.onOpen);
  const bar = (v: number): CSSProperties => ({ width: `${scale.of(v) * 100}%`, left: `${(v < 0 ? scale.zero - scale.of(v) : scale.zero) * 100}%` });
  return (
    <div className={`pg-receipt${two ? " pg-two" : ""}${go ? " pg-go" : ""}`} style={{ "--most": `${(rows.length + (total ? 1 : 0)) * 84 + 28}px` } as CSSProperties}>
      {(props.shown || props.against) && <div className="pg-receipt-head"><span /><span /><b>{props.shown}</b>{two && <span><i className="pg-swatch pg-swatch-dash" aria-hidden="true" />{props.against}</span>}{go && <span />}</div>}
      {rows.map((r) => {
        const v = receiptAmount(r, r.value), a = typeof r.against === "number" ? receiptAmount(r, r.against) : null;
        const inside = <>
          <span className="pg-receipt-name">{r.name}{r.term && <small> ({r.term})</small>}</span>
          <span className="pg-receipt-bar" aria-hidden="true">{scale.zero > 0 && <u style={{ left: `${scale.zero * 100}%` }} />}<i style={{ ...bar(v), background: r.color ?? SERIES.navy }} />{a !== null && <s style={bar(a)} />}</span>
          <b className="pg-receipt-value">{taken(v, fmt)}</b>
          {two && <span className="pg-receipt-against">{a === null ? "–" : taken(a, fmt)}</span>}
          {go && <span className="pg-receipt-page">{r.onOpen && <>{r.page ?? "Open"}<Chevron /></>}</span>}
        </>;
        return r.onOpen ? <button key={r.name} className="pg-receipt-row" onClick={r.onOpen}>{inside}</button> : <div key={r.name} className="pg-receipt-row">{inside}</div>;
      })}
      {total && <div className="pg-receipt-row pg-receipt-total"><span className="pg-receipt-name">{total.name}</span><span className="pg-receipt-bar" /><b className="pg-receipt-value">{taken(total.value, fmt)}</b>{two && <span className="pg-receipt-against">{typeof total.against === "number" ? taken(total.against, fmt) : "–"}</span>}{go && <span className="pg-receipt-page" />}</div>}
    </div>
  );
}

/** UI-PG-037: the page's one headline fact, its numbers in `<b>`. */
export const Fact = (props: { children: ReactNode }) => <p className="pg-fact">{props.children}</p>;

export interface PeriodTile { period: string; years: string; value: ReactNode; line?: ReactNode }
export interface PeriodTilesProps {
  tiles: readonly PeriodTile[];
  /** What the values are: "Average price per passenger". Read out with the row. */
  label: string;
  picked?: string | undefined;
  onPick?: ((period: string) => void) | undefined;
}
/** UI-PG-038: a tile for each pricing period, sharing the width, or sliding inside their own row with the picked one in view. */
export function PeriodTiles(props: PeriodTilesProps) {
  const [row, size] = useSize<HTMLDivElement>(1200, 96), { picked, onPick } = props;
  // Only the row moves: bringing a tile into view must not move the page.
  useLayoutEffect(() => {
    const r = row.current, at = r?.querySelector<HTMLElement>("[data-picked]");
    if (r && at && r.scrollWidth > r.clientWidth) r.scrollLeft = at.offsetLeft - (r.clientWidth - at.offsetWidth) / 2;
  }, [picked, size.w, row]);
  return (
    <div className="pg-tiles" ref={row} role="group" aria-label={props.label}>
      {props.tiles.map((t) => {
        const on = t.period === picked, inside = <><span className="pg-tile-name"><b>{t.period}</b> {t.years}</span><strong>{t.value}</strong>{!none(t.line) && <span className="pg-tile-line">{t.line}</span>}</>;
        return onPick ? <button key={t.period} className="pg-tile" aria-pressed={on} data-picked={on || undefined} onClick={() => onPick(t.period)}>{inside}</button> : <div key={t.period} className={on ? "pg-tile pg-tile-on" : "pg-tile"} data-picked={on || undefined}>{inside}</div>;
      })}
    </div>
  );
}
