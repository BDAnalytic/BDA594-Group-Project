import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

import { clickPill, importFrontend, loadPage, mixedIn, pressedIn } from './helpers/page.js';
import { FRONTEND } from './helpers/paths.js';

// The filter bar as a toolbar, in one run of the dashboard from a plain address: what a fresh visit
// shows, the folded categories, the count of changed filters, the resets and their scopes, and the
// bar's open, closed and docked states.

const tick = () => new Promise((resolve) => { setTimeout(resolve, 0); });
async function waitFor(ready, what) {
  for (let tries = 0; tries < 500; tries += 1) {
    if (ready()) return;
    await tick();
  }
  throw new Error(`Timed out waiting for ${what}`);
}

const { nextToolbarState } = await importFrontend('dashboard/toolbar.js');

describe('the toolbar\'s states', () => {
  const fresh = { mode: 'auto', expanded: true, docked: false };
  const scroll = (docked, busy = false) => ({ type: 'scroll', docked, busy });

  it('closes as it docks and opens as it returns, in automatic mode', () => {
    const docked = nextToolbarState(fresh, scroll(true));
    assert.deepEqual(docked, { mode: 'auto', expanded: false, docked: true });
    assert.deepEqual(nextToolbarState(docked, scroll(false)), fresh);
  });

  it('changes nothing while the scroll position stays on the same side of the docking point', () => {
    assert.equal(nextToolbarState(fresh, scroll(false)), fresh);
    const docked = nextToolbarState(fresh, scroll(true));
    assert.equal(nextToolbarState(docked, scroll(true)), docked);
  });

  it('does not dock while the keyboard is on one of its controls, and docks once it has left', () => {
    assert.equal(nextToolbarState(fresh, scroll(true, true)), fresh);
    assert.deepEqual(nextToolbarState(fresh, scroll(true, false)), { mode: 'auto', expanded: false, docked: true });
  });

  it('stays as the reader left it in manual mode, wherever the page scrolls', () => {
    const closed = nextToolbarState(fresh, { type: 'toggle' });
    assert.deepEqual(closed, { mode: 'manual', expanded: false, docked: false });
    assert.deepEqual(nextToolbarState(closed, scroll(true)), { mode: 'manual', expanded: false, docked: true });
    const openDocked = nextToolbarState(nextToolbarState(fresh, scroll(true)), { type: 'toggle' });
    assert.deepEqual(openDocked, { mode: 'manual', expanded: true, docked: true });
    assert.deepEqual(nextToolbarState(openDocked, scroll(false)), { mode: 'manual', expanded: true, docked: false });
    assert.deepEqual(nextToolbarState(openDocked, scroll(true, true)), openDocked);
  });

  it('returns to automatic mode on request, open or closed as the scroll position has it', () => {
    const openDocked = { mode: 'manual', expanded: true, docked: true };
    assert.deepEqual(nextToolbarState(openDocked, { type: 'follow' }), { mode: 'auto', expanded: false, docked: true });
    const closedInPlace = { mode: 'manual', expanded: false, docked: false };
    assert.deepEqual(nextToolbarState(closedInPlace, { type: 'follow' }), fresh);
  });
});

const { window, document } = loadPage();
window.matchMedia = () => ({ matches: false });
globalThis.Plotly = { react(element, traces, layout) { element.layout = layout; }, relayout() {}, purge() {}, Plots: { resize() {} } };
globalThis.fetch = async (url) => {
  const text = readFileSync(join(FRONTEND, url), 'utf8');
  return { ok: true, text: async () => text, json: async () => JSON.parse(text) };
};
// Run at once, so a scroll is measured before the next line of a test.
window.requestAnimationFrame = (callback) => { callback(); return 0; };

const byId = (id) => document.getElementById(id);
const bar = byId('filterBar');
const panel = byId('filterPanel');
const dock = byId('filterDock');
const toggle = () => bar.querySelector('.filter-toggle');
const follow = () => bar.querySelector('.filter-follow');
const badge = () => bar.querySelector('.filter-tools .modified-badge');
const resetAll = () => bar.querySelector('.filter-reset-all');
const resetOf = (setting) => bar.querySelector(`.filter-reset[aria-label="Reset ${setting}"]`);
const shownResets = () => [...bar.querySelectorAll('.filter-reset')].filter((button) => !button.hidden).map((button) => button.getAttribute('aria-label'));
const summary = () => byId('dashboardMeta').textContent;
const changed = () => (badge().hidden ? 0 : Number(badge().querySelector('[aria-hidden]').textContent));
const setDate = (id, value) => {
  byId(id).value = value;
  byId(id).dispatchEvent(new window.Event('change'));
};
/** Scrolls the page so the bar's place is `bottom` pixels from the top of the window. */
const scrollPlaceTo = (bottom) => {
  dock.getBoundingClientRect = () => ({ height: 300, bottom, left: 24, width: 1200 });
  window.scrollY = 600;
  window.dispatchEvent(new window.Event('scroll'));
};

