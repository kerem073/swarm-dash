import * as THREE from 'three';
import type { Beacon, MissionModel } from '../types';
import { terrainHeightAt } from './terrain';
import { bufferRibbonLL, circleRingLL, labelPointForRing } from './sectors';

export const BEACON_HEIGHT_M = 200;
export const DEFAULT_STROKE_WIDTH_M = 25;
export const MIN_CIRCLE_RADIUS_M = 30;

const COLORS: Record<Beacon['kind'], number> = {
  attract: 0x5ad18b,
  repel: 0xff5f5f,
};

type Pt = [number, number];

/** closed lng/lat ring describing the beacon footprint (label position, influence tests) */
export function beaconFootprintRing(b: Beacon): Pt[] {
  const s = b.shape;
  if (s.type === 'circle') return circleRingLL(s.center, s.radiusM);
  if (s.type === 'polygon') return s.ring;
  return bufferRibbonLL(s.points, s.widthM) ?? s.points;
}

/** nice label anchor for the beacon */
export function beaconLabelPoint(b: Beacon): Pt {
  const ring = beaconFootprintRing(b);
  return labelPointForRing(ring);
}

export function describeBeaconShape(b: Beacon): string {
  const s = b.shape;
  if (s.type === 'circle') return `circle ⌀ ${Math.round(s.radiusM)}m`;
  if (s.type === 'polygon') return `polygon ${s.ring.length - 1} pts`;
  return `stroke ${s.points.length} pts · ${Math.round(s.widthM)}m wide`;
}

function localMeters(model: MissionModel) {
  const mLng = 111320 * Math.cos((model.center[1] * Math.PI) / 180);
  const mLat = 110540;
  const toLocal = (p: Pt): Pt => [
    (p[0] - model.center[0]) * mLng,
    -(p[1] - model.center[1]) * mLat, // local z is south-positive
  ];
  return toLocal;
}

function makeMaterials(color: number) {
  return {
    fill: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false }),
    wire: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, wireframe: true, side: THREE.DoubleSide, depthWrite: false }),
    line: new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false }),
    core: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }),
  };
}

/** translucent prism for polygon/stroke footprints (extruded along +y) */
function buildPrism(ringLocal: Pt[], h: number, mats: ReturnType<typeof makeMaterials>): THREE.Group {
  const g = new THREE.Group();
  // THREE.Shape is XY; we map shape (x, y) -> local (x, z) via y = -z, then rotate flat
  const shape = new THREE.Shape();
  ringLocal.forEach((p, i) => (i === 0 ? shape.moveTo(p[0], -p[1]) : shape.lineTo(p[0], -p[1])));
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
  const solid = new THREE.Mesh(geo, mats.fill);
  solid.rotation.x = -Math.PI / 2; // shape XY -> XZ, extrusion -> +y
  g.add(solid);
  const wire = new THREE.Mesh(geo, mats.wire);
  wire.rotation.x = -Math.PI / 2;
  g.add(wire);

  // edge lines: top ring + bottom ring + verticals at each vertex
  const top: number[] = [];
  const bottom: number[] = [];
  const verts: number[] = [];
  const ring = ringLocal.slice(0, -1);
  for (const p of ring) {
    top.push(p[0], h, p[1]);
    bottom.push(p[0], 0, p[1]);
    verts.push(p[0], 0, p[1], p[0], h, p[1]);
  }
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    top.push(a[0], h, a[1], b[0], h, b[1]);
    bottom.push(a[0], 0, a[1], b[0], 0, b[1]);
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([...top, ...bottom, ...verts]), 3));
  g.add(new THREE.LineSegments(lineGeo, mats.line));
  return g;
}

