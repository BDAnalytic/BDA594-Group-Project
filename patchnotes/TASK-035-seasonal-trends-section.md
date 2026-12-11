# Patch notes: Explore seasonal trends gets its own section

## What changed

- **The years overlaid chart is now its own section,** "Explore seasonal trends", under "Offenses over time" on the Trends tab. Both charts are on the page at once.
- **It has its own controls** (Crimes, Y axis, Rolling average), its own settings reset, its own download button and its own "How to read the seasonal trends".
- **Plot type is back to three choices:** Per city, Per crime and Combined.
- The chart itself is unchanged, and both charts follow the same filters.

## Files

- `dashboard.html`: the new section.
- `dashboard/trends.js`: `renderTrends` draws both charts; each chart's controls redraw only that chart and count their own settings.
- `dashboard/dashboard.css`: the line and space above the section.
- `frontend/README.md`: the section is described on its own.

## Tests

- `trends-years.test.js`: the section and its controls, each chart redrawn only by its own controls, and each Reset leaving the other chart's settings alone.
- `trends.test.js`: three plot types.
- `page.test.js`: the section's download button.
