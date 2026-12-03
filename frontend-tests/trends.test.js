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
globalThis.Plotly = { react(element, traces, layout) { drawn = { traces, layout }; } };
const data = makeData();
const { setUpFilterBar } = await import(pathToFileURL(join(FRONTEND, 'dashboard/filters.js')).href);
const { renderTrends, setUpTrends } = await import(pathToFileURL(join(FRONTEND, 'dashboard/trends.js')).href);
setUpTrends(data);
setUpFilterBar(data, () => renderTrends(data));

const sum = (values) => values.reduce((total, value) => total + value, 0);
const note = () => document.getElementById('trendNote').textContent;
const toggle = (id) => document.getElementById(id);

/** Every control back to its start: All crimes, Per city, Day, no rolling average, no toggles. */
function setUp() {
  clickPill(document, 'groupPills', 'All');
  clickPill(document, 'trendPlotType', 'Per city');
  clickPill(document, 'trendGranularity', 'Day');
  clickPill(document, 'trendRolling', 'None');
  for (const id of ['trendIndexed', 'trendIncludeSum']) toggle(id).setAttribute('aria-pressed', 'false');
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
    assert.deepEqual(layout.annotations.map((label) => label.text), ['<b>Los Angeles</b>', '<b>San Diego</b>']);
    assert.ok(layout.yaxis.domain[0] > layout.yaxis2.domain[1]);
    assert.equal(layout.yaxis2.matches, undefined);
    assert.equal(layout.yaxis2.title.text, layout.yaxis.title.text);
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
    assert.deepEqual(layout.annotations.map((label) => label.text), GROUPS.map((group) => `<b>${group}</b>`));
    assert.equal(layout.height, 120 + 190 * 5);
    assert.equal(toggle('trendIncludeSum').disabled, true);
    assert.match(note(), /Include sum is unavailable in Per crime: the total would dwarf each crime's own line\./);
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
    assert.equal(traces[1].hovertemplate, 'Los Angeles · Property: %{y:,.0f}<extra></extra>');
    assert.equal(layout.hovermode, 'x unified');
    assert.deepEqual(layout.hoverlabel, { bgcolor: '#ffffff', bordercolor: '#9ca3af' });
    assert.deepEqual(layout.annotations, []);
    assert.equal(layout.showlegend, false);
    assert.equal(layout.yaxis2, undefined);
    assert.equal(layout.height, 480);
  });
});

describe('Include sum', () => {
  it('starts off, and adds a thicker city-colored total line per city in Per city and Combined', () => {
    setUp();
    assert.equal(toggle('trendIncludeSum').getAttribute('aria-pressed'), 'false');
    assert.equal(drawn.traces.length, 10);
    toggle('trendIncludeSum').click();
    const perCity = drawn.traces;
    assert.equal(perCity.length, 12);
    // Every total comes before every crime line, so the totals are drawn beneath all of them.
    assert.ok(perCity.slice(0, 2).every((trace) => trace.line.width === SUM_WIDTH));
    assert.ok(perCity.slice(2).every((trace) => trace.line.width !== SUM_WIDTH));
    for (const [i, code] of Object.keys(CITIES).entries()) {
      const total = perCity[i];
      assert.equal(total.name, `${CITIES[code].name} · Total`);
      assert.deepEqual(total.line, { color: CITY_COLORS[code], width: SUM_WIDTH, dash: 'solid' });
      assert.equal(total.yaxis, i === 0 ? 'y' : 'y2');
      assert.equal(sum(total.y), sum(GROUPS.map((group) => dailyTotal(code, group))) * DAYS);
    }
    clickPill(document, 'trendPlotType', 'Combined');
    const combined = drawn.traces;
    assert.equal(combined.length, 12);
    assert.ok(combined.filter((trace) => trace.line.width === SUM_WIDTH).every((trace) => trace.yaxis === 'y'));
  });

  it('is left out in Per crime even when switched on', () => {
    setUp();
    toggle('trendIncludeSum').click();
    clickPill(document, 'trendPlotType', 'Per crime');
    assert.equal(drawn.traces.length, 10);
    assert.equal(toggle('trendIncludeSum').disabled, true);
    clickPill(document, 'trendPlotType', 'Combined');
    assert.equal(drawn.traces.length, 12);
    assert.equal(toggle('trendIncludeSum').disabled, false);
  });
});

