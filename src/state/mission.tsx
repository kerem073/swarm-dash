import React, { createContext, useContext, useMemo, useReducer } from 'react';
import type {
  Beacon,
  BeaconKind,
  BeaconShape,
  Drone,
  DroneGroup,
  DroneStatus,
  LogEntry,
  MapTool,
  Mission,
  Sector,
  SwarmAlgorithm,
  SwarmParams,
} from '../types';
import { DEFAULT_STROKE_WIDTH_M } from '../map/beacons';

export const GROUP_NAMES = ['ALPHA', 'BRAVO', 'CHARLIE', 'DELTA', 'ECHO', 'FOXTROT'];
export const GROUP_COLORS = ['#ff8c42', '#8fd3ff', '#c9a2ff', '#5ad18b', '#ffd24d', '#ff7ab8'];

/** sector override wins over global params, key by key */
export function effectiveParams(sector: Sector | undefined, global: SwarmParams): SwarmParams {
  return { ...global, ...(sector?.params ?? {}) };
}
import { applyDividerToSectors } from '../map/sectors';
import missionJson from '../data/mission.json';

// sectors may be [] in the json, so cast through unknown
const missionData = missionJson as unknown as Mission;

export type DroneState = Drone;

export interface PlayDef {
  id: string;
  label: string;
  icon: string;
  desc: string;
  needsHotspot?: boolean;
}

// survey plays are generated dynamically from the current sectors (see PlaysSection);
// PLAYS holds the fixed plays
export const PLAYS: PlayDef[] = [
  { id: 'focus', label: 'Focus Hotspot', icon: '◎', desc: 'Retask 3 nearest airframes onto selected hotspot', needsHotspot: true },
  { id: 'orbit', label: 'Orbit Hotspot', icon: '◉', desc: 'Ring the selected hotspot at 60 m radius', needsHotspot: true },
  { id: 'perimeter', label: 'Perimeter Sweep', icon: '◌', desc: 'All airframes trace the AO boundary' },
  { id: 'disperse', label: 'Disperse', icon: '✳', desc: 'Max spacing, spread across the AO' },
  { id: 'hold', label: 'Hold Pattern', icon: '⏸', desc: 'Loiter in place, keep sensors hot' },
  { id: 'resume', label: 'Resume Mission', icon: '▶', desc: 'Release holds, resume assigned tasks' },
  { id: 'rtb', label: 'Return to Base', icon: '⌂', desc: 'All airframes return to FOB Ridgeline' },
];

export const ALGORITHMS: { id: SwarmAlgorithm; label: string; desc: string }[] = [
  { id: 'boids', label: 'Boids flocking', desc: 'separation · alignment · cohesion' },
  { id: 'coverage', label: 'Lawn-mower coverage', desc: 'area-coverage path planning' },
  { id: 'leader-follower', label: 'Leader–follower', desc: 'one airframe leads, the rest follow' },
];

interface State {
  mission: Mission;
  drones: DroneState[];
  log: LogEntry[];
  selectedDroneId: string | null;
  selectedHotspotId: string | null;
  params: SwarmParams;
  algorithm: SwarmAlgorithm;
  beacons: Beacon[];
  beaconKind: BeaconKind;
  strokeWidthM: number;
  leaderId: string | null;
  groups: DroneGroup[];
  selection: string[];
  groupMode: 'select' | 'divide' | null;
  playTarget: string; // 'all' or group id
  panelTab: string;
  tourStep: number | null;
  introOpen: boolean;
  tool: MapTool;
  playArea: [number, number][]; // closed ring (first == last)
  editArea: boolean;
  sectors: Sector[];
  dividers: [number, number][][];
}

