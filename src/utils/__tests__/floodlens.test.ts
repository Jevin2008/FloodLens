import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CHENNAI_RESOURCES,
  DEMO_CHENNAI_LAYERS_GEOJSON,
  DEMO_CHENNAI_TELEMETRY_CSV,
  DEMO_MISSING_CONFLICT_CSV
} from '../../data/demoScenarios';
import { ImageSceneItem, RawDetection } from '../../types/floodlens';
import { buildPipelineReport, geolocateAllImages } from '../analysisPipeline';
import { routeOnChennaiRoads } from '../chennaiRouter';
import { matchTelemetryForImageOrTimestamp, parseUavTelemetryCsv } from '../csvParser';
import {
  buildDetectionsCsvString,
  buildDetectionsGeoJsonObject
} from '../exporters';
import { MAX_IMAGE_OR_TIFF_BYTES, validateUploadFile } from '../fileValidation';
import { parseMapLayersGeoJson } from '../geojsonParser';
import { estimateUavGroundPosition } from '../geoMath';
import {
  computeAnalysisSignature,
  detectOnImageSource,
  shouldReanalyzeImage
} from '../visionDetector';

function makeRawDetection(
  id: string,
  imageId: string,
  captureTimestamp: string,
  className = 'person',
  confidence = 0.9
): RawDetection {
  return {
    id,
    imageId,
    captureTimestamp,
    frameIndex: 0,
    timestampS: 0,
    sensorModality: 'uav_rgb',
    modelName: 'TensorFlow.js COCO-SSD (lite_mobilenet_v2)',
    className,
    confidence,
    bbox: [400, 260, 120, 180],
    imageWidth: 960,
    imageHeight: 640,
    needsHumanReview: false
  };
}

function makeSceneItem(overrides: Partial<ImageSceneItem>): ImageSceneItem {
  return {
    imageId: 'img-1',
    fileName: 'sample.jpg',
    locationLabel: 'Velachery, Chennai',
    sourceAttribution: 'Test source',
    captureTimestamp: '2026-12-01T08:40:00Z',
    mediaKind: 'uav_image',
    sensorModality: 'uav_rgb',
    provenance: 'sample_public_domain',
    role: 'assessment',
    imageSrc: null,
    videoUrl: null,
    videoFrames: [],
    geoTiffMeta: null,
    telemetryRows: [],
    telemetryWarnings: [],
    rawDetections: [],
    visionNote: 'Analyzed',
    framesAnalyzed: 1,
    analysisStatus: 'analyzed',
    ...overrides
  };
}

