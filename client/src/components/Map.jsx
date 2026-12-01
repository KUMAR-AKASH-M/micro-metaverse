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

const socket = io(import.meta.env.VITE_SERVER_URL);
const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN;

const MOVE_STEP   = 0.00001;
const MOVEMENT_KEYS = new Set(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright']);
const CHAT_RADIUS_M = 100;
const ROOM_JOIN_M   = 60;

import {
  Camera, Map, Plus, MessageSquare, MapPin, Users, X, Send,
  Globe, House, ArrowUp, ArrowDown, ArrowLeft, ArrowRight,
  Mic, MicOff,
} from 'lucide-react';

// Thin size-normalised wrappers so call-sites don't need to repeat size
const Icon = {
  Camera:        (p) => <Camera        size={14} {...p} />,
  Map:           (p) => <Map           size={14} {...p} />,
  Plus:          (p) => <Plus          size={14} {...p} />,
  MessageSquare: (p) => <MessageSquare size={14} {...p} />,
  MapPin:        (p) => <MapPin        size={14} {...p} />,
  Users:         (p) => <Users         size={12} {...p} />,
  X:             (p) => <X             size={14} {...p} />,
  Send:          (p) => <Send          size={14} {...p} />,
  Globe:         (p) => <Globe         size={15} {...p} />,
  Home:          (p) => <House         size={16} {...p} />,
  ArrowUp:       (p) => <ArrowUp       size={16} strokeWidth={2.5} {...p} />,
  ArrowDown:     (p) => <ArrowDown     size={16} strokeWidth={2.5} {...p} />,
  ArrowLeft:     (p) => <ArrowLeft     size={16} strokeWidth={2.5} {...p} />,
  ArrowRight:    (p) => <ArrowRight    size={16} strokeWidth={2.5} {...p} />,
  Mic:           (p) => <Mic           size={16} {...p} />,
  MicOff:        (p) => <MicOff        size={16} {...p} />,
};

// ── Toolbar Button ──────────────────────────────────────────────
function ToolbarBtn({ icon, label, onClick, active, accentColor, badge }) {
  const [hover, setHover] = useState(false);
  const ac = accentColor || '#4f8ef7';
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      title={label}
      style={{
        display: 'flex', alignItems: 'center', gap: 7,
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
function RoomMarker({ room, isNearby, onClick }) {
  return (
    <Marker latitude={room.lat} longitude={room.lng} anchor="bottom">
      <div onClick={() => onClick && onClick(room)} title={room.name}
        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', cursor: 'pointer', userSelect: 'none' }}>
        <div style={{ position: 'relative', width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{
            position: 'absolute', inset: -4, borderRadius: '50%',
            border: `2px solid ${isNearby ? 'rgba(34,197,94,0.5)' : 'rgba(139,92,246,0.4)'}`,
            animation: 'pulse-ring 2.5s ease-out infinite',
          }} />
          <div style={{
            width: 40, height: 40, borderRadius: '50%',
            background: isNearby ? 'rgba(34,197,94,0.15)' : 'rgba(139,92,246,0.15)',
            border: `1.5px solid ${isNearby ? 'rgba(34,197,94,0.7)' : 'rgba(139,92,246,0.7)'}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: isNearby ? '#22c55e' : '#a78bfa',
            boxShadow: isNearby ? '0 0 12px rgba(34,197,94,0.3)' : '0 0 12px rgba(139,92,246,0.25)',
          }}>
            <Icon.Home />
          </div>
        </div>
        <div style={{
          marginTop: 5, background: 'rgba(10,14,26,0.93)',
          border: `1px solid ${isNearby ? 'rgba(34,197,94,0.4)' : 'rgba(139,92,246,0.35)'}`,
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
function PlayerNameMarker({ pos, name, isMe }) {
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
        }}>
          {isMe ? `${name} · you` : name}
        </div>
      </div>
    </Marker>
  );
}

// ── Chat Panel ──────────────────────────────────────────────────
function ChatPanel({ messages, myId, activeRoom, onSend, onClose }) {
  const [text, setText] = useState('');
  const bottomRef = useRef(null);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);
  const send = () => { const t = text.trim(); if (!t) return; onSend(t); setText(''); };

  return (
    <div style={{
      position: 'absolute', bottom: 88, right: 14, width: 308,
      display: 'flex', flexDirection: 'column',
      background: 'rgba(10,14,26,0.95)', backdropFilter: 'blur(20px)',
      border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14,
      boxShadow: '0 8px 32px rgba(0,0,0,0.5)', zIndex: 30,
      animation: 'slide-up 0.25s ease', overflow: 'hidden',
      fontFamily: "'Inter', sans-serif",
    }}>
      <div style={{ padding: '11px 14px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <div style={{ color: '#64748b' }}><Icon.MessageSquare /></div>
          <span style={{ fontSize: 12, fontWeight: 600, color: '#94a3b8' }}>{activeRoom ? activeRoom.name : 'Nearby'}</span>
          <div style={{ width: 5, height: 5, borderRadius: '50%', background: '#22c55e', marginLeft: 2 }} />
        </div>
        <button onClick={onClose} style={{ background: 'none', border: 'none', color: '#475569', cursor: 'pointer', display: 'flex', padding: 2, borderRadius: 4 }}
          onMouseEnter={e => e.currentTarget.style.color = '#94a3b8'}
          onMouseLeave={e => e.currentTarget.style.color = '#475569'}>
          <Icon.X />
        </button>
      </div>
      <div style={{ overflowY: 'auto', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 5, minHeight: 120, maxHeight: 240 }}>
        {messages.length === 0 && (
          <p style={{ color: '#334155', fontSize: 12, textAlign: 'center', marginTop: 28, lineHeight: 1.6 }}>
            {activeRoom ? 'Start the conversation.' : 'Get close to someone to chat.'}
          </p>
        )}
        {messages.map((m, i) => {
          const isOwn = m.senderId === myId;
          return (
            <div key={i} style={{ alignSelf: isOwn ? 'flex-end' : 'flex-start', maxWidth: '85%' }}>
              {!isOwn && <div style={{ fontSize: 10, fontWeight: 600, color: '#64748b', marginBottom: 2, paddingLeft: 2 }}>{m.senderName}</div>}
              <div style={{
                padding: '6px 10px',
                borderRadius: isOwn ? '10px 10px 2px 10px' : '10px 10px 10px 2px',
                fontSize: 12.5, lineHeight: 1.5,
                background: isOwn ? 'rgba(79,142,247,0.18)' : 'rgba(255,255,255,0.05)',
                border: `1px solid ${isOwn ? 'rgba(79,142,247,0.25)' : 'rgba(255,255,255,0.07)'}`,
                color: '#cbd5e1', wordBreak: 'break-word',
              }}>{m.text}</div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>
      <div style={{ display: 'flex', gap: 6, padding: '9px 12px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
        <input value={text} onChange={e => setText(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), send())}
          placeholder="Message…"
          style={{
            flex: 1, background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.08)', borderRadius: 7,
            color: '#e2e8f0', fontFamily: "'Inter', sans-serif",
            fontSize: 12.5, padding: '7px 11px', outline: 'none',
          }}
          onFocus={e => e.target.style.borderColor = 'rgba(79,142,247,0.5)'}
          onBlur={e => e.target.style.borderColor = 'rgba(255,255,255,0.08)'}
        />
        <button onClick={send} style={{ background: '#4f8ef7', border: 'none', borderRadius: 7, color: '#fff', padding: '7px 11px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          onMouseEnter={e => e.currentTarget.style.background = '#3b7ae3'}
          onMouseLeave={e => e.currentTarget.style.background = '#4f8ef7'}>
          <Icon.Send />
        </button>
      </div>
    </div>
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
          onKeyDown={e => e.key === 'Enter' && name.trim() && onConfirm(name.trim())}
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

// ── D-Pad Button ────────────────────────────────────────────────
function DPadBtn({ icon, label, handlers }) {
  const [pressed, setPressed] = useState(false);
  return (
    <button
      aria-label={label}
      onPointerDown={e => { setPressed(true); handlers.onPointerDown(e); }}
      onPointerUp={() => { setPressed(false); handlers.onPointerUp(); }}
      onPointerLeave={() => { setPressed(false); handlers.onPointerLeave(); }}
      onPointerCancel={() => { setPressed(false); handlers.onPointerCancel(); }}
      style={{
        width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: pressed ? 'rgba(79,142,247,0.2)' : 'rgba(10,14,26,0.8)',
        backdropFilter: 'blur(10px)',
        border: `1px solid ${pressed ? 'rgba(79,142,247,0.5)' : 'rgba(255,255,255,0.1)'}`,
        borderRadius: 10, color: pressed ? '#93c5fd' : '#94a3b8',
        cursor: 'pointer', transition: 'all 0.1s ease',
        transform: pressed ? 'scale(0.93)' : 'scale(1)',
        boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
      }}
    >{icon}</button>
  );
}

// ── Voice mic push-to-talk button ───────────────────────────────
function MicButton({ onStart, onStop, talking, permitted }) {
  return (
    <button
      onPointerDown={e => { e.preventDefault(); onStart(); }}
      onPointerUp={onStop}
      onPointerLeave={onStop}
      onPointerCancel={onStop}
      title={permitted ? 'Hold to talk' : 'Voice chat (hold to talk)'}
      style={{
        width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: talking
          ? 'rgba(239,68,68,0.25)'
          : 'rgba(10,14,26,0.85)',
        backdropFilter: 'blur(10px)',
        border: `1px solid ${talking ? 'rgba(239,68,68,0.7)' : 'rgba(255,255,255,0.12)'}`,
        borderRadius: 10,
        color: talking ? '#fca5a5' : '#94a3b8',
        cursor: 'pointer', transition: 'all 0.12s ease',
        boxShadow: talking ? '0 0 14px rgba(239,68,68,0.35)' : '0 2px 8px rgba(0,0,0,0.35)',
        animation: talking ? 'pulse-ring 1.5s ease-out infinite' : 'none',
        position: 'relative',
      }}
    >
      {talking ? <Icon.Mic /> : <Icon.MicOff />}
      {talking && (
        <span style={{
          position: 'absolute', inset: -4, borderRadius: 14,
          border: '2px solid rgba(239,68,68,0.4)',
          animation: 'pulse-ring 1.2s ease-out infinite',
        }} />
      )}
    </button>
  );
}

// ── Main Map Component ──────────────────────────────────────────
export default function MetaverseMap({ username = 'Anonymous', avatarEmoji = '🧑‍💻' }) {
  const [players, setPlayers]             = useState({});
  // Current place — from the share link (?lat=&lng=&name=), the last
  // saved spot, or the LPU default. The map, bounds and avatar all
  // follow this one value.
  const [location, setLocation]           = useState(() => initialLocation(window.location.search, window.localStorage));
  const [recents, setRecents]             = useState(() => loadRecents(window.localStorage));
  const [copied, setCopied]               = useState(false);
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
  const [activeRoom, setActiveRoom]       = useState(null);

  // ── Chat ──────────────────────────────────────────────────────
  const [chatMessages, setChatMessages]   = useState([]);
  const [showChat, setShowChat]           = useState(false);
  const [hasNearby, setHasNearby]         = useState(false);

  // ── Voice ─────────────────────────────────────────────────────
  const [voiceTalking, setVoiceTalking]   = useState(false);
  const [voicePermit, setVoicePermit]     = useState(false);
  const mediaRecRef                       = useRef(null);
  const voiceChunks                       = useRef([]);

  const pressedKeysRef = useRef(new Set());
  const myPosRef       = useRef({ lat: location.lat, lng: location.lng });
  const isMovingRef    = useRef(false);
  const viewModeRef    = useRef('map');
  const bearingRef     = useRef(0);
  const mapRef         = useRef(null);

  useEffect(() => { myPosRef.current = myPos; }, [myPos]);
  useEffect(() => { viewModeRef.current = viewMode; }, [viewMode]);

  // ── Camera mode switch ────────────────────────────────────────
  useEffect(() => {
    if (!mapRef.current) return;
    const map = mapRef.current.getMap();
    if (viewMode === 'character') {
      map.flyTo({
        center: [myPosRef.current.lng, myPosRef.current.lat],
        zoom: 20, pitch: 80, bearing: -15, duration: 900,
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

  // ── Socket ───────────────────────────────────────────────────
  useEffect(() => {
    socket.emit('join', { lat: location.lat, lng: location.lng, name: username });
    socket.on('stateUpdate', setPlayers);
    socket.on('roomsUpdate', setRooms);
    socket.on('chatMessage', (msg) => {
      setChatMessages(prev => [...prev.slice(-99), msg]);
      setShowChat(true);
    });
    // Voice: receive and auto-play
    socket.on('voiceMessage', ({ audioData }) => {
      try {
        const audio = new Audio(audioData);
        audio.play().catch(() => {});
      } catch (_) {}
    });
    return () => {
      socket.off('stateUpdate', setPlayers);
      socket.off('roomsUpdate', setRooms);
      socket.off('chatMessage');
      socket.off('voiceMessage');
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Proximity check ───────────────────────────────────────────
  useEffect(() => {
    const pos = myPosRef.current;
    const near = Object.entries(players).some(([id, p]) => {
      if (id === socket.id) return false;
      return haversine(pos.lat, pos.lng, p.lat, p.lng) <= CHAT_RADIUS_M;
    });
    setHasNearby(near);
    const inRoom = Object.values(rooms).find(r =>
      haversine(pos.lat, pos.lng, r.lat, r.lng) <= ROOM_JOIN_M
    );
    if (inRoom && (!activeRoom || activeRoom.id !== inRoom.id)) {
      setActiveRoom(inRoom); setShowChat(true);
    } else if (!inRoom && activeRoom) {
      setActiveRoom(null);
    }
  }, [myPos, players, rooms]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Movement loop ─────────────────────────────────────────────
  const moveTo = useCallback((nextPos) => {
    myPosRef.current = nextPos;
    setMyPos(nextPos);
    socket.emit('move', nextPos);
  }, []);

  const moveBy = useCallback((dLat, dLng) => {
    const cur = myPosRef.current;
    const next = clampToArea(cur.lat + dLat, cur.lng + dLng, bounds);
    if (next.lat !== cur.lat || next.lng !== cur.lng) moveTo(next);
  }, [moveTo, bounds]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      const key = e.key.toLowerCase();
      if (!MOVEMENT_KEYS.has(key)) return;
      e.preventDefault();
      pressedKeysRef.current.add(key);
    };
    const handleKeyUp = (e) => { pressedKeysRef.current.delete(e.key.toLowerCase()); };

    let rafId = 0;
    const tick = () => {
      const keys = pressedKeysRef.current;
      if (viewModeRef.current === 'map') {
        let dLat = 0, dLng = 0;
        if (keys.has('w') || keys.has('arrowup'))    dLat += MOVE_STEP;
        if (keys.has('s') || keys.has('arrowdown'))  dLat -= MOVE_STEP;
        if (keys.has('a') || keys.has('arrowleft'))  dLng -= MOVE_STEP;
        if (keys.has('d') || keys.has('arrowright')) dLng += MOVE_STEP;
        const moving = dLat !== 0 || dLng !== 0;
        if (moving !== isMovingRef.current) { isMovingRef.current = moving; setIsMoving(moving); }
        if (moving) {
          const tb = Math.atan2(dLng, dLat) * (180 / Math.PI);
          if (tb !== bearingRef.current) { bearingRef.current = tb; setAvatarBearing(tb); }
          moveBy(dLat, dLng);
        }
      } else {
        // Tank controls
        let rot = 0;
        if (keys.has('a') || keys.has('arrowleft'))  rot -= 1;
        if (keys.has('d') || keys.has('arrowright')) rot += 1;
        if (rot !== 0) {
          let nb = bearingRef.current + rot * 2;
          while (nb < -180) nb += 360;
          while (nb >  180) nb -= 360;
          bearingRef.current = nb; setAvatarBearing(nb);
        }
        let fwd = 0;
        if (keys.has('w') || keys.has('arrowup'))   fwd += 1;
        if (keys.has('s') || keys.has('arrowdown')) fwd -= 1;
        const moving = fwd !== 0;
        if (moving !== isMovingRef.current) { isMovingRef.current = moving; setIsMoving(moving); }
        if (moving) {
          const rad = bearingRef.current * (Math.PI / 180);
          moveBy(Math.cos(rad) * fwd * MOVE_STEP, Math.sin(rad) * fwd * MOVE_STEP);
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
            bearing: cb + diff * 0.12,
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
      pressedKeysRef.current.clear();
      isMovingRef.current = false; setIsMoving(false);
    };
  }, [moveBy]);

  // ── Voice chat ────────────────────────────────────────────────
  const startVoice = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      setVoicePermit(true);
      // Use available mimeType
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const mr = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      voiceChunks.current = [];
      mr.addEventListener('dataavailable', e => {
        if (e.data && e.data.size > 0) voiceChunks.current.push(e.data);
      });
      mr.addEventListener('stop', () => {
        const blob = new Blob(voiceChunks.current, { type: mimeType || 'audio/webm' });
        voiceChunks.current = [];
        stream.getTracks().forEach(t => t.stop());
        const reader = new FileReader();
        reader.onloadend = () => socket.emit('voiceMessage', { audioData: reader.result });
        reader.readAsDataURL(blob);
      });
      mr.start();
      mediaRecRef.current = mr;
      setVoiceTalking(true);
    } catch (err) {
      console.warn('Mic access denied:', err);
    }
  }, []);

  const stopVoice = useCallback(() => {
    if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
      mediaRecRef.current.stop();
      mediaRecRef.current = null;
    }
    setVoiceTalking(false);
  }, []);

  // ── Remote players (own player rendered separately) ───────────
  const remotePlayers = useMemo(() => {
    return Object.entries(players).filter(([id]) => id !== socket.id);
  }, [players]);

  // Rooms only near the current place — LPU rooms stay in LPU.
  const visibleRooms = useMemo(() => nearbyRooms(rooms, location), [rooms, location]);

  const handleMapClick = useCallback((e) => {
    if (!placingRoom) return;
    setPendingRoomPos({ lat: e.lngLat.lat, lng: e.lngLat.lng });
    setPlacingRoom(false);
  }, [placingRoom]);

  const handleCreateRoom = (name) => {
    socket.emit('createRoom', { name, lat: pendingRoomPos.lat, lng: pendingRoomPos.lng });
    setPendingRoomPos(null);
  };

  const handleSendChat = (text) => {
    socket.emit('chatMessage', { text, roomId: activeRoom?.id || null });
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
    socket.emit('move', centre);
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
        zoom: character ? 20 : 17,
        pitch: character ? 80 : 45,
        bearing: -15, duration: 1200,
      });
    }
  }, []);

  const copyPlaceLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable — nothing to show.
    }
  }, []);

  const getCtrlHandlers = useCallback((key) => ({
    onPointerDown: (e) => { e.preventDefault(); pressedKeysRef.current.add(key); },
    onPointerUp:   () => pressedKeysRef.current.delete(key),
    onPointerLeave: () => pressedKeysRef.current.delete(key),
    onPointerCancel: () => pressedKeysRef.current.delete(key),
  }), []);

  const chatFilteredMessages = useMemo(() => {
    if (activeRoom) return chatMessages.filter(m => m.roomId === activeRoom.id || !m.roomId);
    return chatMessages.filter(m => !m.roomId);
  }, [chatMessages, activeRoom]);

  const onlineCount = Object.keys(players).length + 1;
  const roomCount   = visibleRooms.length;

  return (
    <div style={{ position: 'absolute', inset: 0, width: '100vw', height: '100vh', overflow: 'hidden' }}>
      <MapboxGL
        ref={mapRef}
        mapboxAccessToken={MAPBOX_TOKEN}
        initialViewState={{
          latitude: location.lat, longitude: location.lng,
          zoom: 20, pitch: 80, bearing: -15,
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
          <Avatar isMe={true} isMoving={isMoving} bearing={avatarBearing} name={username} />
        </Canvas>

        {/* ── REMOTE PLAYERS ── */}
        {remotePlayers.map(([id, p]) => (
          <Canvas key={id} latitude={p.lat} longitude={p.lng}>
            <ambientLight intensity={0.9} />
            <directionalLight position={[5, 12, 5]} intensity={1.0} />
            <Avatar isMe={false} isMoving={false} bearing={0} name={p.name || ''} />
          </Canvas>
        ))}

        {/* Name tags (HTML Markers) */}
        <PlayerNameMarker pos={myPos} name={username} isMe={true} />
        {remotePlayers.map(([id, p]) =>
          p.name ? <PlayerNameMarker key={`nt-${id}`} pos={p} name={p.name} isMe={false} /> : null
        )}

        {/* Room markers — only rooms near the current place */}
        {visibleRooms.map(room => (
          <RoomMarker key={room.id} room={room}
            isNearby={haversine(myPos.lat, myPos.lng, room.lat, room.lng) <= ROOM_JOIN_M}
            onClick={() => { setActiveRoom(room); setShowChat(true); }}
          />
        ))}

        {/* Pending room pin */}
        {pendingRoomPos && (
          <Marker latitude={pendingRoomPos.lat} longitude={pendingRoomPos.lng} anchor="bottom">
            <div style={{ width: 20, height: 20, borderRadius: '50% 50% 50% 0', transform: 'rotate(-45deg)', background: '#7c3aed', border: '2px solid #fff', boxShadow: '0 2px 8px rgba(0,0,0,0.4)' }} />
          </Marker>
        )}
      </MapboxGL>

      {/* ── Place search: top-centre ── */}
      <div style={{ position: 'absolute', top: 14, left: '50%', transform: 'translateX(-50%)', zIndex: 25 }}>
        <LocationSearch token={MAPBOX_TOKEN} onSelect={handleLocationChange} recents={recents} currentName={location.name} />
      </div>

      {/* ── HUD: Top-Left ── */}
      <div style={{
        position: 'absolute', top: 14, left: 14,
        background: 'rgba(10,14,26,0.9)', backdropFilter: 'blur(14px)',
        border: '1px solid rgba(255,255,255,0.08)',
        borderRadius: 12, padding: '12px 16px',
        boxShadow: '0 4px 20px rgba(0,0,0,0.4)',
        pointerEvents: 'none', zIndex: 20,
        fontFamily: "'Inter', sans-serif", minWidth: 190,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 8 }}>
          <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(79,142,247,0.15)', border: '1px solid rgba(79,142,247,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#4f8ef7', flexShrink: 0 }}>
            <Icon.Globe />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, lineHeight: 1.3 }}>
            <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 14, fontWeight: 700, color: '#f1f5f9', letterSpacing: '-0.01em', whiteSpace: 'nowrap' }}>Micro Metaverse</span>
            <span style={{ fontSize: 11, fontWeight: 500, color: '#60a5fa', display: 'flex', alignItems: 'center', gap: 3, maxWidth: 170, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <Icon.MapPin size={11} />{location.shortName}
            </span>
          </div>
          <button
            onClick={copyPlaceLink}
            title="Copy a link to this place"
            style={{
              marginLeft: 'auto', pointerEvents: 'auto', flexShrink: 0,
              background: 'rgba(79,142,247,0.12)', border: '1px solid rgba(79,142,247,0.3)',
              borderRadius: 7, color: '#93c5fd', fontFamily: "'Inter', sans-serif",
              fontSize: 10.5, fontWeight: 600, padding: '4px 8px', cursor: 'pointer',
            }}
          >
            {copied ? 'Copied!' : 'Copy link'}
          </button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingTop: 8, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#22c55e', flexShrink: 0 }} />
          <span style={{ fontSize: 11.5, fontWeight: 500, color: '#94a3b8' }}>{username}</span>
        </div>
        {hasNearby && (
          <div style={{ marginTop: 6, fontSize: 10.5, color: '#22c55e', display: 'flex', alignItems: 'center', gap: 5 }}>
            <Icon.Users />Players nearby
          </div>
        )}
        {activeRoom && (
          <div style={{ marginTop: 5, fontSize: 10.5, color: '#a78bfa', display: 'flex', alignItems: 'center', gap: 5 }}>
            <Icon.Home />{activeRoom.name}
          </div>
        )}
        {voiceTalking && (
          <div style={{ marginTop: 6, fontSize: 10.5, color: '#f87171', display: 'flex', alignItems: 'center', gap: 5 }}>
            <Icon.Mic />Transmitting voice…
          </div>
        )}
        <div style={{ marginTop: 8, fontSize: 10, color: '#334155' }}>WASD · Arrow Keys · {viewMode === 'character' ? 'A/D to rotate' : ''}</div>
      </div>

      {/* ── Toolbar: Top-Right ── */}
      <div style={{ position: 'absolute', top: 14, right: 56, display: 'flex', flexDirection: 'column', gap: 6, zIndex: 20 }}>
        <ToolbarBtn
          icon={viewMode === 'map' ? <Icon.Camera /> : <Icon.Map />}
          label={viewMode === 'map' ? 'Character View' : 'Map View'}
          onClick={() => setViewMode(m => m === 'map' ? 'character' : 'map')}
          active={viewMode === 'character'} accentColor="#4f8ef7"
        />
        <ToolbarBtn
          icon={placingRoom ? <Icon.MapPin /> : <Icon.Plus />}
          label={placingRoom ? 'Click to place…' : 'Create Room'}
          onClick={() => setPlacingRoom(true)}
          active={placingRoom} accentColor="#7c3aed"
        />
        <ToolbarBtn
          icon={<Icon.MessageSquare />} label="Chat"
          onClick={() => setShowChat(c => !c)}
          active={showChat} accentColor="#4f8ef7"
        />
      </div>

      {/* Placement hint */}
      {placingRoom && (
        <div style={{
          position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
          background: 'rgba(10,14,26,0.95)', backdropFilter: 'blur(16px)',
          border: '1px solid rgba(139,92,246,0.35)', borderRadius: 10, padding: '12px 22px',
          color: '#a78bfa', fontSize: 13, fontWeight: 500,
          fontFamily: "'Inter', sans-serif", boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
          pointerEvents: 'none', zIndex: 30, animation: 'fadeIn 0.2s ease',
          display: 'flex', alignItems: 'center', gap: 8,
        }}>
          <Icon.MapPin /> Click anywhere on the map to place your room
        </div>
      )}

      {showChat && (
        <ChatPanel messages={chatFilteredMessages} myId={socket.id} activeRoom={activeRoom}
          onSend={handleSendChat} onClose={() => setShowChat(false)} />
      )}
      {pendingRoomPos && (
        <CreateRoomModal onConfirm={handleCreateRoom} onCancel={() => setPendingRoomPos(null)} />
      )}

      {/* ── D-Pad + Voice ── */}
      <div style={{ position: 'absolute', bottom: 18, left: 14, zIndex: 20, userSelect: 'none' }}>
        {/* D-pad grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 44px)', gridTemplateRows: 'repeat(2, 44px)', gap: 5, marginBottom: 8 }}>
          <div />
          <DPadBtn icon={<Icon.ArrowUp />} label="Forward" handlers={getCtrlHandlers('w')} />
          <div />
          <DPadBtn icon={<Icon.ArrowLeft />} label="Left" handlers={getCtrlHandlers('a')} />
          <DPadBtn icon={<Icon.ArrowDown />} label="Back" handlers={getCtrlHandlers('s')} />
          <DPadBtn icon={<Icon.ArrowRight />} label="Right" handlers={getCtrlHandlers('d')} />
        </div>
        {/* Voice push-to-talk */}
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <MicButton onStart={startVoice} onStop={stopVoice} talking={voiceTalking} permitted={voicePermit} />
        </div>
      </div>

      {/* Status bar */}
      <div style={{
        position: 'absolute', bottom: 18, left: '50%', transform: 'translateX(-50%)',
        background: 'rgba(10,14,26,0.88)', backdropFilter: 'blur(12px)',
        border: '1px solid rgba(255,255,255,0.07)', borderRadius: 999, padding: '5px 16px',
        fontSize: 11, color: '#475569', fontFamily: "'Inter', sans-serif",
        fontWeight: 500, pointerEvents: 'none', zIndex: 10,
        display: 'flex', alignItems: 'center', gap: 8, letterSpacing: '0.02em',
      }}>
        <div style={{ width: 5, height: 5, borderRadius: '50%', background: '#22c55e' }} />
        <span>{onlineCount} online</span>
        <span style={{ color: '#1e293b' }}>·</span>
        <span>{roomCount} room{roomCount !== 1 ? 's' : ''}</span>
        {voiceTalking && (
          <>
            <span style={{ color: '#1e293b' }}>·</span>
            <span style={{ color: '#f87171', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Icon.Mic /> On Air
            </span>
          </>
        )}
      </div>
    </div>
  );
}