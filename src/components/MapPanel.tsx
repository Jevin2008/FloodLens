import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CHENNAI_ROAD_EDGES, CHENNAI_ROAD_NODES } from '../data/chennaiRoads';
import {
  ChennaiRouteResult,
  GeolocatedDetection,
  ImageSceneItem,
  ImportedMapLayers,
  UserResource
} from '../types/floodlens';
import { lineGeometryIntersectsPolygon } from '../utils/geoMath';

interface MapPanelProps {
  images: ImageSceneItem[];
  detections: GeolocatedDetection[];
  mapLayers: ImportedMapLayers | null;
  userResources: UserResource[];
  routes: ChennaiRouteResult[];
  pickOnMapMode: boolean;
  onMapPickCoords: (lat: number, lon: number) => void;
}

/**
 * Builds Leaflet popup content using DOM textContent nodes (never HTML string
 * interpolation) to prevent XSS from uploaded GeoJSON, CSV, or resource fields.
 */
function buildSafePopupNode(
  title: string,
  lines: Array<{ label?: string; text: string }>
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.fontSize = '12px';
  wrap.style.lineHeight = '1.4';

  const heading = document.createElement('strong');
  heading.textContent = title;
  wrap.appendChild(heading);

  for (const line of lines) {
    const row = document.createElement('div');
    if (line.label) {
      const lbl = document.createElement('span');
      lbl.style.fontWeight = '600';
      lbl.textContent = `${line.label}: `;
      row.appendChild(lbl);
    }
    row.appendChild(document.createTextNode(line.text));
    wrap.appendChild(row);
  }
  return wrap;
}

