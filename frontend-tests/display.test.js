import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { composite, contrast } from './helpers/contrast.js';
import { importFrontend, loadPage } from './helpers/page.js';
import { FRONTEND } from './helpers/paths.js';

const CATEGORIES = JSON.parse(readFileSync(join(FRONTEND, 'data', 'crime_categories.json'), 'utf8'))
  .filter((entry) => entry.group !== 'Non-Crime');
const GROUPS = [...new Set(CATEGORIES.map((entry) => entry.group))];
const INKS = ['#0b0b0b', '#ffffff'];

const { document } = loadPage();
const display = await importFrontend('shared/display.js');
const { MIX_STRIPE_OPACITY } = await importFrontend('dashboard/compare.js');

/** Every fill a Crime mix label can sit on in a theme: each group color and each category shade. */
function fills(theme) {
  document.documentElement.dataset.theme = theme;
  const groupFills = GROUPS.map((group) => ({ name: group, color: display.THEMES[theme].groups[group] }));
  const shadeFills = GROUPS.flatMap((group) => {
    const names = CATEGORIES.filter((entry) => entry.group === group).map((entry) => entry.category);
    return names.map((name, i) => ({ name, color: display.categoryShade(group, i, names.length) }));
  });
  return [...groupFills, ...shadeFills];
}

describe('inkFor', () => {
  for (const theme of ['light', 'dark']) {
    it(`picks the higher-contrast ink on every group color and category shade in the ${theme} theme, reaching 4.5:1`, () => {
      for (const { name, color } of fills(theme)) {
        const ink = display.inkFor(color);
        const other = INKS.find((candidate) => candidate !== ink);
        assert.ok(contrast(ink, color) >= contrast(other, color), `${name} ${color}: ${ink}`);
        assert.ok(contrast(ink, color) >= 4.5, `${name} ${color}: ${contrast(ink, color).toFixed(2)}`);
      }
    });
  }

  it('gives the light Aggravated Assault shade dark ink, which a luminance cutoff of 0.4 made white', () => {
    const shade = fills('light').find((fill) => fill.name === 'Aggravated Assault').color;
    assert.equal(shade, '#d89300');
    assert.equal(display.inkFor(shade), '#0b0b0b');
    assert.ok(contrast('#0b0b0b', shade) > 7);
  });

  for (const theme of ['light', 'dark']) {
    it(`makes Crime mix stripes in the label ink stand out from every fill at 3:1 once composited, in the ${theme} theme`, () => {
      for (const { name, color } of fills(theme)) {
        const stripe = composite(display.inkFor(color), color, MIX_STRIPE_OPACITY);
        assert.ok(contrast(stripe, color) >= 3, `${name} ${color}: ${contrast(stripe, color).toFixed(2)}`);
      }
    });
  }

  it('keeps white on dark fills and dark ink on light ones', () => {
    assert.equal(display.inkFor('#008300'), '#ffffff');
    assert.equal(display.inkFor('#eda100'), '#0b0b0b');
  });
});

describe('categoryShade', () => {
  for (const theme of ['light', 'dark']) {
    it(`gives every category of a group its own shade, none matching another group's color, in the ${theme} theme`, () => {
      const all = fills(theme);
      const groupColors = new Set(GROUPS.map((group) => display.THEMES[theme].groups[group]));
      for (const group of GROUPS) {
        const names = CATEGORIES.filter((entry) => entry.group === group).map((entry) => entry.category);
        const shades = all.filter((fill) => names.includes(fill.name)).map((fill) => fill.color);
        assert.equal(new Set(shades).size, shades.length, group);
        const ownColor = display.THEMES[theme].groups[group];
        assert.ok(shades.every((shade) => shade === ownColor || !groupColors.has(shade)), group);
      }
    });
  }
});

/** HSL hue of a hex color in degrees, or null for a gray. */
function hue(hex) {
  const [r, g, b] = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const spread = max - Math.min(r, g, b);
  if (!spread) return null;
  let sector;
  if (max === r) sector = ((g - b) / spread + 6) % 6;
  else if (max === g) sector = (b - r) / spread + 2;
  else sector = (r - g) / spread + 4;
  return sector * 60;
}

describe('lineShade', () => {
  for (const theme of ['light', 'dark']) {
    it(`gives every Trends line 3:1 against the ${theme} plot surface, in its group's hue, distinct within and across groups`, () => {
      document.documentElement.dataset.theme = theme;
      const { surface, groups } = display.THEMES[theme];
      const linesByGroup = GROUPS.map((group) => {
        const names = CATEGORIES.filter((entry) => entry.group === group).map((entry) => entry.category);
        const categoryLines = names.map((name, i) => display.lineShade(group, i, names.length));
        return { group, groupLine: display.lineShade(group), categoryLines };
      });
      for (const { group, groupLine, categoryLines } of linesByGroup) {
        for (const color of [groupLine, ...categoryLines]) {
          assert.ok(contrast(color, surface) >= 3, `${group} ${color}: ${contrast(color, surface).toFixed(2)}`);
          assert.ok(Math.abs(hue(color) - hue(groups[group])) < 3, `${group} ${color} hue`);
        }
        assert.equal(new Set(categoryLines).size, categoryLines.length, group);
      }
      // No line color of one group is reused by another group.
      const owners = new Map();
      for (const { group, groupLine, categoryLines } of linesByGroup) {
        for (const color of [groupLine, ...categoryLines]) {
          assert.ok(!owners.has(color) || owners.get(color) === group, `${color} in ${group} and ${owners.get(color)}`);
          owners.set(color, group);
        }
      }
    });
  }

  it('moves a group color only as far as 3:1 needs, and leaves one that already reaches it', () => {
    document.documentElement.dataset.theme = 'light';
    // Light Violent (#eda100) is about 2:1 on white, so its line darkens; Society already reaches 5.8:1.
    assert.equal(display.lineShade('Violent'), '#c78700');
    assert.ok(contrast('#c78700', '#ffffff') < 3.1);
    assert.equal(display.lineShade('Society'), '#6250d6');
  });
});
