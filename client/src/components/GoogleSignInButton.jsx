// client/src/components/GoogleSignInButton.jsx
// Renders Google Identity Services sign-in button when VITE_GOOGLE_CLIENT_ID is set.
// If unset, hides the button and displays a subtle setup note so guest mode still works.

import React, { useEffect, useRef, useState } from 'react';

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const GIS_SCRIPT_ID = 'google-identity-services';

function loadGisScript() {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      reject(new Error('Window unavailable'));
      return;
    }
    if (window.google?.accounts?.id) {
      resolve(window.google);
      return;
    }
    const existing = document.getElementById(GIS_SCRIPT_ID);
    if (existing) {
      existing.addEventListener('load', () => resolve(window.google), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Sign-In script')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.id = GIS_SCRIPT_ID;
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(window.google);
    script.onerror = () => reject(new Error('Failed to load Google Sign-In script'));
    document.head.appendChild(script);
  });
}

export default function GoogleSignInButton({ clientId, onCredential, onError, disabled = false }) {
  const containerRef = useRef(null);
  const onCredentialRef = useRef(onCredential);
  const onErrorRef = useRef(onError);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    onCredentialRef.current = onCredential;
    onErrorRef.current = onError;
  }, [onCredential, onError]);

  useEffect(() => {
    const trimmed = typeof clientId === 'string' ? clientId.trim() : '';
    if (!trimmed) return undefined;

    let cancelled = false;

    loadGisScript()
      .then((google) => {
        if (cancelled || !containerRef.current) return;
        setLoadError('');
        if (!google?.accounts?.id) {
          throw new Error('Google Identity Services failed to initialize.');
        }

        google.accounts.id.initialize({
          client_id: trimmed,
          callback: (response) => {
            if (response?.credential) {
              onCredentialRef.current?.(response.credential);
            } else {
              onErrorRef.current?.('Google sign-in did not return a credential.');
            }
          },
          auto_select: false,
          cancel_on_tap_outside: true,
        });

        containerRef.current.innerHTML = '';
        const width = Math.min(340, Math.max(220, containerRef.current.offsetWidth || 320));
        google.accounts.id.renderButton(containerRef.current, {
          theme: 'filled_black',
          size: 'large',
          shape: 'rectangular',
          text: 'continue_with',
          width,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err?.message || 'Could not load Google Sign-In.';
        setLoadError(msg);
        onErrorRef.current?.(msg);
      });

    return () => {
      cancelled = true;
    };
  }, [clientId]);

  if (!clientId || !clientId.trim()) {
    return (
      <div style={{
        padding: '10px 12px',
        borderRadius: 10,
        background: 'rgba(255,255,255,0.03)',
        border: '1px dashed rgba(148,163,184,0.22)',
        fontSize: 11.5,
        color: '#64748b',
        lineHeight: 1.5,
      }}>
        Google Sign-In is not configured. Set{' '}
        <code style={{ color: '#94a3b8' }}>VITE_GOOGLE_CLIENT_ID</code> in{' '}
        <code style={{ color: '#94a3b8' }}>client/.env</code> (and{' '}
        <code style={{ color: '#94a3b8' }}>GOOGLE_CLIENT_ID</code> on the server) to enable accounts.
        You can continue as a guest below.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, opacity: disabled ? 0.6 : 1, pointerEvents: disabled ? 'none' : 'auto' }}>
      <div
        ref={containerRef}
        style={{
          width: '100%',
          minHeight: 42,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      />
      {loadError && (
        <span style={{ fontSize: 11, color: '#f87171', textAlign: 'center' }}>{loadError}</span>
      )}
    </div>
  );
}
