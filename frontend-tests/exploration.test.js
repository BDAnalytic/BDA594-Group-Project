import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

import { maps } from './helpers/leaflet-stub.js';
import { clickPill, loadPage, pressedIn } from './helpers/page.js';
import { FRONTEND } from './helpers/paths.js';

// What the tabs share beyond the filters: each tab's own settings and their reset, the Measure lock
// on Correlation, the place marked on both the Map and Correlation, the links between tabs, the
// explanations, and what a saved figure says about itself.

const drawn = {};
let document;
let failing = null;

async function waitFor(ready) {
  for (let tries = 0; tries < 500; tries += 1) {
    if (ready()) return;
    await new Promise((resolve) => { setTimeout(resolve, 0); });
  }
  throw new Error('The page did not finish loading');
}

const byId = (id) => document.getElementById(id);
const openTab = (name) => document.querySelector(`[role="tab"][data-tab="${name}"]`).click();
const openTabName = () => document.querySelector('[role="tab"][aria-selected="true"]').dataset.tab;
const badgeIn = (id) => byId(id).querySelector('.modified-badge');
const resetIn = (id) => byId(id).querySelector('button');

/** The shaded areas of a city's top-row map panel, as recorded by the Leaflet stub. */
function areasOf(code) {
  const panel = maps.find((created) => created.container.closest('[data-city]').dataset.city === code);
  return [...panel.layers].find((layer) => layer.interactive).features;
}
const mapPanel = (code) => maps.find((created) => created.container.closest('[data-city]').dataset.city === code);
const heavy = (code) => areasOf(code).filter((area) => area.style.weight > 1);

/** The Correlation chart of a city: its element, with the traces Plotly was last given. */
function scatterOf(code) {
  const name = { LA: 'Los Angeles', SD: 'San Diego', SF: 'San Francisco' }[code];
  return [...document.querySelectorAll('#correlationCharts .chart')]
    .find((element) => blockOf(element).querySelector('h3').textContent.startsWith(name));
}
const blockOf = (chart) => chart.parentElement;

before(async () => {
  let window;
  ({ window, document } = loadPage());
  window.matchMedia = () => ({ matches: false });
  // Like Plotly: keep what was drawn on the element, and let the page listen for chart events.
  globalThis.Plotly = {
    react(element, traces, layout) {
      if (failing === element.id) throw new Error(`${element.id} failed`);
      drawn[element.id] = { traces, layout };
      element.traces = traces;
      element.layout = layout;
      element.handlers ??= {};
      element.on ??= (type, handler) => { element.handlers[type] = handler; };
    },
    relayout(element, update) { element.layout = { ...element.layout, ...update }; },
    purge() {},
    Plots: { resize() {} },
  };
  globalThis.fetch = async (url) => {
    const text = readFileSync(join(FRONTEND, url), 'utf8');
    return { ok: true, text: async () => text, json: async () => JSON.parse(text) };
  };
  await import(pathToFileURL(join(FRONTEND, 'dashboard/app.js')).href);
  await waitFor(() => /^Data exported/.test(byId('status').textContent));
});

describe('each tab\'s own settings', () => {
  it('counts the Trends settings changed from their defaults and puts them back', () => {
    openTab('trends');
    assert.equal(badgeIn('trendSettings').hidden, true);
    assert.equal(resetIn('trendSettings').disabled, true);
    clickPill(document, 'trendGranularity', 'Week');
    byId('trendIndexed').click();
    assert.equal(badgeIn('trendSettings').hidden, false);
    assert.match(badgeIn('trendSettings').textContent, /2 Trends settings changed/);
    resetIn('trendSettings').click();
    assert.equal(badgeIn('trendSettings').hidden, true);
    assert.deepEqual(pressedIn(document, 'trendGranularity'), ['Day']);
    assert.equal(byId('trendIndexed').getAttribute('aria-pressed'), 'false');
  });

  it('counts the Correlation settings and puts them back', () => {
    openTab('correlation');
    clickPill(document, 'correlationScale', 'Log');
    assert.match(badgeIn('correlationSettings').textContent, /1 Correlation setting changed/);
    resetIn('correlationSettings').click();
    assert.deepEqual(pressedIn(document, 'correlationScale'), ['Linear']);
    assert.equal(badgeIn('correlationSettings').hidden, true);
  });

  it('counts the Statistics threshold, search and sort, and clears them', () => {
    openTab('statistics');
    const input = byId('statsThresholdInput');
    input.value = '600';
    input.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
    const search = byId('statsTableSearch');
    search.value = 'theft';
    search.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
    assert.match(badgeIn('statsSettings').textContent, /2 Statistics settings changed/);
    resetIn('statsSettings').click();
    assert.equal(input.value, '400');
    assert.equal(search.value, '');
    assert.equal(badgeIn('statsSettings').hidden, true);
  });

  it('leaves the filters alone when a tab\'s settings are reset', () => {
    clickPill(document, 'cityToggles', 'San Francisco');
    openTab('trends');
    clickPill(document, 'trendGranularity', 'Month');
    resetIn('trendSettings').click();
    assert.deepEqual(pressedIn(document, 'cityToggles'), ['Los Angeles', 'San Diego']);
    clickPill(document, 'cityToggles', 'San Francisco');
  });
});

