import { useEffect, useRef, useState } from 'react';
import { useMission } from '../../state/mission';
import type { MapTool, SwarmParams } from '../../types';

/** Play-area editor: draw a polygon by clicking points (dbl-click/Enter to close),
 *  or drag a rectangle. Dividers (line/curve) split the play area into sectors.
 *  Afterwards vertices are draggable handles (right-click deletes). */
export default function AreaSection() {
  const {
    playArea,
    playAreaKm2,
    editArea,
    tool,
    setTool,
    setEditArea,
    resetPlayArea,
    sectors,
    dividers,
    clearDividers,
    params,
    setSectorParams,
    getSectorParams,
    pushLog,
  } = useMission();
  const [expandedSector, setExpandedSector] = useState<string | null>(null);
  const logTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // fresh reader for the debounced log (avoids stale closures)
  const latestRef = useRef({ getSectorParams });
  latestRef.current = { getSectorParams };

  const drawing = tool === 'draw-polygon' || tool === 'draw-rect';
  const dividing = tool === 'divide-line' || tool === 'divide-curve';
  const arm = (t: MapTool) => {
    if (!t) return;
    setEditArea(false);
    setTool(tool === t ? null : t);
  };

  return (
    <div className="ctl-section">
      <div className="ctl-heading">
        PLAY AREA
        <span className="ctl-note">
          the area of operations the swarm works in — draw a new one, then drag its vertices to adjust
        </span>
      </div>

      <div className="env-tools">
        <button
          className={`env-btn phero ${tool === 'draw-polygon' ? 'armed' : ''}`}
          onClick={() => arm('draw-polygon')}
        >
          ✏ Draw polygon
        </button>
        <button
          className={`env-btn phero ${tool === 'draw-rect' ? 'armed' : ''}`}
          onClick={() => arm('draw-rect')}
        >
          ▭ Draw rectangle
        </button>
      </div>

      <div className="env-tools">
        <button
          className={`env-btn div ${tool === 'divide-line' ? 'armed' : ''}`}
          onClick={() => arm('divide-line')}
        >
          ÷ Divider — line
        </button>
        <button
          className={`env-btn div ${tool === 'divide-curve' ? 'armed' : ''}`}
          onClick={() => arm('divide-curve')}
        >
          〰 Divider — curve
        </button>
      </div>

      <div className="ctl-hint">
        {tool === 'draw-polygon' &&
          'click points on the map · double-click or Enter to close · Esc to cancel'}
        {tool === 'draw-rect' && 'drag on the map to draw the rectangle · release to apply'}
        {tool === 'divide-line' && 'click two points on the map — the play area is split along that line · Esc to cancel'}
        {tool === 'divide-curve' && 'drag a freehand curve on the map — sectors are split along it · release to apply'}
        {!drawing && !dividing && editArea && 'drag vertices to reshape · right-click a vertex to delete it'}
        {!drawing && !dividing && !editArea && 'arm a tool above, or edit the current area'}
      </div>

      <div className="panel-subtitle">
        SECTORS ({sectors.length}) · DIVIDERS ({dividers.length})
      </div>
      <div className="sector-chips">
        {sectors.length === 0 && (
          <span className="env-empty">none — a divider across the play area creates the first split</span>
        )}
        {dividers.length > 0 && (
          <button className="env-clear" onClick={clearDividers}>
            clear sectors
          </button>
        )}
      </div>
      {sectors.map((s) => (
        <SectorParamsEditor
          key={s.id}
          sector={s}
          global={params}
          expanded={expandedSector === s.id}
          onToggle={() => setExpandedSector(expandedSector === s.id ? null : s.id)}
          onChange={(p) => {
            setSectorParams(s.id, p);
            // debounce the log so slider drags don't spam
            if (logTimer.current) clearTimeout(logTimer.current);
            logTimer.current = setTimeout(() => {
              const eff = latestRef.current.getSectorParams(s.id);
              pushLog(
                `SECTOR ${s.id} params → ${eff.altitudeM}m · ${eff.speedMps}m/s · ${eff.spacingM}m · ${eff.ir ? 'IR' : ''}${eff.lidar ? '+LiDAR' : ''}`,
                'info',
              );
            }, 800);
          }}
          onClear={() => setSectorParams(s.id, null)}
        />
      ))}

      <div className="area-stats">
        <div className="stat">
          <span className="stat-val">
            {playArea.length - 1}
          </span>
          <span className="stat-key">vertices</span>
        </div>
        <div className="stat">
          <span className="stat-val">
            {playAreaKm2.toFixed(2)}
            <small> km²</small>
          </span>
          <span className="stat-key">play area</span>
        </div>
      </div>

      <div className="env-tools">
        {editArea && (
          <button className="env-btn" onClick={() => setEditArea(false)}>
            ✓ Done editing
          </button>
        )}
        {!editArea && (
          <button className="env-btn" onClick={() => setEditArea(true)}>
            ✎ Edit vertices
          </button>
        )}
        <button className="env-btn" onClick={resetPlayArea}>
          ↺ Reset to default AO
        </button>
      </div>
    </div>
  );
}

function SectorParamsEditor({
  sector,
  global,
  expanded,
  onToggle,
  onChange,
  onClear,
}: {
  sector: { id: string; params?: Partial<SwarmParams> };
  global: SwarmParams;
  expanded: boolean;
  onToggle: () => void;
  onChange: (p: Partial<SwarmParams>) => void;
  onClear: () => void;
}) {
  const eff = { ...global, ...(sector.params ?? {}) };
  const hasOverride = sector.params !== undefined;
  const summary = hasOverride
    ? `${eff.altitudeM}m · ${eff.speedMps}m/s · ${eff.spacingM}m${eff.ir ? ' · IR' : ''}${eff.lidar ? ' · LiDAR' : ''}`
    : 'inherits global';

  const set = (key: keyof SwarmParams, value: number | boolean) =>
    onChange({ ...(sector.params ?? {}), [key]: value });

  return (
    <div className="sector-params">
      <div className="sector-params-head" onClick={onToggle}>
        <span className="sector-chip">{sector.id}</span>
        <span className={`dim ${hasOverride ? 'override' : ''}`}>{summary}</span>
        <span className="sector-gear">⚙</span>
      </div>
      {expanded && (
        <div className="sector-params-body">
          <div className="param-row">
            <div className="param-head">
              <span>ALTITUDE</span>
              <b>{eff.altitudeM} m</b>
            </div>
            <input type="range" min={80} max={200} step={5} value={eff.altitudeM} onChange={(e) => set('altitudeM', Number(e.target.value))} />
          </div>
          <div className="param-row">
            <div className="param-head">
              <span>SPEED</span>
              <b>{eff.speedMps} m/s</b>
            </div>
            <input type="range" min={5} max={25} step={1} value={eff.speedMps} onChange={(e) => set('speedMps', Number(e.target.value))} />
          </div>
          <div className="param-row">
            <div className="param-head">
              <span>SPACING</span>
              <b>{eff.spacingM} m</b>
            </div>
            <input type="range" min={30} max={150} step={10} value={eff.spacingM} onChange={(e) => set('spacingM', Number(e.target.value))} />
          </div>
          <div className="toggle-row">
            <button className={`toggle ${eff.ir ? 'on' : ''}`} onClick={() => set('ir', !eff.ir)}>
              IR
            </button>
            <button className={`toggle ${eff.lidar ? 'on' : ''}`} onClick={() => set('lidar', !eff.lidar)}>
              LiDAR
            </button>
            {hasOverride && (
              <button className="env-clear" onClick={onClear}>
                clear override
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
