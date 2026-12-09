# BDA594 — UI/UX Modernization Plan

**Target:** BDA594 Group Project — https://bdanalytic.github.io/BDA594-Group-Project/

**Audience:** Claude / repository implementation agent

**Scope:** Home, Dashboard (Trends, Compare, Statistics, Correlation, Map), Lessons & Recommendations, About.

## 1. Objective and design philosophy

Modernize the existing website into a professional analytical application with a webpage-oriented design. Combine the precision, reproducibility and responsiveness of analytical software with the natural scrolling, editorial hierarchy and accessibility of a polished research website.

This is a modernization of an existing product, not a greenfield redesign. Preserve what the website communicates and what its analytical tools accomplish. Improve how users discover, understand and interact with that material. Avoid dashboard templates that turn every section into a card, permanent sidebars that consume analytical space, and decorative effects that interfere with research.

The homepage communicates the research and findings; the dashboard enables investigation; the two editorial pages explain methodology, implications and limitations. All share one visual language.

### Requirement conventions

- **MUST:** Confirmed requirement or preservation constraint. Implement and test.
- **SHOULD:** Proposed enhancement; inspect feasibility and justify any omission.
- **MAY:** Discretionary implementation choice; adopt only if it improves the product.
- Examples, mockups, colors and timing ranges are guidance, not verified research results or rigid pixel specifications.
- The 19 decisions in the traceability matrix are authoritative. Decision 19 supersedes earlier cross-visit analytical persistence proposals.

## 2. Non-negotiable constraints

- Preserve existing homepage content, research findings, written sections, timeline, team information, citations and source links. Presentation and organization may change; substantive rewriting or removal requires approval.
- Preserve all existing analytical capabilities, calculations, denominators, aggregation rules, dataset coverage, taxonomy, joins, statistical definitions, data-quality qualifications and export functionality.
- Never invent dataset sizes, record counts, dates, statistical results, significance, source attribution or pipeline dependencies.
- Never equate missing data with zero, imply causation from correlation, or conceal known reporting limitations.
- Preserve the existing static-site deployment model and compatibility with GitHub Pages and the existing alternative deployment mechanism. Verify actual repository configuration before changes. Do not introduce a framework, backend, accounts or build system merely to implement this redesign.
- Preserve both light and dark themes, existing city identities, and useful existing pill controls.
- Maintain functional parity across desktop, tablet and mobile; layout may differ.
- Prefer reuse and targeted refactoring over duplication or wholesale replacement. Do not modify generated data or pipeline logic for cosmetic reasons.
- Do not silently change default analytical settings, interpretation or figure export scope.

## 3. Preliminary repository audit (Phase 0)

Read this entire specification before editing. Scan the repository and identify actual entry points, dependencies, data flow and deployment constraints. The planning discussion did not independently verify live rendered layouts or mobile behavior; establish a real browser baseline before implementation.

Produce an audit covering:

1. Page and dashboard-tab inventory, including existing sections, findings, controls, interactions and navigation.
2. Shared CSS tokens, typography, components, themes, breakpoints, chart/map libraries and existing reusable utilities.
3. State ownership, default values, URL handling, filter dependencies, event listeners, tab switching and theme persistence.
4. Data sources, pipeline outputs, schema, spatial identifiers, coverage limitations and existing warnings. Trace each visualization to its actual data and calculations.
5. Export implementation, output formats, dimensions, fonts, annotations, theme handling and existing user options.
6. Existing loading, empty and error states; identify asynchronous race conditions and failure boundaries.
7. Existing tests, deployment workflow and baseline performance. Capture screenshots at representative desktop, tablet and phone sizes in both themes.
8. Redundant CSS, duplicate components, dead code candidates and technical debt. Do not delete code solely because a text search finds no references; verify runtime usage.

Record baseline analytical outputs for representative default and non-default configurations. Include all five tabs, city combinations, date ranges, crime categories, measurement modes and known incomplete-reporting periods. Record export samples. Use these as regression fixtures.

Before major architectural changes, identify affected files, reusable mechanisms, dependencies, risks and any conflicts with this specification. Seek approval for substantive content changes, altered statistical behavior or architectural migrations. Non-blocking warnings should be documented rather than stopping unrelated work.

## 4. UX principles and design laws

Apply these principles as practical review criteria, not decorative labels or universal rules. When principles conflict, prioritize analytical correctness, accessibility and user control.

