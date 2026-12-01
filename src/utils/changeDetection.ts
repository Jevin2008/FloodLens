import { DamageAssessmentResult, ImageSceneItem } from '../types/floodlens';
import { loadImageElement } from './visionDetector';

/**
 * Compares a Before and After image on a normalized 16x12 grid to estimate
 * visible surface change and water/inundation shift.
 * Always marks the output as uncertain and requiring human review.
 */
export async function compareBeforeAfterPair(
  beforeItem: ImageSceneItem,
  afterItem: ImageSceneItem
): Promise<DamageAssessmentResult | null> {
  const beforeSrc = beforeItem.geoTiffMeta?.previewDataUrl ?? beforeItem.imageSrc;
  const afterSrc = afterItem.geoTiffMeta?.previewDataUrl ?? afterItem.imageSrc;
  if (!beforeSrc || !afterSrc) return null;

  const [imgA, imgB] = await Promise.all([
    loadImageElement(beforeSrc),
    loadImageElement(afterSrc)
  ]);

  const w = 320;
  const h = 240;

  const canvasA = document.createElement('canvas');
  canvasA.width = w;
  canvasA.height = h;
  const ctxA = canvasA.getContext('2d');

  const canvasB = document.createElement('canvas');
  canvasB.width = w;
  canvasB.height = h;
  const ctxB = canvasB.getContext('2d');

  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = w;
  diffCanvas.height = h;
  const ctxDiff = diffCanvas.getContext('2d');

  if (!ctxA || !ctxB || !ctxDiff) return null;

  ctxA.drawImage(imgA, 0, 0, w, h);
  ctxB.drawImage(imgB, 0, 0, w, h);
  ctxDiff.drawImage(imgB, 0, 0, w, h);

  const dataA = ctxA.getImageData(0, 0, w, h).data;
  const dataB = ctxB.getImageData(0, 0, w, h).data;

  const cols = 16;
  const rows = 12;
  const cellW = w / cols;
  const cellH = h / rows;

  let changedCells = 0;
  let waterShiftCells = 0;
  const totalCells = cols * rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let sumDelta = 0;
      let darkWaterShift = 0;
      let count = 0;

      const x0 = Math.floor(c * cellW);
      const y0 = Math.floor(r * cellH);
      const x1 = Math.floor((c + 1) * cellW);
      const y1 = Math.floor((r + 1) * cellH);

      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const idx = (y * w + x) * 4;
          const dr = Math.abs(dataB[idx] - dataA[idx]);
          const dg = Math.abs(dataB[idx + 1] - dataA[idx + 1]);
          const db = Math.abs(dataB[idx + 2] - dataA[idx + 2]);
          sumDelta += (dr + dg + db) / 3;

          const lumA = (dataA[idx] + dataA[idx + 1] + dataA[idx + 2]) / 3;
          const lumB = (dataB[idx] + dataB[idx + 1] + dataB[idx + 2]) / 3;
          // Darker or higher blue-to-red ratio post-event (muddy/radar-dark or water shift)
          const blueGain = dataB[idx + 2] - dataB[idx] - (dataA[idx + 2] - dataA[idx]);
          if (lumB < lumA - 18 || blueGain > 14) {
            darkWaterShift++;
          }
          count++;
        }
      }

      const avgDelta = sumDelta / Math.max(1, count);
      const cellWaterRatio = darkWaterShift / Math.max(1, count);

      if (avgDelta > 24) {
        changedCells++;
        ctxDiff.fillStyle =
          cellWaterRatio > 0.35 ? 'rgba(14, 165, 233, 0.42)' : 'rgba(239, 68, 68, 0.38)';
        ctxDiff.fillRect(x0, y0, x1 - x0, y1 - y0);
        ctxDiff.strokeStyle = 'rgba(255,255,255,0.6)';
        ctxDiff.strokeRect(x0, y0, x1 - x0, y1 - y0);
      }
      if (cellWaterRatio > 0.35 && avgDelta > 16) {
        waterShiftCells++;
      }
    }
  }

  const changedAreaPercent = Number(((changedCells / totalCells) * 100).toFixed(1));
  const waterShiftPercent = Number(((waterShiftCells / totalCells) * 100).toFixed(1));

  const beforeObjs = beforeItem.rawDetections.length;
  const afterObjs = afterItem.rawDetections.length;
  const objectDeltaSummary =
    beforeItem.sensorModality === 'satellite_sar' ||
    afterItem.sensorModality === 'satellite_sar'
      ? 'Object delta skipped (SAR imagery incompatible with RGB COCO-SSD).'
      : `Detected RGB objects: ${beforeObjs} (before) → ${afterObjs} (after).`;

  const estimatedImpactTier: DamageAssessmentResult['estimatedImpactTier'] =
    changedAreaPercent >= 35
      ? 'Significant'
      : changedAreaPercent >= 15
        ? 'Moderate'
        : 'Minimal';

  // Heuristic confidence deliberately capped below 0.75 because pixel change is not verified structural damage
  const confidence = Number(
    Math.min(0.72, 0.35 + (changedAreaPercent / 100) * 0.45).toFixed(2)
  );

  const methodName =
    afterItem.sensorModality === 'satellite_sar'
      ? 'SAR Intensity-Grid Change Screening (Heuristic — Needs Human Review)'
      : 'Before/After Pixel-Grid & Water-Shift Estimator (Heuristic — Needs Human Review)';

  return {
    pairId: beforeItem.pairGroupId ?? `${beforeItem.imageId}__${afterItem.imageId}`,
    locationLabel: afterItem.locationLabel || beforeItem.locationLabel,
    beforeImageId: beforeItem.imageId,
    afterImageId: afterItem.imageId,
    beforeTimestamp: beforeItem.captureTimestamp,
    afterTimestamp: afterItem.captureTimestamp,
    sensorModality: afterItem.sensorModality,
    methodName,
    changedAreaPercent,
    waterShiftPercent,
    objectDeltaSummary,
    estimatedImpactTier,
    confidence,
    needsHumanReview: true,
    summary: `Estimated ${changedAreaPercent}% visible grid change (${waterShiftPercent}% darker/water-like shift). ${objectDeltaSummary} Marked UNCERTAIN — human analyst confirmation required before confirming flood damage.`,
    diffPreviewDataUrl: diffCanvas.toDataURL('image/png')
  };
}
