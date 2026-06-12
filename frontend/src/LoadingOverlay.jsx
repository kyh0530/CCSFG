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
 */

import React from 'react';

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

const LoadingOverlay = ({ show = false, message = '조회 중...', icon = null }) => {
  if (!show) return null;

  return (
    <div style={overlayStyle}>
      <div style={{ textAlign: 'center' }}>
        {icon ? <div style={iconStyle}>{icon}</div> : <div style={spinnerStyle} />}
        {message && <div style={messageStyle}>{message}</div>}
      </div>
    </div>
  );
};

export default LoadingOverlay;
