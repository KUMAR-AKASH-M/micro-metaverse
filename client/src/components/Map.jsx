// client/src/components/Map.jsx
import React, {
  useCallback, useEffect, useMemo, useRef, useState
} from 'react';
import MapboxGL, {
  FullscreenControl,
  Layer,
  Marker,
  NavigationControl,
  ScaleControl,
} from 'react-map-gl/mapbox';
import 'mapbox-gl/dist/mapbox-gl.css';
import { Canvas } from 'react-three-map';
import Avatar from './Avatar';
import LocationSearch from './LocationSearch';
import ChatPanel from './ChatPanel';
import DPad from './DPad';
import HUD from './HUD';
import ErrorToast from './ErrorToast';
import { getOrCreateIdentity } from '../lib/identity';
import {
  VOICE_RADIUS_M,
  buildIceServers,
  shouldInitiateOffer,
  getVoiceEligiblePeers,
  describeMicError,
} from '../lib/voice';
import {
  boundsFor,
  clampToArea,
  haversine,
  initialLocation,
  loadRecents,
  addRecent,
  nearbyRooms,
  placeUrl,
  LOCATION_STORAGE_KEY,
  RECENT_STORAGE_KEY,
} from '../lib/location';
import io from 'socket.io-client';

const SERVER_URL = import.meta.env.VITE_SERVER_URL || (import.meta.env.DEV ? 'http://localhost:3001' : undefined);
const MAPBOX_TOKEN = (import.meta.env.VITE_MAPBOX_TOKEN || '').trim();
const socket = io(SERVER_URL, { autoConnect: false });

const METRES_PER_DEG_LAT = 111320;
const MOVE_SPEED_MPS     = 60;  // metres per second (delta-time scaled)
const ROTATE_SPEED_DPS   = 120; // degrees per second in character mode
const MOVE_EMIT_INTERVAL = 80;  // ms (~12.5 Hz)
const MOVEMENT_KEYS      = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);
const CHAT_RADIUS_M      = 100;
const ROOM_JOIN_M        = 60;  // auto-select room when walking inside
const ROOM_RADIUS_M      = 100; // matches server ROOM_RADIUS for join/chat

const ICE_SERVERS = buildIceServers({
  turnUrl: import.meta.env.VITE_TURN_URL,
  turnUsername: import.meta.env.VITE_TURN_USERNAME,
  turnCredential: import.meta.env.VITE_TURN_CREDENTIAL,
});

function isEditableTarget(target) {
  if (!target || typeof target !== 'object') return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  if (typeof target.closest === 'function' && target.closest('[contenteditable="true"]')) return true;
  return false;
}

import {
  Camera, Map as MapIcon, Plus, MessageSquare, MapPin, X,
  House, Mic, AlertTriangle, WifiOff,
} from 'lucide-react';

// Thin size-normalised wrappers so call-sites don't need to repeat size
const Icon = {
  Camera:        (p) => <Camera        size={14} {...p} />,
  Map:           (p) => <MapIcon           size={14} {...p} />,
  Plus:          (p) => <Plus          size={14} {...p} />,
  MessageSquare: (p) => <MessageSquare size={14} {...p} />,
  MapPin:        (p) => <MapPin        size={14} {...p} />,
  X:             (p) => <X             size={14} {...p} />,
  Home:          (p) => <House         size={16} {...p} />,
  Mic:           (p) => <Mic           size={16} {...p} />,
  AlertTriangle: (p) => <AlertTriangle size={22} {...p} />,
  WifiOff:       (p) => <WifiOff       size={13} {...p} />,
};

