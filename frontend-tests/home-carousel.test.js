import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';

import { importFrontend, loadPage } from './helpers/page.js';

const { document } = loadPage('index.html');
const { ADVANCE_MS, RESUME_MS, nearestSlide, setUpCarousel } = await importFrontend('home/carousel.js');
const { content } = await importFrontend('shared/content.js');

const TEXT = content.home.carousel;
const TITLES = Object.values(TEXT.periods);

/** Stands in for window.matchMedia: reduced motion is on or off. */
function fakeMedia({ reduce = false } = {}) {
  window.matchMedia = (query) => ({ matches: query.includes('reduced-motion') ? reduce : false, addEventListener() {} });
}

/**
 * A carousel of the five period slides, each 280 px wide and 300 px apart in a row 350 px wide, with a
 * scroll position jsdom can track. Opens on `start`.
 */
function freshCarousel({ start = 3, reduce = false } = {}) {
  fakeMedia({ reduce });
  const region = document.createElement('div');
  const track = document.createElement('div');
  const dots = document.createElement('div');
  TITLES.forEach((title, index) => {
    const slide = document.createElement('div');
    const heading = document.createElement('h3');
    heading.textContent = title;
    const link = document.createElement('a');
    link.href = '#';
    slide.append(heading, link);
    Object.defineProperty(slide, 'offsetLeft', { get: () => 35 + index * 300 });
    Object.defineProperty(slide, 'offsetWidth', { get: () => 280 });
    track.append(slide);
  });
  region.append(track, dots);
  document.body.append(region);
  Object.defineProperty(track, 'clientWidth', { get: () => 350 });
  Object.defineProperty(track, 'scrollWidth', { get: () => 1550 });
  let left = 0;
  Object.defineProperty(track, 'scrollLeft', { get: () => left, set: (value) => { left = value; } });
  track.scrollTo = (options) => { track.lastScroll = options; left = options.left; };
  const carousel = setUpCarousel({ region, track, dots, label: `Question ${TEXT.label}`, show: TEXT.show, start });
  return { region, track, carousel, dots: () => [...dots.children] };
}

const current = (dots) => dots.findIndex((dot) => dot.getAttribute('aria-current') === 'true');
// Where slide i sits in the middle of the row: its left edge less half the room beside it.
const middleOf = (index) => 35 + index * 300 - (350 - 280) / 2;

