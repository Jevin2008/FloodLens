# FloodLens — Chennai Flood Assessment & Response Planning Prototype

Built for the **Hack2Skill / PromptWars × TechSpark** challenge using **Google Antigravity** and **TensorFlow.js** (client-side, no API key required).

> **Scope & Honesty Notice**
> - **Prototype only**: FloodLens is an early hackathon prototype, **not** a field-ready emergency system.
> - **Sensor matching**: Runs RGB `COCO-SSD` on color UAV/optical images and **refuses** to run RGB models on Sentinel-1 SAR radar imagery.
> - **Damage & change screening**: Before/after comparisons compute visible pixel/water grid shifts and mark all findings **Uncertain — Human Review Required**.
> - **Priority terminology**: Without a validated uploaded flood-history or elevation layer, ranked locations are labeled **Prototype Priority Estimates** (not flood predictions).
> - **Map context vs. flood data**: OpenStreetMap provides Chennai roads, buildings, waterways, and facilities as map context only—not flood-training data.
> - **Routes & accuracy**: Chennai routes are labeled **ESTIMATED** when road conditions are unknown; mean positional error is reported **only** when ground-truth coordinates are supplied (never claiming a 10 m target without measurement).
> - **Google Services**: Uses client-side **TensorFlow.js** (no API key) and **Google Antigravity** for development; no Gemini, Google Maps, or Firebase keys or cloud APIs are used.

---

## 3-Step Chennai Workflow

1. **Step 1 — Add Multiple Images & Context Layers**
   - Stage multiple UAV photos/videos, Landsat/Sentinel-2 optical GeoTIFFs, or Sentinel-1 SAR images with capture timestamps, image sources, and before/after roles.
   - Optionally attach a UAV metadata CSV and GeoJSON flood/road/facility layers.
   - Includes manual download links to [Copernicus Browser](https://browser.dataspace.copernicus.eu/) and [ISRO Bhuvan Flood Products](https://bhuvan-app1.nrsc.gov.in/disaster/disaster.php?id=flood).
2. **Step 2 — Analyze (With Caching & Cancel)**
   - Click **Analyze Images** to process pending/changed items in-browser while skipping unchanged cached images. Includes a live progress bar and **Cancel Batch** button.
3. **Step 3 — Review Ranked Locations, Routes & Exports**
   - Inspect the accessible **Ranked Chennai Locations** table (usable without the visual map), Leaflet + OpenStreetMap overlays, the 4 cooperating analysis stages, the interactive Chennai **Resource Manager**, and **CSV / GeoJSON / PNG / WebM** exports.

---

## Setup, Tests, Lint & Build

```bash
npm install
npm run dev
```

Verification commands:

```bash
npm run test    # Vitest unit & pipeline tests
npm run lint    # ESLint checks
npm run build   # TypeScript check + Vite production bundle
```

*(In PowerShell with `.ps1` execution disabled, use `npm.cmd run test`, `npm.cmd run lint`, `npm.cmd run build`.)*

---

## Demo Walkthrough

1. Click **Run Demo: Chennai Multi-Location + Sentinel-1 SAR** to evaluate Velachery UAV passes (demonstrating overlap deduplication), a Saidapet Landsat optical GeoTIFF, a Sentinel-1 SAR ARIA reference image, and a synthetic Adyar SAR before/after pair.
2. Click **Test: Missing & Conflicting Metadata** to verify missing camera fields and conflicting GNSS rows remain `unavailable` without drone-GPS substitution.
3. Click **Test: Unknown Roads & No Resources**, then add a boat/team in the **Resource Manager** to verify **ESTIMATED** Chennai road routing.
4. Click **CSV** and **GeoJSON** to export canonical records (`id`, `image_id`, `image_source`, `capture_timestamp`, `sensor_modality`, `model_name`, `class`, `confidence`, `bbox`, `location_status`, `location_method`, `uncertainty_m`, `lat`, `lon`, `duplicate_group_id`, `is_primary_unique`, `needs_human_review`, `ground_truth_error_m`).

---

## Deploy on Vercel

[`vercel.json`](./vercel.json) deploys the static `dist/` folder directly on Vercel with zero serverless image processing and zero environment variables:

1. Push this repository to GitHub (no credentials or `.env` secrets are needed).
2. In Vercel: **Add New Project** → import the GitHub repo.
3. Keep **Framework Preset**: `Vite`, **Build Command**: `npm run build`, **Output Directory**: `dist`.
4. Deploy.

---

## Data Sources, Attributions & Licenses

- **UAV Test Photo**: `public/demo/lrc-water-test.jpg` — NASA Langley Research Center / U.S. Navy (`LRC-2013-00378`, Public Domain).
- **Optical Satellite Sample**: `public/demo/nasa-landsat-optical-sample.jpg` — NASA Goddard Space Flight Center Landsat sample (`GSFC_20171208_Archive_e001842`, Public Domain).
- **Sentinel-1 SAR Flood Sample**: `public/demo/nasa-sentinel1-aria-sample.jpg` — NASA/JPL-Caltech ARIA Product (`PIA23142`, Contains modified Copernicus Sentinel-1 data 2019, Public Domain).
- **Map Tiles & Context**: © OpenStreetMap contributors, rendered with Leaflet (BSD-2-Clause).
- **Libraries**: `@tensorflow/tfjs` & `@tensorflow-models/coco-ssd` (Apache-2.0), `geotiff` (MIT), `papaparse` (MIT), `lucide-react` (ISC), `vitest` (MIT).

See [`EVALUATION_EVIDENCE.md`](./EVALUATION_EVIDENCE.md) for the evaluator checklist mapping.
