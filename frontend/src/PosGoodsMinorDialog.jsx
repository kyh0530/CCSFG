/**
 * POS별 분류 노출 설정 (PosGoodsMinorDialog.jsx)
 *
 * 상품 PLU 관리(GoodsEasyCret) 화면에서 띄우는 매트릭스 대화상자.
 *   행 = 분류(일반 소분류 + PLU(가상)분류) / 열 = 매장의 POS(포스·태블릿·키오스크)
 *   체크한 분류만 그 POS 화면에 노출된다. 체크가 하나도 없는 POS 는 전체 분류 노출(기기 기본동작).
 *
 * 저장은 본사 POS_GOODS_MINOR 에 기록되고 매장 마스터 업데이트로 내려간다.
 * 해제한 분류는 삭제하지 않고 '미사용'(LIVE_YN='N')으로 남긴다 — 매장 수신이 증분 upsert 방식이라
 * 삭제는 전파되지 않기 때문(서버에서 처리, 화면은 체크된 셀만 보낸다).
 */
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';

const API = '/api/goods-easy-cret';
const MENU_ID = 'goods_easy_cret';

/** pos.pos_run_st(실행유형) → 기기 종류 라벨. K_* = 키오스크, T_* = 태블릿, 그 외 POS */
export const posDeviceLabel = (runSt) => {
  const s = String(runSt || '').toUpperCase();
  if (s.startsWith('K')) return '키오스크';
  if (s.startsWith('T')) return '태블릿';
  return 'POS';
};

/** 분류 행 목록 → 드롭다운 옵션 (중복 제거 + 이름 가나다순). 이름이 없으면 ID 로 표시 */
const uniqBy = (list, idKey, nmKey) => {
  const map = new Map();
  list.forEach(r => {
    const id = r[idKey];
    if (id && !map.has(id)) map.set(id, r[nmKey] || id);
  });
  return [...map].map(([id, nm]) => ({ id, nm })).sort((a, b) => a.nm.localeCompare(b.nm, 'ko'));
};

/* ── 고정 컬럼 (뒤에 POS 열이 동적으로 붙는다) ── */
const BASE_COLS = [
  { key: 'flag_nm', label: '유형',   width: 50,  align: 'center' },
  { key: 'gdmr_id', label: '분류ID', width: 80 },
  { key: 'gdmr_nm', label: '분류명', width: 170 },
  { key: 'plu_cnt', label: '상품수', width: 60,  type: 'num', noSum: true },
];

