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
- Speicherort der verschlüsselten Daten: Google Firebase / Cloud Firestore, Rechenzentrum Frankfurt (europe-west3). Die Anmeldedaten (E-Mail-Adresse) verwaltet Firebase Authentication.
- In diesem Repository liegt nur der Programmcode, keine Vertragsdaten.

**Wichtig:** Wer Passwort **und** Wiederherstellungscode verliert, kann seine Verträge nicht mehr öffnen. Unter **Meine Daten → Sicherung erstellen** lässt sich zusätzlich eine (unverschlüsselte) Sicherungsdatei anlegen.
