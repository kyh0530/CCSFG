import { useState } from 'react';
import { apiFetchRaw } from './fetchUtils';

const API_BASE = '/api';

/* 서버별 표시 정보 */
const SERVER_INFO = {
  CC1:  { label: 'CC1',  desc: '큐브센터 1' },
  CC2:  { label: 'CC2',  desc: '큐브센터 2' },
  CCG:  { label: 'CCG',  desc: '큐브센터 G' },
  CCHM: { label: 'CCHM', desc: '큐브센터 HM' },
};

/**
 * 파트너 로그인 후 서버(센터) 선택 화면
 * - PB의 w_db_select.srw 에 대응
 * - Props: centerIds (선택 가능 서버 목록), onSelect (선택 완료 콜백), onCancel (취소 콜백)
 */
const ServerSelect = ({ centerIds = [], onSelect, onCancel }) => {
  const [selected, setSelected] = useState(centerIds[0] || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleConfirm = async () => {
    if (!selected) return;
    setLoading(true);
    setError(null);
    try {
      await apiFetchRaw(`${API_BASE}/auth/select-server`, null, {
        method: 'POST',
        body: JSON.stringify({ cc_id: selected }),
      });
      onSelect?.(selected);
    } catch (err) {
      setError(err?.message ?? '서버 선택 오류');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <style>{`
        .server-select-root {
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #131a2b;
          font-family: 'IBM Plex Sans KR', -apple-system, BlinkMacSystemFont, sans-serif;
          position: relative;
          overflow: hidden;
        }
        .server-select-root::before {
          content: '';
          position: absolute;
          top: -50%; left: -50%;
          width: 200%; height: 200%;
          background:
            radial-gradient(ellipse at 20% 50%, rgba(16, 85, 170, 0.12) 0%, transparent 50%),
            radial-gradient(ellipse at 80% 20%, rgba(0, 200, 150, 0.08) 0%, transparent 50%);
        }
        .server-select-card {
          position: relative;
          z-index: 1;
          width: 100%;
          max-width: 400px;
          background: linear-gradient(165deg, rgba(30, 38, 58, 0.97), rgba(22, 28, 45, 0.98));
          border: 1px solid rgba(255,255,255,0.1);
          border-radius: 16px;
          padding: 2.5rem 2rem 2rem;
          backdrop-filter: blur(20px);
          box-shadow: 0 4px 24px rgba(0,0,0,0.25), 0 0 0 1px rgba(255,255,255,0.05) inset;
          margin: 0 1.5rem;
        }
        .server-select-header {
          text-align: center;
          margin-bottom: 2rem;
        }
        .server-select-icon {
          width: 48px; height: 48px; margin: 0 auto 1rem; border-radius: 12px;
          background: linear-gradient(135deg, #1a6dff, #00c896);
          display: flex; align-items: center; justify-content: center;
          box-shadow: 0 4px 16px rgba(26, 109, 255, 0.25);
        }
        .server-select-title {
          font-size: 1.2rem; font-weight: 700; color: #fff;
        }
        .server-select-subtitle {
          font-size: 0.75rem; color: rgba(255,255,255,0.4); margin-top: 0.35rem;
        }
        .server-list {
          display: flex; flex-direction: column; gap: 8px;
          margin-bottom: 1.5rem;
        }
        .server-option {
          display: flex; align-items: center; gap: 12px;
          padding: 12px 14px;
          background: rgba(255,255,255,0.03);
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 10px;
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .server-option:hover {
          background: rgba(255,255,255,0.06);
          border-color: rgba(255,255,255,0.12);
        }
        .server-option.active {
          background: rgba(0, 200, 150, 0.08);
          border-color: rgba(0, 200, 150, 0.4);
        }
        .server-radio {
          width: 18px; height: 18px; border-radius: 50%;
          border: 2px solid rgba(255,255,255,0.2);
          display: flex; align-items: center; justify-content: center;
          flex-shrink: 0;
          transition: border-color 0.2s;
        }
        .server-option.active .server-radio {
          border-color: #00c896;
        }
        .server-radio-dot {
          width: 8px; height: 8px; border-radius: 50%;
          background: #00c896;
          transform: scale(0);
          transition: transform 0.15s ease;
        }
        .server-option.active .server-radio-dot {
          transform: scale(1);
        }
        .server-label {
          font-family: 'JetBrains Mono', monospace;
          font-size: 0.95rem; font-weight: 600; color: #fff;
        }
        .server-desc {
          font-size: 0.75rem; color: rgba(255,255,255,0.4); margin-left: auto;
        }
        .server-btn-row {
          display: flex; gap: 10px;
        }
        .server-btn-cancel {
          flex: 1; padding: 0.8rem 1rem;
          background: transparent;
          color: rgba(255,255,255,0.4);
          border: 1px solid rgba(255,255,255,0.1);
          border-radius: 10px;
          font-family: inherit; font-size: 0.9rem; font-weight: 500;
          cursor: pointer; transition: all 0.2s;
        }
        .server-btn-cancel:hover {
          color: rgba(255,255,255,0.6);
          border-color: rgba(255,255,255,0.2);
        }
        .server-btn-ok {
          flex: 2; padding: 0.8rem 1rem;
          background: linear-gradient(135deg, #1a6dff, #0052cc);
          color: #fff; border: none; border-radius: 10px;
          font-family: inherit; font-size: 0.9rem; font-weight: 600;
          cursor: pointer; transition: all 0.2s; position: relative; overflow: hidden;
        }
        .server-btn-ok:hover:not(:disabled) {
          box-shadow: 0 4px 20px rgba(26, 109, 255, 0.35);
          transform: translateY(-1px);
        }
        .server-btn-ok:disabled { opacity: 0.6; cursor: not-allowed; }
        .server-error {
          display: flex; align-items: center; gap: 0.4rem;
          padding: 0.6rem 0.8rem;
          background: rgba(239, 68, 68, 0.08);
          border: 1px solid rgba(239, 68, 68, 0.15);
          border-radius: 8px; margin-bottom: 1rem;
        }
        .server-error svg { width: 14px; height: 14px; color: #ef4444; flex-shrink: 0; }
        .server-error span { font-size: 0.78rem; color: #fca5a5; }
        .server-spinner {
          display: inline-block; width: 16px; height: 16px;
          border: 2px solid rgba(255,255,255,0.2); border-top-color: #fff; border-radius: 50%;
          animation: server-spin 0.6s linear infinite; margin-right: 0.5rem; vertical-align: middle;
        }
        @keyframes server-spin { to { transform: rotate(360deg); } }
      `}</style>

      <div className="server-select-root">
        <div className="server-select-card">
          <div className="server-select-header">
            <div className="server-select-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="2" width="20" height="8" rx="2" ry="2"/><rect x="2" y="14" width="20" height="8" rx="2" ry="2"/>
                <line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/>
              </svg>
            </div>
            <div className="server-select-title">서버 선택</div>
            <div className="server-select-subtitle">접속할 센터 서버를 선택하세요</div>
          </div>

          <div className="server-list">
            {centerIds.map(id => {
              const info = SERVER_INFO[id] || { label: id, desc: '' };
              return (
                <div
                  key={id}
                  className={`server-option ${selected === id ? 'active' : ''}`}
                  onClick={() => setSelected(id)}
                >
                  <div className="server-radio">
                    <div className="server-radio-dot" />
                  </div>
                  <span className="server-label">{info.label}</span>
                  {info.desc && <span className="server-desc">{info.desc}</span>}
                </div>
              );
            })}
          </div>

          {error && (
            <div className="server-error">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" /><line x1="15" y1="9" x2="9" y2="15" /><line x1="9" y1="9" x2="15" y2="15" />
              </svg>
              <span>{error}</span>
            </div>
          )}

          <div className="server-btn-row">
            <button type="button" className="server-btn-cancel" onClick={onCancel}>
              취소
            </button>
            <button type="button" className="server-btn-ok" disabled={loading || !selected} onClick={handleConfirm}>
              {loading ? (<><span className="server-spinner" />접속 중...</>) : '확인'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
};

export default ServerSelect;
