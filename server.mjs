// Spiel-Server: liefert die Webseiten aus (public/) UND betreibt den Mehrspieler-Raum per WebSocket (/ws).
//   Start:  npm start         -> http://localhost:8080  (Spieler)   http://localhost:8080/host.html  (Lehrkraft)
//   Passwort der Lehrkraft:  Umgebungsvariable HOST_PASSWORD (sonst wird beim Start ein zufälliges ausgegeben)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { buildWorld } from './public/src/shared/world.mjs';
import { Room } from './server/room.mjs';
import QRCode from 'qrcode';
import { COURSES } from './public/src/shared/config.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const PORT = parseInt(process.env.PORT, 10) || 8080;
const MIME = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const hostPassword = process.env.HOST_PASSWORD || Math.random().toString(36).slice(2, 8);

const map = JSON.parse(fs.readFileSync(path.join(ROOT, 'map_data.json'), 'utf8'));
try { map.places = JSON.parse(fs.readFileSync(path.join(ROOT, 'places.json'), 'utf8')); } catch { map.places = []; }
const room = new Room(() => buildWorld(map), { hostPassword, log: m => console.log(new Date().toISOString().slice(11, 19), m) });
// Strecken beim Start bauen: Fehler sofort sehen, erster Spielstart ohne Verzögerung
for (const { id } of COURSES) { try { room.courseFor(id); } catch (e) { console.error('Strecke', id, 'nicht baubar:', e.message); } }

const server = http.createServer((req, res) => {
  let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
  if (p === '/healthz') { res.writeHead(200); return res.end('ok'); }
  if (p === '/qr.svg') {                     // QR-Code zur Spieleradresse (für Tafel und Lobby)
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').replace(/[^\w.:-]/g, '');
    const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0] === 'https' ? 'https' : 'http';
    QRCode.toString(`${proto}://${host}/`, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' })
      .then(svg => { res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-cache' }); res.end(svg); })
      .catch(() => { res.writeHead(500); res.end(); });
    return;
  }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Nicht gefunden'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2048 });
wss.on('connection', ws => {
  const conn = { send: o => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); }, sendRaw: s => { if (ws.readyState === 1 && ws.bufferedAmount < 256e3) ws.send(s); }, close: () => ws.close(), player: null };
  ws.isAlive = true; ws.on('pong', () => (ws.isAlive = true));
  room.connect(conn);
  let win = Date.now(), cnt = 0;           // höchstens 60 Nachrichten pro Sekunde je Verbindung (normal: ~20)
  ws.on('message', d => { const n = Date.now(); if (n - win > 1000) { win = n; cnt = 0; } if (++cnt > 60) return; let m; try { m = JSON.parse(d); } catch { return; } try { room.message(conn, m); } catch (e) { console.error('Fehler bei Nachricht', e); } });
  ws.on('close', () => room.disconnect(conn));
  ws.on('error', () => {});
});
// tote Verbindungen erkennen (Gerät aus, WLAN weg) und den Raum im Takt weiterlaufen lassen
setInterval(() => { for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; ws.ping(); } }, 10000);
let last = Date.now();
setInterval(() => { const n = Date.now(), dt = Math.min((n - last) / 1000, 0.5); last = n; try { room.tick(dt); } catch (e) { console.error('Tick-Fehler', e); } }, 66);

server.listen(PORT, () => {
  console.log(`Spiel läuft:   http://localhost:${PORT}`);
  console.log(`Lehrkraft:     http://localhost:${PORT}/host.html   Passwort: ${process.env.HOST_PASSWORD ? '(aus HOST_PASSWORD, wird nicht angezeigt)' : hostPassword + ' (zufällig – für Dauerbetrieb HOST_PASSWORD setzen)'}`);
});
