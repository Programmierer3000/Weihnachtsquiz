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

Fragen stehen in `data/questions.json`, gruppiert nach fünf Kategorien mit je fünf Stufen. Bible Trivia und Emoji Quiz enthalten pro Stufe eine `series`-Liste aus Paaren `[Frage, Antwort]`. Mediadateien können unter `public/media/` abgelegt und mit einem Pfad wie `/media/datei.mp3` referenziert werden.

Bei Bible Trivia und Emoji Quiz werden alle Fragen einer Stufe nacheinander gespielt. Jede richtige Antwort gibt den Kachelwert; eine falsche Antwort zieht wie bisher den Kachelwert ab. Nach „Richtig“ oder „Antwort zeigen“ führt „Nächste Frage“ zur nächsten Frage. Erst die letzte aufgelöste Frage markiert die Kachel als gespielt. Der Fortschritt wird gespeichert; über „Zurück zum Spielfeld“ kann die Serie pausiert und durch erneute Auswahl der Kachel fortgesetzt werden.

Für die Song-Rückwärtsrunde kann der Moderator die Datei auf dem Beamer rückwärts starten und stoppen. Ein Klick auf „Ton für den Beamer aktivieren“ ist nötig, damit der Browser die Wiedergabe erlaubt. Das Original wird erst nach dem Aufdecken der Antwort freigeschaltet.

### Eigene Songs einbauen

1. Eine Audiodatei, für deren Nutzung du die notwendigen Rechte hast, als MP3 oder WAV unter `public/media/` ablegen, zum Beispiel `public/media/mein-song.mp3`.
2. In `data/questions.json` in der Kategorie „Song reversed“ ein Feld bearbeiten: `question` und `answer` anpassen und `"media": "/media/mein-song.mp3"` eintragen. JSON-Kommas und Anführungszeichen beachten. Die Datei muss nicht vorher umgekehrt werden: Das erledigt der Browser.
3. Den Server nach Änderungen an den Fragen neu starten. Für Render die Audiodatei und die geänderte JSON-Datei ins Repository aufnehmen und den neuen Stand deployen. Bei großen Dateien die Größenbeschränkungen des Hostings beachten.
4. Den Hauptscreen auf dem Gerät mit Lautsprechern öffnen und dort einmal „Ton für den Beamer aktivieren“ anklicken. Die Moderation startet und stoppt die Wiedergabe auf ihrer eigenen Seite; gehört wird sie auf dem Hauptscreen. Nach „Antwort zeigen“ ist auch das Original verfügbar. Browser-Lautstärke und unterstützte Audioformate prüfen, falls kein Ton zu hören ist.

Beim Beitritt wählen Spielende ein Weihnachts-Icon; es lässt sich danach auf dem Handy ändern und erscheint auch in der Rangliste und Moderation. Das Icon bleibt beim Wiederverbinden und im gespeicherten Spielstand erhalten.

In der Kategorie „Real oder AI“ gibt der Moderator die Abstimmung frei. Jede Person stimmt einmal mit „Real“ oder „AI“ ab; beim Aufdecken werden richtige Antworten mit den Feldpunkten belohnt. Das mitgelieferte SVG ist ein künstlich erzeugtes Demobild; echte Foto-Beispiele kannst du mit passenden lokalen Dateien ergänzen.

Für „Battle Royale“ startet der Moderator eine Runde und stellt den Timer pro Zug auf 5 bis 60 Sekunden ein. Die Spielenden geben reihum Antworten am Handy ein. Nach jeder Eingabe pausiert der Timer, bis die Moderation die Antwort mit „Antwort richtig“ oder „Antwort falsch“ bewertet. Bestätigte Antworten erscheinen auf dem Screen; falsche Antworten oder ein abgelaufener Timer scheiden die Person aus. Die Moderation prüft auch Dopplungen und bei den Bibelbüchern die Reihenfolge. Die Hinweise enthalten eine Reihenfolge ohne Apokryphen; abweichende Bibelausgaben können nach Absprache berücksichtigt werden. Die letzte verbleibende Person erhält die Feldpunkte.

Der Moderator kann den Teammodus vor der ersten Frage ein- oder ausschalten. Beim Beitritt wählen Spielende zwischen „Nordpol“ und „Zuckerstangen“; Punkte und Undo werden dem jeweiligen Team gutgeschrieben. Wenn der Teammodus erst nach dem Beitritt eingeschaltet wird, können noch nicht zugeordnete Spielende ihr Team direkt auf dem Handy wählen. Nach Beginn der ersten Frage ist ein Wechsel des Modus gesperrt, damit bereits vergebene Punkte nicht verloren gehen; zum Wechsel ein neues Spiel starten.

Der Hauptscreen zeigt einen lokal auf dem Server erzeugten QR-Code zur Beitrittsseite. Für ein lokales Spiel sollte der Hauptscreen über die LAN-Adresse des Rechners geöffnet werden (zum Beispiel `http://192.168.1.20:3000/screen`), damit Handys dieselbe Adresse im QR-Code erreichen können. Online verwendet der Code automatisch die Service-Adresse.

Wenn ein Feld aufgelöst wird, kehrt der Beamer kurz zum Spielfeld zurück: Ein Schneeball trifft das Feld, das anschließend dauerhaft dunkel mit ❄ als gespielt markiert ist. Die Trefferanimation wird bei Neuladen nicht erneut abgespielt.

Mit „Zurück zum Spielfeld“ zeigt die Moderation wieder die Übersicht, ohne Punkte oder gespielte Felder zurückzusetzen. Eine laufende Fragenserie wird pausiert, eine andere noch nicht aufgelöste Frage nach Bestätigung abgebrochen; eine laufende Battle-Royale-Runde muss zuerst beendet werden. Rechts auf dem Beamer zeigt die Rangliste Spieler oder Teams nach Punkten; bei Gleichstand teilen sie sich denselben Platz.

## Spielstand sichern

Der Server speichert den Spielstand nach Änderungen atomar in `data/game-state.json` und lädt ihn beim Start wieder. Spieler werden nach einem Neustart als offline angezeigt und können sich mit ihrem gespeicherten Namen wieder verbinden. Der Speicherort kann über `STATE_PATH` geändert werden. Auf Render ist das Dateisystem standardmäßig nicht dauerhaft; für Erhalt über Deployments hinweg muss ein Persistent Disk eingebunden und `STATE_PATH` auf dessen Mount-Pfad gesetzt werden.
