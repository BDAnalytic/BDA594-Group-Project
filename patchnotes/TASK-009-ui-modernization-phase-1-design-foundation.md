# Patch notes: UI modernization, phase 1 (design foundation)
Task TASK-009 · 2026-12-09

Phase 1 of `docs/UI_UX_MODERNIZATION_PLAN.md`: decisions D07 (hierarchy tokens), D08 (OKLCH colors) and D13 (motion tokens), plus the saved theme that D19 keeps apart from the analysis. Phase 0, the audit, changed no files.

## For users
- The site remembers the theme. Switch to light mode on one page and the next page, or the next visit, opens in light mode. Nothing else is remembered: filters, tabs and zoom start from their defaults on every load.
- San Francisco's teal is slightly darker in light mode (`#1baf7a` to `#24a474`), so its lines and figures reach 3:1 against the white surface. It measured 2.82:1 before. Dark mode and the other two cities are unchanged.
- Buttons and pills change color over a tenth of a second when hovered or pressed. Readers who ask their system for reduced motion get no transitions.
- Numbers in the records table use digits of one width, so columns line up.
- Nothing else looks different. No number, chart, calculation, default or export changed.

## For editors
- `shared/tokens.css` now writes every color as `oklch(lightness% chroma hue)`. Each existing color converts back to exactly the hex value it had.
- New token families for the data: city identity, crime groups, a sequential ramp, map-row hues, a diverging pair and chart neutrals. The charts and maps still draw from hex values in `shared/display.js`, because Plotly, Leaflet and the saved images need hex; `COLOR_TOKENS` there names the token each one mirrors. Change a data color in both files.
- New tokens for spacing (`--space-*`), corner radius (`--radius-*`), line height (`--leading-*`), motion (`--motion-*`, `--ease-standard`) and the focus ring (`--focus-ring`). The stylesheets use them in place of the matching raw values; the sizes on screen are the same.
- The map's blue ramp and no-data gray moved from `dashboard/map.js` to `shared/display.js`, unchanged.
- `shared/theme.js` is a small plain script in each page's `<head>`. It applies the saved theme before the first paint. `banner.js` saves the theme under the `localStorage` key `bda594-theme`.
- `.gitattributes` makes every checkout use LF line endings. Data files (`.csv`, `.json`, `.geojson`, `.ipynb`) keep the bytes they were committed with.

## Tests
- New `frontend-tests/palette.test.js`: every token is `oklch()` and inside the sRGB gamut; each chart and map color equals its token in both themes; text, focus rings and city colors meet their contrast on the surfaces they sit on; the sequential ramp keeps one hue and darkens at every step; the city colors stay apart under simulated red-green color-vision deficiency.
- `tokens.test.js` now also rejects raw `oklch()`, `lab()` and `color()` outside `tokens.css`.
- `banner.test.js` covers the saved theme: stored on a switch, applied by `theme.js`, safe when storage is blocked, and nothing else stored.
- `about.test.js` expects `shared/theme.js` in the page's script list.
- `helpers/styles.js` converts `oklch()` to `rgb()` for jsdom, whose stylesheet parser drops `oklch()`.
- 416 of 416 pass on Node 26. Before this phase, 400 of 401 passed on Windows; the one failure was the line-ending check that `.gitattributes` fixes.

## Checked in a browser (headless Edge)
- Analytical fixtures: nine filter configurations across the five tabs, with tab-level variants, plus the home findings and the two editorial pages' text and links. All 14 files are identical to the phase 0 baseline.
- Screenshots at 360, 390, 768, 1024 and 1440 px in both themes: all 40 dark-mode images match the baseline. The 40 light-mode images differ by at most 1.2% of pixels, from the San Francisco teal.
- Exports: all 49 sample figures save with the same names, sizes and 300 dpi tag as the baseline, in both themes.
- The saved theme carries from Home to the Dashboard and survives a reload; changed filters do not.

## Known limits
- Tritanopia (about 1 in 10,000 people) brings the Los Angeles blue and the San Francisco teal close, most of all in dark mode. The test holds this where it is. Every chart names its cities in a legend, label or hover box.
- The control borders (`--border-strong`) are below 3:1 against their surfaces in light mode, as before. The pills carry text, so they do not depend on the border; this is left for the component phase.
- Not checked yet: keyboard and screen-reader passes, landscape and browser zoom. They belong to the later phases.
