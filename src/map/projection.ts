import maplibregl from 'maplibre-gl';

/**
 * The custom 3D layer stores the map's default projection matrix every frame.
 * That matrix maps mercator world coordinates -> clip space, so we can project
 * any lng/lat/altitude point to screen pixels exactly the way the 3D scene sees
 * it (perspective-correct, works while tilted).
 */
export const projectionStore = {
  matrix: null as number[] | null,
  width: 0,
  height: 0,
};

export interface ScreenPoint {
  x: number;
  y: number;
}

export function projectToScreen(lng: number, lat: number, altitudeM: number): ScreenPoint | null {
  const { matrix, width, height } = projectionStore;
  if (!matrix || width === 0 || height === 0) return null;
  const mc = maplibregl.MercatorCoordinate.fromLngLat({ lng, lat }, altitudeM);
  const e = matrix; // column-major mat4
  const x = mc.x;
  const y = mc.y;
  const z = mc.z;
  const cx = e[0] * x + e[4] * y + e[8] * z + e[12];
  const cy = e[1] * x + e[5] * y + e[9] * z + e[13];
  const cw = e[3] * x + e[7] * y + e[11] * z + e[15];
  if (cw <= 0) return null;
  const ndcX = cx / cw;
  const ndcY = cy / cw;
  if (ndcX < -1.2 || ndcX > 1.2 || ndcY < -1.2 || ndcY > 1.2) return null;
  return {
    x: (ndcX * 0.5 + 0.5) * width,
    y: (1 - (ndcY * 0.5 + 0.5)) * height,
  };
}
