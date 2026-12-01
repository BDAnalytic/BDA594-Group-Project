# Frontend: crime dashboard

A static web page that compares crime in Los Angeles, San Diego and San Francisco and maps it next to ZIP socioeconomic data. It is plain HTML, JavaScript and CSS with no build step, no Node and no server code. Any host that serves static files can serve it.

| File | What it is |
|---|---|
| `index.html` | Page layout: header, shared filter bar, tab bar and one panel per tab |
| `app.js` | Entry point: loads the data, wires the filter bar, theme toggle and tabs, and renders the active tab |
| `data.js` | Loads `data/` and builds lookups: city info, category groups, ZIP socioeconomic rows, LAPD area estimates, city populations, cities that record the time of day |
| `filters.js` | The shared filter bar and the `filters` state object every tab reads |
| `pills.js` | The pill buttons used by the filter bar and each tab's controls, single-choice or multi-select |
| `display.js` | City and crime-group colors, category shades and Trends line shades for light and dark mode, label ink, number and date formats, shared Plotly drawing |
| `trends.js` | Trends tab |
| `compare.js` | Compare tab |
| `map.js` | Map tab |
| `statistics.js` | Statistics tab |
| `styles.css` | Page styles, including dark mode and the narrow layout |
| `data/` | Small pre-aggregated files written by `crime-pipeline export` (committed to git) |
| `Dockerfile`, `Dockerfile.dockerignore` | nginx image that serves this folder (see [Deploying](#deploying)) |

The JavaScript files are native ES modules (`<script type="module">`), so they need no bundler. The page reads only the files in `data/`. It loads [Leaflet](https://leafletjs.com/) 1.9.4 and [Plotly](https://plotly.com/javascript/) 3.1.0 from CDNs, its fonts from Google Fonts, and Esri map tiles, so viewing it needs an internet connection. Without one, the text falls back to system fonts.

The page opens in dark mode. The fonts are set once, as `--font-*` variables at the top of `styles.css`:

| Variable | Font | Used for |
|---|---|---|
| `--font-title` | Bebas Neue | Page title and the eyebrow above it |
| `--font-heading` | Barlow Condensed | Section titles, tabs, map panel titles, city card names |
| `--font-label` | JetBrains Mono | Chart titles, filter labels, table headers |
| `--font-body` | Source Sans 3 | Everything else, including chart text (`display.js` reads this variable for Plotly) |
| `--font-data` | JetBrains Mono | Totals and statistics on the city cards, number columns in the records table |

## Running it locally

Browsers block `fetch` from pages opened as files, so serve the folder. The easiest way starts a server and opens the page in your default browser:

```bash
cd frontend
python3 serve.py        # macOS/Linux
python serve.py         # Windows
python3 serve.py 8080   # a different port
```

`serve.py` sends `Cache-Control: no-cache`, so a plain reload after `git pull` never mixes old and new files. Plain `python -m http.server 8000` also works, but after pulling you must hard refresh (Cmd+Shift+R on macOS, Ctrl+F5 on Windows) or the page can fail with "Error loading data: Cannot read properties of null".

## Running the tests

The tests live in `frontend-tests/`, outside this folder so they are never deployed. They load the real `index.html` and modules into [jsdom](https://github.com/jsdom/jsdom) and run on Node's built-in test runner. The page itself needs no Node. Only the tests do.

```bash
cd frontend-tests
npm install
npm test
```

They cover the pill buttons (single-choice and multi-select), the whole filter bar (the crime selection rules and pill states, the selection text, date presets and typed dates, measure, cities and the Los Angeles note), the Trends tab's traces, axes, panel headings, hover labels and control states for each Plot type with 1 item (Burglary) and 5 items (All), Include sum in Per city and Combined, and the 7-item fallback entered from each Plot type and cleared again, the label ink and category shades in both themes, the Compare tab's notes, Los Angeles marks, Crime mix segments and Day of week grid for a mixed selection, the Map's per-100,000 rate and its per-crime rows (item counts, per-row breaks, hues and visibility with 1 to 3 rows, for all three cities and for one), and the Statistics tab (its summary maths, KPI cards, threshold query and records table). A whole-page test loads `index.html` and `app.js` on the checked-in data and picks all of Violent plus Burglary. It checks these against totals worked out from the raw files:
- **Filter bar and header:** the pressed and half-pressed pills, the selection text and the total.
- **Trends:** a panel per city with two lines each, Violent and Burglary, each summing to that city's total for the crime, in the crime's color, and the note.
- **Compare:** the category rows and values, each city's Violent and Burglary mix shares, its seven weekday averages, the LA hour line, and every note.
- **Map:** each ZIP and LAPD area tooltip count, every legend range against quantile thresholds pooled from those counts, and each area's shade against its legend class.
- **Statistics:** each city card's total and the records count. It doesn't check the box plot or the concentration curve.

Plotly and Leaflet are stubbed, so the tests don't draw charts or the map; check how they look in a browser. They were written and run on Node 26.

## What the page shows

### Filter bar

The bar at the top applies to every tab. A change redraws the tab you're on, and other tabs redraw when you open them.

- **Cities:** toggle Los Angeles, San Diego and San Francisco. All three start on, and at least one stays on. Each city keeps one color on every chart: LA blue, SD orange, SF aqua.
- **Measure:** offense count, or offenses per 100,000 residents. Rates divide each day's offenses by the city's Census population for that year (`data/city_population.json`). There is no 2026 estimate yet, so 2026 uses 2025.
- **Dates:** a preset pill (all data, last 12 months, last 90 days, each calendar year) or explicit **From** and **To** dates. Editing a date clears the preset pill, unless the dates match one.
- **Crime group and Category:** pick any mix of crimes, such as all of Violent plus Burglary. Every tab adds the picked categories together. All 16 category pills are always shown, in display order, with a gap between crime groups.
  - Everything starts picked, with the All pill pressed. From there, clicking a group or category pill narrows to only that group or category.
  - After that, a category pill turns that category on or off. A group pill turns all of its categories on, or all off when they are already on. All picks everything again.
  - A group pill is pressed when all of its categories are picked, and half-pressed (a blue outline with a tinted fill and blue text, unlike a pressed pill's solid fill and white text) when only some are. All is pressed only when every category is picked.
  - At least one category stays picked, like the city toggles.
- A yellow note appears when LA is selected with any Society or Other category picked, and names the affected groups. LA's data only includes offenses with a victim, so those numbers undercount.

The header shows the selection and its total offenses, and each Trends and Compare chart note opens by naming the selection the same way ("Crimes shown: …"). When no selected city records the time of day, the empty Hour of day chart's note opens "Crimes selected: …" instead. Whole groups are named first, then categories picked from other groups ("Violent + Burglary"). Past three items the categories collapse to a count ("Violent + 4 categories"), and everything picked reads "All crime groups".

### Trends tab

Offenses over time, with a line for each selected city and each picked crime. The picked crimes are counted as items: a whole crime group is one item, and a category picked from a partly picked group is another, so All is five items.

- **Plot type:** how the lines are arranged. Every panel has its own y-axis scale, so a rare crime isn't flattened beside a common one.
  - **Per city** (the start): one panel per city, one line per item, in its group's hue. A group item is drawn in its group color and a category item in a shade of it. Where a group color is too pale to see as a line, such as Violent and Property in the light theme, its lines are darkened just enough to reach 3:1 against the plot, and every shade keeps at least that.
  - **Per crime:** one panel per item, one line per city in the city colors.
  - **Combined:** one plot. The color is the city and the dash pattern is the item, in item order (solid, dotted, dashed, long dash, dash-dot, long dash-dot).
- **Include sum:** adds a thicker solid line per city, in the city color, for the whole selection. It starts off. It works in Per city and Combined, even with one item. Every total is drawn beneath every city's crime lines, so with one item the crime's line stays visible on top of the matching total. It is unavailable in Per crime, where the total would dwarf each crime.
- With more than six items the chart shows one summed line per city and the Plot type pills are disabled, still showing the chosen type; the note asks for six or fewer crimes. A whole group counts as one. The chosen type returns once the selection fits again.
- Hover lists every line under the cursor with its city and crime, or "Total" for a summed line, so it works as the legend. City labels at the line ends appear only when the city alone identifies a line: one item without the sum, or the summed lines alone. A single city or crime panel keeps its heading.
- **Period:** day, week (Monday to Sunday) or month. Weeks and months that aren't fully inside the date range or a city's data are left out, so a partial last month doesn't look like a drop. Monthly points always have markers; a daily or weekly line with a single point, such as a one-week range, gets a marker so it stays visible. A total's marker is larger, so it still shows under a crime marker on the same point. When the chart has only one period, the date axis spans a few days around it and its one tick names the period, such as "Week of Jan 6, 2025".
- **Rolling average:** none, 7-day or 28-day, for the Day period. Each point is the mean of that day and the days before it. The average looks back before the start date when the data allows. A window with no offenses is exactly 0, so indexing reports it rather than scaling by a rounding remainder.
- **Index to 100 at the start:** scales each line so its first period shown is 100. Use it to compare change rather than size. A line whose first period has no offenses can't be indexed, and the note names it. When nothing is left to draw, the chart says why: every line starts at zero, or some cities have no days in the range and the other lines start at zero.
- Period, Rolling average and Index apply to every line. Drag the handles of the bar under the chart to zoom into a stretch of time.

### Compare tab

Four panels that show how the selected cities differ. Hover any bar or point for its value.

- **Offenses by category:** one bar per city for each picked category, in the shared display order (Violent, Property, Vehicle, Society, Other). It follows every filter: cities, crimes, dates and measure. In count mode a bar is the total for the date range; in rate mode it is offenses per 100,000 residents over the range. Read it for the size of each kind of crime, city against city.
- **Crime mix:** one 100% bar per city, split into the picked crimes: a whole group is one segment, in its group color, and a category picked on its own is another, in a shade of its group's color. A single whole group splits into its categories instead. A single category fills the bar, and the note asks for more crimes. Read it for what share of each city's selected crime falls in each segment. Shares are the same for counts and rates. Each label is near-black or white, whichever contrasts more with its segment, and every group color and shade reaches at least 4.5:1 in both themes. LA's undercounted segments are striped in the label ink, strong enough to stand out from the segment color at 3:1 or more, and their labels sit in a small box of the segment's solid color so the stripes don't cross them. A box appears only when it fits inside its segment at the chart's current width, and is checked again when the window is resized and when you return to the Compare tab; hover always shows the share. The note names only the undercounted groups LA has a segment for. Segments under 5% carry no label; hover shows them. The legend is a key only; use the crime pills to change the segments. When no selected city has any of the picked crimes in the range, the chart says there are no bars instead.
- **Day of week:** a **Show** switch picks Bars or Grid.
  - **Bars** (the start): one bar per city for each weekday. Each bar is the average for that weekday over the date range, so a range with more Mondays than Sundays still compares fairly. It follows every filter.
  - **Grid:** one grid per city, with the picked crimes as rows and Monday to Sunday as columns. Each cell is that crime's average on the weekday as a percentage of its average day, on a two-sided color scale centered on 100 (teal below, amber above), with the cell values in one ink that reaches at least 4.5:1 on every color along the scale in both themes, so 120 is a fifth busier than usual. The scale reaches at least 20 points either side of 100, so small differences stay pale and an all-typical grid stays neutral. It widens to the largest difference from 100 but never goes below 0, and 100 keeps the neutral color however lopsided the range. Hover gives the average per day, in offenses or in offenses per 100,000 residents to match the Measure, and the index. An average above zero that is too small to show reads "<0.01" (or "<0.1" for counts), so it isn't mistaken for none. An empty cell says why: the weekday never falls in the date range, it does but outside the city's data, or the crime has no offenses in the range, so its average day is 0 and there is no index. The grid needs six or fewer items; past that Bars is pressed, Grid is disabled and bars are shown. A Grid choice returns once the selection fits again.
- **Hour of day:** one line per city across the 24 hours, as an average per day. Only LA and SF are shown: San Diego's data has no time of day, and the panel says so when SD is selected. The hourly file isn't split by date or category, so this panel covers every date from the shared start date, and every crime group with a picked category counts in full. When only some of a group's categories are picked, the note names that group, because its other categories add to the line too. It follows the cities, the crime groups and the measure. Rates use each city's newest population estimate. LA's peaks at midnight and noon likely include reports with an unknown time.

LA's Society and Other numbers are flagged wherever they appear. Its striped category bars and mix segments, and its striped day-of-week bars and dotted hour line whenever any Society or Other category is picked, mark numbers that undercount, because LA only records offenses with a victim.

### Map tab

One panel per toggled city, side by side in the order Los Angeles, San Diego, San Francisco (stacked at 900px wide or less). There is no City or Map shows control on this tab: the filter bar's **Cities** toggles pick the panels and its **Measure** shades every panel, the same setting Trends and Compare use. In this combined row, one shared legend and one color scale (quantile classes pooled across every visible panel) sit above the panels, so a shade means the same count or rate in every panel of the row. With "Offense count" selected and two or more panels showing, a note points out that counts aren't comparable across panels (an LAPD area is a much bigger unit than a ZIP). The map uses the shared date filter, rounded out to whole months, because the map files are monthly.

- **San Diego and San Francisco:** a ZIP map, shaded by category like every other tab. Hover a ZIP to see its offenses and its population, median household income, median home value and poverty rate.
- **Los Angeles:** LAPD publishes locations by area only, so the map shades LAPD's 21 areas, by category. Hover an area to see its bureau, offenses, rate and census values. The census values are labelled "Estimated from ZIPs". The export estimates them by overlaying the ZIP polygons on each area: a ZIP counts in proportion to the share of its area inside the LAPD area, as if its residents were spread evenly. Downtown's Central area has few residents, so its rate is far above the others.
- **San Francisco districts:** dashed outlines show the current SFPD districts.
- Each panel keeps its own zoom and pan. A filter change only re-shades a panel; it refits to the city's box only the first time a panel appears or when the number of visible panels changes.
- **Per-crime rows:** a toggle that starts off and leaves the combined row above unchanged. When on, each picked crime gets a row of its own below it: a whole group is one row and a category picked on its own is another, so All would be five. Each row is titled for its crime and shows the toggled cities in the same order as the combined row, with its own legend and quantile classes pooled across that row's panels, so a shade means the same value across a row but not across rows or with the combined row. In count mode the combined row's caveat still applies: an LAPD area is a much larger unit than a ZIP. Rows take their own hues in turn (purple, green, amber), none of them the combined row's blue. Tooltips in a row show that crime's count, or its rate in rate mode. The toggle is disabled and shows unpressed with more than three crimes, and the note says so; the choice returns once the selection fits again. A row hidden by the toggle or a selection change is kept, not destroyed, so its panels keep their zoom; panels refit as in the combined row.

### Statistics tab

Summary statistics for the selected cities' daily offense totals. It follows every filter. In rate mode each day is offenses per 100,000 residents.

- **City cards:** one per city with the total, daily mean and median, standard deviation and coefficient of variation, the quartiles, the peak day and the Gini coefficient. Every day inside the city's data counts, including days with no offenses, which the export leaves out. Days after a city's last date are not counted, and a city with no data in the range says so.
- **Daily offense distribution:** a box plot per city of those daily totals. Points beyond the whiskers are outliers.
- **Cumulative concentration (Lorenz curve):** days ranked from quietest to busiest against their running share of offenses. The further a curve bows below the dashed line, the more a few days hold the offenses. The legend gives each city's Gini coefficient (0 is every day equal).
- **Threshold query:** type a daily total to see, for each city, how many days met or exceeded it and what share of all offenses those days hold. The unit follows the measure.
- **Filtered offense records:** one row per date, city and category. Sort by clicking a column heading, search by date, city, group or category, and page through 25 rows at a time. **Download CSV** saves every row that matches the filters and the search, in the current sort order.

### Things to know on every tab

- Counts cover comparable offenses only: crimes (not non-crime reports), no likely duplicates, from the shared start date (`2025-01-01`). See the [data contract](../backend/DATA_CONTRACT.md#default-filters-for-honest-comparisons).
- Map rates use each ZIP's most recent `Total_Population` in the socioeconomic data, or each LAPD area's estimated population (`data/lapd_area_socioeconomic.json`). ZIPs with no residents (for example, campuses and PO-box ZIPs) are shown in gray.
- The map only draws ZIPs whose polygon overlaps the city's box. The export tags each polygon with that city (`CITY_BOUNDS` in `backend/pipeline/crime_pipeline/export.py`). Some San Diego reports carry addresses far outside the city, and drawing them would skew the colors. Those offenses still count in the header total and the trend.
- Each city's data ends on a different day, and the last few days fill in late. The Trends and category notes name the end date for any city that stops before the selected range does.
- LA only includes offenses with a victim. Read the data contract's known limitations before comparing cities.

## Sources

What the page and its `data/` files come from. Publishers, links and dates are in the root README's [data sources and citations](../README.md#data-sources-and-citations).

| Source | What the frontend uses it for |
|---|---|
| LAPD NIBRS Victims Dataset (data.lacity.org) | Los Angeles offense counts in every chart and the LA map |
| SDPD Police NIBRS crime offenses (data.sandiego.gov) | San Diego offense counts in every chart and the SD ZIP map |
| SFPD Incident Reports: 2018 to Present (DataSF) | San Francisco offense counts in every chart and the SF ZIP map |
| SFPD district boundaries, current (DataSF `d4vc-q76h`) | Dashed district outlines on the SF map (`data/sfpd_districts.geojson`) |
| Census TIGERweb 2020 ZIP Code Tabulation Areas | SF ZIP shapes missing from the statewide ZIP file, in `data/zip_codes.geojson` |
| Census Bureau Vintage 2025 city population estimates (`sub-est2025_6.csv`) | Per-100,000 rates on the Trends and Compare tabs (`data/city_population.json`) |
| LAPD Crime Data from 2020 to Present (data.lacity.org) | LAPD area center points in `data/lapd_areas.json`; the page doesn't read this file |
| City of Los Angeles LAPD map service, reporting districts | LAPD area shapes on the LA map (`data/lapd_divisions.geojson`) |
| `ca_zip_codes.geojson` (source to be confirmed) | ZIP shapes on the SD and SF maps, and the overlay behind the LA area estimates |
| `ca_socioeconomic_2018_present.csv` (source to be confirmed) | ZIP tooltips and rates on the SD and SF maps, and the LA area estimates |
| Leaflet 1.9.4 (unpkg CDN) | The Map tab |
| Plotly.js 3.1.0 (Plotly CDN) | Trends and Compare charts |
| Google Fonts: Bebas Neue, Barlow Condensed, JetBrains Mono, Source Sans 3 | Page and chart fonts |
| Esri World Light Gray and World Dark Gray Canvas basemaps | Base map tiles for light and dark mode |

## Refreshing the data

The files in `data/` come from the backend database. After the database is rebuilt, regenerate and commit them from `backend/`:

```bash
crime-pipeline export     # or `crime-pipeline all` to rebuild everything first
git add ../frontend/data
```

`export` also writes `data/compatibility_report.md`. It shows how well each city's ZIPs and police divisions join to the socioeconomic data and map shapes. Every file in `data/` and its fields are described in [backend/DATA_CONTRACT.md](../backend/DATA_CONTRACT.md#web-export-frontenddata).

## Deploying

The site is this folder as-is: commit the page and `data/`, and any static host can serve it.

### GitHub Pages

`.github/workflows/pages.yml` publishes `frontend/` whenever a push to `main` changes something in `frontend/` (or the workflow itself). You can also run it by hand from the repo's **Actions** tab (**Deploy dashboard to GitHub Pages → Run workflow**).

One-time setup, by a repo admin:

1. Open the repo on GitHub → **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Push to `main` (or run the workflow). When it finishes, the site is at the URL shown on the Pages settings page and in the workflow run, for this repo <https://christianbyars.github.io/BDA594-Group-Project/>.

### Embedding in Google Sites

1. In the Google Sites editor, choose **Insert → Embed**.
2. On the **Embed code** tab, paste the following, using your Pages URL:

   ```html
   <iframe src="https://christianbyars.github.io/BDA594-Group-Project/"
           width="100%" height="1400" style="border: 0;" title="Crime dashboard"></iframe>
   ```

3. Click **Next → Insert**. If the page is cut off, drag the embed box's handles until the map and chart both fit.

Below 800 px wide each filter's label sits above its pills, the tabs stretch to the full width, and the Trends chart drops its line-end labels in favor of the legend, so the page also works in a narrow embed. Below 1100 px the Compare tab's day-of-week and hour-of-day panels stack instead of sitting side by side. The Compare tab is taller than the embed, so the embed scrolls.

### Docker

The image serves the folder with nginx on port 80. Build it from the repo root (Docker must be installed and running):

```bash
docker build -f frontend/Dockerfile -t crime-dashboard .
docker run --rm -p 8080:80 crime-dashboard     # then open http://localhost:8080
```

`Dockerfile.dockerignore` limits the build context to `frontend/`, so the multi-GB `backend/data/` folder isn't sent to Docker.
