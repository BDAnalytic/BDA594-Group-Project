# Patch notes: UI modernization, phase 2 (shared components)
Task TASK-010 · 2026-12-09

Phase 2 of `docs/UI_UX_MODERNIZATION_PLAN.md`: the shared pieces the later phases build on. These are feedback messages, the figure heading row, the modified badge and reset button, and the section navigation as a module any long page can use.

## For users
- The dashboard says "Loading data…" above the tabs while its files arrive, and holds each chart's place.
- If a data file fails to load, a message above the tabs names the file and offers a Try again button. Before, the only sign was a line at the bottom of the page.
- If one tab fails to draw, that tab shows a message with a Try again button. The filters keep their selection and the other tabs still work.
- The download button reports what it is doing: "Saving…", then "Saved" for four seconds. A failed save says so beside the button and stays until the next try. Screen readers hear the same result.
- The date fields and the Statistics threshold field have a darker edge, so the field is visible without relying on its text (3:1 against its surface).
- On phones, the Correlation charts' download button is full size. It was squeezed to about half its width before. Reset zoom now takes space only once a chart is zoomed.
- No number, chart, calculation, default or saved image changed.

## For editors
- `shared/feedback.js`: `stateMessage` and `showState` build the loading, info, empty, missing, partial and error messages; `announce` speaks to screen readers through one live region.
- `shared/controls.js`: `modifiedBadge` and `resetButton`. No page uses them yet; phase 3 puts them on the filter bar.
- `shared/section-nav.js`: the About page's contents list and section picker, moved without changes into a module that takes the page's own elements. `about/about.js` calls it.
- `shared/figure-export.js`: `figureHead` builds a figure's heading row and returns its tools group. The Correlation charts put Reset zoom in that group, beside the download button.
- `dashboard/app.js`: the load is its own function, so Try again can call it. Drawing a tab is wrapped so one failure stays in its tab.
- New tokens: `--info-text`, `--info-bg`, `--info-border`, `--control-border`, `--badge-size`, `--reset-size`.
- The `#status` line on every page has `role="status"`.

## Tests
- New `components.test.js`: the state messages and their roles, the live region, the badge and reset button, the figure heading row, a save that works and one that fails, and the section navigation on a page that is not the About page.
- New `dashboard-states.test.js`: loading, a data file that returns 503, a retry that works, and a tab that fails to draw.
- `palette.test.js` checks the two new color pairs for contrast. `page.test.js` follows the download button to its new place in the heading row.
- 434 of 434 pass on Node 26.

## Checked in a browser (headless Edge)
- Analytical fixtures: all 14 files are identical to the phase 0 baseline.
- Exports: all 49 sample figures save, as in the baseline.
- Screenshots at 360, 390, 768, 1024 and 1440 px in both themes: differences from the baseline are the San Francisco teal from phase 1, the darker field edges, and the Correlation heading row. The phone Correlation page is 6 px shorter at 390 px wide and 38 px shorter at 360 px.
- Loading, a failed load with a retry, and "Saved" beside the download button were each seen in both themes. This check found a missing constant on the "Saved" path, which the tests had not reached; it is fixed and now tested.

## Known limits
- On phones, a Correlation chart's heading can re-wrap when Reset zoom appears after a zoom.
- The pills' own borders are unchanged and still below 3:1 in light mode. They carry text, so they do not depend on the border.
- The export's caption strip, messages for a single figure inside a tab, and a failed map library load belong to phase 4.
- Not checked yet: keyboard and screen-reader passes, landscape and browser zoom.
