import { GeoTiffMetadata, LocationStatus, UavTelemetryRow } from '../types/floodlens';

const EARTH_RADIUS_M = 6371000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceM(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

function toLocalMeters(
  lat: number,
  lon: number,
  originLat: number,
  originLon: number
): [number, number] {
  const latRad = toRad(originLat);
  const east = toRad(lon - originLon) * EARTH_RADIUS_M * Math.cos(latRad);
  const north = toRad(lat - originLat) * EARTH_RADIUS_M;
  return [east, north];
}

function pointInRing(lon: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-15) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointInGeoJsonPolygon(
  lat: number,
  lon: number,
  geometry: GeoJSON.Geometry
): boolean {
  if (geometry.type === 'Polygon') {
    const [outer, ...holes] = geometry.coordinates;
    if (!outer || !pointInRing(lon, lat, outer)) return false;
    return !holes.some((hole) => pointInRing(lon, lat, hole));
  }
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates.some((poly) => {
      const [outer, ...holes] = poly;
      if (!outer || !pointInRing(lon, lat, outer)) return false;
      return !holes.some((hole) => pointInRing(lon, lat, hole));
    });
  }
  return false;
}

function distancePointToSegmentLocal(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return Math.hypot(px - projX, py - projY);
}

export function distancePointToLineCoordsM(
  lat: number,
  lon: number,
  coords: number[][]
): number {
  if (coords.length === 0) return Infinity;
  if (coords.length === 1) {
    return haversineDistanceM(lat, lon, coords[0][1], coords[0][0]);
  }
  let minD = Infinity;
  for (let i = 0; i < coords.length - 1; i++) {
    const [ax, ay] = toLocalMeters(coords[i][1], coords[i][0], lat, lon);
    const [bx, by] = toLocalMeters(coords[i + 1][1], coords[i + 1][0], lat, lon);
    const d = distancePointToSegmentLocal(0, 0, ax, ay, bx, by);
    if (d < minD) minD = d;
  }
  return minD;
}

export function distancePointToGeometryM(
  lat: number,
  lon: number,
  geometry: GeoJSON.Geometry
): number {
  if (geometry.type === 'Point') {
    return haversineDistanceM(lat, lon, geometry.coordinates[1], geometry.coordinates[0]);
  }
  if (geometry.type === 'MultiPoint') {
    return Math.min(
      ...geometry.coordinates.map((c) => haversineDistanceM(lat, lon, c[1], c[0]))
    );
  }
  if (geometry.type === 'LineString') {
    return distancePointToLineCoordsM(lat, lon, geometry.coordinates);
  }
  if (geometry.type === 'MultiLineString') {
    return Math.min(
      ...geometry.coordinates.map((line) => distancePointToLineCoordsM(lat, lon, line))
    );
  }
  if (geometry.type === 'Polygon') {
    if (pointInGeoJsonPolygon(lat, lon, geometry)) return 0;
    return distancePointToLineCoordsM(lat, lon, geometry.coordinates[0] ?? []);
  }
  if (geometry.type === 'MultiPolygon') {
    if (pointInGeoJsonPolygon(lat, lon, geometry)) return 0;
    return Math.min(
      ...geometry.coordinates.map((poly) =>
        distancePointToLineCoordsM(lat, lon, poly[0] ?? [])
      )
    );
  }
  return Infinity;
}

function ccw(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): boolean {
  return (cy - ay) * (bx - ax) > (by - ay) * (cx - ax);
}

function segmentsIntersect(a: number[], b: number[], c: number[], d: number[]): boolean {
  return (
    ccw(a[0], a[1], c[0], c[1], d[0], d[1]) !== ccw(b[0], b[1], c[0], c[1], d[0], d[1]) &&
    ccw(a[0], a[1], b[0], b[1], c[0], c[1]) !== ccw(a[0], a[1], b[0], b[1], d[0], d[1])
  );
}

export function lineGeometryIntersectsPolygon(
  lineGeom: GeoJSON.Geometry,
  polyGeom: GeoJSON.Geometry
): boolean {
  const lines: number[][][] =
    lineGeom.type === 'LineString'
      ? [lineGeom.coordinates]
      : lineGeom.type === 'MultiLineString'
        ? lineGeom.coordinates
        : [];
  const rings: number[][][] =
    polyGeom.type === 'Polygon'
      ? [polyGeom.coordinates[0] ?? []]
      : polyGeom.type === 'MultiPolygon'
        ? polyGeom.coordinates.map((p) => p[0] ?? [])
        : [];

  for (const line of lines) {
    for (const pt of line) {
      if (pointInGeoJsonPolygon(pt[1], pt[0], polyGeom)) return true;
    }
    for (let i = 0; i < line.length - 1; i++) {
      for (const ring of rings) {
        for (let j = 0; j < ring.length - 1; j++) {
          if (segmentsIntersect(line[i], line[i + 1], ring[j], ring[j + 1])) {
            return true;
          }
        }
      }
    }
  }
  return false;
}

