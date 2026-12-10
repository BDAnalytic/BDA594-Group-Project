# Patch notes: UI modernization, phase 4 (dashboard tabs)
Task TASK-012 · 2026-12-09

Phase 4 of `docs/UI_UX_MODERNIZATION_PLAN.md`: all five tabs brought onto the shared components, linked exploration between Correlation and the Map (D10), explanations beside the methods, and saved figures that carry their own context.

## For users
- **Each tab shows what you changed on it.** Trends, Correlation and Statistics have a blue count of their own settings that differ from the defaults, and a button that puts that tab's settings back. It never touches the filters, and Reset filters never touches a tab's settings. Compare and Map each have a single switch and no reset.
- **Correlation says why Measure does nothing there.** While Correlation is open, the Measure filter shows "Per 100,000 residents", is disabled, and a line explains that Correlation always uses rates. Your own choice comes back on every other tab.
- **Mark a place on Correlation and find it on the Map, or the other way round.** Click a point or a map area. The point gets a ring, the area a heavy outline, and both tabs name the place with a button to open the other tab and a Clear selection button. Marking is emphasis only: no filter, total, shade, trend line or ρ changes. It is one place at a time, lasts until cleared or the page is reloaded, and is not stored.
- **Plain-language explanations.** Statistics, Correlation and Trends each have a closed "How to read…" block for their measures, linking to the methodology on the About page.
- **Compare points to Trends** for the same selection through time.
- **Saved dashboard figures have a caption** above the picture: the figure's name, the cities, crimes and dates, the months a map or Correlation chart covers, the figure's note, the LA undercount warning when it applies, and a map's color key with units.
- **One broken figure no longer blanks a tab.** On Compare and Statistics a figure that fails says so in its place and the rest still draw. If the charting or map library did not load, the tab says that and offers a reload.

## Deliberate changes to saved images
- Dashboard PNGs are taller than before by the height of the caption (up to about 1.9 inches for a map with a long note). Width (1950 px), 300 dpi tag, file names and the picture below the caption are unchanged. This was approved in phase 0.
- Figures on the Recommendations page are unchanged.

## For editors
- `dashboard/selection.js` (new): the marked place, its listeners and the line that names it.
- `dashboard/caption.js` (new): builds a figure's caption from the page as it stands.
- `shared/figure-export.js`: `setFigureCaption` and `withCaption`.
- `shared/controls.js`: `settingsSummary`. `shared/feedback.js`: `drawParts`.
- `dashboard/filters.js`: `lockMeasure`. `dashboard/app.js`: locks Measure per tab, redraws Map and Correlation when the mark changes, handles `data-open-tab` links, and reports a missing library.
- `dashboard/correlation.js`: points carry an `id` (ZIP or LAPD area name); the ring is one extra trace added after ρ and the trend line are worked out. `dashboard/map.js`: areas are clickable; `showSelectedArea`.
- `frontend-tests/helpers/leaflet-stub.js`: areas record click handlers, and the map counts `panTo`.

## Tests
- New `exploration.test.js` (23 tests): each tab's count and reset and their scope; the Measure lock and the kept preference; marking from the map and from a chart, with shades, total, points and ρ unchanged; the links between tabs; the explanation blocks; one figure failing; a missing library; caption contents.
- 495 of 495 pass on Node 26.

## Checked in a browser (headless Edge)
- Analytical fixtures against the phase 0 baseline: no chart value, total or table row differs. The only differences are the new buttons and notes, and the Measure pills on Correlation (now showing the rate, disabled).
- Exports: all 49 sample figures save, with the same names, widths and dpi; dashboard figures are taller by their caption.
- At 1440 × 900 (dark) and 390 × 844 (light): marking a point, opening the map from it, clearing, and marking an area, with no console errors.

## Not done in this phase
- The marked area cannot yet be chosen from the keyboard on the map; map keyboard access is phase 6.
