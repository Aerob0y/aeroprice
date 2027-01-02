# The pages UI: a rebuild around what people ask

_Plan of 2027-01-01, from Michael's review thread. Michael gave full liberty to rebuild; the current UI stays one click away._

## Goal

Someone who does not know airport pricing opens a model and can answer, without help:

1. What is the price?
2. What is it made of?
3. What happens to it if I change something?
4. Why do two plans give different prices?

The current UI is a library of charts filed by how the engine is built: 38 pages, 139 charts, four menu levels. The
rebuild is **pages designed for a job**. Each chart still exists; most of them move under "More detail".

## The rules of the new UI

1. **One level of pages, named in words.** Price, Passengers, Costs, Projects, Rules, What moved it. Everything else
   is under More.
2. **Comparing is always on.** "Showing A against B" sits in the top bar. Every page draws A solid and B dashed, and
   puts B's figure under A's.
3. **A price appears only as an answer.** The Price page is its home. Everywhere else the price appears in one panel,
   "What it does to the price", and it moves when something is changed.
4. **One trial, carried from page to page.** Growth typed on Passengers, a project unticked on Projects and a price
   path picked on Rules are one set of changes, priced together, listed as chips that can be taken off one at a time.
   "Keep as a scenario" turns the set into a scenario that can be shown or compared against. Nothing changes in the
   model until then.
5. **Pages are laid out for their job, from the same few parts.** The parts (top bar, answer panel, figure, cut-by
   switch, table, chips) behave the same everywhere. The layouts differ.
6. **One main picture, at most three small ones.** A click on a small graph swaps it into the main spot. No new page,
   no pop-up. A small graph is the same drawing as the large one, so it can never disagree with it.
7. **Words on buttons.** "Chart | Table", "Share", "Keep as a scenario". No row of unlabelled icons.
8. **Plain names first.** "Running costs (opex)", "Return on investment (WACC)". The pricing term follows in brackets
   the first time it appears on a page.
