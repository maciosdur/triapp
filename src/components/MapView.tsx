import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { AIRPORTS, AIRPORT_LIST, COUNTRY_TOP, SCHENGEN, WORLD_RANK } from '../lib/airports';
import { directRoutes } from '../lib/routes';
import { PickPanel } from './PickPanel';
import { TOP_RANK } from '../lib/topAirports';
import { arc, circlePolygon, pathArc } from '../lib/geo';
import { fmtRange } from '../lib/dates';
import { money } from '../lib/currency';
import { optionPath, useDerived } from '../lib/derived';
import { planAdd, useBoard, useData, useUI } from '../lib/store';
import { carriersMatch, inSchengen } from '../lib/filters';
import { useRoutePrices } from '../lib/routePrices';
import { priceScale } from '../lib/colors';
import { addDays, today } from '../lib/dates';
import { AirportPeek } from './AirportPeek';
import { MapFilters } from './MapFilters';
import { Icon } from './ui';
import { demoOptions } from '../lib/demo';

const STYLES = {
  voyager: 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json',
  dark: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
  light: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
};

const CURV_FLIGHT = 0.2;
const CURV_GROUND = 0.07;

type FC = GeoJSON.FeatureCollection;
const fc = (features: GeoJSON.Feature[]): FC => ({ type: 'FeatureCollection', features });
/** Linia lotu: łuk A → B albo łamana przez lotniska przesiadkowe. */
function lineFor(path: string[] | null | undefined, a: [number, number], b: [number, number], curv: number, steps = 48): [number, number][] {
  if (path && path.length > 2) {
    const pts = path.map(c => ll(c));
    if (pts.every(Boolean)) return pathArc(pts as [number, number][], curv, steps);
  }
  return arc(a, b, curv, steps);
}

const ll = (code: string): [number, number] | null => {
  const a = AIRPORTS.get(code);
  return a ? [a.lon, a.lat] : null;
};

function arrowImage(): ImageData {
  const s = 24;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(7, 5); g.lineTo(18, 12); g.lineTo(7, 19); g.lineTo(10, 12); g.closePath();
  g.fill();
  return g.getImageData(0, 0, s, s);
}

// ——— Lotniska jako warstwa mapy ———
// Poziomy: 0 – główne lotniska Europy, 150 największych na świecie i największe w każdym kraju (zawsze),
// 1 – do 450. miejsca, 2 – do 1000., 3 – pozostałe z lotami pasażerskimi (dopiero po przybliżeniu).
const TIERS: { id: string; minzoom: number; lbl: number; r: [number, number] }[] = [
  { id: 'ap-top', minzoom: 0, lbl: 3.2, r: [3.2, 6] },
  { id: 'ap-t1', minzoom: 3.4, lbl: 4.6, r: [2.7, 5] },
  { id: 'ap-t2', minzoom: 4.4, lbl: 5.6, r: [2.4, 4.5] },
  { id: 'ap-t3', minzoom: 5.8, lbl: 7, r: [2.2, 4] },
];
const AP_LAYERS = [...TIERS.map(t => t.id), 'routes-dest'];

function tierOf(code: string): number | null {
  const w = WORLD_RANK.get(code);
  if (w == null) return TOP_RANK.has(code) ? 0 : null;
  if (TOP_RANK.has(code) || w < 150 || COUNTRY_TOP.has(code)) return 0;
  return w < 450 ? 1 : w < 1000 ? 2 : 3;
}

function airportsData(): FC {
  const feats: GeoJSON.Feature[] = [];
  for (const a of AIRPORT_LIST) {
    const tier = tierOf(a.code);
    if (tier == null) continue;
    feats.push({
      type: 'Feature',
      properties: { code: a.code, city: a.city, country: a.country, tier, rank: tier * 10000 + (TOP_RANK.get(a.code) ?? WORLD_RANK.get(a.code) ?? 9999) },
      geometry: { type: 'Point', coordinates: [a.lon, a.lat] },
    });
  }
  return fc(feats);
}
let AP_DATA: FC | null = null;

/** Lotnisko widoczne na mapie pod kursorem (najbliższe w promieniu kilkunastu pikseli). */
function airportAt(map: maplibregl.Map, pt: { x: number; y: number }, r = 16): string | null {
  const layers = AP_LAYERS.filter(l => map.getLayer(l));
  const fs = map.queryRenderedFeatures([[pt.x - r, pt.y - r], [pt.x + r, pt.y + r]], { layers });
  let best: string | null = null, bd = Infinity;
  for (const f of fs) {
    const [lon, lat] = (f.geometry as GeoJSON.Point).coordinates;
    const p = map.project([lon, lat]);
    // przy kilku blisko siebie wygrywa ważniejsze (CDG przed Beauvais)
    const d = Math.hypot(p.x - pt.x, p.y - pt.y) + Number(f.properties?.tier ?? 0) * 4 + Math.min(150, Number(f.properties?.rank ?? 150)) * 0.06;
    if (d < bd) { bd = d; best = String(f.properties?.code); }
  }
  return best;
}

/** Kąt (stopnie, 0 = w prawo, zgodnie z ruchem wskazówek) odcinka a→b na mapie Merkatora – stały przy zoomie i przesuwaniu. */
function screenAngle(a: [number, number], b: [number, number]): number {
  const A = maplibregl.MercatorCoordinate.fromLngLat(a), B = maplibregl.MercatorCoordinate.fromLngLat(b);
  return (Math.atan2(B.y - A.y, B.x - A.x) * 180) / Math.PI;
}

