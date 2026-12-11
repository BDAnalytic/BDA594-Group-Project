import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

import { clickPill, loadPage, pillsIn } from './helpers/page.js';
import { FRONTEND } from './helpers/paths.js';

// The real category list: All is 5 items, Violent alone is 1, and 7 is reachable by clicks.
const CATEGORIES = JSON.parse(readFileSync(join(FRONTEND, 'data', 'crime_categories.json'), 'utf8'));
const GROUPS = ['Violent', 'Property', 'Vehicle', 'Society', 'Other'];
// Light-theme line colors: each group's color, darkened just enough to reach 3:1 on white where it falls short.
const GROUP_LINE_COLORS = { Violent: '#c78700', Property: '#da749a', Vehicle: '#008300', Society: '#6250d6', Other: '#e34948' };
const CITY_COLORS = { LA: '#2a78d6', SD: '#eb6834' };
const CITIES = {
  LA: { city: 'LA', name: 'Los Angeles', first_date: '2025-01-06', last_date: '2025-01-19' },
  SD: { city: 'SD', name: 'San Diego', first_date: '2025-01-06', last_date: '2025-01-19' },
};
const DAYS = 14;
// Each category's daily count is its display order in LA and twice that in SD.
const CITY_FACTOR = { LA: 1, SD: 2 };
const SUM_WIDTH = 3.5;

function makeData() {
  const dailyCounts = [];
  for (const code of Object.keys(CITIES)) {
    for (let day = 6; day <= 19; day += 1) {
      for (const { category, order } of CATEGORIES) {
        dailyCounts.push({ city: code, date: `2025-01-${String(day).padStart(2, '0')}`, category, count: order * CITY_FACTOR[code] });
      }
    }
  }
  return {
    cities: CITIES,
    categories: CATEGORIES,
    groupOf: Object.fromEntries(CATEGORIES.map((entry) => [entry.category, entry.group])),
    dailyCounts,
    metadata: { cities: Object.values(CITIES) },
    populations: { LA: { 2025: 100000 }, SD: { 2025: 100000 } },
  };
}

/** The daily total of a crime group or category in a city. */
function dailyTotal(code, name) {
  const orders = CATEGORIES.filter((entry) => entry.group === name || entry.category === name).map((entry) => entry.order);
  return orders.reduce((total, order) => total + order, 0) * CITY_FACTOR[code];
}

const { window, document } = loadPage();
// The page opens dark; these tests check the light theme's colors.
document.documentElement.dataset.theme = 'light';
window.matchMedia = () => ({ matches: false });
let drawn = null;
globalThis.Plotly = { react(element, traces, layout) { drawn = { traces, layout, element }; } };

/** The hover card's row for the line `trace` draws, at its point i, read back as 'City · Item: value'. */
function hoverRow(trace, i) {
  const card = drawn.element.hoverCardDescribe([{ curveNumber: drawn.traces.indexOf(trace), pointIndex: i }]);
  for (const section of card?.sections ?? []) {
    for (const row of section.rows) {
      const full = row.label.includes(' · ') ? row.label : `${section.heading ?? card.subtitle} · ${row.label}`;
      if (full === trace.name) return `${full}: ${row.value}`;
    }
  }
  return null;
}
const data = makeData();
const { setUpFilterBar } = await import(pathToFileURL(join(FRONTEND, 'dashboard/filters.js')).href);
const { SHARED_Y_TITLE, renderTrends, setUpTrends, yearLines } = await import(pathToFileURL(join(FRONTEND, 'dashboard/trends.js')).href);
setUpTrends(data);
setUpFilterBar(data, () => renderTrends(data));

const sum = (values) => values.reduce((total, value) => total + value, 0);
const note = () => document.getElementById('trendNote').textContent;
const toggle = (id) => document.getElementById(id);
/** The chart's annotations other than the shared y title: panel headings and end labels. */
const labels = (layout) => layout.annotations.filter((label) => label.name !== SHARED_Y_TITLE).map((label) => label.text);
/** The y title on one line: the stacked panels' shared one, or else the lone plot's axis title. */
const yTitle = (layout) => (layout.annotations.find((label) => label.name === SHARED_Y_TITLE)?.text ?? layout.yaxis.title.text).replaceAll('<br>', ' ');

/** Clicks the Counts button until it shows `label`. */
function setCounts(label) {
  for (let i = 0; i < 3 && toggle('trendCounts').textContent !== label; i += 1) toggle('trendCounts').click();
  assert.equal(toggle('trendCounts').textContent, label);
}

