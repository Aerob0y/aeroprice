# Wash-up options: a draft for discussion

_2026-12-12, Claude for Michael. Status: draft. The settings below are built so the options can be tried on
Southlake; none is switched on in any demo model, so existing numbers do not change._

**Update 2026-12-14.** The options below can now be set side by side in an optional `washups` input file, one row
per wash-up (CALC-WASHUPS-001 to 006, columns in `src/calc/washups.ts`), and charted on Index > Wash-ups. Questions 1
(each year or period total), 2 (share, cap, de minimis), 3 (both ways, refunds only, recoveries only, for capex too),
5 (by project, whole plan or an envelope by a capex column) and 6 (paid at the start of the next period, over it, or
each year; at the WACC or a set rate) are all columns; question 4 (opex following volumes, a revenue cap) is not built.
Ridgeway Alpine carries four examples. The settings below still run when there is no file.

## What a wash-up is

A wash-up is a correction, usually paid or recovered in the next pricing period, for something that turned out
differently from what the prices assumed. It moves risk from the airport to its airlines (or back). Airports differ
on which inputs are washed up, what sets one off, how much is washed up and in which direction. The public research
in `docs/reference/airport-pricing/` has examples: AKL has a two-way demand wash-up with a threshold and a one-way
capex wash-up; WLG carries several balances into PSE5, including a passenger wash-up; another NZ policy washes up
revenue deviations beyond 7.5% / 15% and capex under- or overspend, with a final wash-up only if over $10m; BNE's
runway agreement and CHC have no volume wash-up at all.

## What is built (draft)

| Input | Settings | What it does |
| --- | --- | --- |
| Capex timing (already built) | `washupThreshold`, `washupMinimumMove`, `washupExcludedGroups` | A project commissioned a year or more off its priced date is washed up, both ways |
| Capex amount (new) | `washupCapexBasis` (Timing, Amount, Timing and amount), `washupAmountTrigger` (10%, a $000 figure, or Full) | A project whose total cost moved by more than the trigger is washed up at its outturn cost, keeping the priced spending profile |
| Passengers and other volumes (new, node `volume_washup`) | `volumeWashupTrigger` (blank = off, Full, 5%, or 50000 units), `volumeWashupShare` (Whole difference, Beyond trigger), `volumeWashupDirection` (Both, Higher only, Lower only) | Each year and charge, where the version's volume differs from the priced version's by more than the trigger, the price is re-solved on the washed-up volume and the extra (or missing) revenue is carried to the next period |

In every case the version being looked at stands for "what actually happened" and its comparison base (its parent,
or nearest priced ancestor) for "what was priced". Amounts are carried from mid-year to the start of the next
period at the WACC, positive = refund to airlines.

**Southlake, to give a feel (PSE4, carried to FY2033, $000).** High pax against Base: full wash-up 5,409 refund;
a 5% trigger washing up the whole difference 3,760; a 5% trigger washing up only the excess 1,362. Board against
Base, capex amount with a 10% trigger: 306 recovered (stage 2 cost up 11.5%, commissioned late in the period).

## Questions to settle

These are the permutations that change the answer most. My suggested starting point is in bold.

**1. What does the trigger test?**
- Each year and charge on its own (built), or **the period total**, or each year of the total across charges, or
  revenue rather than volume (the 7.5% / 15% revenue deviation above).
- Passengers only, or each charge's own basis (movements, MCTOW) as built.

**2. Once triggered, how much is washed up?**
- The whole difference (built), only the part beyond the band (built), or a **sharing factor** (for example 50% of
  the difference, or 50% inside a band and 100% beyond it).
- A cap or a collar on the total, and a de minimis: "only if the total is over $10m".

**3. Which direction?**
- Two-way (built default), refunds only, or recoveries only. For volumes both directions are built; for capex
  amount and timing a **one-way capex wash-up** (refund undelivered or late capex, never recover an overspend) is
  common and is the next thing worth adding.

**4. What counts as "the price that would have been"?**
- Built: re-solve only the price on the actual volumes, everything else as priced. Alternatives: let volume-driven
  opex follow (opex per passenger), or wash up revenue directly (actual revenue against the revenue requirement,
  a revenue cap).
- The yearly difference is shown as revenue collected beyond what was priced; its present value equals the price
  re-solve's. The other framing spreads the same value over every year of the period.

**5. Capex amount: what is the comparison?**
- Built: each project's total against its priced total, keeping the priced profile. Alternatives: by capex group or
  plan (an envelope, so swaps between projects do not count), or the actual spend profile year by year.
- New projects not in the priced plan are not washed up; dropped projects are (scaled to nothing). Should a
  dropped project need its own threshold?

**6. When and how is it paid?**
- Built: a single amount at the start of the next period. Alternatives: spread over the next period as a price
  adjustment, at a different rate than the WACC (for example the risk-free rate), or within the period (annual
  true-ups).

**7. How does it show?**
- No chart yet for the volume or capex amount wash-up. A natural step: a "Wash-ups" step in the Options story with
  one bar per input (passengers, capex timing, capex amount) and the total, and the price effect in the next
  period.

## Suggested next steps

1. Agree the framing for questions 1 to 3 (these decide the settings).
2. Add one-way capex, a period-total trigger and a sharing factor.
3. Add the Options story step and chart; then the wash-up as a carried balance into the next period's prices.

## Update 2026-12-15: one wash-up route (#176)

The `washups` file is now the only way to set a wash-up. The Settings boxes and the draft volume wash-up settings are
gone, with the `washup` and `volume_washup` results. A model saved with those settings opens with a washups file whose
rows do the same (CALC-WASHUPS-007): a capex row with the same threshold, minimum move, left-out groups, basis and
amount trigger, and a Volumes row when the volume trigger was set. Each project's amount is unchanged; the old
"Together" line (every project moved at once) is now the sum of each project's own wash-up. Southlake Regional and Port
Calder carry a one-row washups file for the capex timing wash-up they had in Settings. Carrying wash-ups into the next
year's prices is step 4 of docs/plans/simplify-and-framework.md.
