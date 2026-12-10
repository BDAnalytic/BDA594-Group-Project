# Patch notes: Click beside a slide to move the home carousels

## What changed

- **The side strips are buttons.** On each home card's carousel, the strips at either side of the slide, where the neighboring slides peek in, now move one slide that way when clicked or tapped. A hover shows a chevron and a faint wash, so the strip reads as clickable.
- **Each strip is as wide as the peek strip, at least 28 px**, and is gone where no slide lies that way (no "previous" on the first slide, no "next" on the last), matching the edge fade.
- **A click counts as the reader moving the carousel**, like a dot: it waits 10 seconds after the last click before moving on by itself.
- **Keyboard and screen readers.** The strips are out of the tab order, since the dots and their arrow keys already move the carousel from the keyboard. Each strip is named for the slide it leads to ("Show: A month"), so a screen reader that reaches it hears where it goes.

## Follow-up: a chevron in the fade, and the card's full sides

- **Only a chevron shows.** The wash over the strip is gone. While the pointer is on a side, a chevron fades in within the existing faded strip, centered on the slides; nothing else changes on screen.
- **The sides reach the card's edges.** Each side's button now runs from the card's inner edge in to the end of the faded strip (about 39 px on a desktop card, 31 px on a phone), measured by `carousel.js` (`--edge-previous`, `--edge-next`) and kept up to date as the card resizes.
- **And its full height**, above and below the carousel: the kicker, heading and answer rows too. The card's links, the Open link among them, sit above the buttons, so they keep their own clicks.
- `setUpCarousel` takes a `frame`, the card, for the buttons; the chevrons stay in the track's stage. Setting a carousel up again replaces its buttons rather than adding more.
- Tests: the buttons sit on the card, the chevrons in the strips, a chevron shows only while the pointer is on its side, the sides are measured, and a second setup keeps one button a side. `tokens.test.js` lists `--edge-previous` and `--edge-next`.

## Files

- `home/carousel.js`: wraps each track in a stage (`.period-stage`) holding the two chevrons, and puts the two side buttons on the card, measured to its edges; they move a slide, count as the reader's move, and are named and hidden as the current slide changes.
- `home/home.js`: passes each card to its carousel as the frame.
- `home/home.css`: the stage, and the strips' place, size, chevron and hover wash.
- `frontend/README.md`: the home page section describes the strips.

## Tests

- `home-carousel.test.js`: a strip click moves one slide each way, names the slide it leads to, and is hidden at the ends; a strip click waits RESUME_MS before the carousel moves on by itself.
