# Vertragsordner

Eine kleine Web-App, mit der man Verträge, monatliche Fixkosten und Kündigungsfristen im Blick behält und Kündigungsschreiben aus Vorlagen erstellt.

**App öffnen:** https://chris-jacob0467.github.io/Vertragsverwaltung/

## Auf dem iPhone oder iPad installieren
1. Den Link oben in **Safari** öffnen.
2. Auf **Teilen** tippen (Quadrat mit Pfeil nach oben).
3. **„Zum Home-Bildschirm“** wählen und auf **Hinzufügen** tippen.

## Datenschutz & Sicherheit
- Jede Person meldet sich mit eigener E-Mail-Adresse und eigenem Passwort an und sieht nur die eigenen Verträge.
- Alle Verträge werden **auf dem Gerät verschlüsselt** (AES-256-GCM), bevor sie in die Cloud gehen. Der Schlüssel ist mit dem Passwort (PBKDF2, 600.000 Runden) und einem Wiederherstellungscode gesichert. Weder der Betreiber noch Google kann die Inhalte lesen.
- Speicherort der verschlüsselten Daten: Google Firebase / Cloud Firestore, Rechenzentrum Frankfurt (europe-west3). Die Anmeldedaten (E-Mail-Adresse) verwaltet Firebase Authentication (weltweit, auch USA).
- Schriften und Programmteile (Texterkennung, PDF-Leser, Firebase) liegen in der App selbst. Außer GitHub und Firebase wird kein fremder Server aufgerufen.
- In diesem Repository liegt nur der Programmcode, keine Vertragsdaten.

**Wichtig:** Wer Passwort **und** Wiederherstellungscode verliert, kann seine Verträge nicht mehr öffnen. Unter **Meine Daten → Sicherung erstellen** lässt sich zusätzlich eine (unverschlüsselte) Sicherungsdatei anlegen.

## Was sich geändert hat

### 12. Dezember 2026 – Übersicht teilen
- Neuer Knopf **„Übersicht teilen“** unter *Meine Daten* und in der Vertragsliste: erstellt eine **PDF-Übersicht** ausgewählter Kategorien (zum Beispiel nur Versicherungen) mit Beiträgen, Laufzeiten und Kündigungsterminen.
- Man wählt selbst, ob Vertrags-/Kundennummern und Notizen hineinkommen. Fotos werden nie mitgeschickt.
- Die PDF entsteht nur auf dem eigenen Gerät und wird über das Teilen-Menü verschickt, an wen man möchte. Es wird nichts automatisch an andere übertragen.
- **Beispielverträge laden (nur im Vorführkonto):** unter *Meine Daten* (und im leeren Vertragsordner) lassen sich 15 erfundene Verträge zum Ausprobieren oder Vorführen laden und mit einem Tipp wieder löschen.
- **Zweites Konto auf demselben Gerät:** Unter `…/Vertragsverwaltung/?konto=2` läuft die App mit eigener, getrennter Anmeldung, zum Beispiel als Vorführkonto. Als eigenes Symbol zum Home-Bildschirm hinzufügen.

### 10. Dezember 2026 – Freigabe neuer Konten
- **Neue Konten brauchen eine Freigabe:** Nach der Registrierung schickt man mit dem Knopf **„Freigabe anfragen“** eine fertige E-Mail an den Betreiber. Erst nach dem Eintrag in die Freigabeliste kann man Verträge speichern.
- Die Sperre steckt in den **Firestore-Regeln** auf dem Server und lässt sich nicht umgehen. Daten gesperrter Konten bleiben erhalten.
- Schon bei der Registrierung steht ein Hinweis, dass eine Freigabe nötig ist.
- Wer seine Mails im Browser liest, kann die Anfrage mit **„Text kopieren“** in sein Postfach einfügen.
- **Größenbremse:** höchstens 20 Fotos pro Konto, übergroße Einträge lehnt der Server ab.

### 8. Dezember 2026 – Sicherheits-Update
- **PDF-Import abgesichert:** PDF.js auf Version 6.5.438 aktualisiert (behebt u. a. CVE-2024-4367); zusätzlich wird in PDFs kein Code ausgeführt (`isEvalSupported: false`, keine Skripte).
- **Updates kommen sicher an:** Bibliotheken liegen unter Pfaden mit Versionsnummer, alte Zwischenspeicher werden beim Update gelöscht.
- **Keine Klartext-Altdaten mehr:** Unverschlüsselte Kopien aus der ersten App-Version werden entfernt, auch beim Abmelden.
- **„Auf diesem Gerät angemeldet bleiben“:** Nur wenn das beim Anmelden angehakt ist, öffnet sich die App ohne Passwort. Unter *Meine Daten* lässt sich ein Gerät wieder „vergessen“.
- **Content Security Policy:** Die App lädt Programmcode nur noch von sich selbst und verbindet sich nur mit Firebase. Das Einbetten in fremde Webseiten wird verhindert. (GitHub Pages erlaubt keine eigenen HTTP-Header; die Richtlinie steht deshalb im HTML.)

### 7. Dezember 2026
- **Datenschutz & Hinweise:** eigene Seite in der App (Link auf der Anmeldeseite, bei der Registrierung und unter *Meine Daten*).
- **Keine fremden Server mehr:** Schriften und Programmteile liegen in der App, keine Verbindung zu Google Fonts, jsdelivr oder cdnjs.
- **Verträge, die erst in Zukunft beginnen,** zählen erst ab Vertragsbeginn zu den Kosten. Die Übersicht zeigt, was ab wann dazukommt; auf der Karte steht „beginnt am …“.
- **Kategorie ändern** direkt auf der Vertragskarte: Fenster mit allen Kategorien zum Antippen, auch neue Kategorie anlegen.
- **Übersicht:** „Kosten nach Kategorie“ steht oben, die Kündigungsfristen darunter. Beide Bereiche lassen sich am Griff ⠿ verschieben.
- **Kategorie umbenennen:** in der Vertragsliste einer Kategorie; alle Verträge werden mit verschoben.
- **Neue Kategorien:** „Wohnen“ heißt jetzt „Sport“, neu ist „Bank“ mit Unterteilung *Kredit* und *Bankguthaben*.
- **Kosten teilen:** pro Vertrag „Mein Anteil in %“ (z. B. 50 %) und „Geteilt mit“. In allen Summen zählt nur der eigene Anteil.
- **Kategorie wählen:** vorhandene Kategorien als Knöpfe unter dem Feld; bei einer neuen erscheint ein Hinweis.
- **Fotos zum Vertrag:** aufnehmen oder auswählen, Ausschnitt mit verschiebbaren Ecken festlegen, verschlüsselt speichern, ansehen, teilen, löschen.
- **Scan einzelner Felder** (📷 Scan): Foto antippen zum Vergrößern, Rahmen um die Angabe ziehen, Ergebnis prüfen und übernehmen. Barcodes, Logos und Bildrauschen werden herausgefiltert.

### 4. Dezember 2026
- **Police scannen:** Fotos und PDFs werden auf dem Gerät gelesen und die Felder vorausgefüllt.
- **Cloud-Abgleich** zwischen iPhone, iPad und Laptop mit Ende-zu-Ende-Verschlüsselung (Firebase, Frankfurt); eigenes Konto pro Person, Wiederherstellungscode.
- **Eigenständige App** für den Home-Bildschirm, ohne Umweg über Claude.
- Grundfunktionen: Verträge nach Kategorien, Fixkosten, Kündigungsfristen, Kündigungsvorlagen, Sortieren der Kategorien per Drag & Drop, Sicherungsdatei.
