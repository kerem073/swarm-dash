export type DroneStatus = 'active' | 'hold' | 'rtb';

export interface Drone {
  id: string;
  callsign: string;
  position: [number, number]; // [lng, lat]
  altitudeM: number;
  speedMps?: number; // effective speed (sector override ?? global)
  battery: number; // 0-100
  heading: number; // degrees
  sector: string;
  status: DroneStatus;
  play: string | null;
}

export type HotspotKind = 'fire' | 'structure' | 'people' | 'smoke';

export interface Hotspot {
  id: string;
  label: string;
  kind: HotspotKind;
  position: [number, number];
  intensity: number; // 0-1
}

export interface Sector {
  id: string;
  label: string;
  polygon: [number, number][];
  /** per-sector parameter overrides; missing keys inherit the global params */
  params?: Partial<SwarmParams>;
}

export interface MissionModel {
  center: [number, number];
  sizeMeters: number;
  burnRadiusM: number;
  seed: number;
  version: number;
}

export interface MissionStats {
  areaKm2: number;
  coveredPct: number;
  dataGb: number;
  updatedAgoSec: number;
  startedAt: string;
  elapsed: string;
}

export interface LogEntry {
  time: string;
  text: string;
  tone?: 'info' | 'warn' | 'ok';
}

export type SwarmAlgorithm = 'boids' | 'coverage' | 'leader-follower';

export interface SwarmParams {
  altitudeM: number;
  speedMps: number;
  spacingM: number;
  ir: boolean;
  lidar: boolean;
}

export type BeaconKind = 'attract' | 'repel';

export type BeaconShape =
  | { type: 'circle'; center: [number, number]; radiusM: number }
  | { type: 'polygon'; ring: [number, number][] } // closed ring
  | { type: 'stroke'; points: [number, number][]; widthM: number };

export interface Beacon {
  id: string;
  kind: BeaconKind;
  shape: BeaconShape;
}

export interface DroneGroup {
  id: string;
  name: string;
  color: string;
  droneIds: string[];
}

export type MapTool =
  | 'beacon-circle'
  | 'beacon-polygon'
  | 'beacon-stroke'
  | 'draw-polygon'
  | 'draw-rect'
  | 'divide-line'
  | 'divide-curve'
  | null;

export interface Mission {
  name: string;
  code: string;
  location: string;
  center: [number, number];
  zoom: number;
  bearing: number;
  base: { position: [number, number]; label: string };
  areaPolygon: [number, number][];
  sectors: Sector[];
  hotspots: Hotspot[];
  drones: Drone[];
  model: MissionModel;
  stats: MissionStats;
  log: LogEntry[];
  params: SwarmParams;
  algorithm: SwarmAlgorithm;
}