/** Every control back to its start: All crimes, Per city, Day, no rolling average, counts dimmed, no index. */
function setUp() {
  clickPill(document, 'groupPills', 'All');
  clickPill(document, 'trendPlotType', 'Per city');
  clickPill(document, 'trendGranularity', 'Day');
  clickPill(document, 'trendRolling', 'None');
  setCounts('Counts: Dimmed');
  toggle('trendIndexed').setAttribute('aria-pressed', 'false');
  renderTrends(data);
}

/** Seven items: three whole groups plus two categories each from Violent and Property. */
function pickSevenItems() {
  clickPill(document, 'categoryPills', 'Homicide');
  for (const category of ['Robbery', 'Burglary', 'Theft']) clickPill(document, 'categoryPills', category);
  for (const group of ['Vehicle', 'Society', 'Other']) clickPill(document, 'groupPills', group);
}

describe('Plot type with five items', () => {
  it('Per city: one panel per city, one line per item in its crime color, each panel with its own y scale', () => {
    setUp();
    const { traces, layout } = drawn;
    assert.deepEqual(traces.map((trace) => trace.name), Object.values(CITIES).flatMap((city) => GROUPS.map((group) => `${city.name} · ${group}`)));
    for (const [i, code] of Object.keys(CITIES).entries()) {
      const cityTraces = traces.slice(5 * i, 5 * i + 5);
      assert.ok(cityTraces.every((trace) => trace.yaxis === (i === 0 ? 'y' : 'y2')));
      assert.deepEqual(cityTraces.map((trace) => trace.line.color), GROUPS.map((group) => GROUP_LINE_COLORS[group]));
      assert.ok(cityTraces.every((trace) => trace.line.dash === 'solid' && trace.line.width < SUM_WIDTH));
      assert.deepEqual(cityTraces.map((trace) => sum(trace.y)), GROUPS.map((group) => dailyTotal(code, group) * DAYS));
    }
    assert.deepEqual(labels(layout), ['<b>Los Angeles</b>', '<b>San Diego</b>']);
    assert.ok(layout.yaxis.domain[0] > layout.yaxis2.domain[1]);
    assert.equal(layout.yaxis2.matches, undefined);
    // One y title for the whole stack, centered down its left side, rather than one per panel.
    assert.equal(layout.yaxis.title, undefined);
    assert.equal(layout.yaxis2.title, undefined);
    const shared = layout.annotations.filter((label) => label.name === SHARED_Y_TITLE);
    assert.equal(shared.length, 1);
    assert.deepEqual([shared[0].text, shared[0].textangle, shared[0].y, shared[0].xshift], ['Offenses per day', -90, 0.5, -layout.margin.l]);
    assert.equal(layout.showlegend, false);
    assert.equal(layout.height, 120 + 190 * 2);
    assert.match(note(), /^Crimes shown: All crime groups\. Hover the chart to see which city and crime each line is\./);
  });

  it('Per crime: one panel per item, one line per city in its city color', () => {
    setUp();
    clickPill(document, 'trendPlotType', 'Per crime');
    const { traces, layout } = drawn;
    assert.equal(traces.length, 10);
    for (const [i, code] of Object.keys(CITIES).entries()) {
      const cityTraces = traces.slice(5 * i, 5 * i + 5);
      assert.deepEqual(cityTraces.map((trace) => trace.yaxis), ['y', 'y2', 'y3', 'y4', 'y5']);
      assert.ok(cityTraces.every((trace) => trace.line.color === CITY_COLORS[code] && trace.line.dash === 'solid'));
    }
    assert.deepEqual(labels(layout), GROUPS.map((group) => `<b>${group}</b>`));
    assert.equal(yTitle(layout), 'Offenses per day');
    assert.equal(layout.height, 120 + 190 * 5);
  });

  it('Combined: one plot with the city as color and the item as dash, named for hover', () => {
    setUp();
    clickPill(document, 'trendPlotType', 'Combined');
    const { traces, layout } = drawn;
    assert.equal(traces.length, 10);
    assert.ok(traces.every((trace) => trace.yaxis === 'y'));
    for (const [i, code] of Object.keys(CITIES).entries()) {
      const cityTraces = traces.slice(5 * i, 5 * i + 5);
      assert.ok(cityTraces.every((trace) => trace.line.color === CITY_COLORS[code]));
      assert.deepEqual(cityTraces.map((trace) => trace.line.dash), ['solid', 'dot', 'dash', 'longdash', 'dashdot']);
    }
    assert.equal(hoverRow(traces[1], 0), `Los Angeles · Property: ${traces[1].y[0].toLocaleString('en-US')}`);
    assert.equal(layout.hovermode, 'x unified');
    assert.equal(layout.xaxis.showspikes, true);
    assert.deepEqual(layout.annotations, []);
    assert.equal(layout.showlegend, false);
    assert.equal(layout.yaxis2, undefined);
    assert.equal(layout.height, 480);
    // A lone plot keeps its title on its own axis.
    assert.equal(layout.yaxis.title.text, 'Offenses per day');
  });
});

