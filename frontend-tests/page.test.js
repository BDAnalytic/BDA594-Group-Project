import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

import { maps } from './helpers/leaflet-stub.js';
import { clickPill, loadPage, mixedIn, pillsIn, pressedIn } from './helpers/page.js';
import { FRONTEND } from './helpers/paths.js';
import { dashboardStylesWithTokens } from './helpers/styles.js';

// The whole page on the checked-in data: app.js loads every file, then each tab is opened with
// all of Violent plus Burglary picked. Expected values are worked out here from the raw files.

const readData = (name) => JSON.parse(readFileSync(join(FRONTEND, 'data', name), 'utf8'));
const categories = readData('crime_categories.json');
const metadata = readData('metadata.json');
const dailyCounts = readData('daily_counts.json');
const hourlyCounts = readData('hourly_counts.json');
const zipMonthly = readData('zip_monthly.json');
const divisionMonthly = readData('division_monthly.json');

const PICKED = categories
  .filter((entry) => entry.group === 'Violent' || entry.category === 'Burglary')
  .map((entry) => entry.category);
const groupOf = Object.fromEntries(categories.map((entry) => [entry.category, entry.group]));
const CITY_NAMES = Object.fromEntries(metadata.cities.map((city) => [city.city, city.name]));
const START = metadata.cities.map((city) => city.first_date).sort()[0];
const END = metadata.cities.map((city) => city.last_date).sort().at(-1);
const MONTHS = { start: START.slice(0, 7), end: END.slice(0, 7) };

const format = (value) => value.toLocaleString('en-US', { maximumFractionDigits: 0 });
const sum = (values) => values.reduce((total, value) => total + value, 0);
const pickedRows = dailyCounts.filter((row) => PICKED.includes(row.category) && row.date >= START && row.date <= END);
const cityTotal = (code) => sum(pickedRows.filter((row) => row.city === code).map((row) => row.count));
const inMonths = (row) => row.month >= MONTHS.start && row.month <= MONTHS.end;
// The map's color scale has this many quantile classes.
const MAP_CLASSES = 7;
// 0 for Monday through 6 for Sunday.
const weekdayOf = (date) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

const drawn = {};
let document;
let mixWidth = 900;

/** Resolves once `ready()` returns something truthy, checking after each turn of the event loop. */
async function waitFor(ready) {
  for (let tries = 0; tries < 500; tries += 1) {
    if (ready()) return;
    await new Promise((resolve) => { setTimeout(resolve, 0); });
  }
  throw new Error('The page did not finish loading');
}

const note = (id) => document.getElementById(id).textContent;
const openTab = (name) => document.querySelector(`[role="tab"][data-tab="${name}"]`).click();

/** The shaded layer of a city's map panel, as recorded by the Leaflet stub. */
function shadedFeatures(code) {
  const panel = maps.find((created) => created.container.closest('[data-city]').dataset.city === code);
  return [...panel.layers].find((layer) => layer.interactive).features;
}

before(async () => {
  let window;
  ({ window, document } = loadPage());
  const styles = document.createElement('style');
  styles.textContent = dashboardStylesWithTokens();
  document.head.append(styles);
  window.matchMedia = () => ({ matches: false });
  // Like Plotly, keep the drawn layout on the element, and apply relayout updates to it.
  globalThis.Plotly = {
    react(element, traces, layout) {
      drawn[element.id] = { traces, layout };
      element.layout = layout;
    },
    relayout(element, update) { element.layout = { ...element.layout, ...update }; },
    Plots: { resize() {} },
  };
  // jsdom lays nothing out: the Crime mix chart is mixWidth wide while Compare shows, and 0 while it's hidden.
  Object.defineProperty(document.getElementById('compareMix'), 'clientWidth', {
    get: () => (document.getElementById('comparePanel').hidden ? 0 : mixWidth),
  });
  globalThis.fetch = async (url) => {
    const text = readFileSync(join(FRONTEND, url), 'utf8');
    return { ok: true, text: async () => text, json: async () => JSON.parse(text) };
  };
  await import(pathToFileURL(join(FRONTEND, 'dashboard/app.js')).href);
  await waitFor(() => note('status'));
  assert.doesNotMatch(note('status'), /Error/);

  clickPill(document, 'groupPills', 'Violent');
  clickPill(document, 'categoryPills', 'Burglary');
});

