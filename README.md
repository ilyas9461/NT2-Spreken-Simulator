# NT2-Spreken-Simulator

# 🇳🇱 Staatsexamen NT2 Programma I (B1) – Spreken Simulator & AI Examinator

Een interactieve, lokale webapplicatie om te oefenen voor het **Staatsexamen NT2 Programma I (ERK-niveau B1) – Onderdeel Spreken (DUO / CvTE)**.

De simulator bootst het echte DUO-computerexamen na (inclusief hardop uitgesproken vraag van de gesprekspartner, voorbereidingstijd, officiële examen-pieptoon en spreektijdteller) en gebruikt **Google Gemini Multimodal AI** om je ingesproken audio direct te beluisteren, transcriberen en beoordelen op de 4 officiële B1-criteria.

---

## ✨ Belangrijkste Functionaliteiten

### Voor Kandidaten / Gebruikers
- **487 Echte Oefen- & Examenopdrachten**: Geordend per bestand/categorie (`Staatsexamen 2023`, `Staatsexamen 2024`, `Staatsexamen 2025`, `Ad appel`, `Oefenen B1`) en eigen opdrachten. De huidige dataset bevat **254 opdrachten met illustraties** en in totaal **354 uitgesneden PNG-afbeeldingen**.
- **Realistische DUO Examen-flow**:
  1. Lees de *Situatie* en *Uw opdracht*.
  2. De gesprekspartner spreekt de vraag hardop uit via Nederlandse Text-to-Speech (TTS).
  3. Aftellende voorbereidingstijd (5 sec voor Deel 1, 15 sec voor Deel 2).
  4. Korte examen-pieptoon waarna de microfoonopname automatisch start.
  5. Aftellende spreektijd (20 sec voor Deel 1, 30 sec voor Deel 2) met live microfoon-volumemeter.
- **Directe B1 AI-Beoordeling**:
  - Letterlijke transcriptie van wat je hebt gezegd.
  - Eindcijfer (1–10) en oordeel (*Voldoende (B1 behaald)*, *Twijfelachtig*, of *Onvoldoende*).
  - Scores (1–5) en gerichte feedback op de 4 DUO-criteria:
    1. *Inhoud & Taakuitvoering*
    2. *Grammatica & Zinsbouw*
    3. *Woordenschat & Register*
    4. *Uitspraak & Vloeiendheid*
  - Sterke punten, verbeterpunten én een natuurlijk verbeterd B1-voorbeeldantwoord op basis van jouw eigen poging.
- **Voortgang Dashboard & Lokale Audio-opslag**:
  - Elke opname wordt lokaal opgeslagen in `server/recordings/` (bijv. `/recordings/opdracht_12_20261116_151022.webm`).
  - Alle beoordelingen worden gekoppeld aan de opdracht opgeslagen in `server/data/resultaten.json`.
  - Bekijk op het **Voortgang Dashboard** je voortgang per bestand/categorie, je gemiddelde score en luister al je eerdere opnames terug.
- **Zelf Opdrachten & Categorieën Toevoegen/Bewerken**:
  - Klik op **+ Nieuw** of **Bewerken** om eigen spreekopdrachten en plaatjes toe te voegen onder een bestaande of zelfgekozen categorie.

---

## 🚀 Snel Starten (Voor Gebruikers)

