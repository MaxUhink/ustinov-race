// Minikarte: ganze Strecke mit Richtungspfeilen, Start/Ziel und eigener Position.
// Dreht sich mit der großen Karte (angle = Drehung der Hauptkamera), damit „oben“ auf beiden Karten dieselbe Richtung ist.
export function createMinimap(canvas, course, world) {
  const ctx0 = canvas.getContext('2d');
  if (course.arena) return arenaMinimap(canvas, ctx0, course, world);
  const ctx = ctx0, W = canvas.width, H = canvas.height, pad = 16;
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

// Arena: Spielfeld mit allen Spielern als farbige Punkte und den Bällen; dreht sich ebenfalls mit
function arenaMinimap(canvas, ctx, course, world) {
  const W = canvas.width, H = canvas.height, A = world.arena, bb = course.bb, cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
  const rad = Math.hypot(bb[2] - bb[0], bb[3] - bb[1]) / 2, sc = (Math.min(W, H) / 2 - 8) / rad;
  let ang = 0;
  return function draw(car, angle = 0, session) {
    let d = angle - ang; d = Math.atan2(Math.sin(d), Math.cos(d)); ang += d * 0.25;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = 'rgba(30,50,40,.92)'; ctx.fillRect(0, 0, W, H);
    ctx.setTransform(sc, 0, 0, sc, W / 2, H / 2); ctx.rotate(ang); ctx.translate(-cx, -cy);
    const hl = A.L / 2, hw = A.W / 2;
    ctx.fillStyle = A.kind === 'soccer' ? '#4f8f40' : '#666b72'; ctx.fillRect(-hl, -hw, A.L, A.W);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3 / sc; ctx.strokeRect(-hl, -hw, A.L, A.W);
    if (A.kind === 'soccer') {
      ctx.beginPath(); ctx.moveTo(0, -hw); ctx.lineTo(0, hw); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, 9 * A.W / 68, 0, 7); ctx.stroke();
      ctx.fillStyle = '#e53935'; ctx.fillRect(-hl - A.goalD, -A.goalW / 2, A.goalD, A.goalW); ctx.fillStyle = '#1e88e5'; ctx.fillRect(hl, -A.goalW / 2, A.goalD, A.goalW);
    }
    if (!session) return;
    for (const c of session.race.cars.values()) {
      if ((c.flags & 128) || c.benched) continue;
      ctx.fillStyle = c.color || '#999'; ctx.strokeStyle = c === car ? '#ffd54f' : '#fff'; ctx.lineWidth = (c === car ? 5 : 2.5) / sc;
      ctx.beginPath(); ctx.arc(c.x, c.y, (c === car ? 7 : 5) / sc, 0, 7); ctx.fill(); ctx.stroke();
    }
    if (session.balls) for (const b of session.balls) { const q = session.ballPos(b); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2 / sc; ctx.beginPath(); ctx.arc(q.x, q.y, 5 / sc, 0, 7); ctx.fill(); ctx.stroke(); }
  };
}
