// The banner's motion: as the pointer crosses the banner, the county map and each of the cities'
// emblems move in their own way (a parallax: base.css says how each shifts, swivels or turns), each
// answering where the pointer is from its own middle, and the county under the pointer stands out. All
// follow the pointer in the same animation frame and ease out over the same time, so they stay in step.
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

/**
 * An element's middle on screen as laid out, before its own shift or turn, from its place inside the
 * banner: offsetLeft and offsetTop ignore transforms, so the parallax does not feed back into itself.
 * An SVG element has no offsets, so the map's comes from its box on screen; it only shifts, a few pixels.
 */
export function layoutCentre(element, banner, bannerBox) {
  if (element.offsetWidth === undefined) {
    const box = element.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }
  let x = element.offsetWidth / 2;
  let y = element.offsetHeight / 2;
  for (let node = element; node && node !== banner; node = node.offsetParent) {
    x += node.offsetLeft;
    y += node.offsetTop;
  }
  return { x: bannerBox.left + banner.clientLeft + x, y: bannerBox.top + banner.clientTop + y };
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
 * Sets the banner's motion up. It writes the pointer's offset from each layer (the county map and each
 * emblem) to --parallax-x and --parallax-y on that layer, which base.css turns into its movement, and
 * marks the county under the pointer `is-hovered`. Leaving the banner puts everything back.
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

  // The emblems are added after the banner is drawn, so the layers are looked up when they move.
  const layers = () => [outlines, ...banner.querySelectorAll('.banner-emblems img')].filter(Boolean);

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
      for (const layer of layers()) {
        const offset = pointerOffset(box, pointer.x, pointer.y, layoutCentre(layer, banner, box));
        shift(layer, offset.x, offset.y);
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
