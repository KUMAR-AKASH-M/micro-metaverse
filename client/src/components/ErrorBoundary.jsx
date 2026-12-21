// client/src/components/ErrorBoundary.jsx
import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error, info) {
    if (typeof this.props.onError === 'function') {
      this.props.onError(error, info);
    }
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div style={{
        width: '100%', height: '100vh',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: '#06080f', color: '#cbd5e1', padding: 20,
        fontFamily: "'Inter', system-ui, sans-serif",
      }}>
        <div style={{
          width: '100%', maxWidth: 440,
          background: '#0c1221',
          border: '1px solid rgba(239,68,68,0.35)',
          borderRadius: 16, padding: '28px 24px',
          boxShadow: '0 20px 60px rgba(0,0,0,0.55)',
        }}>
          <div style={{
            width: 44, height: 44, borderRadius: 12, marginBottom: 16,
            background: 'rgba(239,68,68,0.12)',
            border: '1px solid rgba(239,68,68,0.3)',
            color: '#f87171',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <AlertTriangle size={22} />
          </div>
          <h1 style={{
            fontFamily: "'Space Grotesk', sans-serif",
            fontSize: 20, fontWeight: 700, color: '#f8fafc',
            marginBottom: 8, letterSpacing: '-0.02em',
          }}>
            Something went wrong
          </h1>
          <p style={{ fontSize: 13.5, color: '#94a3b8', lineHeight: 1.65, marginBottom: 18 }}>
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 8,
              padding: '10px 18px',
              background: '#4f8ef7', border: 'none', borderRadius: 9,
              color: '#fff', fontWeight: 600, fontSize: 13.5,
              cursor: 'pointer', fontFamily: "'Inter', sans-serif",
            }}
          >
            <RotateCcw size={14} /> Reload app
          </button>
        </div>
      </div>
    );
  }
}
