import type maplibregl from 'maplibre-gl';
import { projectToScreen } from './projection';
import { BEACON_HEIGHT_M, beaconLabelPoint, describeBeaconShape } from './beacons';
import { distToPolylineLL, labelPointForRing, pointInPolygonLL } from './sectors';
import type { Beacon, Drone, DroneGroup, Hotspot, Sector } from '../types';

const SVGNS = 'http://www.w3.org/2000/svg';

export interface OverlayData {
  drones: Drone[];
  hotspots: Hotspot[];
  sectors: Sector[];
  base: { position: [number, number]; label: string };
  selectedDroneId: string | null;
  selectedHotspotId: string | null;
  beacons: Beacon[];
  leaderId: string | null;
  groups: DroneGroup[];
  playArea: [number, number][];
  editArea: boolean;
  tool: string | null;
  /** terrain height (m above map ground) at a lng/lat — ground points snap onto the 3D mesh */
  groundAlt: (lng: number, lat: number) => number;
  onSelectHotspot: (id: string) => void;
  onMoveVertex: (index: number, position: [number, number]) => void;
  onRemoveVertex: (index: number) => void;
}

interface DroneNodes {
  root: HTMLDivElement;
  line: SVGLineElement;
  icon: SVGGElement;
  label: SVGTextElement;
  ring: SVGCircleElement;
  leaderTag: SVGTextElement;
}



function beaconContains(b: Beacon, pt: [number, number]): boolean {
  const s = b.shape;
  if (s.type === 'circle') return distM(pt, s.center) <= s.radiusM;
  if (s.type === 'polygon') return pointInPolygonLL(s.ring, pt);
  return distToPolylineLL(s.points, pt) <= s.widthM / 2;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, cls?: string): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVGNS, tag) as SVGElementTagNameMap[K];
  if (cls) e.setAttribute('class', cls);
  return e;
}

function droneIcon(color: string): SVGGElement {
  const g = svgEl('g', 'drone-icon');
  // soft outer ring
  const ring = svgEl('circle', 'drone-ring');
  ring.setAttribute('r', '7.5');
  ring.setAttribute('fill', 'none');
  ring.setAttribute('stroke', color);
  ring.setAttribute('stroke-width', '1');
  ring.setAttribute('opacity', '0.45');
  g.appendChild(ring);
  // heading wedge (shows rotation)
  const wedge = svgEl('path', 'drone-wedge');
  wedge.setAttribute('d', 'M 0 -11 L 4.5 -2.5 L -4.5 -2.5 Z');
  wedge.setAttribute('fill', color);
  g.appendChild(wedge);
  // filled body dot
  const body = svgEl('circle', 'drone-body');
  body.setAttribute('r', '4');
  body.setAttribute('fill', color);
  g.appendChild(body);
  return g;
}

function distM(a: [number, number], b: [number, number]): number {
  const dx = (a[0] - b[0]) * Math.cos((b[1] * Math.PI) / 180) * 111320;
  const dy = (a[1] - b[1]) * 110540;
  return Math.hypot(dx, dy);
}

/**
 * Imperative overlay layer: absolutely-positioned SVG/DOM nodes on top of the
 * map canvas, re-projected every animation frame so they stay glued to the
 * 3D scene while the map tilts.
 */
export class Overlays {
  private container: HTMLDivElement;
  private map: maplibregl.Map;
  private getData: () => OverlayData;
  private drones = new Map<string, DroneNodes>();
  private hotspots = new Map<string, HTMLDivElement>();
  private sectorLabels = new Map<string, HTMLDivElement>();
  private beacons = new Map<string, HTMLDivElement>();
  private baseEl: HTMLDivElement | null = null;
  private vertexHandles: HTMLDivElement[] = [];
  private raf = 0;

  constructor(map: maplibregl.Map, container: HTMLDivElement, getData: () => OverlayData) {
    this.map = map;
    this.container = container;
    this.getData = getData;
    this.raf = requestAnimationFrame(this.tick);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.container.innerHTML = '';
  }

  private tick = () => {
    this.render();
    this.raf = requestAnimationFrame(this.tick);
  };

