// A stand-in for the Leaflet calls map.js makes. It draws nothing, but records each map and
// layer so tests can read the fill colors and tooltips a panel would show.

/** Every map created, in order. Each is { container, layers, fits }, where fits counts fitBounds calls. */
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
    invalidateSize() {},
    removeLayer(old) { this.layers.delete(old); },
  };
  maps.push(created);
  return created;
}

export function tileLayer(url) {
  return layer({ url, setUrl(next) { this.url = next; } });
}

/** Runs the style and onEachFeature options for every feature, keeping { feature, style, tooltip }. */
export function geoJSON(data, options = {}) {
  const features = Array.isArray(data) ? data : data.features;
  const drawn = features.map((feature) => {
    let tooltip = null;
    options.onEachFeature?.(feature, { bindTooltip(text) { tooltip = text; } });
    const style = typeof options.style === 'function' ? options.style(feature) : options.style;
    return { feature, style, tooltip };
  });
  return layer({ interactive: Boolean(options.onEachFeature), features: drawn });
}
