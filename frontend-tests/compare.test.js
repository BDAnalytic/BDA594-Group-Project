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
const { setUpFilterBar } = await import(pathToFileURL(join(FRONTEND, 'dashboard/filters.js')).href);
const { renderCompare, setUpCompare, weekdayIndexes } = await import(pathToFileURL(join(FRONTEND, 'dashboard/compare.js')).href);
setUpFilterBar(data, () => {});
setUpCompare(data);

/** Types a date into the filter bar's From or To box, as a user would. */
function typeDate(page, id, value) {
  const input = page.getElementById(id);
  input.value = value;
  input.dispatchEvent(new page.defaultView.Event('change', { bubbles: true }));
}

function setUp() {
  clickPill(document, 'groupPills', 'All');
  clickPill(document, 'compareWeekdayShow', 'Bars');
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
    assert.equal(drawn.compareHours[0].line.dash, 'dot');
    assert.match(note('compareHoursNote'), /LA's line is dotted because its Society numbers undercount/);
  });

  it('leaves out the hour note and LA marks when every picked group is whole and reliable', () => {
    const { document, drawn, render, note } = setUp();
    clickPill(document, 'groupPills', 'Violent');
    clickPill(document, 'groupPills', 'Property');
    render();
    assert.doesNotMatch(note('compareHoursNote'), /not only the picked categories/);
    assert.doesNotMatch(note('compareHoursNote'), /dotted/);
    assert.equal(drawn.compareHours[0].line.dash, 'solid');
    assert.deepEqual(drawn.compareWeekdays[0].marker.pattern.shape, ['', '', '', '', '', '', '']);
    assert.doesNotMatch(note('compareWeekdaysNote'), /striped/);
  });

  it('stripes LA weekday bars and names the groups when Society or Other is picked', () => {
    const { document, drawn, render, note } = setUp();
    clickPill(document, 'categoryPills', 'Weapons');
    clickPill(document, 'categoryPills', 'All Other');
    render();
    assert.deepEqual(drawn.compareWeekdays[0].marker.pattern.shape, ['/', '/', '/', '/', '/', '/', '/']);
    assert.deepEqual(drawn.compareWeekdays[1].marker.pattern.shape, ['', '', '', '', '', '', '']);
    assert.match(note('compareWeekdaysNote'), /striped because its Society and Other numbers undercount/);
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
    assert.doesNotMatch(note('compareMixNote'), /striped/);
    clickPill(document, 'categoryPills', 'Drugs');
    render();
    assert.match(note('compareMixNote'), /segments are striped/);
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

  it('stripes LA\'s segment for a Society item in an unlisted trace after the plain one', () => {
    const { document, render, drawn } = setUp();
    clickPill(document, 'groupPills', 'Violent');
    clickPill(document, 'categoryPills', 'Drugs');
    render();
    assert.deepEqual(drawn.compareMix.map((trace) => trace.name), ['Violent', 'Drugs', 'Drugs']);
    const [, plain, striped] = drawn.compareMix;
    assert.deepEqual(plain.x.map((share) => share === null), [true, false, false]);
    assert.deepEqual(striped.x.map((share) => share === null), [false, true, true]);
    assert.equal(striped.showlegend, false);
  });

  it('gives striped segments stripes that stand out at 3:1, and boxes their labels on the solid fill at 4.5:1', () => {
    const { document, render, drawn, layouts } = setUp();
    // Society alone splits into its categories, and LA's Society segments are all striped.
    clickPill(document, 'groupPills', 'Society');
    render();
    const striped = drawn.compareMix.filter((trace) => trace.showlegend === false);
    assert.deepEqual(striped.map((trace) => trace.name), ['Drugs', 'Weapons', 'Public Order']);
    const labels = layouts.compareMix.annotations;
    // One boxed label per striped LA segment, at the middle of each third of the bar.
    assert.deepEqual(labels.map((label) => [label.text, label.y, label.x.toFixed(2)]), [
      ['33%', 'Los Angeles', '16.67'], ['33%', 'Los Angeles', '50.00'], ['33%', 'Los Angeles', '83.33'],
    ]);
    striped.forEach((trace, i) => {
      const fill = trace.marker.color;
      const { fgcolor, fgopacity, shape } = trace.marker.pattern;
      assert.equal(shape[0], '/');
      // The label isn't drawn on the striped bar; its box has the segment's solid color behind it.
      assert.deepEqual(trace.text, ['', '', '']);
      assert.equal(labels[i].bgcolor, fill);
      assert.ok(contrast(labels[i].font.color, fill) >= 4.5, `${trace.name} label on its box`);
      // Plotly blends overlay stripes with the fill at fgopacity.
      const seenStripe = composite(fgcolor, fill, fgopacity);
      assert.ok(contrast(seenStripe, fill) >= 3, `${trace.name} stripes: ${contrast(seenStripe, fill).toFixed(2)}`);
    });
    // San Diego's and San Francisco's segments aren't striped and keep their labels on the bar.
    const plain = drawn.compareMix.filter((trace) => trace.showlegend !== false);
    assert.ok(plain.every((trace) => trace.text[0] === '' && trace.text[1] === '33%'));
  });

  it('makes the legend a static key, so a click can\'t restack the bars away from the boxed labels', () => {
    const { document, render, layouts } = setUp();
    clickPill(document, 'groupPills', 'Violent');
    clickPill(document, 'groupPills', 'Society');
    render();
    const { legend } = layouts.compareMix;
    assert.equal(legend.itemclick, false);
    assert.equal(legend.itemdoubleclick, false);
    // The boxed LA Society label sits in the middle of 50-100, past the Violent segment a legend click could hide.
    assert.equal(layouts.compareMix.annotations[0].x, 75);
  });

  it('shows a boxed label only when it fits its segment, and refits it on resize', () => {
    const { document, render, drawn, layouts } = setUp();
    // Extra LA Drugs and Public Order make LA's Weapons segment 14 of 224 offenses: 6.25%.
    data.dailyCounts.push(
      { city: 'LA', date: '2025-01-06', category: 'Drugs', count: 91 },
      { city: 'LA', date: '2025-01-06', category: 'Public Order', count: 91 },
    );
    clickPill(document, 'groupPills', 'Society');
    mixWidth = 320;
    render();
    // At 320 px the plot is about 180 px wide, so 6.25% is about 11 px: too narrow for a 21 px "6%" box.
    const texts = () => (document.getElementById('compareMix').layout.annotations ?? []).map((label) => label.text);
    assert.deepEqual(layouts.compareMix.annotations.map((label) => label.text), ['47%', '47%']);
    const weapons = drawn.compareMix.find((trace) => trace.name === 'Weapons' && trace.showlegend === false);
    assert.equal(weapons.x[0], 6.25);
    assert.match(weapons.hovertemplate, /%\{x:\.1f\}%/);

    const before = relayouts.length;
    mixWidth = 1200;
    window.dispatchEvent(new window.Event('resize'));
    assert.deepEqual(texts(), ['47%', '6%', '47%']);
    assert.equal(relayouts.length, before + 1);
    // Another resize that keeps the same labels doesn't redraw them.
    mixWidth = 1100;
    window.dispatchEvent(new window.Event('resize'));
    assert.equal(relayouts.length, before + 1);
    mixWidth = 320;
    window.dispatchEvent(new window.Event('resize'));
    assert.deepEqual(texts(), ['47%', '47%']);

    mixWidth = 800;
    data.dailyCounts.splice(-2, 2);
  });

  it('names only the undercounted groups LA has a segment for in the striping note', () => {
    const { document, render, note } = setUp();
    clickPill(document, 'groupPills', 'Society');
    render();
    assert.match(note('compareMixNote'), /LA's Society segments are striped/);
    clickPill(document, 'categoryPills', 'All Other');
    render();
    assert.match(note('compareMixNote'), /LA's Society and Other segments are striped/);

    // Only Drugs, and LA has none on the one day in range: other cities have bars, LA doesn't.
    const allRows = data.dailyCounts;
    data.dailyCounts = allRows.filter((row) => !(row.city === 'LA' && row.category === 'Drugs' && row.date === '2025-01-08'));
    clickPill(document, 'groupPills', 'All');
    clickPill(document, 'categoryPills', 'Drugs');
    typeDate(document, 'startDate', '2025-01-08');
    typeDate(document, 'endDate', '2025-01-08');
    render();
    assert.match(note('compareMixNote'), /Every bar is all Drugs/);
    assert.doesNotMatch(note('compareMixNote'), /striped/);
    // The filter bar still warns about the Society pick while LA is on.
    assert.equal(document.getElementById('filterNote').hidden, false);

    // No Drugs anywhere: no bars, and no striping note either.
    data.dailyCounts = allRows.filter((row) => !(row.category === 'Drugs' && row.date === '2025-01-08'));
    render();
    assert.match(note('compareMixNote'), /so there are no bars/);
    assert.doesNotMatch(note('compareMixNote'), /striped/);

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
    assert.deepEqual(layouts.compareMix.annotations, []);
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
    assert.equal(la.hovertemplate, '%{text}<extra></extra>');
    assert.equal(la.text[0][0], 'Los Angeles · Violent, Monday: 9.0 offenses per day, 233% of its average day');
    assert.equal(la.text[0][1], 'Los Angeles · Violent, Tuesday: 3.0 offenses per day, 78% of its average day');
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
    assert.equal(la.text[other][2],
      'Los Angeles · Other, Wednesday: 0.0 offenses per day. No index: this crime has no offenses in the date range, so its average day is 0.');
    // The other six weekdays never fall in the range, for every row.
    assert.equal(la.z[0][0], null);
    assert.equal(la.text[0][0], 'Los Angeles · Violent, Monday: no Mondays in the date range');
    assert.equal(la.text[other][6], 'Los Angeles · Other, Sunday: no Sundays in the date range');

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
    assert.equal(la.text[0][0],
      'Los Angeles · Violent, Monday: no data. The date range\'s Mondays fall outside the Los Angeles data, which runs Jan 6, 2025 – Jan 10, 2025.');
    assert.equal(la.text[0][1], 'Los Angeles · Violent, Tuesday: no Tuesdays in the date range');
    assert.equal(sd.text[0][0], 'San Diego · Violent, Monday: 3.0 offenses per day, 100% of its average day');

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
    assert.equal(drawn.compareWeekdays[1].text[0][2],
      'San Diego · Burglary, Wednesday: 0.07 offenses per 100,000 residents per day, 100% of its average day');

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
    assert.equal(sd.text[0][2], 'San Diego · Burglary, Wednesday: <0.01 offenses per 100,000 residents per day, 150% of its average day');
    assert.equal(sd.text[0][3], 'San Diego · Burglary, Thursday: 0.00 offenses per 100,000 residents per day, 0% of its average day');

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
