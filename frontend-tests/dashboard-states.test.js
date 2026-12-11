import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

import { clickPill, loadPage, pressedIn } from './helpers/page.js';
import { FRONTEND } from './helpers/paths.js';

// The dashboard's own states, in one run of the page: loading, a failed load and its retry, and a
// tab that fails to draw while the filter bar and the other tabs keep working.

const tick = () => new Promise((resolve) => { setTimeout(resolve, 0); });
async function waitFor(ready, what) {
  for (let tries = 0; tries < 500; tries += 1) {
    if (ready()) return;
    await tick();
  }
  throw new Error(`Timed out waiting for ${what}`);
}

const { window, document } = loadPage();
window.matchMedia = () => ({ matches: false });
let failDraw = null;
globalThis.Plotly = {
  react(element, traces, layout) {
    if (failDraw?.(element)) throw new Error('The chart library failed');
    element.layout = layout;
  },
  relayout() {},
  purge() {},
  Plots: { resize() {} },
};
const served = (url) => {
  const text = readFileSync(join(FRONTEND, url), 'utf8');
  return { ok: true, text: async () => text, json: async () => JSON.parse(text) };
};
let failFile = 'data/daily_counts.json';
// The first requests wait here, so the loading state can be seen before anything arrives.
let arrive;
const arrival = new Promise((resolve) => { arrive = resolve; });
globalThis.fetch = async (url) => {
  await arrival;
  return url === failFile ? { ok: false, status: 503 } : served(url);
};

const errors = [];
const logged = console.error;
console.error = (error) => errors.push(error);

const main = document.querySelector('main');
const status = () => document.getElementById('status');
const message = () => main.querySelector(':scope > .state-message');
const openTab = (name) => document.querySelector(`[role="tab"][data-tab="${name}"]`).click();
const panelMessage = (name) => document.querySelector(`#${name}Panel > .state-message`);

describe('the dashboard\'s states', () => {
  it('says it is loading above the tabs and holds the charts\' places', async () => {
    const loading = import(pathToFileURL(join(FRONTEND, 'dashboard/app.js')).href);
    await waitFor(() => message(), 'the loading message');
    assert.equal(main.getAttribute('aria-busy'), 'true');
    assert.ok(message().classList.contains('state-loading'));
    assert.equal(message().nextElementSibling, document.getElementById('tabBar'), 'the message sits just above the tabs');
    assert.equal(status().getAttribute('role'), 'status');
    assert.equal(status().textContent, 'Loading data…');
    arrive();
    await loading;
  });

  it('reports a failed load where the reader is looking, names the file and offers another try', async () => {
    await waitFor(() => message()?.classList.contains('state-error'), 'the load to fail');
    assert.equal(main.hasAttribute('aria-busy'), false);
    assert.equal(message().getAttribute('role'), 'alert');
    assert.equal(message().querySelector('.state-text').textContent, 'The data could not be loaded.');
    assert.match(message().querySelector('.state-detail').textContent, /daily_counts\.json.*503.*try again/i);
    assert.match(status().textContent, /^Error loading data: /);
    assert.ok(status().classList.contains('error'));
    assert.equal(document.querySelectorAll('#cityToggles button').length, 0, 'no filter bar without data');
  });

  it('loads on a retry once the file is back, and clears every sign of the failure', async () => {
    failFile = null;
    message().querySelector('button').click();
    await waitFor(() => /^Data exported/.test(status().textContent), 'the retry to load');
    assert.equal(message(), null);
    assert.equal(status().classList.contains('error'), false);
    assert.equal(main.hasAttribute('aria-busy'), false);
    assert.equal(document.querySelectorAll('#cityToggles button').length, 3);
    assert.equal(document.querySelectorAll('#cityToggles button').length, 3, 'the filter bar is built once');
    assert.equal(panelMessage('compare'), null);
  });

  it('keeps a tab that fails to draw to itself: the filters and the other tabs still work', async () => {
    failDraw = (element) => element.id === 'trendChart';
    openTab('trends');
    const failed = panelMessage('trends');
    assert.ok(failed.classList.contains('state-error'));
    assert.equal(failed.querySelector('.state-text').textContent, 'This tab could not be drawn.');
    assert.match(failed.querySelector('.state-detail').textContent, /filters are unchanged/);

    clickPill(document, 'measurePills', 'Per 100,000 residents');
    assert.deepEqual(pressedIn(document, 'measurePills'), ['Per 100,000 residents'], 'the filter bar still answers');
    assert.match(document.getElementById('dashboardMeta').textContent, /offenses$/);
    assert.equal(document.querySelectorAll('#trendsPanel > .state-message').length, 1, 'one message, not one per try');

    openTab('statistics');
    assert.equal(panelMessage('statistics'), null);
    assert.ok(document.querySelectorAll('#statsKpiGrid > *').length > 0, 'another tab draws as usual');
  });

  it('draws the tab again on Try again once the cause is gone, with the filters as they were left', async () => {
    openTab('trends');
    failDraw = null;
    panelMessage('trends').querySelector('button').click();
    assert.equal(panelMessage('trends'), null);
    assert.ok(document.getElementById('trendChart').layout, 'the chart is drawn');
    assert.deepEqual(pressedIn(document, 'measurePills'), ['Per 100,000 residents']);
    console.error = logged;
    assert.ok(errors.length >= 2, 'each failure went to the console');
  });
});