describe('the page with all of Violent plus Burglary picked', () => {
  it('presses Violent, half-presses Property, and styles the three pill states apart', () => {
    assert.deepEqual(pressedIn(document, 'groupPills'), ['Violent']);
    assert.deepEqual(mixedIn(document, 'groupPills'), ['Property']);
    assert.deepEqual(pressedIn(document, 'categoryPills'), PICKED);
    const background = (label) => {
      const pill = pillsIn(document, 'groupPills').find((candidate) => candidate.textContent === label);
      return document.defaultView.getComputedStyle(pill).backgroundColor;
    };
    assert.equal(new Set([background('Violent'), background('Property'), background('Vehicle')]).size, 3);
  });

  it('names the selection and its total in the header', () => {
    const header = note('dashboardMeta');
    assert.match(header, / · Violent \+ Burglary · /);
    assert.ok(header.endsWith(` · ${format(sum(pickedRows.map((row) => row.count)))} offenses`), header);
  });

  it('draws a Trends panel per city with a Violent line and a Burglary line in crime colors', () => {
    openTab('trends');
    const { traces, layout } = drawn.trendChart;
    const codes = Object.keys(CITY_NAMES);
    assert.deepEqual(traces.map((trace) => trace.name), codes.flatMap((code) => [`${CITY_NAMES[code]} · Violent`, `${CITY_NAMES[code]} · Burglary`]));
    for (const [i, code] of codes.entries()) {
      const [violent, burglary] = traces.slice(2 * i, 2 * i + 2);
      const cityRows = pickedRows.filter((row) => row.city === code);
      assert.equal(sum(violent.y), sum(cityRows.filter((row) => groupOf[row.category] === 'Violent').map((row) => row.count)), code);
      assert.equal(sum(burglary.y), sum(cityRows.filter((row) => row.category === 'Burglary').map((row) => row.count)), code);
      assert.equal(violent.yaxis, i === 0 ? 'y' : `y${i + 1}`);
      assert.equal(burglary.yaxis, violent.yaxis);
      // The page opens in dark mode, where each group's color already reaches 3:1 on the plot surface.
      assert.equal(violent.line.color, '#c98500');
      assert.equal(burglary.line.color, '#d55181');
    }
    assert.deepEqual(layout.annotations.map((label) => label.text), codes.map((code) => `<b>${CITY_NAMES[code]}</b>`));
    assert.match(note('trendNote'), /^Crimes shown: Violent \+ Burglary\./);
  });

  it('follows the selection on every Compare panel', () => {
    openTab('compare');
    const [laBars] = drawn.compareCategories.traces;
    assert.deepEqual(laBars.y, PICKED);
    const laByCategory = PICKED.map((category) => sum(pickedRows
      .filter((row) => row.city === 'LA' && row.category === category).map((row) => row.count)));
    assert.deepEqual(laBars.x, laByCategory);

    // The segments are the two selection items. Both are reliable for LA, so each is one trace with every city's share.
    const mix = drawn.compareMix.traces;
    assert.deepEqual(mix.map((trace) => trace.name), ['Violent', 'Burglary']);
    const segmentRows = {
      Violent: (row) => groupOf[row.category] === 'Violent',
      Burglary: (row) => row.category === 'Burglary',
    };
    for (const trace of mix) {
      assert.deepEqual(trace.y, Object.values(CITY_NAMES));
      for (const [i, code] of Object.keys(CITY_NAMES).entries()) {
        const segmentCount = sum(pickedRows.filter((row) => row.city === code && segmentRows[trace.name](row)).map((row) => row.count));
        const expected = (segmentCount * 100) / cityTotal(code);
        assert.ok(Math.abs(trace.x[i] - expected) < 1e-9, `${code} ${trace.name}: ${trace.x[i]} vs ${expected}`);
      }
    }

    // Hourly counts are by group, so Violent and all of Property count in full.
    const la = metadata.cities.find((city) => city.city === 'LA');
    const laDays = (Date.parse(la.last_date) - Date.parse(la.first_date)) / 86400000 + 1;
    const laHourly = sum(hourlyCounts
      .filter((row) => row.city === 'LA' && (row.group === 'Violent' || row.group === 'Property'))
      .map((row) => row.count));
    const [laHours] = drawn.compareHours.traces;
    assert.ok(Math.abs(sum(laHours.y) - laHourly / laDays) < 1e-6);
    assert.equal(laHours.line.dash, 'solid');
    assert.deepEqual(drawn.compareWeekdays.traces[0].marker.pattern.shape, Array(7).fill(''));

    // Each weekday bar is that weekday's picked offenses over the number of such days in the city's data window.
    const weekdays = drawn.compareWeekdays.traces;
    assert.deepEqual(weekdays.map((trace) => trace.name), Object.values(CITY_NAMES));
    for (const [i, code] of Object.keys(CITY_NAMES).entries()) {
      const city = metadata.cities.find((entry) => entry.city === code);
      const first = city.first_date > START ? city.first_date : START;
      const last = city.last_date < END ? city.last_date : END;
      const sums = Array(7).fill(0);
      const days = Array(7).fill(0);
      for (let time = Date.parse(first); time <= Date.parse(last); time += 86400000) {
        days[weekdayOf(new Date(time).toISOString().slice(0, 10))] += 1;
      }
      for (const row of pickedRows) {
        if (row.city === code && row.date >= first && row.date <= last) sums[weekdayOf(row.date)] += row.count;
      }
      const expected = sums.map((total, day) => total / days[day]);
      assert.equal(weekdays[i].y.length, 7, `${code} weekday count`);
      for (const [day, value] of weekdays[i].y.entries()) {
        assert.ok(Math.abs(value - expected[day]) < 1e-9, `${code} weekday ${day}: ${value} vs ${expected[day]}`);
      }
    }

    for (const id of ['compareCategoriesNote', 'compareMixNote', 'compareWeekdaysNote', 'compareHoursNote']) {
      assert.match(note(id), /^Crimes shown: Violent \+ Burglary\./, id);
    }
    assert.match(note('compareHoursNote'), /shows all Property offenses, not only the picked categories/);
    assert.doesNotMatch(note('compareMixNote'), /Every bar is all/);
    assert.equal(document.getElementById('filterNote').hidden, true);
  });

  it('shades every map panel and fills its tooltips, headed by the area name, from the picked categories', () => {
    openTab('map');
    // Every shaded feature on every panel, as { label, count, fill }, with its count from the raw files.
    const shaded = [];
    for (const code of ['SD', 'SF']) {
      const counts = {};
      for (const row of zipMonthly) {
        if (row.city === code && row.zip !== null && inMonths(row) && PICKED.includes(row.category)) {
          counts[row.zip] = (counts[row.zip] ?? 0) + row.count;
        }
      }
      const features = shadedFeatures(code);
      assert.ok(features.length > 0, code);
      for (const { feature, tooltip, style } of features) {
        const label = `${code} ZIP ${feature.properties.ZIP_CODE}`;
        const count = counts[feature.properties.ZIP_CODE] ?? 0;
        assert.match(tooltip, new RegExp(`Offenses: ${format(count)}<br>`), label);
        // The heading names the area: a neighborhood inside the city, the town elsewhere on its map.
        assert.ok(tooltip.startsWith(`<b>ZIP ${feature.properties.ZIP_CODE}</b> · `), label);
        shaded.push({ label, count, fill: style.fillColor });
      }
    }

    const areaCounts = {};
    for (const row of divisionMonthly) {
      if (row.city === 'LA' && inMonths(row) && PICKED.includes(row.category)) {
        areaCounts[row.division] = (areaCounts[row.division] ?? 0) + row.count;
      }
    }
    const areas = shadedFeatures('LA');
    assert.equal(areas.length, 21);
    for (const { feature, tooltip, style } of areas) {
      const label = `LA area ${feature.properties.area_name}`;
      const count = areaCounts[feature.properties.area_name] ?? 0;
      assert.match(tooltip, new RegExp(`Offenses: ${format(count)}<br>`), label);
      shaded.push({ label, count, fill: style.fillColor });
    }

    // One pooled scale of 7 quantile classes: each class's lower bound is the count at that
    // quantile of every panel's counts, skipping repeats and the minimum itself.
    const sorted = shaded.map(({ count }) => count).sort((a, b) => a - b);
    const lowerBounds = [];
    for (let i = 1; i < MAP_CLASSES; i += 1) lowerBounds.push(sorted[Math.floor((i * sorted.length) / MAP_CLASSES)]);
    const breaks = [...new Set(lowerBounds)].filter((bound) => bound > sorted[0]);
    const bounds = [sorted[0], ...breaks, sorted.at(-1)];

    const legendRows = [...document.querySelectorAll('#mapLegend div')];
    const expectedRanges = bounds.slice(0, -1).map((low, i) => `${format(low)} – ${format(bounds[i + 1])}`);
    assert.deepEqual(legendRows.map((row) => row.textContent), expectedRanges);
    const swatches = legendRows.map((row) => row.querySelector('.legend-swatch').getAttribute('style').match(/--swatch:(#\w+)/)[1]);
    assert.equal(new Set(swatches).size, swatches.length);

    for (const { label, count, fill } of shaded) {
      const classIndex = breaks.filter((bound) => count >= bound).length;
      assert.equal(fill, swatches[classIndex], `${label}: ${count}`);
    }
  });

  it('builds the Statistics cards and records table from the picked categories', () => {
    openTab('statistics');
    assert.match(note('statsTableCount'), new RegExp(`^Showing ${format(pickedRows.length)} filtered offense records`));
    const cards = [...document.querySelectorAll('.stats-kpi-card')].map((card) => card.textContent.replace(/\s+/g, ' '));
    assert.equal(cards.length, 3);
    for (const [i, code] of ['LA', 'SD', 'SF'].entries()) {
      assert.match(cards[i], new RegExp(`${format(cityTotal(code))} total offenses`), code);
    }
  });
});

describe('Crime mix boxed labels after a resize while Compare is hidden', () => {
  it('refits the boxes when the cached Compare tab is shown again', () => {
    // Society alone: LA's Society segments are striped, with boxed labels; Weapons is the narrow one.
    clickPill(document, 'groupPills', 'All');
    clickPill(document, 'groupPills', 'Society');
    const laSociety = dailyCounts.filter((row) => row.city === 'LA' && groupOf[row.category] === 'Society');
    const weaponsShare = (sum(laSociety.filter((row) => row.category === 'Weapons').map((row) => row.count)) * 100)
      / sum(laSociety.map((row) => row.count));
    const weaponsLabel = `${weaponsShare.toFixed(0)}%`;
    assert.equal(weaponsLabel, '6%');
    const boxedTexts = () => document.getElementById('compareMix').layout.annotations.map((label) => label.text);

    mixWidth = 900;
    openTab('compare');
    assert.ok(boxedTexts().includes(weaponsLabel), boxedTexts().join(' '));

    // Narrow the window while Trends shows: Compare's chart has no width, so nothing is refitted yet.
    openTab('trends');
    mixWidth = 270;
    document.defaultView.dispatchEvent(new document.defaultView.Event('resize'));
    assert.ok(document.getElementById('compareMix').layout.annotations.some((label) => label.text === weaponsLabel));

    // Showing Compare again, with no filter change, refits the boxes to the narrow chart: the 6% box
    // goes, while LA's widest segment still has room for its box.
    openTab('compare');
    assert.ok(!boxedTexts().includes(weaponsLabel), boxedTexts().join(' '));
    assert.ok(boxedTexts().length >= 1);
    const weapons = drawn.compareMix.traces.find((trace) => trace.name === 'Weapons' && trace.showlegend === false);
    assert.ok(Math.abs(weapons.x[0] - weaponsShare) < 1e-9);
    assert.match(weapons.hovertemplate, /^%\{y\}, Weapons: %\{x:\.1f\}%/);
  });
});

describe('the download buttons', () => {
  const labels = (selector) => [...document.querySelectorAll(selector)].map((button) => button.getAttribute('aria-label'));

  it('sit beside every chart heading, named after the figure', () => {
    assert.deepEqual(labels('[data-figure] + .figure-tools > .figure-download'), [
      'Download Offenses by category as PNG',
      'Download Crime mix as PNG',
      'Download Day of week as PNG',
      'Download Hour of day as PNG',
      'Download Daily offense distribution as PNG',
      'Download Cumulative concentration (Lorenz curve) as PNG',
      'Download Filtered offense records as PNG',
      'Download Offenses over time as PNG',
    ]);
  });

  it('come with every Correlation chart and every map panel', () => {
    openTab('correlation');
    openTab('map');
    const correlation = labels('#correlationCharts .correlation-head .figure-download');
    assert.equal(correlation.length, document.querySelectorAll('#correlationCharts .chart').length);
    assert.ok(correlation.every((label) => /^Download (Los Angeles|San Diego|San Francisco) as PNG$/.test(label)), correlation.join());
    for (const panel of document.querySelectorAll('#mapGrid .map-city')) {
      const title = panel.querySelector('.map-city-title').textContent;
      assert.deepEqual(labels(`#mapGrid [data-city="${panel.dataset.city}"] .figure-download`), [`Download ${title} as PNG`]);
    }
  });
});
