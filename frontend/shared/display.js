// Colors, number and date formats, and the Plotly settings every chart shares.

import { attachChartCards, hideCard } from './hover-card.js';

// One color per city on every chart: the first three categorical palette slots,
// stepped separately for the light and dark surfaces. Crime groups take the next five
// slots, so a group never shares a color with a city. Categories take shades of their
// group's color, mixed toward white or black by up to the shade fractions: the dark
// surface allows less darkening, because dark shades vanish into it. Trends lines take
// shades that move only away from the surface (`line.toward`), up to `line.spread` further.
// The Day of week grid runs from `weekdayScale.low` through the surface to `weekdayScale.high`;
// its endpoints keep the cell values in `weekdayScale.ink` at 4.5:1 or more along the whole scale.
// Per-crime map rows take the `mapRows` hues in turn: purple, green and amber, none of them the
// combined row's blue, each stepped into a light-to-dark ramp by mapRowRamp.
export const THEMES = {
  light: {
    cities: { LA: '#2a78d6', SD: '#eb6834', SF: '#24a474' },
    groups: { Violent: '#eda100', Property: '#e87ba4', Vehicle: '#008300', Society: '#6250d6', Other: '#e34948' },
    shade: { lighten: 0.55, darken: 0.45 },
    line: { toward: '#000000', spread: 0.55 },
    weekdayScale: { low: '#6fada8', high: '#d2986b', ink: '#0b0b0b' },
    mapRows: ['#7c3aed', '#15803d', '#b45309'],
    surface: '#ffffff',
    text: '#374151',
    grid: '#e5e7eb',
    outline: '#4b5563',
    reference: '#9ca3af',
    tiles: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
  },
  dark: {
    cities: { LA: '#3987e5', SD: '#d95926', SF: '#199e70' },
    groups: { Violent: '#c98500', Property: '#d55181', Vehicle: '#008300', Society: '#9085e9', Other: '#e66767' },
    shade: { lighten: 0.6, darken: 0.25 },
    line: { toward: '#ffffff', spread: 0.6 },
    weekdayScale: { low: '#0f766e', high: '#b45309', ink: '#ffffff' },
    mapRows: ['#8b5cf6', '#22a35a', '#d97706'],
    surface: '#111827',
    text: '#e5e7eb',
    grid: '#374151',
    outline: '#d1d5db',
    reference: '#4b5563',
    tiles: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
  },
};

// The combined map row's sequential blue ramp, light (few offenses) to dark (many), and the gray of an
// area with no residents or no population data. Both are the same in light and dark mode.
export const SEQUENTIAL_RAMP = ['#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#256abf', '#184f95', '#0d366b'];
export const NO_DATA_COLOR = '#d1d5db';

// The token in shared/tokens.css that each color above mirrors. The stylesheet writes them in OKLCH;
// Plotly, Leaflet and the saved images need sRGB hex, so the hex values live here and
// frontend-tests/palette.test.js fails when a token and its hex differ. `themed` names a path into
// THEMES.light and THEMES.dark; `fixed` gives one hex for both themes.
export const COLOR_TOKENS = {
  themed: {
    '--city-la': 'cities.LA',
    '--city-sd': 'cities.SD',
    '--city-sf': 'cities.SF',
    '--group-violent': 'groups.Violent',
    '--group-property': 'groups.Property',
    '--group-vehicle': 'groups.Vehicle',
    '--group-society': 'groups.Society',
    '--group-other': 'groups.Other',
    '--map-row-1': 'mapRows.0',
    '--map-row-2': 'mapRows.1',
    '--map-row-3': 'mapRows.2',
    '--diverging-low': 'weekdayScale.low',
    '--diverging-high': 'weekdayScale.high',
    '--diverging-ink': 'weekdayScale.ink',
    '--chart-surface': 'surface',
    '--chart-text': 'text',
    '--chart-grid': 'grid',
    '--chart-outline': 'outline',
    '--chart-reference': 'reference',
  },
  fixed: {
    '--sequential-1': SEQUENTIAL_RAMP[0],
    '--sequential-2': SEQUENTIAL_RAMP[1],
    '--sequential-3': SEQUENTIAL_RAMP[2],
    '--sequential-4': SEQUENTIAL_RAMP[3],
    '--sequential-5': SEQUENTIAL_RAMP[4],
    '--sequential-6': SEQUENTIAL_RAMP[5],
    '--sequential-7': SEQUENTIAL_RAMP[6],
    '--map-no-data': NO_DATA_COLOR,
  },
};

