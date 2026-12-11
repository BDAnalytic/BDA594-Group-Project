# Patch notes: UI modernization, phase 6 (responsive and accessibility)
Task TASK-014 · 2026-12-09

Phase 6 of `docs/UI_UX_MODERNIZATION_PLAN.md`: decisions D12 (responsive composition) and D13 (motion), and section 5.7 (accessibility). Every page was audited at six window sizes; what the audit found was fixed, and what was not tested is listed at the end.

## For users
- **The About page no longer slides sideways on phones.** It was 39 to 65 px wider than the screen.
- **A link to a section of the About page lands on that section on phones.** The heading could end up under the section picker, and the picker could name the section before.
- **Dashboard tabs work with the arrow keys** (Left, Right, Home, End).
- **The Statistics records table sorts from the keyboard.** Each column heading is a button.
- **Maps can be read without a mouse.** A picker under each map lists its areas by name; picking one shows its values as text and marks it, as a click does.
- **The scorecard on the Recommendations page fits a phone**: one block per question, with each city's answer on its own line.
- **Every box that scrolls sideways can be reached and scrolled with the keyboard.**
- **Every field and picker shows a focus ring**, including the date fields.
- **Small text on the Statistics cards is easier to read.** The unit beside each total and the peak-day line were too pale for their size.
- **A phone on its side keeps more room for charts.** The tabs scroll away with the page there; the filter line stays.
- **Small links are easier to tap**: the source numbers in the events table and the links under the About limitations.

## What was checked, and how
Headless Edge, the four pages and all five dashboard tabs.

| Window | Sideways scroll | Controls under 24 px | axe-core (WCAG 2.2 A and AA) | Console errors |
|---|---|---|---|---|
| 360 × 740 | none | none | not run at this size | none |
| 390 × 844, light and dark | none | none | no findings | none |
| 768 × 1024 | none | none | not run at this size | none |
| 1024 × 768 | none | none | not run at this size | none |
| 1440 × 900, light and dark | none | none | no findings | none |
| 844 × 390 (phone on its side) | none | none | not run at this size | none |

Before the fixes the same audit found: sideways scroll on About at 360 and 390 px; low contrast on 6 pieces of Statistics card text; 5 scrolling boxes the keyboard could not reach; 12 links closer together than 24 px; one 20 px button.

Also checked in the browser:
- Keyboard: arrow keys across the tabs, wrapping; Enter and Space on a sort button; Tab through the first 70 stops of the dashboard with a focus ring on every one.
- Map reader: picking a ZIP shows its values and marks it on the map and in the selection line.
- Arriving at `about.html#methodology`, `#data-sources`, `#limitations` and `#personnel` at 390 px and 1440 px: the heading is clear of the sticky bars and the right section is marked.
- Reduce motion on: no element on any page has a running transition or animation.
- Sticky layers: 86 of 390 px on a phone on its side once scrolled (137 before).
- Speed, median of 5 loads against the phase 0 baseline on the same machine: no page loads slower (dashboard ready in about 1.5 s against 1.9 s), and no filter or tab change takes longer than before (all under about 100 ms). These are local measurements and vary by a few tens of milliseconds between runs.
- Dashboard fixtures are identical to phase 5. All 49 sample exports save.

## Deliberate changes to note
- `--peak` is gone; the peak-day line uses `--danger`, which is dark enough for small text.
- The Statistics unit text is neutral, not the city color. The large total beside it keeps the city color.
- Saved images: the Statistics records table is 12 px taller and the events table about 10% taller, from the larger sort and source-link targets.
- The About layout's narrow-screen column is `minmax(0, 1fr)`, and its section picker bleeds by 8 px, not 12.

## For editors
- `dashboard/app.js`: tab key handling and `tabIndex`. `dashboard/statistics.js`: `.sort-button` inside each sortable heading.
- `dashboard/map.js`: the area reader in `createPanel`, filled in `paintPanel`; a map panel now spans four grid rows.
- `shared/section-nav.js`: `keepLanding` scrolls to the address's section again each time the page's height changes in the first 4 seconds, and stops when the reader scrolls.
- `recommendations.js`: table roles and `data-city` on scorecard cells; scroll boxes get `tabindex`, `role="region"` and a name.
- `shared/base.css`: one focus ring rule for fields and pickers.

## Tests
- `exploration.test.js`: tab order and arrow keys; sort buttons and `aria-sort`; the map reader's list, values, marking and clearing.
- `recommendations.test.js`: scorecard roles and city names; every scrolling box focusable and named.
- `components.test.js`: an arrival by address is held while the page settles and released when the reader scrolls.
- 522 of 522 pass on Node 26.

## Not tested, and known limits
- No one used a real screen reader (NVDA, JAWS, VoiceOver) or a real phone. The checks above are automated or scripted; they do not amount to a WCAG conformance claim.
- Browser zoom was covered only through the narrow window sizes, which lay the page out the same way; text-only zoom was not tried.
- Only Edge (Chromium) was used. Safari and Firefox were not.
- Tritanopia: the Los Angeles blue and San Francisco teal remain close, as recorded in phase 1. Charts name their cities in text as well.
- The map areas themselves are still not focusable; the picker under each map is the keyboard route.
- Plotly charts have no text alternative beyond their notes, hover text and, on Statistics, the records table and CSV.
- The About page's table of contents is still 30 px, as before this work.
