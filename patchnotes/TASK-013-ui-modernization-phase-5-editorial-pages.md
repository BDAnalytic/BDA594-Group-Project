# Patch notes: UI modernization, phase 5 (editorial pages)
Task TASK-013 · 2026-12-09

Phase 5 of `docs/UI_UX_MODERNIZATION_PLAN.md`: decisions D14 (Home), D15 (Lessons & Recommendations) and D16 (About), and the page-to-dashboard links of D10.

## For users

### Home
- **Scope first.** The page now opens with what every finding covers: the crimes and dates, why Society and Other are left out, and three figures worked out from the data (offenses counted, cities, days covered).
- **All four findings are kept**, with their text and numbers unchanged. The Compare finding leads, with more room and a larger answer.
- **Each card opens the dashboard on the same crimes and dates**, so a finding can be checked against the charts. The dashboard says above its tabs what the link set.
- **The poverty card opens Correlation** (it opened the Map), and its link reads "Open Correlation". Correlation is the tab that plots offense rate against poverty.
- **Three closing links**: the dashboard, the recommendations, and how the data was built.

### Lessons & Recommendations
- **Table of contents**, as on the About page: on the left on wide screens, marking the section being read; a "Jump to section" picker on narrow ones. Every section has its own address.
- **Two recommendations point at the dashboard view that shows the problem**: "Publish when and where" (Hour of day has no San Diego line; the LA map can only shade 21 areas) and "Publish every offense type" (Society crimes, with the LA undercount warning). The recommendations themselves are word for word as before.
- **On phones, the events under the timeline read as a vertical timeline** instead of a table that scrolled sideways. Every event, sentence and source is still there.

### About
- **The methodology diagram shows dependencies.** Choose a step and everything downstream of it stays lit while the rest fades; the details panel lists the same steps in words, and Clear selection puts the diagram back.
- **The diagram now includes the Correlation tab** and two links the code has but the diagram lacked: the export step also reads the raw city files and the reference lookups.
- **City datasets show their raw row counts** (448,973 for Los Angeles, 549,409 for San Diego, 1,067,050 for San Francisco, from the raw exports), beside the comparable offenses.
- **"Not recorded"** now shows where a source's size, update frequency or license was never written down, so a blank is not read as "none".
- **Limitations link to the dashboard views they bear on.**

## Deliberate changes to note
- New copy, all short and structural: "What these findings cover", the three figure labels, "Go further" and its three links, "Open Correlation", two evidence sentences on the Recommendations page, and six link labels under the About limitations. No existing sentence was removed or rewritten.
- PNGs saved from the Recommendations page on a wide screen are taller than before. They keep their on-screen layout, and the layout is narrower beside the table of contents, so their text prints larger.

## For editors
- `shared/section-nav.css` (new): the table of contents and picker styles for any page; token `--section-nav-link-size`. The About page keeps its own copy of these rules under its `about-` class names, which its tests pin; folding the two together is left for the cleanup phase.
- `shared/content.js`: `home.scope`, `home.next`, and optional `evidence` on a recommendation. `shared/content-format.js` checks them, and a page link may carry a query.
- `home/home.js`: `offensesCounted`, `findingLinks`. `recommendations/recommendations.js`: `setUpNavigation`.
- `about/about.js`: `downstreamOf`, limitation `views`, raw rows on dataset cards. `about/about-content.js`: the `correlation` step, three links, `rawRowsOf`, `views`.

## Tests
- `home.test.js`: the scope figures worked out again from the data files; the card order; the links with their filters; the closing links.
- `recommendations.test.js`: the table of contents and picker; the stylesheet order; evidence on exactly the items that have it; table roles.
- `about.test.js`: the Correlation step and new links; `downstreamOf`; the highlight, its words and Clear selection; raw rows, with and without the file; "Not recorded"; limitation links and their validation. Existing tests follow the downstream highlight and the third data file.
- `content.test.js`: link addresses with a query; the new content checks.
- 511 of 511 pass on Node 26.

## Checked in a browser (headless Edge)
- At 1440 × 900, 1024 × 768 and 390 × 844: no console errors or warnings on the three pages; Home and Recommendations do not scroll sideways.
- Home's 481,840 offenses equals the dashboard's header total after following a card's link; the poverty card lands on Correlation.
- Recommendations: a jump by link or picker lands the section clear of the sticky bars and marks it current.
- About: choosing Boundary files lights Standardize through the five tabs and fades the other sources and Clean; Clear selection returns focus to the step.
- Dashboard fixtures are unchanged from phase 4. All 49 sample exports save.

## Known and left for later phases
- The About page still scrolls sideways by about 39 px at 390 px wide. This is the same as before the modernization began and is on the phase 6 list.
- The About page's table of contents is set at 30 px (`--size-ui`), which predates this work. It is left as it is; the Recommendations one uses 16 px.
- The scorecard table on the Recommendations page is still cramped on phones (phase 6).