const PosGoodsMinorDialog = ({ show, h_id, s_id, b_id, shop_id, minors, posList, onClose, onDone }) => {
  const [rows, setRows]       = useState([]);
  const [kw, setKw]           = useState('');
  /* 상단 분류 검색조건 (대 → 중 → 소 캐스케이딩). 빈값 = 전체 */
  const [fGdh, setFGdh]   = useState('');
  const [fGdmj, setFGdmj] = useState('');
  const [fGdmr, setFGdmr] = useState('');
  const [dirty, setDirty]     = useState(false);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg]   = useState('');
  const [alertType, setAlertType] = useState('info');
  const [closeAfterAlert, setCloseAfterAlert] = useState(false);   // 저장 완료 알림을 닫으면 창도 닫는다
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: 'confirm', onOk: null });

  const runningRef = useRef(false);   // setState 는 비동기라 중복 저장 차단은 ref 로
  const ctrlRef    = useRef(null);

  const showMsg = useCallback((msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); }, []);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const posIds = useMemo(() => (posList || []).map(p => p.pos_id), [posList]);

  /* ── 열릴 때: 현재 설정 조회 → 매트릭스 행 구성 ── */
  useEffect(() => {
    if (!show) return;
    setKw(''); setFGdh(''); setFGdmj(''); setFGdmr('');
    setDirty(false); setRows([]); setCloseAfterAlert(false);
    if (!h_id || !s_id || !shop_id) return;
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    apiFetchRaw(`${API}/pos-goods-minor`, { h_id, s_id, shop_id }, { signal: ctrl.signal })
      .then(list => {
        if (!list) return;
        const on = new Set(list.map(r => `${r.pos_id}|${r.gdmr_id}`));
        setRows((minors || []).map((m, i) => {
          const row = {
            _uid: i + 1,
            flag: m.flag,
            flag_nm: m.flag === 'gdtmr' ? '가상' : '일반',
            gdmr_id: m.gdmr_id,
            gdmr_nm: m.gdmr_nm,
            gdh_id: m.gdh_id || '',    // 대분류 (가상분류는 빈 값)
            gdh_nm: m.gdh_nm || '',
            gdmj_id: m.gdmj_id || '',  // 중분류
            gdmj_nm: m.gdmj_nm || '',
            plu_cnt: m.plu_cnt || 0,
            sort_no: Number(m.sort_no) || 0,   // 분류 자체의 순번을 그대로 기록 (매장 표시순서는 분류 순번을 따른다)
          };
          posIds.forEach(p => { row[p] = on.has(`${p}|${m.gdmr_id}`) ? 'Y' : 'N'; });
          return row;
        }));
      })
      .catch(e => { if (e.name !== 'AbortError') showMsg(`POS별 분류 조회 오류: ${e.message}`, 'error'); })
      .finally(() => setLoading(false));
  }, [show, h_id, s_id, shop_id, minors, posIds, showMsg]);

  /* ── 대/중/소분류 드롭다운 목록 ──
     조회된 분류 행에서 직접 만든다. 실제로 쓰이는 분류만 나오고 API 를 더 부르지 않는다.
     상위 선택이 있으면 그 아래 것만 보여주는 캐스케이딩. */
  const gdhOpts = useMemo(() => uniqBy(rows, 'gdh_id', 'gdh_nm'), [rows]);
  const gdmjOpts = useMemo(
    () => uniqBy(fGdh ? rows.filter(r => r.gdh_id === fGdh) : rows, 'gdmj_id', 'gdmj_nm'),
    [rows, fGdh]);
  const gdmrOpts = useMemo(() => uniqBy(
    rows.filter(r => (!fGdh || r.gdh_id === fGdh) && (!fGdmj || r.gdmj_id === fGdmj)),
    'gdmr_id', 'gdmr_nm'), [rows, fGdh, fGdmj]);

  /* 상위를 바꾸면 하위 선택은 지운다 */
  const onGdhChange = useCallback((v) => { setFGdh(v); setFGdmj(''); setFGdmr(''); }, []);
  const onGdmjChange = useCallback((v) => { setFGdmj(v); setFGdmr(''); }, []);
  const resetFilter = useCallback(() => {
    setFGdh(''); setFGdmj(''); setFGdmr(''); setKw('');
  }, []);
  const hasFilter = !!(fGdh || fGdmj || fGdmr || kw.trim());

  /* ── 검색 (대/중/소분류 + 분류명·분류ID) ──
     가상분류는 대·중분류에 속하지 않으므로 대/중분류를 고르면 목록에서 빠진다. */
  const filtered = useMemo(() => {
    const k = kw.trim().toLowerCase();
    return rows.filter(r => {
      if (fGdh && r.gdh_id !== fGdh) return false;
      if (fGdmj && r.gdmj_id !== fGdmj) return false;
      if (fGdmr && r.gdmr_id !== fGdmr) return false;
      if (!k) return true;
      return String(r.gdmr_nm || '').toLowerCase().includes(k)
          || String(r.gdmr_id || '').toLowerCase().includes(k);
    });
  }, [rows, kw, fGdh, fGdmj, fGdmr]);
  const filteredRef = useRef(filtered);
  filteredRef.current = filtered;

  /* 셀 체크 변경 — 검색 중엔 화면 인덱스 ≠ 원본 인덱스이므로 _uid 로 원본 행을 찾는다 */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setRows(prev => prev.map(r => r._uid === target._uid ? { ...r, [key]: value } : r));
    setDirty(true);
  }, []);

  /* POS 열 일괄 선택/해제 — 지금 화면에 보이는(검색된) 행에만 적용 */
  const setAllForPos = useCallback((posId, value) => {
    const uids = new Set(filteredRef.current.map(r => r._uid));
    setRows(prev => prev.map(r => (uids.has(r._uid) && r[posId] !== value) ? { ...r, [posId]: value } : r));
    setDirty(true);
  }, []);

  /* POS별 체크 수 */
  const counts = useMemo(() => {
    const c = {};
    posIds.forEach(p => { c[p] = rows.reduce((n, r) => n + (r[p] === 'Y' ? 1 : 0), 0); });
    return c;
  }, [rows, posIds]);

  const columns = useMemo(() => [
    ...BASE_COLS,
    ...(posList || []).map(p => ({
      key: p.pos_id, label: `${p.pos_nm || p.pos_id} (${p.pos_id})`, width: 120, type: 'checkbox',
    })),
  ], [posList]);

  /* ── 저장 ── */
  const doSave = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setLoading('저장하는 중입니다...');
    try {
      const items = [];
      rows.forEach(r => posIds.forEach(p => {
        if (r[p] === 'Y') items.push({ pos_id: p, gdmr_id: r.gdmr_id, sort_no: r.sort_no });
      }));
      const res = await apiFetchRaw(`${API}/pos-goods-minor`, null, {
        method: 'POST',
        body: JSON.stringify({
          h_id, s_id, shop_id,
          b_id: b_id && b_id !== 'ALL' ? b_id : '',
          pos_ids: posIds,
          items,
        }),
      });
      const added = (res?.inserted || 0) + (res?.revived || 0);
      showMsg(`저장 완료\n새로 노출 ${numFmt(added)}건 · 노출 해제 ${numFmt(res?.deactivated || 0)}건\n\n매장에서 마스터 업데이트를 하면 반영됩니다.`, 'success');
      setDirty(false);
      setCloseAfterAlert(true);
      onDone?.();
    } catch (e) {
      showMsg(`저장 오류: ${e.message}`, 'error');
    } finally {
      runningRef.current = false;
      setLoading(false);
    }
  }, [rows, posIds, h_id, s_id, shop_id, b_id, onDone, showMsg]);

  const askSave = useCallback(() => {
    const lines = [`POS ${posIds.length}대의 분류 노출 설정을 저장합니다.`, ''];
    (posList || []).forEach(p => {
      const n = counts[p.pos_id] || 0;
      lines.push(`· ${p.pos_nm || p.pos_id} (${p.pos_id}): ${n ? `${numFmt(n)}개 분류만 노출` : '설정 없음 → 전체 분류 노출'}`);
    });
    lines.push('', '저장하시겠습니까?');
    setConfirmDlg({
      show: true, type: 'confirm', message: lines.join('\n'),
      onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); doSave(); },
    });
  }, [posIds, posList, counts, doSave]);

  const handleClose = useCallback(() => {
    if (runningRef.current) return;
    if (dirty) {
      setConfirmDlg({
        show: true, type: 'warning',
        message: '저장하지 않은 변경이 있습니다.\n닫으면 변경 내용이 사라집니다. 닫으시겠습니까?',
        onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); ctrlRef.current?.abort(); onClose?.(); },
      });
      return;
    }
    ctrlRef.current?.abort();
    onClose?.();
  }, [dirty, onClose]);

  if (!show) return null;

  return (
    <div style={st.overlay} onClick={handleClose}>
      <div style={st.panel} onClick={e => e.stopPropagation()}>
        {/* 헤더 */}
        <div style={st.header}>
          <span style={{ fontSize: 15, fontWeight: 700 }}>POS별 분류 노출 설정</span>
          <span style={{ fontSize: 12, color: '#6b7280' }}>
            매장 {shop_id} · 분류 {numFmt(rows.length)}개 · POS {numFmt(posIds.length)}대
          </span>
        </div>

        <div style={st.notice}>
          POS(포스·태블릿·키오스크)마다 화면에 보일 분류를 체크합니다.
          체크가 하나도 없는 POS는 <b>전체 분류가 노출</b>됩니다(기기 기본 동작).<br />
          저장한 설정은 매장에서 <b>마스터 업데이트</b>를 하면 반영됩니다.
          해제한 분류는 삭제되지 않고 '미사용'으로 남아 함께 내려갑니다.
        </div>

        {/* 분류 검색조건 (대 → 중 → 소) */}
        <div style={st.filterBar}>
          <span style={st.fLabel}>대분류</span>
          <select style={{ ...INPUT_STYLE, width: 150 }} value={fGdh}
            disabled={!gdhOpts.length}
            onChange={e => onGdhChange(e.target.value)}>
            <option value="">전체</option>
            {gdhOpts.map(o => <option key={o.id} value={o.id}>{o.nm}</option>)}
          </select>
          <span style={st.fLabel}>중분류</span>
          <select style={{ ...INPUT_STYLE, width: 150 }} value={fGdmj}
            disabled={!gdmjOpts.length}
            onChange={e => onGdmjChange(e.target.value)}>
            <option value="">전체</option>
            {gdmjOpts.map(o => <option key={o.id} value={o.id}>{o.nm}</option>)}
          </select>
          <span style={st.fLabel}>소분류</span>
          <select style={{ ...INPUT_STYLE, width: 150 }} value={fGdmr}
            disabled={!gdmrOpts.length}
            onChange={e => setFGdmr(e.target.value)}>
            <option value="">전체</option>
            {gdmrOpts.map(o => <option key={o.id} value={o.id}>{o.nm}</option>)}
          </select>
          <ClearableInput
            value={kw} onChange={e => setKw(e.target.value)} onClear={() => setKw('')}
            placeholder="분류명 / 분류ID 검색" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 180 }}
          />
          {hasFilter && (
            <>
              <button type="button" style={st.miniBtn} onClick={resetFilter}>조건 지우기</button>
              <span style={{ fontSize: 11, color: '#6b7280' }}>
                {numFmt(filtered.length)} / {numFmt(rows.length)}개 표시
              </span>
            </>
          )}
        </div>

        {/* POS별 일괄 선택 */}
        <div style={st.posBar}>
          {(posList || []).map(p => {
            const n = counts[p.pos_id] || 0;
            return (
              <div key={p.pos_id} style={st.posChip}
                title="[전체]/[해제]는 지금 화면에 보이는(검색된) 분류에만 적용됩니다">
                <span style={st.posTag}>{posDeviceLabel(p.pos_run_st)}</span>
                <b>{p.pos_nm || p.pos_id}</b>
                <span style={{ color: n ? '#2563eb' : '#9ca3af', minWidth: 46, textAlign: 'right' }}>
                  {n ? `${numFmt(n)}/${numFmt(rows.length)}` : '전체노출'}
                </span>
                <button type="button" style={st.miniBtn} onClick={() => setAllForPos(p.pos_id, 'Y')}>전체</button>
                <button type="button" style={st.miniBtn} onClick={() => setAllForPos(p.pos_id, 'N')}>해제</button>
              </div>
            );
          })}
        </div>

        <div style={{ flex: 1, minHeight: 260, overflow: 'hidden', padding: '0 8px 6px' }}>
          <DataGrid menuId={MENU_ID} gridId="dw_pos_gdmr" columns={columns} data={filtered}
            onCellChange={handleCellChange} showFooter={false} excelName="POS별분류노출"
            emptyMessage={rows.length ? '검색 결과가 없습니다.' : (posIds.length ? '분류가 없습니다.' : '사용중인 POS 가 없습니다. POS 등록을 먼저 하세요.')} />
        </div>

        {/* 하단 버튼 */}
        <div style={st.footer}>
          <div style={{ fontSize: 11, color: dirty ? '#b45309' : '#9ca3af' }}>
            {dirty ? '변경된 내용이 있습니다. 저장을 누르면 본사에 기록됩니다.' : ''}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" style={st.ghostBtn} onClick={handleClose}>닫기</button>
            <button type="button" style={st.primaryBtn}
              disabled={!dirty || !rows.length || !posIds.length}
              onClick={askSave}>💾 저장</button>
          </div>
        </div>

        <LoadingOverlay show={!!loading}
          message={typeof loading === 'string' ? loading : '조회 중...'} />
      </div>

      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(p => ({ ...p, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType}
        onClose={() => {
          setAlertMsg('');
          if (closeAfterAlert) { setCloseAfterAlert(false); onClose?.(); }
        }} />
    </div>
  );
};

