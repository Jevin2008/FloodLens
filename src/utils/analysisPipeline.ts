import {
  ChennaiRouteResult,
  ClassifiedFeature,
  DamageAssessmentResult,
  GeolocatedDetection,
  ImageSceneItem,
  ImportedMapLayers,
  PipelineReport,
  PriorityZone,
  ResponseRecommendation,
  UserResource
} from '../types/floodlens';
import { routeOnChennaiRoads } from './chennaiRouter';
import { matchTelemetryForImageOrTimestamp } from './csvParser';
import {
  distancePointToGeometryM,
  estimateUavGroundPosition,
  geometryRepresentativePoint,
  geotiffPixelToLatLon,
  haversineDistanceM,
  lineGeometryIntersectsPolygon,
  pointInGeoJsonPolygon
} from './geoMath';

function getGroundTruthPoints(
  mapLayers: ImportedMapLayers | null
): Array<{ lat: number; lon: number; name: string }> {
  if (!mapLayers) return [];
  return mapLayers.features
    .filter((f) => f.role === 'ground_truth')
    .map((f) => {
      const pt = geometryRepresentativePoint(f.geometry);
      return pt ? { lat: pt[0], lon: pt[1], name: f.name } : null;
    })
    .filter((x): x is { lat: number; lon: number; name: string } => x !== null);
}

export function geolocateAllImages(params: {
  images: ImageSceneItem[];
  mapLayers: ImportedMapLayers | null;
}): GeolocatedDetection[] {
  const { images, mapLayers } = params;
  const layerGroundTruths = getGroundTruthPoints(mapLayers);
  const results: GeolocatedDetection[] = [];

  for (const img of images) {
    if (img.role === 'before') continue;

    for (const det of img.rawDetections) {
      let droneLat: number | undefined;
      let droneLon: number | undefined;
      let gtLat: number | undefined;
      let gtLon: number | undefined;

      let proj: {
        status: GeolocatedDetection['locationStatus'];
        method: string;
        uncertaintyM?: number;
        lat?: number;
        lon?: number;
        note: string;
      };

      if (img.mediaKind === 'satellite_geotiff') {
        if (!img.geoTiffMeta) {
          proj = {
            status: 'unavailable',
            method: 'geotiff_missing_metadata',
            note: 'GeoTIFF metadata was not parsed; coordinates unavailable.'
          };
        } else {
          const match = matchTelemetryForImageOrTimestamp(
            img.telemetryRows,
            img.imageId,
            det.timestampS
          );
          const tifProj = geotiffPixelToLatLon(
            det.bbox,
            det.imageWidth,
            det.imageHeight,
            img.geoTiffMeta
          );
          if (match.conflictReason) {
            proj = {
              status: 'unavailable',
              method: 'rejected_conflicting_metadata',
              note: `Conflicting location metadata: ${match.conflictReason}`
            };
          } else if (
            match.row &&
            tifProj.lat !== undefined &&
            tifProj.lon !== undefined &&
            haversineDistanceM(
              match.row.latitude,
              match.row.longitude,
              tifProj.lat,
              tifProj.lon
            ) > 2000
          ) {
            proj = {
              status: 'unavailable',
              method: 'conflicting_geotiff_and_csv',
              note: 'Conflicting metadata: GeoTIFF raster bounds and CSV telemetry disagree by > 2 km.'
            };
          } else {
            proj = tifProj;
          }
        }
      } else if (img.mediaKind === 'satellite_image') {
        proj = {
          status: 'unavailable',
          method: 'ungeoreferenced_image',
          note: 'Plain image has no georeferencing bounds. Upload a WGS84 GeoTIFF to map detections.'
        };
      } else {
        const match = matchTelemetryForImageOrTimestamp(
          img.telemetryRows,
          img.imageId,
          det.timestampS
        );
        if (match.row) {
          droneLat = match.row.latitude;
          droneLon = match.row.longitude;
          if (
            match.row.ground_truth_lat !== undefined &&
            match.row.ground_truth_lon !== undefined
          ) {
            gtLat = match.row.ground_truth_lat;
            gtLon = match.row.ground_truth_lon;
          }
        }
        proj = estimateUavGroundPosition(
          det.bbox,
          det.imageWidth,
          det.imageHeight,
          match.row,
          match.conflictReason
        );
      }

      if (
        proj.lat !== undefined &&
        proj.lon !== undefined &&
        (gtLat === undefined || gtLon === undefined) &&
        layerGroundTruths.length > 0
      ) {
        let nearestGt = layerGroundTruths[0];
        let minDist = haversineDistanceM(proj.lat, proj.lon, nearestGt.lat, nearestGt.lon);
        for (let i = 1; i < layerGroundTruths.length; i++) {
          const d = haversineDistanceM(
            proj.lat,
            proj.lon,
            layerGroundTruths[i].lat,
            layerGroundTruths[i].lon
          );
          if (d < minDist) {
            minDist = d;
            nearestGt = layerGroundTruths[i];
          }
        }
        if (minDist <= 500) {
          gtLat = nearestGt.lat;
          gtLon = nearestGt.lon;
        }
      }

      let groundTruthErrorM: number | undefined;
      if (
        proj.lat !== undefined &&
        proj.lon !== undefined &&
        gtLat !== undefined &&
        gtLon !== undefined
      ) {
        groundTruthErrorM = Number(
          haversineDistanceM(proj.lat, proj.lon, gtLat, gtLon).toFixed(2)
        );
      }

      results.push({
        ...det,
        sourceType: img.mediaKind,
        provenance: img.provenance,
        imageSourceLabel: img.sourceAttribution,
        locationStatus: proj.status,
        locationMethod: proj.method,
        uncertaintyM: proj.uncertaintyM,
        lat: proj.lat,
        lon: proj.lon,
        locationNote: proj.note,
        droneLat,
        droneLon,
        groundTruthLat: gtLat,
        groundTruthLon: gtLon,
        groundTruthErrorM,
        duplicateGroupId: det.id,
        isPrimaryUnique: true,
        mergedImageIds: [det.imageId]
      });
    }
  }

  return deduplicateDetectionsAcrossImages(results);
}

