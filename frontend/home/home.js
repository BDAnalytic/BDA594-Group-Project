// Home page: one headline finding each from the Compare, Statistics and Map tabs, plus how offense rates
// differ with poverty, worked out from the dashboard's data over the dates all three cities cover.

import { setUpBanner } from '../shared/banner.js';
import { content } from '../shared/content.js';
import { reportContentProblems } from '../shared/content-format.js';
import { setUpFooter } from '../shared/footer.js';
import { PER_RESIDENTS, datesBetween, fetchData, populationFor, populationsByCity } from '../shared/data.js';
import { formatDate, formatNumber, joinNames, themeColors } from '../shared/display.js';
import { UNRELIABLE_LA_GROUPS } from '../dashboard/filters.js';
import { dashboardLink } from '../dashboard/link.js';
import { describe, fillZeroDays } from '../dashboard/statistics.js';
import { setUpCarousel } from './carousel.js';

const elements = Object.fromEntries([
  'status', 'findingsScope', 'homeScale', 'scopeTitle', 'homeNextTitle', 'homeNextLinks',
  'compareAnswer', 'compareCities', 'statisticsAnswer', 'statisticsCities', 'mapAnswer', 'mapCities',
  'povertyAnswer', 'povertyCities', 'censusScope',
].map((id) => [id, document.getElementById(id)]));

// Areas with fewer residents are left out of the poverty quarters: their census estimates are unsteady.
const MIN_QUARTER_RESIDENTS = 1000;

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
 * Offenses per area over the months the range touches, as the Map tab shades them: LAPD areas for
 * Los Angeles, ZIP codes elsewhere. { city code: Map(area -> { total, groups: { group: count } }) };
 * offenses without an area are left out.
 */
export function areaOffenses(data, range, picked) {
  const months = { start: range.start.slice(0, 7), end: range.end.slice(0, 7) };
  const byCity = Object.fromEntries(data.cities.map((city) => [city.city, new Map()]));
  const add = (city, area, row) => {
    if (!(city in byCity) || area === null || row.month < months.start || row.month > months.end || !picked.has(row.category)) return;
    const entry = byCity[city].get(area) ?? { total: 0, groups: {} };
    const group = data.groupOf[row.category];
    entry.total += row.count;
    entry.groups[group] = (entry.groups[group] ?? 0) + row.count;
    byCity[city].set(area, entry);
  };
  for (const row of data.divisionMonthly) if (row.city === 'LA') add('LA', row.division, row);
  for (const row of data.zipMonthly) if (row.city !== 'LA') add(row.city, row.zip, row);
  return byCity;
}

/**
 * Each city's area with the most offenses: [{ city, name, area, label, count, share, groups }], where
 * share is the area's fraction of the city's offenses with a known area. A ZIP's label adds its area
 * name from `areaNames` ({ city code: { ZIP: name } }) when it has one: "ZIP 92101 · Downtown".
 */
export function busiestAreas(data, offenses, areaNames = {}) {
  return data.cities.map((city) => {
    const areas = [...offenses[city.city]];
    const total = areas.reduce((sum, [, entry]) => sum + entry.total, 0);
    const [area, entry] = areas.reduce((best, current) => (current[1].total > best[1].total ? current : best));
    const areaName = areaNames[city.city]?.[area];
    const label = city.city === 'LA' ? `${area} area` : `ZIP ${area}${areaName ? ` · ${areaName}` : ''}`;
    return { city: city.city, name: city.name, area, label, count: entry.total, share: entry.total / total, groups: entry.groups };
  });
}

/**
 * Census figures and offenses for one area or a whole city, from area_profiles.json rows and their
 * offenses. Counts and square miles add up; the poverty rate uses rows with both counts; the median
 * income is the mean of the rows' medians, weighted by population. Null where no row has the value.
 */
