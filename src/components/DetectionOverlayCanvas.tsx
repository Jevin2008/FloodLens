import React, { useEffect, useRef } from 'react';
import { GeolocatedDetection, SampledVideoFrame } from '../types/floodlens';
import { drawDetectionsOnContext } from '../utils/exporters';

interface DetectionOverlayCanvasProps {
  imageSrc: string | null;
  frames: SampledVideoFrame[];
  selectedFrameIndex: number;
  onSelectFrame: (idx: number) => void;
  detections: GeolocatedDetection[];
  stampText: string;
}

export const DetectionOverlayCanvas: React.FC<DetectionOverlayCanvasProps> = ({
  imageSrc,
  frames,
  selectedFrameIndex,
  onSelectFrame,
  detections,
  stampText
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeSrc =
    frames.length > 0
      ? (frames.find((f) => f.frameIndex === selectedFrameIndex) ?? frames[0]).dataUrl
      : imageSrc;

  const activeDetections =
    frames.length > 0
      ? detections.filter((d) => d.frameIndex === selectedFrameIndex)
      : detections;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeSrc) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      drawDetectionsOnContext(
        ctx,
        canvas.width,
        canvas.height,
        activeDetections,
        stampText
      );
    };
    img.src = activeSrc;

    return () => {
      cancelled = true;
    };
  }, [activeSrc, activeDetections, stampText]);

  if (!activeSrc) {
    return (
      <div
        style={{
          height: 260,
          border: '1px dashed #94a3b8',
          borderRadius: 8,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#64748b',
          fontSize: '0.88rem',
          background: '#f8fafc',
          padding: 16,
          textAlign: 'center'
        }}
      >
        Select a demo case or upload an image / short video / GeoTIFF to run Stage 1
        object detection and view bounding boxes here.
      </div>
    );
  }

  return (
    <div>
      <canvas ref={canvasRef} className="canvas-preview" />
      {frames.length > 1 && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 6,
            marginTop: 8,
            alignItems: 'center'
          }}
        >
          <span className="muted">Sampled video frames:</span>
          {frames.map((f) => (
            <button
              key={f.frameIndex}
              className={`btn ${f.frameIndex === selectedFrameIndex ? 'btn-primary' : ''}`}
              style={{ padding: '4px 8px', fontSize: '0.75rem' }}
              onClick={() => onSelectFrame(f.frameIndex)}
            >
              #{f.frameIndex} ({f.timestampS.toFixed(1)}s)
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
