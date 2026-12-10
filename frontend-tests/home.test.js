import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, describe, it } from 'node:test';

import { importFrontend, loadPage } from './helpers/page.js';
import { FRONTEND } from './helpers/paths.js';

const { document } = loadPage('index.html');
const requested = [];
globalThis.fetch = async (url) => {
  requested.push(url);
  const text = readFileSync(join(FRONTEND, url), 'utf8');
  return { ok: true, text: async () => text, json: async () => JSON.parse(text) };
};
const home = await importFrontend('home/home.js');

// Two cities whose dates overlap on January 2 to 4, 2025.
const CITIES = [
  { city: 'LA', name: 'Los Angeles', first_date: '2025-01-01', last_date: '2025-01-04' },
  { city: 'SD', name: 'San Diego', first_date: '2025-01-02', last_date: '2025-01-05' },
];
const RANGE = { start: '2025-01-02', end: '2025-01-04' };
const PICKED = new Set(['Robbery', 'Burglary']);

describe('the home page findings', () => {
  it('keeps the categories every city records fully, without Society, Other or Non-Crime', () => {
    const categories = [
      { category: 'Robbery', group: 'Violent' },
      { category: 'Burglary', group: 'Property' },
      { category: 'Drugs', group: 'Society' },
      { category: 'All Other', group: 'Other' },
      { category: 'Non-Criminal', group: 'Non-Crime' },
    ];
    const { names, groups } = home.comparableCategories(categories);
    assert.deepEqual([...names], ['Robbery', 'Burglary']);
    assert.deepEqual(groups, ['Violent', 'Property']);
  });

  it('uses the dates every city covers', () => {
    assert.deepEqual(home.sharedRange(CITIES), RANGE);
  });

  it('ranks the cities by offenses per 100,000 residents over the shared dates', () => {
    const data = {
      cities: CITIES,
      populations: { LA: { 2025: 1000 }, SD: { 2025: 100 } },
      dailyCounts: [
        { city: 'LA', date: '2025-01-01', category: 'Robbery', count: 100 },
        { city: 'LA', date: '2025-01-02', category: 'Robbery', count: 2 },
        { city: 'LA', date: '2025-01-03', category: 'Burglary', count: 3 },
        { city: 'LA', date: '2025-01-03', category: 'Drugs', count: 50 },
        { city: 'SD', date: '2025-01-04', category: 'Robbery', count: 1 },
        { city: 'SD', date: '2025-01-05', category: 'Robbery', count: 9 },
      ],
    };
    assert.deepEqual(home.cityRates(data, RANGE, PICKED), [
      { city: 'SD', name: 'San Diego', rate: 1000 },
      { city: 'LA', name: 'Los Angeles', rate: 500 },
    ]);
  });

  it('counts days without offenses as 0 for the median and finds each city\'s busiest day', () => {
    const data = {
      cities: CITIES,
      dailyCounts: [
        { city: 'LA', date: '2025-01-02', category: 'Robbery', count: 2 },
        { city: 'LA', date: '2025-01-03', category: 'Burglary', count: 3 },
        { city: 'SD', date: '2025-01-04', category: 'Robbery', count: 1 },
        { city: 'SD', date: '2025-01-05', category: 'Robbery', count: 9 },
      ],
    };
    assert.deepEqual(home.typicalDays(data, RANGE, PICKED), [
      { city: 'LA', name: 'Los Angeles', median: 2, peak: 3, peakDate: '2025-01-03' },
      { city: 'SD', name: 'San Diego', median: 0, peak: 1, peakDate: '2025-01-04' },
    ]);
  });

  it('counts offenses per LAPD area for Los Angeles and per ZIP elsewhere, by crime group', () => {
    const data = {
      cities: CITIES,
      groupOf: { Robbery: 'Violent', Burglary: 'Property', Drugs: 'Society' },
      divisionMonthly: [
        { city: 'LA', month: '2025-01', division: 'Central', category: 'Robbery', count: 5 },
        { city: 'LA', month: '2025-01', division: 'Central', category: 'Drugs', count: 100 },
        { city: 'LA', month: '2025-01', division: 'Hollywood', category: 'Burglary', count: 3 },
        { city: 'LA', month: '2025-02', division: 'Hollywood', category: 'Robbery', count: 50 },
        // San Francisco has a Central district too; it is not LA's Central area.
        { city: 'SF', month: '2025-01', division: 'Central', category: 'Robbery', count: 70 },
      ],
      zipMonthly: [
        { city: 'LA', month: '2025-01', zip: null, category: 'Robbery', count: 500 },
        { city: 'SD', month: '2025-01', zip: '92101', category: 'Robbery', count: 4 },
        { city: 'SD', month: '2025-01', zip: null, category: 'Robbery', count: 10 },
        { city: 'SD', month: '2025-01', zip: '92102', category: 'Burglary', count: 6 },
      ],
    };
    const offenses = home.areaOffenses(data, RANGE, PICKED);
    assert.deepEqual([...offenses.LA], [['Central', { total: 5, groups: { Violent: 5 } }], ['Hollywood', { total: 3, groups: { Property: 3 } }]]);
    assert.deepEqual([...offenses.SD], [['92101', { total: 4, groups: { Violent: 4 } }], ['92102', { total: 6, groups: { Property: 6 } }]]);
    assert.deepEqual(home.busiestAreas(data, offenses), [
      { city: 'LA', name: 'Los Angeles', area: 'Central', label: 'Central area', count: 5, share: 5 / 8, groups: { Violent: 5 } },
      { city: 'SD', name: 'San Diego', area: '92102', label: 'ZIP 92102', count: 6, share: 6 / 10, groups: { Property: 6 } },
    ]);
    const labels = home.busiestAreas(data, offenses, { SD: { 92102: 'Golden Hill / Sherman Heights' } }).map((entry) => entry.label);
    assert.deepEqual(labels, ['Central area', 'ZIP 92102 · Golden Hill / Sherman Heights']);
  });

  it('combines areas: summed counts and size, poverty from areas with counts, income weighted by residents', () => {
    const rows = [
      { area: 'A', population: 1000, below_poverty: 100, median_household_income: 50000, square_miles: 2 },
      { area: 'B', population: 3000, below_poverty: null, median_household_income: 90000, square_miles: 1 },
      { area: 'C', population: 0, below_poverty: 0, median_household_income: null, square_miles: 5 },
    ];
    const offenses = new Map([
      ['A', { total: 10, groups: { Violent: 10 } }],
      ['B', { total: 30, groups: { Violent: 10, Property: 20 } }],
      ['C', { total: 5, groups: { Violent: 5 } }],
    ]);
    assert.deepEqual(home.combineAreas(rows, offenses), {
      population: 4000,
      density: 4000 / 3,   // C has no residents, so its size doesn't count
      povertyRate: 10,     // only A has a poverty count
      income: 80000,       // (50,000 × 1,000 + 90,000 × 3,000) / 4,000
      perThousand: 10,
      groups: { Violent: 20, Property: 20 },
      offenses: 40,
    });
  });

  it('compares offense rates in the highest- and lowest-poverty quarters, leaving out small or unmeasured areas', () => {
    const area = (name, povertyRate, population, total) => ({
      row: { area: name, population, below_poverty: null, median_household_income: null, square_miles: 1, poverty_rate: povertyRate },
      offenses: [name, { total, groups: { Violent: total } }],
    });
    const areas = [
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((rate) => area(`P${rate}`, rate, 1000, [1, 1, 2, 2, 3, 3, 4, 6][rate - 1])),
      area('Tiny', 50, 500, 100),
      area('Unmeasured', null, 5000, 100),
    ];
    const offenses = new Map(areas.map((entry) => entry.offenses));
    const rows = areas.map((entry) => entry.row);
    assert.deepEqual(home.povertyQuarters(rows, offenses), { low: 1, high: 5, lowBelow: 2, highAbove: 7, ratio: 5 });
    assert.equal(home.povertyQuarters(rows.slice(0, 3), offenses), null);
  });
});

