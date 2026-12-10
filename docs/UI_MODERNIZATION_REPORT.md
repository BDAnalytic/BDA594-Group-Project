# BDA594 — UI/UX modernization: implementation report

**Specification:** `docs/UI_UX_MODERNIZATION_PLAN.md`
**Branch:** `ui-modernization` (local; not pushed, not deployed)
**Report date:** 2026-12-09

## 1. Outcome

All 19 confirmed design decisions are implemented. None is blocked. No number, calculation, default or research finding changed. The site is still plain HTML, CSS and native JavaScript modules with no build step, and the GitHub Pages workflow is unchanged.

Three things were not possible in this work and are not claimed:

- **No accessibility conformance claim.** Checks were automated scans plus scripted keyboard passes in one browser. No one used a screen reader, a real phone, Safari or Firefox.
- **No external deployment.** The deployment check ran against a local copy laid out the way GitHub Pages publishes it.
- **Three dataset facts stay "Not recorded".** Size, update frequency and licence could not be verified for the datasets the project did not produce, so the About page says so and invents nothing.

## 2. Changes by phase

Each phase has a patch note in `patchnotes/` with its full test and browser evidence.

| Phase | Commit | Patch note | What it delivered |
|---|---|---|---|
| 0 Audit | (no files changed) | — | Inventory, baseline screenshots, 14 analytical fixtures, 49 sample exports, timings |
| 1 Design foundation | `9b7f891` | TASK-009 | OKLCH tokens, spacing, radius, motion and focus tokens, saved theme |
| 2 Shared components | `fd0b470` | TASK-010 | Feedback states, figure heading row, modified badge, reset button, section navigation module |
| 3 Navigation and filters | `b1c3cfd` | TASK-011 | Sticky page links, adaptive filter bar, folded categories, modified counts and resets, link format |
| 4 Dashboard tabs | `c3ebb95` | TASK-012 | Per-tab settings and resets, marked places shared by Map and Correlation, explanations, export captions, per-figure failures |
| 5 Editorial pages | `d6ab826`, `972ab49` | TASK-013 | Home layout and evidence links, Recommendations contents list, About dependencies and provenance |
| 6 Responsive and accessibility | `d5e1e62` | TASK-014 | Phone fixes, keyboard routes, map area reader, contrast and target sizes |
| 7 Validation and cleanup | `29f5ab2` and this report | TASK-015 | Full regression, deployment check, dead-code removal, this report |

### By page

- **Dashboard, all tabs:** natural page scroll; a filter bar that docks to one line and reopens; categories folded under one button; a count of changed filters with a reset per setting; loading, empty, partial and error messages; captions on saved figures.
- **Compare:** a figure that fails says so in its place while the others draw; a line pointing to Trends.
- **Statistics:** "How to read" block; column headings that sort from the keyboard; its own settings count and reset.
- **Correlation:** Measure shown as locked to rates with the reason; click a point to mark a place; "How to read" block; its own settings count and reset.
- **Map:** click an area to mark it; a picker that lists each map's areas and reads their values as text.
- **Trends:** "How to read" block; its own settings count and reset.
- **Home:** the existing findings, relaid, each linking to the dashboard view that shows it; a band stating what the findings cover.
- **Lessons & Recommendations:** contents list beside the text, section picker on phones, scorecard that stacks on phones, evidence sentences on two recommendations.
- **About:** the Correlation step and three missing links in the pipeline diagram; choosing a step shows what depends on it; raw row counts read from `data/source_samples.json`; each limitation links to the dashboard views it affects.

## 3. Reusable pieces introduced

