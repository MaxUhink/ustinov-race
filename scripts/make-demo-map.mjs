// Erzeugt eine SYNTHETISCHE Demo-Karte (keine echten Daten!) im Overpass-Antwortformat und
// schickt sie durch dieselbe convert()-Funktion wie fetch-map.mjs. Zum Testen ohne Internet.
// Ausgabe: public/map_data.json  (meta.synthetic = true -> Spiel zeigt einen Demo-Hinweis)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { convert, unproject } from '../public/src/shared/osm.mjs';

let nid = 1000, wid = 5000;
const nodeCoord = new Map(), elements = [];
const N = (x, y) => { const id = nid++; nodeCoord.set(id, [x, y]); return id; };
function way(tags, ids, close = false) {
  const list = close ? [...ids, ids[0]] : ids;
  const geometry = list.map(id => unproject(...nodeCoord.get(id)));
  elements.push({ type: 'way', id: wid++, nodes: list, tags, geometry });
}

// Straßennetz (x Osten, y Süden; in Metern)
const A = N(-250, 60), S1 = N(-120, 60), M = N(0, 60), B = N(250, 60);
const R1 = N(250, -90), C = N(250, -240), T1 = N(0, -240), D = N(-250, -240), L1 = N(-250, -90);
way({ highway: 'residential', name: 'Falkenstraße' }, [A, S1, M, B]);
way({ highway: 'residential', name: 'Rabenstraße' }, [B, R1, C]);
way({ highway: 'secondary', name: 'Knipprather Straße' }, [C, T1, D]);
way({ highway: 'residential', name: 'Falkenstraße' }, [D, L1, A]);
way({ highway: 'primary', name: 'Baumberger Chaussee' }, [B, N(420, 60)]);
way({ highway: 'residential', name: 'Amselweg' }, [M, N(0, 260)]);
const MW = N(0, -90);
way({ highway: 'residential', name: 'Mittelweg' }, [M, MW, T1]);
way({ highway: 'residential', name: 'Finkenweg' }, [R1, N(350, -90)]);
way({ highway: 'footway' }, [L1, N(-130, -90)]);
way({ highway: 'service' }, [S1, N(-120, 112)]);
way({ highway: 'steps' }, [N(-300, -300), N(-300, -260)]);

// Schulgelände (Fläche, Gebäude, Sportplatz)
const rect = (x0, y0, x1, y1) => [N(x0, y0), N(x1, y0), N(x1, y1), N(x0, y1)];
way({ amenity: 'school', name: 'Demo-Schulgelände' }, rect(-240, 72, -60, 175), true);
way({ building: 'school', amenity: 'school', name: 'Peter-Ustinov-Gesamtschule (DEMO)' }, rect(-225, 82, -140, 132), true);
way({ building: 'school', name: 'Demo-Trakt B' }, rect(-132, 90, -100, 140), true);
way({ leisure: 'pitch', sport: 'soccer' }, rect(-90, 100, -22, 160), true);

// Wohnhäuser entlang der Straßen (zufällig, aber reproduzierbar)
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const segs = [];
for (const el of elements) if (el.tags.highway && el.tags.highway !== 'steps')
  for (let i = 0; i < el.nodes.length - 1; i++) segs.push([...nodeCoord.get(el.nodes[i]), ...nodeCoord.get(el.nodes[i + 1])]);
const dSeg = (px, py, s) => { const dx = s[2] - s[0], dy = s[3] - s[1], l2 = dx * dx + dy * dy; let t = ((px - s[0]) * dx + (py - s[1]) * dy) / l2; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - (s[0] + dx * t), py - (s[1] + dy * t)); };
const schoolBox = [-245, 66, -55, 180];
for (const el of [...elements]) {
  if (!el.tags.highway || ['steps', 'footway', 'service'].includes(el.tags.highway) || el.tags.name === 'Baumberger Chaussee') continue;
  for (let i = 0; i < el.nodes.length - 1; i++) {
    const [x0, y0] = nodeCoord.get(el.nodes[i]), [x1, y1] = nodeCoord.get(el.nodes[i + 1]);
    const len = Math.hypot(x1 - x0, y1 - y0), tx = (x1 - x0) / len, ty = (y1 - y0) / len;
    for (let s = 20; s < len - 20; s += 26) for (const side of [-1, 1]) {
      const w = 9 + rnd() * 5, d = 8 + rnd() * 3, off = 11 + d / 2, cx = x0 + tx * s - ty * off * side, cy = y0 + ty * s + tx * off * side;
      const pts = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]) => [cx + tx * u - ty * v, cy + ty * u + tx * v]);
      if (pts.some(([px, py]) => segs.some(sg => dSeg(px, py, sg) < 6.5))) continue;
      if (pts.some(([px, py]) => px > schoolBox[0] && px < schoolBox[2] && py > schoolBox[1] && py < schoolBox[3])) continue;
      if (rnd() < 0.18) continue;
      way({ building: rnd() < 0.5 ? 'house' : 'residential' }, pts.map(p => N(...p)), true);
    }
  }
}

const map = convert({ elements });
map.meta.synthetic = true;
map.meta.note = 'SYNTHETISCHE DEMO-KARTE – keine echten OSM-Daten. Mit "npm run fetch-map" durch echte Daten ersetzen.';
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'map_data.json');
fs.writeFileSync(out, JSON.stringify(map));
console.log('Demo-Karte geschrieben:', out, map.meta.counts);
