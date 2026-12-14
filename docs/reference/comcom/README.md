# Commerce Commission airport information disclosure files

_Added 11 December 2026. Public documents from the Commerce Commission page
[Information disclosed by airports](https://www.comcom.govt.nz/regulated-industries/airports/regulated-airports-performance-and-data/information-disclosed-by-airports/)._

**Data rule.** These are public regulator documents, kept for reference. The disclosure database holds real
figures for Auckland, Wellington and Christchurch: use it to understand the schedules and to check methods, never
as defaults, test data or golden results. The app and its tests use Southlake Regional only.

| File | Date | What it is |
| --- | --- | --- |
| [Airports-ID-Pricing-templates-26-May-2026.xlsx](Airports-ID-Pricing-templates-26-May-2026.xlsx) | 26 May 2026 | Price-setting disclosure templates: S18 total revenue requirement, S19 pricing asset revenue, S20 demand forecast |
| [Airports-ID-Annual-templates-7-October-2026.xlsx](Airports-ID-Annual-templates-7-October-2026.xlsx) | 7 October 2026 | Annual disclosure templates: S1 to S17 (profitability, regulatory profit, RAB roll-forward, allocations, pricing statistics) and S25 |
| [Regulated-airports-information-disclosure-database-to-December-2025.xlsx](Regulated-airports-information-disclosure-database-to-December-2025.xlsx) | to December 2025 | Commission's database of what the regulated airports have disclosed (real public figures, reference only) |
| [Airport-services-Information-disclosure-determination-2010-consolidated-18-June-2019.txt](Airport-services-Information-disclosure-determination-2010-consolidated-18-June-2019.txt) | 18 June 2019 | Airport Services Information Disclosure Determination 2010, consolidated to 18 June 2019 (text extracted from the PDF) |
| [Airport-Services-Information-Disclosure-Non-material-Amendment-Determination-26-May-2026.pdf](Airport-Services-Information-Disclosure-Non-material-Amendment-Determination-26-May-2026.pdf) | 26 May 2026 | Non-material amendment determination that brings in the 2026 templates |
| [Explanatory-note-for-publication-of-non-material-Airport-templates-2026-26-May-2026.pdf](Explanatory-note-for-publication-of-non-material-Airport-templates-2026-26-May-2026.pdf) | 26 May 2026 | Commission's explanatory note on the 2026 template changes |
| [reference-airports.csv](reference-airports.csv) | to December 2025 | Extract of the database for the app's Other airports page: Auckland, Wellington and Christchurch actuals by disclosure year (passengers, landings, revenue from charges, regulatory income, opex by activity and by cost type, depreciation, asset base). Written by `node scripts/make-reference-airports.mjs`; edit the script, not the CSV. Reference only, never defaults, test data or golden results |

**Quirks in the extract.** Auckland's FY2011 and FY2012 schedule 17a give international passengers only (domestic is
0), so its per-passenger figures for those years are overstated. The asset base by activity (schedule 7) starts in
FY2019. Opex is the regulated businesses' own, without depreciation or finance costs, so set it beside other airports'
annual reports only after taking those two out.
