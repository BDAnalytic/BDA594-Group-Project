// Section navigation for a long page: a table of contents that marks the section being read, a
// section picker for narrow screens, and jumps by link, picker or address that land clear of the
// sticky picker. The About page uses it; any page whose sections have ids can.
//
// The page supplies the markup: a <nav> holding one link per section (href="#id"), a <select> with
// one option per section inside a box that sticks to the top on narrow screens, and the sections
// themselves. The stylesheet shows the picker in place of the table of contents once this module
// adds `has-picker` to the layout, and gives the sections `scroll-margin-top:
// var(--picker-clearance, …)` so a jump leaves the heading below the picker.

/**
 * Wires a page's section navigation.
 * - `layout`: the element that gets the `has-picker` class once the picker can navigate.
 * - `toc`: the table of contents, holding one link per section.
 * - `picker`: the <select> with one option per section; `pickerBoxSelector` finds its sticky box.
 * - `sections`: every section element on the page; `sectionIds`: the ids to navigate, in order.
 *   Sections with other ids, or repeating one, are removed.
 * - `revealGap`: the space, in pixels, left between the sticky picker and a section jumped to.
 * All state lives in this call, so a page, or a test, can set up a fresh one.
 */
export function setUpSectionNav({
  layout, toc, picker, sections: allSections, sectionIds, pickerBoxSelector = '.about-picker', revealGap = 8,
}) {
  /** The picker's sticky box, or null when the page has none. */
  const pickerBox = () => picker.closest(pickerBoxSelector);
  /** Marks one section current in the table of contents and the picker. */
  function markCurrent(id) {
    for (const link of toc.querySelectorAll('a')) {
      if (link.getAttribute('href') === `#${id}`) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
    picker.value = id;
  }

  /** The decoded URL fragment, or an empty string when it is malformed. */
  function hashId() {
    try {
      return decodeURIComponent(window.location.hash.slice(1));
    } catch {
      // A stray "%" in the hash is not a section name.
      return '';
    }
  }

  /** The section named by the URL hash, or the first section when the hash names none or is malformed. */
  function hashSection(sectionIds) {
    const id = hashId();
    return sectionIds.includes(id) ? id : sectionIds[0];
  }

  /**
   * Keeps the first control for each section and removes, with a warning, any control that repeats
   * an earlier one or points to no section. `targetOf` returns the section id a control points to,
   * or null when it points to none; `describe` names the control's target in the warning.
   */
  function pruneControls(controls, { label, targetOf, describe, remove }, sectionIds) {
    const kept = new Set();
    for (const control of controls) {
      const id = targetOf(control);
      if (sectionIds.includes(id) && !kept.has(id)) {
        kept.add(id);
        continue;
      }
      const reason = sectionIds.includes(id) ? 'repeats an earlier one' : 'has no section';
      console.warn(`The ${label} for ${describe(control)} ${reason} and is left out`);
      remove(control);
    }
  }

  /** The section id a link's fragment names, or null for any href that is not a fragment. */
  function fragmentTarget(link) {
    const href = link.getAttribute('href') ?? '';
    return href.startsWith('#') ? href.slice(1) : null;
  }

  /** Removes a table-of-contents link, and its list item when no other link is left in it. */
  function removeTocLink(link) {
    const item = link.closest('li');
    link.remove();
    if (item && !item.querySelector('a')) item.remove();
  }

  /**
   * Leaves one table-of-contents link and one picker option per section. Every link in the table of
   * contents is inspected, so one that would leave the page, such as "motivation" without its "#",
   * is removed too.
   */
  function pruneNavigation(sectionIds) {
    pruneControls([...toc.querySelectorAll('a')], {
      label: 'table-of-contents link',
      targetOf: fragmentTarget,
      describe: (link) => link.getAttribute('href') ?? '(no href)',
      remove: removeTocLink,
    }, sectionIds);
    pruneControls([...picker.options], {
      label: 'section picker option',
      targetOf: (option) => option.value,
      describe: (option) => `#${option.value}`,
      remove: (option) => option.remove(),
    }, sectionIds);
  }

  /**
   * Gives every section one table-of-contents link and one picker option, in section order, so both
   * controls can always mark the current section. A missing control is rebuilt, with a warning, and
   * labelled from the section's other control or, failing that, its heading.
   */
  function restoreNavigation(sections) {
    const linkFor = (id) => [...toc.querySelectorAll('a')].find((link) => fragmentTarget(link) === id);
    const optionFor = (id) => [...picker.options].find((option) => option.value === id);
    const list = toc.querySelector('ol') ?? toc;

    for (const section of sections) {
      const { id } = section;
      const labelSource = linkFor(id) ?? optionFor(id) ?? section.querySelector('h2');
      const label = labelSource?.textContent.trim() || id;

      let link = linkFor(id);
      if (!link) {
        console.warn(`The table-of-contents link for #${id} was missing and is restored`);
        link = document.createElement('a');
        link.setAttribute('href', `#${id}`);
        link.textContent = label;
        document.createElement('li').append(link);
      }
      list.append(link.closest('li') ?? link);

      let option = optionFor(id);
      if (!option) {
        console.warn(`The section picker option for #${id} was missing and is restored`);
        option = document.createElement('option');
        option.value = id;
        option.textContent = label;
      }
      picker.append(option);
    }
  }

  // How far below a section's anchor position its top may sit and still count as reached, which
  // absorbs fractional scroll positions.
  const ACTIVATION_SLACK = 8;

  /**
   * The activation line, in pixels from the viewport top: where an anchor jump leaves a section's top
   * (its scroll-margin-top, which differs between the desktop and mobile layouts) plus the slack.
   * Kept between 1 and the viewport height so the observer's band above it always fits.
   */
  function activationLine(sections) {
    const anchorOffset = parseFloat(window.getComputedStyle(sections[0]).scrollMarginTop) || 0;
    return Math.max(1, Math.min(anchorOffset + ACTIVATION_SLACK, window.innerHeight));
  }

  /** How far the page can scroll, in pixels; zero or less when it fits the viewport. */
  const scrollableDistance = () => document.documentElement.scrollHeight - window.innerHeight;

  /**
   * Whether a scrollable page is scrolled to its end. One pixel is allowed for fractional scrolling,
   * but the unscrolled top never counts.
   */
  function isAtPageBottom() {
    const maxScroll = scrollableDistance();
    return maxScroll > 0 && window.scrollY > 0 && window.scrollY >= maxScroll - 1;
  }

  // The section the reader last asked for, by link, picker or address, while the jump to it lasts.
  // `reachedBottom` records that the jump ended at the bottom of the page.
  const jump = { target: null, reachedBottom: false };

  function startJump(id) {
    jump.target = id;
    jump.reachedBottom = false;
  }

  function endJump() {
    jump.target = null;
    jump.reachedBottom = false;
  }

  const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

  // Where those keys act on the control itself instead of scrolling the page.
  const KEY_CONSUMERS = 'input, select, textarea, button, [contenteditable]';

  /**
   * Whether input means the reader is scrolling the page: a wheel turn, a touch drag, a press on the
   * page's own scrollbar (which targets the root element), or a scroll key outside a form control.
   * Other keys and presses, such as Shift or a tap on a button, leave a jump alone.
   */
  function takesOverScrolling(event) {
    if (event.type === 'keydown') return SCROLL_KEYS.has(event.key) && !event.target.closest?.(KEY_CONSUMERS);
    if (event.type === 'pointerdown') return event.target === document.documentElement;
    return true;
  }

  /** Whether a click follows a link in this page: an uncanceled primary click with no modifier key. */
  const isPlainActivation = (event) => !event.defaultPrevented && event.button === 0
    && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

  /**
   * Ends a jump once it is over: when its target reaches the activation line above the bottom, when
   * scrolling stops anywhere above the bottom (an interrupted jump), or when the reader scrolls away
   * from the bottom the jump ended at.
   */
  function settleJump(lastReachedId, atBottom, scrollEnded) {
    if (!jump.target) return;
    if (atBottom) jump.reachedBottom = true;
    else if (scrollEnded || jump.reachedBottom || lastReachedId === jump.target) endJump();
  }

  /**
   * The current section: the last one whose top is at or above the activation line, so a section
   * reached by an anchor jump is current even while the end of the previous section is still on screen.
   * At the bottom of a scrollable page, sections after that one can never reach the line, though they
   * are all on screen. There the target of a jump that ended at the bottom wins if it is one of them;
   * otherwise, as after the reader scrolls there, the last section does. A page that fits the
   * viewport cannot scroll, so it keeps the hash target, or the first section when the hash names none.
   * Each call also ends a jump that is over; `scrollEnded` says the call follows a scrollend event.
   */
  function currentSectionId(sections, scrollEnded = false) {
    if (scrollableDistance() <= 0) return hashSection(sections.map((section) => section.id));
    const line = activationLine(sections);
    const reached = sections.filter((section) => section.getBoundingClientRect().top <= line);
    const lastReached = reached.at(-1) ?? sections[0];
    const atBottom = isAtPageBottom();
    settleJump(lastReached.id, atBottom, scrollEnded);
    if (!atBottom) return lastReached.id;
    const onScreen = sections.slice(sections.indexOf(lastReached));
    const jumpedTo = onScreen.find((section) => section.id === jump.target);
    return (jumpedTo ?? sections.at(-1)).id;
  }

  /**
   * Follows the reader down the page with `currentSectionId`. The observer watches the one-pixel band
   * that ends at the activation line. A section's top enters the band exactly when it reaches the line,
   * so the observer fires at that moment, as well as when a section's bottom leaves the band. It is
   * rebuilt when a resize moves the line. A fast jump can carry the line from one gap between sections
   * to another, and reaching the bottom of the page can cross nothing, so scrolling also rechecks the
   * current section, at most once per animation frame, and scrollend rechecks it once scrolling stops,
   * ending any jump that stopped above the bottom. A resize can change the page height, and with it
   * whether the page is at the bottom, so every resize rechecks it too. A change in the picker's
   * clearance, which moves the activation line with no window resize, does the same through
   * `refreshScrollTracking`. Input that scrolls the page (see `takesOverScrolling`) ends any jump in
   * progress, because the reader has taken over.
   */
  function watchScroll(sections) {
    const onChange = () => markCurrent(currentSectionId(sections));
    window.addEventListener('scrollend', () => markCurrent(currentSectionId(sections, true)));

    for (const type of ['wheel', 'touchmove', 'pointerdown', 'keydown']) {
      window.addEventListener(type, (event) => {
        if (takesOverScrolling(event)) endJump();
      }, { passive: true });
    }

    let frameRequested = false;
    window.addEventListener('scroll', () => {
      if (frameRequested) return;
      frameRequested = true;
      window.requestAnimationFrame(() => {
        frameRequested = false;
        onChange();
      });
    }, { passive: true });

    let observer = null;
    let margin = '';
    const observe = () => {
      const line = activationLine(sections);
      const nextMargin = `-${line - 1}px 0px -${window.innerHeight - line}px 0px`;
      if (nextMargin === margin) return;
      margin = nextMargin;
      observer?.disconnect();
      observer = new window.IntersectionObserver(onChange, { rootMargin: margin });
      for (const section of sections) observer.observe(section);
    };
    observe();
    refreshScrollTracking = () => {
      observe();
      onChange();
    };
    window.addEventListener('resize', refreshScrollTracking);
  }

  // Rebuilds the scroll-tracking observer when its activation line has moved, and rechecks the
  // current section. Set by watchScroll; until then, and without scroll tracking, it does nothing.
  let refreshScrollTracking = () => {};

  /**
   * Starts a jump to a picked section through its URL fragment. When the address already holds that
   * fragment, assigning it again does nothing, so the section is scrolled to directly where the
   * browser supports it. Either way the picked section is marked current.
   */
  function goToSection(id, sections) {
    updatePickerClearance();
    startJump(id);
    if (window.location.hash === `#${id}`) {
      const section = sections.find((candidate) => candidate.id === id);
      if (typeof section?.scrollIntoView === 'function') section.scrollIntoView();
    } else {
      window.location.hash = `#${id}`;
    }
    markCurrent(id);
  }

  /**
   * Sets --picker-clearance, the sections' narrow-screen scroll margin, to the sticky picker's
   * measured height plus revealGap, so a jump to a section, by its fragment or by scrollIntoView,
   * leaves the heading below the picker however tall larger text makes it. A hidden picker, as on
   * wide screens, measures 0 and changes nothing; without JavaScript the stylesheet's 96 px applies.
   * When the value changes, scroll tracking refreshes, because the activation line follows it.
   */
  function updatePickerClearance() {
    const height = pickerBox()?.getBoundingClientRect().height ?? 0;
    if (height <= 0) return;
    const clearance = `${Math.ceil(height) + revealGap}px`;
    const root = document.documentElement;
    if (root.style.getPropertyValue('--picker-clearance') === clearance) return;
    root.style.setProperty('--picker-clearance', clearance);
    refreshScrollTracking();
  }

  /** Keeps --picker-clearance current: on resize, when the picker itself changes size, and once the fonts load. */
  function trackPickerClearance() {
    updatePickerClearance();
    window.addEventListener('resize', updatePickerClearance);
    const box = pickerBox();
    if (box && 'ResizeObserver' in window) new window.ResizeObserver(updatePickerClearance).observe(box);
    document.fonts?.ready?.then(updatePickerClearance);
  }

  /**
   * Keeps the first section element for each valid id and removes the rest: repeats of an earlier id
   * and sections without one, which validation has already reported. Returns the kept sections in order.
   */
  function keepValidSections(sectionIds) {
    const sections = sectionIds.map((id) => allSections.find((section) => section.id === id));
    for (const section of allSections) {
      if (!sections.includes(section)) section.remove();
    }
    return sections;
  }

  // How long after arriving a page may still be settling: fonts, fetched figures, drawn diagrams.
  const LANDING_MS = 4000;

  /**
   * Holds an arrival by address on its section while the page settles. The browser jumps to the
   * fragment as soon as the section exists, but web fonts, fetched numbers and drawn diagrams above
   * it then change its position, most of all on a phone, and can leave its heading under the sticky
   * picker. Each time the page's height changes in the first few seconds, the section is scrolled
   * to again. It stops for good the moment the reader scrolls, so it never fights them.
   */
  function keepLanding(section) {
    if (!section || typeof section.scrollIntoView !== 'function' || !('ResizeObserver' in window)) return;
    let done = false;
    const observer = new window.ResizeObserver(() => {
      if (done) return;
      updatePickerClearance();
      section.scrollIntoView({ behavior: 'instant' });
      markCurrent(section.id);
    });
    const stop = () => {
      done = true;
      observer.disconnect();
    };
    for (const type of ['wheel', 'touchmove', 'pointerdown', 'keydown']) {
      window.addEventListener(type, (event) => { if (takesOverScrolling(event)) stop(); }, { passive: true, once: false });
    }
    window.addEventListener('hashchange', stop);
    window.setTimeout(stop, LANDING_MS);
    observer.observe(document.body);
  }

  /**
   * Wires the table of contents and picker to the given section ids, the first section of each id.
   * Narrow screens show the table of contents until the picker can navigate, then swap in the picker.
   */
  function setUpNavigation(sectionIds) {
    const sections = keepValidSections(sectionIds);
    pruneNavigation(sectionIds);
    restoreNavigation(sections);
    picker.addEventListener('change', () => goToSection(picker.value, sections));
    layout.classList.add('has-picker');
    trackPickerClearance();
    const tracksScroll = 'IntersectionObserver' in window && sections.length > 0;

    const markFromViewport = () => markCurrent(tracksScroll ? currentSectionId(sections) : hashSection(sectionIds));

    // Picking a section or clicking its contents link starts a jump before the hash changes, so a
    // hashchange naming the jump's target is the page's own navigation. Any other hashchange, such as
    // Back or Forward restoring an earlier position, ends the jump and lets the viewport decide;
    // without scroll tracking, the hash target or the first section is marked.
    window.addEventListener('hashchange', () => {
      const id = hashId();
      if (sectionIds.includes(id) && jump.target === id) {
        markCurrent(id);
        return;
      }
      endJump();
      markFromViewport();
    });

    // On load the browser jumps to the section the hash names, if any.
    if (sectionIds.includes(hashId())) {
      startJump(hashId());
      markCurrent(hashId());
      keepLanding(sections.find((section) => section.id === hashId()));
    } else {
      markFromViewport();
    }

    // A contents link whose fragment is already in the address fires no hashchange, so its click
    // starts the jump. The browser still follows the link as usual; a modified or canceled click,
    // such as one that opens a new tab, leaves this page alone.
    toc.addEventListener('click', (event) => {
      if (!isPlainActivation(event)) return;
      const link = event.target.closest('a');
      const id = link && fragmentTarget(link);
      if (!sectionIds.includes(id)) return;
      startJump(id);
      markCurrent(id);
    });
    if (tracksScroll) watchScroll(sections);
  }

  setUpNavigation(sectionIds);
}
