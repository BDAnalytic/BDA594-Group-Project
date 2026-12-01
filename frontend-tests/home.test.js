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
const home = await importFrontend('home.js');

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

  it('finds the busiest LAPD area for Los Angeles and the busiest ZIP elsewhere, skipping unknown areas', () => {
    const data = {
      cities: CITIES,
      divisionMonthly: [
        { city: 'LA', month: '2025-01', division: 'Central', category: 'Robbery', count: 5 },
        { city: 'LA', month: '2025-01', division: 'Central', category: 'Drugs', count: 100 },
        { city: 'LA', month: '2025-01', division: 'Hollywood', category: 'Burglary', count: 3 },
        { city: 'LA', month: '2025-02', division: 'Hollywood', category: 'Robbery', count: 50 },
      ],
      zipMonthly: [
        { city: 'LA', month: '2025-01', zip: null, category: 'Robbery', count: 500 },
        { city: 'SD', month: '2025-01', zip: '92101', category: 'Robbery', count: 4 },
        { city: 'SD', month: '2025-01', zip: null, category: 'Robbery', count: 10 },
        { city: 'SD', month: '2025-01', zip: '92102', category: 'Burglary', count: 6 },
      ],
    };
    assert.deepEqual(home.busiestAreas(data, RANGE, PICKED), [
      { city: 'LA', name: 'Los Angeles', area: 'Central area', count: 5, share: 5 / 8 },
      { city: 'SD', name: 'San Diego', area: 'ZIP 92102', count: 6, share: 6 / 10 },
    ]);
  });
});

describe('the home page on the checked-in data', () => {
  before(() => home.ready);
  const text = (id) => document.getElementById(id).textContent;
  const cityNames = (id) => [...document.querySelectorAll(`#${id} .finding-city-name`)].map((name) => name.textContent);

  it('loads without errors and skips the map shapes and the files only the dashboard needs', () => {
    assert.match(text('status'), /^Data exported \d{4}-\d{2}-\d{2} from crime\.db built \d{4}-\d{2}-\d{2}\.$/);
    assert.ok(requested.every((url) => !/geojson|hourly|socioeconomic/.test(url)), requested.join(', '));
  });

  it('fills each card with an answer and a line per city, rates highest first', () => {
    for (const id of ['compareAnswer', 'statisticsAnswer', 'mapAnswer']) assert.ok(text(id).length > 20, id);
    assert.equal(cityNames('compareCities').length, 3);
    const rates = [...document.querySelectorAll('#compareCities .finding-city-value')].map((value) => Number(value.textContent.replaceAll(',', '')));
    assert.deepEqual(rates, [...rates].sort((a, b) => b - a));
    assert.match(text('compareAnswer'), new RegExp(`^${cityNames('compareCities')[0]} has the highest rate`));
    assert.deepEqual(cityNames('statisticsCities'), ['Los Angeles', 'San Diego', 'San Francisco']);
    assert.deepEqual(cityNames('mapCities'), ['Los Angeles', 'San Diego', 'San Francisco']);
    assert.match(text('mapCities'), /area.*ZIP \d{5}.*ZIP \d{5}/);
  });

  it('states which crimes and dates the findings cover', () => {
    assert.match(text('findingsScope'), /^Violent, Property and Vehicle crimes from Jan 1, 2025 to \w{3} \d{1,2}, \d{4}, the dates all three cities cover\./);
  });

  it('links each card to its dashboard tab', () => {
    const links = [...document.querySelectorAll('.finding-link')].map((link) => link.getAttribute('href'));
    assert.deepEqual(links, ['dashboard.html#compare', 'dashboard.html#statistics', 'dashboard.html#map']);
  });

  it('opens in dark mode and recolors the city lines in light mode', () => {
    const lineColor = () => document.querySelector('#compareCities .finding-city').style.getPropertyValue('--city');
    const darkColor = lineColor();
    assert.equal(document.documentElement.dataset.theme, 'dark');
    document.getElementById('themeToggle').click();
    assert.equal(document.documentElement.dataset.theme, 'light');
    assert.equal(text('themeToggleText'), 'Dark mode');
    assert.notEqual(lineColor(), darkColor);
  });
});