const PLOT_CONFIG = { responsive: true, displayModeBar: false };

/**
 * Draws a Plotly chart at layout.height. The container gets exactly that height, because a
 * responsive resize sizes the chart to its container: a smaller container would squash it,
 * and the stylesheet's placeholder min-height would leave a gap under a short chart.
 * `config` adds to the shared Plotly settings for one chart.
 */
// Chart text sizes, in px: tick labels, legends, headings and labels on the marks; and axis titles.
export const CHART_FONT_SIZE = 14;
export const AXIS_TITLE_SIZE = 16;

// The space, in px, between a plot and every label that stands outside it: its legend, its axis
// titles, panel headings and the color bar. Tick labels sit closer, since they belong to their axis.
export const LABEL_GAP = 18;
// What Plotly puts between a label and the plot by itself, measured in the browser: legend text
// above a legend anchored on the plot's top edge, heading text above its anchor, and an x axis title
// below the tick labels.
const LEGEND_INSET = 5;
const HEADING_INSET = 2;
const X_TITLE_INSET = 1;
// The height of a heading's line of text, for stacking a legend above it.
export const HEADING_HEIGHT = 20;
// Where a legend keeps its distance from the plot, in px, for drawChart to hold after drawing.
const LEGEND_OFFSET = Symbol('legend offset');

/**
 * A horizontal legend whose text sits LABEL_GAP above the plot, and `over` px higher still to clear a
 * heading. `plotHeight` is the plot's expected height in px; drawChart corrects the position once the
 * chart is drawn and its real height is known. `extra` adds legend settings.
 */
export function legendAbove(plotHeight, extra = {}, over = 0) {
  const offset = LABEL_GAP + over - LEGEND_INSET;
  const legend = { orientation: 'h', x: 0, xanchor: 'left', yanchor: 'bottom', y: 1 + offset / plotHeight, ...extra };
  Object.defineProperty(legend, LEGEND_OFFSET, { value: offset });
  return legend;
}

/** A panel heading whose text sits LABEL_GAP above the paper height `top`. */
export function headingAbove(text, top, color) {
  return {
    text: `<b>${text}</b>`, xref: 'paper', yref: 'paper', x: 0, y: top, xanchor: 'left', yanchor: 'bottom',
    yshift: LABEL_GAP - HEADING_INSET, showarrow: false, font: { color },
  };
}

/**
 * Gives every axis title the title size and starts it LABEL_GAP past its tick labels (holdLabelGaps
 * fine-tunes it); Plotly needs automargin for the standoff.
 */
function spaceAxisTitles(layout) {
  for (const [key, axis] of Object.entries(layout)) {
    if (!/^[xy]axis\d*$/.test(key) || !axis?.title?.text) continue;
    axis.title.font = { size: AXIS_TITLE_SIZE, ...axis.title.font };
    axis.title.standoff ??= LABEL_GAP - (key.startsWith('x') ? X_TITLE_INSET : 0);
    axis.automargin ??= true;
  }
}

/**
 * After a draw, moves each label outside the plot to LABEL_GAP from it, as drawn: a legend made by
 * legendAbove, now the plot's height is known, and every axis title, whose standoff Plotly counts from
 * an estimate of the tick labels' size rather than the labels themselves. Skipped for a chart that
 * isn't showing, which has nothing to measure.
 */
