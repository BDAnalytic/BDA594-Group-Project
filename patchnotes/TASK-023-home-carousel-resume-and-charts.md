# Patch notes: Home page, carousels that resume, larger charts and emphasized figures

## What changed

- **The period carousels move by themselves again**, every 6 seconds. When the reader moves one (a swipe, a sideways scroll, a dot or the arrow keys on the dots), it waits until they have left it alone for 10 seconds, then carries on; each move starts the wait over. It holds while a finger is on it, keyboard focus is inside a slide, it is off screen or the tab is hidden. With reduced motion asked for, it never moves by itself. Focus left on a clicked dot and a resting pointer don't hold it, so the 10-second resume always happens.
- **The Map card's charts are wider.** Each city's chart has a row of its own beside the area's name, about 680 px wide on a desktop, and the full width of the slide on a phone.
- **The charts are drawn at their real size**, so their text is the same size at every window width, and larger: 13 px for the years and grid values, 15 px for each line's last value. When the years don't all fit, every other one is written. The three short cards' charts are taller (200 px), and their slides wider: the strip of each neighbor at the edges is 6% of the row, down from 10%.
- **The figures in each line stand out.** The numbers a line compares are set in the data font, bold and in the main text color: "**8,133** vs **4,134** offenses per 100,000 residents", "Poverty **28.2%** (city 16.3%)". The city figure each area is compared with stays muted. The lines have a little more space between them, and the notes and chart keys under a slide are larger.

## Files

- `home/carousel.js`: auto-advance (`ADVANCE_MS`), and the wait after the reader's last move (`RESUME_MS`); holds for touch, focus in a slide, off screen and a hidden tab.
- `home/year-chart.js`: draws at a given width and height in pixels, with room for its text worked out from it; `chartHost` redraws a chart when its box changes width, and `releaseCharts` lets go of the old ones on a redraw; `yearStep` thins the year labels.
- `home/home.js`: `withFigures` sets apart the `**marked**` figures in a line; the detail lines and notes mark theirs. Chart heights: 200 px in the short cards, 170 px a row on the Map card.
- `home/home.css`, `shared/tokens.css`: the Map card's chart rows; `.finding-figure`; `--home-period-note-size` (18 px); the chart text sizes (13 and 15 px); the edge strip (6%).
- `frontend/README.md`: the carousel's movement and the charts' drawing.

## Tests

- `home-carousel.test.js`: moving on by itself and wrapping; the 10-second wait after a dot, counted from the last move; a swipe and a sideways wheel counting as moves, its own scrolling and an up-and-down wheel not; holding for focus in a slide but not on a dot; reduced motion.
- `home.test.js`: runs with reduced motion, so no timer keeps it going; checks every year through each chart's screen-reader text, since a narrow chart writes every other year.
