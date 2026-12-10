# Patch notes: Pies, direction and sorting for the Compare charts

## What changed

- **A View control at the top of the Compare tab** (Bars, Pies; either or both) sets how Offenses by category and Crime mix are drawn. Bars stay the default. One view always stays on.
- **Pies, as an array or a matrix.**
  - **Array:** one pie per city. For Offenses by category, the city's offenses split by category; for Crime mix, its picked crimes.
  - **Matrix, Offenses by category:** a row per city and a pie per crime group, split into the group's picked categories.
  - **Matrix, Crime mix:** a row per city and a pie per picked crime, showing that crime's share against a gray rest.
  - On a phone, the array wraps and the matrix turns: a row per group or crime, with the three cities across.
  - Slices keep the display order and the bars' colors. Labels show shares of 5% or more, in white or near-black, whichever stands out on the slice. The key cannot hide a slice.
- **Bars stand horizontal or vertical.** Vertical charts slant the category names.
- **Bars sort least first or greatest first.**
  - Sorted, each city gets its own panel under its name. Each panel names its own bars in its own order, and all panels share one value scale.
  - Each bar takes its crime's color, so a crime is the same color in every panel.
  - Sorted Crime mix shows each crime's share as its own bar.
  - Ties keep the display order.
- **The notes follow the view.** They describe the bars and pies shown, the sort order, and the dimmed LA bars and slices.
- **Saving a figure** saves the charts shown: the pies, the bars or both.
- **Unchanged:** the data behind every chart, the filters, Day of week and Hour of day. The view settings are not kept in links.

## Files

- `dashboard.html`: the View, Pies, Bars and Sort controls; a pie chart under each of the two figures; each figure's save button covers both of its charts.
- `dashboard/compare.js`:
  - `view` holds the settings, and `applyView` shows the charts and controls that apply.
  - `sortedOrder` orders values, keeping ties in display order.
  - `rankedPanels` draws the sorted panels; `pieGrid`, `arrayRows` and `matrixRows` lay out the pies.
  - `renderCategories` and `renderMix` draw bars and pies through these.
- `shared/display.js`: `inkOn`, the label ink for a fill.
- `shared/figure-export.js`: a saved figure leaves out hidden charts. The larger bar corners go only to the stacked Crime mix (`is-stacked`).
- `dashboard/dashboard.css`: hidden view controls, the space between a figure's two charts, and the corner rule keyed to `is-stacked`.
- `frontend/README.md`: the Compare tab section describes the controls.

## Tests

- `compare.test.js`:
  - Opening state, adding and dropping views, and the last view staying on.
  - Array pies: order, values, colors, LA dimming, label ink and hover cards.
  - The category matrix, and how it turns and wraps when narrow.
  - The Crime mix matrix with its rest slice.
  - Sorted panels least and greatest first: each panel's own order, shared colors, notes and the stacked-corner class.
  - Vertical bars, sorted and not, on one shared scale.
  - `sortedOrder` and `inkOn`.
