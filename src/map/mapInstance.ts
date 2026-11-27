import type maplibregl from 'maplibre-gl';

// Shared handle so UI chrome (top bar) can drive the map without prop drilling.
export const mapRef: { current: maplibregl.Map | null } = { current: null };

// Sibling components mount before the map exists; this lets them subscribe
// to "map is ready" instead of racing the map init effect.
const readyListeners = new Set<() => void>();

export function onMapReady(cb: () => void): void {
  if (mapRef.current) cb();
  else readyListeners.add(cb);
}

export function emitMapReady(): void {
  readyListeners.forEach((cb) => cb());
  readyListeners.clear();
}