describe('the home page period carousels', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
  afterEach(() => mock.timers.reset());

  it('picks the slide nearest the middle of the row', () => {
    const slides = [{ left: 0, width: 280 }, { left: 300, width: 280 }, { left: 600, width: 280 }];
    assert.equal(nearestSlide(slides, 0, 330), 0);
    assert.equal(nearestSlide(slides, 275, 330), 1);
    assert.equal(nearestSlide(slides, 550, 330), 2);
  });

  it('is announced as a carousel of named slides, with a named dot for each', () => {
    const { region, track, dots } = freshCarousel();
    assert.equal(region.getAttribute('role'), 'region');
    assert.equal(region.getAttribute('aria-roledescription'), 'carousel');
    assert.equal(region.getAttribute('aria-label'), 'Question by period');
    assert.deepEqual([...track.children].map((slide) => [slide.getAttribute('aria-roledescription'), slide.getAttribute('aria-label')]),
      TITLES.map((title, index) => ['slide', `${title}, ${index + 1} of 5`]));
    assert.deepEqual(dots().map((dot) => dot.getAttribute('aria-label')), TITLES.map((title) => `${TEXT.show}: ${title}`));
  });

  it('opens on its start slide, in the middle, at once', () => {
    const { track, dots, carousel } = freshCarousel({ start: 3 });
    assert.equal(current(dots()), 3);
    assert.equal(carousel.state().current, 3);
    assert.deepEqual(track.lastScroll, { left: middleOf(3), behavior: 'auto' });
  });

  it('moves on to the next slide by itself, and back to the first after the last', () => {
    const { carousel, track, dots } = freshCarousel({ start: 3 });
    mock.timers.tick(ADVANCE_MS - 1);
    assert.equal(carousel.state().current, 3);
    mock.timers.tick(1);
    assert.equal(current(dots()), 4);
    assert.deepEqual(track.lastScroll, { left: middleOf(4), behavior: 'smooth' });
    mock.timers.tick(ADVANCE_MS);
    assert.equal(carousel.state().current, 0);
  });

  it('waits RESUME_MS after the reader moves it, counted from the last move, then moves on again', () => {
    const { carousel, dots } = freshCarousel({ start: 3 });
    mock.timers.tick(2000);
    dots()[0].click();
    mock.timers.tick(RESUME_MS - 1000);
    dots()[1].click();
    mock.timers.tick(RESUME_MS - 1);
    assert.equal(carousel.state().current, 1, 'each move starts the wait over');
    mock.timers.tick(1);
    assert.equal(carousel.state().current, 2);
    mock.timers.tick(ADVANCE_MS);
    assert.equal(carousel.state().current, 3, 'then it keeps its usual pace');
  });

  it('counts a swipe and a sideways wheel as the reader moving it, but not its own scrolling or an up-and-down wheel', () => {
    const { carousel, track } = freshCarousel({ start: 0 });
    track.scrollLeft = middleOf(1);
    track.dispatchEvent(new window.Event('scroll'));
    track.dispatchEvent(new window.WheelEvent('wheel', { deltaY: 120 }));
    mock.timers.tick(ADVANCE_MS);
    assert.equal(carousel.state().current, 2, 'its own scroll and a vertical wheel do not hold it');

    track.dispatchEvent(new window.WheelEvent('wheel', { deltaX: 120 }));
    mock.timers.tick(ADVANCE_MS);
    assert.equal(carousel.state().current, 2, 'a sideways wheel waits RESUME_MS');
    mock.timers.tick(RESUME_MS - ADVANCE_MS);
    assert.equal(carousel.state().current, 3);

    track.dispatchEvent(new window.Event('touchstart'));
    assert.equal(carousel.state().waiting, false, 'a finger on the row holds it');
    track.scrollLeft = middleOf(1);
    track.dispatchEvent(new window.Event('scroll'));
    track.dispatchEvent(new window.Event('touchend'));
    mock.timers.tick(RESUME_MS - 1);
    assert.equal(carousel.state().current, 1);
    mock.timers.tick(1);
    assert.equal(carousel.state().current, 2);
  });

  it('holds while keyboard focus is inside a slide, but not on a dot', () => {
    const { carousel, track, dots } = freshCarousel();
    const link = track.children[3].querySelector('a');
    link.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }));
    assert.equal(carousel.state().waiting, false);
    link.dispatchEvent(new window.FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
    assert.equal(carousel.state().waiting, true);
    dots()[2].dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }));
    assert.equal(carousel.state().waiting, true, 'a clicked dot keeps the focus, and must not stop it for good');
  });

  it('never moves by itself when the reader asks for reduced motion', () => {
    const { carousel, track } = freshCarousel({ reduce: true });
    const before = track.lastScroll;
    mock.timers.tick(60000);
    assert.equal(carousel.state().current, 3);
    assert.equal(carousel.state().waiting, false);
    assert.equal(track.lastScroll, before);
  });

  it('moves smoothly to the slide a dot names, or at once with reduced motion', () => {
    const { track, dots } = freshCarousel();
    dots()[1].click();
    assert.equal(current(dots()), 1);
    assert.deepEqual(track.lastScroll, { left: middleOf(1), behavior: 'smooth' });
    const still = freshCarousel({ reduce: true });
    still.dots()[0].click();
    assert.deepEqual(still.track.lastScroll, { left: middleOf(0), behavior: 'auto' });
  });

  it('moves one slide with the arrow keys on the dots, taking the focus along, and stops at the ends', () => {
    const { dots, carousel } = freshCarousel({ start: 3 });
    const press = (key) => dots()[carousel.state().current].dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true }));
    press('ArrowRight');
    assert.equal(carousel.state().current, 4);
    assert.equal(document.activeElement, dots()[4]);
    press('ArrowRight');
    assert.equal(carousel.state().current, 4, 'no slide past the last');
    for (let i = 0; i < 6; i += 1) press('ArrowLeft');
    assert.equal(carousel.state().current, 0, 'none before the first');
    press('Enter');
    assert.equal(carousel.state().current, 0, 'other keys do nothing');
  });

  it('follows a swipe: the dot marks the slide nearest the middle', () => {
    const { track, dots } = freshCarousel();
    track.scrollLeft = middleOf(1) + 40;
    track.dispatchEvent(new window.Event('scroll'));
    assert.equal(current(dots()), 1);
  });

  it('brings a slide to the middle when the keyboard reaches something in it', () => {
    const { track, dots } = freshCarousel();
    track.children[0].querySelector('a').dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }));
    assert.equal(current(dots()), 0);
    assert.equal(track.lastScroll.left, middleOf(0));
  });

  it('moves one slide with a click on a side strip, naming the slide it leads to, with none past the ends', () => {
    const { region, track, dots, carousel } = freshCarousel({ start: 3 });
    const [previous, next] = region.querySelectorAll('button.period-edge');
    assert.equal(track.parentElement.className, 'period-stage', 'the strips sit beside the track, in its stage');
    assert.equal(previous.tabIndex, -1, 'the keyboard has the dots instead');
    assert.equal(previous.getAttribute('aria-label'), `${TEXT.show}: ${TITLES[2]}`);
    assert.equal(next.getAttribute('aria-label'), `${TEXT.show}: ${TITLES[4]}`);
    previous.click();
    assert.equal(current(dots()), 2);
    assert.deepEqual(track.lastScroll, { left: middleOf(2), behavior: 'smooth' });
    next.click();
    next.click();
    assert.equal(carousel.state().current, 4);
    assert.equal(next.hidden, true, 'no slide past the last');
    assert.equal(previous.hidden, false);
    for (let i = 0; i < 4; i += 1) previous.click();
    assert.equal(carousel.state().current, 0);
    assert.equal(previous.hidden, true, 'none before the first');
  });

  it('puts the side buttons on the card and a chevron in each strip, shown while the pointer is on its side', () => {
    fakeMedia();
    const card = document.createElement('section');
    const region = document.createElement('div');
    const track = document.createElement('div');
    const dots = document.createElement('div');
    for (const title of TITLES) {
      const slide = document.createElement('div');
      slide.innerHTML = `<h3>${title}</h3>`;
      track.append(slide);
    }
    region.append(track, dots);
    card.append(region);
    document.body.append(card);
    setUpCarousel({ region, frame: card, track, dots, label: 'Q', show: TEXT.show, start: 2 });
    const [previous, next] = card.querySelectorAll(':scope > button.period-edge');
    assert.ok(previous && next, 'the buttons sit on the card, the card\'s full height');
    const chevrons = track.parentElement.querySelectorAll('.period-chevron');
    assert.equal(chevrons.length, 2, 'the chevrons sit in the strips beside the slide');
    previous.dispatchEvent(new window.Event('pointerenter'));
    assert.ok(chevrons[0].classList.contains('is-shown'));
    assert.ok(!chevrons[1].classList.contains('is-shown'));
    previous.dispatchEvent(new window.Event('pointerleave'));
    assert.ok(!chevrons[0].classList.contains('is-shown'));
    assert.ok(card.style.getPropertyValue('--edge-previous').endsWith('px'), 'measured from the card\'s edge');
    setUpCarousel({ region, frame: card, track, dots, label: 'Q', show: TEXT.show, start: 2 });
    assert.equal(card.querySelectorAll(':scope > button.period-edge').length, 2, 'set up again, still one each side');
  });

  it('counts a side strip click as the reader moving it', () => {
    const { region, carousel } = freshCarousel({ start: 3 });
    region.querySelector('.period-edge-previous').click();
    mock.timers.tick(RESUME_MS - 1);
    assert.equal(carousel.state().current, 2);
    mock.timers.tick(1);
    assert.equal(carousel.state().current, 3);
  });

  it('fades only the edges with more slides beyond them', () => {
    const { track } = freshCarousel({ start: 0 });
    track.scrollLeft = 0;
    track.dispatchEvent(new window.Event('scroll'));
    assert.ok(track.classList.contains('at-start'));
    assert.ok(!track.classList.contains('at-end'));
    track.scrollLeft = 1200;
    track.dispatchEvent(new window.Event('scroll'));
    assert.ok(track.classList.contains('at-end'));
    assert.ok(!track.classList.contains('at-start'));
  });
});
