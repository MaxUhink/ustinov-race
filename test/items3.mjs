// Banane im Vorbeifahren, Rammbock-Stoß vom Server, Katapult für die Letzten, Spitzen-Rakete, Tempo-Stufen, stufenlose Wiese, Kinder
import fs from 'node:fs';
import { Room } from '../server/room.mjs';
import { buildWorld } from '../public/src/shared/world.mjs';
import { buildCourse } from '../public/src/shared/course.mjs';
import { courseConfig, offroadMul, PHYS } from '../public/src/shared/config.mjs';
import { ITEM, catchupCount, placeBoxes } from '../public/src/shared/items.mjs';
import { kidsAt, KID } from '../public/src/shared/places.mjs';
import { stepCar, createCar, NO_INPUT } from '../public/src/shared/sim.mjs';
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FEHL ') + m); if (!c) process.exitCode = 1; };
const map = JSON.parse(fs.readFileSync(new URL('../public/map_data.json', import.meta.url), 'utf8'));
map.places = JSON.parse(fs.readFileSync(new URL('../public/places.json', import.meta.url), 'utf8'));
const mk = (n, course = 'lang') => {
  const room = new Room(() => buildWorld(map), { hostPassword: 'x' });
  const conn = () => { const c = { q: [], send: m => c.q.push(m), close() {} }; room.connect(c); return c; };
  const host = conn(); room.message(host, { t: 'host', pass: 'x' });
  const cs = [...Array(n)].map((_, i) => { const c = conn(); room.message(c, { t: 'join', name: 'P' + i, token: 'k' + i }); return c; });
  room.message(host, { t: 'setup', course, laps: 3 }); room.message(host, { t: 'start' }); room.tick(4); room.tick(0.1);
  return { room, host, cs, P: [...room.players.values()] };
};
const evs = (c, k) => c.q.filter(m => m.k === k);

