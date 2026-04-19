// client/src/components/Map.jsx
import React, {
  useCallback, useEffect, useMemo, useRef, useState
} from 'react';
import MapboxGL, {
  FullscreenControl,
  Layer,
  Marker,
  NavigationControl,
  Popup,
  ScaleControl,
} from 'react-map-gl/mapbox';
import 'mapbox-gl/dist/mapbox-gl.css';
import { Canvas } from 'react-three-map';
import Avatar from './Avatar';
import io from 'socket.io-client';

const socket = io(import.meta.env.VITE_SERVER_URL);
const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN;

// ── Campus Config ───────────────────────────────────────────────
const LPU_CENTER = { lat: 31.2536, lng: 75.7036 };
const LPU_BOUNDS = [
  [75.6900, 31.2400],
  [75.7200, 31.2700],
];
const MOVE_STEP = 0.00001;
const MOVEMENT_KEYS = new Set(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright']);

// ── Proximity constants ─────────────────────────────────────────
const CHAT_RADIUS_M   = 100;  // metres — chat visible range
const ROOM_JOIN_M     = 60;   // metres — proximity to join room chat

// ── Haversine distance (metres) ─────────────────────────────────
function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(Δφ/2)**2 + Math.cos(φ1)*Math.cos(φ2)*Math.sin(Δλ/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

// ── 3D Buildings Layer ──────────────────────────────────────────
const buildingLayer = {
  id: '3d-buildings',
  source: 'composite',
  'source-layer': 'building',
  filter: ['==', 'extrude', 'true'],
  type: 'fill-extrusion',
  minzoom: 15,
  paint: {
    'fill-extrusion-color': '#0d1526',
    'fill-extrusion-height': ['get', 'height'],
    'fill-extrusion-base': ['get', 'min_height'],
    'fill-extrusion-opacity': 0.85,
  },
};

function clampToCampus(lat, lng) {
  return {
    lat: Math.min(LPU_BOUNDS[1][1], Math.max(LPU_BOUNDS[0][1], lat)),
    lng: Math.min(LPU_BOUNDS[1][0], Math.max(LPU_BOUNDS[0][0], lng)),
  };
}

// ── Room Marker Component ───────────────────────────────────────
function RoomMarker({ room, isNearby, myId, onDelete, onClick }) {
  return (
    <Marker latitude={room.lat} longitude={room.lng} anchor="bottom">
      <div
        onClick={() => onClick && onClick(room)}
        title={room.name}
        style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          cursor: 'pointer', userSelect: 'none',
        }}
      >
        {/* Outer pulse ring */}
        <div style={{
          position: 'relative',
          width: 48, height: 48,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          {/* Animated pulse */}
          <div style={{
            position: 'absolute', inset: 0,
            borderRadius: '50%',
            background: 'rgba(155,109,255,0.25)',
            border: '2px solid rgba(155,109,255,0.8)',
            animation: 'pulse-ring 2s ease-out infinite',
          }} />
          {/* Core icon */}
          <div style={{
            width: 40, height: 40, borderRadius: '50%',
            background: isNearby
              ? 'linear-gradient(135deg, rgba(0,212,170,0.3), rgba(155,109,255,0.3))'
              : 'linear-gradient(135deg, rgba(155,109,255,0.3), rgba(79,142,247,0.2))',
            border: `2px solid ${isNearby ? 'rgba(0,212,170,0.9)' : 'rgba(155,109,255,0.8)'}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 18, boxShadow: isNearby
              ? '0 0 20px rgba(0,212,170,0.5)'
              : '0 0 20px rgba(155,109,255,0.4)',
            zIndex: 1, position: 'relative',
          }}>🏠</div>
        </div>
        {/* Label */}
        <div style={{
          marginTop: 4,
          background: 'rgba(8,11,20,0.92)',
          backdropFilter: 'blur(8px)',
          border: `1px solid ${isNearby ? 'rgba(0,212,170,0.5)' : 'rgba(155,109,255,0.4)'}`,
          color: isNearby ? '#00d4aa' : '#c8a8ff',
          fontSize: 10, fontWeight: 700, padding: '2px 8px',
          borderRadius: 999, whiteSpace: 'nowrap',
          letterSpacing: '0.5px', textTransform: 'uppercase',
          fontFamily: "'Inter', sans-serif",
        }}>
          {room.name.length > 14 ? room.name.slice(0, 14) + '…' : room.name}
          {isNearby && ' ✓'}
        </div>
      </div>
    </Marker>
  );
}

// ── Player Name Marker ─────────────────────────────────────────
function PlayerNameMarker({ pos, name, isMe }) {
  return (
    <Marker latitude={pos.lat} longitude={pos.lng} anchor="bottom">
      <div style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        pointerEvents: 'none',
        transform: 'translateY(-60px)', // lift above the 3D avatar
      }}>
        <div style={{
          background: isMe ? 'rgba(0,212,170,0.12)' : 'rgba(8,11,20,0.88)',
          backdropFilter: 'blur(8px)',
          border: `1px solid ${isMe ? 'rgba(0,212,170,0.6)' : 'rgba(79,142,247,0.45)'}`,
          color: isMe ? '#00d4aa' : '#e2ebff',
          fontFamily: "'Inter', sans-serif",
          fontSize: '11px', fontWeight: 700,
          padding: '3px 10px', borderRadius: '999px',
          whiteSpace: 'nowrap',
          boxShadow: '0 2px 12px rgba(0,0,0,0.5)',
          letterSpacing: '0.3px',
        }}>
          {isMe ? `${name} (you)` : name}
        </div>
      </div>
    </Marker>
  );
}

// ── Chat Panel ──────────────────────────────────────────────────
function ChatPanel({ messages, myId, activeRoom, onSend, onClose }) {
  const [text, setText] = useState('');
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const send = () => {
    const t = text.trim();
    if (!t) return;
    onSend(t);
    setText('');
  };

  return (
    <div style={{
      position: 'absolute', bottom: 90, right: 16,
      width: 320, maxHeight: 400,
      display: 'flex', flexDirection: 'column',
      background: 'rgba(8,11,20,0.92)',
      backdropFilter: 'blur(20px)',
      border: '1px solid rgba(99,179,237,0.15)',
      borderRadius: 20,
      boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
      zIndex: 30,
      animation: 'slide-up 0.3s ease',
      overflow: 'hidden',
      fontFamily: "'Inter', sans-serif",
    }}>
      {/* Header */}
      <div style={{
        padding: '12px 16px',
        borderBottom: '1px solid rgba(99,179,237,0.1)',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <span style={{
          fontSize: 13, fontWeight: 600, color: '#4f8ef7',
          display: 'flex', alignItems: 'center', gap: 6,
        }}>
          {activeRoom ? `🏠 ${activeRoom.name}` : '💬 Nearby Chat'}
          <span style={{
            width: 7, height: 7, borderRadius: '50%',
            background: '#00d4aa', boxShadow: '0 0 6px #00d4aa',
          }} />
        </span>
        <button
          onClick={onClose}
          style={{
            background: 'none', border: 'none', color: '#4a6080',
            cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: '0 4px',
          }}
        >×</button>
      </div>

      {/* Messages */}
      <div style={{
        flex: 1, overflowY: 'auto', padding: '10px 12px',
        display: 'flex', flexDirection: 'column', gap: 6,
        minHeight: 120, maxHeight: 260,
      }}>
        {messages.length === 0 && (
          <p style={{ color: '#4a6080', fontSize: 12, textAlign: 'center', marginTop: 24 }}>
            {activeRoom ? 'Say something in the room!' : 'No messages yet. Move closer to someone!'}
          </p>
        )}
        {messages.map((m, i) => {
          const isOwn = m.senderId === myId;
          return (
            <div key={i} style={{
              alignSelf: isOwn ? 'flex-end' : 'flex-start',
              maxWidth: '88%',
            }}>
              {!isOwn && (
                <div style={{ fontSize: 10, fontWeight: 700, color: '#9b6dff', marginBottom: 2 }}>
                  {m.senderName}
                </div>
              )}
              <div style={{
                padding: '7px 11px', borderRadius: 10, fontSize: 12, lineHeight: 1.5,
                background: isOwn ? 'rgba(79,142,247,0.2)' : 'rgba(155,109,255,0.15)',
                border: `1px solid ${isOwn ? 'rgba(79,142,247,0.3)' : 'rgba(155,109,255,0.25)'}`,
                color: '#c8d8f0', wordBreak: 'break-word',
              }}>
                {m.text}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div style={{
        display: 'flex', gap: 6, padding: '10px 12px',
        borderTop: '1px solid rgba(99,179,237,0.1)',
      }}>
        <input
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), send())}
          placeholder="Type a message…"
          style={{
            flex: 1, background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(99,179,237,0.2)',
            borderRadius: 8, color: '#fff',
            fontFamily: "'Inter', sans-serif", fontSize: 13,
            padding: '8px 12px', outline: 'none',
          }}
          onFocus={e => e.target.style.borderColor = '#4f8ef7'}
          onBlur={e => e.target.style.borderColor = 'rgba(99,179,237,0.2)'}
        />
        <button
          onClick={send}
          style={{
            background: 'linear-gradient(135deg, #4f8ef7, #9b6dff)',
            border: 'none', borderRadius: 8, color: '#fff',
            fontSize: 16, padding: '8px 12px', cursor: 'pointer',
          }}
        >➤</button>
      </div>
    </div>
  );
}

// ── Create Room Modal ───────────────────────────────────────────
function CreateRoomModal({ pendingLng, pendingLat, onConfirm, onCancel }) {
  const [name, setName] = useState('');

  return (
    <div style={{
      position: 'fixed', inset: 0,
      background: 'rgba(0,0,0,0.65)',
      backdropFilter: 'blur(6px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 100, animation: 'fadeIn 0.2s ease',
      fontFamily: "'Inter', sans-serif",
    }}>
      <div style={{
        background: '#0d1526',
        border: '1px solid rgba(99,179,237,0.18)',
        borderRadius: 24, padding: '36px 32px',
        width: 380, maxWidth: '90vw',
        boxShadow: '0 24px 80px rgba(0,0,0,0.7)',
        animation: 'fadeInUp 0.3s ease',
      }}>
        <div style={{
          width: 52, height: 52, borderRadius: 14, margin: '0 auto 20px',
          background: 'rgba(155,109,255,0.15)',
          border: '1px solid rgba(155,109,255,0.4)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 24,
        }}>🏠</div>
        <h2 style={{
          fontFamily: "'Space Grotesk', sans-serif",
          fontSize: 20, fontWeight: 700, color: '#fff',
          textAlign: 'center', marginBottom: 6,
        }}>Create a Room</h2>
        <p style={{
          fontSize: 13, color: '#7a93b8', textAlign: 'center', marginBottom: 24, lineHeight: 1.6,
        }}>
          Name your room. Anyone within range on campus will see it glowing on the map.
        </p>
        <input
          type="text"
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && name.trim() && onConfirm(name.trim())}
          placeholder="e.g. Study Group, Chill Zone…"
          maxLength={30}
          autoFocus
          style={{
            width: '100%', boxSizing: 'border-box',
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(99,179,237,0.2)', borderRadius: 12,
            color: '#fff', fontFamily: "'Inter', sans-serif",
            fontSize: 15, padding: '13px 16px', outline: 'none',
            marginBottom: 16, transition: 'border-color 0.2s',
          }}
          onFocus={e => e.target.style.borderColor = '#9b6dff'}
          onBlur={e => e.target.style.borderColor = 'rgba(99,179,237,0.2)'}
        />
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            onClick={onCancel}
            style={{
              flex: 1, padding: '12px', background: 'transparent',
              border: '1px solid rgba(99,179,237,0.25)', borderRadius: 12,
              color: '#7a93b8', fontFamily: "'Inter', sans-serif",
              fontWeight: 600, cursor: 'pointer', transition: 'all 0.2s',
              fontSize: 14,
            }}
            onMouseEnter={e => e.currentTarget.style.borderColor = '#4f8ef7'}
            onMouseLeave={e => e.currentTarget.style.borderColor = 'rgba(99,179,237,0.25)'}
          >Cancel</button>
          <button
            onClick={() => name.trim() && onConfirm(name.trim())}
            style={{
              flex: 2, padding: '12px',
              background: 'linear-gradient(135deg, #9b6dff, #4f8ef7)',
              border: 'none', borderRadius: 12,
              color: '#fff', fontFamily: "'Inter', sans-serif",
              fontWeight: 700, cursor: 'pointer', fontSize: 14,
              boxShadow: '0 0 20px rgba(155,109,255,0.4)',
            }}
          >🏠 Create Room</button>
        </div>
      </div>
    </div>
  );
}

// ── Main Map Component ──────────────────────────────────────────
export default function MetaverseMap({ username = 'Anonymous', avatarEmoji = '🧑‍💻' }) {
  const [players, setPlayers]         = useState({});
  const [myPos, setMyPos]             = useState(LPU_CENTER);
  const [isMoving, setIsMoving]       = useState(false);
  const [viewMode, setViewMode]       = useState('map');
  const [avatarBearing, setAvatarBearing] = useState(0);

  // Rooms
  const [rooms, setRooms]             = useState({});
  const [placingRoom, setPlacingRoom] = useState(false); // click-to-place mode
  const [pendingRoomPos, setPendingRoomPos] = useState(null); // {lat,lng} from click
  const [activeRoom, setActiveRoom]   = useState(null); // room user joined

  // Chat
  const [chatMessages, setChatMessages] = useState([]);
  const [showChat, setShowChat]         = useState(false);
  const [hasNearby, setHasNearby]       = useState(false);

  const pressedKeysRef = useRef(new Set());
  const myPosRef       = useRef(LPU_CENTER);
  const isMovingRef    = useRef(false);
  const viewModeRef    = useRef('map');
  const bearingRef     = useRef(0);
  const mapRef         = useRef(null);

  // Keep ref in sync
  useEffect(() => { myPosRef.current = myPos; }, [myPos]);
  useEffect(() => { viewModeRef.current = viewMode; }, [viewMode]);

  // ── Camera switch ─────────────────────────────────────────────
  useEffect(() => {
    if (viewMode === 'character' && mapRef.current) {
      mapRef.current.getMap().flyTo({
        center: [myPosRef.current.lng, myPosRef.current.lat],
        zoom: 19.5, pitch: 75, duration: 1000,
      });
    } else if (viewMode === 'map' && mapRef.current) {
      mapRef.current.getMap().flyTo({ zoom: 16, pitch: 60, duration: 1000 });
    }
  }, [viewMode]);

  // ── Socket listeners ──────────────────────────────────────────
  useEffect(() => {
    socket.emit('join', { lat: LPU_CENTER.lat, lng: LPU_CENTER.lng, name: username });

    socket.on('stateUpdate', setPlayers);
    socket.on('roomsUpdate', setRooms);
    socket.on('chatMessage', (msg) => {
      setChatMessages(prev => [...prev.slice(-99), msg]);
      setShowChat(true); // auto-open on new message
    });

    return () => {
      socket.off('stateUpdate', setPlayers);
      socket.off('roomsUpdate', setRooms);
      socket.off('chatMessage');
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Proximity check (run every pos change) ────────────────────
  useEffect(() => {
    const pos = myPosRef.current;
    // Check if any other player is nearby
    const near = Object.entries(players).some(([id, p]) => {
      if (id === socket.id) return false;
      return haversine(pos.lat, pos.lng, p.lat, p.lng) <= CHAT_RADIUS_M;
    });
    setHasNearby(near);

    // Check if inside a room
    const inRoom = Object.values(rooms).find(r =>
      haversine(pos.lat, pos.lng, r.lat, r.lng) <= ROOM_JOIN_M
    );
    if (inRoom && (!activeRoom || activeRoom.id !== inRoom.id)) {
      setActiveRoom(inRoom);
      setShowChat(true);
    } else if (!inRoom && activeRoom) {
      setActiveRoom(null);
    }
  }, [myPos, players, rooms]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Movement ──────────────────────────────────────────────────
  const moveTo = useCallback((nextPos) => {
    myPosRef.current = nextPos;
    setMyPos(nextPos);
    socket.emit('move', nextPos);
  }, []);

  const moveBy = useCallback((dLat, dLng) => {
    const cur = myPosRef.current;
    const next = clampToCampus(cur.lat + dLat, cur.lng + dLng);
    if (next.lat !== cur.lat || next.lng !== cur.lng) moveTo(next);
  }, [moveTo]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      const key = e.key.toLowerCase();
      if (!MOVEMENT_KEYS.has(key)) return;
      e.preventDefault();
      pressedKeysRef.current.add(key);
    };
    const handleKeyUp = (e) => {
      pressedKeysRef.current.delete(e.key.toLowerCase());
    };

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
          let tb = Math.atan2(dLng, dLat) * (180 / Math.PI);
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
        if (mapRef.current) {
          const map = mapRef.current.getMap();
          let cb = map.getBearing();
          let diff = bearingRef.current - cb;
          while (diff < -180) diff += 360;
          while (diff >  180) diff -= 360;
          map.jumpTo({
            center: [myPosRef.current.lng, myPosRef.current.lat],
            bearing: cb + diff * 0.1,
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

  // ── Render players (including self) ──────────────────────────
  const renderedPlayers = useMemo(() => {
    const merged = { ...players };
    if (socket.id) merged[socket.id] = { ...myPos, name: username };
    return merged;
  }, [players, myPos, username]);

  // ── Map click (room placement) ────────────────────────────────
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

  // ── Touch controls ─────────────────────────────────────────────
  const getControlHandlers = useCallback((key) => ({
    onPointerDown: (e) => { e.preventDefault(); pressedKeysRef.current.add(key); },
    onPointerUp:     () => pressedKeysRef.current.delete(key),
    onPointerLeave:  () => pressedKeysRef.current.delete(key),
    onPointerCancel: () => pressedKeysRef.current.delete(key),
  }), []);

  const chatFilteredMessages = useMemo(() => {
    if (activeRoom) {
      return chatMessages.filter(m => m.roomId === activeRoom.id || !m.roomId);
    }
    return chatMessages.filter(m => !m.roomId);
  }, [chatMessages, activeRoom]);

  return (
    <div style={{ position: 'absolute', inset: 0, width: '100vw', height: '100vh', overflow: 'hidden' }}>
      <MapboxGL
        ref={mapRef}
        mapboxAccessToken={MAPBOX_TOKEN}
        initialViewState={{
          latitude:  LPU_CENTER.lat,
          longitude: LPU_CENTER.lng,
          zoom: 19, pitch: 75, bearing: -20,
        }}
        maxBounds={LPU_BOUNDS}
        style={{ width: '100%', height: '100%' }}
        mapStyle="mapbox://styles/mapbox/dark-v11"
        antialias={true}
        cursor={placingRoom ? 'crosshair' : 'default'}
        onClick={handleMapClick}
      >
        <NavigationControl position="top-right" showCompass showZoom />
        <FullscreenControl position="top-right" />
        <ScaleControl position="bottom-right" />

        <Layer {...buildingLayer} />

        {/* ── Player Avatars (Three.js) ── */}
        {Object.entries(renderedPlayers).map(([id, p]) => {
          const isMe = id === socket.id;
          return (
            <Canvas key={id} latitude={p.lat} longitude={p.lng}>
              <ambientLight intensity={0.6} />
              <directionalLight position={[5, 10, 5]} intensity={0.8} />
              <Avatar
                isMe={isMe}
                isMoving={isMe ? isMoving : false}
                bearing={isMe ? avatarBearing : 0}
                name={p.name || ''}
              />
            </Canvas>
          );
        })}

        {/* ── Player Name Tags (HTML Markers, map view) ── */}
        {Object.entries(renderedPlayers).map(([id, p]) => (
          p.name ? (
            <PlayerNameMarker
              key={`name-${id}`}
              pos={p} name={p.name} isMe={id === socket.id}
            />
          ) : null
        ))}

        {/* ── Room Markers ── */}
        {Object.values(rooms).map(room => {
          const dist = haversine(myPos.lat, myPos.lng, room.lat, room.lng);
          const isNearby = dist <= ROOM_JOIN_M;
          return (
            <RoomMarker
              key={room.id}
              room={room}
              isNearby={isNearby}
              myId={socket.id}
              onClick={() => { setActiveRoom(room); setShowChat(true); }}
            />
          );
        })}

        {/* Pending room pin preview */}
        {pendingRoomPos && (
          <Marker latitude={pendingRoomPos.lat} longitude={pendingRoomPos.lng} anchor="bottom">
            <div style={{ fontSize: 28, filter: 'drop-shadow(0 0 8px #9b6dff)' }}>📍</div>
          </Marker>
        )}
      </MapboxGL>

      {/* ── HUD: Logo & controls ── */}
      <div style={{
        position: 'absolute', top: 16, left: 16,
        background: 'rgba(8,11,20,0.88)',
        backdropFilter: 'blur(16px)',
        border: '1px solid rgba(99,179,237,0.15)',
        borderRadius: 18, padding: '14px 18px',
        boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
        pointerEvents: 'none', zIndex: 20,
        fontFamily: "'Inter', sans-serif",
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <div style={{
            width: 28, height: 28, borderRadius: 8,
            background: 'linear-gradient(135deg, #4f8ef7, #9b6dff)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 14,
          }}>🌍</div>
          <span style={{
            fontFamily: "'Space Grotesk', sans-serif",
            fontSize: 15, fontWeight: 700,
            background: 'linear-gradient(90deg, #4f8ef7, #9b6dff)',
            WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
          }}>LPU Metaverse</span>
        </div>
        <div style={{ fontSize: 10, color: '#4a6080', letterSpacing: '0.3px' }}>
          {avatarEmoji} {username} &nbsp;·&nbsp; WASD / Arrow Keys to move
        </div>
        {hasNearby && (
          <div style={{
            marginTop: 6, fontSize: 10, color: '#00d4aa',
            display: 'flex', alignItems: 'center', gap: 4,
          }}>
            <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#00d4aa', boxShadow: '0 0 4px #00d4aa', display: 'inline-block' }} />
            Players nearby — chat available
          </div>
        )}
        {activeRoom && (
          <div style={{
            marginTop: 6, fontSize: 10, color: '#9b6dff',
            display: 'flex', alignItems: 'center', gap: 4,
          }}>
            <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#9b6dff', boxShadow: '0 0 4px #9b6dff', display: 'inline-block' }} />
            In room: {activeRoom.name}
          </div>
        )}
      </div>

      {/* ── Top-Right Toolbar ── */}
      <div style={{
        position: 'absolute', top: 16, right: 16,
        display: 'flex', flexDirection: 'column', gap: 8, zIndex: 20,
        marginRight: 44, // offset for Mapbox controls
      }}>
        {/* View toggle */}
        <button
          onClick={() => setViewMode(m => m === 'map' ? 'character' : 'map')}
          style={{
            padding: '10px 16px',
            background: 'rgba(8,11,20,0.88)',
            backdropFilter: 'blur(16px)',
            border: '1px solid rgba(99,179,237,0.2)',
            borderRadius: 12, color: '#c8d8f0',
            fontFamily: "'Inter', sans-serif",
            fontWeight: 600, fontSize: 12, cursor: 'pointer',
            transition: 'all 0.2s', whiteSpace: 'nowrap',
            boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
          }}
          onMouseEnter={e => e.currentTarget.style.borderColor = '#4f8ef7'}
          onMouseLeave={e => e.currentTarget.style.borderColor = 'rgba(99,179,237,0.2)'}
        >
          {viewMode === 'map' ? '📷 Character View' : '🗺️ Map View'}
        </button>

        {/* Create room */}
        <button
          onClick={() => { setPlacingRoom(true); }}
          style={{
            padding: '10px 16px',
            background: placingRoom ? 'rgba(155,109,255,0.2)' : 'rgba(8,11,20,0.88)',
            backdropFilter: 'blur(16px)',
            border: `1px solid ${placingRoom ? 'rgba(155,109,255,0.7)' : 'rgba(99,179,237,0.2)'}`,
            borderRadius: 12, color: placingRoom ? '#c8a8ff' : '#c8d8f0',
            fontFamily: "'Inter', sans-serif",
            fontWeight: 600, fontSize: 12, cursor: 'pointer',
            transition: 'all 0.2s', whiteSpace: 'nowrap',
            boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
          }}
          onMouseEnter={e => e.currentTarget.style.borderColor = '#9b6dff'}
          onMouseLeave={e => e.currentTarget.style.borderColor = placingRoom ? 'rgba(155,109,255,0.7)' : 'rgba(99,179,237,0.2)'}
        >
          {placingRoom ? '📍 Click Map to Place' : '🏠 Create Room'}
        </button>

        {/* Chat toggle */}
        <button
          onClick={() => setShowChat(c => !c)}
          style={{
            padding: '10px 16px',
            background: showChat ? 'rgba(79,142,247,0.15)' : 'rgba(8,11,20,0.88)',
            backdropFilter: 'blur(16px)',
            border: `1px solid ${showChat ? 'rgba(79,142,247,0.6)' : 'rgba(99,179,237,0.2)'}`,
            borderRadius: 12, color: showChat ? '#7db5ff' : '#c8d8f0',
            fontFamily: "'Inter', sans-serif",
            fontWeight: 600, fontSize: 12, cursor: 'pointer',
            transition: 'all 0.2s', whiteSpace: 'nowrap',
            boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
            position: 'relative',
          }}
        >
          💬 Chat
          {chatFilteredMessages.length > 0 && !showChat && (
            <span style={{
              position: 'absolute', top: -4, right: -4,
              width: 16, height: 16, borderRadius: '50%',
              background: '#4f8ef7', color: '#fff',
              fontSize: 9, fontWeight: 700,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>•</span>
          )}
        </button>
      </div>

      {/* ── Placing room hint ── */}
      {placingRoom && (
        <div style={{
          position: 'absolute', top: '50%', left: '50%',
          transform: 'translate(-50%, -50%)',
          background: 'rgba(8,11,20,0.92)',
          backdropFilter: 'blur(12px)',
          border: '1px solid rgba(155,109,255,0.4)',
          borderRadius: 14, padding: '14px 24px',
          color: '#c8a8ff', fontSize: 14, fontWeight: 600,
          fontFamily: "'Inter', sans-serif",
          boxShadow: '0 8px 32px rgba(0,0,0,0.6)',
          pointerEvents: 'none', zIndex: 30,
          animation: 'fadeIn 0.2s ease',
        }}>
          📍 Click anywhere on the map to place your room
        </div>
      )}

      {/* ── Chat Panel ── */}
      {showChat && (
        <ChatPanel
          messages={chatFilteredMessages}
          myId={socket.id}
          activeRoom={activeRoom}
          onSend={handleSendChat}
          onClose={() => setShowChat(false)}
        />
      )}

      {/* ── Create Room Modal ── */}
      {pendingRoomPos && (
        <CreateRoomModal
          pendingLat={pendingRoomPos.lat}
          pendingLng={pendingRoomPos.lng}
          onConfirm={handleCreateRoom}
          onCancel={() => setPendingRoomPos(null)}
        />
      )}

      {/* ── D-Pad Controls ── */}
      <div style={{
        position: 'absolute', bottom: 20, left: 16, zIndex: 20,
        display: 'grid', gridTemplateColumns: 'repeat(3, 48px)', gap: 6,
        userSelect: 'none',
      }}>
        <div />
        <button className="ctrl-btn" aria-label="Move forward" {...getControlHandlers('w')}>↑</button>
        <div />
        <button className="ctrl-btn" aria-label="Move left" {...getControlHandlers('a')}>←</button>
        <button className="ctrl-btn" aria-label="Move backward" {...getControlHandlers('s')}>↓</button>
        <button className="ctrl-btn" aria-label="Move right" {...getControlHandlers('d')}>→</button>
      </div>

      {/* ── Online count ── */}
      <div style={{
        position: 'absolute', bottom: 20, left: '50%', transform: 'translateX(-50%)',
        background: 'rgba(8,11,20,0.85)',
        backdropFilter: 'blur(12px)',
        border: '1px solid rgba(99,179,237,0.12)',
        borderRadius: 999, padding: '6px 18px',
        fontSize: 11, color: '#7a93b8', fontFamily: "'Inter', sans-serif",
        fontWeight: 500, pointerEvents: 'none', zIndex: 10,
        display: 'flex', alignItems: 'center', gap: 6,
      }}>
        <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#00d4aa', boxShadow: '0 0 5px #00d4aa', display: 'inline-block' }} />
        {Object.keys(players).length + 1} online
        &nbsp;·&nbsp;
        {Object.keys(rooms).length} room{Object.keys(rooms).length !== 1 ? 's' : ''}
      </div>
    </div>
  );
}