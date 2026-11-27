import * as THREE from 'three';
import maplibregl from 'maplibre-gl';
import { buildTerrainScene } from './terrain';
import { syncBeaconMeshes, pulseBeacons } from './beacons';
import { projectionStore } from './projection';
import type { Beacon, MissionModel, Hotspot } from '../types';

/**
 * MapLibre custom layer (renderingMode '3d') that draws the photogrammetry
 * model with three.js, camera locked to the map. Also publishes the map's
 * projection matrix each frame so HTML overlays can project points in 3D.
 */
export function makePhotogrammetryLayer(
  model: MissionModel,
  hotspots: Hotspot[],
  getBeacons: () => Beacon[],
): maplibregl.CustomLayerInterface {
  let map: maplibregl.Map;
  let renderer: THREE.WebGLRenderer;
  let scene: THREE.Scene;
  let camera: THREE.Camera;
  let tick: (t: number) => void = () => {};
  const beaconStore = new Map<string, THREE.Group>();

  return {
    id: 'photogrammetry-3d',
    type: 'custom',
    renderingMode: '3d',

    onAdd(mapInstance: maplibregl.Map, gl: WebGLRenderingContext | WebGL2RenderingContext) {
      map = mapInstance;
      camera = new THREE.Camera();
      const built = buildTerrainScene(model, hotspots);
      scene = built.scene;
      tick = built.tick;

      renderer = new THREE.WebGLRenderer({
        canvas: map.getCanvas(),
        context: gl as WebGL2RenderingContext,
        antialias: true,
      });
      renderer.autoClear = false;

      map.on('resize', () => {
        const c = map.getCanvas();
        renderer.setSize(c.clientWidth, c.clientHeight, false);
      });
    },

    render(gl, matrix) {
      const mc = maplibregl.MercatorCoordinate.fromLngLat(
        { lng: model.center[0], lat: model.center[1] },
        0,
      );
      const scale = mc.meterInMercatorCoordinateUnits();

      const modelMatrix = new THREE.Matrix4()
        .makeTranslation(mc.x, mc.y, mc.z)
        .scale(new THREE.Vector3(scale, -scale, scale))
        .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));

      const proj = new THREE.Matrix4().fromArray(Array.from(matrix));
      camera.projectionMatrix = proj.clone().multiply(modelMatrix);

      // publish raw map projection for HTML overlay projection
      projectionStore.matrix = Array.from(matrix);
      const c = map.getCanvas();
      projectionStore.width = c.clientWidth;
      projectionStore.height = c.clientHeight;

      const t = performance.now() / 1000;
      tick(t);
      syncBeaconMeshes(scene, getBeacons(), model, beaconStore);
      pulseBeacons(beaconStore, t);
      renderer.render(scene, camera);
      renderer.resetState();
    },

    onRemove() {
      for (const grp of beaconStore.values()) scene?.remove(grp);
      renderer?.dispose();
    },
  };
}