type Action =
  | { type: 'APPLY_PLAY'; playId: string; target?: string }
  | { type: 'SELECT_DRONE'; id: string | null }
  | { type: 'SELECT_HOTSPOT'; id: string | null }
  | { type: 'SET_PARAM'; key: keyof SwarmParams; value: number | boolean }
  | { type: 'SET_ALGORITHM'; algorithm: SwarmAlgorithm }
  | { type: 'ADD_BEACON'; kind: BeaconKind; shape: BeaconShape }
  | { type: 'REMOVE_BEACON'; id: string }
  | { type: 'SET_BEACON_KIND'; kind: BeaconKind }
  | { type: 'SET_STROKE_WIDTH'; widthM: number }
  | { type: 'TOGGLE_SELECT'; id: string }
  | { type: 'SET_GROUP_MODE'; mode: 'select' | 'divide' | null }
  | { type: 'CREATE_GROUP'; droneIds: string[] }
  | { type: 'DELETE_GROUP'; id: string }
  | { type: 'DIVIDE_GROUPS'; count: number }
  | { type: 'SET_PLAY_TARGET'; target: string }
  | { type: 'SET_SECTOR_PARAMS'; sectorId: string; params: Partial<SwarmParams> | null }
  | { type: 'SET_PANEL_TAB'; tab: string }
  | { type: 'SET_TOUR_STEP'; step: number | null }
  | { type: 'SET_INTRO_OPEN'; value: boolean }
  | { type: 'SET_LEADER'; id: string | null }
  | { type: 'SET_LEADER_HEADING'; deg: number }
  | { type: 'SET_TOOL'; tool: MapTool }
  | { type: 'SET_PLAY_AREA'; polygon: [number, number][] }
  | { type: 'MOVE_VERTEX'; index: number; position: [number, number] }
  | { type: 'REMOVE_VERTEX'; index: number }
  | { type: 'SET_EDIT_AREA'; value: boolean }
  | { type: 'RESET_PLAY_AREA' }
  | { type: 'APPLY_DIVIDER'; divider: [number, number][] }
  | { type: 'CLEAR_DIVIDERS' }
  | { type: 'LOG'; text: string; tone?: LogEntry['tone'] };

function now(): string {
  return new Date().toLocaleTimeString('en-GB', { hour12: false });
}

let beaconSeq = 0;

function distance(a: [number, number], b: [number, number]): number {
  const dx = (a[0] - b[0]) * Math.cos((b[1] * Math.PI) / 180) * 111320;
  const dy = (a[1] - b[1]) * 110540;
  return Math.hypot(dx, dy);
}

function logEntry(text: string, tone: LogEntry['tone'] = 'info'): LogEntry {
  return { time: now(), text, tone };
}

/** area of a closed lng/lat ring, in km² */
export function polygonAreaKm2(ring: [number, number][]): number {
  const pts = ring.slice(0, -1);
  if (pts.length < 3) return 0;
  const lat0 = (pts.reduce((s, p) => s + p[1], 0) / pts.length) * (Math.PI / 180);
  const mLng = 111320 * Math.cos(lat0);
  const mLat = 110540;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    sum += x1 * mLng * (y2 * mLat) - x2 * mLng * (y1 * mLat);
  }
  return Math.abs(sum / 2) / 1e6;
}

