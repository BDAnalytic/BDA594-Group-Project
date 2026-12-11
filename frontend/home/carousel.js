// Home page: each finding card shows its figures a day, a week, a month and a year, and a chart of each
// full year, as slides in a carousel. The slides sit in one row that scrolls sideways, the current one in
// the middle with its neighbors showing at the edges, which fade while more slides lie beyond them.
//
// Each carousel moves on to the next slide by itself every few seconds, and back to the first after the
// last. Either side of the slide is a button too, from the card's edge in to the end of the strip where
// the neighbors show, and the card's full height: a click there moves one slide that way, and a hover
// shows a chevron in the strip. When the reader moves it (a swipe, a sideways scroll, a dot, a side strip or the arrow
// keys on the dots), it
// waits until they have left it alone for RESUME_MS before moving on by itself again; each move starts
// that wait over. It never moves while a finger is on it, keyboard focus is inside a slide, it is off
// screen or the tab is hidden, and never by itself when the reader asks for reduced motion.

/** How long each slide stays in view before the next one comes. */
export const ADVANCE_MS = 6000;
/** How long after the reader last moved a carousel it starts moving by itself again. */
export const RESUME_MS = 10000;

/** The slide nearest the middle of the row, given each slide's left edge and width and the row's scroll. */
export function nearestSlide(slides, scrollLeft, viewWidth) {
  const middle = scrollLeft + viewWidth / 2;
  let best = 0;
  slides.forEach((slide, index) => {
    const distance = Math.abs(slide.left + slide.width / 2 - middle);
    const bestSlide = slides[best];
    if (distance < Math.abs(bestSlide.left + bestSlide.width / 2 - middle)) best = index;
  });
  return best;
}

/**
 * Sets up one carousel. `track` is the scrolling row of slides, each headed by an h3 that names it;
 * `dots` gets one button per slide. `frame` is the card it sits in (the region itself if not given):
 * each side of it, from its edge in to the end of the strip where a neighbor shows, is a button for the
 * slide that way, with a chevron in that strip, which the track's new stage holds. `label` names the
 * carousel for screen readers, `show` starts each dot's name ("Show: A week"), and `start` is the slide
 * it opens on.
 * Returns `state()`, for tests, and `show(index)`.
 */
