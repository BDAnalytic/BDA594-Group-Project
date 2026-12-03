import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';

import { importFrontend, loadPage } from './helpers/page.js';
import { FRONTEND } from './helpers/paths.js';

const { document } = loadPage('index.html');
const { drawOutline, projectOutline } = await importFrontend('shared/outlines.js');

// A box centered on the equator, two degrees wide and one tall, so the cosine stretch is 1.
const WIDE_BOX = [[[[0, -0.5], [2, -0.5], [2, 0.5], [0, 0.5], [0, -0.5]]]];

it('fits an unturned outline to its box, north up', () => {
  const { width, height, paths } = projectOutline(WIDE_BOX);
  assert.deepEqual([width, height], ['2000.0', '1000.0']);
  assert.equal(paths[0], 'M0.0,1000.0L2000.0,1000.0L2000.0,0.0L0.0,0.0L0.0,1000.0Z');
});

it('turns an outline counterclockwise as seen, then fits it to its new box', () => {
  const turned = projectOutline(WIDE_BOX, 90);
  assert.deepEqual([turned.width, turned.height], ['1000.0', '2000.0']);
  // After a quarter turn counterclockwise, the box's east edge is on top and its north edge on the left.
  const points = turned.paths[0].slice(1, -1).split('L').map((point) => point.split(',').map(Number));
  const east = points.filter((_, index) => [1, 2].includes(index));
  assert.ok(east.every(([, y]) => y === 0), 'the east corners are at the top');
  const north = points.filter((_, index) => [2, 3].includes(index));
  assert.ok(north.every(([x]) => x === 0), 'the north corners are on the left');
});

const collection = (...rings) => ({
  type: 'FeatureCollection',
  features: rings.map((ring) => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] } })),
});

/** Draws into a fresh SVG and returns what it holds. */
function drawn(featureCollection) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const result = drawOutline(svg, featureCollection);
  return { result, paths: svg.childElementCount, viewBox: svg.getAttribute('viewBox') };
}

it('draws nothing, and sets no view box, for outlines with no area to show', () => {
  const nothing = { result: false, paths: 0, viewBox: null };
  assert.deepEqual(drawn({ type: 'FeatureCollection', features: [] }), nothing, 'no features');
  assert.deepEqual(drawn({ features: [null, { geometry: null }, { geometry: { type: 'Polygon', coordinates: [[['x', 1]]] } }] }),
    nothing, 'entries without usable geometry are skipped, not thrown on');
  assert.deepEqual(drawn(collection([[0, 0], [0, 0], [0, 0], [0, 0]])), nothing, 'a ring that repeats one point');
  // Closed rings on one diagonal line span both directions but enclose no area. The second sits at
  // real longitudes, where the shoelace sum leaves a floating-point remainder of about 2e-13.
  assert.deepEqual(drawn(collection([[-118.3, 34.0], [-118.2, 34.1], [-118.1, 34.2], [-118.3, 34.0]])), nothing, 'collinear ring');
  assert.deepEqual(drawn(collection([[-118, 34.1], [-117.9375, 34.2875], [-117.75, 34.85], [-118, 34.1]])), nothing, 'collinear at real longitudes');
  // Positive bounds that round to nothing at the drawing's precision: about two metres near LA.
  const tiny = [[-118.24, 34.05], [-118.23998, 34.05], [-118.23998, 34.05002], [-118.24, 34.05002], [-118.24, 34.05]];
  assert.deepEqual(drawn(collection(tiny)), nothing, 'a ring too small for the precision');
});

it('draws the checked-in county outlines with every vertex inside the view box, at its precision', () => {
  const counties = JSON.parse(readFileSync(join(FRONTEND, 'data', 'county_outlines.geojson'), 'utf8'));
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  assert.equal(drawOutline(svg, counties, { rotation: 55 }), true);
  const [, , width, height] = svg.getAttribute('viewBox').split(' ').map(Number);
  for (const path of svg.querySelectorAll('path')) {
    assert.equal(path.hasAttribute('fill'), false, 'strokes only, styled by the page');
    const vertices = [...path.getAttribute('d').matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(([, x, y]) => [x, y]);
    for (const coordinate of vertices.flat()) assert.match(coordinate, /^\d+\.\d$/, 'one decimal, as the view box');
    assert.ok(vertices.every(([x, y]) => Number(x) <= width && Number(y) <= height), 'every vertex lies inside the view box');
  }
});
