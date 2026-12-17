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

Unter Windows den Hauptscreen mit Ton über `.\scripts\open-screen-with-audio.ps1` starten. Das Skript öffnet Chrome oder Edge mit erlaubtem Audio-Autoplay in einem eigenen Browserprofil; dadurch kann ein Lied direkt durch die Moderation gestartet werden. Für eine andere Server-Adresse die URL als Parameter übergeben, zum Beispiel `.\scripts\open-screen-with-audio.ps1 -Url "https://dein-quiz.example.com/screen"`. Der Server muss bereits laufen.

## Hosting auf Render

1. Das Projekt als Node-Web-Service mit dem Repository verbinden.
2. Build Command: `npm install`; Start Command: `npm start`.
3. Als Umgebungsvariable `MOD_KEY` einen eigenen geheimen Schlüssel setzen. Render stellt `PORT` automatisch bereit.
4. Nach dem Deploy sind `/`, `/screen` und `/mod?key=<MOD_KEY>` unter der Render-Service-URL verfügbar.

## Fragen anpassen

Fragen stehen in `data/questions.json`, gruppiert nach fünf Kategorien mit je fünf Stufen. Bible Trivia und Emoji Quiz enthalten pro Stufe eine `series`-Liste aus Paaren `[Frage, Antwort]`. Mediadateien können unter `public/media/` abgelegt und mit einem Pfad wie `/media/datei.mp3` referenziert werden.

Bei Bible Trivia, Emoji Quiz und Real oder AI werden alle Fragen einer Stufe nacheinander gespielt. Jede richtige Antwort gibt den Kachelwert; eine falsche Antwort zieht wie bisher den Kachelwert ab. Nach „Richtig“ oder „Antwort zeigen“ führt „Nächste Frage“ zur nächsten Frage. Erst die letzte aufgelöste Frage markiert die Kachel als gespielt. Der Fortschritt wird gespeichert; über „Zurück zum Spielfeld“ kann die Serie pausiert und durch erneute Auswahl der Kachel fortgesetzt werden.

„Song reversed“ ist die letzte Kategorie. Stufe 1 enthält „All I Want for Christmas Is You“, „Go Tell It on the Mountain“ und „Last Christmas“; Stufe 2 „Feliz Navidad“, „Jingle Bells“ und „Rockin' Around the Christmas Tree“; Stufe 3 „O Holy Night“, „Joy to the World“ und „It's Beginning to Look a Lot Like Christmas“. Stufe 4 enthält „Carol of the Bells“ und Stufe 5 „Here Comes Santa Claus“. Die Songs einer Stufe werden nacheinander gespielt und aufgelöst.

Die Audiodateien liegen unter `public/media/songs/`. Die mit `_reversed` angelieferten Dateien werden für die Challenge direkt abgespielt; „Here Comes Santa Claus“ wird für die Challenge im Browser umgekehrt. Nach „Antwort zeigen“ kann die Moderation über „Original abspielen“ die normale Fassung hören. Die Moderation startet und stoppt die Wiedergabe auf ihrer eigenen Seite; gehört wird sie auf dem Hauptscreen. Für sofortigen Start ohne Klick muss der Hauptscreen mit erlaubtem Audio-Autoplay geöffnet sein; unter Windows übernimmt das `.\scripts\open-screen-with-audio.ps1`.

### Eigene Songs einbauen

1. Eine Audiodatei, für deren Nutzung du die notwendigen Rechte hast, als MP3 oder WAV unter `public/media/songs/` ablegen.
2. In `data/questions.json` in der Kategorie „Song reversed“ ein Serien-Element bearbeiten: `question`, `answer` und `media` anpassen. `mediaReversed` auf `true` setzen, wenn die Datei bereits rückwärts abgespielt werden soll; sonst `false`. JSON-Kommas und Anführungszeichen beachten.
3. Den Server nach Änderungen an den Fragen neu starten. Für Render die Audiodatei und die geänderte JSON-Datei ins Repository aufnehmen und den neuen Stand deployen. Bei großen Dateien die Größenbeschränkungen des Hostings beachten.
4. Unter Windows den Hauptscreen mit `.\scripts\open-screen-with-audio.ps1` öffnen, damit Chrome/Edge Audio-Autoplay zulässt. Die Moderation startet und stoppt die Wiedergabe auf ihrer eigenen Seite; gehört wird sie auf dem Hauptscreen. Nach „Antwort zeigen“ ist auch das Original verfügbar. Wenn kein Ton zu hören ist, die Audio-Statusmeldung auf dem Hauptscreen sowie Lautstärke und Audioausgabe des Beamer-Rechners prüfen. Bei „Audio blockiert oder pausiert“ Autoplay mit Ton im Browser für die Seite erlauben oder den Hauptscreen mit dem genannten Skript neu öffnen.

