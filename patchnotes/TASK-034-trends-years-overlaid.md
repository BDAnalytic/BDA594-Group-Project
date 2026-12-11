# Patch notes: Years overlaid on the Trends tab

## What changed

- **A fourth Plot type, Years overlaid.** Each year is its own line on a January to December axis, one panel per city, so the same season can be compared across years.
- **City shades.** The lines are shades of each city's color: older years lighter, the newest darkest and thickest (in dark mode, older years fade into the background and the newest is brightest). A key above names the years; clicking one hides or shows it in every panel.
- **Crimes: Added together or Separate panels.** With two or three crimes picked, they can be summed per city or given a panel per city and crime. With four or more they are added together, and a note says why.
- **Y axis: Offenses or % of year's average.** The percentage view measures each year against its own average day, which sets aside the years' different levels so the seasonal shape stands out. A dashed line marks 100%.
- **Rolling average: 28-day (the start) or 7-day.** Period, Counts and Index don't apply and are hidden.
- **The last 30 days are dotted,** because late reports may still be missing from them, and they are left out of that year's average.
- **The y axes fit the data** instead of starting at 0, which would flatten the seasonal rise and fall out of sight. The note says so.

## Files

- `dashboard/trends-years.js` (new): the view's panels, lines, hover card and note.
- `dashboard/series.js` (new): the daily values and rolling average, moved from `trends.js` so both use them.
- `dashboard/trends.js`: the fourth pill, the view's controls and layout, and the panel stacking shared with the other plot types.
- `dashboard.html`: the three new control groups and the explanation under the chart.
- `shared/display.js`: `yearShade`.
- `frontend/README.md`: the Trends section.

## Tests

- `trends-years.test.js` (new): panels and axis, leap days, shades and key, the dotted days, the percentage view, the 7-day option, the date filter, the hover card, added and separate crimes, the controls shown, and settings and Reset.
- `trends.test.js`: Years overlaid stays available when more than six crimes are picked.