await import(pathToFileURL(join(FRONTEND, 'dashboard/app.js')).href);
await waitFor(() => /^Data exported/.test(byId('status').textContent), 'the dashboard to load');
const defaultSummary = summary();

describe('the filter bar on a fresh visit', () => {
  it('is open, in its place, with nothing marked as changed', () => {
    assert.equal(toggle().getAttribute('aria-expanded'), 'true');
    assert.equal(toggle().textContent, 'Hide filters');
    assert.equal(toggle().getAttribute('aria-controls'), 'filterPanel');
    assert.equal(panel.hidden, false);
    assert.equal(bar.classList.contains('is-docked'), false);
    assert.equal(follow().hidden, true, 'automatic mode needs no way back to itself');
    assert.equal(changed(), 0);
    assert.equal(resetAll().disabled, true);
    assert.deepEqual(shownResets(), []);
    assert.equal(document.querySelector('.link-message'), null, 'a plain address sets nothing and says nothing');
  });

  it('shows cities, measure, dates and crime groups, with the categories folded away', () => {
    const categories = byId('categoryToggle');
    assert.equal(categories.getAttribute('aria-expanded'), 'false');
    assert.equal(categories.getAttribute('aria-controls'), 'categoryPills');
    assert.equal(byId('categoryPills').hidden, true);
    assert.equal(byId('categorySummary').textContent, 'All 16 selected');
    for (const id of ['cityToggles', 'measurePills', 'rangePills', 'groupPills']) assert.equal(byId(id).hidden, false, id);
  });

  it('unfolds and folds the categories without changing what is picked', () => {
    clickPill(document, 'groupPills', 'Violent');
    const picked = pressedIn(document, 'categoryPills');
    const before = summary();
    byId('categoryToggle').click();
    assert.equal(byId('categoryToggle').getAttribute('aria-expanded'), 'true');
    assert.equal(byId('categoryPills').hidden, false);
    byId('categoryToggle').click();
    assert.equal(byId('categoryPills').hidden, true);
    assert.deepEqual(pressedIn(document, 'categoryPills'), picked);
    assert.equal(summary(), before);
    clickPill(document, 'groupPills', 'All');
    assert.equal(summary(), defaultSummary);
  });
});

describe('the count of changed filters and the resets', () => {
  it('counts each setting once, however many clicks changed it', () => {
    clickPill(document, 'cityToggles', 'Los Angeles');
    assert.equal(changed(), 1);
    clickPill(document, 'cityToggles', 'San Diego');
    assert.equal(changed(), 1, 'two cities off is still one changed setting');
    assert.match(badge().textContent, /1 filter changed from the default/);
    clickPill(document, 'measurePills', 'Per 100,000 residents');
    assert.equal(changed(), 2);
    setDate('startDate', '2025-03-01');
    setDate('endDate', '2025-09-30');
    assert.equal(changed(), 3, 'both ends of the range are one setting');
    clickPill(document, 'groupPills', 'Violent');
    clickPill(document, 'categoryPills', 'Burglary');
    assert.equal(changed(), 4, 'groups and categories are one setting');
    assert.match(badge().textContent, /4 filters changed from the defaults/);
    assert.equal(resetAll().disabled, false);
    assert.deepEqual(shownResets(), ['Reset cities', 'Reset measure', 'Reset dates', 'Reset crimes']);
  });

  it('shows a group as pressed, half-pressed or off, and counts the categories picked', () => {
    assert.deepEqual(pressedIn(document, 'groupPills'), ['Violent']);
    assert.deepEqual(mixedIn(document, 'groupPills'), ['Property']);
    assert.equal(byId('categorySummary').textContent, `${pressedIn(document, 'categoryPills').length} of 16 selected`);
  });

  it('resets one setting and leaves the other three as they were', () => {
    resetOf('cities').click();
    assert.deepEqual(pressedIn(document, 'cityToggles'), ['Los Angeles', 'San Diego', 'San Francisco']);
    assert.equal(changed(), 3);
    assert.deepEqual(shownResets(), ['Reset measure', 'Reset dates', 'Reset crimes']);
    assert.deepEqual(pressedIn(document, 'measurePills'), ['Per 100,000 residents']);
    assert.equal(byId('startDate').value, '2025-03-01');
    assert.deepEqual(pressedIn(document, 'groupPills'), ['Violent']);

    resetOf('dates').click();
    assert.deepEqual(pressedIn(document, 'rangePills'), ['All data']);
    assert.equal(changed(), 2);
    resetOf('crimes').click();
    assert.deepEqual(pressedIn(document, 'groupPills'), ['All', 'Violent', 'Property', 'Vehicle', 'Society', 'Other']);
    assert.equal(byId('categorySummary').textContent, 'All 16 selected');
    resetOf('measure').click();
    assert.deepEqual(pressedIn(document, 'measurePills'), ['Offense count']);
    assert.equal(changed(), 0);
    assert.equal(summary(), defaultSummary);
  });

  it('resets every filter at once, and nothing outside the filters', () => {
    // A tab of its own, a tab setting, and a bar the reader closed by hand.
    document.querySelector('[role="tab"][data-tab="trends"]').click();
    byId('trendIndexed').click();
    assert.equal(byId('trendIndexed').getAttribute('aria-pressed'), 'true');
    clickPill(document, 'cityToggles', 'San Francisco');
    clickPill(document, 'measurePills', 'Per 100,000 residents');
    clickPill(document, 'rangePills', 'Last 90 days');
    clickPill(document, 'groupPills', 'Society');
    assert.equal(changed(), 4);
    toggle().click();
    toggle().click();
    assert.equal(follow().hidden, false, 'manual mode');

    resetAll().click();
    assert.equal(changed(), 0);
    assert.equal(summary(), defaultSummary);
    assert.deepEqual(shownResets(), []);
    assert.equal(resetAll().disabled, true);
    assert.equal(byId('trendIndexed').getAttribute('aria-pressed'), 'true', 'the tab keeps its own setting');
    assert.equal(document.querySelector('[role="tab"][aria-selected="true"]').dataset.tab, 'trends', 'and stays open');
    assert.equal(follow().hidden, false, 'the bar stays in manual mode');
    assert.equal(panel.hidden, false, 'and open');
    follow().click();
    document.querySelector('[role="tab"][data-tab="compare"]').click();
  });
});

