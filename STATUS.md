# aeroprice status
_Last updated: 2026-12-12 by Claude_

Issue and PR numbers before 2026-12-11 refer to the archived `Aerob0y/aeroprice-sha256`; this repo's numbers restarted (see `docs/handover.md`).

## Goal
A browser-only airport aeronautical pricing app: load an airport's inputs, build the regulated revenue requirement, set prices per charge, and compare pricing options side by side. Dummy data only (Southlake Regional, plus the fictional Ridgeway Alpine and Port Calder International demonstration airports).

## Plan
- [x] 1. Skeleton: contracts, engine core, starter nodes, golden tests, docs and protocols
- [x] 2. Southlake Regional dummy data with hierarchies and versions; CSV reader, column marking; xlsx templates
- [x] 3. Working app for inputs: upload, marking, hierarchies, cell edits, input charts with drill-down, encrypted save/open, engine in a worker
- [x] 3b. Asset classes with a group layer; capex Plan > Group > Stream > Project; allocation tree; charge volumes (PR #3)
- [x] 4. Pricing periods and timing; asset roll-forward; building blocks; price path and revenue per charge (PR #12)
- [ ] 5. Tilt switches, IRR confirmation, scenario comparison: built, in review (#13, #14, #15, #25 still backlog)
- [ ] 6. ComCom view and IRR proof: confirmation node built (#14); disclosure schedules are backlog #21
- [ ] 7. UI tabs and chart builder: tab sections, chart options panel, Key charts views built, in review
- [ ] 8. Save file, encryption, share files: older files upgrade on open (#17); signed airline and published share files built (#7); key storage in the save file and UI buttons next
- [ ] 9. Licence server, free tier, trial week
- [ ] 10. First full run of the four protocols; independent check against the existing engines

## Done recently
- 2026-12-12: draft wash-up options for discussion (`docs/plans/washup-options.md`): passenger and volume wash-up `volume_washup` with a trigger (Full, %, or units), whole difference or only the excess, and direction (CALC-VWASH-001 to 004); capex amount wash-up beside timing (`washupCapexBasis`, `washupAmountTrigger`, CALC-WASH-006, 007); off unless set, Settings fields marked draft. Next: Michael to settle the framing questions in the paper, then one-way capex, a period-total trigger, sharing factors and a chart
- 2026-12-11: "Try the alternative" (#34): each decision step offers a button that re-prices the chosen version in the background with only that switch changed, nothing saved, and draws each run as one more line: another version's setting where one differs, else WIP return and revaluation flipped, WACC ±1 point, tilt ±2% or none, or the other asset profiles (CALC-SWITCH-001, GRA-DEC-004, UI-DEC-ALT-001). Next: the one-asset chart (C21) and a demo version per switch
- 2026-12-11: decision steps (#32, UI-STORY-009): badged "Decision" steps at the end of Capex (WIP return), Asset base (revaluation), Revenue (WACC) and Prices (how much prices rise; tilt), each drawing the chosen version beside one priced version per other setting of that switch, with the settings listed (GRA-DEC-001 to 003, UI-STORY-006). Next: runs with only the switch changed (mixed runs), the one-asset chart (C21), and a demo version per switch so every step has options
- 2026-12-11: prices with and without the capital plan (issue #39): an Options step "Without capex" charts the chosen version's price per passenger as it is and with its whole capex plan removed (C32's "without all" run), with both prices and what the plan adds at each pricing period start; two background mixed runs, never saved (GRA-NOPLAN-001, 002, UI-STORY-008). Next: pick from the ai:backlog issues
- 2026-12-11: price effect of each capex project (issue #53): a Capex "Price effect" step ranks, for a chosen year, the price per passenger each group or project adds (version less the version without it), with an Interaction bar so the bars add to the whole plan's effect, and a table at each pricing period start; background mixed runs with Stop, never saved (GRA-EFFECT-001, 002, UI-CAPEX-EFFECT-001). Next: the plan as a whole with and without (#39)
- 2026-12-11: capex what-if (issue #52): a last Capex step picks a group or project and moves it whole years, scales it or removes it; edits stack, run in the background as two mixed runs (the version and the what-if) and chart the price per passenger of each with the change at each period start; nothing is saved unless Save as version writes a child version (CALC-WHATIF-001, 002, GRA-WHATIF-001, 002, UI-CAPEX-WHATIF-001, 002, `addRows` edit STATE-004). Next: ranked price effect per project (#53) can reuse the `capex` mix edits
- 2026-12-11: sensitivities (issue #51): a last Options step draws a tornado of the average price per passenger in a chosen year with WACC and CPI moved 1 point and traffic 10% down and up, seven background mixed runs with Stop, never saved (GRA-SENS-001, GRA-SENS-002, UI-STORY-007); mixes can carry `shift` for WACC, CPI and traffic (CALC-VER-012). Next: let the user set the sizes; capex what-if (single projects) and decision switches (#34) stay separate
- 2026-12-11: revenue billed and cash figures for the airport's own funding model (#62): node `cash_figures` (CALC-CASH-001) gives per version and year revenue billed, other revenue, priced opex, capex in its spend year, tax allowance and cash before financing; two new Revenue story steps, "Revenue billed" by charge and "Cash figures" with an all-versions CSV export (GRA-CASH-001, UI-STORY-006). Debt, gearing and funding stay out of scope; the step says they are assessed outside aeroprice
- 2026-12-11: Checks step at the end of the Prices story (#50, UI-CHECKS-001): per period, the return confirmation and ComCom checks CC-01 to CC-09 with a traffic light, a plain reason on every row not aligned, and a link to the setting or dataset that decides it; the How it works Checks box opens it. Not here: disclosure schedules (#4), the airport's own reasons on judgement settings
- 2026-12-11: chart polish (#49): view units with words ("$000 · priced end points") now scale to $m (no "1M" or 800,000 on $000 axes); every money subtitle says nominal or real (GRA-023); stack totals add only the bars drawn, sit on the positive stack and are hidden on overlap, so the revenue chart totals match its requirement line (GRA-012); no totals or clipped 100.0% on the allocation chart; period names clear of the subtitle (GRA-PRICE-002); legends leave out empty series such as Freight (GRA-024)
- 2026-12-11: plain language and glossary (#48): no node ids or "calculation node" in view notes, story text or the Audit tab (results named in words, `src/app/names.ts`); a glossary of 18 terms (`src/app/glossary.ts`) shown on hover or keyboard focus in story and Overview questions, view notes and the How it works introduction, and listed in full on How it works (UI-PLAIN-001, UI-GLOSS-001 to 003). Not yet glossed: Settings labels, chart titles drawn inside the chart, and Explore column names; "Airfield till" stays as Port Calder data, now defined by the glossary
- 2026-12-11: models open on their base case against the previous plan (#47): a `Role` column in the versions dataset marks "Base case" and "Previous plan"; both demos gain a `Last plan` version (faster passengers, development capex 15% lower) so the price bridge shows on first open; Overview's average price chart has a callout at each period start (average change and the charge that moves most) from a new `period_steps` node (UI-BASE-001, UI-BASE-002, CALC-STEP-001). Next from the stakeholder review: #48 plain language and glossary
- 2026-12-11: ComCom alignment checks (`comcom_checks`, CALC-CC-001 to 008): per version and period, timing against the 148/182-day default, IRR at ComCom dates against the WACC, RAB roll-forward, revaluation by CPI, depreciation profile, one WACC, first-year depreciation. Earlier treatments (CALC-SPLIT-001 to 003): `cashFlowTimingEarlier` etc. ("mid-year to FY2032") so a model shows what was done before and now. Next: a ComCom step in the guided Prices story once PR 31 is in; carry-forward adjustments, WUC and assets held for future use
- 2026-12-11: How it works tab (after Overview): how prices are set as a clickable flowchart, what the airport plans, volumes and asset base, allocation, building blocks, revenue requirement, prices, what it means; hover lights up a box's chain and explains it, a click opens its story step or dataset; a list on phones. The chain is data (`src/app/flow.ts`), each box naming its engine nodes and column and checked against the engine's dependencies, so a later Excel layout can reuse it; the UI overview's Mermaid diagram is generated from it (UI-FLOW-001 to 004). Possible next: live numbers in the boxes for the chosen version and year
- 2026-12-11: guided chart stories: tab bar follows the logic chain (Overview, 1 Traffic to 8 Options, Key charts); each tab opens on numbered question steps with Back/Next running across tabs and a Guided / Explore switch over its datasets; one version bar; Overview (7 charts, price first) replaces the old Key charts page; Saved charts renamed Key charts, with Add to Key charts on free-chart steps (UI-001, UI-STORY-001 to 005). Next from the plan: decision steps (tilt, price rises, smoothing and others), the new charts (passengers per movement, asset base waterfall, aeronautical share, cost by charge, cost per airline), saving ready-made views to Key charts, then Key charts ordering and notes
- 2026-12-11: the landing page offers the last saved model first; the demo drop-down shows only before any model has been opened (UI-LAST-001)
- 2026-12-11: no zoom slider under charts (wheel or drag still zooms) and one two-handled year slider instead of two (GRA-022); "Clean" left the image form, as images never had a slider
- 2026-12-11: large models no longer stop with "Horizon checks: Maximum call stack size exceeded": horizon checks, opex forecast, inputs and prices no longer spread whole tables into one call (CALC-HOR-002)
- 2026-12-11: faster loading: engine about 2x faster with byte-identical results (datasets copied and hashed once, streaming SHA-256, quicker table checks, less re-parsing in allocation and building blocks); demos open with results calculated at build time (UI-005, ENG-022 to ENG-024), about 2 s instead of 9 to 10 s. Save files do not carry results (Michael: keep files small). Open idea: sum assets by end point before allocating, which would shrink `allocated:asset_roll` (changes that tab, needs Michael)
- 2026-12-11: chart filter bar: one row of pills instead of chip walls, each opening chips, a tick list, a year range or a searchable asset/project tree; chart settings read as one sentence with one "compared with" choice; Options and Download menus by the chart; phone layout with the chart first and folding panels (GRA-FLT-001 to 005)
- 2026-12-11: dated tax value: an existing asset's `Tax value date` starts its tax value in that year, for a tax register taken later than the book register (CALC-AST-019)
- 2026-12-11: tax per asset line: `assets` and `capex` rows can set their own `Tax method` and `Tax rate`, blank ones taken from the class (CALC-AST-018)
- 2026-12-11: part volumes for replicating past figures: setting `fractionalVolumesTo` (blank, `All years` or a year such as FY2026) allows part passengers, movements or MCTOW up to that year, whole numbers otherwise (CALC-CHG-002); nodes can read optional settings (ENG-021). Open question: allow part volumes in forecasts?
- 2026-12-11: entered revaluation rates: parameter `Revaluation rate: <asset class>` (or `Revaluation rate`) by version and year replaces CPI for revalued classes, CPI where none is entered (CALC-AST-017)
- 2026-12-11: pack charts: PowerPoint chart-box export sizes that paste at size (GRA-021), capex by group as cashflow or commissioning with a priced-only switch (C27), opex and capex waterfalls between two versions by category (C28), prices in one year across versions (C29)
- 2026-12-11: the data upload and Open saved model remember the last file (name, and a handle in Chrome/Edge to load it again; never its contents) (UI-RECENT-001)
- 2026-12-11: house style (`docs/style.md`) from Michael's brand guide: Inter fonts bundled, navy/teal/ochre chart colours, soft horizontal gridlines, restyled page (GRA-020)
- 2026-12-11: scenario comparison view on Key charts: a version beside its base (prices, revenue, differences) and a waterfall of what moved the revenue requirement; `comparison` now includes Other revenue (issue #3)
- 2026-12-11: landing page with "Load a demonstration model" drop-down; new, open, save, demos and templates moved into a File menu (UI-003, UI-004)
- 2026-12-11: two fictional demonstration airports on the Start page: Ridgeway Alpine (tourist airport) and Port Calder International (large hub, separate airfield and terminal charges), each with 400+ assets, 100+ capex projects, two capital plans and three passenger forecasts (`data/ridgeway`, `data/portcalder`, made by `npm run demos`)
- 2026-12-11: tax depreciation per asset class (straight line, diminishing value or none) and tax losses carried forward per end point (issue #6)
- 2026-12-11: return on work in progress, switchable per version (`WIP return`, CALC-AST-015, issue #5)
- 2026-12-11: chart and CSV grouping now follows measure aggregation rules (issue #11)
- 2026-12-11: signed audience share files, airline and published views (issue #7)
- 2026-12-11: saved pricing scenario contract and mixed-run source metadata (issue #10)
- 2026-12-11: confirmation now separates revenue recovery and return at selected timing (issue #9)
- 2026-12-11: repo recreated with SHA-1 ids for Codex; CI checkout fixed (PR #1); Codex handover in `docs/handover.md`
- 2026-12-11: price bridge and capex against passengers (#46), capex moved between versions (#50), on `ai/all-lanes`
- 2026-12-11: everything below combined into one branch, `ai/all-lanes`, with clashing spec ids renumbered; 234 tests pass
- 2026-12-10: pricing chain: confirmation (#14), version comparison (#15), price split (#43), locked past years (#30), agreed price path (#33), residual RAB levelisation (#34), capex timing wash-up (#31) (PR #60)
- 2026-12-10: charges, timing and other revenue: days-before-year-end timing (#28), other revenue (#29), development levies (#35), category weights and published charges (#37), opex forecast and horizon warnings (#39) (PR #64)
- 2026-12-10: assets: first-year depreciation convention (#38), revaluation by pool (#36), asset charge profiles (#32, partly) (PR #63)
- 2026-12-10: chart house rules (#40), units (#11), totals (#8), cumulative (#5), FY grouping (#6), Download image (#7), rates not stacked (#9), tab sections (#10) (PR #61)
- 2026-12-10: Key charts views (#42, #44, #48, #49, #51, #52), change from baseline (#47), chart options panel (#41) (PR #62)
- 2026-12-10: mixed-state runs (#45) (PR #59)
- 2026-12-10: golden tests over the full chain (#18, PR #53), Windows CI and Node 24 Pages actions (#19, PR #54), tilt per version (#13, PR #55), older .aero files (#17, PR #56), versions never summed (#4, PR #57), engine cancel and per-node results (#16, PR #58)

## Left to do
- Next for real airports: to reproduce an earlier engine's prices exactly: how prices are set from the same building blocks (an earlier engine may price on free cash flow with past revenue locked), optionally no revaluation of additions in their first year. Large asset registers run: a generated 10,000-line register (about 1.4 million allocated asset roll rows) hashes in bounded pieces (ENG-025); a full model run at that size takes about a minute.
- Next: pick from the ai:backlog issues.
- Then: backlog #4 (ComCom disclosure schedules: needs the Commission's public pricing template saved where Claude can read it; comcom.govt.nz blocks the cloud)
- Then: step 9 (licence server) and step 10 (protocol run and independent check)

## Blockers and decisions for Michael
- #5: WIP return is capitalised at commissioning (holding cost at the WACC from mid spend year to the end of the commissioning year), off by default; the alternative, WIP in the RAB earning a return as built, is not built.
- Each lane PR has a "For Michael" section listing the choices made; the main ones:
- Tilt is a parameter per version (`Tilt`, `Tilt: <charge>`) rather than a column in `charges.csv` (#13).
- Older .aero files get new settings at their defaults; the banner only reports them (#17).
- #28: "182/182 days matches mid-year" can't hold exactly, because mid-year and end-year currently give identical prices. Should mid-year move to the cash-flow form? That would change Southlake results.
- "CPI x the asset's own volume growth" built (CALC-AST-014, issue #2): growth of the volume paying for the pool's largest charge per end point, 0 in a year without volume.
- #31: the wash-up pairs each version with its comparison base (Southlake shows Washup against Board).

## Screenshots
Results for Southlake Regional are in `tests/golden/southlake.json` (hashes per node and a readable price sample).
