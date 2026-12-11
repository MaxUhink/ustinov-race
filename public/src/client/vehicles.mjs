// Fahrzeuge von oben gezeichnet (Fahrtrichtung = +x, Länge ca. 4,2 m, Breite ca. 1,9 m). Hitbox ist für alle gleich (faire Regeln).
// Alle Fahrzeuge sind nur Aussehen – gleiche Hitbox und gleiche Fahrwerte für alle (faire Regeln).
export const KINDS = {
  auto: { icon: '🚗', name: 'Auto' }, sport: { icon: '🏎️', name: 'Sportwagen' }, moto: { icon: '🏍️', name: 'Motorrad' }, scooter: { icon: '🛴', name: 'E-Scooter' },
  bike: { icon: '🚲', name: 'Fahrrad' }, horse: { icon: '🐎', name: 'Pferd' }, squirrel: { icon: '🐿️', name: 'Eichhörnchen' }, snail: { icon: '🐌', name: 'Schnecke' }
};

function shade(hex, f) {   // f<0 dunkler, f>0 heller
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
function phase(c) { const now = performance.now() / 1000, dt = Math.min(now - (c._pt || now), 0.1); c._pt = now; c._ph = (c._ph || 0) + Math.abs(c.speed || 0) * dt * 1.6; return c._ph; }
const ell = (ctx, x, y, rx, ry, rot = 0) => { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); };

