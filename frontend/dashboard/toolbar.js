// The filter bar as a toolbar that follows the reader down the page. At the top of the page it sits
// open in its own place. Once the reader has scrolled past it, it docks under the page links as one
// line (the selection, the count of changed filters and a button to open it) and the tabs stay
// just below it.
//
// It has two modes. In automatic mode, the one a visit starts in, the bar is open in its place and
// closed while docked. The Show/Hide button switches to manual mode: the bar stays as the reader
// left it, wherever the page is scrolled, until they press the button again or choose "Follow
// scrolling", which returns to automatic mode. Nothing here is stored: a reload starts in automatic
// mode, open. Resetting filters does not touch any of it.

import { modifiedBadge, resetButton } from '../shared/controls.js';

// How far back up the page the reader scrolls, past the point where the bar docked, before it
// returns to its place. The gap keeps the bar from flipping at the boundary.
const UNDOCK_SLACK = 8;
// The docked bar's height until it has been measured.
const DOCKED_HEIGHT = 56;

/**
 * The toolbar's next state. The state is { mode: 'auto' | 'manual', expanded, docked }.
 * - { type: 'scroll', docked, busy }: the page scrolled past the bar's place, or back to it. In
 *   automatic mode the bar closes as it docks and opens as it returns. While `busy` (the keyboard is
 *   on a control inside the open bar) it does not dock, so the control in use is not taken away.
 * - { type: 'toggle' }: the reader pressed Show or Hide, which also switches to manual mode.
 * - { type: 'follow' }: back to automatic mode, open or closed as the scroll position has it.
 */
export function nextToolbarState(state, event) {
  if (event.type === 'toggle') return { ...state, mode: 'manual', expanded: !state.expanded };
  if (event.type === 'follow') return { ...state, mode: 'auto', expanded: !state.docked };
  if (event.type === 'scroll') {
    if (event.docked === state.docked) return state;
    if (state.mode === 'manual') return { ...state, docked: event.docked };
    if (event.docked && event.busy && state.expanded) return state;
    return { ...state, docked: event.docked, expanded: !event.docked };
  }
  return state;
}

function textButton(className, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `secondary ${className}`;
  button.textContent = label;
  return button;
}

/**
 * Wires the toolbar. `dock` holds the bar's place in the page, `bar` is the filter bar, `panel` its
 * controls and `tools` the empty group in its head. `onReset` resets every filter.
 * Returns { state, dispatch(event), update(changedCount), measure() }: `update` shows how many
 * filters differ from their defaults, and `measure` rechecks the scroll position.
 */
export function setUpToolbar({ dock, bar, panel, tools, onReset }) {
  const main = bar.closest('main');
  let state = { mode: 'auto', expanded: true, docked: false };
  let dockedHeight = DOCKED_HEIGHT;

  const badge = modifiedBadge('filters');
  const reset = resetButton('Reset filters', onReset);
  reset.element.classList.add('filter-reset-all');
  const follow = textButton('filter-follow', 'Follow scrolling');
  follow.dataset.tip = 'Let the filters open and close as the page scrolls';
  const toggle = textButton('filter-toggle', '');
  toggle.setAttribute('aria-controls', panel.id);
  tools.replaceChildren(badge.element, reset.element, follow, toggle);

  /** Shows the state on the page. Only what changed is touched, so focus and scrolling are left alone. */
  function paint(previous) {
    // Measured before anything closes: the dock keeps the height the bar had in its place, so
    // nothing below it moves when the bar leaves.
    const place = state.docked && !previous?.docked ? dock.getBoundingClientRect() : null;
    toggle.setAttribute('aria-expanded', String(state.expanded));
    toggle.textContent = state.expanded ? 'Hide filters' : 'Show filters';
    panel.hidden = !state.expanded;
    bar.classList.toggle('is-collapsed', !state.expanded);
    follow.hidden = state.mode === 'auto';
    if (state.docked !== previous?.docked) {
      if (place) {
        dock.style.minHeight = `${place.height}px`;
        main.style.setProperty('--filter-dock-left', `${place.left}px`);
        main.style.setProperty('--filter-dock-width', `${place.width}px`);
      } else {
        dock.style.minHeight = '';
      }
      bar.classList.toggle('is-docked', state.docked);
      main.classList.toggle('filters-docked', state.docked);
    }
    if (state.docked && !state.expanded) {
      const height = bar.getBoundingClientRect().height;
      if (height > 0) dockedHeight = height;
    }
    // The tabs stick just below the docked bar, at the height it has when closed.
    main.style.setProperty('--filter-dock-height', `${dockedHeight}px`);
  }

  function dispatch(event) {
    const previous = state;
    state = nextToolbarState(state, event);
    if (state !== previous) paint(previous);
  }

  /** The top edge of the window's free part: below the page links, when they are showing. */
  const topLine = () => parseFloat(window.getComputedStyle(document.documentElement).getPropertyValue('--site-nav-height')) || 0;

  /** True while the keyboard is on a control inside the open bar. */
  function busy() {
    const active = document.activeElement;
    if (!active || !panel.contains(active)) return false;
    try {
      return active.matches(':focus-visible');
    } catch {
      return true;
    }
  }

  /** Docks the bar once its place has scrolled up under the docked bar's line, and returns it after. */
  function measure() {
    const box = dock.getBoundingClientRect();
    // Without a layout, as in a test page, or at the top of the page, the bar stays in its place.
    if (box.height === 0) return;
    const line = topLine() + dockedHeight + (state.docked ? UNDOCK_SLACK : 0);
    const docked = window.scrollY > 0 && box.bottom <= line;
    dispatch({ type: 'scroll', docked, busy: busy() });
    if (state.docked) {
      main.style.setProperty('--filter-dock-left', `${box.left}px`);
      main.style.setProperty('--filter-dock-width', `${box.width}px`);
    }
  }

  let frame = false;
  const schedule = () => {
    if (frame) return;
    frame = true;
    // Once per frame at most; a page without frames, as under test, measures on the next turn.
    const nextFrame = window.requestAnimationFrame ?? ((callback) => window.setTimeout(callback, 0));
    nextFrame(() => {
      frame = false;
      measure();
    });
  };
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  // Docking was held back while a control was in use; check again once the keyboard has left.
  panel.addEventListener('focusout', schedule);

  toggle.addEventListener('click', () => dispatch({ type: 'toggle' }));
  follow.addEventListener('click', () => {
    dispatch({ type: 'follow' });
    toggle.focus();
  });
  // Escape closes the bar when it is open over the page, and hands the keyboard back to its button.
  bar.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !state.docked || !state.expanded) return;
    dispatch({ type: 'toggle' });
    toggle.focus();
  });

  paint(null);
  return {
    get state() { return state; },
    dispatch,
    measure,
    update(changedCount) {
      badge.update(changedCount);
      reset.setAvailable(changedCount > 0);
      // The docked line is one line taller when the LA note shows, so the tabs follow it.
      if (state.docked && !state.expanded) paint(state);
    },
  };
}
