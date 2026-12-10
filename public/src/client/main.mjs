import { buildWorld } from '../shared/world.mjs';
import { buildCourse } from '../shared/course.mjs';
import { LocalSession } from './session.mjs';
import { createInput } from './input.mjs';
import { createRenderer } from './render.mjs';
import { createMinimap } from './minimap.mjs';
import { loadMap } from './mapsource.mjs';

const $ = id => document.getElementById(id);
const fmt = s => s == null ? '–' : `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const fail = msg => { const e = $('err'); e.textContent = msg; e.classList.remove('hidden'); };

async function boot() {
  const status = t => { $('center').style.fontSize = '28px'; $('center').textContent = t; };
  status('Lade Karte …');
  const { map, source, note } = await loadMap(status);
  $('center').style.fontSize = '';
  const world = buildWorld(map);
  const course = buildCourse(world);              // wirft verständliche Fehler, falls Straßen fehlen
  for (const w of course.warnings) console.warn('Kurs-Warnung:', w);
  console.info('Kurs', course.info, '| Absperrungen:', course.barriers.length);
  if (course.warnings.length) fail('Hinweis zum Rundkurs:\n• ' + course.warnings.join('\n• ') + '\n(Spiel läuft trotzdem; Klick zum Ausblenden)');
  $('err').onclick = () => $('err').classList.add('hidden');
  if (note) { fail(note); setTimeout(() => $('err').classList.add('hidden'), 8000); }
  console.info('Kartenquelle:', source);
  if (world.synthetic) { const d = $('demo'); d.textContent = 'DEMO-KARTE (synthetisch, keine echten OSM-Daten)'; d.classList.remove('hidden'); }

  const session = new LocalSession(world, course);
  const renderer = createRenderer($('game'), world, course);
  const drawMini = createMinimap($('mini'), course);
  const readInput = createInput(code => {
    if (code === 'KeyR') session.respawn();
    if (code === 'F2') renderer.toggleDebug();
  });

  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.1); last = now;
    session.update(dt, readInput());
    const car = session.me, race = session.race;
    renderer.render(session);
    drawMini(car);

    const lapNow = Math.min(car.lap + 1, race.laps);
    const t = race.phase === 'running' ? race.time - car.lapStart : 0;
    $('hud').innerHTML =
      `<div>Runde ${car.finished ? race.laps : lapNow} / ${race.laps}<small>Checkpoint ${car.next === 0 ? course.gates.length : car.next} / ${course.gates.length}</small></div>` +
      `<div>Zeit ${fmt(car.finished ? car.finished.time : t)}<small>Beste Runde ${fmt(car.best)}</small></div>` +
      `<div>${Math.round(Math.abs(car.speed) * 3.6)} km/h<small>${car.onRoad ? 'Straße' : '⚠ Abseits der Straße'}</small></div>`;
    $('center').textContent = race.phase === 'countdown' ? String(Math.ceil(race.countdown)) : (race.time < 0.9 ? 'LOS!' : (car.finished ? '🏁' : ''));
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  $('src').textContent = 'Karte: ' + source;
  window.__game = { world, course, session };   // für Debugging in der Konsole
}
boot().catch(e => { console.error(e); fail('Fehler beim Start:\n' + e.message); });