export function drawVehicle(ctx, kind, color, c) {
  const ph = phase(c), dark = shade(color, -0.45), light = shade(color, 0.45), skin = '#f1c9a0';
  ctx.lineWidth = 0.12; ctx.strokeStyle = 'rgba(0,0,0,.6)';
  if (kind === 'moto') {
    ctx.fillStyle = 'rgba(0,0,0,.28)'; ell(ctx, 0.2, 0.3, 2.0, 0.55); ctx.fill();
    ctx.fillStyle = '#151515'; ctx.beginPath(); ctx.roundRect(-2.1, -0.2, 1.1, 0.4, 0.2); ctx.fill(); ctx.beginPath(); ctx.roundRect(1.1, -0.2, 1.1, 0.4, 0.2); ctx.fill();   // Reifen
    ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(-1.0, -0.38, 2.2, 0.76, 0.35); ctx.fill(); ctx.stroke();                          // Tank/Rahmen
    ctx.strokeStyle = '#222'; ctx.lineWidth = 0.18; ctx.beginPath(); ctx.moveTo(1.2, -0.85); ctx.lineTo(1.2, 0.85); ctx.stroke();            // Lenker
    ctx.lineWidth = 0.12; ctx.strokeStyle = 'rgba(0,0,0,.6)';
    ctx.fillStyle = dark; ell(ctx, -0.25, 0, 0.55, 0.62); ctx.fill(); ctx.stroke();                                                         // Fahrer
    ctx.fillStyle = skin; ctx.strokeStyle = '#222'; ctx.lineWidth = 0.1; ctx.beginPath(); ctx.moveTo(0.1, -0.45); ctx.lineTo(1.15, -0.8); ctx.moveTo(0.1, 0.45); ctx.lineTo(1.15, 0.8); ctx.stroke();
    ctx.fillStyle = light; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ell(ctx, 0.15, 0, 0.36, 0.34); ctx.fill(); ctx.stroke();                     // Helm
    ctx.fillStyle = '#fff3a0'; ctx.fillRect(2.0, -0.15, 0.18, 0.3);
  } else if (kind === 'bike') {
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ell(ctx, 0.15, 0.25, 1.9, 0.4); ctx.fill();
    ctx.fillStyle = '#111'; ell(ctx, -1.3, 0, 0.75, 0.13); ctx.fill(); ell(ctx, 1.3, 0, 0.75, 0.13); ctx.fill();                              // Reifen
    ctx.strokeStyle = shade(color, -0.2); ctx.lineWidth = 0.16; ctx.beginPath(); ctx.moveTo(-1.3, 0); ctx.lineTo(0.2, 0); ctx.lineTo(1.3, 0); ctx.stroke();   // Rahmen
    ctx.strokeStyle = '#222'; ctx.lineWidth = 0.14; ctx.beginPath(); ctx.moveTo(1.0, -0.65); ctx.lineTo(1.0, 0.65); ctx.stroke();            // Lenker
    const l = Math.sin(ph) * 0.38;                                                                                                          // Beine treten
    ctx.fillStyle = dark; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 0.1;
    ell(ctx, 0.15 + l, -0.28, 0.4, 0.17); ctx.fill(); ell(ctx, 0.15 - l, 0.28, 0.4, 0.17); ctx.fill();
    ctx.fillStyle = color; ell(ctx, -0.05, 0, 0.55, 0.55); ctx.fill(); ctx.stroke();                                                        // Oberkörper
    ctx.strokeStyle = '#222'; ctx.lineWidth = 0.12; ctx.beginPath(); ctx.moveTo(0.3, -0.4); ctx.lineTo(1.0, -0.62); ctx.moveTo(0.3, 0.4); ctx.lineTo(1.0, 0.62); ctx.stroke();
    ctx.fillStyle = light; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 0.1; ell(ctx, 0.3, 0, 0.34, 0.32); ctx.fill(); ctx.stroke();       // Helm
  } else if (kind === 'horse') {
    const g = Math.sin(ph * 1.2) * 0.35;                                                                                                    // Galopp: Beine schwingen
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ell(ctx, 0.1, 0.3, 2.0, 0.8); ctx.fill();
    ctx.fillStyle = shade(color, -0.35); ctx.lineWidth = 0.1;
    for (const [x, y, s] of [[1.0, -0.55, 1], [1.0, 0.55, -1], [-1.0, -0.55, -1], [-1.0, 0.55, 1]]) { ctx.beginPath(); ctx.roundRect(x + g * s - 0.45, y - 0.12, 0.9, 0.24, 0.12); ctx.fill(); }
    ctx.strokeStyle = shade(color, -0.4); ctx.lineWidth = 0.22; ctx.beginPath(); ctx.moveTo(-1.5, 0); ctx.quadraticCurveTo(-2.0, 0.4 * Math.sin(ph * 1.2), -2.3, 0.2 * Math.sin(ph * 1.2 + 1)); ctx.stroke();   // Schwanz
    ctx.fillStyle = color; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 0.12;
    ell(ctx, -0.35, 0, 1.45, 0.72); ctx.fill(); ctx.stroke();                                                                               // Rumpf
    ell(ctx, 1.1, 0, 0.8, 0.33, 0); ctx.fill(); ctx.stroke();                                                                               // Hals
    ell(ctx, 1.95, 0, 0.5, 0.27); ctx.fill(); ctx.stroke();                                                                                 // Kopf
    ctx.fillStyle = shade(color, -0.5); ell(ctx, 1.55, -0.22, 0.14, 0.09, 0.6); ctx.fill(); ell(ctx, 1.55, 0.22, 0.14, 0.09, -0.6); ctx.fill();   // Ohren
    ctx.strokeStyle = shade(color, -0.5); ctx.lineWidth = 0.2; ctx.beginPath(); ctx.moveTo(1.7, 0); ctx.lineTo(0.5, 0); ctx.stroke();       // Mähne
    ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.roundRect(-0.65, -0.5, 0.7, 1.0, 0.2); ctx.fill();                                      // Sattel
    ctx.fillStyle = '#2c3e50'; ell(ctx, -0.3, 0, 0.45, 0.55); ctx.fill(); ctx.stroke();                                                     // Reiter
    ctx.fillStyle = '#ffd54f'; ell(ctx, 0.0, 0, 0.3, 0.3); ctx.fill(); ctx.stroke();                                                        // Helm
  } else if (kind === 'sport') {                                                                                                         // flacher Sportwagen mit Spoiler und Rennstreifen
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ell(ctx, 0.15, 0.3, 2.35, 1.05); ctx.fill();
    ctx.fillStyle = '#111'; for (const [x, y] of [[1.25, -0.98], [1.25, 0.98], [-1.3, -1.0], [-1.3, 1.0]]) { ctx.beginPath(); ctx.roundRect(x - 0.42, y - 0.17, 0.84, 0.34, 0.1); ctx.fill(); }
    ctx.fillStyle = color; ctx.beginPath();
    ctx.moveTo(2.25, -0.45); ctx.quadraticCurveTo(2.35, 0, 2.25, 0.45); ctx.lineTo(1.2, 0.95); ctx.lineTo(-1.6, 0.98); ctx.quadraticCurveTo(-2.15, 0.9, -2.15, 0); ctx.quadraticCurveTo(-2.15, -0.9, -1.6, -0.98); ctx.lineTo(1.2, -0.95); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(-2.1, -0.32, 4.3, 0.18); ctx.fillRect(-2.1, 0.14, 4.3, 0.18);                    // Rennstreifen
    ctx.fillStyle = 'rgba(20,30,45,.85)'; ctx.beginPath(); ctx.moveTo(0.85, -0.62); ctx.quadraticCurveTo(1.2, 0, 0.85, 0.62); ctx.lineTo(-0.5, 0.6); ctx.lineTo(-0.5, -0.6); ctx.closePath(); ctx.fill();   // Kanzel
    ctx.fillStyle = dark; ctx.fillRect(-2.35, -1.0, 0.35, 2.0);                                                                            // Heckspoiler
    ctx.fillStyle = '#fff3a0'; ctx.fillRect(2.05, -0.6, 0.2, 0.3); ctx.fillRect(2.05, 0.3, 0.2, 0.3);
  } else if (kind === 'scooter') {                                                                                                       // E-Scooter mit stehender Fahrerin
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ell(ctx, 0.1, 0.25, 1.4, 0.35); ctx.fill();
    ctx.fillStyle = '#111'; ell(ctx, -0.95, 0, 0.3, 0.1); ctx.fill(); ell(ctx, 1.05, 0, 0.3, 0.1); ctx.fill();
    ctx.fillStyle = '#333'; ctx.beginPath(); ctx.roundRect(-1.0, -0.17, 1.8, 0.34, 0.12); ctx.fill();                                       // Trittbrett
    ctx.strokeStyle = '#222'; ctx.lineWidth = 0.13; ctx.beginPath(); ctx.moveTo(1.0, 0); ctx.lineTo(0.9, 0); ctx.moveTo(0.95, -0.55); ctx.lineTo(0.95, 0.55); ctx.stroke();   // Lenker
    ctx.fillStyle = color; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 0.1; ell(ctx, 0.05, 0, 0.42, 0.5); ctx.fill(); ctx.stroke(); // Oberkörper
    ctx.strokeStyle = '#222'; ctx.lineWidth = 0.11; ctx.beginPath(); ctx.moveTo(0.3, -0.35); ctx.lineTo(0.95, -0.5); ctx.moveTo(0.3, 0.35); ctx.lineTo(0.95, 0.5); ctx.stroke();
    ctx.fillStyle = light; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 0.1; ell(ctx, 0.1, 0, 0.3, 0.29); ctx.fill(); ctx.stroke();   // Helm
    ctx.fillStyle = '#7dff9c'; ctx.fillRect(-0.9, -0.05, 0.25, 0.1);                                                                       // Akku-Anzeige
  } else if (kind === 'squirrel') {                                                                                                      // Eichhörnchen mit buschigem Schwanz
    const w = Math.sin(ph * 1.4) * 0.25;
    ctx.fillStyle = 'rgba(0,0,0,.22)'; ell(ctx, -0.3, 0.3, 1.9, 0.7); ctx.fill();
    ctx.fillStyle = shade(color, -0.2); ctx.beginPath(); ctx.moveTo(-0.7, 0); ctx.bezierCurveTo(-1.5, -0.9 + w, -2.5, -0.6 + w, -2.3, 0.1 + w); ctx.bezierCurveTo(-2.1, 0.8 + w, -1.3, 0.7, -0.7, 0.15); ctx.closePath(); ctx.fill(); ctx.stroke();   // Schwanz
    ctx.fillStyle = shade(color, -0.35); for (const [x, y, s] of [[0.6, -0.42, 1], [0.6, 0.42, -1], [-0.45, -0.48, -1], [-0.45, 0.48, 1]]) { ell(ctx, x + w * s, y, 0.22, 0.12); ctx.fill(); }
    ctx.fillStyle = color; ell(ctx, -0.05, 0, 0.8, 0.45); ctx.fill(); ctx.stroke();                                                       // Körper
    ell(ctx, 0.95, 0, 0.38, 0.33); ctx.fill(); ctx.stroke();                                                                              // Kopf
    ctx.fillStyle = shade(color, -0.45); ell(ctx, 0.85, -0.3, 0.12, 0.08, 0.5); ctx.fill(); ell(ctx, 0.85, 0.3, 0.12, 0.08, -0.5); ctx.fill();   // Ohren
    ctx.fillStyle = '#111'; ell(ctx, 1.12, -0.14, 0.05, 0.05); ctx.fill(); ell(ctx, 1.12, 0.14, 0.05, 0.05); ctx.fill();
    ctx.fillStyle = '#8d6e63'; ell(ctx, 1.4, 0, 0.12, 0.09); ctx.fill();                                                                   // Nuss
  } else if (kind === 'snail') {                                                                                                         // Schnecke mit Spiralhaus
    const st = 1 + Math.sin(ph * 0.8) * 0.06;
    ctx.fillStyle = 'rgba(0,0,0,.2)'; ell(ctx, 0, 0.3, 2.1, 0.6); ctx.fill();
    ctx.fillStyle = 'rgba(200,230,255,.35)'; ell(ctx, -1.4, 0, 0.9, 0.3); ctx.fill();                                                     // Schleimspur
    ctx.fillStyle = '#c8b28a'; ctx.beginPath(); ctx.roundRect(-1.7 * st, -0.38, 3.6 * st, 0.76, 0.38); ctx.fill(); ctx.stroke();           // Fuß/Körper
    ctx.strokeStyle = '#6d5a3a'; ctx.lineWidth = 0.08; ctx.beginPath(); ctx.moveTo(1.6, -0.2); ctx.lineTo(2.2, -0.5); ctx.moveTo(1.6, 0.2); ctx.lineTo(2.2, 0.5); ctx.stroke();   // Fühler
    ctx.fillStyle = '#111'; ell(ctx, 2.2, -0.5, 0.08, 0.08); ctx.fill(); ell(ctx, 2.2, 0.5, 0.08, 0.08); ctx.fill();
    ctx.fillStyle = color; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 0.12; ell(ctx, -0.2, 0, 1.05, 0.9); ctx.fill(); ctx.stroke();  // Haus
    ctx.strokeStyle = dark; ctx.lineWidth = 0.14; ctx.beginPath();
    for (let a = 0; a < Math.PI * 5; a += 0.2) { const r = 0.85 * (1 - a / (Math.PI * 5.4)); const x = -0.2 + Math.cos(a) * r, y = Math.sin(a) * r * 0.85; a ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
  }
}