export function geometryRepresentativePoint(
  geometry: GeoJSON.Geometry
): [number, number] | null {
  if (geometry.type === 'Point') return [geometry.coordinates[1], geometry.coordinates[0]];
  if (geometry.type === 'MultiPoint' && geometry.coordinates.length > 0) {
    return [geometry.coordinates[0][1], geometry.coordinates[0][0]];
  }
  if (geometry.type === 'LineString' && geometry.coordinates.length > 0) {
    const mid = geometry.coordinates[Math.floor(geometry.coordinates.length / 2)];
    return [mid[1], mid[0]];
  }
  if (geometry.type === 'Polygon' && geometry.coordinates[0]?.length) {
    const ring = geometry.coordinates[0];
    const sum = ring.reduce((acc, c) => [acc[0] + c[1], acc[1] + c[0]], [0, 0]);
    return [sum[0] / ring.length, sum[1] / ring.length];
  }
  return null;
}

export interface UavProjectionResult {
  status: LocationStatus;
  method: string;
  uncertaintyM?: number;
  lat?: number;
  lon?: number;
  note: string;
}

/**
 * Estimates ground (lat, lon) using a flat-earth pinhole camera model.
 * Never substitutes the drone's GPS position when required metadata is missing
 * or conflicting.
 */
export function estimateUavGroundPosition(
  bbox: [number, number, number, number],
  imageWidth: number,
  imageHeight: number,
  telemetry: UavTelemetryRow | null,
  conflictReason?: string
): UavProjectionResult {
  if (conflictReason) {
    return {
      status: 'unavailable',
      method: 'rejected_conflicting_metadata',
      note: `Conflicting UAV location metadata (${conflictReason}). Coordinates marked unavailable; drone GPS is NOT substituted.`
    };
  }

  if (!telemetry) {
    return {
      status: 'unavailable',
      method: 'missing_telemetry',
      note: 'No UAV metadata row matched this image/frame; drone GPS is NOT substituted for target location.'
    };
  }

  if (!Number.isFinite(telemetry.latitude) || !Number.isFinite(telemetry.longitude)) {
    return {
      status: 'unavailable',
      method: 'missing_gnss',
      note: 'Missing valid UAV GNSS latitude/longitude in metadata.'
    };
  }

  const missing: string[] = [];
  if (!Number.isFinite(telemetry.altitude_m) || (telemetry.altitude_m ?? 0) <= 0) {
    missing.push('altitude_m > 0');
  }
  if (!Number.isFinite(telemetry.pitch_deg)) {
    missing.push('pitch_deg');
  }
  if (!Number.isFinite(telemetry.yaw_deg)) {
    missing.push('yaw_deg');
  }

  const hasFov = Number.isFinite(telemetry.fov_deg) && (telemetry.fov_deg ?? 0) > 0;
  const hasFocal =
    Number.isFinite(telemetry.focal_length_px) && (telemetry.focal_length_px ?? 0) > 0;
  if (!hasFov && !hasFocal) {
    missing.push('fov_deg or focal_length_px');
  }

  if (missing.length > 0) {
    return {
      status: 'unavailable',
      method: 'incomplete_uav_metadata',
      note: `Missing required UAV projection metadata (${missing.join(', ')}). Drone GNSS (${telemetry.latitude.toFixed(5)}, ${telemetry.longitude.toFixed(5)}) is NOT substituted for object location.`
    };
  }

  const alt = telemetry.altitude_m!;
  const pitchDeg = telemetry.pitch_deg!;
  const yawDeg = telemetry.yaw_deg!;

  if (pitchDeg >= -2) {
    return {
      status: 'unavailable',
      method: 'invalid_pitch_above_horizon',
      note: `Camera pitch (${pitchDeg}°) is near or above horizon; ground intersection is unreliable.`
    };
  }

  const focalPx = hasFocal
    ? telemetry.focal_length_px!
    : imageWidth / (2 * Math.tan(toRad(telemetry.fov_deg! / 2)));

  const px = bbox[0] + bbox[2] / 2;
  const py = bbox[1] + bbox[3];
  const dxPx = px - imageWidth / 2;
  const dyPx = py - imageHeight / 2;

  const rxCam = dxPx / focalPx;
  const ryCam = dyPx / focalPx;
  const rzCam = 1.0;

  const rollRad = toRad(telemetry.roll_deg ?? 0);
  const cosR = Math.cos(rollRad);
  const sinR = Math.sin(rollRad);
  const rxRoll = rxCam * cosR - ryCam * sinR;
  const ryRoll = rxCam * sinR + ryCam * cosR;

  const depressionRad = toRad(-pitchDeg);
  const sinD = Math.sin(depressionRad);
  const cosD = Math.cos(depressionRad);

  const forwardComp = rzCam * cosD - ryRoll * sinD;
  const downComp = rzCam * sinD + ryRoll * cosD;

  if (downComp <= 0.05) {
    return {
      status: 'unavailable',
      method: 'ray_above_horizon',
      note: 'Target ray intersects above or too close to horizon for flat-ground projection.'
    };
  }

  const scale = alt / downComp;
  const forwardM = forwardComp * scale;
  const rightM = rxRoll * scale;

  const horizontalDistM = Math.hypot(forwardM, rightM);
  const slantRangeM = Math.hypot(horizontalDistM, alt);
  // Propagate nominal GNSS (5 m) + gimbal pitch (2.5 deg) uncertainty
  const estUncertaintyM = Number(
    Math.hypot(5.0, slantRangeM * toRad(2.5)).toFixed(1)
  );

  const yawRad = toRad(yawDeg);
  const northM = forwardM * Math.cos(yawRad) - rightM * Math.sin(yawRad);
  const eastM = forwardM * Math.sin(yawRad) + rightM * Math.cos(yawRad);

  const dLat = (northM / EARTH_RADIUS_M) * (180 / Math.PI);
  const dLon =
    (eastM / (EARTH_RADIUS_M * Math.cos(toRad(telemetry.latitude)))) *
    (180 / Math.PI);

  const isObliqueFar = horizontalDistM > alt * 3.5;

  return {
    status: isObliqueFar ? 'approximate_partial_metadata' : 'estimated_uav_pinhole',
    method: 'uav_pinhole_flat_ground_projection',
    uncertaintyM: estUncertaintyM,
    lat: telemetry.latitude + dLat,
    lon: telemetry.longitude + dLon,
    note: isObliqueFar
      ? `Approximate pinhole projection (~${horizontalDistM.toFixed(0)} m range, est. ±${estUncertaintyM} m uncertainty; oblique terrain distortion likely).`
      : `UAV pinhole ray projection (${alt.toFixed(0)} m AGL, pitch ${pitchDeg}°, yaw ${yawDeg}°, ~${horizontalDistM.toFixed(1)} m from nadir, est. ±${estUncertaintyM} m).`
  };
}

