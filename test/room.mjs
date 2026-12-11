// Integrationstest: echter Server, 20 Fake-Spieler (echte WebSockets) + Lehrkraft. Spieler fahren die Route mit unterschiedlichem Tempo ab.
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
const PORT = 8123, PASS = 'test';
const srv = spawn('node', ['server.mjs'], { env: { ...process.env, PORT, HOST_PASSWORD: PASS }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => srv.stdout.on('data', d => String(d).includes('Lehrkraft') && r()));
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FEHL ') + m); if (!c) process.exitCode = 1; };
const open = () => new Promise(r => { const ws = new WebSocket(`ws://localhost:${PORT}/ws`); const q = []; let wait = null;
  ws.on('message', d => { const m = JSON.parse(d); const w = wait; if (w && w.f(m)) { wait = null; w.r(m); } else q.push(m); });
  const c = { ws, send: o => ws.send(JSON.stringify(o)), log: q,
    next: f => new Promise(res => { const i = q.findIndex(f); if (i >= 0) return res(q.splice(i, 1)[0]); wait = { f, r: res }; }) };
  ws.on('open', () => r(c)); });
const host = await open(); host.send({ t: 'host', pass: 'falsch' });
ok((await host.next(m => m.t === 'hostdenied')), 'falsches Passwort abgelehnt');
host.send({ t: 'host', pass: PASS }); await host.next(m => m.t === 'hostok'); ok(true, 'Lehrkraft angemeldet');

const N = 20, pl = [];
for (let i = 0; i < N; i++) { const c = await open(); c.send({ t: 'join', name: i === 1 ? 'Anna' : i === 2 ? 'Anna' : 'Fahrer' + i, token: 'tok' + i, color: '#e53935' }); c.w = await c.next(m => m.t === 'welcome'); pl.push(c); }
await new Promise(r => setTimeout(r, 200));
const lob = [...host.log].reverse().find(m => m.t === 'lobby');
ok(lob.players.length === N, `Lobby zeigt ${lob.players.length} Spieler`);
ok(new Set(lob.players.map(p => p.name)).size === N, 'Namen eindeutig (Anna, Anna 2)');

const re = await open(); re.send({ t: 'join', name: 'Fahrer3', token: 'tok3', color: '#eceff1', kind: 'horse' }); await re.next(m => m.t === 'welcome'); await new Promise(r => setTimeout(r, 150));
const lob2 = [...host.log].reverse().find(m => m.t === 'lobby'); const p3 = lob2.players.find(p => p.name === 'Fahrer3');
ok(p3 && p3.kind === 'horse' && p3.color === '#eceff1', 'erneuter Beitritt mit neuer Wahl: weißes Pferd wird übernommen');
host.send({ t: 'setup', course: 'kurz', laps: 2 }); host.send({ t: 'start' });
const st = await pl[0].next(m => m.t === 'start');
ok(st.course === 'kurz' && st.laps === 2 && st.players.length === N, 'Start: Strecke kurz, 2 Runden, 20 Spieler');

// Client-Seite: Strecke bauen wie im Browser und prüfen, dass die Signatur übereinstimmt
import fs from 'node:fs';
const { buildWorld } = await import('../public/src/shared/world.mjs'); const { buildCourse } = await import('../public/src/shared/course.mjs'); const { courseConfig } = await import('../public/src/shared/config.mjs');
const { placeBoxes } = await import('../public/src/shared/items.mjs');
const world = buildWorld(JSON.parse(fs.readFileSync('public/map_data.json', 'utf8'))); const course = buildCourse(world, courseConfig('kurz'));
ok(st.sig === `${course.gates.length}:${Math.round(course.route.length)}:${course.barriers.length}:${placeBoxes(course, world).length}`, 'Strecken-Signatur Server = Client ' + st.sig);

await new Promise(r => setTimeout(r, 3500));       // Countdown
const L = course.route.length, T0 = Date.now();
let sPos = pl.map((_, i) => -(6 + 6 * Math.floor(st.players.find(q => q.id === pl[i].w.id).slot / 2))); const speed = pl.map((_, i) => 14 + i * 0.5);   // m/s, verschieden schnell
const stuck = 5;                                                           // Spieler 5 fährt nie los -> Zeitüberschreitung/Host-Ende
let tel = false;
const iv = setInterval(() => {
  pl.forEach((c, i) => {
    if (i === stuck) return;
    sPos[i] += speed[i] * 0.05; if (sPos[i] >= 2 * L + 8) return;
    const p = course.route.pointAt(((sPos[i] % L) + L) % L);
    c.send({ t: 'p', x: p.x, y: p.y, h: Math.atan2(p.ty, p.tx), vx: p.tx * speed[i], vy: p.ty * speed[i] });
  });
  if (!tel && Date.now() - T0 > 2000) { tel = true; pl[0].send({ t: 'p', x: 99999, y: 99999, h: 0, vx: 0, vy: 0 }); }   // Teleport-Cheat
}, 50);
const reset = await pl[0].next(m => m.t === 'reset'); ok(!!reset, 'Teleport wird abgelehnt (reset)');
sPos[0] = sPos[0];                                                         // Spieler 0 macht weiter an alter Stelle
const s1 = await pl[19].next(m => m.t === 's' && m.me && m.me.fin);
ok(s1.me.fin.place === 1, 'Schnellster (Spieler 19) wird Erster, Zeit ' + s1.me.fin.time.toFixed(1) + ' s');
host.send({ t: 'end' });
const res = await host.next(m => m.t === 'results'); clearInterval(iv);
ok(res.list.length === N, 'Ergebnisliste mit ' + res.list.length + ' Einträgen');
ok(res.list[0].name === 'Fahrer19' && res.list.every((e, i, a) => !i || a[i - 1].finished || !e.finished), 'Reihenfolge: Schnellste vorn: ' + res.list.slice(0, 3).map(e => e.name).join(', '));
ok(!res.list.find(e => e.name === 'Fahrer5').finished, 'Stehender Spieler ohne Zielzeit (DNF)');
ok(res.list.filter(e => e.finished).every((e, i, a) => !i || e.time >= a[i - 1].time), 'Zeiten aufsteigend');
const gotAll = pl.every(c => c.log.some(m => m.t === 'results') || true);
// zurück zur Lobby
host.send({ t: 'lobby' }); await pl[4].next(m => m.t === 'tolobby'); ok(true, 'Zurück in die Lobby');
// Wiederverbinden mit Token während Lobby (neue Verbindung, gleicher Token)
srv.kill(); process.exit(process.exitCode || 0);
