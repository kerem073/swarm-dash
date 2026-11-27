import polygonClipping from 'polygon-clipping';
import type { MultiPolygon, Polygon } from 'polygon-clipping';
import type { Sector } from '../types';

// the package only has a default export at runtime (named exports are synthetic)
const { difference, intersection, union } = polygonClipping;

/**
 * Split sectors by a divider polyline (straight line = 2 points, freehand curve
 * = many points). All geometry is done in local meters around the play-area
 * centroid, then converted back to lng/lat.
 */

type Pt = [number, number];

interface Frame {
  originLng: number;
  originLat: number;
  mLng: number;
  mLat: number;
}

function makeFrame(rings: Pt[][]): Frame {
  let lng = 0;
  let lat = 0;
  let n = 0;
  for (const r of rings) {
    for (const p of r) {
      lng += p[0];
      lat += p[1];
      n++;
    }
  }
  const originLng = lng / n;
  const originLat = lat / n;
  return {
    originLng,
    originLat,
    mLng: 111320 * Math.cos((originLat * Math.PI) / 180),
    mLat: 110540,
  };
}

const toM = (f: Frame, p: Pt): Pt => [(p[0] - f.originLng) * f.mLng, (p[1] - f.originLat) * f.mLat];
const toLL = (f: Frame, p: Pt): Pt => [f.originLng + p[0] / f.mLng, f.originLat + p[1] / f.mLat];

function ringAreaM(ring: Pt[]): number {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s / 2);
}

/** thin closed ribbon polygon around a polyline (miter joins) */
function bufferRibbon(pts: Pt[], widthM: number): Pt[] | null {
  if (pts.length < 2) return null;
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[Math.min(pts.length - 1, i + 1)];
    const dx = p1[0] - p0[0];
    const dy = p1[1] - p0[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    left.push([pts[i][0] + (nx * widthM) / 2, pts[i][1] + (ny * widthM) / 2]);
    right.push([pts[i][0] - (nx * widthM) / 2, pts[i][1] - (ny * widthM) / 2]);
  }
  const ring = [...left, ...right.reverse()];
  ring.push(ring[0]);
  return ring;
}

function pcOfRing(ringM: Pt[]): MultiPolygon {
  return [[ringM.map((p) => [p[0], p[1]] as [number, number])]] as unknown as MultiPolygon;
}

function ringFromPC(poly: Polygon): Pt[] {
  return (poly[0] ?? []).map((p) => [p[0], p[1]] as Pt);
}

/** split one closed ring by a divider polyline; returns [ring] if no crossing */
export function splitRingByDivider(ring: Pt[], divider: Pt[]): Pt[][] {
  const f = makeFrame([ring]);
  const ringM = ring.map((p) => toM(f, p));

  let divM = divider.map((p) => toM(f, p));
  // extend both ends of the divider far beyond the polygon so the cut goes all
  // the way across — works for 2-point lines and freehand curves alike
  if (divM.length >= 2) {
    const first = divM[0];
    const second = divM[1];
    const last = divM[divM.length - 1];
    const prev = divM[divM.length - 2];
    let dx1 = first[0] - second[0];
    let dy1 = first[1] - second[1];
    let l1 = Math.hypot(dx1, dy1) || 1;
    dx1 /= l1;
    dy1 /= l1;
    let dx2 = last[0] - prev[0];
    let dy2 = last[1] - prev[1];
    let l2 = Math.hypot(dx2, dy2) || 1;
    dx2 /= l2;
    dy2 /= l2;
    const ext = 20000;
    divM[0] = [first[0] + dx1 * ext, first[1] + dy1 * ext];
    divM[divM.length - 1] = [last[0] + dx2 * ext, last[1] + dy2 * ext];
  }

  const buf = bufferRibbon(divM, 4); // 4 m wide ribbon
  if (!buf) return [ring];

  const area = pcOfRing(ringM);
  const ribbon = pcOfRing(buf);

  const sides = difference(area, ribbon); // play area minus the strip
  if (sides.length < 2) return [ring]; // divider didn't cross

  // give the thin strip to the larger side so the pieces share the divider edge
  const strip = intersection(area, ribbon);
  let biggest = 0;
  let biggestArea = -1;
  sides.forEach((poly, i) => {
    const a = ringAreaM(ringFromPC(poly));
    if (a > biggestArea) {
      biggestArea = a;
      biggest = i;
    }
  });
  const merged = union(sides[biggest], strip);
  sides[biggest] = merged[0] ?? sides[biggest];

  return sides
    .filter((poly) => ringFromPC(poly).length >= 4)
    .map((poly) => {
      const rM = ringFromPC(poly);
      const rLL = rM.map((p) => toLL(f, p));
      rLL.push(rLL[0]); // close
      return rLL;
    });
}

