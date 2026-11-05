/**
 * SqlViewDialog – [SQL 보기] 팝업 (CC 계정 전용, 조회 SQL 만)  [CCSFG 2026-10-16 사용자 지시]
 *
 * 지금 화면(메뉴)의 마지막 조회(같은 조회로 묶인 요청들)와 그때 실행된 SELECT 문을 보여준다. 이전 조회는 서버가 버린다.
 * SQL 은 ? 자리에 값을 채운 문장 → [복사] 해서 SSMS 에 붙이면 같은 조회가 된다(조회문만 기록하므로 저장 SQL 은 없음).
 * 서버: backend/sql_view.py (/api/sql-view/recent, CC 계정 아니면 403) · 열기: sqlView.openSqlView() → Mdi.jsx
 */
import React, { useEffect, useState } from 'react';
import { apiFetchRaw } from './fetchUtils';
import { sqlViewScreen } from './sqlView';

const S = {
  overlay: { position: 'fixed', inset: 0, background: 'rgba(15,23,42,.35)', zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  box: { width: 'min(1100px, 94vw)', height: 'min(760px, 90vh)', background: '#fff', borderRadius: 10, boxShadow: '0 12px 40px rgba(0,0,0,.25)',
    display: 'flex', flexDirection: 'column', overflow: 'hidden', fontFamily: "'Malgun Gothic','맑은 고딕',sans-serif" },
  head: { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderBottom: '1px solid #e5e7eb', background: '#f8fafc' },
  btn: { height: 26, padding: '0 10px', fontSize: 12, border: '1px solid #cbd5e1', borderRadius: 4, background: '#fff', cursor: 'pointer' },
  body: { flex: 1, minHeight: 0, overflow: 'auto', padding: 12, background: '#f3f4f6' },
  card: { background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, marginBottom: 10 },
  cardHead: { display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px', cursor: 'pointer', fontSize: 12, borderBottom: '1px solid #f1f5f9' },
  pre: { margin: 0, padding: 10, background: '#0f172a', color: '#e2e8f0', fontSize: 12, lineHeight: 1.45, whiteSpace: 'pre-wrap', wordBreak: 'break-all',
    fontFamily: "Consolas,'D2Coding','Malgun Gothic',monospace", maxHeight: 360, overflow: 'auto', borderRadius: 6 },
};

const showQuery = (q) => { try { return decodeURIComponent(q.replace(/\+/g, ' ')); } catch { return q; } };

const copyText = async (t) => {
  try { await navigator.clipboard.writeText(t); return true; } catch { /* 아래 대체 */ }
  try {
    const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); document.body.removeChild(ta); return ok;
  } catch { return false; }
};

const SqlViewDialog = ({ show, onClose }) => {
  const [items, setItems] = useState([]);
  const [allScreens, setAllScreens] = useState(false);
  const [open, setOpen] = useState({});
  const [msg, setMsg] = useState('');
  const [copied, setCopied] = useState('');
  const screen = sqlViewScreen();

  const load = async (all = allScreens) => {
    setMsg('불러오는 중…');
    try {
      const d = await apiFetchRaw('/api/sql-view/recent', { screen: all ? '' : screen });
      setItems(d || []);
      setOpen(d?.length ? { [d[0].id]: true } : {});
      setMsg(d?.length ? '' : '이 화면에서 아직 조회한 기록이 없습니다. 조회 후 다시 열어 보세요.\n(서버를 다시 시작하면 기록이 지워집니다.)');
    } catch (e) {
      setItems([]); setMsg('불러오지 못했습니다: ' + (e?.message || e));
    }
  };

  useEffect(() => { if (show) load(allScreens); }, [show, allScreens]);
  useEffect(() => {
    if (!show) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [show, onClose]);

  if (!show) return null;
  const doCopy = async (key, text) => { if (await copyText(text)) { setCopied(key); setTimeout(() => setCopied(''), 1500); } };

  return (
    <div style={S.overlay} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div style={S.box}>
        <div style={S.head}>
          <b style={{ fontSize: 14 }}>🧾 SQL 보기</b>
          <span style={{ fontSize: 12, color: '#64748b' }}>조회 SQL 만 · 아이디 CC·CCSFG 전용 · 화면 {allScreens ? '전체' : (screen || '-')} · 화면마다 마지막 조회만</span>
          <span style={{ flex: 1 }} />
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
            <input type="checkbox" checked={allScreens} onChange={(e) => setAllScreens(e.target.checked)} /> 모든 화면
          </label>
          <button type="button" style={S.btn} onClick={() => load()}>새로고침</button>
          <button type="button" style={S.btn} onClick={onClose}>닫기</button>
        </div>
        <div style={S.body}>
          {msg && <div style={{ padding: 20, color: '#64748b', fontSize: 13, whiteSpace: 'pre-line' }}>{msg}</div>}
          {items.map((it) => (
            <div key={it.id} style={S.card}>
              <div style={S.cardHead} onClick={() => setOpen((p) => ({ ...p, [it.id]: !p[it.id] }))}>
                <span style={{ color: '#94a3b8' }}>{open[it.id] ? '▾' : '▸'}</span>
                <b>{it.at}</b>
                <code style={{ color: '#1d4ed8' }}>{it.path}</code>
                <span style={{ color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }} title={it.query}>{it.query ? '?' + showQuery(it.query) : ''}</span>
                {allScreens && <span style={{ color: '#94a3b8' }}>{it.screen}</span>}
                <span style={{ color: '#64748b' }}>SQL {it.sqls.length}개 · {it.sqls.reduce((a, s) => a + s.ms, 0)}ms</span>
              </div>
              {open[it.id] && (
                <div style={{ padding: 10 }}>
                  {it.sqls.map((s, i) => {
                    const key = `${it.id}-${i}`;
                    return (
                      <div key={i} style={{ marginBottom: i < it.sqls.length - 1 ? 10 : 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, fontSize: 12 }}>
                          <b>#{i + 1}</b><span style={{ color: '#64748b' }}>실행 {s.ms}ms</span>
                          <span style={{ flex: 1 }} />
                          <button type="button" style={S.btn} onClick={() => doCopy(key, s.sql)}>{copied === key ? '복사됨 ✓' : '복사'}</button>
                        </div>
                        <pre style={S.pre}>{s.sql}</pre>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default SqlViewDialog;
