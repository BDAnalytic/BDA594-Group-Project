import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { JSDOM } from 'jsdom';

import { importFrontend, loadPage } from './helpers/page.js';

// The shared components: state messages and announcements (feedback.js), the modified badge and
// reset button (controls.js), the figure head and its save status (figure-export.js), and the
// section navigation (section-nav.js) on a page that is not the About page.

const tick = () => new Promise((resolve) => { setTimeout(resolve, 0); });

describe('state messages', () => {
  it('give each state its own class and role, with only a failure interrupting', async () => {
    loadPage('index.html');
    const { stateMessage } = await importFrontend('shared/feedback.js');
    const roles = Object.fromEntries(['loading', 'info', 'empty', 'missing', 'partial', 'error'].map((kind) => {
      const block = stateMessage(kind, 'Text');
      assert.ok(block.classList.contains(`state-${kind}`), kind);
      return [kind, block.getAttribute('role')];
    }));
    assert.deepEqual(roles, { loading: 'status', info: 'status', empty: 'status', missing: 'status', partial: 'status', error: 'alert' });
    assert.throws(() => stateMessage('zero', 'A zero is a result, not a state'), /Unknown state/);
  });

  it('carry a message, an optional second line and one optional button, all as text', async () => {
    loadPage('index.html');
    const { stateMessage } = await importFrontend('shared/feedback.js');
    let clicks = 0;
    const block = stateMessage('empty', 'No offenses match <b>these</b> filters.', {
      detail: 'Pick more crimes or a longer date range.',
      action: { label: 'Try again', onClick: () => { clicks += 1; } },
    });
    assert.equal(block.querySelector('.state-text').textContent, 'No offenses match <b>these</b> filters.');
    assert.equal(block.querySelector('b'), null, 'the message is text, never markup');
    assert.equal(block.querySelector('.state-detail').textContent, 'Pick more crimes or a longer date range.');
    const button = block.querySelector('button');
    assert.equal(button.type, 'button');
    button.click();
    assert.equal(clicks, 1);
    const plain = stateMessage('missing', 'San Diego does not record the time of day.');
    assert.equal(plain.querySelector('.state-detail'), null);
    assert.equal(plain.querySelector('button'), null);
  });

  it('show one message at the start of a container, replace it, and clear it', async () => {
    const { document } = loadPage('dashboard.html');
    const { showState } = await importFrontend('shared/feedback.js');
    const panel = document.getElementById('comparePanel');
    const children = panel.children.length;
    showState(panel, 'loading', 'Loading data…');
    showState(panel, 'error', 'This tab could not be drawn.');
    assert.equal(panel.querySelectorAll('.state-message').length, 1);
    assert.equal(panel.firstElementChild.textContent, 'This tab could not be drawn.');
    assert.equal(showState(panel), null);
    assert.equal(panel.children.length, children, 'clearing leaves the panel as it was');
  });

  it('announce through one polite live region that is on the page but not on screen', async () => {
    const { document } = loadPage('dashboard.html');
    const { announce } = await importFrontend('shared/feedback.js');
    announce('Saved compare-crime-mix.png');
    announce('Saved trends-offenses-over-time.png');
    const regions = document.querySelectorAll('#announcer');
    assert.equal(regions.length, 1);
    assert.equal(regions[0].getAttribute('aria-live'), 'polite');
    assert.ok(regions[0].classList.contains('visually-hidden'));
    assert.equal(regions[0].textContent, 'Saved trends-offenses-over-time.png');
  });
});

describe('the modified badge', () => {
  it('is hidden at the defaults and shows the count of changed settings, named for screen readers', async () => {
    loadPage('dashboard.html');
    const { modifiedBadge } = await importFrontend('shared/controls.js');
    const badge = modifiedBadge('filters');
    assert.equal(badge.element.hidden, true);
    badge.update(1);
    assert.equal(badge.element.hidden, false);
    assert.equal(badge.element.querySelector('[aria-hidden="true"]').textContent, '1');
    assert.equal(badge.element.querySelector('.visually-hidden').textContent, '1 filter changed from the default');
    badge.update(3);
    assert.equal(badge.element.querySelector('.visually-hidden').textContent, '3 filters changed from the defaults');
    assert.equal(badge.element.dataset.tip, '3 filters changed from the defaults');
    badge.update(0);
    assert.equal(badge.element.hidden, true, 'the badge goes when the settings are back at their defaults');
  });
});

