// Home page: one headline finding each from the Compare, Statistics and Map tabs, worked out from the
// dashboard's data over the dates all three cities cover, each linking to its tab.

import { PER_RESIDENTS, fetchData, populationFor, populationsByCity } from './data.js';
import { formatDate, formatNumber, joinNames, themeColors } from './display.js';
import { UNRELIABLE_LA_GROUPS } from './filters.js';
import { describe, fillZeroDays } from './statistics.js';

const elements = Object.fromEntries([
  'themeToggle', 'themeToggleText', 'status', 'findingsScope',
  'compareAnswer', 'compareCities', 'statisticsAnswer', 'statisticsCities', 'mapAnswer', 'mapCities',
].map((id) => [id, document.getElementById(id)]));

/**
 * The categories every city records fully: all but Non-Crime and the groups Los Angeles undercounts.
 * Returns the category names and the groups they belong to, in display order.
 */
export function comparableCategories(categories) {
  const excluded = new Set(['Non-Crime', ...UNRELIABLE_LA_GROUPS]);
  const kept = categories.filter((entry) => !excluded.has(entry.group));
  return { names: new Set(kept.map((entry) => entry.category)), groups: [...new Set(kept.map((entry) => entry.group))] };
}

/** The dates every city covers: the latest first date to the earliest last date. */
export function sharedRange(cities) {
  const start = cities.map((city) => city.first_date).sort().at(-1);
  const end = cities.map((city) => city.last_date).sort()[0];
  return { start, end };
}

function inRange(date, range) {
  return date >= range.start && date <= range.end;
}

/** Offenses per 100,000 residents over the range, per city, highest first: [{ city, name, rate }]. */
export function cityRates(data, range, picked) {
  const rates = Object.fromEntries(data.cities.map((city) => [city.city, 0]));
  for (const row of data.dailyCounts) {
    if (!(row.city in rates) || !inRange(row.date, range) || !picked.has(row.category)) continue;
    rates[row.city] += (row.count * PER_RESIDENTS) / populationFor(data, row.city, Number(row.date.slice(0, 4)));
  }
  const results = data.cities.map((city) => ({ city: city.city, name: city.name, rate: rates[city.city] }));
  return results.sort((a, b) => b.rate - a.rate);
}

/**
 * Each city's daily offenses over the range, days without any counted as 0:
 * [{ city, name, median, peak, peakDate }], in the cities' order. The earliest day wins a tie for the peak.
 */
export function typicalDays(data, range, picked) {
  return data.cities.map((city) => {
    const totals = new Map();
    for (const row of data.dailyCounts) {
      if (row.city !== city.city || !inRange(row.date, range) || !picked.has(row.category)) continue;
      totals.set(row.date, (totals.get(row.date) ?? 0) + row.count);
    }
    fillZeroDays(totals, range.start, range.end);
    const days = [...totals].sort(([a], [b]) => a.localeCompare(b));
    const [peakDate, peak] = days.reduce((best, day) => (day[1] > best[1] ? day : best));
    return { city: city.city, name: city.name, median: describe(days.map(([, count]) => count)).median, peak, peakDate };
  });
}

/**
 * Each city's area with the most offenses over the months the range touches, as the Map tab shades
 * them: LAPD areas for Los Angeles, ZIP codes elsewhere. [{ city, name, area, count, share }], where
 * share is the area's fraction of the city's offenses with a known area.
 */
export function busiestAreas(data, range, picked) {
  const months = { start: range.start.slice(0, 7), end: range.end.slice(0, 7) };
  return data.cities.map((city) => {
    const isLA = city.city === 'LA';
    const rows = isLA ? data.divisionMonthly : data.zipMonthly;
    const counts = new Map();
    for (const row of rows) {
      const area = isLA ? row.division : row.zip;
      if (row.city !== city.city || area === null || row.month < months.start || row.month > months.end) continue;
      if (!picked.has(row.category)) continue;
      counts.set(area, (counts.get(area) ?? 0) + row.count);
    }
    const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
    const [area, count] = [...counts].reduce((best, entry) => (entry[1] > best[1] ? entry : best));
    return { city: city.city, name: city.name, area: isLA ? `${area} area` : `ZIP ${area}`, count, share: count / total };
  });
}

