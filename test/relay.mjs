// Staffel: Teams, Teilstrecken, Übergabe am Checkpoint, Ausfall des Fahrers, Wertung
import fs from 'node:fs';
import { Room } from '../server/room.mjs';
import { buildWorld } from '../public/src/shared/world.mjs';
import { relayTeamCount, relayAutoSize } from '../server/relay.mjs';
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FEHL ') + m); if (!c) process.exitCode = 1; };
const map = JSON.parse(fs.readFileSync(new URL('../public/map_data.json', import.meta.url), 'utf8'));
ok(relayTeamCount(30, 5) === 6 && relayTeamCount(30, 3) === 10 && relayTeamCount(7, 5) === 2 && relayTeamCount(1, 4) === 1 && relayTeamCount(10, 4) === 3, 'Teamanzahl aus Teamgröße');
ok(relayAutoSize('kurz') === 3 && relayAutoSize('mittel') === 4 && relayAutoSize('lang') === 5, 'Automatische Teamgröße je Strecke: 3 / 4 / 5');
const room = new Room(() => buildWorld(map), { hostPassword: 'x' });
const conn = () => { const c = { q: [], send: m => c.q.push(m), close() {} }; room.connect(c); return c; };
const last = (c, t, f = () => true) => [...c.q].reverse().find(m => m.t === t && f(m));
const host = conn(); room.message(host, { t: 'host', pass: 'x' });
room.message(host, { t: 'setup', course: 'kurz', laps: 2, relay: true, relaySize: 3, teamMode: 'zufall' });
const cs = [...Array(7)].map((_, i) => { const c = conn(); room.message(c, { t: 'join', name: 'S' + i, token: 'rl' + i }); return c; });
let L = last(host, 'lobby');
ok(L.teams.length === 2 && L.players.every(p => ['r', 'b'].includes(p.team)), `7 Personen, Größe 3 → 2 Teams (${L.teams.map(t => t.name).join(', ')})`);
room.message(host, { t: 'setup', relaySize: 'auto', course: 'kurz' }); room.message(host, { t: 'setup', relaySize: 3 });
const c8 = conn(); room.message(c8, { t: 'join', name: 'S7', token: 'rl7' }); const c9 = conn(); room.message(c9, { t: 'join', name: 'S8', token: 'rl8' });
L = last(host, 'lobby'); const cnt = k => L.players.filter(p => p.team === k).length;
ok(L.teams.length === 3 && L.teams.every(t => cnt(t.k) === 3), `9 Personen → 3 Teams: ${L.teams.map(t => t.name + ' ' + cnt(t.k)).join(', ')}`);
room.message(host, { t: 'setup', teamMode: 'wahl' }); L = last(host, 'lobby');
ok(L.players.every(p => !p.team), 'Selbst wählen: alle ohne Team');
room.message(cs[0], { t: 'team', team: 'g' }); room.message(cs[1], { t: 'team', team: 'g' });
L = last(host, 'lobby'); ok(L.players.find(p => p.name === 'S0').team === 'g' && !L.players.find(p => p.name === 'S1').team, 'Wahl: Team Grün, zweite Person muss ein leereres Team nehmen');
room.message(host, { t: 'setup', teamMode: 'zufall' });
room.message(host, { t: 'start' }); room.tick(4); room.tick(0.1);
const P = [...room.players.values()], R = room.relay;
ok(room.relayOn && R.teams.length === 3 && R.K === 3, `Staffel gestartet: ${R.teams.length} Teams, ${R.K} Teile`);
ok(P.filter(p => !p.bench).length === 3 && P.filter(p => p.bench).length === 6, 'Je Team fährt eine Person, die anderen warten');
const st = last(cs[0], 's'); ok(st.n === 3 && st.cars.filter(a => a[6] & 128).length === 6 && st.me.rl && st.me.rl.K === 3, 'Zustand: Wartende sind markiert, Rang unter Teams, Staffel-Info');
const t0 = R.teams[0], d0 = room.players.get(t0.active), G = room.course.gates.length;
ok(R.bounds[1] === Math.round(G * 2 / 3), `Teil 1 endet nach ${R.bounds[1]} von ${G * 2} Checkpoints`);
// Fahrer 1 erreicht das Ende seines Teils
const gi = R.bounds[1] % G, g = room.course.gates[gi];
Object.assign(d0.car, { lap: Math.floor(R.bounds[1] / G), next: (gi + 1) % G, x: g.x, y: g.y, vx: g.tx * 20, vy: g.ty * 20 }); R.check(d0);
const d1 = room.players.get(t0.active);
ok(d1 !== d0 && d0.bench && !d1.bench && t0.leg === 1, `Übergabe: ${d0.name} → ${d1.name}`);
ok(Math.hypot(d1.car.x - g.x, d1.car.y - g.y) < 4 && d1.car.next === d0.car.next && d1.car.lap === d0.car.lap, 'Neuer Fahrer startet am Checkpoint mit dem Fortschritt des Teams');
ok(d1.conn.q.some(m => m.t === 'reset' && m.v > 5), 'Neuer Fahrer bekommt Startposition mit Schwung');
room.sendState(); ok(last(d0.conn, 's').cars.find(a => a[0] === d0.id)[6] & 128, 'Abgelöster Fahrer ist ausgeblendet');
const px = d0.car.x; room.onPos(d0.conn, { x: px + 5, y: d0.car.y, h: 0, vx: 0, vy: 0 }); ok(d0.car.x === px, 'Positionen Wartender werden ignoriert');
// Fahrer fällt aus -> nach 3 s übernimmt jemand
d1.connected = false; room.tick(0.1); room.tick(3.2);
ok(t0.active !== d1.id && room.players.get(t0.active).connected && t0.leg === 1, 'Fahrer weg: nach 3 s übernimmt die nächste Person denselben Teil');
d1.connected = true;
// Ziel
for (const t of R.teams) { const a = room.players.get(t.active); t.leg = R.K - 1; a.car.finished = { place: 1, time: room.race.time }; R.check(a); }
ok(R.teams.every(t => t.done), 'Alle Teams im Ziel');
room.checkEnd(); const res = last(cs[0], 'results');
ok(room.phase === 'finished' && res?.relay?.teams?.length === 3 && res.relay.teams[0].place === 1 && res.relay.teams[0].members.length >= 2, 'Wertung nach Teams mit Mitgliedern und Teilen');
room.message(host, { t: 'lobby' }); ok(room.phase === 'lobby' && !room.relayOn && [...room.players.values()].every(p => !p.bench), 'Zurück in die Lobby: alles zurückgesetzt');