| Principle | Application |
|---|---|
| Aesthetic-usability effect | Polished typography, spacing and restrained visual styling without hiding limitations. |
| Law of proximity | Place controls, legends, units and warnings near the figures they affect. |
| Von Restorff effect | Reserve strong emphasis for genuinely important findings, changes or warnings. |
| Zeigarnik effect | Clearly communicate unfinished loading/export operations; do not manufacture engagement loops. |
| Tesler's law | Manage unavoidable analytical complexity through appropriate defaults and layered controls. |
| Prägnanz | Prefer simple visual grouping and legible chart compositions. |
| Serial position effect | Put essential orientation first and useful next actions at section endings. |
| Progressive disclosure | Reveal granular filters and technical explanations when needed. |
| Common region | Group related controls and comparative figures without excessive containers. |
| Goal-gradient effect | Show meaningful progress for operations with measurable progress; avoid artificial progress. |
| Similarity | Consistent pills, figure toolbars, navigation and semantic encodings. |
| Recognition over recall | Visible selections, labels, legends and contextual navigation. |
| Pareto principle | Prioritize high-value common workflows; preserve less common capabilities. |
| Occam's razor | Use the simplest maintainable implementation satisfying the requirements. |
| Parkinson's law | Bound implementation phases and avoid unnecessary expansion of scope. |
| Uniform connectedness | Visually associate related data, controls and provenance. |
| Paradox of the active user | Make controls discoverable without requiring users to read a manual first. |
| Cognitive load | Separate global, tab and figure controls; avoid redundant information. |
| Default effect | Preserve meaningful defaults and provide predictable resets. |
| Peak-end rule | Make discovery and completion, especially exports, clear and satisfying. |
| Fitts's law | Provide adequately sized, spaced interaction targets. |
| Hick's law | Organize choices by relevance and hierarchy without removing capabilities. |
| Jakob's law | Reuse familiar web conventions and existing successful patterns. |
| Doherty threshold | Provide prompt feedback; avoid blocking input for animations or recalculation. |
| Overview, filter, details-on-demand | Orient users before granular investigation. |
| Visibility of system status | Distinguish loading, valid results, missing data and errors. |
| Error prevention and user control | Preserve selections, offer explicit resets and avoid hidden changes. |

## 5. Global design system

### 5.1 Semantic OKLCH color architecture (Decision 8)

MUST centralize colors in the existing token system or a compatible extension. Use OKLCH as the primary authored color representation. Preserve Los Angeles blue, San Diego orange and San Francisco teal/aqua identities. Claude may refine hue, lightness and chroma to improve perceptual balance, accessibility and harmony; exact values are not predetermined.

Maintain separate token families:

- City identity and categorical series colors.
- Sequential quantitative scales for ordered magnitudes.
- Diverging scales with a meaningful midpoint for signed quantities.
- Semantic feedback: information, success, warning and error.
- Interactive states: hover, focus, selected, disabled and active.
- Neutral surfaces, text, borders, gridlines and muted content.

Use neutral text for primary numerical statistics and restrained horizontal city accents where useful. Do not color every statistic by city. Avoid implying that a positive correlation is good or a negative correlation is bad through red/green semantics. Use meaningful scale legends, units and midpoint labels. Preserve distinct missing-data styling.

Adjust lightness and chroma for each theme. Test contrast against actual backgrounds, color-vision deficiencies and gamut clipping. Provide labels, line styles, patterns or symbols when color alone would be ambiguous. Validate browser, chart-library, canvas/SVG and export compatibility; convert to supported RGB/HEX at rendering boundaries when necessary rather than maintaining conflicting palettes. Document any unavoidable fallback values.

### 5.2 Typography and hierarchy (Decision 7)

Use typography, whitespace, alignment and contrast as the primary hierarchy; reserve color for meaning. Preserve existing font families unless the audit identifies a compelling reason to change them. Define reusable tokens for page titles, section headings, figure titles, body copy, captions, control labels and numerical displays. Use tabular numerals for aligned comparisons. Keep decimal precision consistent where statistically appropriate; do not round away meaningful differences or change underlying values.

Maintain comfortable editorial reading widths while allowing figures and tables to use available width. Use semantic heading levels and restrained weights. Ensure labels and captions remain legible in both themes and at browser zoom.

### 5.3 Context-dependent composition (Decision 6)

