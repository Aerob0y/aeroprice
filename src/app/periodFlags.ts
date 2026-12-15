/**
 * Pricing period flags for the what-if sandbox (UI-SANDBOX-002): the pricingPeriods text as a list of start years
 * (one flag per period) and the last period's last year, so flags can be dragged, added and taken away. Pure.
 */

export interface PeriodFlags {
  /** Period names, in order, one per start. */
  names: string[];
  /** First year of each period, ascending. */
  starts: number[];
  /** Last year of the last period. */
  end: number;
}

/** Read "PSE4: FY2028-FY2032; PSE5: FY2033-FY2037". Gaps between periods close up: each runs to the next start. */
export function flagsFrom(text: string): PeriodFlags {
  const parts = text.split(";").map((p) => p.trim()).filter(Boolean).map((p) => {
    const m = /^(.+?):\s*FY(\d{4})\s*-\s*FY(\d{4})$/.exec(p);
    if (!m) throw new Error(`"${p}" should look like "PSE4: FY2028-FY2032"`);
    return { name: m[1]!.trim(), first: Number(m[2]), last: Number(m[3]) };
  }).sort((a, b) => a.first - b.first);
  return { names: parts.map((p) => p.name), starts: parts.map((p) => p.first), end: parts.length ? parts[parts.length - 1]!.last : 0 };
}

/** The pricingPeriods text for the flags. */
export function flagsText(f: PeriodFlags): string {
  return f.starts.map((s, i) => `${f.names[i]}: FY${s}-FY${i + 1 < f.starts.length ? f.starts[i + 1]! - 1 : f.end}`).join("; ");
}

/** A name for a new period after `last`: its trailing number plus one ("PSE4" to "PSE5"), else "Period n". */
function nextName(names: string[]): string {
  const last = names[names.length - 1];
  const m = last ? /^(.*?)(\d+)$/.exec(last) : null;
  let candidate = m ? `${m[1]}${Number(m[2]) + 1}` : `Period ${names.length + 1}`;
  while (names.includes(candidate)) candidate = `${candidate}+`;
  return candidate;
}

function rename(f: PeriodFlags, starts: number[], end: number): PeriodFlags {
  const names: string[] = [];
  for (let i = 0; i < starts.length; i++) names.push(f.names[i] ?? nextName(names.length ? names : f.names));
  return { names, starts, end };
}

/**
 * Move the flag at year `from` to year `to`. A move onto another flag, or past the last period's end, is refused
 * (the flags are returned unchanged); names stay in order.
 */
export function moveFlag(f: PeriodFlags, from: number, to: number): PeriodFlags {
  if (!f.starts.includes(from) || f.starts.includes(to) || to > f.end) return f;
  return rename(f, f.starts.map((s) => (s === from ? to : s)).sort((a, b) => a - b), f.end);
}

/** Add a flag at year `fy` (a new period starts there), or take it away if there is one. The last flag stays. */
export function toggleFlag(f: PeriodFlags, fy: number): PeriodFlags {
  if (f.starts.includes(fy)) return f.starts.length > 1 ? rename(f, f.starts.filter((s) => s !== fy), f.end) : f;
  if (fy > f.end) return rename(f, [...f.starts, fy].sort((a, b) => a - b), fy + (f.end - f.starts[f.starts.length - 1]!));
  return rename(f, [...f.starts, fy].sort((a, b) => a - b), f.end);
}

/** Set the last period's last year; it cannot end before it starts. */
export function setEnd(f: PeriodFlags, end: number): PeriodFlags {
  const last = f.starts[f.starts.length - 1];
  return last === undefined || end < last ? f : { ...f, end };
}

/** The period each year falls in, by index, or -1 before the first start or after the end. */
export function periodOf(f: PeriodFlags, fy: number): number {
  if (fy > f.end) return -1;
  let at = -1;
  f.starts.forEach((s, i) => { if (fy >= s) at = i; });
  return at;
}

/** The model's years, first to last financial year (UI-OPT-002); none when they are not set. */
export function modelYears(settings: Readonly<Record<string, unknown>>): number[] {
  const first = Number(settings.firstFY ?? 0), last = Number(settings.lastFY ?? 0);
  return first && last >= first ? Array.from({ length: last - first + 1 }, (_, i) => first + i) : [];
}
