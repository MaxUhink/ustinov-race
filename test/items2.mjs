// Neue Items: Überraschung/Stern/Banane, kein Überschreiben, Vorschau vor dem Wiedererscheinen
import fs from 'node:fs';
import { Room } from '../server/room.mjs';
import { buildWorld } from '../public/src/shared/world.mjs';
import { ITEM } from '../public/src/shared/items.mjs';
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FEHL ') + m); if (!c) process.exitCode = 1; };
const map = JSON.parse(fs.readFileSync(new URL('../public/map_data.json', import.meta.url), 'utf8'));
const room = new Room(() => buildWorld(map), { hostPassword: 'x' });
const conn = () => { const c = { q: [], send: m => c.q.push(m), close() {} }; room.connect(c); return c; };
const host = conn(); room.message(host, { t: 'host', pass: 'x' });
const pl = ['A', 'B'].map((n, i) => { const c = conn(); room.message(c, { t: 'join', name: n, token: 'it' + i }); return c; });
room.message(host, { t: 'setup', course: 'kurz', laps: 1 });
room.message(host, { t: 'start' }); room.tick(4); room.tick(0.1);
const [A, B] = [...room.players.values()];
const evs = (c, k) => c.q.filter(m => m.k === k);
// Box einsammeln, zweite Box ersetzt das Item
const b1 = room.boxes.find(b => b.type === 'boost'), b2 = room.boxes.find(b => b.type === 'rocket');
room.pickups(A, b1.x, b1.y); ok(A.item === 'boost', 'Box eingesammelt');
room.pickups(A, b2.x, b2.y); ok(A.item === 'rocket' && room.taken.get(b2.id) > room.race.time, 'zweite Box ersetzt das Item');
const b3 = room.boxes.find(b => b.type === 'rocket' && b !== b2); if (b3) { room.pickups(A, b3.x, b3.y); ok(!(room.taken.get(b3.id) > room.race.time), 'gleiche Sorte bleibt für andere liegen'); }
A.item = 'boost';
// Überraschung
A.item = null; const br = room.boxes.find(b => b.type === 'random'); room.pickups(A, br.x, br.y);
ok(['boost', 'rocket', 'ram', 'banana', 'star'].includes(A.item) && evs(pl[0], 'pick').at(-1).surprise, 'Überraschungsbox gibt ein echtes Item: ' + A.item);
// Vorschau: 1 s vor dem Wiedererscheinen in bs
room.taken.set(b1.id, room.race.time + 0.5); room.taken.set(b2.id, room.race.time + 3); room.sendState();
const sm = pl[0].q.filter(m => m.t === 's').at(-1); ok(sm.bs.includes(b1.id) && !sm.bs.includes(b2.id) && sm.bx.includes(b1.id), 'Vorschau: Box 1 s vor dem Wiedererscheinen gemeldet');
// Banane: A legt ab, B fährt drüber -> dreht sich
A.item = 'banana'; A.car.x = 0; A.car.y = 0; A.car.heading = 0; room.useItem(A);
const bn = room.bananas[0]; ok(bn && Math.abs(bn.x + 3.4) < 0.01, 'Banane liegt hinter dem Auto');
B.car.x = bn.x; B.car.y = bn.y; B.car.finished = null; room.moveBananas();
ok(B.stunUntil > room.race.time && room.bananas.length === 0 && evs(pl[1], 'stun').at(-1)?.banana, 'B rutscht auf der Banane aus (1 s)');
// Stern schützt vor Banane und Rakete
A.item = 'banana'; room.useItem(A); A.item = 'star'; room.useItem(A);
ok(A.starUntil > room.race.time && evs(pl[0], 'star').length, 'Stern aktiv');
B.stunUntil = 0; B.starUntil = room.race.time + 3; const bn2 = room.bananas[0]; B.car.x = bn2.x; B.car.y = bn2.y; room.moveBananas();
ok(B.stunUntil <= room.race.time && room.bananas.length === 0, 'mit Stern: Banane wirkungslos');
room.rockets.push({ id: 99, x: B.car.x + 1, y: B.car.y, h: 0, owner: A.id, target: B.id, born: room.race.time }); room.moveRockets(0.05);
ok(B.stunUntil <= room.race.time && evs(pl[1], 'blocked').length === 1, 'mit Stern: Rakete prallt ab');