function holdLabelGaps(element, layout, tries = 2) {
  const full = element._fullLayout;
  if (!full?._size?.h || typeof Plotly.relayout !== 'function' || !element.querySelector) return;
  const box = (node) => node?.getBoundingClientRect();
  if (!box(element.querySelector('.nsewdrag'))?.width) return;
  const update = {};
  const offset = layout.legend?.[LEGEND_OFFSET];
  if (offset !== undefined && full.showlegend) {
    const y = 1 + offset / full._size.h;
    if (Math.abs(y - full.legend.y) * full._size.h >= 0.5) update['legend.y'] = y;
  }
  for (const key of Object.keys(layout).filter((name) => /^[xy]axis\d*$/.test(name) && layout[name]?.title?.text)) {
    const axis = key.replace('axis', '');
    const title = box(element.querySelector(`.g-${axis}title text`));
    const ticks = [...element.querySelectorAll(`.${axis}tick text`)].map(box).filter((tick) => tick.width > 0);
    if (!title?.width || !ticks.length || !full[key]?.title) continue;
    const gap = axis.startsWith('x')
      ? title.top - Math.max(...ticks.map((tick) => tick.bottom))
      : Math.min(...ticks.map((tick) => tick.left)) - title.right;
    if (Math.abs(LABEL_GAP - gap) >= 1) update[`${key}.title.standoff`] = Math.max(0, full[key].title.standoff + LABEL_GAP - gap);
  }
  if (!Object.keys(update).length) return;
  // Moving a label can change the margins, and so the plot: check again after.
  const moved = Plotly.relayout(element, update);
  if (tries > 1) moved?.then?.(() => holdLabelGaps(element, layout, tries - 1));
}

/**
 * Draws a Plotly chart. With `describe(points)`, the chart's hover popups are hover cards
 * (shared/hover-card.js): `describe` turns Plotly's hover points into a card model, or null for none.
 * Plotly's own hover box is turned off for every trace that hovers at all.
 */
export function drawChart(element, traces, layout, config = {}, describe = null) {
  element.style.height = `${layout.height}px`;
  element.style.minHeight = '0';
  if (describe) {
    hideCard();
    for (const trace of traces) {
      if (trace.hoverinfo === 'skip') continue;
      trace.hoverinfo = 'none';
      delete trace.hovertemplate;
    }
  }
  spaceAxisTitles(layout);
  const drawn = Plotly.react(element, traces, layout, { ...PLOT_CONFIG, ...config });
  drawn?.then?.(() => holdLabelGaps(element, layout));
  if (!describe) return;
  attachChartCards(element, describe);
  // A chart's first draw may finish later; its hover events exist only then.
  if (typeof element.on !== 'function') drawn?.then?.(() => attachChartCards(element, describe));
}

export function currentTheme() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function themeColors() {
  return THEMES[currentTheme()];
}

function hexToRgb(hex) {
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
}

