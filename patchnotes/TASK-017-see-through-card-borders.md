# Patch notes: see-through card borders
Task TASK-017 · 2026-12-09

## For users
- **Card edges are softer in dark mode.** The border is now the text color at 10% opacity instead of a solid gray. Light mode looks almost the same as before.
- Tables, fields, pills and filter-bar panels keep their solid borders.

## For editors
- New token `--card-border` in `shared/tokens.css`, one value for each theme. The number after the `/` is the opacity.
- Used by `.section-card` (`shared/base.css`, every page) and the Home page's findings band (`home/home.css`).
- The banner at the top of every page uses the same see-through `--card-border` edge (it was a solid `--accent-tint`).
