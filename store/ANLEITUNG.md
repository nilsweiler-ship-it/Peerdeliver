# Shlep in die Stores – Testphase (TestFlight + geschlossener Play-Test)

Ziel: In 1–2 Wochen läuft Shlep bei 15–25 Testpersonen auf iPhone und Android, installiert aus den echten Stores.
Öffentlich wird die App erst nach der Antwort der GwG-Anwältin.

Zeitbedarf für dich: rund **3–4 Stunden** verteilt auf 2–3 Sitzungen, plus Wartezeit für die Prüfungen.

Alle Texte zum Einfügen: `store/listing.md` · Datenschutz und Prüfnotiz: `store/privacy-and-review.md` · Bilder: `store/screenshots/`.

---

## 0. Vorbereitung (10 Min.)

1. Den neuen Stand pushen (Render deployt den Server automatisch).
2. **Apple:** https://developer.apple.com/account → *Mitgliedschaftsdetails* → **Entitätstyp**.
   - «Individual» → im Store steht dein Name als Anbieter. Für die Testphase okay.
   - «Organization» → der Firmenname steht im Store.
3. **Google:** https://play.google.com/console → öffnet sich die Console ohne Registrierung, hast du ein Konto. Unter *Einstellungen → Entwicklerkonto → Kontodetails* steht der **Kontotyp**.
   - **Privat** (nach Nov. 2023 erstellt): Google verlangt vor der öffentlichen Version einen geschlossenen Test mit **mindestens 12 Personen während 14 Tagen am Stück**. Genau das machen wir ohnehin.
   - **Organisation:** diese Pflicht entfällt.
   - Kein Konto: registrieren (USD 25, Ausweis-Prüfung, 1–3 Tage). Für eine Firma braucht es eine D-U-N-S-Nummer (bis 30 Tage), darum für jetzt **privat** registrieren.

## 1. Konten für die Prüfung anlegen (5 Min.)

Render → Dienst *shlep-api* → **Shell**:

```bash
npm run review:accounts            # zeigt, was passiert
npm run review:accounts -- --run   # legt die zwei Konten an und zeigt die Passwörter
```

(Falls die Shell im Repo-Stamm startet: zuerst `cd packages/server`.)

Die zwei Passwörter in deinen Passwort-Manager kopieren. Sie kommen gleich in beide Store-Formulare. Bei jedem `--run` entstehen neue Passwörter; die alten gelten dann nicht mehr.

## 2. Live-Schlüssel für Zahlungen in EAS (5 Min.)

Auf dem Mac:

```bash
cd ~/Peerdeliver/packages/app
npx eas-cli@latest env:list --environment production
```

Steht dort **EXPO_PUBLIC_STRIPE_PK** mit einem Wert, der mit `pk_live_` beginnt → fertig. Sonst:

```bash
npx eas-cli@latest env:create --environment production --name EXPO_PUBLIC_STRIPE_PK --visibility plaintext --value <pk_live_… aus dashboard.stripe.com/apikeys>
```

Den Schlüssel nicht in den Chat kopieren. Er ist zwar öffentlich gedacht, aber so bleibt es sauber.

---

## 3. iPhone: TestFlight

### 3a. Bauen und hochladen (20 Min., davon 15 warten)

```bash
cd ~/Peerdeliver/packages/app
npx eas-cli@latest build --platform ios --profile production
npx eas-cli@latest submit --platform ios --latest
```

- `eas submit` fragt beim ersten Mal nach deinem Apple-Login und bietet an, die App in App Store Connect **anzulegen** → Ja. Bundle-ID `ch.shlep.app`, Name «Shlep», Sprache Deutsch.
- Danach braucht Apple 10–30 Min. für die Verarbeitung. Du bekommst ein Mail.
- Danach in App Store Connect → App → *App-Informationen* die **Apple-ID** (Zahl) kopieren und mir schicken; ich trage sie in `eas.json` ein.

### 3b. Selbst testen (sofort, ohne Prüfung)

App Store Connect → **TestFlight** → *Interne Tests* → Gruppe «Team» → dich hinzufügen.
TestFlight-App aufs iPhone, Build installieren, einmal Senden und Mitnehmen durchspielen.

### 3c. Externe Testpersonen (Beta-Prüfung, meist < 24 h)

TestFlight → **Testinformationen** ausfüllen:
- Beta-App-Beschreibung: Beschreibung aus `listing.md` (Deutsch).
- Feedback-E-Mail: hello@shlep.ch
- Marketing-URL / Datenschutz-URL: siehe `listing.md`.
- **Anmeldedaten für die Prüfung:** `review-sender@shlep.ch` + Passwort. Die Notiz aus `privacy-and-review.md` hineinkopieren (sie nennt auch das Fahrerkonto).

TestFlight → *Externe Tests* → **neue Gruppe «Pilot»** → Build hinzufügen → **Zur Prüfung einreichen**.
Nach der Freigabe: in der Gruppe **«Öffentlichen Link aktivieren»**, Höchstzahl z. B. 30. Diesen Link bekommen die Testpersonen.

---

## 4. Android: geschlossener Test

### 4a. App in der Play Console anlegen (10 Min.)

*Alle Apps* → **App erstellen**: Name «Shlep», Standardsprache Deutsch (Schweiz) – de-CH, *App*, *Kostenlos*, Erklärungen bestätigen.

