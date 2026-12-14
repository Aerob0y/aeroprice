/**
 * Engine warnings as one list for the warnings flag on the top bar (UI-WARN-001). Each warning gets a key from its
 * node and its words, so closing it hides that warning only: a warning whose words change (say a horizon moves) is
 * a new warning and shows again. Closed warnings are kept for the browser session only, not in the save file.
 */
export interface FlagWarning {
  key: string;
  node: string;
  /** The warning as shown: the node's title, then the engine's words. */
  text: string;
}

export function warningList(warnings: Record<string, string[]> | undefined, title: (node: string) => string): FlagWarning[] {
  const seen = new Set<string>();
  const list: FlagWarning[] = [];
  for (const [node, ws] of Object.entries(warnings ?? {})) {
    for (const w of ws) {
      const key = `${node}\u0000${w}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({ key, node, text: `${title(node)}: ${w}` });
    }
  }
  return list;
}

/** The flag: hidden with no warnings; else the count still open, and whether every warning has been closed. */
export function flagState(list: FlagWarning[], closed: ReadonlySet<string>): { shown: boolean; open: FlagWarning[]; closed: FlagWarning[]; allClosed: boolean } {
  const open = list.filter((w) => !closed.has(w.key));
  return { shown: list.length > 0, open, closed: list.filter((w) => closed.has(w.key)), allClosed: list.length > 0 && open.length === 0 };
}
