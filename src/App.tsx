import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Download,
  FileImage,
  FileSpreadsheet,
  Film,
  Map as MapIcon,
  Play,
  Radar,
  Square,
  Trash2,
  Upload
} from 'lucide-react';
import { DetectionOverlayCanvas } from './components/DetectionOverlayCanvas';
import { MapPanel } from './components/MapPanel';
import { ResourceManager } from './components/ResourceManager';
import { StagePipelineView } from './components/StagePipelineView';
import { WorkflowOverview } from './components/WorkflowOverview';
import {
  DEFAULT_CHENNAI_RESOURCES,
  DEMO_CHENNAI_LAYERS_GEOJSON,
  DEMO_CHENNAI_TELEMETRY_CSV,
  DEMO_MISSING_CONFLICT_CSV,
  DEMO_SAIDAPET_GEOTIFF_BBOX,
  DEMO_SAT_OPTICAL_SOURCE,
  DEMO_SAT_OPTICAL_URL,
  DEMO_SAT_SAR_SOURCE,
  DEMO_SAT_SAR_URL,
  DEMO_UAV_SOURCE,
  DEMO_UAV_IMAGE_URL,
  buildSyntheticSarPairDataUrls
} from './data/demoScenarios';
import {
  ChennaiRouteResult,
  DamageAssessmentResult,
  ImageRole,
  ImageSceneItem,
  ImportedMapLayers,
  PipelineReport,
  SensorModality,
  UavTelemetryRow,
  UserResource
} from './types/floodlens';
import { buildPipelineReport, geolocateAllImages } from './utils/analysisPipeline';
import { compareBeforeAfterPair } from './utils/changeDetection';
import { getSampleTelemetryCsvTemplate, parseUavTelemetryCsv } from './utils/csvParser';
import {
  createAnnotatedImagePng,
  downloadBlob,
  exportDetectionsCsv,
  exportDetectionsGeoJson,
  renderAnnotatedVideoWebm
} from './utils/exporters';
import { sanitizeDisplayText, validateUploadFile } from './utils/fileValidation';
import { parseMapLayersGeoJson } from './utils/geojsonParser';
import { parseGeoTiffFile } from './utils/geotiffLoader';
import { buildSyntheticWgs84GeoTiff } from './utils/syntheticGeoTiff';
import {
  analyzeVideoFile,
  computeAnalysisSignature,
  detectOnImageSource,
  loadCocoSsdModel,
  loadImageElement,
  shouldReanalyzeImage
} from './utils/visionDetector';

