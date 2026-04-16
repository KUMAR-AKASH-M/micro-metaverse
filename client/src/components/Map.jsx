// client/src/components/Map.jsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import MapboxGL, {
  FullscreenControl,
  Layer,
  NavigationControl,
  ScaleControl
} from 'react-map-gl/mapbox';
import 'mapbox-gl/dist/mapbox-gl.css';
import { Canvas } from 'react-three-map';
import Avatar from './Avatar';
import io from 'socket.io-client';

const socket = io(import.meta.env.VITE_SERVER_URL);
const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN;

// LPU Campus Coordinates & Bounds
const LPU_CENTER = { lat: 31.2536, lng: 75.7036 };
const LPU_BOUNDS = [
  [75.6900, 31.2400], // Southwest bounds
  [75.7200, 31.2700]  // Northeast bounds
];
const MOVE_STEP = 0.00006;
const MOVEMENT_KEYS = new Set([
  'w',
  'a',
  's',
  'd',
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright'
]);

// Mapbox 3D Buildings Configuration
// Note: We use the official Mapbox "composite" source
const buildingLayer = {
  id: '3d-buildings',
  source: 'composite',
  'source-layer': 'building',
  filter: ['==', 'extrude', 'true'],
  type: 'fill-extrusion',
  minzoom: 15,
  paint: {
    'fill-extrusion-color': '#1f2937', // Dark theme buildings
    'fill-extrusion-height': ['get', 'height'],
    'fill-extrusion-base': ['get', 'min_height'],
    'fill-extrusion-opacity': 0.8
  }
};

function clampToCampus(lat, lng) {
  const clampedLat = Math.min(LPU_BOUNDS[1][1], Math.max(LPU_BOUNDS[0][1], lat));
  const clampedLng = Math.min(LPU_BOUNDS[1][0], Math.max(LPU_BOUNDS[0][0], lng));
  return { lat: clampedLat, lng: clampedLng };
}

