// Orte entlang der Strecke (public/places.json, Koordinaten aus Google Maps/OSM) und ihre Spezialeffekte.
// Reine Funktionen, deterministisch (nur Rennzeit): läuft im Browser und im Server.
//   Zebrastreifen: Tempo 50 % im Bereich + Schulkinder queren regelmäßig (Hindernis)
//   Grundschule / Kindergarten: Kinder queren die Fahrbahn (Hindernis)
//   Bäcker: Boost-Box 🥐, Kiosk: Raketen-Box 🍬 (respawnen wie normale Boxen)
//   Kirche, Bäcker: ältere Menschen queren langsam die Fahrbahn (Hindernis)
//   Bushaltestelle: nur Markierung auf der Karte
import { project } from './osm.mjs';

export const PLACE_ICON = { baecker: '🥐', kiosk: '🍬', grundschule: '🏫', kindergarten: '🧸', kirche: '⛪', haltestelle: '🚏', zebrastreifen: '🦓' };
export const KID = { r: 1.1, cycle: 14, wait: 2, walk: 5, stun: 1.0, startAfter: 8, zoneR: 10, zoneMul: 0.5, stagger: 0.7, along: 3.4 };
export const KID_COUNT = { wenig: 2, mittel: 3, viel: 4 };   // Kinder pro Überweg je nach Hindernis-Menge (Lehrkraft); Normalwert 3
const PRIO = { zebrastreifen: 0, grundschule: 1, kindergarten: 2, kirche: 3, baecker: 4 };   // Kirche/Bäcker: ältere Menschen queren
const MAX_DIST = 26, NEAR_MARK = 45, MIN_SPOT_GAP = 35;

export function buildPlaces(map, route, level = 'mittel') {
  const out = { spots: [], boxes: [], zones: [], marks: [] };
  const list = Array.isArray(map?.places) ? map.places : [];
  if (!list.length || !route) return out;
  const L = route.length, pts = [];
  for (let s = 0; s < L; s += 2) { const p = route.pointAt(s); pts.push({ s, x: p.x, y: p.y, tx: p.tx, ty: p.ty, hw: p.hw }); }
  const near = pl => { let best = null, bd = 1e9; for (const q of pts) { const d = Math.hypot(q.x - pl.x, q.y - pl.y); if (d < bd) { bd = d; best = q; } } return { q: best, d: bd }; };
  const pl = list.filter(p => p && Number.isFinite(p.lat) && Number.isFinite(p.lon)).map(p => { const [x, y] = project(p.lat, p.lon, map.meta?.center); return { ...p, x, y }; });
  for (const p of pl) { const n = near(p); if (n.d <= NEAR_MARK) out.marks.push({ typ: p.typ, name: p.name, x: p.x, y: p.y, sicher: p.sicher !== false }); p.near = n; }
  // Überquerungen: Zebrastreifen vor Grundschule vor Kindergarten, mind. 35 m Abstand
  const cross = pl.filter(p => p.typ in PRIO && p.near.d <= MAX_DIST).sort((a, b) => PRIO[a.typ] - PRIO[b.typ]);
  let k = 0;
  for (const p of cross) {
    const q = p.near.q, senior = p.typ === 'kirche' || p.typ === 'baecker';
    if (out.spots.some(s => Math.hypot(s.x - q.x, s.y - q.y) < MIN_SPOT_GAP)) continue;
    const edge = q.s < 90 || q.s > L - 90;                       // am Start/Ziel: erste Querung erst nach der Anfangsphase
    out.spots.push({ typ: p.typ, name: p.name, x: q.x, y: q.y, tx: q.tx, ty: q.ty, hw: q.hw, n: senior ? 2 : (KID_COUNT[level] || 3), phase: edge ? 5 : 5 + (k % 3) * 4.7, zebra: p.typ === 'zebrastreifen', ...(senior ? { senior: true, walk: 9 } : {}) });
    if (p.typ === 'zebrastreifen') out.zones.push({ x: q.x, y: q.y, r: KID.zoneR });
    k++;
  }
  // Boxen (nicht im Startbereich, dort stehen die Autos)
  for (const p of pl) {
    const type = p.typ === 'baecker' ? 'boost' : p.typ === 'kiosk' ? 'rocket' : null;
    if (!type || p.near.d > MAX_DIST) continue;
    const q = p.near.q; if (q.s < 70 || q.s > L - 50) continue;
    const side = Math.sign((p.x - q.x) * -q.ty + (p.y - q.y) * q.tx) || 1, lat = Math.max(1.5, Math.min(4, q.hw - 1.8));
    out.boxes.push({ x: q.x - q.ty * side * lat, y: q.y + q.tx * side * lat, type, icon: PLACE_ICON[p.typ] });
  }
  return out;
}

// Positionen der Kinder an einem Übergang zur Zeit t. walking = läuft über die Fahrbahn (Hindernis), sonst wartet am Rand.
// Die Kinder starten nacheinander (je 0,7 s versetzt) und stehen ein Stück auseinander – kein geschlossener Block.
export function kidsAt(s, t) {
  const u = (((t + s.phase) % KID.cycle) + KID.cycle) % KID.cycle;
  const walk = s.walk || KID.walk, edge = s.hw + 2.2, out = [];
  for (let i = 0; i < s.n; i++) {
    const w0 = KID.wait + i * KID.stagger * (s.senior ? 1.2 : 1);      // wann das i-te Kind losläuft
    if (u >= w0 + walk) continue;                                       // ist drüben angekommen und weg
    const walking = u >= w0, frac = walking ? (u - w0) / walk : 0, lat = -edge + 2 * edge * frac;
    const along = (i - (s.n - 1) / 2) * KID.along + (i % 2 ? 0.8 : -0.4);
    out.push({ x: s.x + s.tx * along - s.ty * lat, y: s.y + s.ty * along + s.tx * lat, walking, i, senior: !!s.senior });
  }
  return out;
}
