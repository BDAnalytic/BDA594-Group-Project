import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { JSDOM } from 'jsdom';

import { importFrontend, loadPage } from './helpers/page.js';
import { FRONTEND } from './helpers/paths.js';

const SECTION_IDS = ['introduction', 'motivation', 'methodology', 'data-sources', 'limitations', 'personnel', 'affiliation'];
const aboutCss = readFileSync(join(FRONTEND, 'about/about.css'), 'utf8');
const aboutSource = readFileSync(join(FRONTEND, 'about/about.js'), 'utf8');
const readData = (name) => readFileSync(join(FRONTEND, 'data', name), 'utf8');
/** A step and every step that depends on it, worked out here from the links, apart from about.js. */
function flowOf(id, links) {
  const flow = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const link of links) {
      if (flow.has(link.from) && !flow.has(link.to)) {
        flow.add(link.to);
        grew = true;
      }
    }
  }
  return flow;
}

const DATA_FILES = Object.fromEntries(['metadata.json', 'county_outlines.geojson', 'source_samples.json'].map((name) => [name, readData(name)]));
const METADATA = JSON.parse(DATA_FILES['metadata.json']);
const COMPATIBILITY_REPORT = readData('compatibility_report.md');

/** Serves the page's data folder from disk in place of fetch, failing the named files, and records each request. */
function stubFetch(failing, bodies) {
  const requests = [];
  globalThis.fetch = async (url) => {
    const name = String(url).split('/').pop();
    requests.push(name);
    const available = name in DATA_FILES && !failing.includes(name);
    return {
      ok: available,
      status: available ? 200 : 404,
      json: async () => JSON.parse(bodies[name] ?? DATA_FILES[name]),
    };
  };
  return requests;
}

/**
 * Loads about.html with an optional hash and a fresh about.js, and waits for the page to render,
 * recording console warnings and the data files requested. `prepare(document)` may edit the page
 * before the module reads it; `failing` names data files whose fetch should fail, and `bodies`
 * maps file names to JSON text served in place of the real file with a successful response.
 */
async function setUp(hash = '', prepare = () => {}, { failing = [], bodies = {} } = {}) {
  const { window, document } = loadPage('about.html');
  if (hash) window.location.hash = hash;
  prepare(document);
  const requests = stubFetch(failing, bodies);
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (message) => warnings.push(message);
  try {
    const about = await importFrontend('about/about.js');
    await about.ready;
    return { window, document, about, warnings, requests };
  } finally {
    console.warn = originalWarn;
  }
}

/** Resolves after jsdom finishes navigating to a fragment, which happens on a later timer tick. */
const hashChanged = (window) => new Promise((resolve) => { window.addEventListener('hashchange', resolve, { once: true }); });

const SECTION_HEIGHT = 500;

/**
 * Stands in for the browser's layout during scroll tracking. `scroll.anchorOffset` is the sections'
 * scroll-margin-top and `scroll.tops` maps section ids to their top in viewport pixels (default
 * 2000). Recorded IntersectionObserver instances are collected in `scroll.observers`.
 * `scroll.update()` plays the browser's part after a scroll: it intersects each section with the
 * latest observer's root-margin band, edges included, and calls back only with sections whose
 * state changed, as a real observer does. Animation frame requests wait in `scroll.frames` until
 * `scroll.flushFrames()` runs them.
 */
function stubScrollTracking(page, scroll) {
  const window = page.defaultView;
  scroll.observers = [];
  window.IntersectionObserver = class {
    constructor(callback, options) {
      Object.assign(this, { callback, options, targets: [], states: new Map(), disconnected: false });
      scroll.observers.push(this);
    }

    observe(target) { this.targets.push(target); }

    disconnect() { this.disconnected = true; }
  };
  window.getComputedStyle = () => ({ scrollMarginTop: `${scroll.anchorOffset}px` });
  for (const section of page.querySelectorAll('.about-section')) {
    section.getBoundingClientRect = () => ({ top: scroll.tops[section.id] ?? 2000 });
  }
  // jsdom lays out nothing, so the page would always look too short to scroll without these.
  Object.defineProperty(page.documentElement, 'scrollHeight', { get: () => scroll.scrollHeight ?? 10000, configurable: true });
  Object.defineProperty(window, 'scrollY', { get: () => scroll.scrollY ?? 0, configurable: true });
  scroll.frames = [];
  window.requestAnimationFrame = (callback) => scroll.frames.push(callback);
  scroll.flushFrames = () => {
    for (const callback of scroll.frames.splice(0)) callback();
  };
  scroll.update = () => {
    const observer = scroll.observers.at(-1);
    const [topMargin, , bottomMargin] = observer.options.rootMargin.split(' ').map((value) => -parseFloat(value));
    const bandTop = topMargin;
    const bandBottom = window.innerHeight - bottomMargin;
    const changed = [];
    for (const target of observer.targets) {
      const top = scroll.tops[target.id] ?? 2000;
      const isIntersecting = top <= bandBottom && top + SECTION_HEIGHT >= bandTop;
      if (observer.states.get(target) === isIntersecting) continue;
      observer.states.set(target, isIntersecting);
      changed.push({ target, isIntersecting });
    }
    if (changed.length) observer.callback(changed);
  };
}

const currentLinks = (document) => [...document.querySelectorAll('#aboutToc a[aria-current="location"]')].map((link) => link.getAttribute('href'));

/** Walks a stylesheet's blocks: [{ selector, media, declarations }], with declarations as { property: value }. */
function parseRules(css, media = null, rules = []) {
  let rest = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (let open = rest.indexOf('{'); open !== -1; open = rest.indexOf('{')) {
    const selector = rest.slice(0, open).trim();
    let depth = 0;
    let close = open;
    for (; close < rest.length; close += 1) {
      if (rest[close] === '{') depth += 1;
      if (rest[close] === '}') depth -= 1;
      if (depth === 0) break;
    }
    const body = rest.slice(open + 1, close);
    if (selector.startsWith('@')) {
      parseRules(body, selector, rules);
    } else {
      const declarations = Object.fromEntries(body.split(';')
        .map((declaration) => declaration.split(':').map((part) => part.trim()))
        .filter(([property, value]) => property && value));
      rules.push({ selector, media, declarations });
    }
    rest = rest.slice(close + 1);
  }
  return rules;
}

const RULES = parseRules(aboutCss);
const DARK = ':root[data-theme="dark"]';
const rulesFor = (selector) => RULES.filter((rule) => rule.selector.split(',').map((part) => part.trim()).includes(selector));

describe('the About page shell', () => {
  it('has the seven sections in order, each with one h2, and headings never skip a level', async () => {
    const { document } = await setUp();
    const sections = [...document.querySelectorAll('section')];
    assert.deepEqual(sections.map((section) => section.id), SECTION_IDS);
    for (const section of sections) assert.equal(section.querySelectorAll('h2').length, 1, section.id);
    const levels = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')].map((heading) => Number(heading.tagName[1]));
    assert.equal(levels[0], 1);
    for (let i = 1; i < levels.length; i += 1) assert.ok(levels[i] <= levels[i - 1] + 1, `heading level ${levels[i]} after ${levels[i - 1]}`);
  });

  it('shows the shared banner across the top, with a button to every page and this one marked current', async () => {
    const { window, document } = await setUp();
    const banner = document.querySelector('main > #siteBanner');
    assert.ok(banner.compareDocumentPosition(document.getElementById('aboutLayout')) & window.Node.DOCUMENT_POSITION_FOLLOWING,
      'the banner comes before the contents and the sections, so it spans the page');
    const buttons = [...banner.querySelectorAll('.banner-actions a')].map((link) => [link.textContent, link.getAttribute('href')]);
    assert.deepEqual(buttons, [['Home', 'index.html'], ['Dashboard', 'dashboard.html'], ['Lessons & Recommendations', 'recommendations.html'], ['About us', 'about.html']]);
    assert.equal(banner.querySelector('[aria-current="page"]').getAttribute('href'), 'about.html');
  });

  it('loads only the saved-theme script, the About modules, the stylesheets and the fonts', async () => {
    const { document } = await setUp();
    const scripts = [...document.querySelectorAll('script')].map((script) => script.getAttribute('src'));
    assert.deepEqual(scripts, ['shared/theme.js', 'about/about.js']);
    const sheets = [...document.querySelectorAll('link[rel="stylesheet"]')].map((link) => link.getAttribute('href'));
    assert.deepEqual(sheets.filter((href) => !href.startsWith('https://fonts.googleapis.com')), ['shared/tokens.css', 'shared/base.css', 'shared/hover-card.css', 'about/about.css']);
    assert.equal(sheets.filter((href) => href.startsWith('https://fonts.googleapis.com')).length, 1);
  });

  it('opens in dark mode and toggles to light, labelling the button with the action it offers', async () => {
    const { document } = await setUp();
    const toggle = document.getElementById('themeToggle');
    assert.equal(document.documentElement.dataset.theme, 'dark');
    assert.equal(toggle.textContent.trim(), 'Light mode');
    assert.equal(toggle.hasAttribute('aria-pressed'), false);

    toggle.click();
    assert.equal(document.documentElement.dataset.theme, 'light');
    assert.equal(toggle.textContent.trim(), 'Dark mode');
    assert.equal(toggle.hasAttribute('aria-pressed'), false);
  });
});