| Content | Preferred composition |
|---|---|
| Summary statistics | Compact cards or grouped metrics with restrained accents |
| Related city comparisons | Shared analytical region, consistent alignment and scales |
| Standalone charts | Minimal or borderless presentation where appropriate |
| Maps | Defined viewport with accessible controls and legend |
| Settings | Clearly grouped controls, expandable where appropriate |
| Editorial text | Borderless reading layout with section dividers |
| Tables | Structured rows and columns with meaningful alignment |
| Warnings | Contextual placement adjacent to affected data |

Use shared spacing, radius, border and elevation tokens. Avoid excessive shadows, nested cards, oversized padding and uniform containers that waste analytical space. Let content determine layout rather than forcing every figure into an identical grid.

### 5.4 Shared component architecture

Reuse or extend existing components for navigation, pills, filter groups, reset controls, modified indicators, figure headers/toolbars, legends, warnings, loading/empty/error states, editorial table of contents, dataset metadata and evidence links. Prefer small composable utilities over a generic framework that obscures figure-specific behavior. Keep semantic HTML and existing deployment compatibility.

### 5.5 Purpose-driven motion (Decision 13)

Motion should explain a change rather than decorate it. Editorial pages may use restrained entrances and scroll reveals; dashboard interactions should remain fast and predictable. Centralize durations and easing tokens.

| Interaction | Suggested starting range |
|---|---|
| Hover | 80–120 ms |
| Pill selection | 100–150 ms |
| Accordion / toolbar | 180–250 ms |
| Compatible chart updates | 150–300 ms |
| Tab transitions | 100–180 ms |
| Map navigation | 250–500 ms |
| Editorial entrances | 300–500 ms |

These are discretionary tuning ranges. Feedback must begin immediately, animations must be interruptible, and input must never wait for a transition. Respect prefers-reduced-motion. Avoid layout jumps, repeated entrance effects and misleading interpolation between incompatible units or datasets. Exports are static.

### 5.6 Context-aware responsive composition (Decision 12)

MUST preserve analytical capabilities on every supported device. Use responsive grids and container queries where appropriate, with suitable fallbacks. Do not simply shrink desktop charts or create a separate mobile codebase.

| Component | Wide screens | Narrow screens |
|---|---|---|
| Global filters | Expandable sticky toolbar | Compact expandable panel |
| Tabs | Horizontal navigation | Scrollable accessible navigation |
| Metrics | Multi-column | Compact reflow/stack |
| City comparisons | Side by side | Stacked with synchronized comparable scales |
| Matrices | Full view | Contained scrolling if necessary |
| Maps | Large viewport | Touch-optimized viewport |
| Tables | Full width | Contained horizontal scroll; key columns where practical |
| Tooltips | Hover, focus, click | Tap and dismiss |
| Figure controls | Inline | Compact overflow when necessary |
| Editorial TOC | Sticky sidebar | Collapsible navigation |

Test portrait and landscape, touch, mouse, keyboard and browser zoom. Avoid page-wide horizontal overflow; local scrolling for genuinely two-dimensional data is acceptable. Prevent accidental page scrolling during intentional map gestures without trapping users. Ensure sticky layers do not dominate the viewport. Exports must not depend on viewport resolution.

### 5.7 Accessibility

Target WCAG 2.2 AA where applicable. Verify text contrast (4.5:1 normal, 3:1 large), meaningful non-text contrast, visible focus, logical tab order, keyboard operation and accessible names. Use appropriately sized targets (at least 24 CSS px or applicable spacing exceptions; aim for 44 px on touch where practical). Provide accessible selected/expanded states, status announcements without excessive chatter, and non-hover alternatives. Do not trap focus except in properly implemented modal dialogs. Ensure sticky elements do not obscure focused controls or anchor targets. Provide accessible chart summaries or equivalent data access where practical. Automated checks supplement, not replace, manual keyboard and screen-reader testing.

## 6. Global navigation (Decision 9)

Implement adaptive dual-layer navigation. Branding, page title and introductory material scroll naturally. Keep a compact main website menu available as appropriate when scrolling. Within Dashboard, keep the global filter toolbar and analytical tabs accessible in a coordinated sticky stack; tab-specific controls scroll with content and figure controls remain attached to figures.

Avoid duplicated navigation, overlapping sticky layers and excessive viewport consumption. Use consistent active-page/tab indicators, accessible links and anchor offsets. On small screens, compact or collapse layers while retaining access to all pages and tabs. Editorial pages retain conventional reading flow with their own section navigation. Verify navigation across all four pages and five tabs.

## 7. Dashboard interaction architecture

### 7.1 Hybrid webpage layout (Decision 1)

