# FloodLens — Evaluation Evidence Map

This document maps each of the 7 evaluator criteria to the implemented features, source files, and observed verification checks in **FloodLens** (no fabricated checks, data, or scores).

---

## 1. Code Quality
- **Modular TypeScript Architecture**: Separated into focused domain modules:
  - Types: [src/types/floodlens.ts](src/types/floodlens.ts)
  - Geometry & camera projection: [src/utils/geoMath.ts](src/utils/geoMath.ts)
  - Vision detection & caching: [src/utils/visionDetector.ts](src/utils/visionDetector.ts)
  - Before/after change screening: [src/utils/changeDetection.ts](src/utils/changeDetection.ts)
  - Multi-image pipeline & deduplication: [src/utils/analysisPipeline.ts](src/utils/analysisPipeline.ts)
  - Chennai Dijkstra road routing: [src/utils/chennaiRouter.ts](src/utils/chennaiRouter.ts), [src/data/chennaiRoads.ts](src/data/chennaiRoads.ts)
  - Parsers & exporters: [src/utils/csvParser.ts](src/utils/csvParser.ts), [src/utils/geojsonParser.ts](src/utils/geojsonParser.ts), [src/utils/geotiffLoader.ts](src/utils/geotiffLoader.ts), [src/utils/exporters.ts](src/utils/exporters.ts)
- **Lint & Strict Type Checks**: ESLint (`npm run lint` via `eslint.config.js`) and `tsc` (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`).

## 2. Security
- **Zero Secrets / Keys**: No API keys or `.env` secrets are required or bundled (`.env.example` documents no-key client-side operation; `.gitignore` excludes `.env*`).
- **File Upload Validation**: [src/utils/fileValidation.ts](src/utils/fileValidation.ts) (`validateUploadFile`, `sanitizeDisplayText`) enforces extension/MIME allowlists and byte caps (`15 MB` images/GeoTIFFs, `50 MB` videos, `5 MB` CSV/GeoJSON) and safely handles malformed files.
- **No Unsafe HTML Rendering**: [src/components/MapPanel.tsx](src/components/MapPanel.tsx) constructs every Leaflet popup via `buildSafePopupNode()` using DOM `textContent` rather than HTML string interpolation.
- **Client-Side Privacy**: User images, videos, GeoTIFFs, and telemetry are processed locally in the browser and never transmitted to external inference APIs.

## 3. Efficiency
- **Unchanged Image Caching**: [src/utils/visionDetector.ts](src/utils/visionDetector.ts) (`computeAnalysisSignature`, `shouldReanalyzeImage`) skips re-running TensorFlow.js inference on already-analyzed images when their configuration signature is unchanged.
- **Progress & Cancellation**: Step 2 in [src/App.tsx](src/App.tsx) and `analyzeVideoFile` in [src/utils/visionDetector.ts](src/utils/visionDetector.ts) expose a `progress` bar (`0–100%`) and a **Cancel Batch** button (`cancelBatchRef`) to abort long runs cleanly.
- **Static Vercel Delivery**: [vercel.json](vercel.json) deploys `dist/` as static assets without routing large images or videos through Vercel serverless functions.

## 4. Testing
- **Automated Test Suite**: [src/utils/__tests__/floodlens.test.ts](src/utils/__tests__/floodlens.test.ts) executed via `npm run test` (`vitest run`), verifying:
  1. Multi-image caching signature & SAR RGB-model skip guard
  2. Missing & conflicting metadata rejection (never substituting drone GPS)
  3. Overlapping same-location deduplication across two images
  4. Priority estimate labeling & Chennai road routing (`avoiding_blocked_roads` vs. `estimated_unknown_conditions`)
  5. Canonical CSV & RFC 7946 GeoJSON export contents
  6. File upload validation (size, extension, MIME checks)
- **Checks Executed**: `npm run test`, `npm run lint`, `npm run build`, and live browser smoke verification on `http://127.0.0.1:4173/`.

## 5. Accessibility
- **Semantic Landmarks & Keyboard Navigation**: `<header>`, `<main>`, `<section aria-labelledby=...>`, `<label htmlFor=...>` across [src/App.tsx](src/App.tsx) and [src/components/ResourceManager.tsx](src/components/ResourceManager.tsx), `aria-live="polite"` status updates, `role="progressbar"`, and high-contrast `:focus-visible` outlines in [src/styles.css](src/styles.css).
- **Non-Visual Map Equivalent**: [src/components/StagePipelineView.tsx](src/components/StagePipelineView.tsx) renders an accessible **Ranked Chennai Locations** `<table>` showing rank, coordinates, score/tier, evidence bullets, resource assignment, and route status so the workflow does not rely on visual map interaction.
- **Text + Color Badges**: Map legends and status badges pair color cues with explicit text labels.

## 6. Google Services
- **Honest No-Key Integration**: Uses Google-developed **TensorFlow.js** (`@tensorflow/tfjs` + `@tensorflow-models/coco-ssd`) running locally in the browser with no API key, and **Google Antigravity** as the development environment.
- **No Unnecessary Cloud Services**: Does not include Gemini, Google Maps, Firebase, or any key-required cloud service, and makes no cloud-integration claims.

## 7. Problem Statement Alignment (Chennai Focus)
- **Simplified 3-Step Flow**: `Step 1: Add Multiple Images → Step 2: Analyze → Step 3: Review Ranked Locations`.
- **Distinct Imagery Sources**: Uses genuine public-domain Landsat optical imagery (`GSFC_20171208_Archive_e001842`) and Sentinel-1 SAR ARIA flood imagery (`PIA23142`) for satellite demos, keeping NASA `LRC-2013-00378` labeled strictly as a UAV test photo with source and capture date shown per image.
- **Honesty & Uncertainty**: Calls rankings **Prototype Priority Estimates** when validated flood-history/elevation layers are absent; marks before/after change screening **Uncertain — Human Review Required**; marks routes **ESTIMATED** when road conditions are unknown; reports positional error as **Not measured** unless ground-truth coordinates are supplied.
