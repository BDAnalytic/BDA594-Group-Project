# Patch notes: bar chart refinements
Task TASK-018 · 2026-12-09

## For users
- **Every bar has four rounded corners**, on screen and in saved images. The Crime mix bars are rounder (12 px) than the others (5 px).
- **Unreliable LA numbers are dimmed instead of striped.** LA's Society and Other bars and segments, and its day-of-week bars and hour-of-day line when those groups are picked, are drawn in their color faded halfway into the background. The chart notes say "dimmed". The dotted LA hour line is now solid and dimmed.
- **Crime mix percentages are bold white** on every segment.
- **The city names on the Crime mix stand as far from the bars as the legend does** (about 18 px).

## For editors
- `dimmed(color)` in `shared/display.js`; `DIM_FRACTION` sets how far a color fades.
- The corner radii are in `dashboard/dashboard.css` (page) and `shared/figure-export.js` (saved images); keep them equal.
- `inkFor`, the stripe patterns, the boxed labels on striped segments and `resizeCompare` are gone.
- `dashboard.html` loads Source Sans 3 at weight 700 for the labels.
