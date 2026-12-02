import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

import { clickPill, loadPage } from './helpers/page.js';
import { FRONTEND } from './helpers/paths.js';

// The whole page on the checked-in data, with the Correlation tab opened through its tab button and
// each filter changed with real pill clicks. Plotly is a stub that records every draw.

const draws = [];
let document;

async function waitFor(ready) {
  for (let tries = 0; tries < 500; tries += 1) {
    if (ready()) return;
    await new Promise((resolve) => { setTimeout(resolve, 0); });
  }
  throw new Error('The page did not finish loading');
}

const openTab = (name) => document.querySelector(`[role="tab"][data-tab="${name}"]`).click();
const headings = () => [...document.querySelectorAll('#correlationCharts h3')].map((heading) => heading.textContent);
const notes = () => document.getElementById('correlationNote').textContent;
const rhoOf = (heading) => Number(/ρ = (-?\d\.\d\d)/.exec(heading)?.[1]);
const pressed = (id) => [...document.querySelectorAll(`#${id} button`)]
  .filter((pill) => pill.getAttribute('aria-pressed') === 'true').map((pill) => pill.textContent);

/** The latest draw recorded for each chart element on the tab, in city order. */
function latestDraws() {
  const charts = [...document.querySelectorAll('#correlationCharts .chart')];
  return charts.map((chart) => draws.findLast((entry) => entry.element === chart));
}

/** Runs `change` and returns how many Correlation charts Plotly drew because of it. */
function drawsDuring(change) {
  const before = draws.length;
  change();
  return draws.slice(before).filter((entry) => entry.element.closest('#correlationCharts')).length;
}

before(async () => {
  let window;
  ({ window, document } = loadPage());
  const styles = document.createElement('style');
  styles.textContent = readFileSync(join(FRONTEND, 'styles.css'), 'utf8');
  document.head.append(styles);
  window.matchMedia = () => ({ matches: false });
  globalThis.Plotly = {
    react(element, traces, layout) { draws.push({ element, traces, layout }); },
    relayout() {},
    purge() {},
    Plots: { resize() {} },
  };
  globalThis.fetch = async (url) => {
    const text = readFileSync(join(FRONTEND, url), 'utf8');
    return { ok: true, text: async () => text, json: async () => JSON.parse(text) };
  };
  await import(pathToFileURL(join(FRONTEND, 'app.js')).href);
  await waitFor(() => document.getElementById('status').textContent);
  assert.doesNotMatch(document.getElementById('status').textContent, /Error/);
  openTab('correlation');
});