export function geotiffPixelToLatLon(
  bbox: [number, number, number, number],
  imageWidth: number,
  imageHeight: number,
  meta: GeoTiffMetadata
): UavProjectionResult {
  if (!meta.isUsableWgs84) {
    return {
      status: 'unavailable',
      method: 'geotiff_unsupported_crs',
      note: `GeoTIFF CRS (${meta.crsDescription}) is not WGS84 lon/lat; client-side reprojection is not available.`
    };
  }

  const [west, south, east, north] = meta.bbox;
  const cx = bbox[0] + bbox[2] / 2;
  const cy = bbox[1] + bbox[3] / 2;

  const u = Math.max(0, Math.min(1, cx / imageWidth));
  const v = Math.max(0, Math.min(1, cy / imageHeight));

  const lon = west + u * (east - west);
  const lat = north - v * (north - south);

  const spanM = haversineDistanceM(south, west, north, east);
  const pixelDiagPx = Math.hypot(imageWidth, imageHeight) || 1;
  const gsdApproxM = spanM / pixelDiagPx;
  const uncertaintyM = Number(Math.max(1.0, gsdApproxM * 2).toFixed(1));

  return {
    status: 'georeferenced_raster',
    method: 'geotiff_wgs84_raster_bounds',
    uncertaintyM,
    lat,
    lon,
    note: `Mapped from GeoTIFF WGS84 bounds (${meta.crsDescription}, approx. ±${uncertaintyM} m pixel/registration uncertainty).`
  };
}
