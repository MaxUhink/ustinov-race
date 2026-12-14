// Fahrzeuge von oben gezeichnet (Fahrtrichtung = +x, Länge ca. 4,2 m, Breite ca. 1,9 m).
// Alle Fahrzeuge sind nur Aussehen – gleiche Hitbox und gleiche Fahrwerte für alle (faire Regeln).
export const KINDS = {
  auto: { icon: '🚗', name: 'Auto' }, sport: { icon: '🏎️', name: 'Sportwagen' }, moto: { icon: '🏍️', name: 'Motorrad' }, scooter: { icon: '🛴', name: 'E-Scooter' },
  bike: { icon: '🚲', name: 'Fahrrad' }, horse: { icon: '🐎', name: 'Pferd' }, squirrel: { icon: '🐿️', name: 'Eichhörnchen' }, snail: { icon: '🐌', name: 'Schnecke' }
};

export function shade(hex, f) {   // f<0 dunkler, f>0 heller
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
function phase(c) { const now = performance.now() / 1000, dt = Math.min(now - (c._pt || now), 0.1); c._pt = now; c._ph = (c._ph || 0) + Math.abs(c.speed || 0) * dt * 1.6; return c._ph; }
const ell = (ctx, x, y, rx, ry, rot = 0) => { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); };
const OUT = 'rgba(0,0,0,.55)', GLASS = '#1d2b3e', TIRE = '#141414';

// Lack mit Glanz: quer zur Fahrtrichtung dunkel – hell – dunkel (wirkt gewölbt)
function paint(ctx, color, w) {
  const g = ctx.createLinearGradient(0, -w, 0, w);
  g.addColorStop(0, shade(color, -0.42)); g.addColorStop(0.28, color); g.addColorStop(0.47, shade(color, 0.38));
  g.addColorStop(0.62, color); g.addColorStop(1, shade(color, -0.5));
  return g;
}
// Geschlossene, weiche Kontur aus der oberen Hälfte (x, y>=0), gespiegelt
function hull(ctx, half) {
  const pts = [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [x, -y])];
  const n = pts.length, mid = i => [(pts[i][0] + pts[(i + 1) % n][0]) / 2, (pts[i][1] + pts[(i + 1) % n][1]) / 2];
  ctx.beginPath(); const m0 = mid(n - 1); ctx.moveTo(m0[0], m0[1]);
  for (let i = 0; i < n; i++) { const m = mid(i); ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]); }
  ctx.closePath();
}
function tire(ctx, x, y, l, w) {
  ctx.fillStyle = TIRE; ctx.beginPath(); ctx.roundRect(x - l / 2, y - w / 2, l, w, w * 0.35); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 0.05; ctx.beginPath(); ctx.moveTo(x - l * 0.35, y); ctx.lineTo(x + l * 0.35, y); ctx.stroke();
}
function glass(ctx) { ctx.fillStyle = GLASS; ctx.fill(); ctx.strokeStyle = 'rgba(160,200,255,.35)'; ctx.lineWidth = 0.06; ctx.stroke(); }
function shadow(ctx, rx, ry, dx = 0.25, dy = 0.35) { ctx.fillStyle = 'rgba(0,0,0,.28)'; ell(ctx, dx, dy, rx, ry); ctx.fill(); }
function helmet(ctx, x, color, r = 0.34) {
  ctx.fillStyle = paint(ctx, color, r); ctx.strokeStyle = OUT; ctx.lineWidth = 0.08; ell(ctx, x, 0, r * 1.08, r); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(15,20,30,.9)'; ctx.beginPath(); ctx.ellipse(x + r * 0.35, 0, r * 0.7, r * 0.82, 0, -1.15, 1.15); ctx.closePath(); ctx.fill();   // Visier
  ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 0.07; ctx.beginPath(); ctx.moveTo(x - r * 0.9, 0); ctx.lineTo(x + r * 0.1, 0); ctx.stroke();   // Streifen
}

