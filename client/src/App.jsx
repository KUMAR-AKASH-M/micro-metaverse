// client/src/App.jsx
import React, { useCallback, useEffect, useState, Suspense, lazy } from 'react';
import './index.css';
import ErrorBoundary from './components/ErrorBoundary';
import HomePage from './components/HomePage';
import UsernameEntry from './components/UsernameEntry';
import { getOrCreateIdentity, DEFAULT_AVATAR_EMOJI } from './lib/identity';
import {
  loadAuthToken,
  saveAuthToken,
  clearAuthToken,
  loginWithGoogle,
  fetchMe,
  updateProfile,
} from './lib/auth';

const SERVER_URL = import.meta.env.VITE_SERVER_URL || (import.meta.env.DEV ? 'http://localhost:3001' : '');
const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();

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
  const [authToken, setAuthToken] = useState(() =>
    loadAuthToken(typeof window !== 'undefined' ? window.localStorage : null)
  );
  const [authUser, setAuthUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(() => Boolean(authToken && SERVER_URL));
  const [authError, setAuthError] = useState('');

  // Validate stored token on mount to restore account session.
  useEffect(() => {
    if (!authToken || !SERVER_URL) return undefined;
    let cancelled = false;
    fetchMe(SERVER_URL, authToken)
      .then(({ user }) => {
        if (cancelled) return;
        setAuthUser(user);
        setAuthError('');
      })
      .catch((err) => {
        if (cancelled) return;
        if (err?.status === 401) {
          clearAuthToken(typeof window !== 'undefined' ? window.localStorage : null);
          setAuthToken('');
          setAuthUser(null);
          setAuthError('Your session expired. Please sign in again or continue as guest.');
        }
      })
      .finally(() => {
        if (!cancelled) setAuthLoading(false);
      });
    return () => { cancelled = true; };
  }, [authToken]);

  const handleEnterFromHome = () => setStage('username');

  const handleGoogleCredential = useCallback(async (credential) => {
    setAuthLoading(true);
    setAuthError('');
    try {
      const { token, user } = await loginWithGoogle(SERVER_URL, credential);
      saveAuthToken(typeof window !== 'undefined' ? window.localStorage : null, token);
      setAuthToken(token);
      setAuthUser(user);
    } catch (err) {
      setAuthError(err?.message || 'Google sign-in failed.');
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const handleGoogleError = useCallback((msg) => {
    setAuthError(msg || 'Google sign-in failed.');
  }, []);

  const handleSaveAccountProfile = useCallback(async (updates) => {
    if (!authToken) return null;
    const { user } = await updateProfile(SERVER_URL, authToken, updates);
    setAuthUser(user);
    return user;
  }, [authToken]);

  const handleLogout = useCallback(() => {
    clearAuthToken(typeof window !== 'undefined' ? window.localStorage : null);
    setAuthToken('');
    setAuthUser(null);
    setAuthError('');
    setStage('username');
  }, []);

  const handleAuthInvalid = useCallback((message) => {
    clearAuthToken(typeof window !== 'undefined' ? window.localStorage : null);
    setAuthToken('');
    setAuthUser(null);
    setAuthError(message || 'Session expired. Please sign in again or continue as guest.');
  }, []);

  const handleConfirmName = (name, emoji) => {
    const saved = getOrCreateIdentity(
      typeof window !== 'undefined' ? window.localStorage : null,
      { name, emoji: emoji || DEFAULT_AVATAR_EMOJI }
    );
    setIdentity(saved);
    setStage('map');
  };

  const activeName = authUser?.name || identity.name || 'Anonymous';
  const activeEmoji = authUser?.emoji || identity.emoji || DEFAULT_AVATAR_EMOJI;

  return (
    <ErrorBoundary>
      <div className="mm-app-shell">
        {stage === 'home' && (
          <HomePage onEnter={handleEnterFromHome} />
        )}
        {stage === 'username' && (
          <UsernameEntry
            key={authUser?.id || 'guest'}
            initialName={identity.name}
            initialEmoji={identity.emoji}
            googleClientId={GOOGLE_CLIENT_ID}
            authUser={authUser}
            authLoading={authLoading}
            authError={authError}
            onGoogleCredential={handleGoogleCredential}
            onGoogleError={handleGoogleError}
            onLogout={handleLogout}
            onSaveAccountProfile={handleSaveAccountProfile}
            onConfirm={handleConfirmName}
          />
        )}
        {stage === 'map' && (
          <ErrorBoundary>
            <Suspense fallback={<MapFallback />}>
              <MetaverseMap
                guestId={identity.guestId}
                authToken={authToken}
                authUser={authUser}
                username={activeName}
                avatarEmoji={activeEmoji}
                onLogout={handleLogout}
                onAuthInvalid={handleAuthInvalid}
              />
            </Suspense>
          </ErrorBoundary>
        )}
      </div>
    </ErrorBoundary>
  );
}