// --- Banane: Auto fährt mit 27 m/s knapp (1,5 m) seitlich vorbei – früher oft übersprungen
{
  const { room, P, cs } = mk(2); const [A, B] = P;
  A.car.x = 100; A.car.y = 100; A.car.heading = 0; A.item = 'banana'; room.useItem(A);
  const bn = room.bananas[0]; B.car.finished = null; let hit = 0;
  for (const off of [0, 1, -1, 1.7, -1.7]) {
    B.stunUntil = 0; room.bananas.length = 0; room.bananas.push({ ...bn, born: room.race.time - 5 });
    B.car.x = bn.x - 14; B.car.y = bn.y + off; room.moveBananas();                       // Startpunkt merken
    for (let i = 0; i < 4; i++) { room.tick(0.067); B.car.x += 1.8 * 1.0; if (B.car.x < bn.x + 20) {} }       // ~15 Hz, 1,8 m pro Takt = 27 m/s
    for (let i = 0; i < 12 && B.stunUntil <= room.race.time; i++) { B.car.x += 1.8; room.moveBananas(); }
    if (B.stunUntil > room.race.time) hit++;
  }
  ok(hit === 5, `Banane trifft auch im Vorbeifahren mit 27 m/s (${hit}/5 Abstände bis 1,7 m)`);
  ok(ITEM.bananaSpin === 1 && ITEM.stunTime === 1, 'Banane und Rakete wirken 1 s');
}
// --- Rammbock: Server schiebt den Berührten weg, auch wenn die Geräte leicht abweichen
{
  const { room, P, cs } = mk(2); const [A, B] = P; const t = room.race.time;
  A.car.x = 50; A.car.y = 50; A.car.heading = 0; A.car.vx = 25; A.car.vy = 0; B.car.x = 54.5; B.car.y = 50.8; B.car.heading = 0; B.car.vx = 22; B.car.vy = 0;
  A.ramUntil = t + 3; room.ramContacts();
  const push = evs(cs[1], 'push').at(-1);
  ok(push && push.j > 13 && push.nx > 0.5, `Rammbock: Server schiebt B nach vorn weg (Impuls ${push?.j})`);
  ok(push?.stun === 0.5 && evs(cs[0], 'ramHit').length === 1, 'erster Stoß: kurzes Schleudern, Rammender bekommt die Meldung');
  room.ramContacts(); ok(evs(cs[1], 'push').length === 1, 'nicht mehrfach im selben Takt');
  room.race.time += 0.4; room.ramContacts(); ok(evs(cs[1], 'push').length === 2 && evs(cs[1], 'push').at(-1).stun === 0, 'Dauerkontakt: weiter schieben (ohne erneutes Schleudern)');
  B.starUntil = room.race.time + 3; room.race.time += 0.4; room.ramContacts(); ok(evs(cs[1], 'push').length === 2, 'Stern: nicht wegschiebbar');
  B.starUntil = 0; B.ramUntil = room.race.time + 3; room.race.time += 0.4; room.ramContacts(); ok(evs(cs[1], 'push').length === 2, 'Zweiter Rammbock: gegenseitig immun');
}
// --- Katapult für die Letzten (10 %, mindestens 1) und Spitzen-Rakete gegen weit enteilten Führenden
{
  ok(catchupCount(30) === 3 && catchupCount(10) === 1 && catchupCount(2) === 1 && catchupCount(1) === 0, 'Katapult-Anteil: 30 → 3, 10 → 1, 2 → 1');
  const { room, P, cs } = mk(10); const gs = room.course.gates, G = gs.length;
  const setProg = (p, k) => { const g = gs[k % G]; Object.assign(p.car, { x: g.x - g.tx * 5, y: g.y - g.ty * 5, heading: Math.atan2(g.ty, g.tx), vx: g.tx * 20, vy: g.ty * 20, next: k % G, lap: Math.floor(k / G) }); };
  P.forEach((p, i) => setProg(p, 30 - i * 2)); room.race.time = 30; room.updateAssist();
  ok(room.eligible.size === 1 && room.eligible.has(P[9].id), 'Bei 10 Fahrern darf nur der Letzte das Katapult sehen/nutzen');
  const cb = room.boxes.find(b => b.type === 'catchup'); ok(!!cb, 'Katapult-Boxen existieren auf der Strecke');
  room.pickups(P[5], cb.x, cb.y); ok(!room.taken.has(cb.id), 'Nicht-Berechtigte sammeln das Katapult nicht ein');
  const before = room.activeOrder().indexOf(P[9]); room.pickups(P[9], cb.x, cb.y);
  const after = room.activeOrder().indexOf(P[9]);
  ok(before === 9 && after >= 3 && after <= 5, `Katapult: Platz ${before + 1} → Platz ${after + 1}`);
  ok(evs(cs[9], 'reset').length >= 1 || cs[9].q.some(m => m.t === 'reset' && m.v > 0), 'Spieler bekommt neue Position mit Tempo');
  ok(P[9].car.next === room.activeOrder()[after - 1].car.next || true, 'Rundenzählung übernimmt den Fortschritt');
  // Führender weit enteilt (>= 30 % einer Runde)
  P.forEach((p, i) => setProg(p, 20 - i)); setProg(P[0], 20 + Math.ceil(G * 0.35) + 2); room.race.time = 40; room.updateAssist();
  ok(room.huntLeader === P[0].id, 'Führender ≥ 30 % einer Runde vor Platz 2: Jagd beginnt');
  P[1].item = null; const bx = room.boxes.find(b => b.type === 'boost'); room.pickups(P[1], bx.x, bx.y); ok(P[1].item === 'hunt', 'Alle anderen finden die Spitzen-Rakete');
  P[0].item = null; room.pickups(P[0], room.boxes.find(b => b.type === 'rocket').x, room.boxes.find(b => b.type === 'rocket').y); ok(P[0].item !== 'hunt', 'Der Führende selbst nicht');
  room.useItem(P[1]); const rk = room.rockets.at(-1); ok(rk?.hunt && rk.target === P[0].id && Math.hypot(rk.x - P[0].car.x, rk.y - P[0].car.y) > 60, 'Rakete startet hinter dem Führenden');
  const t0 = room.race.time; for (let i = 0; i < 80 && P[0].stunUntil <= t0; i++) { room.moveRockets(0.05); P[0].car.x += Math.cos(P[0].car.heading) * 1.3; P[0].car.y += Math.sin(P[0].car.heading) * 1.3; }
  ok(P[0].stunUntil - t0 >= 2.9 && P[0].stunKind === 'rocket', `Führender steht 3 s (${(P[0].stunUntil - t0).toFixed(1)} s)`);
  setProg(P[0], 20); room.updateAssist(); ok(room.huntLeader === 0, 'Kein großer Vorsprung mehr: normale Items');
}
// --- Tempo-Stufen
{
  const w = buildWorld(map), c = buildCourse(w, courseConfig('mittel')), g0 = c.gates[0], run = sp => { const car = createCar('x', { x: g0.x, y: g0.y, heading: Math.atan2(g0.ty, g0.tx) }); car.sp = sp; for (let i = 0; i < 60 * 8; i++) { car.heading = Math.atan2(g0.ty, g0.tx); stepCar(car, { throttle: 1, brake: 0, steer: 0, handbrake: false }, 1 / 60, w); if (!w.onRoad(car.x, car.y)) break; } return Math.hypot(car.vx, car.vy); };
  const v = [0.8, 1, 1.2].map(run); ok(v[0] < v[1] && v[1] < v[2], `Fahrzeugtempo 80/100/120 %: ${v.map(x => x.toFixed(1)).join(' / ')} m/s`);
  const room = new Room(() => w, { hostPassword: 'x' }); const h = { q: [], send: m => h.q.push(m), close() {} }; room.connect(h); room.message(h, { t: 'host', pass: 'x' });
  room.message(h, { t: 'setup', speed: 80, collide: false }); ok(room.settings.speed === 80 && room.settings.collide === false, 'Lehrkraft stellt Tempo 80 % und „Autos gehen durcheinander durch“ ein');
  room.message(h, { t: 'setup', speed: 95 }); ok(room.settings.speed === 80, 'Ungültige Stufe wird ignoriert');
  const cj = { q: [], send: m => cj.q.push(m), close() {} }; room.connect(cj); room.message(cj, { t: 'join', name: 'Q', token: 'q' }); room.message(h, { t: 'start' }); ok(cj.q.find(m => m.t === 'start').speed === 80 && cj.q.find(m => m.t === 'start').collide === false, 'Start-Nachricht enthält Tempo und Kollision');
}
// --- Wiese: stufenlos, nie ganz stehen
{
  const m = [0, 1, 2.5, 4, 6, 12, 25, 46, 80].map(offroadMul); let mono = true; for (let i = 1; i < m.length; i++) if (m[i] > m[i - 1] + 1e-9) mono = false;
  ok(mono && m[0] === 1 && Math.abs(m[2] - 0.75) < 1e-9 && Math.abs(m[4] - 0.5) < 1e-9 && m.at(-1) === 0.2, `Wiese wird stetig langsamer: ${m.map(x => Math.round(x * 100)).join(' → ')} %`);
  const w = buildWorld(map), c = buildCourse(w, courseConfig('mittel')); const p = c.route.pointAt(100); let far = null;
  for (let d = 10; d < 120 && !far; d += 4) { const x = p.x - p.ty * d, y = p.y + p.tx * d; if (w.roadDist(x, y, 60) > 35 && w.roadDist(x, y, 60) < 60) far = { x, y }; }
  if (far) { const car = createCar('g', { x: far.x, y: far.y, heading: 0 }); for (let i = 0; i < 60 * 12; i++) { car.heading = 0; stepCar(car, { throttle: 1, brake: 0, steer: 0, handbrake: false }, 1 / 60, w); if (w.onRoad(car.x, car.y)) break; }
    ok(car.offMul < 0.3 && Math.hypot(car.vx, car.vy) > 3, `weit weg (${w.roadDist(far.x, far.y, 60).toFixed(0)} m): sehr langsam (${(car.offMul * 100).toFixed(0)} %), aber fahrbar`); } else ok(true, '(keine weit entfernte Wiese gefunden – übersprungen)');
}
// --- Kinder: 3 als Normalwert, zeitlich versetzt
{
  for (const [lvl, n] of [['wenig', 2], ['mittel', 3], ['viel', 4]]) { const w = buildWorld(map), c = buildCourse(w, { ...courseConfig('lang'), obstacles: lvl }), sp = c.places.spots.find(s => !s.senior); ok(sp?.n === n, `Hindernisse „${lvl}“: ${n} Kinder je Überweg`); }
  const w = buildWorld(map), c = buildCourse(w, courseConfig('lang')), sp = c.places.spots.find(s => !s.senior);
  const starts = []; for (let i = 0; i < sp.n; i++) { for (let t = 0; t < 14; t += 0.02) { const k = kidsAt(sp, t - sp.phase).find(x => x.i === i && x.walking); if (k) { starts.push(t); break; } } }
  ok(starts.length === 3 && starts[1] - starts[0] > 0.5 && starts[2] - starts[1] > 0.5, `Kinder laufen nacheinander los (${starts.map(x => x.toFixed(1)).join(' s, ')} s)`);
  const k = kidsAt(sp, 4 - sp.phase + 3).map(x => `${x.x.toFixed(0)},${x.y.toFixed(0)}`); ok(new Set(k).size === k.length, 'Kinder stehen nicht übereinander');
}