describe('the reset button', () => {
  it('names its scope, resets on a click, and is disabled with nothing to reset', async () => {
    const { document } = loadPage('dashboard.html');
    const { resetButton } = await importFrontend('shared/controls.js');
    let resets = 0;
    const reset = resetButton('Reset filters', () => { resets += 1; });
    document.body.append(reset.element);
    assert.equal(reset.element.type, 'button');
    assert.equal(reset.element.textContent, 'Reset filters');
    assert.equal(reset.element.querySelector('svg').getAttribute('aria-hidden'), 'true');
    reset.element.click();
    assert.equal(resets, 1);
    reset.setAvailable(false);
    reset.element.click();
    assert.equal(resets, 1, 'a disabled button does nothing');
    assert.equal(reset.element.isConnected, true, 'and keeps its place');
    reset.setAvailable(true);
    reset.element.click();
    assert.equal(resets, 2);
  });
});

describe('the figure head', () => {
  it('wraps a heading where it stands and groups its tools at the end, for a tab to add to', async () => {
    const { document } = loadPage('dashboard.html');
    const { figureHead } = await importFrontend('shared/figure-export.js');
    const heading = document.querySelector('#trendsPanel h2');
    const next = heading.nextElementSibling;
    const first = document.createElement('button');
    const tools = figureHead(heading, first);
    const second = document.createElement('button');
    tools.append(second);
    const row = heading.parentElement;
    assert.ok(row.classList.contains('figure-head'));
    assert.equal(row.nextElementSibling, next, 'the row takes the heading\'s place');
    assert.deepEqual([...row.children], [heading, tools]);
    assert.ok(tools.classList.contains('figure-tools'));
    assert.deepEqual([...tools.children], [first, second]);
  });

  it('gives every marked figure one head, with the download button in its tools', async () => {
    for (const page of ['dashboard.html', 'recommendations.html']) {
      const { document } = loadPage(page);
      const { addFigureDownloads } = await importFrontend('shared/figure-export.js');
      addFigureDownloads();
      const headings = [...document.querySelectorAll('[data-figure]')].filter((marker) => /^H[1-6]$/.test(marker.tagName));
      assert.ok(headings.length > 0, page);
      for (const heading of headings) {
        const tools = heading.parentElement.querySelector(':scope > .figure-tools');
        assert.ok(tools, `${page}: ${heading.textContent}`);
        assert.equal(tools.querySelectorAll('.figure-download').length, 1);
      }
    }
  });

  it('says a save is under way, blocks a second one, and reports a failure where the reader is looking', async () => {
    const { window, document } = loadPage('dashboard.html');
    globalThis.getComputedStyle = window.getComputedStyle.bind(window);
    const { addFigureDownloads } = await importFrontend('shared/figure-export.js');
    addFigureDownloads();
    const button = document.querySelector('#trendsPanel .figure-download');
    assert.equal(button.parentElement.querySelector('.figure-status'), null, 'no status until a save starts');
    const errors = [];
    const logged = console.error;
    console.error = (error) => errors.push(error);
    try {
      // The image helper is not available under test, so this save fails after it starts.
      button.click();
      const status = button.parentElement.querySelector('.figure-status');
      assert.equal(status.textContent, 'Saving…');
      assert.equal(button.disabled, true);
      assert.equal(button.getAttribute('aria-busy'), 'true');
      for (let tries = 0; tries < 50 && button.disabled; tries += 1) await tick();
      assert.equal(button.disabled, false, 'the button works again after the failure');
      assert.equal(button.hasAttribute('aria-busy'), false);
      assert.match(status.textContent, /^Could not save\./);
      assert.ok(status.classList.contains('figure-status-error'));
      assert.equal(status.hidden, false, 'a failure stays until the next try');
      assert.match(document.getElementById('announcer').textContent, /^Could not save Offenses over time as an image\./);
      assert.equal(errors.length, 1, 'the cause still goes to the console');
    } finally {
      console.error = logged;
    }
  });
});

describe('a save that works', () => {
  it('says Saved beside the button, announces the file, and frees the button', async () => {
    const { window, document } = loadPage('dashboard.html');
    globalThis.getComputedStyle = window.getComputedStyle.bind(window);
    const { downloadButton } = await importFrontend('shared/figure-export.js');
    // The smallest PNG there is: the signature, a header chunk and the end chunk.
    const png = Uint8Array.from([
      137, 80, 78, 71, 13, 10, 26, 10,
      0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137,
      0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
    ]);
    const canvas = { width: 1, height: 1, toBlob: (done) => done(new Blob([png], { type: 'image/png' })) };
    const button = downloadButton(() => 'A test figure', async () => canvas);
    document.querySelector('#trendsPanel h2').after(button);
    const errors = [];
    const logged = console.error;
    console.error = (error) => errors.push(error);
    try {
      button.click();
      const status = button.parentElement.querySelector('.figure-status');
      assert.equal(status.textContent, 'Saving…');
      for (let tries = 0; tries < 50 && button.disabled; tries += 1) await tick();
      // The test page cannot follow a download link and says so; nothing else may be logged.
      assert.deepEqual(errors.filter((error) => !/^Not implemented: navigation/.test(String(error))), []);
      assert.equal(status.textContent, 'Saved');
      assert.equal(status.classList.contains('figure-status-error'), false);
      assert.match(document.getElementById('announcer').textContent, /^Saved .*a-test-figure.*\.png$/i);
      assert.equal(button.disabled, false);
      assert.equal(canvas.width, 0, 'the canvas is released');
    } finally {
      console.error = logged;
    }
  });
});

