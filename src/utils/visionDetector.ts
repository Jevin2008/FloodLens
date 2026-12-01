import * as tf from '@tensorflow/tfjs';
import * as cocoSsd from '@tensorflow-models/coco-ssd';
import {
  ImageSceneItem,
  RawDetection,
  SampledVideoFrame,
  SensorModality
} from '../types/floodlens';

let modelPromise: Promise<cocoSsd.ObjectDetection> | null = null;

export const VISION_MODEL_NAME = 'TensorFlow.js COCO-SSD (lite_mobilenet_v2)';
export const VISION_MODEL_OPTICAL_SAT_NOTE =
  'COCO-SSD is trained on normal ground/oblique RGB photos, not nadir satellite tiles; overhead detections are marked for human review.';
export const VISION_MODEL_SAR_NOTE =
  'SAR radar imagery is incompatible with RGB COCO-SSD. Object detection was skipped so no fake radar detections are shown; use Before/After SAR change screening instead.';

export function computeAnalysisSignature(
  item: Pick<ImageSceneItem, 'imageId' | 'fileName' | 'sensorModality' | 'mediaKind'>,
  minConfidence: number
): string {
  return `${item.imageId}|${item.fileName}|${item.sensorModality}|${item.mediaKind}|${minConfidence.toFixed(2)}`;
}

export function shouldReanalyzeImage(
  item: Pick<ImageSceneItem, 'analysisStatus' | 'analysisSignature' | 'imageId' | 'fileName' | 'sensorModality' | 'mediaKind'>,
  minConfidence: number
): boolean {
  if (item.analysisStatus === 'pending') return true;
  const sig = computeAnalysisSignature(item, minConfidence);
  return item.analysisSignature !== sig;
}

export async function loadCocoSsdModel(): Promise<cocoSsd.ObjectDetection> {
  if (!modelPromise) {
    modelPromise = (async () => {
      await tf.ready();
      return cocoSsd.load({ base: 'lite_mobilenet_v2' });
    })();
  }
  return modelPromise;
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

export async function detectOnImageSource(params: {
  source: HTMLImageElement | HTMLCanvasElement;
  imageId: string;
  captureTimestamp: string;
  sensorModality: SensorModality;
  frameIndex: number;
  timestampS: number;
  minConfidence?: number;
}): Promise<{ detections: RawDetection[]; note: string }> {
  const {
    source,
    imageId,
    captureTimestamp,
    sensorModality,
    frameIndex,
    timestampS,
    minConfidence = 0.35
  } = params;

  if (sensorModality === 'satellite_sar') {
    return {
      detections: [],
      note: VISION_MODEL_SAR_NOTE
    };
  }

  const model = await loadCocoSsdModel();
  const width =
    source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const height =
    source instanceof HTMLImageElement ? source.naturalHeight : source.height;

  const predictions = await model.detect(source, 25, minConfidence);
  const modelLabel =
    sensorModality === 'satellite_optical'
      ? `${VISION_MODEL_NAME} [Optical RGB — overhead review]`
      : VISION_MODEL_NAME;

  const detections: RawDetection[] = predictions.map((pred, idx) => ({
    id: `${imageId}-f${frameIndex}-${idx + 1}`,
    imageId,
    captureTimestamp,
    frameIndex,
    timestampS,
    sensorModality,
    modelName: modelLabel,
    className: pred.class,
    confidence: Number(pred.score.toFixed(4)),
    bbox: [
      Math.round(pred.bbox[0]),
      Math.round(pred.bbox[1]),
      Math.round(pred.bbox[2]),
      Math.round(pred.bbox[3])
    ],
    imageWidth: width,
    imageHeight: height,
    needsHumanReview: sensorModality === 'satellite_optical' || pred.score < 0.55
  }));

  return {
    detections,
    note:
      sensorModality === 'satellite_optical'
        ? VISION_MODEL_OPTICAL_SAT_NOTE
        : 'RGB COCO-SSD object detector (does not assess structural damage).'
  };
}

export async function analyzeVideoFile(params: {
  videoUrl: string;
  imageId: string;
  captureTimestamp: string;
  sensorModality: SensorModality;
  sampleIntervalS?: number;
  maxFrames?: number;
  minConfidence?: number;
  shouldCancel?: () => boolean;
  onProgress?: (pct: number, message: string) => void;
}): Promise<{
  frames: SampledVideoFrame[];
  detections: RawDetection[];
  durationS: number;
  note: string;
}> {
  const {
    videoUrl,
    imageId,
    captureTimestamp,
    sensorModality,
    sampleIntervalS = 1.0,
    maxFrames = 10,
    minConfidence = 0.35,
    shouldCancel,
    onProgress
  } = params;

  const video = document.createElement('video');
  video.src = videoUrl;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error('Could not decode video metadata.'));
  });

  const durationS = Number.isFinite(video.duration) ? video.duration : 0;
  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 360;

  const timestamps: number[] = [];
  if (durationS <= 0.1) {
    timestamps.push(0);
  } else {
    for (
      let t = 0;
      t < durationS && timestamps.length < maxFrames;
      t += Math.max(0.5, sampleIntervalS)
    ) {
      timestamps.push(Number(t.toFixed(2)));
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = vw;
  canvas.height = vh;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create 2D canvas for video sampling.');

  if (sensorModality !== 'satellite_sar') {
    onProgress?.(5, 'Loading COCO-SSD model in browser...');
    await loadCocoSsdModel();
  }

  const frames: SampledVideoFrame[] = [];
  const detections: RawDetection[] = [];
  let lastNote = '';

  for (let i = 0; i < timestamps.length; i++) {
    if (shouldCancel?.()) {
      throw new Error('Batch analysis cancelled by user.');
    }
    const t = timestamps[i];
    await new Promise<void>((resolve) => {
      const handleSeeked = () => {
        video.removeEventListener('seeked', handleSeeked);
        resolve();
      };
      video.addEventListener('seeked', handleSeeked);
      video.currentTime = Math.min(t, Math.max(0, durationS - 0.05));
    });

    ctx.drawImage(video, 0, 0, vw, vh);
    const res = await detectOnImageSource({
      source: canvas,
      imageId,
      captureTimestamp,
      sensorModality,
      frameIndex: i,
      timestampS: t,
      minConfidence
    });
    detections.push(...res.detections);
    lastNote = res.note;
    frames.push({
      frameIndex: i,
      timestampS: t,
      dataUrl: canvas.toDataURL('image/jpeg', 0.88),
      width: vw,
      height: vh
    });

    const pct = Math.round(((i + 1) / timestamps.length) * 100);
    onProgress?.(
      pct,
      `Analyzed frame ${i + 1}/${timestamps.length} (${t.toFixed(1)}s)`
    );
  }

  return { frames, detections, durationS, note: lastNote };
}
