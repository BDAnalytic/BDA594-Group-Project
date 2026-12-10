# Patch notes: Home page, three findings in a row and a phone carousel
Task TASK-016 · 2026-12-09

A refinement after phase 7, asked for by the team: the first finding cards differed in size, and the poverty finding fits beside them.

## For users
- **Every card's answer sentence is the same size.** Phase 5 set the Compare answer at heading size (30 px) and gave Compare 60% of the row; it read as a second heading. All answers are now body size (18 px) and the cards are equal.
- **Three findings share the top row**: Compare, Statistics and "How do offense rates differ with poverty?". "Where are offenses concentrated?", with six lines per city, spans the width below them.
- **Between 601 and 1000 px wide**, the three cards stack one a row with their cities side by side.
- **On a phone (600 px and narrower) the three cards are a carousel.** One card is in view, with the cards beside it showing at the edges, which fade while more cards lie beyond. It moves on every 6 seconds. A Pause/Play button and three dots sit under it.
  - It holds while a finger, the mouse or the keyboard is on a card, while it is off screen and while the tab is hidden.
  - A swipe, a sideways trackpad move or a dot stops it until Play is pressed. Scrolling the page past it does not.
  - With reduced motion on, it starts stopped and moves without animation.
- No number, finding, link or calculation changed.

## For editors
- `home/carousel.js` (new): the carousel. `ADVANCE_MS` is the time per card; `CAROUSEL_MEDIA` the width where it starts, matching `home/home.css`.
- `index.html`: the three short cards sit in `#homeLead` / `#homeLeadTrack`, with `#homeLeadControls` after them. The poverty card moved above the busiest-area card. `finding-card-featured` is gone.
- `shared/content.js`: `home.carousel` holds the carousel's screen-reader label and button words; `content-format.js` checks them.
- New tokens: `--home-carousel-fade` (32 px, the width of each faded edge) and `--home-carousel-button-size`.

## Tests
- New `home-carousel.test.js`: dots and their names; carousel role only on a phone; moving on and wrapping; holding for pointer and card focus but not for focus on Play; a swipe, a sideways wheel and a dot stopping it; its own scrolling, a tap and an up-and-down wheel not stopping it; reduced motion; the edge fades; the keyboard bringing a card to the middle.
- `home.test.js`: the new card order, the row of three, and no card set apart.
- 531 of 531 pass.

## Checked in a browser (headless Edge)
- 1440, 1024, 900, 768, 600, 601, 390 and 360 px, both themes: no sideways scroll. At 1440 px the cards are 449 px wide; at 1024 px, 311 px.
- On a phone-sized window with touch: it moved on at 6 s and 12 s and wrapped to the first card; a real touch swipe stopped it; it stayed stopped for 6.5 s; Play started it again; a page scroll did not stop it.
- Reduced motion: it did not move in 7 s and its button read Play.
- Tab order at 390 px: each card's link, then Pause, then the dots; each focused card was brought to the middle.
- The audit (sideways scroll, controls under 24 px, axe-core at 390 and 1440 px in both themes, console errors at six sizes) reports nothing.

## Known limits
- On a phone the cards in the carousel are as tall as the tallest (the poverty card), so the Compare and Statistics cards have space above their links.
- Moving on by itself is motion the reader did not ask for. The plan (D13) asks that motion have a purpose; here it shows that more findings exist. The Pause button, the holds and the reduced-motion setting are there for readers who do not want it.
- Not tried on a real phone or in Safari, where scroll snapping and the edge fade can differ.
