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
  const { setUpBanner } = await importFrontend('shared/banner.js');
  await setUpBanner({ onThemeChange: () => themeChanges.push(document.documentElement.dataset.theme) });
  return { document, banner: document.getElementById('siteBanner'), themeChanges };
}

const buttonsOf = (banner) => [...banner.querySelectorAll('.banner-actions a')]
  .map((link) => [link.textContent, link.getAttribute('href'), link.getAttribute('aria-current')]);

describe('the shared banner', () => {
  it('shows all four pages in site order on every page, marking only the open one as current', async () => {
    const pages = [['Home', 'index.html'], ['Dashboard', 'dashboard.html'], ['Lessons & Recommendations', 'recommendations.html'], ['About us', 'about.html']];
    for (const [, file] of pages) {
      const { banner } = await bannerOn(file);
      const expected = pages.map(([label, href]) => [label, href, href === file ? 'page' : null]);
      assert.deepEqual(buttonsOf(banner), expected, file);
    }
  });

  it('keeps the page links in a slim row for the top of the window, hidden until the banner scrolls away', async () => {
    const pages = [['Home', 'index.html'], ['Dashboard', 'dashboard.html'], ['Lessons & Recommendations', 'recommendations.html'], ['About us', 'about.html']];
    for (const [, file] of pages) {
      const { document, banner } = await bannerOn(file);
      const nav = document.getElementById('siteNav');
      assert.equal(document.querySelectorAll('#siteNav').length, 1, file);
      assert.equal(nav.hidden, true, `${file}: out of sight, the tab order and the reading order while the banner shows`);
      assert.equal(nav.getAttribute('aria-label'), 'Pages');
      assert.deepEqual([...nav.querySelectorAll('a')].map((link) => [link.textContent, link.getAttribute('href'), link.getAttribute('aria-current')]),
        buttonsOf(banner), `${file}: the same links, in the same order, with the same page marked`);

      // The banner leaves through the top of the window, then comes back.
      const { window } = document.defaultView;
      banner.getBoundingClientRect = () => ({ height: 300, bottom: -20 });
      window.dispatchEvent(new window.Event('scroll'));
      assert.equal(nav.hidden, false, file);
      banner.getBoundingClientRect = () => ({ height: 300, bottom: 120 });
      window.dispatchEvent(new window.Event('scroll'));
      assert.equal(nav.hidden, true, file);
    }
  });

  it('shows the same title, intro and emblems on every page, and each page has only the one banner', async () => {
    const texts = [];
    for (const file of ['index.html', 'dashboard.html', 'recommendations.html', 'about.html']) {
      const { document, banner } = await bannerOn(file);
      assert.equal(document.querySelectorAll('h1').length, 1, `${file}: the banner holds the page's only h1`);
      assert.equal(document.querySelectorAll('#themeToggle').length, 1, file);
      texts.push(banner.querySelector('.header-text').textContent.replace(/\s+/g, ' '));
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
    assert.equal(toggle.dataset.tip, 'Switch to light mode');
    toggle.click();
    assert.equal(document.documentElement.dataset.theme, 'light');
    assert.equal(toggle.textContent.trim(), 'Dark mode');
    assert.equal(toggle.dataset.tip, 'Switch to dark mode');
    assert.deepEqual(themeChanges, ['light']);
  });

  it('saves the theme, and only the theme, when the reader switches it', async () => {
    const { document } = await bannerOn('dashboard.html');
    const storage = document.defaultView.localStorage;
    assert.equal(storage.length, 0, 'nothing is stored until the reader switches the theme');
    document.getElementById('themeToggle').click();
    assert.equal(storage.getItem('bda594-theme'), 'light');
    document.getElementById('themeToggle').click();
    assert.equal(storage.getItem('bda594-theme'), 'dark');
    assert.equal(storage.length, 1);
    assert.equal(document.defaultView.sessionStorage.length, 0);
    assert.equal(document.cookie, '');
  });

  it('opens in the saved theme: theme.js applies it in the <head> and the toggle offers the other one', async () => {
    const source = readFileSync(join(FRONTEND, 'shared/theme.js'), 'utf8');
    for (const [saved, expected] of [['light', 'light'], ['dark', 'dark'], ['purple', 'dark'], [null, 'dark']]) {
      const { window, document } = loadPage('index.html');
      if (saved) window.localStorage.setItem('bda594-theme', saved);
      new Function('window', 'document', source)(window, document);
      assert.equal(document.documentElement.dataset.theme, expected, `saved ${saved}`);
      const { setUpBanner } = await importFrontend('shared/banner.js');
      await setUpBanner();
      assert.equal(document.getElementById('themeToggle').dataset.tip, expected === 'light' ? 'Switch to dark mode' : 'Switch to light mode');
    }
  });

  it('keeps its default when storage is blocked, as in an embedded page', () => {
    const source = readFileSync(join(FRONTEND, 'shared/theme.js'), 'utf8');
    const { document } = loadPage('index.html');
    const blocked = { get localStorage() { throw new Error('blocked'); } };
    assert.doesNotThrow(() => new Function('window', 'document', source)(blocked, document));
    assert.equal(document.documentElement.dataset.theme, 'dark');
  });

  it('loads theme.js first in every page, before the stylesheets', () => {
    for (const file of ['index.html', 'dashboard.html', 'recommendations.html', 'about.html']) {
      const head = readFileSync(join(FRONTEND, file), 'utf8').split('</head>')[0];
      assert.ok(head.includes('<script src="shared/theme.js"></script>'), file);
      assert.ok(head.indexOf('shared/theme.js') < head.indexOf('rel="stylesheet"'), `: before the first stylesheet`);
    }
  });
});
