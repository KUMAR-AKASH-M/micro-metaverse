// client/src/components/UsernameEntry.jsx
import React, { useState } from 'react';
import { User, ArrowRight, LogOut, CheckCircle2 } from 'lucide-react';
import GoogleSignInButton from './GoogleSignInButton';

const UserIcon    = (p) => <User         size={18} {...p} />;
const ArrowRight_ = (p) => <ArrowRight   size={14} {...p} />;

const AVATARS = [
  { emoji: '🧑‍💻', label: 'Dev' },
  { emoji: '👩‍🎓', label: 'Grad F' },
  { emoji: '🧑‍🎓', label: 'Grad M' },
  { emoji: '👨‍💼', label: 'Pro M' },
  { emoji: '👩‍💼', label: 'Pro F' },
  { emoji: '🧑‍🏫', label: 'Teacher' },
  { emoji: '👩‍🔬', label: 'Sci F' },
  { emoji: '🧑‍🎨', label: 'Artist' },
];

export default function UsernameEntry({
  onConfirm,
  initialName = '',
  initialEmoji = AVATARS[0].emoji,
  googleClientId = '',
  authUser = null,
  authLoading = false,
  authError = '',
  onGoogleCredential,
  onGoogleError,
  onLogout,
  onSaveAccountProfile,
}) {
  const [name, setName] = useState(authUser?.name || initialName);
  const [avatar, setAvatar] = useState(() => {
    const startEmoji = authUser?.emoji || initialEmoji;
    return startEmoji || AVATARS[0].emoji;
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [focused, setFocused] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) { setError('Enter a display name'); return; }
    if (trimmed.length > 20) { setError('Max 20 characters'); return; }

    if (authUser && onSaveAccountProfile) {
      setSaving(true);
      setError('');
      try {
        await onSaveAccountProfile({ name: trimmed, emoji: avatar });
      } catch (err) {
        setError(err?.message || 'Could not update profile');
        setSaving(false);
        return;
      }
      setSaving(false);
    }

    onConfirm(trimmed, avatar);
  };

  const busy = authLoading || saving;

  return (
    <div style={{
      width: '100%', height: '100%',
      background: '#06080f',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontFamily: "'Inter', system-ui, sans-serif",
      position: 'relative', overflow: 'auto', padding: '20px 0',
    }}>
      {/* Subtle grid */}
      <div style={{
        position: 'absolute', inset: 0, pointerEvents: 'none',
        backgroundImage: 'linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px)',
        backgroundSize: '64px 64px',
      }} />
      {/* Ambient */}
      <div style={{
        position: 'absolute', top: '-10%', left: '50%', transform: 'translateX(-50%)',
        width: '60vw', height: '50vh',
        background: 'radial-gradient(ellipse, rgba(79,142,247,0.06) 0%, transparent 70%)',
        pointerEvents: 'none',
      }} />

      {/* Card */}
      <div className="mm-username-card">
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 22 }}>
          <div style={{
            width: 36, height: 36, borderRadius: 10,
            background: authUser ? 'rgba(34,197,94,0.12)' : 'rgba(79,142,247,0.1)',
            border: `1px solid ${authUser ? 'rgba(34,197,94,0.28)' : 'rgba(79,142,247,0.22)'}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: authUser ? '#4ade80' : '#4f8ef7', flexShrink: 0,
          }}>
            {authUser ? <CheckCircle2 size={18} /> : <UserIcon />}
          </div>
          <div>
            <h1 style={{
              fontFamily: "'Space Grotesk', sans-serif",
              fontSize: 18, fontWeight: 700, color: '#f1f5f9',
              letterSpacing: '-0.02em', lineHeight: 1.2,
            }}>
              {authUser ? 'Signed in' : 'Choose your identity'}
            </h1>
            <p style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
              {authUser ? 'Your account owns your rooms across devices' : 'Sign in with Google or continue as a guest'}
            </p>
          </div>
        </div>

        {/* Account section */}
        {authUser ? (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 10,
            padding: '10px 12px', borderRadius: 10,
            background: 'rgba(34,197,94,0.07)',
            border: '1px solid rgba(34,197,94,0.22)',
            marginBottom: 20,
          }}>
            {authUser.picture ? (
              <img
                src={authUser.picture}
                alt=""
                referrerPolicy="no-referrer"
                style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
              />
            ) : (
              <span style={{ fontSize: 20, lineHeight: 1 }}>{authUser.emoji}</span>
            )}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: '#e2e8f0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {authUser.name}
              </div>
              <div style={{ fontSize: 11, color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {authUser.email}
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              disabled={busy}
              title="Sign out"
              style={{
                display: 'flex', alignItems: 'center', gap: 4,
                padding: '6px 9px', borderRadius: 7,
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.1)',
                color: '#94a3b8', fontSize: 11, fontWeight: 500,
                cursor: busy ? 'not-allowed' : 'pointer',
              }}
            >
              <LogOut size={12} /> Sign out
            </button>
          </div>
        ) : (
          <div style={{ marginBottom: 18 }}>
            <GoogleSignInButton
              clientId={googleClientId}
              onCredential={onGoogleCredential}
              onError={onGoogleError}
              disabled={busy}
            />
            {authLoading && (
              <p style={{ fontSize: 11, color: '#60a5fa', textAlign: 'center', marginTop: 8 }}>
                Verifying Google account…
              </p>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 18 }}>
              <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.06)' }} />
              <span style={{ fontSize: 10.5, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                or guest
              </span>
              <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.06)' }} />
            </div>
          </div>
        )}

        {authError && (
          <div style={{
            padding: '8px 11px', borderRadius: 8, marginBottom: 16,
            background: 'rgba(239,68,68,0.12)',
            border: '1px solid rgba(239,68,68,0.3)',
            color: '#fca5a5', fontSize: 11.5, lineHeight: 1.4,
          }}>
            {authError}
          </div>
        )}

        {/* Avatar picker */}
        <div style={{ marginBottom: 20 }}>
          <label style={{
            display: 'block', fontSize: 11, fontWeight: 600,
            color: '#475569', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 10,
          }}>Avatar</label>
          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
            {AVATARS.map(a => (
              <button
                key={a.emoji}
                type="button"
                onClick={() => setAvatar(a.emoji)}
                title={a.label}
                style={{
                  width: 40, height: 40, borderRadius: 9, fontSize: 20,
                  border: avatar === a.emoji
                    ? '1.5px solid rgba(79,142,247,0.7)'
                    : '1px solid rgba(255,255,255,0.08)',
                  background: avatar === a.emoji
                    ? 'rgba(79,142,247,0.12)'
                    : 'rgba(255,255,255,0.03)',
                  cursor: 'pointer', transition: 'all 0.12s',
                  outline: 'none',
                }}
              >{a.emoji}</button>
            ))}
          </div>
        </div>

        {/* Name input */}
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 18 }}>
            <label style={{
              display: 'block', fontSize: 11, fontWeight: 600,
              color: '#475569', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 8,
            }}>Display name</label>
            <input
              type="text"
              value={name}
              onChange={e => { setName(e.target.value); setError(''); }}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              placeholder="e.g. Akash Kumar"
              maxLength={20}
              autoFocus={Boolean(authUser)}
              style={{
                width: '100%', boxSizing: 'border-box',
                background: 'rgba(255,255,255,0.04)',
                border: `1px solid ${error ? '#ef4444' : focused ? 'rgba(79,142,247,0.6)' : 'rgba(255,255,255,0.09)'}`,
                borderRadius: 10, color: '#f1f5f9',
                fontFamily: "'Inter', sans-serif",
                fontSize: 14.5, padding: '11px 14px',
                outline: 'none', transition: 'border-color 0.15s',
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 5 }}>
              {error
                ? <span style={{ fontSize: 11, color: '#f87171' }}>{error}</span>
                : <span />
              }
              <span style={{ fontSize: 11, color: '#334155' }}>{name.length}/20</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            style={{
              width: '100%', padding: '13px',
              background: '#4f8ef7', border: 'none', borderRadius: 10,
              color: '#fff', fontFamily: "'Inter', sans-serif",
              fontWeight: 600, fontSize: 14.5,
              cursor: busy ? 'not-allowed' : 'pointer', transition: 'background 0.15s',
              opacity: busy ? 0.7 : 1,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            }}
            onMouseEnter={e => { if (!busy) e.currentTarget.style.background = '#3b7ae3'; }}
            onMouseLeave={e => { if (!busy) e.currentTarget.style.background = '#4f8ef7'; }}
          >
            {authUser ? (saving ? 'Saving…' : 'Enter World') : 'Continue as Guest'} <ArrowRight_ />
          </button>
        </form>
      </div>
    </div>
  );
}
