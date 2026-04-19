// client/src/components/UsernameEntry.jsx
import React, { useState } from 'react';

const AVATARS = ['🧑‍💻', '👩‍🎓', '🧑‍🎓', '👨‍💼', '👩‍💼', '🧑‍🏫', '👩‍🔬', '🧑‍🎨'];

export default function UsernameEntry({ onConfirm }) {
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState(AVATARS[0]);
  const [error, setError] = useState('');
  const [focused, setFocused] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) { setError('Please enter a display name'); return; }
    if (trimmed.length > 20) { setError('Name must be 20 characters or less'); return; }
    onConfirm(trimmed, avatar);
  };

  return (
    <div style={{
      width: '100%', height: '100%',
      background: '#080b14',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontFamily: "'Inter', system-ui, sans-serif",
      position: 'relative', overflow: 'hidden',
    }}>
      {/* Background effects */}
      <div style={{
        position: 'absolute', top: '-20%', left: '-10%',
        width: '60vw', height: '60vw', borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(79,142,247,0.1) 0%, transparent 70%)',
        pointerEvents: 'none',
      }} />
      <div style={{
        position: 'absolute', bottom: '-15%', right: '-5%',
        width: '50vw', height: '50vw', borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(155,109,255,0.08) 0%, transparent 70%)',
        pointerEvents: 'none',
      }} />
      <div style={{
        position: 'absolute', inset: 0,
        backgroundImage: `
          linear-gradient(rgba(79,142,247,0.03) 1px, transparent 1px),
          linear-gradient(90deg, rgba(79,142,247,0.03) 1px, transparent 1px)
        `,
        backgroundSize: '60px 60px',
        pointerEvents: 'none',
      }} />

      {/* Card */}
      <div style={{
        position: 'relative', zIndex: 1,
        background: 'rgba(13,21,38,0.85)',
        backdropFilter: 'blur(24px)',
        border: '1px solid rgba(99,179,237,0.15)',
        borderRadius: 28, padding: '48px 44px',
        width: 440, maxWidth: '90vw',
        boxShadow: '0 24px 80px rgba(0,0,0,0.6)',
        animation: 'fadeInUp 0.5s ease both',
      }}>
        {/* Icon */}
        <div style={{
          width: 64, height: 64, borderRadius: 18, margin: '0 auto 24px',
          background: 'linear-gradient(135deg, rgba(79,142,247,0.2), rgba(155,109,255,0.2))',
          border: '1px solid rgba(99,179,237,0.3)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 30,
        }}>{avatar}</div>

        <h1 style={{
          fontFamily: "'Space Grotesk', sans-serif",
          fontSize: 26, fontWeight: 700, color: '#fff',
          textAlign: 'center', marginBottom: 6,
        }}>Choose Your Identity</h1>
        <p style={{
          fontSize: 14, color: '#7a93b8', textAlign: 'center',
          marginBottom: 32, lineHeight: 1.6,
        }}>
          Pick an avatar and enter a display name.<br />Others will see this above your character.
        </p>

        {/* Avatar Picker */}
        <div style={{ marginBottom: 24 }}>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#4f8ef7', letterSpacing: '0.8px', textTransform: 'uppercase', marginBottom: 10 }}>
            Avatar
          </label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {AVATARS.map(a => (
              <button
                key={a}
                type="button"
                onClick={() => setAvatar(a)}
                style={{
                  width: 44, height: 44, borderRadius: 12, fontSize: 22,
                  border: avatar === a ? '2px solid #4f8ef7' : '1px solid rgba(99,179,237,0.15)',
                  background: avatar === a ? 'rgba(79,142,247,0.15)' : 'rgba(255,255,255,0.03)',
                  cursor: 'pointer', transition: 'all 0.15s',
                  boxShadow: avatar === a ? '0 0 14px rgba(79,142,247,0.4)' : 'none',
                }}
              >{a}</button>
            ))}
          </div>
        </div>

        {/* Name Input */}
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#4f8ef7', letterSpacing: '0.8px', textTransform: 'uppercase', marginBottom: 10 }}>
              Display Name
            </label>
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
                background: 'rgba(255,255,255,0.05)',
                border: `1px solid ${focused ? '#4f8ef7' : error ? '#f56565' : 'rgba(99,179,237,0.2)'}`,
                borderRadius: 12, color: '#fff',
                fontFamily: "'Inter', sans-serif",
                fontSize: 16, padding: '14px 16px',
                outline: 'none', transition: 'border-color 0.2s, box-shadow 0.2s',
                boxShadow: focused ? '0 0 0 3px rgba(79,142,247,0.2)' : 'none',
              }}
            />
            {error && <p style={{ marginTop: 6, fontSize: 12, color: '#f56565' }}>{error}</p>}
            <div style={{ marginTop: 6, fontSize: 11, color: '#4a6080', textAlign: 'right' }}>
              {name.length}/20
            </div>
          </div>

          <button
            type="submit"
            style={{
              width: '100%', padding: '15px',
              background: 'linear-gradient(135deg, #4f8ef7, #9b6dff)',
              border: 'none', borderRadius: 12,
              color: '#fff', fontFamily: "'Inter', sans-serif",
              fontWeight: 700, fontSize: 16,
              cursor: 'pointer', transition: 'all 0.2s',
              boxShadow: '0 0 24px rgba(79,142,247,0.4)',
            }}
            onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 0 40px rgba(79,142,247,0.6)'; }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'none'; e.currentTarget.style.boxShadow = '0 0 24px rgba(79,142,247,0.4)'; }}
          >
            Enter Campus →
          </button>
        </form>

        <p style={{ marginTop: 20, fontSize: 12, color: '#4a6080', textAlign: 'center' }}>
          You can always change this later
        </p>
      </div>
    </div>
  );
}
