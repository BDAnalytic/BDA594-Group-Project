// Trends tab: offenses over time, with a line per city and picked crime, in panels per city, per crime or on one plot.

import { PER_RESIDENTS, addDays, datesBetween, populationFor } from '../shared/data.js';
import {
  baseLayout, drawChart, formatDate, formatMonth, itemLineColor, joinNames, themeColors,
} from '../shared/display.js';
import { describeCrimes, filters, selectionItems } from './filters.js';
import { createPills } from './pills.js';

/** Past this many selection items, the chart falls back to one summed line per city. */
export const MAX_ITEMS = 6;
// Line dash per selection item on the combined plot, in item order.
const DASHES = ['solid', 'dot', 'dash', 'longdash', 'dashdot', 'longdashdot'];
const LINE_WIDTH = 2;
const SUM_WIDTH = 3.5;
const MARKER_SIZE = 8;
const SUM_MARKER_SIZE = 14;
// Days either side of a lone plotted period, so the axis shows calendar dates around it.
const SINGLE_PERIOD_PAD_DAYS = { day: 1, week: 4, month: 16 };
const PANEL_GAP = 0.07;
const TITLE_LINE_CHARS = 34;
const NARROW = window.matchMedia('(max-width: 800px)');

const elements = Object.fromEntries([
  'trendPlotType', 'trendGranularity', 'trendRolling', 'trendIndexed', 'trendIncludeSum', 'trendChart', 'trendNote',
].map((id) => [id, document.getElementById(id)]));

let plotTypePills = null;
let granularityPills = null;
let rollingPills = null;

const HOVER_FORMATS = { day: '%a %b %-d, %Y', week: 'Week of %b %-d, %Y', month: '%B %Y' };

function readOptions() {
  const granularity = granularityPills.value;
  return {
    plotType: plotTypePills.value,
    includeSum: elements.trendIncludeSum.getAttribute('aria-pressed') === 'true',
    granularity,
    rolling: granularity === 'day' ? Number(rollingPills.value) : 0,
    indexed: elements.trendIndexed.getAttribute('aria-pressed') === 'true',
  };
}

/**
 * The city's offenses in `categories` (or offenses per 100,000 residents) on every day it has
 * data, at 0 on days with none. Rates use the population of each day's year.
 */
function dailyValues(data, city, categories) {
  const totals = new Map();
  for (const row of data.dailyCounts) {
    if (row.city === city && categories.has(row.category)) {
      totals.set(row.date, (totals.get(row.date) ?? 0) + row.count);
    }
  }
  const { first_date: first, last_date: last } = data.cities[city];
  return datesBetween(first, last).map((date) => {
    const count = totals.get(date) ?? 0;
    const population = populationFor(data, city, Number(date.slice(0, 4)));
    return { date, value: filters.measure === 'rate' ? (count * PER_RESIDENTS) / population : count };
  });
}

/**
 * Mean of each day and the days before it; null until a full window is available. A window with
 * no offenses is exactly 0: the running sum can keep a rounding residue after its last nonzero
 * day leaves, and indexing would treat that residue as a real first value.
 */
function trailingAverage(points, days) {
  let sum = 0;
  let nonZeroDays = 0;
  return points.map((point, i) => {
    sum += point.value;
    if (point.value !== 0) nonZeroDays += 1;
    if (i >= days) {
      const leaving = points[i - days].value;
      sum -= leaving;
      if (leaving !== 0) nonZeroDays -= 1;
    }
    if (i < days - 1) return { date: point.date, value: null };
    return { date: point.date, value: nonZeroDays ? sum / days : 0 };
  });
}

/** First day of the week (Monday) or month containing the date. */
function periodStart(date, granularity) {
  if (granularity === 'month') return `${date.slice(0, 7)}-01`;
  const daysSinceMonday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(date, -daysSinceMonday);
}

