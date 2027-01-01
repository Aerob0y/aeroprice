# UI: overview

**Takes in:** the app state and the engine's results. **Gives out:** edits to the app state.
**Must never:** hold model values of its own, or change a result directly.

```mermaid
flowchart LR
  U[User action] --> E[Edit] --> S[New app state] --> I[Inputs: build datasets] --> W[Engine in a Web Worker] --> R[Results] --> V[Tabs and charts]
  S --> L[Edit log]
  S --> H[Undo history]
```

The app opens on a visual landing page (your saved model, the two example airports as picture cards, templates). A model
opens in the **pages UI** (`src/app/pages/`, `components/pages/`; plan in `docs/plans/pages-ui.md`), unless the reader
has chosen **Classic view** from its More menu (`src/app/pages/look.ts`, kept in the browser).

The pages UI is six pages on one level, each laid out for one job: **Price** (what the price is and what it is made
of), **Passengers**, **Costs**, **Projects** and **Rules** (each "change this, see the price move"), and **What moved
it** (why two scenarios, or two periods, differ). "Showing A against B" sits in the top bar (`Frame.tsx`), so every
page compares. Changes made on any page are one **trial** (`trial.ts`): one mixed run of the shown scenario, priced in
one panel, "What it does to the price" (`Answer.tsx`), and kept as a scenario with `keepOption`. Every page is handed
the same `Workspace` (`workspace.ts`) and is built from the same few parts (`Figure.tsx`, `parts.tsx`, `Stage.tsx`:
card, figure with a cut-by switch, steps, table, stepper, receipt, tiles). Wash-up rules are the exception to the
trial: a trial holds one scenario and a wash-up needs two, so a rule changed on Rules is an edit to the model, with
Undo. Every classic page stays reachable from More, More detail (`MoreDetail.tsx`), drawn inside the new frame.

The classic view is what the rest of this page describes. There a model opens on **Home** (`src/app/home.ts`, `components/next/NextHome.tsx`): the model as boxes, each opening its page, beside
one graph. The top bar (`components/next/Shell.tsx`) holds eight places in the order the money flows (Home, Traffic,
Costs, Assets, Pricing, Results, Compare, Pack) and a menu of settings and files; a light row under it holds the open place's
pages, a list down the side the page's charts (a row on a narrower screen), and a bar along the foot holds the scenario shown and the one compared with, for every
page. `src/app/next.ts` is the one list of where each page sits (`PLACES`, `GEAR_PAGES`), and **Site map**, under Home
(`src/app/siteMap.ts`), draws every page and chart from it.

Behind the places are **topics** (`src/app/story.ts`), each a run of steps with one question and one chart. A topic opens
on its chart page (`components/ChartPage.tsx`, its rules in `src/app/chartPage.ts`): its chart beside a second one, the
prices at first. A chart is listed on one page only: `listedCharts` leaves out one that another page lists
(`LISTED_ELSEWHERE`) or that repeats one before it, and `tests/siteMap.test.ts` fails when a new page or chart overlaps
another. **Try it** on Passengers (`src/app/tryIt.ts`, `components/next/TryIt.tsx`) takes growth by year and shows what it does to the
price, run beside the model as a What if question is, and kept as a scenario only when asked.
**Pack** holds the airport's own saved charts, each view kept with its versions as a `SavedView`, in the user's
order with notes and section headings (`src/app/keyCharts.ts`).

**Years** read FY28 on every page while the model holds FY2028. The app is built with its own JSX runtime
(`src/app/display/`, set as `jsxImportSource`), which shortens years in text on its way to React; charts do it as their
last step (`src/graphing/years.ts`). So write and match years in full in code. Mark an element `data-exact` to show its
text untouched.

**How it works**, under Results, shows a drawing of an airport beside the pricing model laid out as
spreadsheet rows (`src/app/modelSheet.ts`, `components/HowItWorks.tsx`, `components/AirportMap.tsx`): what the airport
plans, allocation, the asset base, the building blocks, the revenue required and the price, with the chosen pricing's
own numbers for one pricing period, for every charge (the average per passenger) or one charge. Picking a row, a
number or a part of the airport lights the parts the row covers, shows its formula in a formula bar with the cells it
uses outlined in matching colours, and explains it with a link to its chart. The drawing is the same for every airport.

The **chain**, drawn small under the airport (the separate "Old chain" tab is gone), shows how prices are set as boxes: what the airport
plans, the asset base and volumes, allocation, the building blocks, the revenue requirement, prices, and what they mean
(per passenger, what is in the price, checks, options compared). Each box names the engine nodes (and column) behind it
and opens its story step or dataset; the sheet's rows open their charts through these boxes. The chain is data in
`src/app/flow.ts`; the diagram below is generated from it and a test keeps the two the same.

<!-- flow:start (generated from src/app/flow.ts by flowMermaid(); UI-FLOW-004) -->
```mermaid
flowchart LR
  subgraph stage_inputs[What the airport plans]
    traffic[Traffic forecast]
    capex[Capital plan]
    assets[Assets today]
    opex[Operating costs]
    other_revenue[Other revenue]
    allocators[Allocation rules]
    rates[Rates]
  end
  subgraph stage_base[Volumes and asset base]
    volumes[Charge volumes]
    asset_base[Asset base]
  end
  subgraph stage_allocation[Allocation]
    allocation[Aeronautical share]
  end
  subgraph stage_blocks[Building blocks]
    bb_opex[Opex]
    bb_depreciation[Depreciation]
    bb_return[Return on capital]
    bb_tax[Tax]
    bb_other[Less other revenue]
  end
  subgraph stage_requirement[Revenue requirement]
    requirement[Revenue required]
  end
  subgraph stage_prices[Prices]
    prices[Price per charge]
  end
  subgraph stage_results[What it means]
    per_passenger[Per passenger]
    build_up[What's in the price]
    checks[Checks]
    options[Options compared]
  end
  traffic --> volumes
  capex --> asset_base
  assets --> asset_base
  asset_base --> allocation
  opex --> allocation
  other_revenue --> allocation
  allocators --> allocation
  allocation --> bb_opex
  allocation --> bb_depreciation
  allocation --> bb_return
  allocation --> bb_tax
  allocation --> bb_other
  rates --> bb_return
  rates --> bb_tax
  bb_opex --> requirement
  bb_depreciation --> requirement
  bb_return --> requirement
  bb_tax --> requirement
  bb_other --> requirement
  requirement --> prices
  volumes --> prices
  prices --> per_passenger
  prices --> build_up
  prices --> checks
  prices --> options
```
<!-- flow:end -->

Choices made: [detail](detail.md).

The engine runs in a background thread. Each edit sends the model to it; an answer to an older edit is ignored.
Undo keeps the last 50 states. Run it locally with `npm run dev`.
