// Gesamtwertung, Startaufstellung, Nachjoinen, Umbenennen und Rempeln – direkt am Room (ohne Netzwerk).
import fs from 'node:fs';
import { Room, pointsFor } from '../server/room.mjs';
import { buildWorld } from '../public/src/shared/world.mjs';
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FEHL ') + m); if (!c) process.exitCode = 1; };
const map = JSON.parse(fs.readFileSync(new URL('../public/map_data.json', import.meta.url), 'utf8'));
const room = new Room(() => buildWorld(map), { hostPassword: 'x' });
const conn = () => { const c = { q: [], send: m => c.q.push(m), close() {} }; room.connect(c); return c; };
const last = (c, t) => [...c.q].reverse().find(m => m.t === t);
const host = conn(); room.message(host, { t: 'host', pass: 'x' });
const pl = ['Anna', 'Ben', 'Cem'].map((n, i) => { const c = conn(); room.message(c, { t: 'join', name: n, token: 'tk' + i }); return c; });
const id = i => last(pl[i], 'welcome').id;
ok(pointsFor(1) === 25 && pointsFor(3) === 15 && pointsFor(10) === 1 && pointsFor(25) === 1, 'Punkte: 25 / 15 / ab Platz 10 je 1');

room.message(host, { t: 'setup', course: 'kurz', laps: 1 }); room.message(host, { t: 'start' });
room.tick(4); ok(room.phase === 'running', 'Rennen läuft');
// Nachzügler
const late = conn(); room.message(late, { t: 'join', name: 'Dora', token: 'tk3' });
const st = last(late, 'start'); ok(st && st.players.some(p => p.name === 'Dora'), 'Nachzügler steigt ins laufende Rennen ein');
ok(last(pl[0], 'pinfo')?.p.name === 'Dora', 'Andere erfahren Name/Farbe des Nachzüglers');
ok(room.players.get(last(late, 'welcome').id).slot === 3, 'Nachzügler startet hinter allen anderen');
// Umbenennen
room.message(host, { t: 'rename', id: id(1), name: 'Benni' });
ok(last(pl[0], 'pinfo')?.p.name === 'Benni' && last(host, 'lobby').players.some(p => p.name === 'Benni'), 'Lehrkraft kann umbenennen');
// Rempeln
room.message(host, { t: 'fx', k: 'bump' }); ok(last(pl[2], 'fx')?.k === 'bump' && last(pl[2], 'fx').d === 3, 'Rempeln: 3 s für alle');
// Zieleinlauf: Cem 1., Anna 2., Ben/Dora nicht im Ziel
const P = i => room.players.get(i === 3 ? last(late, 'welcome').id : id(i));
P(2).car.finished = { place: 1, time: 50 }; P(2).car.best = 50; P(0).car.finished = { place: 2, time: 55 }; P(0).car.best = 49;
room.message(host, { t: 'end' });
const r = last(pl[0], 'results');
ok(r.list[0].name === 'Cem' && r.list[0].points === 25 && r.list[1].points === 18, 'Rennwertung mit Punkten (25, 18)');
ok(r.list.filter(e => !e.finished).every(e => e.points === 0), 'Nicht im Ziel: 0 Punkte');
ok(r.fastest?.name === 'Anna', 'Schnellste Runde wird angezeigt');
ok(r.total[0].name === 'Cem' && r.total[0].points === 25 && r.raceCount === 1, 'Gesamtwertung nach 1 Rennen');
// Startaufstellung im nächsten Rennen
room.message(host, { t: 'lobby' }); room.message(host, { t: 'setup', grid: true }); room.message(host, { t: 'start' });
const order = [...room.players.values()].sort((a, b) => a.slot - b.slot).map(p => p.name);
ok(order[order.length - 1] === 'Cem' && order[order.length - 2] === 'Anna', 'Startaufstellung: Sieger ganz hinten, Zweite davor (' + order.join(', ') + ')');
P(0).car.finished = { place: 1, time: 40 }; room.message(host, { t: 'end' });
const r2 = last(pl[0], 'results'); ok(r2.total[0].name === 'Anna' && r2.total[0].points === 43 && r2.raceCount === 2, 'Gesamtwertung summiert über Rennen (Anna 18 + 25)');
// Browser geschlossen und wiedergekommen: gleiche Punkte über das Token
room.message(host, { t: 'lobby' }); room.disconnect(pl[0]);
const back = conn(); room.message(back, { t: 'join', name: 'Anna', token: 'tk0' });
ok(last(host, 'lobby').total.find(t => t.name === 'Anna')?.points === 43, 'Wiederkommen mit gleichem Token behält die Punkte');
room.message(host, { t: 'resetTotals' }); ok(last(host, 'lobby').total.length === 0, 'Gesamtwertung zurücksetzen');
// Absperrung berühren + Zeitlimit
{
  const room2 = new Room(() => buildWorld(map), { hostPassword: 'x' });
  const c2 = () => { const c = { q: [], send: m => c.q.push(m), close() {} }; room2.connect(c); return c; };
  const h2 = c2(); room2.message(h2, { t: 'host', pass: 'x' });
  const ps = [0, 1, 2, 3].map(i => { const c = c2(); room2.message(c, { t: 'join', name: 'P' + i, token: 'z' + i }); return c; });
  room2.message(h2, { t: 'setup', course: 'kurz', laps: 1 }); room2.message(h2, { t: 'start' }); room2.tick(4);
  ok(room2.course.barriers.length <= 20, `Weniger Absperrungen auf „kurz“: ${room2.course.barriers.length} (vorher 76)`);
  const b = room2.course.barriers[0], P0 = room2.players.get(last(ps[0], 'welcome').id);
  P0.car.x = b.x; P0.car.y = b.y;
  room2.message(ps[0], { t: 'bh', i: b.i }); room2.tick(0.07);
  const s1 = last(ps[1], 's'); ok(s1.ob.some(o => o[0] === b.i && o[1] === P0.id), 'Berührte Absperrung ist für die anderen offen');
  room2.tick(3.1); ok(!last(ps[1], 's').ob.length, 'Nach 3 s wieder geschlossen');
  const n = room2.course.gates.length, pl2 = [...room2.players.values()];
  ok(last(ps[1], 's').lim === null, 'Zeitlimit läuft noch nicht');
  pl2[0].car.next = Math.ceil(n / 2) + 1; pl2[1].car.next = Math.ceil(n / 2) + 1; room2.tick(0.07);
  const lim = last(ps[2], 's').lim; ok(lim >= 30 && lim <= 90, `Hälfte auf der zweiten Hälfte der letzten Runde: Zeitlimit ${lim} s`);
  room2.tick(lim + 1); ok(room2.phase === 'finished', 'Nach Ablauf des Zeitlimits endet das Rennen automatisch');
}
// Rammbock, Item-Wiedererscheinen, Stufen, Siegerspruch
{
  const room3 = new Room(() => buildWorld(map), { hostPassword: 'x' });
  const c3 = () => { const c = { q: [], send: m => c.q.push(m), close() {} }; room3.connect(c); return c; };
  const h3 = c3(); room3.message(h3, { t: 'host', pass: 'x' });
  const a = c3(); room3.message(a, { t: 'join', name: 'Ana', token: 'r0', say: 'Hallo Welt' });
  const bb = c3(); room3.message(bb, { t: 'join', name: 'Bo', token: 'r1' });
  ok(last(h3, 'lobby').players[0].say === 'Hallo Welt' && !last(a, 'lobby').players[0].say, 'Spruch sehen nur die Lehrkraft (vor Freigabe)');
  room3.message(h3, { t: 'setup', course: 'kurz', laps: 1, obstacles: 'wenig', items: 'viel' }); room3.message(h3, { t: 'start' }); room3.tick(4);
  ok(room3.course.barriers.length === 6 && room3.boxes.length === 20, `Stufen: wenig Hindernisse (${room3.course.barriers.length}), viel Items (${room3.boxes.length})`);
  ok(last(a, 'start').obstacles === 'wenig' && last(a, 'start').items === 'viel', 'Clients bekommen die Stufen beim Start');
  const A = [...room3.players.values()][0]; A.item = 'ram'; room3.message(a, { t: 'use' }); room3.tick(0.07);
  ok(last(a, 'fx')?.k === 'ram' && last(a, 'fx').d === 3, 'Rammbock: 3 s aktiv');
  ok((last(bb, 's').cars.find(c => c[0] === A.id)[6] & 8) === 8, 'Andere sehen den aktiven Rammbock');
  const box = room3.boxes.find(b => b.type !== 'eclipse'); A.car.x = box.x; A.car.y = box.y; room3.pickups(A, box.x, box.y);
  ok(Math.abs(room3.taken.get(box.id) - room3.race.time - 5) < 0.01, 'Eingesammelte Box erscheint nach 5 s wieder');
  room3.message(h3, { t: 'end' }); ok(!last(a, 'results').list.find(e => e.name === 'Ana').say, 'Ohne Freigabe kein Spruch bei der Siegerehrung');
  room3.message(h3, { t: 'lobby' }); room3.message(h3, { t: 'say', id: A.id, ok: true });
  room3.message(h3, { t: 'start' }); room3.tick(4); A.car.finished = { place: 1, time: 30 }; room3.message(h3, { t: 'end' });
  ok(last(a, 'results').list.find(e => e.name === 'Ana').say === 'Hallo Welt', 'Freigegebener Spruch erscheint bei der Siegerehrung');
  room3.message(h3, { t: 'lobby' }); room3.message(a, { t: 'profile', say: 'Neuer Spruch' });
  ok(last(h3, 'lobby').players.find(p => p.name === 'Ana').sayOk === false, 'Geänderter Spruch muss neu freigegeben werden');
}
