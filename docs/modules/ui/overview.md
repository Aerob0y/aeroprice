# UI: overview

**Takes in:** the app state and the engine's results. **Gives out:** edits to the app state.
**Must never:** hold model values of its own, or change a result directly.

```mermaid
flowchart LR
  U[User action] --> E[Edit] --> S[New app state] --> I[Inputs: build datasets] --> W[Engine in a Web Worker] --> R[Results] --> V[Tabs and charts]
  S --> L[Edit log]
  S --> H[Undo history]
```

The app opens on a visual landing page (your saved model, the two example airports as picture cards, templates); a Data menu on the top bar
holds new, open, save, the demonstration models and templates, and the Input data, Settings and Audit pages. A model opens on **Home** (`src/app/home.ts`, `components/Home.tsx`): the model as a flow of icon boxes, each opening its page. A **new look** sits beside this one (UI-NEXT-001 to 007), changed by a button in the foot bar: `src/app/next.ts` says where each page sits in it and works out its figures, `components/next/` draws its bar, Home, price effect card and tilt page, and the pages themselves are shared. Once a model is loaded the tab bar follows the model's
logic chain: story tabs (no numbers) grouped as **Inputs** (Traffic, Opex, Capex, Asset base, Opex allocation, Capex
allocation), **Index** (WACC, Pricing periods, Escalators) and **Outputs** (Revenue, Prices), then **Key charts** (the airport's own saved
charts: free charts and ready-made story views, each view kept with its versions as a `SavedView`, in the user's order with notes and section headings whose charts sit on slide panels; `src/app/keyCharts.ts`) and **What-if**, with **How it works** (the pricing model as rows beside an airport) at the right; the aeroprice name goes to the landing page. Each story tab opens on a guided
run of steps, one question and one chart each, picked from a drop-down chart picker, with Back and Next running across tabs; a Guided / Explore switch shows
the tab's datasets with the free chart builder instead. One version bar applies to every step. The steps are listed in
`src/app/story.ts`. Each question has a one-line answer drawn from the results (`src/app/answers.ts`, UI-STORY-010); the plan behind them is the "Chart story plan" document.

**Years** read FY28 on every page while the model holds FY2028. The app is built with its own JSX runtime
(`src/app/display/`, set as `jsxImportSource`), which shortens years in text on its way to React; charts do it as their
last step (`src/graphing/years.ts`). So write and match years in full in code. Mark an element `data-exact` to show its
text untouched.

**How it works**, at the right of the top bar, shows a drawing of an airport beside the pricing model laid out as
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
