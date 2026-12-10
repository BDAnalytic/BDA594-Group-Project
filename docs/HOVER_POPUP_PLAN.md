# Plan: one design for every hover popup

## Goal

Replace the site's mismatched hover popups with one shared design: a rounded card with a **colored header strip**. Today there are four looks:

| Popup | Today |
|---|---|
| Bar, line and scatter charts | Plotly's box, filled with the series color, one long line or an unaligned list |
| Trends | A dark unified list that repeats the city name on every row |
| Map | Leaflet's default light box, even in dark mode, with 7 to 8 unaligned lines |
| Timeline, buttons | A bordered card; plain browser `title` hints |

## Decisions already made by the user

1. **Style: color header.** The top strip is filled with the city, crime or event color.
2. **Map popup: show everything, grouped** into a Crime section and a Census section with aligned numbers.
3. **Scope includes** the timeline popups and the button tooltips, as well as charts and maps.

## Design

```
╭──────────────────────────╮
│██ Hollywood area ████████│  header: series color, bold white title, optional subtitle
│ 13,994                   │  headline value, large, tabular digits
│ offenses per 100,000     │  what the value is
│ ──────────────────────── │
│ Poverty rate       15.9% │  rows: label left, value right-aligned
│ Offenses          17,943 │
│ Population       128,221 │
╰──────────────────────────╯
```

- Body uses `--surface-raised`, `--text`, a `--card-border` edge, `--shadow-popup` and `--radius-md`; it must follow the theme.
- Header text is bold white (the user prefers white labels on colored fills). Add a soft dark `text-shadow` so it stays readable on amber, pink, lavender and the dimmed colors.
- Optional footnote under the rows for warnings (for example "Unreliable: LA counts only offenses with a victim").
- Width: fits content, about 180 to 300 px. Never wider than the window minus 16 px.
- No headline when there is nothing to headline (gap cells, "No socioeconomic data"): show the explanation as body text.
- Button tooltips are the small variant: one line of text, same border, shadow and radius, no header.

Example of the map card:

```
╭───────────────────────────╮
│ Northeast                 │  header: city color
│ Central Bureau            │
│ 5,932.5                   │
│ per 100,000 residents     │
│ CRIME                     │
│ Offenses           14,887 │
│ CENSUS · estimated 2024   │
│ Population        250,939 │
│ Household income  $95,183 │
│ Home value     $1,215,408 │
│ Poverty rate        12.9% │
╰───────────────────────────╯
```

## Architecture

Plotly's own hover box cannot do a header strip, rounded corners or aligned columns, so draw our own HTML card and keep Plotly only for hit detection.

