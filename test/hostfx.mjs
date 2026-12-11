// Test der Lehrer-Effekte: Doppeltes Tempo, Halbes Tempo, Raketen für alle (+ Host bekommt Positionen).
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
const PORT = 8125, PASS = 't';
const srv = spawn('node', ['server.mjs'], { env: { ...process.env, PORT, HOST_PASSWORD: PASS }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => srv.stdout.on('data', d => String(d).includes('Lehrkraft') && r()));
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FEHL ') + m); if (!c) process.exitCode = 1; };
const open = () => new Promise(r => { const ws = new WebSocket(`ws://localhost:${PORT}/ws`), q = []; let w = null;
  ws.on('message', d => { const m = JSON.parse(d); if (w && w.f(m)) { const x = w; w = null; x.r(m); } else q.push(m); });
  const c = { send: o => ws.send(JSON.stringify(o)), q, close: () => ws.close(), next: (f, ms = 6000) => new Promise((res, rej) => { const i = q.findIndex(f); if (i >= 0) return res(q.splice(i, 1)[0]); const t = setTimeout(() => rej(new Error('Zeit abgelaufen')), ms); w = { f, r: m => { clearTimeout(t); res(m); } }; }) };
  ws.on('open', () => r(c)); });
try {
  const host = await open(); host.send({ t: 'host', pass: PASS }); await host.next(m => m.t === 'hostok');
  const cl = []; for (let i = 0; i < 3; i++) { const c = await open(); c.send({ t: 'join', name: 'P' + i, token: 'h' + i }); await c.next(m => m.t === 'welcome'); cl.push(c); }
  host.send({ t: 'fx', k: 'fast' });
  await new Promise(r => setTimeout(r, 300)); ok(!cl[0].q.some(m => m.t === 'fx' && m.k === 'mass'), 'Effekt in der Lobby wird ignoriert');
  host.send({ t: 'setup', course: 'kurz', laps: 2 }); host.send({ t: 'start' });
  await cl[0].next(m => m.t === 'start'); await cl[0].next(m => m.t === 's' && m.ph === 'running', 8000);
  const s = await host.next(m => m.t === 's' && m.ph === 'running');
  ok(s.cars.length === 3 && s.cars[0].length === 7, 'Host bekommt Positionen aller Fahrzeuge');
  ok(s.board.length === 3 && s.board[0].name, 'Host bekommt Namen/Farben');
  host.send({ t: 'fx', k: 'fast' });
  const f = await cl[1].next(m => m.t === 'fx' && m.k === 'mass'); ok(f.mul === 2 && f.d === 5, 'Doppeltes Tempo: ×2 für 5 s bei allen');
  await cl[2].next(m => m.t === 'fx' && m.k === 'mass'); ok(true, '… auch beim dritten Fahrer');
  host.send({ t: 'fx', k: 'slow' });
  const g = await cl[1].next(m => m.t === 'fx' && m.k === 'mass'); ok(g.mul === 0.5 && g.d === 3, 'Halbes Tempo: ×0,5 für 3 s');
  host.send({ t: 'fx', k: 'rockets' });
  for (const c of cl) { const e = await c.next(m => m.t === 'ev' && m.k === 'pick'); ok(e.item === 'rocket', 'Rakete für jeden Fahrer'); }
  const st = await cl[0].next(m => m.t === 's' && m.me?.item === 'rocket'); ok(!!st, 'Server führt die Rakete als Item');
  cl[0].send({ t: 'fx', k: 'fast' }); await new Promise(r => setTimeout(r, 300)); ok(!cl[1].q.some(m => m.t === 'fx' && m.k === 'mass' && m.mul === 2), 'Spieler können keine Lehrer-Effekte auslösen');
  const bad = await open(); for (let i = 0; i < 10; i++) { bad.send({ t: 'host', pass: 'falsch' + i }); await bad.next(m => m.t === 'hostdenied'); }
  bad.send({ t: 'host', pass: PASS }); const lk = await bad.next(m => m.t === 'hostdenied' || m.t === 'hostok');
  ok(lk.t === 'hostdenied' && lk.locked > 0, 'Nach 10 Fehlversuchen ist die Anmeldung 30 s gesperrt (auch mit richtigem Passwort)');
} catch (e) { ok(false, 'Test-Fehler: ' + e.message); }
srv.kill(); process.exit();
