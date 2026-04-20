// client/src/components/HomePage.jsx
import React, { useState } from 'react';

import { Globe, Users, MessageSquare, House, Video, ArrowRight } from 'lucide-react';

const GlobeIcon   = (p) => <Globe        size={18} {...p} />;
const UsersIcon   = (p) => <Users        size={20} {...p} />;
const MessageIcon = (p) => <MessageSquare size={20} {...p} />;
const HomeIcon    = (p) => <House        size={20} {...p} />;
const VideoIcon   = (p) => <Video        size={20} {...p} />;
const ArrowRight_ = (p) => <ArrowRight   size={15} {...p} />;

const FEATURES = [
  { icon: <UsersIcon />, title: 'Live Multiplayer', desc: 'See other students move across campus in real-time. Every player is synced over WebSocket.' },
  { icon: <MessageIcon />, title: 'Proximity Chat', desc: 'Text chat activates when you step within 100 m of another person. Walk away and it fades out.' },
  { icon: <HomeIcon />, title: 'Drop Rooms', desc: 'Pin a named room to any spot on campus. A glowing marker stays visible from across the map.' },
  { icon: <VideoIcon />, title: '3D Avatars', desc: 'Walk around as your animated character. Switch between overhead map view and third-person mode.' },
];

export default function HomePage({ onEnter }) {
  const [emailHover, setEmailHover] = useState(false);

  return (
    <div style={{
      width: '100%', height: '100%', overflowY: 'auto',
      background: '#06080f',
      fontFamily: "'Inter', system-ui, sans-serif",
      position: 'relative',
    }}>
      {/* Subtle grid */}
      <div style={{
        position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 0,
        backgroundImage: 'linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px)',
        backgroundSize: '72px 72px',
      }} />

      {/* Ambient glow — very subtle, positioned top-center */}
      <div style={{
        position: 'fixed', top: '-10%', left: '50%', transform: 'translateX(-50%)',
        width: '70vw', height: '50vh',
        background: 'radial-gradient(ellipse, rgba(79,142,247,0.07) 0%, transparent 70%)',
        pointerEvents: 'none', zIndex: 0,
      }} />

      {/* ── NAV ── */}
      <nav style={{
        position: 'sticky', top: 0, zIndex: 50,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '0 40px', height: 60,
        background: 'rgba(6,8,15,0.85)',
        backdropFilter: 'blur(16px)',
        borderBottom: '1px solid rgba(255,255,255,0.06)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            width: 32, height: 32, borderRadius: 9,
            background: 'rgba(79,142,247,0.12)',
            border: '1px solid rgba(79,142,247,0.25)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: '#4f8ef7',
          }}>
            <GlobeIcon />
          </div>
          <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, fontSize: 15, color: '#f1f5f9', letterSpacing: '-0.01em' }}>
            LPU Metaverse
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span style={{ fontSize: 13, color: '#475569' }}>Phagwara Campus</span>
          <button
            onClick={onEnter}
            style={{
              padding: '7px 18px',
              background: '#4f8ef7',
              border: 'none', borderRadius: 8,
              color: '#fff', fontWeight: 600, fontSize: 13,
              cursor: 'pointer', transition: 'background 0.15s',
              fontFamily: "'Inter', sans-serif",
            }}
            onMouseEnter={e => e.currentTarget.style.background = '#3b7ae3'}
            onMouseLeave={e => e.currentTarget.style.background = '#4f8ef7'}
          >
            Enter
          </button>
        </div>
      </nav>

      {/* ── HERO ── */}
      <section style={{
        position: 'relative', zIndex: 1,
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        textAlign: 'center', padding: '110px 24px 80px',
      }}>
        {/* Eyebrow tag */}
        <div style={{
          display: 'inline-flex', alignItems: 'center', gap: 7,
          padding: '5px 14px',
          background: 'rgba(79,142,247,0.08)',
          border: '1px solid rgba(79,142,247,0.2)',
          borderRadius: 999, fontSize: 12, fontWeight: 500,
          color: '#60a5fa', marginBottom: 28, letterSpacing: '0.02em',
        }}>
          <div style={{ width: 5, height: 5, borderRadius: '50%', background: '#22c55e' }} />
          Live · Real-Time Multiplayer
        </div>

        {/* Headline */}
        <h1 style={{
          fontFamily: "'Space Grotesk', sans-serif",
          fontSize: 'clamp(38px, 6.5vw, 72px)',
          fontWeight: 800, lineHeight: 1.08,
          letterSpacing: '-0.03em', marginBottom: 22,
          maxWidth: 760,
          color: '#f8fafc',
        }}>
          Explore LPU Campus
          <br />
          <span style={{ color: '#4f8ef7' }}>in the Metaverse</span>
        </h1>

        <p style={{
          fontSize: 17, color: '#64748b', maxWidth: 520, lineHeight: 1.75,
          marginBottom: 40,
        }}>
          Walk around Phagwara campus as a 3D avatar. Chat with nearby students,
          drop rooms at landmarks, and connect in real-time.
        </p>

        {/* CTA */}
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' }}>
          <button
            onClick={onEnter}
            style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '13px 28px',
              background: '#4f8ef7',
              border: 'none', borderRadius: 10,
              color: '#fff', fontWeight: 600, fontSize: 15,
              cursor: 'pointer', transition: 'all 0.15s',
              fontFamily: "'Inter', sans-serif",
              boxShadow: '0 4px 20px rgba(79,142,247,0.35)',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = '#3b7ae3'; e.currentTarget.style.transform = 'translateY(-1px)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = '#4f8ef7'; e.currentTarget.style.transform = 'none'; }}
          >
            Enter Campus <ArrowRight_ />
          </button>
          <a
            href="https://github.com/KUMAR-AKASH-M/micro-metaverse"
            target="_blank" rel="noreferrer"
            style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '13px 24px',
              background: 'transparent',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: 10, color: '#94a3b8', fontWeight: 500, fontSize: 14,
              cursor: 'pointer', textDecoration: 'none', transition: 'all 0.15s',
              fontFamily: "'Inter', sans-serif",
            }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.2)'; e.currentTarget.style.color = '#cbd5e1'; }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)'; e.currentTarget.style.color = '#94a3b8'; }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z"/>
            </svg>
            GitHub
          </a>
        </div>

        {/* Stats strip */}
        <div style={{
          display: 'flex', gap: 0, marginTop: 72,
          border: '1px solid rgba(255,255,255,0.07)',
          borderRadius: 12, overflow: 'hidden',
          background: 'rgba(255,255,255,0.02)',
        }}>
          {[
            { val: '3D',    lbl: 'Campus Map' },
            { val: 'Live',  lbl: 'Multiplayer' },
            { val: '100m',  lbl: 'Chat Range' },
            { val: 'WebGL', lbl: 'Renderer' },
          ].map((s, i, arr) => (
            <div key={i} style={{
              padding: '20px 36px', textAlign: 'center',
              borderRight: i < arr.length - 1 ? '1px solid rgba(255,255,255,0.07)' : 'none',
            }}>
              <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 22, fontWeight: 700, color: '#f1f5f9', letterSpacing: '-0.02em' }}>{s.val}</div>
              <div style={{ fontSize: 11, color: '#334155', marginTop: 3, letterSpacing: '0.05em', textTransform: 'uppercase' }}>{s.lbl}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ── FEATURES ── */}
      <section style={{
        position: 'relative', zIndex: 1,
        padding: '40px 40px 80px',
        maxWidth: 1040, margin: '0 auto', width: '100%',
      }}>
        <div style={{ marginBottom: 40 }}>
          <div style={{
            display: 'inline-block', padding: '4px 12px',
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 6, fontSize: 11, fontWeight: 600,
            color: '#475569', letterSpacing: '0.07em', textTransform: 'uppercase',
            marginBottom: 14,
          }}>Features</div>
          <h2 style={{
            fontFamily: "'Space Grotesk', sans-serif",
            fontSize: 'clamp(24px,3.5vw,36px)', fontWeight: 700,
            color: '#f1f5f9', letterSpacing: '-0.02em', maxWidth: 480,
          }}>
            Built for real campus connection
          </h2>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
          {FEATURES.map((f, i) => (
            <FeatureCard key={i} feature={f} />
          ))}
        </div>
      </section>

      {/* ── CTA BAND ── */}
      <section style={{
        position: 'relative', zIndex: 1,
        padding: '0 40px 80px', maxWidth: 1040, margin: '0 auto', width: '100%',
      }}>
        <div style={{
          background: 'rgba(79,142,247,0.06)',
          border: '1px solid rgba(79,142,247,0.15)',
          borderRadius: 16, padding: '48px 40px',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          flexWrap: 'wrap', gap: 24,
        }}>
          <div>
            <h2 style={{
              fontFamily: "'Space Grotesk', sans-serif",
              fontSize: 24, fontWeight: 700, color: '#f1f5f9',
              letterSpacing: '-0.02em', marginBottom: 8,
            }}>Ready to explore?</h2>
            <p style={{ fontSize: 14, color: '#64748b', lineHeight: 1.65, maxWidth: 420 }}>
              Pick a username, step into campus, and start connecting with students around you.
            </p>
          </div>
          <button
            onClick={onEnter}
            style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '13px 28px', background: '#4f8ef7',
              border: 'none', borderRadius: 10,
              color: '#fff', fontWeight: 600, fontSize: 15,
              cursor: 'pointer', transition: 'all 0.15s',
              fontFamily: "'Inter', sans-serif",
              whiteSpace: 'nowrap',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = '#3b7ae3'; e.currentTarget.style.transform = 'translateY(-1px)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = '#4f8ef7'; e.currentTarget.style.transform = 'none'; }}
          >
            Enter Campus <ArrowRight_ />
          </button>
        </div>
      </section>

      {/* Footer */}
      <footer style={{
        position: 'relative', zIndex: 1,
        padding: '20px 40px', textAlign: 'center',
        borderTop: '1px solid rgba(255,255,255,0.05)',
        fontSize: 12, color: '#1e293b',
        fontFamily: "'Inter', sans-serif",
      }}>
        © 2026 LPU Metaverse — Lovely Professional University, Phagwara
      </footer>
    </div>
  );
}

function FeatureCard({ feature }) {
  const [hover, setHover] = useState(false);
  return (
    <div
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        background: hover ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.02)',
        border: `1px solid ${hover ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.06)'}`,
        borderRadius: 12, padding: '24px 20px',
        transition: 'all 0.2s ease',
        transform: hover ? 'translateY(-3px)' : 'none',
      }}
    >
      <div style={{
        width: 40, height: 40, borderRadius: 10,
        background: 'rgba(79,142,247,0.1)',
        border: '1px solid rgba(79,142,247,0.18)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: '#4f8ef7', marginBottom: 14,
      }}>
        {feature.icon}
      </div>
      <h3 style={{
        fontFamily: "'Space Grotesk', sans-serif",
        fontSize: 15, fontWeight: 600, color: '#e2e8f0',
        marginBottom: 8, letterSpacing: '-0.01em',
      }}>{feature.title}</h3>
      <p style={{ fontSize: 13, color: '#64748b', lineHeight: 1.65 }}>{feature.desc}</p>
    </div>
  );
}