Use natural vertical page scrolling, an expandable sticky global filter toolbar and full-width analytical content. Do not introduce a permanent dashboard sidebar. Preserve existing pill-based selection and all analytical functionality. Organize figures into logical sections with meaningful headings and whitespace. Maintain responsive navigation and layout.

### 7.2 Adaptive filter toolbar (Decision 2)

The toolbar begins expanded on a fresh default visit. In automatic mode it collapses when the user scrolls into analytical content and expands when returning toward the filter region. Define stable thresholds/hysteresis to avoid flicker. The collapsed state retains a concise, accurate selection summary and an obvious expand control.

Manual expand/collapse overrides automatic behavior until the user explicitly changes the state or restores automatic behavior. Provide a discoverable way to restore automatic mode. Suspend automatic collapse while a user is interacting with controls, including keyboard focus within the panel. Preserve expansion mode and selections when switching dashboard tabs within the current session only. Resetting analytical filters must not change the expansion preference. Avoid scroll jumps, focus loss and hidden active controls. Respect reduced motion.

### 7.3 Hierarchical filter organization (Decision 3)

Keep primary controls (cities, dates, measurement) visible in the expanded toolbar. Keep secondary crime groups readily visible. Collapse granular individual crime categories by default. Preserve existing taxonomy and pill interactions. Group selection must accurately represent fully selected, partially selected and unselected states. Provide accessible mixed-state semantics and clear collapsed summaries. Individual category selection remains independent where supported. Collapsing a group must not alter its selections. Do not change existing filter semantics or defaults without approval.

### 7.4 Selection indicators and resets (Decision 4)

Distinguish current selection from modification relative to defaults. Show modified-setting counts on collapsed groups and relevant tab/settings labels. Counts represent modified controls, not arbitrary click counts; define and document counting rules for compound controls. Indicators disappear when settings return to defaults. Provide individual, group, global-filter and applicable tab/figure resets. A reset affects only its declared scope and preserves unrelated settings. Global filter reset does not reset tab or figure preferences or toolbar expansion. Apply consistently across all five tabs. Use accessible labels, not color alone.

### 7.5 Three-tier control hierarchy (Decision 5)

| Scope | Placement | Examples |
|---|---|---|
| Global | Above analytical tabs | Cities, dates, crime categories, measurement |
| Tab | Below tab navigation | Aggregation, variables, transformations, tab layout |
| Figure | Attached to affected figure | Zoom, legend, fullscreen, export, local settings |

Use the narrowest scope consistent with the actual analytical operation. Global changes affect all applicable tabs; tab settings affect only their tab; figure controls affect only their figure. Preserve independent tab and figure configurations while switching tabs in the current session. Avoid duplicated controls with conflicting state. Clearly explain context-specific constraints, such as correlation requiring normalized rates. Where a tab forces a measurement, preserve the user's global preference and restore it when leaving that context; never silently alter other tabs. Verify actual measurement requirements against existing calculations.

### 7.6 Context-aware linked exploration (Decision 10)

Distinguish three interaction types: hover is temporary emphasis; selection is persistent emphasis within the current session; filtering explicitly changes the analytical dataset. Selection alone must not silently recalculate statistics. Make persistent selections visible and dismissible. Do not imply that unrelated spatial units match.

Support contextual navigation between compatible views. Candidate connections include Home findings to Dashboard, Compare to Trends, Correlation to Map and back, Lessons & Recommendations to supporting evidence, and About limitations to affected figures. Preserve compatible current-session filters and independent tab settings unless the user explicitly follows a link that specifies a different configuration. Validate city, crime, date, measurement and spatial identifiers. Use stable URL parameters or equivalent static-site-compatible links for contextual entry points. Avoid inventing joins or linking to unsupported states. Clearly communicate any filter changes made by a contextual link.

### 7.7 Layered analytical explanations (Decision 11)

Provide four levels of explanation:

1. Orientation: always-visible concise description of the section and its purpose.
2. Interpretation: scientifically accurate contextual description of the displayed result.
3. Education: accessible tooltip or expandable explanation of unfamiliar terms and methods.
4. Methodology: detailed documentation or contextual link to About.

Apply to Spearman correlation, Gini coefficient, coefficient of variation, empirical probability, normalized rates, rolling averages, indexed trends and other existing methods as applicable. Explain units, denominator, aggregation and limitations. Do not imply statistical significance unless supported by actual tests. Critical methodological warnings remain visible beside affected data, never exclusively hidden in tooltips or collapsed sections. Avoid repeating lengthy explanations across pages. Exports retain essential context and warnings.