function drawAuto(ctx, color) {
  shadow(ctx, 2.3, 1.1);
  for (const [x, y] of [[1.3, -0.9], [1.3, 0.9], [-1.3, -0.9], [-1.3, 0.9]]) tire(ctx, x, y, 0.8, 0.32);
  hull(ctx, [[2.15, 0], [2.08, 0.62], [1.75, 0.9], [0.6, 0.94], [-1.2, 0.94], [-1.95, 0.88], [-2.12, 0.5], [-2.15, 0]]);
  ctx.fillStyle = paint(ctx, color, 0.95); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.1; ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 0.05; ctx.beginPath(); ctx.moveTo(1.0, -0.42); ctx.lineTo(1.95, -0.35); ctx.moveTo(1.0, 0.42); ctx.lineTo(1.95, 0.35); ctx.stroke();   // Motorhaube
  ctx.beginPath(); ctx.moveTo(1.02, -0.78); ctx.quadraticCurveTo(1.12, 0, 1.02, 0.78); ctx.lineTo(0.45, 0.7); ctx.lineTo(0.45, -0.7); ctx.closePath(); glass(ctx);   // Frontscheibe
  ctx.beginPath(); ctx.moveTo(-0.95, -0.7); ctx.lineTo(-1.35, -0.72); ctx.quadraticCurveTo(-1.45, 0, -1.35, 0.72); ctx.lineTo(-0.95, 0.7); ctx.closePath(); glass(ctx);   // Heckscheibe
  ctx.fillStyle = GLASS; ctx.fillRect(-0.95, -0.86, 1.4, 0.12); ctx.fillRect(-0.95, 0.74, 1.4, 0.12);                                  // Seitenfenster
  ctx.fillStyle = paint(ctx, shade(color, 0.12), 0.72); ctx.beginPath(); ctx.roundRect(-0.95, -0.72, 1.4, 1.44, 0.22); ctx.fill();      // Dach
  ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.beginPath(); ctx.roundRect(-0.7, -0.5, 0.9, 0.25, 0.1); ctx.fill();                       // Glanz
  ctx.fillStyle = shade(color, -0.3); ell(ctx, 0.75, -1.0, 0.13, 0.08); ctx.fill(); ell(ctx, 0.75, 1.0, 0.13, 0.08); ctx.fill();       // Spiegel
  ctx.fillStyle = '#fff6c4'; ell(ctx, 2.0, -0.6, 0.1, 0.2, -0.3); ctx.fill(); ell(ctx, 2.0, 0.6, 0.1, 0.2, 0.3); ctx.fill();            // Scheinwerfer
  ctx.fillStyle = '#e0262a'; ctx.fillRect(-2.13, -0.8, 0.12, 0.38); ctx.fillRect(-2.13, 0.42, 0.12, 0.38);                               // Rücklichter
}

function drawSport(ctx, color) {
  shadow(ctx, 2.45, 1.15);
  tire(ctx, 1.35, -0.92, 0.78, 0.34); tire(ctx, 1.35, 0.92, 0.78, 0.34); tire(ctx, -1.35, -0.96, 0.9, 0.44); tire(ctx, -1.35, 0.96, 0.9, 0.44);
  hull(ctx, [[2.4, 0], [2.3, 0.38], [1.85, 0.74], [1.25, 0.86], [0.45, 0.74], [-0.55, 0.92], [-1.6, 1.0], [-2.15, 0.86], [-2.3, 0.4], [-2.3, 0]]);
  ctx.fillStyle = paint(ctx, color, 1.0); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.1; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillRect(-2.25, -0.3, 4.55, 0.15); ctx.fillRect(-2.25, 0.15, 4.55, 0.15);                  // Rennstreifen
  ctx.fillStyle = '#111'; ctx.fillRect(2.18, -0.55, 0.18, 1.1);                                                                          // Frontsplitter
  ctx.fillStyle = 'rgba(0,0,0,.55)'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(1.6, s * 0.18); ctx.lineTo(1.25, s * 0.22); ctx.lineTo(1.25, s * 0.5); ctx.lineTo(1.55, s * 0.46); ctx.closePath(); ctx.fill(); }   // Haubenschlitze
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-0.25, s * 0.86); ctx.lineTo(-0.9, s * 0.95); ctx.lineTo(-0.85, s * 0.7); ctx.closePath(); ctx.fill(); }   // Lufteinlässe
  const g = ctx.createLinearGradient(1.0, 0, -0.9, 0); g.addColorStop(0, '#3a5b80'); g.addColorStop(0.5, GLASS); g.addColorStop(1, '#0c121b');
  ctx.fillStyle = g; ell(ctx, 0.05, 0, 1.02, 0.6); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 0.07; ctx.stroke();   // Kanzel
  ctx.strokeStyle = 'rgba(200,230,255,.5)'; ctx.lineWidth = 0.07; ctx.beginPath(); ctx.ellipse(0.25, -0.12, 0.6, 0.3, 0, 3.6, 5.4); ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 0.06; for (let x = -1.05; x > -1.8; x -= 0.15) { ctx.beginPath(); ctx.moveTo(x, -0.42); ctx.lineTo(x, 0.42); ctx.stroke(); }   // Motorabdeckung
  ctx.fillStyle = '#1a1a1a'; ctx.fillRect(-2.5, -1.02, 0.32, 2.04); ctx.fillStyle = shade(color, -0.35); ctx.fillRect(-2.55, -1.08, 0.42, 0.14); ctx.fillRect(-2.55, 0.94, 0.42, 0.14);   // Heckflügel
  ctx.fillStyle = '#ff2a2a'; ctx.fillRect(-2.32, -0.78, 0.08, 0.36); ctx.fillRect(-2.32, 0.42, 0.08, 0.36);
  ctx.fillStyle = '#777'; ell(ctx, -2.34, -0.14, 0.07, 0.09); ctx.fill(); ell(ctx, -2.34, 0.14, 0.07, 0.09); ctx.fill();               // Auspuff
  ctx.fillStyle = '#fff6c4'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(2.25, s * 0.42); ctx.lineTo(1.9, s * 0.7); ctx.lineTo(1.85, s * 0.6); ctx.lineTo(2.18, s * 0.36); ctx.closePath(); ctx.fill(); }
}

