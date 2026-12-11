# Handover: what aeroprice is for and how to work on it

Read this once when you start on aeroprice. `AGENTS.md` holds the rules; this file explains why they exist and
what Michael is aiming for. `STATUS.md` says where the build is today.

## What Michael is building

aeroprice is meant to become a **licensable product** for airport aeronautical pricing: code only, no Excel.
Airports (and their advisers) load their own data, build the regulated revenue requirement with the
building-block method, set prices per charge, and compare pricing options side by side. Two clients have shown
interest in licensing it.

Its edge over the spreadsheet models it replaces:

1. **Data never leaves the browser.** Files are read locally, calculated in a Web Worker and saved back as an
   encrypted `.aero` file. No client data on any server. This is the line that wins an airport IT review, so
   never add a network call, analytics or a server round trip for model data.
2. **Same answer every time.** The same save file and engine version give the same numbers to the last digit on
   any machine. Hence pure nodes, `Decimal`, sorted sums, input hashes and golden results.
3. **Fast modular recalculation.** One input change reruns only the nodes downstream of it.
4. **Pricing options stay switchable and comparable**, never one option picked. Tilts, timing, escalation and
   versions are switches the user flips and compares, not decisions baked into code.
5. **A file airports can send to airlines.** Later, share files that contain only what an audience may see
   (airline view, published view), enforced by what is in the file, not by hiding things in the UI.
6. **Provable.** An IRR check (PV of revenue less costs equals the opening asset value) and, later, the
   Commerce Commission pricing disclosure schedules filled from the results.

The moat is not hidden code (browser code can always be read). It is a trusted, versioned engine, the ComCom
proof, the save-file format, licence-gated features (a small licence server that holds accounts and keys only,
never model data) and speed of improvement.

## Why the data rules are strict

- **Southlake Regional only.** It is a fictional, small, deliberately awkward airport in `data/southlake/`,
  built to hit edge cases. Michael's earlier models (for real airports) may contain decisions that were wrong
  or client-specific. Building only on dummy data stops those being carried forward by accident. The design
  starts from first principles: drop any carried-over choice that doesn't make sense.
- **Demonstration airports are invented too.** Ridgeway Alpine (a tourist airport) and Port Calder International (a
  large hub) in `data/ridgeway/` and `data/portcalder/` are for showing the product at a realistic size. They take
  the shape of real airport types (aircraft mix, charge structure) but every name and figure comes from
  `scripts/make-demos.mjs`; never copy real figures into that script.
- **Public research is reference, not defaults.** `docs/reference/` (pricing mechanics from the old engines,
  described generically, and NZ/AU regulator research) explains how real pricing works. Use it to understand a
  mechanic; never copy its figures into data, defaults, tests or golden results.
- The repo is public. No client names, figures or anything confidential, including in PRs, issues and
  `STATUS.md`.

## Version 1 scope (from the original plan)

In: CSV/xlsx upload with column marking and hierarchies; asset roll-forward; allocation pools to charges;
building blocks; NPV = 0 price path with tilt switches; scenarios side by side with a difference view; IRR check
and ComCom pricing view; encrypted save with audience share files; Southlake data and templates.

Later: links to finance systems, optimisation, multi-airport comparison, live multi-user editing, server-held
workspaces.

## How the work is split

- Michael uses **Codex for the simpler, well-scoped issues** and Claude for design-heavy or cross-module work.
  Codex usage runs out fast, so keep runs lean (see `AGENTS.md`, "Keeping runs lean").
- Work comes from GitHub issues labelled as in `AI-WORKFLOW.md`. Pick up only `ai:current`, or what Michael
  names. Each issue carries a `module:<name>` label; stay inside that module.
- If an issue turns out bigger than one run, or needs a pricing decision, stop: put it back to `ai:current`,
  add `agent:claude` if it needs design work, and say what is needed in the progress report.
- Michael merges PRs himself, often within minutes. Check the PR is still open before pushing more to it; if it
  merged, start a new branch from the new `main`.

## Repository history

The repo was recreated on 2026-12-11 with SHA-1 object ids so Codex cloud can use it. Old issues and PRs
(#1 to #66) stay in the archived `Aerob0y/aeroprice-sha256`; numbers here restarted, so `#N` in older docs,
commit messages and `STATUS.md` entries before that date refers to the old repo.

## Open questions waiting on Michael

Don't decide these in code; raise them if your issue touches them.

- Should mid-year timing move to the cash-flow form? It would change Southlake results.
- Which volume (passengers, MCTOW, movements) drives "CPI x the asset's own volume growth" (issue #2)?

## Where to look

| Need | File |
| --- | --- |
| Rules | `AGENTS.md` |
| What's built, what's next | `STATUS.md` |
| Issue and label workflow | `AI-WORKFLOW.md` |
| Architecture and modules | `docs/overview.md`, then `docs/modules/<module>/overview.md` and `spec.md` |
| Chart ideas (read before adding a chart) | `docs/modules/graphing/catalogue.md` |
| How a pricing mechanic works | `docs/reference/pricing-mechanics.md` |
| Dummy data and its edge cases | `data/southlake/README.md` |
