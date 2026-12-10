// Holt OSM-Daten per Overpass API und schreibt public/map_data.json
// Aufruf:  node scripts/fetch-map.mjs        (Node >= 18)   -- läuft auch in GitHub Actions
// Optional: OVERPASS_URL=... (anderer Overpass-Server)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OVERPASS_URL, BBOX, CENTER, buildQuery, convert, fetchOverpass, project, unproject } from '../public/src/shared/osm.mjs';
export { BBOX, CENTER, buildQuery, convert, project, unproject };

export function summarize(map, expected = ['Falkenstraße', 'Rabenstraße', 'Knipprather Straße', 'Baumberger Chaussee']) {
  const names = new Set(map.ways.filter(w => w.type === 'highway' && w.name).map(w => w.name));
  console.log('\nAnzahl:', map.meta.counts);
  console.log('Straßennamen in den Daten (' + names.size + '):', [...names].sort((a, b) => a.localeCompare(b, 'de')).join(', '));
  const norm = s => s.toLowerCase().replace(/ß/g, 'ss').replace(/str\./g, 'strasse').replace(/\s+/g, '');
  const have = new Set([...names].map(norm));
  for (const e of expected) if (!have.has(norm(e))) console.warn(`WARNUNG: Straße "${e}" kommt in den Daten nicht vor (Schreibweise in OSM prüfen, ggf. COURSE.streets in config.mjs anpassen).`);
  const school = map.ways.filter(w => w.type === 'building' && w.school);
  console.log('Schulgebäude gefunden:', school.length, school.map(w => w.name).filter(Boolean).join(', '));
}

async function main() {
  // Hauptserver zuerst; bei Fehlern gleichwertige Overpass-Spiegelserver (gleiche OSM-Daten)
  const urls = process.env.OVERPASS_URL ? [process.env.OVERPASS_URL] : [OVERPASS_URL, 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  let osm, lastErr;
  for (const url of urls) {
    console.log('Frage Overpass ab:', url);
    try { osm = await fetchOverpass(url, buildQuery(), 3); break; } catch (e) { lastErr = e; console.error('  Fehlgeschlagen:', e.message); }
  }
  if (!osm) throw lastErr;
  console.log('Elemente erhalten:', (osm.elements || []).length);
  const map = convert(osm);
  const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'map_data.json');
  fs.writeFileSync(out, JSON.stringify(map));
  console.log('Geschrieben:', out, `(${(fs.statSync(out).size / 1024).toFixed(0)} KB)`);
  summarize(map);
  console.log('\nTipp: npm run check  prüft, ob sich der Rundkurs aus diesen Daten bauen lässt.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e => { console.error('Fehler:', e.message); process.exit(1); });
}
