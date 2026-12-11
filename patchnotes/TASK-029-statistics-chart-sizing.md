# Patch notes: A square Lorenz plot, and the Statistics charts' look in tokens

## What changed

- **The Lorenz plot is square.** The Daily offense distribution and Cumulative concentration charts share a height, now set from their width so the Lorenz plot comes out as tall as it is wide. Both its axes run 0 to 100%, so the dashed line of equal days now runs at 45 degrees and the gap between it and each city's curve, which the Gini measures, is drawn true. Before, the plot was about twice as wide as tall, which flattened that gap.
- **The box plot is taller with it.** At a 1280 px window the charts grow from 360 px to about 650 px, so the boxes, whiskers and outlier days get nearly twice the room.
- **The two plots line up.** Side by side, both charts keep room for the Lorenz key (as many lines as it takes) and its x axis title, so their plots start and end at the same height. Stacked on a narrow screen, the box plot drops that room.
- **Within bounds.** The height stays between 360 and 680 px. Where the square would be taller, as when the charts stack across a wide screen, the Lorenz plot stays square and narrows, centered. A resize that changes the width draws the charts again.
- **In tokens.css** (the dashboard block, under the Statistics tab's sizes): `--dashboard-stats-chart-min-height`, `--dashboard-stats-chart-max-height`, `--dashboard-stats-box-point-size`, `--dashboard-stats-box-point-opacity`, `--dashboard-stats-box-line-width`, `--dashboard-stats-lorenz-line-width` and `--dashboard-stats-equal-line-width`. `statistics.js` reads them when it draws.
- **The dashed line's color is a token**, `--chart-reference`, in light and dark, with the same colors as before. It was the one chart color written as raw hex in the script; `display.js` now holds it with the other chart colors.

## Files

- `shared/tokens.css`: the Statistics chart tokens, and `--chart-reference` for both themes.
- `shared/display.js`: `reference` in each theme, named for `--chart-reference`.
- `dashboard/statistics.js`: `chartTokens` reads the tokens; `chartMargin` and `squareChartHeight` size the charts; the Lorenz y axis is locked to its x axis; a resize observer draws the charts again when their width calls for another height.
- `frontend/README.md`: the Statistics section describes the sizing and the tokens.

## Tests

- `statistics.test.js`: the square height and its bounds, the key's lines, both charts at one height and margin, the stacked box plot keeping its plot size, and the marks styled from the tokens, including tokens changed on the page.
