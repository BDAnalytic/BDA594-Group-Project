import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, before, beforeEach, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

import { clickPill, loadPage } from './helpers/page.js';
import { FRONTEND } from './helpers/paths.js';
import { dashboardStylesWithTokens } from './helpers/styles.js';

// The whole page on the checked-in data, with the Correlation tab opened through its tab button and
// each filter changed with real pill clicks. Plotly is a stub that records every draw.

const draws = [];
// Every Plotly.relayout call, as { element, attrs }.
const relayouts = [];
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

const charts = () => [...document.querySelectorAll('#correlationCharts .chart')];

/** The total of the Offenses rows in the hover cards of every point a draw plotted. */
function offensesIn({ element, traces }) {
  return traces[0].x.reduce((total, _, pointIndex) => {
    const card = element.hoverCardDescribe([{ curveNumber: 0, pointIndex }]);
    const row = card.sections[0].rows.find((entry) => entry.label === 'Offenses');
    return total + Number(row.value.replaceAll(',', ''));
  }, 0);
}
const resetButtons = () => [...document.querySelectorAll('#correlationCharts .correlation-reset')];
// jsdom has no layout, so "shown" means the stylesheet does not hide it.
const resetButton = (index) => {
  const button = resetButtons()[index];
  assert.ok(button, `chart ${index} has a Reset zoom button`);
  return button;
};
const visible = (button) => document.defaultView.getComputedStyle(button).visibility !== 'hidden';
const shown = () => resetButtons().map(visible);

function fire(chart, event) {
  for (const handler of chart.handlers?.plotly_relayout ?? []) handler(event);
}

/** Zooms the chart the way a drag does: sets the axis ranges Plotly would, then sends the relayout event. */
function zoom(chart, { x = null, y = null }) {
  const event = {};
  const setRange = (axis, range) => {
    if (axis.range) [axis.range[0], axis.range[1]] = range;
    else axis.range = [...range];
  };
  if (x) {
    chart.layout.xaxis.autorange = false;
    setRange(chart.layout.xaxis, x);
    Object.assign(event, { 'xaxis.range[0]': x[0], 'xaxis.range[1]': x[1] });
  }
  if (y) {
    chart.layout.yaxis.autorange = false;
    setRange(chart.layout.yaxis, y);
    Object.assign(event, { 'yaxis.range[0]': y[0], 'yaxis.range[1]': y[1] });
  }
  fire(chart, event);
}

/** A double-click in the plot, as Plotly answers it: the first draw's y range, or autorange if that axis had none. */
function doubleClick(chart) {
  const { y } = chart.dblClickTarget;
  Plotly.relayout(chart, y ? { 'xaxis.autorange': true, 'yaxis.range': [...y] } : { 'xaxis.autorange': true, 'yaxis.autorange': true });
}

const drawnYRange = (index) => latestDraws()[index].drawnYRange;

