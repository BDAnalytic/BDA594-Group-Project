# Patch notes: chart label spacing
Task TASK-020 · 2026-12-09

## For users
- **Every chart spaces its labels the same way.** Legends, axis titles, panel headings and the Day of week grid's color bar all stand 18 px from the plot, the distance the Crime mix's city names already kept. Tick labels stay close to their axis; axis titles stand 18 px beyond them. Before, these gaps ranged from 1 to 51 px.
- **Offenses by category's category names stand 18 px off their bars**, like the Crime mix's city names.
- **Chart text is larger on every chart:** tick labels, legends and headings are 14 px (were 12; the Statistics legend was 11) and axis titles 16 px (were 14; the Statistics titles were 11 and 12).
- **The Lorenz curve's legend is above the plot**, like every other legend, instead of under the axis title. The box plot beside it has the same height and top margin, so the two plots line up.
- **Stacked panels** on Trends and the Day of week grid sit a fixed distance apart, so each heading reads as belonging to the panel below it.
- No data, number or wording changed.

## For editors
- `CHART_FONT_SIZE` (14) and the axis title size (16) in `shared/display.js`; `baseLayout` and `drawChart` apply them, so no chart sets its own text size.
- `LABEL_GAP`, `HEADING_HEIGHT`, `legendAbove(plotHeight, extra, over)` and `headingAbove(text, top, color)` in `shared/display.js`.
- `drawChart` gives every axis title its standoff and turns on automargin for it; after drawing, it measures the legend and the titles and moves them to `LABEL_GAP` exactly (one or two `Plotly.relayout` calls; skipped for a chart that isn't showing).
- Panel gaps are in px: `PANEL_GAP_PX` in `dashboard/trends.js`, `GRID_PANEL_GAP_PX` in `dashboard/compare.js`.
