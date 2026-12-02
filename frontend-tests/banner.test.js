import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { importFrontend, loadPage } from './helpers/page.js';
import { FRONTEND } from './helpers/paths.js';

/** Loads a page, serves data/ from disk, and sets up its banner with a fresh banner.js. */
async function bannerOn(file) {
  const { document } = loadPage(file);
  globalThis.fetch = async (url) => {
    const text = readFileSync(join(FRONTEND, url), 'utf8');
    return { ok: true, json: async () => JSON.parse(text) };
  };
  const themeChanges = [];
  const { setUpBanner } = await importFrontend('banner.js');
  await setUpBanner({ onThemeChange: () => themeChanges.push(document.documentElement.dataset.theme) });
  return { document, banner: document.getElementById('siteBanner'), themeChanges };
}

const buttonsOf = (banner) => [...banner.querySelectorAll('.banner-actions a')]
  .map((link) => [link.textContent, link.getAttribute('href'), link.classList.contains('secondary')]);

describe('the shared banner', () => {
  it('links the other pages in site order, the first as the filled button', async () => {
    const expected = {
      'index.html': [['Open the dashboard', 'dashboard.html', false], ['Recommendations', 'recommendations.html', true], ['About us', 'about.html', true]],
      'dashboard.html': [['Home', 'index.html', false], ['Recommendations', 'recommendations.html', true], ['About us', 'about.html', true]],
      'recommendations.html': [['Home', 'index.html', false], ['Open the dashboard', 'dashboard.html', true], ['About us', 'about.html', true]],
      'about.html': [['Home', 'index.html', false], ['Open the dashboard', 'dashboard.html', true], ['Recommendations', 'recommendations.html', true]],
    };
    for (const [file, buttons] of Object.entries(expected)) {
      const { banner } = await bannerOn(file);
      assert.deepEqual(buttonsOf(banner), buttons, file);
    }
  });

  it('shows the same title, intro and emblems on every page, and each page has only the one banner', async () => {
    const texts = [];
    for (const file of ['index.html', 'dashboard.html', 'recommendations.html', 'about.html']) {
      const { document, banner } = await bannerOn(file);
      assert.equal(document.querySelectorAll('h1').length, 1, `${file}: the banner holds the page's only h1`);
      assert.equal(document.querySelectorAll('#themeToggle').length, 1, file);
      texts.push(banner.querySelector('.header-text').textContent.replace(/\s+/g, ' ').replace(/(Home|Open the dashboard|Recommendations|About us)/g, ''));
    }
    assert.equal(new Set(texts).size, 1, 'one banner text, whatever the page');
  });

  it('shows the three cities\' emblems, each described and at one shared height', async () => {
    const { banner } = await bannerOn('index.html');
    const images = [...banner.querySelectorAll('.banner-emblems img')];
    assert.deepEqual(images.map((image) => image.getAttribute('src')),
      ['images/la-city-seal.png', 'images/sd-police-patch.png', 'images/sf-police-patch.png']);
    for (const image of images) {
      assert.ok(image.alt.length > 10, image.getAttribute('src'));
      assert.ok(readFileSync(join(FRONTEND, image.getAttribute('src'))).length > 0);
      assert.equal(image.getAttribute('height'), '240', 'every file is 240 px tall, so the page shows them at one height');
    }
  });

  it('draws California\'s counties behind the text, turned so the coast lies along the bottom edge', async () => {
    const { banner } = await bannerOn('dashboard.html');
    const svg = banner.querySelector('#countyOutlines');
    assert.equal(svg.getAttribute('aria-hidden'), 'true');
    assert.equal(svg.querySelectorAll('path').length, 58, 'one path per county');
    assert.equal(svg.getAttribute('preserveAspectRatio'), 'xMidYMax meet', 'the whole map fits its box, coast at the bottom');
    const [, , width, height] = svg.getAttribute('viewBox').split(' ').map(Number);
    assert.ok(width > 2 * height, `turned, the state is much wider than tall (${width} × ${height})`);
  });

  it('opens in dark mode, names the action in the toggle, and tells the page after each switch', async () => {
    const { document, themeChanges } = await bannerOn('about.html');
    const toggle = document.getElementById('themeToggle');
    assert.equal(document.documentElement.dataset.theme, 'dark');
    assert.equal(toggle.textContent.trim(), 'Light mode');
    assert.equal(toggle.title, 'Switch to light mode');
    toggle.click();
    assert.equal(document.documentElement.dataset.theme, 'light');
    assert.equal(toggle.textContent.trim(), 'Dark mode');
    assert.equal(toggle.title, 'Switch to dark mode');
    assert.deepEqual(themeChanges, ['light']);
  });
});