describe('the LA warning', () => {
  it('shows in full in the bar and in short for the docked line, and goes when LA or the groups do', () => {
    assert.match(byId('filterNote').textContent, /^LA's records before its 2024 NIBRS switch leave out most offenses without a victim, so its Society and Other numbers/);
    assert.equal(byId('filterNoteShort').textContent, 'LA\'s Society and Other numbers undercount.');
    assert.equal(byId('filterNoteShort').hidden, false);
    clickPill(document, 'groupPills', 'Violent');
    assert.equal(byId('filterNote').hidden, true);
    assert.equal(byId('filterNoteShort').hidden, true);
    assert.equal(byId('filterNoteShort').textContent, '');
    resetAll().click();
    assert.equal(byId('filterNoteShort').hidden, false);
  });
});

describe('the bar opening, closing and docking', () => {
  it('closes and opens on its button, switching to manual mode, with a way back to automatic', () => {
    toggle().click();
    assert.equal(panel.hidden, true);
    assert.equal(toggle().getAttribute('aria-expanded'), 'false');
    assert.equal(toggle().textContent, 'Show filters');
    assert.ok(bar.classList.contains('is-collapsed'));
    assert.equal(summary(), defaultSummary, 'the closed bar still names the selection');
    assert.equal(follow().hidden, false);
    follow().click();
    assert.equal(follow().hidden, true);
    assert.equal(panel.hidden, false, 'in its place, automatic mode is open');
    assert.equal(document.activeElement, toggle(), 'the keyboard is handed to the button that stays');
  });

  it('docks closed once its place has scrolled under the top of the window, and holds that place', () => {
    scrollPlaceTo(40);
    assert.ok(bar.classList.contains('is-docked'));
    assert.ok(document.querySelector('main').classList.contains('filters-docked'));
    assert.equal(panel.hidden, true);
    assert.equal(dock.style.minHeight, '300px', 'nothing below the bar moves');
    assert.equal(document.querySelector('main').style.getPropertyValue('--filter-dock-width'), '1200px');
    assert.equal(summary(), defaultSummary);
  });

  it('opens over the page on request and closes on Escape, handing the keyboard back', () => {
    toggle().click();
    assert.equal(panel.hidden, false);
    assert.ok(bar.classList.contains('is-docked'), 'still docked');
    byId('startDate').focus();
    byId('startDate').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(panel.hidden, true);
    assert.equal(document.activeElement, toggle());
    follow().click();
  });

  it('returns to its place, open, when the reader scrolls back up', () => {
    scrollPlaceTo(400);
    assert.equal(bar.classList.contains('is-docked'), false);
    assert.equal(panel.hidden, false);
    assert.equal(dock.style.minHeight, '');
    assert.equal(follow().hidden, true);
  });

  it('keeps its open or closed state across a tab switch and a filter reset', () => {
    toggle().click();
    document.querySelector('[role="tab"][data-tab="map"]').click();
    assert.equal(panel.hidden, true);
    clickPill(document, 'measurePills', 'Per 100,000 residents');
    resetAll().click();
    assert.equal(panel.hidden, true);
    assert.equal(follow().hidden, false);
    follow().click();
    document.querySelector('[role="tab"][data-tab="compare"]').click();
  });
});

describe('what the dashboard keeps', () => {
  it('stores nothing about the analysis: no filter, tab, or bar state', () => {
    assert.equal(window.localStorage.length, 0);
    assert.equal(window.sessionStorage.length, 0);
    assert.equal(document.cookie, '');
    assert.equal(window.location.search, '', 'and writes nothing to the address');
    assert.equal(window.location.hash, '');
  });
});
