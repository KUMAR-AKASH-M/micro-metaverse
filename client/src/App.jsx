import React, { useState, Suspense, lazy } from 'react';
import './index.css';

// Lazy load the heavy 3D Map component to improve initial load performance
const MetaverseMap = lazy(() => import('./components/Map'));

// A simple fallback UI shown while the 3D assets and MapLibre are downloading
const MapFallback = () => (
  <div className="flex items-center justify-center w-full h-screen bg-gray-900 text-white">
    <div className="flex flex-col items-center">
      <div className="w-12 h-12 border-4 border-orange-500 border-t-transparent rounded-full animate-spin mb-4"></div>
      <p className="text-lg font-medium animate-pulse">Loading LPU Campus...</p>
    </div>
  </div>
);

export default function App() {
  const [hasJoined, setHasJoined] = useState(false);

  return (
    <div className="w-full h-screen bg-gray-900 font-sans overflow-hidden">
      {!hasJoined ? (
        // Landing Screen UI (Glassmorphism & Modern Minimalist)
        <div className="relative flex flex-col items-center justify-center w-full h-full bg-linear-to-br from-orange-600 to-gray-900 text-white">
          
          {/* Decorative background blur */}
          <div className="absolute inset-0 bg-black/30 backdrop-blur-sm z-0"></div>

          <div className="relative z-10 flex flex-col items-center p-10 bg-white/10 border border-white/20 rounded-3xl shadow-2xl backdrop-blur-md">
            <h1 className="text-5xl font-extrabold mb-2 tracking-tight drop-shadow-lg">
              LPU Metaverse
            </h1>
            <p className="text-gray-200 mb-8 text-lg font-light text-center max-w-sm">
              Explore the Phagwara campus, meet friends, and interact in real-time 3D.
            </p>
            
            <button
              onClick={() => setHasJoined(true)}
              className="px-8 py-3 bg-white text-orange-600 font-bold text-lg rounded-full hover:bg-orange-50 hover:scale-105 transition-all shadow-[0_0_20px_rgba(255,255,255,0.3)]"
            >
              Enter Campus
            </button>
          </div>
          
          <div className="absolute bottom-6 text-sm text-gray-400 z-10">
            Optimized for Web & Mobile
          </div>
        </div>
      ) : (
        // The Map renders only after the user clicks "Enter Campus"
        <Suspense fallback={<MapFallback />}>
          <MetaverseMap />
        </Suspense>
      )}
    </div>
  );
}