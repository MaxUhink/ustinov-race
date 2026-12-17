// Prüft public/map_data.json: Kurs bauen, Kennzahlen ausgeben und einen Bot headless Runden fahren lassen.
//   node scripts/check-course.mjs [laps]      (Strecke wählen: COURSE_ID=kurz|mittel|lang)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWorld } from '../public/src/shared/world.mjs';
import { buildCourse, chicaneLane } from '../public/src/shared/course.mjs';
import { courseConfig } from '../public/src/shared/config.mjs';
import { Race } from '../public/src/shared/sim.mjs';
import { polyDistance } from '../public/src/shared/geometry.mjs';

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'map_data.json');
const map = JSON.parse(fs.readFileSync(file, 'utf8'));
try { map.places = JSON.parse(fs.readFileSync(path.join(path.dirname(file), 'places.json'), 'utf8')); } catch {}
const laps = parseInt(process.argv[2], 10) || 2;
console.log(map.meta.synthetic ? '*** SYNTHETISCHE DEMO-KARTE ***' : 'Echte OSM-Daten, erzeugt ' + map.meta.generated, map.meta.counts);

const world = buildWorld(map);
let course;
try { course = buildCourse(world, process.env.STREETS ? { ...courseConfig(), streets: process.env.STREETS.split(',') } : courseConfig(process.env.COURSE_ID)); } catch (e) { console.error('KURS FEHLGESCHLAGEN:', e.message); process.exit(2); }
course.laps = laps;
console.log('Kurs:', course.info);
console.log('Checkpoints:', course.gates.length, '| Pfeile:', course.arrows.length, '| Absperrungen:', course.barriers.length,
  course.barriers.map(b => b.why).reduce((m, w) => (m[w] = (m[w] || 0) + 1, m), {}));
console.log('Straßen mit Namen:', [...new Set(world.roads.map(r => r.name).filter(Boolean))].length, '| Labels:', world.labels.length, '| Gebäude:', world.buildings.length);
for (const w of course.warnings) console.warn('WARNUNG:', w);

// Bot: Pure-Pursuit entlang der Route
const race = new Race(world, course); race.laps = laps; race.addCar('bot');
const car = race.cars.get('bot'), route = course.route;
let hint = 0, t = 0; const DT = 1 / 60;
function arcPos() { // Bogenlänge des nächsten Routenpunkts (lokal um hint)
  let best = Infinity, bs = hint; const base = hint;
  for (let k = -3; k <= 12; k++) {
    const i = (base + k + route.segs.length) % route.segs.length, s = route.segs[i];
    const dx = s.bx - s.ax, dy = s.by - s.ay, tt = Math.max(0, Math.min(1, ((car.x - s.ax) * dx + (car.y - s.ay) * dy) / (dx * dx + dy * dy)));
    const d = Math.hypot(car.x - (s.ax + dx * tt), car.y - (s.ay + dy * tt));
    if (d < best) { best = d; bs = s.s0 + tt * s.len; hint = i; }
  }
  return [bs, best];
}
let maxOff = 0;
let lastLog = 0;
while (t < 600 && !car.finished) {
  const [s, off] = arcPos(); maxOff = Math.max(maxOff, off);
  const look = 7 + Math.abs(car.speed) * 0.55, tp0 = route.pointAt(s + look), lo = chicaneLane(course, s + look), tp = { x: tp0.x - tp0.ty * lo, y: tp0.y + tp0.tx * lo };   // Ideallinie durch Schikanen
  let da = Math.atan2(tp.y - car.y, tp.x - car.x) - car.heading; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
  const far = route.pointAt(s + 28); let dc = Math.atan2(far.ty, far.tx) - Math.atan2(route.pointAt(s).ty, route.pointAt(s).tx);
  while (dc > Math.PI) dc -= 2 * Math.PI; while (dc < -Math.PI) dc += 2 * Math.PI;
  const target = Math.max(7, 24 - Math.abs(dc) * 18) * (lo || chicaneLane(course, s + 25) ? 0.55 : 1);
  race.setInput('bot', { throttle: car.speed < target ? 1 : 0, brake: car.speed > target + 2 ? 1 : 0, steer: Math.max(-1, Math.min(1, da * 2.2)), handbrake: false });
  race.step(DT); t += DT;
  if (process.env.TRACE && t - lastLog > 1) { lastLog = t; console.log(t.toFixed(0), car.x.toFixed(0), car.y.toFixed(0), "v", car.speed.toFixed(1), "off", off.toFixed(1), "s", s.toFixed(0), "next", car.next, car.onRoad); }
}
console.log(car.finished ? `Bot im Ziel nach ${race.time.toFixed(1)} s` : 'BOT NICHT IM ZIEL nach 600 s',
  '| Runden:', car.lap, '| Rundenzeiten:', car.lapTimes.map(x => x.toFixed(1)).join(', '),
  '| Kollisionen (>3 m/s):', car.hits, '| max. Abstand zur Mittellinie:', maxOff.toFixed(1), 'm');
if (!car.finished) {
  const seg = route.segs[hint];
  console.log(`DIAGNOSE: Auto bei (${car.x.toFixed(1)}, ${car.y.toFixed(1)}), Kurs-Abschnitt "${seg.name}" (Segment ${hint}/${route.segs.length}), nächster Checkpoint ${car.next}/${course.gates.length}, auf Straße: ${car.onRoad}`);
  const near = [];
  world.queryObstacles(car.x - 8, car.y - 8, car.x + 8, car.y + 8, o => { const d = polyDistance(car.x, car.y, o.pts, {}); if (d < 8) near.push(`${o.kind} ${d.toFixed(1)} m`); });
  console.log('Hindernisse im Umkreis 8 m:', near.join(', ') || 'keine');
  const b = course.barriers.map(b => [Math.hypot(b.x - car.x, b.y - car.y), b]).sort((a, c) => a[0] - c[0])[0];
  if (b) console.log(`Nächste Absperrung: ${b[0].toFixed(1)} m entfernt (${b[1].name || 'ohne Namen'}, ${b[1].why})`);
}
process.exit(car.finished ? 0 : 3);