### 1. Vereisten
- [Node.js](https://nodejs.org/) (versie 20.9 of hoger)
- Een moderne browser (Chrome, Edge, Brave of Safari) met een werkende microfoon
- Een gratis **Google Gemini API-sleutel** (aan te maken via [Google AI Studio](https://aistudio.google.com/app/apikey))

### 2. Installatie & Opstarten
Open een terminal in de projectmap en voer uit:

```bash
# 1. Installeer alle benodigde pakketten
npm ci

# 2. Maak in de projectmap een bestand .env.local met:
# GEMINI_API_KEY=jouw_api_key
# Gebruik geen VITE_-prefix; die kan een sleutel in de browserbundle plaatsen.

# 3. Start de lokale ontwikkelserver (inclusief lokale Node.js backend)
npm run dev
```

Open vervolgens de getoonde URL in je browser (standaard `http://localhost:5173`).
`.env.local` wordt door Git genegeerd. Deel dit bestand niet en herstart de server nadat je de sleutel hebt aangepast.

### 3. API-sleutel Instellen
De Gemini API-sleutel wordt alleen door de lokale backend gelezen uit `.env.local` en wordt niet naar de browser gestuurd. Klik op **Instellingen** om de configuratiestatus te controleren, een Gemini-model te kiezen en je favoriete Nederlandse Text-to-Speech stem en spreeksnelheid in te stellen.

### 4. Draagbare Windows-versie bouwen
Op de bouwcomputer zijn Windows, PowerShell en Node.js 22.12 of hoger nodig. Voer het script handmatig uit vanuit de projectmap:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-portable.ps1
```

Het script maakt een ZIP in `release/` met een Electron-app voor Windows x64; Node.js hoeft niet op de doelcomputer geïnstalleerd te zijn. Pak de ZIP uit in een schrijfbare map en start `NT2 Spreken Simulator.exe`. Maak voor Gemini handmatig een `.env.local` naast de EXE met `GEMINI_API_KEY=jouw_api_key`. De sleutel wordt niet in de ZIP opgenomen. Opnames, voortgang en opdrachten worden naast de app opgeslagen in `NT2-Spreken-Simulator-Data/`.

---

## 🛠️ Architectuur & Informatie voor Ontwikkelaars

### Projectstructuur

```text
NT2-Spreken-Simulator/
├── electron/
│   └── main.cjs                   # Electron-startpunt met lokale Vite-backend
├── pdfs/                          # Bron-PDF's met NT2 B1 Spreken examenboekjes & oefensets
├── public/
│   └── images/                    # Uitgesneden PNG-illustraties bij de opdrachten (/images/*.png)
├── server/
│   ├── apiPlugin.ts               # Lokale Node.js REST-API (geïntegreerd als Vite-middleware)
│   ├── geminiEvaluator.ts         # Gemini-aanroepen aan serverzijde; API-sleutel blijft buiten de client
│   ├── data/
│   │   ├── resultaten.json        # Persistente JSON-opslag van oefenpogingen & AI-scores
│   │   └── examens.json           # Persistente JSON-opslag van afgelegde 16-vraagsexamens
│   └── recordings/                # Opgeslagen audiobestanden (opdracht_<id>_<timestamp>.webm)
├── src/
│   ├── components/
│   │   ├── EditOpdrachtModal.tsx  # Modal voor het toevoegen/bewerken van opdrachten & categorieën
│   │   ├── FeedbackCard.tsx       # Weergave van het officiële B1-beoordelingsrapport
│   │   ├── ProgressDashboard.tsx  # Dashboard met statistieken, categorie-voortgang & audiospelers
│   │   └── SettingsModal.tsx      # Gemini-status, modelkeuze, TTS-stem & JSON import/export
│   ├── data/
│   │   └── opdrachten.json        # Dataset met alle 487 unieke NT2 B1 spreekopdrachten
│   ├── services/
│   │   ├── backendService.ts      # Frontend client voor de lokale Node.js API (/api/*)
│   │   ├── geminiService.ts       # Clientproxy naar de Gemini-backend
│   │   └── ttsService.ts          # Web Speech API (NL stemmen) & Web Audio API (examen-pieptoon)
│   ├── App.tsx                    # Hoofdapplicatie, examen-statemachine & zijbalk-navigatie
│   ├── types.ts                   # TypeScript interfaces (Opdracht, BeoordelingResultaat, OefenPoging)
│   └── main.tsx                   # React entry point
├── extract_pdfs.mjs               # Script om nieuwe PDF's in ./pdfs te converteren naar opdrachten.json
├── scripts/
│   └── build-portable.ps1         # Handmatig Windows portable-pakket bouwen
├── .portable-build/               # Tijdelijke Electron-backendbundel (niet in Git)
├── vite.config.ts                 # Vite-configuratie inclusief nt2BackendPlugin()
└── package.json
```

### Lokale Backend API (`server/apiPlugin.ts`)
De backend draait automatisch mee binnen hetzelfde proces als `npm run dev` en `npm run preview` via een Vite Server Middleware-plugin. Er is dus geen aparte backend-terminal nodig.
Deze backend is bedoeld voor lokaal gebruik. Stel de server niet publiek beschikbaar zonder passende authenticatie en rate limiting.

| Methode | Endpoint | Beschrijving |
| :--- | :--- | :--- |
| `GET` | `/api/gemini/status` | Controleert of de server een Gemini API-sleutel heeft; retourneert nooit de sleutel. |
| `POST` | `/api/gemini/evaluate` | Stuurt audio naar Gemini via de server; de API-sleutel wordt niet naar de client gestuurd. |
| `GET` | `/api/progress` | Haalt alle opgeslagen pogingen en beoordelingen op uit `server/data/resultaten.json`. |
| `POST` | `/api/recordings` | Ontvangt base64-audio, slaat deze op als `.webm`/`.mp3` in `server/recordings/` en maakt een poging-record aan met `audioPad` (`/recordings/opdracht_<id>_<datum>.webm`). |
| `PUT` | `/api/progress/:id` | Koppelt of werkt het Gemini `BeoordelingResultaat` bij voor een specifieke poging. |
| `DELETE` | `/api/progress/:id` | Verwijdert een poging uit `resultaten.json` én verwijdert het bijbehorende audiobestand uit `server/recordings/`. |
| `GET` | `/recordings/:file` | Streamt een opgeslagen audiobestand vanuit `server/recordings/` (met `Accept-Ranges` ondersteuning). |
| `POST` | `/api/opdrachten` | Slaat wijzigingen of nieuw aangemaakte opdrachten direct op in `src/data/opdrachten.json`. |
| `GET` | `/api/exams` | Haalt alle afgelegde 16-vraagsexamens op uit `server/data/examens.json`. |
| `POST` | `/api/exams` | Slaat of werkt een compleet afgelegd examen bij. |
| `DELETE` | `/api/exams/:id` | Verwijdert een afgelegd examen uit `server/data/examens.json`. |

### Gemini Audio-evaluatie & Model-fallback (`src/services/geminiService.ts`)
- Opnames worden met de `MediaRecorder` vastgelegd op een spraak-geoptimaliseerde bitrate (`32 kbps` WebM/Opus of MP4), zodat de upload razendsnel is.
- Om de wachttijd te minimaliseren stuurt `geminiService.ts` standaard `thinkingConfig: { thinkingBudget: 0 }` mee.
- Mocht een model tijdelijk overbelast zijn (`503 High Demand`) of tegen een gratis rate-limit (`429 Quota Exceeded`) aanlopen, dan schakelt de service automatisch en transparant door naar een lijst van ondersteunde fallback-modellen (`gemini-3.6-flash`, `gemini-3.5-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-4-hydrogen`, `gemini-3.8-flash`).

### Nieuwe PDF-opgavenboekjes Extraheren (`extract_pdfs.mjs`)
Wil je in de toekomst extra PDF-oefenboeken toevoegen?
1. Plaats de PDF-bestanden in de map `./pdfs`.
2. Draai het extractiescript:
   ```bash
   GEMINI_API_KEY="jouw_api_key" node extract_pdfs.mjs
   ```
3. Het script rendert alle pagina's, extraheert de teksten en snijdt de bijbehorende tekeningen automatisch uit naar `./public/images/` met `sharp`, waarna alle unieke opdrachten worden bijgewerkt in `./src/data/opdrachten.json`.

### Beschikbare NPM Scripts
- `npm run dev` — Start de Vite ontwikkelserver + lokale Node.js backend.
- `npm run build` — Controleert TypeScript-types (`tsc -b`) en bouwt de productiebundel in `./dist`.
- `npm run preview` — Draait de gebouwde productiebundel lokaal (inclusief de lokale backend-middleware).
