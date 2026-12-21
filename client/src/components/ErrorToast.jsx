// client/src/components/ErrorToast.jsx
import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

export default function ErrorToast({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      style={{
        position: 'fixed',
        bottom: 56,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 120,
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        maxWidth: 'min(420px, calc(100vw - 24px))',
        padding: '10px 14px',
        background: 'rgba(18, 12, 20, 0.96)',
        backdropFilter: 'blur(12px)',
        border: '1px solid rgba(239,68,68,0.45)',
        borderRadius: 10,
        color: '#fca5a5',
        fontFamily: "'Inter', sans-serif",
        fontSize: 12.5,
        fontWeight: 500,
        boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
      }}
    >
      <AlertTriangle size={14} style={{ flexShrink: 0, color: '#f87171' }} />
      <span style={{ lineHeight: 1.4 }}>{message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss error"
          style={{
            marginLeft: 'auto',
            background: 'none',
            border: 'none',
            color: '#94a3b8',
            cursor: 'pointer',
            display: 'flex',
            padding: 2,
            borderRadius: 4,
            flexShrink: 0,
          }}
        >
          <X size={13} />
        </button>
      )}
    </div>
  );
}