/** The color `fraction` of the way from hex color `from` to hex color `to`. */
function mixHex(from, to, fraction) {
  const channels = hexToRgb(from).map((value, i) => Math.round(value + (hexToRgb(to)[i] - value) * fraction));
  return `#${channels.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

// How far a dimmed mark's color moves toward the surface behind it.
const DIM_FRACTION = 0.5;

/** A faded version of a color, for marks whose numbers are unreliable. */
export function dimmed(color) {
  return mixHex(color, themeColors().surface, DIM_FRACTION);
}

/**
 * The shade of the group's color for the category at `index` of the group's `count` categories.
 * Shades step evenly from lightest to darkest, so the categories of one group all differ.
 */
export function categoryShade(group, index, count) {
  const theme = themeColors();
  const base = theme.groups[group];
  // -1 is the lightest shade, +1 the darkest; a lone category sits a little lighter than its group.
  const position = count > 1 ? -1 + (2 * index) / (count - 1) : -0.5;
  if (position < 0) return mixHex(base, '#ffffff', -position * theme.shade.lighten);
  return mixHex(base, '#000000', position * theme.shade.darken);
}

/** A selection item's color: the group color for a whole group, a shade of it for one category. */
export function itemColor(data, item) {
  if (item.kind === 'group') return themeColors().groups[item.group];
  const siblings = data.categories.filter((entry) => entry.group === item.group).map((entry) => entry.category);
  return categoryShade(item.group, siblings.indexOf(item.name), siblings.length);
}

// Trends lines need this contrast against the plot surface to be seen (WCAG non-text contrast).
const LINE_CONTRAST = 3;

/** WCAG relative luminance of a hex color, from 0 for black to 1 for white. */
function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two hex colors, from 1 to 21. */
function contrastRatio(first, second) {
  const [lighter, darker] = [relativeLuminance(first), relativeLuminance(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

// The two inks a label printed on a filled mark can take.
const LIGHT_INK = '#ffffff';
const DARK_INK = '#111827';

/** The ink, white or near-black, that stands out more on the hex fill `color`, for a label printed on it. */
export function inkOn(color) {
  return contrastRatio(LIGHT_INK, color) >= contrastRatio(DARK_INK, color) ? LIGHT_INK : DARK_INK;
}

/**
 * The group's color moved away from the surface (toward black on light, white on dark) just far
 * enough for a line to reach LINE_CONTRAST against it; unchanged when it already does.
 */
function lineAnchor(group) {
  const theme = themeColors();
  const base = theme.groups[group];
  for (let step = 0; step <= 50; step += 1) {
    const color = mixHex(base, theme.line.toward, step / 50);
    if (contrastRatio(color, theme.surface) >= LINE_CONTRAST) return color;
  }
  return theme.line.toward;
}

/**
 * A Trends line color for the category at `index` of the group's `count` categories, or for the
 * whole group with no index. Lines start at the group's anchor color and step further from the
 * surface, so every line keeps the group's hue, reaches LINE_CONTRAST, and differs within the group.
 * Crime mix fills use categoryShade instead, because a filled segment needs no surface contrast.
 */
export function lineShade(group, index = 0, count = 1) {
  const theme = themeColors();
  const anchor = lineAnchor(group);
  const position = count > 1 ? index / (count - 1) : 0;
  return mixHex(anchor, theme.line.toward, position * theme.line.spread);
}

const RAMP_STEPS = 7;

/** Light (few) to dark (many): RAMP_STEPS shades of `base`, from 80% toward white to 40% toward black. */
export function sequentialRamp(base) {
  return Array.from({ length: RAMP_STEPS }, (_, i) => {
    const position = i / (RAMP_STEPS - 1);
    if (position < 0.5) return mixHex(base, '#ffffff', (0.5 - position) * 2 * 0.8);
    return mixHex(base, '#000000', (position - 0.5) * 2 * 0.4);
  });
}

/** The color ramp for the per-crime map row at `index`, in that row's own hue for the theme. */
export function mapRowRamp(index) {
  return sequentialRamp(themeColors().mapRows[index]);
}

/** A selection item's Trends line color: the group's line color, or the category's line shade of it. */
export function itemLineColor(data, item) {
  if (item.kind === 'group') return lineShade(item.group);
  const siblings = data.categories.filter((entry) => entry.group === item.group).map((entry) => entry.category);
  return lineShade(item.group, siblings.indexOf(item.name), siblings.length);
}

/** Layout settings shared by every Plotly chart: transparent background, theme text and the page's --font-body. */
export function baseLayout() {
  const theme = themeColors();
  const bodyFont = window.getComputedStyle(document.documentElement).getPropertyValue('--font-body').trim();
  return {
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    font: { family: bodyFont || undefined, color: theme.text, size: CHART_FONT_SIZE },
  };
}

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escapes a value for use in innerHTML or tooltip HTML; null/undefined become ''. */
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

export function formatNumber(value, digits = 0) {
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

/**
 * A hover-card describer for drawChart from card models made ahead: `cards[trace][point]`, or
 * `cards[trace][row][column]` for a heatmap. Points without a card show none.
 */
export function cardsFor(cards) {
  return ([point]) => {
    const trace = point ? cards[point.curveNumber] : null;
    if (!trace) return null;
    const index = point.pointIndex ?? point.pointNumber;
    return (Array.isArray(index) ? trace[index[0]]?.[index[1]] : trace[index]) ?? null;
  };
}

/** A number in a Plotly-style format: ',.1f' (grouped, one decimal) or '.0f' (ungrouped, none). */
export function formatSpec(value, spec) {
  const [, grouped, digits] = spec.match(/^(,?)\.(\d+)f$/) ?? [null, ',', '0'];
  return value.toLocaleString('en-US', {
    minimumFractionDigits: Number(digits), maximumFractionDigits: Number(digits), useGrouping: grouped === ',',
  });
}

export function formatRate(value) {
  return formatNumber(value, value < 1 ? 2 : 1);
}

/** 'Society and Other' or 'Violent, Society and Other' from a list of names. */
export function joinNames(names) {
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** 'Jan 5, 2025' from '2025-01-05'. */
export function formatDate(isoDate) {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });
}

/** 'Jan 2025' from '2025-01'. */
export function formatMonth(month) {
  return new Date(`${month}-01T00:00:00Z`).toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}
