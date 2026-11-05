/**
 * LoadingOverlay.jsx – 조회 중 로딩 오버레이 공통 컴포넌트
 *
 * 사용법:
 *   import LoadingOverlay from './LoadingOverlay';
 *
 *   const [loading, setLoading] = useState(false);
 *
 *   <div style={{ position: 'relative', ... }}>
 *     <DataGrid ... />
 *     <LoadingOverlay show={loading} />
 *   </div>
 *
 * Props:
 *   - show    : boolean (true면 표시)
 *   - message : 표시 텍스트 (기본 '조회 중...')
 *   - icon    : 스피너 대신 표시할 아이콘(이모지 등). 지정 시 모래시계처럼 회전 애니메이션 적용
 *   - noCancel: true 면 [조회 중단] 버튼을 숨김 (저장·마감처럼 중간에 끊으면 안 되는 처리)
 *
 * [CCSFG 2026-10-16 사용자 지시] 조회 중 [조회 중단] — 지금 화면에서 보낸 요청을 모두 취소(fetchUtils.abortScreenRequests).
 *   취소된 요청은 화면 쪽에서 null(useAbort) 또는 '조회를 중단했습니다.' 안내로 끝난다.
 *   1.5초 뒤에 버튼을 보여 준다(금방 끝나는 조회에서 깜빡이지 않게). 조회(GET)만 끊는다 — 저장 중이면 버튼이 안 보인다.
 */

import React, { useEffect, useState } from 'react';
import { abortScreenRequests, hasAbortableRequests } from './fetchUtils';

const overlayStyle = {
  position: 'absolute',
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  background: 'rgba(255, 255, 255, 0.6)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 9999,
};

const spinnerStyle = {
  width: 40,
  height: 40,
  border: '4px solid #e0e0e0',
  borderTopColor: '#1976d2',
  borderRadius: '50%',
  animation: 'lo-spin 0.8s linear infinite',
};

const messageStyle = {
  marginTop: 8,
  color: '#666',
  fontSize: 13,
};

const iconStyle = {
  fontSize: 40,
  lineHeight: 1,
  display: 'inline-block',
  animation: 'lo-hourglass 1.8s ease-in-out infinite',
};

/* ── 키프레임을 JS로 1회만 주입 ── */
const STYLE_ID = 'loading-overlay-keyframes';
if (typeof document !== 'undefined' && !document.getElementById(STYLE_ID)) {
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    @keyframes lo-spin { to { transform: rotate(360deg); } }
    @keyframes lo-hourglass {
      0%, 20%   { transform: rotate(0deg); }
      40%, 60%  { transform: rotate(180deg); }
      80%, 100% { transform: rotate(360deg); }
    }
  `;
  document.head.appendChild(style);
}

const cancelStyle = {
  marginTop: 12, height: 28, padding: '0 14px', fontSize: 12, fontWeight: 600, color: '#374151',
  background: '#fff', border: '1px solid #cbd5e1', borderRadius: 4, cursor: 'pointer',
};

const LoadingOverlay = ({ show = false, message = '조회 중...', icon = null, noCancel = false }) => {
  const [showCancel, setShowCancel] = useState(false);
  useEffect(() => {
    if (!show || noCancel) { setShowCancel(false); return undefined; }
    // 1.5초 뒤부터 0.5초마다 '끊을 수 있는 조회가 있는지' 확인 (저장만 진행 중이면 숨김)
    let iv;
    const t = setTimeout(() => {
      setShowCancel(hasAbortableRequests());
      iv = setInterval(() => setShowCancel(hasAbortableRequests()), 500);
    }, 1500);
    return () => { clearTimeout(t); clearInterval(iv); };
  }, [show, noCancel]);
  if (!show) return null;

  return (
    <div style={overlayStyle}>
      <div style={{ textAlign: 'center' }}>
        {icon ? <div style={iconStyle}>{icon}</div> : <div style={spinnerStyle} />}
        {message && <div style={messageStyle}>{message}</div>}
        {showCancel && (
          <button type="button" style={cancelStyle} onClick={() => abortScreenRequests()} title="이 화면의 조회를 멈춥니다">
            ⏹ 조회 중단
          </button>
        )}
      </div>
    </div>
  );
};

export default LoadingOverlay;
