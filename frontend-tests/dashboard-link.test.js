import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

import { JSDOM } from 'jsdom';

import { mixedIn, pressedIn } from './helpers/page.js';
import { FRONTEND } from './helpers/paths.js';

// The dashboard opened from a link that names a tab and filters, one of them wrong.

const ADDRESS = 'http://localhost/dashboard.html?cities=sd,SF,XX&crimes=Violent,Burglary&from=2025-03-01&measure=rate#statistics';

const tick = () => new Promise((resolve) => { setTimeout(resolve, 0); });
async function waitFor(ready, what) {
  for (let tries = 0; tries < 500; tries += 1) {
    if (ready()) return;
    await tick();
  }
  throw new Error(`Timed out waiting for ${what}`);
}

const { window } = new JSDOM(readFileSync(join(FRONTEND, 'dashboard.html'), 'utf8'), { url: ADDRESS });
const { document } = window;
globalThis.window = window;
globalThis.document = document;
window.matchMedia = () => ({ matches: false });
let draws = 0;
globalThis.Plotly = { react(element, traces, layout) { draws += 1; element.layout = layout; }, relayout() {}, purge() {}, Plots: { resize() {} } };
globalThis.fetch = async (url) => {
  const text = readFileSync(join(FRONTEND, url), 'utf8');
  return { ok: true, text: async () => text, json: async () => JSON.parse(text) };
};

const byId = (id) => document.getElementById(id);
const message = () => document.querySelector('main > .link-message');

await import(pathToFileURL(join(FRONTEND, 'dashboard/app.js')).href);
await waitFor(() => /^Data exported/.test(byId('status').textContent), 'the dashboard to load');

describe('the dashboard opened from a link with filters', () => {
  it('opens the tab the link names', () => {
    assert.equal(document.querySelector('[role="tab"][aria-selected="true"]').dataset.tab, 'statistics');
    assert.equal(byId('statisticsPanel').hidden, false);
  });

  it('sets the filters the link names and leaves the rest at their defaults', () => {
    assert.deepEqual(pressedIn(document, 'cityToggles'), ['San Diego', 'San Francisco']);
    assert.deepEqual(pressedIn(document, 'groupPills'), ['Violent']);
    assert.deepEqual(mixedIn(document, 'groupPills'), ['Property']);
    assert.ok(pressedIn(document, 'categoryPills').includes('Burglary'));
    assert.equal(byId('startDate').value, '2025-03-01');
    assert.equal(byId('endDate').value, byId('endDate').max, 'the end the link left out is the data\'s last day');
    assert.deepEqual(pressedIn(document, 'rangePills'), [], 'no preset covers these dates');
    assert.deepEqual(pressedIn(document, 'measurePills'), ['Per 100,000 residents']);
    assert.match(byId('dashboardMeta').textContent, /^San Diego, San Francisco · Violent \+ Burglary · Mar 1, 2025 – /);
  });

  it('unfolds the categories, since the group pills alone cannot show a single category', () => {
    assert.equal(byId('categoryToggle').getAttribute('aria-expanded'), 'true');
    assert.equal(byId('categoryPills').hidden, false);
  });

  it('counts all four settings as changed, each with its reset', () => {
    assert.match(document.querySelector('.filter-tools .modified-badge').textContent, /4 filters changed/);
    assert.equal([...document.querySelectorAll('.filter-reset')].filter((button) => !button.hidden).length, 4);
  });

  it('says above the tabs what the link set and what it could not use', () => {
    assert.equal(message().nextElementSibling, byId('tabBar'));
    assert.equal(message().getAttribute('role'), 'status');
    assert.equal(message().querySelector('.state-text').textContent, 'This link set the cities, crimes, dates and measure.');
    assert.match(message().querySelector('.state-detail').textContent, /^No city is called XX\. Reset filters returns to the defaults\.$/);
  });

  it('draws the page once for the link, not once for the defaults and again for the link', () => {
    const { length } = document.querySelectorAll('#statsKpiGrid > *');
    assert.ok(length > 0);
    assert.ok(draws <= 2, `the Statistics tab has two charts; drew ${draws}`);
  });

  it('dismisses the message, and Reset filters returns to the defaults', () => {
    message().querySelector('button').click();
    assert.equal(message(), null);
    document.querySelector('.filter-reset-all').click();
    assert.deepEqual(pressedIn(document, 'cityToggles'), ['Los Angeles', 'San Diego', 'San Francisco']);
    assert.deepEqual(pressedIn(document, 'rangePills'), ['All data']);
    assert.deepEqual(pressedIn(document, 'measurePills'), ['Offense count']);
    assert.equal(document.querySelector('.filter-tools .modified-badge').hidden, true);
  });

  it('leaves the address as it came and stores nothing', () => {
    assert.equal(window.location.href, ADDRESS);
    assert.equal(window.localStorage.length, 0);
    assert.equal(window.sessionStorage.length, 0);
  });
});
