/**
 * DevHistory – 개발 이력 (아이디가 정확히 CC·CCSFG 인 계정 전용)  [CCSFG 2026-10-16 사용자 지시]
 *
 * 화면별로 예전 프로그램(PB)과 달라진 점·바로잡은 점·개발 사정을 보여 준다. 사용자 매뉴얼에는 쓰지 않는 내용.
 * 내용: backend/dev_history_data.py (새 항목은 맨 앞) · API: backend/dev_history_router.py (/api/dev-history, CC 아니면 403)
 * 열기: Mdi.jsx 왼쪽 메뉴 맨 아래 [개발 이력] — 아이디 CC·CCSFG 에게만 보임(ccUser.isCcOwner, 메뉴 DB 에 넣지 않음)
 * [2026-11-19] 탭 [매뉴얼 바뀐 내용] — 전에 매뉴얼 6장(누구나 봄)에 있던 사용자 관점 변경 내용. backend/manual_history_data.py · /api/dev-history/manual
 */
import React, { useEffect, useMemo, useState } from 'react';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort } from './fetchUtils';

const KIND_COLOR = { '신규 화면': '#2563eb', '수정': '#d97706', '공통': '#059669' };
const KINDS = ['전체', '신규 화면', '수정', '공통'];

const DevHistory = ({ onClose }) => {
  const { apiFetch } = useAbort();
  const [items, setItems] = useState([]);
  const [kw, setKw] = useState('');
  const [kind, setKind] = useState('전체');
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [tab, setTab] = useState('dev');          // dev = 개발 이력 · manual = 매뉴얼 바뀐 내용
  const [manual, setManual] = useState(null);     // 처음 탭을 열 때 한 번 읽음

  const load = async (which = tab) => {
    setLoading(true);
    try {
      if (which === 'manual') {
        const d = await apiFetch('/api/dev-history/manual');
        if (d) setManual(d);
        return;
      }
      const d = await apiFetch('/api/dev-history');
      if (d) setItems(d);
    } catch (e) {
      setAlertMsg('개발 이력 조회 오류: ' + (e?.message || e));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load('dev'); }, []);
  const openTab = (t) => { setTab(t); if (t === 'manual' && !manual) load('manual'); };

  const manualByDate = useMemo(() => {
    const k = kw.trim().toLowerCase();
    const m = new Map();
    (manual || []).filter((it) => !k || `${it.date} ${it.text}`.toLowerCase().includes(k))
      .forEach((it) => { if (!m.has(it.date)) m.set(it.date, []); m.get(it.date).push(it.text); });
    return [...m.entries()];
  }, [manual, kw]);

  const shown = useMemo(() => {
    const k = kw.trim().toLowerCase();
    return items.filter((it) => (kind === '전체' || it.kind === kind)
      && (!k || [it.menu, it.group, it.pb, it.menu_id, ...(it.items || [])].join(' ').toLowerCase().includes(k)));
  }, [items, kw, kind]);

  const byDate = useMemo(() => {
    const m = new Map();
    shown.forEach((it) => { if (!m.has(it.date)) m.set(it.date, []); m.get(it.date).push(it); });
    return [...m.entries()];
  }, [shown]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative', background: '#fff' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', borderBottom: '1px solid #e5e7eb', flexWrap: 'wrap' }}>
        <b style={{ fontSize: 15 }}>🛠 개발 이력</b>
        <span style={{ fontSize: 12, color: '#64748b' }}>주인 계정 전용</span>
        {[['dev', '개발 이력'], ['manual', '매뉴얼 바뀐 내용']].map(([k, label]) => (
          <button key={k} type="button" className="tbtn" onClick={() => openTab(k)}
            style={{ padding: '4px 10px', height: 26, fontWeight: tab === k ? 800 : 400, borderColor: tab === k ? '#184221' : undefined, color: tab === k ? '#184221' : undefined }}>{label}</button>
        ))}
        <span style={{ flex: 1 }} />
        {tab === 'dev' && KINDS.map((k) => (
          <label key={k} style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 3, cursor: 'pointer' }}>
            <input type="radio" checked={kind === k} onChange={() => setKind(k)} />{k}
          </label>
        ))}
        <ClearableInput value={kw} onChange={(e) => setKw(e.target.value)} onClear={() => setKw('')}
          placeholder="메뉴·내용 찾기" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 180 }} />
        <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={() => load()}>새로고침</button>
        <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={onClose}>닫기</button>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '10px 16px', background: '#f3f4f6' }}>
        {tab === 'manual' && (<>
          <div style={{ fontSize: 12, color: '#64748b', marginBottom: 8 }}>매장·본사 사용자에게 보이는 변경을 쉬운 말로 적은 것 (전에는 매뉴얼 '6. 바뀐 내용')</div>
          {!loading && !manualByDate.length && <div style={{ padding: 20, color: '#9ca3af', fontSize: 13 }}>표시할 내용이 없습니다.</div>}
          {manualByDate.map(([date, list]) => (
            <div key={date} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, padding: '9px 12px', marginBottom: 8 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: '#374151', marginBottom: 4 }}>{date}</div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, lineHeight: 1.6, color: '#1f2937' }}>
                {list.map((x, j) => <li key={j}>{x}</li>)}
              </ul>
            </div>
          ))}
        </>)}
        {tab === 'dev' && !loading && !byDate.length && <div style={{ padding: 20, color: '#9ca3af', fontSize: 13 }}>표시할 이력이 없습니다.</div>}
        {tab === 'dev' && byDate.map(([date, list]) => (
          <div key={date} style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: '#374151', margin: '4px 0 6px' }}>{date}</div>
            {list.map((it, i) => (
              <div key={i} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, padding: '9px 12px', marginBottom: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 5 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#fff', background: KIND_COLOR[it.kind] || '#6b7280', borderRadius: 4, padding: '1px 6px' }}>{it.kind}</span>
                  <b style={{ fontSize: 13 }}>{it.group ? `${it.group} › ` : ''}{it.menu}</b>
                  {it.pb && <code style={{ fontSize: 11, color: '#64748b' }}>{it.pb}</code>}
                  {it.menu_id && <code style={{ fontSize: 11, color: '#94a3b8' }}>{it.menu_id}</code>}
                </div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, lineHeight: 1.6, color: '#1f2937' }}>
                  {(it.items || []).map((x, j) => <li key={j}>{x}</li>)}
                </ul>
              </div>
            ))}
          </div>
        ))}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type="error" onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default DevHistory;