export function App() {
  const [scenarioName, setScenarioName] = useState<string>('No scenario loaded');
  const [scenarioDescription, setScenarioDescription] = useState<string>(
    'Step 1: Add multiple Chennai images (or run a demo preset) → Step 2: Analyze → Step 3: Review ranked locations.'
  );

  const [images, setImages] = useState<ImageSceneItem[]>([]);
  const [activeImageId, setActiveImageId] = useState<string | null>(null);
  const [selectedFrameIndex, setSelectedFrameIndex] = useState<number>(0);

  const [sharedTelemetryRows, setSharedTelemetryRows] = useState<UavTelemetryRow[]>([]);
  const [telemetryWarnings, setTelemetryWarnings] = useState<string[]>([]);
  const [mapLayers, setMapLayers] = useState<ImportedMapLayers | null>(null);
  const [userResources, setUserResources] = useState<UserResource[]>(
    DEFAULT_CHENNAI_RESOURCES
  );
  const [damageResults, setDamageResults] = useState<DamageAssessmentResult[]>([]);

  // Upload configuration controls
  const [uploadModality, setUploadModality] = useState<SensorModality>('uav_rgb');
  const [uploadRole, setUploadRole] = useState<ImageRole>('assessment');
  const [uploadLocationLabel, setUploadLocationLabel] = useState<string>('Chennai Sector');
  const [uploadPairId, setUploadPairId] = useState<string>('pair-1');
  const [uploadCaptureTime, setUploadCaptureTime] = useState<string>(
    '2026-12-01T10:00:00Z'
  );
  const [minConfidence, setMinConfidence] = useState<number>(0.35);

  const [pickOnMapMode, setPickOnMapMode] = useState<boolean>(false);
  const [pickedCoords, setPickedCoords] = useState<{ lat: number; lon: number } | null>(
    null
  );

  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState<string>('Ready.');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const cancelBatchRef = useRef<boolean>(false);

  const [annotatedVideoPreviewUrl, setAnnotatedVideoPreviewUrl] = useState<
    string | null
  >(null);
  const [annotatedVideoBlob, setAnnotatedVideoBlob] = useState<Blob | null>(null);

  const imagesWithTelemetry = useMemo(() => {
    if (sharedTelemetryRows.length === 0) return images;
    return images.map((img) =>
      img.telemetryRows.length > 0 ? img : { ...img, telemetryRows: sharedTelemetryRows }
    );
  }, [images, sharedTelemetryRows]);

  useEffect(() => {
    let cancelled = false;
    const computePairs = async () => {
      const analyzed = images.filter(
        (i) => i.analysisStatus === 'analyzed' || i.analysisStatus === 'cached' || i.analysisStatus === 'skipped'
      );
      const befores = analyzed.filter((i) => i.role === 'before');
      const afters = analyzed.filter((i) => i.role === 'after');
      const pairs: DamageAssessmentResult[] = [];

      for (const b of befores) {
        const matchAfter =
          afters.find((a) => a.pairGroupId && a.pairGroupId === b.pairGroupId) ??
          (befores.length === 1 && afters.length === 1 ? afters[0] : undefined);
        if (matchAfter) {
          const res = await compareBeforeAfterPair(b, matchAfter);
          if (res) pairs.push(res);
        }
      }
      if (!cancelled) setDamageResults(pairs);
    };
    void computePairs();
    return () => {
      cancelled = true;
    };
  }, [images]);

  const geolocatedDetections = useMemo(() => {
    if (imagesWithTelemetry.length === 0) return [];
    return geolocateAllImages({ images: imagesWithTelemetry, mapLayers });
  }, [imagesWithTelemetry, mapLayers]);

  const report: PipelineReport | null = useMemo(() => {
    const analyzedImages = imagesWithTelemetry.filter(
      (i) => i.analysisStatus !== 'pending'
    );
    if (analyzedImages.length === 0) return null;
    return buildPipelineReport({
      scenarioName,
      scenarioDescription,
      images: analyzedImages,
      damageResults,
      geolocatedDetections,
      mapLayers,
      userResources
    });
  }, [
    scenarioName,
    scenarioDescription,
    imagesWithTelemetry,
    damageResults,
    geolocatedDetections,
    mapLayers,
    userResources
  ]);

  const routes: ChennaiRouteResult[] = useMemo(() => {
    if (!report) return [];
    return report.stage4ResponsePlanning.recommendations
      .map((r) => r.route)
      .filter((rt): rt is ChennaiRouteResult => rt !== null);
  }, [report]);

  const activeImage = useMemo(
    () => images.find((i) => i.imageId === activeImageId) ?? images[0] ?? null,
    [images, activeImageId]
  );

  const activeImageDetections = useMemo(() => {
    if (!activeImage) return [];
    return geolocatedDetections.filter((d) => d.imageId === activeImage.imageId);
  }, [geolocatedDetections, activeImage]);

  /**
   * Step 2 batch analyzer: skips already-analyzed images whose signature has
   * not changed, shows progress, and supports mid-batch cancellation.
   */
  const runBatchAnalysis = async (targetList?: ImageSceneItem[]) => {
    const sourceList = targetList ?? images;
    if (sourceList.length === 0) return;

    cancelBatchRef.current = false;
    setIsBusy(true);
    setErrorMessage(null);
    setProgressPct(5);
    setStatusMessage('Preparing batch analysis...');

    try {
      const updated = [...sourceList];
      let cachedCount = 0;
      let processedCount = 0;

      for (let i = 0; i < updated.length; i++) {
        if (cancelBatchRef.current) {
          setStatusMessage(
            `Batch cancelled after ${processedCount} processed (${cachedCount} cached).`
          );
          break;
        }

        const item = updated[i];
        if (!shouldReanalyzeImage(item, minConfidence)) {
          cachedCount++;
          updated[i] = { ...item, analysisStatus: 'cached' };
          setProgressPct(Math.round(((i + 1) / updated.length) * 100));
          continue;
        }

        setStatusMessage(
          `Analyzing ${item.imageId} (${i + 1}/${updated.length})...`
        );

        if (item.sensorModality === 'satellite_sar') {
          const res = await detectOnImageSource({
            source: await loadImageElement(
              item.geoTiffMeta?.previewDataUrl ?? item.imageSrc!
            ),
            imageId: item.imageId,
            captureTimestamp: item.captureTimestamp,
            sensorModality: item.sensorModality,
            frameIndex: 0,
            timestampS: 0,
            minConfidence
          });
          updated[i] = {
            ...item,
            rawDetections: res.detections,
            visionNote: res.note,
            framesAnalyzed: 1,
            analysisStatus: 'skipped',
            analysisSignature: computeAnalysisSignature(item, minConfidence)
          };
        } else if (item.mediaKind === 'uav_video' && item.videoUrl) {
          const res = await analyzeVideoFile({
            videoUrl: item.videoUrl,
            imageId: item.imageId,
            captureTimestamp: item.captureTimestamp,
            sensorModality: item.sensorModality,
            sampleIntervalS: 1.0,
            maxFrames: 10,
            minConfidence,
            shouldCancel: () => cancelBatchRef.current,
            onProgress: (_p, msg) => setStatusMessage(`${item.imageId}: ${msg}`)
          });
          updated[i] = {
            ...item,
            videoFrames: res.frames,
            rawDetections: res.detections,
            visionNote: res.note,
            framesAnalyzed: res.frames.length,
            analysisStatus: 'analyzed',
            analysisSignature: computeAnalysisSignature(item, minConfidence)
          };
        } else {
          await loadCocoSsdModel();
          const imgSrc = item.geoTiffMeta?.previewDataUrl ?? item.imageSrc;
          if (!imgSrc) continue;
          const imgEl = await loadImageElement(imgSrc);
          const res = await detectOnImageSource({
            source: imgEl,
            imageId: item.imageId,
            captureTimestamp: item.captureTimestamp,
            sensorModality: item.sensorModality,
            frameIndex: 0,
            timestampS: 0,
            minConfidence
          });
          updated[i] = {
            ...item,
            rawDetections: res.detections,
            visionNote: res.note,
            framesAnalyzed: 1,
            analysisStatus: 'analyzed',
            analysisSignature: computeAnalysisSignature(item, minConfidence)
          };
        }

        processedCount++;
        setProgressPct(Math.round(((i + 1) / updated.length) * 100));
        setImages([...updated]);
      }

      if (!cancelBatchRef.current) {
        setImages(updated);
        setStatusMessage(
          `Analysis complete: ${processedCount} analyzed, ${cachedCount} cached (unchanged).`
        );
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
      setStatusMessage('Analysis interrupted or failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunChennaiMultiDemo = async () => {
    setIsBusy(true);
    setErrorMessage(null);
    setProgressPct(5);
    setStatusMessage('Loading Chennai multi-location & satellite samples...');

    try {
      const parsedCsv = parseUavTelemetryCsv(DEMO_CHENNAI_TELEMETRY_CSV);

      // Build Saidapet WGS84 optical GeoTIFF from genuine Landsat optical image (not a camera photo!)
      const optImg = await loadImageElement(DEMO_SAT_OPTICAL_URL);
      const tiffCanvas = document.createElement('canvas');
      tiffCanvas.width = 480;
      tiffCanvas.height = 360;
      tiffCanvas.getContext('2d')!.drawImage(optImg, 0, 0, 480, 360);
      const tiffBlob = buildSyntheticWgs84GeoTiff(tiffCanvas, DEMO_SAIDAPET_GEOTIFF_BBOX);
      const tiffFile = new File([tiffBlob], 'saidapet-landsat-wgs84.tif', {
        type: 'image/tiff'
      });
      const tiffMeta = await parseGeoTiffFile(tiffFile);

      const sarPair = buildSyntheticSarPairDataUrls();

      const sceneItems: ImageSceneItem[] = [
        {
          imageId: 'img-velachery-01',
          fileName: 'lrc-water-test.jpg (Velachery UAV Pass 1)',
          locationLabel: 'Velachery Vijayanagar, Chennai',
          sourceAttribution: DEMO_UAV_SOURCE,
          captureTimestamp: '2026-12-01T08:40:00Z',
          mediaKind: 'uav_image',
          sensorModality: 'uav_rgb',
          provenance: 'sample_public_domain',
          role: 'assessment',
          imageSrc: DEMO_UAV_IMAGE_URL,
          videoUrl: null,
          videoFrames: [],
          geoTiffMeta: null,
          telemetryRows: parsedCsv.rows,
          telemetryWarnings: parsedCsv.warnings,
          rawDetections: [],
          visionNote: 'Pending analysis',
          framesAnalyzed: 0,
          analysisStatus: 'pending'
        },
        {
          imageId: 'img-velachery-02-overlap',
          fileName: 'lrc-water-test.jpg (Velachery UAV Pass 2)',
          locationLabel: 'Velachery Vijayanagar, Chennai (Overlap)',
          sourceAttribution: DEMO_UAV_SOURCE,
          captureTimestamp: '2026-12-01T08:45:00Z',
          mediaKind: 'uav_image',
          sensorModality: 'uav_rgb',
          provenance: 'sample_public_domain',
          role: 'assessment',
          imageSrc: DEMO_UAV_IMAGE_URL,
          videoUrl: null,
          videoFrames: [],
          geoTiffMeta: null,
          telemetryRows: parsedCsv.rows,
          telemetryWarnings: parsedCsv.warnings,
          rawDetections: [],
          visionNote: 'Pending analysis',
          framesAnalyzed: 0,
          analysisStatus: 'pending'
        },
        {
          imageId: 'img-saidapet-01',
          fileName: 'saidapet-landsat-wgs84.tif',
          locationLabel: 'Saidapet Bridge, Chennai (Landsat Optical GeoTIFF)',
          sourceAttribution: DEMO_SAT_OPTICAL_SOURCE,
          captureTimestamp: '2026-12-01T09:10:00Z',
          mediaKind: 'satellite_geotiff',
          sensorModality: 'satellite_optical',
          provenance: 'sample_public_domain',
          role: 'assessment',
          imageSrc: tiffMeta.previewDataUrl,
          videoUrl: null,
          videoFrames: [],
          geoTiffMeta: tiffMeta,
          telemetryRows: [],
          telemetryWarnings: [],
          rawDetections: [],
          visionNote: 'Pending analysis',
          framesAnalyzed: 0,
          analysisStatus: 'pending'
        },
        {
          imageId: 'img-adyar-sar-ref',
          fileName: 'nasa-sentinel1-aria-sample.jpg',
          locationLabel: 'Sentinel-1 SAR Reference Sample (ARIA)',
          sourceAttribution: DEMO_SAT_SAR_SOURCE,
          captureTimestamp: '2019-03-19T00:00:00Z',
          mediaKind: 'satellite_image',
          sensorModality: 'satellite_sar',
          provenance: 'sample_public_domain',
          role: 'assessment',
          imageSrc: DEMO_SAT_SAR_URL,
          videoUrl: null,
          videoFrames: [],
          geoTiffMeta: null,
          telemetryRows: [],
          telemetryWarnings: [],
          rawDetections: [],
          visionNote: 'Pending analysis',
          framesAnalyzed: 0,
          analysisStatus: 'pending'
        },
        {
          imageId: 'img-adyar-sar-before',
          fileName: 'adyar-sar-before-synthetic.png',
          locationLabel: 'Adyar / Kotturpuram, Chennai (Synthetic SAR)',
          sourceAttribution: 'Synthetic SAR backscatter baseline grid for prototype change testing.',
          captureTimestamp: '2026-11-28T06:00:00Z',
          mediaKind: 'satellite_image',
          sensorModality: 'satellite_sar',
          provenance: 'synthetic_demo',
          role: 'before',
          pairGroupId: 'pair-adyar-sar',
          imageSrc: sarPair.beforeUrl,
          videoUrl: null,
          videoFrames: [],
          geoTiffMeta: null,
          telemetryRows: [],
          telemetryWarnings: [],
          rawDetections: [],
          visionNote: 'Pending analysis',
          framesAnalyzed: 0,
          analysisStatus: 'pending'
        },
        {
          imageId: 'img-adyar-sar-after',
          fileName: 'adyar-sar-after-synthetic.png',
          locationLabel: 'Adyar / Kotturpuram, Chennai (Synthetic SAR)',
          sourceAttribution: 'Synthetic SAR backscatter post-event grid for prototype change testing.',
          captureTimestamp: '2026-12-01T06:30:00Z',
          mediaKind: 'satellite_image',
          sensorModality: 'satellite_sar',
          provenance: 'synthetic_demo',
          role: 'after',
          pairGroupId: 'pair-adyar-sar',
          imageSrc: sarPair.afterUrl,
          videoUrl: null,
          videoFrames: [],
          geoTiffMeta: null,
          telemetryRows: [],
          telemetryWarnings: [],
          rawDetections: [],
          visionNote: 'Pending analysis',
          framesAnalyzed: 0,
          analysisStatus: 'pending'
        }
      ];

      const layers = parseMapLayersGeoJson(
        JSON.stringify(DEMO_CHENNAI_LAYERS_GEOJSON),
        'chennai-synthetic-layers.geojson',
        'synthetic_demo'
      );

      setSharedTelemetryRows(parsedCsv.rows);
      setTelemetryWarnings(parsedCsv.warnings);
      setMapLayers(layers);
      setUserResources(DEFAULT_CHENNAI_RESOURCES);
      setImages(sceneItems);
      setActiveImageId('img-velachery-01');
      setSelectedFrameIndex(0);
      setScenarioName('Chennai Multi-Location + Sentinel-1 SAR + Optical GeoTIFF Demo');
      setScenarioDescription(
        'Combines public-domain UAV, Landsat optical GeoTIFF, Sentinel-1 SAR reference, and synthetic Chennai GIS/SAR layers.'
      );

      await runBatchAnalysis(sceneItems);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
      setIsBusy(false);
    }
  };

  const handleRunMissingConflictTest = async () => {
    const parsedCsv = parseUavTelemetryCsv(DEMO_MISSING_CONFLICT_CSV);
    const sceneItems: ImageSceneItem[] = [
      {
        imageId: 'img-missing-meta',
        fileName: 'missing-camera-metadata.jpg',
        locationLabel: 'Chennai Test (Missing Metadata)',
        sourceAttribution: DEMO_UAV_SOURCE,
        captureTimestamp: '2026-12-01T09:00:00Z',
        mediaKind: 'uav_image',
        sensorModality: 'uav_rgb',
        provenance: 'sample_public_domain',
        role: 'assessment',
        imageSrc: DEMO_UAV_IMAGE_URL,
        videoUrl: null,
        videoFrames: [],
        geoTiffMeta: null,
        telemetryRows: parsedCsv.rows,
        telemetryWarnings: parsedCsv.warnings,
        rawDetections: [],
        visionNote: 'Pending analysis',
        framesAnalyzed: 0,
        analysisStatus: 'pending'
      },
      {
        imageId: 'img-conflict-meta',
        fileName: 'conflicting-gnss-metadata.jpg',
        locationLabel: 'Chennai Test (Conflicting GNSS)',
        sourceAttribution: DEMO_UAV_SOURCE,
        captureTimestamp: '2026-12-01T09:05:00Z',
        mediaKind: 'uav_image',
        sensorModality: 'uav_rgb',
        provenance: 'sample_public_domain',
        role: 'assessment',
        imageSrc: DEMO_UAV_IMAGE_URL,
        videoUrl: null,
        videoFrames: [],
        geoTiffMeta: null,
        telemetryRows: parsedCsv.rows,
        telemetryWarnings: parsedCsv.warnings,
        rawDetections: [],
        visionNote: 'Pending analysis',
        framesAnalyzed: 0,
        analysisStatus: 'pending'
      }
    ];

    setSharedTelemetryRows(parsedCsv.rows);
    setTelemetryWarnings(parsedCsv.warnings);
    setMapLayers(null);
    setImages(sceneItems);
    setActiveImageId('img-missing-meta');
    setScenarioName('Test Case: Missing & Conflicting Location Metadata');
    setScenarioDescription(
      'Verifies that missing camera parameters and conflicting GNSS rows (>350 m disagreement) produce "unavailable" locations instead of substituting drone GPS.'
    );

    await runBatchAnalysis(sceneItems);
  };

  const handleRunUnknownRoadNoResourcesTest = async () => {
    const parsedCsv = parseUavTelemetryCsv(DEMO_CHENNAI_TELEMETRY_CSV);
    const sceneItems: ImageSceneItem[] = [
      {
        imageId: 'img-velachery-01',
        fileName: 'velachery-no-road-status.jpg',
        locationLabel: 'Velachery, Chennai',
        sourceAttribution: DEMO_UAV_SOURCE,
        captureTimestamp: '2026-12-01T08:40:00Z',
        mediaKind: 'uav_image',
        sensorModality: 'uav_rgb',
        provenance: 'sample_public_domain',
        role: 'assessment',
        imageSrc: DEMO_UAV_IMAGE_URL,
        videoUrl: null,
        videoFrames: [],
        geoTiffMeta: null,
        telemetryRows: parsedCsv.rows,
        telemetryWarnings: parsedCsv.warnings,
        rawDetections: [],
        visionNote: 'Pending analysis',
        framesAnalyzed: 0,
        analysisStatus: 'pending'
      }
    ];

    setSharedTelemetryRows(parsedCsv.rows);
    setTelemetryWarnings(parsedCsv.warnings);
    setMapLayers(null);
    setUserResources([]);
    setImages(sceneItems);
    setActiveImageId('img-velachery-01');
    setScenarioName('Test Case: Unknown Road Status & Zero Resources');
    setScenarioDescription(
      'No flood/road-status layer and 0 resources. Scores are labeled "Prototype Priority Estimates"; adding a resource triggers an "ESTIMATED" Chennai route.'
    );

    await runBatchAnalysis(sceneItems);
  };

  const handleQueueMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setErrorMessage(null);

    try {
      const staged: ImageSceneItem[] = [];
      for (let idx = 0; idx < files.length; idx++) {
        const file = files[idx];
        const validation = validateUploadFile(file, 'media');
        if (!validation.ok) {
          setErrorMessage(validation.error);
          continue;
        }

        const safeName = sanitizeDisplayText(file.name, 80);
        const lower = file.name.toLowerCase();
        const newId = `img-up-${Date.now()}-${idx + 1}`;

        if (lower.endsWith('.tif') || lower.endsWith('.tiff')) {
          const meta = await parseGeoTiffFile(file);
          staged.push({
            imageId: newId,
            fileName: safeName,
            locationLabel: sanitizeDisplayText(uploadLocationLabel, 80),
            sourceAttribution: `Imported GeoTIFF: ${safeName}`,
            captureTimestamp: sanitizeDisplayText(uploadCaptureTime, 40),
            mediaKind: 'satellite_geotiff',
            sensorModality: uploadModality,
            provenance: 'imported_file',
            role: uploadRole,
            pairGroupId: uploadRole !== 'assessment' ? uploadPairId : undefined,
            imageSrc: meta.previewDataUrl,
            videoUrl: null,
            videoFrames: [],
            geoTiffMeta: meta,
            telemetryRows: [],
            telemetryWarnings: [],
            rawDetections: [],
            visionNote: 'Pending analysis — click "Analyze Images"',
            framesAnalyzed: 0,
            analysisStatus: 'pending'
          });
        } else if (file.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(lower)) {
          const url = URL.createObjectURL(file);
          staged.push({
            imageId: newId,
            fileName: safeName,
            locationLabel: sanitizeDisplayText(uploadLocationLabel, 80),
            sourceAttribution: `Imported UAV Video: ${safeName}`,
            captureTimestamp: sanitizeDisplayText(uploadCaptureTime, 40),
            mediaKind: 'uav_video',
            sensorModality: uploadModality,
            provenance: 'imported_file',
            role: uploadRole,
            imageSrc: null,
            videoUrl: url,
            videoFrames: [],
            geoTiffMeta: null,
            telemetryRows: [],
            telemetryWarnings: [],
            rawDetections: [],
            visionNote: 'Pending analysis — click "Analyze Images"',
            framesAnalyzed: 0,
            analysisStatus: 'pending'
          });
        } else {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () =>
              typeof reader.result === 'string'
                ? resolve(reader.result)
                : reject(new Error('Failed to read image file.'));
            reader.onerror = () => reject(new Error('File read error.'));
            reader.readAsDataURL(file);
          });
          staged.push({
            imageId: newId,
            fileName: safeName,
            locationLabel: sanitizeDisplayText(uploadLocationLabel, 80),
            sourceAttribution: `Imported File: ${safeName}`,
            captureTimestamp: sanitizeDisplayText(uploadCaptureTime, 40),
            mediaKind:
              uploadModality === 'uav_rgb' ? 'uav_image' : 'satellite_image',
            sensorModality: uploadModality,
            provenance: 'imported_file',
            role: uploadRole,
            pairGroupId: uploadRole !== 'assessment' ? uploadPairId : undefined,
            imageSrc: dataUrl,
            videoUrl: null,
            videoFrames: [],
            geoTiffMeta: null,
            telemetryRows: [],
            telemetryWarnings: [],
            rawDetections: [],
            visionNote: 'Pending analysis — click "Analyze Images"',
            framesAnalyzed: 0,
            analysisStatus: 'pending'
          });
        }
      }

      if (staged.length > 0) {
        setImages((prev) => [...prev, ...staged]);
        setActiveImageId(staged[0].imageId);
        setSelectedFrameIndex(0);
        if (scenarioName === 'No scenario loaded') {
          setScenarioName('Custom Chennai Uploaded Queue');
          setScenarioDescription('User-uploaded imagery staged for client-side analysis.');
        }
        setStatusMessage(
          `Queued ${staged.length} image(s). Click "Analyze Images" in Step 2.`
        );
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const handleUploadTelemetryCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateUploadFile(file, 'csv');
    if (!check.ok) {
      setErrorMessage(check.error);
      return;
    }
    const text = await file.text();
    const parsed = parseUavTelemetryCsv(text);
    setSharedTelemetryRows(parsed.rows);
    setTelemetryWarnings(parsed.warnings);
    setErrorMessage(null);
    setStatusMessage(
      `Loaded ${parsed.rows.length} UAV metadata row(s) from "${sanitizeDisplayText(file.name, 60)}".`
    );
  };

  const handleUploadGeoJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateUploadFile(file, 'geojson');
    if (!check.ok) {
      setErrorMessage(check.error);
      return;
    }
    try {
      const text = await file.text();
      const safeName = sanitizeDisplayText(file.name, 60);
      const parsed = parseMapLayersGeoJson(text, safeName, 'imported_file');
      setMapLayers(parsed);
      const importedResources: UserResource[] = parsed.features
        .filter((f) => f.role === 'resource' && f.geometry.type === 'Point')
        .map((f) => {
          const coords = (f.geometry as GeoJSON.Point).coordinates;
          return {
            id: `geojson-${f.id}`,
            name: sanitizeDisplayText(f.name, 80),
            type: 'response_team',
            lat: coords[1],
            lon: coords[0],
            available: true,
            notes: `Imported from ${safeName}`,
            source: 'geojson_imported'
          };
        });
      if (importedResources.length > 0) {
        setUserResources((prev) => [...prev, ...importedResources]);
      }
      setStatusMessage(
        `Loaded GeoJSON "${safeName}": ${parsed.features.length} feature(s).`
      );
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(
        `Invalid GeoJSON file: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleExportAnnotatedImage = async () => {
    if (!activeImage) return;
    const activeSrc =
      activeImage.videoFrames.length > 0
        ? (
            activeImage.videoFrames.find(
              (f) => f.frameIndex === selectedFrameIndex
            ) ?? activeImage.videoFrames[0]
          ).dataUrl
        : activeImage.imageSrc;
    if (!activeSrc) return;

    const frameDets =
      activeImage.videoFrames.length > 0
        ? activeImageDetections.filter((d) => d.frameIndex === selectedFrameIndex)
        : activeImageDetections;

    const { blob } = await createAnnotatedImagePng(
      activeSrc,
      frameDets,
      `FloodLens | ${activeImage.imageId} | ${activeImage.provenance}`
    );
    downloadBlob(blob, `floodlens-${activeImage.imageId}.png`);
  };

  const handleExportAnnotatedVideo = async () => {
    if (!activeImage?.videoUrl) return;
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const res = await renderAnnotatedVideoWebm(
        activeImage.videoUrl,
        activeImageDetections,
        `FloodLens (${activeImage.imageId})`,
        (msg) => setStatusMessage(msg)
      );
      if (annotatedVideoPreviewUrl) URL.revokeObjectURL(annotatedVideoPreviewUrl);
      setAnnotatedVideoPreviewUrl(res.objectUrl);
      setAnnotatedVideoBlob(res.blob);
      downloadBlob(res.blob, `floodlens-${activeImage.imageId}.webm`);
      setStatusMessage(
        `Annotated WebM video exported (${(res.blob.size / 1024).toFixed(1)} KB).`
      );
    } catch (err) {
      setErrorMessage(
        `Video export unavailable: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setIsBusy(false);
    }
  };

  const stampText = activeImage
    ? `FloodLens | ${activeImage.imageId} (${activeImage.sensorModality}) | ${activeImage.captureTimestamp}`
    : 'FloodLens';

  const pendingCount = images.filter((i) =>
    shouldReanalyzeImage(i, minConfidence)
  ).length;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <h1>
            <Radar size={22} color="#38bdf8" aria-hidden="true" />
            FloodLens
            <span className="badge badge-blue">Chennai Flood Prototype</span>
          </h1>
          <div className="topbar-sub">
            1. Add Images &rarr; 2. Analyze (Browser-Only) &rarr; 3. Review Ranked Locations
          </div>
        </div>
        <div className="topbar-actions" aria-live="polite">
          <span className="badge badge-slate">
            <Activity size={12} aria-hidden="true" /> {statusMessage}
          </span>
        </div>
      </header>

      <main>
        <WorkflowOverview
          onRunChennaiMultiDemo={handleRunChennaiMultiDemo}
          onRunMissingConflictTest={handleRunMissingConflictTest}
          onRunUnknownRoadNoResourcesTest={handleRunUnknownRoadNoResourcesTest}
          isBusy={isBusy}
        />

        {errorMessage && (
          <div className="notice-box notice-danger" role="alert" style={{ marginBottom: 16 }}>
            <strong>Notice / Error:</strong> {errorMessage}
          </div>
        )}

        {/* STEP 1: Add Multiple Images */}
        <section className="card" style={{ marginBottom: 16 }} aria-labelledby="step1-heading">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              marginBottom: 6
            }}
          >
            <h2 id="step1-heading" className="card-title" style={{ margin: 0 }}>
              <span className="step-pill">Step 1</span>
              <Upload size={17} color="#0369a1" aria-hidden="true" />
              Add Multiple Images &amp; Chennai Context Layers
            </h2>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="badge badge-blue">{scenarioName}</span>
              <span className="badge badge-slate">{images.length} queued</span>
              <button
                type="button"
                className="btn"
                style={{ padding: '4px 9px', fontSize: '0.75rem' }}
                onClick={() => {
                  setImages([]);
                  setActiveImageId(null);
                  setDamageResults([]);
                  setScenarioName('No scenario loaded');
                  setProgressPct(0);
                  setStatusMessage('Cleared image queue.');
                }}
                disabled={images.length === 0 || isBusy}
              >
                <Trash2 size={12} aria-hidden="true" /> Clear Queue
              </button>
            </div>
          </div>
          <p className="muted" style={{ margin: '0 0 10px' }}>
            {scenarioDescription}
          </p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
              gap: 8,
              marginBottom: 10
            }}
          >
            <div>
              <label htmlFor="upload-modality" style={{ fontSize: '0.76rem', fontWeight: 600, display: 'block' }}>
                Image Modality
              </label>
              <select
                id="upload-modality"
                value={uploadModality}
                onChange={(e) => setUploadModality(e.target.value as SensorModality)}
                style={{ width: '100%', padding: '6px', borderRadius: 6, border: '1px solid #94a3b8' }}
              >
                <option value="uav_rgb">UAV Color Photo/Video (RGB)</option>
                <option value="satellite_optical">Satellite Optical (Landsat/Sentinel-2)</option>
                <option value="satellite_sar">Satellite SAR (Sentinel-1 Radar)</option>
              </select>
            </div>
            <div>
              <label htmlFor="upload-role" style={{ fontSize: '0.76rem', fontWeight: 600, display: 'block' }}>
                Before / After Role
              </label>
              <select
                id="upload-role"
                value={uploadRole}
                onChange={(e) => setUploadRole(e.target.value as ImageRole)}
                style={{ width: '100%', padding: '6px', borderRadius: 6, border: '1px solid #94a3b8' }}
              >
                <option value="assessment">Single / Post-Event Assessment</option>
                <option value="before">Before (Pre-Event Baseline)</option>
                <option value="after">After (Post-Event Comparison)</option>
              </select>
            </div>
            <div>
              <label htmlFor="upload-loc" style={{ fontSize: '0.76rem', fontWeight: 600, display: 'block' }}>
                Chennai Location Label
              </label>
              <input
                id="upload-loc"
                type="text"
                value={uploadLocationLabel}
                onChange={(e) => setUploadLocationLabel(e.target.value)}
                style={{ width: '100%', padding: '6px', borderRadius: 6, border: '1px solid #94a3b8' }}
              />
            </div>
            <div>
              <label htmlFor="upload-time" style={{ fontSize: '0.76rem', fontWeight: 600, display: 'block' }}>
                Capture Timestamp (ISO)
              </label>
              <input
                id="upload-time"
                type="text"
                value={uploadCaptureTime}
                onChange={(e) => setUploadCaptureTime(e.target.value)}
                style={{ width: '100%', padding: '6px', borderRadius: 6, border: '1px solid #94a3b8' }}
              />
            </div>
            <div>
              <label htmlFor="upload-pair" style={{ fontSize: '0.76rem', fontWeight: 600, display: 'block' }}>
                Before/After Pair ID
              </label>
              <input
                id="upload-pair"
                type="text"
                value={uploadPairId}
                onChange={(e) => setUploadPairId(e.target.value)}
                disabled={uploadRole === 'assessment'}
                style={{ width: '100%', padding: '6px', borderRadius: 6, border: '1px solid #94a3b8' }}
              />
            </div>
          </div>

          <div className="input-row" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
            <div className="upload-box">
              <label htmlFor="media-upload">1. Add Image(s) / Video / GeoTIFF</label>
              <input
                id="media-upload"
                type="file"
                multiple
                accept="image/*,video/*,.tif,.tiff"
                onChange={handleQueueMedia}
                disabled={isBusy}
              />
              <div className="muted" style={{ marginTop: 4 }}>
                Max 15 MB image/GeoTIFF, 50 MB video
              </div>
            </div>

            <div className="upload-box">
              <label htmlFor="csv-upload">2. UAV Metadata CSV (Optional)</label>
              <input
                id="csv-upload"
                type="file"
                accept=".csv,text/csv"
                onChange={handleUploadTelemetryCsv}
                disabled={isBusy}
              />
              <div style={{ marginTop: 4 }}>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '3px 7px', fontSize: '0.74rem' }}
                  onClick={() =>
                    downloadBlob(
                      new Blob([getSampleTelemetryCsvTemplate()], { type: 'text/csv' }),
                      'uav-telemetry-template.csv'
                    )
                  }
                >
                  <Download size={12} aria-hidden="true" /> CSV Template
                </button>
              </div>
            </div>

            <div className="upload-box">
              <label htmlFor="geojson-upload">3. Map Layers GeoJSON (Optional)</label>
              <input
                id="geojson-upload"
                type="file"
                accept=".geojson,.json,application/geo+json"
                onChange={handleUploadGeoJson}
                disabled={isBusy}
              />
              <div style={{ marginTop: 4 }}>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '3px 7px', fontSize: '0.74rem' }}
                  onClick={() =>
                    downloadBlob(
                      new Blob([JSON.stringify(DEMO_CHENNAI_LAYERS_GEOJSON, null, 2)], {
                        type: 'application/geo+json'
                      }),
                      'sample-chennai-layers.geojson'
                    )
                  }
                >
                  <Download size={12} aria-hidden="true" /> Sample GeoJSON
                </button>
              </div>
            </div>

            <div className="upload-box">
              <label htmlFor="conf-slider">
                4. Confidence Threshold: {(minConfidence * 100).toFixed(0)}%
              </label>
              <input
                id="conf-slider"
                type="range"
                min={0.15}
                max={0.85}
                step={0.05}
                value={minConfidence}
                onChange={(e) => setMinConfidence(Number(e.target.value))}
                style={{ width: '100%' }}
              />
              <div className="muted" style={{ marginTop: 4 }}>
                Re-analyzes only changed threshold items
              </div>
            </div>
          </div>

          {telemetryWarnings.length > 0 && (
            <div className="notice-box notice-warn">
              {telemetryWarnings.join(' | ')}
            </div>
          )}
        </section>

        {/* STEP 2: Analyze Batch (Efficiency: cache unchanged + progress + cancel) */}
        <section className="card" style={{ marginBottom: 16 }} aria-labelledby="step2-heading">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10
            }}
          >
            <div>
              <h2 id="step2-heading" className="card-title" style={{ margin: 0 }}>
                <span className="step-pill">Step 2</span>
                Analyze Staged Images ({pendingCount} pending / {images.length} total)
              </h2>
              <p className="muted" style={{ margin: '3px 0 0' }}>
                Unchanged images remain cached to save compute. You can cancel a long batch anytime.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void runBatchAnalysis()}
                disabled={isBusy || images.length === 0}
              >
                <Play size={14} aria-hidden="true" />
                Analyze Images
              </button>
              {isBusy && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    cancelBatchRef.current = true;
                  }}
                >
                  <Square size={14} aria-hidden="true" /> Cancel Batch
                </button>
              )}
            </div>
          </div>

          {(isBusy || progressPct > 0) && (
            <div style={{ marginTop: 10 }}>
              <div
                className="progress-track"
                role="progressbar"
                aria-label="Batch image analysis progress"
                aria-valuenow={progressPct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div className="progress-fill" style={{ width: `${progressPct}%` }} />
              </div>
            </div>
          )}

          {images.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
              {images.map((img) => (
                <button
                  key={img.imageId}
                  type="button"
                  className={`btn ${activeImage?.imageId === img.imageId ? 'btn-primary' : ''}`}
                  style={{ padding: '5px 10px', fontSize: '0.77rem' }}
                  onClick={() => {
                    setActiveImageId(img.imageId);
                    setSelectedFrameIndex(0);
                  }}
                >
                  {img.imageId} &bull; {img.sensorModality} &bull; [{img.analysisStatus}]
                </button>
              ))}
            </div>
          )}
        </section>

        {/* STEP 3: Review Preview, Map, Ranked Locations, Resources & Exports */}
        <div className="grid-2">
          <section className="card" aria-labelledby="preview-heading">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
                marginBottom: 8
              }}
            >
              <h2 id="preview-heading" className="card-title" style={{ margin: 0 }}>
                <span className="step-pill">Step 3</span>
                <FileImage size={17} color="#0369a1" aria-hidden="true" />
                Active Image &amp; Exports
              </h2>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '5px 10px', fontSize: '0.78rem' }}
                  onClick={handleExportAnnotatedImage}
                  disabled={
                    !activeImage ||
                    (!activeImage.imageSrc && activeImage.videoFrames.length === 0)
                  }
                >
                  <Download size={13} aria-hidden="true" /> PNG
                </button>
                {activeImage?.videoUrl && (
                  <button
                    type="button"
                    className="btn btn-amber"
                    style={{ padding: '5px 10px', fontSize: '0.78rem' }}
                    onClick={handleExportAnnotatedVideo}
                    disabled={isBusy}
                  >
                    <Film size={13} aria-hidden="true" /> Export WebM Video
                  </button>
                )}
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '5px 10px', fontSize: '0.78rem' }}
                  onClick={() => exportDetectionsCsv(geolocatedDetections)}
                  disabled={geolocatedDetections.length === 0}
                >
                  <FileSpreadsheet size={13} aria-hidden="true" /> CSV
                </button>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '5px 10px', fontSize: '0.78rem' }}
                  onClick={() => exportDetectionsGeoJson(geolocatedDetections)}
                  disabled={geolocatedDetections.length === 0}
                >
                  <Download size={13} aria-hidden="true" /> GeoJSON
                </button>
              </div>
            </div>

            {activeImage && (
              <div style={{ marginBottom: 8 }}>
                <div className="pill-list">
                  <span className="badge badge-blue">{activeImage.locationLabel}</span>
                  <span className="badge badge-slate">{activeImage.captureTimestamp}</span>
                  <span className="badge badge-amber">{activeImage.provenance}</span>
                  <span className="badge badge-green">{activeImage.analysisStatus}</span>
                </div>
                <div className="muted">{activeImage.sourceAttribution}</div>
              </div>
            )}

            <DetectionOverlayCanvas
              imageSrc={activeImage?.imageSrc ?? null}
              frames={activeImage?.videoFrames ?? []}
              selectedFrameIndex={selectedFrameIndex}
              onSelectFrame={setSelectedFrameIndex}
              detections={activeImageDetections}
              stampText={stampText}
            />

            {activeImage?.visionNote && (
              <div className="muted" style={{ marginTop: 6 }}>
                <strong>Model Note:</strong> {activeImage.visionNote}
              </div>
            )}

            {annotatedVideoPreviewUrl && annotatedVideoBlob && (
              <div style={{ marginTop: 10 }}>
                <div className="muted" style={{ marginBottom: 4 }}>
                  Exported Annotated Video Preview (
                  {(annotatedVideoBlob.size / 1024).toFixed(1)} KB):
                </div>
                <video
                  src={annotatedVideoPreviewUrl}
                  controls
                  style={{ width: '100%', maxHeight: 220, borderRadius: 8 }}
                />
              </div>
            )}
          </section>

          <section className="card" aria-labelledby="map-heading">
            <h2 id="map-heading" className="card-title">
              <MapIcon size={17} color="#0369a1" aria-hidden="true" />
              Chennai Geospatial Map &amp; Suggested Routes
            </h2>
            <MapPanel
              images={imagesWithTelemetry}
              detections={geolocatedDetections}
              mapLayers={mapLayers}
              userResources={userResources}
              routes={routes}
              pickOnMapMode={pickOnMapMode}
              onMapPickCoords={(lat, lon) => {
                setPickedCoords({ lat, lon });
                setPickOnMapMode(false);
              }}
            />
          </section>
        </div>

        <ResourceManager
          resources={userResources}
          onAddResource={(res) => setUserResources((prev) => [...prev, res])}
          onToggleAvailable={(id) =>
            setUserResources((prev) =>
              prev.map((r) => (r.id === id ? { ...r, available: !r.available } : r))
            )
          }
          onRemoveResource={(id) =>
            setUserResources((prev) => prev.filter((r) => r.id !== id))
          }
          onClearAllResources={() => setUserResources([])}
          pickOnMapMode={pickOnMapMode}
          onTogglePickOnMap={() => setPickOnMapMode((v) => !v)}
          pickedCoords={pickedCoords}
        />

        <StagePipelineView report={report} detections={geolocatedDetections} />
      </main>
    </div>
  );
}

export default App;
