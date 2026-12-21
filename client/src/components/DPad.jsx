// client/src/components/DPad.jsx
import React, { useState } from 'react';
import {
  ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Mic, MicOff, PhoneOff,
} from 'lucide-react';

function DPadBtn({ icon, label, handlers }) {
  const [pressed, setPressed] = useState(false);
  const release = (e) => {
    setPressed(false);
    if (e?.currentTarget?.hasPointerCapture?.(e.pointerId)) {
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    handlers.onPointerUp();
  };
  return (
    <button
      type="button"
      className="mm-touch-btn mm-dpad-btn"
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
        setPressed(true);
        handlers.onPointerDown(e);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={() => { setPressed(false); handlers.onPointerCancel(); }}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: pressed ? 'rgba(79,142,247,0.2)' : 'rgba(10,14,26,0.8)',
        backdropFilter: 'blur(10px)',
        border: `1px solid ${pressed ? 'rgba(79,142,247,0.5)' : 'rgba(255,255,255,0.1)'}`,
        borderRadius: 10, color: pressed ? '#93c5fd' : '#94a3b8',
        cursor: 'pointer', transition: 'all 0.1s ease',
        transform: pressed ? 'scale(0.93)' : 'scale(1)',
        boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
      }}
    >{icon}</button>
  );
}

function VoiceControls({ voiceJoined, voiceMuted, onJoinVoice, onToggleMute, onLeaveVoice }) {
  if (!voiceJoined) {
    return (
      <button
        type="button"
        className="mm-touch-btn mm-mic-btn"
        aria-label="Join live voice"
        title="Join live voice (80m proximity)"
        onClick={onJoinVoice}
        style={{
          height: 40, padding: '0 12px',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
          background: 'rgba(10,14,26,0.85)',
          backdropFilter: 'blur(10px)',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: 10,
          color: '#cbd5e1',
          fontFamily: "'Inter', sans-serif",
          fontSize: 11.5, fontWeight: 500,
          cursor: 'pointer', transition: 'all 0.12s ease',
          boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
          whiteSpace: 'nowrap',
        }}
      >
        <Mic size={14} /> Join voice
      </button>
    );
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <button
        type="button"
        className="mm-touch-btn mm-mic-btn"
        aria-label={voiceMuted ? 'Unmute microphone' : 'Mute microphone'}
        title={voiceMuted ? 'Unmute microphone' : 'Mute microphone'}
        onClick={onToggleMute}
        style={{
          width: 44, height: 40,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: voiceMuted ? 'rgba(245,158,11,0.2)' : 'rgba(34,197,94,0.2)',
          backdropFilter: 'blur(10px)',
          border: `1px solid ${voiceMuted ? 'rgba(245,158,11,0.6)' : 'rgba(34,197,94,0.6)'}`,
          borderRadius: 10,
          color: voiceMuted ? '#fcd34d' : '#86efac',
          cursor: 'pointer', transition: 'all 0.12s ease',
          boxShadow: voiceMuted ? '0 2px 8px rgba(0,0,0,0.35)' : '0 0 12px rgba(34,197,94,0.25)',
        }}
      >
        {voiceMuted ? <MicOff size={15} /> : <Mic size={15} />}
      </button>
      <button
        type="button"
        className="mm-touch-btn mm-mic-btn"
        aria-label="Leave live voice"
        title="Leave live voice"
        onClick={onLeaveVoice}
        style={{
          width: 44, height: 40,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: 'rgba(239,68,68,0.2)',
          backdropFilter: 'blur(10px)',
          border: '1px solid rgba(239,68,68,0.6)',
          borderRadius: 10,
          color: '#fca5a5',
          cursor: 'pointer', transition: 'all 0.12s ease',
          boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
        }}
      >
        <PhoneOff size={15} />
      </button>
    </div>
  );
}

export default function DPad({
  getCtrlHandlers,
  voiceJoined,
  voiceMuted,
  onJoinVoice,
  onToggleMute,
  onLeaveVoice,
}) {
  return (
    <div className="mm-controls-cluster">
      <div className="mm-dpad-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 44px)', gridTemplateRows: 'repeat(2, 44px)', gap: 5, marginBottom: 8 }}>
        <div />
        <DPadBtn icon={<ArrowUp size={16} strokeWidth={2.5} />} label="Forward" handlers={getCtrlHandlers('w')} />
        <div />
        <DPadBtn icon={<ArrowLeft size={16} strokeWidth={2.5} />} label="Left" handlers={getCtrlHandlers('a')} />
        <DPadBtn icon={<ArrowDown size={16} strokeWidth={2.5} />} label="Back" handlers={getCtrlHandlers('s')} />
        <DPadBtn icon={<ArrowRight size={16} strokeWidth={2.5} />} label="Right" handlers={getCtrlHandlers('d')} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <VoiceControls
          voiceJoined={voiceJoined}
          voiceMuted={voiceMuted}
          onJoinVoice={onJoinVoice}
          onToggleMute={onToggleMute}
          onLeaveVoice={onLeaveVoice}
        />
      </div>
    </div>
  );
}
