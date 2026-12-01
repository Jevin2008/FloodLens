import { UserResource } from '../types/floodlens';

export const DEMO_UAV_IMAGE_URL = '/demo/lrc-water-test.jpg';
export const DEMO_UAV_SOURCE =
  'UAV Test Photo: NASA / U.S. Navy Recovery Test (LRC-2013-00378, Public Domain, captured 2013-08-14) paired with synthetic Chennai UAV telemetry.';

export const DEMO_SAT_OPTICAL_URL = '/demo/nasa-landsat-optical-sample.jpg';
export const DEMO_SAT_OPTICAL_SOURCE =
  'Optical Satellite Image: NASA GSFC Landsat-8 Flood Plume Sample (GSFC_20171208_Archive_e001842, Public Domain) wrapped in synthetic Chennai WGS84 GeoTIFF bounds for prototype demo.';

export const DEMO_SAT_SAR_URL = '/demo/nasa-sentinel1-aria-sample.jpg';
export const DEMO_SAT_SAR_SOURCE =
  'Sentinel-1 SAR Flood Sample: NASA/JPL-Caltech ARIA Product (PIA23142, Contains modified Copernicus Sentinel-1 data 2019, Public Domain).';

export const DEMO_CHENNAI_TELEMETRY_CSV = [
  'image_id,capture_timestamp,timestamp_s,latitude,longitude,altitude_m,pitch_deg,yaw_deg,roll_deg,fov_deg,focal_length_px,ground_truth_lat,ground_truth_lon,note',
  'img-velachery-01,2026-12-01T08:40:00Z,0,12.97880,80.22090,65,-42,35,0,72,,12.97942,80.22142,Velachery Pass 1 (synthetic UAV GNSS)',
  'img-velachery-02-overlap,2026-12-01T08:45:00Z,0,12.97885,80.22094,65,-42,35,0,72,,,,Velachery Overlapping Pass 2 (tests deduplication)'
].join('\n');

export const DEMO_MISSING_CONFLICT_CSV = [
  'image_id,capture_timestamp,timestamp_s,latitude,longitude,altitude_m,pitch_deg,yaw_deg,roll_deg,fov_deg,note',
  'img-missing-meta,2026-12-01T09:00:00Z,0,12.97880,80.22090,,,,,,Missing altitude pitch yaw and FOV',
  'img-conflict-meta,2026-12-01T09:05:00Z,0,13.02100,80.22300,65,-42,35,0,72,Conflict row A',
  'img-conflict-meta,2026-12-01T09:05:00Z,0,13.02350,80.22550,65,-42,35,0,72,Conflict row B (>350 m disagreement)'
].join('\n');

export const DEMO_SAIDAPET_GEOTIFF_BBOX: [number, number, number, number] = [
  80.2218,
  13.0205,
  80.2244,
  13.0223
];

export const DEMO_CHENNAI_LAYERS_GEOJSON: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: 'chennai-flood-velachery',
      properties: {
        layer_type: 'flood_zone',
        name: 'Velachery Vijayanagar Flood Zone (Synthetic)',
        provenance: 'synthetic_demo'
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [80.2204, 12.9786],
            [80.2226, 12.9786],
            [80.2226, 12.9804],
            [80.2204, 12.9804],
            [80.2204, 12.9786]
          ]
        ]
      }
    },
    {
      type: 'Feature',
      id: 'chennai-flood-saidapet',
      properties: {
        layer_type: 'flood_zone',
        name: 'Saidapet Riverbank Flood Zone (Synthetic)',
        provenance: 'synthetic_demo'
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [80.2216, 13.0204],
            [80.2246, 13.0204],
            [80.2246, 13.0224],
            [80.2216, 13.0224],
            [80.2216, 13.0204]
          ]
        ]
      }
    },
    {
      type: 'Feature',
      id: 'chennai-road-velachery',
      properties: {
        layer_type: 'road',
        name: 'Velachery Main Rd (Checkpost–Vijayanagar)',
        status: 'flooded',
        provenance: 'synthetic_demo'
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [80.2194, 12.9912],
          [80.2214, 12.9792]
        ]
      }
    },
    {
      type: 'Feature',
      id: 'chennai-road-taramani',
      properties: {
        layer_type: 'road',
        name: 'Taramani Link Rd (Vijayanagar–Taramani)',
        status: 'clear',
        provenance: 'synthetic_demo'
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [80.2214, 12.9792],
          [80.2435, 12.9796]
        ]
      }
    },
    {
      type: 'Feature',
      id: 'chennai-road-anna',
      properties: {
        layer_type: 'road',
        name: 'Anna Salai (Guindy–Saidapet)',
        status: 'flooded',
        provenance: 'synthetic_demo'
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [80.2072, 13.0067],
          [80.2231, 13.0213]
        ]
      }
    },
    {
      type: 'Feature',
      id: 'chennai-facility-velachery',
      properties: {
        layer_type: 'facility',
        name: 'Velachery Relief Shelter (Synthetic)',
        provenance: 'synthetic_demo'
      },
      geometry: {
        type: 'Point',
        coordinates: [80.2255, 12.9810]
      }
    },
    {
      type: 'Feature',
      id: 'chennai-facility-guindy',
      properties: {
        layer_type: 'facility',
        name: 'Guindy Medical Staging Post (Synthetic)',
        provenance: 'synthetic_demo'
      },
      geometry: {
        type: 'Point',
        coordinates: [80.2095, 13.0080]
      }
    }
  ]
};

export const DEFAULT_CHENNAI_RESOURCES: UserResource[] = [
  {
    id: 'res-boat-1',
    name: 'Rescue Boat RB-Velachery-1',
    type: 'boat',
    lat: 12.9830,
    lon: 80.2594,
    available: true,
    notes: '4-person inflatable rescue craft stationed near Thiruvanmiyur/ECR',
    source: 'synthetic_demo'
  },
  {
    id: 'res-team-1',
    name: 'NDRF / SDRF Team Alpha',
    type: 'response_team',
    lat: 13.0418,
    lon: 80.2341,
    available: true,
    notes: '6-member water & first-aid response team at T. Nagar',
    source: 'synthetic_demo'
  },
  {
    id: 'res-vehicle-1',
    name: '4x4 Supply Truck V-Adyar',
    type: 'vehicle',
    lat: 13.0063,
    lon: 80.2565,
    available: true,
    notes: 'High-clearance vehicle with food/water kits at Adyar Signal',
    source: 'synthetic_demo'
  }
];

export function buildSyntheticSarPairDataUrls(): {
  beforeUrl: string;
  afterUrl: string;
} {
  const makeSar = (flooded: boolean): string => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(320, 240);
    let seed = flooded ? 42 : 17;
    for (let i = 0; i < img.data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const noise = (seed & 0xff) % 60;
      const base = 115 + noise;
      img.data[i] = base;
      img.data[i + 1] = base;
      img.data[i + 2] = base;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);

    ctx.fillStyle = '#181f2a';
    if (!flooded) {
      ctx.fillRect(0, 108, 320, 20);
    } else {
      ctx.beginPath();
      ctx.moveTo(0, 72);
      ctx.lineTo(140, 56);
      ctx.lineTo(320, 80);
      ctx.lineTo(320, 185);
      ctx.lineTo(160, 198);
      ctx.lineTo(0, 165);
      ctx.closePath();
      ctx.fill();
    }
    return canvas.toDataURL('image/png');
  };

  return {
    beforeUrl: makeSar(false),
    afterUrl: makeSar(true)
  };
}