describe('Year and season grid', () => {
  it('draws a line through every panel at each January 1 after the first plotted date', () => {
    const traces = [
      { x: ['2021-11-30', '2022-01-01', '2023-06-01'], y: [1, 2, 3] },
      // A date with no value doesn't stretch the lines: 2024 gets none.
      { x: ['2022-03-01', '2024-02-01'], y: [4, null] },
    ];
    const shapes = yearLines(traces, 2, '#123456');
    assert.deepEqual(shapes.map((shape) => [shape.x0, shape.x1, shape.yref]), [
      ['2022-01-01', '2022-01-01', 'y domain'], ['2022-01-01', '2022-01-01', 'y2 domain'],
      ['2023-01-01', '2023-01-01', 'y domain'], ['2023-01-01', '2023-01-01', 'y2 domain'],
    ]);
    assert.ok(shapes.every((shape) => shape.y0 === 0 && shape.y1 === 1 && shape.layer === 'above' && shape.line.color === '#123456'));
    // No line at the very first date, even on a January 1, nor for a single year or no data.
    assert.deepEqual(yearLines([{ x: ['2022-01-01', '2022-12-31'], y: [1, 1] }], 1, '#000'), []);
    assert.deepEqual(yearLines([{ x: [], y: [] }], 1, '#000'), []);
  });

  it('marks the quarters with faint minor grid lines, anchored on January', () => {
    setUp();
    assert.deepEqual(drawn.layout.xaxis.minor, {
      dtick: 'M3', tick0: '2020-01-01', showgrid: true, gridcolor: drawn.layout.xaxis.gridcolor, griddash: 'dot', ticklen: 0,
    });
    // The test data stays inside January 2025, so no year line is drawn.
    assert.deepEqual(drawn.layout.shapes, []);
  });
});

describe('One item: Burglary alone', () => {
  // Burglary is the first of Property's four categories, so its line takes Property's line color.
  const BURGLARY_SHADE = GROUP_LINE_COLORS.Property;
  const burglaryTotal = (code) => dailyTotal(code, 'Burglary') * DAYS;
  const hover = (label, trace) => `${label}: ${trace.y[0].toLocaleString('en-US')}`;

  function pickBurglary(plotType) {
    setUp();
    clickPill(document, 'trendPlotType', plotType);
    clickPill(document, 'categoryPills', 'Burglary');
  }

  it('Per city: a panel per city with the Burglary line in its shade, named by city and crime', () => {
    pickBurglary('Per city');
    const { traces, layout } = drawn;
    assert.deepEqual(traces.map((trace) => [trace.name, trace.yaxis, trace.line.color]), [
      ['Los Angeles · Burglary', 'y', BURGLARY_SHADE], ['San Diego · Burglary', 'y2', BURGLARY_SHADE],
    ]);
    assert.deepEqual(traces.map((trace) => hoverRow(trace, 0)), [hover('Los Angeles · Burglary', traces[0]), hover('San Diego · Burglary', traces[1])]);
    assert.deepEqual(traces.map((trace) => sum(trace.y)), [burglaryTotal('LA'), burglaryTotal('SD')]);
    assert.deepEqual(labels(layout), ['<b>Los Angeles</b>', '<b>San Diego</b>']);
  });

  it('Per crime: one Burglary panel keeps its heading, with a city-colored line per city and city end labels', () => {
    pickBurglary('Per crime');
    const { traces, layout } = drawn;
    assert.deepEqual(traces.map((trace) => [trace.name, trace.yaxis, trace.line.color]), [
      ['Los Angeles · Burglary', 'y', CITY_COLORS.LA], ['San Diego · Burglary', 'y', CITY_COLORS.SD],
    ]);
    assert.equal(layout.yaxis2, undefined);
    // The heading, then the end labels from the highest line down: San Diego has twice LA's counts.
    assert.deepEqual(layout.annotations.map((label) => label.text), ['<b>Burglary</b>', 'San Diego', 'Los Angeles']);
  });

  it('Combined: one plot named by city and crime, with city end labels and no heading', () => {
    pickBurglary('Combined');
    const { traces, layout } = drawn;
    assert.deepEqual(traces.map((trace) => [trace.name, trace.yaxis, trace.line.color, trace.line.dash]), [
      ['Los Angeles · Burglary', 'y', CITY_COLORS.LA, 'solid'], ['San Diego · Burglary', 'y', CITY_COLORS.SD, 'solid'],
    ]);
    assert.deepEqual(layout.annotations.map((label) => label.text), ['San Diego', 'Los Angeles']);
    assert.doesNotMatch(note(), /Hover the chart/);
  });

  it('Combined with an average: one end label per city, at the end of its average line', () => {
    pickBurglary('Combined');
    clickPill(document, 'trendRolling', '7-day');
    const { traces, layout } = drawn;
    assert.equal(traces.length, 4);
    assert.deepEqual(layout.annotations.map((label) => [label.text, label.y]), [
      ['San Diego', dailyTotal('SD', 'Burglary')], ['Los Angeles', dailyTotal('LA', 'Burglary')],
    ]);
    // Only each city's hover row carries a legend entry.
    assert.deepEqual(traces.filter((trace) => trace.showlegend !== false).map((trace) => trace.name), [
      'Los Angeles · Burglary', 'San Diego · Burglary',
    ]);
  });
});

