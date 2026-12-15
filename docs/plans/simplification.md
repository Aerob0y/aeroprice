# Simplification plan: same engine, fewer screens

_Agreed with Michael on 2026-12-15. Issues: see [the issue list](#issues) at the end._

## Goal

aeroprice has to work for any airport and be easy to use and obvious. About 40 features went in over a few days, one per
request, each with its own file, tab or setting. A new user now meets about 25 screens, and several jobs can be done in
more than one place. This plan keeps the calculation engine as it is and simplifies what people see and do, in an order
that unblocks the most common question first: what would a 5-year price look like?

## Principles

- **Generic.** Nothing in the main flow assumes one airport or one country, except the ComCom check, which stays core.
- **Easy and obvious.** One place for each job. Plain switches instead of typed text. Technical switches that exist only
  to match an older Excel model go under "Advanced".
- **The product's promises hold.** The same file gives the same numbers; client data never leaves the browser; options
  sit side by side on every chart.
- **No new features until step 1 is done**, other than the fixes listed in it.

## Decisions (Michael, 2026-12-15)

1. Wash-ups are carried forward into next year's prices. One wash-up mechanism; the others go.
2. Past pricing must show the prices that were set, show the model reproduces them from the same inputs, and show what
   would have happened if things had been different.
3. A set pricing stays a recipe: it points at the input versions it used and is not frozen. The reproduce check says
   when one of those versions has been edited since.
4. The ComCom check is part of the core. The RBNZ B2 rate picker is optional.
5. Funding and covenant logic stays out for now (as decided on 2026-12-11: aeroprice gives revenue billed and cash
   figures for the airport's own funding model).
6. Sensitivities belong in What-if; if What-if can't answer one, What-if is fixed. An airline view comes back where it
   helps.

## What the model does (unchanged)

Inputs (traffic, opex, assets and capex, charges and allocation, WACC and rates) → allocate costs and assets to each
charge → revenue needed each year (return + depreciation + opex + tax − other revenue) → spread over each pricing period
→ prices per charge and per passenger → ComCom check.

An **option** is the same chain with a few switches changed: traffic (a version, or ± %), capital plan, WACC, lives of
new assets, pricing period length, price path. **New:** wash-ups and last period's under- or over-recovery feed back into
next year's revenue needed.

## Screens: today and after

Top bar after the change: **Overview · Inputs · Options · Results · What-if · Pack**.

| Today | After |
| --- | --- |
| Home, Overview | Overview (opening page, headline figures, and what the model assumed or found missing) |
| Data menu, Inputs ▾ (Traffic, Opex, Capex, Projects, Asset base, Opex allocation, Capex allocation) | Inputs |
| Index ▾ WACC | Inputs › WACC (the build-up stays; the RBNZ B2 loader becomes an optional add-on inside it) |
| Index ▾ Pricing periods | Options (click-to-set periods per option); a read-only view stays in Results |
| Index ▾ Escalators, Revaluation, Depreciation, Disposals, Useful lives, Remaining lives | Results › Diagnostics (folded) |
| Index ▾ Wash-ups | Results › Wash-ups, then into next year's prices (step 4) |
| Outputs ▾ Revenue, Prices | Results |
| Settings page | Basics (years, year end, timing) stay; old-model-matching switches go under Advanced; the seven wash-up boxes go |
| What-if | What-if (all sensitivities and capex questions) |
| Key charts, share files, Excel export | Pack |
| Other airports | Results › Compare with other airports (folded) |
| How it works | Help link, not a tab |

**Advanced** (folded, with a one-line reason each): cash-flow timing in days and the "earlier, if different" settings,
asset-growth basis, fractional volumes, tax per asset row, first-year depreciation, revaluation escalator, the Isolate
section, and #173 when built.

## Duplicates and what happens to each

None of these gives a wrong answer today. They are more to learn and more places that can disagree.

| Job | Places today | After |
| --- | --- | --- |
| Wash-ups | Settings-driven `washup` node; draft `volume_washup` node (seven Settings boxes, five marked draft); the `washups` file and `washups` node (#158) | Keep the `washups` file. Remove the other two. Carry its balance into next year's prices (step 4). |
| Capex "what if" | Capex tab what-if (`capexWhatIf` view), Capex price effect (`capexEffect` view), Projects "Test a project" (`ProjectTest`), the What-if tab | What-if. The Projects tab links to it with the project picked. |
| Define an option | Version tree (`versions` file), pricings file (`pricings`), saved per-version settings (`state.scenarios`) | The Options screen writes all three; users see only the screen. |
| Revaluation | `Revaluation rate: <class>` parameters, the `revaluations` file, the `revaluationEscalator` setting, the projects file | The `revaluations` file is the one place shown; the others stay readable for old files, under Advanced. |
| Asset lives | Asset class, capex row, projects file (which makes "<class> (n years)" copies) | The projects file, with a Version column so lives differ by option (step 3). |

Unused code to remove: `src/graphing/decisions.ts`, `decisionSummary.ts`, `sensitivity.ts`, `withoutPlan.ts` and
`scenarios.ts` are imported by no app file (they belonged to the removed Options and Pricing tabs).

## Steps

Each step lists its issues. Each issue is one job of about 1 to 2 hours, follows `AI-WORKFLOW.md`, and adds or changes
the spec line and its test in the same change (AGENTS.md rule 2).

### Step 1: tidy up (days)

No new features. Done when the top bar reads Overview, Inputs, Options, Results, What-if, Pack; nothing is labelled
"draft" or "Index"; and a 5-year option draws its own periods.

- **1a. Each option's own pricing periods in every view** (#170). The main run prices every version on the global
  periods; only background mixed runs use a version's own. This blocks the 5-year conversation, so it comes first.
- **1b. Regroup the top bar into six screens** as in the table above. Moves only: no result changes.
- **1c. Settings: basics and Advanced.** Basics stay; the switches listed under Advanced fold away with a one-line
  reason each.
- **1d. One wash-up mechanism.** Remove the Settings-driven `washup` and the draft `volume_washup` (nodes, settings,
  spec lines, tests); keep the `washups` file and node. Older files that set the removed settings open with a notice.
- **1e. Capex what-ifs in one place.** Capex tab what-if and Capex price effect move into What-if; Projects "Test a
  project" opens What-if with the project picked.
- **1f. Remove unused graphing modules** listed above, with their spec lines and tests.

### Step 2: a sensible first run

Done when a new airport's basic files give prices to the last model year with no setting touched, and Overview lists
everything the model assumed.

- **2a. Inputs reach the last model year by default.** Opex grows by passengers × inflation where there is no forecast
  (already the code default); traffic and other revenue are extended the same obvious way. Each extension is listed,
  not silent.
- **2b. Warn on blanks that change results.** For example a blank cost of debt is used as 0% (in tax and in WACC
  charts); a blank CPI; a missing tax rate.
- **2c. "What the model assumed" list on Overview.** Every default, extension and blank from 2a and 2b, each linking to
  where to change it.
- **2d. Templates for every optional file**: pricings, projects, washups, disposals, revaluations, escalators,
  wacc_scenarios (today only the original six have templates).

### Step 3: options side by side

Done when a 3-year and a 5-year option sit side by side on every chart, built without editing a file.

- **3a. Options screen.** One table: a row per option, columns for the plain switches (period length, traffic,
  capital plan, WACC, price path, lives of new assets), status (base case, option, set) and what it is compared with.
  It reads and writes the versions, pricings and saved settings underneath.
- **3b. Click-to-set pricing periods** per option, replacing the typed `PSE4: FY2028-FY2032; …` string.
- **3c. Price path as a drop-down**: none, level revenue, level price, level real price (today tilts are typed
  parameter names with no screen control).
- **3d. Lives of new assets per option**: a Version column on the projects file, set from the Options screen.
- **3e. What-if answers the core questions**: passengers ± %, another traffic version, move a period boundary, WACC,
  capex. Check what #157/#161 already cover and fill the gaps.
- **3f. Keep a what-if as an option**: one click turns the current what-if into a saved option on the Options screen.

### Step 4: past pricing and wash-ups

Done when last period's wash-up is one input and a client's "what changes next period" email is answered from one page.

- **4a. Reproduce check for a set pricing**: the model's prices against the prices that were set, per charge and
  year, with a note when an input version the pricing points at has been edited since.
- **4b. What if, from a set pricing**: the What-if tab starts from a set pricing to show what would have happened had
  something been different.
- **4c. Wash-ups carried into next year's prices**: the `washups` balance becomes revenue to recover or return in the
  next period's prices. Settle the framing in `docs/plans/washup-options.md` (questions 1 to 3 and 6) in the issue.
- **4d. Opening position**: last period's under- or over-recovery, and tax losses brought in, as one input per
  option. It replaces entering it by hand as other revenue, which double-counts tax losses from locked past years.
- **4e. Report for any span of years**: assets commissioned (aero share, by project and class) and prices per charge
  for chosen years, not only the model's own pricing periods.

### Step 5: later

- The RBNZ B2 rate picker as an optional add-on (it stays where it is until then).
- Licensing (STATUS plan step 9) and the independent check against the old engines (step 10).
- #173 (tax the revenue collected) under Advanced.

## Existing issues and pull requests

| Item | What happens |
| --- | --- |
| #170 per-version pricing periods | Step 1a, first. |
| #171 asset tilt with odd remaining lives, PR #172 | A correctness fix; finish and review as it is. |
| #173 tax the revenue collected | Step 5, under Advanced. |
| `docs/plans/washup-options.md` | Its questions are settled in 4c. |
| `docs/plans/stakeholder-review.md` | Its decisions stand; debt stays out (decision 5). |

## Out of scope

Funding and covenant logic; new regulator packs other than ComCom; anything that needs real client data in the repo
(AGENTS.md rule 8).

## Issues

Filled in when the issues are raised.
