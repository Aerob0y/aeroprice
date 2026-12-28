# Calculation: overview

The calculation module is a set of nodes, each a pure function from declared inputs to one result Table.

Before the nodes run, a model with a `pricings` file is turned into one priced by its pricings (`src/calc/pricings.ts`,
CALC-PRICING-001 to 005): each pricing names the version of each input it uses, so opex, capex, traffic and parameter
versions can be mixed, and the pricings become the model's versions. Every node then works on versions as before.

```mermaid
flowchart LR
  inputs[Input nodes] --> roll[Asset roll-forward]
  inputs --> alloc[Allocation]
  roll --> aroll[Assets allocated]
  alloc --> aroll
  alloc --> aopex[Opex allocated]
  aroll --> bb[Building blocks]
  aopex --> bb
  inputs --> cv[Charge volumes]
  periods[Pricing periods] --> prices[Prices and revenue]
  bb --> prices
  cv --> prices
  prices --> pub[Published charges]
  prices --> conf[Confirmation]
  prices --> cc[ComCom checks]
  prices --> sched[Disclosure schedules]
  bb --> sched
  prices --> bup[What's in the price]
  bb --> bup
  prices --> cmp[Version comparison]
  bb --> cmp
  prices --> path[Price path and balance]
  prices --> rab[Residual RAB]
  prices --> wash[Capex timing wash-up]
  prices --> vwash[Volume wash-up, draft]
  prices --> washups[Wash-ups from the washups file]
  washups --> wpay[Wash-up payments]
  bb --> rab
```

