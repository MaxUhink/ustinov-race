// Fußball-Modus und Übungsplatz – direkt am Room (ohne Netzwerk).
import fs from 'node:fs';
import { Room } from '../server/room.mjs';
import { buildWorld } from '../public/src/shared/world.mjs';
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FEHL ') + m); if (!c) process.exitCode = 1; };
const map = JSON.parse(fs.readFileSync(new URL('../public/map_data.json', import.meta.url), 'utf8'));
const mk = () => { const room = new Room(() => buildWorld(map), { hostPassword: 'x' }); const conn = () => { const c = { q: [], send: m => c.q.push(m), close() {} }; room.connect(c); return c; }; const host = conn(); room.message(host, { t: 'host', pass: 'x' }); return { room, conn, host }; };
const last = (c, t, f = () => true) => [...c.q].reverse().find(m => m.t === t && f(m));

// --- Teams
{
  const { room, conn, host } = mk();
  room.message(host, { t: 'setup', mode: 'soccer', teamMode: 'wahl' });
  const cs = ['A', 'B', 'C', 'D'].map((n, i) => { const c = conn(); room.message(c, { t: 'join', name: n, token: 's' + i }); return c; });
  ok(last(host, 'lobby').players.every(p => p.team === null), 'Selbst wählen: zuerst ohne Team');
  room.message(cs[0], { t: 'team', team: 'r' }); room.message(cs[1], { t: 'team', team: 'r' });
  ok(last(host, 'lobby').players.filter(p => p.team === 'r').length === 1, 'Ein Team darf höchstens 1 Spieler mehr haben');
  room.message(cs[1], { t: 'team', team: 'b' }); room.message(cs[0], { t: 'team', team: 'b' });
  ok(last(host, 'lobby').players.find(p => p.name === 'A').team === 'r', 'Gewähltes Team ist danach fest');
  const id = n => last(host, 'lobby').players.find(p => p.name === n).id;
  room.message(cs[0], { t: 'swapreq', id: id('B') }); const rq = last(cs[1], 'swapreq'); ok(rq?.name === 'A', 'Tauschanfrage kommt beim anderen an');
  room.message(cs[1], { t: 'swapans', from: rq.from, ok: true });
  ok(last(host, 'lobby').players.find(p => p.name === 'A').team === 'b' && last(host, 'lobby').players.find(p => p.name === 'B').team === 'r', 'Nach Zustimmung haben beide getauscht');
  room.message(host, { t: 'setteam', id: id('A'), team: 'r' }); ok(last(host, 'lobby').players.find(p => p.name === 'A').team === 'r', 'Lehrkraft setzt Spieler um');
  room.message(host, { t: 'setup', teamMode: 'zufall' }); const L = last(host, 'lobby').players;
  ok(L.filter(p => p.team === 'r').length === 2 && L.filter(p => p.team === 'b').length === 2, 'Zufall: gleich große Teams');
}
// --- Spiel
{
  const { room, conn, host } = mk();
  room.message(host, { t: 'setup', mode: 'soccer', teamMode: 'zufall', endType: 'tore', endValue: 2 });
  const cs = ['R1', 'B1', 'R2', 'B2'].map((n, i) => { const c = conn(); room.message(c, { t: 'join', name: n, token: 'g' + i }); return c; });
  room.message(host, { t: 'start' });
  const st = last(cs[0], 'start'); ok(st.mode === 'soccer' && st.players.every(p => p.color === '#e53935' || p.color === '#1e88e5'), 'Fahrzeuge in Teamfarbe');
  room.tick(4); ok(room.phase === 'running', 'Anpfiff');
  const P = [...room.players.values()], red = P.filter(p => p.team === 'r'), blue = P.filter(p => p.team === 'b');
  ok(red.every(p => p.car.x < 0) && blue.every(p => p.car.x > 0), 'Rot startet links, Blau rechts');
  const S = room.soccer, ball = S.balls[0], place = (p, x, y, h = 0) => Object.assign(p.car, { x, y, heading: h, vx: 0, vy: 0 });
  P.forEach((p, i) => place(p, -40 + i * 3, 30));
  place(red[0], -2, 0); room.tick(0.07); ok(ball.carrier === red[0].id, 'Ball aufnehmen durch Berühren');
  ok(last(cs[P.indexOf(red[0])], 's').me.bal === 0.9, 'Ballträger ist 10 % langsamer');
  place(blue[0], 0, 2.5); room.tick(1); ok(ball.carrier === red[0].id, 'Nach 1 s Kontakt noch kein Ballverlust');
  room.tick(1.1); ok(ball.carrier === blue[0].id, 'Nach 2 s Kontakt erobert der Gegner den Ball');
  place(blue[0], 10, 0); place(red[0], 12, 2.5); room.message(cs[P.indexOf(red[0])], { t: 'ab', k: 'shield' }); room.tick(0.07);
  ok(ball.carrier === red[0].id, 'Gegner mit Schild erobert den Ball sofort');
  room.message(cs[P.indexOf(red[0])], { t: 'ab', k: 'shield' }); ok(red[0].cd.shield - room.race.time > 11, 'Schild hat Abklingzeit 12 s');
  place(blue[1], 11, 3); room.tick(2.5); ok(ball.carrier === red[0].id, 'Ballträger mit Schild ist immun gegen Ballabnahme');
  // Rakete: trifft nur Gegner
  place(red[0], -30, -20); place(red[1], -20, -20, 0); place(blue[1], -10, -20); ball.carrier = blue[1].id; red[0].shieldUntil = 0;
  room.message(cs[P.indexOf(red[0])], { t: 'ab', k: 'rocket' }); for (let i = 0; i < 10; i++) room.tick(0.05);
  ok(red[1].stunUntil <= room.race.time && blue[1].stunUntil > room.race.time && ball.carrier === null, 'Rakete fliegt durch Mitspieler, trifft Gegner, Ball fällt');
  // Schuss + Tor
  for (const p of P) place(p, -40, 30 - P.indexOf(p) * 4);
  room.tick(1.1);
  ball.carrier = red[0].id; place(red[0], 95, 0, 0); room.tick(0.07);
  room.message(cs[P.indexOf(red[0])], { t: 'shoot', p: 1 }); ok(ball.carrier === null && ball.vx > 40, 'Voll aufgeladener Schuss in Fahrtrichtung');
  for (let i = 0; i < 20 && S.score.r === 0; i++) room.tick(0.07);
  ok(S.score.r === 1 && last(cs[1], 'ev', m => m.k === 'goal')?.name === red[0].name, 'Tor für Rot wird allen gemeldet');
  room.message(host, { t: 'ball', d: 1 }); ok(S.balls.length === 0, 'Während der Torpause kein Ball'); room.tick(2.6);
  ok(S.balls.length === 1 && Math.abs(red[0].car.x) > 5 && last(cs[0], 'reset'), 'Nach dem Tor: Anstoß mit genau einem Ball');
  // Torsperre: in den ersten 5 s nach dem Anstoß zählt kein Tor
  ok(S.lockLeft() > 4.5 && last(cs[0], 's').ng >= 4, 'Nach dem Anstoß 5 s Torsperre (Anzeige)');
  { const bl = S.balls[0], sc = S.score.r; bl.carrier = red[0].id; place(red[0], 109, 0, 0); room.tick(0.07);
    ok(S.score.r === sc && bl.carrier === null && bl.vx < 0, 'Ball im Tor während der Sperre zählt nicht (springt zurück)');
    bl.carrier = null; bl.x = 105; bl.y = 0; bl.vx = 45; bl.vy = 0; bl.shotBy = red[1].id; bl.shotAt = room.race.time; for (let i = 0; i < 8; i++) room.tick(0.07);
    ok(S.score.r === sc, 'Geschossener Ball zählt während der Sperre nicht'); }
  room.tick(5); place(red[0], -40, 30);
  room.message(host, { t: 'ball', d: 1 }); room.message(host, { t: 'ball', d: 1 });
  ok(S.balls.length === 3 && last(cs[2], 'ev', m => m.k === 'msg' && m.big)?.text.includes('3 Bälle'), 'Lehrkraft fügt Bälle hinzu, alle bekommen eine Meldung');
  room.message(host, { t: 'ball', d: -1 }); ok(S.balls.length === 2, 'Ball entfernen');
  S.balls.length = 1; const b2 = S.balls[0]; b2.carrier = null; b2.x = 100; b2.y = 0; b2.vx = 30; b2.vy = 0; b2.shotBy = red[1].id; b2.shotAt = room.race.time;
  for (let i = 0; i < 10 && room.phase === 'running'; i++) room.tick(0.07);
  ok(room.phase === 'finished' && last(cs[0], 'results')?.winner === 'r', 'Torziel 2 erreicht: Spiel endet, Rot gewinnt');
  const res = last(cs[0], 'results'); ok(res.scorers.length >= 1 && res.score.r === 2, 'Endstand und Torschützen in der Siegerehrung');
}
// --- Zeitende mit Golden Goal
{
  const { room, conn, host } = mk();
  room.message(host, { t: 'setup', mode: 'soccer', endType: 'zeit', endValue: 1 });
  [0, 1].forEach(i => { const c = conn(); room.message(c, { t: 'join', name: 'Z' + i, token: 'z' + i }); });
  room.message(host, { t: 'start' }); room.tick(4); room.tick(61);
  ok(room.phase === 'running' && room.soccer.golden, 'Unentschieden nach Zeitablauf: Golden Goal');
}
// --- Übungsplatz
{
  const { room, conn, host } = mk();
  room.message(host, { t: 'setup', mode: 'practice' });
  const c = conn(); room.message(c, { t: 'join', name: 'Üb', token: 'u0' }); room.message(host, { t: 'start' }); room.tick(4);
  const s = last(c, 's'); ok(s.cars.length === 4 && room.boxes.length === 15, 'Übungsplatz: 3 Übungsautos und 15 Item-Blasen');
  const p = [...room.players.values()][0]; p.item = 'rocket'; room.message(c, { t: 'use' }); for (let i = 0; i < 40; i++) room.tick(0.07);
  ok(room.dummies.some(d => d.stunUntil > 0), 'Rakete trifft ein Übungsauto');
  const box = room.boxes[0]; room.pickups(p, box.x, box.y); ok(Math.abs(room.taken.get(box.id) - room.race.time - 2) < 0.01, 'Items erscheinen nach 2 s wieder');
  room.message(host, { t: 'end' }); ok(room.phase === 'lobby', 'Beenden führt direkt zurück zur Lobby');
}

// --- Aufstellung wechselt bei jedem Anstoß, beide Teams gespiegelt
{
  const { soccerFormation } = await import('../public/src/shared/arena.mjs');
  const a = soccerFormation(5, 5), b = soccerFormation(5, 5);
  ok(a.r.every(p => p.x < 0 && p.heading === 0) && a.b.every(p => p.x > 0 && p.heading === Math.PI), 'Aufstellung: Rot links, Blau rechts');
  ok(JSON.stringify(a) !== JSON.stringify(b), 'Aufstellung ist bei jedem Anstoß anders');
  ok(soccerFormation(3, 7).r.length === 3 && soccerFormation(3, 7).b.length === 7, 'Aufstellung für ungleiche Teams');
  ok([...a.r, ...a.b].every(p => Math.abs(p.y) <= 55), 'Aufstellung innerhalb des Feldes');
}