describe('the Measure filter on Correlation', () => {
  it('shows the rate, cannot be changed, and says why', () => {
    openTab('compare');
    assert.deepEqual(pressedIn(document, 'measurePills'), ['Offense count']);
    openTab('correlation');
    assert.deepEqual(pressedIn(document, 'measurePills'), ['Per 100,000 residents']);
    assert.ok([...byId('measurePills').querySelectorAll('button')].every((button) => button.disabled));
    assert.equal(byId('measureLockNote').hidden, false);
    assert.match(byId('measureLockNote').textContent, /Correlation always uses offenses per 100,000 residents/);
    assert.equal(byId('measurePills').getAttribute('aria-describedby'), 'measureLockNote');
  });

  it('does not count the lock as a changed filter', () => {
    assert.equal(document.querySelector('.filter-tools .modified-badge').hidden, true);
  });

  it('gives the reader\'s own choice back on the other tabs', () => {
    openTab('map');
    assert.deepEqual(pressedIn(document, 'measurePills'), ['Offense count']);
    assert.ok([...byId('measurePills').querySelectorAll('button')].every((button) => !button.disabled));
    assert.equal(byId('measureLockNote').hidden, true);
  });
});

describe('a place marked on the Map and Correlation tabs', () => {
  let zip;
  let fillsBefore;
  let totalBefore;

  it('starts with nothing marked', () => {
    openTab('map');
    assert.equal(byId('mapSelection').hidden, true);
    assert.equal(heavy('SD').length, 0);
  });

  it('marks the clicked map area with a heavy outline and names it, changing no shade and no total', () => {
    fillsBefore = areasOf('SD').map((area) => area.style.fillColor);
    totalBefore = byId('dashboardMeta').textContent;
    const area = areasOf('SD').find((candidate) => /\d{5}/.test(candidate.tooltip));
    [zip] = area.tooltip.match(/\d{5}/);
    area.handlers.click();
    assert.equal(heavy('SD').length, 1);
    assert.match(heavy('SD')[0].tooltip, new RegExp(zip));
    assert.equal(heavy('SD')[0].front, true, 'the outline is drawn above its neighbors');
    assert.deepEqual(areasOf('SD').map((candidate) => candidate.style.fillColor), fillsBefore);
    assert.equal(byId('dashboardMeta').textContent, totalBefore);
    assert.equal(byId('mapSelection').hidden, false);
    assert.equal(byId('mapSelection').getAttribute('role'), 'status');
    assert.match(byId('mapSelection').textContent, new RegExp(`Selected: ZIP ${zip}, San Diego`));
    assert.equal(heavy('LA').length + heavy('SF').length, 0, 'a ZIP is not matched to a place in another city');
  });

  it('rings the same place on its Correlation chart, leaving the points, the line and ρ as they were', () => {
    byId('mapSelection').querySelector('.selection-link').click();
    assert.equal(openTabName(), 'correlation');
    assert.match(byId('correlationSelection').textContent, new RegExp(`Selected: ZIP ${zip}, San Diego`));
    const chart = scatterOf('SD');
    const ring = chart.traces.at(-1);
    assert.equal(ring.marker.symbol, 'circle-open');
    assert.equal(ring.x.length, 1);
    const points = chart.traces[0];
    assert.ok(points.x.includes(ring.x[0]) && points.y.includes(ring.y[0]), 'the ring sits on one of the plotted points');
    const statWith = blockOf(chart).querySelector('h3').textContent;
    const pointsWith = JSON.stringify([points.x, points.y]);
    byId('correlationSelection').querySelector('.selection-clear').click();
    assert.equal(byId('correlationSelection').hidden, true);
    assert.equal(scatterOf('SD').traces.some((trace) => trace.marker?.symbol === 'circle-open'), false);
    assert.equal(blockOf(scatterOf('SD')).querySelector('h3').textContent, statWith);
    assert.equal(JSON.stringify([scatterOf('SD').traces[0].x, scatterOf('SD').traces[0].y]), pointsWith);
    assert.equal(scatterOf('LA').traces.some((trace) => trace.marker?.symbol === 'circle-open'), false);
  });

  it('marks the place of a clicked point, and unmarks it on a second click', () => {
    const chart = scatterOf('LA');
    chart.handlers.plotly_click({ points: [{ curveNumber: 0, pointNumber: 0 }] });
    assert.match(byId('correlationSelection').textContent, /Selected: .+ LAPD area, Los Angeles/);
    assert.equal(scatterOf('LA').traces.at(-1).marker.symbol, 'circle-open');
    scatterOf('LA').handlers.plotly_click({ points: [{ curveNumber: 0, pointNumber: 0 }] });
    assert.equal(byId('correlationSelection').hidden, true);
  });

  it('ignores a click on the trend line', () => {
    scatterOf('LA').handlers.plotly_click({ points: [{ curveNumber: 1, pointNumber: 0 }] });
    assert.equal(byId('correlationSelection').hidden, true);
  });

  it('shows the marked place on the map when asked from Correlation', () => {
    scatterOf('LA').handlers.plotly_click({ points: [{ curveNumber: 0, pointNumber: 0 }] });
    byId('correlationSelection').querySelector('.selection-link').click();
    assert.equal(openTabName(), 'map');
    assert.equal(heavy('LA').length, 1);
    const card = document.querySelector('.hover-card-float:not([hidden]) .hover-card-title');
    assert.equal(card?.textContent, heavy('LA')[0].card.title, 'its values are opened');
    assert.ok(mapPanel('LA').pans >= 1, 'and it is brought into view');
  });

  it('says so when the marked place\'s city is switched off, and keeps the selection', () => {
    clickPill(document, 'cityToggles', 'Los Angeles');
    assert.match(byId('mapSelection').textContent, /Its city is switched off in the filters/);
    clickPill(document, 'cityToggles', 'Los Angeles');
    assert.doesNotMatch(byId('mapSelection').textContent, /switched off/);
    byId('mapSelection').querySelector('.selection-clear').click();
    assert.equal(heavy('LA').length, 0);
  });
});