### 7.8 Stateless analytical experience (Decision 19; supersedes earlier persistence proposals)

Every fresh visit or reload without an explicit contextual link starts from existing application defaults. Do not save analytical filters, tab settings, figure settings, selections, zoom or toolbar expansion preferences to localStorage, sessionStorage, cookies, accounts or a backend for restoration across visits. Current-session state means in-memory state during the active dashboard document lifecycle, including tab switches. Preserve existing theme preference functionality as a separate UI preference.

Contextual links remain supported: explicit validated link parameters may initialize the intended analysis on entry. Unspecified settings use application defaults, not previous visits. Invalid or outdated parameters fall back safely with appropriate feedback. Do not introduce automatic full-session serialization or restoration. Preserve existing browser navigation conventions and avoid excessive history entries. No new persistence dependency is needed.

## 8. Shared figure architecture (Decision 17)

Standardize the figure shell, not every chart's internal composition. Reuse shared title/subtitle hierarchy, toolbar placement, accessible control patterns, typography, semantic colors, gridlines, tooltip styling, feedback states and export workflow. Figure-specific aspect ratios, chart types, axis ranges, ticks, transformations, annotations, legends and interactions remain flexible.

Provide only controls relevant to each figure. Preserve existing fullscreen, zoom, legend and export capabilities where present. Do not add inert icons or duplicate controls. Use comparable axis scales for side-by-side or stacked comparisons when appropriate; explicitly label independent scales when needed. Preserve meaningful zeros, units, dates, missing-data marks and reporting qualifications. Avoid misleading axis truncation or smoothing. Maintain chart readability in both themes.

### Publication-quality exports

Separate interactive UI from exported analytical content. Preserve existing formats and high-resolution capability. Exports must reflect the intended analytical configuration and existing export scope, not incidental hover state or interface clutter. Retain essential titles, units, legends, selected dates/categories, scale information and relevant methodological annotations. Exclude buttons, menus, hover cursors, transient tooltips and decorative animation. Validate font rendering, color conversion, clipping, margins and output dimensions independently of screen size. Do not silently alter whether an existing export represents a full series or a zoomed region; document and test that behavior. Compare exported data and labels with on-screen results.

## 9. Page-specific requirements

### 9.1 Home — content-preserving editorial redesign (Decision 14)

Preserve the current homepage's content, findings, identity and existing useful sections. Inventory them before restructuring. Apply the editorial composition discussed in planning: clear hero, research scale, featured/supporting findings, analytical entry points, credibility/methodology and closing exploration prompts where supported by existing content. This is a layout direction, not permission to replace existing copy or invent sections or statistics.

Improve typography, spacing, responsive flow, city accents and visual hierarchy. Use actual verified statistics. Link existing findings to reproducible dashboard configurations where feasible. Avoid duplicating full dashboard functionality. Keep relevant qualifications adjacent to findings. Introduce restrained editorial motion only when useful. Preserve existing calls to action and meaningful assets; seek approval for substantive content removal or rewriting.

### 9.2 Dashboard — targeted tab enhancements

The following tab-specific proposals derive from the earlier design audit, not a fresh verification of the live implementation. Shared decisions are mandatory; new analytical features below are SHOULD unless explicitly covered by a confirmed shared decision. Inspect actual code and data before implementing. Do not invent new statistical methods or silently change calculations. Report infeasible proposals.

#### Trends

- Group layout, temporal resolution and transformation settings by purpose; preserve existing controls and definitions.
- Keep units, aggregation intervals, date range and transformation context visible.
- Preserve existing reporting annotations, including any documented incomplete-coverage periods.
- SHOULD evaluate a visual date-range navigator. Clearly distinguish global date filtering from local figure zoom; do not make a zoom silently modify the dataset. If both are supported, label scope and provide independent resets.
- Maintain chronological order, meaningful gaps and comparable scales. Do not interpolate missing observations as real data.
- Test each supported aggregation and transformation against baseline values and export labels.

#### Compare

- Organize existing comparisons around volume, composition and timing where that matches actual content.
- Group related city figures and align labels, units and scales. Preserve city identities and existing data-quality patterns such as stripes or dotted segments where applicable.
- SHOULD enable linked highlighting across compatible figures without changing filters. Clearly distinguish counts, proportions and normalized rates.
- Keep qualifications adjacent to affected city comparisons; avoid unsupported rankings when coverage or denominators differ.
- Verify city toggles, category selection, ordering, denominators and exported comparisons.