describe('section navigation', () => {
  it('lists every section in the table of contents and the picker', async () => {
    const { document } = await setUp();
    const toc = document.querySelector('nav#aboutToc');
    assert.deepEqual([...toc.querySelectorAll('a')].map((link) => link.getAttribute('href')), SECTION_IDS.map((id) => `#${id}`));
    const picker = document.getElementById('sectionPicker');
    assert.equal(picker.tagName, 'SELECT');
    assert.equal(document.querySelector('label[for="sectionPicker"]').textContent.trim(), 'Jump to section');
    assert.deepEqual([...picker.options].map((option) => option.value), SECTION_IDS);
  });

  it('swaps in the picker only after about.js wires it', async () => {
    const { document: bare } = loadPage('about.html');
    assert.ok(!bare.getElementById('aboutLayout').classList.contains('has-picker'));
    const { document } = await setUp();
    assert.ok(document.getElementById('aboutLayout').classList.contains('has-picker'));
  });

  it('marks the first section current with no hash and no IntersectionObserver', async () => {
    const { window, document } = await setUp();
    assert.equal(window.IntersectionObserver, undefined);
    assert.deepEqual(currentLinks(document), ['#introduction']);
    assert.equal(document.getElementById('sectionPicker').value, 'introduction');
  });

  it('marks the hash target current on load', async () => {
    const { document } = await setUp('#methodology');
    assert.deepEqual(currentLinks(document), ['#methodology']);
    assert.equal(document.getElementById('sectionPicker').value, 'methodology');
  });

  it('falls back to the first section when the hash is a malformed percent escape', async () => {
    const { window, document, warnings } = await setUp('#%');
    assert.equal(window.location.hash, '#%');
    assert.deepEqual(currentLinks(document), ['#introduction']);
    assert.equal(document.getElementById('sectionPicker').value, 'introduction');
    assert.deepEqual(warnings, []);
  });

  it('warns about a repeated section id and leaves its orphaned link and option out', async () => {
    const { document, warnings } = await setUp('', (page) => { page.getElementById('personnel').id = 'limitations'; });
    assert.ok(warnings.some((warning) => /sections\[5\] repeats the id "limitations"/.test(warning)), warnings.join('\n'));
    assert.ok(warnings.some((warning) => /#personnel has no section/.test(warning)), warnings.join('\n'));
    const tocTargets = [...document.querySelectorAll('#aboutToc a')].map((link) => link.getAttribute('href'));
    assert.deepEqual(tocTargets, SECTION_IDS.filter((id) => id !== 'personnel').map((id) => `#${id}`));
    const options = [...document.getElementById('sectionPicker').options].map((option) => option.value);
    assert.deepEqual(options, SECTION_IDS.filter((id) => id !== 'personnel'));
    assert.deepEqual(currentLinks(document), ['#introduction']);
    const matching = [...document.querySelectorAll('section')].filter((section) => section.id === 'limitations');
    assert.equal(matching.length, 1, 'the repeated section is removed');
    assert.equal(matching[0].querySelector('h2').textContent, 'Limitations and ethics');
    assert.deepEqual([...document.querySelectorAll('section')].map((section) => section.id), SECTION_IDS.filter((id) => id !== 'personnel'));
  });

  it('keeps one link and one option per section, warning about repeats and orphans', async () => {
    const { document, warnings } = await setUp('', (page) => {
      const firstItem = page.querySelector('#aboutToc li');
      firstItem.after(firstItem.cloneNode(true));
      page.getElementById('sectionPicker').add(new page.defaultView.Option('Nowhere', 'nowhere'));
    });
    assert.ok(warnings.some((warning) => /table-of-contents link for #introduction repeats an earlier one/.test(warning)), warnings.join('\n'));
    assert.ok(warnings.some((warning) => /section picker option for #nowhere has no section/.test(warning)), warnings.join('\n'));
    assert.deepEqual([...document.querySelectorAll('#aboutToc a')].map((link) => link.getAttribute('href')), SECTION_IDS.map((id) => `#${id}`));
    assert.deepEqual([...document.getElementById('sectionPicker').options].map((option) => option.value), SECTION_IDS);
    assert.deepEqual(currentLinks(document), ['#introduction']);
  });

  it('replaces links lost to typos, including one missing its "#", so both controls still mark the picked section', async () => {
    const { window, document, warnings } = await setUp('', (page) => {
      page.querySelector('#aboutToc a[href="#motivation"]').setAttribute('href', '#motivatoin');
      page.querySelector('#aboutToc a[href="#methodology"]').setAttribute('href', 'methodology');
    });
    assert.ok(warnings.some((warning) => /#motivatoin has no section/.test(warning)), warnings.join('\n'));
    assert.ok(warnings.some((warning) => /link for methodology has no section/.test(warning)), warnings.join('\n'));
    assert.ok(warnings.some((warning) => /link for #motivation was missing and is restored/.test(warning)), warnings.join('\n'));
    assert.ok(warnings.some((warning) => /link for #methodology was missing and is restored/.test(warning)), warnings.join('\n'));
    const links = [...document.querySelectorAll('#aboutToc a')];
    assert.deepEqual(links.map((link) => link.getAttribute('href')), SECTION_IDS.map((id) => `#${id}`), 'every link, and only these');
    assert.equal(links[1].textContent, 'Motivation and objectives');
    assert.equal(links[2].textContent, 'Methodology');

    const picker = document.getElementById('sectionPicker');
    picker.value = 'motivation';
    picker.dispatchEvent(new window.Event('change'));
    assert.deepEqual(currentLinks(document), ['#motivation']);
    assert.equal(picker.value, 'motivation');
  });

  it('restores a missing picker option from its link, in section order', async () => {
    const { document, warnings } = await setUp('#methodology', (page) => {
      page.querySelector('#sectionPicker option[value="methodology"]').remove();
    });
    assert.ok(warnings.some((warning) => /picker option for #methodology was missing and is restored/.test(warning)), warnings.join('\n'));
    const options = [...document.getElementById('sectionPicker').options];
    assert.deepEqual(options.map((option) => option.value), SECTION_IDS);
    assert.equal(options[2].textContent, 'Methodology');
    assert.equal(document.getElementById('sectionPicker').value, 'methodology');
    assert.deepEqual(currentLinks(document), ['#methodology']);
  });

  it('keeps the first of two links inside one list item', async () => {
    const { document, warnings } = await setUp('', (page) => {
      const firstLink = page.querySelector('#aboutToc a');
      firstLink.after(firstLink.cloneNode(true));
    });
    assert.ok(warnings.some((warning) => /table-of-contents link for #introduction repeats an earlier one/.test(warning)), warnings.join('\n'));
    assert.deepEqual([...document.querySelectorAll('#aboutToc a')].map((link) => link.getAttribute('href')), SECTION_IDS.map((id) => `#${id}`));
    assert.equal(document.querySelectorAll('#aboutToc li').length, SECTION_IDS.length);
    assert.deepEqual(currentLinks(document), ['#introduction']);
  });

  it('watches a one-pixel band at the anchor offset, rebuilt when a resize moves it', async () => {
    const scroll = { anchorOffset: 96, tops: {} };
    const { window } = await setUp('', (page) => stubScrollTracking(page, scroll));
    const { observers } = scroll;
    assert.equal(observers.length, 1);
    assert.equal(observers[0].options.rootMargin, `-103px 0px -${window.innerHeight - 104}px 0px`);
    assert.deepEqual(observers[0].targets.map((section) => section.id), SECTION_IDS);

    window.dispatchEvent(new window.Event('resize'));
    assert.equal(observers.length, 1, 'an unchanged line keeps the observer');
    Object.defineProperty(window, 'innerHeight', { value: 400, configurable: true });
    window.dispatchEvent(new window.Event('resize'));
    assert.equal(observers.length, 2);
    assert.ok(observers[0].disconnected);
    assert.equal(observers[1].options.rootMargin, '-103px 0px -296px 0px');

    scroll.anchorOffset = 24;
    window.dispatchEvent(new window.Event('resize'));
    assert.equal(observers.length, 3);
    assert.equal(observers[2].options.rootMargin, '-31px 0px -368px 0px');
  });

  it('keeps a picked section current while the previous section still reaches into view', async () => {
    const scroll = { anchorOffset: 96, tops: {} };
    const { window, document } = await setUp('', (page) => {
      Object.defineProperty(page.defaultView, 'innerHeight', { value: 400, configurable: true });
      stubScrollTracking(page, scroll);
    });
    const picker = document.getElementById('sectionPicker');
    picker.value = 'motivation';
    picker.dispatchEvent(new window.Event('change'));

    // The anchor jump leaves Motivation's top at its scroll margin; Introduction ends at 72 pixels.
    Object.assign(scroll.tops, { introduction: -400, motivation: 96, methodology: 900 });
    const [observer] = scroll.observers;
    observer.callback([
      { target: document.getElementById('introduction'), isIntersecting: true },
      { target: document.getElementById('motivation'), isIntersecting: true },
    ]);
    assert.equal(window.location.hash, '#motivation');
    assert.deepEqual(currentLinks(document), ['#motivation']);
    assert.equal(picker.value, 'motivation');
  });

  it('notices reaching and leaving the bottom when no intersection changes and no scrollend fires', async () => {
    const scroll = { anchorOffset: 96, tops: {}, scrollHeight: 3400, scrollY: 2960 };
    const { window, document } = await setUp('', (page) => {
      Object.defineProperty(page.defaultView, 'innerHeight', { value: 400, configurable: true });
      stubScrollTracking(page, scroll);
    });
    const placeAt = (offset) => Object.assign(scroll.tops, { introduction: -2700 - offset, limitations: -100 - offset, personnel: 60 - offset, affiliation: 300 - offset });

    placeAt(0);
    scroll.update();
    assert.deepEqual(currentLinks(document), ['#personnel']);

    // The last 40 pixels: Limitations and Personnel stay across the band, Affiliation stays below it.
    let calls = 0;
    const { callback } = scroll.observers[0];
    scroll.observers[0].callback = (entries) => { calls += 1; callback(entries); };
    scroll.scrollY = 3000;
    placeAt(40);
    scroll.update();
    assert.equal(calls, 0, 'no section changed its intersection');
    window.dispatchEvent(new window.Event('scroll'));
    scroll.flushFrames();
    assert.deepEqual(currentLinks(document), ['#affiliation']);

    scroll.scrollY = 2960;
    placeAt(0);
    scroll.update();
    window.dispatchEvent(new window.Event('scroll'));
    scroll.flushFrames();
    assert.deepEqual(currentLinks(document), ['#personnel'], 'leaving the bottom hands the marker back');
  });

  it('follows a jump from one gap between sections to another, checking once per frame', async () => {
    const scroll = { anchorOffset: 96, tops: {} };
    const { window, document } = await setUp('', (page) => stubScrollTracking(page, scroll));
    // The line (104) sits in the gap after Introduction, then in the gap after Methodology.
    const gapAfter = (index) => Object.fromEntries(SECTION_IDS.map((id, position) => [id, 110 + (position - index - 1) * 530]));

    Object.assign(scroll.tops, gapAfter(0));
    scroll.update();
    assert.deepEqual(currentLinks(document), ['#introduction']);

    let calls = 0;
    const { callback } = scroll.observers[0];
    scroll.observers[0].callback = (entries) => { calls += 1; callback(entries); };
    Object.assign(scroll.tops, gapAfter(2));
    scroll.update();
    assert.equal(calls, 0, 'no section changed its intersection');

    window.dispatchEvent(new window.Event('scroll'));
    window.dispatchEvent(new window.Event('scroll'));
    assert.equal(scroll.frames.length, 1, 'two scroll events in one frame request one check');
    assert.deepEqual(currentLinks(document), ['#introduction'], 'the check waits for the frame');
    scroll.flushFrames();
    assert.deepEqual(currentLinks(document), ['#methodology']);
    assert.equal(document.getElementById('sectionPicker').value, 'methodology');
  });

  it('marks a short final section current at the bottom of the page, though its top stays below the line', async () => {
    const scroll = { anchorOffset: 96, tops: {}, scrollHeight: 3400, scrollY: 3000 };
    const { window, document } = await setUp('', (page) => {
      Object.defineProperty(page.defaultView, 'innerHeight', { value: 400, configurable: true });
      stubScrollTracking(page, scroll);
    });
    // Scrolled as far as the page goes: Limitations has reached the line, the rest is on screen below it.
    Object.assign(scroll.tops, { introduction: -3000, motivation: -2400, methodology: -1800, 'data-sources': -1200, limitations: -100, personnel: 120, affiliation: 260 });
    const picker = document.getElementById('sectionPicker');
    const [observer] = scroll.observers;

    picker.value = 'affiliation';
    picker.dispatchEvent(new window.Event('change'));
    observer.callback([{ target: document.getElementById('personnel'), isIntersecting: false }]);
    assert.equal(window.location.hash, '#affiliation');
    assert.deepEqual(currentLinks(document), ['#affiliation']);
    assert.equal(picker.value, 'affiliation');

    picker.value = 'personnel';
    picker.dispatchEvent(new window.Event('change'));
    window.dispatchEvent(new window.Event('scrollend'));
    assert.deepEqual(currentLinks(document), ['#personnel'], 'a jump target on screen at the bottom stays current');

    scroll.scrollHeight = 5000;
    window.dispatchEvent(new window.Event('scrollend'));
    assert.deepEqual(currentLinks(document), ['#limitations'], 'above the bottom, the last section past the line is current');

    scroll.scrollHeight = 3400;
    window.dispatchEvent(new window.Event('scrollend'));
    assert.deepEqual(currentLinks(document), ['#affiliation'], 'back at the bottom without a jump, the last section is current');
  });

  it('marks the last section after the reader scrolls on to the bottom from a finished jump', async () => {
    const scroll = { anchorOffset: 96, tops: {}, scrollHeight: 3400, scrollY: 0 };
    const { window, document } = await setUp('', (page) => {
      Object.defineProperty(page.defaultView, 'innerHeight', { value: 400, configurable: true });
      stubScrollTracking(page, scroll);
    });
    const settle = () => {
      window.dispatchEvent(new window.Event('scroll'));
      scroll.flushFrames();
      window.dispatchEvent(new window.Event('scrollend'));
    };

    const navigated = hashChanged(window);
    document.querySelector('#aboutToc a[href="#personnel"]').click();
    await navigated;
    // The anchor jump leaves Personnel at its scroll margin, 206 pixels above the bottom.
    scroll.scrollY = 2794;
    Object.assign(scroll.tops, { introduction: -2700, limitations: -500, personnel: 96, affiliation: 560 });
    settle();
    assert.deepEqual(currentLinks(document), ['#personnel']);

    scroll.scrollY = 3000;
    Object.assign(scroll.tops, { introduction: -2906, limitations: -706, personnel: -110, affiliation: 354 });
    settle();
    assert.equal(window.location.hash, '#personnel');
    assert.deepEqual(currentLinks(document), ['#affiliation']);
    assert.equal(document.getElementById('sectionPicker').value, 'affiliation');
  });

  it('keeps a jump target that ends at the bottom until the reader scrolls away and back', async () => {
    const scroll = { anchorOffset: 96, tops: {}, scrollHeight: 3400, scrollY: 0 };
    const { window, document } = await setUp('', (page) => {
      Object.defineProperty(page.defaultView, 'innerHeight', { value: 400, configurable: true });
      stubScrollTracking(page, scroll);
    });
    const settle = () => {
      window.dispatchEvent(new window.Event('scroll'));
      scroll.flushFrames();
      window.dispatchEvent(new window.Event('scrollend'));
    };
    const picker = document.getElementById('sectionPicker');

    picker.value = 'personnel';
    picker.dispatchEvent(new window.Event('change'));
    // The page cannot scroll Personnel up to the line, so the jump stops at the bottom.
    scroll.scrollY = 3000;
    Object.assign(scroll.tops, { introduction: -2700, limitations: -300, personnel: 150, affiliation: 300 });
    settle();
    assert.deepEqual(currentLinks(document), ['#personnel']);

    scroll.scrollY = 2900;
    Object.assign(scroll.tops, { introduction: -2600, limitations: -200, personnel: 250, affiliation: 400 });
    settle();
    assert.deepEqual(currentLinks(document), ['#limitations'], 'leaving the bottom ends the jump');

    scroll.scrollY = 3000;
    Object.assign(scroll.tops, { introduction: -2700, limitations: -300, personnel: 150, affiliation: 300 });
    settle();
    assert.deepEqual(currentLinks(document), ['#affiliation']);
  });

  it('starts a new jump when a contents link already in the address is clicked again at the bottom', async () => {
    const scroll = { anchorOffset: 96, tops: {}, scrollHeight: 3400, scrollY: 0 };
    const { window, document } = await setUp('', (page) => {
      Object.defineProperty(page.defaultView, 'innerHeight', { value: 400, configurable: true });
      stubScrollTracking(page, scroll);
    });
    const settle = () => {
      window.dispatchEvent(new window.Event('scroll'));
      scroll.flushFrames();
      window.dispatchEvent(new window.Event('scrollend'));
    };
    const atBottom = () => {
      scroll.scrollY = 3000;
      Object.assign(scroll.tops, { introduction: -2700, limitations: -300, personnel: 150, affiliation: 300 });
    };
    const personnelLink = document.querySelector('#aboutToc a[href="#personnel"]');

    const navigated = hashChanged(window);
    personnelLink.click();
    await navigated;
    atBottom();
    settle();
    assert.deepEqual(currentLinks(document), ['#personnel']);

    scroll.scrollY = 2900;
    Object.assign(scroll.tops, { introduction: -2600, limitations: -200, personnel: 250, affiliation: 400 });
    settle();
    atBottom();
    settle();
    assert.deepEqual(currentLinks(document), ['#affiliation'], 'scrolling away and back ends the first jump');

    let hashChanges = 0;
    window.addEventListener('hashchange', () => { hashChanges += 1; });
    const clickWith = (options) => personnelLink.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...options }));

    // A Control- or Command-click opens a new tab; it must not move this page's marker.
    for (const modifier of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey']) {
      clickWith({ [modifier]: true });
      settle();
      assert.deepEqual(currentLinks(document), ['#affiliation'], modifier);
    }
    const cancel = (event) => event.preventDefault();
    personnelLink.addEventListener('click', cancel, { once: true });
    clickWith({});
    settle();
    assert.deepEqual(currentLinks(document), ['#affiliation'], 'a canceled click');
    clickWith({ button: 1 });
    settle();
    assert.deepEqual(currentLinks(document), ['#affiliation'], 'a middle click');

    personnelLink.click();
    settle();
    await new Promise((resolve) => { setTimeout(resolve, 10); });
    assert.equal(hashChanges, 0, 'the fragment was already #personnel');
    assert.equal(window.location.hash, '#personnel');
    assert.deepEqual(currentLinks(document), ['#personnel']);
    assert.equal(document.getElementById('sectionPicker').value, 'personnel');
  });

  it('lets the viewport decide after Back clears the fragment, ending the old jump', async () => {
    const scroll = { anchorOffset: 96, tops: {}, scrollHeight: 3400, scrollY: 3000 };
    const { window, document } = await setUp('', (page) => {
      Object.defineProperty(page.defaultView, 'innerHeight', { value: 400, configurable: true });
      stubScrollTracking(page, scroll);
    });
    // The page stays at the bottom throughout; only the fragment changes.
    Object.assign(scroll.tops, { introduction: -2700, limitations: -300, personnel: 150, affiliation: 300 });
    const settle = () => {
      window.dispatchEvent(new window.Event('scroll'));
      scroll.flushFrames();
      window.dispatchEvent(new window.Event('scrollend'));
    };

    const forward = hashChanged(window);
    document.querySelector('#aboutToc a[href="#personnel"]').click();
    await forward;
    settle();
    assert.deepEqual(currentLinks(document), ['#personnel']);

    const back = hashChanged(window);
    window.history.back();
    await back;
    assert.equal(window.location.hash, '');
    assert.deepEqual(currentLinks(document), ['#affiliation']);
    assert.equal(document.getElementById('sectionPicker').value, 'affiliation');

    settle();
    assert.deepEqual(currentLinks(document), ['#affiliation'], 'the old Personnel jump stays ended');
  });

  it('lets the restored viewport decide after Back returns to an earlier section fragment', async () => {
    const scroll = { anchorOffset: 96, tops: {}, scrollHeight: 3400, scrollY: 0 };
    const { window, document } = await setUp('', (page) => {
      Object.defineProperty(page.defaultView, 'innerHeight', { value: 400, configurable: true });
      stubScrollTracking(page, scroll);
    });
    const settle = () => {
      window.dispatchEvent(new window.Event('scroll'));
      scroll.flushFrames();
      window.dispatchEvent(new window.Event('scrollend'));
    };
    const place = (scrollY, tops) => {
      scroll.scrollY = scrollY;
      Object.assign(scroll.tops, tops);
    };
    const atBottom = () => place(3000, { introduction: -2700, 'data-sources': -900, limitations: -300, personnel: 150, affiliation: 300 });
    const pick = async (id) => {
      const picker = document.getElementById('sectionPicker');
      const changed = hashChanged(window);
      picker.value = id;
      picker.dispatchEvent(new window.Event('change'));
      await changed;
    };

    await pick('personnel');
    atBottom();
    settle();
    assert.deepEqual(currentLinks(document), ['#personnel']);

    place(2900, { introduction: -2600, 'data-sources': -800, limitations: -200, personnel: 250, affiliation: 400 });
    settle();
    atBottom();
    settle();
    assert.deepEqual(currentLinks(document), ['#affiliation']);

    await pick('data-sources');
    place(2100, { introduction: -1800, 'data-sources': 96, limitations: 600, personnel: 1050, affiliation: 1200 });
    settle();
    assert.deepEqual(currentLinks(document), ['#data-sources']);

    // Back restores the earlier entry, #personnel, and its scroll position at the bottom.
    atBottom();
    const back = hashChanged(window);
    window.history.back();
    await back;
    assert.equal(window.location.hash, '#personnel');
    assert.deepEqual(currentLinks(document), ['#affiliation']);
    settle();
    assert.deepEqual(currentLinks(document), ['#affiliation']);
    assert.equal(document.getElementById('sectionPicker').value, 'affiliation');
  });

  it('keeps a jump through input that does not scroll, and ends it on a scroll key or scrollbar press', async () => {
    const scroll = { anchorOffset: 96, tops: {}, scrollHeight: 3400, scrollY: 0 };
    const { window, document } = await setUp('', (page) => {
      Object.defineProperty(page.defaultView, 'innerHeight', { value: 400, configurable: true });
      stubScrollTracking(page, scroll);
    });
    const scrolled = () => {
      window.dispatchEvent(new window.Event('scroll'));
      scroll.flushFrames();
    };
    const place = (scrollY, tops) => {
      scroll.scrollY = scrollY;
      Object.assign(scroll.tops, tops);
    };
    const atTop = () => place(0, { introduction: 0, 'data-sources': 1800, limitations: 2400, personnel: 2850, affiliation: 3000 });
    const partway = () => place(2100, { introduction: -1800, 'data-sources': 96, limitations: 600, personnel: 1050, affiliation: 1200 });
    const atBottom = () => place(3000, { introduction: -2700, 'data-sources': -900, limitations: -300, personnel: 150, affiliation: 300 });
    const key = (target, value) => target.dispatchEvent(new window.KeyboardEvent('keydown', { key: value, bubbles: true }));
    const press = (target) => target.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
    const picker = document.getElementById('sectionPicker');
    document.getElementById('personnel').scrollIntoView = () => {};
    const pickPersonnel = () => {
      picker.value = 'personnel';
      picker.dispatchEvent(new window.Event('change'));
    };

    pickPersonnel();
    partway();
    scrolled();
    key(document.body, 'Shift');
    key(document.body, 'a');
    key(picker, 'ArrowDown');
    key(document.getElementById('themeToggle'), ' ');
    press(document.getElementById('methodology'));
    atBottom();
    scrolled();
    window.dispatchEvent(new window.Event('scrollend'));
    assert.deepEqual(currentLinks(document), ['#personnel'], 'unrelated keys and presses keep the jump');

    for (const takeOver of [() => key(document.body, 'PageDown'), () => press(document.documentElement)]) {
      window.dispatchEvent(new window.Event('wheel'));
      atTop();
      scrolled();
      pickPersonnel();
      partway();
      scrolled();
      takeOver();
      atBottom();
      scrolled();
      assert.deepEqual(currentLinks(document), ['#affiliation']);
    }
  });

  it('ends a jump as soon as the reader scrolls, with or without a scrollend', async () => {
    const scroll = { anchorOffset: 96, tops: {}, scrollHeight: 3400, scrollY: 0 };
    const { window, document } = await setUp('', (page) => {
      Object.defineProperty(page.defaultView, 'innerHeight', { value: 400, configurable: true });
      stubScrollTracking(page, scroll);
    });
    const scrolled = () => {
      window.dispatchEvent(new window.Event('scroll'));
      scroll.flushFrames();
    };
    const place = (scrollY, tops) => {
      scroll.scrollY = scrollY;
      Object.assign(scroll.tops, tops);
    };
    const atBottom = () => place(3000, { introduction: -2700, 'data-sources': -900, limitations: -300, personnel: 150, affiliation: 300 });
    const picker = document.getElementById('sectionPicker');
    document.getElementById('personnel').scrollIntoView = () => {};

    // An uninterrupted jump that ends at the bottom keeps Personnel.
    const changed = hashChanged(window);
    picker.value = 'personnel';
    picker.dispatchEvent(new window.Event('change'));
    await changed;
    atBottom();
    scrolled();
    window.dispatchEvent(new window.Event('scrollend'));
    assert.deepEqual(currentLinks(document), ['#personnel']);

    window.dispatchEvent(new window.Event('wheel'));
    place(0, { introduction: 0, 'data-sources': 1800, limitations: 2400, personnel: 2850, affiliation: 3000 });
    scrolled();
    assert.deepEqual(currentLinks(document), ['#introduction']);

    // The same jump, stopped by the wheel at Data sources with no scrollend in between.
    picker.value = 'personnel';
    picker.dispatchEvent(new window.Event('change'));
    place(2100, { introduction: -1800, 'data-sources': 96, limitations: 600, personnel: 1050, affiliation: 1200 });
    scrolled();
    assert.deepEqual(currentLinks(document), ['#data-sources']);
    window.dispatchEvent(new window.Event('wheel'));
    atBottom();
    scrolled();
    assert.deepEqual(currentLinks(document), ['#affiliation']);
    window.dispatchEvent(new window.Event('scrollend'));
    assert.deepEqual(currentLinks(document), ['#affiliation']);
  });

  it('drops a jump interrupted above the bottom, so a later manual scroll there marks the last section', async () => {
    const scroll = { anchorOffset: 96, tops: {}, scrollHeight: 3400, scrollY: 0 };
    const { window, document } = await setUp('', (page) => {
      Object.defineProperty(page.defaultView, 'innerHeight', { value: 400, configurable: true });
      stubScrollTracking(page, scroll);
    });
    const settle = () => {
      window.dispatchEvent(new window.Event('scroll'));
      scroll.flushFrames();
      window.dispatchEvent(new window.Event('scrollend'));
    };
    const picker = document.getElementById('sectionPicker');

    picker.value = 'personnel';
    picker.dispatchEvent(new window.Event('change'));
    // The reader stops the jump partway, with Data sources at the line.
    scroll.scrollY = 1800;
    Object.assign(scroll.tops, { introduction: -1700, 'data-sources': 50, limitations: 600, personnel: 1150, affiliation: 1700 });
    settle();
    assert.deepEqual(currentLinks(document), ['#data-sources']);

    scroll.scrollY = 3000;
    Object.assign(scroll.tops, { introduction: -2900, 'data-sources': -1150, limitations: -600, personnel: -50, affiliation: 300 });
    settle();
    assert.equal(window.location.hash, '#personnel');
    assert.deepEqual(currentLinks(document), ['#affiliation']);
  });

  it('keeps the hash target or the first section on a page that fits the viewport', async () => {
    const scroll = { anchorOffset: 24, tops: {}, scrollHeight: 1080, scrollY: 0 };
    const prepare = (page) => {
      Object.defineProperty(page.defaultView, 'innerHeight', { value: 1080, configurable: true });
      stubScrollTracking(page, scroll);
    };
    Object.assign(scroll.tops, Object.fromEntries(SECTION_IDS.map((id, index) => [id, 200 + index * 120])));

    const { document } = await setUp('', prepare);
    scroll.observers[0].callback(SECTION_IDS.map((id) => ({ target: document.getElementById(id), isIntersecting: false })));
    assert.deepEqual(currentLinks(document), ['#introduction']);
    assert.equal(document.getElementById('sectionPicker').value, 'introduction');

    const linked = await setUp('#methodology', prepare);
    scroll.observers[0].callback([]);
    assert.deepEqual(currentLinks(linked.document), ['#methodology']);

    // One pixel taller than the viewport, still unscrolled: the top is not the bottom.
    scroll.scrollHeight = 1081;
    const taller = await setUp('', prepare);
    scroll.observers[0].callback([]);
    assert.deepEqual(currentLinks(taller.document), ['#introduction']);
  });

  it('marks a section current as its top crosses the line by a fraction, with no scroll-end event', async () => {
    const scroll = { anchorOffset: 96, tops: {} };
    const { document } = await setUp('', (page) => stubScrollTracking(page, scroll));
    Object.assign(scroll.tops, { introduction: -300, motivation: 104.5 });
    scroll.update();
    assert.deepEqual(currentLinks(document), ['#introduction'], 'half a pixel below the line is not reached');

    scroll.tops.motivation = 103.9;
    scroll.update();
    assert.deepEqual(currentLinks(document), ['#motivation']);
  });

  it('rechecks the current section when a resize changes the page height alone', async () => {
    const scroll = { anchorOffset: 96, tops: {}, scrollHeight: 3400, scrollY: 3000 };
    const { window, document } = await setUp('', (page) => {
      Object.defineProperty(page.defaultView, 'innerHeight', { value: 400, configurable: true });
      stubScrollTracking(page, scroll);
    });
    Object.assign(scroll.tops, { introduction: -2740, limitations: -140, personnel: 20, affiliation: 260 });
    scroll.update();
    assert.deepEqual(currentLinks(document), ['#affiliation'], 'at the bottom');

    // A width-only resize reflows the page 50 pixels taller; nothing on screen moves.
    let calls = 0;
    const { callback } = scroll.observers[0];
    scroll.observers[0].callback = (entries) => { calls += 1; callback(entries); };
    scroll.scrollHeight = 3450;
    window.dispatchEvent(new window.Event('resize'));
    scroll.update();
    assert.equal(scroll.observers.length, 1, 'the observer is reused');
    assert.equal(calls, 0, 'no section changed its intersection');
    assert.deepEqual(scroll.frames, [], 'no scroll event ran');
    assert.deepEqual(currentLinks(document), ['#personnel']);
    assert.equal(document.getElementById('sectionPicker').value, 'personnel');
  });

  it('scrolls back to a section picked again after scrolling moved the marker away', async () => {
    const scroll = { anchorOffset: 96, tops: {} };
    const { window, document } = await setUp('', (page) => stubScrollTracking(page, scroll));
    const picker = document.getElementById('sectionPicker');
    const motivation = document.getElementById('motivation');
    const scrolledTo = [];
    motivation.scrollIntoView = () => scrolledTo.push('motivation');

    picker.value = 'motivation';
    picker.dispatchEvent(new window.Event('change'));
    assert.equal(window.location.hash, '#motivation');
    assert.deepEqual(scrolledTo, [], 'a new fragment scrolls by itself');

    Object.assign(scroll.tops, Object.fromEntries(SECTION_IDS.map((id, index) => [id, (index - 5) * 600 + 50])));
    scroll.observers[0].callback([{ target: document.getElementById('personnel'), isIntersecting: true }]);
    assert.equal(picker.value, 'personnel');
    assert.equal(window.location.hash, '#motivation');

    picker.value = 'motivation';
    picker.dispatchEvent(new window.Event('change'));
    assert.deepEqual(scrolledTo, ['motivation']);
    assert.deepEqual(currentLinks(document), ['#motivation']);
  });

  it('moves to the picked section, updating the hash and the current marker', async () => {
    const { window, document } = await setUp();
    const picker = document.getElementById('sectionPicker');
    picker.value = 'limitations';
    picker.dispatchEvent(new window.Event('change'));
    assert.equal(window.location.hash, '#limitations');
    assert.deepEqual(currentLinks(document), ['#limitations']);
  });

  it('lands the Introduction link and picker option on the section that opens with the project text', async () => {
    const { window, document } = await setUp();
    const navigated = hashChanged(window);
    document.querySelector('#aboutToc a[href="#introduction"]').click();
    await navigated;
    const target = document.getElementById(window.location.hash.slice(1));
    assert.equal(target.tagName, 'SECTION');
    assert.equal(target.id, 'introduction');
    assert.equal(target.firstElementChild.tagName, 'H2', 'the section heading comes first');
    for (const id of ['introTitle', 'introSubtitle', 'introDescription', 'introAffiliation', 'statsStrip']) {
      assert.ok(target.contains(document.getElementById(id)), `#introduction contains ${id}`);
    }
    assert.equal(document.querySelector('#sectionPicker option[value="introduction"]').value, target.id);
  });

  it('follows a hash change from a table-of-contents link', async () => {
    const { window, document } = await setUp();
    const navigated = hashChanged(window);
    document.querySelector('#aboutToc a[href="#personnel"]').click();
    await navigated;
    assert.equal(window.location.hash, '#personnel');
    assert.deepEqual(currentLinks(document), ['#personnel']);
    assert.equal(document.getElementById('sectionPicker').value, 'personnel');
  });
});

describe('the content validator', () => {
  it('reports nothing for the checked-in content, so the page warns nothing', async () => {
    const { about, warnings } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    assert.deepEqual(about.validateContent(content).problems, []);
    assert.deepEqual(warnings, []);
  });

  it('reports duplicate ids, unknown step links, non-https URLs and missing fields, and leaves them out', async () => {
    const { about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const broken = structuredClone(content);
    broken.datasets.push({ ...broken.datasets[0] });
    broken.datasets[1].url = 'http://example.org/not-secure';
    broken.methodology.links.push({ from: 'clean', to: 'no-such-step' });
    const droppedStep = broken.methodology.steps[2].id;
    delete broken.methodology.steps[2].title;
    broken.personnel[0].socialLinks = [{ label: 'Site', url: 'javascript:alert(1)' }];
    broken.personnel[1].profileImage = 'http://example.org/photo.jpg';
    broken.affiliation.courseWebsite = 'ftp://example.org';

    const { content: valid, problems } = about.validateContent(broken);
    const kinds = problems.map((problem) => problem.kind);
    assert.deepEqual([...new Set(kinds)].sort(), ['bad-url', 'duplicate-id', 'missing-field', 'unknown-step']);
    assert.equal(kinds.filter((kind) => kind === 'bad-url').length, 4);
    assert.ok(problems.some((problem) => problem.where === 'personnel[1].profileImage'));
    for (const problem of problems) assert.match(problem.message, /left out/);

    assert.equal(valid.datasets.length, content.datasets.length);
    assert.equal(valid.datasets[1].url, null);
    assert.equal(valid.methodology.steps.length, content.methodology.steps.length - 1);
    // Links into or out of the dropped step are left out with it.
    const survivingLinks = content.methodology.links.filter((link) => link.from !== droppedStep && link.to !== droppedStep);
    assert.deepEqual(valid.methodology.links, survivingLinks);
    assert.deepEqual(valid.personnel[0].socialLinks, []);
    assert.equal(valid.personnel[1].profileImage, null, 'a rejected image falls back to initials');
    assert.equal(valid.personnel[2].profileImage, null, 'an absent image stays null');
    assert.equal(valid.affiliation.courseWebsite, null);
  });

  it('omits invalid values, filters malformed list items, and keeps standalone objects, as documented', async () => {
    const { about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const broken = structuredClone(content);
    broken.personnel[0].secondaryResponsibilities = 'not a list';
    broken.personnel[1].secondaryResponsibilities = ['Pipeline development', '  ', 'Quality checks'];
    broken.personnel[2].socialLinks = [{ label: 'Bad', url: 'http://example.org' }, { label: 'Good', url: 'https://example.org' }];
    broken.datasets[0].size = 12;
    delete broken.affiliation.instructor;

    const { content: valid, problems } = about.validateContent(broken);
    assert.deepEqual(problems.map(({ kind, where }) => [kind, where]), [
      ['missing-field', 'datasets[0].size'],
      ['missing-field', 'personnel[0].secondaryResponsibilities'],
      ['missing-field', 'personnel[1].secondaryResponsibilities[1]'],
      ['bad-url', 'personnel[2].socialLinks[0].url'],
      ['missing-field', 'affiliation.instructor'],
    ]);
    // An invalid single value is omitted; its card stays.
    assert.equal(valid.datasets[0].size, null);
    assert.equal(valid.datasets[0].id, content.datasets[0].id);
    // A malformed list item is filtered out; a non-list becomes empty.
    assert.deepEqual(valid.personnel[0].secondaryResponsibilities, []);
    assert.deepEqual(valid.personnel[1].secondaryResponsibilities, ['Pipeline development', 'Quality checks']);
    assert.deepEqual(valid.personnel[2].socialLinks, [{ label: 'Good', url: 'https://example.org' }]);
    assert.equal(valid.personnel.length, content.personnel.length);
    // A standalone object keeps its other fields.
    assert.equal(valid.affiliation.instructor, null);
    assert.equal(valid.affiliation.institution, content.affiliation.institution);
    assert.equal(valid.affiliation.courseCode, content.affiliation.courseCode);
  });

  it('reports missing required fields and malformed entries, and keeps their valid siblings', async () => {
    const { about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const broken = structuredClone(content);
    broken.datasets.splice(1, 0, null);
    delete broken.project.title;
    broken.affiliation.instructor = '';
    delete broken.methodology.steps[4].description;
    delete broken.personnel[1].biography;
    broken.limitations[0].documented = null;
    broken.personnel[2].socialLinks = [{ label: 'No URL' }, { url: 'https://example.org/profile' }, { label: 'Site', url: 'https://example.org' }];

    const { content: valid, problems } = about.validateContent(broken);
    const missing = problems.filter((item) => item.kind === 'missing-field').map((item) => item.where);
    assert.deepEqual(missing.sort(), [
      'affiliation.instructor', 'datasets[1]', 'limitations[0]', 'methodology.steps[4]',
      'personnel[1]', 'personnel[2].socialLinks[0]', 'personnel[2].socialLinks[1]', 'project.title',
    ]);
    assert.equal(problems.length, missing.length + problems.filter((item) => item.kind === 'unknown-step').length);

    assert.equal(valid.project.title, null);
    assert.equal(valid.project.subtitle, content.project.subtitle);
    assert.equal(valid.affiliation.instructor, null);
    assert.equal(valid.affiliation.institution, content.affiliation.institution);
    assert.equal(valid.datasets.length, content.datasets.length);
    assert.deepEqual(valid.personnel.map((member) => member.id), ['member-1', 'member-3', 'member-4']);
    assert.deepEqual(valid.personnel[1].socialLinks, [{ label: 'Site', url: 'https://example.org' }]);
    assert.deepEqual(valid.limitations.map((item) => item.id), content.limitations.slice(1).map((item) => item.id));
    assert.equal(valid.methodology.steps.length, content.methodology.steps.length - 1);
  });

  it('accepts only absolute https: URLs and names entries by their original position', async () => {
    const { about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const broken = structuredClone(content);
    delete broken.datasets[0].name;
    broken.datasets[1].url = 'not a url';
    broken.datasets[2].url = 'https:';
    broken.datasets[3].url = 'https:example.org';
    broken.affiliation.projectVideo = 'https://example.org/video';

    const { content: valid, problems } = about.validateContent(broken);
    assert.deepEqual(problems.map(({ kind, where }) => [kind, where]), [
      ['missing-field', 'datasets[0]'],
      ['bad-url', 'datasets[1].url'],
      ['bad-url', 'datasets[2].url'],
      ['bad-url', 'datasets[3].url'],
    ]);
    assert.equal(valid.datasets[0].id, content.datasets[1].id);
    assert.equal(valid.datasets[0].url, null);
    assert.equal(valid.affiliation.projectVideo, 'https://example.org/video');
  });

  it('keeps only URLs that an anchor on an https: page resolves to the same address', async () => {
    const { about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const linked = structuredClone(content);
    linked.affiliation.courseWebsite = 'https://example.org/course';
    linked.personnel[0].socialLinks = [{ label: 'Site', url: 'https://example.org/member' }];
    const { content: valid, problems } = about.validateContent(linked);
    assert.deepEqual(problems, []);

    const { document } = new JSDOM('', { url: 'https://dashboard.example/sub/about.html' }).window;
    const anchor = document.createElement('a');
    const urls = [
      ...valid.datasets.map((dataset) => dataset.url).filter(Boolean),
      valid.affiliation.courseWebsite,
      valid.personnel[0].socialLinks[0].url,
    ];
    for (const url of urls) {
      anchor.setAttribute('href', url);
      assert.equal(anchor.href, new URL(url).href, url);
    }

    // The spelling the validator rejects would send the reader to a path on the page's own host.
    anchor.setAttribute('href', 'https:example.org');
    assert.equal(anchor.href, 'https://dashboard.example/sub/example.org');
  });

  it('checks required values by type and reports absent required lists', async () => {
    const { about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const broken = structuredClone(content);
    broken.project.title = ['Not a string'];
    broken.stats.total = '621639';
    delete broken.methodology.links;
    delete broken.personnel;
    broken.datasets = null;

    const { content: valid, problems } = about.validateContent(broken);
    assert.deepEqual(problems.map(({ kind, where }) => [kind, where]), [
      ['missing-field', 'project.title'],
      ['missing-field', 'stats.total'],
      ['missing-field', 'datasets'],
      ['missing-field', 'personnel'],
      ['missing-field', 'methodology.links'],
    ]);
    assert.equal(valid.project.title, null);
    assert.equal(valid.stats.total, null);
    assert.deepEqual(valid.datasets, []);
    assert.deepEqual(valid.personnel, []);
    assert.deepEqual(valid.methodology.links, []);
  });

  it('reports a URL value that cannot be serialized, and keeps the other entries', async () => {
    const { about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const broken = structuredClone(content);
    broken.datasets[0].url = 1n;
    const { content: valid, problems } = about.validateContent(broken);
    assert.deepEqual(problems.map(({ kind, where }) => [kind, where]), [['bad-url', 'datasets[0].url']]);
    assert.match(problems[0].message, /a bigint/);
    assert.equal(valid.datasets.length, content.datasets.length);
    assert.equal(valid.datasets[0].url, null);
    assert.equal(valid.datasets[1].url, content.datasets[1].url);
  });

  it('gives the city dataset cards the same counts as the statistics', async () => {
    const { content } = await importFrontend('about/about-content.js');
    const cityRecords = content.datasets.filter((dataset) => dataset.rawRowsOf).map((dataset) => dataset.records);
    assert.deepEqual(cityRecords, content.stats.cities.map((city) => city.offenses));
    const sanDiego = content.datasets.find((dataset) => dataset.id === 'sdpd-nibrs');
    assert.match(sanDiego.usage, /except the Compare tab's hour-of-day chart/);
  });

  it('reports every problem of an entry that both repeats an id and lacks a field, and keeps the first valid one', async () => {
    const { about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const broken = structuredClone(content);
    const last = broken.datasets.length;
    const repeated = { ...broken.datasets[0], url: 'http://example.org/insecure' };
    delete repeated.name;
    broken.datasets.push(repeated);

    const { content: valid, problems } = about.validateContent(broken);
    assert.deepEqual(problems.map(({ kind, where }) => [kind, where]), [
      ['duplicate-id', `datasets[${last}]`],
      ['missing-field', `datasets[${last}]`],
      ['bad-url', `datasets[${last}].url`],
    ]);
    assert.deepEqual(valid.datasets.map((dataset) => dataset.id), content.datasets.map((dataset) => dataset.id));

    // When the first entry with an id is invalid, a later valid one takes its place.
    const firstInvalid = structuredClone(content);
    delete firstInvalid.datasets[0].name;
    firstInvalid.datasets.push(structuredClone(content.datasets[0]));
    const replaced = about.validateContent(firstInvalid);
    assert.deepEqual(replaced.problems.map(({ kind, where }) => [kind, where]), [['missing-field', 'datasets[0]']]);
    assert.equal(replaced.content.datasets.at(-1).id, content.datasets[0].id);
    assert.equal(replaced.content.datasets.length, content.datasets.length);
  });

  it('reports both a missing endpoint and an unknown one on the same methodology link', async () => {
    const { about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const broken = structuredClone(content);
    const index = broken.methodology.links.length;
    broken.methodology.links.push({ to: 'no-such-step' });

    const { content: valid, problems } = about.validateContent(broken);
    assert.deepEqual(problems.map(({ kind, where }) => [kind, where]), [
      ['missing-field', `methodology.links[${index}]`],
      ['unknown-step', `methodology.links[${index}]`],
    ]);
    assert.match(problems[1].message, /no-such-step/);
    assert.deepEqual(valid.methodology.links, content.methodology.links);
  });

  it('requires the statistics note that names their source', async () => {
    const { about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const broken = structuredClone(content);
    delete broken.stats.note;
    const { content: valid, problems } = about.validateContent(broken);
    assert.deepEqual(problems.map(({ kind, where }) => [kind, where]), [['missing-field', 'stats.note']]);
    assert.equal(valid.stats.note, null);
  });

  it('leaves out a limitation that validation strips of all prose or documented items', async () => {
    const { about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const broken = structuredClone(content);
    broken.limitations[0].prose = ['   '];
    broken.limitations[1].documented = [{ text: 'No source given.' }];

    const { content: valid, problems } = about.validateContent(broken);
    assert.deepEqual(problems.map(({ where }) => where), [
      'limitations[0].prose[0]', 'limitations[0].prose', 'limitations[0]',
      'limitations[1].documented[0]', 'limitations[1].documented', 'limitations[1]',
    ]);
    for (const problem of problems) assert.equal(problem.kind, 'missing-field');
    assert.deepEqual(valid.limitations.map((item) => item.id), content.limitations.slice(2).map((item) => item.id));
  });

  it('reports blank and repeated section ids and keeps the first of each', async () => {
    const { about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const ids = ['introduction', 'motivation', '', 'motivation', 'affiliation'];
    const { sectionIds, problems } = about.validateContent(content, ids);
    assert.deepEqual(sectionIds, ['introduction', 'motivation', 'affiliation']);
    assert.deepEqual(problems.map(({ kind, where }) => [kind, where]), [
      ['missing-field', 'sections[2]'],
      ['duplicate-id', 'sections[3]'],
    ]);
  });
});

/** The "out of N" totals in the compatibility report, by city section, as numbers. Sections without one are skipped. */
function reportTotals() {
  const sections = COMPATIBILITY_REPORT.split(/^## /m).slice(1);
  const totals = sections.map((section) => [section.split('\n')[0].trim(), section.match(/out of ([\d,]+)\./)]);
  return Object.fromEntries(totals.filter(([, total]) => total).map(([heading, total]) => [heading, Number(total[1].replaceAll(',', ''))]));
}

const textOnly = (node) => [...node.childNodes].every((child) => child.nodeType === 3);
const statValue = (document, name) => document.querySelector(`#statsStrip .stat[data-stat="${name}"] .stat-value`).textContent;
const expectedCoverage = () => `${METADATA.shared_window_start} to ${METADATA.cities.map((city) => city.last_date).sort().at(-1)}`;

describe('the introduction and statistics', () => {
  it('sets the tab title from the content module, with a generic About title in the page itself', async () => {
    const html = readFileSync(join(FRONTEND, 'about.html'), 'utf8');
    assert.match(html, /<title>About<\/title>/, 'the static fallback names no project');
    const { document, about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    assert.equal(document.title, content.project.pageTitle);

    const renamed = structuredClone(content);
    renamed.project.pageTitle = 'About · Renamed Dashboard';
    about.renderPage(about.validateContent(renamed).content);
    assert.equal(document.title, 'About · Renamed Dashboard', 'editing the content updates the tab');

    delete renamed.project.pageTitle;
    const { content: missing, problems } = about.validateContent(renamed);
    assert.deepEqual(problems.map(({ where }) => where), ['project.pageTitle']);
    about.renderPage(missing);
    assert.equal(document.title, 'About', 'a missing title falls back to the generic one');
  });

  it('describes the spatial limits by each city\'s published location detail and the maps\' units', async () => {
    const { content } = await importFrontend('about/about-content.js');
    const [prose] = content.limitations.find((limitation) => limitation.id === 'spatial-limitations').prose;
    assert.match(prose, /Los Angeles publishes block addresses with coordinates, but this project places its crimes by LAPD area only/, 'says why LA is area-only');
    assert.doesNotMatch(prose, /Los Angeles publishes only/, 'LA\'s older dataset does have coordinates');
    assert.match(prose, /San Diego publishes block-level addresses with coordinates/);
    assert.match(prose, /current maps therefore shade Los Angeles by its 21 LAPD areas and San Diego and San Francisco by ZIP code/);
    assert.match(prose, /compared at the city level/);
  });

  it('opens the Introduction with the drafted text and the course line from the content module', async () => {
    const { document } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const title = document.getElementById('introTitle');
    assert.equal(title.textContent, content.project.title);
    assert.equal(title.tagName, 'P', 'a lead line, not a heading: the banner holds the page title');
    assert.equal(document.getElementById('introSubtitle').textContent, content.project.subtitle);
    assert.equal(document.getElementById('introDescription').textContent, content.project.description);
    const course = document.getElementById('introAffiliation').textContent;
    for (const field of ['institution', 'courseCode', 'courseTitle', 'semester']) {
      assert.ok(course.includes(content.affiliation[field]), `${field} in "${course}"`);
    }
  });


  it('renders the page without the banner\'s county outlines when their file fails to load', async () => {
    const { document, warnings } = await setUp('', () => {}, { failing: ['county_outlines.geojson'] });
    assert.equal(document.getElementById('countyOutlines').childElementCount, 0);
    assert.notEqual(document.getElementById('introTitle').textContent, '');
    assert.ok(warnings.some((warning) => /county outlines could not be loaded/.test(warning)), warnings.join('\n'));
    assert.equal(statValue(document, 'coverage'), expectedCoverage());
  });

  it('fetches only metadata.json, the raw row counts in source_samples.json and the banner\'s county_outlines.geojson', async () => {
    const { requests } = await setUp();
    assert.deepEqual(requests.sort(), ['county_outlines.geojson', 'metadata.json', 'source_samples.json']);
    assert.doesNotMatch(aboutSource, /daily_counts|hourly_counts|zip_monthly|division_monthly|socioeconomic\.csv/);
  });

  it('shows the content counts, which match every "out of N" total in the compatibility report', async () => {
    const { document } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const totals = Object.entries(reportTotals());
    assert.ok(totals.length >= 3, 'the report has a total per city');

    // The whole list, so a missing, extra or repeated city fails as well as a wrong count.
    assert.deepEqual(content.stats.cities.map((city) => [city.name, city.offenses]), totals,
      'stats.cities in about-content.js differs from compatibility_report.md');
    const reportSum = totals.reduce((sum, [, total]) => sum + total, 0);
    assert.equal(content.stats.total, reportSum, 'stats.total is not the sum of the report totals');

    assert.equal(statValue(document, 'offenses'), reportSum.toLocaleString('en-US'));
    const breakdown = [...document.querySelectorAll('#statsStrip .stat[data-stat="offenses"] .stat-breakdown li')]
      .map((item) => [...item.children].map((part) => part.textContent));
    assert.deepEqual(breakdown, totals.map(([name, total]) => [name, total.toLocaleString('en-US')]));
    assert.equal(document.getElementById('statsNote').textContent, content.stats.note);
  });

  it('shows four statistics with labels from the content module, coverage from metadata.json and counts from content lists', async () => {
    const { document } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const stats = [...document.querySelectorAll('#statsStrip > .stat')];
    assert.deepEqual(stats.map((stat) => stat.dataset.stat), ['offenses', 'cities', 'coverage', 'datasets']);
    for (const stat of stats) {
      const figure = content.stats.figures[stat.dataset.stat];
      assert.equal(stat.querySelector('.stat-name').textContent, figure.label);
      assert.equal(stat.querySelector('.stat-unit').textContent, figure.unit);
    }
    assert.equal(statValue(document, 'coverage'), expectedCoverage());
    assert.equal(statValue(document, 'cities'), String(content.stats.cities.length));
    assert.equal(statValue(document, 'datasets'), String(content.datasets.length));

    const unavailable = await setUp('', () => {}, { failing: ['metadata.json'] });
    assert.equal(statValue(unavailable.document, 'coverage'), 'Not available');
    assert.ok(unavailable.warnings.some((warning) => /metadata\.json could not be loaded/.test(warning)));
  });

  it('leaves out a statistic whose label or description is missing, and keeps the others', async () => {
    const { document, about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const broken = structuredClone(content);
    delete broken.stats.figures.offenses;
    broken.stats.figures.cities.unit = ' ';

    const { content: valid, problems } = about.validateContent(broken);
    assert.deepEqual(problems.map(({ kind, where }) => [kind, where]), [
      ['missing-field', 'stats.figures.offenses'],
      ['missing-field', 'stats.figures.cities.unit'],
    ]);
    about.renderPage(valid, { metadata: METADATA });
    const stats = [...document.querySelectorAll('#statsStrip > .stat')];
    assert.deepEqual(stats.map((stat) => stat.dataset.stat), ['coverage', 'datasets']);
    assert.equal(document.querySelector('#statsStrip .stat-breakdown'), null, 'no unlabelled city counts');
    assert.doesNotMatch(document.getElementById('statsStrip').textContent, /621,639/);
    for (const stat of stats) {
      assert.notEqual(stat.querySelector('.stat-name').textContent, '');
      assert.notEqual(stat.querySelector('.stat-unit').textContent, '');
    }
    assert.equal(statValue(document, 'coverage'), expectedCoverage());
    const note = document.getElementById('statsNote');
    assert.equal(note.hidden, true, 'the offense-count note goes with the offense figure');
    assert.equal(note.textContent, '');

    // Restoring the figure brings the note back.
    about.renderPage(about.validateContent(content).content, { metadata: METADATA });
    assert.equal(note.hidden, false);
    assert.equal(note.textContent, content.stats.note);
  });

  it('renders the rest of the page when the affiliation links container is missing', async () => {
    const { document, warnings, requests } = await setUp('', (page) => {
      page.getElementById('affiliationLinks').remove();
    });
    assert.deepEqual(warnings, []);
    assert.deepEqual(requests.sort(), ['county_outlines.geojson', 'metadata.json', 'source_samples.json']);
    assert.notEqual(document.getElementById('introTitle').textContent, '');
    assert.equal(statValue(document, 'coverage'), expectedCoverage());
    assert.equal(document.querySelectorAll('#limitationsList .limitation').length, 5);
    assert.equal(document.querySelectorAll('#affiliationDetails dt').length, 7, 'six course details and the group');
  });

  it('accepts only real YYYY-MM-DD coverage dates, skipping malformed ends and refusing reversed ranges', async () => {
    const coverageWith = async (metadata) => {
      const page = await setUp('', () => {}, { bodies: { 'metadata.json': JSON.stringify(metadata) } });
      return { coverage: statValue(page.document, 'coverage'), warnings: page.warnings };
    };
    const withCities = (start, ...ends) => ({ ...METADATA, shared_window_start: start, cities: ends.map((last_date) => ({ last_date })) });

    // Malformed or impossible end dates are skipped; the latest valid one is kept.
    const skipped = await coverageWith(withCities('2025-01-01', 'unknown', '2026-13-01', '2026-02-30', '2026/12/01', '2026-10-20', '2026-10-03'));
    assert.equal(skipped.coverage, '2025-01-01 to 2026-10-20');
    assert.deepEqual(skipped.warnings, []);

    // An end before the start is skipped like a malformed one.
    const early = await coverageWith(withCities('2025-01-01', '2024-12-31', '2026-10-19'));
    assert.equal(early.coverage, '2025-01-01 to 2026-10-19');

    const reversed = await coverageWith(withCities('2027-01-01', '2026-10-20'));
    assert.equal(reversed.coverage, 'Not available');
    assert.ok(reversed.warnings.some((warning) => /no valid last_date on or after 2027-01-01/.test(warning)), reversed.warnings.join('\n'));

    for (const start of ['soon', '2025-1-1', '2025-02-29']) {
      const invalid = await coverageWith(withCities(start, '2026-10-20'));
      assert.equal(invalid.coverage, 'Not available', start);
      assert.ok(invalid.warnings.some((warning) => /no valid shared_window_start/.test(warning)), `${start}: ${invalid.warnings.join('\n')}`);
    }

    const noValidEnd = await coverageWith(withCities('2025-01-01', 'unknown', null));
    assert.equal(noValidEnd.coverage, 'Not available');
    assert.ok(noValidEnd.warnings.some((warning) => /no valid last_date/.test(warning)));
  });

  it('tells editors, in the content file, which bad values are dropped alone and which entries go whole', () => {
    const header = readFileSync(join(FRONTEND, 'about/about-content.js'), 'utf8').split('\n').filter((line) => line.startsWith('//')).join('\n');
    assert.match(header, /dataset `url` or a `profileImage` that is not https:\/\/, is\n\/\/ {3}dropped on its own; the card stays/);
    assert.match(header, /social link whose url is not https:\/\/, is dropped from the list/);
    assert.match(header, /left out whole/);
    assert.match(header, /frontend\/README\.md \("Editing the content"\)/);
    assert.ok(FRONTEND_README.includes('### Editing the content'));
  });

  it('scopes the yearly population rule to rates over dates and names the hour-of-day denominator', async () => {
    const { content } = await importFrontend('about/about-content.js');
    const items = content.limitations.find((limitation) => limitation.id === 'statistical-interpretation').documented;
    const yearly = items.find((item) => /Citywide rates over dates/.test(item.text));
    assert.match(yearly.text, /population for its year/);
    assert.match(yearly.text, /2026 uses 2025/, 'keeps the 2026 fallback');
    const hourly = items.find((item) => /hour-of-day/.test(item.text));
    assert.match(hourly.text, /one population per city/);
    assert.match(hourly.text, /latest exported date/);
    assert.match(hourly.text, /newest available estimate when that year is past the population series/, 'names the fallback');
    assert.equal(hourly.source, 'frontend/README.md');
    // The cited README states the same export-year rule and fallback that compare.js and populationFor apply.
    assert.match(FRONTEND_README, /\*\*Hour of day:\*\*[^\n]*the estimate for the year of the city's last exported date, or the newest estimate when the series doesn't reach that year yet/);

    // The example in the text holds for the checked-in data: LA and SF run into a year the
    // population series has not reached, so both fall back to its newest year.
    const populations = JSON.parse(readData('city_population.json'));
    const [, exampleYear] = hourly.text.match(/both lines use (\d{4})/);
    for (const code of ['LA', 'SF']) {
      const lastYear = Number(METADATA.cities.find((city) => city.city === code).last_date.slice(0, 4));
      const newest = Math.max(...populations.filter((row) => row.city === code).map((row) => row.year));
      assert.ok(lastYear > newest, `${code}'s data runs past its population series`);
      assert.equal(String(Math.min(lastYear, newest)), exampleYear, `${code} uses ${exampleYear}`);
    }
  });

  it('dates both sides of the LAPD area population comparison', async () => {
    const { content } = await importFrontend('about/about-content.js');
    const item = content.limitations.flatMap((limitation) => limitation.documented).find((entry) => entry.text.includes('5.2%'));
    assert.match(item.text, /from 2024 ZIP data/);
    assert.match(item.text, /Census city estimate for 2024/);
    assert.match(COMPATIBILITY_REPORT, /estimates from 2024 ZIP data .* the Census city estimate for 2024 .*\(-5\.2%\)/);
  });

  it('falls back for each data file on its own when a successful response holds unusable JSON', async () => {
    const badOutline = await setUp('', () => {}, { bodies: { 'county_outlines.geojson': '{"features":{}}' } });
    assert.ok(badOutline.warnings.some((warning) => /county outlines could not be loaded/.test(warning)), badOutline.warnings.join('\n'));
    assert.equal(badOutline.document.getElementById('countyOutlines').childElementCount, 0);
    assert.equal(statValue(badOutline.document, 'coverage'), expectedCoverage(), 'a bad outline leaves coverage alone');

    const badMetadata = await setUp('', () => {}, { bodies: { 'metadata.json': '{"cities":{}}' } });
    assert.ok(badMetadata.warnings.some((warning) => /metadata\.json could not be loaded \(unexpected structure\)/.test(warning)),
      badMetadata.warnings.join('\n'));
    assert.equal(statValue(badMetadata.document, 'coverage'), 'Not available');
    assert.equal(badMetadata.document.querySelectorAll('#countyOutlines path').length, 58, 'bad metadata leaves the outlines alone');

    // Well-formed at the top level, but with entries the renderer must skip rather than throw on.
    const oddEntries = await setUp('', () => {}, {
      bodies: { 'metadata.json': JSON.stringify({ shared_window_start: '2025-01-01', cities: [null, { last_date: 7 }, { last_date: '2026-10-20' }] }) },
    });
    assert.equal(statValue(oddEntries.document, 'coverage'), '2025-01-01 to 2026-10-20');
    assert.deepEqual(oddEntries.warnings, []);
  });


  it('keeps rendering the other sections and loading data when a section is rejected', async () => {
    const { document, warnings, requests } = await setUp('', (page) => {
      page.getElementById('motivation').removeAttribute('id');
    });
    assert.ok(warnings.some((warning) => /sections\[1\] is missing id/.test(warning)), warnings.join('\n'));
    assert.equal(document.getElementById('motivationText'), null, 'the rejected section is removed');
    assert.deepEqual(requests.sort(), ['county_outlines.geojson', 'metadata.json', 'source_samples.json']);
    assert.equal(statValue(document, 'coverage'), expectedCoverage());
    assert.ok(document.querySelectorAll('#methodologyText p').length >= 1);
    assert.equal(document.querySelectorAll('#limitationsList .limitation').length, 5);
    assert.ok(document.querySelectorAll('#affiliationDetails dt').length >= 6);
    assert.ok(document.querySelectorAll('#acknowledgmentsText p').length >= 1);
    assert.equal(document.getElementById('countyOutlines').querySelectorAll('path').length, 58);
  });
});

describe('drafted prose', () => {
  const AI_SUFFIX = / -AI$/;

  // The team deletes a draft's marker once it has reviewed the text, so drafts may or may not carry one.
  it('puts " -AI" only at the end of drafted prose, and never on factual text', async () => {
    const { content } = await importFrontend('about/about-content.js');
    const drafted = [
      content.project.title, content.project.subtitle, content.project.description,
      ...Object.values(content.narratives).flat(),
      ...content.limitations.flatMap((limitation) => limitation.prose),
      ...content.personnel.flatMap((member) => [member.biography, member.contributions]),
    ];
    assert.ok(drafted.length > 20);
    for (const text of drafted) assert.doesNotMatch(text, / -AI(?!$)/, text);

    const strings = (value) => (typeof value === 'string' ? [value] : Array.isArray(value) ? value.flatMap(strings) : []);
    const factual = [
      ...content.datasets.flatMap((dataset) => Object.values(dataset).flatMap(strings)),
      ...content.methodology.steps.flatMap((step) => Object.values(step).flatMap(strings)),
      ...content.limitations.flatMap((limitation) => limitation.documented.flatMap((item) => [item.text, item.source])),
      ...Object.values(content.affiliation).flatMap(strings),
      ...Object.values(content.stats.figures).flatMap((figure) => [figure.label, figure.unit]), content.stats.note,
    ];
    assert.ok(factual.length > 100);
    for (const text of factual) assert.doesNotMatch(text, AI_SUFFIX, text);
  });

  it('inserts narrative, hero and limitation prose as text, exactly as written', async () => {
    const { document } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    assert.doesNotMatch(aboutSource, /innerHTML|insertAdjacentHTML|outerHTML/);
    const rendered = {
      '#introductionText p': content.narratives.introduction,
      '#motivationText p': content.narratives.motivation,
      '#objectivesList li': content.narratives.objectives,
      '#researchQuestionsList li': content.narratives.researchQuestions,
      '#methodologyText p': content.narratives.methodologyOverview,
      '#acknowledgmentsText p': content.narratives.acknowledgments,
      '.limitation .prose p': content.limitations.flatMap((limitation) => limitation.prose),
    };
    for (const [selector, expected] of Object.entries(rendered)) {
      const nodes = [...document.querySelectorAll(selector)];
      assert.deepEqual(nodes.map((node) => node.textContent), expected, selector);
      for (const node of nodes) assert.ok(textOnly(node), `${selector} holds only text`);
    }
    for (const id of ['introTitle', 'introSubtitle', 'introDescription']) assert.ok(textOnly(document.getElementById(id)));
  });
});

describe('limitations and affiliation', () => {
  it('drops an unsupported icon with a warning, keeping the limitation text and the later sections', async () => {
    const { document, about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const edited = structuredClone(content);
    edited.limitations[0].icon = { toString: null, valueOf: null };
    edited.limitations[1].icon = 'toString';
    edited.limitations[2].icon = 'no-such-icon';

    const { content: valid, problems } = about.validateContent(edited);
    assert.deepEqual(problems.map(({ kind, where }) => [kind, where]), [
      ['missing-field', 'limitations[0].icon'],
      ['missing-field', 'limitations[1].icon'],
      ['missing-field', 'limitations[2].icon'],
    ]);
    about.renderPage(valid);
    const blocks = [...document.querySelectorAll('#limitationsList .limitation')];
    assert.equal(blocks.length, 5);
    blocks.slice(0, 3).forEach((block, index) => {
      assert.equal(block.querySelector('h3 svg'), null, 'no icon');
      assert.equal(block.querySelector('h3').textContent, content.limitations[index].title);
      assert.equal(block.querySelector('.prose p').textContent, content.limitations[index].prose[0]);
    });
    assert.ok(blocks[3].querySelector('h3 svg'), 'a supported icon still shows');
    assert.equal(document.querySelectorAll('#personnelGrid .personnel-card').length, 4);
    assert.ok(document.querySelectorAll('#affiliationDetails dt').length >= 6);
  });

  it('shows five limitation subsections, each with prose and documented items that name a source file', async () => {
    const { document } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const blocks = [...document.querySelectorAll('#limitationsList .limitation')];
    assert.equal(blocks.length, 5);
    assert.deepEqual(blocks.map((block) => block.querySelector('h3').textContent), content.limitations.map((limitation) => limitation.title));
    for (const block of blocks) {
      assert.ok(block.querySelector('h3 svg[aria-hidden="true"]'), 'an icon');
      assert.ok(block.querySelectorAll('.prose p').length >= 1);
      const items = [...block.querySelectorAll('.documented-list li')];
      assert.ok(items.length >= 1);
      for (const item of items) assert.match(item.querySelector('.documented-source').textContent, /\.(md|pdf)$/);
    }
    assert.ok(document.querySelector('#limitation-research-ethics').textContent.includes('race and ethnicity'));
  });

  it('shows the six course details and the group, and leaves no link elements for null links', async () => {
    const { document } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const rows = Object.fromEntries([...document.querySelectorAll('#affiliationDetails dt')]
      .map((term) => [term.textContent, term.nextElementSibling.textContent]));
    assert.deepEqual(rows, {
      Institution: 'San Diego State University',
      Course: 'BDA/GEOG 594',
      'Course title': 'Big Data Science and Analytics Platforms',
      Semester: 'Fall 2026',
      Instructor: 'Dr. Ming-Hsiang Tsou',
      'Project type': 'Big Data Analytics Research Group Project',
      Group: content.project.groupName,
    });
    assert.equal(document.getElementById('affiliationLinks').childElementCount, 0);
    assert.equal(document.querySelectorAll('#affiliation img, #affiliation svg').length, 0, 'no logos');
  });

  it('renders the optional links only when given', async () => {
    const { document, about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const linked = structuredClone(content);
    linked.affiliation.courseWebsite = 'https://example.org/course';
    linked.affiliation.projectVideo = 'https://example.org/video';
    const { content: valid, problems } = about.validateContent(linked);
    assert.deepEqual(problems, []);
    about.renderPage(valid);
    const links = [...document.querySelectorAll('#affiliationLinks a')].map((link) => [link.textContent, link.getAttribute('href')]);
    assert.deepEqual(links, [['Course website', 'https://example.org/course'], ['Project video', 'https://example.org/video']]);
  });

  it('links a limitation to the dashboard views it bears on, and drops a link that is not a dashboard address', async () => {
    const { document, about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    for (const limitation of content.limitations) {
      const links = [...document.querySelectorAll(`#limitation-${limitation.id} .limitation-views a`)];
      assert.deepEqual(links.map((link) => [link.textContent, link.getAttribute('href')]), (limitation.views ?? []).map((view) => [view.label, view.href]));
      for (const link of links) assert.match(link.getAttribute('href'), /^dashboard\.html(\?[^#]*)?#(compare|statistics|correlation|map|trends)$/);
    }
    assert.equal(document.querySelector('#limitation-research-ethics .limitation-views'), null, 'none where no view shows it');
    assert.ok(document.querySelectorAll('.limitation-views a').length >= 5);

    const broken = structuredClone(content);
    broken.limitations[0].views = [{ label: 'Elsewhere', href: 'https://example.com/' }, { label: 'The Map tab', href: 'dashboard.html#map' }];
    const { content: valid, problems } = about.validateContent(broken);
    assert.deepEqual(valid.limitations[0].views, [{ label: 'The Map tab', href: 'dashboard.html#map' }]);
    assert.deepEqual(problems.map(({ kind, where }) => [kind, where]), [['missing-field', 'limitations[0].views[0]']]);
  });
});

const ROOT_README = readFileSync(join(FRONTEND, '..', 'README.md'), 'utf8');
const FRONTEND_README = readFileSync(join(FRONTEND, 'README.md'), 'utf8');
const UNVERIFIED_DATASETS = ['ca-zip-polygons', 'ca-zip-socioeconomic'];

/** The links in the root README's data sources table. */
function readmeSourceUrls() {
  const table = ROOT_README.split('## Data sources and citations')[1].split('### Tools and libraries')[0];
  return [...table.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)].map((match) => match[1]);
}


const STEP_HEIGHT = 60;
const LANE_PATH = /^M[\d.]+,[\d.]+V[\d.]+H[\d.]+V[\d.]+H[\d.]+V[\d.]+$/;

/**
 * Gives every step and the diagram a measured box, as a browser would, from the rendered rows.
 * Desktop rows place each row's steps side by side, centered; the stacked layout puts every step in
 * one full-width column, with 14 px between steps in a row and 36 px between rows, like about.css.
 * Both keep the 56 px connector gutter. Returns the diagram width and each step's box by id.
 */
function layOutDiagram(document, { stacked, viewport, perLine = Infinity }) {
  const gutter = 56;
  const rows = [...document.querySelectorAll('.method-row')].map((row) => [...row.querySelectorAll('.method-step')]);
  const boxes = new Map();
  let width;
  if (stacked) {
    width = viewport - 24;
    let top = 0;
    for (const row of rows) {
      for (const button of row) {
        boxes.set(button.dataset.step, { left: 0, right: width - gutter, top, bottom: top + STEP_HEIGHT });
        top += STEP_HEIGHT + 14;
      }
      top += 36 - 14;
    }
  } else {
    // A row wider than `perLine` steps wraps onto more lines, each centered, 14 px apart, as flex-wrap does.
    const stepWidth = 150;
    const lineWidth = (count) => count * stepWidth + (count - 1) * 14;
    const linesOf = (row) => {
      const lines = [];
      for (let start = 0; start < row.length; start += perLine) lines.push(row.slice(start, start + perLine));
      return lines;
    };
    const content = Math.max(...rows.flatMap(linesOf).map((line) => lineWidth(line.length)));
    width = content + gutter;
    let top = 0;
    for (const row of rows) {
      for (const line of linesOf(row)) {
        const left = (content - lineWidth(line.length)) / 2;
        line.forEach((button, position) => {
          const x = left + position * (stepWidth + 14);
          boxes.set(button.dataset.step, { left: x, right: x + stepWidth, top, bottom: top + STEP_HEIGHT });
        });
        top += STEP_HEIGHT + 14;
      }
      top += 36 - 14;
    }
  }
  const height = Math.max(...[...boxes.values()].map((box) => box.bottom));
  for (const button of document.querySelectorAll('.method-step')) {
    const box = boxes.get(button.dataset.step);
    button.getBoundingClientRect = () => ({ ...box, width: box.right - box.left, height: box.bottom - box.top });
  }
  document.getElementById('methodologyDiagram').getBoundingClientRect = () => ({ left: 0, top: 0, right: width, bottom: height, width, height });
  return { width, boxes };
}

/** The [x, y] points a path visits: its moves and line ends, and a curve's control and end points. */
function pointsOf(d) {
  const points = [];
  let x = 0;
  let y = 0;
  for (const [, command, args] of d.matchAll(/([MCHV])([^MCHV]*)/g)) {
    const numbers = args.trim().split(/[\s,]+/).map(Number);
    if (command === 'M') [x, y] = numbers;
    if (command === 'H') [x] = numbers;
    if (command === 'V') [y] = numbers;
    if (command === 'C') {
      for (let index = 0; index < numbers.length; index += 2) points.push([numbers[index], numbers[index + 1]]);
      [x, y] = numbers.slice(-2);
      continue;
    }
    points.push([x, y]);
  }
  return points;
}

/**
 * A path's straight runs, as boxes from one point to the next. A curve is reduced to the box around
 * its points, which contains it.
 */
function segmentsOf(d) {
  const points = pointsOf(d);
  if (d.includes('C')) {
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    return [{ left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }];
  }
  return points.slice(1).map(([x, y], index) => {
    const [px, py] = points[index];
    return { left: Math.min(x, px), right: Math.max(x, px), top: Math.min(y, py), bottom: Math.max(y, py) };
  });
}

/** Whether a run enters a box's interior; touching its edge, as a link does at its own ends, does not count. */
const crossesInterior = (run, box) => run.left < box.right && box.left < run.right && run.top < box.bottom && box.top < run.bottom;

/** The x of a routed path's lane: where its first horizontal run, across the gap below the source, ends. */
const laneOf = (d) => pointsOf(d)[2][0];

/**
 * A routed path's straight parts, each tagged with what it belongs to: the stem and run leaving its
 * source belong to that source, its lane to the link, and the run and stem entering its target to
 * that target. Parts of the same owner may meet; parts of different owners must not join.
 */
function ownedParts(path) {
  const [p0, p1, p2, p3, p4, p5] = pointsOf(path.getAttribute('d'));
  const { from, to } = path.dataset;
  const vertical = (owner, x, y1, y2) => ({ owner, axis: 'v', at: x, low: Math.min(y1, y2), high: Math.max(y1, y2) });
  const horizontal = (owner, y, x1, x2) => ({ owner, axis: 'h', at: y, low: Math.min(x1, x2), high: Math.max(x1, x2) });
  return [
    vertical(`from:${from}`, p0[0], p0[1], p1[1]), horizontal(`from:${from}`, p1[1], p1[0], p2[0]),
    vertical(`link:${from}>${to}`, p2[0], p2[1], p3[1]),
    horizontal(`to:${to}`, p3[1], p3[0], p4[0]), vertical(`to:${to}`, p4[0], p4[1], p5[1]),
  ];
}

/**
 * The straight parts of a path routed through the open space, each tagged with its owner: a trunk
 * belongs to its source until its last part, which enters the target and belongs to it; a loop
 * belongs to its link until that last part.
 */
function wideParts(path) {
  const points = pointsOf(path.getAttribute('d'));
  const { from, to } = path.dataset;
  const isLoop = points[1][1] === points[0][1];
  return points.slice(1).map(([x, y], index) => {
    const [px, py] = points[index];
    const owner = index === points.length - 2 ? `to:${to}` : (isLoop ? `link:${from}>${to}` : `from:${from}`);
    return x === px
      ? { owner, axis: 'v', at: x, low: Math.min(y, py), high: Math.max(y, py) }
      : { owner, axis: 'h', at: y, low: Math.min(x, px), high: Math.max(x, px) };
  });
}

/** Whether two parts lie on one line and touch or overlap, which would draw them as one connector. */
const joins = (a, b) => a.axis === b.axis && Math.abs(a.at - b.at) < 0.05 && Math.max(a.low, b.low) <= Math.min(a.high, b.high) + 0.05;

describe('the methodology diagram', () => {
  it('lists metadata.json, and what its dates are for, wherever a dashboard tab reads them', async () => {
    const { content } = await importFrontend('about/about-content.js');
    const inputsOf = (id) => content.methodology.steps.find((step) => step.id === id).inputs;
    assert.ok(inputsOf('trends').includes('metadata.json'));
    const compare = inputsOf('compare').find((input) => input.startsWith('metadata.json'));
    assert.match(compare, /first and last dates/);
    assert.match(compare, /number of days and the population year for the hour-of-day averages/);
    const statistics = inputsOf('statistics').find((input) => input.startsWith('metadata.json'));
    assert.match(statistics, /first and last dates/);
    assert.match(statistics, /days with no offenses inside them count as zero/);
    const map = inputsOf('map').find((input) => input.startsWith('metadata.json'));
    assert.match(map, /map bounds/);
  });

  it('lists the shared crime categories as an input of every dashboard tab', async () => {
    const { content } = await importFrontend('about/about-content.js');
    const categories = JSON.parse(readData('crime_categories.json'));
    for (const tab of content.methodology.steps.filter((step) => step.kind === 'dashboard')) {
      const input = tab.inputs.find((item) => item.startsWith('crime_categories.json'));
      assert.ok(input, `${tab.id} lists crime_categories.json`);
      assert.match(input, new RegExp(`the ${categories.length} shared categories and their groups`));
      assert.match(input, /pick crimes and group them/);
    }
  });

  it('explains the step colors in a legend, one entry per kind the diagram uses', async () => {
    const { document } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const entries = [...document.querySelectorAll('#methodologyLegend li')].map((item) => [item.dataset.kind, item.textContent]);
    assert.deepEqual(entries, [
      ['source', 'Source data'], ['pipeline', 'Pipeline step'], ['exploratory', 'Exploratory notebooks'], ['dashboard', 'Dashboard tab'],
    ]);
    const kinds = new Set(content.methodology.steps.map((step) => step.kind));
    assert.deepEqual(new Set(entries.map(([kind]) => kind)), kinds);
    for (const [kind] of entries) {
      assert.ok(RULES.some((rule) => rule.selector === `.method-legend [data-kind="${kind}"]`), `${kind} has a legend color`);
    }
  });

  it('renders every configured step as a focusable button, in rows by depth, with all links drawn', async () => {
    const { document } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const buttons = [...document.querySelectorAll('#methodologyDiagram button.method-step')];
    // Buttons follow row order, so compare the set of steps rather than the content order.
    assert.deepEqual(buttons.map((button) => button.dataset.step).sort(), content.methodology.steps.map((step) => step.id).sort());
    for (const button of buttons) {
      assert.equal(button.getAttribute('type'), 'button');
      assert.equal(button.getAttribute('aria-expanded'), 'false');
      assert.equal(button.getAttribute('aria-pressed'), 'false');
      assert.equal(button.getAttribute('aria-controls'), 'methodologyDetails');
      assert.notEqual(button.querySelector('.method-step-title').textContent, '');
      assert.notEqual(button.querySelector('.method-step-short').textContent, '', 'the short description always shows');
    }
    const rowOf = (id) => Number(document.getElementById(`step-${id}`).closest('.method-row').dataset.depth);
    const sources = content.methodology.steps.filter((step) => step.kind === 'source').map((step) => step.id);
    assert.deepEqual(sources.map(rowOf), sources.map(() => 0), 'sources share the first row');
    assert.ok(rowOf('clean') < rowOf('standardize') && rowOf('standardize') < rowOf('check'));
    assert.ok(rowOf('check') < rowOf('load') && rowOf('load') < rowOf('export'));
    const deepest = Math.max(...[...document.querySelectorAll('.method-row')].map((row) => Number(row.dataset.depth)));
    for (const tab of ['trends', 'compare', 'map', 'statistics']) assert.equal(rowOf(tab), deepest);

    const connectors = document.querySelector('#methodologyDiagram svg.method-connectors');
    assert.equal(connectors.getAttribute('aria-hidden'), 'true');
    const drawn = [...connectors.querySelectorAll('path')].map((path) => [path.dataset.from, path.dataset.to]);
    assert.deepEqual(drawn, content.methodology.links.map((link) => [link.from, link.to]));
    assert.equal(document.getElementById('methodologyDetails').childElementCount, 0, 'no step is open at first');
  });

  it('opens one step at a time through its native button click, filling the details panel', async () => {
    const { window, document } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const panel = document.getElementById('methodologyDetails');
    const stepFor = (id) => content.methodology.steps.find((step) => step.id === id);
    const expectOpen = (id) => {
      for (const button of document.querySelectorAll('.method-step')) {
        const selected = String(button.dataset.step === id);
        assert.equal(button.getAttribute('aria-pressed'), selected, `${button.dataset.step} pressed`);
        assert.equal(button.getAttribute('aria-expanded'), selected, `${button.dataset.step} expanded`);
      }
      const step = stepFor(id);
      assert.equal(panel.querySelector('h3').textContent, step.title);
      assert.equal(panel.querySelector('p').textContent, step.description);
      const terms = Object.fromEntries([...panel.querySelectorAll('dt')].map((term) => [term.textContent, [...term.nextElementSibling.querySelectorAll('li')].map((item) => item.textContent)]));
      assert.deepEqual(terms.Technologies, step.technologies);
      assert.deepEqual(terms.Inputs, step.inputs);
      assert.deepEqual(terms.Outputs, step.outputs);
      const active = [...document.querySelectorAll('.method-connectors path.is-active')].map((path) => `${path.dataset.from}>${path.dataset.to}`);
      const flow = flowOf(id, content.methodology.links);
      const expected = content.methodology.links.filter((link) => flow.has(link.from) && flow.has(link.to)).map((link) => `${link.from}>${link.to}`);
      assert.deepEqual(active, expected, 'the connectors from it and between the steps that depend on it are highlighted');
      for (const button of document.querySelectorAll('.method-step')) {
        const wanted = button.dataset.step === id ? 'selected' : flow.has(button.dataset.step) ? 'downstream' : 'other';
        assert.equal(button.dataset.flow, wanted, `${button.dataset.step} is marked ${wanted}`);
      }
      const downstream = content.methodology.steps.filter((step) => step.id !== id && flow.has(step.id)).map((step) => step.title);
      assert.equal(panel.querySelector('.method-downstream').textContent, downstream.length
        ? `Highlighted in the diagram, everything that depends on this step: ${downstream.join(', ')}.`
        : 'Nothing else in the diagram depends on this step.');
    };

    document.getElementById('step-standardize').click();
    expectOpen('standardize');

    document.getElementById('step-export').click();
    expectOpen('export');

    // Enter and Space reach the step only as the button's own click, which a browser fires once,
    // when Space is released. Key events alone, including a held key's repeats, change nothing.
    const map = document.getElementById('step-map');
    assert.equal(map.tagName, 'BUTTON');
    assert.equal(map.getAttribute('type'), 'button');
    for (const [key, repeat] of [[' ', false], [' ', true], [' ', true], ['Enter', false], ['a', false]]) {
      const notCanceled = map.dispatchEvent(new window.KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true }));
      assert.equal(notCanceled, true, `the page leaves the native ${JSON.stringify(key)} activation alone`);
      expectOpen('export');
    }
    map.click();
    expectOpen('map');

    document.getElementById('step-map').click();
    assert.equal(panel.childElementCount, 0, 'clicking the open step closes it');
    for (const button of document.querySelectorAll('.method-step')) assert.equal(button.getAttribute('aria-pressed'), 'false');
    assert.equal(document.querySelectorAll('.method-connectors path.is-active').length, 0);
  });

  it('lets a valid link reuse the id of an earlier link dropped for closing a loop', async () => {
    const { document, about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const edited = structuredClone(content);
    const forward = { from: 'clean', to: 'standardize' };
    const loop = { id: 'shared', from: 'standardize', to: 'clean' };
    const onward = { id: 'shared', from: 'standardize', to: 'check' };
    edited.methodology.links = [forward, loop, onward];

    const { content: valid, problems } = about.validateContent(edited);
    // The loop never reserved "shared", so the next link with that id is no duplicate.
    assert.deepEqual(problems.map(({ kind, where }) => [kind, where]), [['cycle', 'methodology.links[1]']]);
    assert.deepEqual(valid.methodology.links, [forward, onward]);

    about.renderPage(valid);
    const drawn = [...document.querySelectorAll('.method-connectors path')].map((path) => `${path.dataset.from}>${path.dataset.to}`);
    assert.deepEqual(drawn, ['clean>standardize', 'standardize>check'], 'the valid connector is drawn');
  });

  it('ignores a discarded link when checking later links for loops', async () => {
    const { about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const edited = structuredClone(content);
    const first = { id: 'shared', from: 'clean', to: 'standardize' };
    const repeated = { id: 'shared', from: 'standardize', to: 'check' };
    const back = { from: 'check', to: 'clean' };
    edited.methodology.links = [first, repeated, back];

    const { content: valid, problems } = about.validateContent(edited);
    // The repeated link is dropped, so Clean reaches only Standardize and Check > Clean closes no loop.
    assert.deepEqual(problems.map(({ kind, where }) => [kind, where]), [['duplicate-id', 'methodology.links[1]']]);
    assert.deepEqual(valid.methodology.links, [first, back]);

    // Kept, the same middle link does make the last one a loop, which is reported where it sits.
    edited.methodology.links = [first, { from: 'standardize', to: 'check' }, back];
    const looped = about.validateContent(edited);
    assert.deepEqual(looped.problems.map(({ kind, where }) => [kind, where]), [['cycle', 'methodology.links[2]']]);
  });

  it('drops a link that would close a loop, keeping the pipeline rows in order and every connector clear', async () => {
    const { window, document, about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const looped = structuredClone(content);
    const index = looped.methodology.links.length;
    looped.methodology.links.push({ from: 'export', to: 'clean' }, { from: 'clean', to: 'clean' });

    const { content: valid, problems } = about.validateContent(looped);
    assert.deepEqual(problems.map(({ kind, where }) => [kind, where]), [
      ['cycle', `methodology.links[${index}]`],
      ['cycle', `methodology.links[${index + 1}]`],
    ]);
    assert.match(problems[0].message, /export > clean/);
    assert.deepEqual(valid.methodology.links, content.methodology.links, 'only the loop-closing links go');

    about.renderPage(valid);
    const rowOf = (id) => Number(document.getElementById(`step-${id}`).closest('.method-row').dataset.depth);
    const pipeline = ['clean', 'standardize', 'check', 'load', 'export'].map(rowOf);
    assert.deepEqual(pipeline, [...pipeline].sort((a, b) => a - b), 'clean, standardize, check, load, export in order');
    assert.equal(new Set(pipeline).size, pipeline.length, 'each on its own row');
    assert.equal(document.querySelector('.method-connectors path[data-from="export"][data-to="clean"]'), null);

    const { boxes } = layOutDiagram(document, { stacked: true, viewport: 320 });
    window.dispatchEvent(new window.Event('resize'));
    for (const path of document.querySelectorAll('.method-connectors path')) {
      for (const segment of segmentsOf(path.getAttribute('d'))) {
        for (const [id, box] of boxes) assert.ok(!crossesInterior(segment, box), `${path.dataset.from} > ${path.dataset.to} passes behind ${id}`);
      }
    }
  });

  it('skips a link to an unknown step, keeping the others', async () => {
    const { document, about, warnings } = await setUp();
    assert.deepEqual(warnings, []);
    const { content } = await importFrontend('about/about-content.js');
    const broken = structuredClone(content);
    broken.methodology.links.push({ from: 'export', to: 'no-such-step' });
    const { content: valid, problems } = about.validateContent(broken);
    assert.deepEqual(problems.map(({ kind, where }) => [kind, where]), [['unknown-step', `methodology.links[${content.methodology.links.length}]`]]);
    about.renderPage(valid);
    const drawn = [...document.querySelectorAll('.method-connectors path')].map((path) => path.dataset.to);
    assert.equal(drawn.length, content.methodology.links.length);
    assert.ok(!drawn.includes('no-such-step'));
    assert.equal(document.querySelectorAll('.method-step').length, content.methodology.steps.length);
  });

  it('brings the details within reach: focus for the keyboard, scrolling for an off-screen pointer tap', async () => {
    const { window, document } = await setUp();
    const panel = document.getElementById('methodologyDetails');
    const scrolls = [];
    window.scrollBy = (options) => scrolls.push(options.top);
    const crime = document.getElementById('step-source-crime');
    const press = (button, detail) => button.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, detail }));

    // A tap with the panel below the fold, as for City crime data in the stacked layout. With no
    // picker showing, it fits, so its bottom scrolls up to the viewport's bottom.
    panel.getBoundingClientRect = () => ({ top: 2400, bottom: 2760, left: 0, right: 300, width: 300, height: 360 });
    crime.focus();
    press(crime, 1);
    assert.deepEqual(scrolls, [2760 - window.innerHeight], 'scrolled into view');
    assert.equal(document.activeElement, crime, 'a pointer keeps focus on the step');

    // A tap with the panel already on screen scrolls nothing.
    panel.getBoundingClientRect = () => ({ top: 200, bottom: 560, left: 0, right: 300, width: 300, height: 360 });
    press(document.getElementById('step-clean'), 1);
    assert.equal(scrolls.length, 1);

    // Enter or Space: the button's click has detail 0, and focus moves straight to the details.
    press(crime, 0);
    assert.equal(document.activeElement, panel, 'the keyboard lands on the details');
    assert.equal(panel.querySelector('h3').textContent, 'City crime data');
    const back = panel.querySelector('button.method-back');
    assert.equal(back.textContent, 'Back to City crime data');
    assert.equal(back.getAttribute('type'), 'button');
    back.click();
    assert.equal(document.activeElement, crime, 'the back button returns to the step');
    assert.equal(crime.getAttribute('aria-pressed'), 'true', 'the step stays open');

    // Steps keep their place: opening one changes nothing in the diagram's rows.
    const order = () => [...document.querySelectorAll('.method-step')].map((button) => button.dataset.step);
    const before = order();
    press(document.getElementById('step-export'), 0);
    assert.deepEqual(order(), before);
  });

  it('marks a section picked again from the address even where scrollIntoView is missing', async () => {
    const scroll = { anchorOffset: 96, tops: {} };
    const { window, document } = await setUp('#methodology', (page) => stubScrollTracking(page, scroll));
    const section = document.getElementById('methodology');
    assert.equal(typeof section.scrollIntoView, 'undefined', 'jsdom elements have no scrollIntoView');

    // Scrolling moves the marker away from the section in the address.
    Object.assign(scroll.tops, Object.fromEntries(SECTION_IDS.map((id, index) => [id, (index - 5) * 600 + 50])));
    scroll.observers[0].callback([]);
    assert.deepEqual(currentLinks(document), ['#personnel']);

    const errors = [];
    window.addEventListener('error', (event) => errors.push(event.error));
    const picker = document.getElementById('sectionPicker');
    picker.value = 'methodology';
    picker.dispatchEvent(new window.Event('change'));
    assert.deepEqual(errors, []);
    assert.equal(window.location.hash, '#methodology');
    assert.deepEqual(currentLinks(document), ['#methodology'], 'the marker follows the pick');
    assert.equal(picker.value, 'methodology');
  });

  it('moves the activation line with the picker when only the picker resizes', async () => {
    const scroll = { anchorOffset: 96, tops: {} };
    const resizeObservers = [];
    let pickerHeight = 80;
    const { window, document } = await setUp('', (page) => {
      stubScrollTracking(page, scroll);
      // Sections' scroll-margin-top follows --picker-clearance, as the narrow-screen stylesheet does.
      page.defaultView.getComputedStyle = () => ({ scrollMarginTop: page.documentElement.style.getPropertyValue('--picker-clearance') || '96px' });
      page.defaultView.ResizeObserver = class {
        constructor(callback) {
          Object.assign(this, { callback, targets: [] });
          resizeObservers.push(this);
        }

        observe(target) { this.targets.push(target); }

        disconnect() {}
      };
      page.querySelector('.about-picker').getBoundingClientRect = () => ({ top: 0, bottom: pickerHeight, left: 0, right: 390, width: 390, height: pickerHeight });
    });
    const resizes = [];
    window.addEventListener('resize', () => resizes.push(1));

    // An 80 px picker: clearance 88 px, so the line sits at 96 px and Motivation, at 120 px, is not reached yet.
    Object.assign(scroll.tops, { introduction: -400, motivation: 120 });
    scroll.observers.at(-1).callback([]);
    assert.equal(scroll.observers.at(-1).options.rootMargin, `-95px 0px -${window.innerHeight - 96}px 0px`);
    assert.deepEqual(currentLinks(document), ['#introduction']);

    // Larger text grows the picker to 144 px; only the picker's own size observer reports it.
    const observersBefore = scroll.observers.length;
    pickerHeight = 144;
    const pickerObserver = resizeObservers.find((observer) => observer.targets.includes(document.querySelector('.about-picker')));
    pickerObserver.callback([]);

    assert.equal(document.documentElement.style.getPropertyValue('--picker-clearance'), '152px');
    assert.equal(scroll.observers.length, observersBefore + 1, 'the observer is rebuilt for the moved line');
    assert.equal(scroll.observers.at(-1).options.rootMargin, `-159px 0px -${window.innerHeight - 160}px 0px`);
    assert.deepEqual(currentLinks(document), ['#motivation'], 'Motivation, at 120 px, has now reached the 160 px line');
    assert.deepEqual(resizes, [], 'no window resize was needed');

    // The same height again changes nothing.
    pickerObserver.callback([]);
    assert.equal(scroll.observers.length, observersBefore + 1);
  });

  it('clears a picker taller than the 96 px fallback when jumping to a section', async () => {
    const { window, document } = await setUp();
    const root = document.documentElement;
    const narrow = RULES.find((rule) => rule.media === '@media (max-width: 800px)' && rule.selector === '.about-section').declarations;
    assert.equal(narrow['scroll-margin-top'], 'calc(var(--site-nav-height) + var(--picker-clearance, 96px))',
      'below the page links, the measured clearance, with a fallback without JavaScript');
    const sectionPadding = parseFloat(RULES.find((rule) => rule.media === null && rule.selector === '.about-section').declarations.padding);

    // A picker made 144 px tall by larger text.
    const picker = document.querySelector('.about-picker');
    picker.getBoundingClientRect = () => ({ top: 0, bottom: 144, left: 0, right: 390, width: 390, height: 144 });
    const motivation = document.getElementById('motivation');
    const scrolled = [];
    motivation.scrollIntoView = () => scrolled.push(root.style.getPropertyValue('--picker-clearance'));

    const pickerSelect = document.getElementById('sectionPicker');
    pickerSelect.value = 'motivation';
    pickerSelect.dispatchEvent(new window.Event('change'));
    const clearance = parseFloat(root.style.getPropertyValue('--picker-clearance'));
    assert.ok(clearance > 96, `clearance ${clearance} px is above the fallback`);
    assert.ok(clearance + sectionPadding > 144, 'the heading, below the section padding, starts below the picker');
    assert.equal(window.location.hash, '#motivation');

    // Picking the section already in the address scrolls with the same, updated clearance.
    picker.getBoundingClientRect = () => ({ top: 0, bottom: 160, left: 0, right: 390, width: 390, height: 160 });
    pickerSelect.dispatchEvent(new window.Event('change'));
    assert.deepEqual(scrolled, ['168px'], 'the clearance updates before the scroll');

    // A resize after the text size changes updates it too, without a jump.
    picker.getBoundingClientRect = () => ({ top: 0, bottom: 120, left: 0, right: 390, width: 390, height: 120 });
    window.dispatchEvent(new window.Event('resize'));
    assert.equal(root.style.getPropertyValue('--picker-clearance'), '128px');

    // A hidden picker, as on wide screens, leaves the value alone.
    picker.getBoundingClientRect = () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 });
    window.dispatchEvent(new window.Event('resize'));
    assert.equal(root.style.getPropertyValue('--picker-clearance'), '128px');
  });

  it('keeps the details heading clear of the sticky picker at its measured height, for a pointer and for the keyboard', async () => {
    const { window, document } = await setUp();
    const panel = document.getElementById('methodologyDetails');
    const scrolls = [];
    window.scrollBy = (options) => scrolls.push(options.top);
    const focusCalls = [];
    const focus = panel.focus.bind(panel);
    panel.focus = (options) => { focusCalls.push(options); focus(options); };
    const press = (id, detail) => document.getElementById(`step-${id}`).dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, detail }));
    const setPicker = (height) => {
      document.querySelector('.about-picker').getBoundingClientRect = () => ({ top: 0, bottom: height, left: 0, right: 390, width: 390, height });
    };
    let box;
    const placePanel = (top, height = 360) => {
      box = { top, bottom: top + height, left: 0, right: 360, width: 360, height };
      panel.getBoundingClientRect = () => box;
    };
    // Where the panel's top lands after the last requested scroll.
    const landedTop = () => box.top - scrolls.at(-1);

    // A 390 px phone: the picker covers the top 88 px and the 360 px panel sits at 30-390, its heading under the picker.
    Object.defineProperty(window, 'innerHeight', { value: 390, configurable: true });
    for (const pickerHeight of [88, 144]) {
      // 144 px is taller than any fixed margin would allow for, as when the reader enlarges text.
      setPicker(pickerHeight);
      placePanel(30);
      const before = scrolls.length;
      press('source-crime', 1);
      assert.equal(scrolls.length, before + 1, `a ${pickerHeight} px picker covering the heading scrolls`);
      assert.ok(landedTop() > pickerHeight, `the heading lands at ${landedTop()} px, below the ${pickerHeight} px picker`);

      // Keyboard: focus moves without the browser's own scroll, and the same reveal follows.
      placePanel(30);
      press('clean', 0);
      assert.equal(document.activeElement, panel);
      assert.deepEqual(focusCalls.at(-1), { preventScroll: true });
      assert.ok(landedTop() > pickerHeight, 'the keyboard path clears the picker too');
    }

    // A taller viewport where the panel fits below the picker scrolls the least distance: its bottom to the viewport's.
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    setPicker(88);
    placePanel(900);
    press('standardize', 1);
    assert.equal(scrolls.at(-1), box.bottom - 800);
    assert.ok(landedTop() > 88);

    // Clear of the picker and fully on screen: no scroll.
    const count = scrolls.length;
    placePanel(120);
    press('check', 1);
    assert.equal(scrolls.length, count);

    // Not laid out (no size): nothing to reveal.
    placePanel(0, 0);
    press('load', 1);
    assert.equal(scrolls.length, count);
  });

  it('opens each new step at the top of the details panel, after the previous one was scrolled', async () => {
    const { document } = await setUp();
    const panel = document.getElementById('methodologyDetails');
    // jsdom does not scroll, so give the panel a scroll position it keeps until changed.
    Object.defineProperty(panel, 'scrollTop', { value: 0, writable: true, configurable: true });

    document.getElementById('step-export').click();
    panel.scrollTop = 120;
    document.getElementById('step-source-crime').click();
    assert.equal(panel.querySelector('h3').textContent, 'City crime data');
    assert.equal(panel.scrollTop, 0, 'the new step starts at its heading');

    panel.scrollTop = 80;
    document.getElementById('step-source-crime').click();
    assert.equal(panel.childElementCount, 0);
    assert.equal(panel.scrollTop, 0, 'closing also resets the panel');
  });

  it('redraws the connectors on resize, keeping the open step highlighted', async () => {
    const { window, document } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    document.getElementById('step-clean').click();
    const flow = flowOf('clean', content.methodology.links);
    const expected = content.methodology.links.filter((link) => flow.has(link.from) && flow.has(link.to)).map((link) => `${link.from}>${link.to}`);
    const highlighted = () => [...document.querySelectorAll('.method-connectors path.is-active')].map((path) => `${path.dataset.from}>${path.dataset.to}`);
    assert.deepEqual(highlighted(), expected);

    const before = document.querySelectorAll('.method-connectors path');
    window.dispatchEvent(new window.Event('resize'));
    const after = document.querySelectorAll('.method-connectors path');
    assert.equal(after.length, before.length);
    assert.notEqual(after[0], before[0], 'the paths are rebuilt from the measured boxes');
    assert.deepEqual(highlighted(), expected, 'the open step keeps its highlight');
    assert.equal(document.getElementById('step-clean').getAttribute('aria-pressed'), 'true');
  });

  for (const layout of [
    { name: 'desktop rows', stacked: false, viewport: 1100 },
    // As at a 990 px viewport: four sources wrap three and one, with Reference lookups centered below.
    { name: 'desktop rows wrapped onto two lines', stacked: false, viewport: 990, perLine: 3 },
    { name: 'a 320 px stacked layout', stacked: true, viewport: 320 },
  ]) {
    it(`routes every checked-in link clear of every button and inside the diagram, ending in an arrowhead, in ${layout.name}`, async () => {
      const { window, document } = await setUp();
      const { width, boxes } = layOutDiagram(document, layout);
      window.dispatchEvent(new window.Event('resize'));

      const paths = [...document.querySelectorAll('.method-connectors path')];
      const { content } = await importFrontend('about/about-content.js');
      assert.equal(paths.length, content.methodology.links.length);
      for (const path of paths) {
        const name = `${path.dataset.from} > ${path.dataset.to}`;
        const d = path.getAttribute('d');
        for (const [x] of pointsOf(d)) assert.ok(x >= 0 && x <= width, `${name} stays inside the ${width} px diagram (x=${x})`);
        for (const segment of segmentsOf(d)) {
          for (const [id, box] of boxes) {
            assert.ok(!crossesInterior(segment, box), `${name} passes behind ${id}`);
          }
        }
      }

      const dFor = (from, to) => document.querySelector(`.method-connectors path[data-from="${from}"][data-to="${to}"]`).getAttribute('d');
      assert.ok(paths.every((path) => path.getAttribute('marker-end') === 'url(#method-arrow)'), 'every connector ends in an arrowhead');
      assert.equal(document.querySelectorAll('.method-connectors marker').length, 2);

      if (layout.stacked) {
        // Clean to Check is a lane of its own, apart from the two-step route through Standardize.
        const direct = dFor('clean', 'check');
        assert.match(direct, LANE_PATH);
        const laneX = laneOf(direct);
        for (const step of [dFor('clean', 'standardize'), dFor('standardize', 'check')]) {
          assert.ok(!pointsOf(step).some(([x]) => x === laneX), 'the route through Standardize does not use that lane');
        }
        const lanes = paths.map((path) => path.getAttribute('d')).filter((d) => LANE_PATH.test(d)).map(laneOf);
        assert.equal(new Set(lanes).size, lanes.length, 'every routed link has its own lane');
      } else {
        // Clean to Check loops beside the pipeline: out of one side of Clean and into the same side of Check.
        const loop = pointsOf(dFor('clean', 'check'));
        const [clean, check] = [boxes.get('clean'), boxes.get('check')];
        assert.ok([clean.left, clean.right].includes(loop[0][0]), 'the loop leaves from a side of Clean');
        assert.equal(loop.at(-1)[0], loop[0][0] === clean.left ? check.left : check.right, 'and enters the same side of Check');
        // A source's routed links share one trunk through the open space below it.
        const trunkOf = (path) => pointsOf(path.getAttribute('d'))[0][0];
        const routedFrom = (from) => paths.filter((path) => path.dataset.from === from && !path.getAttribute('d').includes('C'));
        assert.ok(routedFrom('source-crime').length > 1);
        assert.equal(new Set(routedFrom('source-crime').map(trunkOf)).size, 1, 'City crime data has one trunk');
        if (!layout.perLine) {
          assert.equal(new Set(routedFrom('source-lookups').map(trunkOf)).size, 1, 'Reference lookups has one trunk');
          const rightmost = Math.max(...[...boxes.values()].map((box) => box.right));
          for (const path of paths) {
            assert.ok(pointsOf(path.getAttribute('d')).every(([x]) => x <= rightmost), `${path.dataset.from} > ${path.dataset.to} stays out of the gutter`);
          }
          const verticals = paths.filter((path) => !LANE_PATH.test(path.getAttribute('d'))).flatMap(wideParts).filter((part) => part.axis === 'v');
          for (const [index, part] of verticals.entries()) {
            for (const other of verticals.slice(index + 1)) {
              const side = part.owner !== other.owner && Math.max(part.low, other.low) < Math.min(part.high, other.high);
              if (side) assert.ok(Math.abs(part.at - other.at) >= 12, `${part.owner} runs within 12 px of ${other.owner}`);
            }
          }
        }
      }

      // No two unrelated connectors share a line, so none looks like a dependency that is not there.
      const parts = paths.filter((path) => !path.getAttribute('d').includes('C'))
        .flatMap((path) => (LANE_PATH.test(path.getAttribute('d')) ? ownedParts(path) : wideParts(path)));
      for (const [index, part] of parts.entries()) {
        for (const other of parts.slice(index + 1)) {
          if (part.owner !== other.owner) assert.ok(!joins(part, other), `${part.owner} joins ${other.owner}`);
        }
      }

      if (layout.stacked) {
        // Reference lookups sits right above Clean: its leaving runs stay above City crime data's run into Clean.
        const routedFrom = (from) => paths.filter((path) => path.dataset.from === from && LANE_PATH.test(path.getAttribute('d')));
        const intoClean = paths.find((path) => path.dataset.from === 'source-crime' && path.dataset.to === 'clean');
        const enteringY = pointsOf(intoClean.getAttribute('d'))[3][1];
        const leaving = routedFrom('source-lookups');
        assert.ok(leaving.length > 0);
        for (const path of leaving) {
          const leavingY = pointsOf(path.getAttribute('d'))[1][1];
          assert.ok(leavingY < enteringY, `lookups' run at y=${leavingY} is above the run into Clean at y=${enteringY}`);
        }
        const lookupsStem = ownedParts(leaving[0])[0];
        const cleanStem = ownedParts(intoClean).at(-1);
        assert.ok(!joins(lookupsStem, cleanStem), 'the two center stems do not meet');
      }
    });
  }

  it('redraws when a step changes size without a window resize, and again when the fonts load', async () => {
    const observers = [];
    let fontsLoaded;
    const { window, document } = await setUp('', (page) => {
      page.defaultView.ResizeObserver = class {
        constructor(callback) {
          Object.assign(this, { callback, targets: [] });
          observers.push(this);
        }

        observe(target) { this.targets.push(target); }

        disconnect() { this.disconnected = true; }
      };
      Object.defineProperty(page, 'fonts', { value: { ready: new Promise((resolve) => { fontsLoaded = resolve; }) }, configurable: true });
    });
    const resizes = [];
    window.addEventListener('resize', () => resizes.push(1));
    const observer = observers.at(-1);
    const clean = document.getElementById('step-clean');
    assert.ok(observer.targets.includes(clean), 'each step is observed');

    const { boxes } = layOutDiagram(document, { stacked: false, viewport: 1100 });
    observer.callback([]);
    const startY = () => pointsOf(document.querySelector('.method-connectors path[data-from="clean"][data-to="standardize"]').getAttribute('d'))[0][1];
    assert.equal(startY(), boxes.get('clean').bottom);

    // The web fonts load and Clean's text wraps onto another line.
    const grown = { ...boxes.get('clean'), bottom: boxes.get('clean').bottom + 25, height: boxes.get('clean').height + 25 };
    clean.getBoundingClientRect = () => grown;
    observer.callback([]);
    assert.equal(startY(), grown.bottom, 'the observer redraws from the new box');

    const taller = { ...grown, bottom: grown.bottom + 10, height: grown.height + 10 };
    clean.getBoundingClientRect = () => taller;
    fontsLoaded();
    await document.fonts.ready;
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    assert.equal(startY(), taller.bottom, 'font loading redraws too');
    assert.deepEqual(resizes, [], 'no window resize was needed');
  });

  it('includes the Correlation tab, fed by the export, and the export\'s own reads of the raw files and lookups', async () => {
    const { document } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const step = document.getElementById('step-correlation');
    assert.equal(step.dataset.kind, 'dashboard');
    assert.equal(step.closest('.method-row'), document.getElementById('step-map').closest('.method-row'), 'on the row of dashboard tabs');
    const links = content.methodology.links.map((link) => `${link.from}>${link.to}`);
    for (const link of ['export>correlation', 'source-crime>export', 'source-lookups>export']) assert.ok(links.includes(link), link);
    const drawn = [...document.querySelectorAll('.method-connectors path')].map((path) => `${path.dataset.from}>${path.dataset.to}`);
    assert.deepEqual(drawn.sort(), [...links].sort(), 'every link is drawn');
  });

  it('follows the links to everything downstream of a step, and nothing upstream', async () => {
    const { about } = await setUp();
    const links = [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'x', to: 'c' }, { from: 'c', to: 'd' }];
    assert.deepEqual([...about.downstreamOf('a', links)].sort(), ['b', 'c', 'd']);
    assert.deepEqual([...about.downstreamOf('x', links)].sort(), ['c', 'd']);
    assert.deepEqual([...about.downstreamOf('d', links)], []);
  });

  it('clears the highlight from the details panel and returns to the step', async () => {
    const { document } = await setUp();
    document.getElementById('step-export').click();
    assert.equal(document.getElementById('step-clean').dataset.flow, 'other');
    document.querySelector('#methodologyDetails .method-clear').click();
    assert.equal(document.querySelectorAll('.method-step[data-flow]').length, 0);
    assert.equal(document.querySelectorAll('.method-connectors path.is-active').length, 0);
    assert.equal(document.getElementById('step-export').getAttribute('aria-pressed'), 'false');
    assert.equal(document.activeElement.id, 'step-export');
    assert.equal(document.getElementById('methodologyDetails').children.length, 0);
  });
});

describe('the dataset cards', () => {
  it('renders every dataset as a closed native disclosure in its group, and any number can be open', async () => {
    const { document } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const cards = [...document.querySelectorAll('#datasetGroups details.dataset-card')];
    assert.equal(cards.length, content.datasets.length);
    for (const card of cards) {
      assert.equal(card.open, false);
      assert.ok(card.querySelector('summary .dataset-name').textContent);
    }
    assert.deepEqual([...document.querySelectorAll('#datasetGroups h3')].map((heading) => heading.textContent),
      ['Original sources', 'Reference sources', 'Project-built datasets']);
    const [first, second] = cards;
    first.open = true;
    second.open = true;
    assert.ok(first.open && second.open);
  });

  it('shows only the fields a dataset has, with no empty labels, rows or links', async () => {
    const { document } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    for (const card of document.querySelectorAll('.dataset-card')) {
      for (const term of card.querySelectorAll('dt')) {
        assert.equal(term.nextElementSibling.tagName, 'DD', `${card.id}: ${term.textContent} has a value`);
        assert.notEqual(term.nextElementSibling.textContent.trim(), '', `${card.id}: ${term.textContent} is not empty`);
      }
      for (const link of card.querySelectorAll('a')) assert.match(link.getAttribute('href'), /^https:\/\//);
    }
    const database = document.getElementById('dataset-crime-db');
    assert.equal(database.querySelectorAll('a').length, 0, 'no source link for a dataset without a URL');
    assert.ok(![...database.querySelectorAll('dt')].some((term) => ['Source', 'Records', 'Update frequency'].includes(term.textContent)));
    // Coverage is the build's own source exports; the comparison cutoff is a separate fact.
    const coverage = database.querySelector('.dataset-coverage').textContent;
    assert.match(coverage, /source exports used for each build/);
    assert.doesNotMatch(coverage, /full published range|2025-01-01/);
    assert.match(database.querySelector('.dataset-body').textContent, /from 2020-01-01 onward/);
    const districts = document.getElementById('dataset-sfpd-districts-2015-2026');
    assert.ok(![...districts.querySelectorAll('dt')].some((term) => term.textContent === 'Records'));
    assert.equal(districts.querySelector('.dataset-records'), null);
    const lapd = document.getElementById('dataset-lapd-nibrs-offenses');
    const lapdContent = content.datasets.find((dataset) => dataset.id === 'lapd-nibrs-offenses');
    assert.equal(lapd.querySelector('.dataset-records').textContent, `${lapdContent.records.toLocaleString('en-US')} ${lapdContent.recordsLabel}`);
    assert.equal(lapd.querySelector('.dataset-fields a').getAttribute('href'), lapdContent.url);
  });

  it('drops blank optional text and invalid counts, keeping the card and the rest of the page', async () => {
    const { document, about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const broken = structuredClone(content);
    Object.assign(broken.datasets[0], { size: '   ', format: 12, records: 'many' });
    Object.assign(broken.datasets[1], { records: { toLocaleString: null } });
    broken.datasets[2].records = -3;

    const { content: valid, problems } = about.validateContent(broken);
    assert.deepEqual(problems.map(({ kind, where }) => [kind, where]), [
      ['missing-field', 'datasets[0].format'],
      ['missing-field', 'datasets[0].records'],
      ['missing-field', 'datasets[1].records'],
      ['missing-field', 'datasets[2].records'],
    ], 'a blank string is simply absent; a wrong type or count is reported');
    assert.equal(valid.datasets.length, content.datasets.length);
    assert.equal(valid.datasets[0].size, null);

    about.renderPage(valid);
    const first = document.getElementById(`dataset-${content.datasets[0].id}`);
    const terms = [...first.querySelectorAll('dt')].map((term) => term.textContent);
    for (const dropped of ['Format', 'Records']) assert.ok(!terms.includes(dropped), dropped);
    const size = [...first.querySelectorAll('dt')].find((term) => term.textContent === 'Size');
    assert.equal(size.nextElementSibling.textContent, 'Not recorded', 'a blank size on a source says it was not recorded');
    assert.ok(terms.includes('Provider') && terms.includes('Source'), 'the valid fields stay');
    assert.equal(first.querySelector('.dataset-records'), null);
    for (const index of [1, 2]) assert.equal(document.querySelector(`#dataset-${content.datasets[index].id} .dataset-records`), null);
    assert.equal(document.querySelectorAll('#personnelGrid .personnel-card').length, 4, 'later sections still render');
    assert.ok(document.querySelectorAll('#affiliationDetails dt').length >= 6);
  });

  it('marks the two ZIP sources as likely and unverified, and matches every other URL to the root README', async () => {
    const { document } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    for (const id of UNVERIFIED_DATASETS) {
      const text = document.getElementById(`dataset-${id}`).textContent;
      assert.match(text, /likely/i, id);
      assert.match(text, /unverified/i, id);
    }
    const readmeUrls = readmeSourceUrls();
    assert.ok(readmeUrls.includes('https://data.lacity.org/d/y8y3-fqfu'), 'the README has the exact LAPD dataset link');
    for (const dataset of content.datasets) {
      if (!dataset.url || UNVERIFIED_DATASETS.includes(dataset.id)) continue;
      assert.ok(readmeUrls.includes(dataset.url), `${dataset.id}: ${dataset.url} is in the root README sources table`);
    }
  });

  it('gives each city dataset its raw row count from source_samples.json, apart from its comparable offenses', async () => {
    const { document } = await setUp();
    const { quality } = JSON.parse(DATA_FILES['source_samples.json']);
    for (const [id, code] of [['lapd-nibrs-offenses', 'LA'], ['sdpd-nibrs', 'SD'], ['sfpd-incidents', 'SF']]) {
      const terms = Object.fromEntries([...document.querySelectorAll(`#dataset-${id} dt`)].map((term) => [term.textContent, term.nextElementSibling.textContent]));
      assert.equal(terms['Raw rows'], `${quality[code].rows.toLocaleString('en-US')} rows in the raw export as downloaded, before cleaning, from frontend/data/source_samples.json`);
      assert.match(terms.Records, /comparable offenses since 2020-01-01/);
    }
    assert.equal(document.querySelectorAll('#dataset-census-zcta dt').length > 0 && [...document.querySelectorAll('#dataset-census-zcta dt')].some((term) => term.textContent === 'Raw rows'), false);
  });

  it('leaves the raw row count out when source_samples.json cannot be read', async () => {
    const { document, warnings } = await setUp('', () => {}, { failing: ['source_samples.json'] });
    assert.equal([...document.querySelectorAll('#datasetGroups dt')].some((term) => term.textContent === 'Raw rows'), false);
    assert.equal(warnings.length, 1);
    assert.equal(document.querySelectorAll('.dataset-card').length > 0, true);
  });

  it('says "Not recorded" for a source\'s missing size, update frequency or license, and leaves the project\'s own datasets alone', async () => {
    const { document } = await setUp();
    const termsOf = (id) => Object.fromEntries([...document.querySelectorAll(`#dataset-${id} dt`)].map((term) => [term.textContent, term.nextElementSibling.textContent]));
    const source = termsOf('sfpd-districts-current');
    assert.equal(source.Size, 'Not recorded');
    assert.equal(source['Update frequency'], 'Not recorded');
    assert.equal(source['License or attribution'], 'Not recorded');
    assert.equal(termsOf('census-population')['Update frequency'], 'Yearly vintage', 'a recorded value is shown as written');
    const { content } = await importFrontend('about/about-content.js');
    const built = content.datasets.find((dataset) => dataset.group === 'project' && !dataset.updateFrequency);
    if (built) assert.equal('Update frequency' in termsOf(built.id), false);
  });
});

describe('the personnel grid', () => {
  it('shows four role-based cards with pills, a contributions block, initials, and each member\'s own program and links', async () => {
    const { document } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const cards = [...document.querySelectorAll('#personnelGrid .personnel-card')];
    const names = content.personnel.map((member) => member.fullName);
    assert.deepEqual(cards.map((card) => card.querySelector('h3').textContent), names);
    assert.deepEqual(cards.map((card) => card.querySelector('.personnel-role').textContent),
      ['Team Coordinator', 'Data Engineer', 'Research & Data Analyst', 'Visualization & Web Developer']);
    // Without a photo, the badge shows the first letter of each word of the name, up to three: "Member 2" is M2.
    const initials = content.personnel.map((member) => (member.profileImage ? null
      : member.fullName.split(/\s+/).map((word) => word[0]).join('').toUpperCase().slice(0, 3)));
    assert.deepEqual(cards.map((card) => card.querySelector('.avatar-initials')?.textContent ?? null), initials);
    cards.forEach((card, index) => {
      const member = content.personnel[index];
      assert.deepEqual([...card.querySelectorAll('.pill-list .pill')].map((pill) => pill.textContent), member.secondaryResponsibilities);
      assert.equal(card.querySelector('.personnel-bio').textContent, member.biography);
      assert.equal(card.querySelector('.personnel-contributions p').textContent, member.contributions);
      assert.equal(card.querySelector('.personnel-program')?.textContent ?? null, member.academicProgram, 'a null program leaves no element');
      assert.equal(card.querySelector('img')?.getAttribute('src') ?? null, member.profileImage);
      assert.deepEqual([...card.querySelectorAll('a')].map((link) => [link.textContent, link.getAttribute('href')]),
        member.socialLinks.map((link) => [link.label, link.url]));
    });
    assert.deepEqual([...document.querySelectorAll('#sharedResponsibilities .pill')].map((pill) => pill.textContent), content.sharedResponsibilities);
  });

  it('shows a photo, program and links when a member has them', async () => {
    const { document, about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const detailed = structuredClone(content);
    Object.assign(detailed.personnel[0], {
      academicProgram: 'M.S. Big Data Analytics',
      profileImage: 'https://example.org/photo.jpg',
      socialLinks: [{ label: 'GitHub', url: 'https://example.org/member' }],
    });
    const { content: valid, problems } = about.validateContent(detailed);
    assert.deepEqual(problems, []);
    about.renderPage(valid);
    const card = document.getElementById('person-member-1');
    assert.equal(card.querySelector('.personnel-program').textContent, 'M.S. Big Data Analytics');
    assert.equal(card.querySelector('img').getAttribute('src'), 'https://example.org/photo.jpg');
    assert.equal(card.querySelector('.avatar-initials'), null);
    assert.deepEqual([...card.querySelectorAll('a')].map((link) => [link.textContent, link.getAttribute('href')]), [['GitHub', 'https://example.org/member']]);
  });

  it('omits a blank program and reports one that is not text, keeping the cards and affiliation', async () => {
    const { document, about } = await setUp();
    const { content } = await importFrontend('about/about-content.js');
    const edited = structuredClone(content);
    edited.personnel[0].academicProgram = '   ';
    edited.personnel[1].academicProgram = { toString: null, valueOf: null };

    const { content: valid, problems } = about.validateContent(edited);
    assert.deepEqual(problems.map(({ kind, where }) => [kind, where]), [['missing-field', 'personnel[1].academicProgram']]);
    assert.equal(valid.personnel[0].academicProgram, null);
    assert.equal(valid.personnel[1].academicProgram, null);

    about.renderPage(valid);
    assert.equal(document.querySelectorAll('#personnelGrid .personnel-card').length, 4);
    for (const id of ['member-1', 'member-2']) {
      assert.equal(document.querySelector(`#person-${id} .personnel-program`), null, `${id} has no program paragraph`);
      assert.notEqual(document.querySelector(`#person-${id} .personnel-role`).textContent, '');
    }
    assert.ok(document.querySelectorAll('#affiliationDetails dt').length >= 6, 'affiliation still renders');
  });
});

describe('the README files', () => {
  it('document the About page, the content file, the -AI marker and what the team still needs to supply', () => {
    for (const needle of ['## About page', 'about-content.js', '` -AI`', '### What the team still needs to supply', 'ca_zip_codes.geojson', 'ca_socioeconomic_2018_present.csv']) {
      assert.ok(FRONTEND_README.includes(needle), needle);
    }
    assert.ok(ROOT_README.includes('[y8y3-fqfu](https://data.lacity.org/d/y8y3-fqfu)'));
    const rows = ROOT_README.split('\n').filter((line) => /ca_zip_codes\.geojson|ca_socioeconomic_2018_present\.csv/.test(line) && line.startsWith('|'));
    assert.equal(rows.length, 2);
    for (const row of rows) {
      assert.match(row, /Likely/);
      assert.match(row, /unverified/);
    }
    assert.ok(ROOT_README.includes('frontend/about.html'));
    assert.ok(FRONTEND_README.includes('the Coverage figure stays and reads "Not available"'), 'the metadata fallback');
    for (const outcome of ['**An invalid single value is omitted.**', '**A malformed item in a list is filtered out.**', '**A missing required field removes a list entry.**']) {
      assert.ok(FRONTEND_README.includes(outcome), outcome);
    }
    assert.ok(FRONTEND_README.includes('Its card or limitation stays, with every valid field'), 'says what stays visible');
    assert.ok(FRONTEND_README.includes('their other fields still show'), 'and that standalone objects keep their valid fields');
    assert.ok(FRONTEND_README.includes('If the outlines are missing, the banner shows none.'), 'the outline fallback');
  });
});

describe('about.css', () => {
  it('enables smooth scrolling only when motion is not reduced', () => {
    const smooth = RULES.filter((rule) => rule.declarations['scroll-behavior'] === 'smooth');
    assert.ok(smooth.length >= 1);
    for (const rule of smooth) assert.equal(rule.media, '@media (prefers-reduced-motion: no-preference)');
  });

  it('keeps headings clear of the sticky navigation and shows keyboard focus', () => {
    assert.ok(rulesFor('.about-section').some((rule) => rule.declarations['scroll-margin-top']));
    const focus = RULES.filter((rule) => rule.selector.includes(':focus-visible') && !rule.selector.startsWith(DARK));
    assert.ok(focus.length >= 1);
    for (const rule of focus) assert.match(rule.declarations.outline ?? '', /solid/);
  });

  it('swaps the table of contents for the picker on narrow screens only once the picker works', () => {
    const narrow = RULES.filter((rule) => rule.media === '@media (max-width: 800px)');
    assert.equal(narrow.find((rule) => rule.selector === '.about-layout').declarations['grid-template-columns'], 'minmax(0, 1fr)');
    assert.equal(RULES.find((rule) => rule.media === null && rule.selector === '.about-picker').declarations.display, 'none');
    assert.ok(RULES.every((rule) => rule.selector !== '.about-toc' || rule.declarations.display !== 'none'), 'links stay visible without about.js');
    assert.equal(narrow.find((rule) => rule.selector === '.about-layout.has-picker .about-toc').declarations.display, 'none');
    assert.equal(narrow.find((rule) => rule.selector === '.about-layout.has-picker .about-picker').declarations.display, 'flex');
  });

  it('lays the four statistics out in one row on wide screens and as a 2×2 grid on narrow ones', async () => {
    const columns = (rule) => rule.declarations['grid-template-columns'];
    const wide = RULES.find((rule) => rule.media === null && rule.selector === '.stats-strip');
    const narrow = RULES.find((rule) => rule.media === '@media (max-width: 800px)' && rule.selector === '.stats-strip');
    assert.match(columns(wide), /^repeat\(4, minmax\(0, 1fr\)\)$/, 'four fixed columns, not auto-fit, above the breakpoint');
    assert.match(columns(narrow), /^repeat\(2, minmax\(0, 1fr\)\)$/);
    const stat = RULES.find((rule) => rule.media === null && rule.selector === '.stat');
    assert.equal(stat.declarations['min-width'], '0', 'a card can shrink below its content');
    assert.equal(stat.declarations['overflow-wrap'], 'anywhere', 'long values wrap inside the card');
    const { document } = await setUp();
    assert.equal(document.querySelectorAll('#statsStrip > .stat').length, 4, 'four cards fill one row of four or two rows of two');
  });

  it('wraps long step detail values, like long filenames, inside the details panel', async () => {
    const detail = RULES.find((rule) => rule.media === null && rule.selector === '.method-detail-lists dd').declarations;
    assert.equal(detail['overflow-wrap'], 'anywhere');
    const dataset = RULES.find((rule) => rule.media === null && rule.selector === '.dataset-fields dd').declarations;
    assert.equal(dataset['overflow-wrap'], 'anywhere', 'as the dataset details already do');

    // City crime data lists the longest unbroken value on the page.
    const { content } = await importFrontend('about/about-content.js');
    const inputs = content.methodology.steps.find((step) => step.id === 'source-crime').inputs;
    assert.ok(inputs.some((input) => /Police_Department_Incident_Reports__2018_to_Present_<date>\.csv/.test(input)));
  });

  it('fits the page to the window: full-width body text, one-line empty step box, two columns where they fit', () => {
    const rule = (selector) => RULES.find((candidate) => candidate.media === null && candidate.selector === selector).declarations;
    for (const selector of ['.prose', '.prose-list', '.about-intro']) {
      assert.equal(rule(selector)['max-width'], undefined, `${selector} spans the content column, as the two-column sections do`);
    }
    assert.equal(rule('.method-details:empty').height, 'auto', 'no empty block before a step opens');
    for (const selector of ['.dataset-group', '.limitations']) {
      assert.match(rule(selector)['grid-template-columns'], /^repeat\(auto-fit, minmax\(min\(\d+px, 100%\), 1fr\)\)$/, selector);
    }
    assert.equal(rule('.limitation:last-child:nth-child(odd)')['grid-column'], '1 / -1', 'an odd last limitation spans both columns');
  });

  it('gives the step details a fixed, scrollable, focusable footprint at each breakpoint', () => {
    const wide = RULES.find((rule) => rule.media === null && rule.selector === '.method-details').declarations;
    const narrow = RULES.find((rule) => rule.media === '@media (max-width: 800px)' && rule.selector === '.method-details').declarations;
    assert.match(wide.height, /^\d+px$/);
    assert.match(narrow.height, /^\d+px$/);
    assert.equal(wide['min-height'], undefined, 'a fixed height, not a minimum that can grow');
    assert.equal(wide['overflow-y'], 'auto');
    assert.equal(wide['box-sizing'], 'border-box');
    const html = readFileSync(join(FRONTEND, 'about.html'), 'utf8');
    assert.match(html, /id="methodologyDetails"[^>]*tabindex="0"/, 'keyboard users can focus and scroll it');
    assert.ok(RULES.some((rule) => rule.selector === '.method-details:focus-visible' && /solid/.test(rule.declarations.outline ?? '')));
  });

  it('stacks the diagram and the personnel grid on narrow screens, with no fixed card heights', () => {
    const narrow = RULES.filter((rule) => rule.media === '@media (max-width: 800px)');
    assert.equal(narrow.find((rule) => rule.selector === '.method-row').declarations['flex-direction'], 'column');
    assert.equal(narrow.find((rule) => rule.selector === '.personnel-grid').declarations['grid-template-columns'], '1fr');
    assert.match(RULES.find((rule) => rule.media === null && rule.selector === '.personnel-grid').declarations['grid-template-columns'], /^repeat\(2,/);
    for (const rule of rulesFor('.personnel-card')) {
      assert.equal(rule.declarations.height, undefined);
      assert.equal(rule.declarations['min-height'], undefined);
    }
    const reduced = RULES.filter((rule) => rule.media === '@media (prefers-reduced-motion: reduce)');
    assert.ok(reduced.some((rule) => rule.selector === '.method-step' && rule.declarations.transition === 'none'));
  });
});
