import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { GlossaryTip } from "./components/Glossary.js";
import "./styles.css";

const render = () =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
      {/* One pop-up for every glossary term on the page (UI-GLOSS-004). */}
      <GlossaryTip />
    </StrictMode>,
  );

// Charts draw on a canvas, which uses only fonts already loaded: load the bundled Inter faces first (docs/style.md),
// and draw anyway if they fail.
Promise.all(["400 12px Inter", "600 12px Inter", "600 16px 'Inter Tight'"].map((f) => document.fonts.load(f)))
  .catch(() => undefined)
  .finally(render);
