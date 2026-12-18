/**
 * The PowerPoint template kept with the model (GRA-PACK-008, STO-TPL-001): set on every state in the undo history,
 * like the signing key, so Undo never drops it and the edit log never holds a copy of the file.
 */
export interface KeptTemplate { name: string; data: string }

export function withPackTemplate<S extends { packTemplate?: unknown }>(history: readonly S[], template: KeptTemplate | null): S[] {
  return history.map((s) => {
    const { packTemplate: _old, ...rest } = s;
    return (template ? { ...rest, packTemplate: template } : rest) as S;
  });
}

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