describe('links and explanations within the tabs', () => {
  it('opens Trends from Compare\'s closing line', () => {
    openTab('compare');
    byId('comparePanel').querySelector('[data-open-tab="trends"]').click();
    assert.equal(openTabName(), 'trends');
  });

  it('explains the methods on the tabs that use them, closed until asked, with a link to the methodology', () => {
    for (const panel of ['statisticsPanel', 'correlationPanel', 'trendsPanel']) {
      const blocks = [...byId(panel).querySelectorAll('details.explain')];
      assert.ok(blocks.length >= 1, panel);
      for (const block of blocks) {
        assert.equal(block.open, false);
        assert.ok(block.querySelector('summary').textContent.trim());
      }
      assert.ok(byId(panel).querySelector('details.explain a[href="about.html#methodology"]'), `${panel} links to the methodology`);
    }
  });
});

describe('one figure failing to draw', () => {
  it('says so beside that figure and still draws the others', () => {
    openTab('compare');
    failing = 'compareHours';
    clickPill(document, 'measurePills', 'Per 100,000 residents');
    const message = byId('compareHours').previousElementSibling;
    assert.ok(message.matches('.state-message.state-error'));
    assert.equal(message.getAttribute('role'), 'alert');
    assert.match(message.textContent, /The hour of day chart could not be drawn\..*rest of this tab is not affected/);
    assert.equal(byId('compareHours').dataset.failed, 'true');
    assert.equal(byId('comparePanel').querySelectorAll('.state-message').length, 1);
    assert.match(drawn.compareCategories.layout.xaxis?.title?.text ?? JSON.stringify(drawn.compareCategories.layout), /100,000/);
  });

  it('takes the message away once the figure draws again', () => {
    failing = null;
    clickPill(document, 'measurePills', 'Offense count');
    assert.equal(byId('comparePanel').querySelectorAll('.state-message').length, 0);
    assert.equal(byId('compareHours').dataset.failed, undefined);
  });
});

describe('a library that did not load', () => {
  it('says the charting library is missing and offers a reload, not a retry', () => {
    const plotly = globalThis.Plotly;
    delete globalThis.Plotly;
    try {
      clickPill(document, 'measurePills', 'Per 100,000 residents');
      const message = byId('comparePanel').querySelector(':scope > .state-message');
      assert.match(message.textContent, /The charting library did not load\./);
      assert.equal(message.querySelector('button').textContent, 'Reload the page');
    } finally {
      globalThis.Plotly = plotly;
      clickPill(document, 'measurePills', 'Offense count');
    }
    assert.equal(byId('comparePanel').querySelector(':scope > .state-message'), null);
  });
});

