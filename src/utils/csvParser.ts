import Papa from 'papaparse';
import { UavTelemetryRow } from '../types/floodlens';
import { haversineDistanceM } from './geoMath';

function toNumber(val: unknown): number | undefined {
  if (val === null || val === undefined || val === '') return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

function pickField(row: Record<string, unknown>, candidates: string[]): unknown {
  const entries = Object.entries(row);
  for (const key of candidates) {
    const found = entries.find(([k]) => k.trim().toLowerCase() === key.toLowerCase());
    if (found !== undefined && found[1] !== '') return found[1];
  }
  return undefined;
}

export function parseUavTelemetryCsv(csvText: string): {
  rows: UavTelemetryRow[];
  warnings: string[];
} {
  const parsed = Papa.parse<Record<string, unknown>>(csvText.trim(), {
    header: true,
    skipEmptyLines: true
  });

  const warnings: string[] = [];
  if (parsed.errors.length > 0) {
    warnings.push(
      `CSV parse warning: ${parsed.errors[0].message} (row ${parsed.errors[0].row ?? '?'})`
    );
  }

  const rows: UavTelemetryRow[] = [];
  for (let i = 0; i < parsed.data.length; i++) {
    const raw = parsed.data[i];
    const lat = toNumber(pickField(raw, ['latitude', 'lat', 'drone_lat']));
    const lon = toNumber(pickField(raw, ['longitude', 'lon', 'lng', 'drone_lon']));
    if (lat === undefined || lon === undefined) {
      warnings.push(`Row ${i + 1} skipped: missing valid latitude/longitude.`);
      continue;
    }

    const timestamp =
      toNumber(pickField(raw, ['timestamp_s', 'timestamp', 'time_s', 't'])) ?? i;

    const imageIdRaw = pickField(raw, ['image_id', 'imageid', 'file_name', 'filename']);
    const capTsRaw = pickField(raw, ['capture_timestamp', 'captured_at', 'iso_time']);

    rows.push({
      image_id: imageIdRaw ? String(imageIdRaw).trim() : undefined,
      capture_timestamp: capTsRaw ? String(capTsRaw).trim() : undefined,
      timestamp_s: timestamp,
      latitude: lat,
      longitude: lon,
      altitude_m: toNumber(
        pickField(raw, ['altitude_m', 'altitude', 'alt_m', 'alt', 'agl_m'])
      ),
      pitch_deg: toNumber(
        pickField(raw, ['pitch_deg', 'pitch', 'camera_pitch', 'gimbal_pitch'])
      ),
      yaw_deg: toNumber(
        pickField(raw, ['yaw_deg', 'yaw', 'heading_deg', 'heading', 'camera_yaw'])
      ),
      roll_deg: toNumber(pickField(raw, ['roll_deg', 'roll', 'camera_roll'])),
      fov_deg: toNumber(pickField(raw, ['fov_deg', 'fov', 'hfov_deg', 'camera_fov'])),
      focal_length_px: toNumber(
        pickField(raw, ['focal_length_px', 'focal_px', 'fx'])
      ),
      ground_truth_lat: toNumber(
        pickField(raw, ['ground_truth_lat', 'gt_lat', 'ref_lat'])
      ),
      ground_truth_lon: toNumber(
        pickField(raw, ['ground_truth_lon', 'gt_lon', 'gt_lng', 'ref_lon'])
      ),
      note: String(pickField(raw, ['note', 'notes', 'label']) ?? '').trim() || undefined
    });
  }

  rows.sort((a, b) => a.timestamp_s - b.timestamp_s);
  return { rows, warnings };
}

export interface TelemetryMatchResult {
  row: UavTelemetryRow | null;
  conflictReason?: string;
}

/**
 * Matches telemetry by imageId first, then by timestamp_s.
 * Explicitly detects conflicting telemetry rows (e.g. duplicate imageId or
 * timestamp entries differing by >25 m GNSS or >15 deg orientation) so
 * conflicting metadata is never silently trusted.
 */
export function matchTelemetryForImageOrTimestamp(
  rows: UavTelemetryRow[],
  imageId: string,
  timestampS: number,
  maxDeltaS = 5.0
): TelemetryMatchResult {
  if (rows.length === 0) return { row: null };

  const byImageId = rows.filter(
    (r) => r.image_id && r.image_id.toLowerCase() === imageId.toLowerCase()
  );
  const unkeyedRows = rows.filter((r) => !r.image_id);

  const candidates =
    byImageId.length > 0
      ? byImageId
      : unkeyedRows.filter((r) => Math.abs(r.timestamp_s - timestampS) <= 0.25);

  if (candidates.length > 1) {
    const first = candidates[0];
    for (let i = 1; i < candidates.length; i++) {
      const other = candidates[i];
      const dist = haversineDistanceM(
        first.latitude,
        first.longitude,
        other.latitude,
        other.longitude
      );
      if (dist > 25) {
        return {
          row: null,
          conflictReason: `Multiple telemetry rows for ${imageId || `t=${timestampS}s`} disagree by ${dist.toFixed(1)} m`
        };
      }
      if (
        first.yaw_deg !== undefined &&
        other.yaw_deg !== undefined &&
        Math.abs(first.yaw_deg - other.yaw_deg) > 15
      ) {
        return {
          row: null,
          conflictReason: `Multiple telemetry rows disagree on camera yaw (${first.yaw_deg}° vs ${other.yaw_deg}°)`
        };
      }
      if (
        first.pitch_deg !== undefined &&
        other.pitch_deg !== undefined &&
        Math.abs(first.pitch_deg - other.pitch_deg) > 15
      ) {
        return {
          row: null,
          conflictReason: `Multiple telemetry rows disagree on camera pitch (${first.pitch_deg}° vs ${other.pitch_deg}°)`
        };
      }
    }
    return { row: first };
  }

  if (byImageId.length === 1) return { row: byImageId[0] };
  if (unkeyedRows.length === 1) return { row: unkeyedRows[0] };

  let best: UavTelemetryRow | null = null;
  let bestDiff = Infinity;
  for (const row of unkeyedRows) {
    const diff = Math.abs(row.timestamp_s - timestampS);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = row;
    }
  }
  return { row: bestDiff <= maxDeltaS ? best : null };
}

export function getSampleTelemetryCsvTemplate(): string {
  return [
    'image_id,capture_timestamp,timestamp_s,latitude,longitude,altitude_m,pitch_deg,yaw_deg,roll_deg,fov_deg,focal_length_px,ground_truth_lat,ground_truth_lon,note',
    'img-velachery-01,2026-12-01T09:15:00Z,0,12.97880,80.22090,65,-42,35,0,72,,,Chennai Velachery UAV sample'
  ].join('\n');
}