9. **No captions and no written statements.** No sentence explains the screen, and none restates its figures. (The
   first build put one headline sentence over Passengers, Costs and Projects; Michael, 2027-01-01: "I want to remove
   all written statements like this." They are gone: UI-PG-037.) What stays in words is what a reader cannot get from
   a figure: on Rules, which scenario is the plan and which is now expected, and each wash-up rule said from its
   settings.
10. **Numbers get the room.** Tables put the unit in the heading, line numbers up on the decimal point, write "–" for
    nothing, pin the first column and draw a small bar in a cell where size matters.
11. **Graphs start from zero**, shade the pricing periods, and name no line beside the line (names go in the key).
12. **Best on each device.** Desktop uses the width (main picture, answer beside it). A phone is one column with the
    answer as a strip at the foot. A page never slides sideways.

## The pages

### Price (the home page)

Job: what is the price, and what is it made of.

- A card for each pricing period: its name and years, the average price per passenger, the compared scenario's price
  and the difference. A click picks the period the rest of the page is about. It opens on the first period that is
  not all actuals.
- Main: **the price as a receipt.** One row per part with a bar, its dollars, the compared scenario's dollars, and a
  link to the page where that part can be changed. The rows add to the price. Cut by: "Kind of cost" (running costs,
  assets wearing out, return on investment, tax, less other income, less rise in asset values), "Old and new" (running
  costs, existing assets, new projects, other income), "Each charge".
- Small graphs: the price each year, what it is made of each year, passengers, revenue needed.
- Data: `average_price`, `price_build_up`, `revenue_split`, `prices`. Parts are scaled so they add to the average
  price the engine gives; they are for drawing, the engine's figures stay exact.

### Passengers

Job: how many passengers are expected, and what a different forecast does to the price.

- Main: passengers by year as bars, the compared scenario dashed, the trial as a line, with the
  growth boxes under the years (the Try it pattern, reused as is: plus over, minus under, every year up or down).
  Cut by: total, market, airline.
- Small graphs: growth each year, flights.
- Answer panel beside it.
- Data: `input:traffic`; the trial is `growth` in the mix. Logic reused from `src/app/tryIt.ts`.

### Costs

Job: what it costs to run the airport, and what costs do to the price.

- Main: running costs by year, stacked. Cut by: total, division, cost pool, per passenger.
- Under it: "All running costs" with a stepper in 1% steps, and a row for each division with its own stepper. Taking a
  division to -100% shows what it adds to the price.
- Small graphs: cost per passenger, share charged to airlines.
- Data: `opex_forecast`, `opex_per_passenger`; the trial is `shift.opex` for all costs and scaled opex rows in
  `tables.opex` for one division.
- Not in this build: cost growth typed year by year. The forecast is built by the engine from escalators, so it needs
  a calculation rule of its own (follow-up).

### Projects

Job: what each project adds to the price, and what if one is taken out, moved, resized or added.

- The table is the page, full width, with the answer panel beside it.
- Columns: tick, project (code small, name), cost $m, year it opens, its allocated cost per passenger in each pricing
  period (with a bar), and how it differs in the compared scenario (same, not in it, cost or year different).
- An opened project shows first what it does to the price: each period's price with it, without it and the difference,
  from two runs that differ in that project alone (UI-PG-PROJ-017, added 2027-01-02 after the independent review).
- Rows under their plan, largest effect first, each plan with a total and a tick for the whole plan. Within a plan
  the projects adding under a cent in every period fold into one row ("96 smaller projects") that opens on a click.
  Search and filters above (plan, status), as the register has today. A total row.
- Untick a row: the project is out of the trial. Click a row: it opens in place with its spend by year, what it adds
  by year, its facts, and two steppers, "Later by n years" and "Cost n%".
- "Test a new project": name, cost, years spent, year it opens, kind of asset, who pays for it (cost pool), and
  optionally its life and running cost. It joins the table as a "Test" row with its own figures.
- Data: `project_impacts` for both scenarios (no run needed for the table); the trial is `capex` edits and
  `testProjects` in the mix. Reuses `src/graphing/projectRegister.ts` and `src/app/projectTest.ts`.

### Rules

Job: the choices that shape the price, each a plain question with its answers as buttons.

1. **How should the price move over time?** Follow costs each period / Smooth over all periods / Smooth asset by
   asset, and for the smooth ones what is kept level (the real price, the dollar price, revenue). A chart of each
   answer's real price path, from real runs. The trial is the `switch` in the mix (`tiltMixes`).
2. **What return may the airport earn on what it has invested?** The rate in each period and a stepper in quarter
   points. The trial is `shift.wacc`.
3. **What if things turn out differently from the plan?** (wash-ups) First, in one line from the data: which scenario
   the prices were set on and which is what is now expected. Then a card per rule: what it covers, in a sentence built
   from its settings; by period what was planned, what is now expected, and what is settled, said as "back to
   airlines" or "owed to the airport", with what it does to the next period's price; and its settings as labelled
   choices (how big a difference counts, how much is shared, which way, how it is paid back). Add a rule, remove a
   rule.

   A run beside the model cannot hold wash-ups (the engine washes a scenario up against the scenario it is compared
   with, and a trial run holds one scenario). So a change to a wash-up rule **is made in the model**, as one undoable
   step, and the card shows "before → now" with Undo beside it. Making wash-up rules part of the trial is an engine
   follow-up.

### What moved it

Job: why the price differs.

- Between the two scenarios: one wide picture stepping from B's price to A's, a step for each input swapped
  (passengers, running costs, projects, who pays, return and rules, other income), for a pricing period picked above
  it. Each step opens its page. Reuses `bridgeMixes` and `pricingBridge`.
- Between two periods of the shown scenario: the same picture from one period's price to the next, a step for each
  part of the price.
- Small graphs: the six "why it moved" panels (`whyMovedPanels`).

### More

A menu at the right of the top bar: More detail, Pack, Scenarios, Input data, Settings, the file choices, and
**Classic view**.

- **More detail** is a searchable index of every current page under its subject, each with the question it answers.
  A page opens inside the new frame, with its own row of pages and charts as today and a way back.
- **Classic view** switches the whole app to the current UI, which has a "New view" button. The choice is remembered
  in the browser.

## Shared parts (contracts for the builders)

New code lives in `src/app/pages/` (pure logic) and `src/app/components/pages/` (React), with `pages.css` beside the
components. The classic UI's files change only where the two meet (`App.tsx`, `next.ts` types, `fileMenu.ts`).

| Part | File | What it is |
| --- | --- | --- |
| Look | `pages/look.ts` | `Look = "pages" \| "classic"`, read and written in `localStorage`, default "pages" |
| Pages | `pages/pages.ts` | The page list, `pg:<id>` tabs, which classic tab opens as which page |
| Trial | `pages/trial.ts` | `Trial`, `emptyTrial`, `trialMix`, `trialChips`, `answerRows`, `trialName` |
| Workspace | `pages/workspace.ts` + `components/pages/useTrial.ts` | What every page is handed (below) |
| Frame | `components/pages/Frame.tsx` | Top bar, scenario pickers, More menu, trial strip, phone layout |
| Answer | `components/pages/Answer.tsx` | "What it does to the price": periods, chips, Keep, Clear |
| Figure | `components/pages/Figure.tsx` | The one chart: bars, stacked bars, lines, steps; large or small |
| Stage | `components/pages/Stage.tsx` | A main spot and small graphs that swap into it |
| Parts | `components/pages/parts.tsx` | Card with a coloured header bar, Segmented (cut by, Chart \| Table), Stepper, ShareMenu, DataTable |

```ts
interface Trial {
  growth: Growth;                                   // passengers, % by year (tryIt.ts)
  costs: number;                                    // all running costs, %
  divisions: Readonly<Record<string, number>>;      // one division's running costs, %
  projects: Readonly<Record<string, { off?: true; later?: number; size?: number }>>;
  tests: readonly TestProject[];
  path: { kind: "none" } | { kind: "overall" | "asset"; steady: TiltSteady } | null;   // null: as the scenario
  wacc: number;                                     // percentage points
}

interface Workspace {
  results: Readonly<Record<string, Table>>;  model: ModelState;  raw: ModelState;
  shown: string;  against: string | null;
  periods: readonly { period: string; years: readonly string[] }[];   // the shown scenario's
  trial: Trial;  setTrial(next: Trial): void;
  tried: { results: Readonly<Record<string, Table>> | null; busy: boolean; error: string | null };   // Version = TRIAL
  answer: readonly { period: string; years: string; shown: number; tried: number | null; against: number | null }[];
  keep: ((name: string) => string | null) | null;   // null for a read-only file or while presenting
  apply(edit: Edit): void;  applyAll(edits: readonly Edit[]): string | null;  undo: (() => void) | null;
  go(tab: string): void;                             // "pg:costs", or a classic tab for More detail
  pack(item: ChartSpec | SavedView): void;
  ctx: StoryContext;                                 // for the classic views a page reuses
  phone: boolean;  readOnly: boolean;  presenting: boolean;
}
```

- The trial belongs to the shown scenario; each scenario keeps its own while the model is open.
- `trialMix` folds everything into one `RunMix` (the engine applies tables, switch, shift, capex edits, growth and
  test projects in that order). The run is asked for 300 ms after the last change, for `average_price` and the
  tables the open page draws, on its own channel so a newer change cancels an older run.
- Kept scenarios are `keepOption` edits, as Try it keeps them today. After keeping, the new scenario is shown against
  the one it came from and the trial is cleared.
- Colours: what you change is blue (`#2F5488`), the answer is teal (`#0E6B6B`), a price going up is ochre, a price
  going down is teal, the compared scenario is dashed in `WARM_GREY`. Tokens come from `src/app/theme.ts`.
- Share on a figure: Download picture, Copy picture, Download numbers, Add to pack. The figure is drawn in SVG; "Add
  to pack" adds the matching standard chart (a `ChartSpec` or `SavedView`), so the pack keeps its editable charts.

## Spec and tests

Every behaviour above is a numbered statement in `docs/modules/ui/spec.md` under "Pages UI", with ids `UI-PG-nnn`
(frame and shared parts), `UI-PG-PRICE-`, `UI-PG-PAX-`, `UI-PG-COST-`, `UI-PG-PROJ-`, `UI-PG-RULE-`, `UI-PG-MOVED-`,
each covered by a test in `tests/pages*.test.ts(x)`. Tests run the Ridgeway demo through the engine, as
`tests/tryIt.test.ts` does. No calculation node changes, so golden results do not move.

Layouts are checked by screenshot on Ridgeway at 1440 x 900, 2000 x 1067, 412 x 800 and 360 x 675, and with the
pricing periods set to seven short ones.

## Milestones

- [x] 1. Frame and shared parts: look switch, top bar, pickers, trial and answer, figure, stage, table, More detail
- [x] 2. Price
- [x] 3. Projects
- [x] 4. Passengers and Costs
- [x] 5. Rules
- [x] 6. What moved it
- [ ] 7. Checked on every size, full tests, STATUS.md, pull request

## Left for later

- Wash-up rules as part of the trial (engine: a trial run that holds the scenario and the one it is washed up against).
- A project's allocated cost per passenger against the answer panel. The row is the engine's attribution
  (`project_impacts`: the period's charged revenue requirement over its passengers); the panel is the price with the
  change less the price without. They can differ a lot, not by "a few cents" as this said before (Ridgeway's runway:
  $0.58 allocated in a period whose price it does not move, since that period's years are locked at the prices
  already charged, CALC-PAST-001). Since
  2027-01-02 the column is headed "Allocated cost per passenger" and an opened project shows its real effect
  (UI-PG-PROJ-017). Making the allocation itself agree is a calculation rule, so it is Michael's call.
- Test projects are keyed by name across scenarios in the projects table; the page keeps names apart, but the root fix
  is in the engine.
- For the frame: a "recalculating" flag for a model edit (Rules infers it), and an edit addressed by a rule's name and
  column rather than a cell position.
- Running cost growth typed year by year (calculation rule).
- A limit on yearly price rises (`Price cap`) as a fourth price path answer.
- An Assets page with lives and revaluation as trial changes.
- Retiring the classic view once the new one has bedded in.

## Decisions Claude took, for Michael to overturn

- The seven pages and their names.
- A kept set of changes is a full scenario, not a lighter "project set".
- Wash-up rule changes are made in the model with Undo, for the reason above.
- Charts on the new pages are drawn in the Try it style, not with the classic chart component.
- Plain names lead, pricing terms follow in brackets.
- A phone carries all six pages, in one column.
