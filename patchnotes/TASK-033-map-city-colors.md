# Patch notes: A color per city on the maps, and crime rows that appear by themselves

## What changed

- **Each city has its own map color,** the one it has on every other chart: blue for Los Angeles, orange for San Diego, teal for San Francisco, light for few offenses and dark for many. A dot beside each map's title matches.
- **The shared legend shows all the colors.** Each range has a swatch per city shown, so the same depth of shade still means the same value in every city. Under Per-city scale, each map's legend is in its own color.
- **Per-crime rows appear by themselves.** The Per-crime rows button is gone. Picking two or three crimes (a whole group counts as one) adds a row of maps for each below the top row. One crime shows no row, since it would repeat the top row, and four or more show none, as there is no room for them.
- **Crime rows use the city colors too,** in place of the purple, green and amber they had. Each row's title says which crime it is.
- **Saved maps** carry the legend swatches of their own city's color.

## Files

- `dashboard.html`: the Per-crime rows button is removed.
- `dashboard/map.js`: shading by city, a legend with a swatch per city, and rows shown for two or three crimes.
- `dashboard/caption.js`: a saved map picks its city's swatch from a shared legend.
- `dashboard/dashboard.css`: the title dots and the side-by-side swatches.
- `shared/display.js`: `cityRamp` replaces the blue ramp and the row hues.
- `shared/tokens.css`: `--sequential-1` to `-7` and `--map-row-1` to `-3` are removed.
- `frontend/README.md`: the color table and the Map tab section.

## Tests

- `map-rows.test.js`: no rows with All or one crime; rows for two and three; each city's color the same in every row, in both themes; rows hidden above three and restored.
- `map.test.js`: a swatch per city in the legend; no rows button.
- `palette.test.js`: each city's ramp gets darker at every step in both themes.
- `page.test.js`: every area's shade matches its own city's swatch.
