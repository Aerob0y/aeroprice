/**
 * Financial years as they are read (GRA-YEAR-001, 002). The model names a year in full (FY2028) in its rows, settings
 * and files; anything a person reads says FY28. Only the words shown change: values are matched on the full year.
 */

/** Words that tell someone what to type or put in a file keep the year in full, the form the model reads. */
const FORMAT_EXAMPLE = /\be\.g\. |\blike /;

/** "FY2028-FY2032" -> "FY28-FY32". Text showing the format to type is left as it is. */
export function shortYears(text: string): string {
  return FORMAT_EXAMPLE.test(text) ? text : text.replace(/\bFY ?(?:19|20)(\d{2})\b/g, "FY$1");
}

/**
 * Text in pieces, as JSX passes it (`FY{year}` is "FY" then 2028), shortened piece by piece; pieces that are not text
 * are kept. The same array comes back when nothing changes.
 */
export function shortYearPieces(pieces: readonly unknown[]): readonly unknown[] {
  const isText = (p: unknown): p is string | number => typeof p === "string" || typeof p === "number";
  if (FORMAT_EXAMPLE.test(pieces.filter(isText).join(""))) return pieces;
  let changed = false;
  const out = pieces.map((p, i) => {
    if (!isText(p)) return p;
    const before = pieces[i - 1];
    const yearAfterFY = typeof before === "string" && /\bFY$/.test(before) && /^(?:19|20)\d{2}(?!\d)/.test(String(p));
    const short = yearAfterFY ? shortYears(String(p).slice(2)) : typeof p === "string" ? shortYears(p) : p;
    if (short !== p) changed = true;
    return short;
  });
  return changed ? out : pieces;
}

/**
 * A finished ECharts option with every year in its text shortened: categories, series names, titles, marks, and what
 * its label and tooltip functions return. Everything is changed together, so marks still find their category.
 */
export function shortYearsIn<T>(v: T): T {
  if (typeof v === "string") return shortYears(v) as T;
  if (typeof v === "function") {
    return ((...args: unknown[]) => {
      const out: unknown = (v as (...a: unknown[]) => unknown)(...args);
      return typeof out === "string" ? shortYears(out) : out;
    }) as T;
  }
  if (Array.isArray(v)) return v.map((x) => shortYearsIn(x)) as T;
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shortYearsIn(x)])) as T;
  }
  return v;
}