describe('what a saved figure says above the picture', () => {
  let caption;
  let data;

  before(async () => {
    ({ dashboardCaption: caption } = await import(pathToFileURL(join(FRONTEND, 'dashboard/caption.js')).href));
    const { loadData } = await import(pathToFileURL(join(FRONTEND, 'shared/data.js')).href);
    data = await loadData();
    globalThis.window.getComputedStyle ??= () => ({ backgroundColor: 'rgb(1, 2, 3)' });
  });

  const captionOf = (panel, index = 0) => {
    const button = byId(panel).querySelectorAll('.figure-download')[index];
    return caption(data, { button, name: 'Figure name' }, { map: () => ['Map months.'], correlation: () => ['Correlation months.'] });
  };

  it('names the figure and the selection it was drawn from', () => {
    openTab('compare');
    const { title, lines, legend } = captionOf('comparePanel');
    assert.equal(title, 'Figure name');
    assert.match(lines[0], /Los Angeles, San Diego, San Francisco · All crime groups · /);
    assert.equal(legend, null);
  });

  it('carries the note under that figure, without the sentences about hovering, dragging or clicking', async () => {
    const { withoutInstructions } = await import(pathToFileURL(join(FRONTEND, 'dashboard/caption.js')).href);
    assert.equal(withoutInstructions('Hover a bar for its count. Hours are local. Drag to zoom.'), 'Hours are local');
    assert.equal(withoutInstructions('Click a point to mark that place.'), '');
    const { lines } = captionOf('comparePanel', 3);
    assert.ok(lines.includes(withoutInstructions(byId('compareHoursNote').textContent.trim())));
  });

  it('adds the LA warning once whenever it is showing', () => {
    assert.equal(byId('filterNote').hidden, false);
    const { lines } = captionOf('comparePanel');
    assert.equal(lines.filter((line) => /undercount/.test(line)).length, 1);
    clickPill(document, 'cityToggles', 'Los Angeles');
    assert.equal(captionOf('comparePanel').lines.some((line) => /undercount/.test(line)), false);
    clickPill(document, 'cityToggles', 'Los Angeles');
  });

  it('gives a map its months and its color key, and a Correlation chart its ρ and n', () => {
    openTab('map');
    const map = captionOf('mapPanel');
    assert.ok(map.lines.includes('Map months.'));
    assert.ok(map.legend.items.length >= 2);
    assert.ok(map.legend.items.every((item) => item.label && item.color));
    // With Per-city scale on, each map carries its own city's key, not another's.
    byId('mapScaleToggle').click();
    const labels = (index) => captionOf('mapPanel', index).legend.items.map((item) => item.label);
    const ownKey = (code) => [...document.querySelectorAll(`#mapGrid .map-city[data-city="${code}"] .map-city-legend > div`)]
      .map((row) => row.textContent.trim());
    assert.deepEqual(labels(0), ownKey('LA'));
    assert.deepEqual(labels(1), ownKey('SD'));
    assert.notDeepEqual(labels(0), labels(1));
    byId('mapScaleToggle').click();
    openTab('correlation');
    const scatter = captionOf('correlationPanel');
    assert.match(scatter.title, /ρ/);
    assert.ok(scatter.lines.includes('Correlation months.'));
  });
});

