// Minimap: zeigt die Hauptstrecke, Start/Ziel und die Spielerposition.
export function createMinimap(canvas, course) {
  const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height, pad = 22;
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  for (const s of course.route.segs) for (const [x, y] of [[s.ax, s.ay], [s.bx, s.by]]) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
  const sc = Math.min((W - 2 * pad) / (maxx - minx || 1), (H - 2 * pad) / (maxy - miny || 1));
  const ox = (W - (maxx - minx) * sc) / 2 - minx * sc, oy = (H - (maxy - miny) * sc) / 2 - miny * sc;
  const tx = x => x * sc + ox, ty = y => y * sc + oy;
  const bg = document.createElement('canvas'); bg.width = W; bg.height = H;
  const b = bg.getContext('2d');
  b.fillStyle = 'rgba(30,50,40,.9)'; b.fillRect(0, 0, W, H);
  b.lineJoin = b.lineCap = 'round';
  const path = () => { b.beginPath(); course.route.segs.forEach((s, i) => { if (i === 0) b.moveTo(tx(s.ax), ty(s.ay)); b.lineTo(tx(s.bx), ty(s.by)); }); b.closePath(); };
  path(); b.strokeStyle = '#111'; b.lineWidth = 15; b.stroke();
  path(); b.strokeStyle = '#ffd54f'; b.lineWidth = 9; b.stroke();
  const g0 = course.gates[0];
  b.strokeStyle = '#fff'; b.lineWidth = 5; b.beginPath(); b.moveTo(tx(g0.a[0]), ty(g0.a[1])); b.lineTo(tx(g0.b[0]), ty(g0.b[1])); b.stroke();
  return function draw(car) {
    ctx.drawImage(bg, 0, 0);
    const x = tx(car.x), y = ty(car.y);
    ctx.save(); ctx.translate(x, y); ctx.rotate(car.heading);
    ctx.fillStyle = '#e53935'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(-9, -9); ctx.lineTo(-5, 0); ctx.lineTo(-9, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  };
}