function drawMoto(ctx, color) {
  shadow(ctx, 2.1, 0.6, 0.2, 0.3);
  tire(ctx, -1.55, 0, 1.0, 0.42); tire(ctx, 1.65, 0, 0.9, 0.34);
  ctx.fillStyle = '#888'; ctx.beginPath(); ctx.roundRect(-1.75, 0.22, 1.0, 0.16, 0.08); ctx.fill();                                    // Auspuff
  hull(ctx, [[2.1, 0], [1.75, 0.3], [0.9, 0.44], [0.0, 0.4], [-0.9, 0.3], [-1.6, 0.16], [-1.9, 0]]);
  ctx.fillStyle = paint(ctx, color, 0.45); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.08; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(-1.85, -0.05, 3.8, 0.1);                                                          // Zierstreifen
  ell(ctx, 1.5, 0, 0.32, 0.26); ctx.fillStyle = 'rgba(80,120,170,.75)'; ctx.fill();                                                        // Windschild
  ctx.strokeStyle = '#222'; ctx.lineWidth = 0.12; ctx.beginPath(); ctx.moveTo(1.05, -0.42); ctx.lineTo(1.2, -0.62); ctx.moveTo(1.05, 0.42); ctx.lineTo(1.2, 0.62); ctx.stroke();   // Lenkerstummel
  const suit = shade(color, -0.55);
  ctx.fillStyle = suit; ctx.strokeStyle = OUT; ctx.lineWidth = 0.07;
  ell(ctx, 0.15, -0.5, 0.28, 0.14, 0.3); ctx.fill(); ell(ctx, 0.15, 0.5, 0.28, 0.14, -0.3); ctx.fill();                                   // Knie
  ell(ctx, -0.2, 0, 0.72, 0.44); ctx.fill(); ctx.stroke();                                                                               // Lederkombi, nach vorn gebeugt
  ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(-0.75, -0.1, 1.0, 0.2, 0.1); ctx.fill();                                          // Rückenstreifen
  ctx.strokeStyle = suit; ctx.lineWidth = 0.16; ctx.beginPath(); ctx.moveTo(0.3, -0.35); ctx.lineTo(1.18, -0.6); ctx.moveTo(0.3, 0.35); ctx.lineTo(1.18, 0.6); ctx.stroke();   // Arme
  helmet(ctx, 0.62, shade(color, 0.35), 0.33);
  ctx.fillStyle = '#ff2a2a'; ctx.fillRect(-1.95, -0.1, 0.08, 0.2); ctx.fillStyle = '#fff6c4'; ell(ctx, 2.05, 0, 0.06, 0.14); ctx.fill();
}

