// Zentrale Einstellungen. Alles in Metern / Sekunden. Läuft im Browser UND in Node (Server).

// Fahrbahnbreite in Metern je highway-Tag (Gesamtbreite, nicht Halbbreite).
// Für bis zu 30 Fahrer sind die befahrbaren Straßen doppelt so breit wie in der Wirklichkeit (ROAD_SCALE); Fuß-/Radwege bleiben schmal.
export const ROAD_SCALE = 2;
const REAL_WIDTH = {
  motorway: 14, trunk: 12, primary: 10, secondary: 8.5, tertiary: 7,
  unclassified: 6, residential: 6, living_street: 5, service: 4, track: 3.5,
  pedestrian: 4, footway: 3, path: 3, cycleway: 3, bridleway: 3
};
const NARROW = new Set(['pedestrian', 'footway', 'path', 'cycleway', 'bridleway', 'track']);
export const ROAD_WIDTH = Object.fromEntries(Object.entries(REAL_WIDTH).map(([k, v]) => [k, NARROW.has(k) ? v : v * ROAD_SCALE]));
export const DEFAULT_ROAD_WIDTH = 5 * ROAD_SCALE;
// Wege, die nicht befahrbar sind (werden nur dünn gezeichnet, nicht im Routing-Graph, keine Fahrbahn)
// Fuß-/Rad-/Feldwege sind nur Deko (fahrbar wie Wiese, langsam) – dadurch braucht es dort keine Absperrungen
export const NON_DRIVABLE = new Set(['footway', 'path', 'pedestrian', 'cycleway', 'bridleway', 'track', 'steps', 'proposed', 'construction', 'elevator', 'corridor', 'platform', 'raceway']);

export const ROAD_STYLE = {   // Füllfarbe je highway-Tag (Rest: default)
  primary: '#6a6d73', secondary: '#6a6d73', tertiary: '#6a6d73', residential: '#6a6d73', unclassified: '#6a6d73',
  living_street: '#767a80', service: '#80848a', track: '#a39b86',
  pedestrian: '#b9ae9d', footway: '#b3a898', path: '#b3a898', cycleway: '#a9857f',
  default: '#6a6d73'
};

export const COURSE = {
  // Reihenfolge der Straßen des Rundkurses. Die erste ist die Start-/Zielstraße.
  streets: ['Falkenstraße', 'Rabenstraße', 'Knipprather Straße'],
  // Straßen, deren Namen in der Karte vorhanden sein sollten (nur für Warnungen)
  expectedStreets: ['Falkenstraße', 'Rabenstraße', 'Knipprather Straße', 'Baumberger Chaussee'],
  startOffset: 22,        // Start-/Ziellinie so viele Meter hinter dem Knoten (nicht mitten auf der Kreuzung)
  gateSpacing: 110,       // Checkpoint-Abstand (m)
  gateExtra: 4,           // Checkpoint-Breite = Fahrbahn + 2*gateExtra
  deadEndMax: 60,         // Absperrung spätestens nach so vielen Metern abseits des Kurses
  barrierMinOffset: 14,   // Absperrung mind. so weit von der Kreuzung entfernt (Platz zum Abbiegen)
  deadEndOpen: 350,       // Nebenstraßen-Netz bis zu dieser Gesamtlänge ohne Rückweg zum Kurs = Sackgasse, bleibt offen
  routeMinWidth: 10,       // Rundkurs nur auf Straßen mit mind. so viel Breite (m); Fuß-/Radwege/Zufahrten bleiben Nebenstraßen
  mainSchoolName: /ustinov/i,
  laps: 3,
  countdown: 3
};

// Strecken zur Auswahl für den Lehrer (jeweils: Startstraße zuerst, dann die Straßen, die der Kurs durchfahren muss)
// Straßenfolgen so gewählt, dass sich die Strecke nirgends selbst kreuzt oder doppelt befahren wird (per Suche über alle Kombinationen geprüft).
// chicanes: Anzahl Schikanen (versetzte Baustellen-Absperrungen) auf geraden Stücken
export const COURSES = [
  { id: 'kurz',   label: 'Kurz (ca. 0,9 km)',   streets: ['Falkenstraße', 'Rabenstraße'], chicanes: 1 },
  { id: 'mittel', label: 'Mittel (ca. 1,3 km)', streets: ['Falkenstraße', 'Lerchenweg'], chicanes: 2 },
  { id: 'lang',   label: 'Lang (ca. 2,5 km)',   streets: ['Falkenstraße', 'Sperberstraße', 'Fasanenweg', 'Rabenstraße'], chicanes: 3 },
  { id: 'kurven', label: 'Schikanen-Strecke (ca. 1,7 km)', streets: ['Falkenstraße', 'Lerchenweg', 'Amselweg'], chicanes: 5 },
  { id: 'slalom', label: 'Kurven-Marathon (ca. 2 km)',     streets: ['Falkenstraße', 'Finkenweg', 'Fasanenweg'], chicanes: 2 }
];
export const courseConfig = id => { const c = COURSES.find(x => x.id === id) || COURSES[COURSES.length - 1]; return { ...COURSE, streets: c.streets, chicanes: c.chicanes ?? 0 }; };

export const CAR = { length: 4.2, width: 1.9, circleR: 1.0, circleOffsets: [-1.4, 0, 1.4] };

export const PHYS = {
  accel: 15, brake: 32, reverseAccel: 22, maxReverse: 14,   // Rückwärts kräftiger: von der Wand schnell wieder weg
  maxSpeed: 27, maxSpeedGrass: 8,          // m/s  (27 m/s = 97 km/h; zwischen der ersten Version 31 und der langsamen 23)
  coastRoad: 0.25, coastGrass: 1.2,
  maxTurn: 2.0,                            // rad/s bei idealer Geschwindigkeit
  grip: 8.0, gripHandbrake: 1.3,           // seitliche Dämpfung (1/s): kleiner = mehr Drift
  // Neben der Fahrbahn wird es stufenweise langsamer (Abstand zum Fahrbahnrand):
  //   Gehweg bis 2,5 m: 75 %   Grünstreifen bis 6 m: 50 %   danach Wiese (maxSpeedGrass)
  sidewalk: 2.5, sidewalkMul: 0.75, verge: 6, vergeMul: 0.5,
  latGrip: 16,                             // max. Querbeschleunigung (m/s²): schnelle Kurven gehen nicht mehr mit Vollgas -> vor Ecken bremsen
  restitution: 0.45, wallFriction: 0.985   // Wandreibung nur einmal pro Schritt: an der Wand entlang nicht mehr „klebrig“
};
// Tempo-Faktor abseits der Fahrbahn, stetig mit dem Abstand zum Fahrbahnrand (m): Gehweg 100 → 75 %, Grünstreifen bis 6 m → 50 %,
// danach auf der Wiese langsam weiter bis 20 % (ab ca. 46 m). Man bleibt immer fahrbar, wird aber je weiter weg, desto langsamer.
export const offroadMul = rd => rd <= 0 ? 1 : rd <= 2.5 ? 1 - 0.25 * rd / 2.5 : rd <= 6 ? 0.75 - 0.25 * (rd - 2.5) / 3.5 : Math.max(0.2, 0.5 - 0.3 * (rd - 6) / 40);
export const SPEED_LEVELS = [80, 90, 100, 110, 120];   // Tempo der Fahrzeuge in Prozent (Lehrkraft, Lobby)