export function deduplicateDetectionsAcrossImages(
  detections: GeolocatedDetection[],
  dedupeRadiusM = 25
): GeolocatedDetection[] {
  const sortedIndices = detections
    .map((_, i) => i)
    .sort((a, b) => detections[b].confidence - detections[a].confidence);

  const uniqueRepresentatives: Array<{
    groupId: string;
    className: string;
    lat: number;
    lon: number;
    imageIds: Set<string>;
  }> = [];

  for (const idx of sortedIndices) {
    const det = detections[idx];
    if (det.lat === undefined || det.lon === undefined) {
      det.duplicateGroupId = `uniq-${det.id}`;
      det.isPrimaryUnique = true;
      det.mergedImageIds = [det.imageId];
      continue;
    }

    const match = uniqueRepresentatives.find(
      (rep) =>
        rep.className === det.className &&
        !rep.imageIds.has(det.imageId) &&
        haversineDistanceM(det.lat!, det.lon!, rep.lat, rep.lon) <= dedupeRadiusM
    );

    if (match) {
      match.imageIds.add(det.imageId);
      det.duplicateGroupId = match.groupId;
      det.isPrimaryUnique = false;
    } else {
      const groupId = `uniq-${uniqueRepresentatives.length + 1}`;
      const rep = {
        groupId,
        className: det.className,
        lat: det.lat,
        lon: det.lon,
        imageIds: new Set<string>([det.imageId])
      };
      uniqueRepresentatives.push(rep);
      det.duplicateGroupId = groupId;
      det.isPrimaryUnique = true;
    }
  }

  const groupImages = new Map<string, string[]>();
  for (const rep of uniqueRepresentatives) {
    groupImages.set(rep.groupId, Array.from(rep.imageIds));
  }
  for (const det of detections) {
    det.mergedImageIds = groupImages.get(det.duplicateGroupId) ?? [det.imageId];
  }

  return detections;
}