export function combineAreas(rows, offenses) {
  const sum = (values) => values.reduce((total, value) => total + value, 0);
  const populated = rows.filter((row) => row.population > 0);
  const population = sum(populated.map((row) => row.population));
  const withPoverty = populated.filter((row) => row.below_poverty !== null);
  const withIncome = populated.filter((row) => row.median_household_income !== null);
  const groups = {};
  for (const row of populated) {
    for (const [group, count] of Object.entries(offenses.get(row.area)?.groups ?? {})) groups[group] = (groups[group] ?? 0) + count;
  }
  const offenseTotal = sum(Object.values(groups));
  return {
    population,
    density: population / sum(populated.map((row) => row.square_miles)),
    povertyRate: withPoverty.length ? (100 * sum(withPoverty.map((row) => row.below_poverty))) / sum(withPoverty.map((row) => row.population)) : null,
    income: withIncome.length ? sum(withIncome.map((row) => row.median_household_income * row.population)) / sum(withIncome.map((row) => row.population)) : null,
    perThousand: population ? (offenseTotal * 1000) / population : null,
    groups,
    offenses: offenseTotal,
  };
}

/**
 * The city's areas split by poverty rate: offenses per 1,000 residents in the highest-poverty quarter
 * and the lowest, pooled over each quarter's residents. Areas under MIN_QUARTER_RESIDENTS or without a
 * poverty rate are left out. { low, high, lowBelow, highAbove, ratio }, or null with fewer than 4 areas.
 */
export function povertyQuarters(rows, offenses) {
  const areas = rows
    .filter((row) => row.population >= MIN_QUARTER_RESIDENTS && row.poverty_rate !== null)
    .sort((a, b) => a.poverty_rate - b.poverty_rate);
  if (areas.length < 4) return null;
  const size = Math.floor(areas.length / 4);
  const lowest = areas.slice(0, size);
  const highest = areas.slice(-size);
  const low = combineAreas(lowest, offenses).perThousand;
  const high = combineAreas(highest, offenses).perThousand;
  return { low, high, lowBelow: lowest.at(-1).poverty_rate, highAbove: highest[0].poverty_rate, ratio: high / low };
}

/** A list item for one city: its name in the city color, a value and one or more detail lines. */
function cityItem(code, name, value, details) {
  const item = document.createElement('li');
  item.className = 'finding-city';
  item.style.setProperty('--city', themeColors().cities[code]);
  const label = document.createElement('span');
  label.className = 'finding-city-name';
  label.textContent = name;
  const strong = document.createElement('strong');
  strong.className = 'finding-city-value';
  strong.textContent = value;
  item.append(label, strong);
  for (const detail of [details].flat()) {
    const line = document.createElement('span');
    line.className = 'finding-city-detail';
    line.textContent = detail;
    item.append(line);
  }
  return item;
}

function renderCompare(rates) {
  const [highest] = rates;
  const lowest = rates.at(-1);
  const ratio = (highest.rate / lowest.rate).toFixed(1);
  elements.compareAnswer.textContent = `${highest.name} has the highest rate, ${ratio} times ${lowest.name}'s.`;
  elements.compareCities.replaceChildren(...rates.map((entry) => (
    cityItem(entry.city, entry.name, formatNumber(entry.rate), 'Offenses per 100,000 residents')
  )));
}

function renderStatistics(days) {
  const busiest = [...days].sort((a, b) => b.median - a.median)[0]; // The first index who has the largest median from all cities. Math: 
  elements.statisticsAnswer.textContent = `${busiest.name} has the most on a median day: ${formatNumber(busiest.median)} offenses.`;
  elements.statisticsCities.replaceChildren(...days.map((entry) => (
    cityItem(entry.city, entry.name, `${formatNumber(entry.median)} a day`, `Busiest day ${formatDate(entry.peakDate)}, with ${formatNumber(entry.peak)}`)
  )));
}

const percent = (value, digits = 1) => `${value.toFixed(digits)}%`;
const dollars = (value) => `$${formatNumber(value / 1000, 1)}k`;

/** "90% higher than", "12% lower than" or "about the same as". */
function relativeTo(value, reference) {
  const difference = Math.round((value / reference - 1) * 100);
  if (difference === 0) return 'about the same as';
  return `${Math.abs(difference)}% ${difference > 0 ? 'higher' : 'lower'} than`;
}

/** The crime group whose share of the area's offenses differs most from its share citywide. */
function standoutGroup(profile, city) {
  const shareOf = (groups, group) => (groups[group] ?? 0) / Object.values(groups).reduce((total, count) => total + count, 0);
  const gap = (group) => Math.abs(shareOf(profile.groups, group) - shareOf(city.groups, group));
  const group = Object.keys(city.groups).reduce((best, current) => (gap(current) > gap(best) ? current : best));
  return { group, area: shareOf(profile.groups, group) * 100, city: shareOf(city.groups, group) * 100 };
}

