# Patch notes: The banner as a hole in the ice

## What changed

- **An ice hole.** The banner's diagonal gradient is gone. The card now looks cut into the page: an icy rim with a lit lip below it, a floor lit in its middle, and walls that shade the edges. The walls sit over the county map but under the text, emblems and theme button.
- **The pointer is the reader's eye.** As it moves, the walls' shadow shifts against it, up to 30 px across and 20 px up and down: the near rim hides more of the floor and the far wall comes into view. The walls ease out as the pointer moves and ease in back to rest when it leaves, with the rest of the banner. On touch screens and under reduced motion the hole stays, still.
- **Icy county colors.** The counties' lines have their own color, a pale cyan (`--county-line`), instead of the link color; the county under the pointer is a brighter cyan-white in dark mode and a deeper cyan in light mode (`--county-hover`).
- **The map gives way to the emblems.** As the pointer comes within 48 px of an emblem, the map's drift and tilt fade by the same measure, easing in, and rest once the pointer is on the emblem. The county highlight goes out on an emblem, so only the emblem moves.
- **A stronger site name.** "California Crime Dashboard" is 34 px (was 30), bolder, and drawn in an icy gradient: teal to blue in light mode, ice white to sky blue in dark mode. Under forced colors it is plain text.

## Follow-up: the map tilts the county under the pointer toward the reader

- **Strongest over the map.** The map's tilt and drift were measured from the banner's middle, so they peaked at the banner's far left and kept going over the text and emblems. They are now measured from the middle of the part of the map the reader sees (`mapArea`, the map's laid-out box cut to the banner), in full while the pointer is over it and fading out over 160 px past its edge (`MAP_REACH`).
- **The county under the pointer looms larger.** The tilt brings the side under the pointer toward the reader. Measured in Edge at full offset, a county at the map's right edge grows to about 1.8 times its area with the pointer there, and the far side shrinks.
- **A pivot in the visible part.** The map turned about the middle of its whole box, which reaches above the banner, so tilting up or down swung the hidden top and shrank the visible counties either way. It now turns about the middle of the part the reader sees (`transform-origin: 50% calc(100% - 50% / 1.5)`).
- **A gentler tilt up and down.** On a map this short, a steep vertical tilt squashes it more than the perspective enlarges it. The map tilts 60 degrees sideways (`--tilt`) and 25 degrees up and down (`--tilt-y`), at which the county under the pointer grows on every side (about 1.2 to 1.25 times at the top and bottom edges).
- The county highlight still lands on the county under the pointer: 40 of 40 grid points matched.
- Tests: `banner-motion.test.js` checks the map's visible part (and the whole banner without a layout to read), and the tilt in full over the map, at half strength half its reach past it, and still beyond.

## Follow-up: badge glints, frosted buttons and a see-through rim

- **A glint on each badge.** Each badge now sits in a frame (`.banner-emblem`, in `banner.js`) that moves it and carries a band of light clipped to the badge's own shape: the badge image is the mask, by its full address. The band slides with the tilt, toward the pointer, and is as bright as the pointer is near (`--shine`: 1 on the badge, fading to 0 at 48 px past it). It adds light (`plus-lighter`) rather than laying white over the badge. It eases out and in with the tilt.
- **Frosted page buttons.** The solid blue buttons are now frosted ice: a see-through surface that blurs the map behind (`--ice-glass`), an icy rim and a lit top edge, with dark text in light mode and light text in dark mode. A hover lights the ice in a 52 px circle around the pointer (`--ice-glint`, masked at `--glint-x` and `--glint-y`). A pressed button sinks 1 px into the ice with an inner shadow (`--ice-pressed`). The open page's button stays sunk in and has a mark under its label, so it never rests on color alone.
- **A see-through rim in both themes.** The light-mode rim was solid; it is now translucent like dark mode's (`oklch(55% 0.09 220 / .4)`), so the edge blends with what is behind it.
- Tests: `banner-motion.test.js` checks the shine by nearness and its reset on leaving, and the glint's place on a button; `tokens.test.js` lists `--shine`, `--emblem-mask`, `--glint-x` and `--glint-y` as properties a script sets.

## Colors

Every new color is in the sRGB gamut. The site name's two ends, against the lightest and darkest parts of the floor, keep these contrast ratios:

| Theme | Gradient end | Against the plain surface | Against the lit floor |
|---|---|---|---|
| Light | teal `oklch(52% 0.093 222)` | 5.3 : 1 | 4.8 : 1 |
| Light | blue `oklch(48.8% 0.217 264.4)` | 6.7 : 1 | 6.1 : 1 |
| Dark | ice `oklch(92% 0.08 205)` | 14.4 : 1 | 12.5 : 1 |
| Dark | sky `oklch(80% 0.11 235)` | 9.7 : 1 | 8.4 : 1 |

## Files

- `shared/tokens.css`: `--county-line`, new `--county-hover` values, `--ice-floor`, `--ice-wall`, `--ice-rim`, `--ice-lip`, `--ice-title-from` and `--ice-title-to`, for both themes; `--banner-eyebrow-size` is 34 px.
- `shared/base.css`: the banner's floor, rim and lip; its walls (`.site-banner::after`), moved by `--eye-x` and `--eye-y`; the text, emblems and theme button above them; the site name's gradient; the counties' line color.
- `shared/banner-motion.js`: writes the eye's offset to the banner (`is-returning` on leaving); `emblemNearness`, which the map's offset is scaled down by; no county highlight on an emblem.
- `frontend/README.md`: the banner section describes the ice hole, its colors and the map giving way.

## Tests

- `banner-motion.test.js`: the map giving way near an emblem and resting on it; the highlight going out on an emblem; the walls following the eye and going back on leaving; the walls still under reduced motion.
- `tokens.test.js`: `--eye-x` and `--eye-y` are listed as properties a script sets.
