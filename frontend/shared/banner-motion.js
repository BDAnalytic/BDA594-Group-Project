// The banner's motion. While the pointer is anywhere on the banner, the county map drifts against it
// (a parallax) and the county under it stands out. Each of the cities' emblems moves only when the
// pointer is on it or near it, shifting and swivelling toward it (base.css), most sensitively near
// the emblem's centre, and settles back as the pointer moves away. A change toward the pointer eases
// out (quick to start, slow to settle); a return to rest, when the pointer leaves the banner or moves
// out of an emblem's reach, eases in (slow to start, quick to land), marked `is-returning`. All follow the pointer in the same animation frame and ease
// out over the same time, so they stay in step.
// Only a mouse or other hovering pointer drives it; with reduced motion asked for, the layers stay
// still and only the county highlight shows.

/**
 * How far the pointer is from a point, as a share of half the box: -1 at half the box's width (or
 * height) to the left (or above), 1 at the same distance the other way, and no further. The point is
 * the box's middle unless given.
 */
export function pointerOffset(box, clientX, clientY, centre = { x: box.left + box.width / 2, y: box.top + box.height / 2 }) {
  const clamp = (value) => Math.min(Math.max(value, -1), 1);
  return {
    x: clamp((clientX - centre.x) / (box.width / 2 || 1)),
    y: clamp((clientY - centre.y) / (box.height / 2 || 1)),
  };
}

/** How far past an emblem's edge the pointer still moves it, in pixels; it eases off over this reach. */
export const EMBLEM_REACH = 48;

/**
 * The pointer's offset from an emblem: -1 to 1 across the emblem itself, changing fastest near its
 * middle and levelling off toward its edges (an ease-out curve, 1 - (1 - t)²), so the emblem is most
 * sensitive at its centre. It is at full strength while the pointer is on the emblem and fades to
 * nothing EMBLEM_REACH pixels past its edge, so a far pointer leaves it still and nothing jumps as the
 * pointer comes near.
 */
export function emblemOffset(box, clientX, clientY, reach = EMBLEM_REACH) {
  const curve = (t) => Math.sign(t) * (1 - (1 - Math.abs(t)) ** 2);
  const linear = pointerOffset(box, clientX, clientY);
  const x = curve(linear.x);
  const y = curve(linear.y);
  const outside = Math.hypot(
    Math.max(Math.abs(clientX - (box.left + box.width / 2)) - box.width / 2, 0),
    Math.max(Math.abs(clientY - (box.top + box.height / 2)) - box.height / 2, 0),
  );
  const strength = Math.max(1 - outside / reach, 0);
  return { x: x * strength, y: y * strength };
}

/**
 * An element's box on screen as laid out, before its own shift or turn, from its place inside the
 * banner: offsetLeft and offsetTop ignore transforms, so the motion does not feed back into itself.
 */
export function layoutBox(element, banner, bannerBox) {
  let left = bannerBox.left + banner.clientLeft;
  let top = bannerBox.top + banner.clientTop;
  for (let node = element; node && node !== banner; node = node.offsetParent) {
    left += node.offsetLeft;
    top += node.offsetTop;
  }
  return { left, top, width: element.offsetWidth, height: element.offsetHeight };
}

/**
 * The county outline under a point on screen, or null. It asks the browser for everything at the point,
 * text and buttons above the map included, so the map's 3D tilt and shift count exactly as drawn
 * (getScreenCTM leaves out the perspective). base.css lets each county's shape take the test.
 */
export function countyAt(svg, clientX, clientY) {
  const found = svg.ownerDocument.elementsFromPoint?.(clientX, clientY) ?? [];
  return found.find((element) => element.parentNode === svg && element.localName === 'path') ?? null;
}

/**
 * Sets the banner's motion up. It writes the pointer's offset to --parallax-x and --parallax-y on the
 * county map (from the banner's middle, which the map's own tilt does not move) and on each emblem
 * (emblemOffset), which
 * base.css turns into each one's movement, and marks the county under the pointer `is-hovered`.
 * Leaving the banner puts everything back, easing in.
 */
export function setUpBannerMotion(banner) {
  const hovering = window.matchMedia?.('(hover: hover) and (pointer: fine)');
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const outlines = banner.querySelector('#countyOutlines');
  // While the layers are still moving, the county under a still pointer can change, so the highlight
  // keeps being checked each frame for one transition time after the pointer last moved.
  const settleMs = parseFloat(window.getComputedStyle?.(banner)?.getPropertyValue?.('--motion-banner')) || 450;
  let pointer = null;
  let frame = null;
  let hovered = null;
  let movedAt = 0;

  // A county the pointer moves on from fades as the next one brightens; one left behind as the pointer
  // leaves the banner fades back easing in, like the layers.
  function highlight(county, returning = false) {
    if (county === hovered) return;
    hovered?.classList.toggle('is-returning', returning);
    hovered?.classList.remove('is-hovered');
    county?.classList.remove('is-returning');
    county?.classList.add('is-hovered');
    hovered = county;
  }

  // The emblems are added after the banner is drawn, so they are looked up when they move.
  const emblems = () => [...banner.querySelectorAll('.banner-emblems img')];
  const layers = () => [outlines, ...emblems()].filter(Boolean);

  // A layer going back to rest eases in; one following the pointer eases out.
  function shift(layer, x, y, returning = false) {
    layer.classList.toggle('is-returning', returning);
    layer.style.setProperty('--parallax-x', x.toFixed(3));
    layer.style.setProperty('--parallax-y', y.toFixed(3));
  }

  // One update a frame, however often the pointer moves: every layer and the highlight together.
  function update() {
    frame = null;
    if (!pointer) return;
    if (!reduceMotion?.matches) {
      const box = banner.getBoundingClientRect();
      if (outlines) {
        const offset = pointerOffset(box, pointer.x, pointer.y);
        shift(outlines, offset.x, offset.y);
      }
      for (const emblem of emblems()) {
        const offset = emblemOffset(layoutBox(emblem, banner, box), pointer.x, pointer.y);
        shift(emblem, offset.x, offset.y, offset.x === 0 && offset.y === 0);
      }
    }
    highlight(countyAt(outlines, pointer.x, pointer.y));
    if (!reduceMotion?.matches && performance.now() - movedAt < settleMs) frame = requestAnimationFrame(update);
  }

  banner.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' || hovering?.matches === false) return;
    pointer = { x: event.clientX, y: event.clientY };
    movedAt = performance.now();
    frame ??= requestAnimationFrame(update);
  });
  banner.addEventListener('pointerleave', () => {
    pointer = null;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    for (const layer of layers()) shift(layer, 0, 0, true);
    highlight(null, true);
  });
  return { update: () => update() };
}
