import { ALGORITHMS, PLAYS, useMission, type PlayDef } from '../../state/mission';

/** Control method i) behavior & algorithm selection: plays + swarm algorithm library. */
export default function PlaysSection() {
  const {
    selectedHotspotId,
    applyPlay,
    algorithm,
    setAlgorithm,
    mission,
    sectors,
    groups,
    playTarget,
    setPlayTarget,
    getSectorParams,
  } = useMission();
  const selectedHotspot = mission.hotspots.find((h) => h.id === selectedHotspotId) ?? null;

  // one survey play per current sector (sectors change when the play area is divided)
  const plays: PlayDef[] = [
    ...sectors.map((s) => {
      const eff = getSectorParams(s.id);
      return {
        id: `survey-${s.id}`,
        label: `Survey ${s.id}`,
        icon: '▦',
        desc: `Sweep ${s.label.toLowerCase()} — lawnmower · ${eff.altitudeM}m · ${eff.speedMps}m/s`,
      };
    }),
    ...PLAYS,
  ];

  return (
    <div className="ctl-section">
      <div className="ctl-heading">
        i) BEHAVIOR & ALGORITHM SELECTION
        <span className="ctl-note">operator picks preset behaviors ("plays") or a swarm algorithm; autonomy handles the rest</span>
      </div>

      <div className="panel-subtitle">SWARM ALGORITHM</div>
      <div className="algo-row">
        {ALGORITHMS.map((a) => (
          <button
            key={a.id}
            className={`algo-chip ${algorithm === a.id ? 'active' : ''}`}
            title={a.desc}
            onClick={() => setAlgorithm(a.id)}
          >
            {a.label}
          </button>
        ))}
      </div>

      <div className="panel-subtitle">
        PLAYS <span className="dim">— behavior presets</span>
      </div>
      <div className="target-row">
        <span className="dim">target:</span>
        <button
          className={`algo-chip ${playTarget === 'all' ? 'active' : ''}`}
          onClick={() => setPlayTarget('all')}
        >
          ALL
        </button>
        {groups.map((g) => (
          <button
            key={g.id}
            className={`algo-chip ${playTarget === g.id ? 'active' : ''}`}
            style={playTarget === g.id ? { borderColor: g.color, color: g.color } : {}}
            onClick={() => setPlayTarget(g.id)}
          >
            {g.name}
          </button>
        ))}
      </div>
      {sectors.length === 0 && (
        <div className="ctl-hint">
          no sectors yet — go to the <b>AREA</b> tab and draw a divider across the play area to create them
        </div>
      )}
      <div className="plays-grid">
        {plays.map((p) => {
          const disabled = p.needsHotspot && !selectedHotspotId;
          return (
            <button
              key={p.id}
              className="play-btn"
              disabled={disabled}
              title={disabled ? 'Select a hotspot on the map first' : p.desc}
              onClick={() => applyPlay(p.id, playTarget)}
            >
              <span className="play-icon">{p.icon}</span>
              <span className="play-label">{p.label}</span>
              <span className="play-desc">
                {disabled ? `needs hotspot${selectedHotspot ? '' : ' — select one on the map'}` : p.desc}
              </span>
            </button>
          );
        })}
      </div>
      {selectedHotspot && (
        <div className="ctl-hint">target hotspot: <b>{selectedHotspot.id}</b> {selectedHotspot.label}</div>
      )}
    </div>
  );
}
