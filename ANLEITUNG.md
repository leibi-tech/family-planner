# ANLEITUNG – Family-Planner

App-Adresse: **https://leibi-tech.github.io/family-planner/**

## A) Einmalig: GitHub Desktop installieren
1. Gehe auf **desktop.github.com**, lade das Programm herunter, installiere es und melde dich mit deinem GitHub-Konto (leibi-tech) an.

## B) Einmalig: Ordner mit GitHub verbinden
1. Klicke in GitHub Desktop auf **Add an Existing Repository from your local drive…**.
2. Wähle mit **Choose…** den Ordner `C:\Users\tleibacher\Claude\Family-Planner` und klicke auf **Add Repository**.
3. Es erscheint der Hinweis «This directory does not appear to be a Git repository». Klicke dort auf den blauen Link **create a repository**.
4. Lass alles wie es ist («Git ignore: None», «License: None») und klicke auf **Create repository**.
5. Die Verbindung zu GitHub (Remote `https://github.com/leibi-tech/family-planner.git`) einrichten, unter **Repository** und dann **Repository settings…**. *(Erledigt am 22.10.2026.)*
6. Klicke oben auf **Publish branch**. Nicht auf «Publish repository» klicken.

## C) Einmalig: GitHub Pages einschalten
1. Öffne **github.com/leibi-tech/family-planner**.
2. Klicke oben auf **Settings** und links auf **Pages**.
3. Bei «Source» wählst du **Deploy from a branch**.
4. Bei «Branch» wählst du **main**, daneben den Ordner **/docs**, und klickst dann auf **Save**.
5. Nach 1–2 Minuten ist die App unter der Adresse oben erreichbar.

## D) App auf dem Handy installieren
1. Öffne die App-Adresse in **Chrome** auf dem Handy.
2. Tippe oben rechts auf das Menü **⋮** und dann auf **Zum Startbildschirm hinzufügen** bzw. **App installieren**.
3. Ab jetzt startest du die App über das Symbol auf dem Startbildschirm.

## E) Updates
1. Öffne **GitHub Desktop**. Links siehst du die geänderten Dateien von Claude.
2. Schreibe unten links bei «Summary» z.B. `Update` und klicke auf **Commit to main**.
3. Klicke oben auf **Push origin**.
4. Öffne nach 1–2 Minuten die App auf dem Handy mit Internet. Nach kurzer Zeit lädt sie neu, und unten steht die neue Version mit Datum. Falls nicht: App ganz schliessen und neu öffnen.

## G) Einmalig: Supabase einrichten (Phase 2)
1. Gehe auf **supabase.com**, klicke auf **Start your project** und melde dich mit **Continue with GitHub** an (Konto leibi-tech).
2. Klicke auf **New project**: Name `family-planner`, ein **Database Password** wählen und gut aufbewahren (z.B. Passwort-Manager), Region **Central EU (Frankfurt)**, Plan **Free**. Dann **Create new project** und ca. 2 Minuten warten.
3. Links auf **SQL Editor**, dann **New query**. Die Datei `supabase\schema.sql` aus dem Ordner mit dem Editor öffnen, alles kopieren (Ctrl+A, Ctrl+C), in Supabase einfügen und auf **Run** klicken. Unten muss «Success. No rows returned» stehen.
4. Links auf **Authentication**, dann **Sign In / Providers** (bzw. **Providers**), dann **Email**: den Schalter **Confirm email** ausschalten und speichern. *(Grund: Ohne eigenen E-Mail-Dienst verschickt Supabase nur wenige Mails und nur an die Projekt-Mitglieder. Wir melden uns darum mit E-Mail + Passwort an, ohne Bestätigungsmail.)*
5. Unter **Authentication**, dann **URL Configuration**: bei «Site URL» `https://leibi-tech.github.io/family-planner/` eintragen und speichern.
6. Links unten auf **Project Settings** (Zahnrad), dann **API** bzw. **Data API / API Keys**. Die **Project URL** (`https://….supabase.co`) und den Schlüssel **anon public** (oder «publishable», beginnt mit `eyJ…` oder `sb_publishable_…`) an Claude schicken. Diese zwei Angaben sind für die App gedacht und dürfen öffentlich sein, die Sicherheitsregeln schützen eure Daten. **Nie** den Schlüssel «service_role» oder «secret» weitergeben.

## H) Gemeinsam nutzen (ab Version 0.8.0)
**Admin (wer die Familie erstellt), einmalig:**
1. Unter **Familie** alle Personen mit ihrem richtigen Vornamen erfassen (z.B. Tobias, Thadea, …).
2. Oben **«Gemeinsam nutzen»** → **Neues Konto** → E-Mail + Passwort → **Konto erstellen**.
3. Haushalt-Namen eingeben → **Haushalt erstellen**. Danach fragt die App **«Wer bist du?»** → eigenen Namen antippen.
4. Den **Einladungscode** mit **Code teilen** verschicken. Nur Admins sehen den Code.

**Weitere Familienmitglieder:**
1. App installieren (Abschnitt D) → **Familie** → **«Gemeinsam nutzen»** → **Neues Konto**.
2. **Code** und **eigenen Vornamen** (so wie ihn der Admin erfasst hat) eingeben → **Beitreten** → **Ja, beitreten**. Stimmt eines davon nicht, erscheint «Code oder Name falsch».

**Rollen:**
- **Admin:** darf Personen und Faktoren ändern, sieht den Einladungscode und alle Mitglieder mit E-Mail. Er kann Mitglieder zu Admins machen, ihnen eine Person zuordnen oder sie entfernen.
- **Mitglied:** plant Menüs, Wochenplan und Einkauf, ändert aber keine Personen oder Faktoren.
- **Faktoren** sieht jede Person aus ihrer eigenen Sicht: man selbst ist immer 1.0.

**Im Alltag:** Änderungen werden automatisch abgeglichen (kurz nach jeder Änderung, beim Öffnen der App und alle 30 Sekunden). Ohne Internet funktioniert alles weiter, abgeglichen wird, sobald wieder Internet da ist. Oben rechts zeigt ☁︎ an, dass die App verbunden ist (⟳ = gleicht gerade ab, ⚠︎ = Problem, antippen für Details).

**Neues Handy:** App installieren → «Gemeinsam nutzen» → **Anmelden** → «auf diesem Handy verwenden».

## I) Einmalig: Link-Import in Supabase einrichten (ab Version 0.9.0)
Der Import aus **Text** funktioniert sofort. Für den Import per **Link** braucht es eine kleine Funktion in Supabase:
1. Öffne **supabase.com**, dein Projekt **family-planner**.
2. Links auf **Edge Functions** klicken, dann **Deploy a new function** und **Via Editor**.
3. Den Namen oben auf **`rezept-import`** ändern (genau so geschrieben).
4. Im Ordner die Datei `supabase\functions\rezept-import\index-zum-kopieren.txt` öffnen (Doppelklick; bei `index.ts` hingegen Rechtsklick → «Im Editor bearbeiten», sonst öffnet Windows den Medienplayer), alles kopieren (Ctrl+A, Ctrl+C), im Supabase-Editor den Beispieltext ganz ersetzen (Ctrl+A, Ctrl+V).
5. Unten rechts auf **Deploy function** klicken und warten, bis es fertig ist.
6. In der Funktion auf **Details** bzw. **Settings**: den Schalter **Verify JWT** (oder «Enforce JWT verification») **ausschalten** und speichern. *(Die Funktion prüft selbst, ob jemand angemeldet ist.)*

## J) Menü importieren
1. **Menüs** → **⤓ Importieren**.
2. Einen **Link** zu einem Rezept einfügen (z.B. in Chrome bei Fooby: Teilen → Link kopieren) oder den **Rezepttext** kopieren und einfügen. Mit **📋 Aus Zwischenablage einfügen** geht das mit einem Tipp.
3. **Weiter zum Prüfen**: Namen, Mahlzeit, Portionen und Zutaten kontrollieren. Unter jeder Zutat steht die Originalzeile, ⚠️ heisst «genau anschauen».
   - **Meine Portion:** Unter der Portionenzahl steht z.B. «Meine Portion Spaghetti: 125 g ✎». Antippen, die gewünschte Menge eingeben (z.B. 150) und **OK**: Die App rechnet alles um. Massgebend ist die oberste Zutat mit Menge, darum die Hauptzutat zuoberst lassen.
   - Eine Portion gilt immer für die Person, die erfasst. Thadea gibt also ein, was für sie stimmt.
4. Erst **Speichern** legt das Menü an. **Abbrechen** führt zurück zum eingefügten Text.
- **Rezept auf Papier oder Foto:** Mit **Google Lens** (Kamera-App oder Google-App) den Text markieren, «Kopieren» und in der App einfügen.
- **Link geht nicht?** Manche Seiten enthalten keine lesbaren Rezeptangaben. Dann Zutaten und Zubereitung auf der Seite markieren, kopieren und als Text einfügen.
- Der Link-Import braucht Internet und ein Konto («Gemeinsam nutzen»).

## K) Datenbank-Update für private ToDos (ab Version 0.10.0, einmalig)
1. Öffne supabase.com → euer Projekt → links **SQL Editor**.
2. Prüfe oben rechts: Dort muss **Database** stehen (nicht «Logs»).
3. Öffne im Ordner Family-Planner die Datei `supabase/update-0.10.sql` (Rechtsklick → Öffnen mit → Editor), alles markieren (Ctrl+A), kopieren (Ctrl+C).
4. Im SQL Editor einfügen (Ctrl+V) und auf **Run** klicken. Es sollte «Success» erscheinen.
5. Ohne dieses Update erscheint beim Speichern eines privaten ToDos eine Meldung, und private ToDos werden nicht abgeglichen.

