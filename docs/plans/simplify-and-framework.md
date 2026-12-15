# Simplify the app, then support multi-year pricing frameworks

_2026-12-15, Claude for Michael. Status: agreed order, step 1 issues raised. Diagrams of the same plan are in the
private Claude Doc "aeroprice: pricing framework features plan"; this file is the working copy for issues and agents._

## Goal

Make aeroprice easy to use for any airport, then add what an airport needs to publish one predictable price for
several years while sharing out what turns out different from forecast. Same engine, fewer screens, one place for
each job.

## Why now

1. **The app has sprawled.** About 40 features landed in four days. A new user meets about 25 screens and 63 chart
   steps. The Index menu holds 9 tabs, most of them diagnostics. Settings mixes the basics with switches that only
   exist to match old models, including 7 wash-up boxes (5 marked draft). Pricing periods are typed as one string.
2. **Jobs are done in several places.** Three wash-up mechanisms (none of them changes later prices), four places to
   do a capex what-if, three ways to define an option, three or four ways each to set revaluation and asset lives.
3. **Some features are half-built.** A pricing's own periods don't reach the main results (#170). What-if questions
   can't be saved. The projects file can't differ by option. Templates cover only six files. Five chart modules are
   unused.
4. **Silent defaults.** A blank cost of debt becomes 0% without a warning. Traffic and opex stop at their last
   forecast year unless a setting is on.
5. **Airports moving to a multi-year framework** (a regional airport's proposal prompted this plan) want: a formula
   price path with a cap on any year's rise; forecast capex in the base price with a yearly true-up for timing and
   cost; traffic risk carried by the airport inside a band and shared beyond it; rises deferred in a weak year and
   recovered later with interest; the cost of route incentives; cheaper early years for assets built ahead of demand;
   and guardrails (full cost recovery, value-neutral mechanisms). Most pieces exist in aeroprice already; the gap is
   that carried balances don't feed later prices and there is no single, obvious way to choose how prices move.

## Design tests

Every new or changed feature must be:

- **Generic:** most NZ and Australian airports would use it, not just one client's design.
- **Easy:** set up in a few typed rows or pickers, with sensible defaults.
- **Obvious:** a board member or airline reader understands the result in one sentence and one chart.
- **Fewer concepts:** it replaces or folds into an existing feature rather than adding a new tab.

## Decisions (Michael, 2026-12-15)

- Wash-ups are carried forward into next year's prices, not just shown as a balance.
- Past pricing must show the set prices, reproduce them from the same inputs, and show what would have happened if
  things had been different (a copy with changes; the original left as it was).
- A set pricing stays a **recipe**: it points at its input versions and is not frozen. The reproduce check relies on
  those versions being unchanged and says which were edited if it fails.
- The ComCom check is part of the core. The RBNZ rate picker is optional.
- Funding and covenant tests stay out for now.

## What changes, in plain words

### Screens: about 25 become six

| Screen | What it shows | Takes over from |
| --- | --- | --- |
| Overview | Headline prices per pricing period, and a list of everything the model assumed or found missing | Home, Overview, the warnings list |
| Inputs | The airport's data, one page per input, each with totals to tick off against the source | Inputs drop-down, Data > Input data, most Index tabs (as "Diagnostics" folds) |
| Options | One table of plain switches: rows are options; columns are pricing periods, traffic, capital plan, WACC, price path, lives of new assets | Version tree, pricings file editing, saved settings, the Settings page's basics |
| Results | Prices per charge and per passenger, revenue needed, the ComCom check, any window of years; each option beside the base | Outputs drop-down (Revenue, Prices), Other airports |
| What-if | Quick questions answered in seconds; a useful one can be kept as an option | What-if, capex price effect, projects "test a project", the What-if fold |
| Pack | Key charts in your order, PowerPoint or PDF, Excel of all results, share files | Key charts, Data menu exports and share |

Switches that only exist to match an older model (earlier treatments, asset growth basis, tax basis, timing
conventions) move to an **Advanced** fold. NZ-only items (disclosure schedules, ComCom WACC preset, RBNZ picker) sit in
an **NZ regulation** group that stays on for NZ airports; the ComCom check itself stays in Results.

### What the model does

The chain stays: inputs, allocate costs and assets to each charge, revenue needed (return + depreciation + opex + tax
− other revenue), spread over each pricing period, prices per charge and per passenger, ComCom check. Two things
change:

1. Each option sets its own switches (periods, traffic, capital plan, WACC, price path, new-asset lives), so every
   option is the same chain with a few switches changed and sits beside the base on every chart.
2. **A new loop:** wash-ups and last period's under- or over-recovery become one carried amount, with interest, that
   is added to (or taken off) next year's revenue needed.

### Three ideas cover the framework

1. **One place for money carried between years.** When actual numbers differ from what prices assumed (passengers,
   capex timing or cost), the difference is owed one way or the other. It is carried with interest and goes into next
   year's prices. The framework's mechanisms are settings of this one feature, not new features: yearly capex
   true-up, traffic shared beyond a band, deferring a rise in a weak year, the cost of incentives.
2. **One control for how prices move each year.** For example "CPI + 1%, never more than 5% a year". Anything the cap
   holds back goes into the carried amount. Today price paths, tilts and the levelised asset base each do a similar
   job in a different way; they become choices of this one control (the older ones under Advanced).
3. **Past pricings you can trust and question.** Reproduce, then copy and change.

### Duplicates removed

| Job | Today | After |
| --- | --- | --- |
| Wash-ups | Settings boxes (capex timing/amount), draft `volume_washup` settings, `washups` file | The `washups` file route only; Settings boxes become rows of it |
| Capex what-if | Capex tab, capex price effect, Projects "test a project", What-if fold | What-if |
| Define an option | Version tree, `pricings` file, saved settings | Options screen (still stored in the same files) |

### Not to build

An incentive scheme engine (eligibility, clawback, take-up), funding or covenant tests, a GDP-specific module, a
separate reopener feature, service-quality measurement, ticket-collection cash timing, one page per mechanism.

## Risks to settle before step 4 (from the independent review)

- **Three discounting conventions.** Prices use each period's first-year WACC; price paths use each year's WACC
  mid-year; the levelised asset base uses year end. A combined value check would show false gaps. Pick one for
  carried amounts and state it.
- **Mixed tax basis.** Some balances are pre-tax, some after-tax. Carried amounts must say which (see also #173).
- **Caps break value neutrality.** The result must read "neutral if the closing balance of $x is recovered".
- **Double counting.** One capex overrun or traffic miss must not hit two carried amounts. Fixed order and a
  reconciliation line.
- **Attribution doesn't add up.** One-at-a-time amounts don't sum to "together"; keep the leftover row.

## Order of work

Each step is usable on its own. Issues are raised per step when the step before it is under way, so they reflect the
app as it then is. Step 1 issues are raised now.

### Step 1. Tidy up (no new features)

Done when: the top bar reads Overview, Inputs, Options, Results, What-if, Pack; a 5-year option draws its own
periods on every chart; every golden result is unchanged.

- [x] Each option's own pricing periods apply in the main results (#170)
- [x] Six screens on the top bar; Index tabs become Diagnostics folds under Inputs or Results (#174)
- [x] Settings split into basics and Advanced; NZ regulation group (#175)
- [x] One wash-up route: Settings and draft volume wash-ups become rows of the `washups` file (#176)
- [x] One place for capex what-ifs: fold capex price effect and "test a project" into What-if (#177)
- [x] Remove unused chart modules and dead code (#178)

### Step 2. A sensible first run

Done when: a new airport's basic files give prices to the last model year with no setting touched, and Overview lists
what was assumed or missing.

- [x] Traffic, opex and other revenue extend to the last model year by default (#202) (opex by inflation × passengers where
      there is no forecast)
- [x] Warn on a blank cost of debt (and other silent zero defaults) (#203)
- [x] Templates for every input file, with an example row each (#204)
- [x] Overview "assumed or missing" list (#205)

### Step 3. Options side by side

Done when: a 3-year and a 5-year option sit side by side on every chart, built without editing a file.

- [ ] Options screen: a table of switches per option, stored in the existing files
- [ ] Set pricing periods by clicking years
- [ ] Price path as a drop-down per option
- [ ] Projects (lives of new assets, timing) can differ by option
- [ ] Keep a What-if question as an option (saved in the save file)
- [ ] Report for any window of years: assets commissioned and prices (the "client email" answer)

### Step 4. Past pricing and wash-ups

Done when: last period's wash-up is one input, carried into next year's prices, and a past pricing reproduces or
names the edited inputs.

- [ ] Settle the conventions above (discounting, tax basis, order) in the calculation spec
- [ ] Reproduce check for a set pricing: compare with the recorded set prices, list input versions edited since
- [ ] Copy and change a past pricing; show it beside the original
- [ ] Carried amount: wash-ups and under/over-recovery, with interest, into next year's revenue needed, with a
      reconciliation line
- [ ] Opening position input: last period's carried amount and tax losses

### Step 5. The framework, then release

Done when: an option can say "CPI + X, capped", share traffic beyond a band, defer a rise, and carry incentive cost,
on one page that shows the mechanisms net to zero in value (or the closing balance left).

- [ ] Price movement control (index + X, yearly cap); held-back amounts into the carried amount
- [ ] Band settings: a different share for upside and downside
- [ ] Deferral: hold back part of a rise when a chosen flag or index says so; recover with interest
- [ ] Incentive cost rows (cost by year only)
- [ ] Tilt limited to chosen projects (growth assets)
- [ ] One page: every mechanism's carried amount and the value check
- [ ] Finish the ComCom schedules; RBNZ picker as an optional add-on
- [ ] Independent check against the older engines; then licensing

## Also open, outside this plan

- #171 and PR #172: asset tilts for any remaining life (in review).
- #173: tax the revenue collected rather than the requirement (an Advanced switch; needs a pricing decision; feeds the
  tax-basis risk above).
