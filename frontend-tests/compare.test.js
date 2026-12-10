import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

import { composite, contrast } from './helpers/contrast.js';
import { clickPill, loadPage, pillsIn } from './helpers/page.js';
import { FRONTEND } from './helpers/paths.js';

const CATEGORIES = [
  { category: 'Robbery', group: 'Violent' },
  { category: 'Aggravated Assault', group: 'Violent' },
  { category: 'Homicide', group: 'Violent' },
  { category: 'Burglary', group: 'Property' },
  { category: 'Theft', group: 'Property' },
  { category: 'Fraud', group: 'Property' },
  { category: 'Drugs', group: 'Society' },
  { category: 'Weapons', group: 'Society' },
  { category: 'Public Order', group: 'Society' },
  { category: 'All Other', group: 'Other' },
  { category: 'Non-Crime', group: 'Non-Crime' },
];
const GROUPS = ['Violent', 'Property', 'Society', 'Other'];
const CITIES = {
  LA: { city: 'LA', name: 'Los Angeles', first_date: '2025-01-06', last_date: '2025-01-19' },
  SD: { city: 'SD', name: 'San Diego', first_date: '2025-01-06', last_date: '2025-01-19' },
  SF: { city: 'SF', name: 'San Francisco', first_date: '2025-01-06', last_date: '2025-01-19' },
};
// San Diego records no time of day, as in the real data.
const TIMED_CITIES = ['LA', 'SF'];

/** Two weeks of one offense per city, day and category, and one hourly row per timed city, group and hour. */
function makeData() {
  const dailyCounts = [];
  for (const code of Object.keys(CITIES)) {
    for (let day = 6; day <= 19; day += 1) {
      for (const { category } of CATEGORIES) {
        dailyCounts.push({ city: code, date: `2025-01-${String(day).padStart(2, '0')}`, category, count: 1 });
      }
    }
  }
  const hourlyCounts = [];
  for (const code of TIMED_CITIES) {
    for (const group of GROUPS) {
      for (let hour = 0; hour < 24; hour += 1) {
        hourlyCounts.push({ city: code, group, hour, count: 1 });
      }
    }
  }
  return {
    cities: CITIES,
    categories: CATEGORIES,
    groupOf: Object.fromEntries(CATEGORIES.map((entry) => [entry.category, entry.group])),
    dailyCounts,
    hourlyCounts,
    timedCities: new Set(TIMED_CITIES),
    metadata: { cities: Object.values(CITIES), shared_window_start: '2025-01-06' },
    populations: { LA: { 2025: 100000 }, SD: { 2025: 100000 }, SF: { 2025: 100000 } },
  };
}

// The hover card's text for a grid cell: `trace` is the city's panel, [row, column] the cell.
const cellCard = (trace, row, column) => cardText(document.getElementById('compareWeekdays')
  .hoverCardDescribe([{ curveNumber: trace, pointIndex: [row, column] }]));

// compare.js imports filters.js by its plain path, so both load once against one page and share
// one `filters` object; each test starts by pressing All.
const { document } = loadPage();
// The page opens dark; these tests check the light theme's colors.
document.documentElement.dataset.theme = 'light';
const drawn = {};
const layouts = {};
// Annotation updates sent by Plotly.relayout, as [element id, update].
const relayouts = [];
// Like Plotly, keep the drawn layout on the element as `layout`.
globalThis.Plotly = {
  react(element, traces, layout) {
    drawn[element.id] = traces;
    layouts[element.id] = layout;
    element.layout = layout;
  },
  relayout(element, update) {
    relayouts.push([element.id, update]);
    element.layout = { ...element.layout, ...update };
  },
};
// jsdom lays nothing out, so the Crime mix chart's width is set here: wide unless a test narrows it.
let mixWidth = 800;
Object.defineProperty(document.getElementById('compareMix'), 'clientWidth', { get: () => mixWidth });
const data = makeData();
const display = await import(pathToFileURL(join(FRONTEND, 'shared/display.js')).href);
const { cardText } = await import(pathToFileURL(join(FRONTEND, 'shared/hover-card.js')).href);
const { setUpFilterBar } = await import(pathToFileURL(join(FRONTEND, 'dashboard/filters.js')).href);
const {
  renderCompare, setUpCompare, sortedOrder, weekdayIndexes,
} = await import(pathToFileURL(join(FRONTEND, 'dashboard/compare.js')).href);
// jsdom lays nothing out, so the category pies' width is set here: unknown unless a test narrows it.
let categoryPiesWidth = 0;
Object.defineProperty(document.getElementById('compareCategoriesPies'), 'clientWidth', { get: () => categoryPiesWidth });
setUpFilterBar(data, () => {});
setUpCompare(data);

/** The labels of the pressed pills in the group. */
const pressedLabels = (id) => pillsIn(document, id).filter((pill) => pill.getAttribute('aria-pressed') === 'true').map((pill) => pill.textContent);

/** Puts the view controls back to their opening state: bars alone, horizontal, in display order. */
function resetView() {
  if (!pressedLabels('compareView').includes('Bars')) clickPill(document, 'compareView', 'Bars');
  if (pressedLabels('compareView').includes('Pies')) clickPill(document, 'compareView', 'Pies');
  clickPill(document, 'compareBarDirection', 'Horizontal');
  clickPill(document, 'compareBarSort', 'Display order');
  clickPill(document, 'comparePieLayout', 'Array');
}

/** Types a date into the filter bar's From or To box, as a user would. */
function typeDate(page, id, value) {
  const input = page.getElementById(id);
  input.value = value;
  input.dispatchEvent(new page.defaultView.Event('change', { bubbles: true }));
}

function setUp() {
  clickPill(document, 'groupPills', 'All');
  clickPill(document, 'compareWeekdayShow', 'Bars');
  resetView();
  const render = () => renderCompare(data);
  const note = (id) => document.getElementById(id).textContent;
  render();
  return { document, drawn, layouts, render, note };
}