describe('One item: Burglary alone', () => {
  // Burglary is the first of Property's four categories, so its line takes Property's line color.
  const BURGLARY_SHADE = GROUP_LINE_COLORS.Property;
  const burglaryTotal = (code) => dailyTotal(code, 'Burglary') * DAYS;
  const hover = (label) => `${label}: %{y:,.0f}<extra></extra>`;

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
    assert.deepEqual(traces.map((trace) => trace.hovertemplate), [hover('Los Angeles · Burglary'), hover('San Diego · Burglary')]);
    assert.deepEqual(traces.map((trace) => sum(trace.y)), [burglaryTotal('LA'), burglaryTotal('SD')]);
    assert.deepEqual(layout.annotations.map((label) => label.text), ['<b>Los Angeles</b>', '<b>San Diego</b>']);
    assert.equal(toggle('trendIncludeSum').disabled, false);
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
    assert.equal(toggle('trendIncludeSum').disabled, true);
    assert.match(note(), /Include sum is unavailable in Per crime/);
  });

  it('Combined: one plot named by city and crime, with city end labels and no heading', () => {
    pickBurglary('Combined');
    const { traces, layout } = drawn;
    assert.deepEqual(traces.map((trace) => [trace.name, trace.yaxis, trace.line.color, trace.line.dash]), [
      ['Los Angeles · Burglary', 'y', CITY_COLORS.LA, 'solid'], ['San Diego · Burglary', 'y', CITY_COLORS.SD, 'solid'],
    ]);
    assert.deepEqual(layout.annotations.map((label) => label.text), ['San Diego', 'Los Angeles']);
    assert.equal(toggle('trendIncludeSum').disabled, false);
    assert.doesNotMatch(note(), /Hover the chart/);
  });

  for (const plotType of ['Per city', 'Combined']) {
    it(`${plotType}: Include sum adds a thicker city-colored total line, told apart from Burglary in hover`, () => {
      pickBurglary(plotType);
      toggle('trendIncludeSum').click();
      const { traces, layout } = drawn;
      const axisOf = (i) => (plotType === 'Per city' && i === 1 ? 'y2' : 'y');
      // Each total has the same values as its city's Burglary line. Plotly draws traces in order, so
      // the thicker totals all go first, beneath every Burglary line, and all stay in the hover box.
      assert.deepEqual(traces.map((trace) => [trace.name, trace.yaxis, trace.line.width]), [
        ['Los Angeles · Total', axisOf(0), SUM_WIDTH], ['San Diego · Total', axisOf(1), SUM_WIDTH],
        ['Los Angeles · Burglary', axisOf(0), 2], ['San Diego · Burglary', axisOf(1), 2],
      ]);
      assert.deepEqual(traces[0].y, traces[2].y);
      assert.deepEqual(traces[0].line, { color: CITY_COLORS.LA, width: SUM_WIDTH, dash: 'solid' });
      assert.deepEqual(traces[1].line, { color: CITY_COLORS.SD, width: SUM_WIDTH, dash: 'solid' });
      assert.equal(traces[0].hovertemplate, hover('Los Angeles · Total'));
      assert.equal(traces[2].hovertemplate, hover('Los Angeles · Burglary'));
      assert.equal(sum(traces[0].y), burglaryTotal('LA'));
      // Two lines per city, so the city alone no longer names a line: no end labels.
      assert.ok(layout.annotations.every((label) => label.text.startsWith('<b>')));
      assert.match(note(), /Hover the chart to see which city and crime each line is\./);
    });
  }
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
      toggle('trendIncludeSum').click();
      pickSevenItems();
      const { traces, layout } = drawn;
      assert.deepEqual(traces.map((trace) => [trace.name, trace.yaxis, trace.line.width]), [
        ['Los Angeles · Total', 'y', SUM_WIDTH], ['San Diego · Total', 'y', SUM_WIDTH],
      ]);
      assert.deepEqual(traces.map((trace) => trace.line.color), [CITY_COLORS.LA, CITY_COLORS.SD]);
      assert.deepEqual(traces.map((trace) => sum(trace.y)), [pickedTotal('LA') * DAYS, pickedTotal('SD') * DAYS]);
      assert.equal(layout.yaxis2, undefined);
      assert.deepEqual(layout.annotations.map((label) => label.text), ['San Diego', 'Los Angeles']);
      assert.deepEqual(plotTypeState(), ['Per city', 'Per crime', 'Combined']
        .map((label) => [label, String(label === plotType), true]));
      assert.equal(toggle('trendIncludeSum').disabled, true);
      assert.match(note(), /Showing one summed line per city: pick 6 or fewer crimes to see each separately\. A whole crime group counts as one\./);

      clickPill(document, 'groupPills', 'All');
      const restored = drawn;
      assert.deepEqual(plotTypeState(), ['Per city', 'Per crime', 'Combined']
        .map((label) => [label, String(label === plotType), false]));
      const itemTraces = restored.traces.filter((trace) => trace.line.width !== SUM_WIDTH);
      assert.equal(itemTraces.length, 10);
      assert.deepEqual([...new Set(restored.traces.map((trace) => trace.yaxis))], RESTORED[plotType].axes);
      assert.deepEqual(restored.layout.annotations.map((label) => label.text), RESTORED[plotType].headings);
      // Include sum stayed on, so its lines return wherever the mode allows them.
      assert.equal(restored.traces.length, plotType === 'Per crime' ? 10 : 12);
    });
  }
});

