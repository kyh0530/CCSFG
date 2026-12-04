/**
 * DevHistory – 개발 이력 (아이디가 정확히 CC·CCSFG 인 계정 전용)  [CCSFG 2026-10-16 사용자 지시]
 *
 * 화면별로 예전 프로그램(PB)과 달라진 점·바로잡은 점·개발 사정을 보여 준다. 사용자 매뉴얼에는 쓰지 않는 내용.
 * 내용: backend/dev_history_data.py (새 항목은 맨 앞) · API: backend/dev_history_router.py (/api/dev-history, CC 아니면 403)
 * 열기: Mdi.jsx 왼쪽 메뉴 맨 아래 [개발 이력] — 아이디 CC·CCSFG 에게만 보임(ccUser.isCcOwner, 메뉴 DB 에 넣지 않음)
 * [2026-12-03] 탭 [오류 기록] — 화면에서 난 오류 자동 기록(errorReport.js → /api/client-error, backend/logs/client_errors.jsonl). 같은 오류 묶어 보기·줄 누르면 자세히
 * [2026-11-19] 탭 [매뉴얼 바뀐 내용] — 전에 매뉴얼 6장(누구나 봄)에 있던 사용자 관점 변경 내용. backend/manual_history_data.py · /api/dev-history/manual
 */
import React, { useEffect, useMemo, useState } from 'react';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort } from './fetchUtils';
import DataGrid from './DataGrid';

const KIND_COLOR = { '신규 화면': '#2563eb', '수정': '#d97706', '공통': '#059669' };
const KINDS = ['전체', '신규 화면', '수정', '공통'];
const ERR_KIND = { render: '화면 멈춤', js: '스크립트', promise: '비동기', alert: '오류 창' };
const ERR_COLS = [   // 오류 기록 표 (합계 없음 — 글자 기록)
  { key: 'ts', label: '시각', width: 140, align: 'center' },
  { key: 'kind_nm', label: '종류', width: 70, align: 'center' },
  { key: 'screen_nm', label: '화면', width: 140 },
  { key: 'who', label: '계정', width: 130 },
  { key: 'where', label: '본사·매장', width: 120 },
  { key: 'message', label: '내용', width: 520 },
];
const ERR_GROUP_COLS = [
  { key: 'cnt', label: '횟수', width: 60, type: 'num' },
  { key: 'users', label: '계정 수', width: 60, type: 'num', noSum: true },
  { key: 'last', label: '마지막', width: 140, align: 'center' },
  { key: 'kind_nm', label: '종류', width: 70, align: 'center' },
  { key: 'screen_nm', label: '화면', width: 140 },
  { key: 'message', label: '내용', width: 520 },
];

