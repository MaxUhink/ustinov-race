// Items: Boxen neben der Fahrbahn (Blasen) und ihre Wirkung. Läuft im Browser (Darstellung) und im Server (Regeln).
import { polyDistance } from './geometry.mjs';
import { arenaBoxes } from './arena.mjs';

export const ITEMS = {
  boost:   { icon: '⚡', name: 'Boost', color: '#ffc400' },
  rocket:  { icon: '🚀', name: 'Rakete', color: '#e53935' },
  eclipse: { icon: '🌑', name: 'Sonnenfinsternis', color: '#8e24aa' },
  ram:     { icon: '🐏', name: 'Rammbock', color: '#1e88e5' },
  banana:  { icon: '🍌', name: 'Banane', color: '#f9a825' },
  star:    { icon: '⭐', name: 'Stern', color: '#ffd600' },
  random:  { icon: '❓', name: 'Überraschung', color: '#00bfa5' },      // nur als Box: beim Einsammeln wird ausgelost
  catchup: { icon: '🌠', name: 'Katapult', color: '#7c4dff' },          // nur als Box, nur für die Letzten sichtbar: wirkt sofort (bis ca. Platz 5 vor)
  hunt:    { icon: '🎯', name: 'Spitzen-Rakete', color: '#ff1744' }      // Rakete gegen den weit enteilten Führenden (3 s Stopp), gibt es für alle anderen
};
export const ITEM_KEYS = ['boost', 'rocket', 'eclipse', 'ram', 'banana', 'random'];   // Boxen-Arten (Stern gibt es nur aus der Überraschungsbox)
export const ITEM = {
  boxRadius: 3.6, respawn: 5, eclipseRespawn: 10,            // Box wird eingesammelt, wenn man näher als boxRadius kommt; nach 5 s ist sie wieder da
  boostTime: 3, ramTime: 3, stunTime: 1, eclipseTime: 1.5,
  rocketSpeed: 55, rocketLife: 8, hitRadius: 2.6,
  starTime: 3, starMul: 1.2,                                  // Stern: 3 s immun gegen Rakete, Rammbock, Rempeln, Banane, dazu 20 % schneller
  bananaLife: 45, bananaRadius: 2.0, bananaSpin: 1, bananaArm: 0.8,   // Banane: liegt 45 s, wer drüberfährt dreht sich 1 s (eigene erst nach 0,8 s scharf)
  preview: 1,                                                 // 1 s vor dem Wiedererscheinen ist die Box schon blass zu sehen
  catchupShare: 0.1, catchupMinTime: 10, catchupBack: 6,      // Katapult: sichtbar/nutzbar für die letzten 10 % (mind. 1 Person), erst nach 10 s Rennzeit; landet 6 m hinter dem Ziel-Auto
  leaderGap: 0.3, huntStun: 3, huntMinTime: 20, huntRange: 70 // ab 30 % einer Runde Vorsprung auf Platz 2 jagen alle den Führenden (Rakete startet 70 m hinter ihm, 3 s Stopp)
};
export const catchupCount = n => (n < 2 ? 0 : Math.max(1, Math.round(n * ITEM.catchupShare)));   // 30 Fahrer: 3 · 10 Fahrer: 1

// Überraschungsbox: hinten im Feld eher Stern/Boost/Rakete, vorne eher Banane (frac 0 = Erster, 1 = Letzter)
export function rollRandom(frac, r = Math.random()) {
  const w = { boost: 2 + 1.5 * frac, rocket: 1 + 2 * frac, ram: 1.5, banana: 3.5 - 2.5 * frac, star: 0.4 + 2.2 * frac };
  let tot = 0; for (const k in w) tot += w[k];
  let x = r * tot; for (const k in w) { x -= w[k]; if (x <= 0) return k; }
  return 'boost';
}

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
    if (!bag.length) { bag = ['boost', 'rocket', 'ram', 'banana', 'random', 'random']; for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } }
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
  if (out.length) { const e = out[Math.floor(out.length / 2)]; e.type = 'eclipse'; }
  for (let s = 230; s < L - 90; s += 300) {                 // Katapult-Boxen in der Fahrbahnmitte (nur für die Letzten sichtbar)
    const p = course.route.pointAt(s); if (free(p.x, p.y)) out.push({ id: out.length, x: p.x, y: p.y, type: 'catchup' });
  }   // genau eine Sonnenfinsternis-Box, immer an derselben Stelle
  for (const b of course.places?.boxes || []) out.push({ id: out.length, x: b.x, y: b.y, type: b.type, icon: b.icon });   // Bäcker/Kiosk-Boxen
  return out;
}
