/**
 * The airport's look for presentation mode (UI-PRES-002), on the Settings page: the name to show, a logo and two
 * colours, kept in the save file. Changes are drafted here and kept with Save, as one edit.
 */
import { useState } from "react";
import type { Branding, Edit } from "../../state/app.js";
import { logoProblem, presentedName } from "../presentation.js";

export function BrandingPanel(props: { branding: Branding | undefined; modelName: string; apply: (e: Edit) => void; onPresent: () => void }) {
  const [draft, setDraft] = useState<Branding>(() => props.branding ?? {});
  const [err, setErr] = useState<string | null>(null);
  const changed = JSON.stringify(draft) !== JSON.stringify(props.branding ?? {});
  async function pickLogo(f: File | undefined) {
    setErr(null);
    if (!f) return;
    const problem = logoProblem(f.type, f.size);
    if (problem) return setErr(problem);
    const bytes = new Uint8Array(await f.arrayBuffer());
    let s = "";
    for (const x of bytes) s += String.fromCharCode(x);
    setDraft({ ...draft, logo: `data:${f.type};base64,${btoa(s)}` });
  }
  const save = () => {
    const clean: Branding = Object.fromEntries(Object.entries(draft).filter(([, v]) => v !== undefined && v !== "")) as Branding;
    props.apply({ kind: "setBranding", branding: Object.keys(clean).length ? clean : null });
  };
  return (
    <section className="panel branding">
      <div className="row">
        <h3>Presentation</h3>
        <span className="spacer" />
        <button className="primary" onClick={props.onPresent}>Present</button>
      </div>
      <p className="hint">How the model looks when shown to others: your logo and colours, with no Data menu, editing or Explore. Kept in the saved file.</p>
      <div className="branding-fields">
        <label>Name shown<input type="text" maxLength={80} placeholder={presentedName(undefined, props.modelName)} value={draft.title ?? ""} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
        <label>Main colour<input type="color" value={draft.primary ?? "#FFFFFF"} onChange={(e) => setDraft({ ...draft, primary: e.target.value.toUpperCase() })} /></label>
        <label>Accent colour<input type="color" value={draft.accent ?? "#0E6B6B"} onChange={(e) => setDraft({ ...draft, accent: e.target.value.toUpperCase() })} /></label>
        <label>Logo (PNG, JPEG or SVG)<input type="file" accept="image/png,image/jpeg,image/svg+xml" onChange={(e) => void pickLogo(e.target.files?.[0])} /></label>
        {draft.logo && <span className="branding-logo"><img src={draft.logo} alt="Logo" style={{ background: draft.primary ?? "#FFFFFF" }} /><button className="link" onClick={() => setDraft({ ...draft, logo: undefined })}>Remove logo</button></span>}
      </div>
      {err && <div className="issue error">{err}</div>}
      <div className="row">
        <button disabled={!changed} onClick={save}>Save look</button>
        <button className="link" disabled={!props.branding} onClick={() => { setDraft({}); props.apply({ kind: "setBranding", branding: null }); }}>Back to the house style</button>
      </div>
    </section>
  );
}