function drawBike(ctx, color, ph) {
  shadow(ctx, 1.9, 0.4, 0.15, 0.25);
  for (const x of [-1.3, 1.3]) { ctx.fillStyle = TIRE; ell(ctx, x, 0, 0.75, 0.1); ctx.fill(); ctx.fillStyle = '#9aa'; ell(ctx, x, 0, 0.12, 0.08); ctx.fill(); }
  ctx.strokeStyle = shade(color, -0.15); ctx.lineWidth = 0.14; ctx.beginPath(); ctx.moveTo(-1.3, 0); ctx.lineTo(0.15, 0); ctx.lineTo(1.3, 0); ctx.stroke();
  ctx.strokeStyle = '#222'; ctx.lineWidth = 0.1; ctx.beginPath(); ctx.moveTo(1.05, -0.48); ctx.quadraticCurveTo(1.2, 0, 1.05, 0.48); ctx.stroke();   // Rennlenker
  const l = Math.sin(ph) * 0.38;
  ctx.fillStyle = '#222'; ell(ctx, 0.15 + l, -0.26, 0.4, 0.15); ctx.fill(); ell(ctx, 0.15 - l, 0.26, 0.4, 0.15); ctx.fill();               // Beine
  ctx.fillStyle = '#f1c9a0'; ell(ctx, 0.5 + l, -0.26, 0.12, 0.1); ctx.fill(); ell(ctx, 0.5 - l, 0.26, 0.12, 0.1); ctx.fill();
  ctx.fillStyle = paint(ctx, color, 0.5); ctx.strokeStyle = OUT; ctx.lineWidth = 0.07; ell(ctx, 0.0, 0, 0.58, 0.48); ctx.fill(); ctx.stroke();   // Trikot
  ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(-0.5, -0.06, 0.9, 0.12);
  ctx.strokeStyle = '#f1c9a0'; ctx.lineWidth = 0.11; ctx.beginPath(); ctx.moveTo(0.3, -0.36); ctx.lineTo(1.05, -0.44); ctx.moveTo(0.3, 0.36); ctx.lineTo(1.05, 0.44); ctx.stroke();
  ctx.fillStyle = paint(ctx, shade(color, 0.5), 0.3); ctx.strokeStyle = OUT; ctx.lineWidth = 0.07; ell(ctx, 0.42, 0, 0.34, 0.29); ctx.fill(); ctx.stroke();   // Helm mit Lüftungsschlitzen
  ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 0.05; for (const y of [-0.12, 0, 0.12]) { ctx.beginPath(); ctx.moveTo(0.2, y); ctx.lineTo(0.6, y); ctx.stroke(); }
}

function drawScooter(ctx, color) {
  shadow(ctx, 1.45, 0.38, 0.1, 0.25);
  ctx.fillStyle = TIRE; ell(ctx, -0.98, 0, 0.32, 0.12); ctx.fill(); ell(ctx, 1.08, 0, 0.32, 0.12); ctx.fill();
  ctx.fillStyle = '#2b2b2b'; ctx.beginPath(); ctx.roundRect(-1.05, -0.2, 1.95, 0.4, 0.14); ctx.fill();                                   // Trittbrett
  ctx.fillStyle = color; ctx.fillRect(-0.9, -0.2, 1.7, 0.06); ctx.fillRect(-0.9, 0.14, 1.7, 0.06);
  ctx.strokeStyle = '#333'; ctx.lineWidth = 0.13; ctx.beginPath(); ctx.moveTo(0.98, -0.58); ctx.lineTo(0.98, 0.58); ctx.stroke();
  ctx.fillStyle = '#111'; ctx.fillRect(0.9, -0.66, 0.16, 0.12); ctx.fillRect(0.9, 0.54, 0.16, 0.12);                                     // Griffe
  ctx.fillStyle = '#7dff9c'; ctx.fillRect(0.92, -0.08, 0.12, 0.16);                                                                      // Display
  ctx.fillStyle = '#333'; ell(ctx, -0.05, -0.2, 0.22, 0.13); ctx.fill(); ell(ctx, 0.25, 0.2, 0.22, 0.13); ctx.fill();                    // Schuhe
  ctx.fillStyle = shade(color, -0.4); ctx.beginPath(); ctx.roundRect(-0.48, -0.32, 0.4, 0.64, 0.15); ctx.fill();                          // Rucksack
  ctx.fillStyle = paint(ctx, color, 0.5); ctx.strokeStyle = OUT; ctx.lineWidth = 0.07; ell(ctx, 0.05, 0, 0.4, 0.5); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#f1c9a0'; ctx.lineWidth = 0.11; ctx.beginPath(); ctx.moveTo(0.25, -0.38); ctx.lineTo(0.95, -0.58); ctx.moveTo(0.25, 0.38); ctx.lineTo(0.95, 0.58); ctx.stroke();
  helmet(ctx, 0.12, shade(color, 0.5), 0.29);
}

