# UI: overview

**Takes in:** the app state and the engine's results. **Gives out:** edits to the app state.
**Must never:** hold model values of its own, or change a result directly.

```mermaid
flowchart LR
  U[User action] --> E[Edit] --> S[New app state] --> I[Inputs: build datasets] --> W[Engine in a Web Worker] --> R[Results] --> V[Tabs and charts]
  S --> L[Edit log]
  S --> H[Undo history]
```

The app opens on a short landing page whose one choice is a demonstration model to load; a File menu on the top bar
holds new, open, save, the demonstration models and templates. Once a model is loaded the tab bar follows the model's
logic chain: **Overview** (seven charts, price first, each linking to its story), then eight numbered story tabs,
**Traffic, Opex, Capex, Asset base, Allocation, Revenue, Prices, Options**, then **Key charts** (the airport's own saved
charts); Data, Settings and Audit sit on the right, and the aeroprice name goes Home. Each story tab opens on a guided
run of steps, one question and one chart each, with Back and Next running across tabs; a Guided / Explore switch shows
the tab's datasets with the free chart builder instead. One version bar applies to every step. The steps are listed in
`src/app/story.ts`; the plan behind them is the "Chart story plan" document (decision steps and new charts to follow).

Choices made: [detail](detail.md).

The engine runs in a background thread. Each edit sends the model to it; an answer to an older edit is ignored.
Undo keeps the last 50 states. Run it locally with `npm run dev`.
