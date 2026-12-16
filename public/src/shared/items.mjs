// Items: Boxen neben der Fahrbahn (Blasen) und ihre Wirkung. Läuft im Browser (Darstellung) und im Server (Regeln).
import { polyDistance } from './geometry.mjs';
import { arenaBoxes } from './arena.mjs';

export const ITEMS = {
  boost:   { icon: '⚡', name: 'Boost', color: '#ffc400' },
  rocket:  { icon: '🚀', name: 'Rakete', color: '#e53935' },
  eclipse: { icon: '🌑', name: 'Sonnenfinsternis', color: '#8e24aa' },
  ram:     { icon: '🐏', name: 'Rammbock', color: '#1e88e5' }
};
export const ITEM_KEYS = Object.keys(ITEMS);
export const ITEM = {
  boxRadius: 3.6, respawn: 5, eclipseRespawn: 10,            // Box wird eingesammelt, wenn man näher als boxRadius kommt; nach 5 s ist sie wieder da
  boostTime: 3, ramTime: 3, stunTime: 1, eclipseTime: 1.5,
  rocketSpeed: 55, rocketLife: 8, hitRadius: 2.6
};

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Alle ~120 m (bei Dichte 1) ein Paar Boxen links und rechts am Fahrbahnrand. Deterministisch: Server und alle Clients bekommen dieselben Boxen.
export const DENSITY = { wenig: 0.5, mittel: 1, viel: 1.5 };
export function placeBoxes(course, world, level = 'mittel') {
  if (course.arena === 'practice') return arenaBoxes(ITEM_KEYS);
  if (course.arena) return [];
  const step = 120 / (DENSITY[level] || 1);
  const L = course.route.length, rnd = rng(Math.round(L * 10)), out = [], tmp = {};
  let bag = [];
  const nextType = () => {
    if (!bag.length) { bag = ITEM_KEYS.filter(k => k !== 'eclipse'); for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } }
    return bag.pop();
  };
  const free = (x, y) => { if (!world.onRoad(x, y)) return false; let ok = true; world.queryObstacles(x - 3, y - 3, x + 3, y + 3, o => { if (polyDistance(x, y, o.pts, tmp) < 2.2) ok = false; }); return ok; };
  for (let s = 70; s < L - 50; s += step) {
    const p = course.route.pointAt(s);
    for (const side of [-1, 1]) {
      const type = nextType(), edge = Math.max(1.5, p.hw - 1.8);
      for (const lat of [edge, edge * 0.7, edge * 0.4]) {
        const x = p.x - p.ty * side * lat, y = p.y + p.tx * side * lat;
        if (free(x, y)) { out.push({ id: out.length, x, y, type }); break; }
      }
    }
  }
  if (out.length) { const e = out[Math.floor(out.length / 2)]; e.type = 'eclipse'; }   // genau eine Sonnenfinsternis-Box, immer an derselben Stelle
  for (const b of course.places?.boxes || []) out.push({ id: out.length, x: b.x, y: b.y, type: b.type, icon: b.icon });   // Bäcker/Kiosk-Boxen
  return out;
}
