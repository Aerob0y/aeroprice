/**
 * Canonical JSON: the same value always gives the same text, whatever the
 * order its object keys were created in. Used for hashing.
 */
export function canonicalJson(value: unknown): string {
  let text = "";
  writeCanonical(value, (s) => (text += s));
  return text;
}

/**
 * Write the canonical JSON of `value` to `out` in pieces, so a large table can be hashed without building one
 * huge string. The pieces joined are exactly `canonicalJson(value)`.
 */
export function writeCanonical(value: unknown, out: (text: string) => void): void {
  // Rows of a table share their keys, so the sorted key list of the last object is kept and reused when the next
  // object has the same keys in the same order.
  let lastKeys: string[] = [];
  let lastSorted: { key: string; quoted: string }[] = [];
  let lastNames: string[] = [];
  let buf = "";
  const flush = () => {
    out(buf);
    buf = "";
  };
  const sortedKeys = (keys: string[]) => {
    if (keys.length === lastKeys.length) {
      let same = true;
      for (let i = 0; i < keys.length; i++) {
        if (keys[i] !== lastKeys[i]) {
          same = false;
          break;
        }
      }
      if (same) return lastSorted;
    }
    lastKeys = keys;
    // Default sort: by UTF-16 code units, the same order as `Object.keys(obj).sort()`.
    lastNames = [...keys].sort();
    lastSorted = lastNames.map((key) => ({ key, quoted: JSON.stringify(key) }));
    return lastSorted;
  };
  const write = (v: unknown): void => {
    if (v === null) {
      buf += "null";
    } else if (typeof v === "string") {
      buf += JSON.stringify(v);
    } else if (typeof v === "number") {
      if (!Number.isFinite(v)) throw new Error(`canonicalJson: non-finite number ${v}`);
      buf += JSON.stringify(v);
    } else if (typeof v !== "object") {
      if (v === undefined) throw new Error("canonicalJson: undefined is not allowed");
      buf += JSON.stringify(v);
    } else if (Array.isArray(v)) {
      buf += "[";
      for (let i = 0; i < v.length; i++) {
        if (i) buf += ",";
        write(v[i]);
        // Flush between items too, so a long array of plain values (a column, a list of strings) never builds one
        // string longer than an engine allows.
        if (buf.length > 65536) flush();
      }
      buf += "]";
      if (buf.length > 65536) flush();
    } else {
      const obj = v as Record<string, unknown>;
      const keys = sortedKeys(Object.keys(obj));
      // A flat object (every value a string, finite number, boolean or null), such as a table row, is written by
      // JSON.stringify with the sorted key list as its replacer, which keeps exactly those keys in that order.
      let flat = true;
      for (let i = 0; i < keys.length; i++) {
        const x = obj[keys[i]!.key];
        if (x === null || typeof x === "string" || typeof x === "boolean" || (typeof x === "number" && Number.isFinite(x))) continue;
        flat = false;
        break;
      }
      if (flat) {
        buf += JSON.stringify(obj, lastNames);
        if (buf.length > 65536) flush();
        return;
      }
      buf += "{";
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i]!;
        if (i) buf += ",";
        buf += k.quoted;
        buf += ":";
        write(obj[k.key]);
      }
      buf += "}";
      if (buf.length > 65536) flush();
    }
  };
  write(value);
  flush();
}
