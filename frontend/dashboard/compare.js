// Compare tab: how the cities differ by category, crime-group mix, day of week and hour of day.

import { PER_RESIDENTS, datesBetween, populationFor } from '../shared/data.js';
import {
  HEADING_HEIGHT, LABEL_GAP, baseLayout, cardsFor, dimmed, drawChart, formatDate, formatSpec, headingAbove, inkOn, itemColor, joinNames, legendAbove,
  themeColors,
} from '../shared/display.js';
import {
  UNRELIABLE_LA_GROUPS, categoryMatches, describeCrimes, filters, groupMatches, selectionItems, unreliableGroupsPicked,
} from './filters.js';
import { drawParts } from '../shared/feedback.js';
import { createPills } from './pills.js';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** Past this many selection items the Day of week grid would not fit, so bars are shown. */
export const MAX_GRID_ITEMS = 6;
// The space between the grid's city panels, in px: a heading LABEL_GAP above its panel, and room
// above the heading to keep it apart from the panel before.
const GRID_PANEL_GAP_PX = 2 * LABEL_GAP + HEADING_HEIGHT + 10;
// The grid's color scale reaches at least this far either side of 100, so small differences stay pale.
const GRID_MIN_SPAN = 20;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const HOUR_LABELS = HOURS.map((hour) => `${hour % 12 || 12} ${hour < 12 ? 'am' : 'pm'}`);
const HOUR_TICKS = [0, 3, 6, 9, 12, 15, 18, 21];
// Segments below this share are too thin for a readable label; hover still shows them.
const MIX_LABEL_MIN_PERCENT = 5;
const UNRELIABLE_NOTE = "Unreliable: LA's records before its 2024 NIBRS switch leave out most offenses without a victim";
const RATE_NOTE = 'Rates use each city\'s Census population for the year; 2026 uses the 2025 estimate.';
// Sorted bars give each city a panel of its own, since each city's order differs: a horizontal panel
// takes this many px per bar, a vertical one this plot height, with room under it for slanted names.
const PANEL_ROW_PX = 22;
const PANEL_COLUMN_PX = 260;
const SLANTED_NAMES_PX = 150;
// A row of pies is at most PIE_CELL_PX tall and at least PIE_MIN_CELL_PX; a row of pies narrower than
// PIE_MIN_WIDTH_PX each wraps, or turns.
const PIE_CELL_PX = 240;
const PIE_MIN_CELL_PX = 140;
const PIE_MIN_WIDTH_PX = 170;
// The slice of a matrix pie that is not its crime.
const REST_NAME = 'Rest of the picked crimes';

const elements = Object.fromEntries([
  'compareView', 'comparePieLayout', 'comparePieLayoutField', 'compareBarDirection', 'compareBarDirectionField',
  'compareBarSort', 'compareBarSortField',
  'compareCategories', 'compareCategoriesPies', 'compareCategoriesNote', 'compareMix', 'compareMixPies', 'compareMixNote',
  'compareWeekdayShow', 'compareWeekdays', 'compareWeekdaysNote', 'compareHours', 'compareHoursNote',
].map((id) => [id, document.getElementById(id)]));

/**
 * How Offenses by category and Crime mix are drawn. bars and pies: which are shown, at least one.
 * pieLayout: 'array', one pie per city, or 'matrix', a city by crime grid. direction: 'horizontal' or
 * 'vertical' bars. sort: 'display' (the shared display order), 'ascending' or 'descending'.
 */
const view = { bars: true, pies: false, pieLayout: 'array', direction: 'horizontal', sort: 'display' };
const VIEW_OPTIONS = [{ value: 'bars', label: 'Bars' }, { value: 'pies', label: 'Pies' }];
const PIE_LAYOUTS = [{ value: 'array', label: 'Array' }, { value: 'matrix', label: 'Matrix' }];
const DIRECTIONS = [{ value: 'horizontal', label: 'Horizontal' }, { value: 'vertical', label: 'Vertical' }];
const SORTS = [
  { value: 'display', label: 'Display order' },
  { value: 'ascending', label: 'Least first' },
  { value: 'descending', label: 'Greatest first' },
];
let viewPills = null;

let weekdayShowPills = null;
// The Day of week view the user picked, 'bars' or 'grid'; Grid falls back to bars above MAX_GRID_ITEMS.
let weekdayView = 'bars';
const weekdayOf = new Map();