describe('the section navigation on a page of its own', () => {
  /** A page with three sections, a contents list and a picker, none named as the About page names them. */
  function guidePage(hash = '') {
    const { window } = new JSDOM(`<!doctype html><html><body>
      <div id="layout">
        <nav id="contents"><ol>
          <li><a href="#one">One</a></li><li><a href="#two">Two</a></li><li><a href="#three">Three</a></li>
        </ol></nav>
        <div class="jump-box"><select id="jump"><option value="one">One</option><option value="two">Two</option><option value="three">Three</option></select></div>
        <section id="one" class="part"><h2>One</h2></section>
        <section id="two" class="part"><h2>Two</h2></section>
        <section id="three" class="part"><h2>Three</h2></section>
        <section id="stray" class="part"><h2>Stray</h2></section>
      </div></body></html>`, { url: `http://localhost/guide.html${hash}` });
    globalThis.window = window;
    globalThis.document = window.document;
    return window.document;
  }

  async function setUp(document) {
    const { setUpSectionNav } = await importFrontend('shared/section-nav.js');
    setUpSectionNav({
      layout: document.getElementById('layout'),
      toc: document.getElementById('contents'),
      picker: document.getElementById('jump'),
      sections: [...document.querySelectorAll('.part')],
      sectionIds: ['one', 'two', 'three'],
      pickerBoxSelector: '.jump-box',
    });
  }
  const current = (document) => document.querySelector('#contents [aria-current]')?.getAttribute('href');

  it('marks the first section, swaps in the picker and drops a section it was not given', async () => {
    const document = guidePage();
    await setUp(document);
    assert.equal(current(document), '#one');
    assert.equal(document.getElementById('jump').value, 'one');
    assert.ok(document.getElementById('layout').classList.contains('has-picker'));
    assert.equal(document.getElementById('stray'), null);
  });

  it('opens on the section the address names, and follows a pick and a contents link', async () => {
    const document = guidePage('#two');
    await setUp(document);
    assert.equal(current(document), '#two');
    const picker = document.getElementById('jump');
    picker.value = 'three';
    picker.dispatchEvent(new window.Event('change'));
    assert.equal(current(document), '#three');
    assert.equal(window.location.hash, '#three');
    document.querySelector('#contents a[href="#one"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    assert.equal(current(document), '#one');
    assert.equal(picker.value, 'one');
  });

  it('keeps each page\'s state to itself, so a second page starts clean', async () => {
    const first = guidePage('#three');
    await setUp(first);
    const second = guidePage();
    await setUp(second);
    assert.equal(current(second), '#one');
    assert.equal(current(first), '#three');
  });

  it('holds an arrival by address on its section while the page settles, until the reader scrolls', async () => {
    const document = guidePage('#two');
    const observers = [];
    window.ResizeObserver = class {
      constructor(callback) { this.callback = callback; this.targets = []; this.connected = true; observers.push(this); }
      observe(target) { this.targets.push(target); }
      disconnect() { this.connected = false; }
    };
    let landings = 0;
    document.getElementById('two').scrollIntoView = () => { landings += 1; };
    await setUp(document);
    const landing = observers.find((observer) => observer.targets.includes(document.body));
    assert.ok(landing, 'the height of the page is watched');
    landing.callback();
    landing.callback();
    assert.equal(landings, 2, 'each change in height scrolls to the section again');
    assert.equal(current(document), '#two');
    window.dispatchEvent(new window.Event('wheel'));
    assert.equal(landing.connected, false, 'the reader scrolling ends it');
    landing.callback();
    assert.equal(landings, 2);
  });

  it('does not hold the page anywhere when the address names no section', async () => {
    const document = guidePage();
    const observed = [];
    window.ResizeObserver = class {
      observe(target) { observed.push(target); }
      disconnect() {}
    };
    await setUp(document);
    assert.ok(!observed.includes(document.body));
  });
});