const DevHistory = ({ onClose }) => {
  const { apiFetch } = useAbort();
  const [items, setItems] = useState([]);
  const [kw, setKw] = useState('');
  const [kind, setKind] = useState('전체');
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [tab, setTab] = useState('dev');          // dev = 개발 이력 · manual = 매뉴얼 바뀐 내용
  const [manual, setManual] = useState(null);     // 처음 탭을 열 때 한 번 읽음
  const [errs, setErrs] = useState(null);         // 오류 기록 (처음 탭을 열 때·새로고침)
  const [errGroup, setErrGroup] = useState(true); // 같은 오류 묶어 보기
  const [errSel, setErrSel] = useState(null);

  const load = async (which = tab) => {
    setLoading(true);
    try {
      if (which === 'errors') {
        const d = await apiFetch('/api/client-error/list', { limit: 2000, days: 30 });
        if (d) { setErrs(d); setErrSel(null); }
        return;
      }
      if (which === 'manual') {
        const d = await apiFetch('/api/dev-history/manual');
        if (d) setManual(d);
        return;
      }
      const d = await apiFetch('/api/dev-history');
      if (d) setItems(d);
    } catch (e) {
      setAlertMsg((which === 'errors' ? '오류 기록 조회 오류: ' : '개발 이력 조회 오류: ') + (e?.message || e));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load('dev'); }, []);
  const openTab = (t) => { setTab(t); if (t === 'manual' && !manual) load('manual'); if (t === 'errors' && !errs) load('errors'); };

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

  const errRows = useMemo(() => {
    const k = kw.trim().toLowerCase();
    const rows = (errs || []).map((r, i) => ({ ...r, _i: i, kind_nm: ERR_KIND[r.kind] || r.kind, screen_nm: r.screen_nm || r.screen || '',
      who: r.user_nm ? `${r.user_nm} (${r.user})` : r.user, where: [r.h_id, r.shop_id].filter(Boolean).join(' · ') }))
      .filter((r) => !k || `${r.who} ${r.screen_nm} ${r.screen} ${r.message} ${r.where}`.toLowerCase().includes(k));
    if (!errGroup) return rows;
    const m = new Map();
    rows.forEach((r) => {
      const key = `${r.kind}|${r.screen}|${String(r.message).slice(0, 200)}`;
      const g = m.get(key);
      if (!g) m.set(key, { ...r, cnt: 1, last: r.ts, _users: new Set([r.user]) });
      else { g.cnt += 1; g._users.add(r.user); }
    });
    return [...m.values()].map((g) => ({ ...g, users: g._users.size })).sort((a, b) => b.cnt - a.cnt);
  }, [errs, kw, errGroup]);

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
        {[['dev', '개발 이력'], ['manual', '매뉴얼 바뀐 내용'], ['errors', '오류 기록']].map(([k, label]) => (
          <button key={k} type="button" className="tbtn" onClick={() => openTab(k)}
            style={{ padding: '4px 10px', height: 26, fontWeight: tab === k ? 800 : 400, borderColor: tab === k ? '#184221' : undefined, color: tab === k ? '#184221' : undefined }}>{label}</button>
        ))}
        <span style={{ flex: 1 }} />
        {tab === 'dev' && KINDS.map((k) => (
          <label key={k} style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 3, cursor: 'pointer' }}>
            <input type="radio" checked={kind === k} onChange={() => setKind(k)} />{k}
          </label>
        ))}
        {tab === 'errors' && (
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 3, cursor: 'pointer' }}>
            <input type="checkbox" checked={errGroup} onChange={(e) => { setErrGroup(e.target.checked); setErrSel(null); }} />같은 오류 묶어 보기
          </label>
        )}
        <ClearableInput value={kw} onChange={(e) => setKw(e.target.value)} onClear={() => setKw('')}
          placeholder={tab === 'errors' ? '계정·화면·내용 찾기' : '메뉴·내용 찾기'} className="placeholder-faint" style={{ ...INPUT_STYLE, width: 180 }} />
        <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={() => load()}>새로고침</button>
        <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={onClose}>닫기</button>
      </div>

      {tab === 'errors' && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: '8px 12px', background: '#f3f4f6', gap: 8 }}>
          <div style={{ fontSize: 12, color: '#64748b' }}>
            최근 30일 · 화면에서 난 오류를 자동으로 남긴 것 (화면 멈춤 · 스크립트 · 비동기 · 오류 창). 같은 계정·화면·내용은 1분에 한 번만 남는다. 줄을 누르면 아래에 자세히.
          </div>
          <div style={{ flex: 3, minHeight: 0, background: '#fff' }}>
            <DataGrid menuId="ccsfg_dev_history" gridId={errGroup ? 'err_group' : 'err_list'} columns={errGroup ? ERR_GROUP_COLS : ERR_COLS}
              data={errRows} showFooter={errGroup} excelName="오류기록" onRowClick={(r) => setErrSel(r)}
              emptyMessage={errs ? '기록된 오류가 없습니다.' : '불러오는 중…'} />
          </div>
          <div style={{ flex: 2, minHeight: 0, overflow: 'auto', background: '#fff', border: '1px solid #e5e7eb', borderRadius: 6, padding: '8px 12px', fontSize: 12 }}>
            {!errSel ? <span style={{ color: '#9ca3af' }}>위 표에서 줄을 누르면 자세한 내용이 나옵니다.</span> : (
              <>
                <div style={{ marginBottom: 6 }}><b>{errSel.screen_nm || errSel.screen}</b> <code style={{ color: '#94a3b8' }}>{errSel.screen}</code> · {errSel.kind_nm} · {errSel.ts}{errGroup ? ` (마지막, ${errSel.cnt}번)` : ''}</div>
                <div style={{ marginBottom: 4 }}>계정 {errSel.who} · 본사·매장 {errSel.where || '-'} · 센터 {errSel.cc_id || '-'} · IP {errSel.ip || '-'}</div>
                <div style={{ whiteSpace: 'pre-wrap', color: '#b91c1c', marginBottom: 6 }}>{errSel.message}</div>
                {errSel.detail && <div style={{ whiteSpace: 'pre-wrap', color: '#374151', marginBottom: 6 }}>화면에 보인 안내: {errSel.detail}</div>}
                {errSel.stack && <pre style={{ whiteSpace: 'pre-wrap', fontSize: 11, color: '#475569', background: '#f8fafc', padding: 6, margin: 0 }}>{errSel.stack}</pre>}
                <div style={{ color: '#94a3b8', marginTop: 6 }}>{errSel.url} · {errSel.ua}</div>
              </>
            )}
          </div>
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '10px 16px', background: '#f3f4f6', display: tab === 'errors' ? 'none' : undefined }}>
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
