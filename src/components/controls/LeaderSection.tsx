import { useMission } from '../../state/mission';

/** Control method iv) leader selection: command a subset (the leader) of the swarm. */
const PAD: { label: string; deg: number | null }[][] = [
  [{ label: 'NW', deg: 315 }, { label: 'N', deg: 0 }, { label: 'NE', deg: 45 }],
  [{ label: 'W', deg: 270 }, { label: '·', deg: null }, { label: 'E', deg: 90 }],
  [{ label: 'SW', deg: 225 }, { label: 'S', deg: 180 }, { label: 'SE', deg: 135 }],
];

export default function LeaderSection() {
  const { drones, leaderId, leader, setLeader, setLeaderHeading, algorithm, setAlgorithm } = useMission();

  return (
    <div className="ctl-section">
      <div className="ctl-heading">
        iv) LEADER SELECTION
        <span className="ctl-note">
          control a subset of the swarm: designate a leader airframe — the rest follow it
          (leader–follower). More direct forms (teleop) increase operator workload
        </span>
      </div>

      <div className="panel-subtitle">LEADER AIRFRAME</div>
      <div className="leader-row">
        <select
          value={leaderId ?? ''}
          onChange={(e) => {
            const id = e.target.value || null;
            setLeader(id);
            if (id && algorithm !== 'leader-follower') setAlgorithm('leader-follower');
          }}
        >
          <option value="">— none (fully autonomous) —</option>
          {drones.map((d) => (
            <option key={d.id} value={d.id}>
              {d.callsign} ({d.status})
            </option>
          ))}
        </select>
        {leader && (
          <button className="env-remove" onClick={() => setLeader(null)}>
            release
          </button>
        )}
      </div>
      {leader && (
        <div className="ctl-hint">
          <b>{leader.callsign}</b> is leader (heading {String(leader.heading).padStart(3, '0')}°). Followers show
          "Follow {leader.callsign}" in the airframe list.
        </div>
      )}

      <div className="panel-subtitle">TELEOP PAD — command leader heading</div>
      <div className={`teleop ${leader ? '' : 'disabled'}`}>
        {PAD.map((row, i) => (
          <div className="teleop-row" key={i}>
            {row.map((c) => (
              <button
                key={c.label}
                disabled={!leader || c.deg === null}
                onClick={() => c.deg !== null && setLeaderHeading(c.deg)}
              >
                {c.label}
              </button>
            ))}
          </div>
        ))}
      </div>
      {!leader && <div className="ctl-hint">pick a leader airframe above to enable the pad</div>}
    </div>
  );
}
