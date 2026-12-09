# Patch notes: Trends rolling averages drawn over the daily counts
Task TASK-008 · 2026-12-08

## For users
On the Trends tab, a rolling average no longer replaces the daily counts. It is drawn over them, in the same color and dash, so the noise and the trend show together.
The Rolling average pills are now None, 7-day, 28-day and Both. With Both, the 28-day line is the wider of the two averages.
While an average is on, a new Counts button appears beside the pills. Each click moves it to the next state:
- **Counts: Dimmed** (the start): the daily counts are faint and thin, beneath the full-strength averages.
- **Counts: Hidden:** only the averages are drawn, as before this change.
- **Counts: Emphasized:** the counts are full strength, and the averages faint and thin.

The button hides on the Week and Month periods, where there is no average, and comes back as it was left.
Hover keeps one row per line, with the averages beside the count: "San Diego · Violent: 14 (7-day 11.3 · 28-day 10.9)".
With Index to 100 on, a crime's counts and averages share one base, the first value of its longest average shown, so they stay on one scale.
The Include sum button is removed. With more than six crimes picked, the chart still falls back to one summed line per city, and those lines get the same counts and average treatment.

## For developers
`frontend/dashboard/trends.js`:
- `lineSeries` returns a `series` Map from `'counts'`, `7` or `28` to points, instead of one point list. `drawnKinds` decides which parts are drawn from the Rolling average pill and the Counts state.
- `SERIES_STYLES` holds each part's width, as a share of the line's own width (2 px for a crime, 3.5 px for a summed line), and whether it is faded (`opacity` 0.35).
- `chartTraces` builds one trace per part. Faded traces come first, so Plotly draws them beneath every full-strength line. One trace per line carries the hover row (as preformatted `customdata`) and the legend entry, and the others have `hoverinfo: 'skip'` and `showlegend: false`.
- Without an average, the traces and their `hovertemplate` are unchanged.
- Include sum is gone from `dashboard.html`, `plan` and `trendLines`, along with the Per crime "sum unavailable" note.

`frontend/dashboard.html` adds `button#trendCounts` after the Rolling average field. `#trendCounts[hidden] { display: none; }` in `dashboard/dashboard.css` takes it out of the row. The rule is scoped to that id, because `button.pill` sets `display: inline-flex`, and a general `button.pill[hidden]` rule would override the Correlation tab's Reset zoom button, which keeps its space while hidden.

`frontend-tests/trends.test.js` drops the Include sum tests, adapts the rolling average and indexing tests to the counts drawn under the averages, and adds a "Rolling average drawn over the counts" suite (6 tests) plus 3 more: summed lines with Both, a one-week summed line's marker, and end labels with an average.

## Checks
`node --test trends.test.js pills.test.js` in a `node:22-slim` container on a copy of the project: 47 passed, 0 failed.
`npm test` (whole frontend suite, same container): 400 passed, 1 failed. The failure is `about.test.js` "tells editors, in the content file, which bad values…": its pattern expects `\n` line endings, while `frontend/about-content.js` in this checkout has `\r\n`. The failure is unrelated to this change, and neither file was touched.

## Known gaps
Not checked in a browser: how the faded lines, widths and the button look in light and dark mode, and the real Plotly hover box. The tests use a Plotly stub.
The test data spans 14 days, so the 28-day average is only checked as empty there. Its values are checked through the same `trailingAverage` code as the 7-day average.
The About page's Trends description and the home page do not mention the Counts button.
