// Statistics tab: Descriptive metrics, distribution box plots, Lorenz inequality curves,
// interactive threshold queries, and sortable/searchable raw offense data table with CSV export.

import { settingsSummary } from '../shared/controls.js';
import { PER_RESIDENTS, datesBetween, populationFor } from '../shared/data.js';
import { drawParts } from '../shared/feedback.js';
import { baseLayout, drawChart, formatDate, formatNumber, legendAbove, themeColors } from '../shared/display.js';
import { categoryMatches, filters } from './filters.js';

const PAGE_SIZE = 25;

/* ---------------------------------------------------------------------
   Pure statistics helpers
   --------------------------------------------------------------------- */

const finiteNumbers = (values) =>
  values.filter((v) => typeof v === 'number' && Number.isFinite(v));

const sumOf = (values) => values.reduce((total, v) => total + v, 0);

function quantileSorted(sorted, q) {
  if (!sorted.length) return NaN;
  const position = (sorted.length - 1) * q;
  const base = Math.floor(position);
  const remainder = position - base;
  return sorted[base + 1] === undefined
    ? sorted[base]
    : sorted[base] + remainder * (sorted[base + 1] - sorted[base]);
}

export function giniCoefficient(values) {
  const sorted = finiteNumbers(values).filter((v) => v >= 0).sort((a, b) => a - b);
  const count = sorted.length;
  const total = sumOf(sorted);
  if (count < 2 || total <= 0) return 0;
  let weighted = 0;
  sorted.forEach((v, index) => {
    weighted += (index + 1) * v;
  });
  return (2 * weighted) / (count * total) - (count + 1) / count;
}

export function lorenzPoints(values, maxPoints = 150) {
  const sorted = finiteNumbers(values).filter((v) => v >= 0).sort((a, b) => a - b);
  const count = sorted.length;
  const total = sumOf(sorted);
  if (!count || total <= 0) return { x: [0, 100], y: [0, 100] };
  const step = Math.max(1, Math.ceil(count / maxPoints));
  const x = [0];
  const y = [0];
  let cumulative = 0;
  sorted.forEach((v, index) => {
    cumulative += v;
    if ((index + 1) % step === 0 || index === count - 1) {
      x.push(((index + 1) / count) * 100);
      y.push((cumulative / total) * 100);
    }
  });
  return { x, y };
}

function skewness(values) {
  const count = values.length;
  if (count < 3) return NaN;
  const average = sumOf(values) / count;
  const variance = sumOf(values.map((v) => (v - average) ** 2)) / (count - 1);
  const deviation = Math.sqrt(variance);
  if (!deviation) return 0;
  const cubed = sumOf(values.map((v) => ((v - average) / deviation) ** 3));
  return (count / ((count - 1) * (count - 2))) * cubed;
}

export function describe(rawValues) {
  const values = finiteNumbers(rawValues);
  const sorted = [...values].sort((a, b) => a - b);
  const count = sorted.length;
  if (!count) {
    return {
      n: 0, sum: 0, mean: 0, median: 0, sd: 0, cv: 0, skew: 0, min: 0, max: 0,
      q1: 0, q3: 0, iqr: 0, p90: 0, p95: 0,
    };
  }

  const total = sumOf(sorted);
  const average = total / count;
  const deviation = count > 1
    ? Math.sqrt(sumOf(sorted.map((v) => (v - average) ** 2)) / (count - 1))
    : 0;
  const q1 = quantileSorted(sorted, 0.25);
  const q3 = quantileSorted(sorted, 0.75);
  const iqr = q3 - q1;

  return {
    n: count,
    sum: total,
    mean: average,
    median: quantileSorted(sorted, 0.5),
    sd: deviation,
    cv: average ? deviation / Math.abs(average) : 0,
    skew: skewness(sorted),
    min: sorted[0],
    max: sorted[count - 1],
    q1,
    q3,
    iqr,
    p90: quantileSorted(sorted, 0.90),
    p95: quantileSorted(sorted, 0.95),
  };
}

