# Ridgeway Alpine: demonstration airport (fictional)

A tourist airport in a mountain basin, built to behave like a mid-sized New Zealand regional airport going through a
terminal programme: about 2.4 million passengers in FY2026 growing to about 3.4 million by FY2033, airfield and
terminal charges per passenger for international, domestic jet and turboprop passengers, per-landing charges for
scenic fixed-wing flights and many helicopters, a current pricing period already set with its prices fixed, and a large
terminal programme that mostly commissions in the next pricing period. Every name and figure is invented and is not
any real airport's. Amounts are NZD thousands, June year end.

| What | Detail |
| --- | --- |
| Aircraft | Narrowbody jet, Turboprop, Fixed wing, Helicopter |
| Charges | Airfield and terminal passenger charges for International, Domestic jet and Turboprop (published as one charge per category, airfield plus terminal); per-landing GA fixed-wing and helicopter charges |
| Pools | Airfield, Floorplate, Terminal Services, Corporate, Commercial, allocated through an airfield till (scheduled airfield split by category, and general aviation) and a specified terminal split by category |
| Existing assets | 410 (opening book value about $336m), 20 asset classes in 7 groups, 8 disposals inside the horizon |
| Base capital plan | 108 projects, about $116m over FY2026-FY2040: renewals, a runway and taxiway strengthening (about $38m, FY2027) and a baggage hall and screening upgrade (about $20m, FY2028) |
| Terminal programme | Six projects, about $406m: four terminal packages ($382m: check-in hall upgrade FY2029, terminal extension FY2032, gate lounge expansion FY2033, terminal refurbishment FY2034), an apron and taxiway link (FY2032) and a forecourt and ground transport upgrade (commercial, FY2031) |
| Pricing periods | PSE4 FY2026-FY2028 (set, prices fixed in `past_prices.csv`), PSE5 FY2029-FY2033, PSE6 FY2034-FY2038; model years FY2025 (actuals) to FY2040 |
| Settings | WACC 7.5%, CPI 2.9% easing to 2%, cash flows 182 days before year end |

## Versions

Two capital plans times three passenger forecasts give six priced versions. `Actuals` holds FY2025. The version names
are kept from the earlier Ridgeway so saved views still open: "Minimal" is the base capital plan and "Major
redevelopment" adds the terminal programme.

| Version | Parent | Capital plan | Passengers |
| --- | --- | --- | --- |
| Minimal capex | Actuals | Base plan | Base growth (5% a year easing to 3.5% by FY2033, then about 2.5%) |
| Minimal high growth | Minimal capex | Base plan | High growth (7.5% a year easing to 3%) |
| Minimal negative growth | Minimal capex | Base plan | Falling for six years (from -7%), then flat to slightly up |
| Major redevelopment | Minimal capex | Base plan plus the terminal programme; fitout and building renewals from FY2032 set to zero | Base growth |
| Major high growth | Major redevelopment | Terminal programme | High growth |
| Major negative growth | Major redevelopment | Terminal programme | Negative growth |
| Last plan | Minimal capex | Base plan with its development projects 15% cheaper | The forecast behind the last price setting: slower, flat from FY2031 |

International traffic grows 1.3 times as fast as domestic and a third international airline starts in FY2029;
turboprop passengers are flat. Opex is input for FY2025 and FY2026 and forecast from FY2027 (`opex_forecast.csv`),
so it follows each version's passengers; the terminal programme adds cost centres when the extension opens.

## Pricings

`pricings.csv` (CALC-PRICING-001) says which opex, capex, traffic and parameters version each pricing uses. It keeps
five pricings, so the Pricings and versions page stays readable: `Minimal capex` (the base case, compared with
`Last plan`), `Major redevelopment` (a primary option), `Major high growth` and `Major negative growth`, and
`Last plan`, set on 2025-05-01 for PSE4. The other versions (the minimal plan's high and negative growth, and the two
tilt parameter versions) stay as inputs that no pricing uses yet, to be added as options when wanted.

## Prices actually charged

`past_prices.csv` (CALC-PAST-001, no Version column) fixes every charge's price in FY2026-FY2028 in every pricing,
rising 2% a year from FY2026 (international $18.55, domestic jet $14.05, turboprop $12.05 a passenger, airfield plus
terminal). Pricings differ only from PSE5.

## Disposals

`disposals.csv` (CALC-DISP-001) sells two fifths of the airfield land east block (RA0002) as surplus land in FY2031
for $3.5m in every pricing. The terminal programme also demolishes four old terminal buildings (RA0143, RA0146,
RA0150, RA0155) for nothing at the end of FY2031, as the extension opens. The register's own Disposal dates still apply.

## How the files are made

`node scripts/make-demos.mjs` writes both airports from a seeded random stream, so the files are the same on every
run. Change the script, not the CSV files, then run it. `marking.json` is a copy of Southlake's (same columns), plus
the files only Ridgeway has.
