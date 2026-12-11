// Minikarte: ganze Strecke mit Richtungspfeilen, Start/Ziel und eigener Position.
// Dreht sich mit der großen Karte (angle = Drehung der Hauptkamera), damit „oben“ auf beiden Karten dieselbe Richtung ist.
export function createMinimap(canvas, course) {
  const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height, pad = 16;
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  for (const s of course.route.segs) for (const [x, y] of [[s.ax, s.ay], [s.bx, s.by]]) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
  const cx = (minx + maxx) / 2, cy = (miny + maxy) / 2;
  let rad = 1; for (const s of course.route.segs) rad = Math.max(rad, Math.hypot(s.ax - cx, s.ay - cy));
  const sc = (Math.min(W, H) / 2 - pad) / rad;          // Kreis um die Strecke passt immer ins Bild, auch gedreht
  const path = new Path2D();
  course.route.segs.forEach((s, i) => { if (i === 0) path.moveTo(s.ax, s.ay); path.lineTo(s.bx, s.by); }); path.closePath();
  const L = course.route.length, n = Math.max(8, Math.min(22, Math.round(L / 90))), arrows = [];
  for (let i = 0; i < n; i++) { const q = course.route.pointAt((i + 0.5) * L / n); arrows.push({ x: q.x, y: q.y, a: Math.atan2(q.ty, q.tx) }); }
  const g0 = course.gates[0];
  let ang = 0;
  return function draw(car, angle = 0) {
    let d = angle - ang; d = Math.atan2(Math.sin(d), Math.cos(d)); ang += d * 0.25;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = 'rgba(30,50,40,.92)'; ctx.fillRect(0, 0, W, H);
    ctx.setTransform(sc, 0, 0, sc, W / 2, H / 2); ctx.rotate(ang); ctx.translate(-cx, -cy);
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.strokeStyle = '#111'; ctx.lineWidth = 16 / sc; ctx.stroke(path);
    ctx.strokeStyle = '#ffd54f'; ctx.lineWidth = 10 / sc; ctx.stroke(path);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 6 / sc; ctx.beginPath(); ctx.moveTo(g0.a[0], g0.a[1]); ctx.lineTo(g0.b[0], g0.b[1]); ctx.stroke();
    ctx.fillStyle = '#3a2a00';
    for (const a of arrows) {                              // Richtungspfeile auf der Strecke
      ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.a); ctx.scale(1 / sc, 1 / sc);
      ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-5, -6); ctx.lineTo(-2, 0); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    ctx.save(); ctx.translate(car.x, car.y); ctx.rotate(car.heading); ctx.scale(1 / sc, 1 / sc);
    ctx.fillStyle = '#e53935'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(-10, -10); ctx.lineTo(-5, 0); ctx.lineTo(-10, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  };
}
