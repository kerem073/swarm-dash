import { useEffect, useRef } from 'react';
import { useMission } from '../../state/mission';

/** Control method ii) parameter setting: sliders that retune the swarm algorithms. */
export default function ParamsSection() {
  const { params, setParam, pushLog, drones } = useMission();
  const logged = useRef(false);

  // debounce a log entry when the operator finishes adjusting parameters
  useEffect(() => {
    logged.current = false;
    const t = setTimeout(() => {
      if (!logged.current) {
        logged.current = true;
        pushLog(
          `PARAMS → altitude ${params.altitudeM}m · speed ${params.speedMps}m/s · spacing ${params.spacingM}m · sensors ${[
            params.ir && 'IR',
            params.lidar && 'LiDAR',
          ]
            .filter(Boolean)
            .join('+') || 'visual'}`,
          'info',
        );
      }
    }, 900);
    return () => clearTimeout(t);
  }, [params, pushLog]);

  const airborne = drones.filter((d) => d.status !== 'rtb').length;

  return (
    <div className="ctl-section">
      <div className="ctl-heading">
        ii) CONTROL VIA PARAMETER SETTING
        <span className="ctl-note">parameters influence behavior indirectly through robot–robot and robot–environment interaction</span>
      </div>

      <div className="param-row">
        <div className="param-head">
          <span>CRUISE ALTITUDE</span>
          <b>{params.altitudeM} m AGL</b>
        </div>
        <input
          type="range"
          min={80}
          max={200}
          step={5}
          value={params.altitudeM}
          onChange={(e) => setParam('altitudeM', Number(e.target.value))}
        />
        <div className="param-hint">applies live to {airborne} airborne airframes (watch the drop-lines in 3D)</div>
      </div>

      <div className="param-row">
        <div className="param-head">
          <span>FLIGHT SPEED</span>
          <b>{params.speedMps} m/s</b>
        </div>
        <input
          type="range"
          min={5}
          max={25}
          step={1}
          value={params.speedMps}
          onChange={(e) => setParam('speedMps', Number(e.target.value))}
        />
      </div>

      <div className="param-row">
        <div className="param-head">
          <span>SWARM SPACING</span>
          <b>{params.spacingM} m</b>
        </div>
        <input
          type="range"
          min={30}
          max={150}
          step={10}
          value={params.spacingM}
          onChange={(e) => setParam('spacingM', Number(e.target.value))}
        />
        <div className="param-hint">separation parameter of the flocking algorithm</div>
      </div>

      <div className="panel-subtitle">SENSORS</div>
      <div className="toggle-row">
        <button
          className={`toggle ${params.ir ? 'on' : ''}`}
          onClick={() => setParam('ir', !params.ir)}
        >
          IR camera
        </button>
        <button
          className={`toggle ${params.lidar ? 'on' : ''}`}
          onClick={() => setParam('lidar', !params.lidar)}
        >
          LiDAR
        </button>
      </div>
    </div>
  );
}