  sync() {
    const data = this.getData();
    // drones
    const seenDrones = new Set<string>();
    for (const d of data.drones) {
      seenDrones.add(d.id);
      if (!this.drones.has(d.id)) this.drones.set(d.id, this.createDroneNode());
    }
    for (const [id, node] of this.drones) {
      if (!seenDrones.has(id)) {
        node.root.remove();
        this.drones.delete(id);
      }
    }
    // hotspots
    const seenHs = new Set<string>();
    for (const h of data.hotspots) {
      seenHs.add(h.id);
      if (!this.hotspots.has(h.id)) {
        const node = this.createHotspotNode(h);
        this.hotspots.set(h.id, node);
        this.container.appendChild(node);
      }
    }
    for (const [id, node] of this.hotspots) {
      if (!seenHs.has(id)) {
        node.remove();
        this.hotspots.delete(id);
      }
    }
    // sector labels
    const seenSec = new Set<string>();
    for (const s of data.sectors) {
      seenSec.add(s.id);
      if (!this.sectorLabels.has(s.id)) {
        const node = el('div', 'sector-label');
        node.textContent = s.label;
        this.sectorLabels.set(s.id, node);
        this.container.appendChild(node);
      }
    }
    for (const [id, node] of this.sectorLabels) {
      if (!seenSec.has(id)) {
        node.remove();
        this.sectorLabels.delete(id);
      }
    }
    // beacons
    const seenB = new Set<string>();
    for (const b of data.beacons) {
      seenB.add(b.id);
      if (!this.beacons.has(b.id)) {
        const node = this.createBeaconNode();
        this.beacons.set(b.id, node);
        this.container.appendChild(node);
      }
    }
    for (const [id, node] of this.beacons) {
      if (!seenB.has(id)) {
        node.remove();
        this.beacons.delete(id);
      }
    }
    // play-area vertex handles (visible while editing and no tool armed)
    const wantHandles = data.editArea && !data.tool;
    const verts = wantHandles ? data.playArea.slice(0, -1) : [];
    while (this.vertexHandles.length > verts.length) this.vertexHandles.pop()!.remove();
    while (this.vertexHandles.length < verts.length) {
      const h = this.makeVertexHandle();
      this.container.appendChild(h);
      this.vertexHandles.push(h);
    }
    for (let i = 0; i < this.vertexHandles.length; i++) {
      this.vertexHandles[i].dataset.idx = String(i);
    }

    // base
    if (!this.baseEl) {
      const node = el('div', 'base-overlay');
      node.innerHTML = `<span class="base-icon">⌂</span><span class="base-label"></span>`;
      this.container.appendChild(node);
      this.baseEl = node;
    }
  }

