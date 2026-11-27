import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useMission } from '../state/mission';
import { mapRef, emitMapReady } from '../map/mapInstance';
import { makePhotogrammetryLayer } from '../map/customLayer';
import { groundAltAtLngLat } from '../map/terrain';
import { circleRingLL } from '../map/sectors';
import { MIN_CIRCLE_RADIUS_M } from '../map/beacons';
import { Overlays, type OverlayData } from '../map/overlays';

function distM(a: [number, number], b: [number, number]): number {
  const dx = (a[0] - b[0]) * Math.cos((b[1] * Math.PI) / 180) * 111320;
  const dy = (a[1] - b[1]) * 110540;
  return Math.hypot(dx, dy);
}

function rectRing(a: [number, number], b: [number, number]): [number, number][] {
  const lng1 = Math.min(a[0], b[0]);
  const lng2 = Math.max(a[0], b[0]);
  const lat1 = Math.min(a[1], b[1]);
  const lat2 = Math.max(a[1], b[1]);
  return [
    [lng1, lat1],
    [lng2, lat1],
    [lng2, lat2],
    [lng1, lat2],
    [lng1, lat1],
  ];
}

export default function MapView() {
  const containerRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const overlaysRef = useRef<Overlays | null>(null);
  const dataRef = useRef<() => OverlayData>(() => ({}) as OverlayData);
  const {
    mission,
    drones,
    selectedDroneId,
    selectedHotspotId,
    selectHotspot,
    beacons,
    beaconKind,
    strokeWidthM,
    leaderId,
    groups,
    tool,
    addBeacon,
    setTool,
    playArea,
    editArea,
    setPlayArea,
    setEditArea,
    moveVertex,
    removeVertex,
    sectors,
    applyDivider,
    pushLog,
  } = useMission();

  // in-progress draw (polygon points or rect ring) — kept in a ref for the tool effect
  const [draft, setDraft] = useState<[number, number][] | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  // refs for the one-time map/layer setup below
  const beaconsRef = useRef(beacons);
  beaconsRef.current = beacons;
  const playAreaRef = useRef(playArea);
  playAreaRef.current = playArea;
  const sectorsRef = useRef(sectors);
  sectorsRef.current = sectors;

  const finishPolygon = (pts: [number, number][]) => {
    if (pts.length < 3) {
      pushLog('PLAY AREA: need at least 3 points — keep clicking, or Esc to cancel', 'warn');
      return;
    }
    setPlayArea([...pts, pts[0]]);
    setEditArea(true);
    setDraft(null);
    setTool(null);
  };

  // keep a live getter so the overlay rAF loop always reads fresh state
  dataRef.current = () => ({
    drones,
    hotspots: mission.hotspots,
    sectors,
    base: mission.base,
    selectedDroneId,
    selectedHotspotId,
    beacons,
    leaderId,
    groups,
    playArea,
    editArea,
    tool,
    groundAlt: (lng, lat) => groundAltAtLngLat(lng, lat, mission.model),
    onSelectHotspot: (id) => selectHotspot(id),
    onMoveVertex: (i, pos) => moveVertex(i, pos),
    onRemoveVertex: (i) => removeVertex(i),
  });

  useEffect(() => {
    if (!containerRef.current) return;

    const sectorFeatures = sectorsRef.current.map((s) => ({
      type: 'Feature' as const,
      properties: { id: s.id },
      geometry: { type: 'Polygon' as const, coordinates: [s.polygon] },
    }));
    const areaFeature = {
      type: 'Feature' as const,
      properties: {},
      geometry: { type: 'Polygon' as const, coordinates: [playAreaRef.current] },
    };

    // Fully local style: if remote tiles are unreachable the map still renders
    // (dark background + our layers + 3D model); OSM raster tiles darken via paint
    // properties so the 3D layer in the same canvas is unaffected.
    const baseStyle: maplibregl.StyleSpecification = {
      version: 8,
      name: 'swarm-dash-dark',
      sources: {
        osm: {
          type: 'raster',
          tiles: [
            'https://a.tile.openstreetmap.org/{z}/{x}/{y}.png',
            'https://b.tile.openstreetmap.org/{z}/{x}/{y}.png',
            'https://c.tile.openstreetmap.org/{z}/{x}/{y}.png',
          ],
          tileSize: 256,
          maxzoom: 19,
          attribution: '&copy; OpenStreetMap contributors',
        },
      },
      layers: [
        { id: 'background', type: 'background', paint: { 'background-color': '#0b0f14' } },
        {
          id: 'osm-dark',
          type: 'raster',
          source: 'osm',
          paint: {
            'raster-fade-duration': 0,
            'raster-saturation': -0.9,
            'raster-brightness-min': 0.05,
            'raster-brightness-max': 0.4,
            'raster-contrast': 0.3,
          },
        },
      ],
    };

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: baseStyle,
      center: mission.center,
      zoom: mission.zoom,
      bearing: mission.bearing,
      pitch: 0,
      maxPitch: 80,
      minZoom: 10,
      maxZoom: 19,
      attributionControl: { compact: true },
      // gestures: drag = pan · right-drag (two-finger) = rotate ONLY ·
      // Shift/⌘/Ctrl + drag = tilt (custom handler below) · scroll = zoom
      dragPan: true,
      dragRotate: true,
      pitchWithRotate: false, // native mouse-pitch is off; we drive tilt ourselves
      boxZoom: false, // Shift+drag means tilt now, not box zoom
      scrollZoom: true,
      doubleClickZoom: true,
      keyboard: true,
      touchZoomRotate: true,
    });
    mapRef.current = map;
    emitMapReady();

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'bottom-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: 'metric' }), 'bottom-left');

    map.on('load', () => {
      // 3D model first, so the 2D tactical layers (AO, sectors, draw preview)
      // always render on top of the terrain mesh
      map.addLayer(makePhotogrammetryLayer(mission.model, mission.hotspots, () => beaconsRef.current));
      map.addSource('ao', { type: 'geojson', data: areaFeature });
      map.addSource('ao-draft', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addSource('sectors', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: sectorFeatures },
      });
      // NOTE: applied dividers are intentionally NOT rendered — the new sector
      // boundaries already show the cut, no lingering white line
      map.addLayer({
        id: 'ao-fill',
        type: 'fill',
        source: 'ao',
        paint: { 'fill-color': '#4da3ff', 'fill-opacity': 0.04 },
      });
      map.addLayer({
        id: 'ao-line',
        type: 'line',
        source: 'ao',
        paint: { 'line-color': '#4da3ff', 'line-width': 1.5, 'line-dasharray': [4, 4], 'line-opacity': 0.7 },
      });
      map.addLayer({
        id: 'draft-fill',
        type: 'fill',
        source: 'ao-draft',
        filter: ['==', '$type', 'Polygon'],
        paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.08 },
      });
      map.addLayer({
        id: 'draft-line',
        type: 'line',
        source: 'ao-draft',
        filter: ['==', '$type', 'LineString'],
        paint: { 'line-color': '#ffffff', 'line-width': 2, 'line-dasharray': [2, 2], 'line-opacity': 0.9 },
      });
      map.addLayer({
        id: 'draft-points',
        type: 'circle',
        source: 'ao-draft',
        filter: ['==', '$type', 'Point'],
        paint: {
          'circle-radius': 5,
          'circle-color': '#ffffff',
          'circle-stroke-color': '#0a0d12',
          'circle-stroke-width': 2,
        },
      });
      map.addLayer({
        id: 'sector-fill',
        type: 'fill',
        source: 'sectors',
        paint: { 'fill-color': '#ff8c42', 'fill-opacity': 0.06 },
      });
      map.addLayer({
        id: 'sector-line',
        type: 'line',
        source: 'sectors',
        paint: { 'line-color': '#ff8c42', 'line-width': 1.4, 'line-dasharray': [3, 3], 'line-opacity': 0.75 },
      });
    });

    if (overlayRef.current) {
      overlaysRef.current = new Overlays(map, overlayRef.current, () => dataRef.current());
      overlaysRef.current.sync();
    }

    return () => {
      overlaysRef.current?.destroy();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // re-sync overlay nodes when the id sets change
  useEffect(() => {
    overlaysRef.current?.sync();
  }, [drones, mission, beacons, playArea, editArea, tool, sectors]);

  // sectors changed (divider split) → update the sectors map layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource('sectors') as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData({
        type: 'FeatureCollection',
        features: sectors.map((s) => ({
          type: 'Feature' as const,
          properties: { id: s.id },
          geometry: { type: 'Polygon' as const, coordinates: [s.polygon] },
        })),
      });
    }
  }, [sectors]);



  // play area changed → update the AO map layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource('ao') as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Polygon', coordinates: [playArea] },
      });
    }
  }, [playArea]);

  // in-progress draw preview
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource('ao-draft') as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    const drawingTool =
      tool === 'draw-polygon' ||
      tool === 'draw-rect' ||
      tool === 'divide-line' ||
      tool === 'divide-curve' ||
      tool === 'beacon-circle' ||
      tool === 'beacon-polygon' ||
      tool === 'beacon-stroke';
    if (!drawingTool || !draft || draft.length === 0) {
      src.setData({ type: 'FeatureCollection', features: [] });
      return;
    }
    const features: GeoJSON.Feature[] = [];
    if (draft.length >= 2) {
      features.push({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: draft },
      });
    }
    // fill preview for area-ish tools (not for divider lines / strokes)
    if (
      (tool === 'draw-polygon' || tool === 'draw-rect' || tool === 'beacon-polygon' || tool === 'beacon-circle') &&
      draft.length >= 3
    ) {
      features.push({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Polygon', coordinates: [[...draft, draft[0]]] },
      });
    }
    for (const p of draft) {
      features.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } });
    }
    src.setData({ type: 'FeatureCollection', features });
  }, [draft, tool]);

  // armed map tools: draw play area / place beacons (circle, polygon, stroke) / draw dividers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!tool) return;
    const canvas = map.getCanvas();
    canvas.style.cursor = 'crosshair';
    if (tool === 'draw-polygon' || tool === 'beacon-polygon') map.doubleClickZoom.disable();

    const ll = (e: maplibregl.MapMouseEvent): [number, number] => [e.lngLat.lng, e.lngLat.lat];
    const finishBeaconPolygon = (pts: [number, number][]) => {
      if (pts.length < 3) {
        pushLog('BEACON: polygon needs at least 3 points — Esc to cancel', 'warn');
        return;
      }
      addBeacon(beaconKind, { type: 'polygon', ring: [...pts, pts[0]] });
      setDraft(null);
      setTool(null);
    };

    const onClick = (e: maplibregl.MapMouseEvent) => {
      // ⌘/Ctrl + click is reserved for tilt toggle — don't place tools with it
      if (e.originalEvent.metaKey || e.originalEvent.ctrlKey) return;
      if (tool === 'draw-polygon') {
        setDraft((d) => [...(d ?? []), ll(e)]);
      } else if (tool === 'beacon-polygon') {
        setDraft((d) => [...(d ?? []), ll(e)]);
      } else if (tool === 'divide-line') {
        if (!divStart) {
          divStart = ll(e);
          setDraft([divStart]);
        } else {
          applyDivider([divStart, ll(e)]);
          divStart = null;
          setDraft(null);
          setTool(null);
        }
      }
    };

    const onDblClick = (e: maplibregl.MapMouseEvent) => {
      if (tool !== 'draw-polygon' && tool !== 'beacon-polygon') return;
      e.preventDefault();
      // the dblclick's two click events already appended points — drop the duplicate
      const pts = (draftRef.current ?? []).slice(0, -1);
      if (tool === 'draw-polygon') finishPolygon(pts);
      else finishBeaconPolygon(pts);
    };

    const onKey = (e: KeyboardEvent) => {
      if (tool === 'draw-polygon' || tool === 'beacon-polygon') {
        if (e.key === 'Enter') {
          const pts = draftRef.current ?? [];
          if (tool === 'draw-polygon') finishPolygon(pts);
          else finishBeaconPolygon(pts);
        } else if (e.key === 'Escape') {
          setDraft(null);
          setTool(null);
        }
      } else if (tool === 'divide-line') {
        if (e.key === 'Escape') {
          divStart = null;
          setDraft(null);
          setTool(null);
        } else if (e.key === 'Enter' && divStart && draftRef.current && draftRef.current.length >= 2) {
          applyDivider(draftRef.current);
          divStart = null;
          setDraft(null);
          setTool(null);
        }
      }
    };

    let drawing = false;
    let pts: [number, number][] = [];
    let rectStart: [number, number] | null = null;
    let divStart: [number, number] | null = null;
    let circleCenter: [number, number] | null = null;
    const onDown = (e: maplibregl.MapMouseEvent) => {
      if (e.originalEvent.metaKey || e.originalEvent.ctrlKey) return;
      if (tool === 'divide-curve' || tool === 'beacon-stroke') {
        drawing = true;
        pts = [ll(e)];
        map.dragPan.disable();
      } else if (tool === 'draw-rect') {
        rectStart = ll(e);
        map.dragPan.disable();
        setDraft(null);
      } else if (tool === 'beacon-circle') {
        circleCenter = ll(e);
        map.dragPan.disable();
        setDraft([circleCenter]);
      }
    };
    const onMove = (e: maplibregl.MapMouseEvent) => {
      if (drawing && (tool === 'divide-curve' || tool === 'beacon-stroke')) pts.push(ll(e));
      else if (tool === 'draw-rect' && rectStart) setDraft(rectRing(rectStart, ll(e)));
      else if (tool === 'divide-line' && divStart) setDraft([divStart, ll(e)]);
      else if (tool === 'beacon-circle' && circleCenter) {
        const r = distM(circleCenter, ll(e));
        setDraft(circleRingLL(circleCenter, Math.max(r, 1)));
      }
    };
    const onUp = () => {
      if (drawing && (tool === 'divide-curve' || tool === 'beacon-stroke')) {
        drawing = false;
        map.dragPan.enable();
        if (pts.length > 1) {
          if (tool === 'divide-curve') applyDivider(pts);
          else addBeacon(beaconKind, { type: 'stroke', points: pts, widthM: strokeWidthM });
        }
        setDraft(null);
        setTool(null);
      } else if (tool === 'draw-rect' && rectStart) {
        const d = draftRef.current;
        rectStart = null;
        map.dragPan.enable();
        if (d && d.length >= 5) finishPolygon(d);
        else {
          setDraft(null);
          setTool(null);
        }
      } else if (tool === 'beacon-circle' && circleCenter) {
        const center = circleCenter;
        const d = draftRef.current;
        const r = d && d.length > 2 ? distM(center, d[0]) : 0; // ring point sits at cursor distance
        circleCenter = null;
        map.dragPan.enable();
        setDraft(null);
        setTool(null);
        if (r >= MIN_CIRCLE_RADIUS_M) {
          addBeacon(beaconKind, { type: 'circle', center, radiusM: Math.round(r) });
        }
      }
    };

    map.on('click', onClick);
    map.on('dblclick', onDblClick);
    map.on('mousedown', onDown);
    map.on('mousemove', onMove);
    map.on('mouseup', onUp);
    window.addEventListener('keydown', onKey);
    return () => {
      map.off('click', onClick);
      map.off('dblclick', onDblClick);
      map.off('mousedown', onDown);
      map.off('mousemove', onMove);
      map.off('mouseup', onUp);
      window.removeEventListener('keydown', onKey);
      canvas.style.cursor = '';
      map.dragPan.enable();
      map.doubleClickZoom.enable();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, addBeacon, applyDivider, setTool, setPlayArea, setEditArea, pushLog, beaconKind, strokeWidthM]);

  // Custom gesture: Shift / ⌘ / Ctrl + left-drag = TILT + ROTATE together (pitch
  // follows vertical drag, bearing follows horizontal drag). Right-drag
  // (two-finger on Mac) only rotates — native pitchWithRotate is disabled.
  // ⌘/Ctrl + click (no drag) toggles 2D ↔ 3D.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const canvas = map.getCanvas();

    let armed = false;
    let movedPx = 0;
    let startX = 0;
    let startY = 0;
    let startPitch = 0;
    let startBearing = 0;

    const onMove = (e: MouseEvent) => {
      if (!armed) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      movedPx = Math.max(movedPx, Math.abs(dx), Math.abs(dy));
      const p = Math.min(map.getMaxPitch(), Math.max(0, startPitch - dy * 0.4));
      map.setPitch(p);
      map.setBearing(((startBearing + dx * 0.5) % 360 + 360) % 360);
    };

    const onUp = (e: MouseEvent) => {
      if (!armed) return;
      armed = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      map.dragPan.enable();
      canvas.style.cursor = '';
      // ⌘/Ctrl + click (no drag) toggles 2D ↔ 3D
      if (movedPx < 6 && (e.metaKey || e.ctrlKey)) {
        const target = map.getPitch() > 22 ? 0 : 62;
        map.easeTo({ pitch: target, duration: 500 });
      }
    };

    const onDown = (e: MouseEvent) => {
      // left-button drag with Shift/⌘/Ctrl held = tilt
      if (e.button !== 0 || !(e.shiftKey || e.metaKey || e.ctrlKey)) return;
      e.preventDefault();
      armed = true;
      movedPx = 0;
      startX = e.clientX;
      startY = e.clientY;
      startPitch = map.getPitch();
      startBearing = map.getBearing();
      map.dragPan.disable();
      canvas.style.cursor = 'ns-resize';
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    };

    // suppress the macOS ctrl+click context menu while using the modifier
    const onContextMenu = (e: MouseEvent) => {
      if (e.ctrlKey || e.metaKey) e.preventDefault();
    };

    canvas.addEventListener('mousedown', onDown);
    canvas.addEventListener('contextmenu', onContextMenu);
    return () => {
      canvas.removeEventListener('mousedown', onDown);
      canvas.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      map.dragPan.enable();
      canvas.style.cursor = '';
    };
  }, []);

  return (
    <div className="map-wrap">
      <div ref={containerRef} className="map-container" />
      <div ref={overlayRef} className="overlay-container" />
    </div>
  );
}