describe('the Correlation tab', () => {
  it('opens its panel and draws one scatterplot per toggled city', () => {
    assert.equal(document.getElementById('correlationPanel').hidden, false);
    assert.equal(document.getElementById('comparePanel').hidden, true);
    assert.deepEqual(headings().map((heading) => heading.split(' · ')[0]), ['Los Angeles', 'San Diego', 'San Francisco']);
    assert.equal(latestDraws().length, 3);
    for (const { traces } of latestDraws()) assert.equal(traces[0].mode, 'markers');
  });

  it('shows a real correlation for every city, on poverty rate and a linear scale', () => {
    for (const heading of headings()) assert.match(heading, /Spearman ρ = -?\d\.\d\d \(n = \d+\)/, heading);
    assert.deepEqual(pressed('correlationFactor'), ['Poverty rate']);
    assert.deepEqual(pressed('correlationScale'), ['Linear']);
    for (const { traces, layout } of latestDraws()) {
      assert.ok(traces[0].y.some((rate) => rate > 0));
      assert.equal(layout.yaxis.type, undefined);
    }
  });

  // The page uppercases h3 headings, which turns the lowercase ρ into a capital Ρ that reads as a P.
  it('keeps the correlation out of the heading’s uppercase so ρ stays lowercase', () => {
    const computed = (element) => document.defaultView.getComputedStyle(element).textTransform;
    for (const heading of document.querySelectorAll('#correlationCharts h3')) {
      const stat = heading.querySelector('.correlation-stat');
      assert.match(stat.textContent, /^ · Spearman ρ = -?\d\.\d\d \(n = \d+\)$/);
      assert.equal(computed(heading), 'uppercase');
      assert.equal(computed(stat), 'none');
    }
  });

  it('plots SD and SF offenses, not zeros', () => {
    const [, sd, sf] = latestDraws();
    for (const { traces } of [sd, sf]) {
      const offenses = traces[0].customdata.reduce((total, [count]) => total + count, 0);
      assert.ok(offenses > 10000, `offenses ${offenses}`);
    }
  });

  it('redraws every chart when the crime selection changes', () => {
    const allCrime = headings().map(rhoOf);
    const redrawn = drawsDuring(() => clickPill(document, 'categoryPills', 'Burglary'));
    assert.equal(redrawn, 3);
    const burglary = headings().map(rhoOf);
    assert.notDeepEqual(burglary, allCrime);
    const [, sd] = latestDraws();
    const offenses = sd.traces[0].customdata.reduce((total, [count]) => total + count, 0);
    assert.ok(offenses > 0 && offenses < 20000, `SD Burglary offenses ${offenses}`);
  });

  it('redraws when the date range changes', () => {
    assert.equal(drawsDuring(() => clickPill(document, 'rangePills', 'Last 90 days')), 3);
  });

  it('leaves the charts alone when only the Measure changes', () => {
    assert.equal(drawsDuring(() => clickPill(document, 'measurePills', 'Per 100,000 residents')), 0);
    assert.equal(drawsDuring(() => clickPill(document, 'measurePills', 'Offense count')), 0);
  });

  it('redraws on the chosen factor, with that factor on the x axis', () => {
    assert.equal(drawsDuring(() => clickPill(document, 'correlationFactor', 'Median household income')), 3);
    for (const { layout } of latestDraws()) assert.equal(layout.xaxis.title.text, 'Median household income');
    assert.equal(drawsDuring(() => clickPill(document, 'correlationFactor', 'Median home price')), 3);
    for (const { layout } of latestDraws()) assert.match(layout.xaxis.title.text, /^Median home price/);
  });

  it('puts the y axis on a log scale with no zero rates, and back to linear', () => {
    assert.equal(drawsDuring(() => clickPill(document, 'correlationScale', 'Log')), 3);
    for (const { traces, layout } of latestDraws()) {
      assert.equal(layout.yaxis.type, 'log');
      assert.ok(traces[0].y.every((rate) => rate > 0));
    }
    assert.equal(drawsDuring(() => clickPill(document, 'correlationScale', 'Linear')), 3);
    for (const { layout } of latestDraws()) assert.equal(layout.yaxis.type, undefined);
  });

  it('drops and restores a city’s chart when its toggle is clicked', () => {
    clickPill(document, 'cityToggles', 'San Diego');
    assert.deepEqual(headings().map((heading) => heading.split(' · ')[0]), ['Los Angeles', 'San Francisco']);
    clickPill(document, 'cityToggles', 'San Diego');
    assert.deepEqual(headings().map((heading) => heading.split(' · ')[0]), ['Los Angeles', 'San Diego', 'San Francisco']);
  });

  it('redraws in the other theme’s colors', () => {
    const before = latestDraws().map(({ traces }) => traces[0].marker.color);
    assert.equal(drawsDuring(() => document.getElementById('themeToggle').click()), 3);
    const after = latestDraws().map(({ traces }) => traces[0].marker.color);
    for (const [i, color] of before.entries()) assert.notEqual(after[i], color);
  });

  it('leaves LA’s undercount warning to the filter bar and never mentions ZIP groups', () => {
    clickPill(document, 'groupPills', 'All');
    clickPill(document, 'groupPills', 'Violent');
    clickPill(document, 'groupPills', 'Society');
    const warning = document.getElementById('filterNote');
    assert.equal(warning.hidden, false);
    assert.match(warning.textContent, /LA only includes offenses with a victim, so its Society numbers are unreliable and undercount\./);
    assert.doesNotMatch(notes(), /victim|undercount/);
    assert.doesNotMatch(notes(), /kept by crime group/);
  });
});
