// Karte laden. Reihenfolge: echte map_data.json (vom Server/GitHub) -> Zwischenspeicher im Browser -> live von OpenStreetMap -> Demo.
// So funktioniert das Spiel auch ohne Node/Installation: Der Browser kann die OSM-Daten selbst abrufen.
import { OVERPASS_URL, buildQuery, convert, fetchOverpass } from '../shared/osm.mjs';

const KEY = 'ustinov-map-v1';
export async function loadMap(setStatus) {
  const r = await loadMapRaw(setStatus);
  try { const pr = await fetch('places.json', { cache: 'no-cache' }); if (pr.ok) r.map.places = await pr.json(); } catch (e) { console.warn('places.json nicht lesbar', e); }
  return r;
}
async function loadMapRaw(setStatus) {
  const q = new URLSearchParams(location.search);
  if (q.has('reload')) { try { localStorage.removeItem(KEY); } catch {} }
  let demo = null;
  try {
    const r = await fetch('map_data.json', { cache: 'no-cache' });
    if (r.ok) { const m = await r.json(); if (!m.meta?.synthetic) return { map: m, source: 'map_data.json' }; demo = m; }
  } catch (e) { console.warn('map_data.json nicht lesbar', e); }
  if (q.has('demo') && demo) return { map: demo, source: 'Demo' };
  try {
    const c = localStorage.getItem(KEY);
    if (c) { const m = JSON.parse(c); if (m?.ways?.length) return { map: m, source: 'Zwischenspeicher' }; }
  } catch {}
  try {
    setStatus('Lade Karte von OpenStreetMap …');
    const m = convert(await fetchOverpass(OVERPASS_URL, buildQuery(), 2));
    if (m.ways.length) { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch {} return { map: m, source: 'OpenStreetMap (live)' }; }
  } catch (e) { console.warn('Overpass im Browser nicht erreichbar', e); }
  if (demo) return { map: demo, source: 'Demo', note: 'Echte Karte nicht erreichbar – Demo-Karte.' };
  throw new Error('Keine Karte gefunden (map_data.json fehlt und OpenStreetMap ist nicht erreichbar).');
}
