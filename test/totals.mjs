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
