// WCAG contrast, worked out in the tests rather than taken from display.js.

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The hex color seen where `foreground` at `opacity` covers `background`, blended per channel. */
export function composite(foreground, background, opacity) {
  const channels = [1, 3, 5].map((start) => {
    const front = parseInt(foreground.slice(start, start + 2), 16);
    const back = parseInt(background.slice(start, start + 2), 16);
    return Math.round(front * opacity + back * (1 - opacity));
  });
  return `#${channels.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

/** WCAG contrast ratio between two hex colors, from 1 to 21. */
export function contrast(first, second) {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}
