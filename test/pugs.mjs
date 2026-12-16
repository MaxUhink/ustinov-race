// PUG-Logos auf der Strecke (nach Berührung 3 s durchfahrbar) und ältere Menschen an Kirche/Bäcker
import fs from 'node:fs';
import { buildWorld } from '../public/src/shared/world.mjs';
import { buildCourse } from '../public/src/shared/course.mjs';
import { courseConfig } from '../public/src/shared/config.mjs';
import { kidsAt, KID } from '../public/src/shared/places.mjs';
import { stepCar, createCar, NO_INPUT, PUG_PASS } from '../public/src/shared/sim.mjs';
let ok = 0, bad = 0; const t = (n, c) => { c ? ok++ : (bad++, console.log('FEHL', n)); };
const map = JSON.parse(fs.readFileSync(new URL('../public/map_data.json', import.meta.url)));
map.places = JSON.parse(fs.readFileSync(new URL('../public/places.json', import.meta.url)));
const w = buildWorld(map), c = buildCourse(w, courseConfig('mittel'));
t('PUG-Logos auf der Strecke', c.pugs.length >= 4);
// Auto fährt frontal auf ein PUG-Logo zu
const pg = c.pugs[0], car = createCar('a', { x: pg.x - pg.tx * 8, y: pg.y - pg.ty * 8, heading: Math.atan2(pg.ty, pg.tx) });
const go = { throttle: 1, brake: 0, steer: 0, handbrake: false };
const dist = () => (car.x - pg.x) * pg.tx + (car.y - pg.y) * pg.ty;
w.clock = 0; let touchedAt = null, minD = 1e9;
for (let i = 0; i < 60 * 3; i++) { stepCar(car, go, 1 / 60, w); if (touchedAt === null && car.pugT?.[pg.i] > 0) touchedAt = i; minD = Math.min(minD, Math.abs(dist())); }
t('Berührung erkannt', touchedAt !== null);
t('nach Berührung durchgefahren', dist() > pg.r + 1);
for (let i = 0; i < 60 * (PUG_PASS + 0.5); i++) stepCar(car, NO_INPUT, 1 / 60, w);
t('nach 3 s wieder fest', !(car.pugT?.[pg.i] > 0));
// Ältere Menschen
const sen = c.places.spots.filter(s => s.senior);
t('mittel hat Senioren-Querung', sen.length >= 1);
t('Senioren laufen langsamer', sen.every(s => s.walk > KID.walk));
const s0 = sen[0]; let hit = false;
for (let tt = KID.startAfter + 1; tt < KID.startAfter + 30 && !hit; tt += 0.5) {
  const ks = kidsAt(s0, tt).filter(k => k.walking && Math.abs((k.x - s0.x) * -s0.ty + (k.y - s0.y) * s0.tx) < 1); if (!ks.length) continue;
  const k = ks[0], cr = createCar('b', { x: k.x, y: k.y, heading: Math.atan2(s0.ty, s0.tx) }); w.clock = tt; stepCar(cr, NO_INPUT, 1 / 60, w); hit = cr.kidHits > 0 && cr.stunT > 0;
}
t('Senioren sind Hindernis (Betäubung)', hit);
console.log(`PUG/Senioren: ${ok} ok, ${bad} Fehler`); if (bad) process.exit(1);
// Schleichweg: befahrbar und zählt die Runde weiter
{
  const { Race } = await import('../public/src/shared/sim.mjs');
  const w2 = buildWorld(map), c2 = buildCourse(w2, courseConfig('mittel'));
  t('mittel hat einen Schleichweg', c2.shortcuts.length >= 1);
  const sc = c2.shortcuts[0], mid = sc.pts[Math.floor(sc.pts.length / 2)];
  t('Schleichweg ist Fahrbahn', w2.onRoad(mid[0], mid[1]));
  const race = new Race(w2, c2), car = race.addCar(1); race.phase = 'running';
  const gi = c2.gates.findIndex(g => g.s > sc.s0 - 0.1), before = c2.route.pointAt(sc.s0 - 15);
  car.next = gi; car.x = before.x; car.y = before.y;
  const path = [[before.x, before.y], ...sc.pts]; for (let s = sc.s1 + 2; s < Math.min(sc.s1 + 140, c2.route.length - 5); s += 2) { const q = c2.route.pointAt(s); path.push([q.x, q.y]); }
  for (let k = 1; k < path.length; k++) { const [ax, ay] = path[k - 1], [bx, by] = path[k], n = Math.ceil(Math.hypot(bx - ax, by - ay) / 2); for (let i = 1; i <= n; i++) { const px = car.x, py = car.y; car.x = ax + (bx - ax) * i / n; car.y = ay + (by - ay) * i / n; race._progress(car, px, py); } }
  const after = c2.gates.findIndex(g => g.s > sc.s1 + 2 && g.s < sc.s1 + 140);

  t('Runde zählt nach Schleichweg weiter', after < 0 || car.next === (after + 1) % c2.gates.length);
}
console.log(`Schleichweg: ${ok} ok, ${bad} Fehler`); if (bad) process.exit(1);