describe('Period, rolling average and index', () => {
  it('apply to every line, indexing each to its own first value', () => {
    setUp();
    clickPill(document, 'trendGranularity', 'Week');
    assert.ok(drawn.traces.every((trace) => trace.y.length === 2));
    assert.deepEqual(drawn.traces[0].y, [dailyTotal('LA', 'Violent') * 7, dailyTotal('LA', 'Violent') * 7]);
    clickPill(document, 'trendGranularity', 'Day');
    clickPill(document, 'trendRolling', '7-day');
    assert.ok(drawn.traces.every((trace) => trace.y.slice(0, 6).every((value) => value === null) && trace.y.length === DAYS));
    toggle('trendIndexed').click();
    assert.ok(drawn.traces.every((trace) => trace.y[6] === 100));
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
    const [, laHomicide] = drawn.traces;
    assert.equal(laHomicide.name, 'Los Angeles · Homicide');
    // The window ending January 14 is January 8-14: no Homicides, so exactly 0.
    assert.equal(laHomicide.y[0], 0);
    assert.ok(laHomicide.y[1] > 0);

    toggle('trendIndexed').click();
    const [laProperty, laHomicideIndexed] = drawn.traces;
    assert.equal(laProperty.name, 'Los Angeles · Property');
    // Property's indexed line is valid; Homicide can't be indexed rather than reaching ~1e16.
    assert.ok(Math.abs(laProperty.y[0] - 100) < 1e-9);
    assert.ok(laProperty.y.every((value) => Math.abs(value - 100) < 1e-6));
    assert.ok(laHomicideIndexed.y.every((value) => value === null));
    assert.match(note(), /Los Angeles · Homicide can't be indexed: it has no offenses in its first day\./);

    toggle('trendIndexed').click();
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

  for (const plotType of ['Per city', 'Combined']) {
    it(`${plotType}: a one-week total under a single crime keeps a visible, larger marker`, () => {
      setUp();
      clickPill(document, 'trendPlotType', plotType);
      clickPill(document, 'categoryPills', 'Burglary');
      clickPill(document, 'trendGranularity', 'Week');
      typeRange('2025-01-06', '2025-01-12');
      toggle('trendIncludeSum').click();
      const { traces } = drawn;
      assert.deepEqual(traces.map((trace) => trace.name), [
        'Los Angeles · Total', 'San Diego · Total', 'Los Angeles · Burglary', 'San Diego · Burglary',
      ]);
      for (let i = 0; i < 2; i += 1) {
        const [total, burglary] = [traces[i], traces[i + 2]];
        // Same single point; the total is drawn first with a larger marker, so it rings the crime marker.
        assert.deepEqual([total.x, total.y], [burglary.x, burglary.y]);
        assert.deepEqual([total.mode, burglary.mode], ['lines+markers', 'lines+markers']);
        assert.ok(total.marker.size > burglary.marker.size, `${total.marker.size} vs ${burglary.marker.size}`);
        assert.equal(total.marker.color, total.line.color);
      }
      assertSinglePeriodAxis(['2025-01-02', '2025-01-10'], '2025-01-06', 'Week of Jan 6, 2025');
      clickPill(document, 'rangePills', 'All data');
    });
  }

  it('Combined: draws every total beneath every crime, so another city\'s total never covers a crime marker', () => {
    setUp();
    // San Diego's Burglaries on January 8 set to LA's 7, so San Diego's total meets LA's Burglary point.
    const isSdBurglary = (row) => row.city === 'SD' && row.category === 'Burglary' && row.date === '2025-01-08';
    const original = data.dailyCounts;
    data.dailyCounts = original.map((row) => (isSdBurglary(row) ? { ...row, count: 7 } : row));
    clickPill(document, 'trendPlotType', 'Combined');
    clickPill(document, 'categoryPills', 'Burglary');
    toggle('trendIncludeSum').click();
    typeRange('2025-01-08', '2025-01-08');
    const { traces } = drawn;
    const indexOf = (name) => traces.findIndex((trace) => trace.name === name);
    const sdTotal = traces[indexOf('San Diego · Total')];
    const laBurglary = traces[indexOf('Los Angeles · Burglary')];
    assert.deepEqual([sdTotal.x, sdTotal.y], [laBurglary.x, laBurglary.y]);
    assert.deepEqual(sdTotal.y, [7]);
    // San Diego's larger total marker is drawn first, so LA's Burglary marker sits on top of it.
    assert.ok(indexOf('San Diego · Total') < indexOf('Los Angeles · Burglary'));
    assert.ok(sdTotal.marker.size > laBurglary.marker.size);
    // Every total precedes every crime line.
    const lastTotal = Math.max(indexOf('Los Angeles · Total'), indexOf('San Diego · Total'));
    const firstCrime = Math.min(indexOf('Los Angeles · Burglary'), indexOf('San Diego · Burglary'));
    assert.ok(lastTotal < firstCrime);

    data.dailyCounts = original;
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