/** A list item for one city: its name in the city color, a value and a detail line. */
function cityItem(code, name, value, detail) {
  const item = document.createElement('li');
  item.className = 'finding-city';
  item.style.setProperty('--city', themeColors().cities[code]);
  const label = document.createElement('span');
  label.className = 'finding-city-name';
  label.textContent = name;
  const strong = document.createElement('strong');
  strong.className = 'finding-city-value';
  strong.textContent = value;
  const small = document.createElement('span');
  small.className = 'finding-city-detail';
  small.textContent = detail;
  item.append(label, strong, small);
  return item;
}

function renderCompare(rates) {
  const [highest] = rates;
  const lowest = rates.at(-1);
  const ratio = (highest.rate / lowest.rate).toFixed(1);
  elements.compareAnswer.textContent = `${highest.name} has the highest rate, ${ratio} times ${lowest.name}'s.`;
  elements.compareCities.replaceChildren(...rates.map((entry) => (
    cityItem(entry.city, entry.name, formatNumber(entry.rate), 'offenses per 100,000 residents')
  )));
}

function renderStatistics(days) {
  const busiest = [...days].sort((a, b) => b.median - a.median)[0];
  elements.statisticsAnswer.textContent = `${busiest.name} records the most on a median day: ${formatNumber(busiest.median)} offenses.`;
  elements.statisticsCities.replaceChildren(...days.map((entry) => (
    cityItem(entry.city, entry.name, `${formatNumber(entry.median)} a day`, `Busiest day ${formatDate(entry.peakDate)}, with ${formatNumber(entry.peak)}`)
  )));
}

function renderMap(areas) {
  const mostConcentrated = [...areas].sort((a, b) => b.share - a.share)[0];
  const percent = (share) => `${(share * 100).toFixed(1)}%`;
  elements.mapAnswer.textContent = `${mostConcentrated.name}'s offenses are the most concentrated: ${percent(mostConcentrated.share)} fall in one area.`;
  elements.mapCities.replaceChildren(...areas.map((entry) => (
    cityItem(entry.city, entry.name, entry.area, `${formatNumber(entry.count)} offenses, ${percent(entry.share)} of the city's total`)
  )));
}

let findings = null;

function render() {
  if (!findings) return;
  renderCompare(findings.rates);
  renderStatistics(findings.days);
  renderMap(findings.areas);
}

/** Applies a theme. The toggle's label names the action it offers. */
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  elements.themeToggleText.textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
}

async function init() {
  setTheme('dark');
  elements.themeToggle.addEventListener('click', () => {
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    render();
  });

  try {
    const files = ['metadata.json', 'crime_categories.json', 'daily_counts.json', 'city_population.json', 'zip_monthly.json', 'division_monthly.json'];
    const [metadata, categories, dailyCounts, cityPopulation, zipMonthly, divisionMonthly] = await Promise.all(files.map(fetchData));
    const data = { cities: metadata.cities, dailyCounts, populations: populationsByCity(cityPopulation), zipMonthly, divisionMonthly };

    const picked = comparableCategories(categories);
    const range = sharedRange(metadata.cities);
    findings = {
      rates: cityRates(data, range, picked.names),
      days: typicalDays(data, range, picked.names),
      areas: busiestAreas(data, range, picked.names),
    };
    render();
    elements.findingsScope.textContent = `${joinNames(picked.groups)} crimes from ${formatDate(range.start)} to ${formatDate(range.end)}, `
      + `the dates all three cities cover. Society and Other crimes are left out because Los Angeles undercounts them.`;
    elements.status.textContent = `Data exported ${metadata.exported_at.slice(0, 10)} from crime.db built ${metadata.database_built_at.slice(0, 10)}.`;
  } catch (error) {
    console.error(error);
    elements.status.textContent = `Error loading data: ${error.message}`;
    elements.status.classList.add('error');
  }
}

export const ready = init();
