import { useMission } from '../state/mission';
import PlaysSection from './controls/PlaysSection';
import AreaSection from './controls/AreaSection';
import ParamsSection from './controls/ParamsSection';
import EnvironmentSection from './controls/EnvironmentSection';
import LeaderSection from './controls/LeaderSection';

const KIND_ICON: Record<string, string> = {
  fire: '🔥',
  structure: '⌂',
  people: '⚠',
  smoke: '🌫',
};

const TABS = [
  { id: 'plays', label: 'PLAYS', title: 'i) behavior & algorithm selection' },
  { id: 'area', label: 'AREA', title: 'play area editor' },
  { id: 'params', label: 'PARAMS', title: 'ii) parameter setting' },
  { id: 'env', label: 'ENV', title: 'iii) environmental influence' },
  { id: 'leader', label: 'LEADER', title: 'iv) leader selection' },
] as const;

export default function RightPanel() {
  const { mission, log, selectedHotspotId, selectHotspot, panelTab, setPanelTab } = useMission();
  const tab = panelTab as (typeof TABS)[number]['id'];
  const selectedHotspot = mission.hotspots.find((h) => h.id === selectedHotspotId) ?? null;

  return (
    <aside className="panel right-panel">
      <div className="panel-title">SWARM CONTROL</div>

      <div className="ctl-tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={`ctl-tab ${tab === t.id ? 'active' : ''}`}
            title={t.title}
            onClick={() => setPanelTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="ctl-scroll">
        {tab === 'plays' && <PlaysSection />}
        {tab === 'area' && <AreaSection />}
        {tab === 'params' && <ParamsSection />}
        {tab === 'env' && <EnvironmentSection />}
        {tab === 'leader' && <LeaderSection />}
      </div>

      <div className="panel-subtitle">HOTSPOTS <span className="dim">— click on map or list</span></div>
      <div className="hotspot-list">
        {mission.hotspots.map((h) => (
          <button
            key={h.id}
            className={`hotspot-row kind-${h.kind} ${selectedHotspotId === h.id ? 'selected' : ''}`}
            onClick={() => selectHotspot(selectedHotspotId === h.id ? null : h.id)}
          >
            <span className="hs-icon">{KIND_ICON[h.kind]}</span>
            <span className="hs-text">
              <b>{h.id}</b> {h.label}
            </span>
            <span className="hs-int">{Math.round(h.intensity * 100)}%</span>
          </button>
        ))}
      </div>
      {selectedHotspot && (
        <div className="hotspot-detail">
          <b>{selectedHotspot.id}</b> — {selectedHotspot.label}. Intensity{' '}
          {Math.round(selectedHotspot.intensity * 100)}%. Use “Focus Hotspot” / “Orbit Hotspot” plays to
          retask airframes onto it.
        </div>
      )}

      <div className="panel-subtitle">EVENT LOG</div>
      <div className="event-log">
        {log.map((e, i) => (
          <div key={i} className={`log-entry tone-${e.tone ?? 'info'}`}>
            <span className="log-time">{e.time}</span>
            <span>{e.text}</span>
          </div>
        ))}
      </div>
    </aside>
  );
}