function tierFromScore(score: number): PriorityZone['tier'] {
  if (score >= 70) return 'Critical';
  if (score >= 45) return 'High';
  if (score >= 25) return 'Moderate';
  return 'Low';
}

function clusterLocatedUniqueDetections(
  locatedUnique: GeolocatedDetection[],
  radiusM = 80
): GeolocatedDetection[][] {
  const clusters: GeolocatedDetection[][] = [];
  for (const det of locatedUnique) {
    if (det.lat === undefined || det.lon === undefined) continue;
    let added = false;
    for (const cluster of clusters) {
      const anchor = cluster[0];
      if (
        anchor.lat !== undefined &&
        anchor.lon !== undefined &&
        haversineDistanceM(det.lat, det.lon, anchor.lat, anchor.lon) <= radiusM
      ) {
        cluster.push(det);
        added = true;
        break;
      }
    }
    if (!added) clusters.push([det]);
  }
  return clusters;
}

function buildPriorityZoneForCluster(
  idx: number,
  uniqueCluster: GeolocatedDetection[],
  allDetections: GeolocatedDetection[],
  floodZones: ClassifiedFeature[],
  roads: ClassifiedFeature[],
  facilities: ClassifiedFeature[],
  estimateLabel: string
): PriorityZone {
  const validCoords = uniqueCluster.filter(
    (d): d is GeolocatedDetection & { lat: number; lon: number } =>
      d.lat !== undefined && d.lon !== undefined
  );
  const avgLat =
    validCoords.reduce((s, d) => s + d.lat, 0) / Math.max(1, validCoords.length);
  const avgLon =
    validCoords.reduce((s, d) => s + d.lon, 0) / Math.max(1, validCoords.length);

  const classCounts: Record<string, number> = {};
  const sourceImageSet = new Set<string>();
  for (const d of uniqueCluster) {
    classCounts[d.className] = (classCounts[d.className] ?? 0) + 1;
    d.mergedImageIds.forEach((id) => sourceImageSet.add(id));
  }

  const groupIds = new Set(uniqueCluster.map((d) => d.duplicateGroupId));
  const rawIdsInCluster = allDetections
    .filter((d) => groupIds.has(d.duplicateGroupId))
    .map((d) => d.id);

  const personCount = classCounts['person'] ?? 0;
  const vehicleOrBoatCount =
    (classCounts['car'] ?? 0) +
    (classCounts['truck'] ?? 0) +
    (classCounts['bus'] ?? 0) +
    (classCounts['boat'] ?? 0) +
    (classCounts['motorcycle'] ?? 0);

  let score = 0;
  const evidence: string[] = [];
  const missingInputs: string[] = [];

  if (personCount > 0) {
    const pts = Math.min(45, 25 + (personCount - 1) * 10);
    score += pts;
    evidence.push(`${personCount} unique person detection(s) (+${pts} pts)`);
  }
  if (vehicleOrBoatCount > 0) {
    const pts = Math.min(20, vehicleOrBoatCount * 10);
    score += pts;
    evidence.push(`${vehicleOrBoatCount} unique vehicle/boat detection(s) (+${pts} pts)`);
  }
  if (personCount === 0 && vehicleOrBoatCount === 0) {
    score += 5;
    evidence.push(
      `Other detected objects (${Object.keys(classCounts).join(', ') || 'none'}) (+5 pts)`
    );
  }

  if (rawIdsInCluster.length > uniqueCluster.length) {
    evidence.push(
      `Deduplicated across overlapping images (${rawIdsInCluster.length} raw → ${uniqueCluster.length} unique)`
    );
  }

  let insideFloodZone: boolean | null = null;
  let nearestFloodDistanceM: number | null = null;
  if (floodZones.length === 0) {
    missingInputs.push('Validated flood extent/elevation layer (none supplied)');
  } else {
    insideFloodZone = floodZones.some((fz) =>
      pointInGeoJsonPolygon(avgLat, avgLon, fz.geometry)
    );
    nearestFloodDistanceM = Math.min(
      ...floodZones.map((fz) => distancePointToGeometryM(avgLat, avgLon, fz.geometry))
    );
    if (insideFloodZone) {
      score += 25;
      evidence.push('Inside supplied flood polygon (+25 pts)');
    } else if (nearestFloodDistanceM <= 150) {
      score += 15;
      evidence.push(
        `Within ${nearestFloodDistanceM.toFixed(0)} m of supplied flood polygon (+15 pts)`
      );
    } else {
      evidence.push(
        `${nearestFloodDistanceM.toFixed(0)} m outside supplied flood polygon (+0 pts)`
      );
    }
  }

  let nearestRoadName: string | null = null;
  let nearestRoadCondition: PriorityZone['nearestRoadCondition'] = 'unknown';
  let nearestRoadDistanceM: number | null = null;
  if (roads.length === 0) {
    missingInputs.push('Uploaded road-status layer (conditions unknown)');
  } else {
    let bestRoad = roads[0];
    let bestDist = distancePointToGeometryM(avgLat, avgLon, bestRoad.geometry);
    for (let i = 1; i < roads.length; i++) {
      const d = distancePointToGeometryM(avgLat, avgLon, roads[i].geometry);
      if (d < bestDist) {
        bestDist = d;
        bestRoad = roads[i];
      }
    }
    nearestRoadName = bestRoad.name;
    nearestRoadDistanceM = Number(bestDist.toFixed(1));
    const roadStatusProp = String(
      bestRoad.properties.status ?? bestRoad.properties.condition ?? ''
    ).toLowerCase();
    const hitsFlood =
      floodZones.length > 0 &&
      floodZones.some((fz) => lineGeometryIntersectsPolygon(bestRoad.geometry, fz.geometry));

    if (
      hitsFlood ||
      roadStatusProp === 'flooded' ||
      roadStatusProp === 'blocked' ||
      roadStatusProp === 'closed'
    ) {
      nearestRoadCondition = 'flooded_or_blocked';
      score += 15;
      evidence.push(
        `Nearest road "${nearestRoadName}" (${nearestRoadDistanceM} m) is flooded/blocked per supplied layer (+15 pts)`
      );
    } else if (floodZones.length > 0 || roadStatusProp === 'clear' || roadStatusProp === 'open') {
      nearestRoadCondition = 'clear_per_layer';
      evidence.push(
        `Nearest road "${nearestRoadName}" (${nearestRoadDistanceM} m) not marked flooded in supplied layer (+0 pts)`
      );
    } else {
      nearestRoadCondition = 'unknown';
      evidence.push(
        `Nearest road "${nearestRoadName}" (${nearestRoadDistanceM} m) condition is UNKNOWN`
      );
    }
  }

  let nearestFacilityName: string | null = null;
  let nearestFacilityDistanceM: number | null = null;
  if (facilities.length === 0) {
    missingInputs.push('Facilities/shelters (no facility layer supplied)');
  } else {
    let bestFac = facilities[0];
    let bestDist = distancePointToGeometryM(avgLat, avgLon, bestFac.geometry);
    for (let i = 1; i < facilities.length; i++) {
      const d = distancePointToGeometryM(avgLat, avgLon, facilities[i].geometry);
      if (d < bestDist) {
        bestDist = d;
        bestFac = facilities[i];
      }
    }
    nearestFacilityName = bestFac.name;
    nearestFacilityDistanceM = Number(bestDist.toFixed(1));
    if (nearestFacilityDistanceM > 1500) {
      score += 10;
      evidence.push(
        `Nearest facility "${nearestFacilityName}" is ${nearestFacilityDistanceM} m away (+10 pts)`
      );
    } else {
      evidence.push(
        `Nearest facility "${nearestFacilityName}" is ${nearestFacilityDistanceM} m away`
      );
    }
  }

  score = Math.min(100, score);

  return {
    id: `zone-${idx + 1}`,
    title: `Priority Location ${idx + 1}`,
    score,
    tier: tierFromScore(score),
    estimateLabel,
    lat: avgLat,
    lon: avgLon,
    locationStatus: uniqueCluster[0].locationStatus,
    detectionIds: rawIdsInCluster,
    uniqueDetectionIds: uniqueCluster.map((d) => d.id),
    sourceImageIds: Array.from(sourceImageSet),
    classCounts,
    personCount,
    vehicleOrBoatCount,
    insideFloodZone,
    nearestFloodDistanceM:
      nearestFloodDistanceM !== null ? Number(nearestFloodDistanceM.toFixed(1)) : null,
    nearestRoadName,
    nearestRoadCondition,
    nearestRoadDistanceM,
    nearestFacilityName,
    nearestFacilityDistanceM,
    evidence,
    missingInputs
  };
}