function applyPlay(state: State, playId: string, target = 'all'): State {
  const inTarget = (d: DroneState) => {
    if (target === 'all') return true;
    const g = state.groups.find((g) => g.id === target);
    return !!g && g.droneIds.includes(d.id);
  };
  const targetLabel = target === 'all' ? 'all airframes' : `group ${state.groups.find((g) => g.id === target)?.name ?? target}`;

  // dynamic survey plays: "survey-<sectorId>", generated from current sectors
  if (playId.startsWith('survey-')) {
    const sector = playId.slice('survey-'.length);
    const eff = effectiveParams(state.sectors.find((s) => s.id === sector), state.params);
    const drones = state.drones.map((d) =>
      d.status === 'rtb' || !inTarget(d)
        ? d
        : { ...d, status: 'active' as const, play: `Survey ${sector}`, sector, altitudeM: eff.altitudeM, speedMps: eff.speedMps },
    );
    const entry = logEntry(`PLAY “Survey ${sector}” — ${targetLabel} sweep sector ${sector}`, 'ok');
    return { ...state, drones, log: [entry, ...state.log].slice(0, 80) };
  }

  const play = PLAYS.find((p) => p.id === playId);
  if (!play) return state;

  let drones = state.drones.map((d) => ({ ...d }));
  const targets = drones.filter(inTarget);
  let affected = 0;
  let note = '';

  switch (playId) {
    case 'focus': {
      const hs = state.mission.hotspots.find((h) => h.id === state.selectedHotspotId);
      if (!hs) return state;
      const ranked = targets
        .filter((d) => d.status === 'active')
        .sort((a, b) => distance(a.position, hs.position) - distance(b.position, hs.position))
        .slice(0, 3);
      for (const d of ranked) {
        d.play = `Focus ${hs.id}`;
        d.status = 'active';
        affected++;
      }
      note = `${affected} nearest airframes retasked to ${hs.id} (${hs.label})`;
      break;
    }
    case 'orbit': {
      const hs = state.mission.hotspots.find((h) => h.id === state.selectedHotspotId);
      if (!hs) return state;
      for (const d of targets) {
        if (d.status === 'active') {
          d.play = `Orbit ${hs.id}`;
          affected++;
        }
      }
      note = `airframes ringing ${hs.id} at 60 m radius`;
      break;
    }
    case 'perimeter': {
      for (const d of targets) {
        if (d.status !== 'rtb') {
          d.status = 'active';
          d.play = 'Perimeter sweep';
          affected++;
        }
      }
      note = 'airframes tracing AO boundary';
      break;
    }
    case 'disperse': {
      for (const d of targets) {
        if (d.status !== 'rtb') {
          d.status = 'active';
          d.play = 'Disperse';
          affected++;
        }
      }
      note = `max spacing (${state.params.spacingM * 2} m), spreading across the AO`;
      break;
    }
    case 'hold': {
      for (const d of targets) {
        if (d.status === 'active') {
          d.status = 'hold';
          d.play = 'Hold pattern';
          affected++;
        }
      }
      note = 'loitering in place, sensors hot';
      break;
    }
    case 'resume': {
      for (const d of targets) {
        if (d.status === 'hold' || d.status === 'rtb') {
          d.status = 'active';
          if (d.play === 'Hold pattern' || d.play === 'RTB') d.play = null;
          affected++;
        }
      }
      note = 'holds released, resuming assigned tasks';
      break;
    }
    case 'rtb': {
      for (const d of targets) {
        d.status = 'rtb';
        d.play = 'RTB';
        affected++;
      }
      note = 'all airframes returning to FOB Ridgeline';
      break;
    }
  }

  const entry = logEntry(`PLAY “${play.label}” — ${note}`, 'ok');
  return { ...state, drones, log: [entry, ...state.log].slice(0, 80) };
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'APPLY_PLAY':
      return applyPlay(state, action.playId, action.target ?? 'all');

    case 'SELECT_DRONE':
      return { ...state, selectedDroneId: action.id };

    case 'SELECT_HOTSPOT':
      return { ...state, selectedHotspotId: action.id };

    case 'SET_PARAM': {
      const params = { ...state.params, [action.key]: action.value };
      // global altitude/speed apply to airframes whose sector has no override
      let drones = state.drones;
      if (action.key === 'altitudeM' || action.key === 'speedMps') {
        const key = action.key;
        drones = state.drones.map((d) => {
          if (d.status === 'rtb') return d;
          const sec = state.sectors.find((s) => s.id === d.sector);
          if (sec?.params?.[key] !== undefined) return d; // sector override wins
          return { ...d, [key]: action.value } as DroneState;
        });
      }
      return { ...state, params, drones };
    }

    case 'SET_SECTOR_PARAMS': {
      const sectors = state.sectors.map((s) =>
        s.id === action.sectorId ? { ...s, params: action.params ?? undefined } : s,
      );
      const sector = sectors.find((s) => s.id === action.sectorId);
      const eff = effectiveParams(sector, state.params);
      // apply override live to airframes currently in this sector
      const drones = state.drones.map((d) =>
        d.sector === action.sectorId && d.status !== 'rtb'
          ? { ...d, altitudeM: eff.altitudeM, speedMps: eff.speedMps }
          : d,
      );
      return { ...state, sectors, drones };
    }

    case 'SET_ALGORITHM': {
      const algo = ALGORITHMS.find((a) => a.id === action.algorithm);
      return {
        ...state,
        algorithm: action.algorithm,
        log: [logEntry(`ALGORITHM → ${algo?.label ?? action.algorithm} (${algo?.desc ?? ''})`, 'ok'), ...state.log].slice(0, 80),
      };
    }

    case 'ADD_BEACON': {
      const beacon: Beacon = { id: `B${++beaconSeq}`, kind: action.kind, shape: action.shape };
      const desc =
        action.shape.type === 'circle'
          ? `circle ⌀ ${Math.round(action.shape.radiusM)}m`
          : action.shape.type === 'polygon'
            ? `polygon ${action.shape.ring.length - 1} pts`
            : `stroke ${Math.round(action.shape.widthM)}m wide`;
      return {
        ...state,
        beacons: [...state.beacons, beacon],
        log: [
          logEntry(
            `VIRTUAL BEACON ${beacon.id} placed (${action.kind === 'attract' ? '⊕ attractive' : '⊖ repulsive'} · ${desc})`,
            'warn',
          ),
          ...state.log,
        ].slice(0, 80),
      };
    }

    case 'REMOVE_BEACON':
      return { ...state, beacons: state.beacons.filter((b) => b.id !== action.id) };

    case 'SET_BEACON_KIND':
      return { ...state, beaconKind: action.kind };

    case 'SET_STROKE_WIDTH':
      return { ...state, strokeWidthM: action.widthM };

    case 'TOGGLE_SELECT': {
      const has = state.selection.includes(action.id);
      return { ...state, selection: has ? state.selection.filter((s) => s !== action.id) : [...state.selection, action.id] };
    }

    case 'SET_GROUP_MODE':
      return { ...state, groupMode: action.mode, selection: action.mode === 'select' ? state.selection : [] };

    case 'CREATE_GROUP': {
      const ids = [...new Set(action.droneIds)].filter((id) => state.drones.some((d) => d.id === id));
      if (ids.length === 0) {
        return { ...state, log: [logEntry('GROUP: select at least one airframe first', 'warn'), ...state.log].slice(0, 80) };
      }
      const n = state.groups.length;
      const group: DroneGroup = {
        id: `g${Date.now().toString(36)}${n}`,
        name: GROUP_NAMES[n % GROUP_NAMES.length],
        color: GROUP_COLORS[n % GROUP_COLORS.length],
        droneIds: ids,
      };
      return {
        ...state,
        groups: [...state.groups, group],
        selection: [],
        log: [logEntry(`GROUP ${group.name} created — ${ids.length} airframes`, 'ok'), ...state.log].slice(0, 80),
      };
    }

    case 'DELETE_GROUP':
      return { ...state, groups: state.groups.filter((g) => g.id !== action.id) };

    case 'DIVIDE_GROUPS': {
      const count = Math.max(1, Math.min(action.count, state.drones.length));
      // spatially coherent: sort by longitude, cut contiguous chunks (sizes differ by <= 1)
      const sorted = [...state.drones].sort((a, b) => a.position[0] - b.position[0]);
      const base = Math.floor(sorted.length / count);
      const rem = sorted.length % count;
      const groups: DroneGroup[] = [];
      let idx = 0;
      for (let i = 0; i < count; i++) {
        const size = base + (i < rem ? 1 : 0);
        if (size === 0) continue;
        const members = sorted.slice(idx, idx + size);
        idx += size;
        groups.push({
          id: `g${Date.now().toString(36)}${i}`,
          name: GROUP_NAMES[groups.length % GROUP_NAMES.length],
          color: GROUP_COLORS[groups.length % GROUP_COLORS.length],
          droneIds: members.map((m) => m.id),
        });
      }
      const preview = groups.map((g) => `${g.name}:${g.droneIds.length}`).join(' ');
      return {
        ...state,
        groups,
        selection: [],
        groupMode: null,
        log: [logEntry(`DIVIDE — ${sorted.length} airframes into ${groups.length} groups (${preview})`, 'ok'), ...state.log].slice(0, 80),
      };
    }

    case 'SET_PLAY_TARGET':
      return { ...state, playTarget: action.target };

    case 'SET_PANEL_TAB':
      return { ...state, panelTab: action.tab };

    case 'SET_TOUR_STEP':
      return { ...state, tourStep: action.step };

    case 'SET_INTRO_OPEN':
      return { ...state, introOpen: action.value };

    case 'SET_LEADER': {
      const leader = state.drones.find((d) => d.id === action.id);
      let drones = state.drones.map((d) => ({ ...d }));
      if (leader) {
        for (const d of drones) {
          if (d.id === leader.id) {
            d.play = 'LEADER';
          } else if (d.status === 'active' && d.play !== 'RTB') {
            d.play = `Follow ${leader.callsign}`;
          }
        }
      } else {
        for (const d of drones) {
          if (d.play === 'LEADER' || d.play?.startsWith('Follow ')) d.play = null;
        }
      }
      return {
        ...state,
        leaderId: action.id,
        drones,
        log: [
          logEntry(
            action.id
              ? `LEADER → ${leader?.callsign ?? action.id}; swarm in leader–follower mode`
              : 'Leader released, swarm resumes autonomous behavior',
            'ok',
          ),
          ...state.log,
        ].slice(0, 80),
      };
    }

    case 'SET_LEADER_HEADING': {
      const leader = state.drones.find((d) => d.id === state.leaderId);
      if (!leader) return state;
      const drones = state.drones.map((d) => (d.id === leader.id ? { ...d, heading: action.deg } : d));
      return {
        ...state,
        drones,
        log: [logEntry(`TELEOP ${leader.callsign} → heading ${String(action.deg).padStart(3, '0')}°`, 'info'), ...state.log].slice(0, 80),
      };
    }

    case 'SET_TOOL':
      return { ...state, tool: action.tool };

    case 'SET_PLAY_AREA': {
      const area = polygonAreaKm2(action.polygon);
      return {
        ...state,
        playArea: action.polygon,
        // a new play area invalidates the old subdivision — user re-divides it themselves
        sectors: [],
        dividers: [],
        log: [
          logEntry(
            `PLAY AREA redefined — ${action.polygon.length - 1} vertices, ${area.toFixed(2)} km² (sectors cleared, draw dividers to subdivide)`,
            'ok',
          ),
          ...state.log,
        ].slice(0, 80),
      };
    }

    case 'MOVE_VERTEX': {
      const ring = state.playArea.map((p, i) => {
        if (i === action.index) return action.position;
        if (action.index === 0 && i === state.playArea.length - 1) return action.position;
        return p;
      });
      return { ...state, playArea: ring };
    }

    case 'REMOVE_VERTEX': {
      const unique = state.playArea.slice(0, -1);
      if (unique.length <= 3) {
        return {
          ...state,
          log: [logEntry('PLAY AREA: a polygon needs at least 3 vertices', 'warn'), ...state.log].slice(0, 80),
        };
      }
      const next = unique.filter((_, i) => i !== action.index);
      return { ...state, playArea: [...next, next[0]] };
    }

    case 'SET_EDIT_AREA':
      return { ...state, editArea: action.value };

    case 'RESET_PLAY_AREA':
      return {
        ...state,
        playArea: state.mission.areaPolygon.map((p) => [...p] as [number, number]),
        log: [logEntry('PLAY AREA reset to default AO', 'info'), ...state.log].slice(0, 80),
      };

    case 'APPLY_DIVIDER': {
      // with no sectors yet, the first divider splits the play area itself
      const candidates: Sector[] =
        state.sectors.length > 0
          ? state.sectors
          : [{ id: 'S1', label: 'SECTOR S1', polygon: state.playArea }];
      const next = applyDividerToSectors(candidates, action.divider);
      if (!next) {
        return {
          ...state,
          log: [logEntry('DIVIDER did not cross the play area — no split', 'warn'), ...state.log].slice(0, 80),
        };
      }
      return {
        ...state,
        sectors: next,
        dividers: [...state.dividers, action.divider], // kept for the count only — not rendered
        log: [
          logEntry(
            `DIVIDER drawn — play area split into ${next.length} sectors (${next.map((s) => s.id).join(', ')})`,
            'ok',
          ),
          ...state.log,
        ].slice(0, 80),
      };
    }

    case 'CLEAR_DIVIDERS':
      return {
        ...state,
        sectors: [],
        dividers: [],
        log: [logEntry('Sectors & dividers cleared — draw dividers to subdivide the play area', 'info'), ...state.log].slice(0, 80),
      };

    case 'LOG':
      return { ...state, log: [logEntry(action.text, action.tone), ...state.log].slice(0, 80) };

    default:
      return state;
  }
}