## L) ToDos und Ämtli
- **ToDo erfassen:** Text eintippen und Enter = schnell. Mit **+** kannst du zusätzlich Datum, Personen, Notiz und «🔒 Privat» wählen.
- **Abhaken:** Kästchen links antippen. Antippen des Textes öffnet das ToDo zum Bearbeiten.
- **Meine / Alle** umschalten, oder darunter eine Person antippen, um nur ihre ToDos zu sehen (private der anderen sind nie sichtbar). Die rote Zahl unten am ToDo-Knopf zeigt deine offenen ToDos.
- **Ämtli erfassen:** «Ämtli-Plan» → «+ Ämtli erfassen». Wiederholung, ersten Termin und Personen wählen. Bei «Abwechselnd» die Personen in der gewünschten Reihenfolge antippen. Unten siehst du die nächsten 4 Termine.
- Das Ämtli erscheint in seiner Woche automatisch bei den ToDos (🔁). Unten im Ämtli-Plan siehst du pro Woche, wer was erledigt hat.

## M) Notizen und Listen (ab Version 0.11.0)
Kein Datenbank-Update nötig. Einfach hochladen wie immer (siehe E).
- **Neu erfassen:** Unten auf «Notizen», dann «+ Notiz» (Titel und Text) oder «+ Liste» (Punkte zum Abhaken). Gespeichert wird automatisch, einen Speichern-Knopf gibt es nicht. Mit «‹ Zurück» gehst du zur Übersicht.
- **Liste:** Unten «Neuer Punkt …» eintippen und Enter. Kästchen antippen = erledigt (rutscht nach unten). Text antippen = ändern oder löschen (✕). Mit dem Pfeil ⤷ rechts fügst du einen **Unterpunkt** hinzu. «Erledigte entfernen» räumt auf.
- **Schloss oben rechts:** 🔓 = alle in der Familie sehen es und können es bearbeiten. 🔒 = **privat**, nur du siehst es. Zum Umstellen tippst du aufs Schloss und bestätigst.
- **Pin (📌) oben rechts:** «Für mich anheften» oder «Für alle anheften» (📌📌). Angeheftetes steht in der Übersicht oben und erscheint später auf der Startseite. Jede Person kann es bei sich selbst wieder lösen («Bei mir lösen»). Private Einträge kannst du nur für dich anheften.
- **Als ToDo anheften (✅ oben rechts, ab 0.11.1):** Tippe aufs ✅. Du wählst «Nur für mich» oder «Für alle» (offen, wer Zeit hat) und kannst ein Datum setzen oder weglassen. Bei einer **privaten** Notiz fällt die Frage weg: Das ToDo wird auch privat. Im ToDo siehst du 📝; im ToDo-Fenster führt «Notiz öffnen» (bzw. «Liste öffnen») direkt zurück zur Notiz.
- Wenn zwei Personen gleichzeitig dieselbe Liste ändern, werden die Punkte zusammengeführt. Bei einer Notiz mit Text gewinnt die zuletzt gespeicherte Fassung.

## N) Startseite (ab Version 0.12.0)
Kein Datenbank-Update nötig. Einfach hochladen wie immer (siehe E).
- **Die App startet immer auf der Startseite** (Knopf «Start» unten, grün hervorgehoben).
- **Was kochen wir heute?** Die Menüs von heute. Menünamen antippen öffnet das Menü; mit «Schliessen» kommst du wieder zur Startseite. «Plan ›» öffnet den Wochenplan.
- **Meine ToDos:** deine offenen ToDos, Überfälliges zuerst (max. 5, darunter «+ n weitere»). Kästchen antippen = erledigt, Text antippen = ToDo öffnen.
- **Angeheftet:** Notizen und Listen mit Pin (📌). Bei Listen siehst du die ersten 5 offenen Punkte und kannst sie direkt abhaken. Das ✕ rechts löst die Anheftung nur bei dir.
- **Zuletzt geändert:** die neusten Notizen und Listen mit Name und Zeit.
- **Mehr** (unten rechts): Wochenplan, Menüs und Familie. Oben links bringt dich der Pfeil ‹ zurück zu «Mehr».

## O) Passwort ändern (ab Version 0.13.0)
Kein Datenbank-Update nötig. Einfach hochladen wie immer (siehe E).
1. In der App: unten **Mehr**, dann **Familie**, dann die Karte **Gemeinsam: …** antippen.
2. Ganz unten **Passwort ändern** antippen.
3. Bisheriges Passwort eingeben, dann zweimal das neue (mindestens 8 Zeichen, anders als das bisherige).
4. **Passwort speichern**. Es erscheint «Passwort geändert ✓». Du bleibst angemeldet; auf dem Handy der anderen Person ändert sich nichts.
- **Passwort vergessen?** Das kommt als nächster Schritt (braucht einen kostenlosen E-Mail-Dienst, ich schreibe dir dann die Anleitung). Bis dahin kann in Supabase unter *Authentication → Users* bei einem Konto ein neues Passwort gesetzt werden (ich zeige dir bei Bedarf wo).

## P) Kalender mit Google einrichten (ab Version 0.14.0, einmalig)
Das ist der aufwendigste Teil bisher (ca. 20 Minuten), muss aber nur **einmal** gemacht werden. Mach es am PC.

**Teil 1 – Google-Projekt (gratis)**
1. Öffne **console.cloud.google.com** und melde dich mit deinem Google-Konto an (Bedingungen akzeptieren).
2. Oben links neben «Google Cloud» auf die **Projektauswahl** klicken → **Neues Projekt**. Name: `Family-Planner` → **Erstellen**. Danach oben sicherstellen, dass dieses Projekt ausgewählt ist.
3. Oben im Suchfeld **Google Calendar API** eingeben, öffnen und **Aktivieren** klicken.
4. Im Suchfeld **Google Auth Platform** (oder «OAuth-Zustimmungsbildschirm») öffnen → **Jetzt starten** / **Get started**:
   - App-Name: `Family-Planner`, Support-E-Mail: deine Gmail-Adresse → Weiter
   - Zielgruppe: **Extern** → Weiter
   - Kontakt-E-Mail: deine Gmail-Adresse → Weiter → Richtlinie akzeptieren → **Erstellen**
5. Links auf **Clients** → **Client erstellen**:
   - Anwendungstyp: **Webanwendung**, Name: `Family-Planner`
   - Unten bei **Autorisierte Weiterleitungs-URIs** auf **URI hinzufügen** und genau das eintragen:
     `https://hkakelobqtbyliszrils.supabase.co/functions/v1/google-kalender`
   - **Erstellen**. Es erscheinen **Client-ID** und **Clientschlüssel**. Fenster offen lassen (oder als JSON herunterladen). ⚠️ Den Clientschlüssel **nicht** in den Chat kopieren.
6. Links auf **Branding** und ergänzen (Google verlangt das für «In Produktion»):
   - Startseite der App: `https://leibi-tech.github.io/family-planner/`
   - Link zur Datenschutzerklärung: `https://leibi-tech.github.io/family-planner/datenschutz.html` *(die Seite ist in Version 0.14.0 dabei, also zuerst hochladen, siehe E)*
   - Link zu den Nutzungsbedingungen: leer lassen
   - **Autorisierte Domains:** `leibi-tech.github.io` und `hkakelobqtbyliszrils.supabase.co` hinzufügen (falls Google eine nicht annimmt: weglassen und melden)
   - Unten **Speichern**.
   Danach links auf **Zielgruppe** (Audience) → **App veröffentlichen** → bestätigen. Der Status heisst danach **«In Produktion»**. *(Ohne das läuft die Verbindung nach 7 Tagen ab.)* Eine Überprüfung durch Google braucht es für uns nicht.

**Teil 2 – Supabase**
7. supabase.com → Projekt **family-planner** → **SQL Editor** → Inhalt von `supabase\update-0.14.sql` einfügen → **Run** (oben rechts muss «Database» stehen).
8. Links **Edge Functions** → **Secrets** (bzw. «Manage secrets»): zwei Einträge hinzufügen und speichern:
   - Name `GOOGLE_CLIENT_ID` → Wert: die Client-ID aus Schritt 5
   - Name `GOOGLE_CLIENT_SECRET` → Wert: der Clientschlüssel aus Schritt 5
9. **Edge Functions** → **Deploy a new function** → **Via Editor**. Name oben: **`google-kalender`** (genau so). Datei `supabase\functions\google-kalender\index-zum-kopieren.txt` öffnen, alles kopieren und den Beispieltext im Editor ganz ersetzen → **Deploy function**.
10. In der Funktion unter **Details/Settings** den Schalter **Verify JWT** **ausschalten** und speichern.

**Teil 3 – App**
11. Neue Version hochladen wie immer (siehe E) und die App auf dem Handy einmal schliessen und neu öffnen.
12. In der App: **Mehr → Kalender → Mit Google verbinden**. Google zeigt **«Google hat diese App nicht überprüft»** → **Erweitert** → **Weiter zu Family-Planner (unsicher)**. Das ist normal, weil die App nur für uns ist. Dann den Zugriff auf den Kalender erlauben (alle Häkchen setzen).
13. Zurück in der App: Kalender wählen. Dein Hauptkalender ist als **«Mein Kalender»** vorgeschlagen. Euren gemeinsamen Kalender auf **«Familie»** stellen. **Auswahl speichern**.
14. **Thadea** macht auf ihrem Handy Schritt 12 und 13 mit ihrem eigenen Google-Konto.

