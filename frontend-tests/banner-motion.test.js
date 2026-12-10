import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { importFrontend, loadPage } from './helpers/page.js';

const { window, document } = loadPage('index.html');
const { countyAt, pointerOffset, setUpBannerMotion } = await importFrontend('shared/banner-motion.js');

const BOX = { left: 100, top: 50, width: 800, height: 200 };

/** A banner 800 × 200 px at (100, 50), with a stand-in map whose counties each cover a few x values. */
function freshBanner({ reduce = false, hover = true } = {}) {
  window.matchMedia = (query) => ({ matches: query.includes('reduced-motion') ? reduce : hover });
  // Animation frames run when the test says, so it can check what one frame does.
  const frames = [];
  globalThis.requestAnimationFrame = (callback) => frames.push(callback);
  globalThis.cancelAnimationFrame = () => frames.splice(0);
  globalThis.DOMPoint = class { constructor(x, y) { Object.assign(this, { x, y }); } matrixTransform() { return this; } };
  const banner = document.createElement('header');
  banner.getBoundingClientRect = () => BOX;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.id = 'countyOutlines';
  svg.getScreenCTM = () => ({ inverse: () => ({}) });
  for (const [from, to] of [[100, 300], [300, 500]]) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.isPointInFill = (point) => point.x >= from && point.x < to;
    svg.append(path);
  }
  banner.append(svg);
  document.body.append(banner);
  setUpBannerMotion(banner);
  const move = (x, y, pointerType = 'mouse') => {
    const event = new window.Event('pointermove');
    Object.assign(event, { clientX: x, clientY: y, pointerType });
    banner.dispatchEvent(event);
  };
  const runFrame = () => frames.splice(0).forEach((callback) => callback());
  const shift = () => [banner.style.getPropertyValue('--parallax-x'), banner.style.getPropertyValue('--parallax-y')];
  const hovered = () => [...svg.querySelectorAll('path')].map((path) => path.classList.contains('is-hovered'));
  return { banner, frames, move, runFrame, shift, hovered };
}

describe('the banner\'s parallax and county highlight', () => {
  it('measures the pointer from the banner\'s middle, -1 to 1, and no further', () => {
    assert.deepEqual(pointerOffset(BOX, 500, 150), { x: 0, y: 0 });
    assert.deepEqual(pointerOffset(BOX, 100, 50), { x: -1, y: -1 });
    assert.deepEqual(pointerOffset(BOX, 700, 200), { x: 0.5, y: 0.5 });
    assert.deepEqual(pointerOffset(BOX, 2000, -400), { x: 1, y: -1 });
  });

  it('finds the county under a point, or none', () => {
    const { banner } = freshBanner();
    const svg = banner.querySelector('svg');
    assert.equal(countyAt(svg, 350, 100), svg.children[1]);
    assert.equal(countyAt(svg, 50, 100), null);
    assert.equal(countyAt({ getScreenCTM: () => null, querySelectorAll: () => [] }, 350, 100), null, 'no map drawn yet');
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
    const { banner, move, runFrame, shift, hovered } = freshBanner();
    move(200, 100);
    runFrame();
    banner.dispatchEvent(new window.Event('pointerleave'));
    assert.deepEqual(shift(), ['0.000', '0.000']);
    assert.deepEqual(hovered(), [false, false]);
  });

  it('keeps the layers still with reduced motion, but still marks the county', () => {
    const { move, runFrame, shift, hovered } = freshBanner({ reduce: true });
    move(200, 100);
    runFrame();
    assert.deepEqual(shift(), ['', '']);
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
