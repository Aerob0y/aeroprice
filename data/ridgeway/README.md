# Ridgeway Alpine: demonstration airport (fictional)

A tourist airport in a mountain basin: about 2.0 million passengers in FY2026, domestic and short-haul
international narrowbody jets, a few turboprops, business jets, scenic fixed-wing flights and many helicopter
movements, with a peak season. Every name and figure is invented. Amounts are NZD thousands, June year end.

| What | Detail |
| --- | --- |
| Aircraft | Narrowbody jet, Turboprop, Business jet, Fixed wing, Helicopter |
| Charges | Domestic and international passenger charges; landing on MCTOW (5t to 30t, 30t and over) and a peak movement surcharge sharing the scheduled airfield; per-landing GA fixed-wing and helicopter charges |
| Pools | Airfield, Floorplate, Terminal Services, Corporate, Commercial, allocated through an airfield till and a specified terminal |
| Existing assets | 410 (opening book value about $335m), 20 asset classes in 7 groups, 8 disposals inside the horizon |
| Minimal capital plan | 108 projects, about $63m over FY2027-FY2037 |
| Major redevelopment | 22 more projects, about $400m: new terminal in two stages, apron expansion, parallel taxiway, evening lighting, multi-storey car park (commercial) |

## Versions

Two capital plans times three passenger forecasts give six priced versions. `Actuals` holds FY2026.

| Version | Parent | Capital plan | Passengers |
| --- | --- | --- | --- |
| Minimal capex | Actuals | Minimal: renewals and a few small projects | Slow growth (about 2% a year) |
| Minimal high growth | Minimal capex | Minimal | High growth (7.5% a year easing to 3.5%) |
| Minimal negative growth | Minimal capex | Minimal | Falling for six years (from -7%), then flat to slightly up |
| Major redevelopment | Minimal capex | Minimal plus the redevelopment programme; renewals it replaces set to zero | Slow growth |
| Major high growth | Major redevelopment | Major | High growth |
| Major negative growth | Major redevelopment | Major | Negative growth |

Each growth version overrides every forecast traffic row, so mixed runs (for example `Major redevelopment` with
traffic from `Minimal high growth`) give the same answer as the matching version. Opex is input for FY2026 and
FY2027 and forecast from FY2028 (`opex_forecast.csv`), so it follows each version's passengers; the redevelopment
adds new cost centres when its buildings open. Two pricing periods: PSE4 FY2028-FY2032 and PSE5 FY2033-FY2037.

## Pricings

`pricings.csv` (CALC-PRICING-001) says which opex, capex, traffic and parameters version each pricing uses, so the
model is priced by its pricings rather than by every version. The six versions above are pricings of the same name
(with the same results), plus `Major on last plan traffic` (an option mixing the redevelopment with the last plan's
passenger forecast) and `Last plan`, set on 2022-12-01 as a past pricing. `Minimal capex` is the base case, compared
with `Last plan`. Data menu > Pricings and versions shows the grid; the chart pages' left panel lets you swap any input.

## Disposals

`disposals.csv` (CALC-DISP-001) sells two fifths of the airfield land east block (RA0002) as surplus land in FY2031
for $3.5m, a gain over the value it leaves at, in every pricing (the row is on `Minimal capex`, which the others
inherit). The major redevelopment also demolishes four old terminal buildings (RA0143, RA0146, RA0150, RA0155) for
nothing when the new terminal's first stage opens in FY2030, a loss. The register's own Disposal dates still apply.

## How the files are made

`node scripts/make-demos.mjs` writes both airports from a seeded random stream, so the files are the same on every
run. Change the script, not the CSV files, then run it. `marking.json` is a copy of Southlake's (same columns).
