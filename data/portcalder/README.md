# Port Calder International: demonstration airport (fictional)

A large hub: about 19.7 million passengers in FY2026, 19 aircraft types from the A380 to light aircraft, freighters,
and separate international, domestic and regional terminals. Airfield and terminal are charged separately. Every
name and figure is invented. Amounts are NZD thousands, June year end.

| What | Detail |
| --- | --- |
| Aircraft | A380, B777-300ER, A350-900, A350-1000, B787-9, A330-300, A321neo, A320neo, B737-8, B737-800, E190, ATR 72-600, Dash 8-300, Saab 340, Beech 1900, B777F, B767-300F, ATR 72F, business jets, fixed wing, helicopters |
| Airfield charges | Landing on MCTOW in four weight bands (5t to 25t, 25t to 100t, 100t to 300t, 300t and over) and a peak movement surcharge, sharing the aircraft movement area; GA fixed-wing and helicopter landings |
| Terminal charges | Per passenger in the international, domestic and regional terminals, each recovering its own end point |
| Pools | Airfield, International, Domestic and Regional terminal, Common terminal (shared baggage, screening, building), Corporate, Commercial |
| Existing assets | 450 (opening book value about $3.1bn), 22 asset classes in 7 groups, 12 disposals inside the horizon |
| Minimal capital plan | 113 projects, about $420m over FY2027-FY2037 |
| Major redevelopment | 24 more projects, about $3.2bn: integrated terminal in three stages, Pier C, integrated baggage system, northern taxiways, second runway, transport hub |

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

## How the files are made

`node scripts/make-demos.mjs` writes both airports from a seeded random stream, so the files are the same on every
run. Change the script, not the CSV files, then run it. `marking.json` is a copy of Southlake's (same columns).