#### Statistics

- Establish a clear hierarchy between primary descriptive metrics and advanced statistics without removing existing measures.
- Provide concise definitions and contextual interpretation for existing statistical measures, including Gini and CV where present. Handle undefined values explicitly.
- SHOULD evaluate progressive disclosure of advanced measures; preserve discoverability for an academic audience. Do not assume advanced statistics are unimportant.
- SHOULD evaluate an interactive empirical threshold query only if existing data and definitions support it. Specify the observation unit, sample, denominator, comparison operator, ties and missing-value treatment. Obtain approval if this introduces a new statistical method rather than exposing an existing one.
- Verify every existing statistic against baseline fixtures, including edge cases.

#### Correlation

- Preserve the actual correlation method and sample definition. Explain Spearman coefficients accurately where used; avoid unsupported significance and causal language.
- If existing analysis requires normalized rates per 100,000, visibly lock or disable incompatible count mode in this tab and explain why. Restore the global measurement preference when leaving. Verify against actual code rather than changing the method.
- SHOULD evaluate shared versus independent axis options for comparable scatterplots. Label units and scale differences; avoid implying comparability where unsupported.
- Support contextual selected-area links to Map and back where stable identifiers permit. Highlighting alone does not change correlation calculations.
- Display missing/insufficient sample states accurately. Preserve existing coefficients, filters, variable definitions and spatial aggregation.

#### Map

- Keep numerical legends, units, scale ranges and missing-data styling visible. Use appropriate sequential/diverging palettes and distinguish city identity from quantitative magnitude.
- Clearly identify actual spatial units, including the documented distinction between LA reporting areas and SD/SF ZIP-based units where applicable. Verify against repository data.
- SHOULD support click/tap-to-pin area inspection and clear dismissal. Consider multi-area comparison only if useful and supported by existing data; do not silently filter other figures.
- Support compatible links to Correlation using validated city and spatial identifiers. Do not assume ZIP codes and police reporting areas are interchangeable.
- Maintain touch/keyboard accessibility, map viewport responsiveness and existing navigation/export behavior. Avoid hiding legends behind controls.
- Test boundaries, joins, missing values, selected-area details and measurement changes.

### 9.3 Lessons & Recommendations — navigable editorial layout (Decision 15)

Preserve existing written content and timeline. Reuse the About page's existing table-of-contents pattern through a shared component. Provide active-section highlighting, direct URL anchors, sticky desktop navigation and collapsible mobile navigation. Use consistent editorial typography, spacing and reading widths. Adapt the existing timeline for narrow screens without removing information; a vertical arrangement is a candidate if appropriate.

Connect recommendations and findings to supporting dashboard configurations where evidence exists. Provide return/context links from relevant analytical views when useful. Do not fabricate supporting evidence or rewrite recommendations. Ensure keyboard-accessible navigation and correct anchor offsets.

### 9.4 About — enhanced editorial documentation (Decision 16)

Preserve existing structure, written methodology, team biographies, contributions and links. Extract the existing TOC into a shared editorial component. Standardize dataset descriptions and citation/source-link styling.

For each dataset, display verified metadata where available: name, originating organization, source link, file size (identify raw/processed/compressed basis), record count (identify processing stage), temporal/geographical coverage, pipeline role, transformations and known limitations. Omit or explicitly mark unavailable metadata. Do not estimate missing values or misrepresent dataset versions.

Enhance the existing pipeline diagram with accessible dependency highlighting. Selecting a source should highlight only its verified downstream dependencies; provide clear selection and reset behavior, keyboard support and a readable static fallback. Derive dependencies from actual code and outputs, not illustrative diagrams. Link methodological limitations to affected dashboard views and preserve critical warnings there. Avoid turning the entire page into a technical application.

## 10. Context-aware system feedback (Decision 18)

| State | Required behavior |
|---|---|
| Initial load | Layout-preserving placeholders and meaningful status |
| Recalculation | Local feedback; prevent stale results being mistaken for current ones |
| Valid zero | Display zero accurately |
| No matching records | Explain filter outcome and suggest relevant adjustments |
| Missing data | Explicit unavailable state; never substitute zero |
| Partial reporting | Display available data with visible qualifications |
| Dataset failure | Explain failure, preserve selections, offer retry where feasible |
| Figure failure | Isolate affected figure; keep unrelated figures usable |
| Export running | Non-blocking progress/status; prevent duplicate conflicting requests |
| Export success/failure | Accurate confirmation or recovery guidance |

