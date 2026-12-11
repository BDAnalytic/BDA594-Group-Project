import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { FRONTEND } from './helpers/paths.js';

const TOKENS_FILE = 'tokens.css';
const DARK = ':root[data-theme="dark"]';
// Custom properties the page scripts set on elements, such as each city's color.
const SCRIPT_PROPERTIES = ['--city', '--who', '--swatch', '--cities', '--picker-clearance',
  '--filter-dock-left', '--filter-dock-width', '--filter-dock-height', '--tip-dot', '--parallax-x', '--parallax-y', '--eye-x', '--eye-y',
  '--shine', '--emblem-mask', '--glint-x', '--glint-y', '--edge-previous', '--edge-next'];

const withoutComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const filesEndingIn = (extension) => readdirSync(FRONTEND, { recursive: true })
  .filter((path) => path.endsWith(extension) && !path.startsWith('data'));
const read = (path) => readFileSync(join(FRONTEND, path), 'utf8');

const STYLESHEETS = Object.fromEntries(filesEndingIn('.css').map((path) => [path, withoutComments(read(path))]));
const TOKENS_PATH = Object.keys(STYLESHEETS).find((path) => path.endsWith(TOKENS_FILE));
const TOKENS = STYLESHEETS[TOKENS_PATH];
const OTHER_SHEETS = Object.entries(STYLESHEETS).filter(([path]) => path !== TOKENS_PATH);
const SCRIPTS = filesEndingIn('.js').map(read).join('\n');

/** The custom properties a block sets, by name. */
function propertiesIn(block) {
  return Object.fromEntries([...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
}

/** The top-level blocks of a stylesheet, outside its media queries, as [selector, body] pairs. */
const topLevelBlocks = (css) => [...css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '')
  .matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => [selector.trim(), body]);
const BLOCKS = topLevelBlocks(TOKENS);
const PAGE_BLOCKS = BLOCKS.filter(([selector]) => /^\.[\w-]+-page$/.test(selector));
const LIGHT = Object.assign({}, ...BLOCKS.filter(([selector]) => selector !== DARK).map(([, body]) => propertiesIn(body)));
const DARK_TOKENS = propertiesIn(BLOCKS.find(([selector]) => selector === DARK)[1]);
const PAGES = readdirSync(FRONTEND).filter((name) => name.endsWith('.html'));

describe('tokens.css', () => {
  it('loads first on every page, before the other stylesheets', () => {
    for (const page of PAGES) {
      const sheets = [...read(page).matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(([, href]) => href)
        .filter((href) => !href.startsWith('https://'));
      assert.ok(sheets[0]?.endsWith(TOKENS_FILE), `${page} loads ${sheets[0]} first`);
    }
  });

  it('holds every color: the other stylesheets use tokens instead of raw values', () => {
    for (const [path, css] of OTHER_SHEETS) {
      const raw = css.match(/#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi) ?? [];
      assert.deepEqual(raw, [], `${path} has raw colors`);
    }
  });

  it('switches every color for dark mode itself, so the other stylesheets need no dark rules but the theme icon swap', () => {
    for (const [path, css] of OTHER_SHEETS) {
      const darkRules = [...css.matchAll(/([^{}]*)\{[^{}]*\}/g)].map(([, selector]) => selector.trim())
        .filter((selector) => selector.includes(DARK));
      for (const selector of darkRules) assert.match(selector, /\.theme-icon-/, `${path}: ${selector}`);
    }
  });

  it('sets every text size through an element token, except the 16 px that stops iOS zooming into a field', () => {
    for (const [path, css] of OTHER_SHEETS) {
      for (const [, value] of css.matchAll(/font-size:\s*([^;]+);/g)) {
        assert.ok(/^var\(--[\w-]+-size\)$/.test(value) || value === '16px', `${path}: font-size: ${value}`);
      }
    }
  });

  it('gives each page a block of its own tokens, named after the class on its <main>', () => {
    const pageClasses = PAGES.map((page) => read(page).match(/<main class="[^"]*\b([\w-]+-page)\b/)?.[1]);
    assert.equal(pageClasses.filter(Boolean).length, PAGES.length, 'every page marks its <main>');
    assert.deepEqual(PAGE_BLOCKS.map(([selector]) => selector.slice(1)).sort(), [...pageClasses].sort());
    const shared = BLOCKS.find(([selector]) => selector === ':root')[1];
    for (const [selector, body] of PAGE_BLOCKS) {
      const prefix = `--${selector.slice(1).replace(/-page$/, '')}-`;
      for (const name of Object.keys(propertiesIn(body))) {
        assert.ok(name.startsWith(prefix) || name in propertiesIn(shared), `${selector} sets ${name}, which is neither its own nor shared`);
      }
    }
  });

  it('redefines in dark mode only tokens that light mode defines', () => {
    assert.ok(Object.keys(DARK_TOKENS).length >= 10);
    for (const name of Object.keys(DARK_TOKENS)) assert.ok(name in LIGHT, `${name} is only defined for dark mode`);
  });

  it('defines every custom property the stylesheets use, and uses every token it defines', () => {
    const defined = new Set(Object.values(STYLESHEETS).flatMap((css) => Object.keys(propertiesIn(css))));
    for (const name of SCRIPT_PROPERTIES) assert.ok(SCRIPTS.includes(name), `no script sets ${name}`);
    const used = new Set(Object.values(STYLESHEETS).flatMap((css) => [...css.matchAll(/var\((--[\w-]+)/g)].map(([, name]) => name)));
    for (const name of used) {
      assert.ok(defined.has(name) || SCRIPT_PROPERTIES.includes(name), `var(${name}) is not defined anywhere`);
    }
    for (const name of Object.keys(LIGHT)) {
      assert.ok(used.has(name) || SCRIPTS.includes(name), `${name} is defined but never used`);
    }
  });
});
