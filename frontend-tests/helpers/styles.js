import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { oklchToRgbText } from './oklch.js';
import { FRONTEND } from './paths.js';

/**
 * The dashboard's stylesheets with each var(--token) replaced by its light-mode, wide-screen value from
 * shared/tokens.css (the shared :root block plus the dashboard's own block), for a <style> in a jsdom
 * page: jsdom's getComputedStyle does not resolve CSS variables. The tokens are written as oklch(),
 * which jsdom's stylesheet parser drops, so each becomes the same color as rgb().
 */
export function dashboardStylesWithTokens() {
  const tokens = readFileSync(join(FRONTEND, 'shared/tokens.css'), 'utf8');
  const blocks = [':root', '.dashboard-page'].map((selector) => tokens.match(new RegExp(`^${selector.replace('.', '\\.')} \\{([^}]*)\\}`, 'm'))[1]);
  const values = Object.fromEntries(blocks.flatMap((block) => [...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)])
    .map(([, name, value]) => [name, value.trim()]));
  const resolve = (text) => text.replace(/var\((--[\w-]+)\)/g, (whole, name) => (name in values ? resolve(values[name]) : whole));
  const styles = ['shared/base.css', 'dashboard/dashboard.css'].map((path) => readFileSync(join(FRONTEND, path), 'utf8')).join('\n');
  return resolve(styles).replace(/oklch\([^)]*\)/g, oklchToRgbText);
}
