// Reine Geometrie-Helfer (keine DOM-Abhängigkeit).

export function distPointSeg(px, py, ax, ay, bx, by, out) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = ax + dx * t, cy = ay + dy * t, ex = px - cx, ey = py - cy;
  if (out) { out.cx = cx; out.cy = cy; out.t = t; }
  return Math.sqrt(ex * ex + ey * ey);
}

export function pointInPoly(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
    if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function segIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const d = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
  if (Math.abs(d) < 1e-12) return false;
  const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / d;
  const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

// Vorzeichenbehafteter Abstand Punkt -> Polygon (außen +, innen -). out.nx/ny = nach außen zeigende Normale.
const _t = {};
export function polyDistance(px, py, pts, out) {
  let best = Infinity, bx = 0, by = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const d = distPointSeg(px, py, pts[j][0], pts[j][1], pts[i][0], pts[i][1], _t);
    if (d < best) { best = d; bx = _t.cx; by = _t.cy; }
  }
  const inside = pointInPoly(px, py, pts);
  if (best < 1e-9) { out.nx = 0; out.ny = -1; return inside ? -1e-9 : 0; }
  if (!inside) { out.nx = (px - bx) / best; out.ny = (py - by) / best; return best; }
  out.nx = (bx - px) / best; out.ny = (by - py) / best; return -best;
}

export function bbox(pts) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of pts) { if (p[0] < a) a = p[0]; if (p[0] > c) c = p[0]; if (p[1] < b) b = p[1]; if (p[1] > d) d = p[1]; }
  return [a, b, c, d];
}

// Einfaches Raster für räumliche Abfragen
export class Grid {
  constructor(cell = 25) { this.cell = cell; this.cells = new Map(); this.seen = []; this.stamp = 0; }
  _k(ix, iy) { return (ix + 20000) * 40000 + (iy + 20000); }
  insert(id, minx, miny, maxx, maxy) {
    const c = this.cell;
    for (let ix = Math.floor(minx / c); ix <= Math.floor(maxx / c); ix++)
      for (let iy = Math.floor(miny / c); iy <= Math.floor(maxy / c); iy++) {
        const k = this._k(ix, iy); let l = this.cells.get(k);
        if (!l) this.cells.set(k, l = []);
        l.push(id);
      }
  }
  query(minx, miny, maxx, maxy, cb) {
    const c = this.cell; this.stamp++;
    for (let ix = Math.floor(minx / c); ix <= Math.floor(maxx / c); ix++)
      for (let iy = Math.floor(miny / c); iy <= Math.floor(maxy / c); iy++) {
        const l = this.cells.get(this._k(ix, iy)); if (!l) continue;
        for (let n = 0; n < l.length; n++) {
          const id = l[n]; if (this.seen[id] === this.stamp) continue;
          this.seen[id] = this.stamp; cb(id);
        }
      }
  }
}
