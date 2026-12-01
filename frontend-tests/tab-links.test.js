import assert from 'node:assert/strict';
import { it } from 'node:test';

import { importFrontend, loadPage } from './helpers/page.js';

// The home page links to dashboard.html#compare, #statistics and #map. The tab shows before the data
// loads, so a fetch that never settles keeps the test to the tab bar.
it('opens the tab named in the address', async () => {
  const { window, document } = loadPage();
  window.location.hash = '#map';
  window.matchMedia = () => ({ matches: false });
  globalThis.fetch = () => new Promise(() => {});
  await importFrontend('app.js');
  const selected = [...document.querySelectorAll('#tabBar [role="tab"]')].filter((tab) => tab.getAttribute('aria-selected') === 'true');
  assert.deepEqual(selected.map((tab) => tab.dataset.tab), ['map']);
  assert.equal(document.getElementById('mapPanel').hidden, false);
  assert.equal(document.getElementById('trendsPanel').hidden, true);
});
