import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { crc32 } from 'node:zlib';

import { importFrontend, loadPage } from './helpers/page.js';

loadPage();
const { fileName, withDpi } = await importFrontend('shared/figure-export.js');

/** A PNG's signature, a 1×1 IHDR chunk and IEND: enough bytes for withDpi to work on. */
function tinyPng() {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  const ihdr = [0, 0, 0, 13, ...Buffer.from('IHDR'), 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 1, 2, 3, 4];
  const iend = [0, 0, 0, 0, ...Buffer.from('IEND'), 0xae, 0x42, 0x60, 0x82];
  return new Uint8Array([...signature, ...ihdr, ...iend]);
}

/** The data-figure markers of a page, with the ids each one saves. */
function markers(page) {
  const { document } = loadPage(page);
  return { document, figures: [...document.querySelectorAll('[data-figure]')].map((marker) => marker.dataset.figure.split(' ')) };
}

describe('withDpi', () => {
  const png = tinyPng();
  const tagged = withDpi(png);
  const chunk = Buffer.from(tagged.subarray(33, 54));

  it('adds a 300 dpi pHYs chunk right after the header, in pixels per meter', () => {
    assert.equal(chunk.readUInt32BE(0), 9);
    assert.equal(chunk.toString('latin1', 4, 8), 'pHYs');
    assert.equal(chunk.readUInt32BE(8), 11811);
    assert.equal(chunk.readUInt32BE(12), 11811);
    assert.equal(chunk[16], 1);
  });

  it('gives the chunk the CRC a PNG reader checks', () => {
    assert.equal(chunk.readUInt32BE(17), crc32(chunk.subarray(4, 17)));
  });

  it('keeps every other byte in order', () => {
    assert.deepEqual([...tagged.subarray(0, 33)], [...png.subarray(0, 33)]);
    assert.deepEqual([...tagged.subarray(54)], [...png.subarray(33)]);
  });
});

describe('fileName', () => {
  it('names the file by section, figure and date', () => {
    assert.equal(fileName('Map', 'Los Angeles · LAPD areas', new Date(2026, 11, 3)), 'map-los-angeles-lapd-areas-2026-12-03.png');
    assert.equal(fileName('recommendations', 'The road to NIBRS, 2016 to today', new Date(2026, 0, 9)), 'recommendations-the-road-to-nibrs-2016-to-today-2026-01-09.png');
  });
});

describe('the figure markers', () => {
  it('give every chart on the dashboard, and the records table, a download button', () => {
    const { document, figures } = markers('dashboard.html');
    const marked = figures.flat();
    const charts = [...document.querySelectorAll('.chart[id]')].map((chart) => chart.id);
    assert.deepEqual(marked.filter((id) => id !== 'statsDataTable').sort(), charts.sort());
    assert.ok(marked.includes('statsDataTable'));
  });

  it('give the Recommendations timeline with its legend, the scorecard and the events table a download button', () => {
    const { figures } = markers('recommendations.html');
    assert.deepEqual(figures, [['scorecardTable'], ['eventTimeline', 'timelineLegend'], ['eventsTable']]);
  });

  it('name only elements that exist', () => {
    for (const page of ['dashboard.html', 'recommendations.html']) {
      const { document, figures } = markers(page);
      for (const id of figures.flat()) assert.ok(document.getElementById(id), `${page} has no #${id}`);
    }
  });
});