/** 0 for Monday through 6 for Sunday. */
function weekdayIndex(date) {
  if (!weekdayOf.has(date)) weekdayOf.set(date, (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7);
  return weekdayOf.get(date);
}

function inRange(date) {
  return date >= filters.start && date <= filters.end;
}

/** A row's count, or in rate mode its count per 100,000 residents in that year. */
function measured(data, city, date, count) {
  if (filters.measure !== 'rate') return count;
  return (count * PER_RESIDENTS) / populationFor(data, city, Number(date.slice(0, 4)));
}

function isUnreliable(city, group) {
  return city === 'LA' && UNRELIABLE_LA_GROUPS.includes(group);
}

/** "Crimes shown: <selection>.", naming the selection as the header does; drawn charts open their notes with it. */
function crimesShown(data) {
  return `Crimes shown: ${describeCrimes(data)}.`;
}

function measureName() {
  return filters.measure === 'rate' ? 'Offenses per 100,000 residents' : 'Offenses';
}

/** What a hover card's number counts, in lower case: 'offenses' or 'offenses per 100,000 residents'. */
function measureUnit() {
  return measureName().toLowerCase();
}

/**
 * The layout every Compare chart shares. Its legend stands LABEL_GAP above the plot; `overrides.legend`
 * adds legend settings rather than replacing it.
 */
function chartLayout(theme, overrides) {
  const margin = overrides.margin ?? { t: 56, r: 16, b: 56, l: 16 };
  return {
    ...baseLayout(),
    barcornerradius: 4,
    hovermode: 'closest',
    margin,
    ...overrides,
    legend: legendAbove(overrides.height - margin.t - margin.b, overrides.legend),
    xaxis: { gridcolor: theme.grid, zeroline: false, automargin: true, ticklabelstandoff: 6, ...overrides.xaxis },
    yaxis: { gridcolor: theme.grid, zeroline: false, automargin: true, ...overrides.yaxis },
  };
}

/** Names of the selected cities whose data stops before the end of the date range. */
function earlyEnds(data) {
  return filters.cities
    .filter((code) => data.cities[code].last_date < filters.end)
    .map((code) => `${data.cities[code].name} data ends ${formatDate(data.cities[code].last_date)}.`);
}

/** 'least first' or 'greatest first', for the notes on sorted bars. */
function sortWords() {
  return view.sort === 'ascending' ? 'least first' : 'greatest first';
}

/** The marks shown, for the notes: 'bars', 'pies' or 'bars and pies'. */
function shownMarks() {
  return [view.bars && 'bars', view.pies && 'pies'].filter(Boolean).join(' and ');
}

/**
 * The indexes of `values` in the order `sort` asks for: 'display' keeps them as given, 'ascending' and
 * 'descending' order them by value. Equal values keep their display order, so a sort is stable.
 */
export function sortedOrder(values, sort) {
  const order = values.map((value, i) => i);
  if (sort === 'display') return order;
  const sign = sort === 'ascending' ? 1 : -1;
  return order.sort((a, b) => sign * (values[a] - values[b]) || a - b);
}

/**
 * Sorted bars: one panel per selected city, top to bottom under the city's name, each with a bar per
 * part in the Sort's order, so every panel names its own parts. All panels share one value scale.
 * parts: [{ name, value(code), color(code), card(code) }]. axis: { title, tickformat, ticksuffix }.
 */
function rankedPanels(data, theme, parts, axis) {
  const horizontal = view.direction === 'horizontal';
  const count = filters.cities.length;
  const panelPx = horizontal ? PANEL_ROW_PX * Math.max(parts.length, 1) : PANEL_COLUMN_PX;
  const gapPx = GRID_PANEL_GAP_PX + (horizontal ? 0 : SLANTED_NAMES_PX);
  const margin = { t: LABEL_GAP + HEADING_HEIGHT + 16, r: 16, b: horizontal ? 56 : SLANTED_NAMES_PX, l: 16 };
  const plotPx = panelPx * count + gapPx * (count - 1);
  const panel = panelPx / plotPx;
  const gap = gapPx / plotPx;
  const largest = Math.max(0, ...filters.cities.flatMap((code) => parts.map((part) => part.value(code))));
  const valueAxis = {
    range: [0, (largest || 1) * 1.05], tickformat: axis.tickformat, ticksuffix: axis.ticksuffix ?? '',
    gridcolor: theme.grid, zeroline: false, automargin: true, title: { text: axis.title },
  };
  const layout = {
    ...baseLayout(), barcornerradius: 4, hovermode: 'closest', showlegend: false, bargap: 0.25,
    margin, height: margin.t + margin.b + plotPx, annotations: [],
  };
  const traces = [];
  const cards = [];
  filters.cities.forEach((code, c) => {
    const values = parts.map((part) => part.value(code));
    const order = sortedOrder(values, view.sort);
    const names = order.map((i) => parts[i].name);
    const suffix = c ? String(c + 1) : '';
    const top = 1 - c * (panel + gap);
    const domain = [Math.max(0, top - panel), top];
    traces.push({
      type: 'bar',
      orientation: horizontal ? 'h' : 'v',
      name: data.cities[code].name,
      [horizontal ? 'y' : 'x']: names,
      [horizontal ? 'x' : 'y']: order.map((i) => values[i]),
      marker: { color: order.map((i) => parts[i].color(code)) },
      xaxis: horizontal ? 'x' : `x${suffix}`,
      yaxis: `y${suffix}`,
    });
    cards.push(order.map((i) => parts[i].card(code)));
    const nameAxis = { type: 'category', categoryorder: 'array', categoryarray: names, gridcolor: 'rgba(0,0,0,0)', zeroline: false, automargin: true };
    if (horizontal) {
      // The names stand as far off the bars as the heading does above them.
      layout[`yaxis${suffix}`] = { ...nameAxis, autorange: 'reversed', domain, ticklabelstandoff: LABEL_GAP - 1 };
    } else {
      layout[`xaxis${suffix}`] = { ...nameAxis, anchor: `y${suffix}`, tickangle: -40 };
      layout[`yaxis${suffix}`] = { ...valueAxis, anchor: `x${suffix}`, domain, title: { text: axis.title } };
    }
    layout.annotations.push(headingAbove(data.cities[code].name, top, theme.text));
  });
  // Horizontal panels share one value axis, under the last panel.
  if (horizontal) layout.xaxis = { ...valueAxis, anchor: `y${count > 1 ? count : ''}` };
  return { traces, layout, cards };
}

/**
 * Pies in rows, in a chart `width` px wide (0 when not laid out yet). rows: [{ name, pies: [{ title,
 * slices: [{ name, value, color, text, card }] }] }]; with `named`, each row's name heads it. Every pie keeps its slices' order and colors, and a pie's size
 * says nothing about its total. The key cannot hide a slice, since that would change every share.
 */
function pieGrid(theme, rows, named, width) {
  const columns = Math.max(1, ...rows.map((row) => row.pies.length));
  // A row is as tall as its pies are wide, plus their titles, so narrow pies leave no gap above them.
  const cellPx = width ? Math.min(PIE_CELL_PX, Math.max(PIE_MIN_CELL_PX, width / columns + 30)) : PIE_CELL_PX;
  const headingPx = named ? LABEL_GAP + HEADING_HEIGHT : 0;
  const rowGapPx = named ? GRID_PANEL_GAP_PX : 24;
  const plotPx = rows.length * cellPx + (rows.length - 1) * rowGapPx;
  const margin = { t: 56 + headingPx, r: 16, b: 16, l: 16 };
  const layout = {
    ...baseLayout(),
    hovermode: 'closest',
    margin,
    height: margin.t + margin.b + plotPx,
    legend: legendAbove(plotPx, { traceorder: 'normal', itemclick: false, itemdoubleclick: false }, headingPx),
    annotations: [],
  };
  const traces = [];
  const cards = [];
  rows.forEach((row, r) => {
    const top = 1 - (r * (cellPx + rowGapPx)) / plotPx;
    const bottom = Math.max(0, top - cellPx / plotPx);
    if (named) layout.annotations.push(headingAbove(row.name, top, theme.text));
    row.pies.forEach((pie, p) => {
      const x = [p / columns + 0.01, (p + 1) / columns - 0.01];
      traces.push({
        type: 'pie',
        name: pie.title,
        title: { text: pie.title, position: 'top center' },
        labels: pie.slices.map((slice) => slice.name),
        values: pie.slices.map((slice) => slice.value),
        text: pie.slices.map((slice) => slice.text),
        textinfo: 'text',
        textposition: 'inside',
        insidetextorientation: 'horizontal',
        // Each label takes the ink that stands out on its slice, since the paler category shades lose white.
        textfont: { color: pie.slices.map((slice) => inkOn(slice.color)), weight: 700 },
        sort: false,
        direction: 'clockwise',
        rotation: 0,
        marker: { colors: pie.slices.map((slice) => slice.color), line: { color: theme.surface, width: 2 } },
        domain: { x, y: [bottom, top] },
      });
      cards.push(pie.slices.map((slice) => slice.card));
      if (!pie.slices.some((slice) => slice.value > 0)) {
        layout.annotations.push({
          text: 'No offenses', xref: 'paper', yref: 'paper', x: (x[0] + x[1]) / 2, y: (bottom + top) / 2,
          showarrow: false, font: { color: theme.text },
        });
      }
    });
  });
  return { traces, layout, cards };
}

/** How many pies fit side by side in `element`; any number when it has no width yet. */
function piesAcross(element) {
  const width = element.clientWidth;
  return width ? Math.max(1, Math.floor(width / PIE_MIN_WIDTH_PX)) : Infinity;
}

/** One pie per city, titled by the city, wrapped into rows of `across`. */
function arrayRows(data, pieOf, across) {
  const pies = filters.cities.map((code) => ({ title: data.cities[code].name, ...pieOf(code) }));
  const rows = [];
  for (let i = 0; i < pies.length; i += Math.max(1, Math.min(across, pies.length))) rows.push({ name: '', pies: pies.slice(i, i + across) });
  return rows;
}

/**
 * A row per city and a pie per column, each pie titled by its column; where the columns would not fit
 * across, turned to a row per column and a pie per city.
 */
function matrixRows(data, columns, pieOf, across) {
  const cityNames = filters.cities.map((code) => data.cities[code].name);
  const cells = filters.cities.map((code) => columns.map((column) => pieOf(code, column)));
  if (columns.length <= across) {
    return cityNames.map((name, r) => ({ name, pies: cells[r].map((pie, c) => ({ title: columns[c].name, ...pie })) }));
  }
  return columns.map((column, c) => ({ name: column.name, pies: cells.map((row, r) => ({ title: cityNames[r], ...row[c] })) }));
}

/** A slice's share of its pie as a label, or none when it is too thin for one. */
function sliceLabel(share) {
  return share >= MIX_LABEL_MIN_PERCENT ? `${share.toFixed(0)}%` : '';
}

/** Shows the charts and controls the view asks for, and paints the view pills. */
function applyView() {
  elements.compareCategories.hidden = !view.bars;
  elements.compareMix.hidden = !view.bars;
  elements.compareCategoriesPies.hidden = !view.pies;
  elements.compareMixPies.hidden = !view.pies;
  elements.comparePieLayoutField.hidden = !view.pies;
  elements.compareBarDirectionField.hidden = !view.bars;
  elements.compareBarSortField.hidden = !view.bars;
  viewPills?.select({ pressed: VIEW_OPTIONS.map((option) => option.value).filter((name) => view[name]) });
}

function renderCategories(data, theme) {
  const categories = data.categories.filter((category) => category.group !== 'Non-Crime'
    && categoryMatches(data, category.category));
  const totals = Object.fromEntries(filters.cities.map((code) => [code, {}]));
  for (const row of data.dailyCounts) {
    if (!(row.city in totals) || !inRange(row.date)) continue;
    const cityTotals = totals[row.city];
    cityTotals[row.category] = (cityTotals[row.category] ?? 0) + measured(data, row.city, row.date, row.count);
  }
  const format = filters.measure === 'rate' ? ',.1f' : ',.0f';
  const valueOf = (code, category) => totals[code][category.category] ?? 0;
  const colorOf = (code, category) => {
    const color = itemColor(data, { kind: 'category', name: category.category, group: category.group });
    return isUnreliable(code, category.group) ? dimmed(color) : color;
  };
  const noteOf = (code, category) => (isUnreliable(code, category.group) ? UNRELIABLE_NOTE : null);

  if (view.bars) drawCategoryBars(data, theme, categories, { format, valueOf, colorOf, noteOf });
  if (view.pies) drawCategoryPies(data, theme, categories, { format, valueOf, colorOf, noteOf });

  const notes = [crimesShown(data)];
  if (view.bars && view.sort === 'display') {
    notes.push('Categories are in the shared display order, grouped Violent, Property, Vehicle, Society, Other.');
  } else if (view.bars) {
    notes.push(`Each city has its own panel with its categories ${sortWords()}, so read the names on each panel. A category keeps its color on every panel.`);
  }
  if (view.pies && view.pieLayout === 'array') {
    notes.push('Each pie is one city\'s offenses split by category, in the display order.');
  } else if (view.pies) {
    notes.push('Each pie is one city\'s offenses in one crime group, split by its picked categories. A pie shows shares within its group, not how large the group is.');
  }
  if (filters.cities.includes('LA') && categories.some((category) => isUnreliable('LA', category.group))) {
    const marks = [view.bars && 'bars', view.pies && 'slices'].filter(Boolean).join(' and ');
    notes.push(`Dimmed LA ${marks} are Society and Other categories. LA's records before its 2024 NIBRS switch leave out most offenses without a victim, so they undercount.`);
  }
  if (filters.measure === 'rate') notes.push(RATE_NOTE);
  elements.compareCategoriesNote.textContent = [...notes, ...earlyEnds(data)].join(' ');
}

/** Offenses by category as bars: grouped by category in the display order, or a sorted panel per city. */
function drawCategoryBars(data, theme, categories, { format, valueOf, colorOf, noteOf }) {
  const horizontal = view.direction === 'horizontal';
  const valueTitle = `${measureName()}<br>${formatDate(filters.start)} – ${formatDate(filters.end)}`;
  const cardOf = (code, category) => ({
    color: colorOf(code, category),
    title: data.cities[code].name,
    subtitle: category.category,
    value: formatSpec(valueOf(code, category), format),
    unit: measureUnit(),
    note: noteOf(code, category),
  });
  if (view.sort !== 'display') {
    const parts = categories.map((category) => ({
      name: category.category,
      value: (code) => valueOf(code, category),
      color: (code) => colorOf(code, category),
      card: (code) => cardOf(code, category),
    }));
    const { traces, layout, cards } = rankedPanels(data, theme, parts, { title: valueTitle, tickformat: ',' });
    drawChart(elements.compareCategories, traces, layout, {}, cardsFor(cards));
    return;
  }

  const names = categories.map((category) => category.category);
  const traces = filters.cities.map((code) => ({
    type: 'bar',
    orientation: horizontal ? 'h' : 'v',
    name: data.cities[code].name,
    [horizontal ? 'y' : 'x']: names,
    [horizontal ? 'x' : 'y']: categories.map((category) => valueOf(code, category)),
    marker: { color: categories.map((category) => (isUnreliable(code, category.group) ? dimmed(theme.cities[code]) : theme.cities[code])) },
  }));
  const cards = filters.cities.map((code, c) => categories.map((category, i) => ({
    ...cardOf(code, category),
    color: traces[c].marker.color[i],
  })));
  const shared = { barmode: 'group', bargap: 0.25, bargroupgap: 0.1 };
  const rowHeight = 12 * filters.cities.length + 16;
  const layout = horizontal
    ? chartLayout(theme, {
      ...shared,
      height: 110 + rowHeight * categories.length,
      xaxis: { title: { text: valueTitle }, tickformat: ',' },
      // The category names stand as far off the bars as the legend does above them, like the Crime mix's cities.
      yaxis: { autorange: 'reversed', type: 'category', gridcolor: 'rgba(0,0,0,0)', ticklabelstandoff: LABEL_GAP - 1 },
    })
    : chartLayout(theme, {
      ...shared,
      height: 380 + SLANTED_NAMES_PX,
      xaxis: { type: 'category', tickangle: -40, gridcolor: 'rgba(0,0,0,0)' },
      yaxis: { title: { text: valueTitle }, tickformat: ',', rangemode: 'tozero' },
    });
  drawChart(elements.compareCategories, traces, layout, {}, cardsFor(cards));
}

/** Offenses by category as pies: one per city, or a city by crime group matrix. */
function drawCategoryPies(data, theme, categories, { format, valueOf, colorOf, noteOf }) {
  const element = elements.compareCategoriesPies;
  const across = piesAcross(element);
  /** A pie of `parts` of one city's offenses; `whole` names what the shares are of. */
  const pieOf = (code, parts, whole) => {
    const total = parts.reduce((sum, category) => sum + valueOf(code, category), 0);
    return {
      slices: parts.map((category) => {
        const value = valueOf(code, category);
        const share = total ? (value * 100) / total : 0;
        return {
          name: category.category,
          value,
          color: colorOf(code, category),
          text: sliceLabel(share),
          card: {
            color: colorOf(code, category),
            title: category.category,
            subtitle: data.cities[code].name,
            value: `${formatSpec(share, '.1f')}%`,
            unit: `of ${whole}`,
            sections: [{ rows: [{ label: measureName(), value: formatSpec(value, format) }] }],
            note: noteOf(code, category),
          },
        };
      }),
    };
  };
  let rows;
  if (view.pieLayout === 'array') {
    rows = arrayRows(data, (code) => pieOf(code, categories, 'the city\'s offenses shown'), across);
  } else {
    const groups = [...new Set(categories.map((category) => category.group))].map((group) => ({ name: group }));
    rows = matrixRows(data, groups, (code, group) => pieOf(
      code, categories.filter((category) => category.group === group.name), `the city's ${group.name} offenses shown`,
    ), across);
  }
  const { traces, layout, cards } = pieGrid(theme, rows, view.pieLayout === 'matrix', element.clientWidth);
  drawChart(element, traces, layout, {}, cardsFor(cards));
}

/** The Crime mix segments: the selection items, except that a lone whole group splits into its categories. */
export function mixSegments(items) {
  const [only] = items;
  if (items.length === 1 && only.kind === 'group') {
    return only.categories.map((category) => ({ kind: 'category', name: category, group: only.group, categories: [category] }));
  }
  return items;
}

function renderMix(data, theme) {
  const items = selectionItems(data);
  const segments = mixSegments(items);
  const segmentOf = new Map(segments.flatMap((segment, i) => segment.categories.map((category) => [category, i])));
  const counts = Object.fromEntries(filters.cities.map((code) => [code, Array(segments.length).fill(0)]));
  for (const row of data.dailyCounts) {
    if (!(row.city in counts) || !inRange(row.date) || !segmentOf.has(row.category)) continue;
    counts[row.city][segmentOf.get(row.category)] += row.count;
  }
  const cityTotal = (code) => counts[code].reduce((sum, count) => sum + count, 0);
  const shareOf = (code, i) => (cityTotal(code) ? (counts[code][i] * 100) / cityTotal(code) : 0);
  const colorOf = (code, segment) => (isUnreliable(code, segment.group) ? dimmed(itemColor(data, segment)) : itemColor(data, segment));
  // The hover card for one city's share of a segment: the share, then the count behind it.
  const cardOf = (code, segment, i) => ({
    color: colorOf(code, segment),
    title: segment.name,
    subtitle: data.cities[code].name,
    value: `${formatSpec(shareOf(code, i), '.1f')}%`,
    unit: 'of the city\'s offenses',
    sections: [{ rows: [{ label: 'Offenses', value: formatSpec(counts[code][i], ',.0f') }] }],
    note: isUnreliable(code, segment.group) ? UNRELIABLE_NOTE : null,
  });
  const mix = { segments, counts, cityTotal, shareOf, colorOf, cardOf };
  // With no offenses anywhere there are no marks, so the notes about what a mark shows don't apply.
  const anyOffense = filters.cities.some((code) => cityTotal(code) > 0);

  if (view.bars) drawMixBars(data, theme, mix, anyOffense);
  if (view.pies) drawMixPies(data, theme, mix);

  const lone = items.length === 1 && items[0].kind === 'group';
  const notes = [crimesShown(data)];
  if (!anyOffense) {
    notes.push(`No selected city has any of the picked crimes in the date range, so there are no ${shownMarks()}. Widen the dates or pick more crimes.`);
  } else {
    // mixSegments split a lone group into its categories, so describe those segments.
    const split = lone
      ? `${items[0].name} offenses split by category`
      : 'selected offenses split by picked crime';
    if (view.bars && view.sort === 'display') {
      notes.push(lone
        ? `Each bar is one city's ${split}.`
        : `Each bar is one city's ${split}: a whole group is one segment, and a category picked on its own is another.`);
    } else if (view.bars) {
      notes.push(`Each panel is one city's ${split}, as shares ${sortWords()}, so each panel has its own order.`);
    }
    if (view.pies && view.pieLayout === 'array') {
      notes.push(`Each pie is one city's ${split}.`);
    } else if (view.pies) {
      notes.push('Each pie is one picked crime\'s share of a city\'s selected offenses; the gray rest is the other picked crimes.');
    }
    notes.push('Shares are the same for counts and rates.');
    if (items.length === 1 && !lone) notes.push(`Every ${view.bars ? 'bar' : 'pie'} is all ${items[0].name}. Pick more crimes to compare the mix.`);
  }
  // Only groups with an LA segment on the chart are dimmed; the filter bar warns about the selection.
  const dimmedGroups = filters.cities.includes('LA')
    ? segments.filter((segment, i) => isUnreliable('LA', segment.group) && shareOf('LA', i) > 0).map((segment) => segment.group)
    : [];
  if (dimmedGroups.length) {
    notes.push(`LA's ${joinNames([...new Set(dimmedGroups)])} segments are dimmed: LA's records before its 2024 NIBRS switch leave out most offenses without a victim, so they undercount.`);
  }
  elements.compareMixNote.textContent = notes.join(' ');
}

/** Crime mix as bars: a stacked bar per city in the display order, or a sorted panel of shares per city. */
function drawMixBars(data, theme, { segments, counts, shareOf, colorOf, cardOf }, anyOffense) {
  const horizontal = view.direction === 'horizontal';
  const stacked = view.sort === 'display';
  elements.compareMix.classList.toggle('is-stacked', stacked);
  const emptyNote = [{
    text: 'No offenses to split: none of the selected cities has the picked crimes in this date range.',
    xref: 'paper', yref: 'paper', x: 0.5, y: 0.5, showarrow: false, font: { color: theme.text, size: 14 },
  }];
  if (!stacked) {
    const parts = segments.map((segment, i) => ({
      name: segment.name,
      value: (code) => shareOf(code, i),
      color: (code) => colorOf(code, segment),
      card: (code) => cardOf(code, segment, i),
    }));
    const { traces, layout, cards } = rankedPanels(data, theme, parts, { title: 'Share of the city\'s offenses', tickformat: '.0f', ticksuffix: '%' });
    if (!anyOffense) layout.annotations.push(...emptyNote);
    drawChart(elements.compareMix, traces, layout, {}, cardsFor(cards));
    return;
  }

  const cityNames = filters.cities.map((code) => data.cities[code].name);
  /**
   * One segment's bars for the cities where `include` is true; null leaves the other cities' bar out.
   * `unreliable` bars are drawn dimmed.
   */
  const bars = (segment, i, include, unreliable) => {
    const color = unreliable ? dimmed(itemColor(data, segment)) : itemColor(data, segment);
    const shares = filters.cities.map((code, c) => (include[c] ? shareOf(code, i) : null));
    return {
      type: 'bar',
      orientation: horizontal ? 'h' : 'v',
      name: segment.name,
      [horizontal ? 'y' : 'x']: cityNames,
      [horizontal ? 'x' : 'y']: shares,
      text: shares.map(sliceLabel),
      textposition: 'inside',
      insidetextanchor: 'middle',
      // Level labels: a thin segment would otherwise turn its label on its side to fit.
      textangle: 0,
      textfont: { color: '#ffffff', weight: 700 },
      customdata: filters.cities.map((code) => counts[code][i]),
      marker: { color, line: { color: theme.surface, width: 2 } },
      cards: filters.cities.map((code, c) => (shares[c] === null ? null : cardOf(code, segment, i))),
    };
  };
  // Dimmed segments go in their own unlisted trace right after the segment's, so the stack order
  // is unchanged and the legend swatch keeps the full color.
  const flaggedOf = (segment) => filters.cities.map((code) => isUnreliable(code, segment.group));
  const traces = segments.flatMap((segment, i) => {
    const flagged = flaggedOf(segment);
    const plain = bars(segment, i, flagged.map((flag) => !flag), false);
    if (!flagged.some(Boolean)) return [plain];
    return [plain, { ...bars(segment, i, flagged, true), showlegend: false }];
  });

  const shareAxis = { range: [0, 100], ticksuffix: '%', title: { text: 'Share of the city\'s offenses' } };
  // The city names stand as far off the bars as the legend does above them.
  const cityAxis = { type: 'category', gridcolor: 'rgba(0,0,0,0)', ticklabelstandoff: LABEL_GAP - 1 };
  const layout = chartLayout(theme, {
    height: horizontal ? 120 + 56 * filters.cities.length : 440,
    barmode: 'stack',
    bargap: horizontal ? 0.3 : 0.4,
    barcornerradius: 0,
    // A static key: a legend click would hide a segment's full-color bars but not its dimmed ones,
    // so the crime pills are the way to change the segments.
    legend: { traceorder: 'normal', itemclick: false, itemdoubleclick: false },
    xaxis: horizontal ? shareAxis : cityAxis,
    yaxis: horizontal ? { ...cityAxis, autorange: 'reversed' } : shareAxis,
  });
  if (!anyOffense) layout.annotations = emptyNote;
  const cards = traces.map((trace) => trace.cards);
  for (const trace of traces) delete trace.cards;
  drawChart(elements.compareMix, traces, layout, {}, cardsFor(cards));
}

/**
 * Crime mix as pies: one per city of its picked crimes, or a matrix with a pie per city and picked
 * crime, each that crime's share against the rest of the city's picked crimes.
 */
function drawMixPies(data, theme, { segments, counts, cityTotal, shareOf, colorOf, cardOf }) {
  const element = elements.compareMixPies;
  const across = piesAcross(element);
  const sliceOf = (code, segment, i) => ({
    name: segment.name,
    value: counts[code][i],
    color: colorOf(code, segment),
    text: sliceLabel(shareOf(code, i)),
    card: cardOf(code, segment, i),
  });
  let rows;
  if (view.pieLayout === 'array') {
    rows = arrayRows(data, (code) => ({ slices: segments.map((segment, i) => sliceOf(code, segment, i)) }), across);
  } else {
    const columns = segments.map((segment, i) => ({ name: segment.name, segment, i }));
    rows = matrixRows(data, columns, (code, { segment, i }) => {
      const rest = cityTotal(code) - counts[code][i];
      return {
        slices: [sliceOf(code, segment, i), {
          name: REST_NAME,
          value: rest,
          color: theme.grid,
          text: '',
          card: {
            color: theme.grid,
            title: REST_NAME,
            subtitle: data.cities[code].name,
            value: `${formatSpec(cityTotal(code) ? 100 - shareOf(code, i) : 0, '.1f')}%`,
            unit: 'of the city\'s offenses',
            sections: [{ rows: [{ label: 'Offenses', value: formatSpec(rest, ',.0f') }] }],
          },
        }],
      };
    }, across);
  }
  const { traces, layout, cards } = pieGrid(theme, rows, view.pieLayout === 'matrix', element.clientWidth);
  drawChart(element, traces, layout, {}, cardsFor(cards));
}

/**
 * The city's offenses in `categories` summed by weekday over the date range inside its data,
 * the number of each weekday in that range, and the average per such day (null with no days).
 */
function weekdayTotals(data, code, categories) {
  const { first_date: first, last_date: last } = data.cities[code];
  const start = filters.start > first ? filters.start : first;
  const end = filters.end < last ? filters.end : last;
  const sums = Array(7).fill(0);
  for (const row of data.dailyCounts) {
    if (row.city !== code || !inRange(row.date) || !categories.has(row.category)) continue;
    sums[weekdayIndex(row.date)] += measured(data, code, row.date, row.count);
  }
  const days = Array(7).fill(0);
  for (const date of datesBetween(start, end)) days[weekdayIndex(date)] += 1;
  const averages = sums.map((sum, day) => (days[day] ? sum / days[day] : null));
  return { sums, days, averages };
}

/**
 * Each weekday's average as a percentage of the average day: 100 is typical, 120 a fifth busier.
 * Null for weekdays with no days, or when there are no offenses at all.
 */
export function weekdayIndexes(sums, days) {
  const totalDays = days.reduce((total, count) => total + count, 0);
  const averageDay = totalDays ? sums.reduce((total, sum) => total + sum, 0) / totalDays : 0;
  return sums.map((sum, day) => (days[day] && averageDay ? ((sum / days[day]) / averageDay) * 100 : null));
}

function weekdayBars(data, theme, unreliable, format) {
  const picked = new Set(filters.categories);
  const traces = filters.cities.map((code) => {
    const name = data.cities[code].name;
    return {
      type: 'bar',
      name,
      x: WEEKDAYS,
      y: weekdayTotals(data, code, picked).averages,
      marker: { color: unreliable && code === 'LA' ? dimmed(theme.cities[code]) : theme.cities[code] },
    };
  });
  const cards = traces.map((trace) => trace.y.map((average, day) => (average === null ? null : {
    color: trace.marker.color,
    title: trace.name,
    subtitle: WEEKDAYS[day],
    value: formatSpec(average, format),
    unit: `${measureUnit()} a day`,
  })));
  const layout = chartLayout(theme, {
    height: 420,
    barmode: 'group',
    bargap: 0.25,
    bargroupgap: 0.1,
    xaxis: { type: 'category', tickvals: WEEKDAYS, ticktext: WEEKDAYS.map((day) => day.slice(0, 3)) },
    yaxis: { title: { text: `${measureName()} per day, average` }, rangemode: 'tozero', tickformat: ',' },
  });
  return { traces, layout, cards };
}

/**
 * Hover card for one grid cell. A cell has no index when the weekday never falls in the date
 * range, when it does but outside the city's data, or when the crime has no offenses at all,
 * which makes its average day 0.
 * cell: { color, item, day, dayCount, rangeDayCount, cityName, coverage, average, index }, where dayCount
 * counts the weekday inside the city's data and rangeDayCount counts it in the whole date range.
 */
function gridCellCard({ color, item, day, dayCount, rangeDayCount, cityName, coverage, average, index }) {
  const head = { color, title: cityName, subtitle: `${item} · ${WEEKDAYS[day]}` };
  if (!rangeDayCount) return { ...head, body: `No ${WEEKDAYS[day]}s in the date range.` };
  if (!dayCount) {
    return { ...head, body: `No data. The date range's ${WEEKDAYS[day]}s fall outside the ${cityName} data, which runs ${coverage}.` };
  }
  const rate = filters.measure === 'rate';
  const digits = rate ? 2 : 1;
  const unit = rate ? 'offenses per 100,000 residents per day' : 'offenses per day';
  // A positive average that would round to zero reads "<0.01" (or "<0.1"), so it isn't mistaken for none.
  const smallest = 10 ** -digits;
  const shown = average > 0 && average < smallest / 2
    ? `<${smallest.toFixed(digits)}`
    : average.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const perDay = `${shown} ${unit}`;
  if (index === null) return { ...head, body: `${perDay}. No index: this crime has no offenses in the date range, so its average day is 0.` };
  return { ...head, value: `${Math.round(index)}%`, unit: 'of its average day', body: perDay };
}

/** One heatmap per city: picked crimes as rows, weekdays as columns, each cell the crime's index for that weekday. */
function weekdayGrid(data, theme, items) {
  const short = WEEKDAYS.map((day) => day.slice(0, 3));
  const rangeDays = Array(7).fill(0);
  for (const date of datesBetween(filters.start, filters.end)) rangeDays[weekdayIndex(date)] += 1;
  const traces = filters.cities.map((code, c) => {
    const name = data.cities[code].name;
    const { first_date: first, last_date: last } = data.cities[code];
    const rows = items.map((item) => weekdayTotals(data, code, new Set(item.categories)));
    const indexes = rows.map((row) => weekdayIndexes(row.sums, row.days));
    const cards = rows.map((row, r) => row.averages.map((average, day) => gridCellCard({
      color: theme.cities[code],
      item: items[r].name,
      day,
      dayCount: row.days[day],
      rangeDayCount: rangeDays[day],
      cityName: name,
      coverage: `${formatDate(first)} – ${formatDate(last)}`,
      average,
      index: indexes[r][day],
    })));
    return {
      type: 'heatmap',
      x: short,
      y: items.map((item) => item.name),
      z: indexes,
      customdata: rows.map((row) => row.averages),
      cards,
      texttemplate: '%{z:.0f}',
      // One fixed ink: the theme's scale keeps it readable on every cell, where Plotly's automatic
      // choice of dark gray or white can fall below 4.5:1 on mid-scale colors.
      textfont: { color: theme.weekdayScale.ink },
      xgap: 2,
      ygap: 2,
      coloraxis: 'coloraxis',
      yaxis: c > 0 ? `y${c + 1}` : 'y',
      // Cells without an index are gaps; hovering them still shows their explanation.
      hoverongaps: true,
    };
  });
  const cards = traces.map((trace) => trace.cards);
  for (const trace of traces) delete trace.cards;
  // The scale spans at least GRID_MIN_SPAN either side of 100, so rounding noise in an all-typical
  // grid (99.99999999999999, say) stays neutral instead of taking an end color. It reaches as far as
  // the largest difference from 100, but never below 0, since an average can't be negative; the
  // surface color stop sits wherever 100 falls, so 100 stays neutral when the range is lopsided.
  const deviations = traces.flatMap((trace) => trace.z.flat()).filter((index) => index !== null).map((index) => Math.abs(index - 100));
  const span = Math.max(GRID_MIN_SPAN, ...deviations);
  const cmin = Math.max(0, 100 - span);
  const cmax = 100 + span;
  const neutral = (100 - cmin) / (cmax - cmin);
  const rowHeight = 30;
  const panelPixels = rowHeight * items.length;
  const margin = { t: LABEL_GAP + HEADING_HEIGHT + 16, r: 16, b: 40, l: 16 };
  const gaps = GRID_PANEL_GAP_PX * (filters.cities.length - 1);
  const plotHeight = panelPixels * filters.cities.length + gaps;
  const height = margin.t + margin.b + plotHeight;
  const gap = GRID_PANEL_GAP_PX / plotHeight;
  const panelHeight = (1 - gap * (filters.cities.length - 1)) / filters.cities.length;
  const layout = chartLayout(theme, {
    height,
    margin,
    coloraxis: {
      // Two-sided: below an average day, the surface at 100, above an average day.
      colorscale: [[0, theme.weekdayScale.low], [neutral, theme.surface], [1, theme.weekdayScale.high]],
      cmin,
      cmax,
      // The bar stands LABEL_GAP right of the plot, like every label outside it.
      colorbar: { title: { text: '% of<br>average day' }, thickness: 12, len: 0.9, outlinewidth: 0, x: 1, xanchor: 'left', xpad: LABEL_GAP },
    },
    xaxis: { type: 'category', anchor: `y${filters.cities.length}`, gridcolor: 'rgba(0,0,0,0)' },
    yaxis: {},
    annotations: [],
  });
  filters.cities.forEach((code, c) => {
    const top = 1 - c * (panelHeight + gap);
    layout[c === 0 ? 'yaxis' : `yaxis${c + 1}`] = {
      type: 'category', autorange: 'reversed', automargin: true, domain: [Math.max(0, top - panelHeight), top], gridcolor: 'rgba(0,0,0,0)',
    };
    layout.annotations.push(headingAbove(data.cities[code].name, top, theme.text));
  });
  return { traces, layout, cards };
}

function renderWeekdays(data, theme) {
  const items = selectionItems(data);
  const gridAllowed = items.length <= MAX_GRID_ITEMS;
  const grid = gridAllowed && weekdayView === 'grid';
  // The switch shows what is drawn; the user's Grid choice returns once the selection fits again.
  weekdayShowPills.select(grid ? 'grid' : 'bars');
  elements.compareWeekdayShow.querySelector('[data-value="grid"]').disabled = !gridAllowed;
  const unreliableGroups = unreliableGroupsPicked(data);
  const unreliable = unreliableGroups.length > 0;
  const format = filters.measure === 'rate' ? ',.2f' : ',.1f';

  const { traces, layout, cards } = grid ? weekdayGrid(data, theme, items) : weekdayBars(data, theme, unreliable, format);
  drawChart(elements.compareWeekdays, traces, layout, {}, cardsFor(cards));

  const notes = [crimesShown(data)];
  if (grid) {
    notes.push('Each cell is that crime\'s average on the weekday as a percentage of its average day, so 120 is a fifth busier than usual.');
    if (unreliable && filters.cities.includes('LA')) notes.push(`LA's ${joinNames(unreliableGroups)} rows undercount.`);
  } else {
    notes.push('Each bar averages every such weekday in the date range, so ranges with more Mondays than Sundays still compare fairly.');
    if (!gridAllowed) notes.push(`The grid needs ${MAX_GRID_ITEMS} or fewer crimes, counting a whole group as one, so bars are shown.`);
    if (unreliable && filters.cities.includes('LA')) {
      notes.push(`LA's bars are dimmed because its ${joinNames(unreliableGroups)} numbers undercount.`);
    }
  }
  if (filters.measure === 'rate') notes.push(RATE_NOTE);
  elements.compareWeekdaysNote.textContent = notes.join(' ');
}

function renderHours(data, theme) {
  const shown = filters.cities.filter((code) => data.timedCities.has(code));
  const missing = filters.cities.filter((code) => !data.timedCities.has(code));
  const unreliableGroups = unreliableGroupsPicked(data);
  const unreliable = unreliableGroups.length > 0;
  const format = filters.measure === 'rate' ? ',.3f' : ',.1f';

  const traces = shown.map((code) => {
    const perHour = Array(24).fill(0);
    for (const row of data.hourlyCounts) {
      if (row.city === code && groupMatches(data, row.group)) perHour[row.hour] += row.count;
    }
    const { first_date: first, last_date: last } = data.cities[code];
    const days = datesBetween(first, last).length;
    const population = populationFor(data, code, Number(last.slice(0, 4)));
    const name = data.cities[code].name;
    const color = unreliable && code === 'LA' ? dimmed(theme.cities[code]) : theme.cities[code];
    return {
      type: 'scatter',
      mode: 'lines+markers',
      name,
      x: HOURS,
      y: perHour.map((count) => (filters.measure === 'rate' ? (count / days) * (PER_RESIDENTS / population) : count / days)),
      line: { color, width: 2 },
      marker: { color, size: 8, line: { color: theme.surface, width: 2 } },
    };
  });
  const cards = traces.map((trace) => trace.y.map((perDay, hour) => ({
    color: trace.line.color,
    title: trace.name,
    subtitle: HOUR_LABELS[hour],
    value: formatSpec(perDay, format),
    unit: `${measureUnit()} a day`,
  })));
  const layout = chartLayout(theme, {
    height: 420,
    xaxis: { tickvals: HOUR_TICKS, ticktext: HOUR_TICKS.map((hour) => HOUR_LABELS[hour]), range: [-0.5, 23.5], title: { text: 'Hour the offense occurred' } },
    yaxis: { title: { text: `${measureName()} per day, average` }, rangemode: 'tozero', tickformat: ',' },
  });
  if (!shown.length) {
    layout.annotations = [{
      text: 'None of the selected cities records the time of day.',
      xref: 'paper', yref: 'paper', x: 0.5, y: 0.5, showarrow: false, font: { color: theme.text, size: 14 },
    }];
  }
  drawChart(elements.compareHours, traces, layout, {}, cardsFor(cards));

  // An empty chart shows no crimes, so its note names them as selected instead.
  const notes = [shown.length ? crimesShown(data) : `Crimes selected: ${describeCrimes(data)}.`];
  if (missing.length) {
    const names = missing.map((code) => data.cities[code].name).join(' and ');
    notes.push(`${names} ${missing.length > 1 ? 'are' : 'is'} not shown: ${missing.length > 1 ? 'their' : 'its'} data has no time of day.`);
  }
  if (!shown.length) {
    const timed = Object.keys(data.cities).filter((code) => data.timedCities.has(code)).map((code) => data.cities[code].name);
    notes.push(timed.length
      ? `The chart is empty. Turn on ${timed.join(' or ')} to see these crimes by the hour.`
      : 'The chart is empty because hourly data is unavailable for every city.');
    elements.compareHoursNote.textContent = notes.join(' ');
    return;
  }
  notes.push(`Covers every date from ${formatDate(data.metadata.shared_window_start)}, not the selected date range,`
    + ' because the hourly counts are not split by date.');
  // Groups with only some categories picked are counted in full, because the hourly file has no categories.
  const categoryItems = selectionItems(data).filter((item) => item.kind === 'category');
  const partlyPicked = [...new Set(categoryItems.map((item) => item.group))];
  if (partlyPicked.length) {
    notes.push(`Hourly counts are kept by crime group, so this shows all ${joinNames(partlyPicked)} offenses, not only the picked categories.`);
  }
  if (shown.includes('LA')) notes.push('LA\'s peaks at midnight and noon likely include reports with an unknown time.');
  if (unreliable && shown.includes('LA')) {
    notes.push(`LA's line is dimmed because its ${joinNames(unreliableGroups)} numbers undercount.`);
  }
  if (filters.measure === 'rate') notes.push('Rates use each city\'s newest Census population estimate.');
  elements.compareHoursNote.textContent = notes.join(' ');
}

/** The parts that draw Offenses by category and Crime mix, each failing on its own. */
function viewParts(data, theme) {
  return [
    {
      name: 'The offenses by category chart',
      at: view.bars ? elements.compareCategories : elements.compareCategoriesPies,
      draw: () => renderCategories(data, theme),
    },
    { name: 'The crime mix chart', at: view.bars ? elements.compareMix : elements.compareMixPies, draw: () => renderMix(data, theme) },
  ];
}

/**
 * Wires the view controls above the charts, which redraw Offenses by category and Crime mix, and the
 * Day of week Show switch, which redraws only that panel.
 */
export function setUpCompare(data) {
  const redraw = () => {
    applyView();
    drawParts(viewParts(data, themeColors()));
  };
  // Either view can be switched off, but not both: a click on the only one shown does nothing.
  viewPills = createPills(elements.compareView, VIEW_OPTIONS, { pressed: ['bars'] }, (name) => {
    if (view[name] && !(view.bars && view.pies)) return;
    view[name] = !view[name];
    redraw();
  }, { multiple: true });
  createPills(elements.comparePieLayout, PIE_LAYOUTS, view.pieLayout, (layout) => {
    view.pieLayout = layout;
    redraw();
  });
  createPills(elements.compareBarDirection, DIRECTIONS, view.direction, (direction) => {
    view.direction = direction;
    redraw();
  });
  createPills(elements.compareBarSort, SORTS, view.sort, (sort) => {
    view.sort = sort;
    redraw();
  });
  applyView();

  weekdayShowPills = createPills(elements.compareWeekdayShow, [
    { value: 'bars', label: 'Bars' },
    { value: 'grid', label: 'Grid' },
  ], weekdayView, (shown) => {
    weekdayView = shown;
    renderWeekdays(data, themeColors());
  });
}

/** Draws the four Compare panels from the shared filters. */
export function renderCompare(data) {
  const theme = themeColors();
  applyView();
  drawParts([
    ...viewParts(data, theme),
    { name: 'The day of week chart', at: elements.compareWeekdays, draw: () => renderWeekdays(data, theme) },
    { name: 'The hour of day chart', at: elements.compareHours, draw: () => renderHours(data, theme) },
  ]);
}
