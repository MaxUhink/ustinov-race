// Test der Items über echte WebSockets: Boxen einsammeln, Boost, Sonnenfinsternis, Banane, Rakete.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import WebSocket from 'ws';
import { buildWorld } from '../public/src/shared/world.mjs';
import { buildCourse } from '../public/src/shared/course.mjs';
import { courseConfig } from '../public/src/shared/config.mjs';
import { placeBoxes } from '../public/src/shared/items.mjs';
const PORT = 8124, PASS = 't';
const srv = spawn('node', ['server.mjs'], { env: { ...process.env, PORT, HOST_PASSWORD: PASS }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => srv.stdout.on('data', d => String(d).includes('Lehrkraft') && r()));
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FEHL ') + m); if (!c) process.exitCode = 1; };
const world = buildWorld(JSON.parse(fs.readFileSync('public/map_data.json', 'utf8'))), course = buildCourse(world, courseConfig('kurz')), boxes = placeBoxes(course, world), L = course.route.length;
ok(boxes.length >= 10, `${boxes.length} Boxen auf der Strecke`);
const kinds = new Set(boxes.map(b => b.type)); ok(kinds.size === 4, 'alle 4 Item-Arten kommen vor');

// Position jeder Box relativ zur Route (s, seitlicher Abstand)
const rel = b => { let best = null; for (let s = 0; s < L; s += 0.5) { const p = course.route.pointAt(s), d = Math.hypot(b.x - p.x, b.y - p.y); if (!best || d < best.d) best = { s, d, lat: (b.x - p.x) * -p.ty + (b.y - p.y) * p.tx }; } return best; };
const open = () => new Promise(r => { const ws = new WebSocket(`ws://localhost:${PORT}/ws`), q = []; let w = null;
  ws.on('message', d => { const m = JSON.parse(d); if (w && w.f(m)) { const x = w; w = null; x.r(m); } else q.push(m); });
  const c = { send: o => ws.send(JSON.stringify(o)), q, next: (f, ms = 8000) => new Promise((res, rej) => { const i = q.findIndex(f); if (i >= 0) return res(q.splice(i, 1)[0]); const t = setTimeout(() => rej(new Error('Zeit abgelaufen')), ms); w = { f, r: m => { clearTimeout(t); res(m); } }; }) };
  ws.on('open', () => r(c)); });
const host = await open(); host.send({ t: 'host', pass: PASS }); await host.next(m => m.t === 'hostok');

// Bots: fahren die Route mit Tempo v ab, weichen zur Box seitlich aus (Box nur, wenn box angegeben)
const names = ['Boost', 'Dunkel', 'Banane', 'Rakete', 'Leader', 'Replay'];
const cl = []; for (let i = 0; i < names.length; i++) { const c = await open(); c.send({ t: 'join', name: names[i], token: 'k' + i }); c.id = (await c.next(m => m.t === 'welcome')).id; cl.push(c); }
const pick = type => boxes.filter(b => b.type === type).map(b => ({ b, r: rel(b) })).sort((a, b) => a.r.s - b.r.s)[0];
const want = { Boost: pick('boost'), Dunkel: pick('eclipse'), Banane: pick('banana'), Rakete: pick('rocket') };
host.send({ t: 'setup', course: 'kurz', laps: 3 }); host.send({ t: 'start' });
const st = await cl[0].next(m => m.t === 'start'); const slot = Object.fromEntries(st.players.map(p => [p.name, p.slot]));
ok(st.sig.endsWith(':' + boxes.length), 'Signatur enthält Boxenzahl ' + st.sig);
const bots = cl.map((c, i) => { const n = names[i], sl = slot[n]; const hw = course.route.pointAt(-6).hw; return { c, n, s: -(6 + 6 * Math.floor(sl / 3)), lat: ((sl % 3) - 1) * Math.min(3.4, hw * 0.5), v: n === 'Leader' ? 21 : n === 'Replay' ? 17 : n === 'Rakete' ? 17 : 17, want: want[n], hist: [], pos: null }; });
await new Promise(r => setTimeout(r, 3300));
const T0 = Date.now(); let lastFx = {};
const iv = setInterval(() => {
  const t = (Date.now() - T0) / 1000;
  for (const b of bots) {
    if (b.n === 'Leader' && b.s > 0) b.s += 0; 
    b.s += (b.n === 'Replay' ? 0 : b.v * 0.05);
    let target = 0; if (b.want) { const dS = b.want.r.s - b.s; if (dS < 14 && dS > -4) target = b.want.r.lat; }
    if (b.n === 'Replay') { const src = bots[2].hist; const k = src.length - 1 - 70; if (k >= 0) b.pos = src[k]; }   // spielt Banane-Weg 3,5 s verzögert nach
    else { b.lat += Math.max(-0.25, Math.min(0.25, target - b.lat)); const p = course.route.pointAt(((b.s % L) + L) % L); b.pos = { x: p.x - p.ty * b.lat, y: p.y + p.tx * b.lat, h: Math.atan2(p.ty, p.tx), vx: p.tx * b.v, vy: p.ty * b.v }; b.hist.push(b.pos); }
    if (b.pos) b.c.send({ t: 'p', ...b.pos });
  }
}, 50);
const log = n => cl[names.indexOf(n)];
try {
  // Einsammeln
  for (const n of ['Boost', 'Dunkel', 'Banane', 'Rakete']) { const e = await log(n).next(m => m.t === 'ev' && m.k === 'pick', 40000); ok(e.item === want[n].b.type, `${n} sammelt ${e.item} ein`); }
  const s1 = await log('Boost').next(m => m.t === 's' && m.me && m.me.item === 'boost'); ok(true, 'Item steht im Spielstand (me.item)');
  const seenBox = await cl[4].next(m => m.t === 's' && m.bx && m.bx.length > 0); ok(seenBox.bx.length > 0, 'eingesammelte Box ist für alle ausgeblendet');
  // Boost
  log('Boost').send({ t: 'use' }); const fb = await log('Boost').next(m => m.t === 'fx' && m.k === 'boost'); ok(fb.d === 3, 'Boost: 3 s');
  const sf = await log('Boost').next(m => m.t === 's' && m.cars.find(a => a[0] === log('Boost').id)[6] & 2); ok(true, 'Boost-Flagge sichtbar für alle');
  // Sonnenfinsternis
  log('Dunkel').send({ t: 'use' }); const fe = await cl[4].next(m => m.t === 'fx' && m.k === 'eclipse'); ok(fe.d === 0.5, 'Sonnenfinsternis bei anderen: 0,5 s');
  ok(!log('Dunkel').q.some(m => m.t === 'fx' && m.k === 'eclipse'), 'nicht beim Auslöser');
  // Banane + Nachfahrer
  log('Banane').send({ t: 'use' }); const sb = await cl[4].next(m => m.t === 's' && m.bn && m.bn.length); ok(sb.bn.length === 1, 'Banane liegt auf der Strecke');
  const fd = await log('Replay').next(m => m.t === 'fx' && m.k === 'deflect', 15000); ok(Math.abs(Math.abs(fd.a) - Math.PI / 4) < 1e-6, 'Banane lenkt um 45° ab');
  const gone = await cl[4].next(m => m.t === 's' && m.bn && m.bn.length === 0); ok(true, 'Banane nach Treffer entfernt');
  // Rakete auf den Vordermann (Leader fährt schneller und liegt vorn)
  log('Rakete').send({ t: 'use' }); const rk = await cl[4].next(m => m.t === 's' && m.rk && m.rk.length, 5000); ok(rk.rk.length === 1, 'Rakete fliegt');
  const t1 = Date.now(); let hit = null; while (!hit && Date.now() - t1 < 12000) { for (const c of cl) { const i = c.q.findIndex(m => m.t === 'fx' && m.k === 'stun'); if (i >= 0) hit = c.q[i]; } await new Promise(r => setTimeout(r, 50)); }
  ok(hit && hit.d === 1 && hit.by === 'Rakete', 'Rakete trifft Vordermann: 1 s betäubt');
} catch (e) { ok(false, 'Abbruch: ' + e.message); }
clearInterval(iv); srv.kill(); process.exit(process.exitCode || 0);
