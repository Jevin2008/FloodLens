import { GeolocatedDetection } from '../types/floodlens';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function csvEscape(val: unknown): string {
  const s = val === undefined || val === null ? '' : String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildDetectionsCsvString(detections: GeolocatedDetection[]): string {
  const headers = [
    'id',
    'image_id',
    'image_source',
    'capture_timestamp',
    'frame_index',
    'timestamp_s',
    'sensor_modality',
    'model_name',
    'class',
    'confidence',
    'bbox_x',
    'bbox_y',
    'bbox_w',
    'bbox_h',
    'source_type',
    'data_provenance',
    'location_status',
    'location_method',
    'uncertainty_m',
    'lat',
    'lon',
    'duplicate_group_id',
    'is_primary_unique',
    'merged_image_ids',
    'needs_human_review',
    'location_note',
    'ground_truth_error_m'
  ];

  const rows = detections.map((d) =>
    [
      d.id,
      d.imageId,
      d.imageSourceLabel,
      d.captureTimestamp,
      d.frameIndex,
      d.timestampS,
      d.sensorModality,
      d.modelName,
      d.className,
      d.confidence,
      d.bbox[0],
      d.bbox[1],
      d.bbox[2],
      d.bbox[3],
      d.sourceType,
      d.provenance,
      d.locationStatus,
      d.locationMethod,
      d.uncertaintyM ?? '',
      d.lat !== undefined ? d.lat.toFixed(6) : '',
      d.lon !== undefined ? d.lon.toFixed(6) : '',
      d.duplicateGroupId,
      d.isPrimaryUnique,
      d.mergedImageIds.join('|'),
      d.needsHumanReview,
      d.locationNote,
      d.groundTruthErrorM ?? ''
    ]
      .map(csvEscape)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

export function exportDetectionsCsv(
  detections: GeolocatedDetection[],
  filename = 'floodlens-detections.csv'
): void {
  const csv = buildDetectionsCsvString(detections);
  triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), filename);
}

export function buildDetectionsGeoJsonObject(
  detections: GeolocatedDetection[]
): GeoJSON.FeatureCollection<GeoJSON.Geometry | null> {
  return {
    type: 'FeatureCollection',
    features: detections.map((d) => ({
      type: 'Feature',
      id: d.id,
      geometry:
        d.lat !== undefined && d.lon !== undefined
          ? {
              type: 'Point',
              coordinates: [Number(d.lon.toFixed(6)), Number(d.lat.toFixed(6))]
            }
          : null,
      properties: {
        id: d.id,
        image_id: d.imageId,
        image_source: d.imageSourceLabel,
        capture_timestamp: d.captureTimestamp,
        frame_index: d.frameIndex,
        timestamp_s: d.timestampS,
        sensor_modality: d.sensorModality,
        model_name: d.modelName,
        class: d.className,
        confidence: d.confidence,
        bbox: d.bbox,
        source_type: d.sourceType,
        data_provenance: d.provenance,
        location_status: d.locationStatus,
        location_method: d.locationMethod,
        uncertainty_m: d.uncertaintyM ?? null,
        duplicate_group_id: d.duplicateGroupId,
        is_primary_unique: d.isPrimaryUnique,
        merged_image_ids: d.mergedImageIds,
        needs_human_review: d.needsHumanReview,
        location_note: d.locationNote,
        ground_truth_error_m: d.groundTruthErrorM ?? null
      }
    }))
  };
}

export function exportDetectionsGeoJson(
  detections: GeolocatedDetection[],
  filename = 'floodlens-detections.geojson'
): void {
  const fc = buildDetectionsGeoJsonObject(detections);
  const json = JSON.stringify(fc, null, 2);
  triggerDownload(
    new Blob([json], { type: 'application/geo+json;charset=utf-8' }),
    filename
  );
}

export function drawDetectionsOnContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  detections: GeolocatedDetection[],
  stampText: string
): void {
  detections.forEach((d) => {
    const [x, y, w, h] = d.bbox;
    const isPerson = d.className === 'person';
    const color = !d.isPrimaryUnique
      ? '#a855f7'
      : isPerson
        ? '#ef4444'
        : '#38bdf8';

    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, Math.round(width / 320));
    ctx.strokeRect(x, y, w, h);

    const locTag =
      d.lat !== undefined && d.lon !== undefined
        ? `${d.lat.toFixed(5)}, ${d.lon.toFixed(5)}`
        : 'loc unavailable';
    const dupTag = d.isPrimaryUnique ? '' : ' [DUP]';
    const label = `${d.className} ${(d.confidence * 100).toFixed(0)}% (${locTag})${dupTag}`;

    ctx.font = `600 ${Math.max(12, Math.round(width / 58))}px system-ui, sans-serif`;
    const metrics = ctx.measureText(label);
    const padX = 6;
    const boxH = Math.max(18, Math.round(width / 42));
    const labelY = Math.max(0, y - boxH - 2);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(x, labelY, metrics.width + padX * 2, boxH);
    ctx.fillStyle = color;
    ctx.fillText(label, x + padX, labelY + boxH - 5);
  });

  const barH = Math.max(24, Math.round(height * 0.055));
  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.fillRect(0, height - barH, width, barH);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = `500 ${Math.max(11, Math.round(width / 68))}px system-ui, sans-serif`;
  ctx.fillText(stampText, 10, height - Math.round(barH * 0.3));
}