function drawHorse(ctx, color, ph) {
  const g = Math.sin(ph * 1.2) * 0.38, dk = shade(color, -0.45), mane = shade(color, -0.65);
  shadow(ctx, 2.15, 0.85, 0.1, 0.35);
  for (const [x, y, s] of [[1.0, -0.52, 1], [1.0, 0.52, -1], [-1.05, -0.52, -1], [-1.05, 0.52, 1]]) {   // Beine mit Hufen
    const lx = x + g * s; ctx.fillStyle = dk; ctx.beginPath(); ctx.roundRect(lx - 0.42, y - 0.11, 0.84, 0.22, 0.11); ctx.fill();
    ctx.fillStyle = '#2a2420'; ell(ctx, lx + 0.42 * Math.sign(x), y, 0.1, 0.11); ctx.fill();
  }
  ctx.strokeStyle = mane; ctx.lineCap = 'round';                                                          // wehender Schweif aus mehreren Strähnen
  for (let i = -1; i <= 1; i++) { ctx.lineWidth = 0.14; ctx.beginPath(); ctx.moveTo(-1.6, i * 0.06); ctx.quadraticCurveTo(-2.1, 0.35 * Math.sin(ph * 1.2 + i * 0.4) + i * 0.15, -2.55, 0.25 * Math.sin(ph * 1.2 + 1 + i * 0.5) + i * 0.2); ctx.stroke(); }
  ctx.fillStyle = paint(ctx, color, 0.75); ctx.strokeStyle = OUT; ctx.lineWidth = 0.09;
  ell(ctx, -0.35, 0, 1.45, 0.72); ctx.fill(); ctx.stroke();                                                // Rumpf
  ctx.fillStyle = paint(ctx, color, 0.35); ell(ctx, 1.1, 0, 0.8, 0.34); ctx.fill(); ctx.stroke();          // Hals
  ell(ctx, 1.95, 0, 0.52, 0.28); ctx.fill(); ctx.stroke();                                                 // Kopf
  ctx.fillStyle = 'rgba(255,255,255,.85)'; ell(ctx, 2.1, 0, 0.3, 0.06); ctx.fill();                       // Blesse
  ctx.fillStyle = '#2a2420'; ell(ctx, 2.42, -0.1, 0.05, 0.04); ctx.fill(); ell(ctx, 2.42, 0.1, 0.05, 0.04); ctx.fill();   // Nüstern
  ctx.fillStyle = '#111'; ell(ctx, 1.85, -0.24, 0.06, 0.05); ctx.fill(); ell(ctx, 1.85, 0.24, 0.06, 0.05); ctx.fill();     // Augen
  ctx.fillStyle = dk; ell(ctx, 1.58, -0.22, 0.15, 0.08, 0.6); ctx.fill(); ell(ctx, 1.58, 0.22, 0.15, 0.08, -0.6); ctx.fill();   // Ohren
  ctx.fillStyle = mane; ell(ctx, 1.12, 0, 0.62, 0.09); ctx.fill(); ell(ctx, 1.72, 0, 0.14, 0.12); ctx.fill();   // Mähne und Stirnschopf
  ctx.strokeStyle = '#5b3a1e'; ctx.lineWidth = 0.05; ctx.beginPath(); ctx.moveTo(2.2, -0.26); ctx.quadraticCurveTo(1.0, -0.55, 0.15, -0.2); ctx.moveTo(2.2, 0.26); ctx.quadraticCurveTo(1.0, 0.55, 0.15, 0.2); ctx.stroke();   // Zügel
  ctx.fillStyle = '#f4f4f4'; ctx.beginPath(); ctx.roundRect(-0.85, -0.62, 1.05, 1.24, 0.22); ctx.fill();   // Schabracke
  ctx.fillStyle = '#6d4426'; ctx.beginPath(); ctx.roundRect(-0.7, -0.5, 0.8, 1.0, 0.25); ctx.fill();         // Sattel
  ctx.fillStyle = '#2c3e50'; ell(ctx, -0.12, -0.42, 0.25, 0.1, 0.2); ctx.fill(); ell(ctx, -0.12, 0.42, 0.25, 0.1, -0.2); ctx.fill();   // Beine des Reiters
  ctx.fillStyle = paint(ctx, '#34495e', 0.45); ctx.strokeStyle = OUT; ell(ctx, -0.28, 0, 0.42, 0.46); ctx.fill(); ctx.stroke();   // Reitjacke
  helmet(ctx, -0.05, '#263238', 0.27);
}

