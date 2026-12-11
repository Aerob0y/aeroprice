import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import "./styles.css";

const render = () =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );

// Charts draw on a canvas, which uses only fonts already loaded: load the bundled Inter faces first (docs/style.md),
// and draw anyway if they fail.
Promise.all(["400 12px Inter", "600 12px Inter", "600 16px 'Inter Tight'"].map((f) => document.fonts.load(f)))
  .catch(() => undefined)
  .finally(render);
