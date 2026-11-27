import { useState } from 'react';
import { useMission } from '../state/mission';
import type { DroneState } from '../state/mission';
import type { DroneGroup } from '../types';

function batteryClass(b: number): string {
  if (b <= 30) return 'low';
  if (b <= 60) return 'mid';
  return 'ok';
}

function statusLabel(d: DroneState): string {
  if (d.status === 'rtb') return 'RTB';
  if (d.status === 'hold') return 'HOLD';
  return d.play ?? 'ACTIVE';
}

function DroneRow({
  d,
  selected,
  inSelection,
  group,
  selectMode,
  onClick,
}: {
  d: DroneState;
  selected: boolean;
  inSelection: boolean;
  group: DroneGroup | undefined;
  selectMode: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className={`drone-row ${selected ? 'selected' : ''} ${inSelection ? 'in-selection' : ''}`}
      onClick={onClick}
    >
      <div className="drone-row-top">
        <span className={`status-dot ${d.status}`} />
        <b>{d.callsign}</b>
        {group && (
          <span className="group-chip" style={{ background: group.color }} title={`group ${group.name}`}>
            {group.name}
          </span>
        )}
        {d.sector && <span className="drone-sector">SEC {d.sector}</span>}
        <span className={`battery ${batteryClass(d.battery)}`}>{d.battery}%</span>
      </div>
      <div className="drone-row-sub">
        <span>{statusLabel(d)}</span>
        <span>{d.altitudeM} m · {d.speedMps ?? 0} m/s</span>
        {selectMode && <span className="dim">{inSelection ? '☑ selected' : '☐'}</span>}
      </div>
      <div className="battery-bar">
        <i className={batteryClass(d.battery)} style={{ width: `${d.battery}%` }} />
      </div>
    </button>
  );
}

function GroupsBlock() {
  const { groups, deleteGroup, groupMode, setGroupMode, selection, createGroup, drones, divideGroups } = useMission();
  const [divideCount, setDivideCount] = useState(3);

  return (
    <>
      <div className="group-modes">
        <button
          className={`vbtn ${groupMode === 'select' ? 'active' : ''}`}
          onClick={() => setGroupMode(groupMode === 'select' ? null : 'select')}
        >
          ◉ Select
        </button>
        <button
          className={`vbtn ${groupMode === 'divide' ? 'active' : ''}`}
          onClick={() => setGroupMode(groupMode === 'divide' ? null : 'divide')}
        >
          ÷ Divide
        </button>
      </div>

      {groupMode === 'select' && (
        <div className="ctl-hint">
          click airframes in the list to select them
          <button
            className="group-create"
            disabled={selection.length === 0}
            onClick={() => createGroup(selection)}
          >
            ✚ Create group ({selection.length})
          </button>
        </div>
      )}

      {groupMode === 'divide' && (
        <div className="ctl-hint divide-box">
          <div className="param-head">
            <span>DIVIDE ALL {drones.length} AIRFRAMES INTO</span>
            <b>{divideCount} groups</b>
          </div>
          <input
            type="range"
            min={1}
            max={Math.min(6, drones.length)}
            value={divideCount}
            onChange={(e) => setDivideCount(Number(e.target.value))}
          />
          <div className="param-hint">
            {(() => {
              const base = Math.floor(drones.length / divideCount);
              const rem = drones.length % divideCount;
              const sizes = Array.from({ length: divideCount }, (_, i) => base + (i < rem ? 1 : 0)).filter((s) => s > 0);
              return `split: ${sizes.join(' / ')} (spatial, west → east)`;
            })()}
          </div>
          <button className="group-create" onClick={() => divideGroups(divideCount)}>
            Apply divide
          </button>
        </div>
      )}

      {groups.length > 0 && (
        <div className="group-list">
          {groups.map((g) => (
            <div key={g.id} className="group-row">
              <span className="group-dot" style={{ background: g.color }} />
              <b>{g.name}</b>
              <span className="dim">
                {g.droneIds.length} — {g.droneIds.map((id) => drones.find((d) => d.id === id)?.callsign).join(', ')}
              </span>
              <button className="env-remove" onClick={() => deleteGroup(g.id)}>
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export default function LeftPanel() {
  const {
    mission,
    drones,
    statusCounts,
    avgBattery,
    selectedDroneId,
    selectDrone,
    playAreaKm2,
    selection,
    groupMode,
    toggleSelect,
    groupOf,
  } = useMission();
  const selected = drones.find((d) => d.id === selectedDroneId);

  return (
    <aside className="panel left-panel">
      <div className="panel-title">SWARM OVERVIEW</div>
      <div className="stats-grid">
        <div className="stat">
          <span className="stat-val">
            {statusCounts.active}
            <small>/{drones.length}</small>
          </span>
          <span className="stat-key">active</span>
        </div>
        <div className="stat">
          <span className="stat-val">{avgBattery}<small>%</small></span>
          <span className="stat-key">avg battery</span>
        </div>
        <div className="stat">
          <span className="stat-val">{mission.stats.coveredPct}<small>%</small></span>
          <span className="stat-key">AO covered</span>
        </div>
        <div className="stat">
          <span className="stat-val">{playAreaKm2.toFixed(1)}<small>km²</small></span>
          <span className="stat-key">play area</span>
        </div>
        <div className="stat">
          <span className="stat-val">{statusCounts.hold}</span>
          <span className="stat-key">holding</span>
        </div>
        <div className="stat">
          <span className="stat-val">{statusCounts.rtb}</span>
          <span className="stat-key">returning</span>
        </div>
      </div>

      <GroupsBlock />

      <div className="panel-subtitle">
        AIRFRAMES <span className="dim">— {groupMode === 'select' ? 'click to add to selection' : 'click to highlight on map'}</span>
      </div>
      <div className="drone-list">
        {drones.map((d) => (
          <DroneRow
            key={d.id}
            d={d}
            selected={d.id === selectedDroneId}
            inSelection={selection.includes(d.id)}
            group={groupOf(d.id)}
            selectMode={groupMode === 'select'}
            onClick={() =>
              groupMode === 'select'
                ? toggleSelect(d.id)
                : selectDrone(selectedDroneId === d.id ? null : d.id)
            }
          />
        ))}
      </div>

      <div className="feed-box">
        <div className="feed-head">
          <span className="rec-dot" />
          {selected ? `${selected.callsign} · DOWNLINK` : 'NO AIRFRAME SELECTED'}
        </div>
        <div className="feed-screen">
          {selected ? (
            <>
              <div className="feed-static" />
              <div className="feed-hud">
                <span>ALT {selected.altitudeM}m</span>
                <span>BAT {selected.battery}%</span>
                <span>IR+Lidar</span>
              </div>
            </>
          ) : (
            <div className="feed-empty">select an airframe to open its feed</div>
          )}
        </div>
      </div>
    </aside>
  );
}
