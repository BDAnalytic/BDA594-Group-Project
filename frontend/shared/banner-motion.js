// The banner's motion. While the pointer is on the banner, the walls of the ice hole shift as if the
// pointer were the reader's eye, and the county under it stands out. The county map drifts against the
// pointer and tilts its near side toward the reader, so the county under the pointer looms larger;
// it moves fully while the pointer is over the map and fades out past the map's edge. Each of the cities' emblems moves only when the pointer is on it or near
// it, shifting and swivelling toward it (base.css), most sensitively near the emblem's centre; as the
// pointer nears an emblem, the map settles back and the county highlight goes out, so only the emblem
// moves. A change toward the pointer eases out (quick to start, slow to settle); a return to rest eases
// in (slow to start, quick to land), marked `is-returning`. All follow the pointer in the same
// animation frame and take the same time, so they stay in step. Only a mouse or other hovering pointer
// drives it; with reduced motion asked for, nothing moves and only the county highlight shows.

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
  const strength = nearness(box, clientX, clientY, reach);
  return { x: curve(linear.x) * strength, y: curve(linear.y) * strength };
}

/** How far past the map's edge the pointer still moves it, in pixels; it eases off over this reach. */
export const MAP_REACH = 160;

/** How near the pointer is to a box: 1 on it, falling to 0 at `reach` pixels past its edge. */
export function nearness(box, clientX, clientY, reach) {
  const outside = Math.hypot(
    Math.max(Math.abs(clientX - (box.left + box.width / 2)) - box.width / 2, 0),
    Math.max(Math.abs(clientY - (box.top + box.height / 2)) - box.height / 2, 0),
  );
  return Math.max(1 - outside / reach, 0);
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
 * The part of the county map the reader sees, as laid out before its shift and tilt: its own box from
 * its computed place inside the banner (computed sizes leave transforms out), cut to the banner, which
 * hides the rest. Without a layout to read, the whole banner.
 */
export function mapArea(map, banner, bannerBox) {
  const style = window.getComputedStyle?.(map);
  const [left, bottom, width, height] = ['left', 'bottom', 'width', 'height'].map((name) => parseFloat(style?.[name]));
  if (![left, bottom, width, height].every(Number.isFinite)) return bannerBox;
  const insideLeft = bannerBox.left + banner.clientLeft;
  const insideBottom = bannerBox.top + banner.clientTop + banner.clientHeight;
  const area = {
    left: Math.max(insideLeft + left, bannerBox.left),
    top: Math.max(insideBottom - bottom - height, bannerBox.top),
    right: Math.min(insideLeft + left + width, bannerBox.left + bannerBox.width),
    bottom: Math.min(insideBottom - bottom, bannerBox.top + bannerBox.height),
  };
  return { left: area.left, top: area.top, width: area.right - area.left, height: area.bottom - area.top };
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
 * Sets the banner's motion up. It writes the pointer's offset from the banner's middle to --eye-x and
 * --eye-y on the banner (the ice hole's walls). The county map gets the offset from the middle of the
 * part of it the reader sees (mapArea), in --parallax-x and --parallax-y, in full over the map, less past
 * its edge (MAP_REACH) and less near an emblem; each emblem gets its own (emblemOffset). base.css
 * turns these into each one's movement. The county under the pointer is marked `is-hovered`, unless
 * the pointer is on an emblem. Each emblem's shine, --shine, is how near the pointer is to it, and the
 * page button under the pointer gets the pointer's place on it in --glint-x and --glint-y, for its
 * hover light. Leaving the banner puts everything back, easing in.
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
  const emblems = () => [...banner.querySelectorAll('.banner-emblem')];
  const layers = () => [outlines, ...emblems()].filter(Boolean);

  // A layer going back to rest eases in; one following the pointer eases out. The banner's own pair is
  // the reader's eye, for the walls.
  function shift(layer, x, y, returning = false, names = ['--parallax-x', '--parallax-y']) {
    layer.classList.toggle('is-returning', returning);
    layer.style.setProperty(names[0], x.toFixed(3));
    layer.style.setProperty(names[1], y.toFixed(3));
  }
  const look = (x, y, returning) => shift(banner, x, y, returning, ['--eye-x', '--eye-y']);

  // One update a frame, however often the pointer moves: every layer and the highlight together.
  function update() {
    frame = null;
    if (!pointer) return;
    const box = banner.getBoundingClientRect();
    const boxes = emblems().map((emblem) => [emblem, layoutBox(emblem, banner, box)]);
    // How near the pointer is to the nearest emblem: the map gives way to it.
    const near = Math.max(0, ...boxes.map(([, emblemBox]) => nearness(emblemBox, pointer.x, pointer.y, EMBLEM_REACH)));
    if (!reduceMotion?.matches) {
      const eye = pointerOffset(box, pointer.x, pointer.y);
      look(eye.x, eye.y, false);
      if (outlines) {
        // The map answers the pointer across the part of it the reader sees, fully while the pointer
        // is over it, and less past its edge or near an emblem.
        const area = mapArea(outlines, banner, box);
        const offset = pointerOffset(area, pointer.x, pointer.y);
        const strength = nearness(area, pointer.x, pointer.y, MAP_REACH) * (1 - near);
        shift(outlines, offset.x * strength, offset.y * strength, near > 0 || strength === 0);
      }
      for (const [emblem, emblemBox] of boxes) {
        const offset = emblemOffset(emblemBox, pointer.x, pointer.y);
        const shine = nearness(emblemBox, pointer.x, pointer.y, EMBLEM_REACH);
        shift(emblem, offset.x, offset.y, shine === 0);
        // The shine shows as the pointer comes near, and slides with the emblem's offset.
        emblem.style.setProperty('--shine', shine.toFixed(3));
      }
    }
    // A page button under the pointer lights where the pointer is on it.
    if (pointer.button) {
      const buttonBox = pointer.button.getBoundingClientRect();
      pointer.button.style.setProperty('--glint-x', `${Math.round(pointer.x - buttonBox.left)}px`);
      pointer.button.style.setProperty('--glint-y', `${Math.round(pointer.y - buttonBox.top)}px`);
    }
    if (near === 1) highlight(null, true);
    else highlight(countyAt(outlines, pointer.x, pointer.y));
    if (!reduceMotion?.matches && performance.now() - movedAt < settleMs) frame = requestAnimationFrame(update);
  }

  banner.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' || hovering?.matches === false) return;
    pointer = { x: event.clientX, y: event.clientY, button: event.target?.closest?.('.banner-cta') ?? null };
    movedAt = performance.now();
    frame ??= requestAnimationFrame(update);
  });
  banner.addEventListener('pointerleave', () => {
    pointer = null;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    for (const layer of layers()) shift(layer, 0, 0, true);
    for (const emblem of emblems()) emblem.style.setProperty('--shine', '0.000');
    look(0, 0, true);
    highlight(null, true);
  });
  return { update: () => update() };
}