| File | Purpose |
|---|---|
| `shared/tokens.css` | Every colour, size, space, radius and motion value |
| `shared/theme.js` | Applies the saved theme before first paint |
| `shared/feedback.js` | Loading, empty, missing, partial and error messages; one screen-reader live region; per-figure failure handling |
| `shared/controls.js` | Modified badge, reset button, settings summary |
| `shared/section-nav.js`, `shared/section-nav.css` | Contents list and section picker for a long page |
| `shared/figure-export.js` | Figure heading row, download button, caption on saved images |
| `dashboard/toolbar.js` | The filter bar's docking rules, in one function |
| `dashboard/link.js` | Reads and writes dashboard links |
| `dashboard/selection.js` | The marked place shared by Map and Correlation |
| `dashboard/caption.js` | Builds a saved figure's caption from the page as it stands |

No dependency was added to the site. The test folder gained none either.

## 4. Design tokens and palette

- Colours are written as `oklch()` in `shared/tokens.css`, with separate families for surfaces and text, city identity, crime groups, a sequential ramp, map-row hues, a diverging pair and feedback states.
- **Compatibility fallback:** Plotly, Leaflet and the saved images need hex values, so `shared/display.js` holds the chart colours as hex and `COLOR_TOKENS` names the token each one mirrors. `palette.test.js` fails if the two drift apart. A data colour is changed in both files.
- City colours are the originals, with one exception: San Francisco's teal in light mode went from `#1baf7a` to `#24a474` to reach 3:1 on white.
- Tests reject any raw colour outside `tokens.css`, any font size that is not a token, and any token that is defined but unused.

## 5. State, resets and links

Full detail is in `frontend/README.md` ("Filter bar", "Each tab's own settings", "Marking a place").

| State | Lives for | Reset by |
|---|---|---|
| Theme | Across visits (`localStorage` key `bda594-theme`) | The theme switch |
| Cities, measure, dates, crimes | The page load | Each setting's Reset, or Reset filters |
| A tab's own settings | The page load | That tab's reset; never by Reset filters |
| Marked place | The page load | Clear selection, or choosing the place again |
| Open tab, filter bar open or docked | The page load | Not changed by any reset |

Nothing else is stored. A reload opens the defaults.

**Link format:** `dashboard.html?cities=LA,SD&crimes=Violent&measure=rate&from=2025-01-01&to=2025-12-31#map`. Every part is optional and checked against the data. A message above the tabs says what the link set and names anything it could not use. Correlation always uses rates, so the Measure filter is shown locked there and the reader's own choice returns on other tabs.

## 6. Acceptance matrix

Evidence names the test files in `frontend-tests/` and the browser checks in the patch notes. "Browser" means headless Edge.

