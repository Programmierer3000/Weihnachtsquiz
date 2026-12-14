# Weihnachtsquiz

Ein Jeopardy-Weihnachtsquiz mit Spieler-Buzzer, Hauptscreen und Moderator-Ansicht. Node.js 18 oder neuer wird benötigt.

## Lokal starten

```sh
npm install
npm start
```

Danach im Browser öffnen:

- Spieler: `http://localhost:3000/`
- Hauptscreen/Beamer: `http://localhost:3000/screen`
- Moderator: `http://localhost:3000/mod?key=weihnachten`

Der Moderator-Schlüssel lässt sich mit `MOD_KEY` ändern; der Port kann über `PORT` gesetzt werden. Zum Prüfen der Spiellogik: `npm test`.

## Hosting auf Render

1. Das Projekt als Node-Web-Service mit dem Repository verbinden.
2. Build Command: `npm install`; Start Command: `npm start`.
3. Als Umgebungsvariable `MOD_KEY` einen eigenen geheimen Schlüssel setzen. Render stellt `PORT` automatisch bereit.
4. Nach dem Deploy sind `/`, `/screen` und `/mod?key=<MOD_KEY>` unter der Render-Service-URL verfügbar.

## Fragen anpassen

Fragen stehen in `data/questions.json`, gruppiert nach fünf Kategorien mit je fünf Stufen. Mediadateien können unter `public/media/` abgelegt und mit einem Pfad wie `/media/datei.mp3` referenziert werden.

Für die Song-Rückwärtsrunde kann der Moderator die Datei auf dem Beamer rückwärts starten und stoppen. Ein Klick auf „Ton für den Beamer aktivieren“ ist nötig, damit der Browser die Wiedergabe erlaubt. Das Original wird erst nach dem Aufdecken der Antwort freigeschaltet.

In der Kategorie „Real oder AI“ gibt der Moderator die Abstimmung frei. Jede Person stimmt einmal mit „Real“ oder „AI“ ab; beim Aufdecken werden richtige Antworten mit den Feldpunkten belohnt. Das mitgelieferte SVG ist ein künstlich erzeugtes Demobild; echte Foto-Beispiele kannst du mit passenden lokalen Dateien ergänzen.

Für „Battle Royale“ startet der Moderator eine Runde und stellt den Timer pro Zug auf 5 bis 60 Sekunden ein. Die Spielenden nennen reihum unterschiedliche Antworten aus der hinterlegten `items`-Liste; eine falsche oder doppelte Antwort sowie ein abgelaufener Timer scheiden die Person aus. Die letzte verbleibende Person erhält die Feldpunkte.

Der Moderator kann den Teammodus vor der ersten Frage ein- oder ausschalten. Beim Beitritt wählen Spielende zwischen „Nordpol“ und „Zuckerstangen“; Punkte und Undo werden dem jeweiligen Team gutgeschrieben. Wenn der Teammodus erst nach dem Beitritt eingeschaltet wird, können noch nicht zugeordnete Spielende ihr Team direkt auf dem Handy wählen. Nach Beginn der ersten Frage ist ein Wechsel des Modus gesperrt, damit bereits vergebene Punkte nicht verloren gehen; zum Wechsel ein neues Spiel starten.

Der Hauptscreen zeigt einen lokal auf dem Server erzeugten QR-Code zur Beitrittsseite. Für ein lokales Spiel sollte der Hauptscreen über die LAN-Adresse des Rechners geöffnet werden (zum Beispiel `http://192.168.1.20:3000/screen`), damit Handys dieselbe Adresse im QR-Code erreichen können. Online verwendet der Code automatisch die Service-Adresse.

Wenn ein Feld aufgelöst wird, kehrt der Beamer kurz zum Spielfeld zurück: Ein Schneeball trifft das Feld, das anschließend dauerhaft dunkel mit ❄ als gespielt markiert ist. Die Trefferanimation wird bei Neuladen nicht erneut abgespielt.

Mit „Zurück zum Spielfeld“ zeigt die Moderation wieder die Übersicht, ohne Punkte oder gespielte Felder zurückzusetzen. Eine noch nicht aufgelöste Frage wird nach Bestätigung abgebrochen; eine laufende Battle-Royale-Runde muss zuerst beendet werden. Rechts auf dem Beamer zeigt die Rangliste Spieler oder Teams nach Punkten; bei Gleichstand teilen sie sich denselben Platz.

## Spielstand sichern

Der Server speichert den Spielstand nach Änderungen atomar in `data/game-state.json` und lädt ihn beim Start wieder. Spieler werden nach einem Neustart als offline angezeigt und können sich mit ihrem gespeicherten Namen wieder verbinden. Der Speicherort kann über `STATE_PATH` geändert werden. Auf Render ist das Dateisystem standardmäßig nicht dauerhaft; für Erhalt über Deployments hinweg muss ein Persistent Disk eingebunden und `STATE_PATH` auf dessen Mount-Pfad gesetzt werden.