**Familienkalender (falls ihr noch keinen habt):** In Google Kalender am PC links bei «Weitere Kalender» auf **+** → **Neuen Kalender erstellen**, Name `Familie`. Danach in seinen Einstellungen bei **«Für bestimmte Personen freigeben»** Thadeas Gmail-Adresse mit **«Änderungen an Terminen vornehmen»** hinzufügen.

**So funktioniert der Kalender (Version 0.14.0):**
- Monatsansicht mit farbigen Balken pro Person, darunter die Termine des gewählten Tages. Tag antippen = Termine dieses Tages. **Heute** springt zurück.
- Oben Knöpfe pro Person und «Familie»: antippen blendet aus bzw. wieder ein. Beim Öffnen sind immer alle sichtbar.
- Termin antippen zeigt Details und den Link «In Google Kalender öffnen».
- **Ohne Internet** siehst du den letzten Stand (unten «Offline · Stand …»). Online wird alle 5 Minuten aufgefrischt, mit «⟳ Aktualisieren» sofort.
- **Ändern und Erfassen** von Terminen: siehe Q (ab Version 0.15.0).
- Alles, was du unter «Mein Kalender» auswählst, sehen alle in der Familie. Private Kalender einfach auf «Nicht zeigen» lassen.

## Q) Termine erfassen und ändern (ab Version 0.15.0)
**Einmalig in Supabase:** Die Kalender-Funktion hat neue Teile bekommen.
1. supabase.com → **Edge Functions** → **google-kalender** → oben **Code**.
2. Links `index.ts` anklicken, rechts alles markieren (Ctrl+A) und mit dem Inhalt von `supabase\functions\google-kalender\index-zum-kopieren.txt` ersetzen (Ctrl+V).
3. **Deploy** klicken. Kein Datenbank-Update nötig. «Verify JWT» bleibt aus.
4. App hochladen wie immer (siehe E), auf dem Handy schliessen und neu öffnen (Version 0.15.0).

**So geht es:**
- **Neuer Termin:** Tag im Kalender antippen → **+ Termin**. Titel, Kalender («mein Kalender» oder «Familie»), **Wen betrifft es?**, Mit Zeit / Ganztägig, Beginn und Ende, Wiederholung, Ort, Notiz → **Speichern**.
- **Wen betrifft es?** Bei deinem eigenen Kalender bist du immer dabei; du kannst Kinder dazunehmen (z.B. Zahnarzt mit Kind 1). Im Familienkalender: niemand gewählt = ganze Familie. Die Namen stehen in Google vorne im Titel, z.B. «[Kind 1] Zahnarzt». Die App zeigt sie farbig und ohne Klammern. Wer direkt in Google einen Termin so schreibt, wird ebenfalls erkannt (Namen genau wie in der App).
- **Ändern / Löschen:** Termin antippen → **✎ Bearbeiten** oder **Löschen**. Bei wiederkehrenden Terminen fragt die App: **«Nur diesen Termin»** oder **«Alle Termine der Serie»**. Bei «alle» verschiebt eine Änderung von Datum/Zeit die ganze Serie gleich weit.
- **Wiederholung:** täglich, wöchentlich, alle 2 Wochen, monatlich, jährlich, optional «bis» Datum. Kompliziertere Serien aus Google (z.B. Mo + Mi) bleiben unverändert («Wie bisher»).
- **Erinnerungen:** wie in deinem Google Kalender eingestellt (Standard-Erinnerung).
- Termine der anderen Person kannst du ansehen, aber nicht ändern. Ändern geht nur mit Internet.

## R) Von unterwegs mit Claude arbeiten (Claude Code, einmalig einrichten)
Damit kannst du vom Handy aus Ideen schicken oder Änderungen bauen lassen. Dein PC muss dafür nicht laufen.

**Einmalig:**
1. In der Claude-App auf dem Handy (oder im Browser auf claude.ai/code) den Bereich **Code** öffnen.
2. **GitHub verbinden** wählen und mit deinem GitHub-Konto (leibi-tech) anmelden.
3. Wenn GitHub fragt, welche Repositories Claude sehen darf: **Only select repositories** → **family-planner** → **Install** / **Save**.
4. Neue Sitzung starten und als Repository **leibi-tech/family-planner** wählen.

**Eine Idee festhalten:** Einfach schreiben, z.B. «Idee: Im Wochenplan Menüs per Ziehen verschieben». Claude trägt sie in `IDEEN.md` ein und baut nichts.

**Etwas bauen lassen:** Schreiben, was du willst, und dazu «bitte bauen». Claude fragt nach, wenn etwas unklar ist, baut und testet.
Danach bekommst du einen Link zu einem **Pull Request** (Vorschlag für die Änderung):
1. Link öffnen (oder GitHub-App → family-planner → **Pull requests**).
2. **Merge pull request** → **Confirm merge**.
3. 1–2 Minuten warten, App auf dem Handy schliessen und neu öffnen, Version prüfen.

**Wichtig:**
- Immer nur **eine** Änderung gleichzeitig offen haben: erst mergen, dann die nächste Sache anfangen.
- Wenn du danach wieder am PC mit Claude (Cowork) arbeitest: zuerst in **GitHub Desktop** auf **Fetch origin** und dann **Pull origin** klicken. So hat der PC den neusten Stand.
- Datenbank-Updates und Supabase-Funktionen musst du weiterhin selbst in Supabase einspielen. Claude sagt dir, wenn das nötig ist.

## S) Kalender: Monat, Woche, Tag (ab Version 0.16.0)
Kein Datenbank-Update und nichts in Supabase nötig.
1. Pull Request mergen (Link von Claude öffnen → **Merge pull request** → **Confirm merge**).
2. 1–2 Minuten warten, App schliessen und neu öffnen. Unter Mehr → unten muss **0.16.0** stehen.

**So geht es:**
- Oben im Kalender: **Monat / Woche / Tag**. Ein Tipp darauf springt immer auf **heute**. Die App merkt sich die zuletzt gewählte Ansicht.
- **Woche:** die 7 Tage untereinander. Tag antippen → Tagesansicht dieses Tages. **+** neben dem Tag → neuer Termin an diesem Tag.
- **Tag:** Zeitraster mit einer Spalte pro Person (und Familie). So siehst du sofort, wenn zwei gleichzeitig weg sind. Rote Linie = jetzt. Mit den farbigen Knöpfen blendest du Personen aus.
- **Farben:** Termin für dich und Antonia = halb blau, halb orange. Termin mit **allen** Personen = grün wie «Familie».

## T) Wer schaut auf die Kinder? Termine auf der Startseite (ab Version 0.17.0)
Kein Datenbank-Update und nichts in Supabase nötig.
1. Pull Request mergen (Link von Claude öffnen → **Merge pull request** → **Confirm merge**).
2. 1–2 Minuten warten, App schliessen und neu öffnen. Unter Mehr → unten muss **0.17.0** stehen.

**So geht es:**
- **Startseite:** Oben erscheint **«⚠️ Wer schaut auf die Kinder?»**, wenn ihr beide in den nächsten 14 Tagen gleichzeitig einen Termin habt. Darunter **Termine** von heute und morgen. Antippen öffnet den Kalender beim richtigen Tag.
- **Betreuung erfassen:** Warnung antippen → «Jemand betreut» (z.B. Grosi) oder «Kinder gehen mit» (mit wem) → Notiz → **Speichern**. Im Kalender steht dann ✅ beim Termin. Beide sehen das.
- **Termin verschoben oder gelöscht?** Dann meldet die App «Termin geändert – Betreuung prüfen». Antippen, prüfen, speichern (oder löschen).
- Keine Warnung gibt es, wenn alle Kinder bei einem der Termine dabei sind (z.B. «[Kind 1, Kind 2] Schwimmen»). Ganztägige Termine (Ferien) zählen nicht.
- Als Eltern zählen alle Personen mit eigenem App-Konto oder eigenem Google-Kalender (ab 0.17.1). Thadeas Termine erscheinen aber erst, wenn sie ihren Google-Kalender verbindet. Bis dahin warnt die App nur bei deinen Terminen, in denen sie mit dabei ist (z.B. «[Thadea] Essen»).
- **Rückfrage:** Termin von Thadea antippen → **💬 Rückfrage an …** → Text → **Senden**. Sie bekommt ein ToDo mit dem Knopf **«📅 Termin öffnen»**.

## U) Dokumente auf dem NAS – Test (ab Version 0.18.0) – nicht mehr nötig
Ab Version 0.21.0 speichert die App die Dokumente in der App-Cloud (Supabase), nicht auf dem NAS (siehe **Y**). Die NAS-Anleitung entfällt.
Falls du schon etwas eingerichtet hast, darfst du es wieder entfernen (nicht dringend):
1. **Container Manager → Projekt → family-planner-nas → Aktion → Stoppen**, danach **Löschen**.
2. **Systemsteuerung → Anmeldeportal → Erweitert → Reverse Proxy:** den Eintrag `Family-Planner` löschen.
3. Im **Router** die Weiterleitung von Port **8443** wieder löschen.
Das Konto `familienapp` und den Ordner `Familien-Dokumente` kannst du behalten oder löschen.

## V) Neues Aussehen und eigene Menüleiste (ab Version 0.19.0)
Die App ist jetzt hell und farbig, mit runden Symbolen statt Emojis. Die Menüleiste unten richtest du selber ein.

