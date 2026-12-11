# Patch notes: The threshold card asks a question with a slider, and a guide to the box plot

## What changed

- **The title is the question.** "Threshold query" is now "How many days since 2020 did each city record at least 400 offenses?". The number in it follows the slider. The span of days follows the date filter: "since 2020" over the whole data, "since Mar 5, 2021" from a later start, and "between … and …" when the range stops before the data does. In rate mode the question asks about offenses per 100,000 residents.
- **A slider sets the number.** It replaces the number box. It runs from 100 to 1,000 offenses a day in steps of 10 and starts at 400. Rates are far smaller numbers, so in rate mode it runs from 1 to 70 per 100,000 residents and starts at 20; changing the measure starts the slider over. Its ends are labeled, and a screen reader hears the number with its unit. While dragging, the rows, the box plot's line and the records follow once per frame.
- **The rows stay, spelled out.** Each city still gets "192 of 2,524 days", a bar and the percentage, and the last figure now reads "those days hold 9.9% of its offenses". The heading line above the rows is gone, since the question says it.
- **The records switch is always on offer**, since there is always a number. Moving the slider off its start counts as a Statistics setting, and Reset puts it back to the start.
- **Less space above the title.** The card's title no longer carries the section heading's top margin.
- **The box plot's line** is labeled "At least 700" instead of "Threshold 700".
- **A guide to the box plot.** Under the Daily offense distribution chart, **How to read the box plot** explains what a box stands for, the median line, the box as the middle half of the days, the whiskers and the outlier dots, and how to compare cities, including switching to rate for cities of different sizes.

## Files

- `dashboard.html`: the question title, the slider and its end labels, the box plot's guide, and the threshold explainer's wording.
- `dashboard/statistics.js`: `THRESHOLD_RANGES`, the slider fitted to the measure, `thresholdPeriod`, the question's number and unit, the setting counted against the start, and updates once a frame.
- `dashboard/dashboard.css`: the question and slider styles; the number box's style and the disabled switch's style are gone.
- `frontend/README.md`: the Statistics section describes the slider, the question and the box plot's guide.

## Tests

- `statistics.test.js`: the slider's range and start in each measure, the question following the slider, the measure change starting it over, `thresholdPeriod`, the setting and Reset, the rows' new wording, the records following the slider, and the line's label.
- `exploration.test.js`: the Statistics settings test moves the slider and expects Reset to put it back at 400.

## Follow-up: a bigger question and a themed slider

- **The question is bigger:** 22 px, up from the card heading's 14 px, set by `--dashboard-threshold-question-size`.
- **The slider matches the theme.** The browser's own slider is replaced by a rounded bar that fills in `--accent` up to the knob and shows `--accent-tint` past it, and a tall rounded-rectangle knob in `--accent`, ringed in the card's background so it stands off the bar. The knob darkens on hover and drag, and keyboard focus rings it in `--focus-ring`. High-contrast (forced colors) mode keeps the browser's own slider.
- **In tokens.css:** `--dashboard-threshold-question-size`, `--dashboard-threshold-track-height`, `--dashboard-threshold-knob-width`, `--dashboard-threshold-knob-height` and `--dashboard-threshold-knob-radius`.
- `statistics.js` sets `--fill` on the slider so the bar fills up to the knob; `statistics.test.js` checks it.

## Follow-up: the number above the knob while dragging

- **A bubble shows the number while the knob is dragged** by mouse, pen or touch. It sits centered above the knob with a point aimed at it, in `--accent` with `--text-on-accent`, follows it along the bar, and fades out on release. Keyboard use leaves it hidden, as the question's number already changes.
- The slider sits in a wrapper, `#statsThresholdTrack`, which carries `--fill` (now 0 to 100, a plain number) for both the bar and the bubble, and the `is-dragging` class while a pointer holds the knob.
- **In tokens.css:** `--dashboard-threshold-bubble-size`.
- `statistics.test.js`: the bubble's number and the drag state set on pointer down and cleared on release.