Beim Beitritt wählen Spielende ein Weihnachts-Icon; es lässt sich danach auf dem Handy ändern und erscheint auch in der Rangliste und Moderation. Das Icon bleibt beim Wiederverbinden und im gespeicherten Spielstand erhalten.

### Bilder für „Real oder AI“

Die Real-Fotos liegen unter `public/media/real/`, die KI-Bilder unter `public/media/ai/`. Unterordner werden ebenfalls durchsucht; damit werden auch `public/media/real/Real Bilder/` und `public/media/ai/KI-Bilder/` verwendet. Lege insgesamt mindestens 15 Bilder in diesen Ordnern ab. Die App mischt Real- und KI-Bilder abwechselnd und ordnet jeder der fünf Punktestufen genau drei davon zu. Die richtige Antwort wird aus dem übergeordneten Ordner (`real` oder `ai`) bestimmt.

Unterstützt werden AVIF, JPEG, JPG, PNG und WebP. Aussagekräftige Dateinamen helfen dabei, die Bilder wiederzuerkennen. Die Bilder werden beim Serverstart eingelesen; starte `npm start` nach dem Hinzufügen oder Umbenennen neu. Sind weniger als 15 Bilder vorhanden, bleiben die betroffenen Punktestufen gesperrt und die Moderation sieht die gefundene Anzahl. Weitere Bilder über die benötigten 15 hinaus bleiben vorerst ungenutzt. Lade nur Bilder hoch, für die du die nötigen Nutzungsrechte hast.

Der Moderator gibt die Abstimmung frei. Jede teilnehmende Person stimmt einmal mit „Real“ oder „AI“ ab; beim Aufdecken erhalten richtige Antworten die Feldpunkte.

Für „Battle Royale“ startet der Moderator eine Runde und stellt den Timer pro Zug auf 5 bis 60 Sekunden ein. Die Spielenden geben reihum Antworten am Handy ein. Nach jeder Eingabe pausiert der Timer, bis die Moderation die Antwort mit „Antwort richtig“ oder „Antwort falsch“ bewertet. Bestätigte Antworten erscheinen auf dem Screen; falsche Antworten oder ein abgelaufener Timer scheiden die Person aus. Die Moderation prüft auch Dopplungen und bei den Bibelbüchern die Reihenfolge. Die Hinweise enthalten eine Reihenfolge ohne Apokryphen; abweichende Bibelausgaben können nach Absprache berücksichtigt werden. Die letzte verbleibende Person erhält die Feldpunkte.

Es gibt keinen separaten Teammodus mehr: Jeder Eintrag in der Rangliste ist eine Wertungseinheit. Spielende können einzeln beitreten oder als Gruppe einen gemeinsamen Teamnamen eingeben und über ein Gerät spielen. Wer mehrere getrennte Einträge mit demselben Namen braucht, sollte sie unterschiedlich benennen.

Der Hauptscreen zeigt einen lokal auf dem Server erzeugten QR-Code zur Beitrittsseite. Für ein lokales Spiel sollte der Hauptscreen über die LAN-Adresse des Rechners geöffnet werden (zum Beispiel `http://192.168.1.20:3000/screen`), damit Handys dieselbe Adresse im QR-Code erreichen können. Online verwendet der Code automatisch die Service-Adresse.

Wenn ein Feld aufgelöst wird, kehrt der Beamer kurz zum Spielfeld zurück: Ein Schneeball trifft das Feld, das anschließend dauerhaft dunkel mit ❄ als gespielt markiert ist. Die Trefferanimation wird bei Neuladen nicht erneut abgespielt.

Mit „Zurück zum Spielfeld“ zeigt die Moderation wieder die Übersicht, ohne Punkte oder gespielte Felder zurückzusetzen. Eine laufende Fragenserie wird pausiert, eine andere noch nicht aufgelöste Frage nach Bestätigung abgebrochen; eine laufende Battle-Royale-Runde muss zuerst beendet werden. Rechts auf dem Beamer zeigt die Rangliste alle Personen und Team-Einträge nach Punkten; bei Gleichstand teilen sie sich denselben Platz.

## Spielstand sichern

Der Server speichert den Spielstand nach Änderungen atomar in `data/game-state.json` und lädt ihn beim Start wieder. Spieler werden nach einem Neustart als offline angezeigt und können sich mit ihrem gespeicherten Namen wieder verbinden. Der Speicherort kann über `STATE_PATH` geändert werden. Auf Render ist das Dateisystem standardmäßig nicht dauerhaft; für Erhalt über Deployments hinweg muss ein Persistent Disk eingebunden und `STATE_PATH` auf dessen Mount-Pfad gesetzt werden.