**Menüleiste anpassen**
1. Unten auf **Mehr** tippen.
2. Unter «Einstellungen» auf **Menüleiste anpassen** tippen.
3. Oben siehst du eine Vorschau der Leiste. **Start** bleibt in der Mitte, **Mehr** ganz rechts. Dazu kommen 3 freie Plätze.
4. Mit **✕** löst du einen Knopf aus der Leiste. Er steht dann unter «Mehr».
5. Unten bei «Unter «Mehr»» auf **Anheften** tippen, um eine Seite in die Leiste zu holen.
6. Mit **‹** und **›** verschiebst du einen Knopf nach links oder rechts.

Die Einstellung gilt für dein Handy. Thadea richtet ihre Leiste auf ihrem Handy selber ein.

**Hell oder dunkel**
- **Mehr → Aussehen → Hell / Dunkel.** Die App ist immer hell, ausser du wählst hier «Dunkel». Der Dunkel-Modus des Handys spielt keine Rolle mehr.

## W) Liebesgruss (ab Version 0.20.0)
Du kannst Thadea (oder sie dir) einen kleinen Gruss auf den Startbildschirm schicken, mit Text, Foto oder beidem. Kein Datenbank-Update nötig.

**Gruss senden**
1. Auf der **Startseite** zur Karte **💌 Liebesgruss**.
2. **Gruss an … senden** tippen.
3. Text schreiben und/oder **📷 Foto aufnehmen oder wählen** (das Handy fragt: Kamera oder Galerie).
4. **Senden 💌** tippen.
5. Bei dir steht jetzt «wartet auf Reaktion». Solange kannst du dieser Person keinen weiteren Gruss schicken. Mit **Zurücknehmen** ziehst du ihn zurück.

**Gruss bekommen**
- Beim nächsten Öffnen der App erscheint der Gruss über den ganzen Bildschirm. Erst nach einem Tipp auf ❤️ 😘 😂 oder 👍 geht die App auf.
- Ist die App gerade offen, erscheint er nach spätestens etwa 30 Sekunden. Eine Meldung aufs Handy gibt es nicht.

**Reaktion sehen**
- Auf deiner Startseite steht dann z.B. «Thadea hat mit ❤️ reagiert». Mit **✕** blendest du das aus.

**Album**
- **Album ›** in der Karte (oder Mehr → **Unsere Grüsse**): alle Grüsse, die neusten zuerst. Antippen zeigt sie gross, dort kannst du einen auch löschen.
- Es bleiben die letzten 100. Kommen mehr dazu, verschwindet bei den älteren jeder zweite. So bleiben auch ein paar alte erhalten.

**Zum Testen**
1. Pull Request mergen, 1–2 Minuten warten, App auf beiden Handys schliessen und neu öffnen (Version 0.20.0, Mehr → unten).
2. Du schickst Thadea einen Gruss mit Foto.
3. Thadea öffnet die App: Gruss erscheint, sie tippt ein Emoji.
4. Bei dir erscheint die Reaktion auf der Startseite (evtl. App kurz schliessen und wieder öffnen).

Hinweis: Die Karte erscheint nur, wenn beide mit «Gemeinsam nutzen» angemeldet sind und unter «Familie» festgelegt ist, wer man ist. Hat Thadea die App noch nicht auf 0.20.0, kommt der Gruss erst nach ihrem Update an.

## X) Neues App-Symbol (ab Version 0.20.2, verbessert in 0.20.3)
Die App hat ein neues Symbol nach deiner Skizze: ein Herz, darin umarmen die Eltern die zwei Kinder, auf violettem Hintergrund.

Android übernimmt ein neues Symbol einer installierten Web-App nur langsam (oft erst nach Tagen). Wurde die App mit «Zum Startbildschirm hinzufügen» angelegt, übernimmt Android es nie. Ab 0.20.3 merkt Chrome die Änderung besser. Schnellster Weg: neu installieren.

1. Pull Request mergen, 1–2 Minuten warten, App schliessen und neu öffnen. Unter Mehr ganz unten muss **0.20.3** stehen.
2. Oben rechts das Wolken-Symbol prüfen: kein Warnzeichen, dann ist alles abgeglichen.
3. Ist noch das alte grüne Klemmbrett da: App-Symbol lange drücken → **Deinstallieren**.
4. In Chrome https://leibi-tech.github.io/family-planner/ öffnen → **⋮** → **App installieren**.
5. Jetzt erscheint das Herz-Symbol. Die Daten bleiben erhalten. Falls die App nach der Anmeldung fragt: Familie → Gemeinsam nutzen → anmelden.

## Y) Dokumente scannen und speichern (ab Version 0.21.0)
Unter **Mehr → Dokumente** scannst du Quittungen, Garantiescheine, Policen usw. Die App findet das Blatt im Foto, zieht es gerade, hellt es auf und macht ein PDF daraus. Gespeichert wird in eurer App-Cloud (Supabase), so sehen Thadea und du alle Dokumente.

**Einmalig: Ablage in Supabase einrichten (ca. 3 Minuten, am PC einfacher)**
1. **supabase.com** öffnen und anmelden → euer Projekt öffnen.
2. Links **SQL Editor** → oben **+** (bzw. «New query»).
3. Oben rechts muss **Database** stehen (nicht «Logs»).
4. Auf GitHub die Datei **supabase/update-0.21.sql** öffnen (github.com/leibi-tech/family-planner → Ordner `supabase`), ganzen Inhalt kopieren und im SQL Editor einfügen.
5. **Run** klicken. Unten erscheint «Success. No rows returned».
6. Kontrolle: links **Storage** → dort gibt es jetzt **dokumente**.

**Ab Version 0.22.0 zusätzlich: private Dokumente (einmalig)**
1. Wie oben im **SQL Editor**, aber mit der Datei **supabase/update-0.22.sql** → **Run** → «Success».
2. Zuerst muss update-0.21.sql gelaufen sein. Die Reihenfolge ist wichtig: erst 0.21, dann 0.22.

**Scannen**
1. **Mehr → Dokumente → Scannen.** Die Kamera geht auf. Blatt auf einen dunklen Untergrund legen (Tisch), von oben fotografieren.
2. Die App zeigt das Foto mit vier Punkten an den Ecken des Blatts. Stimmen sie nicht, die Punkte mit dem Finger verschieben. **↻ Drehen** dreht das Bild.
3. Filter wählen: **Farbe** (Standard, Stempel und Logos bleiben farbig), **Schwarz-weiss** (für reinen Text) oder **Original**.
4. **Seite übernehmen.** Für mehrseitige Dokumente **Weitere Seite scannen**, sonst **Fertig**.
5. Titel eingeben (z.B. «Waschmaschine»), Art wählen (Versicherung, Garantie, Quittung, Fahrzeuge / Maschinen / Geräte …), Datum und freiwillig **Garantie bis / Gültig bis** und eine Notiz → **Speichern**.
6. **Für alle oder privat:** Standard ist für alle (offenes Schloss 🔓). Tippst du oben rechts auf das Schloss, wird es **privat 🔒**: nur du siehst es, auch in der Cloud geschützt.
7. **Betrifft:** Bei «für alle» kannst du Personen antippen, z.B. Thadea bei ihrer Versicherungspolice. Bei privat gibt es diese Auswahl nicht.

**PDF oder Foto, das schon auf dem Handy ist**
- **PDF oder Foto wählen** → Datei aussuchen. Ein Foto geht durch den Scanner, ein PDF direkt zu den Angaben.
- Oder aus einer anderen App: dort **Teilen → Family** wählen (z.B. ein Scan aus Google Drive oder eine Rechnung aus dem Mail). Das klappt erst, wenn Android die App-Angaben aufgefrischt hat (kann 1–2 Tage dauern). Schneller: App deinstallieren und neu installieren (siehe X, Schritte 3–5).

**Ansehen und weitergeben**
- Antippen zeigt alle Seiten. **Teilen / öffnen mit …** schickt das PDF z.B. per WhatsApp oder Mail. **Herunterladen** legt es in den Download-Ordner.
- Oben suchen, nach Art filtern oder nach Person (z.B. alle Dokumente, die Thadea betreffen). Deine privaten Dokumente erscheinen unter deinem Namen.
- Privat oder für alle später ändern: Dokument öffnen → **Angaben bearbeiten** → Schloss → **Speichern**. Läuft eine Garantie in den nächsten 30 Tagen ab, steht oben ein Hinweis.
- Ohne Internet: Dokumente, die auf diesem Handy schon einmal offen waren, gehen trotzdem. Neue Scans werden hochgeladen, sobald wieder Internet da ist («wird hochgeladen …»).
- **Löschen** löscht das Dokument für alle.

**Zum Testen**
1. Zuerst die Ablage in Supabase einrichten (oben).
2. Pull Request mergen, 1–2 Minuten warten, App schliessen und neu öffnen (Version **0.22.0**, Mehr → unten).
3. Eine Quittung scannen und speichern. In der Ansicht muss stehen «in der Cloud gespeichert ✓».
4. Auf Thadeas Handy: Mehr → Dokumente → das Dokument öffnen.
5. Ein Dokument mit dem Schloss privat speichern: Thadea darf es nicht sehen.
Steht «Die Dokumenten-Ablage ist in Supabase noch nicht eingerichtet», fehlt Schritt 1 (bzw. update-0.22.sql bei privaten Dokumenten). Danach wird automatisch hochgeladen.

