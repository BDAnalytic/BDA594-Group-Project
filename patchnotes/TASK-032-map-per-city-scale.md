# Patch notes: A per-city scale on the Map tab

## What changed

- **A Per-city scale toggle** sits beside Per-crime rows on the Map tab. It starts off, so the maps open as before: one quantile scale pooled across every city shown, so a shade means the same value in each city.
- **When it is on, each city gets its own scale.** Each panel's areas are split into quantile classes of that city's own values, and the panel shows its own legend between its note and its map. The shared legend above the panels is cleared. A shade then shows where an area ranks within its city. In Los Angeles, whose 21 LAPD areas all landed in the top shades of the shared scale, the differences between its areas now show.
- **The note says what changed:** with two or more cities showing, it explains that the same shade can mean different values in different cities, and how to compare them again. It replaces the count-mode caveat about LAPD areas and ZIPs, which is about comparing cities.
- **Per-crime rows follow it.** Each row keeps its own hue, and each of its maps gets its own scale and legend in place of the row's.
- **Saved maps** carry the legend of the map saved: its own city's under Per-city scale, otherwise its row's or the shared one.
- **The maps stay aligned.** Each panel now spans five shared grid rows (title, note, legend, map, area reader), each part on its own row, so the maps line up with legends of different lengths and when there is no legend.

## Files

- `dashboard.html`: the Per-city scale toggle.
- `dashboard/map.js`: the toggle's state, a legend in each panel, a scale per panel or per row in `paintRow`, and the notes.
- `dashboard/caption.js`: a saved map takes its panel's legend when it has one.
- `dashboard/dashboard.css`: the panel's fifth row, each part placed on its row, and the panel legend's spacing.
- `frontend/README.md`: the Map tab section describes the toggle.

## Tests

- `map-rows.test.js`: the toggle starts off with only the shared legend; on, each city's legend has its own quantile ranges and every area's shade matches its class; per-crime rows with it; turning it off restores the shared legend; a single city shown on its own scale.
- `exploration.test.js`: a saved map's caption carries its own city's legend under Per-city scale.
