// A stand-in for the Leaflet calls map.js makes. It draws nothing, but records each map and
// layer so tests can read the fill colors and hover cards a panel would show.

import { cardText } from '../../frontend/shared/hover-card.js';

/** Every map created, in order. Each is { container, layers, fits, pans }, counting fitBounds and panTo calls. */
export const maps = [];

function layer(fields) {
  return {
    ...fields,
    addTo(target) {
      target.layers.add(this);
      return this;
    },
  };
}

export function map(container) {
  const created = {
    container,
    layers: new Set(),
    fits: 0,
    fitBounds() { this.fits += 1; },
    pans: 0,
    panTo() { this.pans += 1; },
    invalidateSize() {},
    removeLayer(old) { this.layers.delete(old); },
  };
  maps.push(created);
  return created;
}

export function tileLayer(url) {
  return layer({ url, setUrl(next) { this.url = next; } });
}

/**
 * Runs the style and onEachFeature options for every feature, keeping { feature, style, card,
 * tooltip, handlers, front }: card is the hover card model map.js gives the area, tooltip that card
 * as the one line of text a reader gets, and handlers.click() stands in for a click on the area.
 */
export function geoJSON(data, options = {}) {
  const features = Array.isArray(data) ? data : data.features;
  const drawn = features.map((feature) => {
    const item = { feature, style: null, card: null, tooltip: null, handlers: {}, front: false };
    options.onEachFeature?.(feature, {
      get hoverCard() { return item.card; },
      set hoverCard(card) {
        item.card = card;
        item.tooltip = cardText(card);
      },
      on(type, handler) { item.handlers[type] = handler; },
      bringToFront() { item.front = true; },
      getBounds: () => ({ getCenter: () => [0, 0] }),
    });
    item.style = typeof options.style === 'function' ? options.style(feature) : options.style;
    return item;
  });
  return layer({ interactive: Boolean(options.onEachFeature), features: drawn });
}