## Z) Termine für andere: automatische Einladung (ab Version 0.23.0)
Erfasst du einen Termin in **deinem** Kalender und wählst Thadea dazu, bekommt sie automatisch eine Google-Einladung. Der Termin steht dann auch in ihrem Gmail-Kalender. In der App erscheint er trotzdem nur einmal.

**Einmalig: Google-Funktion in Supabase erneuern (ca. 3 Minuten, am PC einfacher)**
1. supabase.com → euer Projekt → links **Edge Functions** → **google-kalender** → oben **Code**.
2. Links `index.ts` anklicken, rechts alles markieren (Ctrl+A) und mit dem Inhalt von `supabase/functions/google-kalender/index-zum-kopieren.txt` ersetzen (auf GitHub: Datei öffnen → «Raw» bzw. Kopieren-Knopf).
3. **Deploy** klicken. Kein Datenbank-Update nötig. «Verify JWT» bleibt aus.

**Einmalig: Thadeas Gmail-Adresse eintragen**
1. **Mehr → Familie** → Thadea antippen.
2. Bei **Gmail-Adresse** ihre Adresse eintragen → **Speichern**.
3. Ist Thadea später selbst mit Google verbunden, nimmt die App automatisch diese Adresse.

**So geht's**
1. Kalender → **+** → Titel eingeben, bei «Kalender» deinen eigenen wählen.
2. Bei «Wen betrifft es?» **Thadea** antippen. Darunter steht «Thadea bekommt eine Einladung», am Knopf ein ✉️.
3. **Nur für Thadea?** Tippe auch auf deinen eigenen Namen, dann bist du abgewählt. In Google heisst der Termin dann «(Thadea) Zahnarzt» (runde Klammern = du bist nicht dabei). In der App ist er nur in Thadeas Farbe.
4. **Speichern.** Google schickt Thadea die Einladung per Mail, der Termin erscheint in ihrem Kalender.
5. In der Termin-Ansicht steht «Eingeladen: Thadea (offen / zugesagt / abgesagt)».
- Ändern oder löschen kannst nur du (wer eingeladen hat). Thadea kann zu- oder absagen. Bei Änderungen und beim Löschen bekommt sie von Google eine Mitteilung.
- Wählst du Thadea später wieder ab, wird die Einladung zurückgezogen.
- Im Familienkalender gibt es keine Einladungen (den sieht Thadea ja schon).

**Zum Testen**
1. Google-Funktion erneuern (oben), dann Pull Request mergen, 1–2 Minuten warten, App neu öffnen (Version **0.23.0**).
2. Thadeas Gmail-Adresse bei Familie eintragen.
3. Einen Test-Termin nur für Thadea erfassen (dich abwählen). Prüfen: Thadea bekommt ein Mail und sieht den Termin in ihrem Gmail-Kalender.
4. Falls der Termin bei ihr nicht automatisch erscheint: In Google Kalender (Einstellungen → «Einladungen zu meinem Kalender hinzufügen») «Von allen» wählen.

## AA) Einstellungen: Einkaufsliste aus Menüs, Menüleiste (ab Version 0.24.0)
**Einkaufsliste aus Menüs**
1. **Mehr** → **Einstellungen** (ab 0.28.0 eine eigene Seite) → «Einkaufsliste aus Menüs».
2. **Aus** (Standard): Menüs im Wochenplan kommen nicht mehr automatisch in die Einkaufsliste. Was schon drin ist, bleibt.
3. **Ein**: Menüs, die du **ab jetzt** einplanst, kommen mit ihren Zutaten in die Einkaufsliste. Früher eingeplante nicht.
4. **Fragen** (ab 0.25.0): Nach jedem eingeplanten Menü fragt die App «Einkaufsliste ergänzen?». Häkchen weg = nicht kaufen, Name/Menge/Einheit änderbar, «+ Artikel» für Zusätzliches. Dann «… Artikel in die Einkaufsliste» oder «Nein, danke». Diese Artikel bleiben in der Liste, auch wenn du das Menü später wieder aus dem Plan nimmst (dann mit ✕ löschen).
- Die Einstellung gilt für die ganze Familie (auch für Thadea).
- Von Hand erfasste und wiederkehrende Artikel funktionieren immer.

**Menüleiste**
- Neu ist der Standard: Einkauf, ToDo, Start (Mitte), Kalender, Mehr. Notizen findest du unter Mehr.
- Wer die Leiste schon selbst eingerichtet hat, behält sie. Ändern: Mehr → Menüleiste anpassen.

**Zum Testen «Fragen» (0.25.0)**
1. Pull Request mergen, 1–2 Minuten warten, App neu öffnen (Version **0.25.0**).
2. Mehr → Einstellungen → «Einkaufsliste aus Menüs» → **Fragen**.
3. Im Wochenplan ein Menü einplanen → Fenster «Einkaufsliste ergänzen?» erscheint. Eine Menge ändern, einen Artikel abwählen, übernehmen.
4. Einkaufsliste prüfen: geänderte Menge, abgewählter Artikel fehlt, darunter steht das Menü als Herkunft.

**Zum Testen**
1. Pull Request mergen, 1–2 Minuten warten, App neu öffnen (Version **0.24.0**).
2. Mehr → Einstellungen: «Einkaufsliste aus Menüs» steht auf **Aus**. Bisherige Artikel in der Einkaufsliste sind noch da.
3. Im Wochenplan ein Menü einplanen → kommt **nicht** in die Einkaufsliste.
4. Auf **Ein** stellen, noch ein Menü einplanen → dessen Zutaten erscheinen in der Einkaufsliste.

## AB) Android-App (APK) installieren (ab APK 1.0)
> Ab APK 1.3 heisst die App **myFam.** (unter dem Symbol). Der Download-Link und alles andere bleiben gleich.
Die APK ist eine «Hülle» um die bekannte App. Sie lädt die App weiterhin von GitHub, darum kommen normale Updates **automatisch** (wie bisher: mergen, App neu öffnen). Eine neue APK braucht es nur, wenn sich am Android-Teil etwas ändert (z.B. Widgets). Kostet nichts.

**Einmalig: Passwort für die Unterschrift festlegen (am besten am PC, geht auch im Handy-Browser)**
Android installiert Updates nur, wenn jede Version mit dem gleichen Schlüssel unterschrieben ist. Der Schlüssel wird mit deinem Passwort geschützt.
1. Im Browser github.com öffnen → Repository **family-planner** → **Settings** (Zahnrad oben; im Handy-Browser evtl. «Desktop-Version» einschalten).
2. Links **Secrets and variables** → **Actions** → grüner Knopf **New repository secret**.
3. ~~Name: `ANDROID_PASSWORT`~~ **Ab APK 2.0 (21.12.2026) überholt, siehe AO.** Schlüssel und Passwort sind jetzt zwei Geheimnisse `ANDROID_SCHLUESSEL` und `ANDROID_SCHLUESSEL_PASSWORT`.
4. **Add secret**.

**Pull Request mergen**
5. Pull Request öffnen → **Merge pull request** → **Confirm merge**.
6. GitHub baut jetzt die APK (ca. 5 Minuten). Fortschritt: Repository → **Actions** → «Android-App bauen». Grüner Haken = fertig. Roter Kreis = Claude Bescheid geben.
   - Hattest du das Passwort noch nicht eingetragen: nachholen, dann Actions → «Android-App bauen» → **Run workflow** → **Run workflow**.

**APK auf dem Handy installieren (Tobias und Thadea)**
7. Auf dem Handy diesen Link öffnen: https://github.com/leibi-tech/family-planner/releases/download/android/family-planner.apk
8. Herunterladen bestätigen. Fertig geladen → **Öffnen**.
9. Android fragt, ob Chrome Apps installieren darf → **Einstellungen** → **Aus dieser Quelle zulassen** einschalten → zurück → **Installieren**.
10. Warnt Google Play Protect («unbekannte App»): **Weitere Details** → **Trotzdem installieren**. (Normal bei Apps, die nicht aus dem Play Store kommen.)
11. Die App «Family-Planner» öffnen. Beim ersten Start braucht sie Internet. **Neu anmelden** (gleiche E-Mail und gleiches Passwort wie bisher). Deine Daten kommen aus der Cloud.
12. Mehr → Menüleiste und Hell/Dunkel prüfen, falls du sie angepasst hattest: diese Einstellungen gelten pro App und müssen evtl. neu gemacht werden.
13. Läuft alles: die alte Web-App (gleiches Symbol) kannst du vom Startbildschirm entfernen (lange drücken → Deinstallieren bzw. Entfernen). Vorher prüfen, dass alles da ist.

**Bitte ausprobieren und Claude melden**
- Startet die App? Steht oben nichts unter der Uhr/Statusleiste, unten nichts unter der Navigationsleiste?
- Offline: Flugmodus ein, App schliessen und neu öffnen → läuft sie?
- Zurück-Taste von Android: geht sie einen Schritt zurück?
- Foto für Liebesgruss, Dokument scannen (Kamera), Datei wählen.
- Kalender: lädt er die Termine? (Neu mit Google verbinden öffnet Chrome; danach zurück in die App wechseln.)
- Dokument öffnen und **Herunterladen / Teilen**: ab APK 1.1 (App 0.26.0). «Herunterladen» speichert im Ordner **Download** und öffnet die Datei gleich. «Teilen / öffnen mit …» öffnet das Android-Teilen-Fenster (WhatsApp, Mail, Drive …).
- **Zurück-Taste** (ab APK 1.1): schliesst zuerst ein offenes Fenster, dann eine Seite zurück, dann zur Startseite. Auf der Startseite geht die App in den Hintergrund.
- «Teilen» aus einer anderen App an die App geht ab APK 1.4 (siehe AG).

