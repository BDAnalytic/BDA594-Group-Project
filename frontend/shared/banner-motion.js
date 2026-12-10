// The banner's motion: as the pointer crosses the banner, the cities' emblems and California's county
// outlines shift a little with it (a parallax, the emblems in front and the map behind), and the county
// under the pointer stands out. Both follow the pointer in the same animation frame and ease out over
// the same time (base.css), so they move as one. Only a mouse or other hovering pointer drives it; with
// reduced motion asked for, the layers stay still and only the county highlight shows.

/** How far the pointer is from the banner's middle, from -1 at the left or top edge to 1 at the other. */
export function pointerOffset(box, clientX, clientY) {
  const clamp = (value) => Math.min(Math.max(value, -1), 1);
  return {
    x: clamp((clientX - (box.left + box.width / 2)) / (box.width / 2 || 1)),
    y: clamp((clientY - (box.top + box.height / 2)) / (box.height / 2 || 1)),
  };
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
 * banner, which base.css turns into each layer's shift, and marks the county under the pointer
 * `is-hovered`. Leaving the banner puts everything back.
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

  function shift(x, y) {
    banner.style.setProperty('--parallax-x', x.toFixed(3));
    banner.style.setProperty('--parallax-y', y.toFixed(3));
  }

  // One update a frame, however often the pointer moves: the shift and the highlight together.
  function update() {
    frame = null;
    if (!pointer) return;
    const offset = pointerOffset(banner.getBoundingClientRect(), pointer.x, pointer.y);
    if (!reduceMotion?.matches) shift(offset.x, offset.y);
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
    shift(0, 0);
    highlight(null);
  });
  return { update: () => update() };
}
