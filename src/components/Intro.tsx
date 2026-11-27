import { useState } from 'react';
import { useMission } from '../state/mission';
import { cite } from '../data/references';
import ReferencesModal from './ReferencesModal';

const FEATURES: string[] = [
  'Map + live 3D photogrammetry of the site, fused from swarm imagery — tilt for 2D/3D, drop-lines show each drone’s altitude',
  'Play area & sectors — draw the AO, split it with dividers, set per-sector altitude / speed / spacing (AREA)',
  'Swarm groups (ALPHA, BRAVO…) and plays aimed at one group or all (PLAYS)',
  'Swarm-wide params & algorithm picker — boids / lawn-mower coverage / leader–follower (PARAMS)',
  'Virtual beacons — attract / repel fields as circles, polygons or walls (ENV)',
  'Leader control — pick a leader airframe, steer it with the teleop pad (LEADER)',
  'Event log + a guided in-app tour (? Tour, top right)',
];

interface Decision {
  text: string;
  refs: string[];
}

// keep in sync with the README "Choices & interactive walkthrough" + Bibliography
const DECISIONS: Decision[] = [
  {
    text: 'Play-based control, not action-based: the operator activates plays and priorities; the swarm autonomously distributes airframes across them',
    refs: ['verhagen2026', 'barca2026'],
  },
  {
    text: 'Live 3D photogrammetry layered on the map for situational awareness — AR-style dashboards are strongly preferred by operators',
    refs: ['barca2026'],
  },
  {
    text: 'Grouping + leader–follower: commanding one leader of a group lowers cognitive load vs. steering every airframe',
    refs: ['olapade2026'],
  },
  {
    text: 'Sectors with per-sector parameter overrides — forest, open field and civilian areas each get their own altitude / speed / caution',
    refs: ['verhagen2026', 'dasilva2024'],
  },
  {
    text: 'Environmental influence: attract / repel beacons keep the swarm out of danger zones and focused on hotspots',
    refs: ['dasilva2024', 'barca2026'],
  },
];

/** Intro overlay shown on every open: what this project is, what it has, why it is designed this way. */
export default function Intro() {
  const { mission, introOpen, setIntroOpen, setTourStep } = useMission();
  const [showRefs, setShowRefs] = useState(false);

  if (!introOpen) return null;

  const close = () => setIntroOpen(false);
  const startTour = () => {
    setIntroOpen(false);
    setTourStep(0);
  };

  return (
    <>
      <div className="intro-overlay" onClick={close}>
        <div className="intro-card" onClick={(e) => e.stopPropagation()}>
          <div className="intro-kicker">Welcome</div>
          <h2>◈ SWARM-DASH</h2>
          <p className="intro-about">
            A disaster-response command dashboard: one field operator commands a whole drone swarm from a
            single screen to gather intel and support relief efforts. Instead of flying each drone, the
            operator sets high-level plays and the swarm’s own algorithms decide which airframe does what.
            Demo scenario: {mission.name} ({mission.code}) — {mission.location}.
          </p>
          <p className="intro-disclaimer">
            ⚠ DEMO ONLY — the drones are not simulated and do not actually fly. Controls update the
            dashboard state (drone list, map colors, event log) as a snapshot, but no airframes move.
            This is a demo dashboard, not a live flight-control system.
          </p>

          <h3>What the dashboard has</h3>
          <ul className="intro-list">
            {FEATURES.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>

          <h3>Design decisions — based on HSI research</h3>
          <ul className="intro-decisions">
            {DECISIONS.map((d, i) => (
              <li key={i}>
                {d.text}{' '}
                <span className="intro-cite">📖 {d.refs.map((r) => cite(r)).join(' · ')}</span>
              </li>
            ))}
          </ul>
          <button className="tour-refs-btn" onClick={() => setShowRefs(true)}>
            📖 full references
          </button>

          <div className="intro-nav">
            <button className="vbtn" onClick={close}>
              Skip
            </button>
            <button className="vbtn primary" onClick={startTour}>
              Take the tour →
            </button>
          </div>
        </div>
      </div>
      {showRefs && (
        <div className="intro-refs">
          <ReferencesModal onClose={() => setShowRefs(false)} />
        </div>
      )}
    </>
  );
}