export default function MetaverseMap() {
  const [players, setPlayers] = useState({});
  const [myPos, setMyPos] = useState(LPU_CENTER);
  const [isMoving, setIsMoving] = useState(false);
  const pressedKeysRef = useRef(new Set());
  const myPosRef = useRef(LPU_CENTER);
  const isMovingRef = useRef(false);

  useEffect(() => {
    myPosRef.current = myPos;
  }, [myPos]);

  const moveTo = useCallback((nextPos) => {
    myPosRef.current = nextPos;
    setMyPos(nextPos);
    socket.emit('move', nextPos);
  }, []);

  const moveBy = useCallback((deltaLat, deltaLng) => {
    const current = myPosRef.current;
    const next = clampToCampus(current.lat + deltaLat, current.lng + deltaLng);
    if (next.lat !== current.lat || next.lng !== current.lng) {
      moveTo(next);
    }
  }, [moveTo]);

  useEffect(() => {
    const handleStateUpdate = (nextPlayers) => {
      setPlayers(nextPlayers);
    };

    socket.emit('join', myPosRef.current);
    socket.on('stateUpdate', handleStateUpdate);

    return () => {
      socket.off('stateUpdate', handleStateUpdate);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event) => {
      const key = event.key.toLowerCase();
      if (!MOVEMENT_KEYS.has(key)) return;
      event.preventDefault();
      pressedKeysRef.current.add(key);
    };

    const handleKeyUp = (event) => {
      const key = event.key.toLowerCase();
      if (!MOVEMENT_KEYS.has(key)) return;
      pressedKeysRef.current.delete(key);
    };

    let rafId = 0;
    const tick = () => {
      const keys = pressedKeysRef.current;
      let dLat = 0;
      let dLng = 0;

      if (keys.has('w') || keys.has('arrowup')) dLat += MOVE_STEP;
      if (keys.has('s') || keys.has('arrowdown')) dLat -= MOVE_STEP;
      if (keys.has('a') || keys.has('arrowleft')) dLng -= MOVE_STEP;
      if (keys.has('d') || keys.has('arrowright')) dLng += MOVE_STEP;

      const moving = dLat !== 0 || dLng !== 0;
      if (moving !== isMovingRef.current) {
        isMovingRef.current = moving;
        setIsMoving(moving);
      }

      if (moving) {
        moveBy(dLat, dLng);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.cancelAnimationFrame(rafId);
      pressedKeysRef.current.clear();
      isMovingRef.current = false;
      setIsMoving(false);
    };
  }, [moveBy]);

  const renderedPlayers = useMemo(() => {
    const mergedPlayers = { ...players };
    if (socket.id) {
      mergedPlayers[socket.id] = myPos;
    }
    return mergedPlayers;
  }, [players, myPos]);

  const getControlHandlers = useCallback((key) => ({
    onPointerDown: (event) => {
      event.preventDefault();
      pressedKeysRef.current.add(key);
    },
    onPointerUp: () => {
      pressedKeysRef.current.delete(key);
    },
    onPointerLeave: () => {
      pressedKeysRef.current.delete(key);
    },
    onPointerCancel: () => {
      pressedKeysRef.current.delete(key);
    }
  }), []);

  return (
    // Ensure parent has explicit full-screen dimensions
    <div className="absolute inset-0 w-screen h-screen overflow-hidden">
      <MapboxGL
        mapboxAccessToken={MAPBOX_TOKEN}
        initialViewState={{
          latitude: LPU_CENTER.lat,
          longitude: LPU_CENTER.lng,
          zoom: 16,
          pitch: 60,
          bearing: -20
        }}
        maxBounds={LPU_BOUNDS}
        style={{ width: '100%', height: '100%' }}
        mapStyle="mapbox://styles/mapbox/dark-v11"
        antialias={true}
      >
        <NavigationControl position="top-right" showCompass={true} showZoom={true} />
        <FullscreenControl position="top-right" />
        <ScaleControl position="bottom-right" />

        <Layer {...buildingLayer} />
        
        {/* Render 3D Avatars connected to real-world LPU coordinates */}
        {Object.entries(renderedPlayers).map(([id, pos]) => (
          <Canvas key={id} latitude={pos.lat} longitude={pos.lng}>
            <ambientLight intensity={0.5} />
            <Avatar isMe={id === socket.id} isMoving={id === socket.id ? isMoving : false} />
          </Canvas>
        ))}
        
        {/* Interactive Zone: Uni Mall / Central Library area */}
        <Canvas latitude={31.2550} longitude={75.7045}>
          <ambientLight intensity={1} />
          <mesh onClick={() => alert('Welcome to LPU Central Hub!')}>
            <coneGeometry args={[10, 30, 8]} />
            <meshStandardMaterial color="#10b981" />
          </mesh>
        </Canvas>
      </MapboxGL>
      
      {/* Overlay UI */}
      <div className="absolute top-5 left-5 p-4 bg-orange-600/90 backdrop-blur-md rounded-xl text-white shadow-lg pointer-events-none">
        <h2 className="font-bold text-xl">LPU Metaverse</h2>
        <p className="text-sm">Phagwara Campus</p>
        <p className="text-xs opacity-80 mt-1">Move: WASD / Arrow Keys</p>
      </div>

      {/* Touch + mouse movement controls for mobile and desktop */}
      <div className="absolute bottom-5 left-5 z-20 grid grid-cols-3 gap-2 select-none">
        <div></div>
        <button
          type="button"
          className="w-12 h-12 rounded-lg bg-black/55 border border-white/20 text-white text-xl shadow-md active:scale-95"
          aria-label="Move forward"
          {...getControlHandlers('w')}
        >
          ↑
        </button>
        <div></div>

        <button
          type="button"
          className="w-12 h-12 rounded-lg bg-black/55 border border-white/20 text-white text-xl shadow-md active:scale-95"
          aria-label="Move left"
          {...getControlHandlers('a')}
        >
          ←
        </button>
        <button
          type="button"
          className="w-12 h-12 rounded-lg bg-black/55 border border-white/20 text-white text-xl shadow-md active:scale-95"
          aria-label="Move backward"
          {...getControlHandlers('s')}
        >
          ↓
        </button>
        <button
          type="button"
          className="w-12 h-12 rounded-lg bg-black/55 border border-white/20 text-white text-xl shadow-md active:scale-95"
          aria-label="Move right"
          {...getControlHandlers('d')}
        >
          →
        </button>
      </div>
    </div>
  );
}