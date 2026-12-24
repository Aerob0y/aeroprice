/**
 * Scenario names as shown where many sit side by side (UI-NEXT-011): without what stands before ": " in them, such as
 * the name of the pack they came from, when what is left still tells them apart. Names in the model never change.
 */
export function shortNames(names: readonly string[]): (name: string) => string {
  const cut = (n: string) => { const i = n.indexOf(": "); return i > 0 ? n.slice(i + 2).trim() || n : n; };
  const seen = new Map<string, number>();
  for (const n of new Set(names)) seen.set(cut(n), (seen.get(cut(n)) ?? 0) + 1);
  return (n) => (seen.get(cut(n)) === 1 && !names.includes(cut(n)) ? cut(n) : n);
}