describe('working the dashboard from the keyboard', () => {
  const press = (target, key) => target.dispatchEvent(new document.defaultView.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const tabOf = (name) => document.querySelector(`[role="tab"][data-tab="${name}"]`);

  it('keeps only the open tab in the Tab order', () => {
    openTab('compare');
    assert.deepEqual([...document.querySelectorAll('[role="tab"]')].map((tab) => tab.tabIndex), [0, -1, -1, -1, -1]);
  });

  it('moves between tabs with the arrow keys, wrapping at the ends, and to the ends with Home and End', () => {
    press(tabOf('compare'), 'ArrowRight');
    assert.equal(openTabName(), 'statistics');
    assert.equal(document.activeElement, tabOf('statistics'));
    assert.equal(tabOf('statistics').tabIndex, 0);
    assert.equal(tabOf('compare').tabIndex, -1);
    press(tabOf('statistics'), 'End');
    assert.equal(openTabName(), 'trends');
    press(tabOf('trends'), 'ArrowRight');
    assert.equal(openTabName(), 'compare', 'past the last tab is the first');
    press(tabOf('compare'), 'ArrowLeft');
    assert.equal(openTabName(), 'trends');
    press(tabOf('trends'), 'Home');
    assert.equal(openTabName(), 'compare');
    const other = press(tabOf('compare'), 'a');
    assert.equal(other, true, 'other keys are left alone');
    assert.equal(openTabName(), 'compare');
  });

  it('sorts the records table from a button in each column heading, and says how it is sorted', () => {
    openTab('statistics');
    const headings = [...document.querySelectorAll('#statsDataTable th[data-col]')];
    assert.ok(headings.every((heading) => heading.querySelector('button.sort-button')));
    assert.match(headings[0].textContent, /^Date/, 'the heading reads as before');
    const count = headings.find((heading) => heading.dataset.col === 'count');
    count.querySelector('.sort-button').click();
    assert.equal(count.getAttribute('aria-sort'), 'descending');
    const values = [...document.querySelectorAll('#statsTableBody tr')].map((row) => Number(row.cells[4].textContent.replaceAll(',', '')));
    assert.deepEqual(values, [...values].sort((a, b) => b - a));
    count.querySelector('.sort-button').click();
    assert.equal(count.getAttribute('aria-sort'), 'ascending');
    assert.equal(headings.filter((heading) => heading.hasAttribute('aria-sort') && heading.getAttribute('aria-sort') !== 'none').length, 1);
    resetIn('statsSettings').click();
  });

  it('lets the keyboard reach the records table to scroll it', () => {
    const wrap = document.querySelector('#statisticsPanel .stats-table-wrap');
    assert.equal(wrap.tabIndex, 0);
    assert.equal(wrap.getAttribute('role'), 'region');
    assert.ok(wrap.getAttribute('aria-label'));
  });
});

describe('reading a map without a pointer', () => {
  const readerOf = (code) => document.querySelector(`#mapGrid .map-city[data-city="${code}"] .map-area-reader`);

  it('lists every shaded area of a panel by name under its map', () => {
    openTab('map');
    for (const code of ['LA', 'SD', 'SF']) {
      const picker = readerOf(code).querySelector('select');
      assert.equal(readerOf(code).querySelector('label').htmlFor, picker.id);
      assert.equal(picker.options.length, areasOf(code).length + 1, code);
      assert.equal(picker.value, '');
      const names = [...picker.options].slice(1).map((option) => option.textContent);
      assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));
    }
    assert.equal(readerOf('LA').querySelector('select').options.length, 22, 'the 21 LAPD areas');
    assert.match(readerOf('SD').querySelector('select').options[1].textContent, /^ZIP \d{5}/);
  });

  it('shows the picked area\'s values as text, the same ones its hover card holds, and marks it like a click', () => {
    const picker = readerOf('SD').querySelector('select');
    const option = picker.options[3];
    picker.value = option.value;
    picker.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
    const marked = heavy('SD');
    assert.equal(marked.length, 1);
    const values = readerOf('SD').querySelector('.map-area-values');
    assert.equal(values.getAttribute('role'), 'status');
    assert.equal(values.textContent, marked[0].tooltip);
    assert.match(values.textContent, /Offenses: [\d,]+/);
    assert.match(byId('mapSelection').textContent, new RegExp(`Selected: ZIP ${option.value}, San Diego`));
    assert.equal(readerOf('SD').querySelector('select').value, option.value, 'the picker keeps the area after the map is redrawn');
    assert.equal(readerOf('LA').querySelector('.map-area-values').textContent, '');
  });

  it('shows an area\'s hover card beside the pointer, in the city\'s color, and hides it when the pointer leaves', () => {
    const area = areasOf('SD')[2];
    area.handlers.mouseover({ originalEvent: { clientX: 40, clientY: 50 } });
    const float = document.querySelector('.hover-card-float');
    assert.equal(float.hidden, false);
    assert.equal(float.querySelector('.hover-card-title').textContent, area.card.title);
    assert.match(float.querySelector('.hover-card').getAttribute('style'), /--tip-color: #/);
    assert.ok(['Census', undefined].includes(area.card.sections[1]?.heading));
    area.handlers.mouseout();
    assert.equal(float.hidden, true);
  });

  it('follows a click on the map, and clears with the blank choice', () => {
    const area = areasOf('LA')[4];
    area.handlers.click();
    assert.notEqual(readerOf('LA').querySelector('select').value, '');
    assert.match(readerOf('LA').querySelector('.map-area-values').textContent, /Offenses: [\d,]+/);
    assert.equal(readerOf('SD').querySelector('select').value, '', 'one area is marked at a time');
    const picker = readerOf('LA').querySelector('select');
    picker.value = '';
    picker.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
    assert.equal(byId('mapSelection').hidden, true);
    assert.equal(heavy('LA').length, 0);
  });
});