**Update auf APK 1.1 (Zurück-Taste, Herunterladen, Teilen)**
1. Pull Request mergen, ca. 5 Minuten warten (Actions → «Android-App bauen» → grüner Haken).
2. Link von Punkt 7 öffnen, herunterladen, **über die alte drüber installieren** (Aktualisieren).
3. App öffnen, unten bei Mehr: Version **0.26.0**. Zurück-Taste und bei einem Dokument «Herunterladen» und «Teilen» ausprobieren.

**Ab APK 1.2: Hinweis bei neuer Version**
- Gibt es eine neue Android-App, steht auf der **Startseite** «📲 Neue Android-App bereit». **Herunterladen** antippen → Chrome lädt sie → **Öffnen** → **Aktualisieren**. «Später» blendet den Hinweis bis zum nächsten Öffnen der App aus.
- Unten auf jeder Seite steht neben der Version auch die Android-App-Version.
- Normale Updates der App kommen weiterhin von selbst (App schliessen und neu öffnen), dafür gibt es keinen Hinweis.

**Neue APK-Version (nur wenn Claude es sagt)**
- Gleicher Link wie oben (Punkt 7), herunterladen und **über die alte drüber installieren**. Daten und Anmeldung bleiben.

## AC) Einstellungen, Datenschutz, Copyright (ab Version 0.28.0)
- **Mehr → Einstellungen** ist jetzt eine eigene Seite: Menüleiste anpassen, Einkaufsliste aus Menüs, Hell/Dunkel, **Datenschutzerklärung**, Version und Copyright.
- Wie ToDo oder Kalender kannst du «Einstellungen» in der Menüleiste anheften (Einstellungen → Menüleiste anpassen).
- Die Datenschutzerklärung ist nachgeführt (Dokumente, Grüsse, Einladungen, Android-App, neuer Name) und auch offline lesbar. Dieselbe Seite gibt es für Google unter https://leibi-tech.github.io/family-planner/datenschutz.html

**Zum Testen**
1. Mehr → Einstellungen → alles da? Unten «© 2026 Tobias Leibacher».
2. Datenschutzerklärung antippen → Text erscheint. Zurück-Pfeil oben links → wieder Einstellungen.

## AD) Erster Start fragt nach dem Namen (ab Version 0.29.0)
- Wer die App neu installiert, wird nicht mehr mit «Tobias» begrüsst. Ein Fenster fragt «Wie heisst du?». Partner/in und Kinder fügt man danach unter Mehr → Familie dazu.
- Wer einer bestehenden Familie beitreten will (z.B. Thadea auf einem neuen Handy): «Ich trete einer bestehenden Familie bei» → Gemeinsam nutzen → Code eingeben.
- Bei dir und Thadea ändert sich nichts.
- **Wer die App schon installiert hat** (z.B. Kilian): Mehr → Familie → «Tobias» antippen und den eigenen Namen eintragen, die anderen Personen anpassen oder löschen.

