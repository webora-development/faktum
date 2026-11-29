# Tägliche Fakten-Lieferung für faktum

Diese Anleitung führt die geplante Aufgabe „faktum – tägliche Fakten“ jeden Morgen aus.
Hier änderst du, wie viele Fakten kommen und welche Regeln gelten – die Aufgabe liest diese Datei bei jedem Lauf neu.

## Auftrag

1. `facts.json` und `myths.json` in diesem Ordner lesen. Höchste `id` merken, alle vorhandenen Einträge als Ausschlussliste nehmen.
2. Prüfen, ob es in `facts.json` schon Einträge mit `"added": "<heutiges Datum YYYY-MM-DD>"` gibt. Wenn ja: Fakten-Teil (Schritt 3 bis 6a) überspringen.
   Dasselbe für `myths.json`: gibt es dort schon Einträge von heute, Mythen-Teil (Schritt 6b) überspringen. Für `countries.json` (Schritt 6c) gilt die Prüfung dort. Ist alles erledigt: kurz melden, Ende.
3. **10 neue Fakten** auswählen (je Kategorie höchstens 2):
   - Kategorien (`cat`): weltall, tiere, koerper, geschichte, natur, technik, essen, sprache, alltag.
     Bevorzugt die Kategorien, die in facts.json am wenigsten Einträge haben.
   - Keine Dopplung oder starke Ähnlichkeit zu vorhandenen Fakten.
   - Nur Fakten, die überraschen und sich in einem Satz sagen lassen. Keine populären Mythen
     (Goldfisch-Gedächtnis, Chinesische Mauer vom Mond etc. als „wahr“), keine umstrittenen Studien.
4. **Jeden Fakt einzeln per Websuche prüfen** – jede Zahl, jede Behauptung in `fact` und `detail`.
   Nur aufnehmen, was durch eine verlässliche Quelle (Behörde, Uni, Museum, Fachjournal, Lexikon) gedeckt ist.
   Was sich nicht sauber belegen lässt: verwerfen und durch einen anderen ersetzen.
5. Format je Eintrag (eine Zeile, wie die vorhandenen):
   `{"id":<nächste Zahl>,"cat":"...","fact":"Überschrift, max. 110 Zeichen","detail":"Zwei kurze Sätze Erklärung.","source":"Name der Quelle","url":"https://…","added":"<heute YYYY-MM-DD>"}`
   - Deutsch, Du-Ton, locker, keine Abkürzungen mit Punkt (kein „ca.“, „z. B.“, „v. Chr.“) im `detail`.
   - `url` = die Seite, mit der du den Fakt belegt hast.
   - **Englische Fassung** im Feld `en` am Ende des Eintrags: `"en":{"fact":"…","detail":"…"}`. Inhaltlich exakt dieselbe Aussage und dieselben Zahlen,
     natürliches Englisch, Du-Ton wird zu „you“, Zahlen mit englischem Format (1,000 / 0.69). Ohne `en` taucht der Fakt in der englischen App nicht auf.
6. Einträge ans Ende des Arrays in `facts.json` anhängen. Danach prüfen, dass die Datei gültiges JSON ist
   (z. B. `node -e "require('./facts.json')"`), und dass die ids eindeutig sind.
6a. **Quizfrage zu jedem neuen Fakt** in `quiz.json` (die App fragt damit ab, was man gelesen hat):
   - Format je Eintrag (eine Zeile): `{"id":<dieselbe id wie der Fakt>,"q":"Kurze Frage","a":"Richtige Antwort","w":["Falsche Antwort 1","Falsche Antwort 2"]}`
   - Die richtige Antwort muss direkt aus `fact` oder `detail` des geprüften Fakts stammen, nichts Neues dazuerfinden.
   - Die beiden falschen Antworten müssen eindeutig falsch sein, aber plausibel klingen. Keine Antwort, die man mit gutem Grund auch für richtig halten könnte.
   - Kurz halten: Frage max. 90 Zeichen, Antworten max. 45 Zeichen.
   - Englische Fassung im Feld `en`: `"en":{"q":"…","a":"…","w":["…","…"]}`, gleiche Reihenfolge der falschen Antworten.
   - Danach `node -e "require('./quiz.json')"` prüfen und dass jede neue Fakt-id genau einen Quiz-Eintrag hat.
