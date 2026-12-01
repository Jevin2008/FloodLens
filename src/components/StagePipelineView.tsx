import React from 'react';
import {
  CheckCircle2,
  Compass,
  Cpu,
  Eye,
  FileSpreadsheet,
  ListOrdered,
  Route,
  ShieldAlert
} from 'lucide-react';
import { GeolocatedDetection, PipelineReport } from '../types/floodlens';

interface StagePipelineViewProps {
  report: PipelineReport | null;
  detections: GeolocatedDetection[];
}

function tierBadgeClass(tier: string): string {
  if (tier === 'Critical') return 'badge badge-red';
  if (tier === 'High') return 'badge badge-amber';
  if (tier === 'Moderate') return 'badge badge-blue';
  return 'badge badge-slate';
}

function locationBadgeClass(status: GeolocatedDetection['locationStatus']): string {
  if (status === 'georeferenced_raster' || status === 'estimated_uav_pinhole') {
    return 'badge badge-green';
  }
  if (status === 'approximate_partial_metadata') return 'badge badge-amber';
  return 'badge badge-red';
}

export const StagePipelineView: React.FC<StagePipelineViewProps> = ({
  report,
  detections
}) => {
  if (!report) {
    return (
      <section className="card" style={{ marginTop: 16 }} aria-labelledby="stages-empty-heading">
        <h2 id="stages-empty-heading" className="card-title">
          <Cpu size={18} color="#0369a1" aria-hidden="true" />
          Step 3 — Ranked Locations &amp; Cooperating Analysis Stages
        </h2>
        <p className="muted" style={{ margin: 0 }}>
          Add images and click Analyze (or run a demo preset) to review ranked Chennai priority
          estimates, before/after change screening, resource assignments, and exports.
        </p>
      </section>
    );
  }

  return (
    <section style={{ marginTop: 16 }} aria-labelledby="ranked-table-heading">
      {/* Accessible Ranked List / Table Equivalent (no visual map required) */}
      <div className="card">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            marginBottom: 8
          }}
        >
          <h2 id="ranked-table-heading" className="card-title" style={{ margin: 0 }}>
            <ListOrdered size={18} color="#0369a1" aria-hidden="true" />
            Ranked Chennai Locations — {report.priorityTerminology}
          </h2>
          <span className="badge badge-slate">
            {report.stage3GeospatialAndAccess.zonesEvaluated} Ranked Location(s)
          </span>
        </div>

        <div className="table-wrap">
          <table aria-label="Ranked priority locations and dispatch recommendations">
            <thead>
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">Location &amp; Coordinates</th>
                <th scope="col">Priority Score</th>
                <th scope="col">Evidence Used</th>
                <th scope="col">Assigned Resource &amp; Route Status</th>
              </tr>
            </thead>
            <tbody>
              {report.stage3GeospatialAndAccess.zones.map((z, idx) => {
                const rec = report.stage4ResponsePlanning.recommendations.find(
                  (r) => r.zoneId === z.id
                );
                return (
                  <tr key={z.id}>
                    <td className="mono">#{idx + 1}</td>
                    <td>
                      <strong>{z.title}</strong>
                      <div className="mono">
                        {z.lat !== undefined && z.lon !== undefined
                          ? `${z.lat.toFixed(5)}, ${z.lon.toFixed(5)}`
                          : 'Location unavailable'}
                      </div>
                      <div className="muted">
                        Images: {z.sourceImageIds.join(', ')}
                      </div>
                    </td>
                    <td>
                      <span className={tierBadgeClass(z.tier)}>
                        {z.tier} ({z.score}/100)
                      </span>
                      <div className="muted" style={{ marginTop: 4 }}>
                        {report.hasValidatedFloodLayer
                          ? 'Uploaded GIS layer'
                          : 'Prototype priority estimate'}
                      </div>
                    </td>
                    <td>
                      <ul style={{ margin: 0, paddingLeft: 16 }}>
                        {z.evidence.map((ev, i) => (
                          <li key={i}>{ev}</li>
                        ))}
                      </ul>
                      {z.missingInputs.length > 0 && (
                        <div className="muted" style={{ marginTop: 3 }}>
                          Missing: {z.missingInputs.join('; ')}
                        </div>
                      )}
                    </td>
                    <td>
                      <div>
                        <strong>Resource:</strong>{' '}
                        {rec?.assignedResource ?? 'None assigned (none available)'}
                      </div>
                      {rec?.route ? (
                        <div style={{ marginTop: 4 }}>
                          <span
                            className={`badge ${
                              rec.route.routeStatus === 'estimated_unknown_conditions'
                                ? 'badge-amber'
                                : rec.route.routeStatus === 'avoiding_blocked_roads'
                                  ? 'badge-green'
                                  : 'badge-red'
                            }`}
                          >
                            {rec.route.routeStatus === 'estimated_unknown_conditions'
                              ? 'ESTIMATED route (road conditions unknown)'
                              : rec.route.routeStatus === 'avoiding_blocked_roads'
                                ? 'Avoids known flooded/blocked roads'
                                : 'No unblocked road route'}
                          </span>
                          {rec.route.roadNames.length > 0 && (
                            <div className="muted" style={{ marginTop: 2 }}>
                              {(rec.route.distanceM / 1000).toFixed(2)} km via{' '}
                              {rec.route.roadNames.join(' → ')}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="muted">No route calculated</div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4 Cooperating Analysis Stages */}
      <div className="grid-stages">
        <div className="card">
          <h3 className="card-title">
            <Eye size={17} color="#0369a1" aria-hidden="true" />
            Stage 1 — Sensor-Matched Object Detection
            <span className="badge badge-blue">
              {report.stage1ObjectDetection.imagesProcessed} Image(s)
            </span>
          </h3>
          <div className="pill-list">
            <span className="badge badge-slate">
              Frames: {report.stage1ObjectDetection.framesAnalyzed}
            </span>
            <span className="badge badge-blue">
              Raw detections: {report.stage1ObjectDetection.totalRawDetections}
            </span>
            <span className="badge badge-green">
              Unique objects: {report.stage3GeospatialAndAccess.uniqueDetectionsCount}
            </span>
          </div>
          <p className="muted" style={{ margin: '6px 0' }}>
            <strong>Models run:</strong>{' '}
            {report.stage1ObjectDetection.modelsUsed.length > 0
              ? report.stage1ObjectDetection.modelsUsed.join(' | ')
              : 'None (e.g. SAR imagery skipped RGB detector)'}
          </p>
          <p className="muted" style={{ margin: '4px 0' }}>
            <strong>Unique class counts:</strong>{' '}
            {Object.keys(report.stage1ObjectDetection.classBreakdown).length > 0
              ? Object.entries(report.stage1ObjectDetection.classBreakdown)
                  .map(([k, v]) => `${k}: ${v}`)
                  .join(', ')
              : 'None'}
          </p>
          {report.stage1ObjectDetection.skippedOrLimitedImages.map((item) => (
            <div key={item.imageId} className="notice-box notice-warn">
              <strong>{item.imageId}:</strong> {item.reason}
            </div>
          ))}
        </div>

        <div className="card">
          <h3 className="card-title">
            <ShieldAlert size={17} color="#b45309" aria-hidden="true" />
            Stage 2 — Damage &amp; Change Assessment
            <span className="badge badge-amber">
              {report.stage2DamageAssessment.pairsEvaluated} Pair(s)
            </span>
          </h3>
          <p className="muted" style={{ margin: '0 0 8px' }}>
            {report.stage2DamageAssessment.note}
          </p>
          {report.stage2DamageAssessment.results.length === 0 ? (
            <div className="notice-box notice-info">
              No Before/After image pair loaded for the same location. Visible damage is{' '}
              <strong>not assessed</strong>.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {report.stage2DamageAssessment.results.map((dmg) => (
                <div
                  key={dmg.pairId}
                  style={{
                    border: '1px solid #cbd5e1',
                    borderRadius: 8,
                    padding: 10,
                    background: '#fffbeb',
                    fontSize: '0.82rem'
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 6,
                      flexWrap: 'wrap'
                    }}
                  >
                    <strong>{dmg.locationLabel}</strong>
                    <span className="badge badge-red">UNCERTAIN — HUMAN REVIEW REQUIRED</span>
                  </div>
                  <div className="pill-list">
                    <span className="badge badge-slate">{dmg.methodName}</span>
                    <span className="badge badge-amber">
                      Est. Impact: {dmg.estimatedImpactTier} (Conf {(dmg.confidence * 100).toFixed(0)}%)
                    </span>
                    <span className="badge badge-blue">
                      Changed area: {dmg.changedAreaPercent}% | Water shift: {dmg.waterShiftPercent}%
                    </span>
                  </div>
                  <div className="muted">
                    Source pair: <span className="mono">{dmg.beforeImageId}</span> ({dmg.beforeTimestamp}) →{' '}
                    <span className="mono">{dmg.afterImageId}</span> ({dmg.afterTimestamp})
                  </div>
                  <p style={{ margin: '4px 0 6px' }}>{dmg.summary}</p>
                  <img
                    src={dmg.diffPreviewDataUrl}
                    alt={`Before and after change grid preview for ${dmg.locationLabel}`}
                    style={{
                      width: '100%',
                      maxHeight: 140,
                      objectFit: 'contain',
                      borderRadius: 6,
                      border: '1px solid #cbd5e1',
                      background: '#0f172a'
                    }}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <h3 className="card-title">
            <Compass size={17} color="#0369a1" aria-hidden="true" />
            Stage 3 — Geospatial, Deduplication &amp; Access
            <span className="badge badge-green">
              {report.stage3GeospatialAndAccess.duplicatesMergedCount} Overlap Merged
            </span>
          </h3>
          <div className="pill-list">
            <span className="badge badge-green">
              Located: {report.stage3GeospatialAndAccess.georeferencedCount}
            </span>
            <span className="badge badge-amber">
              Approximate: {report.stage3GeospatialAndAccess.approximateCount}
            </span>
            <span className="badge badge-red">
              Unavailable: {report.stage3GeospatialAndAccess.unavailableCount}
            </span>
            <span className="badge badge-slate">
              Road Status: {report.stage3GeospatialAndAccess.roadStatusSource}
            </span>
          </div>
          <p style={{ margin: '6px 0', fontSize: '0.84rem' }}>
            <strong>Positional Error vs. Ground Truth:</strong>{' '}
            {report.stage3GeospatialAndAccess.errorStatusText}
          </p>
          {report.stage3GeospatialAndAccess.missingMapLayers.length > 0 && (
            <div className="notice-box notice-warn">
              <strong>Missing inputs (not invented):</strong>{' '}
              {report.stage3GeospatialAndAccess.missingMapLayers.join(', ')}
            </div>
          )}
        </div>

        <div className="card">
          <h3 className="card-title">
            <CheckCircle2 size={17} color="#047857" aria-hidden="true" />
            Stage 4 — Resource Dispatch &amp; Chennai Routes
            <span className="badge badge-slate">Deterministic Rules (No API)</span>
          </h3>
          <p style={{ margin: '4px 0 6px', fontSize: '0.85rem' }}>
            {report.stage4ResponsePlanning.executiveSummary}
          </p>
          <p className="muted" style={{ margin: '0 0 10px' }}>
            {report.stage4ResponsePlanning.plannerNote}
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {report.stage4ResponsePlanning.recommendations.map((rec) => (
              <div
                key={rec.zoneId}
                style={{
                  border: '1px solid #cbd5e1',
                  borderRadius: 8,
                  padding: 9,
                  background: '#ffffff',
                  fontSize: '0.82rem'
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    marginBottom: 4
                  }}
                >
                  <strong>{rec.zoneTitle}</strong>
                  <span className={tierBadgeClass(rec.priorityTier)}>
                    {rec.priorityTier} ({rec.score}/100)
                  </span>
                </div>
                <div>
                  <strong>Action:</strong> {rec.action}
                </div>
                <div>
                  <strong>Recommended Resource:</strong>{' '}
                  {rec.assignedResource ?? 'None assigned (no available resource)'}
                </div>
                {rec.route && (
                  <div
                    style={{
                      marginTop: 5,
                      padding: 7,
                      borderRadius: 6,
                      background:
                        rec.route.routeStatus === 'estimated_unknown_conditions'
                          ? '#fffbeb'
                          : '#f0fdf4',
                      border: '1px solid #cbd5e1'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Route size={13} aria-hidden="true" />
                      <strong>
                        Chennai Route ({(rec.route.distanceM / 1000).toFixed(2)} km):
                      </strong>
                      <span
                        className={`badge ${
                          rec.route.routeStatus === 'estimated_unknown_conditions'
                            ? 'badge-amber'
                            : rec.route.routeStatus === 'avoiding_blocked_roads'
                              ? 'badge-green'
                              : 'badge-red'
                        }`}
                      >
                        {rec.route.routeStatus === 'estimated_unknown_conditions'
                          ? 'ESTIMATED (road conditions unknown)'
                          : rec.route.routeStatus === 'avoiding_blocked_roads'
                            ? 'Avoids known flooded/blocked roads'
                            : 'No unblocked road route'}
                      </span>
                    </div>
                    {rec.route.roadNames.length > 0 && (
                      <div className="muted" style={{ marginTop: 2 }}>
                        Path: {rec.route.roadNames.join(' → ')}
                      </div>
                    )}
                    <div style={{ fontSize: '0.77rem', marginTop: 2 }}>
                      {rec.route.statusNote}
                    </div>
                  </div>
                )}
                {rec.limitations.length > 0 && (
                  <div style={{ color: '#78350f', fontSize: '0.78rem', marginTop: 3 }}>
                    {rec.limitations.join(' ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Canonical Detection Records Table */}
      <div className="card" style={{ marginTop: 16 }}>
        <h3 className="card-title">
          <FileSpreadsheet size={17} color="#0369a1" aria-hidden="true" />
          Georeferenced Detection Records ({detections.length} raw /{' '}
          {report.stage3GeospatialAndAccess.uniqueDetectionsCount} unique)
        </h3>
        {detections.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No object detections in active assessment images (or RGB detection skipped for SAR).
          </p>
        ) : (
          <div className="table-wrap">
            <table aria-label="Georeferenced detection records">
              <thead>
                <tr>
                  <th scope="col">ID</th>
                  <th scope="col">Image / Source / Time</th>
                  <th scope="col">Sensor / Model</th>
                  <th scope="col">Class (Conf.)</th>
                  <th scope="col">BBox</th>
                  <th scope="col">Location Status &amp; Method</th>
                  <th scope="col">Uncertainty</th>
                  <th scope="col">Lat / Lon</th>
                  <th scope="col">Dedupe Group</th>
                  <th scope="col">Review</th>
                  <th scope="col">GT Error</th>
                  <th scope="col">Note</th>
                </tr>
              </thead>
              <tbody>
                {detections.map((d) => (
                  <tr key={d.id}>
                    <td className="mono">{d.id}</td>
                    <td style={{ maxWidth: 210, fontSize: '0.76rem' }}>
                      <span className="mono">{d.imageId}</span>
                      <br />
                      <span className="mono">{d.captureTimestamp}</span>
                      <br />
                      <span className="muted">{d.imageSourceLabel}</span>
                    </td>
                    <td style={{ maxWidth: 180, fontSize: '0.75rem' }}>
                      <span className="badge badge-slate">{d.sensorModality}</span>
                      <br />
                      {d.modelName}
                    </td>
                    <td>
                      <strong>{d.className}</strong> ({(d.confidence * 100).toFixed(1)}%)
                    </td>
                    <td className="mono">[{d.bbox.join(', ')}]</td>
                    <td>
                      <span className={locationBadgeClass(d.locationStatus)}>
                        {d.locationStatus}
                      </span>
                      <div className="mono" style={{ fontSize: '0.72rem', marginTop: 2 }}>
                        {d.locationMethod}
                      </div>
                    </td>
                    <td className="mono">
                      {d.uncertaintyM !== undefined ? `±${d.uncertaintyM} m` : 'Unavailable'}
                    </td>
                    <td className="mono">
                      {d.lat !== undefined && d.lon !== undefined
                        ? `${d.lat.toFixed(5)}, ${d.lon.toFixed(5)}`
                        : 'Unavailable'}
                    </td>
                    <td className="mono">
                      {d.duplicateGroupId}
                      <br />
                      <span
                        className={`badge ${d.isPrimaryUnique ? 'badge-green' : 'badge-slate'}`}
                      >
                        {d.isPrimaryUnique ? 'Unique' : 'Duplicate merged'}
                      </span>
                    </td>
                    <td>
                      {d.needsHumanReview ? (
                        <span className="badge badge-amber">Review</span>
                      ) : (
                        <span className="badge badge-slate">OK</span>
                      )}
                    </td>
                    <td className="mono">
                      {d.groundTruthErrorM !== undefined
                        ? `${d.groundTruthErrorM.toFixed(2)} m`
                        : 'Not measured'}
                    </td>
                    <td style={{ maxWidth: 220, fontSize: '0.75rem' }}>{d.locationNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
