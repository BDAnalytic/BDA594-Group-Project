// OKLCH <-> sRGB, worked out in the tests rather than taken from the page. shared/tokens.css writes
// its colors as oklch(); the charts, maps and jsdom need the same colors as sRGB hex.
// Matrices are Björn Ottosson's OKLab (https://bottosson.github.io/posts/oklab/).

const toLinear = (channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
const toGamma = (channel) => (channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055);

/** [L, a, b] in OKLab from linear sRGB channels in 0..1. */
function linearToOklab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Linear sRGB channels from OKLab; a color outside the sRGB gamut gives channels below 0 or above 1. */
function oklabToLinear([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const hexChannels = (hex) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);
const toHex = (channels) => `#${channels.map((value) => Math.round(Math.min(1, Math.max(0, value)) * 255).toString(16).padStart(2, '0')).join('')}`;

/** { l, c, h, alpha } from 'oklch(62.8% 0.2577 29.23)' or 'oklch(0% 0 0 / .02)'; null when it is not one. */
export function parseOklch(text) {
  const match = /^oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/.exec(text.trim());
  if (!match) return null;
  const [, l, c, h, alpha] = match;
  return { l: Number(l) / 100, c: Number(c), h: Number(h), alpha: alpha === undefined ? 1 : Number(alpha) };
}

/** Gamma-encoded sRGB channels (unclamped) of an oklch() color, so a test can tell when it leaves the gamut. */
export function oklchToSrgb(text) {
  const { l, c, h } = parseOklch(text);
  const hue = (h * Math.PI) / 180;
  return oklabToLinear([l, c * Math.cos(hue), c * Math.sin(hue)]).map((value) => (value < 0 ? -toGamma(-value) : toGamma(value)));
}

/** '#rrggbb' for an oklch() color, ignoring any alpha. */
export function oklchToHex(text) {
  return toHex(oklchToSrgb(text));
}

/** 'rgb(r, g, b)' or 'rgba(r, g, b, a)' for an oklch() color: the form jsdom's stylesheet parser keeps. */
export function oklchToRgbText(text) {
  const { alpha } = parseOklch(text);
  const [r, g, b] = hexChannels(oklchToHex(text)).map((value) => Math.round(value * 255));
  return alpha === 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** [L, a, b] in OKLab for a hex color, for measuring how far apart two colors look. */
export function hexToOklab(hex) {
  return linearToOklab(hexChannels(hex).map(toLinear));
}

/**
 * The shortest oklch() text that converts back to exactly this hex color, with `alpha` when below 1.
 * Used once to write tokens.css, and by the tests to show the two forms agree.
 */
export function hexToOklch(hex, alpha = 1) {
  const [L, a, b] = hexToOklab(hex);
  const chroma = Math.hypot(a, b);
  const hue = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  const tail = alpha === 1 ? '' : ` / ${String(alpha).replace(/^0\./, '.')}`;
  for (let digits = 1; digits <= 6; digits += 1) {
    const c = chroma < 0.00005 ? '0' : String(Number(chroma.toFixed(digits + 2)));
    const h = c === '0' ? '0' : String(Number(hue.toFixed(digits)));
    const text = `oklch(${Number((L * 100).toFixed(digits))}% ${c} ${h}${tail})`;
    if (oklchToHex(text) === hex.toLowerCase()) return text;
  }
  throw new Error(`No oklch() form found for ${hex}`);
}
