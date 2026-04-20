// client/src/components/UsernameEntry.jsx
import React, { useState } from 'react';

import { User, ArrowRight } from 'lucide-react';

const UserIcon    = (p) => <User       size={18} {...p} />;
const ArrowRight_ = (p) => <ArrowRight size={14} {...p} />;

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

export default function UsernameEntry({ onConfirm }) {
  const [name,   setName]   = useState('');
  const [avatar, setAvatar] = useState(AVATARS[0].emoji);
  const [error,  setError]  = useState('');
  const [focused, setFocused] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed)           { setError('Enter a display name'); return; }
    if (trimmed.length > 20) { setError('Max 20 characters'); return; }
    onConfirm(trimmed, avatar);
  };

  return (
    <div style={{
      width: '100%', height: '100%',
      background: '#06080f',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontFamily: "'Inter', system-ui, sans-serif",
      position: 'relative', overflow: 'hidden',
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
      <div style={{
        position: 'relative', zIndex: 1,
        background: '#0c1221',
        border: '1px solid rgba(255,255,255,0.09)',
        borderRadius: 20, padding: '40px 36px',
        width: 420, maxWidth: '92vw',
        boxShadow: '0 20px 60px rgba(0,0,0,0.55)',
        animation: 'fadeInUp 0.35s ease both',
      }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 28 }}>
          <div style={{
            width: 36, height: 36, borderRadius: 10,
            background: 'rgba(79,142,247,0.1)',
            border: '1px solid rgba(79,142,247,0.22)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: '#4f8ef7', flexShrink: 0,
          }}>
            <UserIcon />
          </div>
          <div>
            <h1 style={{
              fontFamily: "'Space Grotesk', sans-serif",
              fontSize: 18, fontWeight: 700, color: '#f1f5f9',
              letterSpacing: '-0.02em', lineHeight: 1.2,
            }}>Choose your identity</h1>
            <p style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
              Others see this above your avatar
            </p>
          </div>
        </div>

        {/* Divider */}
        <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', marginBottom: 24 }} />

        {/* Avatar picker */}
        <div style={{ marginBottom: 22 }}>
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
              autoFocus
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
              <span style={{ fontSize: 11, color: '#1e293b' }}>{name.length}/20</span>
            </div>
          </div>

          <button
            type="submit"
            style={{
              width: '100%', padding: '13px',
              background: '#4f8ef7', border: 'none', borderRadius: 10,
              color: '#fff', fontFamily: "'Inter', sans-serif",
              fontWeight: 600, fontSize: 14.5,
              cursor: 'pointer', transition: 'background 0.15s',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            }}
            onMouseEnter={e => e.currentTarget.style.background = '#3b7ae3'}
            onMouseLeave={e => e.currentTarget.style.background = '#4f8ef7'}
          >
            Enter Campus <ArrowRight_ />
          </button>
        </form>
      </div>
    </div>
  );
}
