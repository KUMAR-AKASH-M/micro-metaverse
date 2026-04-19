// client/src/components/HomePage.jsx
import React, { useEffect, useRef, useState } from 'react';

const FEATURES = [
  {
    icon: '🌐',
    title: 'Real-Time Multiplayer',
    desc: 'See other students move around campus live. Watch their avatars walk in real time on the 3D map.',
    color: '#4f8ef7',
  },
  {
    icon: '💬',
    title: 'Proximity Chat',
    desc: 'Text and voice chat activates automatically when you get close enough to another person.',
    color: '#9b6dff',
  },
  {
    icon: '🏠',
    title: 'Create Rooms',
    desc: 'Drop a named room anywhere on campus. Anyone who walks by can see it glowing and join the conversation.',
    color: '#00d4aa',
  },
  {
    icon: '🎭',
    title: '3D Avatars',
    desc: 'Walk around as your animated 3D character. Switch between map-overview and immersive character views.',
    color: '#f5c842',
  },
];

const STATS = [
  { value: '3D', label: 'Campus Map' },
  { value: '∞', label: 'Players' },
  { value: '<1s', label: 'Latency' },
  { value: '360°', label: 'View' },
];

function Particle({ style }) {
  return <div className="particle" style={style} />;
}

export default function HomePage({ onEnter }) {
  const [particles, setParticles] = useState([]);
  const canvasRef = useRef(null);

  // Generate floating particles
  useEffect(() => {
    const p = Array.from({ length: 28 }, (_, i) => ({
      id: i,
      left: `${Math.random() * 100}%`,
      top: `${Math.random() * 100}%`,
      size: `${4 + Math.random() * 6}px`,
      delay: `${Math.random() * 6}s`,
      duration: `${8 + Math.random() * 8}s`,
      opacity: 0.2 + Math.random() * 0.4,
      color: ['#4f8ef7', '#9b6dff', '#00d4aa', '#f5c842'][Math.floor(Math.random() * 4)],
    }));
    setParticles(p);
  }, []);

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        overflowY: 'auto',
        background: '#080b14',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        fontFamily: "'Inter', system-ui, sans-serif",
      }}
    >
      {/* Animated gradient orbs */}
      <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 0 }}>
        <div style={{
          position: 'absolute', top: '-20%', left: '-10%',
          width: '60vw', height: '60vw', borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(79,142,247,0.12) 0%, transparent 70%)',
          animation: 'spin-slow 40s linear infinite',
        }} />
        <div style={{
          position: 'absolute', bottom: '-15%', right: '-5%',
          width: '50vw', height: '50vw', borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(155,109,255,0.1) 0%, transparent 70%)',
          animation: 'spin-slow 55s linear infinite reverse',
        }} />
        <div style={{
          position: 'absolute', top: '40%', left: '40%',
          width: '30vw', height: '30vw', borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(0,212,170,0.07) 0%, transparent 70%)',
        }} />
        {/* Floating particles */}
        {particles.map(p => (
          <div
            key={p.id}
            style={{
              position: 'absolute',
              left: p.left,
              top: p.top,
              width: p.size,
              height: p.size,
              borderRadius: '50%',
              background: p.color,
              opacity: p.opacity,
              animation: `particle-drift ${p.duration} ${p.delay} ease-in-out infinite`,
              boxShadow: `0 0 ${parseInt(p.size) * 2}px ${p.color}`,
            }}
          />
        ))}
        {/* Grid overlay */}
        <div style={{
          position: 'absolute', inset: 0,
          backgroundImage: `
            linear-gradient(rgba(79,142,247,0.04) 1px, transparent 1px),
            linear-gradient(90deg, rgba(79,142,247,0.04) 1px, transparent 1px)
          `,
          backgroundSize: '60px 60px',
        }} />
      </div>

      {/* ─── NAV ──────────────────────────────────────────── */}
      <nav style={{
        position: 'sticky', top: 0, zIndex: 50,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '18px 48px',
        background: 'rgba(8,11,20,0.8)',
        backdropFilter: 'blur(20px)',
        borderBottom: '1px solid rgba(99,179,237,0.1)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            width: 36, height: 36, borderRadius: '10px',
            background: 'linear-gradient(135deg, #4f8ef7, #9b6dff)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 18,
          }}>🌍</div>
          <span style={{
            fontFamily: "'Space Grotesk', sans-serif",
            fontWeight: 700, fontSize: 20,
            background: 'linear-gradient(90deg, #4f8ef7, #9b6dff)',
            WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
          }}>LPU Metaverse</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <span style={{ color: '#7a93b8', fontSize: 13 }}>Phagwara Campus</span>
          <button
            onClick={onEnter}
            style={{
              padding: '8px 22px',
              background: 'linear-gradient(135deg, #4f8ef7, #9b6dff)',
              border: 'none', borderRadius: '999px',
              color: '#fff', fontWeight: 600, fontSize: 14,
              cursor: 'pointer',
              boxShadow: '0 0 20px rgba(79,142,247,0.4)',
              transition: 'all 0.2s',
            }}
            onMouseEnter={e => e.target.style.filter = 'brightness(1.15)'}
            onMouseLeave={e => e.target.style.filter = 'brightness(1)'}
          >
            Enter Campus →
          </button>
        </div>
      </nav>

      {/* ─── HERO ─────────────────────────────────────────── */}
      <section style={{
        position: 'relative', zIndex: 1,
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        justifyContent: 'center', textAlign: 'center',
        padding: '100px 24px 80px', minHeight: '75vh',
      }}>
        {/* Badge */}
        <div style={{
          display: 'inline-flex', alignItems: 'center', gap: 8,
          padding: '6px 18px',
          background: 'rgba(79,142,247,0.1)',
          border: '1px solid rgba(79,142,247,0.3)',
          borderRadius: '999px', fontSize: 12, fontWeight: 600,
          color: '#4f8ef7', marginBottom: 28,
          animation: 'fadeInUp 0.5s ease both',
          letterSpacing: '0.5px', textTransform: 'uppercase',
        }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#4f8ef7', display: 'inline-block', boxShadow: '0 0 6px #4f8ef7' }} />
          Live & Real-Time
        </div>

        {/* Headline */}
        <h1 style={{
          fontFamily: "'Space Grotesk', sans-serif",
          fontSize: 'clamp(42px, 7vw, 80px)',
          fontWeight: 800, lineHeight: 1.1,
          letterSpacing: '-2px', marginBottom: 24, maxWidth: 820,
          animation: 'fadeInUp 0.6s 0.1s ease both',
          color: '#fff',
        }}>
          Explore{' '}
          <span style={{
            background: 'linear-gradient(135deg, #4f8ef7 0%, #9b6dff 50%, #00d4aa 100%)',
            WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
          }}>
            LPU Campus
          </span>
          {' '}in the Metaverse
        </h1>

        {/* Subtitle */}
        <p style={{
          fontSize: 18, color: '#7a93b8', maxWidth: 560, lineHeight: 1.7,
          marginBottom: 44, animation: 'fadeInUp 0.6s 0.2s ease both',
        }}>
          Walk around Phagwara campus as your 3D avatar, chat with nearby students,
          create drop-in rooms, and experience education in real-time 3D.
        </p>

        {/* CTA Buttons */}
        <div style={{
          display: 'flex', gap: 14, flexWrap: 'wrap', justifyContent: 'center',
          animation: 'fadeInUp 0.6s 0.3s ease both',
        }}>
          <button
            onClick={onEnter}
            style={{
              padding: '16px 40px',
              background: 'linear-gradient(135deg, #4f8ef7, #9b6dff)',
              border: 'none', borderRadius: '999px',
              color: '#fff', fontWeight: 700, fontSize: 17,
              cursor: 'pointer',
              boxShadow: '0 0 40px rgba(79,142,247,0.5)',
              transition: 'all 0.2s',
            }}
            onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-3px)'; e.currentTarget.style.boxShadow = '0 0 60px rgba(79,142,247,0.7)'; }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'none'; e.currentTarget.style.boxShadow = '0 0 40px rgba(79,142,247,0.5)'; }}
          >
            🚀 Enter Campus Now
          </button>
          <a
            href="https://github.com"
            target="_blank"
            rel="noreferrer"
            style={{
              padding: '16px 36px',
              background: 'transparent',
              border: '1px solid rgba(99,179,237,0.3)',
              borderRadius: '999px',
              color: '#c8d8f0', fontWeight: 600, fontSize: 16,
              cursor: 'pointer', textDecoration: 'none',
              transition: 'all 0.2s',
              display: 'inline-flex', alignItems: 'center', gap: 8,
            }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = '#4f8ef7'; e.currentTarget.style.color = '#4f8ef7'; }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'rgba(99,179,237,0.3)'; e.currentTarget.style.color = '#c8d8f0'; }}
          >
            ⭐ GitHub
          </a>
        </div>

        {/* Stats */}
        <div style={{
          display: 'flex', gap: 0, marginTop: 64, flexWrap: 'wrap', justifyContent: 'center',
          background: 'rgba(13,21,38,0.7)',
          backdropFilter: 'blur(16px)',
          border: '1px solid rgba(99,179,237,0.12)',
          borderRadius: 20, overflow: 'hidden',
          animation: 'fadeInUp 0.6s 0.4s ease both',
          boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
        }}>
          {STATS.map((s, i) => (
            <div key={i} style={{
              padding: '24px 40px', textAlign: 'center',
              borderRight: i < STATS.length - 1 ? '1px solid rgba(99,179,237,0.1)' : 'none',
            }}>
              <div style={{
                fontFamily: "'Space Grotesk', sans-serif",
                fontSize: 32, fontWeight: 800, color: '#fff',
                background: 'linear-gradient(135deg, #4f8ef7, #9b6dff)',
                WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
              }}>{s.value}</div>
              <div style={{ fontSize: 12, color: '#4a6080', fontWeight: 500, marginTop: 4, textTransform: 'uppercase', letterSpacing: '0.5px' }}>{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ─── FEATURES ─────────────────────────────────────── */}
      <section style={{
        position: 'relative', zIndex: 1,
        padding: '80px 48px', maxWidth: 1100, margin: '0 auto', width: '100%',
      }}>
        <div style={{ textAlign: 'center', marginBottom: 56 }}>
          <div style={{
            display: 'inline-block', padding: '5px 16px',
            background: 'rgba(155,109,255,0.1)', border: '1px solid rgba(155,109,255,0.3)',
            borderRadius: '999px', fontSize: 11, fontWeight: 600, color: '#9b6dff',
            letterSpacing: '1px', textTransform: 'uppercase', marginBottom: 16,
          }}>Features</div>
          <h2 style={{
            fontFamily: "'Space Grotesk', sans-serif",
            fontSize: 40, fontWeight: 700, color: '#fff', lineHeight: 1.2,
          }}>
            Everything you need to<br />
            <span style={{ background: 'linear-gradient(90deg, #4f8ef7, #9b6dff)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
              connect on campus
            </span>
          </h2>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: 20,
        }}>
          {FEATURES.map((f, i) => (
            <div
              key={i}
              style={{
                background: 'rgba(13,21,38,0.8)',
                backdropFilter: 'blur(16px)',
                border: '1px solid rgba(99,179,237,0.1)',
                borderRadius: 20, padding: '28px 24px',
                cursor: 'default', transition: 'all 0.3s',
                animation: `fadeInUp 0.5s ${0.1 * i}s ease both`,
              }}
              onMouseEnter={e => {
                e.currentTarget.style.transform = 'translateY(-6px)';
                e.currentTarget.style.borderColor = f.color + '55';
                e.currentTarget.style.boxShadow = `0 20px 60px rgba(0,0,0,0.5), 0 0 30px ${f.color}22`;
              }}
              onMouseLeave={e => {
                e.currentTarget.style.transform = 'none';
                e.currentTarget.style.borderColor = 'rgba(99,179,237,0.1)';
                e.currentTarget.style.boxShadow = 'none';
              }}
            >
              <div style={{
                width: 52, height: 52, borderRadius: 14,
                background: `${f.color}18`,
                border: `1px solid ${f.color}44`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 24, marginBottom: 16,
              }}>{f.icon}</div>
              <h3 style={{
                fontFamily: "'Space Grotesk', sans-serif",
                fontSize: 17, fontWeight: 700, color: '#fff', marginBottom: 8,
              }}>{f.title}</h3>
              <p style={{ fontSize: 13, color: '#7a93b8', lineHeight: 1.6 }}>{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ─── HOW IT WORKS ─────────────────────────────────── */}
      <section style={{
        position: 'relative', zIndex: 1,
        padding: '80px 48px', maxWidth: 900, margin: '0 auto', width: '100%',
      }}>
        <div style={{
          background: 'linear-gradient(135deg, rgba(79,142,247,0.08), rgba(155,109,255,0.08))',
          border: '1px solid rgba(99,179,237,0.15)',
          borderRadius: 28, padding: '56px 48px', textAlign: 'center',
        }}>
          <h2 style={{
            fontFamily: "'Space Grotesk', sans-serif",
            fontSize: 36, fontWeight: 700, color: '#fff', marginBottom: 12,
          }}>Ready to explore?</h2>
          <p style={{ color: '#7a93b8', fontSize: 15, marginBottom: 36, lineHeight: 1.7 }}>
            Pick a username, step into the campus, and start connecting with fellow students in real-time 3D.
          </p>
          <button
            onClick={onEnter}
            style={{
              padding: '16px 48px',
              background: 'linear-gradient(135deg, #4f8ef7, #9b6dff)',
              border: 'none', borderRadius: '999px',
              color: '#fff', fontWeight: 700, fontSize: 17,
              cursor: 'pointer',
              boxShadow: '0 0 40px rgba(79,142,247,0.45)',
              transition: 'all 0.2s',
            }}
            onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-3px) scale(1.03)'; }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'none'; }}
          >
            🌍 Enter Campus
          </button>
        </div>
      </section>

      {/* Footer */}
      <footer style={{
        position: 'relative', zIndex: 1,
        padding: '24px 48px', textAlign: 'center',
        borderTop: '1px solid rgba(99,179,237,0.08)',
        color: '#4a6080', fontSize: 12,
      }}>
        © 2026 LPU Metaverse — Lovely Professional University, Phagwara
      </footer>
    </div>
  );
}
