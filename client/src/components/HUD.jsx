// client/src/components/HUD.jsx
import React from 'react';
import { Globe, MapPin, Users, House, Mic } from 'lucide-react';

export default function HUD({
  locationShortName,
  copyStatus,
  copyLabel,
  onCopyLink,
  connDotColor,
  connLabel,
  username,
  avatarEmoji,
  hasNearby,
  activeRoom,
  voiceTalking,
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
          <span style={{ fontSize: 11.5, fontWeight: 500, color: '#94a3b8' }}>{username}</span>
          <span style={{ marginLeft: 'auto', fontSize: 10, color: connDotColor, fontWeight: 500 }}>{connLabel}</span>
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
          {voiceTalking && (
            <div style={{ marginTop: 4, fontSize: 10.5, color: '#f87171', display: 'flex', alignItems: 'center', gap: 5 }}>
              <Mic size={14} />Transmitting voice…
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
