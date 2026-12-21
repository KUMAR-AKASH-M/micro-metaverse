// client/src/lib/voice.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VOICE_RADIUS_M,
  buildIceServers,
  shouldInitiateOffer,
  getVoiceEligiblePeers,
  describeMicError,
} from './voice.js';

test('buildIceServers includes public STUN and optional TURN credentials', () => {
  const stunOnly = buildIceServers();
  assert.equal(stunOnly.length, 1);
  assert.ok(stunOnly[0].urls[0].startsWith('stun:'));

  const withTurn = buildIceServers({
    turnUrl: 'turn:turn.example.com:3478',
    turnUsername: 'alice',
    turnCredential: 'secret',
  });
  assert.equal(withTurn.length, 2);
  assert.deepEqual(withTurn[1], {
    urls: 'turn:turn.example.com:3478',
    username: 'alice',
    credential: 'secret',
  });
});

test('shouldInitiateOffer breaks ties deterministically', () => {
  assert.equal(shouldInitiateOffer('a', 'b'), true);
  assert.equal(shouldInitiateOffer('b', 'a'), false);
  assert.equal(shouldInitiateOffer('a', 'a'), false);
  assert.equal(shouldInitiateOffer('', 'b'), false);
});

test('getVoiceEligiblePeers filters by voiceActive and 80m radius', () => {
  const myPos = { lat: 31.2536, lng: 75.7036 };
  const players = {
    me: { lat: 31.2536, lng: 75.7036, voiceActive: true },
    nearActive: { lat: 31.25385, lng: 75.7036, voiceActive: true },   // ~28m
    nearMuted: { lat: 31.25385, lng: 75.7036, voiceActive: false },   // ~28m, not in voice
    farActive: { lat: 31.2555, lng: 75.7036, voiceActive: true },     // ~211m
  };
  assert.deepEqual(getVoiceEligiblePeers(players, 'me', myPos, VOICE_RADIUS_M), ['nearActive']);
});

test('describeMicError maps browser permission and device errors', () => {
  assert.match(describeMicError({ name: 'NotAllowedError' }), /denied/i);
  assert.match(describeMicError({ name: 'NotFoundError' }), /no microphone/i);
  assert.match(describeMicError({ name: 'SecurityError' }), /HTTPS/i);
});
