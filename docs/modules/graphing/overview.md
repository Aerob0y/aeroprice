# Graphing: overview

**Takes in:** a result table and a chart spec (`src/contracts/chart.ts`): measure, x axis, split (a dimension, or a
hierarchy to drill into), filters, chart type, an optional baseline version and running total.
**Gives out:** chart data (exact sums as text), drawn with ECharts, and CSV and PNG exports.
**Must never:** add economically incompatible values. Measure rules allow sums, revenue/volume ratios, same-year balances or no grouping.

```mermaid
flowchart LR
  T[Result table] --> A[aggregate: filter, drill, sum] --> D[Chart data] --> C[ECharts]
  D --> CSV[CSV export]
  C --> PNG[PNG export]
  C -->|click a bar| S[New spec, one level down] --> A
```

Charts follow the house style in [docs/style.md](../../style.md): Inter, horizontal soft gridlines, the legend below the plot, and eight fixed categorical colours (navy, teal, ochre first); a ninth series and
beyond fold into "Other". Zoom with the mouse wheel or by dragging (no slider under the chart); the toolbar resets. The subtitle says what the chart
shows (unit, versions, drill path, filters). Every chart offers "Download image" (from its page's download menu or its
own toolbar), saving a PNG or SVG in a ratio (from the input files, or custom) at a chosen width, or a PowerPoint box,
with that context and a source line; "Download data (CSV)" saves the numbers drawn. An optional `chart_style` input
file lists the ratios offered and can replace the house colours with the airport's own (GRA-STYLE-001 to 004,
`src/graphing/chartStyle.ts`); without it the house style stays. On the page a chart's height follows its width by
one screen ratio (16:9, never wider than 2:1, at most 70% of the window); horizontal bars take their height from their
rows; the file's `Screen` rows can change both ratios (GRA-SIZE-001 to 004, `src/graphing/chartSize.ts`).
The explorer reads as a sentence ("Show Capex by FY split by Group as Stacked compared with Nothing") above one row
of filter pills; each pill opens chips, a tick list, a year range or a searchable tree to suit the list. On a phone the
chart comes first and the settings fold away; see [detail](detail.md#filter-bar-gra-flt).
Every explorer chart has a Chart options menu (series, versions, years, index from a year, today's dollars, axis,
legend, Compare side by side), saved with the chart and in the page address; see [detail](detail.md).

Versions are compared, never added: with several versions on, each series is split into one series per version
(numbers table and CSV too). The chosen version is solid; the others are dashed (lines) or faded (bars) in the same
colour, each in its own stack.

House rules for every chart (catalogue C00): a negative bar keeps its series' fill; a series keeps its colour when
filters remove others, and the class groups (Terminal, Commercial, Landside, Corporate, Airfield, Utilities) have
fixed colours; "Other" is grey. A baseline version, picked next to the chart type, is drawn as a thinner dashed line in
each series' colour, left out of the legend and named in the subtitle. Units are shown in words and scaled per axis ($m, $k, $; $ or cents; % with enough decimals);
rows in different units (charge bases) are never stacked. Stacked bars show their total on top; the numbers table
has Total rows and a Total column, and "–" marks an empty cell. "Cumulative" turns every series into a running total
along the x axis. A date column (e.g. Commissioning date) is grouped by financial year wherever it is used.
Rates and shares are shown in % and never stacked or totalled by default; "All years" values sit on their own line,
not among the years. Parameters show each parameter in its own unit, with a small chart for those that change by year.
Choices made: [detail](detail.md).

Charts to add next, with a spec for each: [catalogue](catalogue.md).

Key charts packs (GRA-PACK-001 to 003): `pack.ts` sets the running order, `pptx.ts` and `pdf.ts` write the files from chart pictures, using the small stored-ZIP writer in `zip.ts`. There's no dependency, and the same pack gives the same bytes.