| ID | Decision | Status | Evidence |
|---|---|---|---|
| D01 | Hybrid dashboard | Pass | `filter-toolbar.test.js`, `page.test.js`; browser: docking moves content 0 px, no sideways scroll (TASK-011) |
| D02 | Adaptive toolbar | Pass | `filter-toolbar.test.js` (fresh state, automatic and pinned modes, Escape, focus protection, resets leave the bar alone); browser scroll passes (TASK-011) |
| D03 | Hierarchical filters | Pass | `filter-toolbar.test.js`, `pills.test.js`, `filters.test.js` (folded categories, mixed group state, folding changes no selection) |
| D04 | Indicators and resets | Pass | `filter-toolbar.test.js`, `components.test.js` (counts, scoped resets, cleared at defaults) |
| D05 | Three-tier controls | Pass | `exploration.test.js`, `trends.test.js`, `statistics.test.js`, `correlation-tab.test.js` (per-tab counts and resets, Measure lock and its explanation) |
| D06 | Contextual composition | Pass | Screenshots at five widths in both themes (TASK-012, TASK-013); judged by eye, not by a test |
| D07 | Visual hierarchy | Pass | `tokens.test.js` (type and spacing tokens only); screenshots in both themes |
| D08 | OKLCH semantics | Pass | `palette.test.js` (gamut, token-to-chart equality, contrast, colour-vision simulation), `tokens.test.js`; exports compared with baseline |
| D09 | Adaptive navigation | Pass | `banner.test.js`; browser: sticky layers measured at phone, landscape and desktop sizes (TASK-011, TASK-014) |
| D10 | Linked exploration | Pass | `link.test.js`, `dashboard-link.test.js`, `tab-links.test.js`, `exploration.test.js`, `home.test.js`; fixtures show marking changes no value |
| D11 | Layered explanations | Pass | `exploration.test.js`, `figure-export.test.js` (LA warning stays visible and is in the saved caption) |
| D12 | Responsive composition | Pass, with limits | Audit at six window sizes: no sideways scroll, no control under 24 px (TASK-014). Limits: one browser, no real device |
| D13 | Purpose-driven motion | Pass | `tokens.test.js` (motion tokens only); browser: no running transition with reduced motion on (TASK-014) |
| D14 | Home preservation | Pass | `home.test.js`, `content.test.js`; `home.json` fixture differs from baseline only in link addresses and one link label |
| D15 | Lessons editorial layout | Pass | `recommendations.test.js`, `components.test.js`; text fixture reconciled against baseline (TASK-013) |
| D16 | About enhancements | Pass, with limits | `about.test.js` (dependencies, raw rows match the data file, limitation links). Limit: three facts shown as "Not recorded" |
| D17 | Figure architecture | Pass | `figure-export.test.js`, `components.test.js`; 49 sample exports save at 1950 px and 300 dpi in both themes |
| D18 | System feedback | Pass | `dashboard-states.test.js`, `components.test.js`, `exploration.test.js` (loading, failed file, retry, one failed tab, one failed figure, missing library) |
| D19 | Stateless analysis | Pass | `filter-toolbar.test.js`, `banner.test.js` (only the theme stored); browser reload check (TASK-011) |

### Release gates

| Gate | Result |
|---|---|
| No unapproved content or calculation change | Met. Fixtures identical to baseline except the documented additions (section 7) |
| Tests pass | 522 of 522 |
| No known critical accessibility or navigation regression | Met; limits listed in section 10 |
| Static deployment check | Done locally (section 8) |
| No fabricated metadata | Met; unverified facts read "Not recorded" |
| No new dependency | Met |

## 7. Regression results (phase 7 run)

Run against commit `29f5ab2`, served from a copy laid out as GitHub Pages publishes it.

- **Tests:** 522 pass, 0 fail (Node 26, jsdom).
- **Analytical fixtures:** 14 files covering nine filter configurations across the five tabs, the Home findings and the two editorial pages. All 14 are identical to phase 6. Against the phase 0 baseline, every chart value, total, rate, coefficient and coverage note is unchanged; the differences are additions:
  - new buttons and instruction lines for marking a place;
  - the Compare line that points to Trends;
  - the Measure filter shown locked on Correlation (the chart always used rates);
  - Home card links that carry the filter selection;
  - the Recommendations contents list and evidence sentences.
- **Exports:** 49 sample figures save in both themes with the same names, 1950 px width and 300 dpi tag. Dashboard images are taller than the baseline by the caption (approved in phase 0).
- **Accessibility audit:** four pages and five tabs at 360, 390, 768, 1024, 1440 px wide and a phone on its side. No sideways scroll, no control under 24 px, no console error. axe-core 4.10 (WCAG 2.2 A and AA rules) at 390 and 1440 px in both themes reports nothing.
- **Speed** (median of 5 local loads, same machine as the baseline):

  | Page | Ready, baseline | Ready, now |
  |---|---|---|
  | Home | 775 ms | 670 ms |
  | Dashboard | 1,890 ms | 1,466 ms |
  | Recommendations | 764 ms | 764 ms |
  | About | 853 ms | 869 ms |

  Filter and tab changes take 0 to 103 ms (baseline 1 to 142 ms). Local timings vary by tens of milliseconds between runs; read these as "no slower", not as a measured speed-up.

## 8. Deployment check

