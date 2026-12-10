import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, describe, it } from 'node:test';

import { importFrontend, loadPage } from './helpers/page.js';
import { FRONTEND } from './helpers/paths.js';

const { document } = loadPage('recommendations.html');
globalThis.fetch = async (url) => {
  const text = readFileSync(join(FRONTEND, url), 'utf8');
  return { ok: true, json: async () => JSON.parse(text) };
};
const page = await importFrontend('recommendations/recommendations.js');
const { content } = await importFrontend('shared/content.js');
const text = content.recommendations;
const bundle = JSON.parse(readFileSync(join(FRONTEND, 'data', 'source_samples.json'), 'utf8'));

describe('the Recommendations page', () => {
  before(() => page.ready);

  it('opens with the team\'s view, signed by the team, and links to the documented limitations', () => {
    const view = document.getElementById('view');
    const paragraphs = [...view.querySelectorAll('.opinion p')].map((paragraph) => paragraph.textContent);
    assert.deepEqual(paragraphs, text.view.paragraphs.map((paragraph) => paragraph.replaceAll('**', '')), 'the paragraphs of content.js, bold marks removed');
    assert.match(view.querySelector('.team-signature').textContent, /^Bad Data Analytics/);
    assert.equal(view.querySelector('a[href="about.html#limitations"]').textContent, 'About › Limitations and ethics');
    assert.doesNotMatch(document.querySelector('main').textContent, / -AI/);
  });

  it('puts a download button on the scorecard, the timeline and the events table', () => {
    const labels = [...document.querySelectorAll('.figure-download')].map((button) => button.getAttribute('aria-label'));
    assert.deepEqual(labels, [
      `Download ${text.scorecard.title} as PNG`,
      `Download ${text.timeline.title} as PNG`,
      'Download NIBRS events table as PNG',
    ]);
  });

  it('rates each city on every question, with the percentages from the raw exports', () => {
    const rows = [...document.querySelectorAll('#scorecardRows tr')];
    assert.equal(rows.length, 7);
    for (const row of rows) assert.equal(row.querySelectorAll('td.rating').length, 3, row.textContent);
    const cellsOf = (label) => [...rows.find((row) => row.querySelector('th').textContent === label).querySelectorAll('td')];
    const [la, sd, sf] = cellsOf('Coordinates');
    assert.ok(la.classList.contains('rating-yes'), 'both LAPD files publish coordinates');
    assert.match(la.textContent, new RegExp(`${bundle.quality.LA.with_coordinates}%`));
    assert.match(sd.textContent, new RegExp(`${bundle.quality.SD.with_coordinates}%`));
    assert.match(sf.textContent, new RegExp(`${bundle.quality.SF.with_coordinates}%`));
    assert.ok(cellsOf('Offenses coded to NIBRS')[2].classList.contains('rating-no'), 'San Francisco does not publish NIBRS codes');
  });

  it('shows each city\'s real rows as published, numbering the highlighted cells to match their notes', () => {
    const cards = [...document.querySelectorAll('#sourceRows .source-card')];
    assert.deepEqual(cards.map((card) => card.querySelector('h3').textContent.split(' · ')[0]), ['Los Angeles', 'San Diego', 'San Francisco']);
    for (const [card, code] of cards.map((card, index) => [card, ['LA', 'SD', 'SF'][index]])) {
      const sample = bundle.samples[code];
      assert.deepEqual([...card.querySelectorAll('th')].map((th) => th.textContent), sample.columns);
      const shown = [...card.querySelectorAll('tbody tr')].map((row) => [...row.cells].map((cell) => cell.lastChild?.textContent ?? ''));
      assert.deepEqual(shown, sample.rows, `${code}: every value exactly as in the raw export`);
      const markers = new Set([...card.querySelectorAll('.cell-marker')].map((marker) => Number(marker.textContent)));
      const noteCount = card.querySelectorAll('.source-notes li').length;
      assert.deepEqual([...markers].sort((a, b) => a - b), Array.from({ length: noteCount }, (_, i) => i + 1), `${code}: one number per note`);
    }
    const laCells = cards[0].querySelectorAll('td.cell-problem');
    assert.ok([...laCells].some((cell) => /459 - PC - F - Burglary/.test(cell.textContent)), 'the packed offense cell is highlighted');
  });

  it('draws one line from 2016 with a stripe per city, dashed until it used NIBRS, the FBI deadline and the comparison window', () => {
    const track = document.querySelector('#eventTimeline .event-track');
    assert.equal(track.querySelectorAll('.event-axis').length, 1);
    assert.deepEqual([...track.querySelectorAll('.event-year')].map((year) => year.textContent), ['2016', '2017', '2018', '2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026']);
    assert.deepEqual([...track.querySelectorAll('.stripe-label')].map((label) => label.textContent), ['LA', 'SD', 'SF']);
    const stripes = [...track.querySelectorAll('.event-stripe')];
    const solidStart = (row) => stripes.find((stripe) => stripe.classList.contains('stripe-nibrs') && stripe.style.top === row)?.style.left;
    const [la, sd, sf] = [...track.querySelectorAll('.stripe-label')].map((label) => `${parseFloat(label.style.top) + 3}px`);
    assert.equal(solidStart(sf), undefined, 'San Francisco has no NIBRS stretch');
    assert.ok(parseFloat(solidStart(sd)) < parseFloat(solidStart(la)), 'San Diego switched before Los Angeles');
    const deadline = parseFloat(track.querySelector('.event-deadline').style.left);
    assert.ok(Math.abs(deadline - 500 / 11) < 0.1, `2021 sits 5 of the 11 years along 2016 to 2027 (${deadline})`);
    assert.ok(Math.abs(parseFloat(track.querySelector('.event-window').style.left) - 400 / 11) < 0.1, 'the comparison window starts in 2020');
  });

  it('gives every event a badge with its short label and date, alternating sides without overlapping', () => {
    const markers = [...document.querySelectorAll('#eventTimeline .event')];
    assert.equal(markers.length, text.timeline.events.length);
    markers.forEach((marker, index) => {
      const event = text.timeline.events[index];
      assert.equal(marker.querySelector('.event-label').textContent, event.label);
      assert.equal(marker.querySelector('.event-date').textContent, event.date);
      assert.ok(marker.classList.contains(`who-${event.city}`));
      // The story opens in a hover card headed by the date and who it concerns.
      const pop = marker.querySelector('.event-pop.hover-card');
      assert.equal(pop.querySelector('.hover-card-title').textContent, event.date);
      assert.equal(pop.querySelector('.hover-card-subtitle').textContent, text.timeline.who?.[event.city] ?? event.city);
    });
    assert.equal(markers[0].dataset.side, 'above');
    assert.equal(markers[1].dataset.side, 'below', 'the next badge starts on the other side');
    assert.ok(!markers.some((marker) => marker.classList.contains('event-early')), 'the line starts early enough for every event');
    assert.equal(document.querySelector('.event-earlier'), null, 'so no "earlier" marker');
    const rows = new Map();
    for (const marker of markers) {
      const badge = marker.querySelector('.event-badge');
      const key = `${marker.dataset.side} ${badge.style.top}`;
      const left = parseFloat(badge.style.left);
      for (const other of rows.get(key) ?? []) assert.ok(Math.abs(left - other) >= 150, `${marker.textContent} overlaps a badge in its row`);
      rows.set(key, [...(rows.get(key) ?? []), left]);
    }
  });

  it('opens each pop-up beside its badge, toward the line, sliding only as far as it must to stay inside the chart', () => {
    const chartHeight = parseFloat(document.querySelector('#eventTimeline .event-track').style.height);
    const [above, below] = document.querySelectorAll('#eventTimeline .event');
    const aboveTop = parseFloat(above.querySelector('.event-badge').style.top);
    const belowTop = parseFloat(below.querySelector('.event-badge').style.top);
    // A short pop-up keeps its place: under a badge above the line, over a badge below it.
    assert.equal(page.popTop('above', aboveTop, 100), aboveTop + 46 + 6);
    assert.equal(page.popTop('below', belowTop, 100), belowTop - 6 - 100);
    // A tall one slides until its bottom, or its top, meets the chart's edge.
    for (const side of ['above', 'below']) {
      for (const badgeTop of [aboveTop, belowTop]) {
        for (const height of [150, 250, 290]) {
          const top = page.popTop(side, badgeTop, height);
          assert.ok(top >= 0 && top + height <= chartHeight, `${side}, badge at ${badgeTop}, ${height} px tall: ${top}`);
        }
      }
    }
    // Every pop-up is placed by its top, so none is anchored past the bottom edge.
    for (const pop of document.querySelectorAll('#eventTimeline .event-pop')) {
      assert.ok(parseFloat(pop.style.top) >= 0, pop.id);
      assert.equal(pop.style.bottom, '', pop.id);
    }
  });

  it('opens one pop-up at a time on a click, with the full sentence and its sources, and closes it on Escape', () => {
    const [first, second] = document.querySelectorAll('#eventTimeline .event');
    const badge = first.querySelector('.event-badge');
    assert.equal(badge.getAttribute('aria-expanded'), 'false');
    badge.click();
    assert.ok(first.classList.contains('open'));
    assert.equal(badge.getAttribute('aria-expanded'), 'true');
    const pop = document.getElementById(badge.getAttribute('aria-controls'));
    assert.match(pop.textContent, new RegExp(text.timeline.events[0].text.slice(0, 30)));
    assert.equal(pop.querySelector('a').getAttribute('href'), '#src-1');
    second.querySelector('.event-badge').click();
    assert.ok(!first.classList.contains('open') && second.classList.contains('open'), 'opening one closes the other');
    document.dispatchEvent(new document.defaultView.KeyboardEvent('keydown', { key: 'Escape' }));
    assert.equal(document.querySelectorAll('.event.open').length, 0);
  });

  it('lists every event in a table, with who it concerns and numbered sources that exist on the page', () => {
    assert.deepEqual([...document.querySelectorAll('#eventsHead th')].map((cell) => cell.textContent), ['Date', 'Who', 'Event', 'Sources']);
    const rows = [...document.querySelectorAll('#eventsRows tr')];
    assert.equal(rows.length, text.timeline.events.length);
    assert.equal(rows[0].cells[0].textContent, 'February 2016');
    assert.equal(rows[0].cells[1].textContent, 'FBI');
    for (const link of document.querySelectorAll('#eventsRows a, #eventTimeline .event-pop a')) {
      const source = document.getElementById(link.getAttribute('href').slice(1));
      assert.ok(source, link.textContent);
      assert.equal(link.textContent, `[${source.id.split('-')[1]}]`);
      assert.match(source.querySelector('a').href, /^https:\/\//);
    }
  });

  it('lists every section in a table of contents and a section picker, named by the section headings', () => {
    const sections = [...document.querySelectorAll('.page-section')];
    assert.deepEqual(sections.map((section) => section.id), ['view', 'scorecard', 'sources-raw', 'timeline', 'recommendations', 'sources']);
    const links = [...document.querySelectorAll('#pageToc a')];
    assert.deepEqual(links.map((link) => link.getAttribute('href')), sections.map((section) => `#${section.id}`));
    assert.deepEqual(links.map((link) => link.textContent), sections.map((section) => section.querySelector('h2').textContent));
    const options = [...document.querySelectorAll('#sectionPicker option')];
    assert.deepEqual(options.map((option) => [option.value, option.textContent]), sections.map((section) => [section.id, section.querySelector('h2').textContent]));
    assert.ok(document.getElementById('pageLayout').classList.contains('has-picker'));
    assert.equal(document.getElementById('pageToc').getAttribute('aria-label'), 'On this page');
    assert.equal(document.querySelector('#pageToc a[aria-current="location"]').getAttribute('href'), '#view', 'the first section is current on arrival');
  });

  it('loads the shared section navigation styles before its own', () => {
    const sheets = [...document.querySelectorAll('link[rel="stylesheet"]')].map((link) => link.getAttribute('href')).filter((href) => !href.startsWith('https://'));
    assert.deepEqual(sheets.slice(-2), ['shared/section-nav.css', 'recommendations/recommendations.css']);
  });

  it('keeps every recommendation as written and points two of them at the dashboard view that shows the problem', () => {
    const items = [...document.querySelectorAll('#recommendationList li')];
    assert.equal(items.length, text.recommendations.items.length);
    items.forEach((item, index) => {
      const written = text.recommendations.items[index];
      assert.equal(item.querySelector('.recommendation-title').textContent, written.title);
      assert.ok(item.textContent.includes(written.text), 'the text is unchanged');
      assert.equal(Boolean(item.querySelector('.recommendation-evidence')), Boolean(written.evidence));
    });
    const evidence = [...document.querySelectorAll('.recommendation-evidence a')].map((link) => link.getAttribute('href'));
    assert.deepEqual(evidence, ['dashboard.html#compare', 'dashboard.html?crimes=Society&measure=rate#compare']);
  });

  it('keeps the events table a table for screen readers when a narrow screen stacks its rows', () => {
    const table = document.getElementById('eventsTable');
    assert.equal(table.getAttribute('role'), 'table');
    assert.ok([...table.querySelectorAll('tbody tr')].every((row) => row.getAttribute('role') === 'row'));
    assert.ok([...table.querySelectorAll('tbody td')].every((cell) => cell.getAttribute('role') === 'cell'));
    assert.ok([...table.querySelectorAll('thead th')].every((cell) => cell.getAttribute('role') === 'columnheader'));
    const css = readFileSync(join(FRONTEND, 'recommendations/recommendations.css'), 'utf8');
    assert.match(css, /@media \(max-width: 640px\) \{\s+\.events-table,/);
  });

  it('names each city beside its answer in the scorecard, for the stacked layout on phones, and keeps the table roles', () => {
    const table = document.getElementById('scorecardTable');
    assert.equal(table.getAttribute('role'), 'table');
    for (const row of table.querySelectorAll('tbody tr')) {
      assert.equal(row.getAttribute('role'), 'row');
      assert.equal(row.querySelector('th').getAttribute('role'), 'rowheader');
      assert.deepEqual([...row.querySelectorAll('td')].map((cell) => [cell.dataset.city, cell.getAttribute('role')]), [['Los Angeles', 'cell'], ['San Diego', 'cell'], ['San Francisco', 'cell']]);
    }
    const css = readFileSync(join(FRONTEND, 'recommendations/recommendations.css'), 'utf8');
    assert.match(css, /\.scorecard td::before \{\s+content: attr\(data-city\) ": ";/);
  });

  it('lets the keyboard reach every box that scrolls sideways, each with a name', () => {
    const boxes = [...document.querySelectorAll('.stats-table-wrap, .timeline-scroll')];
    assert.equal(boxes.length, 6, 'the scorecard, three raw-row tables, the timeline and the events table');
    for (const box of boxes) {
      assert.equal(box.tabIndex, 0);
      assert.equal(box.getAttribute('role'), 'region');
      assert.ok(box.getAttribute('aria-label').trim());
    }
    assert.equal(new Set(boxes.map((box) => box.getAttribute('aria-label'))).size, boxes.length, 'no two share a name');
  });
});
