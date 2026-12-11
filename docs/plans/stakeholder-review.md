# Stakeholder review: feedback, decisions and issues

_Reviewed 2026-12-11 by Claude for Michael, on main with PRs 31, 43, 44 and 45 (guided stories, ComCom checks, open the last model, How it works), run on the Ridgeway Alpine and Port Calder International demonstration airports._

## Goal

Make aeroprice usable by the people who decide on, pay for, check or explain airport prices, not only by the analyst who builds the model. This file is the reference point for every issue it raises: each issue has one purpose, listed in [Issues](#issues), and says what it does not cover so issues don't clash.

## Overall verdict

The engine is ahead of the product. The numbers are traceable, reconciled and well tested, and the story tabs and How it works flowchart are the right shape. But a senior reader still cannot get from the landing page to a decision in two minutes. Four things would change most verdicts: a headline answer, plain language, visual polish, and visible checks. After that come levers people can pull without editing CSV files.

## Feedback by stakeholder

### Airport CEO: can they understand it and decide with it?

- **Works:** Overview asks plain questions ("What will airlines pay?"); How it works shows the whole chain on one screen; the price bridge splits the gap between two options by cause.
- **Fails:** no headline number or sentence; Port Calder's domestic charge steps from about $7 to $10 (+41%) in FY2033 and nothing points at it. The model opens on the first version alphabetically ("Major high growth"), not the base case, and "Compared with" starts at None, so the bridge shows "No results for this view yet". Levers a CEO owns (how much to build, when, tilt, price rises) are spread across Settings, CSVs and versions. There is no anchor such as the current charge.
- **Top fixes:** headline strip; open on a base case against the last plan; a decisions view.

### Airport CFO: pricing, revenue and debt oversight

- **Works:** required revenue by building block with the requirement line; the roll-forward identity stated on screen; capex by cashflow against commissioning and priced against all; return confirmation.
- **Fails:** no funding view: debt appears only as leverage x cost of debt for the tax deduction, with no cash flow, borrowing, gearing, FFO to debt or interest cover. Revenue billed in dollars is not a guided step. Nominal or real is never stated. No sensitivities without building a version. Number formats: $000 axes topped with "1M"; the revenue chart prints totals (about 1.52m in FY2037) that appear not to match its line (about 790,000).
- **Top fixes:** revenue billed and the cash figures a funding model needs (debt itself is out of scope); nominal or real and consistent units on every money axis; WACC, CPI and traffic sensitivities.

### Airport CTO: use of data

- **Works:** nothing leaves the browser (CSP `connect-src 'none'`); encrypted saves; signed, column-cut share files; pure deterministic engine, spec lines with tests, golden results; Audit tab with run time and edit log.
- **Fails:** the allocated asset roll fails at about 3,700 asset lines ("Invalid string length"); a lost password loses the model; the licence server (plan step 9) will add network traffic against the "nothing leaves this computer" promise; no reconciliation of inputs to source systems; a public GitHub Pages host may not pass vendor checks.
- **Top fixes:** fix the large-register limit; input control totals; a short security note for IT teams.

### Airport CMO: fit for an airline, fit for the airport's name

- **Works:** restrained house style; questions as headings set a fair tone; signed share files mean airlines see a cut.
- **Fails:** no airport logo or colours; internal language leaks ("(calculation node average_price)", "end points", "pools", "Airfield till", a red "Remove dataset" button); visual slips (PSE4 label over the subtitle, overlapping bar labels, clipped "100.0%" and a stray "1" on the allocation chart); no button to make a share file yet.
- **Top fixes:** presentation mode; polish pass; share files from the File menu with a preview.

### Airport accountant: information and clarity

- **Works:** Export CSV and Show numbers on every chart; identities stated and tested; decimal arithmetic; tax per class or line, losses carried forward, dated tax values.
- **Fails:** no drill-through from a value to its rows; Audit lists node ids that mean nothing to an accountant; no reconciliation to the register or ledger; no single Excel workbook of results; terms (end point, pool, priced share, wash-up, WIP return) undefined.
- **Top fixes:** reconciliation page; drill-through; Excel export; glossary.

### Airport project manager: implications of project decisions

- **Works:** spend against commissioning, with the reason it matters; Big projects, Against traffic and Since last plan steps; the price bridge isolates capex; wash-up settings.
- **Fails:** no direct levers: moving a project means editing the capex table or uploading a file and building a version; no price effect per project; the Data tab opens on column marking; no comparison of inputs between versions.
- **Top fixes:** capex what-if panel; price effect per project, ranked.

### Airport analyst: building and sharing a pack

- **Works:** story steps are a pack running order; Add to Key charts; PowerPoint-size downloads; Explore and the filter bar; about 8 s to open a demo here and under 1 s to recalculate.
- **Fails:** no one-click pack export; no notes or takeaway titles; nothing between the full .aero and a share file without a button; the Overview bridge shows "Running the model once per step..." for several seconds with no progress; the passenger forecast legend shows the Freight market.
- **Top fixes:** pack export; notes on saved charts (already #41); share files from the File menu.

### Airline commercial manager: where the money goes, and asking questions

- **Works:** "What's in the price" by block; the airline share file is designed to show prices, building blocks, volumes, assets by class and opex by pool; the allocation chart shows the commercial share.
- **Fails:** no way to make an airline file yet; assumptions to challenge first (WACC build, asset value, opex growth, traffic source) aren't in one place; no benchmarks; no way to ask a question against a chart; allocation shares have no stated reasons.
- **Top fixes:** airline assumptions page; question log; reasons on allocation rules.

### Commerce Commission: accuracy and fairness

- **Works:** confirmation proves revenue earns the WACC and fails on a perturbed revenue; CC-01 to CC-09 compare treatments with the May 2026 ID pricing template; earlier treatments can be set separately.
- **Fails:** the checks are not on any guided step; disclosure schedules S18 to S20 are not built (#4); no independent check against an existing engine or a past disclosure yet (plan step 10); carry-forward, works under construction, assets held for future use and levy periods are follow-ups; judgement calls (allocation, tilt, WACC choice, opex forecast) have nowhere for the airport's reasons.
- **Top fixes:** checks step; schedules (#4); rationale fields.

### Person on the street: can an average person understand it?

- **Works:** a dollar price per passenger; How it works reads like a recipe; question headings.
- **Fails:** no link to what a traveller pays; no plain "why" sentences; jargon on most screens (building blocks, WACC, MCTOW, PSE4, tilt, wash-up); eight charts on Overview before any summary.
- **Top fixes:** glossary; one-line answers (#42); a public summary page (open decision below).

## Decisions

Made in this review, so issues stay one purpose each:

1. **Existing issues keep their scope.** Where a fix is already an open issue, no new issue is raised and the new ones say what they leave to it: one-line answers and the chain strip (#42), decision steps (#32), the Options decision summary (#33), "Try the alternative" runs (#34), prices with and without the capital plan (#39), Key charts order, notes and slide layouts (#41), charges per airline (#38), disclosure schedules (#4).
2. **The headline is split.** #42 owns the strip and one-line answers on every tab; the new Overview issue owns only which version opens, the default comparison and the period-start price change callout.
3. **What-if work is split by purpose.** Sensitivities (WACC, CPI, traffic) and the capex what-if panel are separate issues; both reuse mixed runs and follow #34's design for background runs.
4. **Pack export builds on #41.** #41 owns notes, sections and slide layouts; the new issue owns exporting the whole Key charts page as one file.
5. **Reconciling a real airport's past disclosure is not raised.** Real figures can't go into tests or data here (AGENTS.md rule 8); plan step 10 does it on Michael's PC.
6. **Not raised (smaller, or one stakeholder only):** a security note for IT teams, password recovery, comparing inputs between versions, folding column marking away once set, benchmarks against other airports.

7. **Phone view (added by Michael, 2026-12-11):** on a phone, easy to read beats full detail; the phone may show less than the full screen. The layout already built (chart first, folding panels, GRA-FLT-005) stays; the new issue is about what each chart shows.

8. **Debt is out of scope (Michael, 2026-12-11)**, but the CFO has to think about it. aeroprice gives the revenue billed and cash figures their own funding model needs, and says funding is assessed outside it (#62).
9. **Public summary page: possibly (Michael, 2026-12-11).** Raised as #66, to confirm before building.
10. **Reviewer read-only file: make it an option (Michael, 2026-12-11).** Raised as #67.

## Issues

Each new issue links back here and names its row. All are labelled `ai:inbox` for Michael to sort. Priority follows the review's cross-cutting order.

| Row | Issue | GitHub | Purpose (one each) | Leaves to | Helps |
| --- | --- | --- | --- | --- | --- |
| 1 | Overview opens on a base case | #47 | Which version opens, the default comparison, period-start price change callout | #42 strip and sentences | CEO, CFO, airline |
| 2 | Plain language and glossary | #48 | Remove internal names from what users read; define every term on hover | | Everyone |
| 3 | Chart polish | #49 | Label collisions, clipping, axis units, nominal or real, revenue chart totals, empty legend entries | | CMO, CFO, analyst |
| 4 | Checks step in the Prices story | #50 | Show CC-01 to CC-09 and return confirmation as a guided step | #4 schedules | ComCom, CFO, airline |
| 5 | Sensitivities on price per passenger | #51 | WACC, CPI and traffic up and down as a tornado | #34 runs design | CFO, CEO |
| 6 | Capex what-if panel | #52 | Shift, scale or remove projects as a temporary scenario | #34, #39 | PM, CEO |
| 7 | Price effect per capex project | #53 | Ranked price per passenger added by each project or group | #39 whole plan | PM, CEO, airline |
| 8 | Key charts as one pack file | #54 | Export the whole page as PowerPoint or PDF in order | #41 notes and layouts | Analyst, CMO |
| 9 | Share files from the File menu | #55 | Make airline and published files, with a preview | | Airline, CMO, analyst |
| 10 | Airline assumptions page | #56 | WACC build, asset base, opex growth and traffic in one place | #38 per-airline charges | Airline, ComCom |
| 11 | Question log on charts | #57 | Questions against charts, exported as a consultation log | | Airline, ComCom |
| 12 | Input control totals | #58 | Totals per dataset to tick off against source systems | | Accountant, CTO |
| 13 | Drill-through to rows | #59 | From a chart value to result rows, then input rows | | Accountant, analyst |
| 14 | Excel export of all results | #60 | One workbook, a sheet per result, with a contents sheet | | Accountant, CFO |
| 15 | Large asset registers | #61 | Fix "Invalid string length" at about 3,700 lines | | CTO, everyone |
| 16 | Revenue billed and cash figures (no debt) | #62 | Revenue billed by charge, cash figures for the airport's own funding model | #60 Excel export | CFO |
| 17 | Presentation mode | #63 | Airport logo and colours, no admin controls | #9 share files | CMO, airline |
| 18 | Reasons on judgement settings | #64 | A reason per allocation rule, tilt, WACC choice and opex forecast | #4 schedules | ComCom, airline |
| 19 | Phone view: easy to read over full detail | #65 | Simpler charts on phones: fewer series, bigger text, headline numbers first | Chart polish, Overview headline | CEO, airline, public |
| 20 | Public summary page (possibly) | #66 | One screen for the public from the published share file | #55 share files, #48 glossary | Public, CMO |
| 21 | Reviewer share file | #67 | Read-only file of the whole model's results, an option per audience | #55, #63 | Analyst, airline |
