# Patch notes: Correlation tab
Task TASK-007 · branch feature/correlation-tab · 2026-12-01

## For users
Adds a Correlation tab, after Statistics. It shows one scatterplot per toggled city: offenses per 100,000 residents against poverty rate, median household income or median home price, with a dashed trend line. Each heading gives the Spearman rank correlation (ρ) and the number of points.
Los Angeles has one point per LAPD area; San Diego and San Francisco have one per ZIP code. Places under 1,000 residents, or with no value for the chosen factor, are left off, and each chart's note says how many.
A Linear/Log pill sets the vertical scale. The tab follows the filter bar's cities, crimes and dates, and ignores its Measure, because the vertical axis is always a rate.
`dashboard.html#correlation` opens the tab.
With all crimes and all dates, ρ against poverty rate is 0.75 for Los Angeles (21 areas), 0.40 for San Diego (64 ZIPs) and 0.69 for San Francisco (28 ZIPs). Against median household income it is -0.75, -0.27 and -0.35. Picking Burglary alone moves the poverty-rate values to -0.18, 0.34 and 0.40.

## For developers
`frontend/correlation.js`, `.correlation-grid` in `frontend/styles.css` and the README section come from Renton's branch `correlation` (three commits, merged in with their authorship). That branch was written against the old filter and ZIP data, so this branch also ports it to what `main` has now:
- `selectedGroup`, `filters.group` and `filters.category` no longer exist (the crime filter is `filters.categories`). The module imported `selectedGroup`, so on `main` it threw at load and would have taken down the whole dashboard. The LA undercount note now uses `unreliableGroupsPicked`. The note that ZIP counts are kept by crime group is removed, because they are by category now.
- `zip_monthly.json` rows are by `category` with no `group` (TASK-005 map-city-panels). The branch counted ZIP rows by `row.group`, so every SD and SF ZIP read 0. It now uses `categoryMatches(data, row.category)`.
- The key that decides whether to redraw read `filters.group` and `filters.category`, so changing the crime pills left the charts as they were. It now uses `filters.categories`.
- The page uppercases `h3` headings, which turned the ρ in "Spearman ρ" into a capital Ρ that reads as a P. Each heading now keeps its statistic in a `.correlation-stat` span (`text-transform: none` in `frontend/styles.css`), so the city name stays uppercase and ρ stays lowercase.
Adds the tab button and panel to `frontend/dashboard.html` (the dashboard moved there when `index.html` became the home page) and `correlation: renderCorrelation` to `frontend/app.js`. No backend or data changes.
`correlationPoints`, `spearman` and `linearFit` are exported only so `frontend-tests/correlation.test.js` can call them.
Updates the tab list in `frontend-tests/tab-links.test.js`, and adds `correlation.test.js` and `correlation-tab.test.js`.

## Checks
`cd frontend-tests && npm test`: 349 passed, 0 failed (311 on `main` plus 38 new: 25 in `correlation.test.js`, 12 in `correlation-tab.test.js` and 1 in `tab-links.test.js`). The tests were written first and seen to fail: the 25 unit tests all failed on the missing `selectedGroup` export, then 4 failed with 0 offenses where 60, 70, 520 and 40 were expected once the import was fixed; with the tab wired and the old redraw key, the crime-selection test failed with 0 redraws where 3 were expected; the heading test failed on the missing `.correlation-stat` span. `node --check` passes for `correlation.js` and `app.js`.
Mutation check: 20 changes to `correlation.js` (the ZIP data field, month bounds, population floor, missing-value check, rate scaling, LA filters, tie ranks, the 3-point minimum, the flat-series and flat-x guards, the intercept) 15 to the redraw key, defaults, log filter, LA note guard, tab registration and panel markup, and 2 to the heading (the CSS rule removed, the span's class renamed) were each run on a scratch copy of `frontend/`. None survived, but only the textbook-value test caught the change from average ranks to lowest ranks for ties, because the first tie test gives the same ρ either way. A tie fixture where they differ (ρ 0.9258 against 0.9078) was added, and the dedicated test now catches it. All 37 are caught.
Spearman's ρ and the fit were also checked once against an independent Python implementation on 300 random data sets with ties: the largest difference was 0 for ρ and 1.7e-13 for the fit. That check is not committed. The figures under "For users" are from the committed code on the checked-in data, which runs to 2026-10-20 (621,639 offenses with every crime).
Browser check in Chrome (Playwright, `frontend/` served from this branch): `dashboard.html#correlation` opens the tab with three scatterplots that hold 21, 64 and 28 plotted points, matching each heading's n; the headings read "LOS ANGELES · Spearman ρ = 0.75 (n = 21)" with the city uppercase and ρ lowercase; the Log pill puts all three charts on a log axis and says so in the axis title; light mode restyles the charts and headings; at 390px wide the panel is one column of 344px charts with no horizontal overflow and the pills wrap; the console shows only a `favicon.ico` 404.
CI (`.github/workflows/pages.yml`) only deploys `frontend/` to GitHub Pages; it does not run these tests.

## Known gaps
Not verified in a browser: Safari, Firefox and real phones, the hover tooltips, and the Median household income and Median home price views beyond what the tests check with a Plotly stub.
Many San Diego ZIPs only touch the city's edge (Ramona, San Marcos, Encinitas, Carlsbad, El Cajon, Lakeside). They have a handful of San Diego offenses against the whole ZIP's population, so with every crime and all dates, 30 of the 64 points are under 1,000 per 100,000 while the median is 2,409. On the log scale they form their own cluster, and they pull San Diego's ρ and trend line. Nothing here filters them out yet.
A ZIP inside a city's map area with no rows at all in `zip_monthly.json` is left off without being counted in the note. There are none in the current data.
The About page's methodology diagram and the home page's findings do not mention the Correlation tab.
ρ is an association across places, not a cause, and with 21 to 64 points per city it moves a lot with the crime and factor picked.
