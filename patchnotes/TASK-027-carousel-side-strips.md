# Patch notes: Click beside a slide to move the home carousels

## What changed

- **The side strips are buttons.** On each home card's carousel, the strips at either side of the slide, where the neighboring slides peek in, now move one slide that way when clicked or tapped. A hover shows a chevron and a faint wash, so the strip reads as clickable.
- **Each strip is as wide as the peek strip, at least 28 px**, and is gone where no slide lies that way (no "previous" on the first slide, no "next" on the last), matching the edge fade.
- **A click counts as the reader moving the carousel**, like a dot: it waits 10 seconds after the last click before moving on by itself.
- **Keyboard and screen readers.** The strips are out of the tab order, since the dots and their arrow keys already move the carousel from the keyboard. Each strip is named for the slide it leads to ("Show: A month"), so a screen reader that reaches it hears where it goes.

## Files

- `home/carousel.js`: wraps each track in a stage (`.period-stage`) holding the two strip buttons, which move a slide, count as the reader's move, and are named and hidden as the current slide changes.
- `home/home.css`: the stage, and the strips' place, size, chevron and hover wash.
- `frontend/README.md`: the home page section describes the strips.

## Tests

- `home-carousel.test.js`: a strip click moves one slide each way, names the slide it leads to, and is hidden at the ends; a strip click waits RESUME_MS before the carousel moves on by itself.