function drawSquirrel(ctx, color, ph) {
  const w = Math.sin(ph * 1.4) * 0.25, dk = shade(color, -0.4), lt = shade(color, 0.35);
  shadow(ctx, 1.9, 0.75, -0.3, 0.3);
  const tail = () => { ctx.beginPath(); ctx.moveTo(-0.7, -0.05); ctx.bezierCurveTo(-1.4, -1.0 + w, -2.6, -0.75 + w, -2.4, 0.1 + w); ctx.bezierCurveTo(-2.25, 0.85 + w, -1.3, 0.75, -0.7, 0.18); ctx.closePath(); };
  tail(); ctx.fillStyle = lt; ctx.fill();                                                                  // heller Rand
  ctx.save(); ctx.translate(-0.12, 0); ctx.scale(0.92, 0.82); tail(); ctx.fillStyle = paint(ctx, color, 0.8); ctx.fill(); ctx.restore();
  ctx.save(); ctx.translate(-0.3, 0); ctx.scale(0.75, 0.45); tail(); ctx.restore(); ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fill();   // Glanz im Schweif
  ctx.fillStyle = dk; for (const [x, y, s] of [[0.62, -0.42, 1], [0.62, 0.42, -1], [-0.45, -0.5, -1], [-0.45, 0.5, 1]]) { ell(ctx, x + w * s, y, 0.22, 0.12); ctx.fill(); }
  ctx.fillStyle = paint(ctx, color, 0.45); ctx.strokeStyle = OUT; ctx.lineWidth = 0.07;
  ell(ctx, -0.05, 0, 0.82, 0.46); ctx.fill(); ctx.stroke();                                                // Körper
  ctx.fillStyle = 'rgba(255,240,220,.55)'; ell(ctx, 0.15, 0, 0.45, 0.13); ctx.fill();                       // heller Rückenstreifen
  ctx.fillStyle = paint(ctx, color, 0.35); ell(ctx, 0.97, 0, 0.4, 0.34); ctx.fill(); ctx.stroke();          // Kopf
  for (const s of [-1, 1]) { ctx.fillStyle = dk; ell(ctx, 0.84, s * 0.31, 0.13, 0.08, s * 0.5); ctx.fill(); ctx.strokeStyle = dk; ctx.lineWidth = 0.05; ctx.beginPath(); ctx.moveTo(0.8, s * 0.36); ctx.lineTo(0.7, s * 0.5); ctx.stroke(); }   // Ohren mit Pinseln
  ctx.fillStyle = '#111'; ell(ctx, 1.14, -0.15, 0.06, 0.06); ctx.fill(); ell(ctx, 1.14, 0.15, 0.06, 0.06); ctx.fill();
  ctx.fillStyle = '#fff'; ell(ctx, 1.16, -0.17, 0.02, 0.02); ctx.fill(); ell(ctx, 1.16, 0.13, 0.02, 0.02); ctx.fill();
  ctx.fillStyle = '#e8a0a0'; ell(ctx, 1.36, 0, 0.05, 0.05); ctx.fill();                                    // Nase
  ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 0.025; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(1.3, s * 0.06); ctx.lineTo(1.5, s * 0.25); ctx.moveTo(1.3, s * 0.04); ctx.lineTo(1.55, s * 0.12); ctx.stroke(); }   // Schnurrhaare
  ctx.fillStyle = '#a1764a'; ell(ctx, 1.55, 0, 0.13, 0.11); ctx.fill(); ctx.fillStyle = '#6d4c2e'; ctx.beginPath(); ctx.ellipse(1.48, 0, 0.09, 0.13, 0, Math.PI / 2, Math.PI * 1.5); ctx.fill();   // Eichel
}

