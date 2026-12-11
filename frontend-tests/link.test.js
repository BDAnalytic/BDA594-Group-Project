import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { importFrontend } from './helpers/page.js';

const { dashboardLink, readLink } = await importFrontend('dashboard/link.js');

const KNOWN = {
  cities: ['LA', 'SD', 'SF'],
  groups: { Violent: ['Homicide', 'Robbery'], Property: ['Burglary', 'Fraud & Financial'], Society: ['Drugs'] },
  first: '2025-01-01',
  last: '2026-10-20',
};
const read = (search) => readLink(search, KNOWN);

describe('reading a link into the dashboard', () => {
  it('asks for nothing when the address has no query, so the dashboard opens on its defaults', () => {
    assert.deepEqual(read(''), { filters: {}, applied: [], problems: [] });
    assert.deepEqual(read('?utm_source=mail'), { filters: {}, applied: [], problems: [] }, 'a query that is not ours is left alone');
  });

  it('reads cities by code in the data\'s order, whatever their capitals', () => {
    assert.deepEqual(read('?cities=sf,LA').filters, { cities: ['LA', 'SF'] });
    assert.deepEqual(read('?cities=sf,LA').applied, ['cities']);
  });

  it('keeps the cities it knows and names the ones it does not', () => {
    const link = read('?cities=LA,NYC');
    assert.deepEqual(link.filters, { cities: ['LA'] });
    assert.deepEqual(link.problems, ['No city is called NYC.']);
    const none = read('?cities=NYC,,');
    assert.deepEqual(none.filters, {}, 'no known city leaves the default');
    assert.deepEqual(none.applied, []);
    assert.equal(none.problems.length, 1);
  });

  it('reads crimes as whole groups, single categories or both, in the data\'s order', () => {
    assert.deepEqual(read('?crimes=burglary,Violent').filters.categories, ['Homicide', 'Robbery', 'Burglary']);
    assert.deepEqual(read(`?crimes=${encodeURIComponent('Fraud & Financial')}`).filters.categories, ['Fraud & Financial']);
    assert.deepEqual(read('?crimes=all').filters.categories, ['Homicide', 'Robbery', 'Burglary', 'Fraud & Financial', 'Drugs']);
    const mixed = read('?crimes=Arson,Drugs');
    assert.deepEqual(mixed.filters.categories, ['Drugs']);
    assert.deepEqual(mixed.problems, ['No crime group or category is called Arson.']);
    assert.deepEqual(read('?crimes=Arson').filters, {});
  });

  it('reads either date alone or both, and cuts a range to the data', () => {
    assert.deepEqual(read('?from=2025-03-01').filters, { start: '2025-03-01', end: '2026-10-20' });
    assert.deepEqual(read('?to=2025-12-31').filters, { start: '2025-01-01', end: '2025-12-31' });
    const cut = read('?from=2024-06-01&to=2030-01-01');
    assert.deepEqual(cut.filters, { start: '2025-01-01', end: '2026-10-20' });
    assert.equal(cut.problems.length, 1);
    assert.match(cut.problems[0], /cut to fit/);
    assert.deepEqual(cut.applied, ['dates']);
  });

  it('uses no date from a range that is malformed, impossible, backwards or wholly outside the data', () => {
    for (const search of ['?from=March', '?from=2025-02-30', '?from=2025-13-01', '?to=20250101', '?from=2025-06-01&to=2025-05-01', '?from=2030-01-01', '?to=2020-01-01']) {
      const link = read(search);
      assert.deepEqual(link.filters, {}, search);
      assert.deepEqual(link.applied, [], search);
      assert.equal(link.problems.length, 1, search);
    }
  });

  it('reads the measure as count or rate and nothing else', () => {
    assert.deepEqual(read('?measure=Rate').filters, { measure: 'rate' });
    assert.deepEqual(read('?measure=count').filters, { measure: 'count' });
    const wrong = read('?measure=percent');
    assert.deepEqual(wrong.filters, {});
    assert.deepEqual(wrong.problems, ['The measure is "count" or "rate", not "percent".']);
  });

  it('applies each good value on its own, whatever else in the link is wrong', () => {
    const link = read('?cities=XX&crimes=Violent&from=bad&measure=rate');
    assert.deepEqual(link.filters, { categories: ['Homicide', 'Robbery'], measure: 'rate' });
    assert.deepEqual(link.applied, ['crimes', 'measure']);
    assert.equal(link.problems.length, 2);
  });
});

describe('writing a link into the dashboard', () => {
  it('writes the plain page when nothing is asked for, and a tab as the fragment', () => {
    assert.equal(dashboardLink(), 'dashboard.html');
    assert.equal(dashboardLink({ tab: 'map' }), 'dashboard.html#map');
  });

  it('writes a link that reads back as what was asked for', () => {
    const href = dashboardLink({
      tab: 'trends', cities: ['LA', 'SD'], crimes: ['Violent', 'Fraud & Financial'], from: '2025-01-01', to: '2025-12-31', measure: 'rate',
    });
    const [address, tab] = href.split('#');
    assert.equal(tab, 'trends');
    assert.ok(address.startsWith('dashboard.html?'));
    assert.deepEqual(read(address.slice('dashboard.html'.length)), {
      filters: { cities: ['LA', 'SD'], categories: ['Homicide', 'Robbery', 'Fraud & Financial'], start: '2025-01-01', end: '2025-12-31', measure: 'rate' },
      applied: ['cities', 'crimes', 'dates', 'measure'],
      problems: [],
    });
  });
});
