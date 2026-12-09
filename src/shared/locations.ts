import type { MapZone } from './types.js';

// Metro & Campus District coordinate grid (~2.4km x 1.8km area)
export const MAP_ZONES: MapZone[] = [
  {
    id: 'central-station',
    name: 'Central Metro Station',
    shortName: 'Central Metro',
    lat: 37.7765,
    lng: -122.4172,
    x: 22,
    y: 34,
    kind: 'transit',
    isSafeHub: true,
    hubAddress: 'Concourse Level, Booth B2 (24/7 Attendant)',
  },
  {
    id: 'north-library',
    name: 'Main Innovation Library',
    shortName: 'Main Library',
    lat: 37.7798,
    lng: -122.4135,
    x: 48,
    y: 20,
    kind: 'library',
    isSafeHub: true,
    hubAddress: '1st Floor Front Security & Lost Property Desk',
  },
  {
    id: 'civic-plaza',
    name: 'Civic Commons Plaza',
    shortName: 'Civic Plaza',
    lat: 37.7772,
    lng: -122.412,
    x: 54,
    y: 44,
    kind: 'plaza',
  },
  {
    id: 'roastery-cafe',
    name: 'Artisan Roast Coffee Hub',
    shortName: 'Artisan Roast',
    lat: 37.7751,
    lng: -122.4148,
    x: 37,
    y: 56,
    kind: 'cafe',
    isSafeHub: true,
    hubAddress: '310 Market Walk — Partner Safe Exchange Counter',
  },
  {
    id: 'engineering-hall',
    name: 'Turing Engineering Hall',
    shortName: 'Turing Hall',
    lat: 37.7805,
    lng: -122.4085,
    x: 78,
    y: 24,
    kind: 'academic',
  },
  {
    id: 'student-union',
    name: 'Metro Union & Food Court',
    shortName: 'Metro Union',
    lat: 37.7778,
    lng: -122.4074,
    x: 80,
    y: 48,
    kind: 'plaza',
    isSafeHub: true,
    hubAddress: 'Atrium Smart Locker Bank #4 & Welcome Desk',
  },
  {
    id: 'botanical-park',
    name: 'Founders Botanical Park',
    shortName: 'Botanical Park',
    lat: 37.7734,
    lng: -122.4105,
    x: 60,
    y: 74,
    kind: 'park',
  },
  {
    id: 'south-shuttle',
    name: 'South Express Bus Terminal',
    shortName: 'South Terminal',
    lat: 37.7728,
    lng: -122.4184,
    x: 18,
    y: 78,
    kind: 'transit',
  },
];

export const SAFE_HUBS = MAP_ZONES.filter((z) => z.isSafeHub);

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function findNearestSafeHub(lat: number, lng: number): MapZone {
  let best = SAFE_HUBS[0];
  let bestDist = Infinity;
  for (const hub of SAFE_HUBS) {
    const d = haversineMeters(lat, lng, hub.lat, hub.lng);
    if (d < bestDist) {
      bestDist = d;
      best = hub;
    }
  }
  return best;
}

// Convert SVG percentage (0..100) back to lat/lng and vice versa
const LAT_MIN = 37.7715;
const LAT_MAX = 37.7820;
const LNG_MIN = -122.4205;
const LNG_MAX = -122.4050;

export function coordsToSvg(lat: number, lng: number): { x: number; y: number } {
  const x = ((lng - LNG_MIN) / (LNG_MAX - LNG_MIN)) * 100;
  const y = ((LAT_MAX - lat) / (LAT_MAX - LAT_MIN)) * 100;
  return {
    x: Math.max(4, Math.min(96, x)),
    y: Math.max(4, Math.min(96, y)),
  };
}

export function svgToCoords(x: number, y: number): { lat: number; lng: number } {
  const lng = LNG_MIN + (x / 100) * (LNG_MAX - LNG_MIN);
  const lat = LAT_MAX - (y / 100) * (LAT_MAX - LAT_MIN);
  return {
    lat: Number(lat.toFixed(5)),
    lng: Number(lng.toFixed(5)),
  };
}
