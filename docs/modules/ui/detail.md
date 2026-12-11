# UI: detail

Choices made where an issue left room for more than one reading. Each is listed for Michael in the pull request.

## Tab bar sections (#10)

- **Two rows, not labels in one row:** the top row holds Start, the three sections (with a count of their tabs) and,
  on the right, Data, Saved charts, Settings and Audit; the chosen section's tabs sit on a second row labelled with the
  section's name. One row cannot hold 16 tabs (25 once the pricing and chart lanes land) at 1024 px. Both rows wrap
  instead of scrolling. A section opens on the tab last used in it, else its first.
- **Asset roll-forward and Assets allocated** sit under Pricing (they feed the building blocks), not Allocation.
- **Later results** (e.g. "What's in the price", average price, price path from the pricing and chart lanes) land in
  Pricing, after the known ones; their ids are already in the order list. A "Key charts" page (chart lane) belongs on
  the top row next to Start, as a page of its own.

## Landing page and File menu

- **Opens with no model:** the landing page is the first thing shown, with one choice, a demonstration model from a
  drop-down (Southlake Regional first). The tabs, Undo and the calculation status appear once a model is loaded. A link
  or reload naming another tab still opens Southlake Regional on that tab, so chart links keep working.
- **File menu:** new empty model, open a saved model, save, the demonstration models, and templates, which used to be
  buttons on the Start page and the top bar. Open and templates are small dialogs. The Start tab is now Home.
- **A demonstration model opens on Key charts**, to show the model; a new or opened model opens on Data, as before.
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
  demos stay in the File menu. "Opened" means a .aero file was picked in the Open dialog.
