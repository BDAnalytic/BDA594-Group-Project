import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { importFrontend, loadPage } from './helpers/page.js';

const { window, document } = loadPage('index.html');
const { countyAt, emblemOffset, layoutBox, mapArea, pointerOffset, setUpBannerMotion } = await importFrontend('shared/banner-motion.js');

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
    const img = document.createElement('span');
    img.className = 'banner-emblem';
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
    const img = banner.querySelector('.banner-emblem');
    assert.deepEqual(layoutBox(img, banner, BOX), { left: 650, top: 100, width: 100, height: 100 });
  });

  /** Lays the map out 400 × 300 px at the banner's bottom left, as base.css does (half wide, 1.5 tall). */
  function layOutMap(t, banner) {
    Object.defineProperty(banner, 'clientHeight', { value: 200, configurable: true });
    const svg = banner.querySelector('svg');
    const computed = window.getComputedStyle;
    t.mock.method(window, 'getComputedStyle', (element) => (element === svg
      ? { left: '0px', bottom: '0px', width: '400px', height: '300px' } : computed(element)));
  }

  it('finds the part of the map the reader sees, cut to the banner, or the whole banner without a layout', (t) => {
    const { banner } = freshBanner();
    const svg = banner.querySelector('svg');
    assert.deepEqual(mapArea(svg, banner, BOX), BOX, 'no layout to read');
    layOutMap(t, banner);
    assert.deepEqual(mapArea(svg, banner, BOX), { left: 100, top: 50, width: 400, height: 200 });
  });

  it('tilts the map in full over it, less past its edge, and by the pointer across the part seen', (t) => {
    const { banner, move, runFrame, shift } = freshBanner();
    layOutMap(t, banner);
    move(300, 100);
    runFrame();
    assert.deepEqual(shift(), ['0.000', '-0.500'], 'over the map: from its middle');
    move(580, 150);
    runFrame();
    assert.deepEqual(shift(), ['0.500', '0.000'], 'half the reach past its right edge: half strength');
    move(660, 150);
    runFrame();
    assert.deepEqual(shift(), ['0.000', '0.000'], 'a full reach past it, on an emblem: still');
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

  it('moves the map across the whole banner, giving way near an emblem, and each emblem by the pointer near it', () => {
    const { move, runFrame, shifts } = freshBanner();
    move(620, 150);
    runFrame();
    assert.deepEqual(shifts(), [['0.188', '0.000'], ['-0.375', '0.000'], ['0.000', '0.000']],
      '30 px from the first emblem: the map at 5/8 of its offset, the emblem at 3/8 strength');
    move(740, 175);
    runFrame();
    assert.deepEqual(shifts(), [['0.000', '0.000'], ['0.960', '0.750'], ['-0.792', '0.594']], 'on an emblem the map rests');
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
    const returning = [...banner.querySelectorAll('svg, .banner-emblem, path')].map((element) => element.classList.contains('is-returning'));
    assert.deepEqual(returning, [true, true, false, true, true], 'every layer and the county left lit ease in');
  });

  it('eases in only what goes back to rest, and eases out again what follows the pointer', () => {
    const { banner, move, runFrame } = freshBanner();
    const returning = () => [...banner.querySelectorAll('svg, .banner-emblem')].map((element) => element.classList.contains('is-returning'));
    move(720, 150);
    runFrame();
    assert.deepEqual(returning(), [true, false, false], 'on the first emblem and near the second: the map gives way');
    move(200, 100);
    runFrame();
    assert.deepEqual(returning(), [false, true, true], 'out of the emblems\' reach: they go back, the map follows');
    banner.dispatchEvent(new window.Event('pointerleave'));
    move(200, 100);
    runFrame();
    assert.deepEqual(returning(), [false, true, true], 'back on the banner, far from the emblems');
    assert.equal(banner.querySelector('path.is-returning'), null, 'the county lit again eases out');
  });

  it('shines each emblem by how near the pointer is, and takes the shine off on leaving', () => {
    const { banner, move, runFrame } = freshBanner();
    const shine = () => [...banner.querySelectorAll('.banner-emblem')].map((emblem) => emblem.style.getPropertyValue('--shine'));
    move(720, 150);
    runFrame();
    assert.deepEqual(shine(), ['1.000', '0.375'], 'on the first, 30 px from the second');
    move(620, 150);
    runFrame();
    assert.deepEqual(shine(), ['0.375', '0.000'], '30 px from the first, far from the second');
    banner.dispatchEvent(new window.Event('pointerleave'));
    assert.deepEqual(shine(), ['0.000', '0.000']);
  });

  it('lights a page button where the pointer is on it', () => {
    const { banner, runFrame } = freshBanner();
    const button = document.createElement('a');
    button.className = 'banner-cta';
    button.getBoundingClientRect = () => ({ left: 120, top: 200, width: 100, height: 40 });
    banner.append(button);
    const event = new window.Event('pointermove', { bubbles: true });
    Object.assign(event, { clientX: 150, clientY: 215, pointerType: 'mouse' });
    button.dispatchEvent(event);
    runFrame();
    assert.equal(button.style.getPropertyValue('--glint-x'), '30px');
    assert.equal(button.style.getPropertyValue('--glint-y'), '15px');
  });

  it('turns the county highlight out while the pointer is on an emblem', () => {
    const { banner, move, runFrame, hovered } = freshBanner();
    const county = banner.querySelector('path');
    document.elementsFromPoint = () => [county, banner];
    move(620, 150);
    runFrame();
    assert.deepEqual(hovered(), [true, false], 'near an emblem the county still shows');
    move(700, 150);
    runFrame();
    assert.deepEqual(hovered(), [false, false], 'on it, the county goes out');
    assert.ok(county.classList.contains('is-returning'), 'easing in');
  });

  it('moves the ice hole\'s walls by the pointer as the reader\'s eye, and puts them back on leaving', () => {
    const { banner, move, runFrame } = freshBanner();
    const eye = () => [banner.style.getPropertyValue('--eye-x'), banner.style.getPropertyValue('--eye-y')];
    move(740, 175);
    runFrame();
    assert.deepEqual(eye(), ['0.600', '0.250'], 'from the banner\'s middle, even on an emblem');
    assert.equal(banner.classList.contains('is-returning'), false);
    banner.dispatchEvent(new window.Event('pointerleave'));
    assert.deepEqual(eye(), ['0.000', '0.000']);
    assert.ok(banner.classList.contains('is-returning'), 'easing in');
  });

  it('keeps the layers still with reduced motion, but still marks the county', () => {
    const { banner, move, runFrame, shifts, hovered } = freshBanner({ reduce: true });
    move(200, 100);
    runFrame();
    assert.deepEqual(shifts(), [['', ''], ['', ''], ['', '']]);
    assert.equal(banner.style.getPropertyValue('--eye-x'), '', 'the walls stay still');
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
