import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { importFrontend, loadPage } from './helpers/page.js';

const { window, document } = loadPage('index.html');
const { countyAt, emblemOffset, layoutBox, pointerOffset, setUpBannerMotion } = await importFrontend('shared/banner-motion.js');

const BOX = { left: 100, top: 50, width: 800, height: 200 };

/**
 * A banner 800 × 200 px at (100, 50), with a stand-in map over the whole banner whose counties each
 * cover a few x values, and two 100 px emblems laid out at (650, 100) and (750, 100).
 */
function freshBanner({ reduce = false, hover = true } = {}) {
  window.matchMedia = (query) => ({ matches: query.includes('reduced-motion') ? reduce : hover });
  // Animation frames run when the test says, so it can check what one frame does.
  const frames = [];
  globalThis.requestAnimationFrame = (callback) => frames.push(callback);
  globalThis.cancelAnimationFrame = () => frames.splice(0);
  const banner = document.createElement('header');
  banner.getBoundingClientRect = () => BOX;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.id = 'countyOutlines';
  const ranges = new Map();
  for (const [from, to] of [[100, 300], [300, 500]]) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    ranges.set(path, [from, to]);
    svg.append(path);
  }
  // The browser's hit test, top first: the banner's text over the counties, then the banner.
  const text = document.createElement('p');
  document.elementsFromPoint = (x) => [text, ...[...ranges].filter(([, [from, to]]) => x >= from && x < to)
    .map(([path]) => path), banner, document.body];
  const emblems = document.createElement('div');
  emblems.className = 'banner-emblems';
  for (const left of [550, 650]) {
    const img = document.createElement('img');
    Object.defineProperties(img, {
      offsetLeft: { value: left }, offsetTop: { value: 50 }, offsetWidth: { value: 100 },
      offsetHeight: { value: 100 }, offsetParent: { value: banner },
    });
    emblems.append(img);
  }
  banner.append(svg, emblems);
  document.body.append(banner);
  setUpBannerMotion(banner);
  const move = (x, y, pointerType = 'mouse') => {
    const event = new window.Event('pointermove');
    Object.assign(event, { clientX: x, clientY: y, pointerType });
    banner.dispatchEvent(event);
  };
  const runFrame = () => frames.splice(0).forEach((callback) => callback());
  const layers = [svg, ...emblems.children];
  const shiftOf = (layer) => [layer.style.getPropertyValue('--parallax-x'), layer.style.getPropertyValue('--parallax-y')];
  const shift = () => shiftOf(svg);
  const shifts = () => layers.map(shiftOf);
  const hovered = () => [...svg.querySelectorAll('path')].map((path) => path.classList.contains('is-hovered'));
  return { banner, frames, move, runFrame, shift, shifts, hovered };
}

