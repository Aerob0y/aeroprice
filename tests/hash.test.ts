import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { canonicalJson } from "../src/engine/canonical.js";
import { hashValue, Sha256, sha256Hex } from "../src/engine/sha256.js";

describe("hashing", () => {
  it("matches the standard SHA-256 (covers ENG-009)", () => {
    for (const text of ["", "abc", "a".repeat(55), "a".repeat(56), "a".repeat(1000), "Southlake – FY2028"]) {
      expect(sha256Hex(text)).toBe(createHash("sha256").update(text, "utf8").digest("hex"));
    }
  });

  it("ignores object key order (covers ENG-006)", () => {
    expect(canonicalJson({ b: 1, a: [1, { d: 2, c: 3 }] })).toBe(canonicalJson({ a: [1, { c: 3, d: 2 }], b: 1 }));
  });

  it("hashes a value in pieces exactly as its whole canonical text (covers ENG-009)", () => {
    const rows = Array.from({ length: 3000 }, (_, i) => ({ b: `Southlake – ${i} 😀`, a: i % 7 ? String(i / 3) : null, c: i }));
    const value = { name: "t", rows, nested: [{ z: 1, y: [true, "x"] }] };
    const text = canonicalJson(value);
    expect(hashValue(value)).toBe(createHash("sha256").update(text, "utf8").digest("hex"));
    // Fed in pieces that end on code point boundaries, the digest is the same.
    const pieces = new Sha256();
    const points = Array.from(text);
    for (let i = 0; i < points.length; i += 999) pieces.update(points.slice(i, i + 999).join(""));
    expect(pieces.hex()).toBe(sha256Hex(text));
    // Flat rows are written with their keys sorted, as any other object.
    expect(canonicalJson({ rows: [{ b: 1, a: "x" }, { b: 2, a: null }] })).toBe('{"rows":[{"a":"x","b":1},{"a":null,"b":2}]}');
  });
});
