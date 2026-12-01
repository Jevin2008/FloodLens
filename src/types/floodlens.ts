export type DataProvenance =
  | 'sample_public_domain'
  | 'synthetic_demo'
  | 'imported_file';

export type MediaKind =
  | 'uav_image'
  | 'uav_video'
  | 'satellite_geotiff'
  | 'satellite_image';

export type SensorModality =
  | 'uav_rgb'
  | 'satellite_optical'
  | 'satellite_sar';

export type ImageRole = 'assessment' | 'before' | 'after';

export type AnalysisStatus = 'pending' | 'analyzed' | 'cached' | 'skipped';

export type LocationStatus =
  | 'georeferenced_raster'
  | 'estimated_uav_pinhole'
  | 'approximate_partial_metadata'
  | 'unavailable';

export interface UavTelemetryRow {
  image_id?: string;
  capture_timestamp?: string;
  timestamp_s: number;
  latitude: number;
  longitude: number;
  altitude_m?: number;
  pitch_deg?: number;
  yaw_deg?: number;
  roll_deg?: number;
  fov_deg?: number;
  focal_length_px?: number;
  ground_truth_lat?: number;
  ground_truth_lon?: number;
  note?: string;
}

export interface GeoTiffMetadata {
  width: number;
  height: number;
  bbox: [number, number, number, number]; // [west, south, east, north]
  geographicTypeGeoKey?: number;
  projectedCsTypeGeoKey?: number;
  isUsableWgs84: boolean;
  crsDescription: string;
  previewDataUrl: string;
}

export type LayerRole =
  | 'flood_zone'
  | 'road'
  | 'facility'
  | 'resource'
  | 'ground_truth'
  | 'other';

export interface ClassifiedFeature {
  id: string;
  role: LayerRole;
  name: string;
  geometry: GeoJSON.Geometry;
  properties: Record<string, unknown>;
}

export interface ImportedMapLayers {
  fileName: string;
  provenance: DataProvenance;
  features: ClassifiedFeature[];
  counts: Record<LayerRole, number>;
}

export interface RawDetection {
  id: string;
  imageId: string;
  captureTimestamp: string;
  frameIndex: number;
  timestampS: number;
  sensorModality: SensorModality;
  modelName: string;
  className: string;
  confidence: number;
  bbox: [number, number, number, number]; // [x, y, width, height] in pixels
  imageWidth: number;
  imageHeight: number;
  needsHumanReview: boolean;
}

export interface GeolocatedDetection extends RawDetection {
  sourceType: MediaKind;
  provenance: DataProvenance;
  imageSourceLabel: string;
  locationStatus: LocationStatus;
  locationMethod: string;
  uncertaintyM?: number;
  lat?: number;
  lon?: number;
  locationNote: string;
  droneLat?: number;
  droneLon?: number;
  groundTruthLat?: number;
  groundTruthLon?: number;
  groundTruthErrorM?: number;
  duplicateGroupId: string;
  isPrimaryUnique: boolean;
  mergedImageIds: string[];
}

export interface SampledVideoFrame {
  frameIndex: number;
  timestampS: number;
  dataUrl: string;
  width: number;
  height: number;
}

export interface ImageSceneItem {
  imageId: string;
  fileName: string;
  locationLabel: string;
  sourceAttribution: string;
  captureTimestamp: string;
  mediaKind: MediaKind;
  sensorModality: SensorModality;
  provenance: DataProvenance;
  role: ImageRole;
  pairGroupId?: string;
  imageSrc: string | null;
  videoUrl: string | null;
  videoFrames: SampledVideoFrame[];
  geoTiffMeta: GeoTiffMetadata | null;
  telemetryRows: UavTelemetryRow[];
  telemetryWarnings: string[];
  rawDetections: RawDetection[];
  visionNote: string;
  framesAnalyzed: number;
  analysisStatus: AnalysisStatus;
  analysisSignature?: string;
}

