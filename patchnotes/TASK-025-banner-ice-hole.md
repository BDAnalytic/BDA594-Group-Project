# Patch notes: The banner as a hole in the ice

## What changed

- **An ice hole.** The banner's diagonal gradient is gone. The card now looks cut into the page: an icy rim with a lit lip below it, a floor lit in its middle, and walls that shade the edges. The walls sit over the county map but under the text, emblems and theme button.
- **The pointer is the reader's eye.** As it moves, the walls' shadow shifts against it, up to 30 px across and 20 px up and down: the near rim hides more of the floor and the far wall comes into view. The walls ease out as the pointer moves and ease in back to rest when it leaves, with the rest of the banner. On touch screens and under reduced motion the hole stays, still.
- **Icy county colors.** The counties' lines have their own color, a pale cyan (`--county-line`), instead of the link color; the county under the pointer is a brighter cyan-white in dark mode and a deeper cyan in light mode (`--county-hover`).
- **The map gives way to the emblems.** As the pointer comes within 48 px of an emblem, the map's drift and tilt fade by the same measure, easing in, and rest once the pointer is on the emblem. The county highlight goes out on an emblem, so only the emblem moves.
- **A stronger site name.** "California Crime Dashboard" is 34 px (was 30), bolder, and drawn in an icy gradient: teal to blue in light mode, ice white to sky blue in dark mode. Under forced colors it is plain text.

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
