# Patch notes: hover cards
Task TASK-019 · 2026-12-09

## For users
- **Every hover popup has one look:** a rounded card with a header in the color of what you point at (city, crime group, segment or who a timeline event concerns), a large headline number with its unit, and the figures behind it in aligned rows. It follows the theme.
- **Compare:** each bar, segment, grid cell and hour point names its city and crime in the header. LA's undercounted bars keep their "Unreliable" warning, and empty grid cells keep their explanations.
- **Statistics:** the box plot's card gives the median day, the quartiles and the lowest and highest days; an outlier gives its date. The Lorenz curve's card gives the share of offenses on the lowest-crime days, and the Gini.
- **Correlation:** a place's rate leads, with the factor, offenses and population below.
- **Trends:** one card per period lists every line with a dot in its color, under a heading per city when each city has several lines. A thin guide line marks the hovered period.
- **Map:** the card shows beside the pointer above the page, so it is no longer cut off at the map's edge, with the crime figures first and the census values under their own heading. A tap shows it too.
- **Timeline:** an event's story opens in the same card, headed by its date and who it concerns.
- **Button tips:** the theme toggle, the download buttons, Follow scrolling, the Counts button and the filter count badge show their tip in a small card after a short rest of the pointer, or at once on keyboard focus, in place of the browser's slow tooltip.
- No number or warning changed.

## For editors
- New `shared/hover-card.js` (card markup, placement, the floating card and button tips) and `shared/hover-card.css`, loaded on every page.
- `drawChart` takes a fifth argument, `describe(points)`, returning a card model; `cardsFor(cards)` and `formatSpec(value, spec)` are in `shared/display.js`.
- Give a button a tip with `data-tip="…"`; `title` is no longer used for tips.
- New tokens: `--tip-title-size`, `--tip-text-size`, `--tip-value-size`, `--tip-head-ink`, `--tip-head-shadow`. Removed: `--chart-hover-fill`, `--chart-hover-border`, `--recommendations-timeline-popup-date-size` and `hoverBox` in `THEMES`.
- `recommendations.html` loads Source Sans 3 at weight 700 for the card headers.
- The plan this follows is `docs/HOVER_POPUP_PLAN.md`.
