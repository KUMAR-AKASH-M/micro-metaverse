// client/src/lib/identity.js
// Persistent guest identity (no accounts/passwords) stored in localStorage.
// Pure helpers so this module is unit-testable in plain Node.

export const IDENTITY_STORAGE_KEY = 'mm_guest_identity';
export const DEFAULT_AVATAR_EMOJI = '🧑‍💻';
export const GUEST_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

export function generateGuestId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const ts = Date.now().toString(36);
  const randA = Math.random().toString(36).slice(2, 12);
  const randB = Math.random().toString(36).slice(2, 12);
  return `g_${ts}_${randA}${randB}`.slice(0, 36);
}

export function isValidGuestId(id) {
  return typeof id === 'string' && GUEST_ID_RE.test(id.trim());
}

export function loadIdentity(storage) {
  try {
    const raw = storage?.getItem(IDENTITY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (!isValidGuestId(parsed.guestId)) return null;
    return {
      guestId: parsed.guestId.trim(),
      name: typeof parsed.name === 'string' ? parsed.name.trim().slice(0, 20) : '',
      emoji: typeof parsed.emoji === 'string' && parsed.emoji.trim()
        ? parsed.emoji.trim().slice(0, 16)
        : DEFAULT_AVATAR_EMOJI,
    };
  } catch {
    return null;
  }
}

export function saveIdentity(storage, identity) {
  const guestId = isValidGuestId(identity?.guestId)
    ? identity.guestId.trim()
    : generateGuestId();
  const next = {
    guestId,
    name: typeof identity?.name === 'string' ? identity.name.trim().slice(0, 20) : '',
    emoji: typeof identity?.emoji === 'string' && identity.emoji.trim()
      ? identity.emoji.trim().slice(0, 16)
      : DEFAULT_AVATAR_EMOJI,
  };
  try {
    storage?.setItem(IDENTITY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable (private browsing/quota) — keep working in memory.
  }
  return next;
}

export function getOrCreateIdentity(storage, overrides = {}) {
  const existing = loadIdentity(storage);
  const guestId = existing?.guestId || generateGuestId();
  const next = {
    guestId,
    name: overrides.name !== undefined ? overrides.name : (existing?.name || ''),
    emoji: overrides.emoji !== undefined ? overrides.emoji : (existing?.emoji || DEFAULT_AVATAR_EMOJI),
  };
  return saveIdentity(storage, next);
}