Distinguish technical errors from methodological limitations. Never silently omit selected cities. Use semantic feedback tokens and accessible status announcements. Preserve layout dimensions during loading where practical. If previous results remain visible during recalculation, clearly label them as previous and prevent misleading exports. Guard against out-of-order asynchronous responses. Offer expandable diagnostics where useful without exposing sensitive or irrelevant internals. Use determinate progress only when measurable. Reuse existing mechanisms before introducing new abstractions.

## 11. Phased implementation

Work in dependency order. Each phase must end with a reviewable change set, relevant tests and a short report of changes, decisions, risks and unresolved issues. Do not wait until the final phase to test accessibility or responsiveness.

| Phase | Work | Exit gate |
|---|---|---|
| 0 — Audit | Inventory, baseline screenshots, analytical fixtures, deployment and export checks | Existing behavior documented; risks and conflicts identified |
| 1 — Design foundation | Semantic OKLCH tokens, typography, spacing, motion, theme compatibility | Both themes render correctly; palette and contrast checks pass |
| 2 — Shared components | Pills, indicators, resets, figure shells, feedback, editorial TOC | Components reusable and accessible; existing functionality retained |
| 3 — Navigation and filters | Sticky layers, adaptive toolbar, hierarchy, scoped state, stateless lifecycle | All filter and navigation scenarios pass |
| 4 — Dashboard | Migrate all five tabs; linked exploration, explanations, figure/export consistency | Baseline analytical parity and export checks pass per tab |
| 5 — Editorial pages | Home layout, shared TOC, timeline, provenance and evidence links | Content inventory reconciled; links and dependencies verified |
| 6 — Responsive/accessibility | Cross-device refinement, keyboard/touch, reduced motion, performance | Device and accessibility matrix completed |
| 7 — Validation/cleanup | Full regression, deployment smoke test, verified dead-code cleanup, documentation | Acceptance matrix complete; unresolved issues disclosed |

For each phase: inspect affected code, plan minimal changes, implement, test, review and refine. Prefer small commits if repository workflow permits. Do not overwrite unrelated user changes. Record technical debt separately from required work. Escalate blockers that threaten analytical integrity or confirmed requirements; continue independent work where safe. Avoid introducing dependencies without a documented benefit and compatibility check.

## 12. Testing and regression prevention

### Analytical correctness

Compare before/after outputs for representative configurations and edge cases across every tab. Verify counts, normalized rates, aggregation, proportions, statistical values, correlation coefficients, joins, missing values and coverage annotations. Use exact equality for discrete results and documented tolerances for floating-point values. A visual redesign must not change results. Test empty selections, valid zero, missing data, partial reporting, insufficient sample and invalid inputs.

### Interaction and state

Test global/tab/figure scope, independent resets, modified counts, partial group selection, toolbar automatic and manual modes, focus protection, tab switching and current-session preservation. Confirm reload/new visits use defaults except explicit contextual links; theme preference remains intact. Test invalid links, browser navigation, selected-area dismissal and hover versus selection versus filter semantics. Confirm forced measurement contexts do not overwrite global preferences.

### Visual and responsive

Capture representative before/after screenshots in both themes at approximately 360, 390, 768, 1024 and 1440 CSS px widths, plus landscape and zoom scenarios. These are suggested test widths, not mandatory breakpoints. Inspect actual content for clipping, overlap, readable labels, sticky stacking, whitespace, comparison scales and map interaction. Test reduced motion and color-vision distinguishability. Validate actual chart rendering rather than only CSS token definitions.

### Accessibility

Run available automated checks and manually test keyboard-only workflows, focus order, focus visibility, control names, selected/expanded states, screen-reader status announcements, touch targets, anchor navigation and chart alternatives. Record limitations honestly; do not claim formal compliance based only on automated scans.

### Exports and deployment

Compare exported figures with on-screen analytical state and baseline outputs. Check dimensions, clipping, legends, units, fonts, warnings, colors and absence of UI clutter. Test narrow and wide viewports. Verify static deployment paths, asset URLs, direct links, refresh behavior and existing GitHub Pages workflow. Smoke-test the alternative deployment if available. Do not deploy externally without authorization.

### Performance

