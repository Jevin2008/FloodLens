import { CHENNAI_ROAD_EDGES, CHENNAI_ROAD_NODES, RoadNode } from '../data/chennaiRoads';
import {
  ChennaiRouteResult,
  ClassifiedFeature,
  UserResource
} from '../types/floodlens';
import { haversineDistanceM, lineGeometryIntersectsPolygon } from './geoMath';

type EdgeCondition = 'flooded_or_blocked' | 'clear_per_layer' | 'unknown';

function classifyEdgeCondition(
  fromNode: RoadNode,
  toNode: RoadNode,
  edgeName: string,
  floodZones: ClassifiedFeature[],
  roadLayerFeatures: ClassifiedFeature[]
): EdgeCondition {
  const edgeLine: GeoJSON.LineString = {
    type: 'LineString',
    coordinates: [
      [fromNode.lon, fromNode.lat],
      [toNode.lon, toNode.lat]
    ]
  };

  // 1. Check explicit road-status overrides from uploaded/trusted GeoJSON road features
  for (const rf of roadLayerFeatures) {
    const status = String(
      rf.properties.status ?? rf.properties.condition ?? rf.properties.passable ?? ''
    )
      .trim()
      .toLowerCase();
    const matchesName =
      rf.name.toLowerCase().includes(edgeName.split('(')[0].trim().toLowerCase()) ||
      edgeName.toLowerCase().includes(rf.name.toLowerCase());

    if (matchesName && (status === 'flooded' || status === 'blocked' || status === 'closed' || status === 'false')) {
      return 'flooded_or_blocked';
    }
    if (matchesName && (status === 'clear' || status === 'open' || status === 'passable' || status === 'true')) {
      return 'clear_per_layer';
    }
  }

  // 2. Check intersection against uploaded/trusted flood polygons
  if (floodZones.length > 0) {
    const hitsFlood = floodZones.some((fz) =>
      lineGeometryIntersectsPolygon(edgeLine, fz.geometry)
    );
    return hitsFlood ? 'flooded_or_blocked' : 'clear_per_layer';
  }

  return 'unknown';
}