export function buildPipelineReport(params: {
  scenarioName: string;
  scenarioDescription: string;
  images: ImageSceneItem[];
  damageResults: DamageAssessmentResult[];
  geolocatedDetections: GeolocatedDetection[];
  mapLayers: ImportedMapLayers | null;
  userResources: UserResource[];
}): PipelineReport {
  const {
    scenarioName,
    scenarioDescription,
    images,
    damageResults,
    geolocatedDetections,
    mapLayers,
    userResources
  } = params;

  const uniqueDetections = geolocatedDetections.filter((d) => d.isPrimaryUnique);
  const duplicatesMergedCount = geolocatedDetections.length - uniqueDetections.length;

  const classBreakdown: Record<string, number> = {};
  for (const d of uniqueDetections) {
    classBreakdown[d.className] = (classBreakdown[d.className] ?? 0) + 1;
  }

  const modelsUsed = Array.from(
    new Set(
      images
        .flatMap((img) => img.rawDetections.map((d) => d.modelName))
        .filter(Boolean)
    )
  );
  const skippedOrLimitedImages = images
    .filter((img) => img.sensorModality === 'satellite_sar' || img.rawDetections.length === 0)
    .map((img) => ({ imageId: img.imageId, reason: img.visionNote }));

  const totalFrames = images.reduce((sum, img) => sum + img.framesAnalyzed, 0);

  const georeferencedCount = uniqueDetections.filter(
    (d) =>
      d.locationStatus === 'georeferenced_raster' ||
      d.locationStatus === 'estimated_uav_pinhole'
  ).length;
  const approximateCount = uniqueDetections.filter(
    (d) => d.locationStatus === 'approximate_partial_metadata'
  ).length;
  const unavailableCount = uniqueDetections.filter(
    (d) => d.locationStatus === 'unavailable'
  ).length;

  const errors = uniqueDetections
    .map((d) => d.groundTruthErrorM)
    .filter((e): e is number => e !== undefined && Number.isFinite(e));

  const meanPositionalErrorM =
    errors.length > 0
      ? Number((errors.reduce((a, b) => a + b, 0) / errors.length).toFixed(2))
      : null;

  const errorStatusText =
    meanPositionalErrorM !== null
      ? `${meanPositionalErrorM.toFixed(2)} m mean error across ${errors.length} unique detection(s) vs. supplied ground truth`
      : 'Not measured (no ground-truth coordinates supplied)';

  const features = mapLayers?.features ?? [];
  const floodZones = features.filter((f) => f.role === 'flood_zone');
  const roads = features.filter((f) => f.role === 'road');
  const facilities = features.filter((f) => f.role === 'facility');
  const activeResources = userResources.filter((r) => r.available);

  const hasValidatedFloodLayer =
    Boolean(mapLayers && mapLayers.provenance === 'imported_file' && floodZones.length > 0);
  const priorityTerminology = hasValidatedFloodLayer
    ? 'Priority Estimates (using uploaded flood/GIS layer)'
    : 'Prototype Priority Estimates (no validated flood-history or elevation layer loaded)';

  const hasRoadStatusData =
    floodZones.length > 0 ||
    roads.some(
      (r) =>
        r.properties.status !== undefined ||
        r.properties.condition !== undefined ||
        r.properties.passable !== undefined
    );

  const missingMapLayers: string[] = [];
  if (floodZones.length === 0) missingMapLayers.push('flood_zone polygons');
  if (roads.length === 0) missingMapLayers.push('road status layer');
  if (facilities.length === 0) missingMapLayers.push('facility/shelter points');
  if (activeResources.length === 0) missingMapLayers.push('available response resources');

  const locatedUnique = uniqueDetections.filter(
    (d) => d.lat !== undefined && d.lon !== undefined
  );
  const unlocatedUnique = uniqueDetections.filter(
    (d) => d.lat === undefined || d.lon === undefined
  );

  const clusters = clusterLocatedUniqueDetections(locatedUnique);
  const zones: PriorityZone[] = clusters.map((cluster, idx) =>
    buildPriorityZoneForCluster(
      idx,
      cluster,
      geolocatedDetections,
      floodZones,
      roads,
      facilities,
      priorityTerminology
    )
  );

  if (unlocatedUnique.length > 0) {
    const classCounts: Record<string, number> = {};
    const imgSet = new Set<string>();
    for (const d of unlocatedUnique) {
      classCounts[d.className] = (classCounts[d.className] ?? 0) + 1;
      imgSet.add(d.imageId);
    }
    const personCount = classCounts['person'] ?? 0;
    const vehicleOrBoatCount =
      (classCounts['car'] ?? 0) +
      (classCounts['truck'] ?? 0) +
      (classCounts['bus'] ?? 0) +
      (classCounts['boat'] ?? 0);
    const unlocatedScore = Math.min(50, personCount * 20 + vehicleOrBoatCount * 10);

    zones.push({
      id: 'zone-unlocated',
      title: 'Unlocated Detections (Not Placed on Map)',
      score: unlocatedScore,
      tier: tierFromScore(unlocatedScore),
      estimateLabel: priorityTerminology,
      locationStatus: 'unavailable',
      detectionIds: unlocatedUnique.map((d) => d.id),
      uniqueDetectionIds: unlocatedUnique.map((d) => d.id),
      sourceImageIds: Array.from(imgSet),
      classCounts,
      personCount,
      vehicleOrBoatCount,
      insideFloodZone: null,
      nearestFloodDistanceM: null,
      nearestRoadName: null,
      nearestRoadCondition: 'unknown',
      nearestRoadDistanceM: null,
      nearestFacilityName: null,
      nearestFacilityDistanceM: null,
      evidence: [
        `${unlocatedUnique.length} detection(s) lack valid/non-conflicting coordinates; drone GPS is not substituted.`
      ],
      missingInputs: [
        'Valid, non-conflicting UAV GNSS + camera metadata or WGS84 GeoTIFF bounds'
      ]
    });
  }

  zones.sort((a, b) => b.score - a.score);

  const usedResourceIds = new Set<string>();
  const recommendations: ResponseRecommendation[] = zones.map((zone) => {
    let chosenResource: UserResource | null = null;
    let route: ChennaiRouteResult | null = null;

    if (zone.lat !== undefined && zone.lon !== undefined && activeResources.length > 0) {
      const remaining = activeResources.filter((r) => !usedResourceIds.has(r.id));
      if (remaining.length > 0) {
        const prefersBoat =
          zone.insideFloodZone === true || zone.nearestRoadCondition === 'flooded_or_blocked';

        const scored = remaining
          .map((r) => {
            const d = haversineDistanceM(zone.lat!, zone.lon!, r.lat, r.lon);
            const typeBonus =
              prefersBoat && r.type === 'boat'
                ? -1500
                : !prefersBoat && (r.type === 'response_team' || r.type === 'vehicle')
                  ? -500
                  : 0;
            return { r, d, rank: d + typeBonus };
          })
          .sort((a, b) => a.rank - b.rank);

        chosenResource = scored[0].r;
        usedResourceIds.add(chosenResource.id);

        route = routeOnChennaiRoads({
          zoneId: zone.id,
          targetLat: zone.lat,
          targetLon: zone.lon,
          resource: chosenResource,
          floodZones,
          roadLayerFeatures: roads
        });
      }
    }

    let action: string;
    if (zone.locationStatus === 'unavailable') {
      action =
        'Acquire valid, non-conflicting location/camera metadata before dispatching resources.';
    } else if (zone.insideFloodZone && zone.nearestRoadCondition === 'flooded_or_blocked') {
      action =
        'Dispatch waterborne rescue / boat unit if available; nearest road is marked flooded/blocked.';
    } else if (zone.personCount > 0) {
      action =
        'Dispatch response team to verify person safety and evacuation needs via suggested Chennai corridor.';
    } else {
      action = 'Monitor site and verify access after higher-priority zones.';
    }

    const limitations: string[] = [];
    if (zone.missingInputs.length > 0) {
      limitations.push(`Missing inputs: ${zone.missingInputs.join('; ')}`);
    }
    if (activeResources.length === 0) {
      limitations.push(
        'No available response resources entered, so no unit or Chennai route could be assigned.'
      );
    } else if (!chosenResource && zone.lat !== undefined) {
      limitations.push('All available user resources were already assigned to higher-priority zones.');
    }
    if (route && route.routeStatus === 'estimated_unknown_conditions') {
      limitations.push(route.statusNote);
    }

    return {
      zoneId: zone.id,
      zoneTitle: zone.title,
      priorityTier: zone.tier,
      score: zone.score,
      action,
      assignedResource: chosenResource
        ? `${chosenResource.name} [${chosenResource.type}]`
        : null,
      route,
      rationale: zone.evidence.join(' • '),
      limitations
    };
  });

  const executiveSummary =
    `Processed ${images.length} image(s) (${totalFrames} frame(s)). ` +
    `Stage 1 found ${geolocatedDetections.length} raw detection(s) → deduplicated to ${uniqueDetections.length} unique object(s) (${duplicatesMergedCount} overlap duplicate(s) merged). ` +
    `Stage 2 evaluated ${damageResults.length} before/after pair(s). ` +
    `Stage 3 ranked ${zones.length} ${hasValidatedFloodLayer ? 'priority location(s)' : 'prototype priority estimate(s)'}; road status is ${hasRoadStatusData ? 'from uploaded/trusted layer' : 'UNKNOWN (routes labeled estimated)'}.`;

  return {
    generatedAtIso: new Date().toISOString(),
    scenarioName,
    scenarioDescription,
    hasValidatedFloodLayer,
    priorityTerminology,
    stage1ObjectDetection: {
      imagesProcessed: images.length,
      framesAnalyzed: totalFrames,
      totalRawDetections: geolocatedDetections.length,
      modelsUsed,
      skippedOrLimitedImages,
      classBreakdown
    },
    stage2DamageAssessment: {
      pairsEvaluated: damageResults.length,
      results: damageResults,
      note:
        damageResults.length > 0
          ? 'Before/after comparison estimates visible surface change only; all damage estimates are marked UNCERTAIN and require human review.'
          : 'No before/after image pair was supplied; structural damage was not assessed.'
    },
    stage3GeospatialAndAccess: {
      uniqueDetectionsCount: uniqueDetections.length,
      duplicatesMergedCount,
      georeferencedCount,
      approximateCount,
      unavailableCount,
      meanPositionalErrorM,
      measuredErrorCount: errors.length,
      errorStatusText,
      roadStatusSource: hasRoadStatusData ? 'uploaded_or_trusted_layer' : 'unknown',
      zonesEvaluated: zones.length,
      floodZonesLoaded: floodZones.length,
      roadsLoaded: roads.length,
      facilitiesLoaded: facilities.length,
      resourcesAvailable: activeResources.length,
      missingMapLayers,
      zones
    },
    stage4ResponsePlanning: {
      plannerMode: 'deterministic_rules_no_llm',
      plannerNote:
        'Deterministic rule-based planning over Stage 1–3 outputs, user-entered resources, and mapped Chennai roads. No API key or external LLM is used.',
      executiveSummary,
      recommendations
    }
  };
}