interface MissionContextValue {
  mission: Mission;
  drones: DroneState[];
  log: LogEntry[];
  selectedDroneId: string | null;
  selectedHotspotId: string | null;
  applyPlay: (playId: string, target?: string) => void;
  selectDrone: (id: string | null) => void;
  selectHotspot: (id: string | null) => void;
  statusCounts: Record<DroneStatus, number>;
  avgBattery: number;
  params: SwarmParams;
  setParam: <K extends keyof SwarmParams>(key: K, value: SwarmParams[K]) => void;
  algorithm: SwarmAlgorithm;
  setAlgorithm: (a: SwarmAlgorithm) => void;
  beacons: Beacon[];
  beaconKind: BeaconKind;
  setBeaconKind: (k: BeaconKind) => void;
  strokeWidthM: number;
  setStrokeWidth: (w: number) => void;
  addBeacon: (kind: BeaconKind, shape: BeaconShape) => void;
  removeBeacon: (id: string) => void;
  leaderId: string | null;
  leader: DroneState | undefined;
  setLeader: (id: string | null) => void;
  setLeaderHeading: (deg: number) => void;
  groups: DroneGroup[];
  selection: string[];
  groupMode: 'select' | 'divide' | null;
  setGroupMode: (m: 'select' | 'divide' | null) => void;
  toggleSelect: (id: string) => void;
  createGroup: (droneIds: string[]) => void;
  deleteGroup: (id: string) => void;
  divideGroups: (count: number) => void;
  playTarget: string;
  setPlayTarget: (t: string) => void;
  groupOf: (droneId: string) => DroneGroup | undefined;
  setSectorParams: (sectorId: string, params: Partial<SwarmParams> | null) => void;
  getSectorParams: (sectorId: string) => SwarmParams;
  panelTab: string;
  setPanelTab: (t: string) => void;
  tourStep: number | null;
  setTourStep: (s: number | null) => void;
  introOpen: boolean;
  setIntroOpen: (v: boolean) => void;
  tool: MapTool;
  setTool: (t: MapTool) => void;
  playArea: [number, number][];
  playAreaKm2: number;
  editArea: boolean;
  setPlayArea: (polygon: [number, number][]) => void;
  moveVertex: (index: number, position: [number, number]) => void;
  removeVertex: (index: number) => void;
  setEditArea: (v: boolean) => void;
  resetPlayArea: () => void;
  sectors: Sector[];
  dividers: [number, number][][];
  applyDivider: (divider: [number, number][]) => void;
  clearDividers: () => void;
  pushLog: (text: string, tone?: LogEntry['tone']) => void;
}

