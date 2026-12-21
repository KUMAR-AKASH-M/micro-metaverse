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

function isEditableTarget(target) {
  if (!target || typeof target !== 'object') return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  if (typeof target.closest === 'function' && target.closest('[contenteditable="true"]')) return true;
  return false;
}

function pickAudioMimeType() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || '';
}

import {
  Camera, Map, Plus, MessageSquare, MapPin, Users, X, Send,
  Globe, House, ArrowUp, ArrowDown, ArrowLeft, ArrowRight,
  Mic, MicOff, Trash2, ChevronDown, ChevronUp, AlertTriangle, WifiOff,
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
  Trash:         (p) => <Trash2        size={13} {...p} />,
  ChevronDown:   (p) => <ChevronDown   size={14} {...p} />,
  ChevronUp:     (p) => <ChevronUp     size={14} {...p} />,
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
        />
      </Canvas>
      {player.name && (
        <PlayerNameMarker pos={renderPos} name={player.name} emoji={player.emoji || ''} isMe={false} />
      )}
    </>
  );
}

// ── Chat Panel ──────────────────────────────────────────────────
function ChatPanel({
  messages, myId, activeRoom, canDeleteRoom, isSelectedRoom,
  inRoomRange, chatError, onSend, onDeleteRoom, onClearRoom, onClose,
}) {
  const [text, setText] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const bottomRef = useRef(null);
  useEffect(() => {
    if (!collapsed) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, collapsed]);
  const sendDisabled = Boolean(activeRoom && !inRoomRange);
  const send = () => {
    if (sendDisabled) return;
    const t = text.trim();
    if (!t) return;
    onSend(t);
    setText('');
  };

  return (
    <div className="mm-chat-panel">
      <div style={{ padding: '11px 14px', borderBottom: collapsed ? 'none' : '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <button
          type="button"
          onClick={() => setCollapsed(c => !c)}
          style={{
            display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1,
            background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left',
          }}
          title={collapsed ? 'Expand chat' : 'Collapse chat'}
        >
          <div style={{ color: activeRoom ? '#a78bfa' : '#64748b', flexShrink: 0, display: 'flex' }}><Icon.MessageSquare /></div>
          <span style={{ fontSize: 12, fontWeight: 600, color: activeRoom ? '#c4b5fd' : '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {activeRoom ? activeRoom.name : 'Nearby'}
          </span>
          <div style={{ width: 5, height: 5, borderRadius: '50%', background: activeRoom && !inRoomRange ? '#f59e0b' : '#22c55e', marginLeft: 2, flexShrink: 0 }} />
          {collapsed && messages.length > 0 && (
            <span style={{ fontSize: 10, color: '#64748b', marginLeft: 4 }}>({messages.length})</span>
          )}
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
          {isSelectedRoom && (
            <button onClick={onClearRoom} title="Back to nearby chat"
              style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 5, color: '#94a3b8', cursor: 'pointer', fontSize: 10, padding: '2px 6px' }}>
              Nearby
            </button>
          )}
          {canDeleteRoom && (
            <button onClick={() => onDeleteRoom(activeRoom.id)} title="Delete room"
              style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', display: 'flex', padding: 3, borderRadius: 4 }}
              onMouseEnter={e => e.currentTarget.style.background = 'rgba(239,68,68,0.12)'}
              onMouseLeave={e => e.currentTarget.style.background = 'none'}>
              <Icon.Trash />
            </button>
          )}
          <button
            type="button"
            aria-label={collapsed ? 'Expand chat' : 'Collapse chat'}
            onClick={() => setCollapsed(c => !c)}
            style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', display: 'flex', padding: 2, borderRadius: 4 }}
            onMouseEnter={e => e.currentTarget.style.color = '#cbd5e1'}
            onMouseLeave={e => e.currentTarget.style.color = '#64748b'}
          >
            {collapsed ? <Icon.ChevronUp /> : <Icon.ChevronDown />}
          </button>
          <button onClick={onClose} aria-label="Close chat" style={{ background: 'none', border: 'none', color: '#475569', cursor: 'pointer', display: 'flex', padding: 2, borderRadius: 4 }}
            onMouseEnter={e => e.currentTarget.style.color = '#94a3b8'}
            onMouseLeave={e => e.currentTarget.style.color = '#475569'}>
            <Icon.X />
          </button>
        </div>
      </div>
      {!collapsed && (
        <>
          {activeRoom && !inRoomRange && (
            <div style={{ padding: '6px 12px', background: 'rgba(245,158,11,0.1)', borderBottom: '1px solid rgba(245,158,11,0.2)', color: '#fcd34d', fontSize: 11 }}>
              Move within {ROOM_RADIUS_M} m of this room to join and chat.
            </div>
          )}
          {chatError && (
            <div style={{ padding: '6px 12px', background: 'rgba(239,68,68,0.12)', borderBottom: '1px solid rgba(239,68,68,0.25)', color: '#fca5a5', fontSize: 11 }}>
              {chatError}
            </div>
          )}
          <div className="mm-chat-messages">
            {messages.length === 0 && (
              <p style={{ color: '#334155', fontSize: 12, textAlign: 'center', marginTop: 28, lineHeight: 1.6 }}>
                {activeRoom ? 'Start the conversation.' : 'Get close to someone to chat.'}
              </p>
            )}
            {messages.map((m, i) => {
              const isOwn = m.senderId === myId;
              return (
                <div key={i} style={{ alignSelf: isOwn ? 'flex-end' : 'flex-start', maxWidth: '85%' }}>
                  {!isOwn && (
                    <div style={{ fontSize: 10, fontWeight: 600, color: '#64748b', marginBottom: 2, paddingLeft: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
                      {m.senderEmoji && <span>{m.senderEmoji}</span>}
                      <span>{m.senderName}</span>
                    </div>
                  )}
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
              disabled={sendDisabled}
              onKeyDown={e => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), send())}
              placeholder={sendDisabled ? 'Move closer to chat…' : 'Message…'}
              style={{
                flex: 1, minWidth: 0, background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.08)', borderRadius: 7,
                color: '#e2e8f0', fontFamily: "'Inter', sans-serif",
                fontSize: 12.5, padding: '7px 11px', outline: 'none',
                opacity: sendDisabled ? 0.55 : 1,
              }}
              onFocus={e => e.target.style.borderColor = 'rgba(79,142,247,0.5)'}
              onBlur={e => e.target.style.borderColor = 'rgba(255,255,255,0.08)'}
            />
            <button onClick={send} disabled={sendDisabled}
              style={{
                background: '#4f8ef7', border: 'none', borderRadius: 7, color: '#fff',
                padding: '7px 11px', cursor: sendDisabled ? 'not-allowed' : 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                opacity: sendDisabled ? 0.45 : 1,
              }}
              onMouseEnter={e => !sendDisabled && (e.currentTarget.style.background = '#3b7ae3')}
              onMouseLeave={e => !sendDisabled && (e.currentTarget.style.background = '#4f8ef7')}>
              <Icon.Send />
            </button>
          </div>
        </>
      )}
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

// ── D-Pad Button ────────────────────────────────────────────────
function DPadBtn({ icon, label, handlers }) {
  const [pressed, setPressed] = useState(false);
  const release = (e) => {
    setPressed(false);
    if (e?.currentTarget?.hasPointerCapture?.(e.pointerId)) {
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    handlers.onPointerUp();
  };
  return (
    <button
      type="button"
      className="mm-touch-btn mm-dpad-btn"
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
        setPressed(true);
        handlers.onPointerDown(e);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={() => { setPressed(false); handlers.onPointerCancel(); }}
      onContextMenu={(e) => e.preventDefault()}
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
  const stop = (e) => {
    if (e?.currentTarget?.hasPointerCapture?.(e.pointerId)) {
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    onStop();
  };
  return (
    <div style={{ position: 'relative', width: 44, height: 44 }}>
      {talking && (
        <span style={{
          position: 'absolute', inset: -4, borderRadius: 14,
          border: '2px solid rgba(239,68,68,0.5)',
          animation: 'pulse-ring 1.2s ease-out infinite',
          pointerEvents: 'none',
        }} />
      )}
      <button
        type="button"
        className="mm-touch-btn mm-mic-btn"
        aria-label={permitted ? 'Hold to talk' : 'Voice chat (hold to talk)'}
        onPointerDown={(e) => {
          e.preventDefault();
          try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
          onStart();
        }}
        onPointerUp={stop}
        onPointerCancel={stop}
        onLostPointerCapture={() => onStop()}
        onContextMenu={(e) => e.preventDefault()}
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
          position: 'relative',
        }}
      >
        {talking ? <Icon.Mic /> : <Icon.MicOff />}
      </button>
    </div>
  );
}

// ── Main Map Component ──────────────────────────────────────────
export default function MetaverseMap({ username = 'Anonymous', avatarEmoji = '🧑‍💻' }) {
  if (!MAPBOX_TOKEN) {
    return <MissingTokenFallback />;
  }
  return <MetaverseMapInner username={username} avatarEmoji={avatarEmoji} />;
}

function MetaverseMapInner({ username, avatarEmoji }) {
  const [myId, setMyId]                   = useState(() => socket.id || null);
  const [connStatus, setConnStatus]       = useState(() => (socket.connected ? 'connected' : 'connecting'));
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

  // ── Voice ─────────────────────────────────────────────────────
  const [voiceTalking, setVoiceTalking]   = useState(false);
  const [voicePermit, setVoicePermit]     = useState(false);
  const [voiceError, setVoiceError]       = useState('');
  const mediaRecRef                       = useRef(null);
  const voiceChunks                       = useRef([]);
  const voiceActiveRef                    = useRef(false);
  const voiceErrorTimerRef                = useRef(null);
  const chatErrorTimerRef                 = useRef(null);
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

  // ── Socket ───────────────────────────────────────────────────
  useEffect(() => {
    const emitJoin = () => {
      setMyId(socket.id || null);
      setConnStatus('connected');
      socket.emit('join', {
        lat: myPosRef.current.lat,
        lng: myPosRef.current.lng,
        name: username,
        emoji: avatarEmoji,
      });
      // Rejoin the room we were in before reconnect if still tracked.
      if (joinedRoomIdRef.current) {
        socket.emit('joinRoom', { roomId: joinedRoomIdRef.current }, (res) => {
          if (res && !res.ok) joinedRoomIdRef.current = null;
        });
      }
    };

    const onDisconnect = () => {
      setMyId(null);
      setConnStatus('reconnecting');
    };

    const onConnectError = () => {
      setConnStatus('reconnecting');
    };

    const onReconnectAttempt = () => {
      setConnStatus('reconnecting');
    };

    const onReconnectFailed = () => {
      setConnStatus('disconnected');
    };

    const onChatMessage = (msg) => {
      setChatMessages(prev => [...prev.slice(-99), msg]);
      setShowChat(true);
    };

    const onVoiceMessage = ({ audioData }) => {
      try {
        const audio = new Audio(audioData);
        audio.play().catch(() => {});
      } catch {
        // Ignore playback errors (e.g. autoplay policy)
      }
    };

    socket.on('connect', emitJoin);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.io.on('reconnect_attempt', onReconnectAttempt);
    socket.io.on('reconnect_failed', onReconnectFailed);
    socket.on('stateUpdate', setPlayers);
    socket.on('roomsUpdate', setRooms);
    socket.on('chatMessage', onChatMessage);
    socket.on('voiceMessage', onVoiceMessage);

    if (socket.connected) {
      emitJoin();
    } else {
      socket.connect();
    }

    return () => {
      socket.off('connect', emitJoin);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.io.off('reconnect_attempt', onReconnectAttempt);
      socket.io.off('reconnect_failed', onReconnectFailed);
      socket.off('stateUpdate', setPlayers);
      socket.off('roomsUpdate', setRooms);
      socket.off('chatMessage', onChatMessage);
      socket.off('voiceMessage', onVoiceMessage);
    };
  }, [username, avatarEmoji]);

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
          showChatError(res.error || 'Could not join room');
        }
      });
    }
  }, [activeRoom, inActiveRoomRange, myId, showChatError]);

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

  // ── Voice chat (PTT with race-safe cancel & error feedback) ───
  const startVoice = useCallback(async () => {
    if (voiceActiveRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showVoiceError('Voice recording is not supported in this browser.');
      return;
    }
    voiceActiveRef.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      // Released before getUserMedia resolved — clean up immediately.
      if (!voiceActiveRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      setVoicePermit(true);
      const preferredMime = pickAudioMimeType();
      const mr = new MediaRecorder(stream, preferredMime ? { mimeType: preferredMime } : undefined);
      voiceChunks.current = [];
      mr.addEventListener('dataavailable', (e) => {
        if (e.data && e.data.size > 0) voiceChunks.current.push(e.data);
      });
      mr.addEventListener('stop', () => {
        const realMime = mr.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(voiceChunks.current, { type: realMime });
        voiceChunks.current = [];
        stream.getTracks().forEach((t) => t.stop());
        if (blob.size === 0) return;
        const reader = new FileReader();
        reader.onerror = () => showVoiceError('Failed to encode voice clip.');
        reader.onloadend = () => {
          if (typeof reader.result !== 'string') return;
          socket.emit('voiceMessage', { audioData: reader.result }, (res) => {
            if (res && !res.ok) showVoiceError(res.error || 'Voice message failed.');
          });
        };
        reader.readAsDataURL(blob);
      });
      mr.start();
      mediaRecRef.current = mr;
      setVoiceTalking(true);
      setVoiceError('');
    } catch (err) {
      voiceActiveRef.current = false;
      setVoiceTalking(false);
      showVoiceError(err?.name === 'NotAllowedError' ? 'Microphone access denied.' : 'Could not access microphone.');
    }
  }, [showVoiceError]);

  const stopVoice = useCallback(() => {
    voiceActiveRef.current = false;
    if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
      mediaRecRef.current.stop();
      mediaRecRef.current = null;
    }
    setVoiceTalking(false);
  }, []);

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
        showChatError(res.error || 'Could not create room');
        setShowChat(true);
      }
    });
    setPendingRoomPos(null);
  };

  const handleDeleteRoom = (roomId) => {
    socket.emit('deleteRoom', { roomId }, (res) => {
      if (res && !res.ok) {
        showChatError(res.error || 'Could not delete room');
      } else if (selectedRoomId === roomId) {
        setSelectedRoomId(null);
      }
    });
  };

  const handleSendChat = (text) => {
    socket.emit('chatMessage', { text, roomId: activeRoom?.id || null }, (res) => {
      if (res && !res.ok) {
        showChatError(res.error || 'Message failed');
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
        zoom: character ? 20 : 17,
        pitch: character ? 80 : 45,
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
        <div className="mm-hud-wrap">
          <div className="mm-hud">
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 6 }}>
              <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(79,142,247,0.15)', border: '1px solid rgba(79,142,247,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#4f8ef7', flexShrink: 0 }}>
                <Icon.Globe />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, lineHeight: 1.25 }}>
                <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 13.5, fontWeight: 700, color: '#f1f5f9', letterSpacing: '-0.01em', whiteSpace: 'nowrap' }}>Micro Metaverse</span>
                <span style={{ fontSize: 11, fontWeight: 500, color: '#60a5fa', display: 'flex', alignItems: 'center', gap: 3, maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  <Icon.MapPin size={11} />{location.shortName}
                </span>
              </div>
              <button
                onClick={copyPlaceLink}
                title="Copy a link to this place"
                style={{
                  marginLeft: 'auto', flexShrink: 0,
                  background: copyStatus === 'failed' ? 'rgba(239,68,68,0.15)' : 'rgba(79,142,247,0.12)',
                  border: `1px solid ${copyStatus === 'failed' ? 'rgba(239,68,68,0.4)' : 'rgba(79,142,247,0.3)'}`,
                  borderRadius: 7,
                  color: copyStatus === 'failed' ? '#fca5a5' : '#93c5fd',
                  fontFamily: "'Inter', sans-serif",
                  fontSize: 10.5, fontWeight: 600, padding: '4px 8px', cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {copyLabel}
              </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingTop: 6, borderTop: '1px solid rgba(255,255,255,0.06)', flexWrap: 'wrap' }}>
              <div style={{ width: 6, height: 6, borderRadius: '50%', background: connDotColor, flexShrink: 0 }} title={connLabel} />
              <span style={{ fontSize: 12 }}>{avatarEmoji}</span>
              <span style={{ fontSize: 11.5, fontWeight: 500, color: '#94a3b8' }}>{username}</span>
              <span style={{ marginLeft: 'auto', fontSize: 10, color: connDotColor, fontWeight: 500 }}>{connLabel}</span>
            </div>
            <div className="mm-hud-meta">
              {hasNearby && (
                <div style={{ marginTop: 5, fontSize: 10.5, color: '#22c55e', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Icon.Users />Players nearby
                </div>
              )}
              {activeRoom && (
                <div style={{ marginTop: 4, fontSize: 10.5, color: '#a78bfa', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Icon.Home />{activeRoom.name}
                </div>
              )}
              {voiceTalking && (
                <div style={{ marginTop: 4, fontSize: 10.5, color: '#f87171', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Icon.Mic />Transmitting voice…
                </div>
              )}
              {voiceError && (
                <div style={{ marginTop: 4, fontSize: 10.5, color: '#fca5a5' }}>
                  {voiceError}
                </div>
              )}
            </div>
            <div className="mm-hud-hints" style={{ marginTop: 7, fontSize: 10, color: '#334155' }}>
              WASD · Arrow Keys{viewMode === 'character' ? ' · A/D to rotate' : ''}
            </div>
          </div>
        </div>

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
          canDeleteRoom={Boolean(activeRoom && myId && activeRoom.creatorId === myId)}
          isSelectedRoom={Boolean(selectedRoom)}
          inRoomRange={inActiveRoomRange}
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

      {/* ── D-Pad + Voice ── */}
      <div className="mm-controls-cluster">
        {/* D-pad grid */}
        <div className="mm-dpad-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 44px)', gridTemplateRows: 'repeat(2, 44px)', gap: 5, marginBottom: 8 }}>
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
      <div className="mm-status-bar">
        <div style={{ width: 6, height: 6, borderRadius: '50%', background: connDotColor, flexShrink: 0 }} title={connLabel} />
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