export function setUpCarousel({ region, frame = region, track, dots, label, show: showWord, start = 0 }) {
  const slides = [...track.children];
  const titles = slides.map((slide, index) => slide.querySelector('h3')?.textContent ?? `${index + 1}`);
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  // `quietUntil` is when the wait after the reader's last move ends.
  const state = { current: start, held: new Set(), timer: null, touching: false, quietUntil: 0 };

  region.setAttribute('role', 'region');
  region.setAttribute('aria-roledescription', 'carousel');
  region.setAttribute('aria-label', label);
  slides.forEach((slide, index) => {
    slide.setAttribute('role', 'group');
    slide.setAttribute('aria-roledescription', 'slide');
    slide.setAttribute('aria-label', `${titles[index]}, ${index + 1} of ${slides.length}`);
  });

  const dotButtons = slides.map((slide, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'period-dot';
    button.setAttribute('aria-label', `${showWord}: ${titles[index]}`);
    button.addEventListener('click', () => {
      readerMoved();
      show(index);
    });
    return button;
  });
  dots.replaceChildren(...dotButtons);

  // Each side: an unseen button from the card's edge in to the end of the strip where a neighbor shows,
  // the card's full height, and a chevron in the strip that shows while the pointer is on the button.
  // They are for the pointer and touch; the keyboard has the dots and their arrow keys, so the buttons
  // stay out of the tab order.
  const stage = document.createElement('div');
  stage.className = 'period-stage';
  track.before(stage);
  stage.append(track);
  frame.querySelectorAll(':scope > .period-edge').forEach((old) => old.remove());
  const edge = (step) => {
    const side = step < 0 ? 'previous' : 'next';
    const chevron = document.createElement('span');
    chevron.className = `period-chevron period-chevron-${side}`;
    chevron.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${step < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg>`;
    const button = document.createElement('button');
    button.type = 'button';
    button.tabIndex = -1;
    button.className = `period-edge period-edge-${side}`;
    button.addEventListener('click', () => {
      const index = state.current + step;
      if (index < 0 || index >= slides.length) return;
      readerMoved();
      show(index);
    });
    button.addEventListener('pointerenter', () => chevron.classList.add('is-shown'));
    button.addEventListener('pointerleave', () => chevron.classList.remove('is-shown'));
    stage.append(chevron);
    frame.append(button);
    return { button, chevron };
  };
  const edges = { previous: edge(-1), next: edge(1) };
  // How far each button reaches in from the card's edge: to the end of the strip beside the slide.
  const measureEdges = () => {
    const frameBox = frame.getBoundingClientRect();
    const trackBox = track.getBoundingClientRect();
    const style = window.getComputedStyle?.(track);
    const pad = (name) => parseFloat(style?.[name]) || 0;
    const left = trackBox.left - frameBox.left - frame.clientLeft + pad('paddingLeft');
    const right = frameBox.right - trackBox.right - (frameBox.width - frame.clientLeft - frame.clientWidth) + pad('paddingRight');
    frame.style.setProperty('--edge-previous', `${Math.max(Math.round(left), 0)}px`);
    frame.style.setProperty('--edge-next', `${Math.max(Math.round(right), 0)}px`);
  };
  measureEdges();
  if (typeof ResizeObserver === 'function') new ResizeObserver(measureEdges).observe(track);
  // Left and right arrows on a dot move to the slide beside it, and the focus with it.
  dots.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const index = Math.min(Math.max(state.current + step, 0), slides.length - 1);
    readerMoved();
    show(index);
    dotButtons[index].focus();
  });

  function paintCurrent() {
    dotButtons.forEach((button, index) => {
      if (index === state.current) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    });
    // Each side names the slide it leads to, and is gone where no slide lies that way.
    for (const [{ button, chevron }, index] of [[edges.previous, state.current - 1], [edges.next, state.current + 1]]) {
      button.hidden = index < 0 || index >= slides.length;
      chevron.hidden = button.hidden;
      if (!button.hidden) button.setAttribute('aria-label', `${showWord}: ${titles[index]}`);
    }
  }

  // The fade on each side shows only while more slides lie beyond it.
  function paintEdges() {
    const end = track.scrollWidth - track.clientWidth;
    track.classList.toggle('at-start', track.scrollLeft <= 1);
    track.classList.toggle('at-end', track.scrollLeft >= end - 1);
  }

  /** Brings slide `index` to the middle: smoothly, unless `instant` or the reader asks for reduced motion. */
  function show(index, instant = false) {
    state.current = index;
    const slide = slides[index];
    // The track is positioned (home.css), so a slide's offsetLeft is measured from the track's edge.
    const left = slide.offsetLeft - (track.clientWidth - slide.offsetWidth) / 2;
    const behavior = instant || reduceMotion?.matches ? 'auto' : 'smooth';
    if (typeof track.scrollTo === 'function') track.scrollTo({ left, behavior });
    else track.scrollLeft = left;
    paintCurrent();
    paintEdges();
  }

  /**
   * Waits for the next move by itself: ADVANCE_MS, or longer while the wait after the reader's last move
   * runs. Nothing is waited for while something holds the carousel or with reduced motion.
   */
  function schedule() {
    clearTimeout(state.timer);
    state.timer = null;
    if (reduceMotion?.matches || state.held.size) return;
    state.timer = setTimeout(advance, Math.max(ADVANCE_MS, state.quietUntil - Date.now()));
  }

  function advance() {
    show((state.current + 1) % slides.length);
    schedule();
  }

  /** The reader moved the carousel: it waits RESUME_MS from now before moving by itself. */
  function readerMoved() {
    state.quietUntil = Date.now() + RESUME_MS;
    schedule();
  }

  const hold = (reason) => { state.held.add(reason); schedule(); };
  const release = (reason) => { state.held.delete(reason); schedule(); };

  // A finger on the row holds it, and the row moving under that finger is a swipe. Scroll events alone
  // cannot tell: the carousel's own moves, and the browser settling a slide into place, fire them too.
  track.addEventListener('touchstart', () => { state.touching = true; hold('touch'); }, { passive: true });
  for (const type of ['touchend', 'touchcancel']) {
    track.addEventListener(type, () => { state.touching = false; release('touch'); }, { passive: true });
  }
  // A sideways wheel or trackpad move is the reader's too; an up-and-down one scrolls the page past.
  track.addEventListener('wheel', (event) => {
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) readerMoved();
  }, { passive: true });
  // Keyboard focus inside a slide holds it while there. Focus on a dot does not: a clicked dot keeps the
  // focus, and the carousel must still move on once the reader has left it alone for RESUME_MS. Nor
  // does the pointer resting on it, for the same reason.
  track.addEventListener('focusin', () => hold('focus'));
  track.addEventListener('focusout', (event) => { if (!track.contains(event.relatedTarget)) release('focus'); });
  // The browser counts a slide showing at the edge as in view; bring a focused slide to the middle.
  track.addEventListener('focusin', (event) => {
    const index = slides.findIndex((slide) => slide.contains(event.target));
    if (index >= 0 && index !== state.current) show(index);
  });
  document.addEventListener('visibilitychange', () => (document.hidden ? hold('hidden') : release('hidden')));
  if (typeof IntersectionObserver === 'function') {
    new IntersectionObserver(([entry]) => (entry.isIntersecting ? release('offscreen') : hold('offscreen')), { threshold: 0.5 })
      .observe(region);
  }

  track.addEventListener('scroll', () => {
    const boxes = slides.map((slide) => ({ left: slide.offsetLeft, width: slide.offsetWidth }));
    state.current = nearestSlide(boxes, track.scrollLeft, track.clientWidth);
    if (state.touching) readerMoved();
    paintCurrent();
    paintEdges();
  }, { passive: true });

  show(start, true);
  schedule();
  return {
    state: () => ({ current: state.current, waiting: state.timer !== null, held: [...state.held] }),
    show,
  };
}
