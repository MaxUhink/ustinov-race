# Ustinov-Rennen (Prototyp)

2D-Top-Down-Autorennen auf dem Straßennetz rund um die Peter-Ustinov-Gesamtschule Monheim (OpenStreetMap-Daten).

## Ohne Installation, nur mit Handy/iPad + Browser (empfohlen)
Nichts muss auf den Schul-PCs installiert werden: Die Schüler öffnen nur einen Link.
1. Auf github.com (Handy-Browser/App) ein **öffentliches** Repository `ustinov-race` anlegen und diesen Ordner hineinlegen (Claude kann ihn pushen).
2. Repository → Settings → Pages → Source: **GitHub Actions** (einmalig).
3. Repository → Actions → „Karte laden und Spiel veröffentlichen“ → **Run workflow**. Der Lauf holt die echten OSM-Daten (GitHub-Server haben Internet), prüft den Kurs (Protokoll lesen!) und veröffentlicht die Seite: `https://<name>.github.io/ustinov-race/`.
4. Auf einem Schul-PC `…/netcheck.html` öffnen: zeigt, ob Overpass, WebSocket und WebRTC im Schulnetz erreichbar sind (wichtig für den Multiplayer).
Fällt der Abruf aus (Overpass überlastet), einfach „Run workflow“ erneut starten. Notfalls holt der Browser die Karte selbst (mit Zwischenspeicher); Demo-Karte nur als letzter Ausweg.
Auf Handy/iPad erscheinen automatisch Bildschirmtasten (◀ ▶ GAS BREMSE ↺).

## Lokal starten (Node.js ≥ 18, optional)
```
npm run fetch-map     # echte OSM-Daten holen -> public/map_data.json (braucht Zugriff auf overpass-api.de)
npm run check         # Kurs aus den Daten bauen + Bot fährt Testrunden (prüft Rundkurs, Sackgassen, Rundenlogik)
npm start             # http://localhost:8080
```
Im Ordner liegt zu Beginn eine **synthetische Demo-Karte** (`npm run demo-map` erzeugt sie neu). Sie enthält keine echten Daten, nur Straßen mit den Namen aus der Aufgabe, damit alles ohne Internet lauffähig ist. Das Spiel zeigt dann einen orangen Hinweis. `fetch-map` überschreibt sie.

Steuerung: W/↑ Gas · S/↓ Bremse/Rückwärts · A D/←→ Lenken · Leertaste Handbremse (Drift) · R zurück zum letzten Checkpoint · F2 Debug (Graph, Absperrungen).

## Aufbau
```
scripts/fetch-map.mjs     Overpass-Abfrage + Projektion + convert()  (x = Osten, y = Süden, Meter, Zentrum 51.09588/6.89933)
scripts/make-demo-map.mjs synthetische Testkarte (nutzt dieselbe convert()-Funktion)
scripts/check-course.mjs  headless: Kurs + Bot-Rundenfahrt
test/collision.mjs        Kollisionstests (Gebäude, Absperrung)
public/src/shared/        reine Logik, läuft im Browser UND in Node  -> später auch auf dem Server
  config.mjs   Straßenbreiten, Kursparameter (COURSE.streets!), Physik-Konstanten
  geometry.mjs Geometrie, räumliches Raster
  world.mjs    Straßenindex (onRoad), Hindernisse, Straßennamen-Labels
  course.mjs   Straßengraph, Rundkurs-Routing, Checkpoints, Richtungspfeile, Sackgassen-Absperrungen
  sim.mjs      stepCar() (Arcade-Physik + Kollision), Race (Countdown, Checkpoints, Runden, snapshot())
public/src/client/        nur Browser: main, render (Canvas), minimap, input, session
```

## Wie der Kurs entsteht
`COURSE.streets` (config.mjs) = Reihenfolge der Straßen. Start/Ziel liegt auf der ersten Straße am Knoten, der dem Schulgebäude am nächsten ist (22 m dahinter). Der Router fährt zu jeder weiteren Straße, durchfährt sie bis zu ihrem entferntesten Punkt und sucht dann den Rückweg zum Start, wobei bereits befahrene Abschnitte teurer sind (kein Hin-und-zurück). Fehlt ein Straßenname, bricht er mit einer Liste der vorhandenen Namen ab; `npm run check` zeigt Länge, Wiederholungsanteil und Warnungen.

Sackgassen: Von jedem Kurs-Knoten aus werden alle abzweigenden Nebenstraßen verfolgt. Eine rot-weiße Absperrung (Kollisions-Polygon) steht nach spätestens 60 m, am Straßenende oder, wenn die Nebenstraße zwei Kursknoten verbindet (Abkürzung), in der Mitte.

## Multiplayer-Vorbereitung (nächster Schritt)
- `shared/sim.mjs` ist deterministisch und DOM-frei: der Server kann denselben `Race`-Code mit `setInput(id, input)` pro Client ausführen.
- Der Input ist ein kleines Objekt `{throttle, brake, steer, handbrake}` (siehe `client/input.mjs`) – das wird per WebSocket gesendet.
- `Race.snapshot()` liefert den Zustand aller Autos als Primitive; der Client interpoliert fremde Autos, `client/session.mjs` (`LocalSession`) wird durch eine `NetSession` mit gleicher Schnittstelle ersetzt.
- `server.mjs` ist bewusst ein einfacher statischer Server, an den `ws` angehängt werden kann.

## Bekannte Grenzen
- Das Routing ist eine Heuristik; die genaue Strecke hängt von den echten OSM-Daten ab und sollte nach `fetch-map` mit `npm run check` und im Spiel (F2) geprüft werden.
- Einbahnstraßen werden ignoriert (alle Straßen zweispurig befahrbar). Brücken/Tunnel/Layer werden nicht unterschieden.
- Querfeldein ist erlaubt (langsam), nur Gebäude und Absperrungen blockieren. Wer über Wiesen abkürzt, muss trotzdem alle Checkpoints in Reihenfolge passieren.
- Fremde Autos kollidieren noch nicht miteinander.

Kartendaten © OpenStreetMap-Mitwirkende (ODbL).
