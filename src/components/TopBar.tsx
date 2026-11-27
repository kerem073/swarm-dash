import { useEffect, useState } from 'react';
import type maplibregl from 'maplibre-gl';
import { useMission } from '../state/mission';
import { mapRef, onMapReady } from '../map/mapInstance';

export default function TopBar() {
  const { mission, params, algorithm, setTourStep, setIntroOpen } = useMission();
  const [pitch, setPitch] = useState(0);
  const [updatedAgo, setUpdatedAgo] = useState(mission.stats.updatedAgoSec);
  const [dataGb, setDataGb] = useState(mission.stats.dataGb);

  // cosmetic "live" tickers
  useEffect(() => {
    const t = setInterval(() => {
      setUpdatedAgo((s) => (s >= 99 ? 3 : s + 1));
      setDataGb((g) => g + 0.02);
    }, 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let map: maplibregl.Map | null = null;
    const attach = () => {
      map = mapRef.current;
      if (!map) return;
      setPitch(Math.round(map.getPitch()));
      map.on('move', onMove);
    };
    const onMove = () => {
      if (map) setPitch(Math.round(map.getPitch()));
    };
    onMapReady(attach);
    return () => {
      map?.off('move', onMove);
    };
  }, []);

  const setView = (p: number) => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ pitch: p, duration: 700 });
    setPitch(p);
  };

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark">◈</span>
        <div className="brand-text">
          <b>SWARM-DASH</b>
          <span>
            {mission.name} · {mission.code}
          </span>
        </div>
      </div>

      <div className="top-chips">
        <div className="chip chip-model" title="Photogrammetry model fused from swarm imagery">
          <span className="chip-dot live" />
          3D MODEL v{mission.model.version} · updated {updatedAgo}s ago
        </div>
        <div className="chip">
          ▼ {dataGb.toFixed(1)} GB streamed
        </div>
        <div className="chip" title="current swarm parameters (control method ii)">
          ALT {params.altitudeM}m · SPD {params.speedMps}m/s · SPC {params.spacingM}m
        </div>
        <div className="chip" title="active swarm algorithm (control method i)">
          ⚙ {algorithm}
        </div>
        <div className="chip">
          {mission.location}
        </div>
      </div>

      <div className="view-controls">
        <button className={pitch === 0 ? 'vbtn active' : 'vbtn'} onClick={() => setView(0)}>
          2D
        </button>
        <button className={pitch > 0 ? 'vbtn active' : 'vbtn'} onClick={() => setView(62)}>
          3D
        </button>
        <button
          className="vbtn"
          title="Reset bearing"
          onClick={() => mapRef.current?.easeTo({ bearing: 0, duration: 500 })}
        >
          ⤾ N
        </button>
        <button className="vbtn tour-btn" title="About this dashboard" onClick={() => setIntroOpen(true)}>
          ℹ About
        </button>
        <button className="vbtn tour-btn" title="Start the guided tour" onClick={() => setTourStep(0)}>
          ? Tour
        </button>
        <span
          className="view-hint"
          title="drag = pan · right-drag (two-finger) = rotate · Shift/⌘/Ctrl + drag = tilt + rotate · ⌘/Ctrl + click = 2D/3D · scroll = zoom"
        >
          drag = pan · right-drag = rotate · Shift/⌘+drag = tilt + rotate · scroll = zoom
        </span>
      </div>
    </header>
  );
}
