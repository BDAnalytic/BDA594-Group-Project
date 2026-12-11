# Patch notes: See-through edges on buttons

## What changed

- **Buttons blend their edges like the banner's rim.** The theme button and every other secondary button, the Dashboard's filter pills and the save-figure buttons had a solid gray border (`--border-strong`). Their resting border is now the text color, see-through (`--control-edge`), so it takes on the tint of whatever it sits on.
- **Just as visible as before.** Each alpha was chosen so the edge keeps the contrast the solid border had against a button's surface: 18% in light mode (1.46 : 1, was 1.47) and 23% in dark mode (1.94 : 1, as before).
- **City pills switched on** used the stronger `--line` to stand apart from the dashed "off" pills. They now use a stronger see-through edge (`--control-edge-on`): 40% in light mode (2.54 : 1, as before) and 39% in dark mode (3.07 : 1, was 3.04).
- Hover and pressed borders keep the solid accent blue, so a state change still reads clearly. Fields to type in keep `--control-border`, which must reach 3 : 1.

## Badge sharpness

Checked, not changed. At rest, a badge is pixel for pixel as sharp as with no transform at all (an edge-strength score of 3526 either way, at 2x). While a badge is tilted, the browser resamples it, as with any 3D turn, so it softens slightly until it settles. The badge images are 240 px tall, shown at up to 120 px, so they are sharp up to 2x screens; on 3x phones or past 200% zoom they are upscaled, as they were before the banner's motion was added.

## Files

- `shared/tokens.css`: `--control-edge` and `--control-edge-on`, for both themes.
- `shared/base.css`: `button.secondary` and `button.figure-download` use `--control-edge`.
- `dashboard/dashboard.css`: `button.pill` uses `--control-edge`; a city pill switched on uses `--control-edge-on`.
- `frontend/README.md`: the color table lists the new tokens.
