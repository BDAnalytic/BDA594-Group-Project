# Patch notes: Banner parallax and county highlight

## What changed

- **The banner's emblems and county map follow the mouse.** Each emblem shifts with the pointer, up to 10, 13.5 and 17 px at the banner's edge from left to right, and the county map shifts up to 14 px the other way, so the emblems sit in front and the map behind.
- **The county under the pointer stands out**: its outline goes from 24% to 90% opacity, to a brighter color and from 1 to 2.5 px. It works across the whole map, under the title and buttons too, since the map is tested against the pointer rather than taking the hover itself.
- **One timing for everything.** The shift and the highlight are worked out in the same animation frame and ease out over the same 450 ms, so they move together. Leaving the banner eases everything back.
- A mouse or other hovering pointer drives it; touch does not. With reduced motion asked for, the layers stay still and only the highlight shows (without a transition, as everywhere on the site). The banner is shared, so every page has it.

## Follow-up: the emblems move only near the pointer

- **The map and the emblems move separately.** The map's drift (16 px across, 10 px up and down, against the pointer) and the county highlight work wherever the pointer is on the banner. Each emblem moves only while the pointer is on it or within 48 px of it (`EMBLEM_REACH`), fading out past its edge, so the pointer elsewhere leaves them still.
- **All three emblems move alike**: up to 8 px toward the pointer and up to 16° in 3D to face it.
- **Most sensitive at each emblem's centre.** The offset follows an ease-out curve across the emblem (1 - (1 - t)²): a quarter of the way out it is already 0.44 of full and halfway 0.75, levelling off toward the edges.
- Each layer is measured from its own place as laid out (`layoutBox`, before any shift or turn), so the motion does not feed back into itself.
- The values sit beside the layers in `base.css` (`--shift-x`, `--shift-y`, `--tilt`); `--banner-depth-emblem` and `--banner-depth-outlines` are gone from `tokens.css`. The shared 450 ms ease-out is unchanged.
- Tests: `banner-motion.test.js` checks the curve and the fade by distance, finding a layer's box, and the map and emblems moving separately in one frame.

## Follow-up: easing in on the way back

- Anything following the pointer still eases out. Anything going back to rest now eases in (`--ease-in`, `cubic-bezier(.32, 0, .67, 0)`: slow to start, quick to land) over the same 450 ms. That covers every layer and the lit county when the pointer leaves the banner, and an emblem when the pointer moves out of its reach.
- `banner-motion.js` marks those `is-returning`, and takes the mark off as soon as a layer or county follows the pointer again; `base.css` switches their curve. A county the pointer moves on from, while still on the banner, still fades easing out.
- Tests: `banner-motion.test.js` checks which layers and counties are marked on leaving, out of an emblem's reach, and back on the banner.

## Follow-up: the map tilts too

- The map now tilts in 3D toward the pointer as well as drifting (`--tilt: 60deg` on `.county-outlines`), measured from the banner's middle so its own tilt does not move the point it is measured from.
- The county under the pointer is now found by the browser's hit test (`elementsFromPoint`; each county takes it through `pointer-events: visibleFill`, and the banner's text and buttons above still take the clicks). The old way, `getScreenCTM`, leaves out the 3D perspective, so with any tilt it lit the wrong county: in a grid check, 19 of 49 points before, none of 41 after.
- While the layers still move after the pointer stops, the county under it changes, so the highlight keeps being checked each frame for one transition time (`--motion-banner`) after the last move.
- The highlighted county is now drawn at 80% opacity and 5 px wide.
- Tests: `banner-motion.test.js` checks the hit test (under the banner's text, only this map's counties) and the checks continuing until the layers settle.

## Files

- `shared/banner-motion.js` (new): `pointerOffset`, `countyAt` (maps the pointer into the map's coordinates, turn and shift included, and tests each county's shape) and `setUpBannerMotion`, which writes `--parallax-x` and `--parallax-y` on the banner and marks the hovered county `is-hovered`, once a frame.
- `shared/banner.js`: sets the motion up.
- `shared/base.css`: each layer's shift (`--depth` per layer), the hovered county's style, and the shared transition. The map's faintness moved from the whole SVG to each county's stroke opacity, so one county can be brighter than the rest.
- `shared/tokens.css`: `--motion-banner` (450 ms), `--ease-out`, `--banner-depth-emblem` (10 px), `--banner-depth-outlines` (−14 px) and `--county-hover` (light and dark).
- `frontend/README.md`: the banner section describes the motion.

## Tests

- `banner-motion.test.js` (new): the pointer's offset; finding the county under a point; the shift and highlight in one frame, once a frame; putting everything back on leaving; reduced motion; touch and screens without hover ignored.
- `tokens.test.js`: `--parallax-x` and `--parallax-y` are listed as properties a script sets.
