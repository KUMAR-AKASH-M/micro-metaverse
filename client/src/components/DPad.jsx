// client/src/components/DPad.jsx
import React, { useState } from 'react';
import {
  ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Mic, MicOff,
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

function MicButton({ onStart, onStop, talking, permitted }) {
  const stop = (e) => {
    if (e?.currentTarget?.hasPointerCapture?.(e.pointerId)) {
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    onStop();
  };
  return (
    <div style={{ position: 'relative', width: 44, height: 44 }}>
      {talking && (
        <span style={{
          position: 'absolute', inset: -4, borderRadius: 14,
          border: '2px solid rgba(239,68,68,0.5)',
          animation: 'pulse-ring 1.2s ease-out infinite',
          pointerEvents: 'none',
        }} />
      )}
      <button
        type="button"
        className="mm-touch-btn mm-mic-btn"
        aria-label={permitted ? 'Hold to talk' : 'Voice chat (hold to talk)'}
        onPointerDown={(e) => {
          e.preventDefault();
          try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
          onStart();
        }}
        onPointerUp={stop}
        onPointerCancel={stop}
        onLostPointerCapture={() => onStop()}
        onContextMenu={(e) => e.preventDefault()}
        title={permitted ? 'Hold to talk' : 'Voice chat (hold to talk)'}
        style={{
          width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: talking
            ? 'rgba(239,68,68,0.25)'
            : 'rgba(10,14,26,0.85)',
          backdropFilter: 'blur(10px)',
          border: `1px solid ${talking ? 'rgba(239,68,68,0.7)' : 'rgba(255,255,255,0.12)'}`,
          borderRadius: 10,
          color: talking ? '#fca5a5' : '#94a3b8',
          cursor: 'pointer', transition: 'all 0.12s ease',
          boxShadow: talking ? '0 0 14px rgba(239,68,68,0.35)' : '0 2px 8px rgba(0,0,0,0.35)',
          position: 'relative',
        }}
      >
        {talking ? <Mic size={16} /> : <MicOff size={16} />}
      </button>
    </div>
  );
}

export default function DPad({ getCtrlHandlers, onStartVoice, onStopVoice, voiceTalking, voicePermit }) {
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
        <MicButton onStart={onStartVoice} onStop={onStopVoice} talking={voiceTalking} permitted={voicePermit} />
      </div>
    </div>
  );
}