function setDate(id, value) {
  const input = document.getElementById(id);
  input.value = value;
  input.dispatchEvent(new document.defaultView.Event('change'));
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
  styles.textContent = dashboardStylesWithTokens();
  document.head.append(styles);
  window.matchMedia = () => ({ matches: false });
  // Like Plotly: the layout object passed in stays on the element, and a drag changes its range arrays
  // in place (an axis without a range autoranges). Listeners added with .on survive a redraw, relayout
  // updates the layout and then tells the listeners, and purge removes them. A double-click goes back to
  // the y range the chart had on its first draw, which react never updates and purge forgets (checked
  // with the real Plotly 3.1.0 bundle in jsdom).
  globalThis.Plotly = {
    react(element, traces, layout, config) {
      draws.push({ element, traces, layout, config, drawnYRange: layout.yaxis?.range ? [...layout.yaxis.range] : null });
      element.layout = layout;
      element.dblClickTarget ??= { y: layout.yaxis?.range ? [...layout.yaxis.range] : null };
      for (const axis of ['xaxis', 'yaxis']) {
        element.layout[axis] ??= {};
        if (!element.layout[axis].range) element.layout[axis].autorange = true;
      }
      if (!element.on) {
        element.handlers = {};
        element.on = (name, handler) => { (element.handlers[name] ??= []).push(handler); };
      }
    },
    relayout(element, attrs) {
      relayouts.push({ element, attrs });
      for (const [path, value] of Object.entries(attrs)) {
        const [, axis, attr, index] = /^([xy]axis)\.(\w+)(?:\[(\d)\])?$/.exec(path);
        const layout = element.layout[axis];
        if (index === undefined) layout[attr] = value;
        else (layout[attr] ??= [])[index] = value;
        if (attr === 'range') layout.autorange = false;
      }
      for (const handler of element.handlers?.plotly_relayout ?? []) handler(attrs);
    },
    purge(element) {
      delete element.on;
      delete element.handlers;
      delete element.dblClickTarget;
    },
    Plots: { resize() {} },
  };
  globalThis.fetch = async (url) => {
    const text = readFileSync(join(FRONTEND, url), 'utf8');
    return { ok: true, text: async () => text, json: async () => JSON.parse(text) };
  };
  await import(pathToFileURL(join(FRONTEND, 'dashboard/app.js')).href);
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

  // Uppercasing a heading would turn the lowercase ρ into a capital Ρ that reads as a P.
  it('leaves the heading’s case alone so ρ stays lowercase', () => {
    const computed = (element) => document.defaultView.getComputedStyle(element).textTransform;
    for (const heading of document.querySelectorAll('#correlationCharts h3')) {
      const stat = heading.querySelector('.correlation-stat');
      assert.match(stat.textContent, /^ · Spearman ρ = -?\d\.\d\d \(n = \d+\)$/);
      assert.equal(computed(heading), 'none');
      assert.equal(computed(stat), 'none');
    }
  });

  // The Reset zoom button takes room beside the heading, so it can wrap; ρ and the count then break between them.
  it('turns off Plotly’s own zoom tip on these charts only, since Reset zoom replaces it', () => {
    const own = draws.filter(({ element }) => element.closest('#correlationCharts'));
    const others = draws.filter(({ element }) => !element.closest('#correlationCharts'));
    assert.ok(own.length > 0 && others.length > 0, `${own.length} Correlation draws, ${others.length} others`);
    for (const { config } of own) assert.equal(config.showTips, false);
    for (const { config } of others) assert.equal(config.showTips, undefined);
  });

  it('keeps ρ and the point count each on one line when a heading wraps', () => {
    const stats = [...document.querySelectorAll('#correlationCharts .correlation-stat')];
    assert.equal(stats.length, 3);
    for (const stat of stats) {
      const parts = [...stat.querySelectorAll('.correlation-keep')];
      assert.equal(parts.length, 2, stat.textContent);
      assert.match(parts[0].textContent, /^ρ = -?\d\.\d\d$/);
      assert.match(parts[1].textContent, /^\(n = \d+\)$/);
      for (const part of parts) assert.equal(document.defaultView.getComputedStyle(part).whiteSpace, 'nowrap');
    }
  });

  it('plots SD and SF offenses, not zeros', () => {
    const [, sd, sf] = latestDraws();
    for (const draw of [sd, sf]) {
      const offenses = offensesIn(draw);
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
    const offenses = offensesIn(sd);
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
    assert.match(warning.textContent, /LA's records before its 2024 NIBRS switch leave out most offenses without a victim, so its Society numbers are unreliable and undercount\./);
    assert.doesNotMatch(notes(), /victim|undercount/);
    assert.doesNotMatch(notes(), /kept by crime group/);
  });
});

describe('Reset zoom', () => {
  const CITIES = ['Los Angeles', 'San Diego', 'San Francisco'];

  before(() => {
    clickPill(document, 'groupPills', 'All');
    clickPill(document, 'correlationScale', 'Linear');
    assert.equal(charts().length, 3);
  });
  // Each test starts from three unzoomed charts, using the button itself to get them there.
  beforeEach(() => {
    for (const button of resetButtons()) if (visible(button)) button.click();
    relayouts.length = 0;
  });
  afterEach(() => {
    clickPill(document, 'correlationScale', 'Linear');
    clickPill(document, 'groupPills', 'All');
    clickPill(document, 'rangePills', 'Last 90 days');
  });

  it('starts hidden, beside the heading rather than inside it', () => {
    assert.equal(resetButtons().length, 3);
    for (const [i, button] of resetButtons().entries()) {
      assert.equal(visible(button), false);
      assert.equal(button.closest('h3'), null);
      assert.equal(button.textContent, 'Reset zoom');
      assert.equal(button.getAttribute('aria-label'), `Reset zoom: ${CITIES[i]}`);
    }
    for (const heading of document.querySelectorAll('#correlationCharts h3')) assert.doesNotMatch(heading.textContent, /Reset/);
  });

  it('shows only the zoomed chart’s button', () => {
    zoom(charts()[1], { x: [5, 15], y: [0, 20000] });
    assert.deepEqual(shown(), [false, true, false]);
  });

  it('puts only that chart back and hides its button when Reset zoom is clicked', () => {
    zoom(charts()[1], { x: [5, 15], y: [0, 20000] });
    zoom(charts()[2], { x: [5, 15], y: [0, 20000] });
    resetButton(1).click();
    const chart = charts()[1];
    assert.equal(chart.layout.xaxis.autorange, true);
    assert.deepEqual(chart.layout.yaxis.range, drawnYRange(1));
    assert.deepEqual(relayouts.at(-1).attrs, { 'xaxis.autorange': true, 'yaxis.range': drawnYRange(1) });
    assert.deepEqual(shown(), [false, false, true]);
  });

  it('shows the button when only one axis, or only one end of the y axis, is zoomed', () => {
    const [bottom, top] = drawnYRange(0);
    for (const axes of [{ x: [5, 15] }, { y: [0, 20000] }, { y: [bottom, 20000] }, { y: [0, top] }]) {
      zoom(charts()[0], axes);
      assert.equal(visible(resetButton(0)), true, JSON.stringify(axes));
      resetButton(0).click();
      assert.equal(visible(resetButton(0)), false, JSON.stringify(axes));
    }
  });

  it('hides the button after a double-click reset, but not after resetting only the x axis', () => {
    const chart = charts()[1];
    zoom(chart, { x: [5, 15], y: [0, 20000] });
    chart.layout.xaxis.autorange = true;
    fire(chart, { 'xaxis.autorange': true });
    assert.equal(visible(resetButton(1)), true);
    chart.layout.yaxis.range = [...drawnYRange(1)];
    fire(chart, { 'xaxis.autorange': true, 'yaxis.range': drawnYRange(1) });
    assert.equal(visible(resetButton(1)), false);
  });

  it('hides every button when the charts redraw', () => {
    const triggers = [
      [() => clickPill(document, 'correlationScale', 'Log'), () => clickPill(document, 'correlationScale', 'Linear')],
      [() => document.getElementById('themeToggle').click(), () => document.getElementById('themeToggle').click()],
      [() => clickPill(document, 'cityToggles', 'San Diego'), () => clickPill(document, 'cityToggles', 'San Diego')],
    ];
    for (const [redraw, undo] of triggers) {
      zoom(charts()[0], { x: [5, 15], y: [0, 20000] });
      assert.equal(visible(resetButton(0)), true);
      redraw();
      assert.ok(shown().every((isShown) => !isShown), `${redraw}`);
      undo();
    }
  });

  it('on the log scale, shows the button on zoom and resets both axes by autorange', () => {
    clickPill(document, 'correlationScale', 'Log');
    const chart = charts()[1];
    assert.equal(chart.layout.yaxis.autorange, true);
    zoom(chart, { y: [0.5, 3] });
    assert.equal(visible(resetButton(1)), true);
    resetButton(1).click();
    assert.equal(visible(resetButton(1)), false);
    zoom(chart, { x: [5, 15], y: [0.5, 3] });
    assert.equal(visible(resetButton(1)), true);
    resetButton(1).click();
    assert.deepEqual(relayouts.at(-1).attrs, { 'xaxis.autorange': true, 'yaxis.autorange': true });
    assert.equal(chart.layout.yaxis.autorange, true);
    assert.equal(visible(resetButton(1)), false);
  });

  it('still works after a redraw, with one listener on each chart', () => {
    clickPill(document, 'correlationScale', 'Log');
    clickPill(document, 'correlationScale', 'Linear');
    zoom(charts()[0], { x: [5, 15] });
    assert.deepEqual(shown(), [true, false, false]);
    for (const chart of charts()) assert.equal(chart.handlers.plotly_relayout.length, 1);
  });

  it('gets its listener back after a chart was emptied and drawn again', () => {
    clickPill(document, 'correlationScale', 'Log');
    const chart = charts()[2];
    setDate('startDate', '2026-07-01');
    setDate('endDate', '2026-07-31');
    zoom(chart, { x: [5, 15] });
    assert.equal(visible(resetButton(2)), true);
    clickPill(document, 'categoryPills', 'Homicide');
    // San Francisco had no Homicide in July 2026, and a log axis can't show a rate of 0.
    assert.match(chart.textContent, /No data to plot/);
    assert.equal(chart.on, undefined);
    assert.equal(visible(resetButton(2)), false);
    clickPill(document, 'rangePills', 'All data');
    assert.equal(typeof chart.on, 'function');
    assert.doesNotMatch(chart.textContent, /No data to plot/);
    zoom(chart, { x: [5, 15] });
    assert.equal(visible(resetButton(2)), true);
  });

  it('puts a chart back on a double-click after a redraw changed its y range', () => {
    const ranges = [];
    for (const [group, pill] of [['categoryPills', 'Burglary'], ['groupPills', 'All']]) {
      clickPill(document, group, pill);
      const drawn = CITIES.map((_, i) => drawnYRange(i));
      ranges.push(drawn);
      for (const [i, chart] of charts().entries()) {
        zoom(chart, { x: [5, 15], y: [0, 20000] });
        doubleClick(chart);
        assert.deepEqual(chart.layout.yaxis.range, drawn[i], `${CITIES[i]} after ${pill}`);
        assert.equal(visible(resetButton(i)), false, `${CITIES[i]} after ${pill}`);
      }
    }
    for (const i of CITIES.keys()) assert.notDeepEqual(ranges[0][i], ranges[1][i], `${CITIES[i]}: the two redraws need different ranges`);
  });

  it('puts a chart back on a double-click after the scale changed, on either scale', () => {
    clickPill(document, 'correlationScale', 'Log');
    for (const [i, chart] of charts().entries()) {
      zoom(chart, { y: [0.5, 3] });
      assert.equal(visible(resetButton(i)), true);
      doubleClick(chart);
      assert.equal(chart.layout.yaxis.autorange, true, `${CITIES[i]} on Log`);
      assert.equal(visible(resetButton(i)), false, `${CITIES[i]} on Log`);
    }
    clickPill(document, 'correlationScale', 'Linear');
    for (const [i, chart] of charts().entries()) {
      zoom(chart, { y: [0, 20000] });
      doubleClick(chart);
      assert.deepEqual(chart.layout.yaxis.range, drawnYRange(i), `${CITIES[i]} on Linear`);
      assert.equal(visible(resetButton(i)), false, `${CITIES[i]} on Linear`);
    }
  });

  it('says how to zoom in the tab’s note', () => {
    assert.match(notes(), /Drag a box on a chart to zoom in/);
    assert.match(notes(), /Reset zoom/);
  });
});