/** cylinder for circle beacons */
function buildCylinder(radiusM: number, h: number, mats: ReturnType<typeof makeMaterials>): THREE.Group {
  const g = new THREE.Group();
  const fill = new THREE.Mesh(new THREE.CylinderGeometry(radiusM, radiusM, h, 48, 1, true), mats.fill);
  fill.position.y = h / 2;
  g.add(fill);
  const wire = new THREE.Mesh(new THREE.CylinderGeometry(radiusM, radiusM, h, 24, 6, true), mats.wire);
  wire.position.y = h / 2;
  g.add(wire);
  const ringGeo = new THREE.RingGeometry(radiusM - 1.5, radiusM, 64);
  const topRing = new THREE.Mesh(ringGeo, mats.line);
  topRing.rotation.x = -Math.PI / 2;
  topRing.position.y = h;
  g.add(topRing);
  const baseRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: mats.line.color, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false }));
  baseRing.rotation.x = -Math.PI / 2;
  g.add(baseRing);
  return g;
}

/**
 * A virtual beacon as a translucent 3D volume in the scene:
 * circle → cylinder, polygon/stroke → extruded prism ("wall"). Sits on the
 * terrain at the shape centroid, with a spinning core marker.
 */
export function createBeaconGroup(b: Beacon, model: MissionModel): THREE.Group {
  const g = new THREE.Group();
  const color = COLORS[b.kind];
  const mats = makeMaterials(color);
  const toLocal = localMeters(model);
  const h = BEACON_HEIGHT_M;

  const ringLL = beaconFootprintRing(b);
  const ringLocal = ringLL.map(toLocal);
  const cx = ringLocal.reduce((s, p) => s + p[0], 0) / ringLocal.length;
  const cz = ringLocal.reduce((s, p) => s + p[1], 0) / ringLocal.length;
  // group sits at the shape centroid; geometry is built relative to it
  g.position.set(cx, terrainHeightAt(cx, cz, model) + 1, cz);
  const rel = ringLocal.map((p) => [p[0] - cx, p[1] - cz] as Pt);

  if (b.shape.type === 'circle') {
    g.add(buildCylinder(b.shape.radiusM, h, mats));
  } else {
    g.add(buildPrism(rel, h, mats));
  }

  const core = new THREE.Mesh(new THREE.OctahedronGeometry(9), mats.core);
  core.position.y = 14;
  g.add(core);

  g.userData.mats = [mats.fill, mats.wire, mats.line, mats.core];
  g.userData.baseOpacities = [0.08, 0.22, 0.8, 0.9];
  g.userData.core = core;
  g.userData.phase = ((b.id.charCodeAt(b.id.length - 1) || 0) % 10) * 0.63;
  return g;
}

/** add/remove beacon meshes in the scene to match the current beacon list */
export function syncBeaconMeshes(
  scene: THREE.Scene,
  beacons: Beacon[],
  model: MissionModel,
  store: Map<string, THREE.Group>,
) {
  const seen = new Set<string>();
  for (const b of beacons) {
    seen.add(b.id);
    if (!store.has(b.id)) {
      const grp = createBeaconGroup(b, model);
      store.set(b.id, grp);
      scene.add(grp);
    }
  }
  for (const [id, grp] of store) {
    if (!seen.has(id)) {
      scene.remove(grp);
      grp.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      });
      store.delete(id);
    }
  }
}

/** gentle breathing pulse on the beacon materials */
export function pulseBeacons(store: Map<string, THREE.Group>, timeSec: number) {
  for (const grp of store.values()) {
    const mats = grp.userData.mats as THREE.Material[];
    const base = grp.userData.baseOpacities as number[];
    const phase = grp.userData.phase as number;
    const s = 0.5 + 0.5 * Math.sin(timeSec * 2 + phase);
    mats.forEach((m, i) => {
      (m as THREE.MeshBasicMaterial).opacity = base[i] * (0.7 + 0.4 * s);
    });
    const core = grp.userData.core as THREE.Mesh;
    core.rotation.y = timeSec * 1.5;
    core.scale.setScalar(0.85 + 0.3 * s);
  }
}