Measure baseline and after-change loading, filter feedback, rendering and interaction responsiveness using comparable conditions. Avoid unnecessary full-page rerenders, duplicate listeners, repeated parsing, large new dependencies and layout shifts. Aim for prompt feedback (roughly 100 ms where feasible), and use localized status for expensive work. Document measured regressions and justified tradeoffs rather than inventing performance results.

## 13. Acceptance and traceability matrix

All confirmed decisions must be implemented or explicitly reported as blocked with evidence. A blocked requirement is not a pass. The following checks are minimum acceptance criteria.

| ID | Confirmed decision | Acceptance check |
|---|---|---|
| D01 | Hybrid dashboard | Natural scroll, sticky expandable filters, no permanent dashboard sidebar, existing functions retained |
| D02 | Adaptive toolbar | Fresh expanded state; automatic collapse/expand; manual override and auto restoration; focus protection; no reset-induced expansion change |
| D03 | Hierarchical filters | Primary/secondary controls visible; granular categories collapsed; correct mixed states; collapse does not mutate selections |
| D04 | Indicators and resets | Accurate modified counts; scoped resets preserve unrelated state; indicators clear at defaults |
| D05 | Three-tier controls | Global/tab/figure scope verified; independent current-session settings; context-specific constraints explained |
| D06 | Contextual composition | Appropriate cards, analytical regions, borderless figures and editorial layouts; no unnecessary nesting |
| D07 | Visual hierarchy | Shared typography/spacing; readable numerical formatting and headings in both themes |
| D08 | OKLCH semantics | Central tokens, preserved city identities, independent palettes, contrast and export compatibility verified |
| D09 | Adaptive navigation | Coordinated sticky layers; no obscured controls; all pages/tabs accessible on narrow screens |
| D10 | Linked exploration | Contextual evidence links; validated identifiers; visible dismissible selection; no silent filtering |
| D11 | Layered explanations | Orientation, interpretation, education and methodology; critical warnings remain visible and exportable |
| D12 | Responsive composition | Functional parity across devices; touch/keyboard; comparable scales; viewport-independent exports |
| D13 | Purpose-driven motion | Shared timing tokens; interruptible transitions; reduced motion; no blocking or misleading interpolation |
| D14 | Home preservation | Existing content inventory reconciled; editorial layout improved; no invented findings |
| D15 | Lessons editorial layout | Shared TOC, active sections, anchors, preserved content/timeline and grounded evidence links |
| D16 | About enhancements | Verified provenance and dependencies; shared TOC; preserved team/content; limitations linked |
| D17 | Figure architecture | Shared figure language, flexible chart internals, analytical parity and clean high-resolution exports |
| D18 | System feedback | Distinct loading/zero/missing/partial/error states; recovery; isolated failures; no misleading stale data |
| D19 | Stateless analysis | Fresh visits/reloads default; no cross-visit analytical storage; current-session tab state; explicit links and theme retained |

Additional release gates: no unapproved content or calculation changes; existing tests pass or failures are explained; no known critical accessibility or navigation regressions; static deployment smoke test completed where possible; no fabricated metadata; no new dependency without justification.

## 14. Final deliverables and implementation report

Deliver the modernized repository and a concise implementation report containing:

- Summary of changes by phase and page/tab.
- Files/components changed and reusable architecture introduced.
- Design token and semantic palette documentation, including compatibility fallbacks.
- State ownership, reset behavior and contextual-link schema documentation.
- Completed D01–D19 traceability matrix with pass/fail/blocked status and test evidence.
- Before/after screenshots and representative export samples.
- Analytical regression results, accessibility checks, performance measurements and deployment checks actually performed.
- Content preservation audit and provenance verification results.
- Decisions made without explicit guidance, deviations, unresolved blockers, known limitations and technical debt.
- Proposed follow-up work separated from completed mandatory requirements.

Do not claim tests were run, results verified or requirements completed unless evidence exists. If a proposed enhancement is not supported by existing data or architecture, explain the reason and provide a bounded alternative. Preserve the user's authority over substantive research changes.

## 15. Agent execution directive

Begin with Phase 0. Read the entire specification, inspect the actual repository and establish baseline behavior. Use the existing implementation as the source of truth for research content, statistical methods and data provenance. Implement the confirmed design decisions in dependency-aware phases, validating each phase before proceeding. Exercise technical discretion within the requirements, but do not reinterpret confirmed decisions as optional. Prioritize analytical integrity, content preservation, accessibility, responsiveness and maintainability over decorative novelty.

**One specification, multiple implementation phases. Professional analytical functionality, webpage-oriented presentation.**
