# Patch notes: Banner parallax and county highlight

## What changed

- **The banner's emblems and county map follow the mouse.** Each emblem shifts with the pointer, up to 10, 13.5 and 17 px at the banner's edge from left to right, and the county map shifts up to 14 px the other way, so the emblems sit in front and the map behind.
- **The county under the pointer stands out**: its outline goes from 24% to 90% opacity, to a brighter color and from 1 to 2.5 px. It works across the whole map, under the title and buttons too, since the map is tested against the pointer rather than taking the hover itself.
- **One timing for everything.** The shift and the highlight are worked out in the same animation frame and ease out over the same 450 ms, so they move together. Leaving the banner eases everything back.
- A mouse or other hovering pointer drives it; touch does not. With reduced motion asked for, the layers stay still and only the highlight shows (without a transition, as everywhere on the site). The banner is shared, so every page has it.

## Files

- `shared/banner-motion.js` (new): `pointerOffset`, `countyAt` (maps the pointer into the map's coordinates, turn and shift included, and tests each county's shape) and `setUpBannerMotion`, which writes `--parallax-x` and `--parallax-y` on the banner and marks the hovered county `is-hovered`, once a frame.
- `shared/banner.js`: sets the motion up.
- `shared/base.css`: each layer's shift (`--depth` per layer), the hovered county's style, and the shared transition. The map's faintness moved from the whole SVG to each county's stroke opacity, so one county can be brighter than the rest.
- `shared/tokens.css`: `--motion-banner` (450 ms), `--ease-out`, `--banner-depth-emblem` (10 px), `--banner-depth-outlines` (−14 px) and `--county-hover` (light and dark).
- `frontend/README.md`: the banner section describes the motion.

## Tests

- `banner-motion.test.js` (new): the pointer's offset; finding the county under a point; the shift and highlight in one frame, once a frame; putting everything back on leaving; reduced motion; touch and screens without hover ignored.
- `tokens.test.js`: `--parallax-x` and `--parallax-y` are listed as properties a script sets.