// ── Missing Mapbox token fallback ───────────────────────────────
function MissingTokenFallback() {
  return (
    <div style={{
      width: '100%', height: '100%',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: '#06080f', color: '#cbd5e1', padding: 20,
      fontFamily: "'Inter', system-ui, sans-serif",
    }}>
      <div style={{
        width: '100%', maxWidth: 460,
        background: '#0c1221',
        border: '1px solid rgba(245,158,11,0.35)',
        borderRadius: 16, padding: '28px 24px',
        boxShadow: '0 20px 60px rgba(0,0,0,0.55)',
      }}>
        <div style={{
          width: 44, height: 44, borderRadius: 12, marginBottom: 16,
          background: 'rgba(245,158,11,0.12)',
          border: '1px solid rgba(245,158,11,0.3)',
          color: '#fbbf24',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Icon.AlertTriangle />
        </div>
        <h1 style={{
          fontFamily: "'Space Grotesk', sans-serif",
          fontSize: 20, fontWeight: 700, color: '#f8fafc',
          marginBottom: 8, letterSpacing: '-0.02em',
        }}>
          Mapbox Token Missing
        </h1>
        <p style={{ fontSize: 13.5, color: '#94a3b8', lineHeight: 1.65, marginBottom: 16 }}>
          Micro Metaverse needs a Mapbox public access token to render the 3D map and search places.
        </p>
        <pre style={{
          background: 'rgba(255,255,255,0.04)',
          border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 10, padding: '12px 14px',
          fontSize: 12, color: '#93c5fd', overflowX: 'auto',
          lineHeight: 1.6, marginBottom: 16,
        }}>
{`# client/.env
VITE_MAPBOX_TOKEN=pk.your_token_here
VITE_SERVER_URL=http://localhost:3001`}
        </pre>
        <p style={{ fontSize: 12, color: '#64748b', lineHeight: 1.6 }}>
          After adding <code style={{ color: '#cbd5e1' }}>client/.env</code>, restart the dev server (or rebuild the client bundle).
        </p>
      </div>
    </div>
  );
}

// ── Toolbar Button ──────────────────────────────────────────────
function ToolbarBtn({ icon, label, onClick, active, accentColor, badge }) {
  const [hover, setHover] = useState(false);
  const ac = accentColor || '#4f8ef7';
  return (
    <button
      className="mm-toolbar-btn"
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      title={label}
      style={{
        display: 'flex', alignItems: 'center', gap: 6,
        padding: '9px 14px',
        background: active ? `${ac}18` : hover ? 'rgba(255,255,255,0.06)' : 'rgba(15,20,35,0.9)',
        backdropFilter: 'blur(12px)',
        border: `1px solid ${active ? `${ac}55` : hover ? 'rgba(255,255,255,0.15)' : 'rgba(255,255,255,0.08)'}`,
        borderRadius: 10, color: active ? ac : hover ? '#e2e8f0' : '#94a3b8',
        fontFamily: "'Inter', sans-serif",
        fontWeight: 500, fontSize: 12, cursor: 'pointer',
        transition: 'all 0.15s ease', whiteSpace: 'nowrap',
        letterSpacing: '0.01em',
        boxShadow: active ? `0 0 12px ${ac}30` : '0 2px 8px rgba(0,0,0,0.3)',
        position: 'relative',
      }}
    >
      {icon}{label}
      {badge && (
        <span style={{
          position: 'absolute', top: -4, right: -4,
          width: 8, height: 8, borderRadius: '50%', background: '#22c55e',
          border: '1.5px solid rgba(15,20,35,0.9)',
        }} />
      )}
    </button>
  );
}

// ── Room Marker ─────────────────────────────────────────────────
function RoomMarker({ room, isNearby, isSelected, onClick }) {
  const highlighted = isNearby || isSelected;
  const color = isNearby ? '#22c55e' : isSelected ? '#c084fc' : '#a78bfa';
  const ringBorder = isNearby ? 'rgba(34,197,94,0.5)' : isSelected ? 'rgba(192,132,252,0.65)' : 'rgba(139,92,246,0.4)';
  const fillBg = isNearby ? 'rgba(34,197,94,0.15)' : isSelected ? 'rgba(192,132,252,0.2)' : 'rgba(139,92,246,0.15)';
  return (
    <Marker latitude={room.lat} longitude={room.lng} anchor="bottom">
      <div onClick={() => onClick && onClick(room)} title={room.name}
        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', cursor: 'pointer', userSelect: 'none' }}>
        <div style={{ position: 'relative', width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{
            position: 'absolute', inset: -4, borderRadius: '50%',
            border: `2px solid ${ringBorder}`,
            animation: 'pulse-ring 2.5s ease-out infinite',
            pointerEvents: 'none',
          }} />
          <div style={{
            width: 40, height: 40, borderRadius: '50%',
            background: fillBg,
            border: `1.5px solid ${highlighted ? color : 'rgba(139,92,246,0.7)'}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color,
            boxShadow: isNearby ? '0 0 12px rgba(34,197,94,0.3)' : '0 0 12px rgba(139,92,246,0.25)',
          }}>
            <Icon.Home />
          </div>
        </div>
        <div style={{
          marginTop: 5, background: 'rgba(10,14,26,0.93)',
          border: `1px solid ${isNearby ? 'rgba(34,197,94,0.4)' : isSelected ? 'rgba(192,132,252,0.55)' : 'rgba(139,92,246,0.35)'}`,
          color: isNearby ? '#86efac' : '#c4b5fd',
          fontSize: 9, fontWeight: 600, padding: '2px 8px',
          borderRadius: 6, whiteSpace: 'nowrap',
          letterSpacing: '0.04em', textTransform: 'uppercase',
          fontFamily: "'Inter', sans-serif",
        }}>
          {room.name.length > 16 ? room.name.slice(0, 16) + '…' : room.name}
        </div>
      </div>
    </Marker>
  );
}

// ── Player Name Tag ─────────────────────────────────────────────
function PlayerNameMarker({ pos, name, emoji, isMe }) {
  return (
    <Marker latitude={pos.lat} longitude={pos.lng} anchor="bottom">
      <div style={{ transform: 'translateY(-62px)', pointerEvents: 'none', display: 'flex', justifyContent: 'center' }}>
        <div style={{
          background: 'rgba(10,14,26,0.88)', backdropFilter: 'blur(10px)',
          border: `1px solid ${isMe ? 'rgba(34,197,94,0.55)' : 'rgba(148,163,184,0.25)'}`,
          color: isMe ? '#86efac' : '#e2e8f0',
          fontFamily: "'Inter', sans-serif",
          fontSize: '11px', fontWeight: 600,
          padding: '3px 9px', borderRadius: 6,
          whiteSpace: 'nowrap', letterSpacing: '0.01em',
          boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
          display: 'flex', alignItems: 'center', gap: 5,
        }}>
          {emoji && <span style={{ fontSize: 12, lineHeight: 1 }}>{emoji}</span>}
          <span>{isMe ? `${name} · you` : name}</span>
        </div>
      </div>
    </Marker>
  );
}

// ── Remote Player (smoothed interpolation + synced anim/bearing) ─
function RemotePlayer({ player }) {
  const [renderPos, setRenderPos] = useState({ lat: player.lat, lng: player.lng });
  const posRef = useRef({ lat: player.lat, lng: player.lng });
  const targetRef = useRef({ lat: player.lat, lng: player.lng });
  const rafRef = useRef(0);

  useEffect(() => {
    targetRef.current = { lat: player.lat, lng: player.lng };
    const snapDist = 0.005; // ~500m — snap on teleport/location jump
    if (
      Math.abs(targetRef.current.lat - posRef.current.lat) > snapDist ||
      Math.abs(targetRef.current.lng - posRef.current.lng) > snapDist
    ) {
      posRef.current = { ...targetRef.current };
      setRenderPos({ ...targetRef.current });
      return;
    }

    if (rafRef.current) return;
    let lastNow = performance.now();

    const step = (now) => {
      const dt = Math.min((now - lastNow) / 1000, 0.1);
      lastNow = now;
      const alpha = Math.min(1, dt * 10);
      const dLat = targetRef.current.lat - posRef.current.lat;
      const dLng = targetRef.current.lng - posRef.current.lng;

      if (Math.abs(dLat) < 1e-7 && Math.abs(dLng) < 1e-7) {
        posRef.current = { ...targetRef.current };
        setRenderPos({ ...targetRef.current });
        rafRef.current = 0;
        return;
      }

      posRef.current = {
        lat: posRef.current.lat + dLat * alpha,
        lng: posRef.current.lng + dLng * alpha,
      };
      setRenderPos(posRef.current);
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  }, [player.lat, player.lng]);

  useEffect(() => () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  }, []);

  return (
    <>
      <Canvas latitude={renderPos.lat} longitude={renderPos.lng}>
        <ambientLight intensity={0.9} />
        <directionalLight position={[5, 12, 5]} intensity={1.0} />
        <Avatar
          isMe={false}
          isMoving={Boolean(player.isMoving)}
          bearing={Number.isFinite(player.bearing) ? player.bearing : 0}
          seed={player.name || ''}
        />
      </Canvas>
      {player.name && (
        <PlayerNameMarker pos={renderPos} name={player.name} emoji={player.emoji || ''} isMe={false} />
      )}
    </>
  );
}

// ── Create Room Modal ───────────────────────────────────────────
function CreateRoomModal({ onConfirm, onCancel }) {
  const [name, setName] = useState('');
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, animation: 'fadeIn 0.2s ease', fontFamily: "'Inter', sans-serif" }}>
      <div style={{ background: '#0c1221', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 18, padding: '32px 28px', width: 360, maxWidth: '90vw', boxShadow: '0 20px 60px rgba(0,0,0,0.6)', animation: 'fadeInUp 0.25s ease' }}>
        <div style={{ width: 44, height: 44, borderRadius: 12, margin: '0 auto 18px', background: 'rgba(139,92,246,0.12)', border: '1px solid rgba(139,92,246,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#a78bfa' }}>
          <Icon.Home />
        </div>
        <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 18, fontWeight: 700, color: '#f1f5f9', textAlign: 'center', marginBottom: 6 }}>Create Room</h2>
        <p style={{ fontSize: 13, color: '#64748b', textAlign: 'center', marginBottom: 22, lineHeight: 1.65 }}>Name your room. Others nearby will see it on the map.</p>
        <input type="text" value={name} onChange={e => setName(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && name.trim()) onConfirm(name.trim());
            if (e.key === 'Escape') onCancel();
          }}
          placeholder="e.g. Study Group, Rooftop Hangout…" maxLength={30} autoFocus
          style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 9, color: '#f1f5f9', fontFamily: "'Inter', sans-serif", fontSize: 14, padding: '11px 14px', outline: 'none', marginBottom: 14 }}
          onFocus={e => e.target.style.borderColor = 'rgba(139,92,246,0.6)'}
          onBlur={e => e.target.style.borderColor = 'rgba(255,255,255,0.1)'}
        />
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={onCancel} style={{ flex: 1, padding: '11px', background: 'transparent', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 9, color: '#64748b', fontFamily: "'Inter', sans-serif", fontWeight: 500, cursor: 'pointer', fontSize: 13 }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.2)'; e.currentTarget.style.color = '#94a3b8'; }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)'; e.currentTarget.style.color = '#64748b'; }}>Cancel</button>
          <button onClick={() => name.trim() && onConfirm(name.trim())} style={{ flex: 2, padding: '11px', background: '#7c3aed', border: 'none', borderRadius: 9, color: '#fff', fontFamily: "'Inter', sans-serif", fontWeight: 600, cursor: 'pointer', fontSize: 13 }}
            onMouseEnter={e => e.currentTarget.style.background = '#6d28d9'}
            onMouseLeave={e => e.currentTarget.style.background = '#7c3aed'}>
            Create Room
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Map Component ──────────────────────────────────────────
export default function MetaverseMap({
  guestId,
  authToken = '',
  authUser = null,
  username = 'Anonymous',
  avatarEmoji = '🧑‍💻',
  onLogout,
  onAuthInvalid,
}) {
  if (!MAPBOX_TOKEN) {
    return <MissingTokenFallback />;
  }
  return (
    <MetaverseMapInner
      guestId={guestId}
      authToken={authToken}
      authUser={authUser}
      username={username}
      avatarEmoji={avatarEmoji}
      onLogout={onLogout}
      onAuthInvalid={onAuthInvalid}
    />
  );
}

function MetaverseMapInner({
  guestId,
  authToken,
  authUser,
  username,
  avatarEmoji,
  onLogout,
  onAuthInvalid,
}) {
  const [myGuestId]                       = useState(() => guestId || getOrCreateIdentity(window.localStorage).guestId);
  const [myOwnerId, setMyOwnerId]         = useState(() => authUser?.id || guestId || getOrCreateIdentity(window.localStorage).guestId);
  const [myId, setMyId]                   = useState(() => socket.id || null);
  const [connStatus, setConnStatus]       = useState(() => (socket.connected ? 'connected' : 'connecting'));
  const [toastError, setToastError]       = useState('');
  const [players, setPlayers]             = useState({});
  // Current place — from the share link (?lat=&lng=&name=), the last
  // saved spot, or the LPU default. The map, bounds and avatar all
  // follow this one value.
  const [location, setLocation]           = useState(() => initialLocation(window.location.search, window.localStorage));
  const [recents, setRecents]             = useState(() => loadRecents(window.localStorage));
  const [copyStatus, setCopyStatus]       = useState('idle'); // 'idle' | 'copied' | 'failed'
  const [myPos, setMyPos]                 = useState({ lat: location.lat, lng: location.lng });
  const [isMoving, setIsMoving]           = useState(false);
  const [viewMode, setViewMode]           = useState('map');
  const [avatarBearing, setAvatarBearing] = useState(0);

  // Walkable box around the current place.
  const bounds = useMemo(() => boundsFor(location.lat, location.lng), [location]);

  // ── Rooms ─────────────────────────────────────────────────────
  const [rooms, setRooms]                 = useState({});
  const [placingRoom, setPlacingRoom]     = useState(false);
  const [pendingRoomPos, setPendingRoomPos] = useState(null);
  // Separate user-selected room from proximity room so players updates never evict a clicked room.
  const [selectedRoomId, setSelectedRoomId] = useState(null);
  const joinedRoomIdRef                   = useRef(null);

  // ── Chat ──────────────────────────────────────────────────────
  const [chatMessages, setChatMessages]   = useState([]);
  const [showChat, setShowChat]           = useState(false);
  const [chatError, setChatError]         = useState('');

  // ── Live Voice (WebRTC mesh within VOICE_RADIUS_M = 80m) ───────
  const [voiceJoined, setVoiceJoined]     = useState(false);
  const [voiceMuted, setVoiceMuted]       = useState(false);
  const [voicePeerCount, setVoicePeerCount] = useState(0);
  const [voiceError, setVoiceError]       = useState('');
  const voiceJoinedRef                    = useRef(false);
  const localStreamRef                    = useRef(null);
  const peersRef                          = useRef(new Map()); // peerId -> RTCPeerConnection
  const audioElsRef                       = useRef(new Map()); // peerId -> HTMLAudioElement
  const pendingIceRef                     = useRef(new Map()); // peerId -> RTCIceCandidateInit[]
  const audioContainerRef                 = useRef(null);
  const voiceErrorTimerRef                = useRef(null);
  const chatErrorTimerRef                 = useRef(null);
  const toastErrorTimerRef                = useRef(null);
  const copyTimerRef                      = useRef(null);

  const pressedKeysRef    = useRef(new Set());
  const myPosRef          = useRef({ lat: location.lat, lng: location.lng });
  const isMovingRef       = useRef(false);
  const viewModeRef       = useRef('map');
  const bearingRef        = useRef(0);
  const mapRef            = useRef(null);
  const lastMoveEmitRef   = useRef(0);
  const pendingMoveRef    = useRef(null);
  const moveTimerRef      = useRef(null);

  useEffect(() => { myPosRef.current = myPos; }, [myPos]);
  useEffect(() => { viewModeRef.current = viewMode; }, [viewMode]);

  const showToastError = useCallback((msg) => {
    setToastError(msg);
    if (toastErrorTimerRef.current) clearTimeout(toastErrorTimerRef.current);
    toastErrorTimerRef.current = setTimeout(() => setToastError(''), 4000);
  }, []);

  const dismissToastError = useCallback(() => {
    setToastError('');
    if (toastErrorTimerRef.current) {
      clearTimeout(toastErrorTimerRef.current);
      toastErrorTimerRef.current = null;
    }
  }, []);

  const showChatError = useCallback((msg) => {
    setChatError(msg);
    if (chatErrorTimerRef.current) clearTimeout(chatErrorTimerRef.current);
    chatErrorTimerRef.current = setTimeout(() => setChatError(''), 3000);
  }, []);

  const showVoiceError = useCallback((msg) => {
    setVoiceError(msg);
    if (voiceErrorTimerRef.current) clearTimeout(voiceErrorTimerRef.current);
    voiceErrorTimerRef.current = setTimeout(() => setVoiceError(''), 3500);
  }, []);

  useEffect(() => () => {
    if (voiceErrorTimerRef.current) clearTimeout(voiceErrorTimerRef.current);
    if (chatErrorTimerRef.current) clearTimeout(chatErrorTimerRef.current);
    if (toastErrorTimerRef.current) clearTimeout(toastErrorTimerRef.current);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    if (moveTimerRef.current) clearTimeout(moveTimerRef.current);
  }, []);

  // ── Camera mode switch ────────────────────────────────────────
  useEffect(() => {
    if (!mapRef.current) return;
    const map = mapRef.current.getMap();
    if (viewMode === 'character') {
      map.flyTo({
        center: [myPosRef.current.lng, myPosRef.current.lat],
        zoom: 19, pitch: 65, bearing: -15, duration: 900,
      });
    } else {
      // ⚠️ pitch must stay ≤ ~50° when maxBounds is set — at higher pitch the
      // horizon extends outside bounds, causing Mapbox to force-zoom-out each
      // frame, which compounds on every toggle until the map is unusable.
      map.flyTo({
        center: [myPosRef.current.lng, myPosRef.current.lat],
        zoom: 17, pitch: 45, bearing: -15, duration: 900,
      });
    }
  }, [viewMode]);

  // ── Derived proximity & room state ────────────────────────────
  const hasNearby = useMemo(() => {
    return Object.entries(players).some(([id, p]) => {
      if (id === myId) return false;
      return haversine(myPos.lat, myPos.lng, p.lat, p.lng) <= CHAT_RADIUS_M;
    });
  }, [myPos, players, myId]);

  const nearbyRoom = useMemo(() => {
    return Object.values(rooms).find((r) =>
      haversine(myPos.lat, myPos.lng, r.lat, r.lng) <= ROOM_JOIN_M
    ) || null;
  }, [myPos, rooms]);

  const selectedRoom = selectedRoomId ? (rooms[selectedRoomId] || null) : null;
  const activeRoom = selectedRoom || nearbyRoom || null;
  const inActiveRoomRange = useMemo(() => {
    if (!activeRoom) return false;
    return haversine(myPos.lat, myPos.lng, activeRoom.lat, activeRoom.lng) <= ROOM_RADIUS_M;
  }, [activeRoom, myPos]);

  // ── WebRTC live voice helpers ─────────────────────────────────
  const closePeer = useCallback((peerId) => {
    const pc = peersRef.current.get(peerId);
    if (pc) {
      try {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.close();
      } catch {
        // Ignore close errors
      }
      peersRef.current.delete(peerId);
    }
    const audioEl = audioElsRef.current.get(peerId);
    if (audioEl) {
      try {
        audioEl.srcObject = null;
        audioEl.remove();
      } catch {
        // Ignore DOM errors
      }
      audioElsRef.current.delete(peerId);
    }
    pendingIceRef.current.delete(peerId);
    setVoicePeerCount(peersRef.current.size);
  }, []);

  const teardownVoice = useCallback((notifyServer = false) => {
    voiceJoinedRef.current = false;
    setVoiceJoined(false);
    setVoiceMuted(false);
    for (const peerId of Array.from(peersRef.current.keys())) {
      closePeer(peerId);
    }
    pendingIceRef.current.clear();
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setVoicePeerCount(0);
    if (notifyServer && socket.connected) {
      socket.emit('voiceState', { active: false });
    }
  }, [closePeer]);

  const flushPendingIce = useCallback(async (peerId, pc) => {
    const queued = pendingIceRef.current.get(peerId);
    if (!queued || queued.length === 0) return;
    pendingIceRef.current.delete(peerId);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(candidate);
      } catch {
        // Ignore stale ICE candidates
      }
    }
  }, []);

  const createPeerConnection = useCallback((peerId) => {
    const existing = peersRef.current.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const stream = localStreamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        pc.addTrack(track, stream);
      }
    }

    pc.onicecandidate = (event) => {
      if (!event.candidate || !voiceJoinedRef.current) return;
      socket.emit('voiceSignal', {
        to: peerId,
        type: 'ice',
        candidate: event.candidate.toJSON ? event.candidate.toJSON() : {
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid,
          sdpMLineIndex: event.candidate.sdpMLineIndex,
          usernameFragment: event.candidate.usernameFragment,
        },
      });
    };

    pc.ontrack = (event) => {
      const [remoteStream] = event.streams;
      if (!remoteStream) return;
      let audioEl = audioElsRef.current.get(peerId);
      if (!audioEl) {
        audioEl = document.createElement('audio');
        audioEl.autoplay = true;
        audioEl.playsInline = true;
        audioEl.setAttribute('data-peer-id', peerId);
        audioContainerRef.current?.appendChild(audioEl);
        audioElsRef.current.set(peerId, audioEl);
      }
      audioEl.srcObject = remoteStream;
      audioEl.play().catch(() => {
        // Ignore autoplay rejections until next user gesture
      });
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        closePeer(peerId);
      }
    };

    peersRef.current.set(peerId, pc);
    setVoicePeerCount(peersRef.current.size);
    return pc;
  }, [closePeer]);

  // Keep voice mesh in sync with nearby peers who have voice enabled.
  useEffect(() => {
    if (!voiceJoined || !myId) return;
    const eligible = new Set(getVoiceEligiblePeers(players, myId, myPos, VOICE_RADIUS_M));

    // Close connections for peers no longer eligible (left, muted voice, out of range).
    for (const peerId of Array.from(peersRef.current.keys())) {
      if (!eligible.has(peerId)) {
        closePeer(peerId);
      }
    }

    // Initiate offers deterministically (tie-breaker avoids glare).
    for (const peerId of eligible) {
      if (peersRef.current.has(peerId)) continue;
      if (!shouldInitiateOffer(myId, peerId)) continue;
      const pc = createPeerConnection(peerId);
      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer).then(() => offer))
        .then((offer) => {
          if (!voiceJoinedRef.current) return;
          socket.emit('voiceSignal', {
            to: peerId,
            type: 'offer',
            sdp: { type: offer.type, sdp: offer.sdp },
          }, (res) => {
            if (res && !res.ok) {
              closePeer(peerId);
            }
          });
        })
        .catch(() => {
          closePeer(peerId);
        });
    }
  }, [voiceJoined, players, myId, myPos, createPeerConnection, closePeer]);

  // Clean up WebRTC resources on unmount.
  useEffect(() => () => {
    teardownVoice(true);
  }, [teardownVoice]);

  // ── Socket ───────────────────────────────────────────────────
  useEffect(() => {
    const emitJoin = () => {
      setMyId(socket.id || null);
      setConnStatus('connected');
      const joinPayload = {
        lat: myPosRef.current.lat,
        lng: myPosRef.current.lng,
        name: username,
        emoji: avatarEmoji,
      };
      if (authToken) {
        joinPayload.token = authToken;
      } else {
        joinPayload.guestId = myGuestId;
      }
      socket.emit('join', joinPayload, (res) => {
        if (res && !res.ok) {
          const msg = res.error || 'Could not join server.';
          showToastError(msg);
          if (res.code === 'AUTH_INVALID') {
            onAuthInvalid?.(msg);
          }
          return;
        }
        if (res?.ownerId) {
          setMyOwnerId(res.ownerId);
        }
        if (voiceJoinedRef.current) {
          socket.emit('voiceState', { active: true });
        }
      });
      // Rejoin the room we were in before reconnect if still tracked.
      if (joinedRoomIdRef.current) {
        socket.emit('joinRoom', { roomId: joinedRoomIdRef.current }, (res) => {
          if (res && !res.ok) {
            joinedRoomIdRef.current = null;
            showToastError(res.error || 'Could not rejoin room.');
          }
        });
      }
    };

    const onDisconnect = (reason) => {
      setMyId(null);
      setConnStatus('reconnecting');
      for (const peerId of Array.from(peersRef.current.keys())) {
        closePeer(peerId);
      }
      if (reason === 'io server disconnect') {
        showToastError('Disconnected by server.');
      }
    };

    const onConnectError = (err) => {
      setConnStatus('reconnecting');
      showToastError(err?.message ? `Connection error: ${err.message}` : 'Connection error — retrying…');
    };

    const onSocketError = (err) => {
      const msg = typeof err === 'string' ? err : err?.message;
      showToastError(msg || 'Socket error occurred.');
    };

    const onReconnectAttempt = () => {
      setConnStatus('reconnecting');
    };

    const onReconnectFailed = () => {
      setConnStatus('disconnected');
      showToastError('Could not reconnect to server.');
    };

    const onPlayerJoined = ({ id, player }) => {
      if (!id || !player) return;
      setPlayers((prev) => ({ ...prev, [id]: player }));
    };

    const onPlayerUpdated = ({ id, player }) => {
      if (!id || !player) return;
      setPlayers((prev) => ({ ...prev, [id]: player }));
    };

    const onPlayerMoved = ({ id, lat, lng, bearing, isMoving: moving }) => {
      if (!id) return;
      setPlayers((prev) => {
        const existing = prev[id];
        if (!existing) return prev;
        return {
          ...prev,
          [id]: {
            ...existing,
            lat,
            lng,
            bearing: bearing !== undefined ? bearing : existing.bearing,
            isMoving: moving !== undefined ? moving : existing.isMoving,
          },
        };
      });
    };

    const onPlayerLeft = ({ id }) => {
      if (!id) return;
      closePeer(id);
      setPlayers((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
    };

    const onChatMessage = (msg) => {
      setChatMessages((prev) => [...prev.slice(-99), msg]);
      setShowChat(true);
    };

    const onVoiceState = ({ id, active }) => {
      if (!id) return;
      setPlayers((prev) => {
        const existing = prev[id];
        if (!existing) return prev;
        return { ...prev, [id]: { ...existing, voiceActive: Boolean(active) } };
      });
      if (!active) closePeer(id);
    };

    const onVoiceSignal = async ({ from, type, sdp, candidate }) => {
      if (!voiceJoinedRef.current || !from) return;

      try {
        if (type === 'offer' && sdp) {
          const pc = createPeerConnection(from);
          await pc.setRemoteDescription(new RTCSessionDescription(sdp));
          await flushPendingIce(from, pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (!voiceJoinedRef.current) return;
          socket.emit('voiceSignal', {
            to: from,
            type: 'answer',
            sdp: { type: answer.type, sdp: answer.sdp },
          });
        } else if (type === 'answer' && sdp) {
          const pc = peersRef.current.get(from);
          if (!pc) return;
          await pc.setRemoteDescription(new RTCSessionDescription(sdp));
          await flushPendingIce(from, pc);
        } else if (type === 'ice' && candidate) {
          const pc = peersRef.current.get(from);
          if (pc && pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } else {
            let queue = pendingIceRef.current.get(from);
            if (!queue) {
              queue = [];
              pendingIceRef.current.set(from, queue);
            }
            if (queue.length < 100) queue.push(candidate);
          }
        }
      } catch {
        // Ignore transient signaling race errors
      }
    };

    socket.on('connect', emitJoin);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('error', onSocketError);
    socket.io.on('reconnect_attempt', onReconnectAttempt);
    socket.io.on('reconnect_failed', onReconnectFailed);
    socket.on('stateUpdate', setPlayers);
    socket.on('playerJoined', onPlayerJoined);
    socket.on('playerUpdated', onPlayerUpdated);
    socket.on('playerMoved', onPlayerMoved);
    socket.on('playerLeft', onPlayerLeft);
    socket.on('roomsUpdate', setRooms);
    socket.on('chatMessage', onChatMessage);
    socket.on('voiceState', onVoiceState);
    socket.on('voiceSignal', onVoiceSignal);

    if (socket.connected) {
      emitJoin();
    } else {
      socket.connect();
    }

    return () => {
      socket.off('connect', emitJoin);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('error', onSocketError);
      socket.io.off('reconnect_attempt', onReconnectAttempt);
      socket.io.off('reconnect_failed', onReconnectFailed);
      socket.off('stateUpdate', setPlayers);
      socket.off('playerJoined', onPlayerJoined);
      socket.off('playerUpdated', onPlayerUpdated);
      socket.off('playerMoved', onPlayerMoved);
      socket.off('playerLeft', onPlayerLeft);
      socket.off('roomsUpdate', setRooms);
      socket.off('chatMessage', onChatMessage);
      socket.off('voiceState', onVoiceState);
      socket.off('voiceSignal', onVoiceSignal);
    };
  }, [
    myGuestId,
    authToken,
    username,
    avatarEmoji,
    showToastError,
    onAuthInvalid,
    closePeer,
    createPeerConnection,
    flushPendingIce,
  ]);

  // ── Sync server-side room membership with active room/range ──
  useEffect(() => {
    const targetRoomId = activeRoom && inActiveRoomRange ? activeRoom.id : null;
    const prevRoomId = joinedRoomIdRef.current;

    if (targetRoomId === prevRoomId) return;

    if (prevRoomId) {
      socket.emit('leaveRoom', { roomId: prevRoomId });
      joinedRoomIdRef.current = null;
    }

    if (targetRoomId) {
      socket.emit('joinRoom', { roomId: targetRoomId }, (res) => {
        if (!res || res.ok) {
          joinedRoomIdRef.current = targetRoomId;
        } else {
          joinedRoomIdRef.current = null;
          const msg = res.error || 'Could not join room';
          showChatError(msg);
          showToastError(msg);
        }
      });
    }
  }, [activeRoom, inActiveRoomRange, myId, showChatError, showToastError]);

  // ── Cancel room placement / modal on Escape ───────────────────
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (placingRoom) setPlacingRoom(false);
      if (pendingRoomPos) setPendingRoomPos(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [placingRoom, pendingRoomPos]);

  // ── Throttled move emitter (~12 Hz + trailing flush) ──────────
  const buildMovePayload = useCallback((pos, bearing, moving) => ({
    lat: pos.lat,
    lng: pos.lng,
    bearing,
    isMoving: Boolean(moving),
  }), []);

  const emitMoveNow = useCallback((pos, bearing, moving) => {
    lastMoveEmitRef.current = performance.now();
    pendingMoveRef.current = null;
    if (moveTimerRef.current) {
      clearTimeout(moveTimerRef.current);
      moveTimerRef.current = null;
    }
    socket.emit('move', buildMovePayload(pos, bearing, moving));
  }, [buildMovePayload]);

  const emitMoveThrottled = useCallback((nextPos, bearing, moving) => {
    const payload = buildMovePayload(nextPos, bearing, moving);
    const now = performance.now();
    const elapsed = now - lastMoveEmitRef.current;
    if (elapsed >= MOVE_EMIT_INTERVAL) {
      lastMoveEmitRef.current = now;
      pendingMoveRef.current = null;
      if (moveTimerRef.current) {
        clearTimeout(moveTimerRef.current);
        moveTimerRef.current = null;
      }
      socket.emit('move', payload);
      return;
    }
    pendingMoveRef.current = payload;
    if (!moveTimerRef.current) {
      moveTimerRef.current = setTimeout(() => {
        moveTimerRef.current = null;
        if (pendingMoveRef.current) {
          lastMoveEmitRef.current = performance.now();
          socket.emit('move', pendingMoveRef.current);
          pendingMoveRef.current = null;
        }
      }, MOVE_EMIT_INTERVAL - elapsed);
    }
  }, [buildMovePayload]);

  // ── Movement loop (delta-time + cos(lat) lng scaling) ─────────
  const moveTo = useCallback((nextPos) => {
    myPosRef.current = nextPos;
    setMyPos(nextPos);
    emitMoveThrottled(nextPos, bearingRef.current, isMovingRef.current);
  }, [emitMoveThrottled]);

  const moveByMetres = useCallback((northM, eastM) => {
    const cur = myPosRef.current;
    const dLat = northM / METRES_PER_DEG_LAT;
    const cosLat = Math.max(0.01, Math.abs(Math.cos((cur.lat * Math.PI) / 180)));
    const dLng = eastM / (METRES_PER_DEG_LAT * cosLat);
    const next = clampToArea(cur.lat + dLat, cur.lng + dLng, bounds);
    if (next.lat !== cur.lat || next.lng !== cur.lng) moveTo(next);
  }, [moveTo, bounds]);

  useEffect(() => {
    const pressedKeys = pressedKeysRef.current;
    const handleKeyDown = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;
      const key = e.key.toLowerCase();
      if (!MOVEMENT_KEYS.has(key)) return;
      e.preventDefault();
      pressedKeys.add(key);
    };
    const handleKeyUp = (e) => { pressedKeys.delete(e.key.toLowerCase()); };

    let rafId = 0;
    let lastNow = performance.now();

    const tick = (now) => {
      const dt = Math.min((now - lastNow) / 1000, 0.1);
      lastNow = now;
      const stepM = MOVE_SPEED_MPS * dt;
      const keys = pressedKeys;

      if (viewModeRef.current === 'map') {
        let north = 0, east = 0;
        if (keys.has('w') || keys.has('arrowup'))    north += 1;
        if (keys.has('s') || keys.has('arrowdown'))  north -= 1;
        if (keys.has('a') || keys.has('arrowleft'))  east  -= 1;
        if (keys.has('d') || keys.has('arrowright')) east  += 1;
        const moving = north !== 0 || east !== 0;
        const wasMoving = isMovingRef.current;
        if (moving !== wasMoving) { isMovingRef.current = moving; setIsMoving(moving); }
        if (moving) {
          const len = Math.hypot(north, east);
          const nNorm = north / len;
          const eNorm = east / len;
          const tb = Math.atan2(eNorm, nNorm) * (180 / Math.PI);
          if (tb !== bearingRef.current) { bearingRef.current = tb; setAvatarBearing(tb); }
          moveByMetres(nNorm * stepM, eNorm * stepM);
        } else if (wasMoving) {
          emitMoveNow(myPosRef.current, bearingRef.current, false);
        }
      } else {
        // Tank controls
        let rot = 0;
        if (keys.has('a') || keys.has('arrowleft'))  rot -= 1;
        if (keys.has('d') || keys.has('arrowright')) rot += 1;
        if (rot !== 0) {
          let nb = bearingRef.current + rot * ROTATE_SPEED_DPS * dt;
          while (nb < -180) nb += 360;
          while (nb >  180) nb -= 360;
          bearingRef.current = nb; setAvatarBearing(nb);
        }
        let fwd = 0;
        if (keys.has('w') || keys.has('arrowup'))   fwd += 1;
        if (keys.has('s') || keys.has('arrowdown')) fwd -= 1;
        const moving = fwd !== 0;
        const wasMoving = isMovingRef.current;
        if (moving !== wasMoving) { isMovingRef.current = moving; setIsMoving(moving); }
        if (moving) {
          const rad = bearingRef.current * (Math.PI / 180);
          moveByMetres(Math.cos(rad) * fwd * stepM, Math.sin(rad) * fwd * stepM);
        } else if (wasMoving) {
          emitMoveNow(myPosRef.current, bearingRef.current, false);
        } else if (rot !== 0) {
          emitMoveThrottled(myPosRef.current, bearingRef.current, false);
        }
        // Always follow character in character mode
        if (mapRef.current) {
          const map = mapRef.current.getMap();
          const cb = map.getBearing();
          let diff = bearingRef.current - cb;
          while (diff < -180) diff += 360;
          while (diff >  180) diff -= 360;
          map.jumpTo({
            center: [myPosRef.current.lng, myPosRef.current.lat],
            bearing: cb + diff * Math.min(1, dt * 7.5),
          });
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    rafId = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      cancelAnimationFrame(rafId);
      pressedKeys.clear();
      isMovingRef.current = false;
      setIsMoving(false);
    };
  }, [moveByMetres, emitMoveNow, emitMoveThrottled]);

  // ── Live voice controls (join / mute / leave) ─────────────────
  const joinVoice = useCallback(async () => {
    if (voiceJoinedRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
      const msg = 'Live voice is not supported in this browser (requires HTTPS).';
      showVoiceError(msg);
      showToastError(msg);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      localStreamRef.current = stream;
      voiceJoinedRef.current = true;
      setVoiceJoined(true);
      setVoiceMuted(false);
      setVoiceError('');
      socket.emit('voiceState', { active: true }, (res) => {
        if (res && !res.ok) {
          const msg = res.error || 'Could not join live voice.';
          showVoiceError(msg);
          showToastError(msg);
          teardownVoice(false);
        }
      });
    } catch (err) {
      const msg = describeMicError(err);
      showVoiceError(msg);
      showToastError(msg);
    }
  }, [showVoiceError, showToastError, teardownVoice]);

  const toggleVoiceMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    setVoiceMuted((prev) => {
      const next = !prev;
      for (const track of stream.getAudioTracks()) {
        track.enabled = !next;
      }
      return next;
    });
  }, []);

  const leaveVoice = useCallback(() => {
    teardownVoice(true);
  }, [teardownVoice]);

  // ── Remote players (own player rendered separately) ───────────
  const remotePlayers = useMemo(() => {
    return Object.entries(players).filter(([id]) => id !== myId);
  }, [players, myId]);

  // Rooms only near the current place — LPU rooms stay in LPU.
  const visibleRooms = useMemo(() => nearbyRooms(rooms, location), [rooms, location]);

  const handleMapClick = useCallback((e) => {
    if (!placingRoom) return;
    setPendingRoomPos({ lat: e.lngLat.lat, lng: e.lngLat.lng });
    setPlacingRoom(false);
  }, [placingRoom]);

  const handleCreateRoom = (name) => {
    if (!pendingRoomPos) return;
    socket.emit('createRoom', { name, lat: pendingRoomPos.lat, lng: pendingRoomPos.lng }, (res) => {
      if (res && !res.ok) {
        const msg = res.error || 'Could not create room';
        showChatError(msg);
        showToastError(msg);
        setShowChat(true);
      }
    });
    setPendingRoomPos(null);
  };

  const handleDeleteRoom = (roomId) => {
    socket.emit('deleteRoom', { roomId }, (res) => {
      if (res && !res.ok) {
        const msg = res.error || 'Could not delete room';
        showChatError(msg);
        showToastError(msg);
      } else if (selectedRoomId === roomId) {
        setSelectedRoomId(null);
      }
    });
  };

  const handleSendChat = (text) => {
    socket.emit('chatMessage', { text, roomId: activeRoom?.id || null }, (res) => {
      if (res && !res.ok) {
        const msg = res.error || 'Message failed';
        showChatError(msg);
        showToastError(msg);
      }
    });
  };

  // ── Change place ──────────────────────────────────────────────
  const handleLocationChange = useCallback((loc) => {
    const next = {
      name: loc.name,
      shortName: loc.shortName || loc.name.split(',')[0],
      lat: loc.lat,
      lng: loc.lng,
    };
    setLocation(next);
    const centre = { lat: next.lat, lng: next.lng };
    myPosRef.current = centre;
    setMyPos(centre);
    emitMoveNow(centre, bearingRef.current, false);
    try {
      window.localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(next));
      const merged = addRecent(loadRecents(window.localStorage), next);
      window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(merged));
      setRecents(merged);
      // Shareable link — the URL always points at the current place.
      window.history.replaceState(null, '', placeUrl(window.location.href, next));
    } catch {
      // Storage or history unavailable — the move still happened.
    }
    if (mapRef.current) {
      const map = mapRef.current.getMap();
      map.setMaxBounds(boundsFor(next.lat, next.lng));
      const character = viewModeRef.current === 'character';
      map.flyTo({
        center: [next.lng, next.lat],
        zoom: character ? 19 : 17,
        pitch: character ? 65 : 45,
        bearing: -15, duration: 1200,
      });
    }
  }, [emitMoveNow]);

  const copyPlaceLink = useCallback(async () => {
    const shareUrl = placeUrl(window.location.href, location);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('failed');
    }
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopyStatus('idle'), 2000);
  }, [location]);

  const getCtrlHandlers = useCallback((key) => ({
    onPointerDown: (e) => { e.preventDefault(); pressedKeysRef.current.add(key); },
    onPointerUp:   () => pressedKeysRef.current.delete(key),
    onPointerLeave: () => pressedKeysRef.current.delete(key),
    onPointerCancel: () => pressedKeysRef.current.delete(key),
  }), []);

  const chatFilteredMessages = useMemo(() => {
    if (activeRoom) return chatMessages.filter(m => m.roomId === activeRoom.id);
    return chatMessages.filter(m => !m.roomId);
  }, [chatMessages, activeRoom]);

  const playerCount = Object.keys(players).length;
  const onlineCount = myId && players[myId] ? playerCount : playerCount + 1;
  const roomCount   = visibleRooms.length;
  const copyLabel   = copyStatus === 'copied' ? 'Copied!' : copyStatus === 'failed' ? 'Copy failed' : 'Copy link';
  const connDotColor = connStatus === 'connected' ? '#22c55e' : connStatus === 'disconnected' ? '#ef4444' : '#f59e0b';
  const connLabel = connStatus === 'connected' ? 'Connected' : connStatus === 'disconnected' ? 'Offline' : connStatus === 'connecting' ? 'Connecting…' : 'Reconnecting…';

  return (
    <div className="mm-map-root">
      <MapboxGL
        ref={mapRef}
        mapboxAccessToken={MAPBOX_TOKEN}
        initialViewState={{
          latitude: location.lat, longitude: location.lng,
          zoom: 19, pitch: 65, bearing: -15,
        }}
        maxBounds={bounds}
        style={{ width: '100%', height: '100%' }}
        mapStyle="mapbox://styles/mapbox/outdoors-v12"
        antialias={true}
        cursor={placingRoom ? 'crosshair' : 'default'}
        onClick={handleMapClick}
      >
        <NavigationControl position="top-right" showCompass showZoom />
        <FullscreenControl position="top-right" />
        <ScaleControl position="bottom-right" />

        {/* 3D building extrusions */}
        <Layer {...{
          id: '3d-buildings',
          source: 'composite',
          'source-layer': 'building',
          filter: ['==', 'extrude', 'true'],
          type: 'fill-extrusion',
          minzoom: 14,
          paint: {
            'fill-extrusion-color': [
              'interpolate', ['linear'], ['get', 'height'],
              0,   '#c8b89a', 20, '#b8a88a', 50, '#a09070', 100, '#907860',
            ],
            'fill-extrusion-height':  ['get', 'height'],
            'fill-extrusion-base':    ['get', 'min_height'],
            'fill-extrusion-opacity': 0.85,
            'fill-extrusion-ambient-occlusion-intensity': 0.4,
            'fill-extrusion-ambient-occlusion-radius':    3,
          },
        }} />

        {/* ── LOCAL PLAYER ── */}
        <Canvas latitude={myPos.lat} longitude={myPos.lng}>
          <ambientLight intensity={0.9} />
          <directionalLight position={[5, 12, 5]} intensity={1.0} />
          <Avatar isMe={true} isMoving={isMoving} bearing={avatarBearing} />
        </Canvas>
        <PlayerNameMarker pos={myPos} name={username} emoji={avatarEmoji} isMe={true} />

        {/* ── REMOTE PLAYERS (smoothed pos + synced bearing/anim + single label) ── */}
        {remotePlayers.map(([id, p]) => (
          <RemotePlayer key={id} player={p} />
        ))}

        {/* Room markers — only rooms near the current place */}
        {visibleRooms.map(room => (
          <RoomMarker key={room.id} room={room}
            isNearby={haversine(myPos.lat, myPos.lng, room.lat, room.lng) <= ROOM_JOIN_M}
            isSelected={selectedRoomId === room.id}
            onClick={() => { setSelectedRoomId(room.id); setShowChat(true); }}
          />
        ))}

        {/* Pending room pin */}
        {pendingRoomPos && (
          <Marker latitude={pendingRoomPos.lat} longitude={pendingRoomPos.lng} anchor="bottom">
            <div style={{ width: 20, height: 20, borderRadius: '50% 50% 50% 0', transform: 'rotate(-45deg)', background: '#7c3aed', border: '2px solid #fff', boxShadow: '0 2px 8px rgba(0,0,0,0.4)' }} />
          </Marker>
        )}
      </MapboxGL>

      {/* ── Top overlays: stacked column on mobile, positioned corners on desktop ── */}
      <div className="mm-top-overlay">
        {/* ── HUD: Top-Left ── */}
        <HUD
          locationShortName={location.shortName}
          copyStatus={copyStatus}
          copyLabel={copyLabel}
          onCopyLink={copyPlaceLink}
          connDotColor={connDotColor}
          connLabel={connLabel}
          username={username}
          avatarEmoji={avatarEmoji}
          authUser={authUser}
          onLogout={onLogout}
          hasNearby={hasNearby}
          activeRoom={activeRoom}
          voiceJoined={voiceJoined}
          voiceMuted={voiceMuted}
          voicePeerCount={voicePeerCount}
          voiceError={voiceError}
          viewMode={viewMode}
        />

        {/* ── Place search: top-centre ── */}
        <div className="mm-search-wrap">
          <LocationSearch token={MAPBOX_TOKEN} onSelect={handleLocationChange} recents={recents} currentName={location.name} />
        </div>

        {/* ── Toolbar: Top-Right ── */}
        <div className="mm-toolbar">
          <ToolbarBtn
            icon={viewMode === 'map' ? <Icon.Camera /> : <Icon.Map />}
            label={viewMode === 'map' ? 'Character' : 'Map View'}
            onClick={() => setViewMode(m => m === 'map' ? 'character' : 'map')}
            active={viewMode === 'character'} accentColor="#4f8ef7"
          />
          <ToolbarBtn
            icon={placingRoom ? <Icon.X /> : <Icon.Plus />}
            label={placingRoom ? 'Cancel' : 'Create Room'}
            onClick={() => setPlacingRoom(p => !p)}
            active={placingRoom} accentColor="#7c3aed"
          />
          <ToolbarBtn
            icon={<Icon.MessageSquare />} label="Chat"
            onClick={() => setShowChat(c => !c)}
            active={showChat} accentColor="#4f8ef7"
          />
        </div>
      </div>

      {/* Connection warning banner */}
      {(connStatus === 'reconnecting' || connStatus === 'disconnected') && (
        <div
          className="mm-conn-banner"
          style={{
            borderColor: connStatus === 'disconnected' ? 'rgba(239,68,68,0.45)' : 'rgba(245,158,11,0.4)',
            color: connStatus === 'disconnected' ? '#fca5a5' : '#fcd34d',
          }}
        >
          <Icon.WifiOff />
          <span>
            {connStatus === 'disconnected'
              ? 'Server unreachable — check VITE_SERVER_URL'
              : 'Reconnecting to server…'}
          </span>
        </div>
      )}

      {/* Placement hint */}
      {placingRoom && (
        <div className="mm-placement-hint">
          <Icon.MapPin /> Tap or click the map to place your room (Esc or Cancel to stop)
        </div>
      )}

      {showChat && (
        <ChatPanel
          messages={chatFilteredMessages}
          myId={myId}
          activeRoom={activeRoom}
          canDeleteRoom={Boolean(activeRoom && myOwnerId && activeRoom.creatorId === myOwnerId)}
          isSelectedRoom={Boolean(selectedRoom)}
          inRoomRange={inActiveRoomRange}
          roomRadiusM={ROOM_RADIUS_M}
          chatError={chatError}
          onSend={handleSendChat}
          onDeleteRoom={handleDeleteRoom}
          onClearRoom={() => setSelectedRoomId(null)}
          onClose={() => setShowChat(false)}
        />
      )}
      {pendingRoomPos && (
        <CreateRoomModal onConfirm={handleCreateRoom} onCancel={() => setPendingRoomPos(null)} />
      )}

      {/* Hidden container for remote WebRTC audio streams */}
      <div ref={audioContainerRef} style={{ display: 'none' }} aria-hidden="true" />

      {/* ── D-Pad + Live Voice ── */}
      <DPad
        getCtrlHandlers={getCtrlHandlers}
        voiceJoined={voiceJoined}
        voiceMuted={voiceMuted}
        onJoinVoice={joinVoice}
        onToggleMute={toggleVoiceMute}
        onLeaveVoice={leaveVoice}
      />

      {/* Global socket error toast */}
      <ErrorToast message={toastError} onDismiss={dismissToastError} />

      {/* Status bar */}
      <div className="mm-status-bar">
        <div style={{ width: 6, height: 6, borderRadius: '50%', background: connDotColor, flexShrink: 0 }} title={connLabel} />
        <span>{onlineCount} online</span>
        <span style={{ color: '#1e293b' }}>·</span>
        <span>{roomCount} room{roomCount !== 1 ? 's' : ''}</span>
        {voiceJoined && (
          <>
            <span style={{ color: '#1e293b' }}>·</span>
            <span style={{ color: voiceMuted ? '#fbbf24' : '#4ade80', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Icon.Mic /> {voiceMuted ? 'Muted' : `Live (${voicePeerCount})`}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
