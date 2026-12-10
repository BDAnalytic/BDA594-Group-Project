# Patch notes: The threshold query, in rows and tied to the box plot and records, and a guide to the Gini

## What changed

- **A row per city.** The threshold query's answer was a sentence per city. It is now a row per city, its columns lined up down the list: the city with its color, the days at or above the threshold ("192 of 2,524 days"), a bar of that share of days in the city's color, the percentage, and the share of the city's offenses those days hold. A city with no data in the selected dates says so. On a narrow screen each city stacks into three lines.
- **Clearer input.** The heading says what to type ("Threshold (offenses per day)", or per 100,000 residents in rate mode), and the empty box shows the median day as an example. A short heading above the rows repeats the number and unit.
- **The share of offenses is counted in offenses.** In rate mode it used to sum the rates. It now sums the offense counts of the same days, so it reads as a share of crimes in both measures.
- **A dashed line on the box plot.** The Daily offense distribution chart marks the threshold with a dashed line labeled "Threshold X", in `--chart-reference`. The line is left off when the threshold is above every day.
- **The records follow the query.** A new switch, **Show only these days in the records**, narrows the Filtered offense records table, and its CSV, to the city-days at or above the threshold, and its count says so. It waits for a valid threshold, and a new number narrows the table again. It counts in the Statistics settings badge, and Reset turns it off.
- **A guide to the Gini.** Under the Lorenz chart, **How to read the Lorenz curve and Gini** says what it measures (how evenly a city's offenses spread across its days, comparing a city's days with each other), how to read the curve, what a Gini value means (0.10: two days picked at random differ by about 20% of an average day), and what raises it. It also says what it is not: inequality between people or neighborhoods. The chart's subtitle points to the Gini in the key.

## Files

- `dashboard.html`: the threshold card's wording, the switch and the output area; the Lorenz chart's subtitle and guide.
- `dashboard/statistics.js`: daily offense counts kept beside the totals; `thresholdFigures`, `thresholdMarks` and the rows; the threshold line on the box plot; the records narrowed by the switch.
- `dashboard/dashboard.css`: the rows, meters and switch, and the stacked rows on narrow screens.
- `frontend/README.md`: the Statistics section describes the query and the guide.

## Tests

- `statistics.test.js`: the rows and their city colors, the share of offenses from counts in rate mode, `thresholdFigures`, the example placeholder, a city with no data, the switch waiting for a threshold, the records and their count narrowed and following a new number, and the threshold line and its label.
