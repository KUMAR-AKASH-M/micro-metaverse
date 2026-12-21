// client/src/components/HUD.jsx
import React from 'react';
import { Globe, MapPin, Users, House, Mic, MicOff, LogOut } from 'lucide-react';

export default function HUD({
  locationShortName,
  copyStatus,
  copyLabel,
  onCopyLink,
  connDotColor,
  connLabel,
  username,
  avatarEmoji,
  authUser,
  onLogout,
  hasNearby,
  activeRoom,
  voiceJoined,
  voiceMuted,
  voicePeerCount = 0,
  voiceError,
  viewMode,
}) {
  return (
    <div className="mm-hud-wrap">
      <div className="mm-hud">
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 6 }}>
          <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(79,142,247,0.15)', border: '1px solid rgba(79,142,247,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#4f8ef7', flexShrink: 0 }}>
            <Globe size={15} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, lineHeight: 1.25 }}>
            <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 13.5, fontWeight: 700, color: '#f1f5f9', letterSpacing: '-0.01em', whiteSpace: 'nowrap' }}>Micro Metaverse</span>
            <span style={{ fontSize: 11, fontWeight: 500, color: '#60a5fa', display: 'flex', alignItems: 'center', gap: 3, maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <MapPin size={11} />{locationShortName}
            </span>
          </div>
          <button
            type="button"
            onClick={onCopyLink}
            title="Copy a link to this place"
            style={{
              marginLeft: 'auto', flexShrink: 0,
              background: copyStatus === 'failed' ? 'rgba(239,68,68,0.15)' : 'rgba(79,142,247,0.12)',
              border: `1px solid ${copyStatus === 'failed' ? 'rgba(239,68,68,0.4)' : 'rgba(79,142,247,0.3)'}`,
              borderRadius: 7,
              color: copyStatus === 'failed' ? '#fca5a5' : '#93c5fd',
              fontFamily: "'Inter', sans-serif",
              fontSize: 10.5, fontWeight: 600, padding: '4px 8px', cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {copyLabel}
          </button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingTop: 6, borderTop: '1px solid rgba(255,255,255,0.06)', flexWrap: 'wrap' }}>
          <div style={{ width: 6, height: 6, borderRadius: '50%', background: connDotColor, flexShrink: 0 }} title={connLabel} />
          <span style={{ fontSize: 12 }}>{avatarEmoji}</span>
          <span style={{ fontSize: 11.5, fontWeight: 500, color: authUser ? '#e2e8f0' : '#94a3b8' }}>
            {username}
          </span>
          {authUser ? (
            <span style={{ fontSize: 9.5, color: '#4ade80', background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.25)', borderRadius: 4, padding: '1px 5px' }}>
              Google
            </span>
          ) : (
            <span style={{ fontSize: 9.5, color: '#64748b' }}>Guest</span>
          )}
          <span style={{ marginLeft: 'auto', fontSize: 10, color: connDotColor, fontWeight: 500 }}>{connLabel}</span>
          {authUser && onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              aria-label="Sign out"
              style={{
                background: 'none', border: 'none', color: '#64748b',
                cursor: 'pointer', display: 'flex', padding: 2, borderRadius: 4,
              }}
              onMouseEnter={(e) => { e.currentTarget.style.color = '#e2e8f0'; }}
              onMouseLeave={(e) => { e.currentTarget.style.color = '#64748b'; }}
            >
              <LogOut size={12} />
            </button>
          )}
        </div>
        <div className="mm-hud-meta">
          {hasNearby && (
            <div style={{ marginTop: 5, fontSize: 10.5, color: '#22c55e', display: 'flex', alignItems: 'center', gap: 5 }}>
              <Users size={12} />Players nearby
            </div>
          )}
          {activeRoom && (
            <div style={{ marginTop: 4, fontSize: 10.5, color: '#a78bfa', display: 'flex', alignItems: 'center', gap: 5 }}>
              <House size={14} />{activeRoom.name}
            </div>
          )}
          {voiceJoined && (
            <div style={{ marginTop: 4, fontSize: 10.5, color: voiceMuted ? '#fbbf24' : '#4ade80', display: 'flex', alignItems: 'center', gap: 5 }}>
              {voiceMuted ? <MicOff size={13} /> : <Mic size={13} />}
              <span>
                {voiceMuted ? 'Voice muted' : 'Voice live'}
                {voicePeerCount > 0 ? ` · ${voicePeerCount} peer${voicePeerCount === 1 ? '' : 's'}` : ''}
              </span>
            </div>
          )}
          {voiceError && (
            <div style={{ marginTop: 4, fontSize: 10.5, color: '#fca5a5' }}>
              {voiceError}
            </div>
          )}
        </div>
        <div className="mm-hud-hints" style={{ marginTop: 7, fontSize: 10, color: '#334155' }}>
          WASD · Arrow Keys{viewMode === 'character' ? ' · A/D to rotate' : ''}
        </div>
      </div>
    </div>
  );
}
