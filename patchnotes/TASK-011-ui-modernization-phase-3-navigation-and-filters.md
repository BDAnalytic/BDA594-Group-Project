# Patch notes: UI modernization, phase 3 (navigation and filters)
Task TASK-011 · 2026-12-09

Phase 3 of `docs/UI_UX_MODERNIZATION_PLAN.md`: decisions D01 (hybrid layout), D02 (adaptive toolbar), D03 (hierarchical filters), D04 (indicators and resets), D09 (adaptive navigation) and D19 (stateless analysis), plus the link format that D10 builds on in phase 4.

## For users
- **Page links stay in reach.** Once the banner scrolls away, a slim row at the top of the window shows Home, Dashboard, Lessons & Recommendations and About us, on all four pages.
- **Filters stay in reach.** Scroll down the dashboard and the filter bar docks under the page links as one line: the selection and offense total, and a Show filters button. The tabs stay just below it. Scroll back up and the bar is open in its place again.
- **You can pin it either way.** Show filters or Hide filters keeps the bar as you set it while you scroll. Follow scrolling hands it back to automatic. Escape closes the bar when it is open over the charts.
- **Categories are folded.** Cities, measure, dates and crime groups are always shown. The 16 categories are under a Category button that says how many are picked. A group pill still shows pressed, half-pressed or off.
- **You can see what you changed.** A blue count shows how many of the four filter settings differ from their defaults. Each changed setting has its own Reset, and Reset filters puts all four back. Resets leave the open tab, each tab's own controls and the bar's open or closed state alone.
- **The LA warning is always shown.** The docked line carries it in short form: "LA's Society and Other numbers undercount."
- **Links can set filters.** For example `dashboard.html?cities=LA&crimes=Violent&measure=rate#trends`. A message above the tabs says what the link set, and names anything in it the data does not have.
- **Nothing is remembered but the theme.** A reload or a new visit starts from the default filters, the Compare tab and the open bar.
- No number, chart, calculation, default or saved image changed.

## For editors
- `dashboard/toolbar.js` (new): the bar's states. `nextToolbarState` is the whole rule set in one function; the rest measures the scroll position and paints the result.
- `dashboard/link.js` (new): `readLink` checks a link's query against the data, and `dashboardLink` writes one.
- `dashboard/filters.js`: records the defaults and adds `changedFilters`, `resetFilters` and `setFilters`. `FILTER_SETTINGS` documents what counts as one changed setting.
- `dashboard/app.js`: sets up the toolbar, applies a link after the data loads, and draws once either way.
- `shared/banner.js`: builds the fixed row of page links and shows it while the banner is out of view.
- `dashboard.html`: the filter bar sits in a `#filterDock` that keeps its place; its controls are in `#filterPanel`; the Category label is a button.
- New tokens: `--site-nav-height` (0 in windows under 560 px tall), `--site-nav-size`, `--motion-panel`.
- The About page's sticky contents list, section picker and anchor offsets start below `--site-nav-height`.
- Each tab panel is its own stacking context, so Leaflet's and Plotly's layers stay under the sticky bars.

## Tests
- New `filter-toolbar.test.js`: the toolbar's rules; a fresh visit; the folded categories; the count of changed filters; each reset and its scope; the short LA note; opening, closing, docking and Escape; nothing stored.
- New `link.test.js`: every part of a link, right and wrong, and a written link that reads back the same.
- New `dashboard-link.test.js`: the dashboard opened from a link with one wrong value.
- `banner.test.js`: the row of page links on every page, hidden until the banner leaves.
- `about.test.js` and `tokens.test.js` follow the new anchor offset and the properties the toolbar sets.
- 472 of 472 pass on Node 26.

## Checked in a browser (headless Edge)
- Analytical fixtures: all 14 files are identical to the phase 0 baseline.
- Exports: all 49 sample figures save.
- At 1440 × 900, 390 × 844 and 844 × 390: docking moves the page content by 0 px; a slow scroll down and back up docks once and undocks once; opening, changing two filters, Escape, Reset filters and Follow scrolling each leave the expected state; the dashboard does not scroll sideways; storage holds only the theme.
- The bar does not dock while the keyboard is on a date field, and docks once it leaves.
- A link with a wrong city and dates past the data sets the rest and says so; the plain address afterwards opens on the defaults.
- About page jumps land 44 px lower than before at every width, which is the height of the page links.
- Dashboard screenshots differ from the baseline as intended (shorter filter bar). The other pages differ only by the phase 1 teal.

## Known limits
- The modified count and resets cover the four global filters. Each tab's own controls (Trends, Map, Correlation, Compare, Statistics) get theirs in phase 4, when each tab is revised.
- With the default selection the docked bar is two lines, because the LA warning applies. With the page links and tabs, the sticky stack is about 180 px tall on a desktop and on a phone held upright.
- The open docked bar covers most of a phone's screen; it scrolls inside itself and Hide filters is at its top.
- Opening `about.html#section` on a phone can land above or below the section, because content above it is still being laid out. This was so before this phase and is left for phase 6.
- The tabs take Tab and Enter, not arrow keys. Keyboard and screen-reader passes are phase 6.
- The docked bar and page links need a scrolling window. In an embedded frame sized to the whole page, the bar stays in its place, open.