describe('Compare tab with a mixed selection', () => {
  it('shows one category row per picked category and sums the picked rows per weekday', () => {
    const { document, drawn, render } = setUp();
    clickPill(document, 'groupPills', 'Violent');
    clickPill(document, 'categoryPills', 'Burglary');
    render();
    assert.deepEqual(drawn.compareCategories[0].y, ['Robbery', 'Aggravated Assault', 'Homicide', 'Burglary']);
    // Four picked categories at one offense each, on every weekday.
    assert.deepEqual(drawn.compareWeekdays[0].y, [4, 4, 4, 4, 4, 4, 4]);
  });

  it('counts a crime group by the hour when any of its categories is picked, and says so', () => {
    const { document, drawn, render, note } = setUp();
    clickPill(document, 'groupPills', 'Violent');
    clickPill(document, 'categoryPills', 'Burglary');
    clickPill(document, 'categoryPills', 'Drugs');
    render();
    // Violent, Property and Society count in full: 3 offenses an hour over 14 days.
    assert.equal(drawn.compareHours[0].y[0], 3 / 14);
    assert.match(note('compareHoursNote'), /shows all Property and Society offenses, not only the picked categories/);
    assert.equal(drawn.compareHours[0].line.color, display.dimmed(display.themeColors().cities.LA));
    assert.match(note('compareHoursNote'), /LA's line is dimmed because its Society numbers undercount/);
  });

  it('leaves out the hour note and LA marks when every picked group is whole and reliable', () => {
    const { document, drawn, render, note } = setUp();
    clickPill(document, 'groupPills', 'Violent');
    clickPill(document, 'groupPills', 'Property');
    render();
    assert.doesNotMatch(note('compareHoursNote'), /not only the picked categories/);
    assert.doesNotMatch(note('compareHoursNote'), /dimmed/);
    assert.equal(drawn.compareHours[0].line.color, display.themeColors().cities.LA);
    assert.equal(drawn.compareWeekdays[0].marker.color, display.themeColors().cities.LA);
    assert.doesNotMatch(note('compareWeekdaysNote'), /dimmed/);
  });

  it('dims LA\'s weekday bars and hour line and names the groups when Society or Other is picked', () => {
    const { document, drawn, render, note } = setUp();
    clickPill(document, 'categoryPills', 'Weapons');
    clickPill(document, 'categoryPills', 'All Other');
    render();
    const { cities } = display.themeColors();
    assert.equal(drawn.compareWeekdays[0].marker.color, display.dimmed(cities.LA));
    assert.equal(drawn.compareWeekdays[1].marker.color, cities.SD);
    assert.equal(drawn.compareHours[0].line.color, display.dimmed(cities.LA));
    assert.equal(drawn.compareHours[0].line.dash, undefined);
    assert.match(note('compareWeekdaysNote'), /dimmed because its Society and Other numbers undercount/);
  });

  it('notes a one-crime mix only when a single category is picked', () => {
    const { document, render, note } = setUp();
    assert.doesNotMatch(note('compareMixNote'), /Every bar is all/);
    clickPill(document, 'categoryPills', 'Robbery');
    render();
    assert.match(note('compareMixNote'), /^Crimes shown: Robbery\. .* Every bar is all Robbery\. Pick more crimes/);
    clickPill(document, 'categoryPills', 'Burglary');
    render();
    assert.doesNotMatch(note('compareMixNote'), /Every bar is all/);
    assert.doesNotMatch(note('compareMixNote'), /dimmed/);
    clickPill(document, 'categoryPills', 'Drugs');
    render();
    assert.match(note('compareMixNote'), /segments are dimmed/);
  });

  it('names the selection in every chart note, in the header\'s wording', () => {
    const { document, render, note } = setUp();
    const notes = ['compareCategoriesNote', 'compareMixNote', 'compareWeekdaysNote', 'compareHoursNote'];
    for (const id of notes) assert.match(note(id), /^Crimes shown: All crime groups\./, id);

    clickPill(document, 'groupPills', 'Violent');
    clickPill(document, 'categoryPills', 'Burglary');
    render();
    for (const id of notes) assert.match(note(id), /^Crimes shown: Violent \+ Burglary\./, id);
    assert.match(note('compareHoursNote'), /shows all Property offenses, not only the picked categories/);
  });

  it('explains an empty Hour of day chart without the caveats for drawn lines', () => {
    const { document, render, note } = setUp();
    clickPill(document, 'groupPills', 'Violent');
    clickPill(document, 'categoryPills', 'Burglary');
    clickPill(document, 'cityToggles', 'Los Angeles');
    clickPill(document, 'cityToggles', 'San Francisco');
    render();
    assert.deepEqual(drawn.compareHours, []);
    assert.equal(note('compareHoursNote'), 'Crimes selected: Violent + Burglary.'
      + ' San Diego is not shown: its data has no time of day.'
      + ' The chart is empty. Turn on Los Angeles or San Francisco to see these crimes by the hour.');
    clickPill(document, 'cityToggles', 'Los Angeles');
    clickPill(document, 'cityToggles', 'San Francisco');
  });

  it('says hourly data is unavailable when no city has any, instead of naming a city to turn on', () => {
    const { document, render, note } = setUp();
    const { timedCities } = data;
    data.timedCities = new Set();
    clickPill(document, 'cityToggles', 'Los Angeles');
    clickPill(document, 'cityToggles', 'San Francisco');
    render();
    assert.deepEqual(drawn.compareHours, []);
    assert.equal(note('compareHoursNote'), 'Crimes selected: All crime groups.'
      + ' San Diego is not shown: its data has no time of day.'
      + ' The chart is empty because hourly data is unavailable for every city.');
    data.timedCities = timedCities;
    clickPill(document, 'cityToggles', 'Los Angeles');
    clickPill(document, 'cityToggles', 'San Francisco');
  });
});

describe('Crime mix segments', () => {
  const VIOLENT = '#eda100';
  const PROPERTY = '#e87ba4';

  it('uses the selection items: a whole group in its color, a lone category in a shade of its group', () => {
    const { document, render, drawn } = setUp();
    clickPill(document, 'groupPills', 'Violent');
    clickPill(document, 'categoryPills', 'Burglary');
    render();
    const [violent, burglary, ...rest] = drawn.compareMix;
    assert.deepEqual(rest, []);
    assert.equal(violent.name, 'Violent');
    assert.equal(violent.marker.color, VIOLENT);
    assert.equal(burglary.name, 'Burglary');
    assert.notEqual(burglary.marker.color, PROPERTY);
    assert.match(burglary.marker.color, /^#[0-9a-f]{6}$/);
    // Three Violent categories and one Property category, at one offense each.
    assert.deepEqual(violent.x.map((share) => share.toFixed(1)), ['75.0', '75.0', '75.0']);
    assert.deepEqual(burglary.x.map((share) => share.toFixed(1)), ['25.0', '25.0', '25.0']);
  });

  it('splits a lone whole group into its categories, each in its own shade', () => {
    const { document, render, drawn, note } = setUp();
    clickPill(document, 'groupPills', 'Violent');
    render();
    const traces = drawn.compareMix;
    assert.deepEqual(traces.map((trace) => trace.name), ['Robbery', 'Aggravated Assault', 'Homicide']);
    const colors = traces.map((trace) => trace.marker.color);
    assert.equal(new Set(colors).size, 3);
    const otherGroups = ['#e87ba4', '#008300', '#6250d6', '#e34948'];
    assert.ok(colors.every((color) => !otherGroups.includes(color)));
    assert.ok(traces.every((trace) => trace.x.every((share) => Math.abs(share - 100 / 3) < 1e-9)));
    assert.equal(note('compareMixNote'),
      'Crimes shown: Violent. Each bar is one city\'s Violent offenses split by category. Shares are the same for counts and rates.');
  });

  it('gives a lone category a full bar and asks for more crimes', () => {
    const { document, render, drawn, note } = setUp();
    clickPill(document, 'categoryPills', 'Theft');
    render();
    assert.equal(drawn.compareMix.length, 1);
    assert.equal(drawn.compareMix[0].name, 'Theft');
    assert.deepEqual(drawn.compareMix[0].x, [100, 100, 100]);
    assert.match(note('compareMixNote'), /Every bar is all Theft\. Pick more crimes to compare the mix\./);
  });

  it('dims LA\'s segment for a Society item, in an unlisted trace after the plain one', () => {
    const { document, render, drawn } = setUp();
    clickPill(document, 'groupPills', 'Violent');
    clickPill(document, 'categoryPills', 'Drugs');
    render();
    assert.deepEqual(drawn.compareMix.map((trace) => trace.name), ['Violent', 'Drugs', 'Drugs']);
    const [, plain, faded] = drawn.compareMix;
    assert.deepEqual(plain.x.map((share) => share === null), [true, false, false]);
    assert.deepEqual(faded.x.map((share) => share === null), [false, true, true]);
    assert.equal(faded.showlegend, false);
    assert.equal(faded.marker.color, display.dimmed(plain.marker.color));
  });

  it('labels dimmed segments on the bar in bold white, with no stripes', () => {
    const { document, render, drawn, layouts } = setUp();
    // Society alone splits into its categories, and LA's Society segments are all dimmed.
    clickPill(document, 'groupPills', 'Society');
    render();
    const faded = drawn.compareMix.filter((trace) => trace.showlegend === false);
    assert.deepEqual(faded.map((trace) => trace.name), ['Drugs', 'Weapons', 'Public Order']);
    for (const trace of faded) {
      assert.equal(trace.marker.pattern, undefined);
      assert.equal(trace.text[0], '33%');
      assert.deepEqual(trace.textfont, { color: '#ffffff', weight: 700 });
    }
    assert.equal(layouts.compareMix.annotations, undefined);
  });

  it('makes the legend a static key, so a click can\'t hide only part of a segment', () => {
    const { document, render, layouts } = setUp();
    clickPill(document, 'groupPills', 'Violent');
    clickPill(document, 'groupPills', 'Society');
    render();
    const { legend } = layouts.compareMix;
    assert.equal(legend.itemclick, false);
    assert.equal(legend.itemdoubleclick, false);
  });

  it('names only the undercounted groups LA has a segment for in the dimming note', () => {
    const { document, render, note } = setUp();
    clickPill(document, 'groupPills', 'Society');
    render();
    assert.match(note('compareMixNote'), /LA's Society segments are dimmed/);
    clickPill(document, 'categoryPills', 'All Other');
    render();
    assert.match(note('compareMixNote'), /LA's Society and Other segments are dimmed/);

    // Only Drugs, and LA has none on the one day in range: other cities have bars, LA doesn't.
    const allRows = data.dailyCounts;
    data.dailyCounts = allRows.filter((row) => !(row.city === 'LA' && row.category === 'Drugs' && row.date === '2025-01-08'));
    clickPill(document, 'groupPills', 'All');
    clickPill(document, 'categoryPills', 'Drugs');
    typeDate(document, 'startDate', '2025-01-08');
    typeDate(document, 'endDate', '2025-01-08');
    render();
    assert.match(note('compareMixNote'), /Every bar is all Drugs/);
    assert.doesNotMatch(note('compareMixNote'), /dimmed/);
    // The filter bar still warns about the Society pick while LA is on.
    assert.equal(document.getElementById('filterNote').hidden, false);

    // No Drugs anywhere: no bars, and no dimming note either.
    data.dailyCounts = allRows.filter((row) => !(row.category === 'Drugs' && row.date === '2025-01-08'));
    render();
    assert.match(note('compareMixNote'), /so there are no bars/);
    assert.doesNotMatch(note('compareMixNote'), /dimmed/);

    data.dailyCounts = allRows;
    clickPill(document, 'rangePills', 'All data');
  });

  it('explains an empty chart when no selected city has the picked crime, instead of a full-bar note', () => {
    const { document, render, drawn, layouts, note } = setUp();
    // No Theft anywhere on January 8, the only day in range.
    const allRows = data.dailyCounts;
    data.dailyCounts = allRows.filter((row) => !(row.category === 'Theft' && row.date === '2025-01-08'));
    clickPill(document, 'categoryPills', 'Theft');
    typeDate(document, 'startDate', '2025-01-08');
    typeDate(document, 'endDate', '2025-01-08');
    render();
    assert.deepEqual(drawn.compareMix[0].x, [0, 0, 0]);
    assert.deepEqual(layouts.compareMix.annotations.map((label) => label.text), [
      'No offenses to split: none of the selected cities has the picked crimes in this date range.',
    ]);
    assert.equal(note('compareMixNote'), 'Crimes shown: Theft. No selected city has any of the picked crimes in the date range,'
      + ' so there are no bars. Widen the dates or pick more crimes.');

    data.dailyCounts = allRows;
    clickPill(document, 'rangePills', 'All data');
    render();
    assert.match(note('compareMixNote'), /Every bar is all Theft\. Pick more crimes to compare the mix\./);
    assert.equal(layouts.compareMix.annotations, undefined);
  });
});

describe('Day of week grid', () => {
  it('indexes each weekday against the average day', () => {
    assert.deepEqual(weekdayIndexes([2, 2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2, 2]), [100, 100, 100, 100, 100, 100, 100]);
    assert.deepEqual(weekdayIndexes([4, 2, 2, 2, 2, 2, 0], [2, 2, 2, 2, 2, 2, 2]), [200, 100, 100, 100, 100, 100, 0]);
    // A weekday with no days in the range has no index; a range with no offenses has none at all.
    assert.deepEqual(weekdayIndexes([0, 3, 3, 3, 3, 3, 3], [0, 2, 2, 2, 2, 2, 2]), [null, 100, 100, 100, 100, 100, 100]);
    assert.deepEqual(weekdayIndexes([0, 0, 0, 0, 0, 0, 0], [2, 2, 2, 2, 2, 2, 2]), Array(7).fill(null));
  });

  it('draws one grid per city with the items as rows and the index in each cell', () => {
    const { document, drawn, note } = setUp();
    // Twelve more Robberies in LA on the first Monday: Violent is 3 a day, 9 on Mondays, 54 in all over 14 days.
    data.dailyCounts.push({ city: 'LA', date: '2025-01-06', category: 'Robbery', count: 12 });
    clickPill(document, 'compareWeekdayShow', 'Grid');
    const grids = drawn.compareWeekdays;
    assert.deepEqual(grids.map((grid) => grid.type), ['heatmap', 'heatmap', 'heatmap']);
    assert.deepEqual(grids.map((grid) => grid.yaxis), ['y', 'y2', 'y3']);
    for (const grid of grids) {
      assert.deepEqual(grid.y, ['Violent', 'Property', 'Society', 'Other']);
      assert.deepEqual(grid.x, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
      assert.equal(grid.coloraxis, 'coloraxis');
    }
    const [la, sd] = grids;
    // LA Violent: Monday averages 9 and other days 3, against an average day of 54 / 14.
    assert.deepEqual(la.z[0].map((index) => Math.round(index)), [233, 78, 78, 78, 78, 78, 78]);
    assert.deepEqual(la.customdata[0], [9, 3, 3, 3, 3, 3, 3]);
    assert.deepEqual(la.z[3], Array(7).fill(100));
    assert.deepEqual(sd.z[0], Array(7).fill(100));
    assert.deepEqual(sd.customdata[3], Array(7).fill(1));
    assert.equal(cellCard(0, 0, 0),
      'Los Angeles · Violent · Monday · 233% of its average day · 9.0 offenses per day');
    assert.equal(cellCard(0, 0, 1),
      'Los Angeles · Violent · Tuesday · 78% of its average day · 3.0 offenses per day');
    assert.match(note('compareWeekdaysNote'), /percentage of its average day/);
    data.dailyCounts.pop();
    clickPill(document, 'compareWeekdayShow', 'Bars');
  });

  it('explains both kinds of empty cell in hover: no such weekday, and a zero average with no index', () => {
    const { document, drawn } = setUp();
    const allRows = data.dailyCounts;
    // LA has no All Other offenses, and the range is one Wednesday.
    data.dailyCounts = allRows.filter((row) => !(row.city === 'LA' && row.category === 'All Other'));
    typeDate(document, 'startDate', '2025-01-08');
    typeDate(document, 'endDate', '2025-01-08');
    clickPill(document, 'compareWeekdayShow', 'Grid');
    const [la] = drawn.compareWeekdays;
    assert.equal(la.hoverongaps, true);
    const other = la.y.indexOf('Other');
    // Wednesday is the only weekday in range: Violent has an index there, Other has a zero average and none.
    assert.equal(la.z[0][2], 100);
    assert.equal(la.z[other][2], null);
    assert.equal(cellCard(0, other, 2),
      'Los Angeles · Other · Wednesday · 0.0 offenses per day. No index: this crime has no offenses in the date range, so its average day is 0.');
    // The other six weekdays never fall in the range, for every row.
    assert.equal(la.z[0][0], null);
    assert.equal(cellCard(0, 0, 0),
      'Los Angeles · Violent · Monday · No Mondays in the date range.');
    assert.equal(cellCard(0, other, 6),
      'Los Angeles · Other · Sunday · No Sundays in the date range.');

    data.dailyCounts = allRows;
    clickPill(document, 'rangePills', 'All data');
    clickPill(document, 'compareWeekdayShow', 'Bars');
  });

  it('says a weekday in the date range falls outside a city\'s data, not that the range lacks it', () => {
    const { document, drawn } = setUp();
    // LA's data ends on Friday, January 10; the range is the Monday after.
    const lastDate = CITIES.LA.last_date;
    CITIES.LA.last_date = '2025-01-10';
    typeDate(document, 'startDate', '2025-01-13');
    typeDate(document, 'endDate', '2025-01-13');
    clickPill(document, 'compareWeekdayShow', 'Grid');
    const [la, sd] = drawn.compareWeekdays;
    assert.equal(la.z[0][0], null);
    assert.equal(cellCard(0, 0, 0),
      'Los Angeles · Violent · Monday · No data. The date range\'s Mondays fall outside the Los Angeles data, which runs Jan 6, 2025 – Jan 10, 2025.');
    assert.equal(cellCard(0, 0, 1),
      'Los Angeles · Violent · Tuesday · No Tuesdays in the date range.');
    assert.equal(cellCard(1, 0, 0),
      'San Diego · Violent · Monday · 100% of its average day · 3.0 offenses per day');

    CITIES.LA.last_date = lastDate;
    clickPill(document, 'rangePills', 'All data');
    clickPill(document, 'compareWeekdayShow', 'Bars');
  });

  it('keeps equal daily rates neutral on a scale that spans at least 20 points either side of 100', () => {
    const { document, drawn, layouts } = setUp();
    // A population that turns each Burglary into a long fraction, so the indexes land a hair off 100.
    const { populations } = data;
    data.populations = { ...populations, SD: { 2025: 1386932 } };
    clickPill(document, 'categoryPills', 'Burglary');
    clickPill(document, 'measurePills', 'Per 100,000 residents');
    typeDate(document, 'startDate', '2025-01-08');
    typeDate(document, 'endDate', '2025-01-10');
    clickPill(document, 'compareWeekdayShow', 'Grid');
    const { cmin, cmax } = layouts.compareWeekdays.coloraxis;
    assert.deepEqual([cmin, cmax], [80, 120]);
    const sdIndexes = drawn.compareWeekdays[1].z[0].filter((index) => index !== null);
    assert.equal(sdIndexes.length, 3);
    for (const index of sdIndexes) {
      assert.ok(Math.abs(index - 100) < 1e-9, String(index));
      // Where the index sits on the color scale: 0.5 is the neutral middle color.
      assert.ok(Math.abs((index - cmin) / (cmax - cmin) - 0.5) < 1e-9);
    }
    // In rate mode the hover names the rate's unit: one Burglary a day is 100,000 / 1,386,932, about 0.07.
    assert.equal(cellCard(1, 0, 2),
      'San Diego · Burglary · Wednesday · 100% of its average day · 0.07 offenses per 100,000 residents per day');

    data.populations = populations;
    clickPill(document, 'measurePills', 'Offense count');
    clickPill(document, 'rangePills', 'All data');
    clickPill(document, 'compareWeekdayShow', 'Bars');
  });

  it('shows a positive average too small for two decimals as <0.01, apart from a true zero', () => {
    const { document, drawn } = setUp();
    // One Burglary a day among 100 million residents is 0.001 per 100,000; Thursday, January 9, has none.
    const { populations } = data;
    data.populations = { ...populations, SD: { 2025: 100000000 } };
    const allRows = data.dailyCounts;
    data.dailyCounts = allRows.filter((row) => !(row.city === 'SD' && row.category === 'Burglary' && row.date === '2025-01-09'));
    clickPill(document, 'categoryPills', 'Burglary');
    clickPill(document, 'measurePills', 'Per 100,000 residents');
    typeDate(document, 'startDate', '2025-01-08');
    typeDate(document, 'endDate', '2025-01-10');
    clickPill(document, 'compareWeekdayShow', 'Grid');
    const [, sd] = drawn.compareWeekdays;
    // Wednesday: 0.001 of an average day of 0.002 / 3, so 150%. Thursday: none at all, so 0.00 and 0%.
    assert.equal(cellCard(1, 0, 2),
      'San Diego · Burglary · Wednesday · 150% of its average day · <0.01 offenses per 100,000 residents per day');
    assert.equal(cellCard(1, 0, 3),
      'San Diego · Burglary · Thursday · 0% of its average day · 0.00 offenses per 100,000 residents per day');

    data.populations = populations;
    data.dailyCounts = allRows;
    clickPill(document, 'measurePills', 'Offense count');
    clickPill(document, 'rangePills', 'All data');
    clickPill(document, 'compareWeekdayShow', 'Bars');
  });

  it('widens the color scale to the largest difference from 100', () => {
    const { document, layouts } = setUp();
    // Twelve more Robberies in LA on the first Monday push LA Violent's Monday to 233.
    data.dailyCounts.push({ city: 'LA', date: '2025-01-06', category: 'Robbery', count: 12 });
    clickPill(document, 'compareWeekdayShow', 'Grid');
    const { cmin, cmax, colorscale } = layouts.compareWeekdays.coloraxis;
    assert.equal(Math.round(cmax), 233);
    // 133 points above 100 would put the bottom at -33; averages can't be negative, so it stops at 0,
    // and the neutral stop moves to where 100 sits.
    assert.equal(cmin, 0);
    assert.ok(Math.abs(colorscale[1][0] - 100 / cmax) < 1e-12);
    data.dailyCounts.pop();
    clickPill(document, 'compareWeekdayShow', 'Bars');
  });

  it('keeps the legend nonnegative and 100 neutral when indexes run from 0% to 700%', () => {
    const { document, drawn, layouts } = setUp();
    // One week of Homicide, with LA's only on Sunday, January 12: 0% six days, 700% on Sunday.
    const allRows = data.dailyCounts;
    data.dailyCounts = allRows.filter((row) => !(row.city === 'LA' && row.category === 'Homicide' && row.date !== '2025-01-12'));
    clickPill(document, 'categoryPills', 'Homicide');
    typeDate(document, 'startDate', '2025-01-06');
    typeDate(document, 'endDate', '2025-01-12');
    clickPill(document, 'compareWeekdayShow', 'Grid');
    const [la, sd] = drawn.compareWeekdays;
    assert.deepEqual(la.z[0].map((index) => Math.round(index)), [0, 0, 0, 0, 0, 0, 700]);
    assert.deepEqual(sd.z[0], Array(7).fill(100));
    const { cmin, cmax, colorscale } = layouts.compareWeekdays.coloraxis;
    assert.equal(cmin, 0);
    assert.ok(Math.abs(cmax - 700) < 1e-9);
    // The surface color sits at 100, a seventh of the way along 0-700.
    const [[lowAt], [neutralAt, neutralColor], [highAt]] = colorscale;
    assert.deepEqual([lowAt, highAt, neutralColor], [0, 1, '#ffffff']);
    assert.ok(Math.abs(neutralAt - 1 / 7) < 1e-9);
    assert.ok(Math.abs((100 - cmin) / (cmax - cmin) - neutralAt) < 1e-12);

    data.dailyCounts = allRows;
    clickPill(document, 'rangePills', 'All data');
    clickPill(document, 'compareWeekdayShow', 'Bars');
  });

  for (const theme of ['light', 'dark']) {
    it(`keeps the cell values at 4.5:1 or more on every color along the ${theme} scale, not just its ends`, () => {
      const { document, drawn, layouts } = setUp();
      document.documentElement.dataset.theme = theme;
      clickPill(document, 'compareWeekdayShow', 'Grid');
      const ink = drawn.compareWeekdays[0].textfont.color;
      assert.ok(drawn.compareWeekdays.every((trace) => trace.textfont.color === ink));
      const [[, low], [mid, middle], [, high]] = layouts.compareWeekdays.coloraxis.colorscale;
      // Plotly blends between neighboring stops; check every 2% of the scale, endpoints included.
      for (let step = 0; step <= 50; step += 1) {
        const position = step / 50;
        const fill = position <= mid
          ? composite(middle, low, position / mid)
          : composite(high, middle, (position - mid) / (1 - mid));
        assert.ok(contrast(ink, fill) >= 4.5, `${theme} ${fill} at ${position}: ${contrast(ink, fill).toFixed(2)}`);
      }
      document.documentElement.dataset.theme = 'light';
      clickPill(document, 'compareWeekdayShow', 'Bars');
    });
  }

  it('keeps the grid\'s scale centred on 100 and titles each city\'s panel', () => {
    const { document, layouts, note } = setUp();
    // Violent alone, so LA's rows are reliable until a Society category joins.
    clickPill(document, 'groupPills', 'Violent');
    clickPill(document, 'compareWeekdayShow', 'Grid');
    const layout = layouts.compareWeekdays;
    assert.deepEqual([layout.coloraxis.cmin, layout.coloraxis.cmax], [80, 120]);
    assert.equal(layout.coloraxis.colorscale[1][1], '#ffffff');
    assert.deepEqual(layout.annotations.map((label) => label.text), ['<b>Los Angeles</b>', '<b>San Diego</b>', '<b>San Francisco</b>']);
    assert.ok(layout.yaxis.domain[0] > layout.yaxis2.domain[1]);
    assert.equal(layout.xaxis.anchor, 'y3');
    assert.doesNotMatch(note('compareWeekdaysNote'), /rows undercount/);
    clickPill(document, 'categoryPills', 'Drugs');
    renderCompare(data);
    assert.match(note('compareWeekdaysNote'), /LA's Society rows undercount/);
    clickPill(document, 'compareWeekdayShow', 'Bars');
  });

  it('falls back to bars above six items, pressing Bars and disabling Grid, then restores Grid', () => {
    const { document, render, drawn, note } = setUp();
    // [label, aria-pressed, disabled] for each Show pill.
    const switchState = () => pillsIn(document, 'compareWeekdayShow')
      .map((pill) => [pill.textContent, pill.getAttribute('aria-pressed'), pill.disabled]);
    clickPill(document, 'compareWeekdayShow', 'Grid');
    for (const category of ['Robbery', 'Homicide', 'Burglary', 'Theft', 'Drugs', 'Weapons', 'All Other']) {
      clickPill(document, 'categoryPills', category);
    }
    render();
    assert.deepEqual(drawn.compareWeekdays.map((trace) => trace.type), ['bar', 'bar', 'bar']);
    assert.deepEqual(switchState(), [['Bars', 'true', false], ['Grid', 'false', true]]);
    assert.match(note('compareWeekdaysNote'), /grid needs 6 or fewer crimes, counting a whole group as one, so bars are shown/);
    clickPill(document, 'groupPills', 'All');
    render();
    assert.deepEqual(drawn.compareWeekdays.map((trace) => trace.type), ['heatmap', 'heatmap', 'heatmap']);
    assert.deepEqual(switchState(), [['Bars', 'false', false], ['Grid', 'true', false]]);
    clickPill(document, 'compareWeekdayShow', 'Bars');
  });

  it('keeps Bars pressed through the fallback when Bars was the choice', () => {
    const { document, render, drawn } = setUp();
    for (const category of ['Robbery', 'Homicide', 'Burglary', 'Theft', 'Drugs', 'Weapons', 'All Other']) {
      clickPill(document, 'categoryPills', category);
    }
    render();
    clickPill(document, 'groupPills', 'All');
    render();
    assert.deepEqual(drawn.compareWeekdays.map((trace) => trace.type), ['bar', 'bar', 'bar']);
    assert.deepEqual(pillsIn(document, 'compareWeekdayShow').map((pill) => pill.getAttribute('aria-pressed')), ['true', 'false']);
  });
});

describe('Compare hover cards', () => {
  const card = (id, curveNumber, pointIndex) => document.getElementById(id).hoverCardDescribe([{ curveNumber, pointIndex }]);

  it('heads a category bar with its city in the bar\'s color and warns where LA undercounts', () => {
    const { drawn } = setUp();
    const categories = drawn.compareCategories[0].y;
    const drugs = categories.indexOf('Drugs');
    const la = card('compareCategories', 0, drugs);
    assert.deepEqual([la.title, la.subtitle, la.value, la.unit], ['Los Angeles', 'Drugs', '14', 'offenses']);
    assert.equal(la.color, drawn.compareCategories[0].marker.color[drugs]);
    assert.equal(la.note, "Unreliable: LA's records before its 2024 NIBRS switch leave out most offenses without a victim");
    assert.equal(card('compareCategories', 1, drugs).note, null);
    assert.equal(card('compareCategories', 0, categories.indexOf('Robbery')).note, null);
  });

  it('gives a Crime mix segment its share and its count, headed by the segment', () => {
    const { drawn } = setUp();
    const first = drawn.compareMix[0];
    const sd = card('compareMix', 0, 1);
    assert.equal(sd.title, first.name);
    assert.equal(sd.subtitle, 'San Diego');
    assert.match(sd.value, /^\d+\.\d%$/);
    assert.equal(sd.unit, 'of the city\'s offenses');
    assert.deepEqual(sd.sections[0].rows.map((row) => row.label), ['Offenses']);
  });

  it('reads a weekday bar and an hour point as the city\'s average a day', () => {
    setUp();
    const monday = card('compareWeekdays', 1, 0);
    assert.deepEqual([monday.title, monday.subtitle, monday.unit], ['San Diego', 'Monday', 'offenses a day']);
    const hour = card('compareHours', 0, 13);
    assert.deepEqual([hour.title, hour.subtitle, hour.unit], ['Los Angeles', '1 pm', 'offenses a day']);
  });
});

describe('Compare view controls', () => {
  const hidden = (id) => document.getElementById(id).hidden;
  const card = (id, curveNumber, pointIndex) => document.getElementById(id).hoverCardDescribe([{ curveNumber, pointIndex }]);
  // Extra offenses on the first day, so the cities rank their categories differently.
  const EXTRA = [
    { city: 'LA', date: '2025-01-06', category: 'Theft', count: 20 },
    { city: 'SD', date: '2025-01-06', category: 'Robbery', count: 30 },
  ];

  it('puts the categories in order by value, keeping the display order between equal values', () => {
    assert.deepEqual(sortedOrder([3, 1, 2, 1], 'display'), [0, 1, 2, 3]);
    assert.deepEqual(sortedOrder([3, 1, 2, 1], 'ascending'), [1, 3, 2, 0]);
    assert.deepEqual(sortedOrder([3, 1, 2, 1], 'descending'), [0, 2, 1, 3]);
  });

  it('opens on bars alone, showing the bar controls and not the pie layout', () => {
    setUp();
    assert.deepEqual(pressedLabels('compareView'), ['Bars']);
    assert.deepEqual([hidden('compareCategories'), hidden('compareCategoriesPies'), hidden('compareMix'), hidden('compareMixPies')],
      [false, true, false, true]);
    assert.deepEqual([hidden('comparePieLayoutField'), hidden('compareBarDirectionField'), hidden('compareBarSortField')], [true, false, false]);
    assert.deepEqual(pressedLabels('compareBarDirection'), ['Horizontal']);
    assert.deepEqual(pressedLabels('compareBarSort'), ['Display order']);
  });

  it('adds pies beside the bars, can drop the bars, and keeps at least one view on', () => {
    const { note } = setUp();
    clickPill(document, 'compareView', 'Pies');
    assert.deepEqual(pressedLabels('compareView'), ['Bars', 'Pies']);
    assert.deepEqual([hidden('compareCategories'), hidden('compareCategoriesPies')], [false, false]);
    assert.deepEqual(drawn.compareCategoriesPies.map((trace) => trace.type), ['pie', 'pie', 'pie']);
    assert.deepEqual(drawn.compareMixPies.map((trace) => trace.name), ['Los Angeles', 'San Diego', 'San Francisco']);
    assert.match(note('compareCategoriesNote'), /Dimmed LA bars and slices are Society and Other categories/);

    clickPill(document, 'compareView', 'Bars');
    assert.deepEqual(pressedLabels('compareView'), ['Pies']);
    assert.deepEqual([hidden('compareCategories'), hidden('compareMix'), hidden('compareMixPies')], [true, true, false]);
    assert.deepEqual([hidden('comparePieLayoutField'), hidden('compareBarSortField')], [false, true]);
    assert.doesNotMatch(note('compareMixNote'), /Each bar/);
    assert.match(note('compareMixNote'), /Each pie is one city's selected offenses split by picked crime\./);

    // Pies are the only view left, so a click on them changes nothing.
    clickPill(document, 'compareView', 'Pies');
    assert.deepEqual(pressedLabels('compareView'), ['Pies']);
    assert.equal(hidden('compareMixPies'), false);
  });

  it('draws one pie per city with the categories in display order and colors that follow the crime', () => {
    setUp();
    clickPill(document, 'compareView', 'Pies');
    const [la, sd, sf] = drawn.compareCategoriesPies;
    const names = CATEGORIES.filter((entry) => entry.group !== 'Non-Crime').map((entry) => entry.category);
    for (const pie of [la, sd, sf]) {
      assert.deepEqual(pie.labels, names);
      assert.deepEqual(pie.values, Array(names.length).fill(14));
      assert.equal(pie.sort, false);
      assert.equal(pie.text[0], '10%');
    }
    assert.deepEqual(sd.marker.colors, sf.marker.colors);
    // LA's Society and Other slices are dimmed; its Violent slices are not.
    const drugs = names.indexOf('Drugs');
    assert.equal(la.marker.colors[drugs], display.dimmed(sd.marker.colors[drugs]));
    assert.equal(la.marker.colors[0], sd.marker.colors[0]);
    // A label takes the ink that stands out on its slice.
    assert.deepEqual(la.textfont.color, la.marker.colors.map(display.inkOn));
    const robbery = card('compareCategoriesPies', 1, 0);
    assert.deepEqual([robbery.title, robbery.subtitle, robbery.value, robbery.unit],
      ['Robbery', 'San Diego', '10.0%', 'of the city\'s offenses shown']);
    assert.equal(card('compareCategoriesPies', 0, drugs).note, "Unreliable: LA's records before its 2024 NIBRS switch leave out most offenses without a victim");
  });

  it('lays the category matrix out as a row per city and a pie per group, turned when it would not fit', () => {
    const { layouts, note } = setUp();
    clickPill(document, 'compareView', 'Pies');
    clickPill(document, 'comparePieLayout', 'Matrix');
    const pies = drawn.compareCategoriesPies;
    assert.equal(pies.length, 12);
    assert.deepEqual(pies.slice(0, 4).map((pie) => pie.name), GROUPS);
    assert.deepEqual(pies[0].labels, ['Robbery', 'Aggravated Assault', 'Homicide']);
    assert.deepEqual(layouts.compareCategoriesPies.annotations.map((label) => label.text),
      ['<b>Los Angeles</b>', '<b>San Diego</b>', '<b>San Francisco</b>']);
    assert.match(note('compareCategoriesNote'), /shares within its group, not how large the group is/);

    // Two pies fit across, fewer than the four groups: a row per group, a pie per city.
    categoryPiesWidth = 390;
    clickPill(document, 'comparePieLayout', 'Array');
    clickPill(document, 'comparePieLayout', 'Matrix');
    assert.deepEqual(layouts.compareCategoriesPies.annotations.map((label) => label.text), GROUPS.map((group) => `<b>${group}</b>`));
    assert.deepEqual(drawn.compareCategoriesPies.slice(0, 3).map((pie) => pie.name), ['Los Angeles', 'San Diego', 'San Francisco']);
    // The array wraps too: two pies on the first row, one on the next.
    clickPill(document, 'comparePieLayout', 'Array');
    const rows = new Set(drawn.compareCategoriesPies.map((pie) => pie.domain.y.join()));
    assert.equal(rows.size, 2);
    categoryPiesWidth = 0;
  });

  it('gives each picked crime of the mix matrix its share against a gray rest', () => {
    const { note } = setUp();
    clickPill(document, 'groupPills', 'Violent');
    clickPill(document, 'categoryPills', 'Burglary');
    clickPill(document, 'compareView', 'Pies');
    clickPill(document, 'comparePieLayout', 'Matrix');
    const pies = drawn.compareMixPies;
    assert.equal(pies.length, 6);
    const [violent, burglary] = pies;
    assert.deepEqual(violent.labels, ['Violent', 'Rest of the picked crimes']);
    // Three Violent categories and one Burglary, at 14 offenses each.
    assert.deepEqual(violent.values, [42, 14]);
    assert.deepEqual(burglary.values, [14, 42]);
    assert.deepEqual(violent.text, ['75%', '']);
    assert.equal(violent.marker.colors[1], display.themeColors().grid);
    const rest = card('compareMixPies', 0, 1);
    assert.deepEqual([rest.title, rest.subtitle, rest.value], ['Rest of the picked crimes', 'Los Angeles', '25.0%']);
    assert.match(note('compareMixNote'), /the gray rest is the other picked crimes/);
  });

  it('sorts each city\'s bars in a panel of its own, least or greatest first', () => {
    const { layouts, note } = setUp();
    data.dailyCounts.push(...EXTRA);
    clickPill(document, 'compareBarSort', 'Greatest first');
    const [la, sd, sf] = drawn.compareCategories;
    assert.deepEqual([la.yaxis, sd.yaxis, sf.yaxis], ['y', 'y2', 'y3']);
    assert.equal(la.y[0], 'Theft');
    assert.equal(la.x[0], 34);
    assert.equal(sd.y[0], 'Robbery');
    // San Francisco's categories are all equal, so they keep the display order.
    assert.deepEqual(sf.y, CATEGORIES.filter((entry) => entry.group !== 'Non-Crime').map((entry) => entry.category));
    assert.deepEqual(layouts.compareCategories.yaxis.categoryarray, la.y);
    assert.deepEqual(layouts.compareCategories.yaxis2.categoryarray, sd.y);
    assert.deepEqual(layouts.compareCategories.annotations.map((label) => label.text),
      ['<b>Los Angeles</b>', '<b>San Diego</b>', '<b>San Francisco</b>']);
    // Colors follow the crime, so Theft has one color in every panel.
    assert.equal(la.marker.color[0], sf.marker.color[sf.y.indexOf('Theft')]);
    assert.match(note('compareCategoriesNote'), /own panel with its categories greatest first/);
    assert.doesNotMatch(note('compareCategoriesNote'), /shared display order/);
    const theft = card('compareCategories', 0, 0);
    assert.deepEqual([theft.title, theft.subtitle, theft.value], ['Los Angeles', 'Theft', '34']);

    // The Crime mix ranks its shares per city too, without the stacked bars' larger corners.
    const [laMix] = drawn.compareMix;
    assert.equal(laMix.y[0], 'Property');
    assert.ok(laMix.x[0] > laMix.x[1]);
    assert.equal(document.getElementById('compareMix').classList.contains('is-stacked'), false);
    assert.match(note('compareMixNote'), /as shares greatest first, so each panel has its own order/);

    clickPill(document, 'compareBarSort', 'Least first');
    assert.equal(drawn.compareCategories[0].y.at(-1), 'Theft');
    assert.equal(drawn.compareCategories[1].y.at(-1), 'Robbery');
    data.dailyCounts.splice(-EXTRA.length);
    clickPill(document, 'compareBarSort', 'Display order');
    assert.equal(document.getElementById('compareMix').classList.contains('is-stacked'), true);
  });

  it('stands the bars up when Vertical is picked, sorted or not', () => {
    const { layouts } = setUp();
    clickPill(document, 'compareBarDirection', 'Vertical');
    const [la] = drawn.compareCategories;
    assert.equal(la.orientation, 'v');
    assert.equal(la.x[0], 'Robbery');
    assert.equal(la.y[0], 14);
    const [violent] = drawn.compareMix;
    assert.equal(violent.orientation, 'v');
    assert.deepEqual(violent.x, ['Los Angeles', 'San Diego', 'San Francisco']);
    assert.equal(violent.textangle, 0);
    assert.deepEqual(layouts.compareMix.yaxis.range, [0, 100]);

    clickPill(document, 'compareBarSort', 'Greatest first');
    const panels = drawn.compareCategories;
    assert.deepEqual(panels.map((trace) => [trace.orientation, trace.xaxis, trace.yaxis]),
      [['v', 'x', 'y'], ['v', 'x2', 'y2'], ['v', 'x3', 'y3']]);
    assert.equal(layouts.compareCategories.xaxis2.anchor, 'y2');
    // Every panel shares one value scale.
    assert.deepEqual(layouts.compareCategories.yaxis.range, layouts.compareCategories.yaxis3.range);
  });

  it('picks white ink for a dark fill and near-black for a pale one', () => {
    assert.equal(display.inkOn('#0d366b'), '#ffffff');
    assert.equal(display.inkOn('#f5f0e0'), '#111827');
  });
});
