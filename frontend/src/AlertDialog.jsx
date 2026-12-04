import React, { useState, useEffect, useRef } from 'react';
import { friendlyError } from './errorText';
import { captureScreen } from './screenCapture';
import { reportClientError } from './errorReport';   // [2026-12-03] 오류 창 자동 기록 (주인 계정 [개발 이력] › [오류 기록])
import { useScreen } from './screenContext';

/**
 * AlertDialog – 화면 내 알림 다이얼로그 (확인 버튼만)
 *
 * Props:
 *   - show: boolean (또는 truthy 문자열)
 *   - message: 문자열 (줄바꿈 \n 지원)
 *   - onClose: () => void
 *   - confirmLabel: 확인 버튼 텍스트 (기본 '확인')
 *   - type: 'info' | 'warning' | 'success' | 'error' (기본 'info')
 *
 * [CCSFG 2026-10-15 사용자 지시] 오류 창 순화
 *   - error: 빨간 '오류' 대신 차분한 '확인해 주세요'. 서버·DB 원문은 쉬운 문장으로 바꾸고(errorText.js) 원문은 '자세히 보기'에 접어 둠
 *   - error: [📷 화면 캡처] — 열린 창 그대로 PNG 저장 + 클립보드 복사(screenCapture.js). 예상 못 한 오류면 관리자에게 보내라는 안내
 *   - warning: '경고' → '안내'
 */

const HEADER = {
  info:    { emoji: 'ℹ️',  title: '알림',   color: '#2563eb', bg: '#eff6ff' },
  warning: { emoji: '💡',  title: '안내',   color: '#b45309', bg: '#fffbeb' },
  success: { emoji: '✅',  title: '완료',   color: '#16a34a', bg: '#f0fdf4' },
  error:   { emoji: '💬',  title: '확인해 주세요', color: '#475569', bg: '#f1f5f9' },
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
  const isErr = type === 'error';
  const fe = isErr ? friendlyError(message) : { text: String(message ?? ''), detail: '', unexpected: false };
  const [openDetail, setOpenDetail] = useState(false);
  const [cap, setCap] = useState(null);       // null | 'busy' | { copied, fileName } | 'fail'

  useEffect(() => { if (show) { setOpenDetail(false); setCap(null); } }, [show, message]);
  const scr = useScreen();
  useEffect(() => {   // 오류 창이 뜨면 원문을 서버에 기록 (로그인한 화면 안에서만 — 로그인 화면 오류는 보내지 않음)
    if (show && isErr && scr.user) reportClientError({ kind: 'alert', message: String(message ?? ''), screen: scr.screen, screenNm: scr.screenNm, detail: fe.text });
  }, [show, message]);   // eslint-disable-line react-hooks/exhaustive-deps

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

  const doCapture = async () => {
    setCap('busy');
    setOpenDetail(true);                              // 관리자가 원인을 볼 수 있게 원문을 펼친 채로 캡처
    await new Promise((r) => setTimeout(r, 80));
    try { setCap(await captureScreen()); } catch (_) { setCap('fail'); }
  };
  const lines = fe.text.split('\n');

  return (
    <div style={overlayStyle}>
      <div style={dialogStyle}>
        <div style={{ ...headerStyle, background: h.bg, borderBottom: `2px solid ${h.color}` }}>
          <span style={emojiStyle}>{h.emoji}</span>
          <span style={{ ...titleStyle, color: h.color }}>{h.title}</span>
        </div>
        <div style={messageStyle}>
          {lines.map((line, i) => (
            <span key={i}>{line}{i < lines.length - 1 && <br />}</span>
          ))}
          {isErr && fe.unexpected && (
            <div style={guideStyle}>
              같은 문제가 계속되면 아래 <b>[📷 화면 캡처]</b>를 눌러<br />저장된 그림을 관리자에게 보내 주세요.
            </div>
          )}
          {isErr && fe.detail && (
            <div style={{ marginTop: 10 }}>
              <button type="button" onClick={() => setOpenDetail((v) => !v)} style={linkBtn}>
                {openDetail ? '자세히 닫기 ▴' : '자세히 보기 (관리자 확인용) ▾'}
              </button>
              {openDetail && <div style={detailStyle}>{fe.detail}</div>}
            </div>
          )}
          {cap && cap !== 'busy' && (
            <div style={{ ...guideStyle, color: cap === 'fail' ? '#b45309' : '#166534' }}>
              {cap === 'fail'
                ? '화면 캡처를 하지 못했습니다. 키보드 [PrtSc] 키나 윈도우 캡처 도구(Win+Shift+S)로 찍어 보내 주세요.'
                : <>캡처한 그림을 저장했습니다 (다운로드 폴더 · {cap.fileName}).{cap.copied && <><br />클립보드에도 복사되어 메신저·메일에 <b>Ctrl+V</b> 로 바로 붙여넣을 수 있습니다.</>}</>}
            </div>
          )}
        </div>
        <div style={buttonRow} data-capture-ignore="false">
          {isErr && (
            <DlgBtn style={{ background: '#fff', color: '#334155', border: '1px solid #cbd5e1' }} onClick={doCapture} disabled={cap === 'busy'}>
              {cap === 'busy' ? '캡처 중…' : '📷 화면 캡처'}
            </DlgBtn>
          )}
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
  background: '#fff', borderRadius: 10, minWidth: 320, maxWidth: 480,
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
const guideStyle = { marginTop: 12, fontSize: 12, fontWeight: 400, color: '#64748b', lineHeight: 1.6 };
const linkBtn = { border: 'none', background: 'none', color: '#64748b', fontSize: 11, cursor: 'pointer', textDecoration: 'underline', padding: 0 };
const detailStyle = {
  marginTop: 6, padding: '8px 10px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6,
  fontSize: 11, fontWeight: 400, color: '#475569', textAlign: 'left', wordBreak: 'break-all', maxHeight: 140, overflow: 'auto',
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
