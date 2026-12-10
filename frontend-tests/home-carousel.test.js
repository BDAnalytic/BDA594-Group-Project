import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';

import { importFrontend, loadPage } from './helpers/page.js';

const { document } = loadPage('index.html');
const { ADVANCE_MS, CAROUSEL_MEDIA, nearestCard, setUpCarousel } = await importFrontend('home/carousel.js');
const { content } = await importFrontend('shared/content.js');

const TEXT = content.home.carousel;

/** Stands in for window.matchMedia: the carousel width and reduced motion are each on or off. */
function fakeMedia({ phone = true, reduce = false } = {}) {
  const lists = {};
  window.matchMedia = (query) => {
    lists[query] ??= {
      matches: query === CAROUSEL_MEDIA ? phone : query.includes('reduced-motion') ? reduce : false,
      listeners: [],
      addEventListener(type, listener) { this.listeners.push(listener); },
    };
    return lists[query];
  };
  return lists;
}

/** A fresh copy of the row from index.html, with titles in the cards and a scroll position jsdom can track. */
function freshCarousel(options) {
  const region = document.getElementById('homeLead').cloneNode(true);
  for (const element of region.querySelectorAll('[id]')) element.removeAttribute('id');
  document.body.append(region);
  const track = region.querySelector('.home-lead-track');
  [...track.children].forEach((card, index) => {
    card.querySelector('h2').textContent = Object.values(content.home.cards)[index === 2 ? 3 : index].title;
    Object.defineProperty(card, 'offsetLeft', { get: () => index * 300 });
    Object.defineProperty(card, 'offsetWidth', { get: () => 280 });
  });
  Object.defineProperty(track, 'clientWidth', { get: () => 330 });
  Object.defineProperty(track, 'scrollWidth', { get: () => 880 });
  let left = 0;
  Object.defineProperty(track, 'scrollLeft', { get: () => left, set: (value) => { left = value; } });
  track.scrollTo = (options) => { track.lastScroll = options; };
  const lists = fakeMedia(options);
  const carousel = setUpCarousel({
    region, track,
    playButton: region.querySelector('.home-lead-play'),
    dots: region.querySelector('.home-lead-dots'),
    text: TEXT,
  });
  return { region, track, carousel, lists, dots: () => [...region.querySelectorAll('.home-lead-dot')] };
}

const current = (dots) => dots.findIndex((dot) => dot.getAttribute('aria-current') === 'true');

describe('the home page carousel', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }));
  afterEach(() => mock.timers.reset());

  it('picks the card nearest the middle of the row', () => {
    const cards = [{ left: 0, width: 280 }, { left: 300, width: 280 }, { left: 600, width: 280 }];
    assert.equal(nearestCard(cards, 0, 330), 0);
    assert.equal(nearestCard(cards, 275, 330), 1);
    assert.equal(nearestCard(cards, 550, 330), 2);
  });

  it('gives each card a named dot and says it is a carousel only on a phone', () => {
    const { region, dots } = freshCarousel();
    assert.equal(dots().length, 3);
    assert.equal(dots()[0].getAttribute('aria-label'), `${TEXT.show}: ${content.home.cards.compare.title}`);
    assert.equal(current(dots()), 0);
    assert.equal(region.getAttribute('aria-roledescription'), 'carousel');
    assert.equal(region.getAttribute('aria-label'), TEXT.label);
    assert.equal(region.querySelector('.home-lead-play').textContent, TEXT.pause);

    const wide = freshCarousel({ phone: false });
    assert.equal(wide.region.getAttribute('aria-roledescription'), null);
    assert.equal(wide.carousel.state().waiting, false, 'nothing moves on a wide screen');
  });

  it('moves on to the next card by itself, and back to the first after the last', () => {
    const { track, carousel, dots } = freshCarousel();
    mock.timers.tick(ADVANCE_MS);
    assert.equal(current(dots()), 1);
    assert.deepEqual(track.lastScroll, { left: 300 - 25, behavior: 'smooth' });
    mock.timers.tick(ADVANCE_MS);
    mock.timers.tick(ADVANCE_MS);
    assert.equal(carousel.state().current, 0);
  });

  it('holds while the reader is on it or it is off screen, and carries on after', () => {
    const { region, track, carousel } = freshCarousel();
    track.dispatchEvent(new window.Event('mouseenter'));
    assert.equal(carousel.state().waiting, false);
    track.dispatchEvent(new window.Event('mouseleave'));
    assert.equal(carousel.state().waiting, true);
    region.querySelector('.finding-link').dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }));
    assert.equal(carousel.state().waiting, false, 'a focused link is not moved away');
    region.querySelector('.finding-link').dispatchEvent(new window.FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
    assert.equal(carousel.state().waiting, true);
    region.querySelector('.home-lead-play').dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }));
    assert.equal(carousel.state().waiting, true, 'focus on Play does not hold it');
  });

  it('brings a card to the middle when the keyboard reaches its link', () => {
    const { region, track, dots } = freshCarousel();
    region.querySelectorAll('.finding-link')[2].dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }));
    assert.equal(current(dots()), 2);
    assert.equal(track.lastScroll.left, 600 - 25);
  });

  it('stops for good when the reader moves the row or picks a dot, until Play', () => {
    const { track, carousel, dots, region } = freshCarousel();
    track.dispatchEvent(new window.Event('touchstart'));
    assert.equal(carousel.state().waiting, false, 'a finger on the row holds it');
    track.scrollLeft = 300;
    track.dispatchEvent(new window.Event('scroll'));
    track.dispatchEvent(new window.Event('touchend'));
    assert.equal(carousel.state().playing, false, 'a swipe stops it');
    assert.equal(current(dots()), 1, 'the dot follows the swipe');
    const button = region.querySelector('.home-lead-play');
    assert.equal(button.textContent, TEXT.play);
    button.click();
    assert.equal(carousel.state().playing, true);
    assert.equal(button.textContent, TEXT.pause);
    dots()[0].click();
    assert.equal(carousel.state().playing, false);
    assert.equal(current(dots()), 0);
  });

  it('ignores its own scrolling, a tap that does not move the row and an up-and-down wheel', () => {
    const { track, carousel } = freshCarousel();
    mock.timers.tick(ADVANCE_MS);
    track.scrollLeft = 271;
    track.dispatchEvent(new window.Event('scroll'));
    track.dispatchEvent(new window.Event('touchstart'));
    track.dispatchEvent(new window.Event('touchend'));
    track.dispatchEvent(new window.WheelEvent('wheel', { deltaY: 120 }));
    assert.equal(carousel.state().playing, true);
    assert.equal(carousel.state().waiting, true);
    track.dispatchEvent(new window.WheelEvent('wheel', { deltaX: 120 }));
    assert.equal(carousel.state().playing, false, 'a sideways wheel stops it');
  });

  it('starts stopped when the reader asks for reduced motion', () => {
    const { carousel, region } = freshCarousel({ reduce: true });
    assert.equal(carousel.state().playing, false);
    assert.equal(carousel.state().waiting, false);
    assert.equal(region.querySelector('.home-lead-play').textContent, TEXT.play);
  });

  it('fades only the edges with more cards beyond them', () => {
    const { track } = freshCarousel();
    assert.ok(track.classList.contains('at-start'));
    assert.ok(!track.classList.contains('at-end'));
    track.scrollLeft = 550;
    track.dispatchEvent(new window.Event('scroll'));
    assert.ok(track.classList.contains('at-end'));
    assert.ok(!track.classList.contains('at-start'));
  });
});