### 4b. Pflichtangaben unter «App-Inhalte» (40–60 Min.)

Links *Richtlinien → App-Inhalte*. Jede Kachel einmal ausfüllen:

| Kachel | Antwort |
|---|---|
| Datenschutzerklärung | `https://shlep.ch/legal?doc=privacy` |
| App-Zugriff | «Alle oder einige Funktionen sind eingeschränkt» → zwei Einträge: Sender und Fahrer mit Passwörtern aus Schritt 1, Notiz aus `privacy-and-review.md` |
| Werbung | Keine Werbung |
| Einstufung des Inhalts | Fragebogen: Kategorie *Alle anderen App-Typen*; Nutzer können interagieren / Inhalte austauschen: **Ja** (Chat); Standort wird geteilt: **Ja**; alles andere Nein |
| Zielgruppe | **18 und älter** (Fahren, Bezahlen) |
| Datensicherheit | Tabelle in `privacy-and-review.md` |
| Finanzfunktionen | «Meine App bietet keine der aufgeführten Finanzfunktionen» (Bezahlen einer Dienstleistung über Stripe zählt nicht dazu) |
| Behörden-App / Gesundheit / Nachrichten | Nein |
| Berechtigungen → Standort im Hintergrund | Text und Video laut `privacy-and-review.md` (Video kannst du nachreichen, wenn die App auf deinem Android läuft) |

### 4c. Store-Eintrag (20 Min.)

*Wachstum → Store-Präsenz → Haupt-Store-Eintrag*:
- Kurz- und Vollbeschreibung aus `listing.md`
- App-Symbol: `store/screenshots/google-play/icon-512.png`
- Vorstellungsgrafik: `feature-graphic-de.png`
- Smartphone-Screenshots: die sieben `de-0*.jpg` aus `store/screenshots/google-play/`
- *Übersetzungen verwalten* → Englisch/Französisch/Italienisch hinzufügen (Texte aus `listing.md`; für EN die `en-*`-Bilder)

### 4d. Bauen und hochladen (20 Min., davon 15 warten)

```bash
npx eas-cli@latest build --platform android --profile production
```

Am Ende zeigt EAS einen Link zur **.aab**-Datei → herunterladen.
Google verlangt, dass die **erste** Version von Hand hochgeladen wird:

*Testen und veröffentlichen → Testen → **Geschlossene Tests*** → Track «Closed testing – Alpha» → *Tester*: **E-Mail-Liste** anlegen («Shlep Pilot», Gmail-Adressen der Testpersonen) → *Länder*: nur **Schweiz** → **Neuer Release** → .aab hochladen → Versionshinweis «Erste Testversion» → *Überprüfen* → **Zur Überprüfung senden** (meist 1–3 Tage, beim ersten Mal manchmal bis 7).

Nach der Freigabe steht unter *Tester* ein **Teilnahme-Link**. Den bekommen die Android-Testpersonen.

Ab der zweiten Version reicht `npx eas-cli@latest submit --platform android --latest`; dafür richten wir später einen Dienstkonto-Schlüssel ein.

---

## 5. Testpersonen (das braucht am meisten Vorlauf)

- **15–25 Personen**, davon mindestens **12 mit Android** (wegen der Google-Regel). Ideal: Leute, die regelmässig zwischen Zürich, Bern, Basel, Winterthur oder Luzern pendeln.
- Android-Testpersonen brauchen ein Google-Konto (Gmail-Adresse für die Liste). iPhone-Testpersonen brauchen nur den TestFlight-Link.
- Die 14 Tage zählen ab dem Moment, in dem die 12. Person **beigetreten** ist. Niemand sollte in dieser Zeit wieder austreten.
- Text zum Einladen: siehe Mail-Entwurf im Chat.

## 6. Nach 14 Tagen (Android) bzw. nach der GwG-Antwort

- Google: *Dashboard* → **Zugriff auf die Produktion beantragen** (Fragen zum Test beantworten: wie viele Tester, welches Feedback, was geändert).
- Apple: Store-Version mit derselben Build einreichen (*App Store → 1.0.0 vorbereiten*, Texte, Screenshots aus `store/screenshots/apple-6.9/`, Datenschutz-Angaben). Prüfung meist 1–2 Tage.
- Öffentlich schalten **erst**, wenn die Anwältin die Zahlungsstruktur bestätigt hat.

---

## Häufige Stolpersteine

- **«Missing compliance» bei TestFlight:** sollte nicht kommen (`ITSAppUsesNonExemptEncryption = false` ist gesetzt). Falls doch: «Keine Verschlüsselung ausser Standard» wählen.
- **Apple lehnt ab wegen Bezahlung ausserhalb von In-App-Kauf:** in der Antwort auf Richtlinie **3.1.3(e)** verweisen (physische Dienstleistung ausserhalb der App).
- **Google lehnt Hintergrund-Standort ab:** Antwort abwarten, nicht neu einreichen. Plan B ist eine Version ohne Hintergrund-Standort – sag mir Bescheid, das ist ein kleiner Umbau.
- **Prüfer kommen nicht weiter, weil die Fahrerkonto-Auszahlung fehlt:** In der Notiz steht, dass die Fahrer-Ansicht ohne Auszahlungs-Einrichtung angeschaut werden kann. Falls Apple darauf besteht, schicke ich dir eine kurze Video-Anleitung zum Anhängen.
