import { useMission } from '../../state/mission';
import { describeBeaconShape, MIN_CIRCLE_RADIUS_M } from '../../map/beacons';
import type { MapTool } from '../../types';

/** Control method iii) environmental influence: virtual beacons as potential fields.
 *  Shapes: circle (click center, drag radius), polygon (pen-tool clicks), stroke/wall
 *  (freehand drag + thickness). */
export default function EnvironmentSection() {
  const {
    tool,
    setTool,
    beacons,
    removeBeacon,
    beaconKind,
    setBeaconKind,
    strokeWidthM,
    setStrokeWidth,
  } = useMission();

  const arm = (t: MapTool) => {
    if (!t) return;
    setTool(tool === t ? null : t);
  };

  return (
    <div className="ctl-section">
      <div className="ctl-heading">
        iii) ENVIRONMENTAL INFLUENCE
        <span className="ctl-note">
          modify the environment instead of the swarm: virtual beacons (attractive/repulsive potential
          fields) — the swarm keeps its own rules
        </span>
      </div>

      <div className="panel-subtitle">FIELD TYPE</div>
      <div className="env-tools">
        <button
          className={`env-btn attract ${beaconKind === 'attract' ? 'armed' : ''}`}
          onClick={() => setBeaconKind('attract')}
        >
          ⊕ Attractive field
        </button>
        <button
          className={`env-btn repel ${beaconKind === 'repel' ? 'armed' : ''}`}
          onClick={() => setBeaconKind('repel')}
        >
          ⊖ Repulsive field
        </button>
      </div>

      <div className="panel-subtitle">BEACON SHAPE</div>
      <div className="env-tools">
        <button
          className={`env-btn ${tool === 'beacon-circle' ? 'armed' : ''}`}
          onClick={() => arm('beacon-circle')}
        >
          ● Circle
        </button>
        <button
          className={`env-btn ${tool === 'beacon-polygon' ? 'armed' : ''}`}
          onClick={() => arm('beacon-polygon')}
        >
          ⬠ Polygon (pen)
        </button>
        <button
          className={`env-btn ${tool === 'beacon-stroke' ? 'armed' : ''}`}
          onClick={() => arm('beacon-stroke')}
        >
          〰 Stroke / wall
        </button>
      </div>

      {tool === 'beacon-stroke' && (
        <div className="param-row">
          <div className="param-head">
            <span>STROKE THICKNESS</span>
            <b>{strokeWidthM} m</b>
          </div>
          <input
            type="range"
            min={5}
            max={80}
            step={5}
            value={strokeWidthM}
            onChange={(e) => setStrokeWidth(Number(e.target.value))}
          />
        </div>
      )}

      <div className="ctl-hint">
        {tool === 'beacon-circle' &&
          `armed — click the center, drag for the radius (min ${MIN_CIRCLE_RADIUS_M} m), release to place`}
        {tool === 'beacon-polygon' &&
          'armed — click points (pen tool) · double-click or Enter to close · Esc to cancel'}
        {tool === 'beacon-stroke' && 'armed — drag a freehand line on the map; release to place the wall'}
        {!tool && 'pick a field type and a shape, then use it on the map'}
      </div>

      <div className="panel-subtitle">ACTIVE BEACONS ({beacons.length})</div>
      <div className="env-list">
        {beacons.length === 0 && <div className="env-empty">none placed</div>}
        {beacons.map((b) => (
          <div key={b.id} className={`env-row ${b.kind}`}>
            <span>
              <b>{b.id}</b> {b.kind === 'attract' ? '⊕' : '⊖'} {describeBeaconShape(b)}
            </span>
            <button className="env-remove" onClick={() => removeBeacon(b.id)}>
              ✕
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