**New `frontend/shared/hover-card.js`:**
- `cardHtml(model)` returns the markup. Model: `{ color, title, subtitle, value, unit, sections: [{ heading, rows: [{ label, value, color }] }], note }`. Escape every string with `escapeHtml` from `shared/display.js`.
- `cardText(model)` returns the same content as plain text, joined with ` · ` (the map's area reader needs this).
- `showCard(html, x, y)` / `hideCard()`: one element appended to `body`, `position: fixed`, `pointer-events: none`, offset from the pointer, flipped and clamped so it stays inside the window.
- Hide it on unhover, scroll, Escape, tab change, theme change, chart redraw and a tap outside a chart.

**New `frontend/shared/hover-card.css`,** loaded by every page. All colors and sizes come from `shared/tokens.css`. Set the header color with a custom property such as `--tip-color`.

**Charts:** let `drawChart` (`shared/display.js`) take a `describe(points)` function that returns a card model. For those traces use `hoverinfo: 'none'` and **remove `hovertemplate`** (it overrides `hoverinfo`). Do not use `'skip'`, which stops the events. Bind `plotly_hover` and `plotly_unhover` without stacking listeners across redraws; note that `correlation.js` calls `Plotly.purge`, which drops listeners. The tests' Plotly stub has no `.on`, so guard it.

**Map:** keep `layer.bindTooltip(...)`, pass `cardHtml(model)` and a `className`, and override Leaflet's default tooltip padding, background, border and arrow in CSS (`leaflet.css` loads after `dashboard.css`, so match its specificity plus one class).

## Content for each popup

| Popup | Code | Header (color) | Headline | Rows / note |
|---|---|---|---|---|
| Offenses by category | `compare.js` `renderCategories` | City (city), subtitle category | Count or rate | Unreliable note on dimmed bars |
| Crime mix | `compare.js` `renderMix` | Segment (segment color, dimmed if dimmed), subtitle city | Share % | Offenses; unreliable note |
| Day of week, bars | `compare.js` `weekdayBars` | City, subtitle weekday | Average a day | Unreliable note if dimmed |
| Day of week, grid | `compare.js` `weekdayGrid`, `gridCellHover` | City, subtitle "crime · weekday" | "% of average day" | Offenses per day. Keep all three explanatory cases for cells with no value |
| Hour of day | `compare.js` `renderHours` | City, subtitle hour | Average a day | Unreliable note if dimmed |
| Trends | `trends.js` `hoverText` and the trace setup | Date (neutral: `--accent`) | none | One row per line with a color dot; group rows under a city heading when more than one city is shown; averages beside the count |
| Correlation scatter | `correlation.js` scatter trace | Area (city) | Offenses per 100,000 | The chosen factor, offenses, population |
| Daily distribution (box plot) | `statistics.js` `renderCharts` | City | Median | Lowest, lower quartile, upper quartile, highest. On an outlier dot, headline that day's value |
| Lorenz curve | `statistics.js` `renderCharts` | City | Share of offenses at that point | Share of days; Gini. Read the axis titles to word these correctly |
| Map | `map.js` `zipTooltip`, `areaTooltip`, `censusLines` | Area or ZIP (city), subtitle bureau or place name | The measure the filter bar shows (rate or count) | Crime section, Census section; keep "n/a", "No socioeconomic data" and "No census estimates" |
| Timeline | `recommendations.js` `eventMarker`, `.event-pop` in `recommendations.css` | Date, subtitle who (`--who`) | none | Body text, then source links |
| Button tooltips | `banner.js` (theme switch), `figure-export.js` (Download PNG), `toolbar.js` (Follow scrolling), `dashboard.html` `#trendCounts`, `controls.js` | none | none | The existing text |

Reference lines that skip hover today (fit line, equal line, selection ring) stay without a popup. Do not change any number, rounding or wording of a warning.

## Behavior that must keep working

- **Timeline popup** contains links, so it stays its own element with click, Enter, Escape and hover as now. Only restyle it.
- **Button tooltips:** replace `title` with a `data-tip` attribute. Show on hover after about 400 ms and at once on keyboard focus; hide on Escape, blur and click. Every button keeps its accessible name (`aria-label` or text).
- **Map area reader:** `paintPanel` in `map.js` currently builds the picker's option names and the text under the map by splitting the tooltip string on `<br>`. Build both from the card model instead (`title` for the option, `cardText` for the text).
- **Correlation click** still marks the place, and `showSelectedArea` still opens the map tooltip.
- **Touch:** a tap shows a chart card; a tap elsewhere or a scroll removes it.
- **Downloaded images** contain no popup.
- Respect reduced motion; any fade uses the `--motion-hover` token.

## Steps

Do them in order and run the tests after each.

1. `hover-card.js`, `hover-card.css`, tokens, and unit tests for the markup, escaping, clamping and hiding.
2. Wire `drawChart`, then convert the Correlation scatter first. Check it in a browser before going on.
3. The four Compare charts.
4. Statistics box plot and Lorenz curve.
5. Trends. Confirm in a browser that `plotly_hover` returns every line under `hovermode: 'x unified'` with `hoverinfo: 'none'`, and that the vertical guide line still shows; if not, add `showspikes` on the x axis.
6. Map, including the area reader.
7. Timeline.
8. Button tooltips.
9. Remove what is now unused (`hoverBox` in `display.js`, `--chart-hover-*` tokens and their `COLOR_TOKENS` entries).
10. Update `frontend/README.md` and add a patch note in `patchnotes/` in the style of the existing ones.

## Working in this repository

- Plain HTML, CSS and ES modules; no build step; no new dependency.
- Branch `ui-modernization`. **Never push or deploy unless asked.**
- The working tree may hold uncommitted bar-chart changes (rounded corners, dimming, white labels, label spacing). Keep them. Ask the user to let you commit them first so this work lands separately.
- Tests: `npm test` in `frontend-tests/`. Preview: `py -m http.server 8123 --bind 127.0.0.1 --directory frontend`; stop the server when done.
- `frontend-tests/tokens.test.js` rejects raw colors outside `tokens.css`, font sizes that are not tokens (16px excepted) and unused tokens. Custom properties set by JavaScript go in its `SCRIPT_PROPERTIES` list.
- Tests that will need updating, because they read the old strings: `compare.test.js` (hovertemplate), `trends.test.js` (hovertemplate, hoverlabel), `page.test.js`, `map-rows.test.js` and `exploration.test.js` (map tooltip strings; the Leaflet stub stores what `bindTooltip` receives), `banner.test.js` and `home.test.js` (`toggle.title`), and possibly `components.test.js` (badge `title`). Change what they read, but keep checking the same values.

## Done when

- Every popup in the content table uses the shared design, in both themes.
- Screenshots of each popup type in dark and light mode, at 1280 px and 390 px wide, show no clipped or off-screen card.
- Popups near the left, right and bottom edges of the window stay fully visible.
- Keyboard users still get the button hints and the timeline popups; the map area reader reads the same values as before.
- All tests pass and the browser console shows no new errors.
