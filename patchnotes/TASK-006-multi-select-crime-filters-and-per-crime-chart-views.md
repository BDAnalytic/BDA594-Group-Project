# Patch notes: Multi-select crime filters and per-crime views
Task TASK-004 · branch orch/task-004 · 2026-11-30

## For users

Pick several crime groups and categories together. A half-pressed group shows that some of its categories are selected. Trends offers Per city, Per crime, and Combined views. Include sum adds a city total in Per city and Combined. Crime mix shows each picked item’s share. The weekday grid compares each weekday with the average day for that crime. Above six items, Trends shows city totals and Day of week uses bars. The Map adds optional rows for up to three picked items. Each map row has its own legend and keeps its view when hidden.

## For developers

`frontend/filters.js` stores picked categories in display order and turns each fully selected group into one chart item. `frontend/trends.js` gives each panel an independent scale and draws totals beneath crime traces. Hourly counts include every group with a picked category. `frontend/compare.js` names any partly picked groups in the hourly note. A high weekday index can push a symmetric legend below zero. `frontend/compare.js` clamps the lower bound to zero and keeps 100% at the neutral color. `frontend/map.js` calculates quantile breaks from the visible cities in each row.

## Checks

All 188 frontend tests pass. The staged diff passes the whitespace check. The checked-in Homicide data produces a 0%–700% weekday legend with 100% neutral in both themes.
