// Home page: on a phone, the row of three finding cards becomes a carousel. The cards sit in one row
// that scrolls sideways; it moves on to the next card by itself every few seconds, and its edges fade
// where more cards lie beyond them. On wider screens the same cards are a plain grid and none of this runs.
//
// The carousel never moves on its own while the reader is using it: it holds while a finger, pointer or
// keyboard focus is on it, while it is off screen and while the tab is hidden. Moving the row by hand
// (a swipe, a sideways trackpad scroll) or pressing a dot stops it until the reader presses Play. Scrolling
// the page up or down past it does not. With reduced motion asked for, it starts stopped.

/** How long each card stays in view before the next one comes. */
export const ADVANCE_MS = 6000;

/** The window width at and below which the cards are a carousel; matches home.css. */
export const CAROUSEL_MEDIA = '(max-width: 600px)';

/** The card nearest the middle of the row, given each card's left edge and width and the row's scroll. */
export function nearestCard(cards, scrollLeft, viewWidth) {
  const middle = scrollLeft + viewWidth / 2;
  let best = 0;
  cards.forEach((card, index) => {
    const distance = Math.abs(card.left + card.width / 2 - middle);
    const bestCard = cards[best];
    if (distance < Math.abs(bestCard.left + bestCard.width / 2 - middle)) best = index;
  });
  return best;
}

/**
 * Sets up the carousel. `track` is the scrolling row, `playButton` the Pause/Play button and `dots` the
 * box that gets one button per card. `text` holds the label and button words from content.js.
 * Returns the carousel's controls, for tests: `state()`, `advance()` and `stop()`.
 */
export function setUpCarousel({ region, track, playButton, dots, text }) {
  const cards = [...track.children];
  const media = window.matchMedia?.(CAROUSEL_MEDIA);
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const state = { current: 0, playing: !reduceMotion?.matches, held: new Set(), timer: null, touching: false };

  const isCarousel = () => Boolean(media?.matches);

  const dotButtons = cards.map((card, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'home-lead-dot';
    const title = card.querySelector('h2')?.textContent ?? `${index + 1}`;
    button.setAttribute('aria-label', `${text.show}: ${title}`);
    button.addEventListener('click', () => {
      stop();
      show(index);
    });
    return button;
  });
  dots.replaceChildren(...dotButtons);

  function paintButton() {
    playButton.textContent = state.playing ? text.pause : text.play;
  }

  function paintCurrent() {
    dotButtons.forEach((button, index) => {
      if (index === state.current) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    });
  }

  // The fade on each side shows only while more cards lie beyond it.
  function paintEdges() {
    const end = track.scrollWidth - track.clientWidth;
    track.classList.toggle('at-start', track.scrollLeft <= 1);
    track.classList.toggle('at-end', track.scrollLeft >= end - 1);
  }

  // A carousel is announced as one only while it is one.
  function paintMode() {
    if (isCarousel()) {
      region.setAttribute('role', 'region');
      region.setAttribute('aria-roledescription', 'carousel');
      region.setAttribute('aria-label', text.label);
    } else {
      for (const name of ['role', 'aria-roledescription', 'aria-label']) region.removeAttribute(name);
    }
  }

  function show(index) {
    state.current = index;
    const card = cards[index];
    const left = card.offsetLeft - (track.clientWidth - card.offsetWidth) / 2;
    const behavior = reduceMotion?.matches ? 'auto' : 'smooth';
    if (typeof track.scrollTo === 'function') track.scrollTo({ left, behavior });
    else track.scrollLeft = left;
    paintCurrent();
  }

  function schedule() {
    clearTimeout(state.timer);
    state.timer = null;
    if (isCarousel() && state.playing && state.held.size === 0) state.timer = setTimeout(advance, ADVANCE_MS);
  }

  function advance() {
    show((state.current + 1) % cards.length);
    schedule();
  }

  function stop() {
    state.playing = false;
    paintButton();
    schedule();
  }

  const hold = (reason) => { state.held.add(reason); schedule(); };
  const release = (reason) => { state.held.delete(reason); schedule(); };

  playButton.addEventListener('click', () => {
    state.playing = !state.playing;
    paintButton();
    // Play moves on at once, so the press has a visible result.
    if (state.playing) advance();
    else schedule();
  });

  // A finger on the row holds it, and the row moving under that finger is a swipe, which stops it.
  // Scroll events alone cannot tell: the carousel's own moves, and the browser settling a card into
  // place after them, fire them too.
  track.addEventListener('touchstart', () => { state.touching = true; hold('touch'); }, { passive: true });
  for (const type of ['touchend', 'touchcancel']) {
    track.addEventListener(type, () => { state.touching = false; release('touch'); }, { passive: true });
  }
  // A sideways wheel or trackpad move is the reader's too; an up-and-down one scrolls the page past.
  track.addEventListener('wheel', (event) => {
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) stop();
  }, { passive: true });
  // Only the cards hold it: focus left on Play must not keep it from playing.
  track.addEventListener('mouseenter', () => hold('pointer'));
  track.addEventListener('mouseleave', () => release('pointer'));
  track.addEventListener('focusin', (event) => {
    hold('focus');
    // The browser counts a card showing at the edge as in view; bring the focused card to the middle.
    const index = cards.findIndex((card) => card.contains(event.target));
    if (isCarousel() && index >= 0 && index !== state.current) show(index);
  });
  track.addEventListener('focusout', (event) => { if (!track.contains(event.relatedTarget)) release('focus'); });
  document.addEventListener('visibilitychange', () => (document.hidden ? hold('hidden') : release('hidden')));
  if (typeof IntersectionObserver === 'function') {
    new IntersectionObserver(([entry]) => (entry.isIntersecting ? release('offscreen') : hold('offscreen')), { threshold: 0.5 })
      .observe(region);
  }

  track.addEventListener('scroll', () => {
    const boxes = cards.map((card) => ({ left: card.offsetLeft, width: card.offsetWidth }));
    state.current = nearestCard(boxes, track.scrollLeft, track.clientWidth);
    if (state.touching && state.playing) stop();
    paintCurrent();
    paintEdges();
  }, { passive: true });

  media?.addEventListener?.('change', () => {
    paintMode();
    paintEdges();
    schedule();
  });

  paintButton();
  paintCurrent();
  paintMode();
  paintEdges();
  schedule();

  return { state: () => ({ current: state.current, playing: state.playing, waiting: state.timer !== null, held: [...state.held] }), advance, stop };
}
