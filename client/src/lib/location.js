// client/src/lib/location.js
// Pure location helpers for the micro-metaverse (no React, no JSX —
// unit-testable in plain node). The world is the map now: LPU is just
// the default landing spot, any searched place becomes the new centre.

// Default landing spot — the old LPU campus.
export const DEFAULT_LOCATION = {
  name: 'LPU Campus, Phagwara',
  shortName: 'LPU Campus',
  lat: 31.2536,
  lng: 75.7036,
};

// Half-width of the walkable box, in degrees. 0.015 gives the same
// ~3 km box the old hard-coded LPU bounds used.
export const AREA_HALF_SPAN = 0.015;

// Rooms only show within this distance of the current place, so LPU
// rooms don't follow you to Delhi.
export const ROOM_LIST_RADIUS_M = 5000;

export const LOCATION_STORAGE_KEY = 'mm_last_location';
export const RECENT_STORAGE_KEY = 'mm_recent_locations';
export const MAX_RECENTS = 5;

// [[west, south], [east, north]] — the shape Mapbox maxBounds wants.
export function boundsFor(lat, lng) {
  return [
    [lng - AREA_HALF_SPAN, lat - AREA_HALF_SPAN],
    [lng + AREA_HALF_SPAN, lat + AREA_HALF_SPAN],
  ];
}

export function clampToArea(lat, lng, bounds) {
  return {
    lat: Math.min(bounds[1][1], Math.max(bounds[0][1], lat)),
    lng: Math.min(bounds[1][0], Math.max(bounds[0][0], lng)),
  };
}

// Haversine distance in metres (same formula the server uses).
export function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const f1 = (lat1 * Math.PI) / 180, f2 = (lat2 * Math.PI) / 180;
  const df = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(df / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Shareable link: ?lat=..&lng=..&name=.. — garbage in, null out.
export function locationFromUrl(search) {
  try {
    const q = new URLSearchParams(search);
    const lat = parseFloat(q.get('lat'));
    const lng = parseFloat(q.get('lng'));
    if (
      Number.isFinite(lat) && Number.isFinite(lng) &&
      lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180
    ) {
      const name = (q.get('name') || 'Shared place').slice(0, 120);
      return { name, shortName: name.split(',')[0], lat, lng };
    }
  } catch {
    // Bad input or no storage — treat as absent, not fatal.
  }
  return null;
}

export function locationFromStorage(storage) {
  try {
    const raw = storage.getItem(LOCATION_STORAGE_KEY);
    if (!raw) return null;
    const loc = JSON.parse(raw);
    if (
      Number.isFinite(loc.lat) && Number.isFinite(loc.lng) &&
      typeof loc.name === 'string'
    ) {
      return {
        name: loc.name,
        shortName: loc.shortName || loc.name.split(',')[0],
        lat: loc.lat,
        lng: loc.lng,
      };
    }
  } catch {
    // Bad input or no storage — treat as absent, not fatal.
  }
  return null;
}

// URL beats saved spot beats default.
export function initialLocation(search, storage) {
  return locationFromUrl(search) || locationFromStorage(storage) || DEFAULT_LOCATION;
}

export function loadRecents(storage) {
  try {
    const raw = storage.getItem(RECENT_STORAGE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return list.filter(
      (l) => l && Number.isFinite(l.lat) && Number.isFinite(l.lng) && typeof l.name === 'string'
    );
  } catch {
    // Corrupt storage — start with no recents.
    return [];
  }
}

// Newest first, de-duplicated by coordinates, capped at MAX_RECENTS.
export function addRecent(recents, loc) {
  const next = { name: loc.name, shortName: loc.shortName || loc.name.split(',')[0], lat: loc.lat, lng: loc.lng };
  const merged = [
    next,
    ...recents.filter(
      (p) => Math.abs(p.lat - next.lat) > 1e-6 || Math.abs(p.lng - next.lng) > 1e-6
    ),
  ];
  return merged.slice(0, MAX_RECENTS);
}

// Rooms near the current place only.
export function nearbyRooms(rooms, location) {
  return Object.values(rooms).filter(
    (r) => haversine(location.lat, location.lng, r.lat, r.lng) <= ROOM_LIST_RADIUS_M
  );
}

// Shareable URL for a place (keeps the current page, swaps the query).
export function placeUrl(href, loc) {
  const url = new URL(href);
  url.searchParams.set('lat', String(loc.lat));
  url.searchParams.set('lng', String(loc.lng));
  url.searchParams.set('name', loc.name);
  return url.toString();
}

// Quick-pick places under the search box.
export const PRESET_LOCATIONS = [
  { name: 'LPU Campus, Phagwara', shortName: 'LPU Campus', lat: 31.2536, lng: 75.7036 },
  { name: 'New Delhi, India', shortName: 'New Delhi', lat: 28.6139, lng: 77.2090 },
  { name: 'Mumbai, India', shortName: 'Mumbai', lat: 19.0760, lng: 72.8777 },
  { name: 'Bengaluru, India', shortName: 'Bengaluru', lat: 12.9716, lng: 77.5946 },
  { name: 'Chennai, India', shortName: 'Chennai', lat: 13.0827, lng: 80.2707 },
];

// Mapbox Geocoding: query -> [{ name, shortName, lat, lng }].
// Throws on a non-OK response (e.g. a token without geocoding scope).
export async function searchPlaces(query, token, signal) {
  const url =
    `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json` +
    `?access_token=${encodeURIComponent(token)}&limit=5` +
    `&types=place,locality,neighborhood,address,poi&language=en`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Geocoding failed (${res.status})`);
  const data = await res.json();
  return (data.features || []).map((f) => ({
    name: f.place_name,
    shortName: f.text || f.place_name.split(',')[0],
    lat: f.center[1],
    lng: f.center[0],
  }));
}