  private makeVertexHandle(): HTMLDivElement {
    const h = el('div', 'vertex-handle');
    h.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      h.setPointerCapture(e.pointerId);
      const rect = this.map.getContainer().getBoundingClientRect();
      const move = (ev: PointerEvent) => {
        const p = this.map.unproject([ev.clientX - rect.left, ev.clientY - rect.top]);
        this.getData().onMoveVertex(Number(h.dataset.idx), [p.lng, p.lat]);
      };
      const up = () => {
        h.removeEventListener('pointermove', move);
        h.removeEventListener('pointerup', up);
      };
      h.addEventListener('pointermove', move);
      h.addEventListener('pointerup', up);
    });
    h.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.getData().onRemoveVertex(Number(h.dataset.idx));
    });
    return h;
  }

  private createDroneNode(): DroneNodes {
    const root = el('div', 'drone-overlay');
    const svg = svgEl('svg', 'drone-svg');
    svg.setAttribute('overflow', 'visible');
    const line = svgEl('line', 'drop-line');
    const ring = svgEl('circle', 'select-ring');
    ring.setAttribute('r', '15');
    ring.setAttribute('fill', 'none');
    const icon = droneIcon('#8fd3ff');
    const label = svgEl('text', 'alt-label');
    const leaderTag = svgEl('text', 'leader-tag');
    leaderTag.textContent = '★ LEADER';
    svg.appendChild(line);
    svg.appendChild(ring);
    svg.appendChild(icon);
    svg.appendChild(label);
    svg.appendChild(leaderTag);
    root.appendChild(svg);
    this.container.appendChild(root);
    return { root, line, icon, label, ring, leaderTag };
  }

  private createHotspotNode(h: Hotspot): HTMLDivElement {
    const node = el('div', `hotspot-overlay kind-${h.kind}`);
    node.innerHTML = `
      <div class="hs-pulse"></div>
      <div class="hs-dot"></div>
      <div class="hs-tag"><b>${h.id}</b> ${h.label}</div>
      <div class="hs-bar"><i style="width:${Math.round(h.intensity * 100)}%"></i></div>`;
    node.addEventListener('click', () => this.getData().onSelectHotspot(h.id));
    return node;
  }

  private createBeaconNode(): HTMLDivElement {
    // the cylinder itself lives in the 3D scene; here we only keep the floating label
    const node = el('div', 'beacon-label-div');
    return node;
  }

  private render() {
    const data = this.getData();
    const pitch = this.map.getPitch();
    const tilted = pitch > 22;

    // --- drones ---
    for (const d of data.drones) {
      const nodes = this.drones.get(d.id);
      if (!nodes) continue;
      const ground = projectToScreen(d.position[0], d.position[1], data.groundAlt(d.position[0], d.position[1]));
      const air = projectToScreen(d.position[0], d.position[1], data.groundAlt(d.position[0], d.position[1]) + d.altitudeM);
      if (!ground || !air) {
        nodes.root.style.display = 'none';
        continue;
      }
      nodes.root.style.display = 'block';
      const group = data.groups.find((g) => g.droneIds.includes(d.id));
      const color =
        d.id === data.leaderId ? '#ffd24d'
        : group ? group.color
        : d.status === 'rtb' ? '#ffb454'
        : d.status === 'hold' ? '#c9a2ff'
        : '#8fd3ff';
      const { line, icon, label, ring, leaderTag, root } = nodes;

      if (tilted) {
        line.setAttribute('x1', String(ground.x));
        line.setAttribute('y1', String(ground.y));
        line.setAttribute('x2', String(air.x));
        line.setAttribute('y2', String(air.y));
        line.style.opacity = '1';
        label.style.opacity = '1';
        label.setAttribute('x', String(air.x + 12));
        label.setAttribute('y', String(air.y - 8));
        label.textContent = `${d.callsign} · ${d.altitudeM}m`;
      } else {
        line.style.opacity = '0';
        label.style.opacity = '0';
      }
      // screen-space heading = world heading − map bearing, so the wedge tracks map rotation
      icon.setAttribute('transform', `translate(${air.x},${air.y}) rotate(${d.heading - this.map.getBearing()})`);
      icon.querySelectorAll('.drone-body, .drone-wedge').forEach((n) => n.setAttribute('fill', color));
      icon.querySelectorAll('.drone-ring').forEach((n) => n.setAttribute('stroke', color));

      // selection ring (white) or beacon-influence ring (beacon color) or leader ring (gold)
      ring.setAttribute('cx', String(air.x));
      ring.setAttribute('cy', String(air.y));
      if (data.selectedDroneId === d.id) {
        ring.style.opacity = '1';
        ring.setAttribute('stroke', '#ffffff');
      } else if (d.id === data.leaderId) {
        ring.style.opacity = '1';
        ring.setAttribute('stroke', '#ffd24d');
      } else {
        const hit = data.beacons.find((b) => beaconContains(b, d.position));
        if (hit) {
          ring.style.opacity = '0.9';
          ring.setAttribute('stroke', hit.kind === 'attract' ? '#5ad18b' : '#ff5f5f');
        } else {
          ring.style.opacity = '0';
        }
      }
      leaderTag.setAttribute('x', String(air.x - 22));
      leaderTag.setAttribute('y', String(air.y - 14));
      leaderTag.style.opacity = d.id === data.leaderId ? '1' : '0';
      root.style.color = color;
    }

    // --- hotspots ---
    for (const h of data.hotspots) {
      const node = this.hotspots.get(h.id);
      if (!node) continue;
      const p = projectToScreen(h.position[0], h.position[1], data.groundAlt(h.position[0], h.position[1]));
      if (!p) {
        node.style.display = 'none';
        continue;
      }
      node.style.display = 'block';
      node.style.transform = `translate(${p.x}px, ${p.y}px)`;
      node.classList.toggle('selected', data.selectedHotspotId === h.id);
    }

    // --- sector labels (placed at the pole of inaccessibility, not near edges) ---
    for (const s of data.sectors) {
      const node = this.sectorLabels.get(s.id);
      if (!node) continue;
      const [lng, lat] = labelPointForRing(s.polygon);
      const p = projectToScreen(lng, lat, data.groundAlt(lng, lat));
      if (!p) {
        node.style.display = 'none';
        continue;
      }
      node.style.display = 'block';
      node.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
      node.style.opacity = String(Math.max(0.25, 1 - pitch / 90));
    }

    // --- beacon labels (the 3D volumes are in the scene; label floats at the shape top) ---
    for (const b of data.beacons) {
      const node = this.beacons.get(b.id);
      if (!node) continue;
      const [lng, lat] = beaconLabelPoint(b);
      const p = projectToScreen(lng, lat, data.groundAlt(lng, lat) + BEACON_HEIGHT_M);
      if (!p) {
        node.style.display = 'none';
        continue;
      }
      node.style.display = 'block';
      node.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -110%)`;
      const color = b.kind === 'attract' ? '#5ad18b' : '#ff5f5f';
      node.style.color = color;
      node.textContent = `${b.id} ${b.kind === 'attract' ? '⊕ attract' : '⊖ repel'} · ${describeBeaconShape(b)}`;
    }

    // --- play-area vertex handles ---
    for (let i = 0; i < this.vertexHandles.length; i++) {
      const h = this.vertexHandles[i];
      const v = data.playArea[i];
      if (!v) break;
      const p = projectToScreen(v[0], v[1], data.groundAlt(v[0], v[1]) + 2);
      if (!p) {
        h.style.display = 'none';
        continue;
      }
      h.style.display = 'block';
      h.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
    }

    // --- base ---
    if (this.baseEl) {
      const p = projectToScreen(
        data.base.position[0],
        data.base.position[1],
        data.groundAlt(data.base.position[0], data.base.position[1]),
      );
      if (!p) {
        this.baseEl.style.display = 'none';
      } else {
        this.baseEl.style.display = 'block';
        this.baseEl.style.transform = `translate(${p.x}px, ${p.y}px)`;
        this.baseEl.querySelector('.base-label')!.textContent = data.base.label;
      }
    }
  }
}