function periodLength(start, granularity) {
  if (granularity === 'week') return 7;
  const [year, month] = start.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Weekly or monthly sums, keeping only periods whose every day is in the points. */
function completePeriods(points, granularity) {
  const sums = new Map();
  const dayCounts = new Map();
  for (const point of points) {
    const start = periodStart(point.date, granularity);
    sums.set(start, (sums.get(start) ?? 0) + point.value);
    dayCounts.set(start, (dayCounts.get(start) ?? 0) + 1);
  }
  const complete = [...sums].filter(([start]) => dayCounts.get(start) === periodLength(start, granularity));
  return complete.map(([date, value]) => ({ date, value }));
}

/** Values scaled so the first non-empty point is 100; all null when that point is 0. */
function indexToFirst(points) {
  const base = points.find((point) => point.value !== null)?.value;
  return points.map((point) => ({
    date: point.date,
    value: base && point.value !== null ? (point.value / base) * 100 : null,
  }));
}

/**
 * The plotted points for one city and set of categories: smoothed over all its data, then cut to
 * the date range. Returns { points, zeroBaseline }; zeroBaseline is true when indexing found a
 * first value of 0, which leaves every point null.
 */
function lineSeries(data, city, categories, options) {
  let points = dailyValues(data, city, categories);
  if (options.rolling > 1) points = trailingAverage(points, options.rolling);
  points = points.filter((point) => point.date >= filters.start && point.date <= filters.end);
  if (options.granularity !== 'day') points = completePeriods(points, options.granularity);
  if (!options.indexed) return { points, zeroBaseline: false };
  const base = points.find((point) => point.value !== null)?.value;
  return { points: indexToFirst(points), zeroBaseline: base === 0 };
}

/**
 * Which lines to draw and how to arrange them, from the selection items and the controls.
 * Past MAX_ITEMS items only the summed lines are drawn, on one plot. In Per crime the sum
 * would dwarf each crime, so it is left out there.
 */
function plan(items, options) {
  const overLimit = items.length > MAX_ITEMS;
  const plotType = overLimit ? 'combined' : options.plotType;
  const sumAllowed = !overLimit && plotType !== 'crime';
  const showSum = overLimit || (sumAllowed && options.includeSum);
  return {
    overLimit,
    plotType,
    sumAllowed,
    showItems: !overLimit,
    showSum,
    // Each city has one line, so end labels and a legend can name lines by city alone.
    cityOnly: overLimit || (items.length === 1 && !showSum),
  };
}

/**
 * One entry per line: { city, label, endLabel, points, zeroBaseline, color, dash, width, panel }.
 * The label names the city and the item, or Total for a summed line; the end label names the city
 * alone. A crime line's color is its item's in Per city and its city's otherwise, and on the
 * combined plot its dash is the item's. A total is always solid, thicker and in its city's color.
 * Every city's total comes before every crime line: Plotly draws traces in order, so the thicker
 * totals sit underneath and never hide a crime line or marker they overlap, from any city.
 */
function trendLines(data, items, options, layout, theme) {
  const picked = new Set(filters.categories);
  const totals = [];
  const crimeLines = [];
  filters.cities.forEach((code, cityIndex) => {
    const cityName = data.cities[code].name;
    const panelOf = (itemIndex) => {
      if (layout.plotType === 'city') return cityIndex;
      return layout.plotType === 'crime' ? itemIndex : 0;
    };
    if (layout.showSum) {
      totals.push({
        city: code,
        label: `${cityName} · Total`,
        endLabel: cityName,
        ...lineSeries(data, code, picked, options),
        color: theme.cities[code],
        dash: 'solid',
        width: SUM_WIDTH,
        panel: layout.plotType === 'city' ? cityIndex : 0,
      });
    }
    if (layout.showItems) {
      items.forEach((item, itemIndex) => crimeLines.push({
        city: code,
        label: `${cityName} · ${item.name}`,
        endLabel: cityName,
        ...lineSeries(data, code, new Set(item.categories), options),
        color: layout.plotType === 'city' ? itemLineColor(data, item) : theme.cities[code],
        dash: layout.plotType === 'combined' ? DASHES[itemIndex] : 'solid',
        width: LINE_WIDTH,
        panel: panelOf(itemIndex),
      }));
    }
  });
  return [...totals, ...crimeLines];
}

/** Panel titles: one per city, one per item, or a single untitled plot. */
function panelTitles(data, items, layout) {
  if (layout.plotType === 'city') return filters.cities.map((code) => data.cities[code].name);
  if (layout.plotType === 'crime') return items.map((item) => item.name);
  return [''];
}

/** Words joined into lines of at most maxChars, so a long axis title fits beside the plot. */
function wrapWords(text, maxChars) {
  const lines = [];
  for (const word of text.split(' ')) {
    const current = lines.at(-1);
    if (current && current.length + word.length + 1 <= maxChars) lines[lines.length - 1] = `${current} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** The y-axis title as lines: what is measured, per what period, and for rates the population used. */
function yAxisTitleLines(options) {
  const unit = filters.measure === 'rate' ? 'Offenses per 100,000 residents' : 'Offenses';
  const period = options.rolling > 1 ? `per day, ${options.rolling}-day average` : `per ${options.granularity}`;
  const parts = [`${unit} ${period}`];
  if (options.indexed) parts.unshift(`Index, first ${options.granularity} shown = 100:`);
  if (filters.measure === 'rate') parts.push('(Census population of each year; 2026 uses 2025)');
  return wrapWords(parts.join(' '), TITLE_LINE_CHARS);
}

function valueFormat(options) {
  if (options.indexed) return ',.0f';
  if (filters.measure === 'rate') return ',.2f';
  return options.rolling > 1 ? ',.1f' : ',.0f';
}

/** City names at the end of each line, nudged apart so they don't overlap. */
function endLabels(lines, options, plotHeight) {
  const values = lines.flatMap((line) => line.points.map((point) => point.value)).filter((value) => value !== null);
  const top = Math.max(...values);
  const bottom = options.indexed ? Math.min(...values) : 0;
  const pixelsPerUnit = plotHeight / ((top - bottom) || 1);
  const ends = lines
    .map((line) => ({ label: line.endLabel, end: line.points.findLast((point) => point.value !== null) }))
    .filter((line) => line.end)
    .sort((a, b) => b.end.value - a.end.value);

  let previousPixel = -Infinity;
  return ends.map(({ label, end }) => {
    const pixel = (top - end.value) * pixelsPerUnit;
    const placed = Math.max(pixel, previousPixel + 16);
    previousPixel = placed;
    return {
      x: end.date, y: end.value, xref: 'x', yref: 'y', text: label, showarrow: false,
      xanchor: 'left', xshift: 6, yshift: pixel - placed, font: { color: themeColors().text, size: 12 },
    };
  });
}

/** First to last plotted date, padded by half a month when monthly markers sit on the ends. */
function dateRange(lines, options) {
  const dates = lines.flatMap((line) => line.points.map((point) => point.date)).sort();
  const padDays = options.granularity === 'month' ? 15 : 0;
  return [addDays(dates[0], -padDays), addDays(dates.at(-1), padDays)];
}

/**
 * Why a chart with no values to plot is empty. Indexing blanks a line whose first value is 0, even
 * when the range has data after it; other lines are empty because their city has no complete
 * periods in the range. The two causes can mix, for example when one city's data ends early.
 */
function emptyChartMessage(lines, options) {
  const period = options.granularity === 'day' ? 'days' : `complete ${options.granularity}s`;
  const zeroBaseline = lines.some((line) => line.zeroBaseline);
  const emptyCities = [...new Set(lines.filter((line) => !line.zeroBaseline).map((line) => line.endLabel))];
  if (!zeroBaseline) return `No ${period} in this date range. Widen the range or pick a shorter period.`;
  if (!emptyCities.length) {
    return `Can't index to 100: every line has no offenses in its first ${options.granularity}. Turn off indexing or move the start date.`;
  }
  const verb = emptyCities.length === 1 ? 'has' : 'have';
  return `Nothing to draw. ${joinNames(emptyCities)} ${verb} no ${period} in this date range,<br>`
    + `and the other lines have no offenses in their first ${options.granularity}, so they can't be indexed to 100.`;
}

function notes(data, lines, options, layout) {
  const sentences = [`Crimes shown: ${describeCrimes(data)}.`];
  if (layout.overLimit) {
    sentences.push(`Showing one summed line per city: pick ${MAX_ITEMS} or fewer crimes to see each separately. A whole crime group counts as one.`);
  } else if (layout.plotType === 'crime') {
    sentences.push('Include sum is unavailable in Per crime: the total would dwarf each crime\'s own line.');
  }
  if (!layout.cityOnly) sentences.push('Hover the chart to see which city and crime each line is.');
  if (options.granularity === 'week') sentences.push('Weeks start on Monday.');
  if (options.granularity !== 'day') {
    sentences.push(`${options.granularity === 'week' ? 'Weeks' : 'Months'} not fully inside the date range or a city's data are left out.`);
  }
  if (options.rolling > 1) sentences.push(`Each point averages that day and the ${options.rolling - 1} days before it.`);
  if (options.indexed) {
    sentences.push(`Each line is scaled so its first ${options.granularity} shown is 100, to compare change rather than size.`);
    const flat = lines.filter((line) => line.zeroBaseline);
    for (const line of flat) sentences.push(`${line.label} can't be indexed: it has no offenses in its first ${options.granularity}.`);
  }
  if (filters.measure === 'rate') sentences.push('Rates use each city\'s Census population for the year; 2026 uses the 2025 estimate.');
  for (const code of filters.cities) {
    const last = data.cities[code].last_date;
    if (last < filters.end) sentences.push(`${data.cities[code].name} data ends ${formatDate(last)}.`);
  }
  sentences.push('Drag the bar under the chart to zoom into a period.');
  return sentences.join(' ');
}

/** The calendar name of the period starting on `date`: 'Jan 8, 2025', 'Week of Jan 6, 2025' or 'Jan 2025'. */
function periodLabel(date, granularity) {
  if (granularity === 'month') return formatMonth(date.slice(0, 7));
  return granularity === 'week' ? `Week of ${formatDate(date)}` : formatDate(date);
}

/**
 * Plotly mode for a line. Months always get markers. Days and weeks are plain lines, except a
 * line with a single value: Plotly draws nothing for a lone point in 'lines' mode.
 */
function lineMode(line, options) {
  if (options.granularity === 'month') return 'lines+markers';
  const values = line.points.filter((point) => point.value !== null);
  return values.length === 1 ? 'lines+markers' : 'lines';
}

/** Draws the Trends chart from the shared filters and this tab's controls. */
export function renderTrends(data) {
  const options = readOptions();
  const items = selectionItems(data);
  const layout = plan(items, options);
  rollingPills.setDisabled(options.granularity !== 'day');
  plotTypePills.setDisabled(layout.overLimit);
  elements.trendIncludeSum.disabled = !layout.sumAllowed;

  const theme = themeColors();
  const lines = trendLines(data, items, options, layout, theme);
  const panels = panelTitles(data, items, layout);
  const hasData = lines.some((line) => line.points.some((point) => point.value !== null));
  const format = valueFormat(options);
  const singlePanel = panels.length === 1;
  const showEndLabels = singlePanel && layout.cityOnly && !NARROW.matches && hasData;

  const traces = lines.map((line) => ({
    x: line.points.map((point) => point.date),
    y: line.points.map((point) => point.value),
    type: 'scatter',
    mode: lineMode(line, options),
    name: line.label,
    line: { color: line.color, width: line.width, dash: line.dash },
    // A total's marker is larger, so it rings a crime marker that lands on the same point.
    marker: { color: line.color, size: line.width === SUM_WIDTH ? SUM_MARKER_SIZE : MARKER_SIZE },
    yaxis: line.panel > 0 ? `y${line.panel + 1}` : 'y',
    hovertemplate: `${line.label}: %{y:${format}}<extra></extra>`,
  }));

  const height = singlePanel ? 480 : 120 + 190 * panels.length;
  const titleLines = yAxisTitleLines(options);
  const yTitle = titleLines.join('<br>');
  // Each title line needs about 16 px beside the tick labels.
  const margin = { t: singlePanel ? 48 : 28, r: showEndLabels ? 110 : 16, b: 40, l: 56 + 16 * titleLines.length };
  const axisStyle = { gridcolor: theme.grid, zeroline: false, tickformat: ',', rangemode: options.indexed ? 'normal' : 'tozero' };
  const plotLayout = {
    ...baseLayout(),
    height,
    margin,
    hovermode: 'x unified',
    // Plotly fills the unified box from the transparent paper, so lines would show through it.
    hoverlabel: { bgcolor: theme.hoverBox.fill, bordercolor: theme.hoverBox.border },
    // The hover box names every line, so the legend is only needed where end labels can't be shown.
    showlegend: layout.cityOnly && singlePanel && !showEndLabels,
    legend: { orientation: 'h', x: 0, y: 1.1 },
    xaxis: {
      type: 'date',
      gridcolor: theme.grid,
      hoverformat: HOVER_FORMATS[options.granularity],
      ticklabelstandoff: 6,
      rangeslider: { visible: hasData, thickness: 0.08, bgcolor: 'rgba(0,0,0,0)', bordercolor: theme.grid },
    },
    annotations: [],
  };
  if (showEndLabels) {
    // End labels would otherwise stretch the autorange past the last date.
    const range = dateRange(lines, options);
    plotLayout.xaxis.range = range;
    plotLayout.xaxis.rangeslider.range = range;
  }
  // With one plotted period Plotly would pad the lone date by a millisecond and label clock times,
  // so the axis spans a few days around it and its only tick names the period.
  const plottedDates = new Set(lines.flatMap((line) => line.points.filter((point) => point.value !== null).map((point) => point.date)));
  if (plottedDates.size === 1) {
    const [date] = plottedDates;
    const range = [addDays(date, -SINGLE_PERIOD_PAD_DAYS[options.granularity]), addDays(date, SINGLE_PERIOD_PAD_DAYS[options.granularity])];
    Object.assign(plotLayout.xaxis, { range, tickvals: [date], ticktext: [periodLabel(date, options.granularity)] });
    plotLayout.xaxis.rangeslider.range = range;
  }

  const heading = (title, top) => ({
    text: `<b>${title}</b>`, xref: 'paper', yref: 'paper', x: 0, y: top,
    xanchor: 'left', yanchor: 'bottom', showarrow: false, font: { color: theme.text },
  });
  if (singlePanel) {
    // A lone city or crime panel keeps its heading; the combined plot has none.
    plotLayout.yaxis = { ...axisStyle, title: { text: yTitle } };
    if (panels[0]) plotLayout.annotations.push(heading(panels[0], 1));
    if (showEndLabels) plotLayout.annotations.push(...endLabels(lines, options, (height - margin.t - margin.b) * 0.8));
  } else {
    // Panels share the x axis, drawn under the bottom panel; each keeps its own y scale.
    plotLayout.xaxis.anchor = `y${panels.length}`;
    const panelHeight = (1 - PANEL_GAP * (panels.length - 1)) / panels.length;
    panels.forEach((title, i) => {
      const top = 1 - i * (panelHeight + PANEL_GAP);
      plotLayout[i === 0 ? 'yaxis' : `yaxis${i + 1}`] = {
        ...axisStyle,
        domain: [Math.max(0, top - panelHeight), top],
        title: { text: yTitle },
      };
      plotLayout.annotations.push(heading(title, top));
    });
  }

  if (!hasData) {
    plotLayout.annotations = [{
      text: emptyChartMessage(lines, options),
      xref: 'paper', yref: 'paper', x: 0.5, y: 0.5, showarrow: false, font: { color: theme.text, size: 14 },
    }];
  }

  drawChart(elements.trendChart, traces, plotLayout);
  elements.trendNote.textContent = notes(data, lines, options, layout);
}

/** Re-renders the chart when one of the tab's own controls changes. */
export function setUpTrends(data) {
  const redraw = () => renderTrends(data);
  plotTypePills = createPills(elements.trendPlotType, [
    { value: 'city', label: 'Per city' },
    { value: 'crime', label: 'Per crime' },
    { value: 'combined', label: 'Combined' },
  ], 'city', redraw);
  granularityPills = createPills(elements.trendGranularity, [
    { value: 'day', label: 'Day' },
    { value: 'week', label: 'Week' },
    { value: 'month', label: 'Month' },
  ], 'day', redraw);
  rollingPills = createPills(elements.trendRolling, [
    { value: '0', label: 'None' },
    { value: '7', label: '7-day' },
    { value: '28', label: '28-day' },
  ], '0', redraw);
  for (const toggle of [elements.trendIndexed, elements.trendIncludeSum]) {
    toggle.addEventListener('click', () => {
      const on = toggle.getAttribute('aria-pressed') === 'true';
      toggle.setAttribute('aria-pressed', String(!on));
      redraw();
    });
  }
}
