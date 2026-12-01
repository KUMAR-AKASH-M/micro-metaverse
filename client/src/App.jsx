// client/src/App.jsx
import React, { useState, Suspense, lazy } from 'react';
import './index.css';
import HomePage from './components/HomePage';
import UsernameEntry from './components/UsernameEntry';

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
  const [stage, setStage] = useState('home');   // 'home' | 'username' | 'map'
  const [username, setUsername] = useState('');
  const [avatarEmoji, setAvatarEmoji] = useState('🧑‍💻');

  const handleEnterFromHome = () => setStage('username');

  const handleConfirmName = (name, emoji) => {
    setUsername(name);
    setAvatarEmoji(emoji);
    setStage('map');
  };

  return (
    <div style={{ width: '100%', height: '100vh', overflow: 'hidden', background: '#080b14' }}>
      {stage === 'home' && (
        <HomePage onEnter={handleEnterFromHome} />
      )}
      {stage === 'username' && (
        <UsernameEntry onConfirm={handleConfirmName} />
      )}
      {stage === 'map' && (
        <Suspense fallback={<MapFallback />}>
          <MetaverseMap username={username} avatarEmoji={avatarEmoji} />
        </Suspense>
      )}
    </div>
  );
}