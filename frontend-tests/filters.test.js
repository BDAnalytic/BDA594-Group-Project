import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { clickPill, importFrontend, labelsIn, loadPage, mixedIn, pillsIn, pressedIn } from './helpers/page.js';

const DATA = {
  cities: {
    LA: { name: 'Los Angeles' },
    SD: { name: 'San Diego' },
    SF: { name: 'San Francisco' },
  },
  categories: [
    { category: 'Aggravated Assault', group: 'Violent' },
    { category: 'Robbery', group: 'Violent' },
    { category: 'Burglary', group: 'Property' },
    { category: 'Larceny', group: 'Property' },
    { category: 'Drug Offenses', group: 'Society' },
    { category: 'Lost Property Report', group: 'Non-Crime' },
  ],
  groupOf: {
    'Aggravated Assault': 'Violent',
    Robbery: 'Violent',
    Burglary: 'Property',
    Larceny: 'Property',
    'Drug Offenses': 'Society',
    'Lost Property Report': 'Non-Crime',
  },
  metadata: {
    cities: [
      { first_date: '2025-01-01', last_date: '2026-10-20' },
      { first_date: '2025-01-01', last_date: '2026-10-25' },
      { first_date: '2025-01-01', last_date: '2026-10-28' },
    ],
  },
};

const ALL_CATEGORIES = ['Aggravated Assault', 'Robbery', 'Burglary', 'Larceny', 'Drug Offenses'];

// DATA with two more categories, so a selection can have more than three items.
const WIDE_DATA = {
  ...DATA,
  categories: [
    ...DATA.categories.slice(0, 5),
    { category: 'Weapons', group: 'Society' },
    { category: 'All Other', group: 'Other' },
    DATA.categories[5],
  ],
  groupOf: { ...DATA.groupOf, Weapons: 'Society', 'All Other': 'Other' },
};

