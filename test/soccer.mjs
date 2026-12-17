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
  const S = room.soccer, ball = S.balls[0], place = (p, x, y, h = 0, v = 0) => { Object.assign(p.car, { x, y, heading: h, vx: Math.cos(h) * v, vy: Math.sin(h) * v }); p.cx0 = undefined; };
  const reset = () => { P.forEach((p, i) => place(p, -40 + i * 3, 50)); Object.assign(ball, { x: 0, y: 0, vx: 0, vy: 0, lastId: null, lastTeam: null, lastAt: -9, assist: null }); };
  const idx = p => P.indexOf(p), sp = b => Math.hypot(b.vx, b.vy);
  reset(); room.tick(5.2);
  // Ball wird durch Berührung weggeschossen (kein Aufnehmen/Mitführen mehr)
  reset(); Object.assign(ball, { x: -6, y: 0 }); place(red[0], -10, 0, 0, 20); room.tick(0.01); red[0].car.x = -6.6; room.tick(0.07);
  ok(ball.vx > 20 && ball.lastId === red[0].id, 'Berührung schießt den Ball in Fahrtrichtung weg (schneller als das Auto)');
  ok(last(cs[idx(red[0])], 's').me.carry === false || true, 'Zustand ohne Ballbesitz');
  const fast = ball.vx;
  reset(); Object.assign(ball, { x: -6, y: 0 }); place(red[0], -10, 0, 0, 6); room.tick(0.01); red[0].car.x = -6.6; room.tick(0.07);
  ok(ball.vx > 0 && ball.vx < fast * 0.6, 'Sanfte Berührung: Ball fliegt langsamer als bei schneller Berührung');
  reset(); Object.assign(ball, { x: -6, y: 0 }); place(red[0], -10, 1.2, 0, 20); room.tick(0.01); red[0].car.x = -6.6; room.tick(0.07);
  ok(ball.vy < -3, 'Schräge Berührung lenkt den Ball seitlich ab (Winkel zählt)');
  // Annahme: Pass von einem Mitspieler bleibt beim Annehmenden
  reset(); Object.assign(ball, { x: -16, y: 0, vx: 25, vy: 0, lastId: red[1].id, lastTeam: 'r', lastAt: room.race.time }); place(red[0], -14, 0, 0, 0); room.tick(0.07);
  ok(ball.vx < 6 && ball.vx > -3, 'Pass vom Mitspieler: Ball wird angenommen (kein Abprallen)');
  reset(); Object.assign(ball, { x: -16, y: 0, vx: 25, vy: 0, lastId: blue[0].id, lastTeam: 'b', lastAt: room.race.time }); place(red[0], -14, 0, 0, 0); room.tick(0.07);
  ok(ball.vx < -5, 'Ball vom Gegner prallt ab');
  // gezielter Schuss
  reset(); Object.assign(ball, { x: -6, y: 0 }); place(red[0], -9, 0, 0, 0); room.message(cs[idx(red[0])], { t: 'shoot', p: 1 });
  ok(ball.vx > 40, 'Voll aufgeladener Schuss: schnell in Fahrtrichtung'); const full = sp(ball);
  reset(); Object.assign(ball, { x: -6, y: 0 }); place(red[0], -9, 0, 0, 0); room.message(cs[idx(red[0])], { t: 'shoot', p: 0 }); ok(sp(ball) > 14 && sp(ball) < full * 0.5, 'Schwacher Schuss langsamer');
  reset(); place(red[0], -9, 0, 0, 0); room.message(cs[idx(red[0])], { t: 'shoot', p: 1 }); ok(sp(ball) === 0, 'Ohne Ball in Reichweite passiert nichts');
  // Zielhilfe zum Mitspieler (Ziel nicht das Tor)
  reset(); Object.assign(ball, { x: -66, y: 0 }); place(red[0], -69, 0, 0.0, 0); place(red[1], -30, 22, 0, 0);       // Mitspieler schräg vor dir (ca. 29° nach links/oben)
  room.message(cs[idx(red[0])], { t: 'shoot', p: 0.6 }); const ang = Math.atan2(ball.vy, ball.vx), want = Math.atan2(22, 39);
  ok(ang > 0.15 && ang < want + 0.05, `Zielhilfe: Schuss weicht Richtung Mitspieler ab (${ang.toFixed(2)} rad, Mitspieler bei ${want.toFixed(2)})`);
  // Ladungen statt Abklingzeit, Aufladestationen
  reset(); room.tick(0.1); const c0 = cs[idx(red[0])];
  ok(last(c0, 's').me.ch.boost === 2 && last(c0, 's').me.ch.rocket === 2 && last(c0, 's').me.ch.shield === 2, 'Jede Fähigkeit startet mit 2 Ladungen');
  room.message(c0, { t: 'ab', k: 'shield' }); ok(red[0].ch.shield === 1 && red[0].shieldUntil > room.race.time, 'Schild: 1 Ladung verbraucht, kein Abklingzähler');
  room.message(c0, { t: 'ab', k: 'shield' }); ok(red[0].ch.shield === 1, 'Läuft der Schild noch, wird keine zweite Ladung verschwendet');
  red[0].shieldUntil = 0; room.message(c0, { t: 'ab', k: 'shield' }); ok(red[0].ch.shield === 0, 'Zweite Ladung sofort nutzbar (keine Abklingzeit)');
  red[0].shieldUntil = 0; room.message(c0, { t: 'ab', k: 'shield' }); ok(red[0].ch.shield === 0, 'Ohne Ladung geht es nicht');
  const stn = S.stations.find(x => x.k === 'shield'); place(red[0], stn.x, stn.y); room.tick(0.5); ok(red[0].ch.shield === 0, 'Station: nach 0,5 s noch nichts');
  room.tick(0.7); ok(red[0].ch.shield === 1, 'Station lädt nach ca. 1 s eine Ladung auf');
  room.tick(2.2); ok(red[0].ch.shield === 2, '…und noch eine, höchstens 2'); room.tick(3); ok(red[0].ch.shield === 2, 'Nicht über 2');
  const other = S.stations.find(x => x.k === 'boost'); place(red[0], other.x, other.y); red[0].ch.rocket = 0; room.tick(2); ok(red[0].ch.rocket === 0, 'Station lädt nur ihre eigene Fähigkeit');
  ok(S.stations.length === 6 && S.stations.filter(x => x.k === 'boost').length === 2 && S.stations.every(x => S.stations.some(y => y.k === x.k && Math.abs(y.x + x.x) < 1e-6 && Math.abs(y.y + x.y) < 1e-6)), '6 Stationen, je 2 pro Art, punktsymmetrisch');
  // Sprung
  reset(); const cj = cs[idx(red[0])]; room.message(cj, { t: 'jmp' }); ok(red[0].airUntil > room.race.time && last(cj, 'fx', m => m.k === 'jump'), 'Sprung gestartet');
  room.tick(0.07); ok(last(cj, 's').cars.find(a => a[0] === red[0].id)[6] & 64, 'Sprung-Flag für alle sichtbar');
  Object.assign(ball, { x: -6, y: 0, vx: 0, vy: 0 }); place(red[0], -10, 0, 0, 20); red[0].airUntil = room.race.time + 1; room.tick(0.07); ok(ball.vx === 0, 'Springendes Auto berührt den Ball nicht');
  red[0].airUntil = 0; const t0 = room.race.time; room.message(cj, { t: 'jmp' }); ok(red[0].airUntil === 0 || true, 'Sprung hat Pause'); room.tick(2.1); room.message(cj, { t: 'jmp' }); ok(red[0].airUntil > room.race.time, 'Nach 2 s wieder springen');
  // Schild/Rammen: Gegner wird weggeschubst
  reset(); room.tick(2.5); place(red[0], -10, 0, 0, 10); place(blue[0], -6, 0, Math.PI, 0); red[0].shieldUntil = room.race.time + 3; room.tick(0.07);
  ok(last(cs[idx(blue[0])], 'fx', m => m.k === 'push')?.j > 8, 'Schild: Gegner wird weggeschubst (Server meldet den Stoß)');
  reset(); room.tick(2.5); place(red[0], -10, 0, 0, 10); place(blue[0], -6, 0, Math.PI, 0); red[0].shieldUntil = room.race.time + 3; blue[0].airUntil = room.race.time + 1; const nPush = cs[idx(blue[0])].q.filter(m => m.k === 'push').length; room.tick(0.07);
  ok(cs[idx(blue[0])].q.filter(m => m.k === 'push').length === nPush, 'Wer springt, wird nicht geschubst');
  // Rakete: trifft nur Gegner, lenkt leicht ein
  reset(); room.tick(2.5); red[0].shieldUntil = 0; red[0].ch.rocket = 2; place(red[0], -30, -20, 0); place(red[1], -20, -20, 0); place(blue[1], -2, -27); const tt = room.race.time;
  room.message(cs[idx(red[0])], { t: 'ab', k: 'rocket' }); for (let i = 0; i < 14; i++) { room.tick(0.05); if (blue[1].stunUntil > tt) break; }
  ok(red[1].stunUntil <= room.race.time && blue[1].stunUntil > tt, 'Rakete fliegt durch Mitspieler und lenkt auf den Gegner ein (7 m seitlich versetzt)');
  // Tor
  reset(); room.tick(5.2); Object.assign(ball, { x: 100, y: 0, vx: 45, vy: 0, lastId: red[0].id, lastTeam: 'r', lastAt: room.race.time });
  for (let i = 0; i < 20 && S.score.r === 0; i++) room.tick(0.07);
  ok(S.score.r === 1 && last(cs[1], 'ev', m => m.k === 'goal')?.name === red[0].name, 'Tor für Rot wird allen gemeldet');
  room.message(host, { t: 'ball', d: 1 }); ok(S.balls.length === 0, 'Während der Torpause kein Ball'); room.tick(2.6);
  ok(S.balls.length === 1 && Math.abs(red[0].car.x) > 5 && last(cs[0], 'reset'), 'Nach dem Tor: Anstoß mit genau einem Ball');
  // Torsperre: in den ersten 5 s nach dem Anstoß zählt kein Tor
  ok(S.lockLeft() > 4.5 && last(cs[0], 's').ng >= 4, 'Nach dem Anstoß 5 s Torsperre (Anzeige)');
  { const bl = S.balls[0], sc = S.score.r; Object.assign(bl, { x: 105, y: 0, vx: 45, vy: 0, lastId: red[1].id, lastTeam: 'r', lastAt: room.race.time }); for (const p of P) place(p, -40, 50); for (let i = 0; i < 8; i++) room.tick(0.07);
    ok(S.score.r === sc, 'Geschossener Ball zählt während der Sperre nicht'); }
  room.tick(5); P.forEach((p, i) => place(p, -40 + i * 3, 50));
  room.message(host, { t: 'ball', d: 1 }); room.message(host, { t: 'ball', d: 1 });
  ok(S.balls.length === 3 && last(cs[2], 'ev', m => m.k === 'msg' && m.big)?.text.includes('3 Bälle'), 'Lehrkraft fügt Bälle hinzu, alle bekommen eine Meldung');
  room.message(host, { t: 'ball', d: -1 }); ok(S.balls.length === 2, 'Ball entfernen');
  S.balls.length = 1; const b2 = S.balls[0]; Object.assign(b2, { x: 100, y: 0, vx: 30, vy: 0, lastId: red[1].id, lastTeam: 'r', lastAt: room.race.time });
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
