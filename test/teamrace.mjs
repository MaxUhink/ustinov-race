// Team-Rennen: Rot gegen Blau, jede Person im Ziel 1 Punkt, die ersten 3 je 2 Punkte.
import fs from 'node:fs';
import { Room } from '../server/room.mjs';
import { buildWorld } from '../public/src/shared/world.mjs';
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FEHL ') + m); if (!c) process.exitCode = 1; };
const map = JSON.parse(fs.readFileSync(new URL('../public/map_data.json', import.meta.url), 'utf8'));
const room = new Room(() => buildWorld(map), { hostPassword: 'x' });
const conn = () => { const c = { q: [], send: m => c.q.push(m), close() {} }; room.connect(c); return c; };
const last = (c, t) => [...c.q].reverse().find(m => m.t === t);
const host = conn(); room.message(host, { t: 'host', pass: 'x' });
const pl = ['A', 'B', 'C', 'D', 'E', 'F'].map((n, i) => { const c = conn(); room.message(c, { t: 'join', name: n, token: 'tr' + i }); return c; });
room.message(host, { t: 'setup', course: 'kurz', laps: 1, teamRace: true, teamMode: 'zufall' });
const P = [...room.players.values()];
ok(room.settings.teamRace && P.every(p => p.team) && P.filter(p => p.team === 'r').length === 3, 'Team-Rennen: Lobby teilt 3 gegen 3 ein');
room.message(host, { t: 'setteam', id: P[0].id, team: 'r' }); room.message(host, { t: 'setteam', id: P[1].id, team: 'r' }); room.message(host, { t: 'setteam', id: P[2].id, team: 'r' });
for (const p of P.slice(3)) room.message(host, { t: 'setteam', id: p.id, team: 'b' });
room.message(host, { t: 'start' });
const st = last(pl[0], 'start'); ok(st.mode === 'race' && st.players.every(p => p.team && (p.color === '#e53935' || p.color === '#1e88e5')), 'Fahrzeuge in Teamfarbe, Team in der Startnachricht');
room.tick(4);
// Zieleinlauf: Plätze 1–5 (Rot A, Blau D, Rot B, Blau E, Rot C), F kommt nicht an
const order = [P[0], P[3], P[1], P[4], P[2]];
order.forEach((p, i) => { p.car.finished = { place: i + 1, time: 50 + i }; p.car.best = 50 + i; });
room.message(host, { t: 'end' });
const r = last(pl[0], 'results'), tr = r.teamRace;
ok(tr && tr.score.r === 2 + 2 + 1 && tr.score.b === 2 + 1, 'Punkte: Plätze 1–3 doppelt, danach 1; Rot 5 : Blau 3 (' + tr?.score.r + ':' + tr?.score.b + ')');
ok(tr.winner === 'r', 'Team Rot gewinnt');
ok(r.list.find(e => e.name === 'F').tpoints === undefined && r.list.find(e => e.name === 'A').tpoints === 2 && r.list.find(e => e.name === 'E').tpoints === 1, 'Einzelwertung: Platz 1 = 2, Platz 4 = 1, nicht im Ziel = –');
ok(tr.total.r === 5 && tr.total.b === 3 && tr.races === 1, 'Team-Gesamtstand');
// Ohne Team-Rennen: keine Teamwertung
room.message(host, { t: 'lobby' }); room.message(host, { t: 'setup', teamRace: false }); room.message(host, { t: 'start' }); room.tick(4);
P[0].car.finished = { place: 1, time: 40 }; room.message(host, { t: 'end' });
ok(!last(pl[0], 'results').teamRace, 'Ohne Team-Rennen keine Teamwertung');