/** One decimal, or two (three under 0.01) for a value under 1 so a small rate does not print as 0.0. */
export function formatStat(value) {
  const size = Math.abs(value);
  const digits = size === 0 || size >= 1 ? 1 : size < 0.01 ? 3 : 2;
  return value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Text safe to put inside innerHTML. */
export function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/* ---------------------------------------------------------------------
   Tab State & DOM Elements
   --------------------------------------------------------------------- */

let cachedData = null;
let currentFilteredRows = [];
let tableSortKey = 'date';
let tableSortDir = -1; // -1 = desc, 1 = asc
let tableSearchQuery = '';
let tablePage = 0;
let settings = null;
// The current selection's daily values per city, in the measure shown, and its daily offense counts,
// for the threshold query.
let currentDailyTotals = {};
let currentDailyCounts = {};
// The city-days at or above the threshold, as "city|date" keys, or null before the first count;
// and whether the records table shows only those days.
let thresholdDays = null;
let thresholdRecordsOnly = false;

/**
 * The threshold slider's range, step and starting value for each measure. Daily counts run from about
 * 100 to 1,350 across the cities; daily rates from about 5 to 60 per 100,000 residents.
 */
export const THRESHOLD_RANGES = {
  count: { min: 100, max: 1000, step: 10, start: 400, unit: 'offenses' },
  rate: { min: 1, max: 70, step: 1, start: 20, unit: 'offenses per 100,000 residents' },
};

// The records table opens sorted by date, newest first.
const DEFAULT_SORT = { key: 'date', dir: -1 };

const elements = {};

function getElements() {
  if (elements.statsKpiGrid) return elements;
  Object.assign(elements, Object.fromEntries([
    'statsKpiGrid', 'statsBoxChart', 'statsLorenzChart',
    'statsThresholdInput', 'statsThresholdOutput', 'statsThresholdRecords', 'statsThresholdValue',
    'statsThresholdUnit', 'statsThresholdPeriod', 'statsThresholdMin', 'statsThresholdMax',
    'statsThresholdTrack', 'statsThresholdBubble',
    'statsTableSearch', 'statsExportCsv', 'statsDataTable', 'statsTableBody',
    'statsTableCount', 'statsPageInfo', 'statsPrevPage', 'statsNextPage', 'statsSettings',
  ].map((id) => [id, document.getElementById(id)])));
  return elements;
}

/* ---------------------------------------------------------------------
   Data Processing for Current Active Filters
   --------------------------------------------------------------------- */

const maxDate = (a, b) => (a > b ? a : b);
const minDate = (a, b) => (a < b ? a : b);

/** Adds a 0 for every date from start to end that has no entry: the export omits days with no offenses. */
export function fillZeroDays(totalsByDate, start, end) {
  for (const date of datesBetween(start, end)) {
    if (!totalsByDate.has(date)) totalsByDate.set(date, 0);
  }
  return totalsByDate;
}

function getFilteredData(data) {
  const rows = [];
  const dailyTotalsByCity = {};
  // The same days counted in offenses whatever the measure, for shares of offenses.
  const dailyCountsByCity = {};
  for (const c of filters.cities) {
    dailyTotalsByCity[c] = new Map();
    dailyCountsByCity[c] = new Map();
  }

  for (const row of data.dailyCounts) {
    if (!filters.cities.includes(row.city)) continue;
    if (row.date < filters.start || row.date > filters.end) continue;
    if (!categoryMatches(data, row.category)) continue;

    const rate = (row.count * PER_RESIDENTS) / populationFor(data, row.city, Number(row.date.slice(0, 4)));
    rows.push({
      date: row.date,
      city: row.city,
      cityName: data.cities[row.city]?.name || row.city,
      category: row.category,
      group: data.groupOf[row.category] || 'Other',
      count: row.count,
      rate: Number(rate.toFixed(2)),
    });

    // Accumulate city daily total
    const cityMap = dailyTotalsByCity[row.city];
    const cur = cityMap.get(row.date) || 0;
    cityMap.set(row.date, cur + (filters.measure === 'rate' ? rate : row.count));
    const countMap = dailyCountsByCity[row.city];
    countMap.set(row.date, (countMap.get(row.date) || 0) + row.count);
  }

  for (const cityCode of filters.cities) {
    const coverage = data.cities[cityCode];
    if (coverage) fillZeroDays(dailyTotalsByCity[cityCode], maxDate(filters.start, coverage.first_date), minDate(filters.end, coverage.last_date));
  }

  return { rows, dailyTotalsByCity, dailyCountsByCity };
}

/* ---------------------------------------------------------------------
   KPI Summary Cards Rendering
   --------------------------------------------------------------------- */

function renderKpiCards(data, dailyTotalsByCity) {
  const { statsKpiGrid } = getElements();
  if (!statsKpiGrid) return;

  const theme = themeColors();
  const unitLabel = filters.measure === 'rate' ? '/ 100k' : 'offenses';

  const cardsHtml = filters.cities.map((cityCode) => {
    const cityName = data.cities[cityCode]?.name || cityCode;
    const cityColor = theme.cities[cityCode] || '#4b5563';
    const cityMap = dailyTotalsByCity[cityCode] || new Map();
    const values = Array.from(cityMap.values());
    const stats = describe(values);

    // Find the date with the highest peak
    let peakDate = '-';
    let peakVal = 0;
    for (const [date, val] of cityMap.entries()) {
      if (val > peakVal) {
        peakVal = val;
        peakDate = date;
      }
    }

    const gini = giniCoefficient(values);

    if (!stats.n) {
      return `
      <div class="stats-kpi-card" style="--city: ${cityColor};">
        <div class="stats-kpi-header">
          <span>
            <span class="stats-kpi-city-dot"></span>
            ${escapeHtml(cityName)} (${escapeHtml(cityCode)})
          </span>
        </div>
        <div class="stats-kpi-rows">No data for this city in the selected dates.</div>
      </div>
    `;
    }

    return `
      <div class="stats-kpi-card" style="--city: ${cityColor};">
        <div class="stats-kpi-header">
          <span>
            <span class="stats-kpi-city-dot"></span>
            ${escapeHtml(cityName)} (${escapeHtml(cityCode)})
          </span>
          <span class="stats-kpi-days">${formatNumber(stats.n)} days</span>
        </div>
        <div class="stats-kpi-stat">
          ${filters.measure === 'rate' ? formatStat(stats.sum) : formatNumber(Math.round(stats.sum))} <span class="stats-kpi-unit">total ${unitLabel}</span>
        </div>
        <div class="stats-kpi-rows">
          <div class="stats-kpi-row">
            <span>Daily Mean:</span>
            <strong>${formatStat(stats.mean)} ${unitLabel}/day</strong>
          </div>
          <div class="stats-kpi-row">
            <span>Daily Median:</span>
            <strong>${formatStat(stats.median)} ${unitLabel}/day</strong>
          </div>
          <div class="stats-kpi-row">
            <span>Std Dev / Spread:</span>
            <strong>±${formatStat(stats.sd)} (CV: ${(stats.cv * 100).toFixed(0)}%)</strong>
          </div>
          <div class="stats-kpi-row">
            <span>Interquartile Range (IQR):</span>
            <strong>${formatStat(stats.q1)} – ${formatStat(stats.q3)}</strong>
          </div>
          <div class="stats-kpi-row">
            <span>Peak Day${peakVal > 0 ? ` (${formatDate(peakDate)})` : ''}:</span>
            <strong class="stats-kpi-peak">${peakVal > 0 ? `${formatStat(peakVal)} ${unitLabel}` : '—'}</strong>
          </div>
          <div class="stats-kpi-row">
            <span>Inequality (Gini coeff):</span>
            <strong>${gini.toFixed(3)}</strong>
          </div>
        </div>
      </div>
    `;
  }).join('');

  statsKpiGrid.innerHTML = cardsHtml;
}

/* ---------------------------------------------------------------------
   Distribution Charts: Box Plot & Lorenz Concentration Curve
   --------------------------------------------------------------------- */

/**
 * The hover card for a city's box: its median day, then the quartiles and the extremes, from the
 * same figures as the summary cards. An outlier point gets its own day instead.
 * city: { name, color, dates, values }; point: Plotly's hover point.
 */
export function boxCard(city, point, unit) {
  const head = { color: city.color, title: city.name };
  const index = point.pointIndex ?? point.pointNumber;
  if (!point.hoverOnBox && Number.isInteger(index) && index < city.values.length) {
    return { ...head, subtitle: formatDate(city.dates[index]), value: formatStat(city.values[index]), unit, note: 'An outlier day' };
  }
  const stats = describe(city.values);
  if (!stats.n) return null;
  return {
    ...head,
    subtitle: `${formatNumber(stats.n)} days`,
    value: formatStat(stats.median),
    unit: `${unit}, median day`,
    sections: [{ rows: [
      { label: 'Lowest day', value: formatStat(stats.min) },
      { label: 'Lower quartile', value: formatStat(stats.q1) },
      { label: 'Upper quartile', value: formatStat(stats.q3) },
      { label: 'Highest day', value: formatStat(stats.max) },
    ] }],
  };
}

/** The hover card for a point on a city's Lorenz curve: the lowest x% of days hold y% of offenses. */
export function lorenzCard(city, x, y, gini) {
  return {
    color: city.color,
    title: city.name,
    subtitle: `Gini ${gini.toFixed(2)}`,
    value: `${y.toFixed(1)}%`,
    unit: 'of the offenses',
    sections: [{ rows: [{ label: 'Lowest-crime days', value: `${x.toFixed(1)}%` }] }],
  };
}

// The settings in tokens.css that size and style the two charts, with the values used where the
// stylesheet isn't loaded. Each is a number: px for sizes, a fraction for the opacity.
const CHART_TOKENS = {
  minHeight: ['--dashboard-stats-chart-min-height', 360],
  maxHeight: ['--dashboard-stats-chart-max-height', 680],
  pointSize: ['--dashboard-stats-box-point-size', 5],
  pointOpacity: ['--dashboard-stats-box-point-opacity', 0.8],
  boxLine: ['--dashboard-stats-box-line-width', 1.5],
  lorenzLine: ['--dashboard-stats-lorenz-line-width', 2],
  equalLine: ['--dashboard-stats-equal-line-width', 1.5],
};
// The charts' margins, in px, shared so the two plots line up. The bottom holds the Lorenz x axis
// title; the top holds one line of the Lorenz key, and gains LEGEND_LINE_PX for each line more. The
// Lorenz tick labels reach AXIS_ROOM_RIGHT past the right margin, as drawn.
const CHART_MARGIN = { t: 64, r: 20, b: 68, l: 64 };
const AXIS_ROOM_RIGHT = 4;
// The box plot's top and bottom margins when the charts are stacked, with no key or x axis title to match.
const BOX_MARGIN_STACKED = { t: 24, b: 45 };
// The room one entry of the Lorenz key takes, such as "San Francisco (Gini 0.27)", and a line of them.
const LEGEND_ENTRY_PX = 230;
const LEGEND_LINE_PX = 22;

/** The margins for charts `width` px wide (0 before layout): the top makes room for every line of the key. */
export function chartMargin(width) {
  const entries = filters.cities.length + 1;
  const lines = width ? Math.ceil(entries / Math.max(1, Math.floor(width / LEGEND_ENTRY_PX))) : 1;
  return { ...CHART_MARGIN, t: CHART_MARGIN.t + LEGEND_LINE_PX * (lines - 1) };
}

/** The chart settings from tokens.css, read off `element`, as numbers. */
function chartTokens(element) {
  const style = window.getComputedStyle?.(element);
  return Object.fromEntries(Object.entries(CHART_TOKENS).map(([key, [name, fallback]]) => {
    const value = parseFloat(style?.getPropertyValue?.(name));
    return [key, Number.isFinite(value) ? value : fallback];
  }));
}

/**
 * The height, in px, that makes a plot `width` px wide square: as tall inside the margins as it is
 * wide, within the tokens' bounds. The bottom of the bounds where the chart has no width yet.
 */
export function squareChartHeight(width, { minHeight, maxHeight }) {
  if (!width) return minHeight;
  const margin = chartMargin(width);
  const plot = width - margin.l - margin.r - AXIS_ROOM_RIGHT;
  const height = plot + margin.t + margin.b;
  return Math.round(Math.min(maxHeight, Math.max(minHeight, height)));
}

// What the charts were last drawn from and at, so a change in their width can draw them again.
let lastCharts = null;

/** Draws the charts again when the Lorenz chart's width calls for another height, as after a resize. */
function refitCharts() {
  const { statsLorenzChart } = getElements();
  if (!lastCharts || !statsLorenzChart?.clientWidth) return;
  if (squareChartHeight(statsLorenzChart.clientWidth, chartTokens(statsLorenzChart)) === lastCharts.height) return;
  renderCharts(lastCharts.data, lastCharts.dailyTotalsByCity);
}

function renderCharts(data, dailyTotalsByCity) {
  const { statsBoxChart, statsLorenzChart } = getElements();
  if (!statsBoxChart || !statsLorenzChart) return;

  const theme = themeColors();
  const tokens = chartTokens(statsLorenzChart);
  const unitLabel = filters.measure === 'rate' ? 'Offenses per 100,000 residents' : 'Daily offenses';

  // Each city's days, dates alongside, for the hover cards.
  const cities = filters.cities.map((cityCode) => {
    const cityMap = dailyTotalsByCity[cityCode] || new Map();
    return {
      name: data.cities[cityCode]?.name || cityCode,
      color: theme.cities[cityCode] || '#3b82f6',
      dates: Array.from(cityMap.keys()),
      values: Array.from(cityMap.values()),
    };
  });
  const cardUnit = unitLabel.toLowerCase();

  // 1. Box-and-Whisker Plot of daily volumes
  const boxTraces = filters.cities.map((cityCode) => {
    const cityMap = dailyTotalsByCity[cityCode] || new Map();
    const values = Array.from(cityMap.values());
    const cityName = data.cities[cityCode]?.name || cityCode;
    const color = theme.cities[cityCode] || '#3b82f6';

    return {
      type: 'box',
      y: values,
      name: cityName,
      marker: { color, size: tokens.pointSize, opacity: tokens.pointOpacity },
      boxpoints: 'outliers',
      jitter: 0,
      pointpos: 0,
      line: { width: tokens.boxLine },
    };
  });

  // The box plot and the Lorenz curve sit side by side, so they share a height and a top margin, and
  // their plots line up under the Lorenz legend. The height makes the Lorenz plot square, so its line
  // of equal days runs at 45 degrees and the gap to each curve reads true.
  const chartHeight = squareChartHeight(statsLorenzChart.clientWidth, tokens);
  const margin = chartMargin(statsLorenzChart.clientWidth);
  // Stacked, as on a narrow screen, the box plot has nothing to line up with: it drops the room kept
  // for the Lorenz key and x axis title, and keeps its plot the same size.
  const sideBySide = statsBoxChart.offsetTop === statsLorenzChart.offsetTop;
  const boxMargin = sideBySide ? margin : { ...margin, t: BOX_MARGIN_STACKED.t, b: BOX_MARGIN_STACKED.b };
  const boxHeight = chartHeight - (margin.t - boxMargin.t) - (margin.b - boxMargin.b);
  lastCharts = { data, dailyTotalsByCity, height: chartHeight };
  const boxLayout = {
    ...baseLayout(),
    height: boxHeight,
    margin: boxMargin,
    yaxis: {
      title: { text: unitLabel },
      gridcolor: theme.grid,
      zerolinecolor: theme.grid,
    },
    xaxis: {
      gridcolor: theme.grid,
    },
    showlegend: false,
    ...thresholdMarks((fitThresholdSlider(), currentThreshold()), Math.max(0, ...cities.flatMap((city) => city.values)), theme, tokens.equalLine),
  };

  drawChart(statsBoxChart, boxTraces, boxLayout, {}, ([point]) => (point ? boxCard(cities[point.curveNumber], point, cardUnit) : null));

  // 2. Lorenz Inequality Curves
  const lorenzTraces = filters.cities.map((cityCode) => {
    const cityMap = dailyTotalsByCity[cityCode] || new Map();
    const values = Array.from(cityMap.values());
    const cityName = data.cities[cityCode]?.name || cityCode;
    const color = theme.cities[cityCode] || '#3b82f6';
    const { x, y } = lorenzPoints(values);
    const gini = giniCoefficient(values);

    return {
      type: 'scatter',
      mode: 'lines',
      x,
      y,
      name: `${cityName} (Gini ${gini.toFixed(2)})`,
      line: { color, width: tokens.lorenzLine },
    };
  });

  // 45-degree line of perfect equality
  lorenzTraces.push({
    type: 'scatter',
    mode: 'lines',
    x: [0, 100],
    y: [0, 100],
    name: 'Equal line (Gini 0)',
    line: { color: theme.reference, width: tokens.equalLine, dash: 'dash' },
    hoverinfo: 'skip',
  });

  const lorenzLayout = {
    ...baseLayout(),
    height: chartHeight,
    margin,
    xaxis: {
      title: { text: '% of days (ranked lowest to highest crime)' },
      range: [0, 100],
      gridcolor: theme.grid,
      constrain: 'domain',
    },
    yaxis: {
      title: { text: '% of cumulative offenses' },
      range: [0, 100],
      gridcolor: theme.grid,
      // One unit up is one unit across, so the plot stays square where the height reaches its bound
      // or the chart is resized: the plot narrows and stays centered instead.
      scaleanchor: 'x',
      scaleratio: 1,
      constrain: 'domain',
    },
    // Above the plot, LABEL_GAP off it, like every legend.
    legend: legendAbove(chartHeight - margin.t - margin.b),
  };

  const lorenzDescribe = ([point]) => {
    const city = point ? cities[point.curveNumber] : null;
    const trace = point ? lorenzTraces[point.curveNumber] : null;
    if (!city || !trace) return null;
    const index = point.pointIndex ?? point.pointNumber;
    return lorenzCard(city, trace.x[index], trace.y[index], giniCoefficient(city.values));
  };
  drawChart(statsLorenzChart, lorenzTraces, lorenzLayout, {}, lorenzDescribe);
}

/* ---------------------------------------------------------------------
   Interactive Threshold Query Calculation
   --------------------------------------------------------------------- */

/** The slider's settings for the measure shown. */
function thresholdRange() {
  return THRESHOLD_RANGES[filters.measure === 'rate' ? 'rate' : 'count'];
}

/** The threshold on the slider, as a number, or null without one. */
function currentThreshold() {
  const value = Number(getElements().statsThresholdInput?.value);
  return Number.isFinite(value) ? value : null;
}

/**
 * Gives the slider the measure's range, and its starting value when the measure has changed since the
 * slider was last set up, as a count would make no sense as a rate.
 */
function fitThresholdSlider() {
  const { statsThresholdInput: input, statsThresholdMin, statsThresholdMax } = getElements();
  const measure = filters.measure === 'rate' ? 'rate' : 'count';
  if (input.dataset.measure === measure) return;
  const range = THRESHOLD_RANGES[measure];
  // A slider set up in the page's markup keeps the value it already holds; another measure starts over.
  const keep = input.dataset.measure === undefined && measure === 'count';
  input.min = String(range.min);
  input.max = String(range.max);
  input.step = String(range.step);
  if (!keep) input.value = String(range.start);
  input.dataset.measure = measure;
  if (statsThresholdMin) statsThresholdMin.textContent = formatNumber(range.min);
  if (statsThresholdMax) statsThresholdMax.textContent = formatNumber(range.max);
}

/**
 * The span of days the question asks about, in words: "since 2020" when the selection runs from the
 * first of a year to the end of the data, "since Mar 5, 2021" from another day, and "between Mar 5,
 * 2021 and Jun 30, 2023" when it stops before the data does.
 */
export function thresholdPeriod(start, end, cities) {
  if (!cities.length) return `between ${formatDate(start)} and ${formatDate(end)}`;
  const first = cities.map((city) => city.first_date).sort()[0];
  const last = cities.map((city) => city.last_date).sort().at(-1);
  const from = start > first ? start : first;
  if (end < last) return `between ${formatDate(from)} and ${formatDate(end)}`;
  return from.endsWith('-01-01') ? `since ${from.slice(0, 4)}` : `since ${formatDate(from)}`;
}

/** The measure's daily unit, as the threshold's label and summary name it. */
function thresholdUnit() {
  return filters.measure === 'rate' ? 'offenses per 100,000 residents per day' : 'offenses per day';
}

/**
 * One city's threshold figures: of its `values` (each day's value in the measure), the days at or above
 * `threshold`, and the share of its offenses on those days, from `counts` (each day's offenses).
 */
export function thresholdFigures(values, counts, threshold) {
  let days = 0;
  let offensesOnDays = 0;
  let offenses = 0;
  for (const [date, value] of values) {
    const count = counts.get(date) ?? 0;
    offenses += count;
    if (value >= threshold) {
      days += 1;
      offensesOnDays += count;
    }
  }
  return {
    days,
    totalDays: values.size,
    dayShare: values.size ? (days / values.size) * 100 : 0,
    offenseShare: offenses ? (offensesOnDays / offenses) * 100 : 0,
  };
}

/**
 * Shows the threshold's result: a heading naming the threshold, then a row per city with its days at
 * or above it, a bar and percentage for their share of its days, and their share of its offenses.
 * Keeps the city-days found for the records table, and marks the threshold on the box plot.
 */
function updateThresholdQuery() {
  const {
    statsThresholdInput, statsThresholdOutput, statsThresholdValue, statsThresholdUnit, statsThresholdPeriod,
    statsThresholdTrack, statsThresholdBubble,
  } = getElements();
  if (!statsThresholdInput || !statsThresholdOutput || !cachedData) return;

  fitThresholdSlider();
  const range = thresholdRange();
  const threshold = currentThreshold() ?? range.start;
  const shown = formatNumber(threshold, 3);
  if (statsThresholdValue) statsThresholdValue.textContent = shown;
  if (statsThresholdUnit) statsThresholdUnit.textContent = range.unit;
  if (statsThresholdPeriod) {
    const cities = filters.cities.map((code) => cachedData.cities[code]).filter(Boolean);
    statsThresholdPeriod.textContent = thresholdPeriod(filters.start, filters.end, cities);
  }
  statsThresholdInput.setAttribute('aria-valuetext', `${shown} ${range.unit}`);
  // How far along the slider's bar is filled, for the CSS track and the bubble above the knob, which
  // read it from the slider's wrapper.
  const fill = ((threshold - range.min) / (range.max - range.min)) * 100;
  statsThresholdTrack?.style.setProperty('--fill', Math.min(100, Math.max(0, fill)).toFixed(2));
  if (statsThresholdBubble) statsThresholdBubble.textContent = shown;
  markThreshold(threshold);

  thresholdDays = new Set();
  const theme = themeColors();
  const rows = filters.cities.map((cityCode) => {
    const cityName = cachedData.cities[cityCode]?.name || cityCode;
    const values = currentDailyTotals[cityCode] || new Map();
    for (const [date, value] of values) if (value >= threshold) thresholdDays.add(`${cityCode}|${date}`);
    const head = `<span class="stats-threshold-name"><span class="stats-kpi-city-dot"></span>${escapeHtml(cityName)}</span>`;
    const style = `style="--city: ${theme.cities[cityCode] || theme.outline}"`;
    if (!values.size) {
      return `<li class="stats-threshold-city" ${style}>${head}<span class="stats-threshold-none">No data in the selected dates</span></li>`;
    }
    const figures = thresholdFigures(values, currentDailyCounts[cityCode] || new Map(), threshold);
    return `<li class="stats-threshold-city" ${style}>
      ${head}
      <span class="stats-threshold-days">${formatNumber(figures.days)} of ${formatNumber(figures.totalDays)} days</span>
      <span class="stats-threshold-meter" aria-hidden="true"><span style="width: ${figures.dayShare.toFixed(2)}%"></span></span>
      <span class="stats-threshold-share">${figures.dayShare.toFixed(1)}%</span>
      <span class="stats-threshold-volume">those days hold ${figures.offenseShare.toFixed(1)}% of its offenses</span>
    </li>`;
  });
  statsThresholdOutput.innerHTML = `<ul class="stats-threshold-list">${rows.join('')}</ul>`;
}

/**
 * The dashed line and its label that mark `threshold` across the box plot, or none without one or
 * when it is above every day, where the line would only stretch the plot.
 */
export function thresholdMarks(threshold, highestDay, theme, width) {
  if (threshold === null || threshold > highestDay) return { shapes: [], annotations: [] };
  return {
    shapes: [{
      type: 'line', xref: 'paper', x0: 0, x1: 1, yref: 'y', y0: threshold, y1: threshold,
      line: { color: theme.reference, width, dash: 'dash' },
    }],
    annotations: [{
      xref: 'paper', x: 1, xanchor: 'right', yref: 'y', y: threshold, yanchor: 'bottom',
      text: `At least ${formatNumber(threshold, 3)}`, showarrow: false, font: { color: theme.text },
    }],
  };
}

/** Moves the threshold's line on the drawn box plot, without drawing the chart again. */
function markThreshold(threshold) {
  const { statsBoxChart, statsLorenzChart } = getElements();
  if (!statsBoxChart?._fullLayout || typeof Plotly === 'undefined' || typeof Plotly.relayout !== 'function') return;
  const highest = Math.max(0, ...Object.values(currentDailyTotals).flatMap((values) => [...values.values()]));
  const marks = thresholdMarks(threshold, highest, themeColors(), chartTokens(statsLorenzChart).equalLine);
  Plotly.relayout(statsBoxChart, marks);
}

/* ---------------------------------------------------------------------
   Data Table Rendering, Sorting, Pagination, and Search
   --------------------------------------------------------------------- */

function getProcessedTableRows() {
  const query = tableSearchQuery.trim().toLowerCase();
  let list = currentFilteredRows;
  // Narrowed to the city-days at or above the threshold, when the threshold card asks.
  if (thresholdRecordsOnly && thresholdDays) list = list.filter((r) => thresholdDays.has(`${r.city}|${r.date}`));

  if (query) {
    list = list.filter((r) =>
      r.date.includes(query) ||
      r.cityName.toLowerCase().includes(query) ||
      r.city.toLowerCase().includes(query) ||
      r.group.toLowerCase().includes(query) ||
      r.category.toLowerCase().includes(query)
    );
  }

  const dir = tableSortDir;
  const key = tableSortKey;

  list.sort((a, b) => {
    let va = a[key];
    let vb = b[key];
    if (typeof va === 'string') {
      return va.localeCompare(vb) * dir;
    }
    return ((va || 0) - (vb || 0)) * dir;
  });

  return list;
}

function renderTable() {
  const { statsTableBody, statsTableCount, statsPageInfo, statsPrevPage, statsNextPage } = getElements();
  if (!statsTableBody) return;

  const processed = getProcessedTableRows();
  const total = processed.length;
  const maxPage = Math.max(0, Math.ceil(total / PAGE_SIZE) - 1);

  if (tablePage > maxPage) tablePage = maxPage;
  if (tablePage < 0) tablePage = 0;

  const startIdx = tablePage * PAGE_SIZE;
  const pageRows = processed.slice(startIdx, startIdx + PAGE_SIZE);

  if (statsTableCount) {
    const onDays = thresholdRecordsOnly && thresholdDays
      ? ` on the ${formatNumber(thresholdDays.size)} city-days at or above ${formatNumber(currentThreshold(), 3)} ${thresholdUnit()}`
      : '';
    statsTableCount.textContent = `Showing ${formatNumber(total)} filtered offense records${onDays} (${filters.measure === 'rate' ? 'rates per 100k' : 'raw counts'})`;
  }

  if (statsPageInfo) {
    statsPageInfo.textContent = total > 0
      ? `Page ${tablePage + 1} of ${maxPage + 1} (${startIdx + 1}–${Math.min(startIdx + PAGE_SIZE, total)} of ${formatNumber(total)})`
      : 'No matching records';
  }

  // Each sortable header says which way its column is sorted, for screen readers as well.
  for (const th of getElements().statsDataTable?.querySelectorAll('th[data-col]') ?? []) {
    if (th.dataset.col === tableSortKey) th.setAttribute('aria-sort', tableSortDir === 1 ? 'ascending' : 'descending');
    else th.removeAttribute('aria-sort');
  }
  settings?.update();

  if (statsPrevPage) statsPrevPage.disabled = tablePage === 0;
  if (statsNextPage) statsNextPage.disabled = tablePage >= maxPage;

  if (!pageRows.length) {
    statsTableBody.innerHTML = '<tr><td colspan="6" class="stats-empty">No records match your filters and search.</td></tr>';
    return;
  }

  statsTableBody.innerHTML = pageRows.map((r) => `
    <tr>
      <td>${escapeHtml(r.date)}</td>
      <td><strong>${escapeHtml(r.cityName)}</strong> <span class="stats-city-code">(${escapeHtml(r.city)})</span></td>
      <td><span class="stats-group-tag">${escapeHtml(r.group)}</span></td>
      <td>${escapeHtml(r.category)}</td>
      <td class="stats-num stats-count">${formatNumber(r.count)}</td>
      <td class="stats-num">${formatStat(r.rate)}</td>
    </tr>
  `).join('');
}

/* ---------------------------------------------------------------------
   CSV Export
   --------------------------------------------------------------------- */

/** A CSV text field: quoted, with quotes doubled. */
export function csvField(text) {
  return `"${String(text).replaceAll('"', '""')}"`;
}

function exportFilteredCsv() {
  const processed = getProcessedTableRows();
  if (!processed.length) {
    alert('No data to export.');
    return;
  }

  const headers = ['Date', 'City Code', 'City Name', 'Crime Group', 'Category', 'Offense Count', 'Rate Per 100k'];
  const lines = [headers.join(',')];

  for (const r of processed) {
    lines.push([r.date, r.city, csvField(r.cityName), csvField(r.group), csvField(r.category), r.count, r.rate].join(','));
  }

  const csvContent = lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `california_crime_stats_${filters.start}_to_${filters.end}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/* ---------------------------------------------------------------------
   Module Entry Points (setUpStatistics & renderStatistics)
   --------------------------------------------------------------------- */

export function setUpStatistics(data) {
  cachedData = data;
  const els = getElements();

  // The charts' height follows their width, so a resize that changes the width draws them again, once
  // a frame at most. A hidden tab has no width and is left alone until it shows.
  if (els.statsLorenzChart && typeof ResizeObserver === 'function') {
    let frame = 0;
    new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(refitCharts);
    }).observe(els.statsLorenzChart);
  }

  // Dragging the slider fires many inputs; the count, the line and the records follow once a frame.
  let thresholdFrame = 0;
  const followThreshold = () => {
    updateThresholdQuery();
    if (thresholdRecordsOnly) {
      tablePage = 0;
      renderTable();
    }
    settings?.update();
  };
  // The bubble with the number floats above the knob only while it is dragged, by mouse, pen or touch.
  if (els.statsThresholdInput && els.statsThresholdTrack) {
    const endDrag = () => els.statsThresholdTrack.classList.remove('is-dragging');
    els.statsThresholdInput.addEventListener('pointerdown', () => {
      els.statsThresholdTrack.classList.add('is-dragging');
      window.addEventListener('pointerup', endDrag, { once: true });
      window.addEventListener('pointercancel', endDrag, { once: true });
    });
    els.statsThresholdInput.addEventListener('blur', endDrag);
  }

  els.statsThresholdInput?.addEventListener('input', () => {
    if (typeof requestAnimationFrame !== 'function') return followThreshold();
    cancelAnimationFrame(thresholdFrame);
    thresholdFrame = requestAnimationFrame(followThreshold);
  });

  els.statsThresholdRecords?.addEventListener('change', (event) => {
    thresholdRecordsOnly = event.target.checked;
    tablePage = 0;
    renderTable();
  });

  // The tab's own settings: the threshold, the table's search and the table's sort. The page of the
  // table being read is a place in it, not a setting.
  if (els.statsSettings) {
    settings = settingsSummary('Statistics', () => [
      currentThreshold() !== thresholdRange().start,
      thresholdRecordsOnly,
      tableSearchQuery.trim() !== '',
      tableSortKey !== DEFAULT_SORT.key || tableSortDir !== DEFAULT_SORT.dir,
    ].filter(Boolean).length, () => {
      els.statsThresholdInput.value = String(thresholdRange().start);
      thresholdRecordsOnly = false;
      if (els.statsThresholdRecords) els.statsThresholdRecords.checked = false;
      els.statsTableSearch.value = '';
      tableSearchQuery = '';
      tableSortKey = DEFAULT_SORT.key;
      tableSortDir = DEFAULT_SORT.dir;
      tablePage = 0;
      updateThresholdQuery();
      renderTable();
    });
    els.statsSettings.replaceChildren(settings.element);
  }

  els.statsTableSearch?.addEventListener('input', (e) => {
    tableSearchQuery = e.target.value;
    tablePage = 0;
    renderTable();
  });

  els.statsPrevPage?.addEventListener('click', () => {
    if (tablePage > 0) {
      tablePage -= 1;
      renderTable();
    }
  });

  els.statsNextPage?.addEventListener('click', () => {
    tablePage += 1;
    renderTable();
  });

  els.statsExportCsv?.addEventListener('click', exportFilteredCsv);

  // Table header clicks for sorting
  els.statsDataTable?.querySelectorAll('th[data-col]').forEach((th) => {
    // The heading's text goes inside a button, so Tab reaches it and Enter or Space sorts. A click
    // on the button reaches this listener on the heading like any other click in it.
    if (!th.querySelector('.sort-button')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sort-button';
      button.append(...th.childNodes);
      th.append(button);
    }
    th.addEventListener('click', () => {
      const col = th.dataset.col;
      if (tableSortKey === col) {
        tableSortDir = -tableSortDir;
      } else {
        tableSortKey = col;
        tableSortDir = (col === 'count' || col === 'rate') ? -1 : 1;
      }
      renderTable();
    });
  });
}

export function renderStatistics(data) {
  cachedData = data;
  const { rows, dailyTotalsByCity, dailyCountsByCity } = getFilteredData(data);
  currentFilteredRows = rows;
  currentDailyTotals = dailyTotalsByCity;
  currentDailyCounts = dailyCountsByCity;

  const elements = getElements();
  drawParts([
    { name: 'The summary cards', at: elements.statsKpiGrid, draw: () => renderKpiCards(data, dailyTotalsByCity) },
    { name: 'The distribution charts', at: elements.statsBoxChart, draw: () => renderCharts(data, dailyTotalsByCity) },
    { name: 'The threshold count', at: elements.statsThresholdOutput, draw: updateThresholdQuery },
    { name: 'The table', at: elements.statsDataTable, draw: renderTable },
  ]);
}
