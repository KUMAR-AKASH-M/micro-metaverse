// client/src/App.jsx
import React, { useState, Suspense, lazy } from 'react';
import './index.css';
import ErrorBoundary from './components/ErrorBoundary';
import HomePage from './components/HomePage';
import UsernameEntry from './components/UsernameEntry';
import { getOrCreateIdentity, DEFAULT_AVATAR_EMOJI } from './lib/identity';

const MetaverseMap = lazy(() => import('./components/Map'));

const MapFallback = () => (
  <div style={{
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    width: '100%', height: '100vh',
    background: '#080b14', color: '#c8d8f0',
    fontFamily: "'Inter', sans-serif",
  }}>
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
      <div style={{
        width: 48, height: 48,
        border: '3px solid #4f8ef7', borderTopColor: 'transparent',
        borderRadius: '50%', animation: 'spin-slow 0.8s linear infinite',
      }} />
      <p style={{ fontSize: 16, fontWeight: 500 }}>Loading Micro Metaverse...</p>
      <p style={{ fontSize: 12, color: '#4a6080' }}>Initialising 3D environment</p>
    </div>
  </div>
);

// Three stages: 'home' | 'username' | 'map'
export default function App() {
  const [stage, setStage] = useState('home'); // 'home' | 'username' | 'map'
  const [identity, setIdentity] = useState(() =>
    getOrCreateIdentity(typeof window !== 'undefined' ? window.localStorage : null)
  );

  const handleEnterFromHome = () => setStage('username');

  const handleConfirmName = (name, emoji) => {
    const saved = getOrCreateIdentity(
      typeof window !== 'undefined' ? window.localStorage : null,
      { name, emoji: emoji || DEFAULT_AVATAR_EMOJI }
    );
    setIdentity(saved);
    setStage('map');
  };

  return (
    <ErrorBoundary>
      <div className="mm-app-shell">
        {stage === 'home' && (
          <HomePage onEnter={handleEnterFromHome} />
        )}
        {stage === 'username' && (
          <UsernameEntry
            initialName={identity.name}
            initialEmoji={identity.emoji}
            onConfirm={handleConfirmName}
          />
        )}
        {stage === 'map' && (
          <ErrorBoundary>
            <Suspense fallback={<MapFallback />}>
              <MetaverseMap
                guestId={identity.guestId}
                username={identity.name || 'Anonymous'}
                avatarEmoji={identity.emoji || DEFAULT_AVATAR_EMOJI}
              />
            </Suspense>
          </ErrorBoundary>
        )}
      </div>
    </ErrorBoundary>
  );
}
