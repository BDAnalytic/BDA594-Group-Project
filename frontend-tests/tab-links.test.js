import assert from 'node:assert/strict';
import { it } from 'node:test';

import { importFrontend, loadPage } from './helpers/page.js';

it('lists the tabs as Compare, Statistics, Correlation, Map, Trends and opens on Compare', () => {
  const { document } = loadPage();
  const tabs = [...document.querySelectorAll('#tabBar [role="tab"]')];
  assert.deepEqual(tabs.map((tab) => tab.textContent), ['Compare', 'Statistics', 'Correlation', 'Map', 'Trends']);
  assert.deepEqual(tabs.filter((tab) => tab.getAttribute('aria-selected') === 'true').map((tab) => tab.dataset.tab), ['compare']);
  const panels = [...document.querySelectorAll('.tab-panel')];
  assert.deepEqual(panels.map((panel) => panel.id), ['comparePanel', 'statisticsPanel', 'correlationPanel', 'mapPanel', 'trendsPanel']);
  assert.deepEqual(panels.filter((panel) => !panel.hidden).map((panel) => panel.id), ['comparePanel']);
});

// The home page links to dashboard.html#compare, #statistics and #map. The tab shows before the data
// loads, so a fetch that never settles keeps the test to the tab bar.
it('opens the tab named in the address', async () => {
  const { window, document } = loadPage();
  window.location.hash = '#map';
  window.matchMedia = () => ({ matches: false });
  globalThis.fetch = () => new Promise(() => {});
  await importFrontend('dashboard/app.js');
  const selected = [...document.querySelectorAll('#tabBar [role="tab"]')].filter((tab) => tab.getAttribute('aria-selected') === 'true');
  assert.deepEqual(selected.map((tab) => tab.dataset.tab), ['map']);
  assert.equal(document.getElementById('mapPanel').hidden, false);
  assert.equal(document.getElementById('trendsPanel').hidden, true);
});

it('opens the Correlation tab from dashboard.html#correlation', async () => {
  const { window, document } = loadPage();
  window.location.hash = '#correlation';
  window.matchMedia = () => ({ matches: false });
  globalThis.fetch = () => new Promise(() => {});
  await importFrontend('dashboard/app.js');
  const selected = [...document.querySelectorAll('#tabBar [role="tab"]')].filter((tab) => tab.getAttribute('aria-selected') === 'true');
  assert.deepEqual(selected.map((tab) => tab.dataset.tab), ['correlation']);
  assert.equal(document.getElementById('correlationPanel').hidden, false);
  assert.equal(document.getElementById('comparePanel').hidden, true);
});
