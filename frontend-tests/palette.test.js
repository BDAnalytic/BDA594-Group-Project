import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { contrast } from './helpers/contrast.js';
import { hexToOklab, hexToOklch, oklchToHex, oklchToSrgb, parseOklch } from './helpers/oklch.js';
import { importFrontend } from './helpers/page.js';
import { FRONTEND } from './helpers/paths.js';

const css = readFileSync(join(FRONTEND, 'shared/tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const block = (selector) => css.match(new RegExp(`^${selector.replace(/[.[\]"=]/g, '\\$&')} \\{([^}]*)\\}`, 'm'))[1];
const properties = (body) => Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
const LIGHT = properties(block(':root'));
const TOKENS = { light: LIGHT, dark: { ...LIGHT, ...properties(block(':root[data-theme="dark"]')) } };

/** A token's value in a theme, following var(--other) to the color it names. */
function value(theme, name) {
  const raw = TOKENS[theme][name];
  assert.ok(raw, `${name} is defined`);
  const alias = /^var\((--[\w-]+)\)$/.exec(raw);
  return alias ? value(theme, alias[1]) : raw;
}
const hex = (theme, name) => oklchToHex(value(theme, name));
const colorTokens = (theme) => Object.keys(TOKENS[theme]).filter((name) => /oklch\(/.test(TOKENS[theme][name]));

const { COLOR_TOKENS, THEMES } = await importFrontend('shared/display.js');
const at = (object, path) => path.split('.').reduce((entry, key) => entry[key], object);

describe('the OKLCH tokens', () => {
  it('are all written as oklch(), with no hex, rgb() or hsl() left in tokens.css', () => {
    assert.deepEqual(css.match(/#[0-9a-f]{3,8}\b|\b(rgba?|hsla?)\(/gi) ?? [], []);
    for (const theme of ['light', 'dark']) {
      for (const name of colorTokens(theme)) {
        for (const color of TOKENS[theme][name].match(/oklch\([^)]*\)/g)) assert.ok(parseOklch(color), `${name}: ${color}`);
      }
    }
  });

  it('stay inside the sRGB gamut, so no browser or saved image has to clip one', () => {
    for (const theme of ['light', 'dark']) {
      for (const name of colorTokens(theme)) {
        for (const color of TOKENS[theme][name].match(/oklch\([^)]*\)/g)) {
          for (const channel of oklchToSrgb(color)) {
            // A color with a channel at 0 or 255 lands a hair outside once its oklch() numbers are rounded.
            assert.ok(channel > -0.01 && channel < 1.01, `${theme} ${name}: ${color} has an sRGB channel of ${channel.toFixed(4)}`);
          }
        }
      }
    }
  });

  it('convert to and from hex without drift', () => {
    for (const sample of ['#2a78d6', '#eb6834', '#24a474', '#111827', '#ffffff', '#000000', '#f9fafb']) {
      assert.equal(oklchToHex(hexToOklch(sample)), sample);
    }
  });
});

describe('the chart and map colors in display.js', () => {
  it('match their tokens in both themes', () => {
    for (const theme of ['light', 'dark']) {
      for (const [name, path] of Object.entries(COLOR_TOKENS.themed)) {
        assert.equal(hex(theme, name), at(THEMES[theme], path), `${theme} ${name} against THEMES.${theme}.${path}`);
      }
      for (const [name, color] of Object.entries(COLOR_TOKENS.fixed)) assert.equal(hex(theme, name), color, `${theme} ${name}`);
    }
  });

  it('are all named: every data color token has a hex value in display.js', () => {
    const named = new Set([...Object.keys(COLOR_TOKENS.themed), ...Object.keys(COLOR_TOKENS.fixed)]);
    const data = Object.keys(LIGHT).filter((name) => /^--(city|group|diverging|chart)-/.test(name) || name === '--map-no-data');
    assert.deepEqual(data.filter((name) => !named.has(name)), []);
    assert.deepEqual([...named].filter((name) => !data.includes(name)), []);
  });

  it('keep the three cities their own hues: blue, orange and teal', () => {
    const hue = (theme, name) => parseOklch(value(theme, name)).h;
    for (const theme of ['light', 'dark']) {
      assert.ok(hue(theme, '--city-la') > 240 && hue(theme, '--city-la') < 270, `${theme} LA is blue`);
      assert.ok(hue(theme, '--city-sd') > 30 && hue(theme, '--city-sd') < 60, `${theme} SD is orange`);
      assert.ok(hue(theme, '--city-sf') > 150 && hue(theme, '--city-sf') < 195, `${theme} SF is teal`);
    }
  });

  it('give each city\'s map ramp a lightness that falls at every step, in both themes', async () => {
    const { THEMES, sequentialRamp } = await importFrontend('shared/display.js');
    for (const theme of ['light', 'dark']) {
      for (const [city, color] of Object.entries(THEMES[theme].cities)) {
        const lightness = sequentialRamp(color).map((shade) => hexToOklab(shade)[0]);
        for (let i = 1; i < lightness.length; i += 1) {
          assert.ok(lightness[i] < lightness[i - 1] - 0.03, `${theme} ${city}: step ${i + 1} is clearly darker than step ${i}`);
        }
      }
    }
  });

  it('put the diverging ends on opposite hues of similar lightness, neither red nor green', () => {
    for (const theme of ['light', 'dark']) {
      const low = parseOklch(value(theme, '--diverging-low'));
      const high = parseOklch(value(theme, '--diverging-high'));
      assert.ok(Math.abs(low.l - high.l) < 0.06, `${theme}: the two ends are about as light`);
      assert.ok(Math.abs(low.h - high.h) > 110, `${theme}: the two ends are far apart in hue`);
      for (const end of [low, high]) assert.ok(!(end.h < 35 || end.h > 340) && !(end.h > 125 && end.h < 160), `${theme}: hue ${end.h} is not red or green`);
    }
  });
});

// Each row: a text or mark token, the surfaces it is drawn on, and the WCAG ratio it must reach there.
const TEXT = 4.5;
const LARGE_OR_MARK = 3;
const PAIRS = [
  ['--text', ['--page-bg', '--surface', '--surface-muted', '--surface-sunken'], TEXT],
  ['--text-strong', ['--surface'], TEXT],
  ['--text-secondary', ['--page-bg', '--surface', '--surface-raised', '--surface-muted', '--surface-sunken', '--surface-hover'], TEXT],
  ['--text-soft', ['--page-bg', '--surface', '--surface-hover'], TEXT],
  ['--text-muted', ['--page-bg', '--surface'], TEXT],
  ['--text-on-accent', ['--accent', '--accent-hover'], TEXT],
  ['--accent-text', ['--page-bg', '--surface'], TEXT],
  ['--accent-on-tint', ['--accent-soft', '--accent-tint', '--accent-tint-hover'], TEXT],
  ['--error-text', ['--error-bg'], TEXT],
  ['--notice-text', ['--notice-bg'], TEXT],
  ['--info-text', ['--info-bg'], TEXT],
  // The edge of a field to type in is how the reader finds it.
  ['--control-border', ['--surface', '--surface-raised'], LARGE_OR_MARK],
  ['--success', ['--surface'], TEXT],
  ['--warning', ['--surface'], TEXT],
  ['--danger', ['--surface'], TEXT],
  ['--chart-text', ['--chart-surface'], TEXT],
  ['--diverging-ink', ['--diverging-low', '--diverging-high', '--chart-surface'], TEXT],
  // Large text (the eyebrow, 24 px and up) and marks that carry meaning without text.
  ['--accent', ['--surface'], LARGE_OR_MARK],
  ['--accent-mark', ['--page-bg', '--surface'], LARGE_OR_MARK],
  ['--focus-ring', ['--page-bg', '--surface', '--surface-raised'], LARGE_OR_MARK],
  ['--city-la', ['--chart-surface'], LARGE_OR_MARK],
  ['--city-sd', ['--chart-surface'], LARGE_OR_MARK],
  ['--city-sf', ['--chart-surface'], LARGE_OR_MARK],
  ['--kind-exploratory', ['--surface'], LARGE_OR_MARK],
  ['--kind-dashboard', ['--surface'], LARGE_OR_MARK],
  ['--chart-outline', ['--chart-surface'], LARGE_OR_MARK],
];

describe('contrast', () => {
  for (const theme of ['light', 'dark']) {
    it(`holds for text, focus rings and city colors on their surfaces in ${theme} mode`, () => {
      const short = [];
      for (const [name, surfaces, ratio] of PAIRS) {
        for (const surface of surfaces) {
          const measured = contrast(hex(theme, name), hex(theme, surface));
          if (measured < ratio) short.push(`${name} on ${surface}: ${measured.toFixed(2)} (needs ${ratio})`);
        }
      }
      assert.deepEqual(short, []);
    });
  }
});

// Machado, Oliveira and Fernandes (2009), severity 1.0, applied to linear sRGB.
const VISION = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const toLinear = (channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
const toGamma = (channel) => (channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055);
function seenWith(matrix, color) {
  const linear = [1, 3, 5].map((start) => toLinear(parseInt(color.slice(start, start + 2), 16) / 255));
  const channels = matrix.map((row) => Math.min(1, Math.max(0, row[0] * linear[0] + row[1] * linear[1] + row[2] * linear[2])));
  return `#${channels.map((channel) => Math.round(toGamma(channel) * 255).toString(16).padStart(2, '0')).join('')}`;
}
const distance = (first, second) => Math.hypot(...hexToOklab(first).map((entry, i) => entry - hexToOklab(second)[i]));

// Red-green deficiencies are nearly all of color-vision deficiency, and the cities must stay clearly
// apart for them. Tritanopia is rare (about 1 in 10,000 people) and brings the blue and the teal close,
// most of all in dark mode where the palette holds every city at one lightness; the floor below only
// stops that from getting worse. The charts name each city in a legend, a label or the hover box, so
// no chart depends on telling the two apart by color.
const APART = { protanopia: 0.08, deuteranopia: 0.08, tritanopia: 0.035 };

describe('color vision', () => {
  it('keeps the three city colors apart for red-green deficiencies, and no closer than now for tritanopia', () => {
    const cities = ['--city-la', '--city-sd', '--city-sf'];
    for (const theme of ['light', 'dark']) {
      for (const [kind, matrix] of Object.entries(VISION)) {
        const seen = cities.map((name) => seenWith(matrix, hex(theme, name)));
        for (let i = 0; i < seen.length; i += 1) {
          for (let j = i + 1; j < seen.length; j += 1) {
            const apart = distance(seen[i], seen[j]);
            assert.ok(apart >= APART[kind], `${theme}, ${kind}: ${cities[i]} and ${cities[j]} are ${apart.toFixed(3)} apart in OKLab`);
          }
        }
      }
    }
  });
});
