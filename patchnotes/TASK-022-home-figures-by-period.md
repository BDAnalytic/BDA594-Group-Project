# Patch notes: Home page, figures by period and charts of each year

## What changed

- **Each home card shows its figures a day, a week, a month and a year**, as slides, plus a fifth slide charting each full calendar year (2020 to 2025). Every card opens on A year, the unit crime rates are usually given in. Before, the rates were totals over the whole window (San Francisco "56,307 per 100,000 residents"), which read as if half the city were victims; a year, on average, is 8,148.
- **The slides recycle the phone carousel**: one sideways row, the current slide in the middle, a strip of each neighbor at the faded edges, and dots under it. It now moves only by a swipe, a dot or the arrow keys on the dots; it no longer moves on its own and has no Pause/Play button.
- **The three short cards no longer form a carousel on a phone.** They stack, so a swipe inside a card never fights a swipe between cards.
- **Every rate is per 100,000 residents.** The two Map + Census cards were per 1,000, which would have made their daily figures small decimals.
- The Statistics card asks "What does a typical day, month or year look like?". Its answer names the city with the most offenses in every period.
- The scope sentence says what a figure for a period means, and which years the charts show.

## The math

- **Rates and counts** convert exactly. The total over the dates is divided by the days it covers and multiplied by the period's average length: 1, 7, 30.44 or 365.25 days. The daily data covers Jan 1, 2020 to Nov 28, 2026 (2,524 days). The monthly area data counts whole months, so its totals are divided by the days of those months (2,526). Ratios, such as "2.2 times" and the poverty gaps, are the same in every period.
- **Medians and busiest periods** are worked out from whole weeks (from Monday), months and years only. A median week is not seven median days: San Francisco's median year is 74,382 offenses, where 365.25 median days would give 66,841. The year median rests on the 6 full years, and the slide says so.
- The busiest *day* of Los Angeles and San Diego is a January 1; the day slide notes that January 1 runs high every year and that reports with no known date may be filed under it. Their busiest week, month and year are not.
- The charts of each year leave out 2026, which ends on Nov 28. The area charts use the census year's populations for every year.

## Files

- `home/home.js`: `PERIODS`, `PERIOD_DAYS`, `perPeriod`, `fullYears`, `monthSpanDays`, `periodSummary` and `periodNumber` (new); `typicalDays` returns each period's summary and each full year's median day; `combineAreas` gives `rate` (per 100,000) instead of `perThousand`, and `povertyQuarters` uses it. Each card fills a carousel of slides.
- `home/carousel.js`: rewritten as the period carousel: no timer, holds or Pause/Play; arrow keys on the dots; opens on a given slide. `nearestCard` is now `nearestSlide`.
- `home/year-chart.js` (new): the SVG line chart of each year, with `niceMax` for the scale and `spreadLabels` to keep end labels apart.
- `home/home.css`: the phone carousel's styles became the shared `.period-track`, `.period-slide` and `.period-dot`; chart and chart-key styles. The fade now covers the whole strip where a neighbor shows.
- `index.html`: each card's city list is a `.period-carousel` box; the carousel controls are gone.
- `shared/content.js`: `home.carousel` holds the carousel's label, the dots' "Show" and the slide headings; `content-format.js` checks them. The Statistics card's question changed.
- `shared/tokens.css`: `--home-carousel-fade` is 10%; new `--home-period-label-size`, `--home-chart-axis-size` and `--home-chart-label-size`; `--home-carousel-button-size` is gone.
- `frontend/README.md`: the home page section describes the periods, the math and the charts.

## Tests

- `home.test.js`: whole periods only and the median not scaled; period lengths and ratios; full years and month spans; number precision; every card's five slides, opening on A year, with a chart of 2020 to 2025; the rates a day and a year agree; the busiest-period lines and the January 1 note.
- `home-carousel.test.js`: rewritten for the period carousel: names and roles, the opening slide, never moving by itself, dots, arrow keys, swipes, focus and the edge fades.