**Zum Testen** (geht nur mit einer frischen Installation, z.B. auf einem anderen Handy oder in einem privaten Browser-Fenster unter https://leibi-tech.github.io/family-planner/)
1. App öffnen → Fenster «Willkommen bei myFam.» erscheint.
2. Namen eingeben → «Los geht's» → Startseite begrüsst mit diesem Namen.

## AE) Portionen in den Einstellungen (ab Version 0.30.0)
- **Mehr → Familie** zeigt nur noch die Namen. Antippen: Name, Gmail-Adresse, Löschen.
- Die Portionenfaktoren (× 1.0, × 0.85 …) findest du neu unter **Mehr → Einstellungen → Portionen pro Person**.

**Zum Testen**
1. Mehr → Familie → keine Faktoren mehr sichtbar.
2. Mehr → Einstellungen → Portionen pro Person → Faktoren wie bisher, antippen zum Ändern.

## AF) Datensicherung (ab Version 0.31.0)
Eine Sicherung ist eine Datei mit allen Einträgen und Dokumenten. Am besten einmal im Monat machen und in Google Drive ablegen.

**Sicherung erstellen**
1. Mehr → Einstellungen → **Datensicherung**.
2. **Sicherung erstellen** antippen (mit Internet, damit auch die Dokumente vom anderen Handy dabei sind).
3. **Teilen** → **Drive** wählen → Speichern. Oder **Im Handy speichern** (landet im Ordner «Download»).

**Etwas wurde aus Versehen gelöscht**
1. Mehr → Einstellungen → Datensicherung → **Sicherungsdatei wählen** → die Datei aus Drive oder «Download» wählen.
2. Die App zeigt, was fehlt → **… Einträge zurückholen**.
3. Das Zurückgeholte erscheint auch auf den anderen Handys. Was seither neu dazukam oder geändert wurde, bleibt.

**Umzug (z.B. neue Supabase-Datenbank)**
1. Neue Familie einrichten (Mehr → Familie → Gemeinsam nutzen).
2. Sicherung einlesen wie oben. Alles kommt in die neue Datenbank, Dokumente inklusive.
3. Danach bei Mehr → Familie prüfen, ob du mit deiner Person verknüpft bist.

**Zum Testen**
1. Sicherung erstellen → «Sicherung bereit: … Einträge, … Dokumente».
2. Datei in Drive ablegen. Am PC lässt sie sich wie ein Ordner öffnen (Dokumente als PDF).
3. Sicherungsdatei wählen → «Alles aus dieser Sicherung ist schon in der App».

## F) Meine Daten
- Ohne «Gemeinsam nutzen» liegen die Daten **nur auf deinem Handy**.
- Mit «Gemeinsam nutzen» liegen sie zusätzlich verschlüsselt übertragen in eurer Supabase-Datenbank in Zürich. Nur Konten eures Haushalts sehen sie. Private ToDos sieht nur, wer sie erfasst hat.
- **Kalender:** Die Termine bleiben bei Google. Der Zugangsschlüssel zu Google liegt geschützt in Supabase; die App selbst kann ihn nicht lesen. «Verbindung trennen» löscht ihn und meldet die App bei Google ab.
- **Liebesgrüsse (ab 0.20.0):** liegen wie die anderen Daten in Supabase. Fotos werden vorher verkleinert (ca. 100–200 KB pro Foto).
- **Dokumente (ab 0.21.0):** Die PDFs liegen in eurer Supabase-Ablage in Zürich, nur Konten eures Haushalts kommen daran. Zusätzlich bleibt eine Kopie auf dem Handy, das sie erfasst oder geöffnet hat. Private Dokumente sieht nur, wer sie erfasst hat. Gratis-Kontingent: 1 GB, ein gescanntes Blatt braucht etwa 100–300 KB (also mehrere tausend Seiten).
- ⚠️ Gelöschtes wird auch auf den anderen Handys gelöscht. Darum ab und zu eine **Datensicherung** machen (Abschnitt AF).

## Wenn etwas nicht klappt
Mach ein Foto oder einen Screenshot und schick es Claude.

## AG) «Teilen» an die Android-App (ab APK 1.4 / Version 0.32.0)
Ein PDF oder Foto aus einer anderen App direkt in die Dokumente schicken, z.B. eine Rechnung aus Gmail.

**Installieren**
1. Pull Request mergen, ca. 5 Minuten warten.
2. App öffnen → auf der Startseite «📲 Neue Android-App bereit» → **Herunterladen** → **Öffnen** → **Aktualisieren**.
3. Unten bei Mehr: Android-App **1.4**.

**Zum Testen**
1. Gmail (oder Drive, Galerie, Dateien) öffnen, ein PDF oder Foto → **Teilen** → **myFam.** wählen.
2. PDF: Die App öffnet «Neues Dokument» → Art, Titel ausfüllen → Speichern.
3. Foto: Der Scanner öffnet sich (Ecken prüfen, «Seite übernehmen», «Fertig»).
4. Steht «myFam.» nicht in der Liste: ganz nach rechts wischen bzw. «Mehr» tippen.

## AH) Neuigkeiten (ab Version 0.33.0)
- Kommt in der App etwas Neues dazu, steht einmal eine Karte **«✨ Neu in myFam.»** auf der Startseite. Mit dem runden **✕** ist sie weg, für immer (auf diesem Handy).
- Alles Bisherige kannst du unter **Mehr → Einstellungen → Neuigkeiten** nachlesen.
- Für Kleinigkeiten (z.B. ein Knopf ist grösser) kommt keine Meldung.

**Zum Testen**
1. App neu öffnen → auf der Startseite «Neu in myFam.» mit dem Eintrag «Neuigkeiten».
2. «Alle Neuigkeiten» antippen → Liste aller Neuerungen. Zurück.
3. ✕ antippen → Karte weg. App schliessen und neu öffnen → bleibt weg.

## AJ) Google-ToDos (ab Version 0.35.0, einmalig einrichten)
Deine ToDos aus Google (Google Tasks) erscheinen unter **ToDo → Meine** mit einem blauen **G**. Nur du siehst sie.

**Teil 1 – Google Cloud (am PC, ca. 5 Minuten)**
1. **console.cloud.google.com** öffnen, oben das Projekt **Family-Planner** wählen.
2. Oben im Suchfeld **Google Tasks API** eingeben, öffnen → **Aktivieren**.
3. Im Suchfeld **Google Auth Platform** öffnen → links **Datenzugriff** (Data Access) → **Bereiche hinzufügen oder entfernen** → im Filter `tasks` eingeben → Häkchen bei **…/auth/tasks** → **Aktualisieren** → unten **Speichern**.

**Teil 2 – Supabase (geht auch am Handy)**
4. supabase.com → Projekt **family-planner** → **Edge Functions** → **google-kalender** → **Code**.
5. Datei `supabase/functions/google-kalender/index-zum-kopieren.txt` (auf GitHub, nach dem Mergen) öffnen, alles kopieren, im Editor alles ersetzen → **Deploy**. «Verify JWT» bleibt aus.

**Teil 3 – App**
6. Pull Request mergen, 1–2 Minuten warten, App schliessen und neu öffnen (Version 0.35.0).
7. **ToDo → Meine**: Dort steht «Deine Google-ToDos können hier erscheinen» → **Google neu verbinden** → bei Google **«Aufgaben»** erlauben (alle Häkchen). Deine Kalender-Auswahl bleibt.
8. Zurück in der App (öffnet sich im Kalender): **Schliessen**, dann **ToDo** antippen.

**Zum Testen**
1. Unter «Meine» erscheinen deine Google-ToDos mit **G**, auch auf der Startseite.
2. Eines abhaken → in der Google-App (oder Gmail → Tasks) ist es auch erledigt.
3. Eines antippen, Titel oder Datum ändern → Speichern.
4. **+** → Sichtbarkeit **G Google** → Speichern → erscheint in Google.
5. Thadea sieht deine Google-ToDos nicht. Wenn sie will, kann sie bei sich dasselbe machen (Schritt 7).

**Gut zu wissen**
- Ändern geht nur mit Internet. Ohne Internet siehst du den letzten Stand.
- Neue ToDos, die du direkt in Google erfasst, erscheinen nach spätestens 5 Minuten (oder beim nächsten Öffnen).
- «Erledigte löschen» löscht erledigte Google-ToDos auch in Google.
- Steht bei «Meine» «Google-ToDos sind im Google-Cloud-Projekt noch nicht eingeschaltet»: Schritt 2 fehlt.

## AI) Widget «Termine» (ab APK 1.5 / Version 0.34.0)
Die Termine der nächsten 7 Tage direkt auf dem Startbildschirm.

**Installieren**
1. Pull Request mergen, ca. 5 Minuten warten.
2. App öffnen → auf der Startseite «📲 Neue Android-App bereit» → **Herunterladen** → **Öffnen** → **Aktualisieren**.
3. App einmal öffnen (damit die Termine ans Widget gehen).

**Widget hinzufügen**
1. Auf dem Startbildschirm lange auf eine freie Stelle drücken → **Widgets**.
2. **myFam.** suchen → «Termine (7 Tage)» lange drücken und auf den Startbildschirm ziehen.
3. Grösse anpassen: Widget lange drücken, an den Punkten am Rand ziehen.

**Gut zu wissen**
- Das Widget zeigt den Stand vom letzten Öffnen der App (oben rechts «Stand 13:30»). Neue Termine von Thadea erscheinen, sobald du die App wieder öffnest.
- Einen Termin antippen → Kalender mit diesem Tag. Oben auf «Termine · 7 Tage» → Kalender.

## AK) Widget «ToDos» (ab APK 1.6 / Version 0.36.0)
Deine offenen ToDos und die für alle direkt auf dem Startbildschirm. Nur zum Ansehen.

**Installieren**
1. Pull Request mergen, ca. 5 Minuten warten.
2. App öffnen → auf der Startseite «📲 Neue Android-App bereit» → **Herunterladen** → **Öffnen** → **Aktualisieren**.
3. App einmal öffnen (damit die ToDos ans Widget gehen).

**Widget hinzufügen**
1. Auf dem Startbildschirm lange auf eine freie Stelle drücken → **Widgets**.
2. **myFam.** suchen → «ToDos» lange drücken und auf den Startbildschirm ziehen.
3. Grösse anpassen: Widget lange drücken, an den Punkten am Rand ziehen.

**Gut zu wissen**
- Überfällige stehen zuoberst (rot), dann nach Datum, ohne Datum am Schluss. «alle» = niemandem zugeteilt. «G ·» = Google-ToDo.
- Ein ToDo antippen → es öffnet sich in der App (dort abhaken). Oben auf «ToDos» → ToDo-Seite.
- Das Widget zeigt den Stand vom letzten Öffnen der App (oben rechts «Stand 13:30»). Neue ToDos von Thadea erscheinen, sobald du die App wieder öffnest.

## AL) Claude-Connector (ab Version 0.37.0, einmalig einrichten)
Damit kann Claude (claude.ai und Claude-App auf dem Handy) eure Einkaufsliste, ToDos und Termine ansehen und Neues erfassen, z.B. «Setz Milch auf die Einkaufsliste» oder «Was steht diese Woche an?». Löschen kann Claude nichts. Am PC ist das Einrichten einfacher, geht aber auch im Handy-Browser.

**1. Datenbank ergänzen**
1. supabase.com → Projekt öffnen → links **SQL Editor**.
2. Inhalt von `supabase/update-0.37.sql` (im Repository auf GitHub) hineinkopieren → **Run**. Es muss «Success» erscheinen.

**2. Neue Funktion anlegen**
1. Links **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Name genau: `claude-connector`.
3. Den ganzen Inhalt von `supabase/functions/claude-connector/index-zum-kopieren.txt` einfügen (alles Vorhandene ersetzen) → **Deploy function**.
4. Bei der Funktion → **Details** (bzw. Settings) → **Verify JWT** (oder «Enforce JWT verification») **ausschalten** → speichern.
5. Oben steht die Adresse der Funktion, sie lautet: `https://hkakelobqtbyliszrils.supabase.co/functions/v1/claude-connector`

**3. Pull Request mergen** (wie immer), 1–2 Minuten warten.

**4. In Claude hinzufügen**
1. claude.ai (am PC oder im Handy-Browser) → **Einstellungen** → **Connectors** → **Eigenen Connector hinzufügen** (bzw. «Add custom connector»).
2. Name: `myFam.` · Adresse: `https://hkakelobqtbyliszrils.supabase.co/functions/v1/claude-connector` → **Hinzufügen**.
3. Beim Connector auf **Verbinden** tippen. Es öffnet sich die Seite «myFam. mit Claude verbinden»: mit deinem myFam.-Konto (E-Mail, Passwort) anmelden → **Anmelden und erlauben**.
4. Du landest wieder in Claude, der Connector steht auf «verbunden».
5. Ausprobieren: neuer Chat → «Was steht auf unserer Einkaufsliste?»

**Gut zu wissen**
- Claude handelt in deinem Namen: ToDos sind von dir erfasst, private Einträge von Thadea sieht Claude nicht. Thadea kann den Connector in ihrem eigenen Claude genauso verbinden.
- Änderungen erscheinen auf den Handys beim nächsten Abgleich (App öffnen).
- Trennen: in Claude unter Einstellungen → Connectors → myFam. → Trennen bzw. Entfernen. Änderst du dein myFam.-Passwort, ist die Verbindung ebenfalls weg (neu verbinden).
- **Klappt Schritt 4 nicht** (Fehlermeldung beim Hinzufügen oder Verbinden): mir die Meldung genau schicken (Bildschirmfoto). Ob Claude die Anmeldung unter dieser Adresse findet, liess sich vorher nicht ausprobieren.
- **Update v0.37.1 (freiwillig):** Der Hinweis an Claude ist genauer: Neues erscheint auf den Handys erst beim Öffnen der App. Dafür in Supabase → Edge Functions → claude-connector → Code den Inhalt von `supabase/functions/claude-connector/index-zum-kopieren.txt` neu einfügen → Deploy. Sonst ändert sich nichts.

## AM) Meldungen bei neuen ToDos (ab APK 1.7 / Version 0.38.0, einmalig einrichten)
Teilt dir jemand ein ToDo zu (Thadea oder Claude), kommt eine Meldung aufs Handy. Dafür braucht es einmal ein Firebase-Konto (Google-Dienst für Meldungen, gratis). **Am PC geht das viel einfacher.** Reihenfolge einhalten: zuerst 1–4, dann mergen.

**1. Firebase einrichten**
1. console.firebase.google.com öffnen, mit deinem Google-Konto anmelden.
2. **Projekt erstellen** (bzw. «Create a project») → Name `myFam` → Google Analytics **aus** → **Projekt erstellen**.
3. In der Projektübersicht das **Android-Symbol** antippen («App hinzufügen»).
4. Android-Paketname genau: `ch.leibitech.familyplanner` · App-Spitzname: `myFam.` → **App registrieren**.
5. **google-services.json herunterladen** (Datei 1). Die übrigen Schritte mit **Weiter** überspringen.
6. Oben links Zahnrad → **Projekteinstellungen** → Reiter **Dienstkonten** → **Neuen privaten Schlüssel generieren** → **Schlüssel generieren** (Datei 2, Name ähnlich `myfam-…-firebase-adminsdk-….json`). **Diese Datei ist geheim:** niemandem schicken, nicht in den Chat.
7. Reiter **Cloud Messaging**: Bei «Firebase Cloud Messaging API (V1)» muss **Aktiviert** stehen.

**2. GitHub: Datei 1 hinterlegen** (damit die neue Android-App Meldungen empfangen kann)
1. github.com → Repository family-planner → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
2. Name genau: `GOOGLE_SERVICES_JSON`.
3. Datei 1 (`google-services.json`) mit dem Editor öffnen, **alles** kopieren und bei «Secret» einfügen → **Add secret**.

**3. Supabase: Datenbank ergänzen**
1. supabase.com → Projekt → **SQL Editor** (oben rechts muss «Database» stehen).
2. Inhalt von `supabase/update-0.38.sql` hineinkopieren → **Run** → «Success».

**4. Supabase: Funktion «push» und Datei 2**
1. Links **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Name genau: `push`. Den ganzen Inhalt von `supabase/functions/push/index.ts` einfügen (Vorhandenes ersetzen) → **Deploy function**.
3. Bei der Funktion → **Details** → **Verify JWT** (bzw. «Enforce JWT verification») **ausschalten** → speichern.
4. Links **Edge Functions** → **Secrets** → **Add new secret**: Name `FCM_SERVICE_ACCOUNT`, Wert = **ganzer Inhalt von Datei 2** → **Save**.

**5. Pull Request mergen** (wie immer). Nach ca. 5 Minuten erscheint auf der Startseite «Neue Android-App bereit» → installieren (über die alte drüber).

**6. Ausprobieren**
1. App öffnen → Mehr → Einstellungen → **Benachrichtigungen** → **Meldungen erlauben** → «Zulassen».
2. **Testmeldung schicken** → nach ein paar Sekunden kommt «myFam. Testmeldung».
3. Thadea macht 5 und 6 auf ihrem Handy genauso.
4. Thadea ein ToDo zuteilen → bei ihr kommt «Neues ToDo von Tobias». Antippen öffnet das ToDo.

**Gut zu wissen**
- Keine Meldung bei eigenen ToDos, privaten, Ämtli und wenn sich nur der Text ändert. Kommt eine Person neu zu einem ToDo dazu, bekommt nur sie eine Meldung.
- Jede Person kann «Neues ToDo für mich» unter Benachrichtigungen ausschalten (gilt für ihr Konto).
- Wer sich in der App abmeldet, bekommt auf diesem Handy keine Meldungen mehr.
- Erfasst jemand ein ToDo ohne Internet, kommt die Meldung, sobald das Handy wieder online ist und abgleicht.
- **Klappt es nicht:** Bildschirmfoto von der Seite Benachrichtigungen (mit der Meldung nach «Testmeldung schicken») an mich.

## AN) Meldungen bei neuen Terminen (ab Version 0.39.0)
Erstellt jemand anderes einen Termin, der dich betrifft (in myFam. oder über Claude), kommt eine Meldung aufs Handy. Keine neue Android-App nötig. Voraussetzung: AM ist erledigt.

**1. Zwei Funktionen in Supabase neu einfügen** (geht auch am Handy, am PC einfacher)
1. supabase.com → Projekt → **Edge Functions** → **google-kalender** → **Code**.
2. Den ganzen Inhalt von `supabase/functions/google-kalender/index-zum-kopieren.txt` (auf GitHub, Kopieren-Knopf) einfügen, alles Bisherige ersetzen → **Deploy**. «Verify JWT» bleibt aus.
3. Gleich bei **push**: den ganzen Inhalt von `supabase/functions/push/index.ts` einfügen → **Deploy**. «Verify JWT» bleibt aus.

**2. Pull Request mergen** (wie immer), App schliessen und neu öffnen.

**3. Ausprobieren**
1. Einen Termin für Thadea erstellen (oder im Familienkalender ohne Namen) → bei Thadea kommt «Neuer Termin von Tobias» mit Titel, Tag und Zeit.
2. Unter Einstellungen → Benachrichtigungen gibt es neu «Neuer Termin mit mir» (Ein/Aus).

**Gut zu wissen**
- Wer den Termin erstellt, bekommt keine Meldung. Termine nur für die Kinder lösen keine Meldung aus (die Erinnerung dafür kommt mit dem nächsten Schritt an die Person, die ihn erstellt hat).
- Familienkalender ohne Namen = ganze Familie: alle anderen mit Konto bekommen eine Meldung.
- Termine, die direkt in Google erfasst werden, merkt myFam. nicht (keine Meldung). Google schickt dort wie bisher die Einladungs-Mail.
- Antippen der Meldung öffnet vorerst die Startseite von myFam. (dort stehen die Termine von heute und morgen). Direkt den Tag öffnen kommt mit der nächsten Android-App.
- Nur neue Termine, keine Meldung bei Änderungen.

**Update v0.39.1 – Termine der anderen** (Wunsch Tobias): Erstellt Tobias einen Termin für sich, bekommt Thadea «Neuer Termin: Tobias» (und umgekehrt), damit sie weiss, wer wann weg ist. Nicht bei Terminen nur für die Kinder. Abschaltbar unter Benachrichtigungen → «Termine der anderen». Dafür in Supabase die Funktionen **google-kalender** (`index-zum-kopieren.txt`) und **push** (`index.ts`) nochmals neu einfügen → Deploy, dann mergen.

## AO) Sicherheit: neuer Android-Schlüssel, Einladungscode, Rezept-Import (Version 0.40.0 / APK 2.0, 21.12.2026)
Befunde aus dem Sicherheitscheck vom 18.12.2026. Reihenfolge einhalten: **zuerst 1 und 2, dann mergen.**

**1. Zwei Geheimnisse auf GitHub eintragen** (am PC einfacher)
Die Werte hat Claude erzeugt und in zwei Dateien abgelegt (Pfade stehen in Claudes Antwort). Jeweils den **ganzen** Inhalt kopieren, ohne Leerzeichen davor oder danach.
1. github.com → Repository **family-planner** → **Settings** → links **Secrets and variables** → **Actions**.
2. **New repository secret** → Name `ANDROID_SCHLUESSEL` → Secret: ganzer Inhalt der Datei `ANDROID_SCHLUESSEL.txt` (eine lange Zeile, ca. 5700 Zeichen) → **Add secret**.
3. **New repository secret** → Name `ANDROID_SCHLUESSEL_PASSWORT` → Secret: Inhalt der Datei `ANDROID_SCHLUESSEL_PASSWORT.txt` (40 Zeichen) → **Add secret**.
4. Das Passwort zusätzlich im Passwort-Manager speichern (GitHub zeigt es später nicht mehr an). Die Schlüsseldatei `familyplanner.p12` (gleicher Ordner) sicher aufbewahren, z.B. im Passwort-Manager als Anhang. Ohne sie gehen später keine Updates über die App drüber.
5. Das alte Geheimnis **ANDROID_PASSWORT** löschen (Papierkorb-Symbol daneben). Es wird nicht mehr gebraucht.

**2. Datenbank in Supabase aktualisieren** (geht auch im Handy-Browser)
1. supabase.com → Projekt → **SQL Editor** → **New query**.
2. Den ganzen Inhalt von `supabase/update-0.40.sql` (auf GitHub, Kopieren-Knopf) einfügen → **Run**. Es muss «Success» kommen.
3. Der Einladungscode ist jetzt 12 Zeichen lang. Wer schon Mitglied ist, merkt nichts.

**3. Funktion rezept-import neu einfügen**
1. supabase.com → Projekt → **Edge Functions** → **rezept-import** → **Code**.
2. Den ganzen Inhalt von `supabase/functions/rezept-import/index-zum-kopieren.txt` einfügen, alles Bisherige ersetzen → **Deploy**.

**4. Pull Request mergen** (wie immer). GitHub baut danach die neue Android-App 2.0 (ca. 5 Min., Actions → «Android-App bauen» → grüner Haken). Roter Kreis = Claude Bescheid geben (meist fehlt ein Geheimnis oder es hat ein Leerzeichen zu viel).

**5. Android-App auf beiden Handys neu installieren** (Tobias und Thadea)
Die neue App ist mit einem neuen Schlüssel unterschrieben. Android lässt sie nicht über die alte installieren.
1. Internet an, die alte App einmal öffnen und kurz warten, damit alles abgeglichen ist.
2. Altes myFam.-Symbol lange drücken → **App-Info** → **Deinstallieren**.
3. https://github.com/leibi-tech/family-planner/releases/download/android/family-planner.apk öffnen → herunterladen → **Öffnen** → **Installieren** (evtl. «Trotzdem installieren», wie in AB).
4. App öffnen, **neu anmelden** (gleiche E-Mail und Passwort). Die Daten kommen aus der Cloud.
5. Danach neu einrichten: Benachrichtigungen erlauben (Einstellungen → Benachrichtigungen), Widgets wieder auf den Startbildschirm, Menüleiste und Hell/Dunkel falls angepasst. Google-Kalender bleibt verbunden.
6. Unten bei Mehr: Version **0.40.0**, Android-App **2.0**.

**6. Ausprobieren**
- Familie → «Gemeinsam nutzen» (als Admin): Einladungscode hat 12 Zeichen (in 4er-Gruppen). «Neuen Code erzeugen» geht.
- Bei Thadea (kein Admin) gibt es keinen Code zu sehen und zu ändern (wie bisher).
- Ein Rezept über einen Link importieren (z.B. Fooby, Betty Bossi): geht wie bisher.
- Testmeldung schicken (Einstellungen → Benachrichtigungen) auf beiden Handys.

**Gut zu wissen**
- Die alte Schlüsseldatei ist aus dem Repository entfernt, steht aber noch im alten Verlauf auf GitHub. Darum der ganz neue Schlüssel: der alte wird nicht mehr verwendet.
- Die Werte der neuen Geheimnisse hat nur Claude in seiner Cloud-Sitzung gesehen (dort wird alles nach der Sitzung gelöscht), sie stehen nie im Chat und nie im Repository.

