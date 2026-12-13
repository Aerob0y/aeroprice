# UI: detail

Choices made where an issue left room for more than one reading. Each is listed for Michael in the pull request.

## Story tabs (chart story plan, 2026-12-11)

- **Tabs follow the logic chain, inputs and results together:** Overview, 1 Traffic, 2 Opex, 3 Capex, 4 Asset base,
  5 Allocation, 6 Revenue, 7 Prices, 8 Options, Key charts. They replace the Inputs / Allocation / Pricing sections
  (#10), which split, for example, traffic inputs from the volumes charges use. Capex comes before Asset base so the
  Asset base tab shows the whole "assets today plus capex = new asset base" equation.
- **Guided first, Explore second:** each tab opens on its steps; the dataset tabs and free chart builder sit under
  the Explore switch, so nothing was dropped. Free-chart steps fold the chart's settings under "Change this chart".
- **Only built charts are steps for now.** The plan's new charts are follow-up issues; the step list is `src/app/story.ts`.
- **Decision steps are version based** (#32): each decision is a switch (its parameters), and the step draws the
  chosen version beside one priced version per other setting, badged "Decision" and placed after the tab's explaining steps (Capex WIP
  return, Asset base revaluation, Revenue WACC, Prices price rises and tilt). Versions may differ in other inputs too,
  so "Try the alternative" (#34, GRC-22a) re-prices the chosen version with only the switch changed, through mixed
  runs, when pressed (never on opening: each alternative is a full model run, which takes a while on a large airport).
  The alternatives are set in every year alike; dated settings (a WACC path, a revaluation from one year) are left
  to versions. The one-asset teaching chart (C21) is a follow-up. Price rises show the average price per passenger nominal and in first-year dollars rather than
  each charge (C01), so options with several charges stay readable.
- **Try the alternative** (#34) takes another option's switch rows where a version sets the switch differently, else
  a fixed set per decision (WIP return and revaluation flipped, WACC ±1 point, tilt ±2% or none, the other asset
  profiles with growth 2% for Tilted and CPI for Indexed). Clearing a switch's rows also clears its sub-settings,
  such as "Asset profile from", so an alternative profile applies from the first year.
- **One version bar** for every step and Overview, as the old Key charts page had; Explore keeps its own filters.
- **Key charts is the old Saved charts**, so there is one list of saved charts. Free-chart steps can be added to it
  now; ready-made views need a saved-view record in the file format (follow-up).
- **Data, Settings and Audit were tabs on the right** at first; since 2026-12-13 they sit in the Data menu with the file choices (Michael), so the tab bar holds only the story.
  Home is reached from the aeroprice name.

## Landing page and Data menu

- **Opens with no model:** the landing page is the first thing shown, with one choice, a demonstration model from a
  drop-down (Southlake Regional first). The tabs, Undo and the calculation status appear once a model is loaded. A link
  or reload naming another tab still opens Southlake Regional on that tab, so chart links keep working.
- **Data menu:** new empty model, open a saved model, save, the demonstration models, templates, then the Input data, Settings and Audit pages (it replaced the File menu and the Data, Settings and Audit tabs, 2026-12-13); the file choices used to be
  buttons on the Start page and the top bar. Open and templates are small dialogs. The Start tab is now Home.
- **A demonstration model opens on Overview** (formerly Key charts), to show the model; a new or opened model opens on Data, as before.
- **Styling kept minimal** (layout only, existing colour variables) so a later style guide applies cleanly.

## Last uploaded file

- **Names and handles only, no contents:** client data must not sit in browser storage, so the upload and the Open
  dialog keep only the file's name and, in Chrome and Edge, a File System Access handle (in IndexedDB). "Load again"
  re-reads the file from disk after the browser's read-permission prompt. In Firefox and Safari, which have no such
  handle, the name is shown as a reminder of which file to pick. A saved model still needs its password.
- **No cookies:** nothing is sent to a server, so cookies would add nothing.
- **Landing page opens the last model first:** once a saved model has been opened in this browser, the landing page's
  one button is "Open <file>", which goes straight to the password box (Chrome, Edge) or to the file picker with the
  name as a reminder (Firefox, Safari). The demonstration drop-down shows only before any model has been opened; the
  demos stay in the Data menu. "Opened" means a .aero file was picked in the Open dialog.
