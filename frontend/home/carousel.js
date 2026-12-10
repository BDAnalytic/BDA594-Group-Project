// Home page: each finding card shows its figures a day, a week, a month and a year, and a chart of each
// full year, as slides in a carousel. The slides sit in one row that scrolls sideways, the current one in
// the middle with its neighbors showing at the edges, which fade while more slides lie beyond them.
//
// The carousel moves only when the reader moves it: a swipe or sideways scroll, a dot, or the arrow
// keys on the dots. It never moves on its own.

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
 * `dots` gets one button per slide. `label` names the carousel for screen readers, `show` starts each
 * dot's name ("Show: A week"), and `start` is the slide it opens on.
 * Returns `state()`, for tests, and `show(index)`.
 */
export function setUpCarousel({ region, track, dots, label, show: showWord, start = 0 }) {
  const slides = [...track.children];
  const titles = slides.map((slide, index) => slide.querySelector('h3')?.textContent ?? `${index + 1}`);
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const state = { current: start };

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
    button.addEventListener('click', () => show(index));
    return button;
  });
  dots.replaceChildren(...dotButtons);
  // Left and right arrows on a dot move to the slide beside it, and the focus with it.
  dots.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const index = Math.min(Math.max(state.current + step, 0), slides.length - 1);
    show(index);
    dotButtons[index].focus();
  });

  function paintCurrent() {
    dotButtons.forEach((button, index) => {
      if (index === state.current) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    });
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

  // The browser counts a slide showing at the edge as in view; bring a focused slide to the middle.
  track.addEventListener('focusin', (event) => {
    const index = slides.findIndex((slide) => slide.contains(event.target));
    if (index >= 0 && index !== state.current) show(index);
  });

  track.addEventListener('scroll', () => {
    const boxes = slides.map((slide) => ({ left: slide.offsetLeft, width: slide.offsetWidth }));
    state.current = nearestSlide(boxes, track.scrollLeft, track.clientWidth);
    paintCurrent();
    paintEdges();
  }, { passive: true });

  show(start, true);
  return { state: () => ({ current: state.current }), show };
}