export const MapPanel: React.FC<MapPanelProps> = ({
  images,
  detections,
  mapLayers,
  userResources,
  routes,
  pickOnMapMode,
  onMapPickCoords
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const pickModeRef = useRef<boolean>(pickOnMapMode);
  const onPickRef = useRef(onMapPickCoords);

  useEffect(() => {
    pickModeRef.current = pickOnMapMode;
    onPickRef.current = onMapPickCoords;
  }, [pickOnMapMode, onMapPickCoords]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [13.005, 80.233],
      zoom: 13
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19
    }).addTo(map);

    map.on('click', (ev: L.LeafletMouseEvent) => {
      if (pickModeRef.current) {
        onPickRef.current(ev.latlng.lat, ev.latlng.lng);
      }
    });

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const bounds = L.latLngBounds([]);

    // 1. Mapped Chennai Road Network base graph
    const nodeMap = new Map(CHENNAI_ROAD_NODES.map((n) => [n.id, n]));
    for (const edge of CHENNAI_ROAD_EDGES) {
      const a = nodeMap.get(edge.from);
      const b = nodeMap.get(edge.to);
      if (!a || !b) continue;
      L.polyline(
        [
          [a.lat, a.lon],
          [b.lat, b.lon]
        ],
        {
          color: '#64748b',
          weight: 2,
          opacity: 0.6
        }
      )
        .bindPopup(
          buildSafePopupNode(edge.name, [
            { text: 'Mapped Chennai road context (passability unknown unless flood/status layer loaded)' }
          ])
        )
        .addTo(group);
    }

    // 2. GeoTIFF raster overlays from usable WGS84 GeoTIFF images
    for (const img of images) {
      if (img.geoTiffMeta && img.geoTiffMeta.isUsableWgs84) {
        const [west, south, east, north] = img.geoTiffMeta.bbox;
        L.imageOverlay(
          img.geoTiffMeta.previewDataUrl,
          [
            [south, west],
            [north, east]
          ],
          { opacity: 0.78 }
        ).addTo(group);
        bounds.extend([south, west]);
        bounds.extend([north, east]);
      }
    }

    // 3. Imported / Demo GeoJSON layers
    const features = mapLayers?.features ?? [];
    const floodPolys = features.filter((f) => f.role === 'flood_zone');

    for (const feat of features) {
      const propStatus = String(
        feat.properties.status ?? feat.properties.condition ?? ''
      ).toLowerCase();
      const isFloodedRoad =
        feat.role === 'road' &&
        (propStatus === 'flooded' ||
          propStatus === 'blocked' ||
          floodPolys.some((fp) =>
            lineGeometryIntersectsPolygon(feat.geometry, fp.geometry)
          ));

      const layer = L.geoJSON(
        {
          type: 'Feature',
          geometry: feat.geometry,
          properties: feat.properties
        } as GeoJSON.Feature,
        {
          style: () => {
            if (feat.role === 'flood_zone') {
              return {
                color: '#0369a1',
                weight: 2,
                fillColor: '#38bdf8',
                fillOpacity: 0.3
              };
            }
            if (feat.role === 'road') {
              return {
                color: isFloodedRoad ? '#dc2626' : '#15803d',
                weight: 4,
                dashArray: isFloodedRoad ? '7 5' : undefined
              };
            }
            return { color: '#475569', weight: 2 };
          },
          pointToLayer: (_geoFeat, latlng) => {
            if (feat.role === 'facility') {
              return L.circleMarker(latlng, {
                radius: 8,
                color: '#312e81',
                fillColor: '#6366f1',
                fillOpacity: 0.9,
                weight: 2
              });
            }
            if (feat.role === 'ground_truth') {
              return L.circleMarker(latlng, {
                radius: 6,
                color: '#701a75',
                fillColor: '#d946ef',
                fillOpacity: 0.85,
                weight: 2
              });
            }
            return L.circleMarker(latlng, {
              radius: 5,
              color: '#334155',
              fillColor: '#94a3b8',
              fillOpacity: 0.85
            });
          }
        }
      );

      const popupLines: Array<{ label?: string; text: string }> = [
        { label: 'Role', text: feat.role },
        { label: 'Source', text: mapLayers?.provenance ?? 'unknown' }
      ];
      if (feat.role === 'road') {
        popupLines.push({
          label: 'Condition',
          text: isFloodedRoad
            ? 'Flooded/Blocked (per supplied layer)'
            : 'Not marked flooded'
        });
      }
      layer.bindPopup(buildSafePopupNode(feat.name, popupLines));
      layer.addTo(group);
      const lb = layer.getBounds();
      if (lb.isValid()) bounds.extend(lb);
    }

    // 4. Suggested Chennai Routes
    routes.forEach((rt) => {
      if (rt.pathCoords.length < 2) return;
      const isEstimated = rt.routeStatus === 'estimated_unknown_conditions';
      L.polyline(rt.pathCoords, {
        color: isEstimated ? '#d97706' : '#047857',
        weight: 5,
        dashArray: isEstimated ? '8 6' : undefined,
        opacity: 0.92
      })
        .bindPopup(
          buildSafePopupNode(`Route for ${rt.resourceName}`, [
            { label: 'Distance', text: `~${(rt.distanceM / 1000).toFixed(2)} km` },
            { label: 'Roads', text: rt.roadNames.join(' → ') },
            { text: rt.statusNote }
          ])
        )
        .addTo(group);
      rt.pathCoords.forEach((pt) => bounds.extend(pt));
    });

    // 5. User-entered / Active Resources
    userResources.forEach((res) => {
      L.circleMarker([res.lat, res.lon], {
        radius: 8,
        color: '#78350f',
        fillColor: res.available ? '#f59e0b' : '#cbd5e1',
        fillOpacity: 0.95,
        weight: 2
      })
        .bindPopup(
          buildSafePopupNode(res.name, [
            {
              label: 'Type',
              text: `${res.type} (${res.available ? 'Available' : 'Unavailable'})`
            },
            { label: 'Source', text: res.source },
            { label: 'Notes', text: res.notes }
          ])
        )
        .addTo(group);
      bounds.extend([res.lat, res.lon]);
    });

    // 6. UAV Platform GPS markers
    images.forEach((img) => {
      img.telemetryRows.forEach((row, idx) => {
        L.circleMarker([row.latitude, row.longitude], {
          radius: 4,
          color: '#1e293b',
          fillColor: '#94a3b8',
          fillOpacity: 0.85,
          weight: 1.5
        })
          .bindPopup(
            buildSafePopupNode(`UAV Platform GPS (${img.imageId} #${idx + 1})`, [
              {
                text: 'Platform position only — NOT substituted for object coordinates.'
              }
            ])
          )
          .addTo(group);
        bounds.extend([row.latitude, row.longitude]);
      });
    });

    // 7. Geolocated detections
    detections.forEach((det) => {
      if (det.lat === undefined || det.lon === undefined) return;
      const isPerson = det.className === 'person';
      L.circleMarker([det.lat, det.lon], {
        radius: det.isPrimaryUnique ? (isPerson ? 8 : 6) : 4,
        color: '#0f172a',
        fillColor: !det.isPrimaryUnique
          ? '#7e22ce'
          : isPerson
            ? '#dc2626'
            : '#0284c7',
        fillOpacity: det.isPrimaryUnique ? 0.92 : 0.65,
        weight: 2
      })
        .bindPopup(
          buildSafePopupNode(
            `${det.className} (${(det.confidence * 100).toFixed(1)}%)`,
            [
              {
                label: 'Image',
                text: `${det.imageId} (${det.captureTimestamp})`
              },
              { label: 'Model', text: det.modelName },
              {
                label: 'Deduplication',
                text: det.isPrimaryUnique
                  ? `Primary unique (${det.mergedImageIds.length} image(s))`
                  : `Merged duplicate (${det.duplicateGroupId})`
              },
              {
                label: 'Method',
                text:
                  det.uncertaintyM !== undefined
                    ? `${det.locationMethod} (±${det.uncertaintyM} m)`
                    : det.locationMethod
              },
              ...(det.groundTruthErrorM !== undefined
                ? [{ label: 'GT Error', text: `${det.groundTruthErrorM.toFixed(2)} m` }]
                : []),
              { text: det.locationNote }
            ]
          )
        )
        .addTo(group);
      bounds.extend([det.lat, det.lon]);

      if (det.droneLat !== undefined && det.droneLon !== undefined && det.isPrimaryUnique) {
        L.polyline(
          [
            [det.droneLat, det.droneLon],
            [det.lat, det.lon]
          ],
          { color: '#475569', weight: 1.2, dashArray: '4 4', opacity: 0.7 }
        ).addTo(group);
      }
    });

    if (bounds.isValid()) {
      map.fitBounds(bounds.pad(0.18), { maxZoom: 16 });
    }
  }, [images, detections, mapLayers, userResources, routes]);

  return (
    <div>
      <div
        ref={containerRef}
        role="region"
        aria-label="Chennai geospatial map showing detections, mapped roads, resources, and suggested routes"
        style={{ cursor: pickOnMapMode ? 'crosshair' : undefined }}
      />
      <div className="pill-list" style={{ marginTop: 8 }}>
        <span className="badge badge-red">Red circle: Person (unique)</span>
        <span className="badge badge-blue">Blue circle: Boat/Vehicle</span>
        <span className="badge badge-slate">Purple/Gray dot: Overlap / Drone GPS</span>
        <span className="badge badge-amber">Amber dot: Resource</span>
        <span className="badge badge-green">Solid green line: Route avoiding blocked roads</span>
        <span className="badge badge-amber">Dashed amber line: Estimated route (unknown roads)</span>
        <span className="badge badge-red">Dashed red line: Flooded road (per layer)</span>
      </div>
      <p className="muted" style={{ margin: '4px 0 0' }}>
        <strong>Map Context Notice:</strong> OpenStreetMap provides Chennai roads,
        buildings, waterways, and facilities as geographic context only — not
        flood-prediction training data.
      </p>
    </div>
  );
};