describe('Seven items', () => {
  const pickedTotal = (code) => sum(['Vehicle', 'Society', 'Other', 'Homicide', 'Robbery', 'Burglary', 'Theft'].map((name) => dailyTotal(code, name)));
  const plotTypeState = () => pillsIn(document, 'trendPlotType')
    .map((pill) => [pill.textContent, pill.getAttribute('aria-pressed'), pill.disabled]);
  // The y axes and panel headings each Plot type draws with All picked: 5 items, 2 cities.
  const RESTORED = {
    'Per city': { axes: ['y', 'y2'], headings: ['<b>Los Angeles</b>', '<b>San Diego</b>'] },
    'Per crime': { axes: ['y', 'y2', 'y3', 'y4', 'y5'], headings: GROUPS.map((group) => `<b>${group}</b>`) },
    Combined: { axes: ['y'], headings: [] },
  };

  for (const plotType of Object.keys(RESTORED)) {
    it(`from ${plotType}: one summed line per city, controls disabled, then ${plotType} returns`, () => {
      setUp();
      clickPill(document, 'trendPlotType', plotType);
      pickSevenItems();
      const { traces, layout } = drawn;
      assert.deepEqual(traces.map((trace) => [trace.name, trace.yaxis, trace.line.width]), [
        ['Los Angeles · Total', 'y', SUM_WIDTH], ['San Diego · Total', 'y', SUM_WIDTH],
      ]);
      assert.deepEqual(traces.map((trace) => trace.line.color), [CITY_COLORS.LA, CITY_COLORS.SD]);
      assert.deepEqual(traces.map((trace) => sum(trace.y)), [pickedTotal('LA') * DAYS, pickedTotal('SD') * DAYS]);
      assert.equal(layout.yaxis2, undefined);
      assert.deepEqual(layout.annotations.map((label) => label.text), ['San Diego', 'Los Angeles']);
      // Years overlaid works with any number of crimes, so it stays open.
      assert.deepEqual(plotTypeState(), [...['Per city', 'Per crime', 'Combined']
        .map((label) => [label, String(label === plotType), true]), ['Years overlaid', 'false', false]]);
      assert.match(note(), /Showing one summed line per city: pick 6 or fewer crimes to see each separately\. A whole crime group counts as one\./);

      clickPill(document, 'groupPills', 'All');
      const restored = drawn;
      assert.deepEqual(plotTypeState(), ['Per city', 'Per crime', 'Combined', 'Years overlaid']
        .map((label) => [label, String(label === plotType), false]));
      assert.equal(restored.traces.length, 10);
      assert.ok(restored.traces.every((trace) => trace.line.width === 2));
      assert.deepEqual([...new Set(restored.traces.map((trace) => trace.yaxis))], RESTORED[plotType].axes);
      assert.deepEqual(labels(restored.layout), RESTORED[plotType].headings);
    });
  }

  it('gives the summed lines the same counts and average treatment, scaled to their width', () => {
    setUp();
    pickSevenItems();
    clickPill(document, 'trendRolling', 'Both');
    assert.deepEqual(drawn.traces.map((trace) => [trace.name, trace.line.width, trace.opacity]), [
      ['Los Angeles · Total', SUM_WIDTH / 2, 0.35], ['San Diego · Total', SUM_WIDTH / 2, 0.35],
      ['Los Angeles · Total · 28-day average', SUM_WIDTH * 1.5, undefined], ['Los Angeles · Total · 7-day average', SUM_WIDTH, undefined],
      ['San Diego · Total · 28-day average', SUM_WIDTH * 1.5, undefined], ['San Diego · Total · 7-day average', SUM_WIDTH, undefined],
    ]);
    clickPill(document, 'trendRolling', 'None');
  });
});

