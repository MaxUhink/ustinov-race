# Ustinov-Rennen

2D-Mehrspieler-Rennspiel für die Klasse, auf dem echten Straßennetz rund um die Peter-Ustinov-Gesamtschule Monheim (OpenStreetMap-Daten). Läuft komplett im Browser – nichts muss auf Schul-PCs installiert werden.

## So läuft eine Stunde
1. **Vorher:** `https://ustinov-rennen.onrender.com` einmal aufrufen (der kostenlose Server schläft nach Leerlauf und braucht ca. 1 min zum Aufwachen).
2. **Lehrkraft (Tafel):** `/host.html` öffnen, Passwort eingeben, Strecke und Runden wählen.
3. **Schüler:** öffnen die Hauptadresse, geben Namen, Farbe und Fahrzeug ein (Auto, Motorrad, Fahrrad, Pferd – nur Aussehen) und warten in der Lobby. Optionen: Steuerung tauschen, digitales Lenkrad, Karte dreht mit.
4. **Start:** Countdown 3-2-1. Die Tafel zeigt die ganze Strecke mit allen Fahrern live (⛶ = Vollbild, Esc = zurück zur Rennleitung).
5. **Lehrer-Effekte während des Rennens:** ⏩ Doppeltes Tempo (5 s), 🐌 Halbes Tempo (3 s), 🚀 Raketen für alle, ⏹ Rennen beenden.
6. **Ende:** wenn alle im Ziel sind, die Lehrkraft beendet, oder 120 s nach dem ersten Zieleinlauf (Nachzügler werden nach Fortschritt gewertet). Wer im Ziel ist, sieht die Übersicht. Danach Siegerehrung (Platz 3, 2, 1) auf allen Geräten, auf der Tafel mit Musik. „Neue Runde“ führt zurück zur Lobby.

## Strecken
Kurz (~0,9 km) · Mittel (~1,3 km) · Lang (~2,5 km) · Kurvig: Ecken & Schikanen (~1,1 km) · Kurven-Marathon (~2 km).
Definiert in `public/src/shared/config.mjs` (`COURSES`: Startstraße zuerst, dann die Straßen, die der Kurs befahren muss). Prüfen: `COURSE_ID=kurven npm run check` (ein Bot fährt Testrunden).
Checkpoints müssen in Reihenfolge durchfahren werden; bis zu zwei verpasste Checkpoints werden verziehen, die Ziellinie nie. Abzweigende Nebenstraßen sind nach spätestens 60 m mit PUG-Hindernissen gesperrt.

## Steuerung
- **Tastatur:** W/↑ Gas · S/↓ Bremse, dann rückwärts · A D/← → Lenken · Leertaste Handbremse · E Item · R zurück zum letzten Checkpoint · M Ton.
- **Handy/iPad:** Bildschirmtasten (◀ ▶ oder Lenkrad, GAS, BREMSE/ZURÜCK, Item-Knopf, ↺). Querformat empfohlen. Der Tastenzustand wird bei jeder Berührung aus allen aufliegenden Fingern neu berechnet: nichts bleibt hängen, kein Browser-Zoom im Spiel.

## Items und Ausgleich
- Blasen am Fahrbahnrand: ⚡ Boost (3 s) · 🚀 Rakete (zielsuchend auf den nächsten Fahrer vor dir, 1 s betäubt; niemand vor dir = Item bleibt) · 🌑 Sonnenfinsternis (nur eine Box auf der Strecke, immer am selben Ort, 10 s Wartezeit; Bildschirm aller anderen 0,5 s schwarz). Es gilt nur das zuletzt eingesammelte Item.
- Ausgleich ab 15 s Rennzeit: die letzten ~20 % +30 % Tempo, die ersten drei (bei wenigen Spielern weniger) −10 %.
- Zahlen: `public/src/shared/items.mjs`, Regeln: `server/room.mjs`.

## Technik
```
server.mjs                Webseiten + WebSocket (/ws), Takt 15 Hz, max. 60 Nachrichten/s je Verbindung
server/room.mjs           Lobby, Rennen, Positionsprüfung, Runden, Platzierung, Items, Lehrer-Effekte, Passwortschutz
public/index.html         Spieler · public/host.html  Lehrkraft (Rennleitung + Tafelansicht)
public/src/shared/        läuft im Browser und auf dem Server: Karte (world), Kurs (course), Physik/Runden (sim), Items, config
public/src/client/        nur Browser: main, session (Netz-Sitzung), input (Tastatur/Touch/Lenkrad), render, podium, audio
scripts/                  fetch-map (OSM holen), check-course (Bot-Test), make-demo-map
test/                     npm test: Kollision, Raum mit 20 Spielern, Items, Lehrer-Effekte, Ausgleich, Rundenzählung
```
- Jeder Browser simuliert sein eigenes Fahrzeug und meldet ~20×/s die Position. Der Server prüft Sprünge, zählt Checkpoints/Runden und bestimmt die Platzierung. Fahrzeuge kollidieren nicht miteinander.
- **Online (Render):** Blueprint `render.yaml`, Umgebungsvariable `HOST_PASSWORD` im Render-Dashboard setzen (ein schwer zu erratendes Passwort; nach 10 Fehlversuchen ist die Anmeldung 30 s gesperrt). Jeder Push auf `main` wird automatisch veröffentlicht.
- **GitHub Pages** (Action „Karte laden und Spiel veröffentlichen“): nur Einzelspieler `/?solo` (optional `&course=kurven`). Beim manuellen Start holt die Action neue OSM-Daten.
- **Lokal:** `npm install && npm start` → `http://localhost:8080` (ohne `HOST_PASSWORD` wird ein Zufallspasswort ausgegeben).
- `netcheck.html` prüft, ob WebSocket im Schulnetz funktioniert.

## Datenschutz und Rechte
- Spielernamen liegen nur im Arbeitsspeicher des Servers (keine Datenbank, kein Speichern nach Neustart). Trotzdem besser Vornamen oder Spitznamen verwenden.
- Logo: Peter-Ustinov-Gesamtschule. Porträtfoto: Nutzungsrecht vor der Veröffentlichung klären (Quelle/Lizenz). Zitate: echte Zitate von Sir Peter Ustinov, frei übersetzt (`public/src/client/ustinov.mjs`).
- Kartendaten © OpenStreetMap-Mitwirkende (ODbL).