function drawSnail(ctx, color, ph) {
  const st = 1 + Math.sin(ph * 0.8) * 0.06, bob = Math.sin(ph * 0.8) * 0.08;
  shadow(ctx, 2.15, 0.65, 0, 0.3);
  const tr = ctx.createLinearGradient(-2.4, 0, -0.8, 0); tr.addColorStop(0, 'rgba(190,225,255,0)'); tr.addColorStop(1, 'rgba(190,225,255,.5)');
  ctx.fillStyle = tr; ell(ctx, -1.5, 0, 1.0, 0.32); ctx.fill();                                             // glänzende Schleimspur
  ctx.fillStyle = paint(ctx, '#cbb58c', 0.38); ctx.strokeStyle = OUT; ctx.lineWidth = 0.08;
  ctx.beginPath(); ctx.roundRect(-1.75 * st, -0.38, 3.65 * st, 0.76, 0.38); ctx.fill(); ctx.stroke();     // Körper
  ctx.fillStyle = 'rgba(120,90,50,.35)'; for (const [x, y] of [[1.2, -0.15], [1.4, 0.12], [1.0, 0.1], [-1.4, -0.12], [-1.5, 0.14]]) { ell(ctx, x, y, 0.07, 0.05); ctx.fill(); }   // Hautstruktur
  ctx.strokeStyle = '#8a7350'; ctx.lineWidth = 0.08; ctx.beginPath(); ctx.moveTo(1.65, -0.18); ctx.quadraticCurveTo(2.0, -0.3, 2.25, -0.5 + bob); ctx.moveTo(1.65, 0.18); ctx.quadraticCurveTo(2.0, 0.3, 2.25, 0.5 - bob); ctx.stroke();   // Fühler
  ctx.fillStyle = '#3a2f20'; ell(ctx, 2.25, -0.5 + bob, 0.1, 0.1); ctx.fill(); ell(ctx, 2.25, 0.5 - bob, 0.1, 0.1); ctx.fill();
  ctx.fillStyle = '#fff'; ell(ctx, 2.28, -0.53 + bob, 0.03, 0.03); ctx.fill(); ell(ctx, 2.28, 0.47 - bob, 0.03, 0.03); ctx.fill();
  const g = ctx.createRadialGradient(-0.45, -0.3, 0.1, -0.2, 0, 1.1); g.addColorStop(0, shade(color, 0.55)); g.addColorStop(0.55, color); g.addColorStop(1, shade(color, -0.5));
  ctx.fillStyle = g; ctx.strokeStyle = OUT; ctx.lineWidth = 0.1; ell(ctx, -0.2, 0, 1.05, 0.9); ctx.fill(); ctx.stroke();   // Haus
  ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 0.04;                                                // Wachstumsrillen
  for (let a = 0; a < Math.PI * 2; a += 0.35) { ctx.beginPath(); ctx.moveTo(-0.2 + Math.cos(a) * 0.3, Math.sin(a) * 0.26); ctx.lineTo(-0.2 + Math.cos(a) * 1.0, Math.sin(a) * 0.86); ctx.stroke(); }
  ctx.strokeStyle = shade(color, -0.55); ctx.lineWidth = 0.13; ctx.beginPath();
  for (let a = 0; a < Math.PI * 5; a += 0.15) { const r = 0.85 * (1 - a / (Math.PI * 5.4)); const x = -0.2 + Math.cos(a) * r, y = Math.sin(a) * r * 0.85; a ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.35)'; ell(ctx, -0.5, -0.38, 0.28, 0.13, -0.4); ctx.fill();             // Glanzpunkt
}

export function drawVehicle(ctx, kind, color, c) {
  const ph = phase(c);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  switch (kind) {
    case 'sport': return drawSport(ctx, color);
    case 'moto': return drawMoto(ctx, color);
    case 'bike': return drawBike(ctx, color, ph);
    case 'scooter': return drawScooter(ctx, color);
    case 'horse': return drawHorse(ctx, color, ph);
    case 'squirrel': return drawSquirrel(ctx, color, ph);
    case 'snail': return drawSnail(ctx, color, ph);
    default: return drawAuto(ctx, color);
  }
}
