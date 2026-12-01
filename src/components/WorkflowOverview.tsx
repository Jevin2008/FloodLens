import React from 'react';
import { AlertTriangle, ExternalLink, Info, Layers, Play } from 'lucide-react';

interface WorkflowOverviewProps {
  onRunChennaiMultiDemo: () => void;
  onRunMissingConflictTest: () => void;
  onRunUnknownRoadNoResourcesTest: () => void;
  isBusy: boolean;
}

export const WorkflowOverview: React.FC<WorkflowOverviewProps> = ({
  onRunChennaiMultiDemo,
  onRunMissingConflictTest,
  onRunUnknownRoadNoResourcesTest,
  isBusy
}) => {
  return (
    <section className="card" style={{ marginBottom: 16 }} aria-labelledby="overview-heading">
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 12
        }}
      >
        <div style={{ maxWidth: 820 }}>
          <h2 id="overview-heading" className="card-title" style={{ fontSize: '1.1rem' }}>
            <Layers size={18} color="#0369a1" aria-hidden="true" />
            Chennai Flood Assessment Workflow (3 Steps, No API Key Required)
          </h2>
          <p style={{ margin: '0 0 8px', fontSize: '0.9rem', color: '#1e293b' }}>
            Built for Chennai flood response planning: add multiple UAV or satellite images,
            analyze them in-browser using Google&rsquo;s <strong>TensorFlow.js COCO-SSD</strong>{' '}
            (no API keys or cloud uploads), and review ranked priority estimates and Chennai road
            routes.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onRunChennaiMultiDemo}
            disabled={isBusy}
          >
            <Play size={15} aria-hidden="true" />
            Run Demo: Chennai Multi-Location + Sentinel-1 SAR
          </button>
          <button
            type="button"
            className="btn"
            onClick={onRunMissingConflictTest}
            disabled={isBusy}
          >
            Test: Missing &amp; Conflicting Metadata
          </button>
          <button
            type="button"
            className="btn"
            onClick={onRunUnknownRoadNoResourcesTest}
            disabled={isBusy}
          >
            Test: Unknown Roads &amp; No Resources
          </button>
        </div>
      </div>

      <div className="workflow-steps">
        <div className="workflow-step">
          <strong>Step 1 — Add Multiple Images</strong>
          Queue UAV RGB photos/videos, optical Landsat/Sentinel-2 GeoTIFFs, or Sentinel-1 SAR
          images with capture timestamps and optional telemetry/GIS layers.
        </div>
        <div className="workflow-step">
          <strong>Step 2 — Analyze (With Cache &amp; Cancel)</strong>
          Runs sensor-matched detection &amp; before/after change screening in-browser, skips
          unchanged cached images, and lets you cancel long batches.
        </div>
        <div className="workflow-step">
          <strong>Step 3 — Review Ranked Locations</strong>
          Inspect deduplicated priority estimates (table + map), Chennai road routes, evidence
          across 4 cooperating stages, and CSV/GeoJSON exports.
        </div>
      </div>

      <div className="grid-2" style={{ marginTop: 10 }}>
        <div className="notice-box notice-warn" style={{ marginTop: 0 }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
            <div>
              <strong>Honesty &amp; Google Services Note:</strong> Prototype only — not a
              field-ready emergency system. Uses in-browser <strong>TensorFlow.js</strong> (no API
              key) and <strong>Google Antigravity</strong> for development; no Gemini, Google Maps,
              or Firebase cloud services are used. Without validated flood-history/elevation layers,
              rankings are labeled <strong>&ldquo;prototype priority estimates.&rdquo;</strong>
            </div>
          </div>
        </div>

        <div className="notice-box notice-info" style={{ marginTop: 0 }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
            <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
            <div>
              <strong>Official Satellite Portals (Manual Download):</strong>{' '}
              <a
                href="https://browser.dataspace.copernicus.eu/"
                target="_blank"
                rel="noreferrer"
                style={{ color: '#075985', fontWeight: 700 }}
              >
                Copernicus Browser (Sentinel-1 SAR / Sentinel-2) <ExternalLink size={12} aria-hidden="true" />
              </a>{' '}
              &bull;{' '}
              <a
                href="https://bhuvan-app1.nrsc.gov.in/disaster/disaster.php?id=flood"
                target="_blank"
                rel="noreferrer"
                style={{ color: '#075985', fontWeight: 700 }}
              >
                ISRO Bhuvan Flood Products <ExternalLink size={12} aria-hidden="true" />
              </a>{' '}
              (availability depends on event &amp; satellite pass).
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