function areaCentroidM(ring: Pt[]): Pt {
  let cx = 0;
  let cy = 0;
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    const cross = x1 * y2 - x2 * y1;
    a += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  }
  a *= 0.5;
  if (Math.abs(a) < 1e-9) {
    return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
  }
  return [cx / (6 * a), cy / (6 * a)];
}

function pointInPolygonM(p: Pt, ring: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function distToSegmentM(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/**
 * Best label position for a polygon: the "pole of inaccessibility" — the interior
 * point farthest from every edge (grid-sampled approximation). Falls back to the
 * area centroid. Works in local meters, returns lng/lat.
 */
export function labelPointForRing(ring: Pt[]): Pt {
  const pts = ring.slice(0, -1);
  if (pts.length < 3) return ring[0];
  const f = makeFrame([ring]);
  const m = pts.map((p) => toM(f, p));
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of m) {
    minX = Math.min(minX, p[0]);
    maxX = Math.max(maxX, p[0]);
    minY = Math.min(minY, p[1]);
    maxY = Math.max(maxY, p[1]);
  }
  const cell = Math.max(maxX - minX, maxY - minY) / 24 || 1;
  let best: Pt | null = null;
  let bestD = -1;
  for (let x = minX + cell / 2; x <= maxX; x += cell) {
    for (let y = minY + cell / 2; y <= maxY; y += cell) {
      const p: Pt = [x, y];
      if (!pointInPolygonM(p, m)) continue;
      let d = Infinity;
      for (let i = 0; i < m.length; i++) {
        d = Math.min(d, distToSegmentM(p, m[i], m[(i + 1) % m.length]));
        if (d < bestD) break; // can't beat current best
      }
      if (d > bestD) {
        bestD = d;
        best = p;
      }
    }
  }
  return toLL(f, best ?? areaCentroidM(m));
}

// --- lng/lat convenience wrappers (geometry internally works in local meters) ---

export function pointInPolygonLL(ring: Pt[], pt: Pt): boolean {
  const f = makeFrame([ring, [pt]]);
  return pointInPolygonM(toM(f, pt), ring.map((p) => toM(f, p)));
}

export function bufferRibbonLL(points: Pt[], widthM: number): Pt[] | null {
  const f = makeFrame([points]);
  const buf = bufferRibbon(points.map((p) => toM(f, p)), widthM);
  return buf ? buf.map((p) => toLL(f, p)) : null;
}

export function distToPolylineLL(points: Pt[], pt: Pt): number {
  const f = makeFrame([points, [pt]]);
  const pm = points.map((p) => toM(f, p));
  const q = toM(f, pt);
  let d = Infinity;
  for (let i = 0; i < pm.length - 1; i++) d = Math.min(d, distToSegmentM(q, pm[i], pm[i + 1]));
  return d;
}

/** ring (closed, lng/lat) approximating a circle of radiusM around center */
export function circleRingLL(center: Pt, radiusM: number, n = 40): Pt[] {
  const f = makeFrame([[center]]);
  const c = toM(f, center);
  const ring: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    ring.push(toLL(f, [c[0] + Math.cos(a) * radiusM, c[1] + Math.sin(a) * radiusM]));
  }
  ring.push(ring[0]);
  return ring;
}

/** apply a divider to the current sectors; returns new sectors (or null if nothing was split) */
export function applyDividerToSectors(sectors: Sector[], divider: Pt[]): Sector[] | null {
  const out: Sector[] = [];
  let splitAny = false;
  for (const s of sectors) {
    const pieces = splitRingByDivider(s.polygon, divider);
    if (pieces.length > 1) {
      splitAny = true;
      for (const p of pieces) out.push({ id: '', label: '', polygon: p });
    } else {
      out.push(s);
    }
  }
  if (!splitAny) return null;
  // relabel west → east as S1..Sn
  const withCentroid = out.map((s) => {
    const pts = s.polygon.slice(0, -1);
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
    return { s, cx };
  });
  withCentroid.sort((a, b) => a.cx - b.cx);
  return withCentroid.map(({ s }, i) => ({
    id: `S${i + 1}`,
    label: `SECTOR S${i + 1}`,
    polygon: s.polygon,
  }));
}