async function setUp() {
  const { window, document } = loadPage();
  const mod = await importFrontend('dashboard/filters.js');
  const changes = [];
  mod.setUpFilterBar(DATA, () => changes.push({ ...mod.filters }));
  const field = (id) => document.getElementById(id);
  const type = (id, value) => {
    field(id).value = value;
    field(id).dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  return { document, mod, changes, field, type };
}

describe('starting state', () => {
  it('selects every city, all crime, every date and counts', async () => {
    const { mod, field } = await setUp();
    assert.deepEqual(mod.filters, {
      cities: ['LA', 'SD', 'SF'], categories: ALL_CATEGORIES, start: '2025-01-01', end: '2026-10-28', measure: 'count',
    });
    assert.equal(field('startDate').value, '2025-01-01');
    assert.equal(field('endDate').value, '2026-10-28');
    assert.equal(field('startDate').min, '2025-01-01');
    assert.equal(field('endDate').max, '2026-10-28');
  });

  it('lists the crime groups and categories but not Non-Crime, with everything pressed', async () => {
    const { document } = await setUp();
    assert.deepEqual(labelsIn(document, 'groupPills'), ['All', 'Violent', 'Property', 'Society']);
    assert.deepEqual(labelsIn(document, 'categoryPills'), ALL_CATEGORIES);
    assert.deepEqual(pressedIn(document, 'groupPills'), ['All', 'Violent', 'Property', 'Society']);
    assert.deepEqual(pressedIn(document, 'categoryPills'), ALL_CATEGORIES);
    assert.deepEqual(mixedIn(document, 'groupPills'), []);
  });

  it('puts a divider before the first category of each later group', async () => {
    const { document } = await setUp();
    const divided = pillsIn(document, 'categoryPills').filter((pill) => pill.classList.contains('divider'));
    assert.deepEqual(divided.map((pill) => pill.textContent), ['Burglary', 'Drug Offenses']);
  });

  it('offers the date presets and the two measures', async () => {
    const { document } = await setUp();
    assert.deepEqual(labelsIn(document, 'rangePills'), ['All data', 'Last 12 months', 'Last 90 days', '2025', '2026 to date']);
    assert.deepEqual(pressedIn(document, 'rangePills'), ['All data']);
    assert.deepEqual(labelsIn(document, 'measurePills'), ['Offense count', 'Per 100,000 residents']);
    assert.deepEqual(pressedIn(document, 'measurePills'), ['Offense count']);
  });

  it('describes the selection for the page header', async () => {
    const { mod } = await setUp();
    assert.equal(
      mod.describeSelection(DATA),
      'Los Angeles, San Diego, San Francisco · All crime groups · Jan 1, 2025 – Oct 28, 2026',
    );
  });
});

describe('crime group and category pills', () => {
  it('narrows to the clicked group from All and reports one change', async () => {
    const { document, mod, changes } = await setUp();
    clickPill(document, 'groupPills', 'Violent');
    assert.deepEqual(mod.filters.categories, ['Aggravated Assault', 'Robbery']);
    assert.deepEqual(labelsIn(document, 'categoryPills'), ALL_CATEGORIES);
    assert.deepEqual(pressedIn(document, 'groupPills'), ['Violent']);
    assert.deepEqual(pressedIn(document, 'categoryPills'), ['Aggravated Assault', 'Robbery']);
    assert.equal(changes.length, 1);
  });

  it('narrows to the clicked category from All and half-presses its group', async () => {
    const { document, mod, changes } = await setUp();
    clickPill(document, 'categoryPills', 'Burglary');
    assert.deepEqual(mod.filters.categories, ['Burglary']);
    assert.deepEqual(pressedIn(document, 'groupPills'), []);
    assert.deepEqual(mixedIn(document, 'groupPills'), ['Property']);
    assert.deepEqual(pressedIn(document, 'categoryPills'), ['Burglary']);
    assert.equal(changes.length, 1);
  });

  it('adds a whole group to a picked category, keeping display order', async () => {
    const { document, mod } = await setUp();
    clickPill(document, 'categoryPills', 'Burglary');
    clickPill(document, 'groupPills', 'Violent');
    assert.deepEqual(mod.filters.categories, ['Aggravated Assault', 'Robbery', 'Burglary']);
    assert.deepEqual(pressedIn(document, 'groupPills'), ['Violent']);
    assert.deepEqual(mixedIn(document, 'groupPills'), ['Property']);
  });

  it('toggles categories on and off after the first narrowing click', async () => {
    const { document, mod } = await setUp();
    clickPill(document, 'groupPills', 'Property');
    clickPill(document, 'categoryPills', 'Robbery');
    assert.deepEqual(mod.filters.categories, ['Robbery', 'Burglary', 'Larceny']);
    clickPill(document, 'categoryPills', 'Larceny');
    assert.deepEqual(mod.filters.categories, ['Robbery', 'Burglary']);
    assert.deepEqual(pressedIn(document, 'groupPills'), []);
    assert.deepEqual(mixedIn(document, 'groupPills'), ['Violent', 'Property']);
  });

  it('fills a partly picked group when its pill is clicked, and empties a full one', async () => {
    const { document, mod } = await setUp();
    clickPill(document, 'categoryPills', 'Robbery');
    clickPill(document, 'categoryPills', 'Burglary');
    clickPill(document, 'groupPills', 'Violent');
    assert.deepEqual(mod.filters.categories, ['Aggravated Assault', 'Robbery', 'Burglary']);
    clickPill(document, 'groupPills', 'Violent');
    assert.deepEqual(mod.filters.categories, ['Burglary']);
    assert.deepEqual(mixedIn(document, 'groupPills'), ['Property']);
  });

  it('keeps at least one category picked', async () => {
    const { document, mod, changes } = await setUp();
    clickPill(document, 'categoryPills', 'Robbery');
    clickPill(document, 'categoryPills', 'Robbery');
    assert.deepEqual(mod.filters.categories, ['Robbery']);
    clickPill(document, 'groupPills', 'Violent');
    clickPill(document, 'groupPills', 'Violent');
    assert.deepEqual(mod.filters.categories, ['Aggravated Assault', 'Robbery']);
    assert.deepEqual(pressedIn(document, 'groupPills'), ['Violent']);
    assert.equal(changes.length, 2);
  });

  it('presses All again when every category is reached by clicks, and All picks everything', async () => {
    const { document, mod } = await setUp();
    clickPill(document, 'groupPills', 'Violent');
    clickPill(document, 'groupPills', 'Property');
    clickPill(document, 'categoryPills', 'Drug Offenses');
    assert.deepEqual(mod.filters.categories, ALL_CATEGORIES);
    assert.deepEqual(pressedIn(document, 'groupPills'), ['All', 'Violent', 'Property', 'Society']);
    clickPill(document, 'categoryPills', 'Larceny');
    assert.deepEqual(pressedIn(document, 'groupPills'), []);
    assert.deepEqual(mixedIn(document, 'groupPills'), ['Property']);
    clickPill(document, 'groupPills', 'All');
    assert.deepEqual(mod.filters.categories, ALL_CATEGORIES);
    assert.deepEqual(pressedIn(document, 'groupPills'), ['All', 'Violent', 'Property', 'Society']);
    assert.deepEqual(pressedIn(document, 'categoryPills'), ALL_CATEGORIES);
  });

  it('describes the selection: groups first, then categories, collapsing past three items', async () => {
    const { document, mod } = await setUp();
    const crimes = () => mod.describeSelection(DATA).split(' · ')[1];
    clickPill(document, 'categoryPills', 'Burglary');
    assert.equal(crimes(), 'Burglary');
    clickPill(document, 'groupPills', 'Violent');
    assert.equal(crimes(), 'Violent + Burglary');
    // Society has one category, so picking it makes a whole group.
    clickPill(document, 'categoryPills', 'Drug Offenses');
    assert.equal(crimes(), 'Violent + Society + Burglary');
    clickPill(document, 'groupPills', 'Violent');
    clickPill(document, 'categoryPills', 'Robbery');
    assert.equal(crimes(), 'Society + Robbery + Burglary');
    clickPill(document, 'categoryPills', 'Larceny');
    assert.equal(crimes(), 'Property + Society + Robbery');
    clickPill(document, 'groupPills', 'Property');
    assert.equal(crimes(), 'Society + Robbery');
    clickPill(document, 'groupPills', 'All');
    assert.equal(crimes(), 'All crime groups');
  });

  it('collapses categories to a count past three items', async () => {
    const { mod } = await setUp();
    mod.filters.categories = ['Robbery', 'Burglary', 'Drug Offenses', 'All Other'];
    assert.equal(mod.describeCrimes(WIDE_DATA), 'Other + 3 categories');
    mod.filters.categories = ['Aggravated Assault', 'Robbery', 'Burglary', 'Drug Offenses', 'All Other'];
    assert.equal(mod.describeCrimes(WIDE_DATA), 'Violent + Other + 2 categories');
    mod.filters.categories = ['Aggravated Assault', 'Robbery', 'Burglary', 'Larceny', 'Drug Offenses', 'All Other'];
    assert.equal(mod.describeCrimes(WIDE_DATA), 'Violent + Property + Other + 1 category');
    mod.filters.categories = ['Aggravated Assault', 'Robbery', 'Burglary', 'Larceny', 'Drug Offenses', 'Weapons'];
    assert.equal(mod.describeCrimes(WIDE_DATA), 'Violent + Property + Society');
  });

  it('turns the selection into items: whole groups, then single categories', async () => {
    const { mod } = await setUp();
    assert.deepEqual(mod.selectionItems(DATA).map((item) => [item.kind, item.name]), [
      ['group', 'Violent'], ['group', 'Property'], ['group', 'Society'],
    ]);
    mod.filters.categories = ['Robbery', 'Burglary', 'Larceny'];
    assert.deepEqual(mod.selectionItems(DATA), [
      { kind: 'group', name: 'Property', group: 'Property', categories: ['Burglary', 'Larceny'] },
      { kind: 'category', name: 'Robbery', group: 'Violent', categories: ['Robbery'] },
    ]);
  });
});

describe('date range', () => {
  it('sets the range and both date boxes from a preset pill', async () => {
    const { document, mod, field, changes } = await setUp();
    const expected = {
      '2025': ['2025-01-01', '2025-12-31'],
      '2026 to date': ['2026-01-01', '2026-10-28'],
      'Last 12 months': ['2025-10-29', '2026-10-28'],
      'Last 90 days': ['2026-07-31', '2026-10-28'],
      'All data': ['2025-01-01', '2026-10-28'],
    };
    for (const [label, [start, end]] of Object.entries(expected)) {
      clickPill(document, 'rangePills', label);
      assert.deepEqual([mod.filters.start, mod.filters.end], [start, end], label);
      assert.deepEqual([field('startDate').value, field('endDate').value], [start, end], label);
      assert.deepEqual(pressedIn(document, 'rangePills'), [label]);
    }
    assert.equal(changes.length, 5);
  });

  it('clears the preset pill when a typed range matches no preset', async () => {
    const { document, mod, type, changes } = await setUp();
    type('startDate', '2025-03-15');
    assert.equal(mod.filters.start, '2025-03-15');
    assert.deepEqual(pressedIn(document, 'rangePills'), []);
    assert.equal(changes.length, 1);
  });

  it('presses a preset when the typed dates match it', async () => {
    const { document, type } = await setUp();
    type('endDate', '2025-12-31');
    assert.deepEqual(pressedIn(document, 'rangePills'), ['2025']);
    type('startDate', '2025-05-01');
    assert.deepEqual(pressedIn(document, 'rangePills'), []);
    type('startDate', '2025-01-01');
    assert.deepEqual(pressedIn(document, 'rangePills'), ['2025']);
  });

  it('pulls typed dates back inside the data', async () => {
    const { mod, field, type } = await setUp();
    type('startDate', '2024-06-01');
    assert.equal(field('startDate').value, '2025-01-01');
    type('endDate', '2027-01-01');
    assert.equal(field('endDate').value, '2026-10-28');
    assert.deepEqual([mod.filters.start, mod.filters.end], ['2025-01-01', '2026-10-28']);
  });

  it('moves the start when the end is typed before it', async () => {
    const { mod, field, type } = await setUp();
    type('startDate', '2025-06-01');
    type('endDate', '2025-03-01');
    assert.equal(field('startDate').value, '2025-03-01');
    assert.deepEqual([mod.filters.start, mod.filters.end], ['2025-03-01', '2025-03-01']);
  });

  it('moves the end when the start is typed after it', async () => {
    const { mod, field, type } = await setUp();
    type('endDate', '2025-03-01');
    type('startDate', '2025-06-01');
    assert.equal(field('endDate').value, '2025-06-01');
    assert.deepEqual([mod.filters.start, mod.filters.end], ['2025-06-01', '2025-06-01']);
  });

  it('puts the last good date back when a date box is cleared', async () => {
    const { mod, field, type, changes } = await setUp();
    type('startDate', '');
    assert.equal(field('startDate').value, '2025-01-01');
    assert.equal(mod.filters.start, '2025-01-01');
    assert.equal(changes.length, 0);
  });
});

describe('measure and city pills', () => {
  it('switches between counts and rates', async () => {
    const { document, mod, changes } = await setUp();
    clickPill(document, 'measurePills', 'Per 100,000 residents');
    assert.equal(mod.filters.measure, 'rate');
    assert.deepEqual(pressedIn(document, 'measurePills'), ['Per 100,000 residents']);
    clickPill(document, 'measurePills', 'Offense count');
    assert.equal(mod.filters.measure, 'count');
    assert.equal(changes.length, 2);
  });

  it('toggles cities off and on in metadata order', async () => {
    const { document, mod } = await setUp();
    clickPill(document, 'cityToggles', 'San Diego');
    assert.deepEqual(mod.filters.cities, ['LA', 'SF']);
    clickPill(document, 'cityToggles', 'Los Angeles');
    clickPill(document, 'cityToggles', 'San Diego');
    assert.deepEqual(mod.filters.cities, ['SD', 'SF']);
    const states = pillsIn(document, 'cityToggles').map((pill) => pill.getAttribute('aria-pressed'));
    assert.deepEqual(states, ['false', 'true', 'true']);
  });

  it('keeps at least one city on', async () => {
    const { document, mod, changes } = await setUp();
    clickPill(document, 'cityToggles', 'Los Angeles');
    clickPill(document, 'cityToggles', 'San Diego');
    clickPill(document, 'cityToggles', 'San Francisco');
    assert.deepEqual(mod.filters.cities, ['SF']);
    assert.deepEqual(pressedIn(document, 'cityToggles'), ['San Francisco']);
    assert.equal(changes.length, 2);
  });

  it('gives every city a color swatch', async () => {
    const { document } = await setUp();
    const swatches = [...document.querySelectorAll('#cityToggles .city-swatch')];
    assert.equal(swatches.length, 3);
    assert.ok(swatches.every((swatch) => swatch.style.background !== ''));
  });
});

describe('undercount note for Los Angeles', () => {
  it('shows while LA is selected with any Society or Other category, naming the groups', async () => {
    const { document, field, mod } = await setUp();
    const note = field('filterNote');
    assert.equal(note.hidden, false);
    assert.match(note.textContent, /its Society numbers are unreliable/);
    assert.deepEqual(mod.unreliableGroupsPicked(DATA), ['Society']);

    clickPill(document, 'groupPills', 'Violent');
    assert.equal(note.hidden, true);
    assert.equal(note.textContent, '');

    clickPill(document, 'categoryPills', 'Drug Offenses');
    assert.equal(note.hidden, false);
    assert.match(note.textContent, /its Society numbers are unreliable/);
  });

  it('hides when LA is switched off and returns when it is switched on', async () => {
    const { document, field } = await setUp();
    const note = field('filterNote');
    clickPill(document, 'groupPills', 'Society');
    clickPill(document, 'cityToggles', 'Los Angeles');
    assert.equal(note.hidden, true);
    clickPill(document, 'cityToggles', 'Los Angeles');
    assert.equal(note.hidden, false);
  });

  it('names every undercounted group that is picked', async () => {
    const { mod } = await setUp();
    mod.filters.categories = ['Drug Offenses', 'All Other'];
    assert.deepEqual(mod.unreliableGroupsPicked(WIDE_DATA), ['Society', 'Other']);
  });
});

describe('row matching', () => {
  it('lets every crime row through when everything is picked', async () => {
    const { mod } = await setUp();
    assert.equal(mod.allPicked(DATA), true);
    assert.equal(mod.categoryMatches(DATA, 'Robbery'), true);
    assert.equal(mod.categoryMatches(DATA, 'Burglary'), true);
    assert.equal(mod.categoryMatches(DATA, 'Lost Property Report'), false);
    assert.equal(mod.groupMatches(DATA, 'Property'), true);
    assert.equal(mod.groupMatches(DATA, 'Non-Crime'), false);
  });

  it('matches only the picked categories', async () => {
    const { document, mod } = await setUp();
    clickPill(document, 'groupPills', 'Property');
    clickPill(document, 'categoryPills', 'Robbery');
    assert.equal(mod.allPicked(DATA), false);
    assert.equal(mod.categoryMatches(DATA, 'Burglary'), true);
    assert.equal(mod.categoryMatches(DATA, 'Robbery'), true);
    assert.equal(mod.categoryMatches(DATA, 'Aggravated Assault'), false);
    assert.equal(mod.categoryMatches(DATA, 'Drug Offenses'), false);
  });

  it('matches a group when any of its categories is picked', async () => {
    const { document, mod } = await setUp();
    clickPill(document, 'categoryPills', 'Robbery');
    assert.equal(mod.groupMatches(DATA, 'Violent'), true);
    assert.equal(mod.groupMatches(DATA, 'Property'), false);
    assert.equal(mod.groupMatches(DATA, 'Society'), false);
  });
});
