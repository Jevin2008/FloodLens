import {
  ClassifiedFeature,
  DataProvenance,
  ImportedMapLayers,
  LayerRole
} from '../types/floodlens';

function classifyFeatureRole(props: Record<string, unknown>, geomType: string): LayerRole {
  const rawType = String(
    props.layer_type ??
      props.role ??
      props.type ??
      props.category ??
      props.kind ??
      ''
  )
    .trim()
    .toLowerCase();

  if (rawType.includes('flood') || rawType.includes('inundat') || rawType.includes('water')) {
    return 'flood_zone';
  }
  if (rawType.includes('road') || rawType.includes('highway') || rawType.includes('route')) {
    return 'road';
  }
  if (
    rawType.includes('facility') ||
    rawType.includes('shelter') ||
    rawType.includes('hospital') ||
    rawType.includes('clinic') ||
    rawType.includes('staging')
  ) {
    return 'facility';
  }
  if (
    rawType.includes('resource') ||
    rawType.includes('boat') ||
    rawType.includes('unit') ||
    rawType.includes('ambulance') ||
    rawType.includes('team')
  ) {
    return 'resource';
  }
  if (rawType.includes('ground_truth') || rawType.includes('reference')) {
    return 'ground_truth';
  }

  // Fallback by geometry and common OSM/GeoJSON property keys
  if (props.highway !== undefined) return 'road';
  if (props.amenity !== undefined) return 'facility';
  if (geomType === 'Polygon' || geomType === 'MultiPolygon') return 'flood_zone';
  if (geomType === 'LineString' || geomType === 'MultiLineString') return 'road';
  return 'other';
}

export function parseMapLayersGeoJson(
  rawText: string,
  fileName: string,
  provenance: DataProvenance
): ImportedMapLayers {
  const parsed = JSON.parse(rawText) as GeoJSON.GeoJSON;
  const rawFeatures: GeoJSON.Feature[] =
    parsed.type === 'FeatureCollection'
      ? parsed.features
      : parsed.type === 'Feature'
        ? [parsed]
        : [{ type: 'Feature', geometry: parsed, properties: {} }];

  const counts: Record<LayerRole, number> = {
    flood_zone: 0,
    road: 0,
    facility: 0,
    resource: 0,
    ground_truth: 0,
    other: 0
  };

  const features: ClassifiedFeature[] = [];
  rawFeatures.forEach((feat, idx) => {
    if (!feat.geometry) return;
    const props = (feat.properties ?? {}) as Record<string, unknown>;
    const role = classifyFeatureRole(props, feat.geometry.type);
    counts[role] += 1;
    const name = String(
      props.name ?? props.title ?? props.label ?? `${role.replace('_', ' ')} #${idx + 1}`
    );
    features.push({
      id: String(feat.id ?? props.id ?? `${role}-${idx + 1}`),
      role,
      name,
      geometry: feat.geometry,
      properties: props
    });
  });

  return {
    fileName,
    provenance,
    features,
    counts
  };
}
