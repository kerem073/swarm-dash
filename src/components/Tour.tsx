import { useEffect, useState } from 'react';
import { useMission } from '../state/mission';
import { mapRef } from '../map/mapInstance';
import { cite } from '../data/references';
import ReferencesModal from './ReferencesModal';

interface Step {
  title: string;
  body: string;
  target: string;
  tab?: string;
  onEnter?: () => void;
  refs?: string[];
}

const TOUR_DONE_KEY = 'drone-dash-tour-done';

/** Guided in-app tour: dims the UI, ring-highlights the relevant element per step. */
export default function Tour() {
  const {
    tourStep,
    setTourStep,
    setPanelTab,
    sectors,
    applyDivider,
    playArea,
    groups,
    divideGroups,
    introOpen,
  } = useMission();
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [showRefs, setShowRefs] = useState(false);

  const steps: Step[] = [
    {
      title: 'The map & the live 3D model',
      target: '.map-wrap',
      body: 'The burn scar is the photogrammetry fused from swarm imagery, layered on the map. Drag to pan, right-drag (two-finger) to rotate, Shift/⌘/Ctrl + drag to tilt + rotate, scroll to zoom — or use the 2D/3D buttons. In 3D every drone shows a dotted drop-line to the ground and its altitude.',
      onEnter: () => mapRef.current?.easeTo({ pitch: 58, duration: 900 }),
      refs: ['barca2026'],
    },
    {
      title: 'Draw the play area, split it into sectors',
      target: '.ctl-tabs',
      tab: 'area',
      body: 'AREA tab: draw the play area with the pen (click points, double-click/Enter to close) or drag a rectangle — vertex handles stay editable. Then a divider line or curve splits it into sectors S1, S2…',
      refs: ['verhagen2026', 'dasilva2024'],
      onEnter: () => {
        mapRef.current?.easeTo({ pitch: 0, duration: 600 });
        if (sectors.length === 0) {
          // make sure the tour always has sectors to show: cut the play area in half
          let lng = 0;
          let lat = 0;
          for (const p of playArea) {
            lng += p[0];
            lat += p[1];
          }
          lng /= playArea.length;
          lat /= playArea.length;
          applyDivider([
            [lng - 0.012, lat],
            [lng + 0.012, lat],
          ]);
        }
      },
    },
    {
      title: 'Per-sector play parameters',
      target: '.sector-params',
      tab: 'area',
      body: 'Each sector row has a ⚙ editor for per-sector overrides: altitude, speed, spacing, IR/LiDAR. Overrides win over the global PARAMS, apply live to airframes in the sector, and tilt the map to watch the drop-lines change.',
      refs: ['verhagen2026', 'dasilva2024'],
    },
    {
      title: 'Group the swarm',
      target: '.group-modes',
      body: 'Left panel: ◉ Select airframes in the list and Create group (ALPHA, BRAVO…), or ÷ Divide all airframes into N groups. Groups are colored on the map and in the list.',
      onEnter: () => {
        if (groups.length === 0) divideGroups(2);
      },
      refs: ['olapade2026'],
    },
    {
      title: 'Aim plays at a group',
      target: '.target-row',
      tab: 'plays',
      body: 'PLAYS tab: the target row (ALL / ALPHA / BRAVO) aims a play at one group — “Survey S1” with target ALPHA tasks only ALPHA. Plays also live here: focus/orbit hotspots, perimeter, hold, RTB. Everything lands in the event log.',
      refs: ['verhagen2026', 'dasilva2024'],
    },
    {
      title: 'Virtual beacons (environmental influence)',
      target: '.env-tools',
      tab: 'env',
      body: 'ENV tab: pick an attractive/repulsive field, then place a circle (click + drag radius), a polygon (pen clicks) or a stroke wall (drag + thickness). Beacons render as 3D volumes when tilted; drones inside light up.',
      refs: ['dasilva2024', 'barca2026'],
    },
    {
      title: 'Leader control',
      target: '.leader-row',
      tab: 'leader',
      body: 'LEADER tab: designate a leader airframe — gold ★ on the map, followers labeled “Follow X” — and command its heading with the teleop pad. The swarm’s own algorithm handles the rest.',
      refs: ['olapade2026', 'dasilva2024'],
    },
  ];

  // auto-start on first visit — but not while the intro overlay is up
  useEffect(() => {
    if (localStorage.getItem(TOUR_DONE_KEY)) return;
    if (introOpen) return;
    const t = setTimeout(() => setTourStep(0), 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [introOpen]);

  // position the highlight on the current step's target
  useEffect(() => {
    if (tourStep === null) return;
    const step = steps[tourStep];
    if (!step) return;
    if (step.tab) setPanelTab(step.tab);
    step.onEnter?.();
    const measure = () => {
      const el =
        document.querySelector(step.target) ??
        document.querySelector('.right-panel') ??
        document.querySelector('.map-wrap');
      setRect(el ? el.getBoundingClientRect() : null);
    };
    measure();
    const t = setTimeout(measure, 400); // after tab switch / layout settles
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourStep]);

  if (tourStep === null || !steps[tourStep]) return null;
  const step = steps[tourStep];

  const done = () => {
    localStorage.setItem(TOUR_DONE_KEY, '1');
    setTourStep(null);
  };

  // tooltip placement: below the highlight if there's room, else above
  const CARD_W = 330;
  const CARD_H = 190;
  let cardLeft = 16;
  let cardTop = 90;
  if (rect) {
    cardLeft = Math.min(Math.max(8, rect.left + rect.width / 2 - CARD_W / 2), window.innerWidth - CARD_W - 8);
    cardTop =
      rect.bottom + 14 + CARD_H < window.innerHeight
        ? rect.bottom + 14
        : Math.max(8, rect.top - 14 - CARD_H);
  }

  return (
    <div className="tour-overlay">
      {rect && (
        <div
          className="tour-hl"
          style={{ top: rect.top - 4, left: rect.left - 4, width: rect.width + 8, height: rect.height + 8 }}
        />
      )}
      <div className="tour-card" style={{ left: cardLeft, top: cardTop, width: CARD_W }}>
        <div className="tour-count">
          step {tourStep + 1} / {steps.length}
        </div>
        <h3>{step.title}</h3>
        <p>{step.body}</p>
        {step.refs && step.refs.length > 0 && (
          <div className="tour-refs">
            📖 {step.refs.map((r) => cite(r)).join(' · ')}
            <button className="tour-refs-btn" onClick={() => setShowRefs(true)}>
              references
            </button>
          </div>
        )}
        <div className="tour-nav">
          <button className="vbtn" onClick={done}>
            Skip
          </button>
          {tourStep > 0 && (
            <button className="vbtn" onClick={() => setTourStep(tourStep - 1)}>
              ← Back
            </button>
          )}
          {tourStep < steps.length - 1 ? (
            <button className="vbtn primary" onClick={() => setTourStep(tourStep + 1)}>
              Next →
            </button>
          ) : (
            <button className="vbtn primary" onClick={done}>
              Done ✓
            </button>
          )}
        </div>
      </div>
      {showRefs && <ReferencesModal onClose={() => setShowRefs(false)} />}
    </div>
  );
}
