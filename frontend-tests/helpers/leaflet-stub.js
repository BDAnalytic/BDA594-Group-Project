// A stand-in for the Leaflet calls map.js makes. It draws nothing, but records each map and
// layer so tests can read the fill colors and tooltips a panel would show.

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
 * Runs the style and onEachFeature options for every feature, keeping { feature, style, tooltip,
 * handlers, front, opened }: handlers.click() stands in for a click on the area.
 */
export function geoJSON(data, options = {}) {
  const features = Array.isArray(data) ? data : data.features;
  const drawn = features.map((feature) => {
    const item = { feature, style: null, tooltip: null, handlers: {}, front: false, opened: false };
    options.onEachFeature?.(feature, {
      bindTooltip(text) { item.tooltip = text; },
      on(type, handler) { item.handlers[type] = handler; },
      bringToFront() { item.front = true; },
      openTooltip() { item.opened = true; },
      getBounds: () => ({ getCenter: () => [0, 0] }),
    });
    item.style = typeof options.style === 'function' ? options.style(feature) : options.style;
    return item;
  });
  return layer({ interactive: Boolean(options.onEachFeature), features: drawn });
}
