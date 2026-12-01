export type UploadCategory = 'media' | 'csv' | 'geojson';

export const MAX_IMAGE_OR_TIFF_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_TEXT_DATA_BYTES = 5 * 1024 * 1024; // 5 MB

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const TIFF_EXTENSIONS = new Set(['.tif', '.tiff']);
const VIDEO_EXTENSIONS = new Set(['.mp4', '.webm', '.mov']);

function getExt(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

export function sanitizeDisplayText(input: string, maxLen = 160): string {
  // Strip ASCII control chars and limit length
  const cleaned = input.replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
}

export function validateUploadFile(
  file: Pick<File, 'name' | 'size' | 'type'>,
  category: UploadCategory
): { ok: true } | { ok: false; error: string } {
  const ext = getExt(file.name);

  if (file.size <= 0) {
    return { ok: false, error: `File "${sanitizeDisplayText(file.name, 60)}" is empty.` };
  }

  if (category === 'csv') {
    if (ext !== '.csv' && file.type !== 'text/csv') {
      return { ok: false, error: `"${sanitizeDisplayText(file.name, 60)}" is not a .csv file.` };
    }
    if (file.size > MAX_TEXT_DATA_BYTES) {
      return { ok: false, error: `CSV file exceeds 5 MB limit.` };
    }
    return { ok: true };
  }

  if (category === 'geojson') {
    if (ext !== '.geojson' && ext !== '.json') {
      return { ok: false, error: `"${sanitizeDisplayText(file.name, 60)}" must be .geojson or .json.` };
    }
    if (file.size > MAX_TEXT_DATA_BYTES) {
      return { ok: false, error: `GeoJSON file exceeds 5 MB limit.` };
    }
    return { ok: true };
  }

  // media category
  const isImage = IMAGE_EXTENSIONS.has(ext) || file.type.startsWith('image/');
  const isTiff = TIFF_EXTENSIONS.has(ext);
  const isVideo = VIDEO_EXTENSIONS.has(ext) || file.type.startsWith('video/');

  if (!isImage && !isTiff && !isVideo) {
    return {
      ok: false,
      error: `Unsupported media format for "${sanitizeDisplayText(file.name, 60)}". Allowed: PNG, JPG, WEBP, TIF/TIFF, MP4, WEBM, MOV.`
    };
  }

  if (isVideo && file.size > MAX_VIDEO_BYTES) {
    return {
      ok: false,
      error: `Video "${sanitizeDisplayText(file.name, 60)}" exceeds the 50 MB browser limit.`
    };
  }
  if (!isVideo && file.size > MAX_IMAGE_OR_TIFF_BYTES) {
    return {
      ok: false,
      error: `Image/GeoTIFF "${sanitizeDisplayText(file.name, 60)}" exceeds the 15 MB browser limit.`
    };
  }

  return { ok: true };
}
