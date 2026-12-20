# Shlep – Datenschutz-Angaben und Hinweise für die Prüfung

## Apple: App-Datenschutz («Privacy Nutrition Label»)

App Store Connect → App → **App-Datenschutz** → «Daten erfassen: Ja».
Für **jede** Kategorie unten: *Mit der Identität verknüpft: Ja* · *Für Tracking verwendet: Nein*.
Shlep betreibt **kein Tracking** (keine Werbung, kein Analytics-SDK, kein Datenhandel).

| Apple-Kategorie | Datentyp | Zweck (Apple-Auswahl) |
|---|---|---|
| Kontaktinformationen | Name, E-Mail-Adresse, Telefonnummer | App-Funktionalität |
| Kontaktinformationen | Physische Adresse (Abhol-/Lieferadresse) | App-Funktionalität |
| Standort | Genauer Standort | App-Funktionalität (Live-Verfolgung während einer Lieferung) |
| Finanzinformationen | Zahlungsinformationen | App-Funktionalität (Abwicklung durch Stripe; Shlep sieht keine Kartennummern) |
| Benutzerinhalte | Andere Benutzerinhalte (Chatnachrichten, Paketbeschreibung, Bewertungen) | App-Funktionalität |
| Kennungen | Benutzer-ID | App-Funktionalität |
| Sonstige Daten | Ausweisdaten zur Identitätsprüfung (bei fahrenden Personen, über Stripe Identity) | App-Funktionalität, Betrugsprävention/Sicherheit |

Nicht erfasst: Kontakte, Fotos, Browserverlauf, Suchverlauf, Gesundheit, Diagnosedaten, Nutzungsdaten für Analysen, Werbedaten.

Fahrzeugkennzeichen: unter «Sonstige Daten» mitzählen (App-Funktionalität).

## Google Play: Datensicherheit («Data safety»)

Play Console → App-Inhalte → **Datensicherheit**.

- Erhebt oder teilt die App Nutzerdaten? **Ja**
- Werden alle Daten bei der Übertragung verschlüsselt? **Ja** (HTTPS)
- Können Nutzer das Löschen ihrer Daten anfordern? **Ja** – in der App: Profil → Konto löschen. Web-Link zum Löschen: https://shlep.ch/kontakt (Google verlangt zusätzlich eine URL)

| Datentyp | Erhoben | Geteilt* | Optional? | Zweck |
|---|---|---|---|---|
| Name | Ja | Nein | Pflicht | App-Funktionen, Kontoverwaltung |
| E-Mail-Adresse | Ja | Nein | Pflicht | App-Funktionen, Kontoverwaltung, Kommunikation |
| Telefonnummer | Ja | Nein | Pflicht für fahrende Personen | App-Funktionen, Betrugsprävention |
| Adresse | Ja | Nein | Pflicht | App-Funktionen |
| Genauer Standort | Ja | Nein | Optional | App-Funktionen |
| Zahlungsinformationen (Kauf-/Zahlungsverlauf) | Ja | Nein | Pflicht beim Senden | App-Funktionen |
| Nachrichten in der App | Ja | Nein | Optional | App-Funktionen |
| Andere nutzergenerierte Inhalte (Bewertungen, Paketbeschreibung) | Ja | Nein | Pflicht | App-Funktionen |
| Nutzer-IDs | Ja | Nein | Pflicht | App-Funktionen, Kontoverwaltung |
| Ausweisdokument (über Stripe) | Ja | Nein | Pflicht für fahrende Personen | Betrugsprävention, Sicherheit |

\* «Geteilt» meint im Sinne von Google die Weitergabe an Dritte *für deren eigene Zwecke*. Stripe, Twilio und Render handeln als Auftragsverarbeiter von Shlep – das gilt laut Google **nicht** als Teilen.

### Standort im Hintergrund (nur Android)

Google prüft das separat (App-Inhalte → **Berechtigungen für sensible Daten → Standort**).

- Funktion: «Live-Verfolgung einer laufenden Lieferung, damit die sendende Person sieht, wo ihr Paket ist.»
- Warum im Hintergrund: «Fahrende Personen haben während der Fahrt die App nicht im Vordergrund (Navigation läuft, Bildschirm gesperrt). Die Erfassung läuft nur, solange die fahrende Person eine angenommene Lieferung hat, und endet automatisch bei der Übergabe.»
- **Video** (verlangt, max. 30 s, YouTube nicht gelistet): 1) Lieferung annehmen → 2) In-App-Hinweis «Standort auch im Hintergrund teilen?» → «Weiter» → 3) System-Dialog «Immer zulassen» → 4) Benachrichtigung «Shlep — Lieferung aktiv» während der Fahrt → 5) Lieferung abschliessen, Benachrichtigung verschwindet. Mit dem Handy-Bildschirmrekorder aufnehmen.

Wenn diese Prüfung hängen bleibt: Für den geschlossenen Test genügt es, die Erklärung einzureichen. Für die öffentliche Version entscheidet Google; im schlimmsten Fall bauen wir v1 ohne Hintergrund-Standort (Verfolgung nur bei offener App).

## Hinweise für die Prüfung (Apple «App Review Information» / Google «App-Zugriff»)

Anmeldung erforderlich: **Ja**. Zwei Konten (Passwörter erzeugt `npm run review:accounts -- --run` auf dem Server, siehe Anleitung):

- Senden: `review-sender@shlep.ch`
- Fahren: `review-driver@shlep.ch`

Notiz (Englisch einfügen):

> Shlep is a peer-to-peer parcel delivery app for Switzerland: people sending a parcel are matched with private drivers already travelling that route.
>
> Two demo accounts are provided. The driver account is pre-verified, because real drivers verify their identity with a Swiss ID through Stripe Identity and their phone number with a Swiss SMS code, which reviewers cannot do.
>
> To try the main flow: sign in as review-sender, tap "Create Delivery Request" and fill in a parcel between two Swiss addresses (e.g. Zürich HB → Bern Bahnhof). Payment uses Stripe (card or TWINT) for a real-world physical service delivered outside the app, which is why no in-app purchase is used (guideline 3.1.3(e)). If you complete a payment, it will be refunded in full. Then sign in as review-driver to see the delivery under "Available Deliveries" or publish a route under "Publish Route".
>
> Accepting a delivery as a driver additionally requires connecting a Swiss bank account for payouts (Stripe Connect onboarding). The review driver account can browse available deliveries, view their details and publish routes without it.
>
> Location: drivers share their location only during an active delivery so the sender can follow the parcel; "Always" permission is requested after an in-app explanation, only once the driver has an accepted delivery, and tracking stops when it is handed over.
>
> Account deletion: Profile → Delete account.
>
> Contact: hello@shlep.ch

Apple: Kontakt-Telefonnummer und Name im selben Formular angeben.