export async function createAnnotatedImagePng(
  imageSrc: string,
  detections: GeolocatedDetection[],
  stampText: string
): Promise<{ blob: Blob; dataUrl: string }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to load frame for annotation export.'));
    el.src = imageSrc;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D canvas for image export.');

  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  drawDetectionsOnContext(ctx, canvas.width, canvas.height, detections, stampText);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('PNG encoding failed.'))),
      'image/png'
    );
  });

  return { blob, dataUrl: canvas.toDataURL('image/png') };
}

export function downloadBlob(blob: Blob, filename: string): void {
  triggerDownload(blob, filename);
}

export async function renderAnnotatedVideoWebm(
  videoUrl: string,
  detections: GeolocatedDetection[],
  stampPrefix: string,
  onProgress?: (msg: string) => void
): Promise<{ blob: Blob; objectUrl: string; mimeType: string }> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('MediaRecorder API is not supported in this browser.');
  }

  const candidateTypes = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm'
  ];
  const mimeType = candidateTypes.find((t) => MediaRecorder.isTypeSupported(t));
  if (!mimeType) {
    throw new Error('No supported WebM MediaRecorder codec found in this browser.');
  }

  const video = document.createElement('video');
  video.src = videoUrl;
  video.muted = true;
  video.playsInline = true;

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error('Failed to load video for annotated export.'));
  });

  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth || 640;
  canvas.height = video.videoHeight || 360;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof canvas.captureStream !== 'function') {
    throw new Error('Canvas stream capture is not supported in this browser.');
  }

  const stream = canvas.captureStream(15);
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream, { mimeType });

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });

  video.currentTime = 0;
  recorder.start(250);
  await video.play();
  onProgress?.('Recording annotated video frames...');

  await new Promise<void>((resolve) => {
    const drawLoop = () => {
      if (video.paused || video.ended) {
        resolve();
        return;
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const t = video.currentTime;
      const nearest = detections.filter((d) => Math.abs(d.timestampS - t) <= 0.75);
      drawDetectionsOnContext(
        ctx,
        canvas.width,
        canvas.height,
        nearest,
        `${stampPrefix} | t=${t.toFixed(1)}s`
      );
      requestAnimationFrame(drawLoop);
    };
    video.onended = () => resolve();
    requestAnimationFrame(drawLoop);
  });

  recorder.stop();
  await stopped;
  stream.getTracks().forEach((tr) => tr.stop());

  const blob = new Blob(chunks, { type: mimeType });
  if (blob.size === 0) {
    throw new Error('Annotated video recording produced an empty file.');
  }

  return {
    blob,
    objectUrl: URL.createObjectURL(blob),
    mimeType
  };
}
