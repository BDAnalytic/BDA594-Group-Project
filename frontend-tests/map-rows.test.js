import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

import { maps } from './helpers/leaflet-stub.js';
import { clickPill, loadPage } from './helpers/page.js';
import { FRONTEND } from './helpers/paths.js';

// The real category list, so the selection items are the real groups: All is 5 items.
const CATEGORIES = JSON.parse(readFileSync(join(FRONTEND, 'data', 'crime_categories.json'), 'utf8'));
const CITIES = {
  LA: { city: 'LA', name: 'Los Angeles', first_date: '2025-01-01', last_date: '2025-01-31', bounds: [[33.7, -118.7], [34.3, -118.1]] },
  SD: { city: 'SD', name: 'San Diego', first_date: '2025-01-01', last_date: '2025-01-31', bounds: [[32.5, -117.3], [33.1, -116.9]] },
  SF: { city: 'SF', name: 'San Francisco', first_date: '2025-01-01', last_date: '2025-01-31', bounds: [[37.7, -122.5], [37.8, -122.3]] },
};
const ZIPS = { SD: ['92101', '92102', '92103'], SF: ['94110', '94103'] };
const AREAS = ['Central', 'Hollywood', 'Rampart'];
const MONTH = '2025-01';

/** One month of counts: a ZIP's or area's count for a category is its 1-based position times the category's order. */
function makeData() {
  const zipMonthly = [];
  for (const [city, zips] of Object.entries(ZIPS)) {
    zips.forEach((zip, i) => {
      for (const { category, order } of CATEGORIES) zipMonthly.push({ city, month: MONTH, zip, category, count: (i + 1) * order });
    });
  }
  const divisionMonthly = [];
  AREAS.forEach((division, i) => {
    for (const { category, order } of CATEGORIES) divisionMonthly.push({ city: 'LA', month: MONTH, division, category, count: (i + 1) * order * 2 });
  });
  return {
    cities: CITIES,
    categories: CATEGORIES,
    groupOf: Object.fromEntries(CATEGORIES.map((entry) => [entry.category, entry.group])),
    metadata: { cities: Object.values(CITIES), shared_window_start: '2025-01-01' },
    zipMonthly,
    divisionMonthly,
    zipShapes: {
      features: Object.entries(ZIPS).flatMap(([city, zips]) => zips.map((zip) => ({ properties: { ZIP_CODE: zip, PO_NAME: city, city } }))),
    },
    lapdDivisions: { features: AREAS.map((area) => ({ properties: { area_name: area, area_full_name: area, bureau: 'Central' } })) },
    sfDistricts: { features: [] },
    socio: {},
    areaSocio: {},
    populations: { LA: { 2025: 100000 }, SD: { 2025: 100000 }, SF: { 2025: 100000 } },
  };
}

/** The expected count of the categories in `names` for the city's ZIP or area at `position` (1-based). */
function expectedCount(city, position, names) {
  const orders = CATEGORIES.filter((entry) => names.includes(entry.category)).reduce((total, entry) => total + entry.order, 0);
  return position * orders * (city === 'LA' ? 2 : 1);
}

function categoriesOf(itemName) {
  const inGroup = CATEGORIES.filter((entry) => entry.group === itemName).map((entry) => entry.category);
  return inGroup.length ? inGroup : [itemName];
}

/** Every count a row pools for an item over the visible cities, LA areas first, then SD and SF ZIPs. */
function pooledCounts(itemName, cities) {
  const names = categoriesOf(itemName);
  return cities.flatMap((city) => {
    const places = city === 'LA' ? AREAS : ZIPS[city];
    return places.map((_, i) => expectedCount(city, i + 1, names));
  });
}

const { document } = loadPage();
const data = makeData();
const { filters, setUpFilterBar } = await import(pathToFileURL(join(FRONTEND, 'dashboard/filters.js')).href);
const { MAX_MAP_ROWS, MIN_MAP_ROWS, quantileBreaks, renderMap, setUpMap } = await import(pathToFileURL(join(FRONTEND, 'dashboard/map.js')).href);
setUpFilterBar(data, () => renderMap(data));
setUpMap(data);
renderMap(data);

