// Home page: a small line chart of one value a year, drawn as plain SVG so the page loads no
// charting library. Each line is a city (or an area and its city), in its city color, with its last
// value at its right end; the years run along the bottom and three light grid lines give the scale.

const SVG = 'http://www.w3.org/2000/svg';
// The chart's own units. It is drawn at the width of its slide, so a unit is close to a pixel there.
const WIDTH = 280;
const HEIGHT = 150;
const PAD = { top: 10, right: 58, bottom: 22, left: 34 };
// The least space between two end labels, so they don't overlap.
const LABEL_GAP = 13;

function node(name, attributes = {}, text = null) {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  if (text !== null) element.textContent = text;
  return element;
}

/**
 * A round top for the scale, at or above `value`: 1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6 or 8 times a power of
 * ten, each of which halves to a round grid line too. The steps are close, so the lines fill the chart.
 */
export function niceMax(value) {
  if (!(value > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  return [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((step) => step * power).find((top) => top >= value - 1e-9);
}

/** A grid label: 12k for 12,000, 2.5 for 2.5. */
function shortNumber(value) {
  if (value >= 1000) return `${Number((value / 1000).toFixed(1))}k`;
  return String(Number(value.toFixed(2)));
}

/**
 * End labels moved apart: each wants the height of its line's last point, and none sits closer than
 * LABEL_GAP to the one above it. `wanted` holds heights in chart units, top down; returns them moved.
 */
export function spreadLabels(wanted) {
  const order = wanted.map((y, index) => ({ y, index })).sort((a, b) => a.y - b.y);
  let previous = -Infinity;
  for (const entry of order) {
    entry.y = Math.max(entry.y, previous + LABEL_GAP);
    previous = entry.y;
  }
  return order.sort((a, b) => a.index - b.index).map((entry) => entry.y);
}

/**
 * The chart, as an <svg>. `years` are the x values; each of `lines` is { name, color, values, dashed },
 * with one value a year. `format` writes the end labels; `summary` starts the text a screen reader
 * hears, which then lists every line's values.
 */
export function yearChart({ years, lines, format, summary }) {
  const top = niceMax(Math.max(...lines.flatMap((line) => line.values)));
  const x = (index) => PAD.left + (index / Math.max(years.length - 1, 1)) * (WIDTH - PAD.left - PAD.right);
  const y = (value) => PAD.top + (1 - value / top) * (HEIGHT - PAD.top - PAD.bottom);

  const svg = node('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: 'year-chart', role: 'img' });
  const spoken = lines.map((line) => `${line.name}: ${years.map((year, index) => `${year} ${format(line.values[index])}`).join(', ')}`);
  svg.append(node('title', {}, `${summary} ${spoken.join('; ')}.`));

  for (const value of [0, top / 2, top]) {
    svg.append(node('line', { class: 'year-chart-grid', x1: PAD.left, x2: WIDTH - PAD.right, y1: y(value), y2: y(value) }));
    svg.append(node('text', { class: 'year-chart-axis', x: PAD.left - 6, y: y(value), 'text-anchor': 'end', 'dominant-baseline': 'middle' }, shortNumber(value)));
  }
  years.forEach((year, index) => {
    svg.append(node('text', { class: 'year-chart-axis', x: x(index), y: HEIGHT - 6, 'text-anchor': 'middle' }, String(year)));
  });

  for (const line of lines) {
    const points = line.values.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`);
    svg.append(node('polyline', {
      class: 'year-chart-line', points: points.join(' '), stroke: line.color, ...(line.dashed ? { 'stroke-dasharray': '5 4' } : {}),
    }));
    if (!line.dashed) {
      for (const [index, value] of line.values.entries()) svg.append(node('circle', { cx: x(index), cy: y(value), r: 2.5, fill: line.color }));
    }
  }

  const labelHeights = spreadLabels(lines.map((line) => y(line.values.at(-1))));
  // Each end label is in the text color, for contrast, after a dot in its line's color: hollow for a
  // dashed line, which has no dots of its own.
  lines.forEach((line, index) => {
    const dot = line.dashed ? { fill: 'none', stroke: line.color, 'stroke-width': 1.5 } : { fill: line.color };
    svg.append(node('circle', { cx: WIDTH - PAD.right + 8, cy: labelHeights[index], r: 3, ...dot }));
    svg.append(node('text', {
      class: 'year-chart-end', x: WIDTH - PAD.right + 14, y: labelHeights[index], 'dominant-baseline': 'middle',
    }, format(line.values.at(-1))));
  });
  return svg;
}
