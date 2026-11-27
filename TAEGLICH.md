# Tägliche Fakten-Lieferung für faktum

Diese Anleitung führt die geplante Aufgabe „faktum – tägliche Fakten“ jeden Morgen aus.
Hier änderst du, wie viele Fakten kommen und welche Regeln gelten – die Aufgabe liest diese Datei bei jedem Lauf neu.

## Auftrag

1. `facts.json` in diesem Ordner lesen. Höchste `id` merken, alle vorhandenen Fakten als Ausschlussliste nehmen.
2. Prüfen, ob es schon Einträge mit `"added": "<heutiges Datum YYYY-MM-DD>"` gibt. Wenn ja: nichts tun, kurz melden, Ende.
3. **5 neue Fakten** auswählen:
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
6. Einträge ans Ende des Arrays in `facts.json` anhängen. Danach prüfen, dass die Datei gültiges JSON ist
   (z. B. `node -e "require('./facts.json')"`), und dass die ids eindeutig sind.
7. **Online stellen:** in diesem Ordner
   `git add facts.json && git commit -m "Fakten vom <heute YYYY-MM-DD>" && git push`
   ausführen. GitHub Pages veröffentlicht die App danach automatisch unter
   https://webora-development.github.io/faktum/ (dauert 1–2 Minuten).
   Schlägt der Push fehl (z. B. Anmeldung abgelaufen): Commit lokal lassen, Fehler melden – nichts erzwingen (kein `--force`).
8. Kurz melden: welche 5 Fakten neu sind, jeweils mit Quelle, und ob der Upload geklappt hat.

Keine andere Datei im Ordner verändern.
