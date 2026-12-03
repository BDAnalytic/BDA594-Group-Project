// Decorative outline maps: GeoJSON areas projected to SVG paths and drawn as strokes. The shared
// banner draws California's counties with it.

const SVG_NS = 'http://www.w3.org/2000/svg';
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const isPoint = (point) => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]);

// A shoelace sum this small relative to the products it adds up is floating-point error, not area.
const AREA_TOLERANCE = 1e-9;

/**
 * The area a ring of [x, y] points encloses (the shoelace formula). A closed ring, which repeats its
 * first point as its last, is normal and measures correctly. The result is 0 for degenerate
 * geometry: when every point is the same or all lie on one line. Coordinates are taken relative to
 * the ring's first point, so large values such as longitudes near -118 do not cancel into a spurious
 * remainder, and a remainder within AREA_TOLERANCE of the summed products' size counts as no area.
 */
function ringArea(ring) {
  const [originX, originY] = ring[0];
  let twiceArea = 0;
  let size = 0;
  ring.forEach(([x, y], index) => {
    const [nextX, nextY] = ring[(index + 1) % ring.length];
    const across = (x - originX) * (nextY - originY);
    const back = (nextX - originX) * (y - originY);
    twiceArea += across - back;
    size += Math.abs(across) + Math.abs(back);
  });
  return Math.abs(twiceArea) <= size * AREA_TOLERANCE ? 0 : Math.abs(twiceArea) / 2;
}

// A ring the backdrop can draw: well-formed points that enclose some area (a repeated closing point
// is fine). A degenerate ring, with every point the same or all on one line, even a diagonal one,
// encloses none within the tolerance and is dropped.
const isRing = (ring) => Array.isArray(ring) && ring.length > 2 && ring.every(isPoint) && ringArea(ring) > 0;

/**
 * The rings of a Polygon or MultiPolygon geometry, as arrays of [longitude, latitude] points.
 * Malformed rings, and rings that enclose no area, are dropped; any other geometry yields none.
 */
function ringsOf(geometry) {
  const coordinates = Array.isArray(geometry?.coordinates) ? geometry.coordinates : [];
  if (geometry.type === 'Polygon') return coordinates.filter(isRing);
  if (geometry.type === 'MultiPolygon') return coordinates.filter(Array.isArray).flat().filter(isRing);
  return [];
}

/** Each feature's drawable rings, leaving out features that have none. */
function outlineAreas(featureCollection) {
  const features = (featureCollection?.features ?? []).filter((feature) => isObject(feature?.geometry));
  return features.map((feature) => ringsOf(feature.geometry)).filter((rings) => rings.length);
}

/**
 * The longitude and latitude extent of a set of areas, or null when there are no points or they lie
 * on one horizontal or vertical line. Rings that enclose no area are already gone (see `isRing`).
 */
function outlineBounds(areas) {
  const points = areas.flat(2);
  if (!points.length) return null;
  const longitudes = points.map(([longitude]) => longitude);
  const latitudes = points.map(([, latitude]) => latitude);
  const bounds = {
    minLongitude: Math.min(...longitudes), maxLongitude: Math.max(...longitudes),
    minLatitude: Math.min(...latitudes), maxLatitude: Math.max(...latitudes),
  };
  const spansArea = bounds.maxLongitude > bounds.minLongitude && bounds.maxLatitude > bounds.minLatitude;
  return spansArea ? bounds : null;
}

// Backdrop units per degree of latitude, and the decimals each projected coordinate keeps.
const OUTLINE_SCALE = 1000;
const OUTLINE_DIGITS = 1;

/**
 * Projects outline areas the way the backdrop draws them: equirectangular, with longitude scaled by
 * the cosine of the middle latitude, OUTLINE_SCALE units per degree, every coordinate rounded to
 * OUTLINE_DIGITS decimals. A ring that no longer encloses any area once rounded is dropped, and so
 * is an area left with no ring. Returns `{ width, height, paths }` as the strings to draw, one path
 * per remaining area, or null when nothing drawable is left at that precision: no points, a width or
 * height that rounds to zero (as for a polygon a few metres across), or no ring with area.
 * `rotation` turns the map counterclockwise by that many degrees before it is fitted to its box.
 */
export function projectOutline(areas, rotation = 0) {
  const bounds = outlineBounds(areas);
  if (!bounds) return null;
  const { minLongitude, minLatitude, maxLatitude } = bounds;
  const stretch = Math.cos(((maxLatitude + minLatitude) / 2) * (Math.PI / 180));
  const [cos, sin] = [Math.cos(rotation * (Math.PI / 180)), Math.sin(rotation * (Math.PI / 180))];
  // Screen y points down, so this turn is counterclockwise as seen.
  const turn = ([x, y]) => (rotation ? [x * cos + y * sin, y * cos - x * sin] : [x, y]);
  const toPlane = ([longitude, latitude]) => turn([
    (longitude - minLongitude) * stretch * OUTLINE_SCALE,
    (maxLatitude - latitude) * OUTLINE_SCALE,
  ]);
  const planeAreas = areas.map((rings) => rings.map((ring) => ring.map(toPlane)));
  const xs = planeAreas.flat(2).map(([x]) => x);
  const ys = planeAreas.flat(2).map(([, y]) => y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const round = (value) => value.toFixed(OUTLINE_DIGITS);
  const width = round(Math.max(...xs) - left);
  const height = round(Math.max(...ys) - top);
  if (Number(width) <= 0 || Number(height) <= 0) return null;
  const project = ([x, y]) => [round(x - left), round(y - top)];
  const stillEnclosesArea = (ring) => ringArea(ring.map(([x, y]) => [Number(x), Number(y)])) > 0;
  const projectedAreas = planeAreas
    .map((rings) => rings.map((ring) => ring.map(project)).filter(stillEnclosesArea))
    .filter((rings) => rings.length);
  if (!projectedAreas.length) return null;
  const outline = (ring) => `M${ring.map((point) => point.join(',')).join('L')}Z`;
  return { width, height, paths: projectedAreas.map((rings) => rings.map(outline).join('')) };
}

/**
 * Draws a FeatureCollection's areas into `svg` as one path per area, strokes only, so nothing in it
 * reads as data. `fit` is the SVG preserveAspectRatio value and `rotation` is passed to
 * `projectOutline`. Empties the SVG and returns false when `projectOutline` finds the outline too
 * small to draw; returns true when it drew.
 */
export function drawOutline(svg, featureCollection, { fit = 'xMidYMid slice', rotation = 0 } = {}) {
  const projected = projectOutline(outlineAreas(featureCollection), rotation);
  if (!projected) {
    svg.replaceChildren();
    return false;
  }
  svg.setAttribute('viewBox', `0 0 ${projected.width} ${projected.height}`);
  svg.setAttribute('preserveAspectRatio', fit);
  svg.replaceChildren(...projected.paths.map((d) => {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    return path;
  }));
  return true;
}