/** The busiest area's lines: its offenses, then how its census figures and crime mix compare with the city's. */
function areaDetails(entry) {
  const lines = [`${formatNumber(entry.count)} offenses, ${percent(entry.share * 100)} of the city's total`];
  const { profile, citywide: city } = entry;
  if (!profile) return lines;
  lines.push(`Population density ${relativeTo(profile.density, city.density)} the city`);
  if (profile.povertyRate !== null) lines.push(`Poverty ${percent(profile.povertyRate)} (city ${percent(city.povertyRate)})`);
  if (profile.income !== null) lines.push(`Median household income ${dollars(profile.income)} (city ${dollars(city.income)})`);
  lines.push(`${formatNumber(profile.perThousand)} offenses per 1,000 residents (city ${formatNumber(city.perThousand)})`);
  const mix = standoutGroup(profile, city);
  lines.push(`${mix.group} crime ${percent(mix.area, 0)} of offenses (city ${percent(mix.city, 0)})`);
  return lines;
}

function renderMap(areas) {
  const profiled = areas.filter((entry) => entry.profile);
  const denser = profiled.filter((entry) => entry.profile.density > entry.citywide.density).length;
  const poorer = profiled.filter((entry) => entry.profile.povertyRate > entry.citywide.povertyRate).length;
  elements.mapAnswer.textContent = denser === profiled.length && poorer === profiled.length
    ? 'In every city, the busiest area is denser and has more poverty than the city as a whole.'
    : `${denser} of ${profiled.length} busiest areas are denser than their city, and ${poorer} of ${profiled.length} have more poverty.`;
  elements.mapCities.replaceChildren(...areas.map((entry) => cityItem(entry.city, entry.name, entry.label, areaDetails(entry))));
}

function renderPoverty(quarters) {
  const measured = quarters.filter((entry) => entry.quarters);
  const higher = measured.filter((entry) => entry.quarters.ratio > 1).length;
  const every = higher === measured.length ? 'In every city' : `In ${higher} of ${measured.length} cities`;
  elements.povertyAnswer.textContent = `${every}, the highest-poverty quarter of areas has more offenses per resident than the lowest-poverty quarter.`;
  elements.povertyCities.replaceChildren(...measured.map(({ city, name, quarters: q }) => cityItem(city, name, `${q.ratio.toFixed(1)}×`, [
    `${formatNumber(q.high)} vs ${formatNumber(q.low)} offenses per 1,000 residents`,
    `Poverty ${percent(q.highAbove)} and up vs ${percent(q.lowBelow)} and below`,
  ])));
}

let findings = null;

function render() {
  if (!findings) return;
  renderCompare(findings.rates);
  renderStatistics(findings.days);
  renderMap(findings.areas);
  renderPoverty(findings.quarters);
}

/** Offenses in the range in the picked categories, all cities together: what the findings count. */
export function offensesCounted(data, range, picked) {
  let total = 0;
  for (const row of data.dailyCounts) if (inRange(row.date, range) && picked.has(row.category)) total += row.count;
  return total;
}

/** Each card's link to the dashboard tab, set to the crimes and dates the findings use. */
export function findingLinks(range, groups) {
  const shared = { crimes: groups, from: range.start, to: range.end };
  return {
    compare: dashboardLink({ ...shared, tab: 'compare', measure: 'rate' }),
    statistics: dashboardLink({ ...shared, tab: 'statistics' }),
    map: dashboardLink({ ...shared, tab: 'map' }),
    poverty: dashboardLink({ ...shared, tab: 'correlation' }),
  };
}

/** The figures under the scope sentence: a number and its label from content.js, each a dt/dd pair. */
function renderScale(figures) {
  const labels = content.home.scope?.figures ?? {};
  elements.homeScale.replaceChildren(...Object.entries(figures).map(([key, value]) => {
    const group = document.createElement('div');
    const number = document.createElement('dd');
    number.textContent = formatNumber(value);
    const label = document.createElement('dt');
    label.textContent = labels[key] ?? key;
    group.append(label, number);
    return group;
  }));
}

/** The scope heading and the closing links, from content.js (`home.scope`, `home.next`). */
function renderPageText() {
  elements.scopeTitle.textContent = content.home.scope?.title ?? '';
  elements.homeNextTitle.textContent = content.home.next?.title ?? '';
  elements.homeNextLinks.replaceChildren(...(content.home.next?.links ?? []).map((entry) => {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = entry.href;
    link.textContent = entry.label;
    const text = document.createElement('span');
    text.textContent = entry.text;
    item.append(link, text);
    return item;
  }));
}

