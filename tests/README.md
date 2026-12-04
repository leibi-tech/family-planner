# Automatische Tests (für Claude)

Laufen in der Cloud-Umgebung, nicht auf dem PC. Aufruf im Projektordner: `bash tests/run-all.sh`

- `mock-supabase.mjs` – Nachbau von Supabase (Anmeldung, Tabelle `records` mit «neuere Änderung gewinnt», private Einträge über `owner_id`, Mitgliedschaft).
- `welcome.mjs` – erster Start (v0.29): keine Startpersonen, Fenster «Wie heisst du?», «Ich trete einer bestehenden Familie bei». Die übrigen Tests nutzen die Startwerte Tobias / Frau / Kind 1 / Kind 2, die nur die Testversion anlegt (`__TEST_SEED__`); `localStorage fp-test-fresh=1` schaltet sie ab.
- `backup.mjs` – Datensicherung (v0.31): ZIP erstellen (mit Python geprüft), Dokument aus der Ablage, gelöscht → einlesen → bei allen zurück, später Geändertes bleibt, «Es fehlt nichts», falsche Datei, neues Handy ohne doppelte Person.
- `portions.mjs` – Familie ohne Faktoren, Einstellungen → Portionen: Faktoren und Summe, ändern, Zurück.
- `ui-local.mjs` – Notizen und Listen ohne Haushalt (Handy-Format): erfassen, Unterpunkte, abhaken, privat, Pin, löschen.
- `look-nav.mjs` – neues Aussehen (v0.19): Menüleiste selber einrichten (anheften, lösen, verschieben, bleibt gespeichert), Mehr-Kacheln, Hell/Dunkel.
- `start-page.mjs` – Startseite: Menü heute, ToDos, Angeheftetes, Zuletzt geändert, «Mehr», Zurück-Wege, immer Start beim Öffnen.
- `sync-two.mjs` – zwei simulierte Handys: Liste gleichzeitig ändern (eines offline), Pin für alle, privat bleibt privat.
- `todo-link.mjs` – Notiz/Liste als ToDo anheften, «Notiz öffnen», private ToDos.
- `password.mjs` – «Passwort ändern»: bisheriges Passwort prüfen, zu kurz, ungleich, gleich wie bisher, Erfolg.

- `calendar.mjs` – Kalender: ohne Haushalt, Verbinden mit Rückkehr, Kalender wählen, Raster, Tagesliste (Reihenfolge, über Mitternacht), Filter, Details, offline aus der Kopie, Trennen.
- `calendar-edit.mjs` – Kalender K2: Termin erfassen (Personen im Titel), Filter mit Kindern, Serie erstellen, «nur diesen» / «alle» ändern, löschen, fremde Termine gesperrt, offline gesperrt.
- `calendar-views.mjs` – Kalender v0.16: Monat/Woche/Tag (immer auf heute, gemerkt), Spalte pro Person, nebeneinander bei Überschneidung, mehrfarbige Termine, alle = grün.
- `calendar-care.mjs` – Kalender K4/K5 (v0.17): Warnung «Wer schaut auf die Kinder?», Betreuung erfassen, Termin verschoben/gelöscht, Rückfrage als ToDo mit «Termin öffnen», Termine auf der Startseite.
- `greetings.mjs` – Liebesgruss (v0.20): Text + Foto senden (verkleinert), Vollbild beim Empfänger sperrt die App bis zur Reaktion, Reaktion beim Absender, nur ein offener Gruss, Album, Ausdünnen auf 100.
- `docs-scan.mjs` – Dokumente (v0.21) ohne Haushalt: Blatt im Foto finden, Ecke ziehen, Schatten weg, Schwarz-weiss, ohne Blatt = ganzes Bild, Drehen, mehrere Seiten → PDF (xref geprüft), Angaben, «läuft bald ab», PDF wählen, Suche/Filter, bearbeiten, löschen, «Teilen» aus einer anderen App über den Service Worker.
- `docs-cloud.mjs` – Dokumente mit zwei Handys: Datei in die Ablage (Storage-Nachbau), B lädt und sieht sie (auch offline aus der Kopie), offline erfassen → später hochladen, Ablage nicht eingerichtet → Hinweis, löschen für alle inkl. Ablage und Kopie; v0.22: privat (Schloss, eigener Ordner, B sieht nichts), «Betrifft» und Personen-Filter, privat → für alle.
- `google-function.mjs` – (separat: `node tests/google-function.mjs`) die Supabase-Funktion `google-kalender` gegen gefälschtes Google und gefälschte Datenbank: Anmeldung, manipulierter state, Rücksprung nur zur App, fremder Haushalt, Familienkalender nur einmal, abgelaufene Verbindung, Trennen.

- `push.mjs` – Push-Nachrichten (v0.38, E60): Browser/alte APK/ohne Firebase → Hinweis, Erlaubnis, Push-Adresse kommt später → `push_register`, «Neues ToDo für mich» Ein/Aus pro Konto, Testmeldung, Abmelden → abgemeldet. Nachbau in `mock-supabase.mjs` (`/__control/push`).
- `push-function.mjs` – (separat) die Funktion `push` gegen gefälschtes Google/FCM und Datenbank: Kennwort, Empfänger ohne Absender, RS256-Anmeldung, Inhalt, abgemeldete Handys löschen, Einstellung aus, Testmeldung nur an eigene Handys; v0.39 Aktion `event` (Termine, Einstellung `events`). `google-function.mjs` prüft, wen ein neuer Termin betrifft und dass ein Fehler beim Melden das Erstellen nicht stört.
- Auslöser in der Datenbank (`update-0.38.sql`) wurde mit PostgreSQL 16 geprüft (`net.http_post` nachgebaut): nur neu zugeteilte andere Personen, nicht bei privat/erledigt/Ämtli/gelöscht/älterer Änderung.

Neue Funktionen: passenden Test ergänzen und vor dem Ausliefern alles laufen lassen.