- **Method:** the committed `frontend/` folder was extracted from git and served under `/BDA594-Group-Project/`, the path GitHub Pages uses.
- **Asset paths:** 112 relative references in the HTML, CSS and JavaScript were checked against the tracked files with exact letter case (GitHub Pages is case-sensitive; Windows is not). None is missing and none starts at the server root.
- **Direct links and refresh:** 14 addresses were opened and then reloaded, including each dashboard tab, a filter link, a link with wrong values and section links on both editorial pages. Every one opened the right tab or section, kept it after a reload, requested nothing outside the sub-path and logged no error. Every in-site link returned 200.
- **Workflow:** `.github/workflows/pages.yml` is unchanged and still publishes `frontend/`.
- **Not done:** no push and no live deployment. The Docker image and the Google Sites embed were not run.

Two findings for the team:

1. `https://bdanalytic.github.io/BDA594-Group-Project/` answers (200). `https://christianbyars.github.io/BDA594-Group-Project/`, the address `frontend/README.md` and its embed example used, returns 404. The README now gives the `bdanalytic` address. This clone's remote is the `ChristianByars` repository, and `github.com/bdanalytic/BDA594-Group-Project` is a separate repository, so a push to the remote does not by itself update the live site.
2. No page declares an icon, so browsers ask for `/favicon.ico` and get a 404. This was so before the modernization.

## 9. Content preservation and provenance

- **Home:** every finding from the baseline is present; none was added. One sentence block was added that states the scope the findings cover, computed from the same data.
- **Recommendations:** all baseline text and the events timeline are present. Two evidence sentences were added, each pointing to an existing dashboard view.
- **About:** all team, course and narrative content is present. Added: the Correlation step; links from the raw exports and the lookups to the export step, which `export.py` shows; raw row counts read at load from `data/source_samples.json`.
- **Removed file:** `frontend/about-content.js`. Nothing loaded it; the About page reads `frontend/about/about-content.js`. The removed copy held an older biography for one team member and was otherwise the same.

## 10. Decisions made without explicit guidance, limits and debt

**Decisions**

- Only the theme is stored between visits (approved in phase 0).
- Saved dashboard figures gained a caption strip, so they are taller (approved in phase 0).
- Marking a place is emphasis only and never filters.
- The map's keyboard route is a picker under each map; the map shapes themselves are not focusable.
- San Francisco's light-mode teal was darkened slightly for contrast.

**Known limits**

- Tested in headless Edge only. No screen reader, no real phone, no Safari or Firefox, no text-only zoom.
- Under simulated tritanopia the Los Angeles blue and San Francisco teal are close. Every chart also names its cities in text.
- Pill borders are below 3:1 in light mode, as before; the pills carry text.
- The open filter bar covers most of a phone screen; it scrolls inside itself.
- In a frame sized to the whole page (the Google Sites embed), the filter bar and page links cannot dock and stay in place.
- The About contents list keeps its own text size; the Recommendations list uses the shared one.

**Technical debt**

- The About page keeps its own copy of the contents-list styles in `about/about.css`; Recommendations uses `shared/section-nav.css`. They were not merged because the two differ in breakpoint and sizes, and merging would change the About page's appearance.
- Chart colours exist twice, as tokens and as hex (section 4). A test keeps them equal.
- A few constants and helpers are exported but used only inside their own file.

## 11. Screenshots and export samples

Before and after captures for every phase (screenshots at five widths in both themes, fixtures, export samples, audit output and timings) are in folders beside the repository named `modernization-baseline` and `modernization-phase1` to `modernization-phase7`. They are about 80 screenshots and 49 exports per phase and are not committed.

## 12. Proposed follow-up (not part of this work)

1. Decide how changes reach the `bdanalytic` repository that publishes the live site.
2. A screen-reader pass (NVDA or VoiceOver) and a pass on a real phone, Safari and Firefox.
3. Add a site icon.
4. Merge the About contents-list styles into the shared stylesheet.
5. Make map areas focusable, if the picker proves not to be enough.
6. A stronger outline for the marked map area in dark mode.
7. Supply size, update frequency and licence for the source datasets, if the team can verify them.
