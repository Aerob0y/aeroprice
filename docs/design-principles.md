# aeroprice design principles

_Draft for Michael to review, 31 December 2026. Drawn from his decisions since 11 December. Where a later decision
replaced an earlier one, only the later one is here. Exact colours, fonts and sizes are in [style.md](style.md); the
tested rules are in the [UI spec](modules/ui/spec.md)._

**In one line:** a complex, detailed model made simple by showing cause and effect: change this, and that happens.

## Principles

### 1. Show cause and effect

The model is complex and full of detail, so it is hard to see how much each input and each decision matters. The app's
job is to make that plain.

- **What if this changes?** The passenger forecast goes from x to y, and price moves by z. The effect is often on price,
  but not always: a change in depreciation shows in the asset base.
- **What does this one thing add?** With everything else off, project X adds y to price. The same goes for a piece of
  opex, or for opex growing at x% a year.
- **What if I try my own numbers?** "Try it" lets people change an input where they see it (passenger growth of 5% in
  year 1, 4% in year 2) and watch what it does. It should work for a whole range of inputs, the same way each time.
- Comparing decisions, inputs and versions is the most important thing to make easy.
- It must be very obvious which is the cause and which is the effect. Side by side on a computer, cause on the left;
  one above the other on a phone, cause on top.
- Give the size of the effect, so people can tell what matters from what doesn't.
- Trying something never changes the saved model unless you choose to keep it.
- Base and Compare sit along the foot of every page. Compare lists the open section's own input versions, then the
  scenarios. An input version is one building block; a scenario is the whole package.

### 2. You always know where you are

- The menu follows the money: Traffic, Costs, Assets, Pricing, then Results.
- Colour shows the direction. Inputs are slate blue and point into Results, which are teal. The rows and lists below
  take the same colour. Use background colour for this, not text colour.
- Three levels, always in the same places: section in the top bar, page in the row below, chart down the left side (a
  row of its own on narrower screens).
- Each page and each chart lives in one place, and a page's name appears once.
- A page opens on all its main charts. Pick one to open it beside what it affects.
- Home is a map of the model: boxes that lead into Prices, with one graph beside them.

### 3. Show it, don't explain it

- No introductions, captions, headline figures or summary sentences. If a method needs explaining, put it behind a
  small "i".
- Prefer pictures and figures to prose, and an icon to a label where the icon is clear.
- Plain words, not jargon.
- Short names on charts, never cut off with "…".
- Keep pages calm: no floating buttons or repeated controls, and rarely used settings folded away.

### 4. Charts are easy to compare

- Graphs start at zero in the vast majority of cases.
- Two charts side by side line up: title, plot, zero line, years and key.
- No names or values written beside lines. They go in the key underneath.
- Pricing periods are a subtle background shade.
- Units suit the size of the number (passengers in millions, to two decimals). Stacks run largest to smallest.
- Words never overlap or run off the chart.
- A small version of a chart must match the full one, or not be used.

### 5. Phone and desktop are each designed at their best

- Where the two pull apart, the best design for each screen beats keeping them the same.
- **Phone:** easy to see beats full detail. Two charts fit on one screen, the page doesn't wobble, charts have no boxes
  round them, and rows of buttons slide sideways instead of wrapping.
- **Desktop:** use the space. Show cause, effect and the numbers together, with words on buttons where there is room,
  rather than a stretched phone page.

### 6. Quick and familiar

- A model opens in under 10 seconds.
- On one kind of screen, the same thing looks and works the same on every page.
- Past layout decisions can be reopened if there is a better way.

## Comments

**What the app does today for cause and effect**

| You want to know | Today | Gap |
| --- | --- | --- |
| Forecast x or y, what happens to price? | Pick a version in Compare; the second chart can show the effect on price | The second chart starts on price, even where the asset base is the more direct effect |
| What does this project add? | Project price effects | None for projects |
| What does this piece of opex add? | Isolate, under the charts on Revenue and Prices | Hard to find, and not on Costs |
| What if opex grows at x%? | What if can move all opex up or down by a % | No growth rate by year |
| What if passengers grow 5%, then 4%? | What if, inside a fold | Hard to find, and not on Traffic |
| What happens to the asset base or depreciation? | Compare two versions, then choose that chart | What if shows only price, revenue, passengers and assets commissioned |

1. **Most of the working parts exist, but they sit in four places** (Compare, What if, Isolate, Project price effects).
   The biggest gain is bringing them to the page where the question comes up.
2. **"What does it add" and "what if it changes" are different sums.** One takes everything else away; the other holds
   everything else the same. The answers can differ slightly, so each needs a clear label.
3. **Effects don't always add up.** More passengers and a bigger capital plan together can move price by a different
   amount from the two added separately.

**Where principles pull against each other**

4. **Few words, but clear.** The buttons over a chart are icons on both screens. A phone has no hover to name them, and
   a computer has room for the words.
5. **Calm, but complete.** Assets has ten pages, against three to six in the other input and results sections. The
   phone menu is full, so a ninth section will not fit.

**Where the app or its documents don't match yet**

6. **"Key charts" is still used** in the share form and in the message after adding a chart, though the page is called
   Pack.
7. **Colours do more than one job.** Slate blue and teal now mean inputs and results, but both are also ordinary chart
   colours, and teal marks links. The compared scenario is purple, which you removed elsewhere.
8. **style.md is behind.** It still has a teal line under the active tab, prices that don't start at zero, and
   subtitles that explain dashed lines.
9. **A few long pages still scroll on a phone:** Project price effects, Return allowed and What changed.

**My choices, not yet confirmed by you**

10. Names: "Pricing" for the decisions section, "Overview" for the all-charts view, "Airline share of costs" and
    "Airline share of assets".
11. The compared scenario is purple, and the second chart on Prices is Revenue needed.
12. Home's six main boxes: Existing assets, Operating costs, Traffic, Capital plan, Asset base and Pricing options.

## Questions

1. **Which inputs should get "Try it", and in what order?** _My suggestion: passengers, opex, capital plan, return
   allowed, then depreciation (asset lives) and revaluation._
2. **Should the second chart start on the most direct effect?** _Suggestion: yes. Depreciation, Revaluation and
   Disposals would start on the asset base; Traffic, Costs and Capital plan on price._
3. **What should happen to a trial you like?** _Suggestion: "Keep" saves it as a scenario with a name. Otherwise it
   goes when you leave the model._
4. **Who comes first when needs clash?** You and other pricing specialists, or a board member or airline seeing it for
   the first time? _Suggestion: specialists in the app, newcomers in Pack and presentation mode._
5. **Which jargon is allowed?** Opex, capex and WACC are normal to specialists. _Suggestion: plain words in menus and
   titles, the technical term in the "i"._
6. **Is ten pages under Assets too many?** _Suggestion: group the detail (useful lives, remaining lives, revaluation,
   disposals) under Asset base._
7. **Which graphs may start above zero?** _Suggestion: only indexes and rates, where starting at zero would hide the
   change._
8. **Should slides and downloads follow these rules?** Today they keep fuller subtitles, because they are read away
   from the app. _Suggestion: keep that difference and write it down._
