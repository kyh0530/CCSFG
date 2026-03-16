import React, { useState, useEffect, useRef } from 'react';

/**
 * AlertDialog – 화면 내 알림 다이얼로그 (확인 버튼만)
 *
 * Props:
 *   - show: boolean (또는 truthy 문자열)
 *   - message: 문자열 (줄바꿈 \n 지원)
 *   - onClose: () => void
 *   - confirmLabel: 확인 버튼 텍스트 (기본 '확인')
 *   - type: 'info' | 'warning' | 'success' | 'error' (기본 'info')
 */

const HEADER = {
  info:    { emoji: 'ℹ️',  title: '알림',   color: '#2563eb', bg: '#eff6ff' },
  warning: { emoji: '⚠️',  title: '경고',   color: '#d97706', bg: '#fffbeb' },
  success: { emoji: '✅',  title: '완료',   color: '#16a34a', bg: '#f0fdf4' },
  error:   { emoji: '❌',  title: '오류',   color: '#dc2626', bg: '#fef2f2' },
};

/* ── hover/active 효과 버튼 ── */
const DlgBtn = React.forwardRef(({ style, children, ...props }, ref) => {
  const [hover, setHover] = useState(false);
  const [active, setActive] = useState(false);
  return (
    <button ref={ref} {...props}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => { setHover(false); setActive(false); }}
      onMouseDown={() => setActive(true)} onMouseUp={() => setActive(false)}
      style={{
        ...btnBase, ...style,
        filter: active ? 'brightness(0.8)' : hover ? 'brightness(0.9)' : 'none',
        transform: active ? 'scale(0.95) translateY(1px)' : hover ? 'translateY(-1px)' : 'none',
        boxShadow: active
          ? 'inset 0 2px 4px rgba(0,0,0,0.15)'
          : hover
            ? '0 4px 12px rgba(0,0,0,0.25)'
            : '0 2px 6px rgba(0,0,0,0.15), inset 0 1px 0 rgba(255,255,255,0.2)',
        transition: 'all 0.15s ease',
      }}
    >{children}</button>
  );
});

const AlertDialog = ({ show, message = '', onClose, confirmLabel = '확인', type = 'info' }) => {
  const btnRef = useRef(null);
  const h = HEADER[type] || HEADER.info;

  useEffect(() => {
    if (show && btnRef.current) btnRef.current.focus();
  }, [show]);

  useEffect(() => {
    if (!show) return;
    const handleKey = (e) => {
      if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); onClose?.(); }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [show, onClose]);

  if (!show) return null;

  return (
    <div style={overlayStyle}>
      <div style={dialogStyle}>
        <div style={{ ...headerStyle, background: h.bg, borderBottom: `2px solid ${h.color}` }}>
          <span style={emojiStyle}>{h.emoji}</span>
          <span style={{ ...titleStyle, color: h.color }}>{h.title}</span>
        </div>
        <div style={messageStyle}>
          {message.split('\n').map((line, i) => (
            <span key={i}>{line}{i < message.split('\n').length - 1 && <br />}</span>
          ))}
        </div>
        <div style={buttonRow}>
          <DlgBtn ref={btnRef} style={{ background: h.color, color: '#fff' }} onClick={onClose}>{confirmLabel}</DlgBtn>
        </div>
      </div>
    </div>
  );
};

const overlayStyle = {
  position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
  background: 'rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center',
  zIndex: 10000,
};
const dialogStyle = {
  background: '#fff', borderRadius: 10, minWidth: 320, maxWidth: 460,
  boxShadow: '0 8px 30px rgba(0,0,0,0.18)', overflow: 'hidden',
  fontFamily: "'Pretendard', -apple-system, BlinkMacSystemFont, sans-serif",
};
const headerStyle = {
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
  padding: '8px 24px',
};
const emojiStyle = { fontSize: 16 };
const titleStyle = { fontSize: 13, fontWeight: 700 };
const messageStyle = {
  fontSize: 14, fontWeight: 500, lineHeight: 1.6, color: '#333', padding: '20px 28px', whiteSpace: 'pre-wrap', textAlign: 'center',
};
const buttonRow = {
  display: 'flex', gap: 10, justifyContent: 'center', padding: '0 28px 18px',
};
const btnBase = {
  padding: '9px 32px', fontSize: 13, fontWeight: 700, borderRadius: 6,
  cursor: 'pointer', border: 'none', letterSpacing: '0.3px',
  backgroundImage: 'linear-gradient(to bottom, rgba(255,255,255,0.12), rgba(0,0,0,0.05))',
};

export default AlertDialog;