export interface DamageAssessmentResult {
  pairId: string;
  locationLabel: string;
  beforeImageId: string;
  afterImageId: string;
  beforeTimestamp: string;
  afterTimestamp: string;
  sensorModality: SensorModality;
  methodName: string;
  changedAreaPercent: number;
  waterShiftPercent: number;
  objectDeltaSummary: string;
  estimatedImpactTier: 'Minimal' | 'Moderate' | 'Significant';
  confidence: number;
  needsHumanReview: true;
  summary: string;
  diffPreviewDataUrl: string;
}

export type ResourceType = 'boat' | 'response_team' | 'vehicle' | 'supplies';

export interface UserResource {
  id: string;
  name: string;
  type: ResourceType;
  lat: number;
  lon: number;
  available: boolean;
  notes: string;
  source: 'user_entered' | 'geojson_imported' | 'synthetic_demo';
}

export interface ChennaiRouteResult {
  zoneId: string;
  resourceId: string;
  resourceName: string;
  resourceType: ResourceType;
  roadNames: string[];
  pathCoords: Array<[number, number]>; // [lat, lon]
  distanceM: number;
  routeStatus:
    | 'avoiding_blocked_roads'
    | 'estimated_unknown_conditions'
    | 'no_unblocked_route';
  statusNote: string;
}

export interface PriorityZone {
  id: string;
  title: string;
  score: number;
  tier: 'Critical' | 'High' | 'Moderate' | 'Low';
  estimateLabel: string;
  lat?: number;
  lon?: number;
  locationStatus: LocationStatus;
  detectionIds: string[];
  uniqueDetectionIds: string[];
  sourceImageIds: string[];
  classCounts: Record<string, number>;
  personCount: number;
  vehicleOrBoatCount: number;
  insideFloodZone: boolean | null;
  nearestFloodDistanceM: number | null;
  nearestRoadName: string | null;
  nearestRoadCondition: 'flooded_or_blocked' | 'clear_per_layer' | 'unknown';
  nearestRoadDistanceM: number | null;
  nearestFacilityName: string | null;
  nearestFacilityDistanceM: number | null;
  evidence: string[];
  missingInputs: string[];
}

export interface ResponseRecommendation {
  zoneId: string;
  zoneTitle: string;
  priorityTier: PriorityZone['tier'];
  score: number;
  action: string;
  assignedResource: string | null;
  route: ChennaiRouteResult | null;
  rationale: string;
  limitations: string[];
}

export interface PipelineReport {
  generatedAtIso: string;
  scenarioName: string;
  scenarioDescription: string;
  hasValidatedFloodLayer: boolean;
  priorityTerminology: string;
  stage1ObjectDetection: {
    imagesProcessed: number;
    framesAnalyzed: number;
    totalRawDetections: number;
    modelsUsed: string[];
    skippedOrLimitedImages: Array<{ imageId: string; reason: string }>;
    classBreakdown: Record<string, number>;
  };
  stage2DamageAssessment: {
    pairsEvaluated: number;
    results: DamageAssessmentResult[];
    note: string;
  };
  stage3GeospatialAndAccess: {
    uniqueDetectionsCount: number;
    duplicatesMergedCount: number;
    georeferencedCount: number;
    approximateCount: number;
    unavailableCount: number;
    meanPositionalErrorM: number | null;
    measuredErrorCount: number;
    errorStatusText: string;
    roadStatusSource: 'uploaded_or_trusted_layer' | 'unknown';
    zonesEvaluated: number;
    floodZonesLoaded: number;
    roadsLoaded: number;
    facilitiesLoaded: number;
    resourcesAvailable: number;
    missingMapLayers: string[];
    zones: PriorityZone[];
  };
  stage4ResponsePlanning: {
    plannerMode: 'deterministic_rules_no_llm';
    plannerNote: string;
    executiveSummary: string;
    recommendations: ResponseRecommendation[];
  };
}