describe('the banner\'s parallax and county highlight', () => {
  it('measures the pointer from the banner\'s middle, -1 to 1, and no further', () => {
    assert.deepEqual(pointerOffset(BOX, 500, 150), { x: 0, y: 0 });
    assert.deepEqual(pointerOffset(BOX, 100, 50), { x: -1, y: -1 });
    assert.deepEqual(pointerOffset(BOX, 700, 200), { x: 0.5, y: 0.5 });
    assert.deepEqual(pointerOffset(BOX, 2000, -400), { x: 1, y: -1 });
  });

  it('measures from a given point as a share of half the box, for a layer off the middle', () => {
    assert.deepEqual(pointerOffset(BOX, 500, 150, { x: 700, y: 150 }), { x: -0.5, y: 0 });
    assert.deepEqual(pointerOffset(BOX, 100, 150, { x: 700, y: 150 }), { x: -1, y: 0 });
  });

  it('moves an emblem most sensitively at its centre, and only while the pointer is on it or near it', () => {
    const box = { left: 0, top: 0, width: 100, height: 100 };
    assert.deepEqual(emblemOffset(box, 62.5, 50), { x: 0.4375, y: 0 }, 'a quarter of the way out: already 0.44');
    assert.deepEqual(emblemOffset(box, 75, 50), { x: 0.75, y: 0 }, 'halfway: 0.75, the curve levelling off');
    assert.deepEqual(emblemOffset(box, 100, 50), { x: 1, y: 0 }, 'at its edge: full');
    assert.deepEqual(emblemOffset(box, 124, 50), { x: 0.5, y: 0 }, 'half the reach past its edge: half strength');
    assert.deepEqual(emblemOffset(box, 148, 50), { x: 0, y: 0 }, 'at the reach: still');
    assert.deepEqual(emblemOffset(box, 600, 400), { x: 0, y: 0 }, 'far away: still');
  });

  it('finds a layer\'s box as laid out, inside the banner', () => {
    const { banner } = freshBanner();
    const img = banner.querySelector('img');
    assert.deepEqual(layoutBox(img, banner, BOX), { left: 650, top: 100, width: 100, height: 100 });
  });

  it('keeps checking the county under a still pointer while the layers settle, then stops', (t) => {
    let now = 1000;
    t.mock.method(performance, 'now', () => now);
    const { frames, move, runFrame } = freshBanner();
    move(200, 100);
    runFrame();
    assert.equal(frames.length, 1, 'still moving: another check next frame');
    now += 449;
    runFrame();
    assert.equal(frames.length, 1);
    now += 1;
    runFrame();
    assert.equal(frames.length, 0, 'one transition time after the last move: settled');
  });

  it('finds the county under a point, or none', () => {
    const { banner } = freshBanner();
    const svg = banner.querySelector('svg');
    assert.equal(countyAt(svg, 350, 100), svg.children[1], 'under the banner\'s text too');
    assert.equal(countyAt(svg, 50, 100), null);
    const elsewhere = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    assert.equal(countyAt(elsewhere, 350, 100), null, 'only this map\'s counties');
  });

  it('moves the map across the whole banner and each emblem by the pointer near it, in one frame', () => {
    const { move, runFrame, shifts } = freshBanner();
    move(740, 175);
    runFrame();
    assert.deepEqual(shifts(), [['0.600', '0.250'], ['0.960', '0.750'], ['-0.792', '0.594']]);
    move(200, 100);
    runFrame();
    assert.deepEqual(shifts(), [['-0.750', '-0.500'], ['0.000', '0.000'], ['0.000', '0.000']], 'emblems far away rest');
  });

  it('shifts the layers and marks the county under the pointer in the same frame, once a frame', () => {
    const { frames, move, runFrame, shift, hovered } = freshBanner();
    move(700, 200);
    move(200, 100);
    assert.equal(frames.length, 1, 'many moves wait for one frame');
    assert.deepEqual(shift(), ['', '']);
    runFrame();
    assert.deepEqual(shift(), ['-0.750', '-0.500']);
    assert.deepEqual(hovered(), [true, false]);
    move(400, 150);
    runFrame();
    assert.deepEqual(hovered(), [false, true], 'one county at a time');
  });

  it('puts everything back when the pointer leaves', () => {
    const { banner, move, runFrame, shifts, hovered } = freshBanner();
    move(200, 100);
    runFrame();
    banner.dispatchEvent(new window.Event('pointerleave'));
    assert.deepEqual(shifts(), [['0.000', '0.000'], ['0.000', '0.000'], ['0.000', '0.000']]);
    assert.deepEqual(hovered(), [false, false]);
    const returning = [...banner.querySelectorAll('svg, img, path')].map((element) => element.classList.contains('is-returning'));
    assert.deepEqual(returning, [true, true, false, true, true], 'every layer and the county left lit ease in');
  });

  it('eases in only what goes back to rest, and eases out again what follows the pointer', () => {
    const { banner, move, runFrame } = freshBanner();
    const returning = () => [...banner.querySelectorAll('svg, img')].map((element) => element.classList.contains('is-returning'));
    move(720, 150);
    runFrame();
    assert.deepEqual(returning(), [false, false, false], 'the pointer on the first emblem and near the second');
    move(200, 100);
    runFrame();
    assert.deepEqual(returning(), [false, true, true], 'out of the emblems\' reach: they go back, the map follows');
    banner.dispatchEvent(new window.Event('pointerleave'));
    move(200, 100);
    runFrame();
    assert.deepEqual(returning(), [false, true, true], 'back on the banner, far from the emblems');
    assert.equal(banner.querySelector('path.is-returning'), null, 'the county lit again eases out');
  });

  it('keeps the layers still with reduced motion, but still marks the county', () => {
    const { move, runFrame, shifts, hovered } = freshBanner({ reduce: true });
    move(200, 100);
    runFrame();
    assert.deepEqual(shifts(), [['', ''], ['', ''], ['', '']]);
    assert.deepEqual(hovered(), [true, false]);
  });

  it('ignores touch, and screens without a hovering pointer', () => {
    const touch = freshBanner();
    touch.move(200, 100, 'touch');
    assert.equal(touch.frames.length, 0);
    const noHover = freshBanner({ hover: false });
    noHover.move(200, 100);
    assert.equal(noHover.frames.length, 0);
  });
});
