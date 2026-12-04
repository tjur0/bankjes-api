## Allebankjes

TypeScript project om bankjes op te halen via een bbox-endpoint en op te slaan in SQLite met SpatiaLite.

## Wat dit project doet

- Haalt data op via:
  - `http://manu-propria.nl/bankjes/map_data.json.php?north=...&east=...&west=...&south=...`
- Verwacht response-type `ApiResponse` met `data.items` als `BenchItem[]`
- Slaat `BenchItem` records op in een SQLite database in de `out/` map, met de datum van vandaag in de naam, bijv. `out/benches-2026-12-04.db` (zo weet je van welke datum de dataset komt)
- Gebruikt SpatiaLite voor `geom` kolom en spatial metadata (QGIS-compatibel)

## Vereisten

- Node.js 22+
- npm
- QGIS (voor `mod_spatialite.dll`)

Getest met:

- `C:\Program Files\QGIS 3.40.4\bin\mod_spatialite.dll`

## Installatie

```powershell
npm install
```

## .env gebruiken (aanrader)

Maak een `.env` bestand in de projectroot met:

```env
SPATIALITE_EXTENSION_PATH=C:\Program Files\QGIS 3.40.4\bin\mod_spatialite.dll
QGIS_BIN_PATH=C:\Program Files\QGIS 3.40.4\bin
API_MAX_CALLS_PER_SECOND=2
API_MAX_SPLIT_DEPTH=40
```

Je kunt starten vanaf `.env.example`:

```powershell
Copy-Item .env.example .env
```

Daarna volstaat:

```powershell
npm run start
```

Het project leest `.env` automatisch in via `dotenv`.

`API_MAX_CALLS_PER_SECOND` bepaalt hoeveel requests per seconde maximaal worden gedaan naar de externe API. Dit helpt rate limiting en onnodige burst-load te voorkomen.

`API_MAX_SPLIT_DEPTH` bepaalt hoe diep de bbox recursief mag splitsen in hele dichte gebieden. Als je een fout krijgt zoals `Max recursion depth reached`, verhoog deze waarde (bijvoorbeeld naar `60` of `80`).

## SpatiaLite instellen (Windows)

Zet deze variabelen in je PowerShell sessie voordat je het project start:

```powershell
$env:SPATIALITE_EXTENSION_PATH="C:\Program Files\QGIS 3.40.4\bin\mod_spatialite.dll"
$env:Path="C:\Program Files\QGIS 3.40.4\bin;" + $env:Path
```

Daarna starten:

```powershell
npm run start
```

Verwacht resultaat:

- Een log met aantal opgehaalde records
- `Inserted or updated <aantal> benches.`

## Waarom ook PATH nodig is

`mod_spatialite.dll` heeft extra DLL dependencies uit de QGIS `bin` map. Zonder PATH-aanvulling kan `better-sqlite3` de extensie niet laden.

Als je `QGIS_BIN_PATH` in `.env` zet, voegt de app dit pad automatisch toe aan PATH tijdens runtime.

## Permanent instellen (optioneel)

Voor toekomstige terminals:

```powershell
setx SPATIALITE_EXTENSION_PATH "C:\Program Files\QGIS 3.40.4\bin\mod_spatialite.dll"
```

Voeg daarnaast `C:\Program Files\QGIS 3.40.4\bin` toe aan je User PATH via Windows Omgevingsvariabelen.

Open daarna een nieuwe terminal.

## QGIS openen

- Open `out/benches-<datum>.db` (bijv. `out/benches-2026-12-04.db`) als SpatiaLite database
- Niet openen als GeoPackage

Als je metadata-fouten krijgt in QGIS, is SpatiaLite meestal niet geladen tijdens het maken van de database.

## Database resetten zonder lock-problemen

Als een `out/benches-<datum>.db` bestand nog gelinkt is in QGIS, kun je het bestand niet verwijderen.

Volg deze volgorde:

1. In QGIS: verwijder de laag uit het project.
2. In QGIS Browser: verbreek de SpatiaLite connectie (unlink/disconnect).
3. Sluit QGIS volledig.
4. Sluit eventueel draaiende Node processen die de database open hebben.
5. Verwijder daarna pas het `out/benches-<datum>.db` bestand.
6. Run opnieuw `npm run start`.

## Scripts

- `npm run build` compileert TypeScript
- `npm run start` draait de importflow
