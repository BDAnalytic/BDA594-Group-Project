// Links into the dashboard. A link names a tab in its fragment, as before (dashboard.html#map), and
// may set filters in its query:
//
//   dashboard.html?cities=LA,SD&crimes=Violent,Burglary&from=2025-01-01&to=2025-12-31&measure=rate#trends
//
// - cities: city codes, separated by commas
// - crimes: crime groups or categories by name, separated by commas, or "all"
// - from, to: dates as YYYY-MM-DD; either may be left out
// - measure: "count" or "rate"
//
// Every value is checked against the data before it is used. What a link leaves out, or gets wrong,
// stays at the dashboard's default, and the page says what it could not use. Nothing is read from an
// earlier visit: without a query the dashboard opens on its defaults.

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isDate(text) {
  if (!ISO_DATE.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

/** The entry of `known` that `name` matches, whatever its capitals, or undefined. */
function match(known, name) {
  const wanted = name.trim().toLowerCase();
  return known.find((entry) => entry.toLowerCase() === wanted);
}

const listOf = (text) => text.split(',').map((part) => part.trim()).filter(Boolean);

/**
 * Reads a link's query. `known` describes the data: { cities: codes, groups: { name: categories },
 * first, last } with the first and last dates the data holds.
 *
 * Returns { filters, applied, problems }:
 * - filters: any of cities, categories, start, end and measure, ready for setFilters
 * - applied: the settings the link set, as names from FILTER_SETTINGS
 * - problems: one sentence for each value the link asked for that could not be used
 */
export function readLink(search, known) {
  const query = new URLSearchParams(search);
  const filters = {};
  const applied = [];
  const problems = [];

  if (query.has('cities')) {
    const asked = listOf(query.get('cities'));
    const found = asked.map((name) => match(known.cities, name));
    const unknown = asked.filter((name, i) => !found[i]);
    if (unknown.length) problems.push(`No city is called ${unknown.join(' or ')}.`);
    const cities = known.cities.filter((code) => found.includes(code));
    if (cities.length) {
      filters.cities = cities;
      applied.push('cities');
    }
  }

  if (query.has('crimes')) {
    const asked = listOf(query.get('crimes'));
    const groups = Object.keys(known.groups);
    const all = Object.values(known.groups).flat();
    const picked = new Set();
    const unknown = [];
    for (const name of asked) {
      const group = match(groups, name);
      const category = match(all, name);
      if (name.toLowerCase() === 'all') all.forEach((entry) => picked.add(entry));
      else if (group) known.groups[group].forEach((entry) => picked.add(entry));
      else if (category) picked.add(category);
      else unknown.push(name);
    }
    if (unknown.length) problems.push(`No crime group or category is called ${unknown.join(' or ')}.`);
    if (picked.size) {
      filters.categories = all.filter((entry) => picked.has(entry));
      applied.push('crimes');
    }
  }

  if (query.has('from') || query.has('to')) {
    const from = query.get('from') ?? known.first;
    const to = query.get('to') ?? known.last;
    if (!isDate(from) || !isDate(to)) {
      problems.push('The dates in the link are not dates written as YYYY-MM-DD.');
    } else if (from > to) {
      problems.push('The link\'s start date is after its end date.');
    } else if (to < known.first || from > known.last) {
      problems.push(`The data runs from ${known.first} to ${known.last}, and the link asks for dates outside it.`);
    } else {
      // A range that reaches past the data is cut to the data, as a typed date is.
      filters.start = from < known.first ? known.first : from;
      filters.end = to > known.last ? known.last : to;
      if (filters.start !== from || filters.end !== to) {
        problems.push(`The data runs from ${known.first} to ${known.last}, so the link's dates were cut to fit.`);
      }
      applied.push('dates');
    }
  }

  if (query.has('measure')) {
    const measure = match(['count', 'rate'], query.get('measure'));
    if (measure) {
      filters.measure = measure;
      applied.push('measure');
    } else {
      problems.push(`The measure is "count" or "rate", not "${query.get('measure')}".`);
    }
  }

  return { filters, applied, problems };
}

/**
 * The address of a dashboard view, for a link from another page or tab: { tab, cities, crimes, from,
 * to, measure }, each optional, with cities and crimes as lists. Leaving everything out gives the
 * plain dashboard.html.
 */
export function dashboardLink({ tab = '', cities = null, crimes = null, from = '', to = '', measure = '' } = {}) {
  const query = new URLSearchParams();
  if (cities?.length) query.set('cities', cities.join(','));
  if (crimes?.length) query.set('crimes', crimes.join(','));
  if (from) query.set('from', from);
  if (to) query.set('to', to);
  if (measure) query.set('measure', measure);
  const text = query.toString();
  return `dashboard.html${text ? `?${text}` : ''}${tab ? `#${tab}` : ''}`;
}
