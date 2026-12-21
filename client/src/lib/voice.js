// client/src/lib/voice.js
// Pure helpers for proximity-based WebRTC mesh voice chat (80m radius).

import { haversine } from './location.js';

export const VOICE_RADIUS_M = 80;

export const DEFAULT_STUN_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];

export function buildIceServers({ turnUrl, turnUsername, turnCredential } = {}) {
  const servers = DEFAULT_STUN_SERVERS.map((s) => ({ urls: [...s.urls] }));
  const cleanUrl = typeof turnUrl === 'string' ? turnUrl.trim() : '';
  if (cleanUrl) {
    const turn = { urls: cleanUrl };
    if (typeof turnUsername === 'string' && turnUsername.trim()) {
      turn.username = turnUsername.trim();
    }
    if (typeof turnCredential === 'string' && turnCredential.trim()) {
      turn.credential = turnCredential.trim();
    }
    servers.push(turn);
  }
  return servers;
}

export function shouldInitiateOffer(myId, peerId) {
  if (!myId || !peerId || myId === peerId) return false;
  return String(myId) < String(peerId);
}

export function getVoiceEligiblePeers(players, myId, myPos, radiusM = VOICE_RADIUS_M) {
  if (!players || !myId || !myPos) return [];
  const eligible = [];
  for (const [id, player] of Object.entries(players)) {
    if (id === myId) continue;
    if (!player || !player.voiceActive) continue;
    if (typeof player.lat !== 'number' || typeof player.lng !== 'number') continue;
    if (haversine(myPos.lat, myPos.lng, player.lat, player.lng) <= radiusM) {
      eligible.push(id);
    }
  }
  return eligible;
}

export function describeMicError(err) {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Microphone permission denied. Allow mic access to join voice.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone found on this device.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Microphone is already in use by another app.';
  }
  if (name === 'SecurityError') {
    return 'Live voice requires HTTPS (or localhost).';
  }
  return err?.message || 'Could not access microphone.';
}