function findNearestNode(lat: number, lon: number): RoadNode {
  let best = CHENNAI_ROAD_NODES[0];
  let bestD = haversineDistanceM(lat, lon, best.lat, best.lon);
  for (let i = 1; i < CHENNAI_ROAD_NODES.length; i++) {
    const n = CHENNAI_ROAD_NODES[i];
    const d = haversineDistanceM(lat, lon, n.lat, n.lon);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

/**
 * Computes a route across mapped Chennai roads from a resource to a priority zone.
 * Avoids roads ONLY when an uploaded or trusted flood/road-status layer marks them
 * flooded or blocked. When road conditions are unknown, labels the route "estimated"
 * and never claims it is safe or passable.
 */
export function routeOnChennaiRoads(params: {
  zoneId: string;
  targetLat: number;
  targetLon: number;
  resource: UserResource;
  floodZones: ClassifiedFeature[];
  roadLayerFeatures: ClassifiedFeature[];
}): ChennaiRouteResult {
  const { zoneId, targetLat, targetLon, resource, floodZones, roadLayerFeatures } = params;

  const nodeMap = new Map<string, RoadNode>(CHENNAI_ROAD_NODES.map((n) => [n.id, n]));
  const startNode = findNearestNode(resource.lat, resource.lon);
  const endNode = findNearestNode(targetLat, targetLon);

  const hasTrustedConditionData =
    floodZones.length > 0 ||
    roadLayerFeatures.some(
      (rf) =>
        rf.properties.status !== undefined ||
        rf.properties.condition !== undefined ||
        rf.properties.passable !== undefined
    );

  // Build adjacency list, excluding flooded/blocked edges ONLY when trusted data marks them so
  const adj = new Map<
    string,
    Array<{ to: string; weightM: number; edgeName: string; condition: EdgeCondition }>
  >();
  CHENNAI_ROAD_NODES.forEach((n) => adj.set(n.id, []));

  for (const edge of CHENNAI_ROAD_EDGES) {
    const a = nodeMap.get(edge.from);
    const b = nodeMap.get(edge.to);
    if (!a || !b) continue;

    const condition = classifyEdgeCondition(a, b, edge.name, floodZones, roadLayerFeatures);
    if (condition === 'flooded_or_blocked') {
      continue; // Avoid road per uploaded/trusted layer
    }
    const weightM = haversineDistanceM(a.lat, a.lon, b.lat, b.lon);
    adj.get(a.id)?.push({ to: b.id, weightM, edgeName: edge.name, condition });
    adj.get(b.id)?.push({ to: a.id, weightM, edgeName: edge.name, condition });
  }

  // Dijkstra shortest path
  const dist = new Map<string, number>();
  const prev = new Map<string, { nodeId: string; edgeName: string } | null>();
  const unvisited = new Set<string>(CHENNAI_ROAD_NODES.map((n) => n.id));

  CHENNAI_ROAD_NODES.forEach((n) => {
    dist.set(n.id, Infinity);
    prev.set(n.id, null);
  });
  dist.set(startNode.id, 0);

  while (unvisited.size > 0) {
    let curr: string | null = null;
    let currD = Infinity;
    for (const id of unvisited) {
      const d = dist.get(id) ?? Infinity;
      if (d < currD) {
        currD = d;
        curr = id;
      }
    }
    if (!curr || currD === Infinity || curr === endNode.id) break;
    unvisited.delete(curr);

    for (const nbr of adj.get(curr) ?? []) {
      if (!unvisited.has(nbr.to)) continue;
      const alt = currD + nbr.weightM;
      if (alt < (dist.get(nbr.to) ?? Infinity)) {
        dist.set(nbr.to, alt);
        prev.set(nbr.to, { nodeId: curr, edgeName: nbr.edgeName });
      }
    }
  }

  const endDist = dist.get(endNode.id) ?? Infinity;
  if (endDist === Infinity) {
    return {
      zoneId,
      resourceId: resource.id,
      resourceName: resource.name,
      resourceType: resource.type,
      roadNames: [],
      pathCoords: [],
      distanceM: 0,
      routeStatus: 'no_unblocked_route',
      statusNote:
        'No unblocked road path found on the mapped Chennai network after avoiding flooded/blocked segments; consider waterborne/boat access.'
    };
  }

  const nodeSequence: RoadNode[] = [];
  const roadNames: string[] = [];
  let cursor: string | null = endNode.id;
  while (cursor) {
    const n = nodeMap.get(cursor);
    if (n) nodeSequence.unshift(n);
    const p = prev.get(cursor);
    if (!p) break;
    roadNames.unshift(p.edgeName);
    cursor = p.nodeId;
  }

  const snapStartM = haversineDistanceM(resource.lat, resource.lon, startNode.lat, startNode.lon);
  const snapEndM = haversineDistanceM(endNode.lat, endNode.lon, targetLat, targetLon);
  const totalDistanceM = Number((endDist + snapStartM + snapEndM).toFixed(0));

  const pathCoords: Array<[number, number]> = [
    [resource.lat, resource.lon],
    ...nodeSequence.map((n) => [n.lat, n.lon] as [number, number]),
    [targetLat, targetLon]
  ];

  if (hasTrustedConditionData) {
    return {
      zoneId,
      resourceId: resource.id,
      resourceName: resource.name,
      resourceType: resource.type,
      roadNames: roadNames.length > 0 ? roadNames : [`Local access via ${startNode.name}`],
      pathCoords,
      distanceM: totalDistanceM,
      routeStatus: 'avoiding_blocked_roads',
      statusNote:
        'Routed along mapped Chennai roads avoiding segments flagged as flooded/blocked by uploaded/trusted layers (field verification still required).'
    };
  }

  return {
    zoneId,
    resourceId: resource.id,
    resourceName: resource.name,
    resourceType: resource.type,
    roadNames: roadNames.length > 0 ? roadNames : [`Local access via ${startNode.name}`],
    pathCoords,
    distanceM: totalDistanceM,
    routeStatus: 'estimated_unknown_conditions',
    statusNote:
      'ESTIMATED ROUTE: No road-status or flood layer was supplied for this corridor. Road conditions are unknown — NOT confirmed safe or passable.'
  };
}