function setupAirports(map: maplibregl.Map, dark: boolean) {
  AP_DATA ??= airportsData();
  if (!map.getSource('airports')) map.addSource('airports', { type: 'geojson', data: AP_DATA });
  const font = (map.getStyle().layers.find(l => l.type === 'symbol' && (l.layout as Record<string, unknown> | undefined)?.['text-font']) as maplibregl.SymbolLayerSpecification | undefined)?.layout?.['text-font'] ?? ['Open Sans Regular'];
  const ink = dark ? '#e2e8f0' : '#1e293b', halo = dark ? '#0b0f17' : '#ffffff';
  TIERS.forEach(({ id, minzoom, lbl: lblZoom, r }, tier) => {
    map.addLayer({
      id, type: 'circle', source: 'airports', minzoom, filter: ['==', ['get', 'tier'], tier],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, r[0], 7, r[1]],
        'circle-color': dark ? '#94a3b8' : '#475569', 'circle-stroke-color': halo, 'circle-stroke-width': 1.2, 'circle-opacity': 0.85,
      },
    });
    map.addLayer({
      id: `${id}-lbl`, type: 'symbol', source: 'airports', minzoom: lblZoom, filter: ['==', ['get', 'tier'], tier],
      layout: {
        'text-field': ['get', 'city'], 'text-font': font as string[], 'text-size': tier === 0 ? 11.5 : tier === 1 ? 10.5 : 10, 'text-anchor': 'left', 'text-offset': [0.6, 0],
        'text-optional': true, 'symbol-sort-key': ['get', 'rank'], 'text-padding': 3,
      },
      paint: { 'text-color': ink, 'text-halo-color': halo, 'text-halo-width': 1.4, 'text-opacity': 0.9 },
    });
  });
  // bezpośrednie połączenia wybranego lotniska
  if (!map.getSource('routes')) map.addSource('routes', { type: 'geojson', data: fc([]) });
  map.addLayer({
    id: 'routes-line', type: 'line', source: 'routes', filter: ['==', ['geometry-type'], 'LineString'],
    paint: { 'line-color': ['coalesce', ['get', 'color'], dark ? '#8e9dff' : '#4f5fe0'], 'line-width': ['case', ['has', 'color'], 1.8, 1.1], 'line-opacity': ['case', ['has', 'color'], 0.75, 0.4] },
  });
  map.addLayer({
    id: 'routes-dest', type: 'circle', source: 'routes', filter: ['==', ['geometry-type'], 'Point'],
    paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, ['case', ['has', 'color'], 5, 3.5], 7, ['case', ['has', 'color'], 8, 6]], 'circle-color': ['coalesce', ['get', 'color'], dark ? '#8e9dff' : '#4f5fe0'], 'circle-stroke-color': halo, 'circle-stroke-width': 1.5 },
  });
  map.addLayer({
    id: 'routes-dest-lbl', type: 'symbol', source: 'routes', filter: ['==', ['geometry-type'], 'Point'],
    layout: { 'text-field': ['get', 'label'], 'text-font': font as string[], 'text-size': ['case', ['has', 'color'], 11.5, 10.5], 'text-anchor': 'left', 'text-offset': [0.7, 0], 'text-optional': true, 'symbol-sort-key': ['get', 'rank'], 'text-padding': 2 },
    paint: { 'text-color': dark ? '#e0e5ff' : '#1e2a78', 'text-halo-color': halo, 'text-halo-width': 1.6 },
  });
}

/** Wyróżnienie lotnisk w trybie „połącz 2 miasta” i ukrycie tych, które już są węzłami grafu. */
const SCHENGEN_LIST = [...SCHENGEN];
function styleAirports(map: maplibregl.Map, picking: boolean, hide: string[], schengen: boolean) {
  TIERS.forEach(({ id, r }, tier) => {
    if (!map.getLayer(id)) return;
    const f = (['all', ['==', ['get', 'tier'], tier], ['!', ['in', ['get', 'code'], ['literal', hide]]],
      ...(schengen ? [['in', ['get', 'country'], ['literal', SCHENGEN_LIST]]] : [])] as unknown) as maplibregl.FilterSpecification;
    map.setFilter(id, f);
    map.setFilter(`${id}-lbl`, f);
    map.setPaintProperty(id, 'circle-color', picking ? '#6d7ff5' : styleIsDark(map) ? '#94a3b8' : '#475569');
    map.setPaintProperty(id, 'circle-radius', ['interpolate', ['linear'], ['zoom'], 3, r[0] + (picking ? 1.8 : 0), 7, r[1] + (picking ? 2 : 0)]);
    map.setPaintProperty(id, 'circle-opacity', picking ? 1 : 0.85);
  });
}
const styleIsDark = (map: maplibregl.Map) => !!map.getContainer().closest('.map-wrap')?.classList.contains('dark');

