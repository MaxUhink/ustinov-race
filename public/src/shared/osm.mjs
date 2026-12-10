// OSM-Abfrage, Projektion und Umwandlung. Reine Funktionen: laufen im Browser UND in Node.
export const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
export const BBOX = { south: 51.0925, west: 6.8935, north: 51.0992, east: 6.9050 };
export const CENTER = { lat: 51.09588, lon: 6.89933 };
const R = 6371008.8;       // mittlerer Erdradius (m)
const K = Math.PI / 180;

// Equirectangular-Projektion relativ zum Zentrum. x = Osten (m), y = SÜDEN (m)  -> passt direkt zu Canvas (y nach unten).
export function project(lat, lon, c = CENTER) {
  return [R * (lon - c.lon) * K * Math.cos(c.lat * K), -R * (lat - c.lat) * K];
}
export function unproject(x, y, c = CENTER) {
  return { lat: c.lat - y / (R * K), lon: c.lon + x / (R * K * Math.cos(c.lat * K)) };
}

export function buildQuery(b = BBOX) {
  const bb = `${b.south},${b.west},${b.north},${b.east}`;
  return `[out:json][timeout:60];
(
  way["highway"](${bb});
  way["building"](${bb});
  way["amenity"="school"](${bb});
  way["leisure"="pitch"](${bb});
);
out body geom;`;
}

const KEEP_TAGS = ['name', 'highway', 'building', 'amenity', 'leisure', 'sport', 'oneway', 'ref', 'access', 'surface', 'junction', 'bridge', 'tunnel', 'layer'];
const r2 = v => Math.round(v * 100) / 100;
const isSchoolName = n => /ustinov|gesamtschule/i.test(n || '');

// Overpass-JSON -> kompaktes Spielformat
export function convert(osm) {
  const ways = [];
  const counts = { highway: 0, building: 0, school: 0, pitch: 0, skipped: 0 };
  for (const el of osm.elements || []) {
    if (el.type !== 'way') continue;
    const tags = el.tags || {};
    const pts = [], nodes = [];
    const geom = el.geometry || [];
    for (let i = 0; i < geom.length; i++) {          // Punkte außerhalb der Abfrage-Box können null sein
      const g = geom[i]; if (!g) continue;
      pts.push(project(g.lat, g.lon).map(r2));
      nodes.push(el.nodes ? el.nodes[i] : null);
    }
    const kept = {}; for (const k of KEEP_TAGS) if (tags[k] !== undefined) kept[k] = tags[k];
    const base = { id: el.id, name: tags.name || null, tags: kept };

    const polygon = () => {
      if (pts.length < 3) return null;
      const f = pts[0], l = pts[pts.length - 1];
      const p = (f[0] === l[0] && f[1] === l[1]) ? pts.slice(0, -1) : pts.slice();
      return p.length >= 3 ? p : null;
    };

    let used = false;
    if (tags.highway) {
      if (pts.length >= 2) { ways.push({ ...base, type: 'highway', kind: tags.highway, pts, nodes }); counts.highway++; used = true; }
    }
    if (tags.building) {
      const p = polygon();
      if (p) {
        const school = tags.building === 'school' || tags.amenity === 'school' || isSchoolName(tags.name);
        ways.push({ ...base, type: 'building', kind: tags.building, school, pts: p }); counts.building++; used = true;
      }
    } else if (tags.amenity === 'school') {
      const p = polygon();
      if (p) { ways.push({ ...base, type: 'school', kind: 'school', pts: p }); counts.school++; used = true; }
    }
    if (tags.leisure === 'pitch') {
      const p = polygon();
      if (p) { ways.push({ ...base, type: 'pitch', kind: tags.sport || 'pitch', pts: p }); counts.pitch++; used = true; }
    }
    if (!used) counts.skipped++;
  }
  return {
    meta: {
      source: 'OpenStreetMap contributors (ODbL) via Overpass API',
      center: CENTER, bbox: BBOX, projection: 'equirectangular', units: 'm',
      axes: 'x = Osten, y = Süden (Canvas-Koordinaten)',
      generated: new Date().toISOString(), synthetic: false, counts
    },
    ways
  };
}

export async function fetchOverpass(url, query, attempts = 4) {
  let lastErr;
  for (let i = 1; i <= attempts; i++) {
    let retry = true;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(typeof window === 'undefined' ? { 'User-Agent': 'ustinov-race-prototype/0.1 (school project)' } : {}) },
        body: 'data=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(45000)
      });
      if (res.ok) return await res.json();
      const body = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200);
      lastErr = new Error(`HTTP ${res.status} ${res.statusText} ${body}`.trim());
      if (![429, 502, 503, 504].includes(res.status)) retry = false;   // nur bei Überlast wiederholen
    } catch (e) {
      lastErr = new Error(`${e.message}${e.cause ? ' [' + (e.cause.code || e.cause.message) + ']' : ''}`);
    }
    if (!retry || i === attempts) break;
    const wait = 5000 * i;
    console.warn(`  Versuch ${i}/${attempts} fehlgeschlagen (${lastErr.message}) – neuer Versuch in ${wait / 1000}s …`);
    await new Promise(r => setTimeout(r, wait));
  }
  throw lastErr;
}