describe('Period, rolling average and index', () => {
  it('apply to every line, indexing each to its own first value', () => {
    setUp();
    clickPill(document, 'trendGranularity', 'Week');
    assert.ok(drawn.traces.every((trace) => trace.y.length === 2));
    assert.deepEqual(drawn.traces[0].y, [dailyTotal('LA', 'Violent') * 7, dailyTotal('LA', 'Violent') * 7]);
    clickPill(document, 'trendGranularity', 'Day');
    clickPill(document, 'trendRolling', '7-day');
    const averages = () => drawn.traces.filter((trace) => trace.name.endsWith('7-day average'));
    assert.equal(averages().length, 10);
    assert.ok(averages().every((trace) => trace.y.slice(0, 6).every((value) => value === null) && trace.y.length === DAYS));
    toggle('trendIndexed').click();
    assert.ok(drawn.traces.every((trace) => trace.y[6] === 100));
    assert.match(note(), /Each line is scaled so its first 7-day average shown is 100, to compare change rather than size, and its daily counts share that scale\./);
    toggle('trendIndexed').click();
    clickPill(document, 'trendRolling', 'None');
    toggle('trendIndexed').click();
    assert.match(note(), /Each line is scaled so its first day shown is 100/);
  });

  it('explains a chart left empty by indexing lines that start at zero, not as a range with no days', () => {
    setUp();
    // Homicide has no offenses on the first day in either city, then some on every later day.
    const firstDay = (row) => row.date === '2025-01-06' && row.category === 'Homicide';
    const removed = data.dailyCounts.filter(firstDay);
    data.dailyCounts = data.dailyCounts.filter((row) => !firstDay(row));
    clickPill(document, 'trendPlotType', 'Combined');
    clickPill(document, 'categoryPills', 'Homicide');
    assert.equal(drawn.traces[0].y[0], 0);
    assert.ok(drawn.traces[0].y.slice(1).every((value) => value > 0));

    toggle('trendIndexed').click();
    assert.ok(drawn.traces.every((trace) => trace.y.length === DAYS && trace.y.every((value) => value === null)));
    assert.deepEqual(drawn.layout.annotations.map((label) => label.text), [
      'Can\'t index to 100: every line has no offenses in its first day. Turn off indexing or move the start date.',
    ]);
    assert.match(note(), /Los Angeles · Homicide can't be indexed: it has no offenses in its first day\./);
    assert.match(note(), /San Diego · Homicide can't be indexed/);

    toggle('trendIndexed').click();
    data.dailyCounts.push(...removed);
  });

  it('keeps an empty rolling window at exactly 0 in rate mode, so indexing flags it instead of blowing up', () => {
    setUp();
    // LA Homicides: 1 on January 6, 2 on January 7, none January 8-14, then 1 a day. Rates per 100,000
    // of this population are long fractions, and adding then removing them leaves a residue of ~3e-17.
    const { populations } = data;
    data.populations = { ...populations, LA: { 2025: 1386932 } };
    const isLaHomicide = (row) => row.city === 'LA' && row.category === 'Homicide';
    const original = data.dailyCounts;
    data.dailyCounts = original.flatMap((row) => {
      if (!isLaHomicide(row)) return [row];
      if (row.date === '2025-01-07') return [{ ...row, count: 2 }];
      return row.date >= '2025-01-08' && row.date <= '2025-01-14' ? [] : [row];
    });
    clickPill(document, 'measurePills', 'Per 100,000 residents');
    clickPill(document, 'groupPills', 'Property');
    clickPill(document, 'categoryPills', 'Homicide');
    for (const [id, value] of [['startDate', '2025-01-14'], ['endDate', '2025-01-19']]) {
      const input = document.getElementById(id);
      input.value = value;
      input.dispatchEvent(new window.Event('change', { bubbles: true }));
    }
    clickPill(document, 'trendRolling', '7-day');
    const trace = (name) => drawn.traces.find((entry) => entry.name === name);
    const laHomicide = trace('Los Angeles · Homicide · 7-day average');
    // The window ending January 14 is January 8-14: no Homicides, so exactly 0.
    assert.equal(laHomicide.y[0], 0);
    assert.ok(laHomicide.y[1] > 0);

    toggle('trendIndexed').click();
    const laProperty = trace('Los Angeles · Property · 7-day average');
    // Property's indexed line is valid; Homicide can't be indexed rather than reaching ~1e16.
    assert.ok(Math.abs(laProperty.y[0] - 100) < 1e-9);
    assert.ok(laProperty.y.every((value) => Math.abs(value - 100) < 1e-6));
    // The counts share the average's base, so they go blank with it.
    for (const name of ['Los Angeles · Homicide · 7-day average', 'Los Angeles · Homicide']) {
      assert.ok(trace(name).y.every((value) => value === null), name);
    }
    assert.match(note(), /Los Angeles · Homicide can't be indexed: its first 7-day average is 0\./);

    toggle('trendIndexed').click();
    clickPill(document, 'trendRolling', 'None');
    data.populations = populations;
    data.dailyCounts = original;
    clickPill(document, 'measurePills', 'Offense count');
    clickPill(document, 'rangePills', 'All data');
  });

  it('names both causes when one city has no days in range and the other starts at zero', () => {
    setUp();
    // LA's data ends on January 12; San Diego has no Homicides on January 15, the only day in range.
    const lastDate = CITIES.LA.last_date;
    CITIES.LA.last_date = '2025-01-12';
    const sdZero = (row) => row.city === 'SD' && row.date === '2025-01-15' && row.category === 'Homicide';
    const removed = data.dailyCounts.filter(sdZero);
    data.dailyCounts = data.dailyCounts.filter((row) => !sdZero(row));
    for (const [id, value] of [['startDate', '2025-01-15'], ['endDate', '2025-01-15']]) {
      const input = document.getElementById(id);
      input.value = value;
      input.dispatchEvent(new window.Event('change', { bubbles: true }));
    }
    clickPill(document, 'trendPlotType', 'Combined');
    clickPill(document, 'categoryPills', 'Homicide');
    toggle('trendIndexed').click();
    assert.deepEqual(drawn.traces.map((trace) => [trace.name, trace.y]), [
      ['Los Angeles · Homicide', []], ['San Diego · Homicide', [null]],
    ]);
    assert.deepEqual(drawn.layout.annotations.map((label) => label.text), [
      'Nothing to draw. Los Angeles has no days in this date range,<br>'
        + 'and the other lines have no offenses in their first day, so they can\'t be indexed to 100.',
    ]);

    toggle('trendIndexed').click();
    CITIES.LA.last_date = lastDate;
    data.dailyCounts.push(...removed);
    clickPill(document, 'rangePills', 'All data');
  });

  /** Types both ends of the date range into the filter bar. */
  function typeRange(start, end) {
    for (const [id, value] of [['startDate', start], ['endDate', end]]) {
      const input = document.getElementById(id);
      input.value = value;
      input.dispatchEvent(new window.Event('change', { bubbles: true }));
    }
  }

  for (const plotType of ['Per city', 'Per crime', 'Combined']) {
    it(`${plotType}: marks a one-week mixed selection, where each line has a single point`, () => {
      setUp();
      clickPill(document, 'trendPlotType', plotType);
      clickPill(document, 'groupPills', 'Violent');
      clickPill(document, 'categoryPills', 'Burglary');
      clickPill(document, 'trendGranularity', 'Week');
      // January 6, 2025 is a Monday, so the range is exactly one complete week.
      typeRange('2025-01-06', '2025-01-12');
      const { traces } = drawn;
      assert.equal(traces.length, 4);
      for (const trace of traces) {
        assert.deepEqual(trace.x, ['2025-01-06'], trace.name);
        assert.ok(trace.y[0] > 0, trace.name);
        assert.equal(trace.mode, 'lines+markers', trace.name);
        assert.equal(trace.marker.color, trace.line.color, trace.name);
      }
      assertSinglePeriodAxis(['2025-01-02', '2025-01-10'], '2025-01-06', 'Week of Jan 6, 2025');
      clickPill(document, 'rangePills', 'All data');
      // Two weeks again: plain lines, and the axis back to Plotly's own dates.
      assert.ok(drawn.traces.every((trace) => trace.y.length === 2 && trace.mode === 'lines'));
      assert.equal(drawn.layout.xaxis.tickvals, undefined);
    });
  }

  /** The date axis and range slider span `range`, with one tick at `date` named `label`. */
  function assertSinglePeriodAxis(range, date, label) {
    const { xaxis } = drawn.layout;
    assert.deepEqual(xaxis.range, range);
    assert.deepEqual(xaxis.rangeslider.range, range);
    assert.deepEqual(xaxis.tickvals, [date]);
    assert.deepEqual(xaxis.ticktext, [label]);
  }

  it('gives a one-week summed line a visible, larger marker', () => {
    setUp();
    pickSevenItems();
    clickPill(document, 'trendGranularity', 'Week');
    typeRange('2025-01-06', '2025-01-12');
    const { traces } = drawn;
    assert.deepEqual(traces.map((trace) => trace.name), ['Los Angeles · Total', 'San Diego · Total']);
    for (const trace of traces) {
      assert.equal(trace.mode, 'lines+markers');
      assert.equal(trace.marker.size, 14);
      assert.equal(trace.marker.color, trace.line.color);
    }
    assertSinglePeriodAxis(['2025-01-02', '2025-01-10'], '2025-01-06', 'Week of Jan 6, 2025');
    clickPill(document, 'rangePills', 'All data');
  });

  it('marks a one-day selection with a calendar-day axis, and keeps longer daily lines plain', () => {
    setUp();
    clickPill(document, 'groupPills', 'Violent');
    clickPill(document, 'categoryPills', 'Burglary');
    typeRange('2025-01-08', '2025-01-08');
    assert.ok(drawn.traces.every((trace) => trace.y.length === 1 && trace.mode === 'lines+markers'));
    assertSinglePeriodAxis(['2025-01-07', '2025-01-09'], '2025-01-08', 'Jan 8, 2025');
    clickPill(document, 'rangePills', 'All data');
    assert.ok(drawn.traces.every((trace) => trace.y.length === DAYS && trace.mode === 'lines'));
    assert.equal(drawn.layout.xaxis.tickvals, undefined);
  });

  it('gives a lone item\'s end-labelled Combined plot a calendar span instead of two equal endpoints', () => {
    setUp();
    clickPill(document, 'trendPlotType', 'Combined');
    clickPill(document, 'categoryPills', 'Burglary');
    clickPill(document, 'trendGranularity', 'Week');
    typeRange('2025-01-06', '2025-01-12');
    assert.deepEqual(drawn.layout.annotations.map((label) => label.text), ['San Diego', 'Los Angeles']);
    assertSinglePeriodAxis(['2025-01-02', '2025-01-10'], '2025-01-06', 'Week of Jan 6, 2025');
    clickPill(document, 'rangePills', 'All data');
  });

  it('still says a range has no periods when there are none to index', () => {
    setUp();
    clickPill(document, 'trendGranularity', 'Month');
    toggle('trendIndexed').click();
    assert.ok(drawn.traces.every((trace) => trace.y.length === 0));
    assert.deepEqual(drawn.layout.annotations.map((label) => label.text), [
      'No complete months in this date range. Widen the range or pick a shorter period.',
    ]);
    toggle('trendIndexed').click();
  });
});

describe('Rolling average drawn over the counts', () => {
  const LABELS = Object.values(CITIES).flatMap((city) => GROUPS.map((group) => `${city.name} · ${group}`));
  const counts = () => toggle('trendCounts');
  const style = (trace) => [trace.name, trace.line.width, trace.opacity];

  it('shows the Counts button only with an average on the Day period, and remembers its state', () => {
    setUp();
    assert.equal(counts().hidden, true);
    clickPill(document, 'trendRolling', '7-day');
    assert.equal(counts().hidden, false);
    assert.deepEqual([counts().textContent, counts().getAttribute('aria-pressed')], ['Counts: Dimmed', 'false']);
    counts().click();
    assert.deepEqual([counts().textContent, counts().getAttribute('aria-pressed')], ['Counts: Hidden', 'true']);
    counts().click();
    assert.deepEqual([counts().textContent, counts().getAttribute('aria-pressed')], ['Counts: Emphasized', 'true']);
    // Week turns the average off, and with it the button, which keeps its state for when Day returns.
    clickPill(document, 'trendGranularity', 'Week');
    assert.equal(counts().hidden, true);
    assert.ok(drawn.traces.every((trace) => trace.opacity === undefined && trace.line.width === 2));
    clickPill(document, 'trendGranularity', 'Day');
    assert.deepEqual([counts().hidden, counts().textContent], [false, 'Counts: Emphasized']);
    clickPill(document, 'trendRolling', 'None');
    assert.equal(counts().hidden, true);
    clickPill(document, 'trendRolling', '28-day');
    assert.equal(counts().textContent, 'Counts: Emphasized');
    counts().click();
    assert.equal(counts().textContent, 'Counts: Dimmed', 'the cycle wraps back to the start');
  });

  it('Dimmed: faint thin counts beneath the full-strength average, with one hover row per line', () => {
    setUp();
    clickPill(document, 'trendRolling', '7-day');
    const { traces } = drawn;
    // Every faded counts line is drawn first, so no average sits beneath one.
    assert.deepEqual(traces.map(style), [
      ...LABELS.map((label) => [label, 1, 0.35]),
      ...LABELS.map((label) => [`${label} · 7-day average`, 2, undefined]),
    ]);
    const [laViolentCounts] = traces;
    const laViolentAverage = traces[10];
    const value = dailyTotal('LA', 'Violent');
    assert.ok(laViolentCounts.y.every((count) => count === value));
    assert.deepEqual(laViolentAverage.line, { ...laViolentCounts.line, width: 2 });
    // The counts line carries the hover row, with the average beside the count once it has one.
    assert.equal(hoverRow(laViolentCounts, 0), `Los Angeles · Violent: ${value}`);
    assert.equal(hoverRow(laViolentCounts, 6), `Los Angeles · Violent: ${value} (7-day ${value.toFixed(1)})`);
    assert.ok(traces.slice(10).every((trace) => trace.hoverinfo === 'skip' && trace.showlegend === false));
    assert.match(note(), /The 7-day average for each day is the mean of that day and the 6 days before it\. The faint thin lines are the daily counts\./);
    assert.equal(yTitle(drawn.layout), 'Offenses per day, with 7-day average');
  });

  it('Both: the 28-day line is the wider average, and hover lists each average that has a value', () => {
    setUp();
    clickPill(document, 'trendRolling', 'Both');
    const { traces } = drawn;
    assert.deepEqual(traces.slice(10, 12).map(style), [
      ['Los Angeles · Violent · 28-day average', 3, undefined], ['Los Angeles · Violent · 7-day average', 2, undefined],
    ]);
    assert.equal(traces.length, 30);
    // The test data spans 14 days, too few for a 28-day average, so hover names only the 7-day one.
    assert.ok(traces[10].y.every((value) => value === null));
    const value = dailyTotal('LA', 'Violent');
    assert.equal(hoverRow(traces[0], 13), `Los Angeles · Violent: ${value} (7-day ${value.toFixed(1)})`);
    assert.match(note(), /Each average for a day is the mean of that day and the 6 or 27 days before it; the 28-day line is the thicker one\./);
  });

  it('Hidden: only the averages, with the shortest one carrying the hover row', () => {
    setUp();
    clickPill(document, 'trendRolling', 'Both');
    setCounts('Counts: Hidden');
    const { traces } = drawn;
    assert.equal(traces.length, 20);
    assert.ok(traces.every((trace) => trace.name.includes('-day average') || LABELS.includes(trace.name)));
    const laViolent = traces.find((trace) => trace.name === 'Los Angeles · Violent');
    assert.equal(laViolent.line.width, 2, 'the 7-day line carries the name and hover row');
    const value = dailyTotal('LA', 'Violent');
    assert.equal(hoverRow(laViolent, 6), `Los Angeles · Violent: 7-day ${value.toFixed(1)}`);
    assert.ok(traces.every((trace) => trace.opacity === undefined));
    assert.match(note(), /Daily counts are hidden\. Hover a day to read its averages\./);
    assert.equal(yTitle(drawn.layout), 'Offenses per day, 7- and 28-day averages');
  });

  it('Emphasized: full-strength counts over faint thin averages', () => {
    setUp();
    clickPill(document, 'trendRolling', 'Both');
    setCounts('Counts: Emphasized');
    const { traces } = drawn;
    assert.deepEqual(traces.slice(0, 2).map(style), [
      ['Los Angeles · Violent · 28-day average', 1.5, 0.35], ['Los Angeles · Violent · 7-day average', 1, 0.35],
    ]);
    assert.deepEqual(traces.slice(20).map(style), LABELS.map((label) => [label, 2, undefined]));
    assert.match(note(), /The daily counts are drawn full strength; the faint lines are the averages\./);
  });

  it('indexes the counts to the average\'s first value, so both share one scale', () => {
    setUp();
    clickPill(document, 'trendPlotType', 'Combined');
    clickPill(document, 'categoryPills', 'Burglary');
    // San Diego's Burglaries double on January 19, the last day.
    const isLastSd = (row) => row.city === 'SD' && row.category === 'Burglary' && row.date === '2025-01-19';
    const original = data.dailyCounts;
    data.dailyCounts = original.map((row) => (isLastSd(row) ? { ...row, count: row.count * 2 } : row));
    clickPill(document, 'trendRolling', '7-day');
    toggle('trendIndexed').click();
    const trace = (name) => drawn.traces.find((entry) => entry.name === name);
    const sdCounts = trace('San Diego · Burglary');
    const sdAverage = trace('San Diego · Burglary · 7-day average');
    // The counts are plotted from the first day, before the average has a value, against its base.
    assert.equal(sdCounts.y[0], 100);
    assert.equal(sdCounts.y[13], 200);
    assert.ok(Math.abs(sdAverage.y[13] - (800 / 7)) < 1e-9);
    assert.equal(hoverRow(sdCounts, 13), 'San Diego · Burglary: 200 (7-day 114)');
    toggle('trendIndexed').click();
    data.dailyCounts = original;
  });
});

describe('Trends hover card', () => {
  it('heads the card with the period and groups several lines per city under the city', () => {
    setUp();
    clickPill(document, 'trendPlotType', 'Combined');
    const card = drawn.element.hoverCardDescribe([{ curveNumber: 0, pointIndex: 0 }]);
    assert.equal(card.title, 'Jan 6, 2025');
    assert.equal(card.color, undefined, 'a neutral header: the rows carry the line colors');
    assert.deepEqual(card.sections.map((section) => section.heading), ['Los Angeles', 'San Diego']);
    assert.deepEqual(card.sections[0].rows.map((row) => row.label), ['Violent', 'Property', 'Vehicle', 'Society', 'Other']);
    assert.ok(card.sections[0].rows.every((row) => row.color === CITY_COLORS.LA));
    clickPill(document, 'categoryPills', 'Burglary');
  });
});
