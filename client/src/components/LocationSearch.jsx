// client/src/components/LocationSearch.jsx
// Search any place on Earth and jump there. Uses the Mapbox Geocoding
// API with the same token the map already uses — no new dependency.
// Also shows quick-pick presets and recent places.
import React, { useEffect, useRef, useState } from 'react';
import { Search, MapPin, Clock, X } from 'lucide-react';
import { PRESET_LOCATIONS, searchPlaces } from '../lib/location';

const Icon = {
  Search: (p) => <Search size={15} {...p} />,
  MapPin: (p) => <MapPin size={13} {...p} />,
  Clock: (p) => <Clock size={13} {...p} />,
  X: (p) => <X size={14} {...p} />,
};

export default function LocationSearch({ token, onSelect, recents, currentName }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const abortRef = useRef(null);
  const boxRef = useRef(null);

  // Close the dropdown on an outside click.
  useEffect(() => {
    const onDocClick = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const resetSearchState = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setResults([]);
    setError('');
    setLoading(false);
  };

  // Abort any in-flight request on unmount.
  useEffect(() => () => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  // Debounced search — 350 ms after the last keystroke. Only runs for
  // queries of 2+ characters; shorter queries are cleared in onChange.
  // Loading is set in onChange too, so the effect never sets state
  // synchronously.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const t = setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        const found = await searchPlaces(q, token, ctrl.signal);
        if (abortRef.current !== ctrl) return;
        setResults(found);
        setError(found.length === 0 ? 'No places found' : '');
      } catch (err) {
        if (err.name !== 'AbortError' && abortRef.current === ctrl) {
          setResults([]);
          setError('Search failed — check the Mapbox token');
        }
      } finally {
        if (abortRef.current === ctrl) {
          setLoading(false);
          abortRef.current = null;
        }
      }
    }, 350);
    return () => clearTimeout(t);
  }, [query, token]);

  const handleClear = () => {
    resetSearchState();
    setQuery('');
  };

  const pick = (loc) => {
    onSelect(loc);
    resetSearchState();
    setQuery('');
    setOpen(false);
  };

  const showPresets = open && query.trim().length < 2;
  const showResults = open && query.trim().length >= 2;

  return (
    <div ref={boxRef} className="mm-location-search" style={{ position: 'relative', fontFamily: "'Inter', sans-serif" }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8,
        background: 'rgba(10,14,26,0.9)', backdropFilter: 'blur(14px)',
        border: '1px solid rgba(255,255,255,0.1)',
        borderRadius: 10, padding: '8px 11px',
        boxShadow: '0 4px 20px rgba(0,0,0,0.4)',
        color: '#94a3b8',
      }}>
        <Icon.Search />
        <input
          value={query}
          onChange={(e) => {
            const v = e.target.value;
            setQuery(v);
            setOpen(true);
            if (v.trim().length < 2) {
              resetSearchState();
            } else {
              setError('');
              setLoading(true);
            }
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
            if (e.key === 'Enter' && results.length > 0) pick(results[0]);
          }}
          placeholder={currentName ? `In ${currentName} — search…` : 'Search a place…'}
          style={{
            flex: 1, minWidth: 0, background: 'none', border: 'none',
            outline: 'none', color: '#e2e8f0', fontFamily: "'Inter', sans-serif",
            fontSize: 13, padding: 0,
          }}
        />
        {loading && <span style={{ fontSize: 11, color: '#475569' }}>…</span>}
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={handleClear}
            style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', display: 'flex', padding: 0 }}
          >
            <Icon.X />
          </button>
        )}
      </div>

      {open && (showPresets || showResults) && (
        <div style={{
          position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0,
          background: 'rgba(10,14,26,0.95)', backdropFilter: 'blur(20px)',
          border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12,
          boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
          overflow: 'hidden', animation: 'fadeIn 0.15s ease',
          maxHeight: 320, overflowY: 'auto',
        }}>
          {showPresets && (
            <div style={{ padding: '12px 12px 6px' }}>
              <div style={{ fontSize: 10, fontWeight: 600, color: '#475569', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 8 }}>
                Popular places
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {PRESET_LOCATIONS.map((p) => (
                  <button
                    key={p.name}
                    onClick={() => pick(p)}
                    style={{
                      padding: '6px 11px', borderRadius: 999,
                      background: p.name === currentName ? 'rgba(79,142,247,0.18)' : 'rgba(255,255,255,0.04)',
                      border: `1px solid ${p.name === currentName ? 'rgba(79,142,247,0.45)' : 'rgba(255,255,255,0.09)'}`,
                      color: p.name === currentName ? '#93c5fd' : '#cbd5e1',
                      fontFamily: "'Inter', sans-serif", fontSize: 12, fontWeight: 500,
                      cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5,
                    }}
                  >
                    <Icon.MapPin />{p.shortName}
                  </button>
                ))}
              </div>
              {recents.length > 0 && (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontSize: 10, fontWeight: 600, color: '#475569', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 4 }}>
                    Recent
                  </div>
                  {recents.map((r) => (
                    <button
                      key={`${r.lat},${r.lng}`}
                      onClick={() => pick(r)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 8,
                        width: '100%', textAlign: 'left', padding: '8px 6px',
                        background: 'none', border: 'none', cursor: 'pointer',
                        color: '#cbd5e1', fontFamily: "'Inter', sans-serif", fontSize: 12.5,
                        borderBottom: '1px solid rgba(255,255,255,0.04)',
                      }}
                    >
                      <span style={{ color: '#475569', display: 'flex' }}><Icon.Clock /></span>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {showResults && (
            <div style={{ padding: 6 }}>
              {error && (
                <div style={{ padding: '10px 12px', fontSize: 12, color: '#f87171' }}>{error}</div>
              )}
              {results.map((r) => (
                <button
                  key={`${r.lat},${r.lng}`}
                  onClick={() => pick(r)}
                  style={{
                    display: 'flex', alignItems: 'flex-start', gap: 9,
                    width: '100%', textAlign: 'left', padding: '9px 10px',
                    background: 'none', border: 'none', borderRadius: 8,
                    cursor: 'pointer', color: '#e2e8f0',
                    fontFamily: "'Inter', sans-serif", fontSize: 13,
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(79,142,247,0.12)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'none'; }}
                >
                  <span style={{ color: '#4f8ef7', display: 'flex', marginTop: 1 }}><Icon.MapPin /></span>
                  <span style={{ lineHeight: 1.45 }}>{r.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