const st = {
  overlay: {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 1000,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  panel: {
    position: 'relative', background: '#fff', borderRadius: 10,
    width: 'min(1100px, 95vw)', height: 'min(780px, 90vh)',
    display: 'flex', flexDirection: 'column', overflow: 'hidden',
    boxShadow: '0 10px 40px rgba(0,0,0,.3)',
  },
  header: {
    padding: '12px 16px', borderBottom: '1px solid #eee',
    display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0,
  },
  notice: {
    margin: '10px 16px 6px', fontSize: 12, color: '#374151', lineHeight: 1.6, flexShrink: 0,
    background: '#f8fafc', border: '1px solid #e5e7eb', borderRadius: 6, padding: '8px 12px',
  },
  filterBar: {
    display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 6px',
    padding: '2px 16px 4px', flexShrink: 0,
  },
  fLabel: { fontSize: 12, color: '#374151', fontWeight: 600 },
  posBar: {
    display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 8px',
    padding: '4px 16px 8px', flexShrink: 0,
  },
  posChip: {
    display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#374151',
    border: '1px solid #e5e7eb', borderRadius: 6, padding: '3px 6px 3px 4px', background: '#fff',
  },
  posTag: {
    fontSize: 10, fontWeight: 600, color: '#6b7280', background: '#f3f4f6',
    borderRadius: 4, padding: '1px 5px',
  },
  miniBtn: {
    height: 20, padding: '0 7px', fontSize: 11, borderRadius: 4, cursor: 'pointer',
    border: '1px solid #d1d5db', background: '#fff', color: '#374151',
  },
  footer: {
    padding: '10px 16px', borderTop: '1px solid #eee', flexShrink: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
  },
  primaryBtn: {
    height: 32, border: 'none', background: '#2563eb', color: '#fff', borderRadius: 6,
    padding: '0 18px', fontSize: 12.5, fontWeight: 600, cursor: 'pointer',
  },
  ghostBtn: {
    height: 32, border: '1px solid #d1d5db', background: '#fff', color: '#374151',
    borderRadius: 6, padding: '0 14px', fontSize: 12.5, cursor: 'pointer',
  },
};

export default PosGoodsMinorDialog;
