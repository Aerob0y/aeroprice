# aeroprice design principles

_Draft for Michael to review, 31 December 2026. Drawn from his decisions since 11 December. Where a later decision
replaced an earlier one, only the later one is here. Exact colours, fonts and sizes are in [style.md](style.md); the
tested rules are in the [UI spec](modules/ui/spec.md)._

**In one line:** clean and intuitive, works on a phone, and always leads back to the price.

## Principles

### 1. Everything leads back to price

- People are always comparing, and what they want to know is the effect on price.
- An open chart has room for a second one beside it, showing prices unless you choose something else.
- One scenario choice, Base and Compare, sits along the foot of every page.
- Compare lists the open section's own input versions, then the scenarios. Input versions are the building blocks;
  a scenario is the whole package.
- Looking never changes the model. Scenarios are edited in one place only.

### 2. You always know where you are

- The menu follows the money: Traffic, Costs, Assets, Pricing, then Results.
- Colour shows the direction. Inputs are slate blue and point into Results, which are teal. The rows and lists below
  take the same colour. Use background colour for this, not text colour.
- Three levels, always in the same places: section in the top bar, page in the row below, chart down the left side (a
  row of its own on narrower screens).
- Each page and each chart lives in one place, and a page's name appears once.
- A section page opens on all its main charts. Pick one to open it beside the price.
- Home is a map of the model: boxes that lead into Prices, with one graph beside them.

### 3. Show it, don't explain it

- No introductions, captions, headline figures or summary sentences. If a method needs explaining, put it behind a
  small "i".
- Prefer pictures and figures to prose, and an icon to a label where the icon is clear.
- Plain words, not jargon.
- Short names on charts, never cut off with "…".
- Keep pages calm: no floating buttons or repeated controls, and rarely used settings folded away.

### 4. Charts are easy to compare

- Two charts side by side line up: title, plot, zero line, years and key.
- No names or values written beside lines. They go in the key underneath.
- Pricing periods are a subtle background shade.
- Units suit the size of the number (passengers in millions, to two decimals). Stacks run largest to smallest.
- Words never overlap or run off the chart.
- A small version of a chart must match the full one, or not be used.

### 5. The phone is designed for, not squeezed into

- Easy to see beats full detail.
- Two charts fit on one screen, and the page doesn't wobble.
- No boxes round charts. Bands of background colour give them more room.
- Rows of buttons and the key slide sideways instead of wrapping.

### 6. Quick and consistent

- A model opens in under 10 seconds.
- The same thing looks and works the same on every page: same card sizes, same buttons, same order.
- Past layout decisions can be reopened if there is a better way.

## Comments

**Where principles pull against each other**

1. **Price always in view, but not on a page's first view.** The all-charts view has no price graph, so most pages now
   open without it. That was your choice on 29 December, but it is the main exception to principle 1.
2. **Few words, but clear.** The buttons over a chart are icons, named only when you hover. A phone has no hover, so
   a new user there has to guess.
3. **Calm, but complete.** Assets has ten pages, against three to six in the other input and results sections. The
   phone menu is full, so a ninth section will not fit.
4. **Start at zero, but show the difference.** Price graphs start at zero, which is honest and lines up, but it
   flattens small gaps between scenarios.

**Where the app or its documents don't match yet**

5. **"Key charts" is still used** in the share form and in the message after adding a chart, though the page is called
   Pack.
6. **Colours do more than one job.** Slate blue and teal now mean inputs and results, but both are also ordinary chart
   colours, and teal marks links. The compared scenario is purple, which you removed elsewhere.
7. **style.md is behind.** It still has a teal line under the active tab, prices that don't start at zero, and
   subtitles that explain dashed lines.
8. **A few long pages still scroll on a phone:** Project price effects, Return allowed and What changed.

**My choices, not yet confirmed by you**

9. Names: "Pricing" for the decisions section, "Overview" for the all-charts view, "Airline share of costs" and
   "Airline share of assets".
10. Price graphs start at zero, the compared scenario is purple, and the second chart on Prices is Revenue needed.
11. Home's six main boxes: Existing assets, Operating costs, Traffic, Capital plan, Asset base and Pricing options.

## Questions

1. **Who comes first when needs clash?** You and other pricing specialists, or a board member or airline seeing it for
   the first time? This settles most of the others. _My suggestion: specialists in the app, newcomers in Pack and
   presentation mode._
2. **Should the all-charts view show price too?** _Suggestion: yes, as the last chart, so principle 1 has no exception._
3. **Should price graphs always start at zero?** _Suggestion: yes, and use the Difference view for small gaps._
4. **Which jargon is allowed?** Opex, capex and WACC are normal to specialists. _Suggestion: plain words in menus and
   titles, the technical term in the "i"._
5. **Is ten pages under Assets too many?** _Suggestion: group the detail (useful lives, remaining lives, revaluation,
   disposals) under Asset base._
6. **Should slides and downloads follow these rules?** Today they keep fuller subtitles, because they are read away
   from the app. _Suggestion: keep that difference and write it down._
7. **Is anything missing or overstated?** Some of these came from a single comment about one page, and I have treated
   them as general.
