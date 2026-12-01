import { registerHooks } from 'node:module';

// Swaps the Leaflet CDN import for a recording stub, and any other CDN import for an empty
// module, so the page loads without a network.
const LEAFLET_STUB = new URL('./leaflet-stub.js', import.meta.url).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('https://unpkg.com/leaflet')) return { url: LEAFLET_STUB, shortCircuit: true };
    if (specifier.startsWith('https://')) return { url: 'data:text/javascript,', shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