| Node | Reads | Gives out | Built |
| --- | --- | --- | --- |
| `timegrid` | settings `firstFY`, `lastFY`, `yearEndMonth` | One row per financial year: year end, mid-year discount timing | Step 1 |
| `volumes` | datasets `traffic`, `versions`; settings `trafficVersion`, `yearEndMonth`; node `timegrid` | Passengers, movements and MCTOW by financial year, market and aircraft | Step 2 |
| `input:<dataset>` | one dataset (and `versions`); `input:traffic` and `input:other_revenue` also `input:parameters` and the escalators, to extend past their last year (CALC-EXT-001) | Every version resolved, by financial year | Step 3 |
| `allocation` | node `input:allocators`, `timegrid` | Share from each starting node to each end point, with the route | Step 4 |
| `opex_forecast` | `input:opex`, `input:traffic`, `input:parameters`, `timegrid`, and dataset `opex_forecast` when loaded | Opex with the blank years after the input years forecast per pool by an escalator (pax x CPI by default, CPI, flat, any escalator, or manual); read by `allocated:opex` | Step 5 |
| `escalator_rates` | `input:parameters`, `input:traffic` and `input:escalators` when loaded, dataset `opex_forecast` when loaded, the escalator settings | Each escalator's rate by priced version and year (CALC-ESC-005) | Step 5 |
| `allocated:<dataset>` | `input:<dataset>`, `allocation` | Costs spread along their pool's routes | Step 4 |
| `charge_volumes` | dataset `charges`, node `input:traffic` | Volume each charge is levied on | Step 4 |
| `periods` | settings `firstFY`, `lastFY`, `yearEndMonth`, `pricingPeriods`, `cashFlowTiming`, `revenueDaysBeforeYearEnd`, `expenditureDaysBeforeYearEnd` (and their `...Earlier` treatments) | Each year's pricing period, year in period, the timing of its revenue, expenditure, opening and closing values, and the period's cash-flow timing | Step 5 |
| `asset_roll` | `input:assets`, `input:asset_classes`, `input:capex`, `input:parameters`, `input:interest_rates` and datasets `revaluations` (rules by dimension, index, method and years, CALC-REVAL-001) and `disposals` (what leaves, when, what share, for what, CALC-DISP-001) when loaded; setting `firstYearDepreciation` | Opening, additions, revaluation, depreciation, disposals, closing and carried forward from straight line per asset line, under each version's asset charge profile; with `WIP return` on, the holding cost capitalised at commissioning, at the WACC or the interest-rate file's Rate | Step 5 |
| `asset_lives` | `asset_roll` | Revaluation, depreciation, disposals with their proceeds and gains, lives ending and value-weighted remaining and useful lives by class, pool and source, for the Index tabs (CALC-LIFE-002) | Step 5 |
| `project_impacts` | `asset_roll`, `allocation`, `prices`, `periods`, `input:capex`, `input:traffic`, `input:parameters`, `opex_forecast` and dataset `projects` when loaded | Each capex project's own spend, asset value, depreciation, revaluation, return, tax, opex and revenue requirement, the part the charges carry, and the price per passenger it adds by year and as a level over each pricing period (CALC-PROJ-004 to 006). The projects file's class, pool, life, commissioning and revaluation assumptions are applied to the model before it is priced (`applyProjects`, CALC-PROJ-002), and its opex joins `opex_forecast` (CALC-PROJ-003) | Projects tab |
| `allocated:asset_roll` | `asset_roll`, `allocation` | Asset values spread to end points | Step 5 |
| `building_blocks` | `allocated:opex`, `allocated:asset_roll`, `input:parameters`, and `allocated:other_revenue` when loaded | Revenue requirement (net of other revenue) and its parts per end point | Step 5 |
| `prices` | dataset `charges`, `building_blocks`, `charge_volumes`, `periods`, `input:parameters` (WACC, CPI, tilt), `input:past_prices` when loaded; settings `priceEscalation`, `firstFY`, `lastFY` and the timing settings (for charges with their own periods) | Price path, revenue and requirement per charge, its period and year; locked years keep their set price and known revenue; a past_prices file with no Version column holds the prices actually charged and locks every pricing (CALC-PAST-001) | Step 5 |
| `published_charges` | dataset `published_charges`, node `prices` | Each published charge (e.g. passenger charge + levy) as the sum of its component prices, per version and year | Step 5 |
| `horizon_checks` | dataset `charges`, settings `firstFY`, `lastFY`, `pricingPeriods`, `asset_roll`, `opex_forecast`, `input:parameters` | Warnings (in the run report): truncated pricing periods, asset roll-forward, opex or traffic stopping before the last priced year, with the setting that extends it | Step 5 |
| `price_build_up` | `prices`, `building_blocks` | Each charge's price per year split into Opex, Depreciation, Return on capital, Tax, Revaluation and Other revenue (chart C03) | Step 5 |
| `confirmation` | `prices`, `building_blocks`, `allocated:asset_roll`, `periods`, `input:parameters` | Per version, period and end point: PV of cash flows against the opening asset value, difference and pass (IRR = WACC) | Step 5 |
| `comcom_checks` | `prices`, `building_blocks`, `allocated:asset_roll`, `periods`, `input:parameters`; timing and `firstYearDepreciation` settings with their earlier treatments | Per priced version and global period, checks CC-01 to CC-09 against the Commerce Commission pricing disclosure (S18, S19): timing against 148/182 days, IRR at ComCom dates against the WACC, RAB roll-forward, revaluation by CPI, depreciation profile, one WACC, first-year depreciation; each Aligned, Differs, Explain or Info | ComCom checks |
| `comcom_s18`, `comcom_s19`, `comcom_s20` | `prices`, `building_blocks`, `asset_totals`, `periods`, `input:parameters`, timing settings; S18 also `allocated:capex` when loaded; S20 `input:traffic` | The Commerce Commission's price-setting disclosure schedules (ID pricing templates, 26 May 2026) per priced version and global period, one row per template cell: S18 total asset base (every charged end point) and S19 pricing asset base (end points priced in the period) with the IRR proof on the default dates, revenue requirement, opening and forecast asset base, capex by key project, opex, CPI and revaluations; S20 passengers, landings and MCTOW. Not yet: busy-hour demand, inbound/outbound split, capex and opex categories, revaluations by asset category, works under construction, assets held for future use, carry-forward adjustments other than zero | Disclosure schedules (#4) |
| `comparison` | dataset `versions`, `prices`, `building_blocks` | Each priced version against its base (parent, or nearest priced ancestor; with pricings, its Compare with): price, revenue and requirement by block, with difference and % difference | Step 5 |
| `price_path` | `prices`, `periods`, `input:parameters` (WACC, CPI, tax rate), `input:price_paths` and `input:agreed_prices` when loaded | Per version, charge and year of the horizon: model and path price and revenue, the balance carried at the WACC (zero at the horizon end) and the after-tax carry-forward adjustment (chart C23) | Step 5 |
| `residual_rab` | dataset `charges`, `prices`, `building_blocks`, `allocated:asset_roll`, `periods`, `input:parameters` (WACC, CPI, tilt, tax rate); setting `priceEscalation` | Per version, charge and year of all pricing periods: one levelised price path across the periods, RAB* (the asset base that path leaves), implied depreciation and the deferral RAB* - straight-line RAB | Step 5 |
| `washup` | datasets `charges`, `versions`; `input:capex`, `input:assets`, `input:asset_classes`, `input:parameters`, `allocation`, `allocated:opex`, `timegrid`, `charge_volumes`, `periods`, `prices` (and `input:past_prices` when loaded); settings `washupThreshold`, `washupMinimumMove`, `washupExcludedGroups` | Each priced version against its base: the base's revenue re-run with qualifying projects commissioned when this version commissions them (together and one at a time), and each year's difference carried to the next period's start at the WACC (chart C14); draft: also cost changes (`washupCapexBasis`, `washupAmountTrigger`) | Step 5 |
| `volume_washup` | datasets `charges`, `versions`; `building_blocks`, `charge_volumes`, `periods`, `input:parameters`, `prices` (and `input:past_prices` when loaded); optional settings `volumeWashupTrigger`, `volumeWashupShare`, `volumeWashupDirection` | Draft. Each priced version's volumes against its base's: where the trigger is set off, the price re-solved on the washed-up volumes and the extra revenue collected, carried to the next period's start (off when no trigger is set) | Draft |
| `washups` | datasets `charges`, `versions`, `washups`; as `washup` | Only with a `washups` file: each row (a wash-up of volumes or capex, with its trigger, test, share, direction, de minimis, cap, payment and rate) for each priced version it applies to against its base, by year and charge, carried to the next period's start (CALC-WASHUPS-001 to 005) | Draft |
| `washup_payments` | `washups`, `charge_volumes`, `prices` | Each wash-up's payments by year paid (start of next period, over the next period or the year after) and the price change they make (CALC-WASHUPS-006) | Draft |
| `average_price` | `prices` | Average price per passenger: passenger-charge revenue over passengers, by version and year | Charts (#42) |
| `period_steps` | `prices`, `average_price` | Price change as each pricing period starts, per charge and on average, by version | Overview callouts (#47) |
| `cpi_index` | `input:parameters` (CPI), `timegrid` | CPI index, 1 in the first model year, by version and year | Charts (#48) |
| `opex_share` | dataset `charges`, `opex_forecast` (or `input:opex`), `allocated:opex` | Total and priced opex and the priced share, by version, year and division | Charts (#48) |
| `opex_per_passenger` | `opex_share`, `input:traffic`, `cpi_index` | Priced opex per passenger, nominal and in first-year dollars | Charts (#48) |

Money is in $000 throughout; prices are in dollars per unit of the charge's basis (passenger, tonne MCTOW, movement).
The pricing chain runs for each version that has a WACC (Actuals has none, so it is not priced).

Simplifications to revisit: tax losses are kept per end point, not for the airport as a whole; the WACC of a
period's first year discounts the whole period.

## Earlier treatments ("did x before, now y")

Where past practice differed from what is done now, a setting can carry an earlier treatment in the setting of the
same name plus `Earlier`, e.g. `cashFlowTiming` "days" with `cashFlowTimingEarlier` "mid-year to FY2032". A
pricing period is priced on the timing in force in its first year, and capex depreciates under the first-year
convention in force in its commissioning year (CALC-SPLIT). Splittable now: `cashFlowTiming`,
`revenueDaysBeforeYearEnd`, `expenditureDaysBeforeYearEnd`, `firstYearDepreciation`, `assetGrowthBasis` (whether an
Asset growth charge follows the opening or closing gross value, CALC-PRC-015). Revaluation rates, revaluation
switches and the asset profile's start year already change by year through dated parameters. `comcom_checks` shows
each period's treatment and the setting it came from, so the change is visible beside the ComCom default.

## WACC calculator (not a node)

`src/calc/wacc.ts` holds the pure functions behind the Revenue story's WACC calculator (CALC-WACC-001 to 005): the
risk-free rate from daily government bond yields and the Commission's cost of capital build-up for airports. It is
not a node: the calculator's result reaches the engine only as `WACC`, `Leverage`, `Cost of debt` and
`Notional interest` rows the user writes into the parameters dataset (UI-WACC-002), so a saved file prices the same
without the rates file.

How the risk-free rate is picked, and why:

- **Term = 5 years**, the length of a pricing period, as the Commission does (Airport Services IMs cl 5.3). A
  different period length can be chosen, but the Commission's benchmark is always 5 years.
- **Nominal government bonds, interpolated.** Each business day, the yield for exactly 5 years left comes from the
  two bonds maturing either side (NZ government bonds mature on the 15th), linearly in days. Swap rates, bank bills,
  inflation-indexed bonds and the Reserve Bank's generic "5 year" series are not used.
- **Annualised** from the semi-annual coupon basis: (1 + y/2)^2 - 1.
- **Averaged over the 3 calendar months before the WACC date**, the first day of the pricing period (a nominated
  WACC can start any quarter). For a period starting 1 July 2027 that is April to June 2027. Before then the window
  is incomplete and the rate is shown as provisional: an estimate to be refreshed.
- **Source.** The Commission uses Bloomberg bid yields; the Reserve Bank's B2 closing yields run 2 to 3 basis points
  lower (4.14% against the Commission's 4.16% for 1 July 2026, 5.00% against 5.03% for 1 January 2024).

Post-tax or vanilla: the engine's tax deducts notional interest (leverage x cost of debt x asset base, as the IMs'
regulatory tax does) unless `Notional interest` is 0 (CALC-BB-004). A post-tax WACC pairs with tax without the
interest (the "unlevered tax" of the ID pricing IRR), a vanilla WACC with tax with it; both give the same revenue
requirement, and differ only in the rate prices are discounted and confirmed at.
