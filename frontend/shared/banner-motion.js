// The banner's motion. While the pointer is anywhere on the banner, the county map drifts against it
// (a parallax) and the county under it stands out. Each of the cities' emblems moves only when the
// pointer is on it or near it, shifting and swivelling toward it (base.css), most sensitively near
// the emblem's centre, and settles back as the pointer moves away. All follow the pointer in the same animation frame and ease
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
 * An SVG element has no offsets, so the map's comes from its box on screen; it only shifts, a few pixels.
 */
export function layoutBox(element, banner, bannerBox) {
  if (element.offsetWidth === undefined) return element.getBoundingClientRect();
  let left = bannerBox.left + banner.clientLeft;
  let top = bannerBox.top + banner.clientTop;
  for (let node = element; node && node !== banner; node = node.offsetParent) {
    left += node.offsetLeft;
    top += node.offsetTop;
  }
  return { left, top, width: element.offsetWidth, height: element.offsetHeight };
}

/**
 * The county outline under a point on screen, or null. The point is mapped into the map's own
 * coordinates, its turn and the parallax shift included, and tested against each county's shape.
 */
export function countyAt(svg, clientX, clientY) {
  const matrix = svg.getScreenCTM?.();
  if (!matrix || typeof DOMPoint !== 'function') return null;
  const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
  return [...svg.querySelectorAll('path')].find((path) => path.isPointInFill?.(point)) ?? null;
}

/**
 * Sets the banner's motion up. It writes the pointer's offset to --parallax-x and --parallax-y on the
 * county map (from the map's middle, across the banner) and on each emblem (emblemOffset), which
 * base.css turns into each one's movement, and marks the county under the pointer `is-hovered`.
 * Leaving the banner puts everything back.
 */
export function setUpBannerMotion(banner) {
  const hovering = window.matchMedia?.('(hover: hover) and (pointer: fine)');
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const outlines = banner.querySelector('#countyOutlines');
  let pointer = null;
  let frame = null;
  let hovered = null;

  function highlight(county) {
    if (county === hovered) return;
    hovered?.classList.remove('is-hovered');
    county?.classList.add('is-hovered');
    hovered = county;
  }

  // The emblems are added after the banner is drawn, so they are looked up when they move.
  const emblems = () => [...banner.querySelectorAll('.banner-emblems img')];
  const layers = () => [outlines, ...emblems()].filter(Boolean);

  function shift(layer, x, y) {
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
        const map = layoutBox(outlines, banner, box);
        const offset = pointerOffset(box, pointer.x, pointer.y, { x: map.left + map.width / 2, y: map.top + map.height / 2 });
        shift(outlines, offset.x, offset.y);
      }
      for (const emblem of emblems()) {
        const offset = emblemOffset(layoutBox(emblem, banner, box), pointer.x, pointer.y);
        shift(emblem, offset.x, offset.y);
      }
    }
    highlight(countyAt(outlines, pointer.x, pointer.y));
  }

  banner.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' || hovering?.matches === false) return;
    pointer = { x: event.clientX, y: event.clientY };
    frame ??= requestAnimationFrame(update);
  });
  banner.addEventListener('pointerleave', () => {
    pointer = null;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    for (const layer of layers()) shift(layer, 0, 0);
    highlight(null);
  });
  return { update: () => update() };
}