const MissionContext = createContext<MissionContextValue | null>(null);

export function MissionProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, {
    mission: missionData,
    drones: missionData.drones.map((d) => ({ ...d, speedMps: missionData.params.speedMps })),
    log: missionData.log,
    selectedDroneId: null,
    selectedHotspotId: null,
    params: missionData.params,
    algorithm: missionData.algorithm,
    beacons: [],
    beaconKind: 'attract',
    strokeWidthM: DEFAULT_STROKE_WIDTH_M,
    leaderId: null,
    groups: [],
    selection: [],
    groupMode: null,
    playTarget: 'all',
    panelTab: 'plays',
    tourStep: null,
    introOpen: true,
    tool: null,
    playArea: missionData.areaPolygon.map((p) => [...p] as [number, number]),
    editArea: false,
    sectors: missionData.sectors.map((s) => ({
      ...s,
      polygon: s.polygon.map((p) => [...p] as [number, number]),
    })),
    dividers: [],
  });

  const value = useMemo<MissionContextValue>(() => {
    const statusCounts: Record<DroneStatus, number> = { active: 0, hold: 0, rtb: 0 };
    let batt = 0;
    for (const d of state.drones) {
      statusCounts[d.status]++;
      batt += d.battery;
    }
    return {
      mission: state.mission,
      drones: state.drones,
      log: state.log,
      selectedDroneId: state.selectedDroneId,
      selectedHotspotId: state.selectedHotspotId,
      applyPlay: (playId, target) => dispatch({ type: 'APPLY_PLAY', playId, target }),
      selectDrone: (id) => dispatch({ type: 'SELECT_DRONE', id }),
      selectHotspot: (id) => dispatch({ type: 'SELECT_HOTSPOT', id }),
      statusCounts,
      avgBattery: state.drones.length ? Math.round(batt / state.drones.length) : 0,
      params: state.params,
      setParam: (key, value) => dispatch({ type: 'SET_PARAM', key, value }),
      algorithm: state.algorithm,
      setAlgorithm: (a) => dispatch({ type: 'SET_ALGORITHM', algorithm: a }),
      beacons: state.beacons,
      beaconKind: state.beaconKind,
      setBeaconKind: (k) => dispatch({ type: 'SET_BEACON_KIND', kind: k }),
      strokeWidthM: state.strokeWidthM,
      setStrokeWidth: (w) => dispatch({ type: 'SET_STROKE_WIDTH', widthM: w }),
      addBeacon: (kind, shape) => dispatch({ type: 'ADD_BEACON', kind, shape }),
      removeBeacon: (id) => dispatch({ type: 'REMOVE_BEACON', id }),
      leaderId: state.leaderId,
      leader: state.drones.find((d) => d.id === state.leaderId),
      setLeader: (id) => dispatch({ type: 'SET_LEADER', id }),
      setLeaderHeading: (deg) => dispatch({ type: 'SET_LEADER_HEADING', deg }),
      groups: state.groups,
      selection: state.selection,
      groupMode: state.groupMode,
      setGroupMode: (m) => dispatch({ type: 'SET_GROUP_MODE', mode: m }),
      toggleSelect: (id) => dispatch({ type: 'TOGGLE_SELECT', id }),
      createGroup: (droneIds) => dispatch({ type: 'CREATE_GROUP', droneIds }),
      deleteGroup: (id) => dispatch({ type: 'DELETE_GROUP', id }),
      divideGroups: (count) => dispatch({ type: 'DIVIDE_GROUPS', count }),
      playTarget: state.playTarget,
      setPlayTarget: (t) => dispatch({ type: 'SET_PLAY_TARGET', target: t }),
      groupOf: (droneId) => state.groups.find((g) => g.droneIds.includes(droneId)),
      setSectorParams: (sectorId, params) => dispatch({ type: 'SET_SECTOR_PARAMS', sectorId, params }),
      getSectorParams: (sectorId) =>
        effectiveParams(state.sectors.find((s) => s.id === sectorId), state.params),
      panelTab: state.panelTab,
      setPanelTab: (t) => dispatch({ type: 'SET_PANEL_TAB', tab: t }),
      tourStep: state.tourStep,
      setTourStep: (s) => dispatch({ type: 'SET_TOUR_STEP', step: s }),
      introOpen: state.introOpen,
      setIntroOpen: (v) => dispatch({ type: 'SET_INTRO_OPEN', value: v }),
      tool: state.tool,
      setTool: (t) => dispatch({ type: 'SET_TOOL', tool: t }),
      playArea: state.playArea,
      playAreaKm2: polygonAreaKm2(state.playArea),
      editArea: state.editArea,
      setPlayArea: (polygon) => dispatch({ type: 'SET_PLAY_AREA', polygon }),
      moveVertex: (index, position) => dispatch({ type: 'MOVE_VERTEX', index, position }),
      removeVertex: (index) => dispatch({ type: 'REMOVE_VERTEX', index }),
      setEditArea: (v) => dispatch({ type: 'SET_EDIT_AREA', value: v }),
      resetPlayArea: () => dispatch({ type: 'RESET_PLAY_AREA' }),
      sectors: state.sectors,
      dividers: state.dividers,
      applyDivider: (divider) => dispatch({ type: 'APPLY_DIVIDER', divider }),
      clearDividers: () => dispatch({ type: 'CLEAR_DIVIDERS' }),
      pushLog: (text, tone) => dispatch({ type: 'LOG', text, tone }),
    };
  }, [state]);

  return <MissionContext.Provider value={value}>{children}</MissionContext.Provider>;
}

export function useMission(): MissionContextValue {
  const ctx = useContext(MissionContext);
  if (!ctx) throw new Error('useMission must be used within MissionProvider');
  return ctx;
}