function setup(map: maplibregl.Map, dark: boolean) {
  const ink = dark ? '#ffffff' : '#0f172a';
  setupAirports(map, dark);
  if (!map.hasImage('arrow')) map.addImage('arrow', arrowImage(), { sdf: true, pixelRatio: 2 });
  for (const id of ['radius', 'edges', 'edges-ends', 'ghosts', 'trip', 'preview', 'pick', 'plan-gap']) if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: fc([]) });

  map.addLayer({ id: 'radius-fill', type: 'fill', source: 'radius', paint: { 'fill-color': '#8e9dff', 'fill-opacity': 0.05 } });
  map.addLayer({ id: 'radius-line', type: 'line', source: 'radius', paint: { 'line-color': '#6d7ff5', 'line-opacity': 0.5, 'line-width': 1.2, 'line-dasharray': [3, 3] } });

  map.addLayer({ id: 'ghosts-line', type: 'line', source: 'ghosts', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#a78bfa', 'line-width': 1.6, 'line-opacity': 0.75, 'line-dasharray': [2, 2] } });

  map.addLayer({
    id: 'edges-line', type: 'line', source: 'edges', filter: ['!', ['get', 'ground']], layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'w'], 'line-opacity': ['get', 'op'] },
  });
  map.addLayer({
    id: 'edges-ground', type: 'line', source: 'edges', filter: ['get', 'ground'], layout: { 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'w'], 'line-opacity': ['get', 'op'], 'line-dasharray': [1.5, 1.5] },
  });
  map.addLayer({
    id: 'edges-arrow', type: 'symbol', source: 'edges',
    layout: { 'symbol-placement': 'line', 'symbol-spacing': 90, 'icon-image': 'arrow', 'icon-size': ['interpolate', ['linear'], ['zoom'], 3, 0.9, 7, 1.25], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-rotation-alignment': 'map' },
    paint: { 'icon-color': ['get', 'color'], 'icon-opacity': ['get', 'op'] },
  });
  // strzałka tuż przy celu – od razu widać, dokąd prowadzi linia
  map.addLayer({
    id: 'edges-arrow-end', type: 'symbol', source: 'edges-ends',
    layout: { 'icon-image': 'arrow', 'icon-size': ['interpolate', ['linear'], ['zoom'], 3, 1.2, 7, 1.6], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-rotation-alignment': 'map', 'icon-rotate': ['get', 'rot'] },
    paint: { 'icon-color': ['get', 'color'], 'icon-opacity': ['get', 'op'] },
  });
  map.addLayer({ id: 'edges-hit', type: 'line', source: 'edges', paint: { 'line-color': '#000', 'line-width': 16, 'line-opacity': 0.001 } });

  map.addLayer({ id: 'pick-line', type: 'line', source: 'pick', layout: { 'line-cap': 'round' }, paint: { 'line-color': dark ? '#8e9dff' : '#4f5fe0', 'line-width': 3.5, 'line-dasharray': [1.5, 1.5] } });
  // odcinki planowanej trasy bez lotu – przerywana linia w kolorze trasy
  map.addLayer({ id: 'plan-gap-line', type: 'line', source: 'plan-gap', layout: { 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-opacity': 0.85, 'line-dasharray': [0.8, 1.8] } });
  map.addLayer({ id: 'preview-line', type: 'line', source: 'preview', layout: { 'line-cap': 'round' }, paint: { 'line-color': ink, 'line-width': 4, 'line-opacity': 0.9, 'line-dasharray': [1, 1.6] } });

  map.addLayer({ id: 'trip-glow', type: 'line', source: 'trip', filter: ['!', ['get', 'ground']], layout: { 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 12, 'line-opacity': 0.25, 'line-blur': 6 } });
  map.addLayer({ id: 'trip-line', type: 'line', source: 'trip', filter: ['!', ['get', 'ground']], layout: { 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 4.5 } });
  map.addLayer({ id: 'trip-ground', type: 'line', source: 'trip', filter: ['get', 'ground'], paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-dasharray': [1, 1.2] } });
  map.addLayer({
    id: 'trip-arrow', type: 'symbol', source: 'trip',
    layout: { 'symbol-placement': 'line', 'symbol-spacing': 80, 'icon-image': 'arrow', 'icon-size': 1.1, 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-rotation-alignment': 'map' },
    paint: { 'icon-color': ink },
  });
}

interface MarkerSpec {
  key: string; lngLat: [number, number]; html: string; className: string; anchor: 'left' | 'center'; offset?: [number, number]; style?: string; z?: number;
  /** Alternatywne pozycje etykiety (gdy pierwsza koliduje z inną). */
  alts?: [number, number][];
  prio?: number;
  force?: boolean;
}
type MarkerStore = Map<string, { m: maplibregl.Marker; el: HTMLDivElement; sig: string }>;

/** Ukrywa lub przesuwa etykiety, które na siebie nachodzą (ważniejsze i tańsze mają pierwszeństwo). */
function declutter(map: maplibregl.Map, nodes: MarkerSpec[], nodeStore: MarkerStore, edges: MarkerSpec[], edgeStore: MarkerStore) {
  type R = { x: number; y: number; w: number; h: number };
  const placed: R[] = [];
  const hit = (r: R) => placed.some(p => r.x < p.x + p.w && r.x + r.w > p.x && r.y < p.y + p.h && r.y + r.h > p.y);
  for (const s of nodes) {
    const pt = map.project(s.lngLat);
    placed.push({ x: pt.x - 5, y: pt.y - 5, w: 10, h: 10 });
  }
  const items = [...nodes.map(s => ({ s, node: true })), ...edges.map(s => ({ s, node: false }))]
    .sort((a, b) => (b.s.prio ?? 0) - (a.s.prio ?? 0));
  for (const { s, node } of items) {
    if (node) {
      const lbl = nodeStore.get(s.key)?.el.querySelector<HTMLElement>('.lbl');
      if (!lbl) continue;
      const pt = map.project(s.lngLat);
      const w = lbl.offsetWidth + 2, h = lbl.offsetHeight + 2;
      const right = { x: pt.x - 8 + lbl.offsetLeft - 1, y: pt.y - h / 2, w, h };
      const left = { x: pt.x - 9 - w, y: pt.y - h / 2, w, h };
      let at: R | null = null;
      if (!hit(right)) { lbl.style.transform = ''; at = right; }
      else if (!hit(left)) { lbl.style.transform = `translateX(${-1 - lbl.offsetWidth - lbl.offsetLeft}px)`; at = left; }
      else if (s.force) { lbl.style.transform = ''; at = right; }
      lbl.style.visibility = at ? '' : 'hidden';
      if (at) placed.push(at);
      continue;
    }
    const e = edgeStore.get(s.key);
    if (!e) continue;
    const w = e.el.offsetWidth + 4, h = e.el.offsetHeight + 4;
    const cands = s.alts?.length ? s.alts : [s.lngLat];
    let done = false;
    for (const c of cands) {
      const pt = map.project(c);
      const r = { x: pt.x - w / 2, y: pt.y - h / 2, w, h };
      if (!hit(r)) { e.m.setLngLat(c); e.el.style.visibility = ''; placed.push(r); done = true; break; }
    }
    if (!done) {
      if (s.force) { e.m.setLngLat(cands[0]); e.el.style.visibility = ''; }
      else e.el.style.visibility = 'hidden';
    }
  }
}

/** Utrzymuje zestaw znaczników HTML na mapie (dodaje, aktualizuje, usuwa). */
function useMarkers(map: maplibregl.Map | null, specs: MarkerSpec[], onClick: (key: string, e: MouseEvent) => void, onHover?: (key: string | null) => void): MarkerStore {
  const store = useRef<MarkerStore>(new Map());
  const clickRef = useRef(onClick); clickRef.current = onClick;
  const hoverRef = useRef(onHover); hoverRef.current = onHover;
  useEffect(() => {
    if (!map) return;
    const cur = store.current;
    const want = new Set(specs.map(s => s.key));
    for (const [k, v] of cur) if (!want.has(k)) { v.m.remove(); cur.delete(k); }
    for (const s of specs) {
      const sig = s.html + s.className + s.style + s.lngLat.join(',');
      const ex = cur.get(s.key);
      if (ex) {
        if (ex.sig !== sig) {
          // zmieniamy tylko wewnętrzny element – zewnętrzny należy do MapLibre (pozycja, transform)
          ex.el.innerHTML = s.html;
          ex.el.className = s.className;
          ex.el.setAttribute('style', s.style ?? '');
          ex.m.setLngLat(s.lngLat);
          ex.sig = sig;
        }
        if (s.z != null) (ex.m.getElement().style.zIndex = String(s.z));
        continue;
      }
      const wrap = document.createElement('div');
      const el = document.createElement('div');
      wrap.appendChild(el);
      el.className = s.className;
      el.innerHTML = s.html;
      if (s.style) el.setAttribute('style', s.style);
      wrap.addEventListener('click', e => { e.stopPropagation(); clickRef.current(s.key, e); });
      wrap.addEventListener('mouseenter', () => hoverRef.current?.(s.key));
      wrap.addEventListener('mouseleave', () => hoverRef.current?.(null));
      const m = new maplibregl.Marker({ element: wrap, anchor: s.anchor, offset: s.offset }).setLngLat(s.lngLat).addTo(map);
      if (s.z != null) m.getElement().style.zIndex = String(s.z);
      cur.set(s.key, { m, el, sig });
    }
  }, [map, specs]);
  return store.current;
}

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export function MapView() {
  const { pairs, color, trip, res, tripLegs, candidates, settings, fmtPrice, options } = useDerived();
  const board = useBoard();
  const ui = useUI();
  const addOptions = useData(s => s.addOptions);
  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(0);
  const [zoom, setZoom] = useState(3.6);
  const [hoverPair, setHoverPair] = useState<string | null>(null);
  const fitted = useRef(false);
  const style = settings.mapStyle in STYLES ? settings.mapStyle : 'voyager';
  const styleRef = useRef(style);
  styleRef.current = style;

  useEffect(() => {
    const m = new maplibregl.Map({
      container: containerRef.current!, style: STYLES[style], center: [16, 47], zoom: 3.6, attributionControl: { compact: true },
      dragRotate: false, pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.on('style.load', () => { setup(m, styleRef.current === 'dark'); setReady(r => r + 1); });
    m.on('zoom', () => setZoom(m.getZoom()));
    // miasta z grafu (znaczniki HTML) – kliknięcie obok kropki też ma trafić w miasto, a nie w linię
    const nodeAt = (pt: { x: number; y: number }, r: number) => {
      let best: string | null = null, bd = r;
      for (const c of nodeCodesRef.current) {
        const p = ll(c);
        if (!p) continue;
        const q = m.project(p);
        const d = Math.hypot(q.x - pt.x, q.y - pt.y);
        if (d < bd) { bd = d; best = c; }
      }
      return best;
    };
    m.on('click', e => {
      // kliknięcia w znaczniki (miasta, ceny) obsługują same znaczniki
      if ((e.originalEvent.target as HTMLElement | null)?.closest?.('.maplibregl-marker')) return;
      const ui = useUI.getState();
      if (ui.pick || ui.planning) {
        const code = nodeAt(e.point, 12) ?? airportAt(m, e.point);
        if (!code) { ui.toast('Kliknij w kropkę lotniska (przybliż mapę, żeby zobaczyć mniejsze)'); return; }
        if (ui.pick) ui.pickAdd(code); else planAdd(code);
        return;
      }
      const ap = nodeAt(e.point, 13) ?? airportAt(m, e.point, 9);
      if (ap) { airportClick(ap, e.originalEvent.shiftKey); return; }
      const f = m.queryRenderedFeatures(e.point, { layers: ['edges-hit'] })[0];
      ui.setPeek(null);
      if (f) { ui.setPair(String(f.properties!.key)); ui.setTab('flights'); }
      else { ui.setPair(null); }
    });
    m.on('mouseenter', 'edges-hit', e => { m.getCanvas().style.cursor = 'pointer'; setHoverPair(String(e.features?.[0]?.properties?.key ?? '')); });
    const idleCursor = () => (useUI.getState().pick || useUI.getState().planning ? 'crosshair' : '');
    m.on('mouseleave', 'edges-hit', () => { m.getCanvas().style.cursor = idleCursor(); setHoverPair(null); });
    for (const id of AP_LAYERS) {
      m.on('mouseenter', id, () => { m.getCanvas().style.cursor = 'pointer'; });
      m.on('mouseleave', id, () => { m.getCanvas().style.cursor = idleCursor(); });
    }
    setMap(m);
    return () => { m.remove(); setMap(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const firstStyle = useRef(true);
  useEffect(() => {
    if (!map) return;
    if (firstStyle.current) { firstStyle.current = false; return; }
    map.setStyle(STYLES[style]);
  }, [style, map]);

  useEffect(() => { if (map) setTimeout(() => map.resize(), 50); }, [map, ui.sidebarOpen, ui.timelineOpen, ui.city]);

  // ——— Stany wyróżnienia ———
  const tripMode = !!trip && trip.stops.length > 0 && (ui.tab === 'trips' || ui.planning);
  const candKeys = useMemo(() => new Set(candidates.map(c => `${c.option.from}>${c.option.to}`)), [candidates]);
  const byId = useMemo(() => new Map(board.options.map(o => [o.id, o])), [board.options]);
  const tripKeys = useMemo(() => new Set(tripLegs.map(l => byId.get(l.optionId)).filter(Boolean).map(o => `${o!.from}>${o!.to}`)), [tripLegs, byId]);
  const hoverOptPair = ui.hoverOption ? (() => { const o = byId.get(ui.hoverOption!); return o ? `${o.from}>${o.to}` : null; })() : null;
  const focusPair = hoverOptPair ?? hoverPair ?? ui.pair;

  const edgeState = (key: string) => {
    if (tripMode) return tripKeys.has(key) ? 'trip' : candKeys.has(key) ? 'cand' : 'dim';
    if (ui.pair && key !== ui.pair && !hoverOptPair && !hoverPair) return 'soft';
    return 'normal';
  };

  // ——— Dane GeoJSON ———
  useEffect(() => {
    if (!map || !ready) return;
    const feats: GeoJSON.Feature[] = [];
    const ends: GeoJSON.Feature[] = [];
    for (const g of pairs) {
      const a = ll(g.from), b = ll(g.to);
      if (!a || !b) continue;
      const ground = ![...g.modes].includes('flight');
      const st = edgeState(g.key);
      const focus = g.key === focusPair;
      const w = Math.min(6, 1.8 + g.options.length * 0.5) + (focus ? 2.5 : 0);
      const op = focus ? 1 : st === 'dim' ? 0.12 : st === 'soft' ? 0.35 : st === 'cand' ? 1 : 0.85;
      const coords = lineFor(g.path, a, b, ground ? CURV_GROUND : CURV_FLIGHT);
      feats.push({
        type: 'Feature',
        properties: { key: g.key, color: color(g.min), w: st === 'cand' ? w + 1.5 : w, op, ground },
        geometry: { type: 'LineString', coordinates: coords },
      });
      // strzałka ~88% długości łuku (przed kropką celu)
      const k = Math.floor(coords.length * 0.86);
      ends.push({ type: 'Feature', properties: { color: color(g.min), op, rot: screenAngle(coords[k - 1], coords[k + 1]) }, geometry: { type: 'Point', coordinates: coords[k] } });
    }
    (map.getSource('edges') as maplibregl.GeoJSONSource)?.setData(fc(feats));
    (map.getSource('edges-ends') as maplibregl.GeoJSONSource)?.setData(fc(ends));
  }, [map, ready, pairs, color, focusPair, tripMode, candKeys, tripKeys, ui.pair]);

  useEffect(() => {
    if (!map || !ready) return;
    const feats: GeoJSON.Feature[] = [];
    for (const g of ui.ghosts) {
      const a = ll(g.from), b = ll(g.to);
      if (a && b) feats.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: arc(a, b, CURV_FLIGHT) } });
    }
    (map.getSource('ghosts') as maplibregl.GeoJSONSource)?.setData(fc(feats));
  }, [map, ready, ui.ghosts]);

  const legLines = (legs: { optionId: string }[], col: string) => {
    const feats: GeoJSON.Feature[] = [];
    const opts = legs.map(l => byId.get(l.optionId)).filter(Boolean) as typeof board.options;
    opts.forEach((o, i) => {
      const a = ll(o.from), b = ll(o.to);
      if (!a || !b) return;
      const ground = o.mode !== 'flight';
      feats.push({ type: 'Feature', properties: { color: col, ground }, geometry: { type: 'LineString', coordinates: lineFor(optionPath(o), a, b, ground ? CURV_GROUND : CURV_FLIGHT) } });
      const next = opts[i + 1];
      if (next && next.from !== o.to) {
        const c = ll(next.from);
        if (c) feats.push({ type: 'Feature', properties: { color: col, ground: true }, geometry: { type: 'LineString', coordinates: [b, c] } });
      }
    });
    return feats;
  };

  useEffect(() => {
    if (!map || !ready) return;
    (map.getSource('trip') as maplibregl.GeoJSONSource)?.setData(fc(trip && tripMode ? legLines(tripLegs, trip.color) : []));
    const gaps: GeoJSON.Feature[] = [];
    if (trip && tripMode && res) for (const sg of res.segs) {
      if (sg.option) continue;
      const a = ll(sg.from), b = ll(sg.to);
      if (a && b && sg.from !== sg.to) gaps.push({ type: 'Feature', properties: { color: trip.color }, geometry: { type: 'LineString', coordinates: arc(a, b, CURV_FLIGHT) } });
    }
    (map.getSource('plan-gap') as maplibregl.GeoJSONSource)?.setData(fc(gaps));
    (map.getSource('preview') as maplibregl.GeoJSONSource)?.setData(fc(ui.previewLegs ? legLines(ui.previewLegs, style === 'dark' ? '#fff' : '#0f172a') : []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, ready, trip, tripLegs, res, tripMode, ui.previewLegs, byId, style]);

  useEffect(() => {
    if (!map || !ready) return;
    const a = ui.city ? AIRPORTS.get(ui.city) : null;
    (map.getSource('radius') as maplibregl.GeoJSONSource)?.setData(
      fc(a ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circlePolygon(a.lat, a.lon, settings.transferKm)] } }] : []),
    );
  }, [map, ready, ui.city, settings.transferKm]);

  useEffect(() => {
    if (!map || !ready) return;
    const [a, b] = (ui.pick ?? []).map(ll);
    (map.getSource('pick') as maplibregl.GeoJSONSource)?.setData(fc(a && b ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: arc(a, b, CURV_FLIGHT) } }] : []));
    map.getCanvas().style.cursor = ui.pick || ui.planning ? 'crosshair' : '';
    if (ui.pick?.length === 2 && a && b) {
      // karta wyboru zajmuje lewy dół mapy – zostaw jej miejsce
      const wide = map.getContainer().clientWidth > 760;
      map.fitBounds(new maplibregl.LngLatBounds(a, a).extend(b), { padding: { top: 60, bottom: wide ? 40 : 330, left: wide ? 390 : 40, right: (wide && document.querySelector('.city-panel') ? (document.querySelector('.city-panel') as HTMLElement).offsetWidth : 0) + 80 }, maxZoom: 7, duration: 800 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, ready, ui.pick, ui.planning]);

  const nodeCodesRef = useRef<string[]>([]);
  const nodeCodesKey = useMemo(() => {
    const s = new Set<string>();
    for (const g of pairs) { s.add(g.from); s.add(g.to); for (const c of g.path ?? []) s.add(c); }
    for (const g of ui.ghosts) { s.add(g.from); s.add(g.to); }
    for (const c of ui.pick ?? []) s.add(c);
    if (ui.city) s.add(ui.city);
    if (ui.peek) s.add(ui.peek);
    if (tripMode) for (const st of trip!.stops) s.add(st.code);
    return [...s].sort().join(',');
  }, [pairs, ui.ghosts, ui.pick, ui.city, ui.peek, tripMode, trip]);
  useEffect(() => {
    if (!map || !ready) return;
    nodeCodesRef.current = nodeCodesKey ? nodeCodesKey.split(',') : [];
    styleAirports(map, !!ui.pick || ui.planning, nodeCodesRef.current, ui.filter.schengen);
  }, [map, ready, ui.pick, ui.planning, nodeCodesKey, ui.filter.schengen]);

  // ——— Bezpośrednie połączenia: mini-okienko / otwarte lotnisko / koniec planowanej trasy / pierwsze wybrane miasto ———
  const lastStop = trip?.stops[trip.stops.length - 1]?.code ?? null;
  const routesFrom = ui.pick ? (ui.pick.length === 1 ? ui.pick[0] : null) : ui.planning ? lastStop : ui.peek ?? (ui.showRoutes ? ui.city : null);
  const routesDate = useMemo(() => {
    if (!ui.planning || !res) return addDays(today(), 14);
    const last = res.segs.filter(sg => !sg.loop).pop();
    return addDays(last?.arrive ?? last?.approx ?? trip?.startFrom ?? addDays(today(), 30), settings.minStay);
  }, [ui.planning, res, trip, settings.minStay]);
  const routePrices = useRoutePrices(routesFrom, routesDate);
  useEffect(() => {
    if (!map || !ready) return;
    const src = map.getSource('routes') as maplibregl.GeoJSONSource | undefined;
    const from = routesFrom ? ll(routesFrom) : null;
    if (!routesFrom || !from) { src?.setData(fc([])); return; }
    let alive = true;
    const f = ui.filter;
    directRoutes(routesFrom).then(rs => {
      if (!alive) return;
      rs = rs.filter(r => carriersMatch(r.carriers, f) && (!f.schengen || inSchengen(r.to)));
      const col = priceScale(rs.map(r => routePrices.get(r.to)?.price).filter((p): p is number => p != null));
      const feats: GeoJSON.Feature[] = [];
      for (const r of rs) {
        const to = ll(r.to);
        if (!to) continue;
        const p = routePrices.get(r.to);
        const c = p ? col(p.price) : undefined;
        const city = AIRPORTS.get(r.to)!.city;
        feats.push({ type: 'Feature', properties: c ? { color: c } : {}, geometry: { type: 'LineString', coordinates: arc(from, to, 0.12, 24) } });
        feats.push({
          type: 'Feature',
          properties: { code: r.to, city, label: p ? `${city} · ${p.src === 'tp' ? '~' : ''}${money(p.price, settings.currency)}` : city, tier: 0, rank: p ? p.price : 100000 + (WORLD_RANK.get(r.to) ?? 9999), ...(c ? { color: c } : {}) },
          geometry: { type: 'Point', coordinates: to },
        });
      }
      src?.setData(fc(feats));
    });
    return () => { alive = false; };
  }, [map, ready, routesFrom, routePrices, ui.filter, settings.currency]);

  // ——— Znaczniki: miasta ———
  const stopNumbers = useMemo(() => {
    const m = new Map<string, number[]>();
    if (ui.previewLegs) {
      const opts = ui.previewLegs.map(l => byId.get(l.optionId)).filter(Boolean) as typeof board.options;
      opts.forEach((o, i) => {
        if (i === 0) m.set(o.from, [...(m.get(o.from) ?? []), 1]);
        m.set(o.to, [...(m.get(o.to) ?? []), i + 2]);
      });
    } else if (tripMode) {
      trip!.stops.forEach((st, i) => m.set(st.code, [...(m.get(st.code) ?? []), i + 1]));
    }
    return m;
  }, [trip, tripMode, ui.previewLegs, byId]);

  const nodeSpecs = useMemo<MarkerSpec[]>(() => {
    const deg = new Map<string, number>();
    for (const g of pairs) { deg.set(g.from, (deg.get(g.from) ?? 0) + 1); deg.set(g.to, (deg.get(g.to) ?? 0) + 1); }
    for (const g of ui.ghosts) { if (!deg.has(g.to)) deg.set(g.to, 0); if (!deg.has(g.from)) deg.set(g.from, 0); }
    if (ui.city && !deg.has(ui.city)) deg.set(ui.city, 0);
    if (ui.peek && !deg.has(ui.peek)) deg.set(ui.peek, 0);
    for (const c of ui.pick ?? []) if (!deg.has(c)) deg.set(c, 0);
    stopNumbers.forEach((_, k) => { if (!deg.has(k)) deg.set(k, 0); });
    const reach = new Set<string>();
    if (tripMode) {
      candidates.forEach(c => { reach.add(c.option.from); reach.add(c.option.to); });
      stopNumbers.forEach((_, k) => reach.add(k));
    }
    const out: MarkerSpec[] = [];
    for (const [code, d] of deg) {
      const a = AIRPORTS.get(code);
      if (!a) continue;
      const nums = stopNumbers.get(code);
      const ghost = d === 0 && ui.ghosts.some(g => g.to === code);
      const picked = ui.pick?.indexOf(code) ?? -1;
      const cls = ['node', d >= 3 ? 'big' : '', ui.city === code || ui.peek === code || picked >= 0 ? 'sel' : '', nums ? 'stop' : '', ghost ? 'ghost' : '', tripMode && !reach.has(code) ? 'dim' : ''].join(' ');
      const numHtml = picked >= 0 ? `<span class="num pick">${picked + 1}</span>` : nums ? nums.map(n => `<span class="num">${n}</span>`).join('') : '';
      const showLabel = zoom >= 3.2 || d >= 2 || nums || ui.city === code || ui.peek === code || picked >= 0;
      out.push({
        key: code, lngLat: [a.lon, a.lat], anchor: 'left', offset: [-8, 0],
        className: cls,
        style: nums ? `--trip:${ui.previewLegs ? '#8e9dff' : trip?.color}` : '',
        html: `<div class="pin"></div>${numHtml}${showLabel ? `<div class="lbl">${escapeHtml(a.city)}<small>${code}</small></div>` : ''}`,
        z: nums ? 13 : 12,
        prio: picked >= 0 ? 450000 : ui.city === code || ui.peek === code ? 400000 : nums ? 300000 : tripMode && !reach.has(code) ? 1000 + d : 20000 + d * 10 + a.size,
        force: ui.city === code || ui.peek === code || picked >= 0,
      });
    }
    return out;
  }, [pairs, ui.ghosts, ui.city, ui.peek, ui.pick, stopNumbers, tripMode, candidates, zoom, trip, ui.previewLegs, style]);

  const nodeStore = useMarkers(map, nodeSpecs, (code, e) => {
    const s = useUI.getState();
    if (s.pick) { s.pickAdd(code); return; }
    if (s.planning) { planAdd(code); return; }
    airportClick(code, e.shiftKey);
  });

  // ——— Znaczniki: ceny na krawędziach ———
  const showDates = zoom >= 4.2;
  const edgeSpecs = useMemo<MarkerSpec[]>(() => {
    const out: MarkerSpec[] = [];
    for (const g of pairs) {
      const a = ll(g.from), b = ll(g.to);
      if (!a || !b) continue;
      const ground = ![...g.modes].includes('flight');
      const pts = lineFor(g.path, a, b, ground ? CURV_GROUND : CURV_FLIGHT, 40);
      const mid = pts[20];
      const st = edgeState(g.key);
      const col = color(g.min);
      const count = g.options.length;
      const sel = g.key === focusPair;
      out.push({
        key: g.key, lngLat: mid, anchor: 'center',
        alts: [pts[20], pts[15], pts[25], pts[11], pts[29], pts[8], pts[32]],
        prio: sel ? 500000 : st === 'cand' ? 250000 - (g.min ?? 9999) : st === 'dim' ? -(g.min ?? 9999) : 10000 - Math.min(9999, g.min ?? 9999),
        force: sel,
        className: `edge-lbl ${sel ? 'sel' : ''} ${st === 'dim' ? 'dim' : ''} ${st === 'cand' ? 'cand' : ''}`,
        style: `border-color:${col};color:${col}`,
        html: `<span class="dir" style="transform:rotate(${screenAngle(pts[18], pts[22]).toFixed(0)}deg)">➜</span>${ground ? '🚌 ' : ''}${escapeHtml(fmtPrice(g.min))}${count > 1 ? `<small>×${count}</small>` : ''}${showDates || sel ? `<small>${fmtRange(g.minDate, g.maxDate)}</small>` : ''}${sel ? `<small class="codes">${g.from} → ${g.to}</small>` : ''}`,
        z: sel ? 10 : st === 'cand' ? 6 : 2,
      });
    }
    ui.ghosts.forEach((g, i) => {
      const a = ll(g.from), b = ll(g.to);
      if (!a || !b) return;
      const mid = arc(a, b, CURV_FLIGHT, 40)[20];
      out.push({
        key: `ghost:${i}`, lngLat: mid, anchor: 'center', className: 'edge-lbl ghost', prio: -g.price - 1000,
        html: `+ ${escapeHtml(money(g.price, settings.currency))}<small>${fmtRange(g.date, g.date)}</small>`, z: 4,
      });
    });
    return out;
  }, [pairs, color, focusPair, tripMode, candKeys, tripKeys, ui.pair, ui.ghosts, showDates, settings.currency]);

  const edgeStore = useMarkers(map, edgeSpecs, (key, e) => {
    const s = useUI.getState();
    if ((s.pick || s.planning) && map) {
      // w trybie wyboru klik w etykietę ceny = klik w mapę pod nią
      const r = map.getContainer().getBoundingClientRect();
      const code = airportAt(map, { x: e.clientX - r.left, y: e.clientY - r.top });
      if (code) { if (s.pick) s.pickAdd(code); else planAdd(code); }
      return;
    }
    if (key.startsWith('ghost:')) {
      const g = s.ghosts[Number(key.slice(6))];
      if (g) s.setEditing({ from: g.from, to: g.to, dateFrom: g.date, dateTo: g.date, price: g.price, currency: settings.currency, carrier: g.airline, links: g.link ? [g.link] : [], mode: 'flight' });
      return;
    }
    s.setPair(s.pair === key ? null : key);
    s.setTab('flights');
  }, key => setHoverPair(key && !key.startsWith('ghost:') ? key : null));

  // ——— Unikanie nakładania się etykiet ———
  const layoutRef = useRef(() => {});
  layoutRef.current = () => { if (map) declutter(map, nodeSpecs, nodeStore, edgeSpecs, edgeStore); };
  useEffect(() => {
    if (!map) return;
    const run = () => requestAnimationFrame(() => layoutRef.current());
    run();
    map.on('moveend', run);
    return () => { map.off('moveend', run); };
  }, [map, nodeSpecs, edgeSpecs]);

  // ——— Dopasowanie widoku ———
  const fit = (codes: string[], animate = true) => {
    if (!map) return;
    const pts = codes.map(ll).filter(Boolean) as [number, number][];
    if (!pts.length) return;
    if (pts.length === 1) { map.flyTo({ center: pts[0], zoom: Math.max(map.getZoom(), 6), duration: animate ? 800 : 0 }); return; }
    const b = new maplibregl.LngLatBounds(pts[0], pts[0]);
    pts.forEach(p => b.extend(p));
    map.fitBounds(b, { padding: { top: 70, bottom: 60, left: 60, right: 80 }, maxZoom: 7, duration: animate ? 900 : 0 });
  };

  useEffect(() => {
    if (!map || !ready || fitted.current || !board.options.length) return;
    fitted.current = true;
    fit(board.options.flatMap(o => [o.from, o.to]), false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, ready, board.options.length]);

  useEffect(() => { if (ui.flyTo) fit(ui.flyTo.codes); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [ui.flyTo]);

  const gaps = res?.gaps ?? 0;
  return (
    <div className={`map-wrap ${style === 'dark' ? 'dark' : 'light'} ${ui.pick ? 'picking' : ''} ${ui.planning ? 'planning' : ''}`}>
      <div ref={containerRef} className="map" />
      {!ui.pick && <MapFilters />}
      {options.length > 0 && !ui.planning && (
        <div className="map-overlay legend float hide-sm">
          <span>tanio</span><div className="scale" /><span>drogo</span>
        </div>
      )}
      <PickPanel />
      <AirportPeek map={map} />
      {ui.planning && (
        <div className="map-overlay mode-banner float accent">
          <span className="dot" style={{ background: trip?.color ?? 'var(--accent)' }} />
          <span className="ellipsis">
            {trip && trip.stops.length
              ? <><b>{trip.name}</b> · {trip.stops.length} {trip.stops.length === 1 ? 'miasto' : trip.stops.length < 5 ? 'miasta' : 'miast'} · kliknij kolejne{lastStop && routePrices.size ? <> · kolory = ceny z {AIRPORTS.get(lastStop)?.city}</> : ''}</>
              : <>Kliknij miasto, z którego startujesz</>}
          </span>
          {trip && trip.stops.length > 0 && <button className="btn sm ghost" title="Usuń ostatnie miasto" onClick={() => useData.getState().removeStop(trip.id, trip.stops.length - 1)}><Icon name="undo" size={13} /></button>}
          <button className="btn sm primary" onClick={() => ui.setPlanning(false)}>Gotowe</button>
        </div>
      )}
      {!ui.planning && tripMode && trip && (
        <div className="map-overlay mode-banner float">
          <span className="dot" style={{ background: trip.color }} />
          <span className="ellipsis"><b>{trip.name}</b> · {gaps ? <span style={{ color: 'var(--warn)' }}>brakuje {gaps} {gaps === 1 ? 'lotu' : 'lotów'}</span> : <span className="muted">wszystkie loty dobrane</span>}</span>
          <button className="btn sm" onClick={() => ui.setPlanning(true)}><Icon name="pin" size={12} /> Dodawaj z mapy</button>
          <button className="btn sm ghost icon" title="Zamknij trasę" onClick={() => useData.getState().setActiveTrip(null)}><Icon name="close" size={13} /></button>
        </div>
      )}
      {board.options.length === 0 && !ui.planning && !ui.pick && !trip && (
        <div className="map-overlay map-empty float">
          <div className="h2">Zbuduj swój graf tanich lotów</div>
          <div className="muted small">Wklej linki ze Skyscannera, Kiwi albo Google Flights – każdy lot pojawi się tu jako linia z ceną. Albo od razu zaplanuj trasę, klikając miasta.</div>
          <div className="row">
            <button className="btn primary" onClick={() => ui.setBulkText('')}><Icon name="paste" /> Wklej linki</button>
            <button className="btn" onClick={() => { ui.setTab('trips'); ui.setPlanning(true); }}><Icon name="route" /> Planuj trasę</button>
            <button className="btn ghost" onClick={() => { addOptions(demoOptions()); ui.toast('Dodano przykładowe loty'); fitted.current = false; }}>Przykład</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Kliknięcie w lotnisko poza trybami: mini-okienko; z Shiftem – połącz z otwartym miastem. */
function airportClick(code: string, shift: boolean) {
  const ui = useUI.getState();
  const base = ui.peek ?? ui.city;
  if (shift && base && base !== code) { ui.setPick([base, code]); return; }
  ui.setPeek(ui.peek === code ? null : code);
}