6b. **4 neue Aussagen für „Mythos oder Fakt?“** in `myths.json`:
   - Zwei davon verbreitete Irrtümer (`"answer": false`), zwei wahre Aussagen, die viele für falsch halten (`"answer": true`).
   - Die Aussage (`claim`) muss eindeutig richtig oder falsch sein. Nichts, wo Fachleute streiten oder „kommt drauf an“ die ehrliche Antwort ist.
   - Keine Dopplung mit vorhandenen Einträgen in `myths.json` oder `facts.json`.
   - **Per Websuche prüfen** wie in Schritt 4, sowohl die Antwort als auch jede Zahl in `explain`. Absolute Wörter („alle“, „nie“, „einzige“) nur, wenn die Quelle sie genau so deckt.
   - Format je Eintrag (eine Zeile, wie die vorhandenen):
     `{"id":"m<nächste Zahl>","cat":"...","claim":"Die Behauptung, max. 110 Zeichen","answer":true|false,"explain":"Zwei kurze Sätze, warum.","source":"Name der Quelle","url":"https://…","added":"<heute YYYY-MM-DD>","en":{"claim":"…","explain":"…"}}`
   - `en` = englische Fassung von `claim` und `explain`, inhaltlich identisch.
   - Ans Ende des Arrays anhängen, danach `node -e "require('./myths.json')"` und eindeutige ids prüfen.
6c. **Länder auf der Welt-Seite ausbauen** in `countries.json` (drehbare Erde, `welt.html`):
   - Ziel: alle 193 UN-Staaten plus Vatikan (VA), Palästina (PS), Taiwan (TW) und Kosovo (XK), je mindestens 3 Fakten. Die Grundausstattung hat `"added": "basis"`.
   - Gibt es schon ein Land mit `"added"` oder `"updated"` = heute: diesen Schritt überspringen.
   - **2 Länder** wählen, die am wenigsten Fakten haben (ein Land, das noch ganz fehlt, zählt als 0 und kommt zuerst; neu angelegt mit `"added": "<heute>"`) (bei Gleichstand bekannte Länder zuerst, Kontinente abwechseln), höchstens bis 6 Fakten je Land.
     Je Land **1 neuen Fakt** ans Ende von `facts` anhängen und beim Land `"updated": "<heute YYYY-MM-DD>"` setzen.
     Der neue Fakt darf keinem vorhandenen Fakt desselben Landes ähneln.
   - Prüfen wie in Schritt 4, jede Zahl einzeln. Zusätzlich: **nichts, was sich jedes Jahr ändert** (Einwohnerzahl, höchstes Gebäude,
     Platz in einer Rangliste, „aktuell“), und „das einzige Land“, „als erstes“ oder „größte der Welt“ nur, wenn die Quelle genau das sagt.
     Was vor ein paar Jahren noch stimmte, kann heute falsch sein (Beispiel: Island hat seit 2025 doch Mücken). Lieber neue Quellen nehmen.
     Politisch heikle Themen (Krieg, Grenzen, Anerkennung, Religion) neutral halten oder meiden.
   - Format eines Fakts (wie die vorhandenen):
     `{"fact":"…","detail":"Zwei kurze Sätze.","source":"…","url":"https://…","en":{"fact":"…","detail":"…"}}`
     Gleiche Stilregeln wie bei den Fakten (Deutsch, Du-Ton, `fact` max. 110 Zeichen, `en` inhaltlich identisch).
   - Datei mit node einlesen, ergänzen und mit `JSON.stringify(data, null, 2)` zurückschreiben, danach `node -e "require('./countries.json')"` prüfen.
   - Danach immer `node tools/raetsel-build.mjs` ausführen (Tagesrätsel „Welches Land?“). Es hängt Länder, die jetzt 3 Fakten mit `en` haben,
     hinten an die Rätsel-Liste an und schwärzt dort den Landesnamen. Die Reihenfolge der vorhandenen Rätsel ändert es nie.
7. **Online stellen:** in diesem Ordner
   `git add facts.json myths.json quiz.json countries.json raetsel.json && git commit -m "Fakten vom <heute YYYY-MM-DD>" && git push`
   ausführen. GitHub Pages veröffentlicht die App danach automatisch unter
   https://webora-development.github.io/faktum/ (dauert 1–2 Minuten).
   Schlägt der Push fehl (z. B. Anmeldung abgelaufen): Commit lokal lassen, Fehler melden – nichts erzwingen (kein `--force`).
8. Kurz melden: welche 10 Fakten, welche 4 Mythos-Aussagen und welches Land (mit seinen 3 Fakten) neu sind, jeweils mit Quelle, und ob der Upload geklappt hat.

Keine andere Datei im Ordner verändern als `facts.json`, `quiz.json`, `myths.json` und `countries.json`.
