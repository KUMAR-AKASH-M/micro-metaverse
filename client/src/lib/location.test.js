// client/src/lib/location.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_LOCATION,
  MAX_RECENTS,
  ROOM_LIST_RADIUS_M,
  boundsFor,
  clampToArea,
  haversine,
  locationFromUrl,
  initialLocation,
  addRecent,
  nearbyRooms,
  placeUrl,
} from './location.js';

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test('boundsFor and clampToArea keep coords inside box', () => {
  const b = boundsFor(31.25, 75.7);
  assert.deepEqual(clampToArea(31.25, 75.7, b), { lat: 31.25, lng: 75.7 });
  const clamped = clampToArea(99, -99, b);
  assert.equal(clamped.lat, b[1][1]);
  assert.equal(clamped.lng, b[0][0]);
});

test('haversine matches expected distance', () => {
  assert.equal(haversine(10, 20, 10, 20), 0);
  const d = haversine(0, 0, 1, 0);
  assert.ok(d > 111000 && d < 111400);
});

test('locationFromUrl validates coordinates and ignores garbage', () => {
  assert.equal(locationFromUrl('?lat=999&lng=10'), null);
  assert.equal(locationFromUrl('?lat=abc&lng=10'), null);
  const loc = locationFromUrl('?lat=28.6139&lng=77.209&name=New+Delhi%2C+India');
  assert.deepEqual(loc, {
    name: 'New Delhi, India',
    shortName: 'New Delhi',
    lat: 28.6139,
    lng: 77.209,
  });
});

test('initialLocation prefers URL over storage over default', () => {
  const storage = makeStorage({
    mm_last_location: JSON.stringify({ name: 'Mumbai, India', shortName: 'Mumbai', lat: 19.076, lng: 72.8777 }),
  });
  assert.equal(initialLocation('', makeStorage()).name, DEFAULT_LOCATION.name);
  assert.equal(initialLocation('', storage).shortName, 'Mumbai');
  assert.equal(
    initialLocation('?lat=12.97&lng=77.59&name=Bengaluru', storage).shortName,
    'Bengaluru'
  );
});

test('addRecent deduplicates and caps list', () => {
  let recents = [];
  for (let i = 0; i < MAX_RECENTS + 2; i += 1) {
    recents = addRecent(recents, { name: `Place ${i}`, lat: 10 + i, lng: 20 + i });
  }
  assert.equal(recents.length, MAX_RECENTS);
  recents = addRecent(recents, { name: 'Place 6 Again', lat: 16, lng: 26 });
  assert.equal(recents.length, MAX_RECENTS);
  assert.equal(recents[0].name, 'Place 6 Again');
});

test('nearbyRooms filters rooms beyond ROOM_LIST_RADIUS_M', () => {
  const origin = { lat: 31.2536, lng: 75.7036 };
  const rooms = {
    close: { id: 'close', lat: 31.254, lng: 75.704 },
    far: { id: 'far', lat: 28.6139, lng: 77.209 },
  };
  assert.ok(haversine(origin.lat, origin.lng, rooms.far.lat, rooms.far.lng) > ROOM_LIST_RADIUS_M);
  const result = nearbyRooms(rooms, origin);
  assert.deepEqual(result.map((r) => r.id), ['close']);
});

test('placeUrl replaces lat/lng/name query parameters', () => {
  const out = placeUrl('https://example.com/app?foo=1&lat=0', {
    name: 'New Delhi, India',
    lat: 28.6139,
    lng: 77.209,
  });
  const parsed = new URL(out);
  assert.equal(parsed.searchParams.get('foo'), '1');
  assert.equal(parsed.searchParams.get('lat'), '28.6139');
  assert.equal(parsed.searchParams.get('lng'), '77.209');
  assert.equal(parsed.searchParams.get('name'), 'New Delhi, India');
});