/** Each card's kicker, question and link label, from content.js (`home.cards`). */
function renderCardText() {
  for (const card of document.querySelectorAll('[data-card]')) {
    const text = content.home.cards?.[card.dataset.card] ?? {};
    card.querySelector('.finding-kicker').textContent = text.kicker ?? '';
    card.querySelector('h2').textContent = text.title ?? '';
    card.querySelector('.finding-link').textContent = text.link ?? '';
  }
}

async function init() {
  reportContentProblems();
  const outlinesDrawn = setUpBanner({ onThemeChange: render });
  setUpFooter();
  renderCardText();
  renderPageText();
  setUpCarousel({
    region: document.getElementById('homeLead'),
    track: document.getElementById('homeLeadTrack'),
    playButton: document.getElementById('homeLeadPlay'),
    dots: document.getElementById('homeLeadDots'),
    text: content.home.carousel,
  });

  try {
    const files = ['metadata.json', 'crime_categories.json', 'daily_counts.json', 'city_population.json', 'zip_monthly.json',
      'division_monthly.json', 'area_profiles.json'];
    const [metadata, categories, dailyCounts, cityPopulation, zipMonthly, divisionMonthly, profiles] = await Promise.all(files.map(fetchData));
    const data = {
      cities: metadata.cities,
      dailyCounts,
      populations: populationsByCity(cityPopulation),
      zipMonthly,
      divisionMonthly,
      groupOf: Object.fromEntries(categories.map((entry) => [entry.category, entry.group])),
    };

    const picked = comparableCategories(categories);
    const range = sharedRange(metadata.cities);
    const offenses = areaOffenses(data, range, picked.names);
    const profilesOf = (code) => profiles.filter((row) => row.city === code);
    const areaNames = Object.fromEntries(data.cities.map((city) => [
      city.city, Object.fromEntries(profilesOf(city.city).map((row) => [row.area, row.name])),
    ]));
    findings = {
      rates: cityRates(data, range, picked.names),
      days: typicalDays(data, range, picked.names),
      areas: busiestAreas(data, offenses, areaNames).map((entry) => {
        const row = profilesOf(entry.city).find((profile) => profile.area === entry.area);
        const citywide = combineAreas(profilesOf(entry.city), offenses[entry.city]);
        return { ...entry, profile: row ? combineAreas([row], offenses[entry.city]) : null, citywide };
      }),
      quarters: data.cities.map((city) => ({
        city: city.city, name: city.name, quarters: povertyQuarters(profilesOf(city.city), offenses[city.city]),
      })),
    };
    render();
    // Each card opens its tab on the crimes and dates worked out here, so the reader can check it.
    const links = findingLinks(range, picked.groups);
    for (const card of document.querySelectorAll('[data-card]')) card.querySelector('.finding-link').href = links[card.dataset.card];
    renderScale({
      offenses: offensesCounted(data, range, picked.names),
      cities: data.cities.length,
      days: datesBetween(range.start, range.end).length,
    });
    elements.findingsScope.textContent = `${joinNames(picked.groups)} crimes from ${formatDate(range.start)} to ${formatDate(range.end)}, `
      + `the dates all three cities cover. Society and Other crimes are left out because Los Angeles undercounts them.`;
    const censusYear = Math.max(...profiles.map((row) => row.year ?? 0));
    elements.censusScope.textContent = `Census figures are ${censusYear} estimates by ZIP code; Los Angeles figures are the project's `
      + `estimates for its 21 LAPD areas. A city's figures combine its own areas: ZIP codes with its postal name `
      + `(for San Diego, also La Jolla and San Ysidro) and all of Los Angeles's LAPD areas. Offenses per resident run high `
      + `where many people work or visit but few live, such as downtowns. These figures describe; they don't show that `
      + `density or poverty causes crime.`;
    elements.status.textContent = `Data exported ${metadata.exported_at.slice(0, 10)} from crime.db built ${metadata.database_built_at.slice(0, 10)}.`;
  } catch (error) {
    console.error(error);
    elements.status.textContent = `Error loading data: ${error.message}`;
    elements.status.classList.add('error');
  }
  await outlinesDrawn;
}

export const ready = init();
