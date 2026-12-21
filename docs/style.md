# aeroprice style guide

_Written 2026-12-11 from Michael's house style (the Altitude repo's `docs/STYLE.md`, its chart standards and its
PowerPoint template guide), reconciled with the chart house rules in
[graphing/catalogue.md C00](modules/graphing/catalogue.md#c00-rules-every-chart-follows). The tokens live in
`src/app/theme.ts` (charts) and the custom properties at the top of `src/app/styles.css` (page)._

The look should feel calm, warm and professional, more like a good financial paper than a dashboard: one accent
colour, plenty of space, thin rules instead of heavy boxes. Where this guide and C00 differ, the table in section 6
says which wins and why.

---

## 1. Colours

### Page and text

| Name | Hex | Use |
| --- | --- | --- |
| Off-black | `#222326` | Headings, chart titles, primary buttons, zero lines |
| Body | `#3B3D41` | Body text, legend text |
| Muted | `#64676C` | Subtitles, hints, axis labels, source lines |
| Teal | `#0E6B6B` | The one accent: links, the active tab, selected chips, focus rings |
| Paper | `#FAFAF8` | Page background |
| White | `#FFFFFF` | Panels, cards, image backgrounds |
| Rule | `#DCD6CB` | Panel borders, table rules, tooltip border |
| Soft rule | `#E6E3DD` | Chart gridlines, light dividers |
| Axis | `#C9C5BC` | The x axis line, input and chip outlines |
| Tan | `#F6F0E6` | Callouts, quiet panels, table headers |

- No pure black text. Off-black on light backgrounds; white only on a filled teal or off-black button.
- One accent per page or chart. Teal is the default.
- Status colours stay muted: error brick `#B23A3A`, warning ochre `#9A5A12`, success teal.

### Chart series, in order

| Order | Name | Hex | Typical use |
| --- | --- | --- | --- |
| 1 | Navy | `#12243D` | Main series |
| 2 | Teal | `#0E6B6B` | Second series, or the highlighted one |
| 3 | Ochre | `#C8781E` | Comparison series |
| 4 | Slate blue | `#6C8EBF` | Fourth series |
| 5 | Olive | `#7E8C3A` | Fifth series |
| 6 | Mauve | `#9B5C7E` | Sixth series |
| 7 | Light teal | `#5FA19C` | Seventh series (aeroprice needs eight) |
| 8 | Sand | `#E4B984` | Eighth series |
| Other | Warm grey | `#8A8781` | "Other", totals, anything in the background |
| Flag | Brick | `#B23A3A` | Only to flag a problem (a failed check, a breach). Never a normal series. |

**Class groups** keep one colour in every chart (GRA-007): Terminal navy, Airfield teal, Commercial ochre,
Landside slate, Utilities olive, Corporate mauve. Other series take the colours left over, in order.

**Tints** for areas and bands, instead of the line colour at low opacity: navy `#D5DBE4`, teal `#CFE3E1`, slate
`#DCE5F1`, ochre `#F3DFC7`; shaded periods tan `#EFE8DC`.

**Background greys** (for example end points no charge recovers): `#B8B4AC`, `#D6D2CA`, `#8A8781`, `#E6E3DD`.

**Sequential** (one measure, low to high): `#E3EFEE`, `#A9CFCC`, `#5FA19C`, `#0E6B6B`, `#0A4646`.
**Diverging** (below and above a midpoint): `#C8781E`, `#E4B984`, `#EFEDE8`, `#7FB5B0`, `#0E6B6B`.

---

## 2. Fonts

| Use | Font | Fallback |
| --- | --- | --- |
| Headings and chart titles | **Inter Tight**, semibold (600) | Inter, Arial |
| Body, labels, tables, chart text | **Inter**, regular (400) and semibold (600) | Arial |
| Word, PowerPoint and Excel files made by hand from aeroprice output | **Aptos** | Arial |

- Inter and Inter Tight are bundled with the app (`src/app/fonts/`, SIL Open Font License), so nothing is fetched
  from outside and the CSP stays `default-src 'self'`.
- PNG and SVG chart images use Inter even when pasted into PowerPoint, so they match the page.
- No serif fonts.
- Numbers in tables use tabular figures (`font-variant-numeric: tabular-nums`) so columns line up.
- Page sizes: body 14px, section headings 16 to 18px, small print 12 to 13px. The app is a working tool, so it uses
  smaller sizes than a published page.

---

## 3. Charts

### Layout, top to bottom

1. **Title.** Inter Tight, semibold, off-black. Say plainly what the chart shows ("What's in the price"), not a
   finding and not a table name.
2. **Subtitle.** Inter, muted. Unit, scope, versions, filters, and what dashed or hatched means (GRA-015).
3. **The chart.**
4. **Legend** below the plot, horizontal, no box (C00).
5. **Source line** on images: muted, small, "Source: aeroprice, file, engine version, date" (GRA-016).

### Marks

- **Lines:** 2px; 2.5px for the chosen version. Solid. A baseline is thinner (1.5px), dashed, in the series' own
  colour and out of the legend (GRA-008).
- **Bars:** no outline and square corners (as in a PowerPoint chart); stacked layers are separated by a 1px white
  edge. Gap between bars about 20% of the bar width on time series (C00), so a ten-year stack reads as one block.
  Negative bars keep their own fill (GRA-006).
- **Areas:** filled with the series colour; stacked layers have a 1px white edge.
- **Markers:** none on long series; small dots only when there are few points.
- **Totals** on stacked bars: muted, small, above the stack.

### Axes and grid

- Gridlines: horizontal only, 1px soft rule `#E6E3DD`. No vertical gridlines.
- Axis line: the x axis only, 1px `#C9C5BC`. No y-axis line.
- Tick labels: Inter, muted. One unit per axis, named in the subtitle and scaled from the largest tick (C00).
- Levels (dollars, volumes) start at zero; rates, prices per unit and indexes fit the data.

### Background, size, hover

- On the page the chart sits on a white panel. Images are white `#FFFFFF`.
- Shape on the page (GRA-SIZE-001 to 004). Charts along years (price paths, passengers, opex, capex) are drawn at
  16:9: the height follows the width, so the lines slope at about 45 degrees and changes are easy to read. The height
  stops at 70% of the window (never under 240 px), and a chart that would then be wider than 2:1 is drawn narrower and
  centred rather than as a flat strip. Horizontal bars take their height from their rows (one per project, pool or
  category) and fill the width. Phones keep their own taller charts (GRA-PHONE). The `chart_style` file can change
  both ratios with `Screen,Charts,<ratio>` and `Screen,Widest,<ratio>` rows.
- Ratios for slides: about 16:9 for a full-width chart, 4:3 to 3:2 for a chart beside bullet points (half the slide).
- Image presets: PowerPoint chart boxes first (full width, two-thirds, half, third, at 96 px per inch; GRA-021), then 1600 × 900 for slides and 1200 × 750 for documents (GRA-016).
- Hover label: white background, 1px rule `#DCD6CB` border, Inter 12px off-black text.

### For PowerPoint

Charts copied into a deck should drop into the 16:9 template's panels (`1×1`, `2×1`, `2×2`, `3×1`) without editing:

- Pick the PowerPoint preset for the panel: full width for `1×1`, two-thirds beside a text column, half for `2×1` and
  `2×2`, third for `3×1`. The image is inserted at the panel's size, with text at the deck's chart size, and leaves
  the title to the panel heading (tick "Title in image" to keep it). Images never include the toolbar or a slider.
- Keep panel titles, subtitles, units and periods parallel when charts sit side by side.
- One emphasis per chart: a highlighted series or one key number.
- The slide title states the takeaway; the chart title stays descriptive.

---

## 4. Page

- Paper background, white panels with a 1px rule border and 8px corners, no shadows.
- Tabs: the active tab is underlined in teal; others are body colour.
- Primary button: filled off-black with white text. Other buttons: white with a 1px axis-grey outline.
- Selected chips: filled teal tint `#CFE3E1` with a teal outline.
- Links are teal.

---

## 5. Writing

- Plain English, short sentences, no jargon.
- Always give units, written out in subtitles ("$m, nominal").
- Dates: "2 October 2026", or "FY27" on axes.
- Thousands separators; "%" with no space.

---

## 6. Reconciled with C00

| Point | House style says | C00 said | aeroprice uses |
| --- | --- | --- | --- |
| Font | Inter / Inter Tight | Arial | Inter, bundled, Arial fallback. xlsx exports keep Excel's default font. |
| Gridlines | Horizontal, soft rule | None | Horizontal soft gridlines, no y-axis line. The newer house style wins. |
| Bar gap | 30% of bar width | About 20% | 20%, so long stacks read as one block. |
| Legend | Direct labels for up to four lines | Legend below | Legend below for now. Direct labels are a possible follow-up. |
| Series colours | Navy, teal, ochre, slate, olive, mauve | Eight fixed colours | The house colours plus light teal and sand to make eight. |
| Faded other versions | Tints, not opacity | Faded bars | Faded bars (45%) for now, so each version keeps its series colour. |
| Negative bars, baseline, units, "Other" | Not covered | C00 rules | Unchanged. |

---

## 7. Presentation mode: the airport's own look

When a model is shown to others (Present on the top bar, UI-PRES-001), the airport's look replaces the house style
on the page frame only: the top bar takes the airport's main colour, with white or near-black text (whichever has
the better contrast), and its logo and name replace "aeroprice"; links, active tabs and highlights take its accent
colour. Charts keep the house series colours, so versions and series read the same in every pack, unless the model's `chart_style` input file sets its own (GRA-STYLE-002). The look is set on
the Settings page and kept in the save file (UI-PRES-002, STO-PRES-001).
