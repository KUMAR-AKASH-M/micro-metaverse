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
const MOVE_STEP = 0.00001;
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
  const [viewMode, setViewMode] = useState('map');
  const [avatarBearing, setAvatarBearing] = useState(0);
  const pressedKeysRef = useRef(new Set());
  const myPosRef = useRef(LPU_CENTER);
  const isMovingRef = useRef(false);
  const viewModeRef = useRef('map');
  const bearingRef = useRef(0);
  const mapRef = useRef(null);

  useEffect(() => {
    myPosRef.current = myPos;
  }, [myPos]);

  useEffect(() => {
    viewModeRef.current = viewMode;
    if (viewMode === 'character' && mapRef.current) {
      mapRef.current.getMap().flyTo({
        center: [myPosRef.current.lng, myPosRef.current.lat],
        zoom: 19.5, // Backed away slightly to see the character
        pitch: 75,  // Angled to see the map around the character (TPP)
        duration: 1000
      });
    } else if (viewMode === 'map' && mapRef.current) {
      mapRef.current.getMap().flyTo({
        zoom: 16,
        pitch: 60,
        duration: 1000
      });
    }
  }, [viewMode]);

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
      
      if (viewModeRef.current === 'map') {
        // --- MAP VIEW (Absolute Isometric Controls) ---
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
          let targetBearing = Math.atan2(dLng, dLat) * (180 / Math.PI);
          if (targetBearing !== bearingRef.current) {
            bearingRef.current = targetBearing;
            setAvatarBearing(targetBearing);
          }
          moveBy(dLat, dLng);
        }
      } else {
        // --- CHARACTER VIEW (Tank Controls) ---
        let rotationInput = 0;
        if (keys.has('a') || keys.has('arrowleft')) rotationInput -= 1;
        if (keys.has('d') || keys.has('arrowright')) rotationInput += 1;
        
        if (rotationInput !== 0) {
          let newBearing = bearingRef.current + rotationInput * 2; // Rotate 2 degrees per frame
          while (newBearing < -180) newBearing += 360;
          while (newBearing > 180) newBearing -= 360;
          
          bearingRef.current = newBearing;
          setAvatarBearing(newBearing);
        }

        let forwardInput = 0;
        if (keys.has('w') || keys.has('arrowup')) forwardInput += 1;
        if (keys.has('s') || keys.has('arrowdown')) forwardInput -= 1;

        const moving = forwardInput !== 0; // Character movement only from Up/Down
        if (moving !== isMovingRef.current) {
          isMovingRef.current = moving;
          setIsMoving(moving);
        }

        if (moving) {
          const rad = bearingRef.current * (Math.PI / 180);
          const dLat = Math.cos(rad) * forwardInput * MOVE_STEP;
          const dLng = Math.sin(rad) * forwardInput * MOVE_STEP;
          
          moveBy(dLat, dLng);
        }
        
        // Always follow character & bearing in character view
        if (mapRef.current) {
          const map = mapRef.current.getMap();
          let currentBearing = map.getBearing();
          
          let diff = bearingRef.current - currentBearing;
          while (diff < -180) diff += 360;
          while (diff > 180) diff -= 360;
          
          let nextCameraBearing = currentBearing + diff * 0.1;

          map.jumpTo({
            center: [myPosRef.current.lng, myPosRef.current.lat],
            bearing: nextCameraBearing
          });
        }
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
        ref={mapRef}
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
        {Object.entries(renderedPlayers).map(([id, pos]) => {
          const isMe = id === socket.id;

          return (
            <Canvas key={id} latitude={pos.lat} longitude={pos.lng}>
              <ambientLight intensity={0.5} />
              <Avatar isMe={isMe} isMoving={isMe ? isMoving : false} bearing={isMe ? avatarBearing : 0} />
            </Canvas>
          );
        })}
        
        {/* Interactive Zones Removed */}
      </MapboxGL>
      
      {/* Overlay UI */}
      <div className="absolute top-5 left-5 p-4 bg-orange-600/90 backdrop-blur-md rounded-xl text-white shadow-lg pointer-events-none">
        <h2 className="font-bold text-xl">LPU Metaverse</h2>
        <p className="text-sm">Phagwara Campus</p>
        <p className="text-xs opacity-80 mt-1">Move: WASD / Arrow Keys</p>
      </div>

      {/* View Toggle */}
      <div className="absolute top-5 right-5 z-20">
        <button
          onClick={() => setViewMode(m => m === 'map' ? 'character' : 'map')}
          className="px-4 py-2 bg-indigo-600/90 hover:bg-indigo-500 rounded-lg text-white font-bold shadow-lg border border-indigo-400 backdrop-blur-md transition-all active:scale-95"
          aria-label="Toggle Camera View"
        >
          {viewMode === 'map' ? '📷 Character View' : '🗺️ Map View'}
        </button>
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