describe('the home page on the checked-in data', () => {
  before(() => home.ready);
  const text = (id) => document.getElementById(id).textContent;
  const cityNames = (id) => [...document.querySelectorAll(`#${id} .finding-city-name`)].map((name) => name.textContent);

  it('loads without errors and skips the map shapes and the files only the dashboard needs', () => {
    assert.match(text('status'), /^Data exported \d{4}-\d{2}-\d{2} from crime\.db built \d{4}-\d{2}-\d{2}\.$/);
    const skipped = requested.filter((url) => url !== 'data/county_outlines.geojson');
    assert.ok(skipped.every((url) => !/geojson|hourly|socioeconomic/.test(url)), requested.join(', '));
  });

  it('fills each card with an answer and a line per city, rates highest first', () => {
    for (const id of ['compareAnswer', 'statisticsAnswer', 'mapAnswer', 'povertyAnswer']) assert.ok(text(id).length > 20, id);
    assert.equal(cityNames('compareCities').length, 3);
    const rates = [...document.querySelectorAll('#compareCities .finding-city-value')].map((value) => Number(value.textContent.replaceAll(',', '')));
    assert.deepEqual(rates, [...rates].sort((a, b) => b - a));
    assert.match(text('compareAnswer'), new RegExp(`^${cityNames('compareCities')[0]} has the highest rate`));
    assert.deepEqual(cityNames('statisticsCities'), ['Los Angeles', 'San Diego', 'San Francisco']);
    assert.deepEqual(cityNames('mapCities'), ['Los Angeles', 'San Diego', 'San Francisco']);
    assert.match(text('mapCities'), /area.*ZIP \d{5} · \w.*ZIP \d{5} · \w/);
    assert.deepEqual(cityNames('povertyCities'), ['Los Angeles', 'San Diego', 'San Francisco']);
  });

  it('compares each busiest area with its city: density, poverty, income, offenses per resident and crime mix', () => {
    for (const item of document.querySelectorAll('#mapCities .finding-city')) {
      assert.match(item.style.getPropertyValue('--city'), /^#[0-9a-f]{6}$/, 'each line keeps its city color');
      const lines = [...item.querySelectorAll('.finding-city-detail')].map((line) => line.textContent);
      assert.equal(lines.length, 6, lines.join(' | '));
      assert.match(lines[0], /^[\d,]+ offenses, \d+\.\d% of the city's total$/);
      assert.match(lines[1], /^Population density (\d+% (higher|lower) than|about the same as) the city$/);
      assert.match(lines[2], /^Poverty \d+\.\d% \(city \d+\.\d%\)$/);
      assert.match(lines[3], /^Median household income \$[\d,.]+k \(city \$[\d,.]+k\)$/);
      assert.match(lines[4], /^[\d,]+ offenses per 1,000 residents \(city [\d,]+\)$/);
      assert.match(lines[5], /^(Violent|Property|Vehicle) crime \d+% of offenses \(city \d+%\)$/);
    }
    assert.match(text('mapAnswer'), /denser|more poverty/);
    assert.match(text('censusScope'), /^Census figures are \d{4} estimates by ZIP code/);
    assert.match(text('censusScope'), /don't show that density or poverty causes crime\.$/);
  });

  it('states which crimes and dates the findings cover', () => {
    assert.match(text('findingsScope'), /^Violent, Property and Vehicle crimes from Jan 1, 2020 to \w{3} \d{1,2}, \d{4}, the dates all three cities cover\./);
  });

  it('links each card to its dashboard tab', () => {
    const links = [...document.querySelectorAll('.finding-link')].map((link) => link.getAttribute('href'));
    const shared = 'crimes=Violent%2CProperty%2CVehicle&from=2020-01-01&to=2026-11-28';
    assert.deepEqual(links, [
      `dashboard.html?${shared}&measure=rate#compare`,
      `dashboard.html?${shared}#statistics`,
      `dashboard.html?${shared}#correlation`,
      `dashboard.html?${shared}#map`,
    ], 'each link carries the crimes and dates the findings were worked out from');
  });

  it('opens in dark mode, names the switch in the toggle\'s tooltip, and recolors the city lines in light mode', () => {
    const lineColor = () => document.querySelector('#compareCities .finding-city').style.getPropertyValue('--city');
    const darkColor = lineColor();
    const toggle = document.getElementById('themeToggle');
    assert.equal(document.documentElement.dataset.theme, 'dark');
    assert.equal(toggle.dataset.tip, 'Switch to light mode');
    toggle.click();
    assert.equal(document.documentElement.dataset.theme, 'light');
    assert.equal(text('themeToggleText'), 'Dark mode');
    assert.equal(toggle.dataset.tip, 'Switch to dark mode');
    assert.notEqual(lineColor(), darkColor);
  });

  it('says what the findings cover before the findings, with the offenses, cities and days counted', async () => {
    const scope = document.querySelector('.home-scope');
    assert.ok(scope.compareDocumentPosition(document.querySelector('.home-findings')) & 4, 'the scope comes first');
    assert.equal(scope.querySelector('h2').textContent, 'What these findings cover');
    const figures = Object.fromEntries([...document.querySelectorAll('#homeScale div')].map((group) => [group.querySelector('dt').textContent, group.querySelector('dd').textContent]));
    assert.deepEqual(Object.keys(figures), ['offenses counted', 'cities', 'days covered']);
    assert.equal(figures.cities, '3');
    // Worked out again here, from the files: the shared dates and the three comparable groups.
    const read = (name) => JSON.parse(readFileSync(join(FRONTEND, 'data', name), 'utf8'));
    const metadata = read('metadata.json');
    const start = metadata.cities.map((city) => city.first_date).sort().at(-1);
    const end = metadata.cities.map((city) => city.last_date).sort()[0];
    const kept = new Set(read('crime_categories.json').filter((entry) => ['Violent', 'Property', 'Vehicle'].includes(entry.group)).map((entry) => entry.category));
    const daily = read('daily_counts.json');
    const rows = Array.isArray(daily) ? daily : daily.rows.map((row) => Object.fromEntries(daily.columns.map((column, index) => [column, row[index]])));
    const total = rows.filter((row) => row.date >= start && row.date <= end && kept.has(row.category)).reduce((sum, row) => sum + row.count, 0);
    assert.equal(figures['offenses counted'], total.toLocaleString('en-US'));
    const days = Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
    assert.equal(figures['days covered'], days.toLocaleString('en-US'));
  });

  it('puts the three short findings in one row of equal cards, and the Map finding below them', () => {
    const cards = [...document.querySelectorAll('.home-findings [data-card]')];
    assert.deepEqual(cards.map((card) => card.dataset.card), ['compare', 'statistics', 'poverty', 'map']);
    const row = [...document.querySelectorAll('#homeLeadTrack > [data-card]')].map((card) => card.dataset.card);
    assert.deepEqual(row, ['compare', 'statistics', 'poverty']);
    assert.ok(document.querySelector('[data-card="map"]').classList.contains('finding-card-wide'));
    assert.equal(document.querySelectorAll('.finding-card-featured').length, 0, 'no card is set apart from the others');
  });

  it('ends with links to the dashboard, the recommendations and the methodology', () => {
    const links = [...document.querySelectorAll('#homeNextLinks a')].map((link) => link.getAttribute('href'));
    assert.deepEqual(links, ['dashboard.html', 'recommendations.html', 'about.html#methodology']);
    for (const item of document.querySelectorAll('#homeNextLinks li')) assert.ok(item.querySelector('span').textContent.trim());
    assert.equal(document.getElementById('homeNext').getAttribute('aria-labelledby'), 'homeNextTitle');
  });
});