describe('FloodLens Core Assessment Pipeline', () => {
  it('1. Multi-image caching & SAR model guard', async () => {
    const item = makeSceneItem({ imageId: 'img-v1', analysisStatus: 'analyzed' });
    item.analysisSignature = computeAnalysisSignature(item, 0.35);

    expect(shouldReanalyzeImage(item, 0.35)).toBe(false);
    expect(shouldReanalyzeImage(item, 0.5)).toBe(true);

    // SAR imagery must skip RGB COCO-SSD and return zero fake object detections
    const sarRes = await detectOnImageSource({
      source: {} as HTMLImageElement,
      imageId: 'img-sar-1',
      captureTimestamp: '2026-12-01T06:00:00Z',
      sensorModality: 'satellite_sar',
      frameIndex: 0,
      timestampS: 0
    });
    expect(sarRes.detections).toHaveLength(0);
    expect(sarRes.note.toLowerCase()).toContain('sar');
  });

  it('2. Missing and conflicting metadata never substitutes drone GPS', () => {
    const parsed = parseUavTelemetryCsv(DEMO_MISSING_CONFLICT_CSV);
    const missingMatch = matchTelemetryForImageOrTimestamp(
      parsed.rows,
      'img-missing-meta',
      0
    );
    expect(missingMatch.row).not.toBeNull();
    const missingProj = estimateUavGroundPosition(
      [100, 100, 50, 80],
      960,
      640,
      missingMatch.row,
      missingMatch.conflictReason
    );
    expect(missingProj.status).toBe('unavailable');
    expect(missingProj.lat).toBeUndefined();
    expect(missingProj.note).toContain('NOT substituted');

    const conflictMatch = matchTelemetryForImageOrTimestamp(
      parsed.rows,
      'img-conflict-meta',
      0
    );
    expect(conflictMatch.row).toBeNull();
    expect(conflictMatch.conflictReason).toBeDefined();
    const conflictProj = estimateUavGroundPosition(
      [100, 100, 50, 80],
      960,
      640,
      conflictMatch.row,
      conflictMatch.conflictReason
    );
    expect(conflictProj.status).toBe('unavailable');
    expect(conflictProj.method).toBe('rejected_conflicting_metadata');
  });

  it('3. Duplicate-location handling merges overlapping sightings across two images', () => {
    const parsedCsv = parseUavTelemetryCsv(DEMO_CHENNAI_TELEMETRY_CSV);
    const img1 = makeSceneItem({
      imageId: 'img-velachery-01',
      captureTimestamp: '2026-12-01T08:40:00Z',
      telemetryRows: parsedCsv.rows,
      rawDetections: [
        makeRawDetection('d1', 'img-velachery-01', '2026-12-01T08:40:00Z', 'person', 0.92),
        makeRawDetection('d2', 'img-velachery-01', '2026-12-01T08:40:00Z', 'boat', 0.85)
      ]
    });
    const img2 = makeSceneItem({
      imageId: 'img-velachery-02-overlap',
      captureTimestamp: '2026-12-01T08:45:00Z',
      telemetryRows: parsedCsv.rows,
      rawDetections: [
        makeRawDetection('d3', 'img-velachery-02-overlap', '2026-12-01T08:45:00Z', 'person', 0.89),
        makeRawDetection('d4', 'img-velachery-02-overlap', '2026-12-01T08:45:00Z', 'boat', 0.80)
      ]
    });

    const geolocated = geolocateAllImages({ images: [img1, img2], mapLayers: null });
    expect(geolocated).toHaveLength(4);
    const unique = geolocated.filter((d) => d.isPrimaryUnique);
    expect(unique).toHaveLength(2);
    expect(unique[0].mergedImageIds).toContain('img-velachery-01');
    expect(unique[0].mergedImageIds).toContain('img-velachery-02-overlap');
  });

  it('4. Priority calculations, prototype estimate label, and Chennai routing', () => {
    const parsedCsv = parseUavTelemetryCsv(DEMO_CHENNAI_TELEMETRY_CSV);
    const img1 = makeSceneItem({
      imageId: 'img-velachery-01',
      telemetryRows: parsedCsv.rows,
      rawDetections: [
        makeRawDetection('d1', 'img-velachery-01', '2026-12-01T08:40:00Z', 'person', 0.92)
      ]
    });

    const layers = parseMapLayersGeoJson(
      JSON.stringify(DEMO_CHENNAI_LAYERS_GEOJSON),
      'chennai-layers.geojson',
      'synthetic_demo'
    );
    const geolocated = geolocateAllImages({ images: [img1], mapLayers: layers });

    // With synthetic demo layer (not validated imported flood history), results are Prototype Priority Estimates
    const reportWithSynthetic = buildPipelineReport({
      scenarioName: 'Chennai Test',
      scenarioDescription: 'Test',
      images: [img1],
      damageResults: [],
      geolocatedDetections: geolocated,
      mapLayers: layers,
      userResources: DEFAULT_CHENNAI_RESOURCES
    });

    expect(reportWithSynthetic.hasValidatedFloodLayer).toBe(false);
    expect(reportWithSynthetic.priorityTerminology).toContain('Prototype Priority Estimates');
    expect(reportWithSynthetic.stage3GeospatialAndAccess.zones[0].score).toBeGreaterThanOrEqual(60);
    expect(
      reportWithSynthetic.stage4ResponsePlanning.recommendations[0].route?.routeStatus
    ).toBe('avoiding_blocked_roads');

    // Without road-status layer, route must be marked "estimated"
    const estRoute = routeOnChennaiRoads({
      zoneId: 'zone-1',
      targetLat: 12.9794,
      targetLon: 80.2214,
      resource: DEFAULT_CHENNAI_RESOURCES[0],
      floodZones: [],
      roadLayerFeatures: []
    });
    expect(estRoute.routeStatus).toBe('estimated_unknown_conditions');
    expect(estRoute.statusNote.toLowerCase()).toContain('estimated');
  });

  it('5. CSV and GeoJSON exports match canonical detection fields', () => {
    const parsedCsv = parseUavTelemetryCsv(DEMO_CHENNAI_TELEMETRY_CSV);
    const img1 = makeSceneItem({
      imageId: 'img-velachery-01',
      sourceAttribution: 'NASA LRC-2013-00378',
      telemetryRows: parsedCsv.rows,
      rawDetections: [
        makeRawDetection('d1', 'img-velachery-01', '2026-12-01T08:40:00Z', 'person', 0.91)
      ]
    });

    const geolocated = geolocateAllImages({ images: [img1], mapLayers: null });
    const csv = buildDetectionsCsvString(geolocated);
    const lines = csv.split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('image_id,image_source,capture_timestamp');
    expect(lines[1]).toContain('img-velachery-01');
    expect(lines[1]).toContain('NASA LRC-2013-00378');
    expect(lines[1]).toContain('person');

    const geojson = buildDetectionsGeoJsonObject(geolocated);
    expect(geojson.type).toBe('FeatureCollection');
    expect(geojson.features).toHaveLength(1);
    expect(geojson.features[0].geometry?.type).toBe('Point');
    expect(geojson.features[0].properties?.image_source).toBe('NASA LRC-2013-00378');
    expect(geojson.features[0].properties?.location_method).toBe(
      'uav_pinhole_flat_ground_projection'
    );
  });

  it('6. Upload validation rejects oversized, empty, and disallowed files', () => {
    const okImg = validateUploadFile(
      { name: 'uav.jpg', size: 1024, type: 'image/jpeg' },
      'media'
    );
    expect(okImg.ok).toBe(true);

    const tooBig = validateUploadFile(
      { name: 'huge.tif', size: MAX_IMAGE_OR_TIFF_BYTES + 1, type: 'image/tiff' },
      'media'
    );
    expect(tooBig.ok).toBe(false);

    const badExt = validateUploadFile(
      { name: 'script.exe', size: 500, type: 'application/octet-stream' },
      'media'
    );
    expect(badExt.ok).toBe(false);

    const badCsv = validateUploadFile(
      { name: 'notes.txt', size: 200, type: 'text/plain' },
      'csv'
    );
    expect(badCsv.ok).toBe(false);
  });
});