const scaleToggle = () => document.getElementById('mapScaleToggle');
const note = () => document.getElementById('mapNote').textContent;
const rowSections = () => [...document.querySelectorAll('#mapRows .map-row')];
const shownRows = () => rowSections().filter((section) => !section.hidden);
const panelsOf = (section) => [...section.querySelectorAll('.map-city')];
const mapOf = (panel) => maps.find((created) => created.container === panel.querySelector('.map-chart'));
const shadedFeatures = (panel) => [...mapOf(panel).layers].find((layer) => layer.interactive).features;
/** A legend's rows as [range, swatch color], the color being `city`'s where the legend has several. */
const legendOf = (container, city = 'LA') => [...container.querySelectorAll('.map-legend > div')].map((row) => {
  const swatch = row.querySelector(`.legend-swatch[data-city="${city}"]`) ?? row.querySelector('.legend-swatch');
  return [row.textContent, swatch.getAttribute('style').match(/--swatch:(#\w+)/)[1]];
});

/** The legend ranges a row with these pooled counts should show. */
function expectedRanges(counts) {
  const breaks = quantileBreaks(counts, 7);
  const bounds = [Math.min(...counts), ...breaks, Math.max(...counts)];
  return bounds.slice(0, -1).map((low, i) => `${low.toLocaleString('en-US')} – ${bounds[i + 1].toLocaleString('en-US')}`);
}

/** Back to the start: every city on, the scale shared, All picked. */
function setUp() {
  for (const code of Object.keys(CITIES)) {
    const pill = [...document.querySelectorAll('#cityToggles button')].find((button) => button.dataset.city === code);
    if (pill.getAttribute('aria-pressed') !== 'true') pill.click();
  }
  clickPill(document, 'groupPills', 'All');
  if (scaleToggle().getAttribute('aria-pressed') === 'true') scaleToggle().click();
}

/** Picks Violent and Burglary, two items, and with `three`, Vehicle too. */
function pickCrimes({ three = false } = {}) {
  clickPill(document, 'groupPills', 'Violent');
  clickPill(document, 'categoryPills', 'Burglary');
  if (three) clickPill(document, 'groupPills', 'Vehicle');
}

/** Turns cities on or off with their filter-bar toggles so that exactly `cities` are on. */
function showCities(cities) {
  for (const button of document.querySelectorAll('#cityToggles button')) {
    const on = button.getAttribute('aria-pressed') === 'true';
    if (on !== cities.includes(button.dataset.city)) button.click();
  }
}

/**
 * Checks the shown per-crime rows against `items` and `cities`: one row per item in that order,
 * titled for it, with a panel per city in combined-row order, only the toggled ones showing. Every
 * showing panel's hover cards count the row's item alone, the legend has the quantile ranges pooled
 * over the row's showing panels, and each area's fill is the legend swatch of its count's class.
 */
function assertRows(items, cities) {
  const shown = shownRows();
  assert.deepEqual(shown.map((section) => section.dataset.item), items);
  assert.deepEqual(shown.map((section) => section.querySelector('.map-row-title').textContent), items);
  for (const section of shown) {
    const item = section.dataset.item;
    const panels = panelsOf(section);
    assert.deepEqual(panels.map((panel) => [panel.dataset.city, panel.hidden]), ['LA', 'SD', 'SF'].map((code) => [code, !cities.includes(code)]), item);
    assert.deepEqual(panels.map((panel) => panel.querySelector('.map-city-title').textContent), ['Los Angeles', 'San Diego', 'San Francisco']);
    assert.equal(section.querySelector('.map-grid').style.getPropertyValue('--cities'), String(cities.length), item);

    const counts = pooledCounts(item, cities);
    const legend = legendOf(section);
    assert.deepEqual(legend.map(([range]) => range), expectedRanges(counts), item);
    const breaks = quantileBreaks(counts, 7);
    const names = categoriesOf(item);
    for (const panel of panels.filter((candidate) => !candidate.hidden)) {
      const city = panel.dataset.city;
      const places = city === 'LA' ? AREAS : ZIPS[city];
      const features = shadedFeatures(panel);
      assert.equal(features.length, places.length, `${item} ${city}`);
      const shades = legendOf(section, city);
      for (const { feature, style, tooltip } of features) {
        const place = city === 'LA' ? feature.properties.area_name : feature.properties.ZIP_CODE;
        const count = expectedCount(city, places.indexOf(place) + 1, names);
        assert.match(tooltip, new RegExp(`Offenses: ${count.toLocaleString('en-US')}( · |$)`), `${item} ${city} ${place}`);
        const classIndex = breaks.filter((bound) => count >= bound).length;
        assert.equal(style.fillColor, shades[classIndex][1], `${item} ${city} ${place} shade`);
      }
    }
  }
}

// Each selection's clicks from All, and the rows it gives: whole groups first, then categories.
const SELECTIONS = [
  { clicks: [['groupPills', 'Violent'], ['categoryPills', 'Burglary']], items: ['Violent', 'Burglary'] },
  { clicks: [['groupPills', 'Violent'], ['categoryPills', 'Burglary'], ['groupPills', 'Vehicle']], items: ['Violent', 'Vehicle', 'Burglary'] },
];
const CITY_SETS = [['LA', 'SD', 'SF'], ['LA']];

describe('Per-crime map rows', () => {
  // Runs first, so it sees the page's own starting state.
  it('are not drawn with All picked, or with one crime, and have no control of their own', () => {
    assert.equal(document.getElementById('mapRowsToggle'), null);
    assert.deepEqual(rowSections(), []);
    clickPill(document, 'groupPills', 'Violent');
    assert.equal(MIN_MAP_ROWS, 2);
    assert.deepEqual(rowSections(), []);
    assert.doesNotMatch(note(), /row/);
    assert.deepEqual(panelsOf(document.getElementById('mapGrid')).map((panel) => [panel.dataset.city, panel.hidden]),
      [['LA', false], ['SD', false], ['SF', false]]);
  });

  for (const cities of CITY_SETS) {
    for (const { clicks, items } of SELECTIONS) {
      it(`appear by themselves, ${items.length} rows (${items.join(', ')}) for ${cities.join(', ')}: counts, breaks and visibility`, () => {
        setUp();
        showCities(cities);
        for (const [id, label] of clicks) clickPill(document, id, label);
        assertRows(items, cities);
        assert.match(note(), /each crime has a row with a scale of its own: a shade means the same value across a row, but not across rows or the top row\./);
        // The count-mode caveat about LAPD areas and ZIPs stays whenever two or more cities show.
        if (cities.length > 1) assert.match(note(), /Counts are not comparable across cities/);
      });
    }
  }

  it('shade each city in a color of its own, the same in the top row and every crime row, in both themes', () => {
    setUp();
    pickCrimes({ three: true });
    for (const theme of ['light', 'dark']) {
      document.documentElement.dataset.theme = theme;
      renderMap(data);
      // The darkest class of each legend, which the city's hue shows in.
      const darkest = (container) => ['LA', 'SD', 'SF'].map((city) => legendOf(container, city).at(-1)[1]);
      const top = darkest(document.getElementById('mapLegend'));
      assert.equal(new Set(top).size, 3, `${theme}: ${top.join(' ')}`);
      for (const row of shownRows()) assert.deepEqual(darkest(row), top, `${theme} ${row.dataset.item}`);
    }
    document.documentElement.dataset.theme = 'light';
    renderMap(data);
  });

  it('are hidden above three crimes, and come back as they were when the selection shrinks', () => {
    setUp();
    pickCrimes({ three: true });
    const before = shownRows();
    assert.equal(before.length, MAX_MAP_ROWS);
    // Rows are kept across tests, so earlier ones may have fitted these panels already.
    const fitsBefore = before.flatMap(panelsOf).map((panel) => mapOf(panel).fits);
    assert.ok(fitsBefore.every((fits) => fits >= 1));

    clickPill(document, 'categoryPills', 'Theft');
    assert.deepEqual(shownRows(), []);
    assert.deepEqual(rowSections().filter((section) => before.includes(section)), before);

    // Back to three items: the same rows show again, without refitting their panels.
    clickPill(document, 'categoryPills', 'Theft');
    assert.deepEqual(shownRows(), before);
    assert.deepEqual(before.flatMap(panelsOf).map((panel) => mapOf(panel).fits), fitsBefore);
  });

  it('follow the city toggles while showing, re-pooling each row over the panels left and refitting them', () => {
    setUp();
    pickCrimes();
    assertRows(['Violent', 'Burglary'], ['LA', 'SD', 'SF']);
    const laFitsBefore = shownRows().map((section) => mapOf(panelsOf(section)[0]).fits);
    const combinedLa = panelsOf(document.getElementById('mapGrid'))[0];
    const combinedFitsBefore = mapOf(combinedLa).fits;
    clickPill(document, 'cityToggles', 'San Diego');
    clickPill(document, 'cityToggles', 'San Francisco');
    assertRows(['Violent', 'Burglary'], ['LA']);
    // Each change in the number of panels refits the ones that remain, as in the combined row.
    shownRows().forEach((section, r) => assert.equal(mapOf(panelsOf(section)[0]).fits, laFitsBefore[r] + 2));
    assert.equal(mapOf(combinedLa).fits, combinedFitsBefore + 2);
  });
});

describe('Per-city map scale', () => {
  /** A city's counts for the categories in `names`, in its places' order. */
  const cityCounts = (city, names) => (city === 'LA' ? AREAS : ZIPS[city]).map((_, i) => expectedCount(city, i + 1, names));

  /** Checks each showing panel in `container` against a legend and shades of its own city's counts. */
  function assertOwnScales(container, names) {
    for (const panel of panelsOf(container).filter((candidate) => !candidate.hidden)) {
      const city = panel.dataset.city;
      const counts = cityCounts(city, names);
      const legend = legendOf(panel, city);
      assert.deepEqual(legend.map(([range]) => range), expectedRanges(counts), city);
      const breaks = quantileBreaks(counts, 7);
      const places = city === 'LA' ? AREAS : ZIPS[city];
      for (const { feature, style } of shadedFeatures(panel)) {
        const place = city === 'LA' ? feature.properties.area_name : feature.properties.ZIP_CODE;
        const count = expectedCount(city, places.indexOf(place) + 1, names);
        assert.equal(style.fillColor, legend[breaks.filter((bound) => count >= bound).length][1], `${city} ${place}`);
      }
    }
  }

  it('starts off, with one shared legend and none on the panels', () => {
    setUp();
    assert.equal(scaleToggle().getAttribute('aria-pressed'), 'false');
    assert.equal(scaleToggle().disabled, false);
    assert.ok(legendOf(document.getElementById('mapLegend')).length > 0);
    for (const panel of panelsOf(document.getElementById('mapGrid'))) assert.equal(panel.querySelector('.map-city-legend').innerHTML, '');
  });

  it('gives each city its own scale and legend in place of the shared one, and says so', () => {
    setUp();
    scaleToggle().click();
    assert.equal(scaleToggle().getAttribute('aria-pressed'), 'true');
    assert.equal(document.getElementById('mapLegend').innerHTML, '');
    assertOwnScales(document.getElementById('mapGrid'), filters.categories);
    // The cities differ, so their scales do: LA's areas count twice as much as a ZIP in the same place.
    const [la, sd] = panelsOf(document.getElementById('mapGrid')).map((panel) => legendOf(panel).map(([range]) => range));
    assert.notDeepEqual(la, sd);
    assert.match(note(), /Each city has its own scale and legend/);
    assert.doesNotMatch(note(), /Counts are not comparable across cities/);
  });

  it('works with the per-crime rows: each map gets its own scale', () => {
    setUp();
    pickCrimes();
    scaleToggle().click();
    for (const section of shownRows()) {
      assert.equal(section.querySelector(':scope > .map-legend').innerHTML, '', section.dataset.item);
      assertOwnScales(section, categoriesOf(section.dataset.item));
    }
    assert.match(note(), /each crime has a row of its own, and each of its maps its own scale\./);
  });

  it('goes back to the shared scale when turned off, clearing the panels\' legends', () => {
    setUp();
    scaleToggle().click();
    scaleToggle().click();
    assert.equal(scaleToggle().getAttribute('aria-pressed'), 'false');
    assert.ok(legendOf(document.getElementById('mapLegend')).length > 0);
    for (const panel of panelsOf(document.getElementById('mapGrid'))) assert.equal(panel.querySelector('.map-city-legend').innerHTML, '');
    assert.doesNotMatch(note(), /its own scale/);
  });

  it('keeps a city alone on the map on its own scale, without the comparison note', () => {
    setUp();
    showCities(['SD']);
    scaleToggle().click();
    assertOwnScales(document.getElementById('mapGrid'), filters.categories);
    assert.doesNotMatch(note(), /Each city has its own scale/);
  });
});
