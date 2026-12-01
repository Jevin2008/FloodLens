import { fromArrayBuffer } from 'geotiff';
import { GeoTiffMetadata } from '../types/floodlens';

function normalizeChannel(
  arr: ArrayLike<number>,
  min: number,
  max: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(arr.length);
  const span = max - min || 1;
  for (let i = 0; i < arr.length; i++) {
    out[i] = Math.max(0, Math.min(255, Math.round(((arr[i] - min) / span) * 255)));
  }
  return out;
}

function findMinMax(arr: ArrayLike<number>): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (Number.isFinite(v)) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 255];
  return [min, max];
}

export async function parseGeoTiffFile(file: File): Promise<GeoTiffMetadata> {
  const buffer = await file.arrayBuffer();
  const tiff = await fromArrayBuffer(buffer);
  const image = await tiff.getImage();

  const width = image.getWidth();
  const height = image.getHeight();
  const rawBbox = image.getBoundingBox(); // [west, south, east, north]
  const geoKeys = image.getGeoKeys() as Record<string, number | undefined>;

  const geographicKey = geoKeys?.GeographicTypeGeoKey;
  const projectedKey = geoKeys?.ProjectedCSTypeGeoKey;

  const looksLikeLonLat =
    rawBbox.length === 4 &&
    rawBbox[0] >= -180 &&
    rawBbox[2] <= 180 &&
    rawBbox[1] >= -90 &&
    rawBbox[3] <= 90 &&
    rawBbox[2] > rawBbox[0] &&
    rawBbox[3] > rawBbox[1];

  const isUsableWgs84 = Boolean(
    looksLikeLonLat && (!projectedKey || geographicKey === 4326)
  );

  const crsDescription = projectedKey
    ? `Projected EPSG:${projectedKey}`
    : geographicKey
      ? `Geographic EPSG:${geographicKey}`
      : looksLikeLonLat
        ? 'Unlabeled Geographic Lon/Lat'
        : 'Unprojected / Local Pixel Coordinates';

  // Render preview raster to canvas (downscale if huge to keep browser responsive)
  const maxDim = 1024;
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));

  const rasters = await image.readRasters({
    width: targetW,
    height: targetH,
    interleave: false
  });

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for GeoTIFF preview.');
  }

  const imgData = ctx.createImageData(targetW, targetH);
  const bandCount = rasters.length;

  if (bandCount >= 3) {
    const rBand = rasters[0] as ArrayLike<number>;
    const gBand = rasters[1] as ArrayLike<number>;
    const bBand = rasters[2] as ArrayLike<number>;
    const [rMin, rMax] = findMinMax(rBand);
    const [gMin, gMax] = findMinMax(gBand);
    const [bMin, bMax] = findMinMax(bBand);
    const r = rMax <= 255 && rMin >= 0 ? rBand : normalizeChannel(rBand, rMin, rMax);
    const g = gMax <= 255 && gMin >= 0 ? gBand : normalizeChannel(gBand, gMin, gMax);
    const b = bMax <= 255 && bMin >= 0 ? bBand : normalizeChannel(bBand, bMin, bMax);

    for (let i = 0; i < targetW * targetH; i++) {
      imgData.data[i * 4] = r[i];
      imgData.data[i * 4 + 1] = g[i];
      imgData.data[i * 4 + 2] = b[i];
      imgData.data[i * 4 + 3] = 255;
    }
  } else if (bandCount >= 1) {
    const band = rasters[0] as ArrayLike<number>;
    const [min, max] = findMinMax(band);
    const gray = normalizeChannel(band, min, max);
    for (let i = 0; i < targetW * targetH; i++) {
      imgData.data[i * 4] = gray[i];
      imgData.data[i * 4 + 1] = gray[i];
      imgData.data[i * 4 + 2] = gray[i];
      imgData.data[i * 4 + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);

  return {
    width: targetW,
    height: targetH,
    bbox: [rawBbox[0], rawBbox[1], rawBbox[2], rawBbox[3]],
    geographicTypeGeoKey: geographicKey,
    projectedCsTypeGeoKey: projectedKey,
    isUsableWgs84,
    crsDescription,
    previewDataUrl: canvas.toDataURL('image/png')
  };
}
