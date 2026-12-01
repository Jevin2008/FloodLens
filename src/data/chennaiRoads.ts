export interface RoadNode {
  id: string;
  name: string;
  lat: number;
  lon: number;
}

export interface RoadEdge {
  id: string;
  name: string;
  from: string;
  to: string;
  roadClass: 'arterial' | 'connector';
}

/**
 * Simplified mapped Chennai road network covering Guindy, Saidapet, Adyar,
 * T. Nagar, Velachery, and Taramani / OMR corridors (WGS84 coordinates).
 * Road passability is NEVER assumed safe: conditions come only from uploaded
 * or trusted flood/road-status layers; otherwise routes are marked "estimated".
 */
export const CHENNAI_ROAD_NODES: RoadNode[] = [
  { id: 'guindy', name: 'Guindy Kathipara Junction', lat: 13.0067, lon: 80.2072 },
  { id: 'saidapet', name: 'Saidapet Bridge (Anna Salai)', lat: 13.0213, lon: 80.2231 },
  { id: 'tnagar', name: 'T. Nagar Panagal Park', lat: 13.0418, lon: 80.2341 },
  { id: 'nandanam', name: 'Nandanam Signal (Anna Salai)', lat: 13.0315, lon: 80.2405 },
  { id: 'kotturpuram', name: 'Kotturpuram Bridge', lat: 13.0168, lon: 80.2412 },
  { id: 'adyar', name: 'Adyar Signal (Sardar Patel Rd)', lat: 13.0063, lon: 80.2565 },
  { id: 'madhya_kailash', name: 'Madhya Kailash (OMR Junction)', lat: 13.0069, lon: 80.2474 },
  { id: 'iit_gate', name: 'Sardar Patel Rd / IIT Gate', lat: 13.0065, lon: 80.2335 },
  { id: 'velachery_checkpost', name: 'Velachery Checkpost', lat: 12.9912, lon: 80.2194 },
  { id: 'velachery_vijayanagar', name: 'Velachery Vijayanagar Junction', lat: 12.9792, lon: 80.2214 },
  { id: 'taramani', name: 'Taramani Link Rd / Perungudi', lat: 12.9796, lon: 80.2435 },
  { id: 'thiruvanmiyur', name: 'Thiruvanmiyur Junction (ECR/LB Rd)', lat: 12.9830, lon: 80.2594 }
];

export const CHENNAI_ROAD_EDGES: RoadEdge[] = [
  { id: 'e-anna-1', name: 'Anna Salai (Guindy–Saidapet)', from: 'guindy', to: 'saidapet', roadClass: 'arterial' },
  { id: 'e-anna-2', name: 'Anna Salai (Saidapet–Nandanam)', from: 'saidapet', to: 'nandanam', roadClass: 'arterial' },
  { id: 'e-usman', name: 'South Usman Rd (Saidapet–T. Nagar)', from: 'saidapet', to: 'tnagar', roadClass: 'connector' },
  { id: 'e-chamier', name: 'Pasumpon Muthuramalingam Rd (T. Nagar–Nandanam)', from: 'tnagar', to: 'nandanam', roadClass: 'connector' },
  { id: 'e-kottur', name: 'Gandhi Mandapam / Kotturpuram Rd', from: 'nandanam', to: 'kotturpuram', roadClass: 'connector' },
  { id: 'e-sp-1', name: 'Sardar Patel Rd (Guindy–IIT Gate)', from: 'guindy', to: 'iit_gate', roadClass: 'arterial' },
  { id: 'e-sp-2', name: 'Sardar Patel Rd (IIT Gate–Madhya Kailash)', from: 'iit_gate', to: 'madhya_kailash', roadClass: 'arterial' },
  { id: 'e-sp-3', name: 'Sardar Patel Rd (Madhya Kailash–Adyar)', from: 'madhya_kailash', to: 'adyar', roadClass: 'arterial' },
  { id: 'e-kottur-mk', name: 'Ponniamman Koil / Kotturpuram Link', from: 'kotturpuram', to: 'madhya_kailash', roadClass: 'connector' },
  { id: 'e-vel-1', name: 'Velachery Main Rd (Guindy–Checkpost)', from: 'guindy', to: 'velachery_checkpost', roadClass: 'arterial' },
  { id: 'e-vel-2', name: 'Velachery Main Rd (Checkpost–Vijayanagar)', from: 'velachery_checkpost', to: 'velachery_vijayanagar', roadClass: 'arterial' },
  { id: 'e-taramani-link', name: 'Taramani Link Rd (Vijayanagar–Taramani)', from: 'velachery_vijayanagar', to: 'taramani', roadClass: 'arterial' },
  { id: 'e-omr-1', name: 'Rajiv Gandhi Salai / OMR (Madhya Kailash–Taramani)', from: 'madhya_kailash', to: 'taramani', roadClass: 'arterial' },
  { id: 'e-lb-1', name: 'LB Rd (Adyar–Thiruvanmiyur)', from: 'adyar', to: 'thiruvanmiyur', roadClass: 'arterial' },
  { id: 'e-taramani-thiru', name: 'Taramani–Thiruvanmiyur Link Rd', from: 'taramani', to: 'thiruvanmiyur', roadClass: 'connector' }
];
