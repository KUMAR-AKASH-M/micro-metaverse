// client/src/components/ChatPanel.jsx
import React, { useEffect, useRef, useState } from 'react';
import {
  MessageSquare, Trash2, ChevronDown, ChevronUp, X, Send,
} from 'lucide-react';

export default function ChatPanel({
  messages,
  myId,
  activeRoom,
  canDeleteRoom,
  isSelectedRoom,
  inRoomRange,
  roomRadiusM = 100,
  chatError,
  onSend,
  onDeleteRoom,
  onClearRoom,
  onClose,
}) {
  const [text, setText] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => {
    if (!collapsed) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, collapsed]);

  const sendDisabled = Boolean(activeRoom && !inRoomRange);
  const send = () => {
    if (sendDisabled) return;
    const t = text.trim();
    if (!t) return;
    onSend(t);
    setText('');
  };

  return (
    <div className="mm-chat-panel">
      <div style={{ padding: '11px 14px', borderBottom: collapsed ? 'none' : '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          style={{
            display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1,
            background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left',
          }}
          title={collapsed ? 'Expand chat' : 'Collapse chat'}
        >
          <div style={{ color: activeRoom ? '#a78bfa' : '#64748b', flexShrink: 0, display: 'flex' }}>
            <MessageSquare size={14} />
          </div>
          <span style={{ fontSize: 12, fontWeight: 600, color: activeRoom ? '#c4b5fd' : '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {activeRoom ? activeRoom.name : 'Nearby'}
          </span>
          <div style={{ width: 5, height: 5, borderRadius: '50%', background: activeRoom && !inRoomRange ? '#f59e0b' : '#22c55e', marginLeft: 2, flexShrink: 0 }} />
          {collapsed && messages.length > 0 && (
            <span style={{ fontSize: 10, color: '#64748b', marginLeft: 4 }}>({messages.length})</span>
          )}
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
          {isSelectedRoom && (
            <button
              type="button"
              onClick={onClearRoom}
              title="Back to nearby chat"
              style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 5, color: '#94a3b8', cursor: 'pointer', fontSize: 10, padding: '2px 6px' }}
            >
              Nearby
            </button>
          )}
          {canDeleteRoom && (
            <button
              type="button"
              onClick={() => onDeleteRoom(activeRoom.id)}
              title="Delete room"
              style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', display: 'flex', padding: 3, borderRadius: 4 }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(239,68,68,0.12)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'none'; }}
            >
              <Trash2 size={13} />
            </button>
          )}
          <button
            type="button"
            aria-label={collapsed ? 'Expand chat' : 'Collapse chat'}
            onClick={() => setCollapsed((c) => !c)}
            style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', display: 'flex', padding: 2, borderRadius: 4 }}
            onMouseEnter={(e) => { e.currentTarget.style.color = '#cbd5e1'; }}
            onMouseLeave={(e) => { e.currentTarget.style.color = '#64748b'; }}
          >
            {collapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chat"
            style={{ background: 'none', border: 'none', color: '#475569', cursor: 'pointer', display: 'flex', padding: 2, borderRadius: 4 }}
            onMouseEnter={(e) => { e.currentTarget.style.color = '#94a3b8'; }}
            onMouseLeave={(e) => { e.currentTarget.style.color = '#475569'; }}
          >
            <X size={14} />
          </button>
        </div>
      </div>
      {!collapsed && (
        <>
          {activeRoom && !inRoomRange && (
            <div style={{ padding: '6px 12px', background: 'rgba(245,158,11,0.1)', borderBottom: '1px solid rgba(245,158,11,0.2)', color: '#fcd34d', fontSize: 11 }}>
              Move within {roomRadiusM} m of this room to join and chat.
            </div>
          )}
          {chatError && (
            <div style={{ padding: '6px 12px', background: 'rgba(239,68,68,0.12)', borderBottom: '1px solid rgba(239,68,68,0.25)', color: '#fca5a5', fontSize: 11 }}>
              {chatError}
            </div>
          )}
          <div className="mm-chat-messages">
            {messages.length === 0 && (
              <p style={{ color: '#334155', fontSize: 12, textAlign: 'center', marginTop: 28, lineHeight: 1.6 }}>
                {activeRoom ? 'Start the conversation.' : 'Get close to someone to chat.'}
              </p>
            )}
            {messages.map((m, i) => {
              const isOwn = m.senderId === myId;
              return (
                <div key={i} style={{ alignSelf: isOwn ? 'flex-end' : 'flex-start', maxWidth: '85%' }}>
                  {!isOwn && (
                    <div style={{ fontSize: 10, fontWeight: 600, color: '#64748b', marginBottom: 2, paddingLeft: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
                      {m.senderEmoji && <span>{m.senderEmoji}</span>}
                      <span>{m.senderName}</span>
                    </div>
                  )}
                  <div style={{
                    padding: '6px 10px',
                    borderRadius: isOwn ? '10px 10px 2px 10px' : '10px 10px 10px 2px',
                    fontSize: 12.5, lineHeight: 1.5,
                    background: isOwn ? 'rgba(79,142,247,0.18)' : 'rgba(255,255,255,0.05)',
                    border: `1px solid ${isOwn ? 'rgba(79,142,247,0.25)' : 'rgba(255,255,255,0.07)'}`,
                    color: '#cbd5e1', wordBreak: 'break-word',
                  }}>{m.text}</div>
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>
          <div style={{ display: 'flex', gap: 6, padding: '9px 12px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              disabled={sendDisabled}
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), send())}
              placeholder={sendDisabled ? 'Move closer to chat…' : 'Message…'}
              style={{
                flex: 1, minWidth: 0, background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.08)', borderRadius: 7,
                color: '#e2e8f0', fontFamily: "'Inter', sans-serif",
                fontSize: 12.5, padding: '7px 11px', outline: 'none',
                opacity: sendDisabled ? 0.55 : 1,
              }}
              onFocus={(e) => { e.target.style.borderColor = 'rgba(79,142,247,0.5)'; }}
              onBlur={(e) => { e.target.style.borderColor = 'rgba(255,255,255,0.08)'; }}
            />
            <button
              type="button"
              onClick={send}
              disabled={sendDisabled}
              style={{
                background: '#4f8ef7', border: 'none', borderRadius: 7, color: '#fff',
                padding: '7px 11px', cursor: sendDisabled ? 'not-allowed' : 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                opacity: sendDisabled ? 0.45 : 1,
              }}
              onMouseEnter={(e) => { if (!sendDisabled) e.currentTarget.style.background = '#3b7ae3'; }}
              onMouseLeave={(e) => { if (!sendDisabled) e.currentTarget.style.background = '#4f8ef7'; }}
            >
              <Send size={14} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
