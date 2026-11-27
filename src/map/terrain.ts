import * as THREE from 'three';
import type { MissionModel, Hotspot } from '../types';

// --- tiny deterministic value-noise ---------------------------------------

function hash2(ix: number, iy: number, seed: number): number {
  let h = ix * 374761393 + iy * 668265263 + seed * 1442695041;
  h = (h ^ (h >> 13)) * 1274126177;
  h = h ^ (h >> 16);
  return ((h >>> 0) % 100000) / 100000;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  const ux = smooth(fx);
  const uy = smooth(fy);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, seed: number, octaves = 4): number {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, y * freq, seed + i * 101);
    norm += amp;
    amp *= 0.5;
    freq *= 2.1;
  }
  return sum / norm;
}

/** terrain height (meters) at local model coords (x east, z south), matching the mesh exactly */
export function terrainHeightAt(x: number, z: number, model: MissionModel): number {
  const nx = x / 220;
  const nz = z / 220;
  let h = fbm(nx, nz, model.seed, 4) * 70 + fbm(nx * 3.7, nz * 3.7, model.seed + 5, 3) * 14;
  const r = Math.hypot(x, z);
  h *= 0.55 + 0.45 * Math.min(1, r / (model.sizeMeters * 0.28));
  return h;
}

/** terrain height (meters, above map ground) at a lng/lat, for projecting ground points */
export function groundAltAtLngLat(lng: number, lat: number, model: MissionModel): number {
  const mPerDegLng = 111320 * Math.cos((model.center[1] * Math.PI) / 180);
  const mPerDegLat = 110540;
  const x = (lng - model.center[0]) * mPerDegLng;
  const z = -(lat - model.center[1]) * mPerDegLat;
  return terrainHeightAt(x, z, model);
}

// --- terrain ("photogrammetry" mesh) ---------------------------------------

export interface TerrainScene {
  scene: THREE.Scene;
  tick: (timeSec: number) => void;
}

function burnColor(t: number): THREE.Color {
  // t=0 deep inside burn scar, t=1 fully outside
  const char = new THREE.Color(0x14100c);
  const ash = new THREE.Color(0x2a221b);
  const ember = new THREE.Color(0xb4451a);
  const grass = new THREE.Color(0x3d5a33);
  const dry = new THREE.Color(0x6b5a34);
  if (t < 0.55) {
    return char.clone().lerp(ash, t / 0.55);
  }
  if (t < 0.8) {
    // glowing edge of the fire
    return ash.clone().lerp(ember, (t - 0.55) / 0.25);
  }
  return ember.clone().lerp(dry, (t - 0.8) / 0.2).lerp(grass, Math.min(1, (t - 0.85) * 6));
}

export function buildTerrainScene(model: MissionModel, hotspots: Hotspot[]): TerrainScene {
  const scene = new THREE.Scene();

  const hemi = new THREE.HemisphereLight(0x9db4cc, 0x2a1d12, 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dd, 1.6);
  sun.position.set(0.4, 0.8, 0.35);
  scene.add(sun);

  const size = model.sizeMeters;
  const seg = 180;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2); // lie flat, +y up, local meters, centered at origin

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const half = size / 2;
  const cx = model.center[0];
  const cy = model.center[1];
  // approximate meters-per-degree at this latitude for burn mask
  const mPerDegLng = 111320 * Math.cos((cy * Math.PI) / 180);
  const mPerDegLat = 110540;

  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const nx = x / 220;
    const nz = z / 220;
    // flatten a little near the middle so the model reads clearly from above
    const h = terrainHeightAt(x, z, model);
    pos.setY(i, h);

    // burn mask in meters from model center
    const dxm = x;
    const dzm = z;
    const distM = Math.hypot(dxm, dzm);
    const edgeNoise = fbm(nx * 1.4 + 9, nz * 1.4 + 3, model.seed + 11, 3) * 220;
    const t = THREE.MathUtils.clamp((distM - (model.burnRadiusM - 140) + edgeNoise) / 320, 0, 1);

    tmp.copy(burnColor(t));
    // variation: unburned areas get grass/dry mix by noise, char gets ash speckle
    const v = fbm(nx * 6, nz * 6, model.seed + 21, 2);
    if (t >= 0.8) {
      tmp.lerp(new THREE.Color(0x4a6b3a), v * 0.7);
    } else {
      tmp.lerp(new THREE.Color(0x3a3129), v * 0.5);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    flatShading: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);

  // --- smoke plumes at hotspots -------------------------------------------
  const smokeGroups: THREE.Points[] = [];
  const smokeUniforms: THREE.ShaderMaterial[] = [];

  const sprite = makeSmokeSprite();

  for (const hs of hotspots) {
    if (hs.kind !== 'fire' && hs.kind !== 'smoke') continue;
    const dxm = (hs.position[0] - cx) * mPerDegLng;
    const dzm = -(hs.position[1] - cy) * mPerDegLat; // local z is south-positive after rotateX
    const count = 26;
    const base = new Float32Array(count * 3);
    const seedAttr = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      base[i * 3] = dxm + (Math.random() - 0.5) * 30;
      base[i * 3 + 1] = 8 + Math.random() * 10;
      base[i * 3 + 2] = dzm + (Math.random() - 0.5) * 30;
      seedAttr[i * 4] = Math.random() * Math.PI * 2;
      seedAttr[i * 4 + 1] = 6 + Math.random() * 26;
      seedAttr[i * 4 + 2] = 0.05 + Math.random() * 0.06;
      seedAttr[i * 4 + 3] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(base, 3)); // used as aBase via alias below
    g.setAttribute('aBase', new THREE.BufferAttribute(base, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seedAttr, 4));
    const m = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uMap: { value: sprite },
        uPixelRatio: { value: 1 },
        uIntensity: { value: hs.intensity },
      },
      vertexShader: `
        attribute vec3 aBase;
        attribute vec4 aSeed;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vT;
        void main() {
          float t = fract(uTime * aSeed.z + aSeed.w);
          vT = t;
          vec3 p = aBase;
          p.x += cos(aSeed.x + uTime * 0.25) * aSeed.y * (0.4 + t) + t * 30.0;
          p.z += sin(aSeed.x + uTime * 0.25) * aSeed.y * (0.4 + t) + t * 12.0;
          p.y += t * 90.0;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = mix(7.0, 34.0, t) * uPixelRatio;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uIntensity;
        varying float vT;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float a = tex.a * sin(3.14159 * vT) * 0.38 * (0.4 + uIntensity * 0.6);
          vec3 col = mix(vec3(1.0, 0.42, 0.12), vec3(0.22, 0.21, 0.22), vT);
          gl_FragColor = vec4(col, a);
        }
      `,
      transparent: true,
      depthWrite: false,
    });
    const points = new THREE.Points(g, m);
    points.frustumCulled = false;
    scene.add(points);
    smokeGroups.push(points);
    smokeUniforms.push(m);
  }

  const tick = (timeSec: number) => {
    for (const m of smokeUniforms) {
      m.uniforms.uTime.value = timeSec;
      m.uniforms.uPixelRatio.value = Math.min(2, window.devicePixelRatio || 1);
    }
  };

  return { scene, tick };
}

function makeSmokeSprite(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}
