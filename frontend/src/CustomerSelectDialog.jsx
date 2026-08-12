/**
 * CustomerSelectDialog – 고객 조회/선택 팝업 (쿠폰 발행 대상 추가용)
 *
 * ProductSelectDialog(상품추가) 패턴 비모달 팝업. 조건은 PB w_customer_select_pop 기준.
 * 모드: 조건검색 / CSV
 *   조건검색(모두 AND, 비우면 무시):
 *     고객명·전화 · 가입유형(전체/가입/탈퇴) · 등급
 *     생일·기념일·가입일·방문일 기간 · 구매금액·방문횟수·가용포인트 범위(from~to) · SMS수신동의
 *   CSV: 첫 열 고객ID 업로드
 *
 * 선택: 클릭/드래그/Ctrl/Shift, 더블클릭 즉시 추가. [선택 추가] → onAddMany(rows).
 * Props: show, h_id, s_id, onAddMany(rows), onClose
 */
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { apiFetchRaw } from './fetchUtils';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import AlertDialog from './AlertDialog';
import ClearableInput from './ClearableInput';
import { numFmt } from './formatUtils';

const ROW_HEIGHT = 28;
const OVERSCAN = 6;
const rowKey = (r) => r.cs_id;
const EMPTY_FILTER = {
  kw_nm: '', kw_tel: '', status: 'Y', csmr_id: '',   // 진입 기본: 가입유형=가입
  bir_on: false, anr_on: false, join_on: false, vst_on: false,
  amt_on: false, amt_fm: '', amt_to: '',
  cnt_on: false, cnt_fm: '', cnt_to: '',
  pnt_on: false, pnt_fm: '', pnt_to: '',
  consent_only: true,                                  // 진입 기본: SMS 수신 체크
};
const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
const DAYS = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0'));
const _md = () => { const d = new Date(); return { mm: String(d.getMonth() + 1).padStart(2, '0'), dd: String(d.getDate()).padStart(2, '0') }; };
const EMPTY_MD = () => { const { mm, dd } = _md(); return { fmMM: mm, fmDD: dd, toMM: mm, toDD: dd }; };

const CustomerSelectDialog = ({ show, h_id, s_id, onAddMany, onClose, cartCount = 0, addedIds }) => {
  const [mode, setMode] = useState('filter');     // filter | csv
  const [grades, setGrades] = useState([]);

  const [flt, setFlt] = useState(EMPTY_FILTER);
  const [birMD, setBirMD] = useState(EMPTY_MD);   // 생일 월-일 범위
  const [anrMD, setAnrMD] = useState(EMPTY_MD);   // 기념일 월-일 범위
  const [joinDates, setJoinDates] = useState(getDefaultDates());
  const [vstDates, setVstDates] = useState(getDefaultDates());

  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [flash, setFlash] = useState('');        // 추가 결과 순간 표시
  const flashTimer = useRef(null);

  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [anchorIdx, setAnchorIdx] = useState(-1);
  const dragStartIdxRef = useRef(-1);
  const isDraggingRef = useRef(false);

  const bodyRef = useRef(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(0);
  const searchCtrlRef = useRef(null);

  useEffect(() => {
    if (!show) return;
    const el = bodyRef.current; if (!el) return;
    const onScroll = () => setScrollTop(el.scrollTop);
    const updateH = () => setViewportH(el.clientHeight);
    updateH();
    el.addEventListener('scroll', onScroll, { passive: true });
    let ro;
    if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(updateH); ro.observe(el); }
    else window.addEventListener('resize', updateH);
    return () => { el.removeEventListener('scroll', onScroll); if (ro) ro.disconnect(); else window.removeEventListener('resize', updateH); };
  }, [show, mode]);

  useEffect(() => () => { searchCtrlRef.current?.abort(); clearTimeout(flashTimer.current); }, []);
  useEffect(() => {
    const onUp = () => { isDraggingRef.current = false; dragStartIdxRef.current = -1; };
    document.addEventListener('mouseup', onUp);
    return () => document.removeEventListener('mouseup', onUp);
  }, []);

  useEffect(() => {
    if (!show || !s_id) return;
    let alive = true;
    apiFetchRaw('/api/customer-cret/minor-options', { h_id, s_id, shop_id: 'ALL' })
      .then(d => { if (alive) setGrades(d || []); }).catch(() => {});
    return () => { alive = false; };
  }, [show, h_id, s_id]);

  const setF = (k, v) => setFlt(p => ({ ...p, [k]: v }));
  const resetSel = () => { setSelectedIds(new Set()); setAnchorIdx(-1); };
  const resetFilter = () => { setFlt(EMPTY_FILTER); setBirMD(EMPTY_MD()); setAnrMD(EMPTY_MD()); };

  const doSearch = useCallback(async () => {
    if (!h_id || !s_id) { setAlertMsg('브랜드를 선택하세요.'); return; }
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    setLoading(true);
    try {
      const [birFm, birTo] = flt.bir_on ? _mdRange(birMD) : ['', ''];
      const [anrFm, anrTo] = flt.anr_on ? _mdRange(anrMD) : ['', ''];
      const d = await apiFetchRaw('/api/customer-coupon/filter-preview', {
        h_id, s_id,
        kw_nm: flt.kw_nm, kw_tel: flt.kw_tel, status: flt.status, csmr_id: flt.csmr_id,
        bir_fm: birFm, bir_to: birTo,
        anr_fm: anrFm, anr_to: anrTo,
        join_fm: flt.join_on ? joinDates.fromDate : '', join_to: flt.join_on ? joinDates.toDate : '',
        vst_fm: flt.vst_on ? vstDates.fromDate : '', vst_to: flt.vst_on ? vstDates.toDate : '',
        amt_fm: flt.amt_on ? flt.amt_fm : '', amt_to: flt.amt_on ? flt.amt_to : '',
        cnt_fm: flt.cnt_on ? flt.cnt_fm : '', cnt_to: flt.cnt_on ? flt.cnt_to : '',
        pnt_fm: flt.pnt_on ? flt.pnt_fm : '', pnt_to: flt.pnt_on ? flt.pnt_to : '',
        consent_only: flt.consent_only ? 'Y' : 'N',
      }, { signal: ctrl.signal });
      setData(d?.rows || []);
      resetSel();
      setSearched(true);
      if (d?.truncated) setAlertMsg(`결과가 많아 일부만 표시합니다. 조건을 좁혀주세요.`);
    } catch (e) {
      if (e.name === 'AbortError') return;
      setAlertMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, [h_id, s_id, flt, birMD, anrMD, joinDates, vstDates]);

  const onCsv = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const ids = [...new Set(String(ev.target.result || '').split(/\r?\n/)
        .map(l => l.split(',')[0].trim().replace(/^"|"$/g, '')).filter(v => v && !/고객|cs_id/i.test(v)))];
      setData(ids.map(id => ({ cs_id: id, cs_nm: '(CSV)', csmr_id: '', cs_mst_tel: '', cs_sms_rcv_yn: '' })));
      resetSel();
      setSearched(true);
      setAlertMsg(`CSV ${ids.length}건 인식. [전체 선택] 후 추가하세요.`);
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  // ── 선택 ──
  const selectRange = (fromIdx, toIdx) => {
    if (fromIdx < 0 || toIdx < 0) return;
    const [lo, hi] = fromIdx <= toIdx ? [fromIdx, toIdx] : [toIdx, fromIdx];
    const next = new Set();
    for (let i = lo; i <= hi && i < data.length; i += 1) next.add(rowKey(data[i]));
    setSelectedIds(next);
  };
  const handleRowMouseDown = (e, idx, row) => {
    if (e.button !== 0) return;
    if (e.ctrlKey || e.metaKey) {
      setSelectedIds(prev => { const n = new Set(prev); const k = rowKey(row); n.has(k) ? n.delete(k) : n.add(k); return n; });
      setAnchorIdx(idx); return;
    }
    if (e.shiftKey && anchorIdx >= 0) { e.preventDefault(); selectRange(anchorIdx, idx); return; }
    e.preventDefault();
    setSelectedIds(new Set([rowKey(row)]));
    setAnchorIdx(idx); dragStartIdxRef.current = idx; isDraggingRef.current = true;
  };
  const handleRowMouseEnter = (idx) => {
    if (!isDraggingRef.current) return;
    if (dragStartIdxRef.current < 0) return;
    selectRange(dragStartIdxRef.current, idx);
  };
  const selectAll = () => setSelectedIds(new Set(data.map(rowKey)));
  const selectedRows = useMemo(() => data.filter(r => selectedIds.has(rowKey(r))), [data, selectedIds]);
  const addedSet = useMemo(() => new Set(addedIds || []), [addedIds]);   // 이미 담긴 고객ID

  // 부모 onAddMany가 {added, dup}(또는 숫자)을 반환하면 실제 추가/중복 건수 표시
  const showFlash = (msg) => {
    setFlash(msg);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(''), 1800);
  };
  const doAdd = (rows) => {
    if (!rows?.length) return;
    const res = onAddMany?.(rows);
    const added = typeof res === 'number' ? res : (res && typeof res === 'object' ? res.added : rows.length);
    const dup = (res && typeof res === 'object' && res.dup != null) ? res.dup : Math.max(0, rows.length - (added ?? 0));
    showFlash(`✓ ${numFmt(added ?? rows.length)}명 담음${dup ? ` · 중복 ${numFmt(dup)} 제외` : ''}`);
  };

  const handleAddSelected = () => {
    if (selectedRows.length === 0) { setAlertMsg('추가할 고객을 선택하세요.'); return; }
    doAdd(selectedRows);
    resetSel();
  };

  if (!show) return null;

  return (
    <div style={dialogStyle} role="dialog" aria-label="고객 조회">
      <div style={headerStyle}>
        <span style={{ fontSize: 13, fontWeight: 700 }}>👤 고객 조회</span>
        <span style={{ fontSize: 11, color: '#9ca3af', marginLeft: 10 }}>클릭·드래그/Ctrl·Shift 선택 · 더블클릭 즉시 추가</span>
        <div style={{ flex: 1 }} />
        <button type="button" onClick={onClose} style={closeBtnStyle} title="닫기">×</button>
      </div>

      {/* 모드 */}
      <div style={{ display: 'flex', gap: 6, padding: '8px 14px 0' }}>
        {[['filter', '조건검색'], ['csv', 'CSV']].map(([k, lb]) => (
          <button key={k} type="button" onClick={() => { setMode(k); setData([]); setSearched(false); resetSel(); }}
            style={{ ...modeBtn, ...(mode === k ? modeBtnOn : {}) }}>{lb}</button>
        ))}
      </div>

      {/* 필터바 */}
      <div style={filterBarStyle}>
        {mode === 'filter' && (
          <div style={{ width: '100%' }}>
            {/* 상단: 등급/가입유형/SMS/고객명/전화 + (우상단)조회·초기화 */}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <Lbl t="고객등급"><select value={flt.csmr_id} onChange={e => setF('csmr_id', e.target.value)} style={{ ...selStyle, minWidth: 120 }}>
                <option value="">전체</option>{grades.map(g => <option key={g.csmr_id} value={g.csmr_id}>{g.csmr_nm}</option>)}
              </select></Lbl>
              <span style={lblSpanStyle}>가입유형</span>
              <div className="toolbar-radio-group">
                {[['A', '전체'], ['Y', '가입'], ['N', '탈퇴']].map(([v, l]) => (
                  <label key={v}><input type="radio" name="cstatus" checked={flt.status === v} onChange={() => setF('status', v)} /><span>{l}</span></label>
                ))}
              </div>
              <Chk on={flt.consent_only} set={v => setF('consent_only', v)} t="SMS 수신" />
              <ClearableInput value={flt.kw_nm} onChange={e => setF('kw_nm', e.target.value)} onClear={() => setF('kw_nm', '')}
                onKeyDown={e => { if (e.key === 'Enter') doSearch(); }} placeholder="고객명" className="placeholder-faint" style={{ ...selStyle, width: 110 }} />
              <ClearableInput value={flt.kw_tel} onChange={e => setF('kw_tel', e.target.value)} onClear={() => setF('kw_tel', '')}
                onKeyDown={e => { if (e.key === 'Enter') doSearch(); }} placeholder="전화번호" className="placeholder-faint" style={{ ...selStyle, width: 120 }} />
              <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                <button type="button" onClick={doSearch} style={searchBtnStyle}>🔍 조회</button>
                <button type="button" onClick={resetFilter} style={resetBtnStyle}>초기화</button>
              </div>
            </div>

            {/* 조건: 좌(숫자범위) / 우(날짜) 2열 — 항상 표시, 체크 시 활성 */}
            <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <CondRange on={flt.amt_on} setOn={v => setF('amt_on', v)} t="매출금액" fm={flt.amt_fm} to={flt.amt_to} setFm={v => setF('amt_fm', v)} setTo={v => setF('amt_to', v)} />
                <CondRange on={flt.pnt_on} setOn={v => setF('pnt_on', v)} t="유효포인트" fm={flt.pnt_fm} to={flt.pnt_to} setFm={v => setF('pnt_fm', v)} setTo={v => setF('pnt_to', v)} />
                <CondRange on={flt.cnt_on} setOn={v => setF('cnt_on', v)} t="방문횟수" fm={flt.cnt_fm} to={flt.cnt_to} setFm={v => setF('cnt_fm', v)} setTo={v => setF('cnt_to', v)} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <CondDate on={flt.vst_on} setOn={v => setF('vst_on', v)} t="최종방문일" dates={vstDates} setDates={setVstDates} />
                <CondDate on={flt.join_on} setOn={v => setF('join_on', v)} t="가입일" dates={joinDates} setDates={setJoinDates} />
                <CondMonthDay on={flt.bir_on} setOn={v => setF('bir_on', v)} t="생일" v={birMD} set={(k, x) => setBirMD(p => ({ ...p, [k]: x }))} />
                <CondMonthDay on={flt.anr_on} setOn={v => setF('anr_on', v)} t="기념일" v={anrMD} set={(k, x) => setAnrMD(p => ({ ...p, [k]: x }))} />
              </div>
            </div>
          </div>
        )}
        {mode === 'csv' && (
          <>
            <span style={{ fontSize: 12, color: '#6b7280' }}>CSV 첫 열 = 고객ID (헤더 자동 제외)</span>
            <input type="file" accept=".csv,text/csv" onChange={onCsv} style={{ fontSize: 12 }} />
          </>
        )}
      </div>

      {/* 그리드 */}
      <div style={gridWrapStyle}>
        <div style={gridHeaderStyle}>
          <div style={{ ...thStyle, width: 44, textAlign: 'center' }}>#</div>
          <div style={{ ...thStyle, width: 90 }}>고객ID</div>
          <div style={{ ...thStyle, flex: 1, minWidth: 100 }}>고객명</div>
          <div style={{ ...thStyle, width: 90 }}>등급</div>
          <div style={{ ...thStyle, width: 120 }}>전화</div>
          <div style={{ ...thStyle, width: 64, textAlign: 'center' }}>SMS</div>
          <div style={{ ...thStyle, width: 96, textAlign: 'right' }}>누적구매</div>
          <div style={{ ...thStyle, width: 60, textAlign: 'right' }}>방문</div>
          <div style={{ ...thStyle, width: 96, textAlign: 'center' }}>최근방문</div>
        </div>
        <div ref={bodyRef} style={gridBodyStyle}>
          {loading && <div style={emptyRowStyle}>불러오는 중…</div>}
          {!loading && data.length === 0 && (
            <div style={emptyRowStyle}>{searched ? '조회 결과가 없습니다.' : '조건 설정 후 조회하세요.'}</div>
          )}
          {!loading && data.length > 0 && (() => {
            const totalH = data.length * ROW_HEIGHT;
            const visibleCount = Math.max(1, Math.ceil(viewportH / ROW_HEIGHT) + OVERSCAN * 2);
            const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
            const endIdx = Math.min(data.length, startIdx + visibleCount);
            const rows = [];
            for (let idx = startIdx; idx < endIdx; idx += 1) {
              const row = data[idx];
              const isSel = selectedIds.has(rowKey(row));
              const isAdded = addedSet.has(row.cs_id);
              rows.push(
                <div key={rowKey(row)}
                  onMouseDown={(e) => handleRowMouseDown(e, idx, row)}
                  onMouseEnter={() => handleRowMouseEnter(idx)}
                  onDoubleClick={() => doAdd([row])}
                  style={{ ...rowStyle, position: 'absolute', top: idx * ROW_HEIGHT, left: 0, right: 0, height: ROW_HEIGHT,
                    background: isSel ? '#dbeafe' : (isAdded ? '#ecfdf5' : (idx % 2 ? '#fafafa' : '#fff')), color: isSel ? '#1d4ed8' : '#111' }}>
                  <div style={{ ...tdStyle, width: 44, textAlign: 'center', color: isAdded ? '#059669' : '#9ca3af', justifyContent: 'center' }}>{isAdded ? '✓' : idx + 1}</div>
                  <div style={{ ...tdStyle, width: 90 }}>{row.cs_id}</div>
                  <div style={{ ...tdStyle, flex: 1, minWidth: 100, fontWeight: 500 }}>
                    {row.cs_nm}{isAdded && <span style={addedBadge}>담김</span>}
                  </div>
                  <div style={{ ...tdStyle, width: 90 }}>{row.csmr_id || ''}</div>
                  <div style={{ ...tdStyle, width: 120 }}>{row.cs_mst_tel || ''}</div>
                  <div style={{ ...tdStyle, width: 64, justifyContent: 'center' }}>{row.cs_sms_rcv_yn === 'Y' ? '✓' : ''}</div>
                  <div style={{ ...tdStyle, width: 96, justifyContent: 'flex-end' }}>{numFmt(row.cs_bsn_amt)}</div>
                  <div style={{ ...tdStyle, width: 60, justifyContent: 'flex-end' }}>{numFmt(row.cs_vst_cnt)}</div>
                  <div style={{ ...tdStyle, width: 96, justifyContent: 'center' }}>{(row.cs_vst_dt || '').slice(0, 10)}</div>
                </div>
              );
            }
            return <div style={{ height: totalH, position: 'relative' }}>{rows}</div>;
          })()}
        </div>
      </div>

      <div style={footerStyle}>
        <div style={{ fontSize: 12, color: '#374151' }}>
          조회 <b>{numFmt(data.length)}</b>건 · 선택 <b style={{ color: '#1976d2' }}>{numFmt(selectedRows.length)}</b>건
          {' · '}담음 <b style={{ color: '#059669' }}>{numFmt(cartCount)}</b>명
        </div>
        {flash && <span style={flashStyle}>{flash}</span>}
        <button type="button" onClick={selectAll} style={resetBtnStyle} disabled={data.length === 0}>전체 선택</button>
        <div style={{ flex: 1 }} />
        <button type="button" style={closeFtBtnStyle} onClick={onClose}>닫기</button>
        <button type="button" style={okBtnStyle} onClick={handleAddSelected} disabled={selectedRows.length === 0}>선택 추가</button>
      </div>

      <AlertDialog show={!!alertMsg} message={alertMsg} type="info" onClose={() => setAlertMsg('')} />
    </div>
  );
};

const Lbl = ({ t, children }) => (
  <label style={lblStyle}><span style={lblSpanStyle}>{t}</span>{children}</label>
);
const Chk = ({ on, set, t }) => (
  <label style={{ ...lblStyle, cursor: 'pointer' }}>
    <input type="checkbox" checked={on} onChange={e => set(e.target.checked)} /><span>{t}</span>
  </label>
);
/* 조건셀: 체크박스+라벨 고정폭, 입력은 항상 표시(미체크 시 비활성) */
const CondHead = ({ on, setOn, t }) => (
  <label style={{ display: 'flex', alignItems: 'center', gap: 5, width: 86, flexShrink: 0, cursor: 'pointer', fontSize: 12, color: '#374151', fontWeight: 600 }}>
    <input type="checkbox" checked={on} onChange={e => setOn(e.target.checked)} />{t}
  </label>
);
const CondRange = ({ on, setOn, t, fm, to, setFm, setTo }) => (
  <div style={condCell}>
    <CondHead on={on} setOn={setOn} t={t} />
    <input type="number" value={fm} disabled={!on} onChange={e => setFm(e.target.value)} style={{ ...numIn, ...(on ? {} : disStyle) }} />
    <span style={{ color: '#9ca3af' }}>~</span>
    <input type="number" value={to} disabled={!on} onChange={e => setTo(e.target.value)} style={{ ...numIn, ...(on ? {} : disStyle) }} />
  </div>
);
const CondDate = ({ on, setOn, t, dates, setDates }) => (
  <div style={condCell}>
    <CondHead on={on} setOn={setOn} t={t} />
    <div style={{ opacity: on ? 1 : 0.4, pointerEvents: on ? 'auto' : 'none', filter: on ? 'none' : 'grayscale(70%)' }}>
      <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} />
    </div>
  </div>
);
/* 생일/기념일: 년도 없이 월-일만 */
const _mdRange = (md) => {
  const y = new Date().getFullYear();
  const wrap = (md.toMM < md.fmMM) || (md.toMM === md.fmMM && md.toDD < md.fmDD);
  return [`${y}-${md.fmMM}-${md.fmDD}`, `${wrap ? y + 1 : y}-${md.toMM}-${md.toDD}`];
};
const MDPick = ({ mm, dd, onMM, onDD, disabled }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
    <select value={mm} disabled={disabled} onChange={e => onMM(e.target.value)} style={{ ...mdSel, ...(disabled ? disStyle : {}) }}>
      {MONTHS.map(m => <option key={m} value={m}>{m}</option>)}
    </select>
    <span style={{ color: '#9ca3af' }}>-</span>
    <select value={dd} disabled={disabled} onChange={e => onDD(e.target.value)} style={{ ...mdSel, ...(disabled ? disStyle : {}) }}>
      {DAYS.map(d => <option key={d} value={d}>{d}</option>)}
    </select>
  </span>
);
const CondMonthDay = ({ on, setOn, t, v, set }) => (
  <div style={condCell}>
    <CondHead on={on} setOn={setOn} t={t} />
    <MDPick mm={v.fmMM} dd={v.fmDD} onMM={x => set('fmMM', x)} onDD={x => set('fmDD', x)} disabled={!on} />
    <span style={{ color: '#9ca3af' }}>~</span>
    <MDPick mm={v.toMM} dd={v.toDD} onMM={x => set('toMM', x)} onDD={x => set('toDD', x)} disabled={!on} />
  </div>
);

const dialogStyle = { position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)',
  width: 'min(1080px, 97vw)', height: 'min(680px, 90vh)', background: '#fff', borderRadius: 10,
  boxShadow: '0 18px 60px rgba(0,0,0,0.3)', display: 'flex', flexDirection: 'column', zIndex: 8500, border: '1px solid #e5e7eb' };
const headerStyle = { display: 'flex', alignItems: 'center', gap: 8, padding: '5px 12px', borderBottom: '1px solid #e5e7eb', background: '#f9fafb', borderRadius: '10px 10px 0 0' };
const closeBtnStyle = { width: 24, height: 24, border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 20, color: '#6b7280', lineHeight: 1 };
const modeBtn = { padding: '5px 16px', fontSize: 12, fontWeight: 600, border: '1px solid #d1d5db', borderRadius: 6, background: '#f3f4f6', color: '#374151', cursor: 'pointer' };
const modeBtnOn = { background: '#1d4ed8', color: '#fff', borderColor: '#1d4ed8' };
const filterBarStyle = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '8px 14px', borderBottom: '1px solid #e5e7eb', background: '#fcfcfd' };
const lblStyle = { display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 };
const lblSpanStyle = { color: '#374151', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 };
const selStyle = { height: 26, fontSize: 12, border: '1px solid #c0c0c0', borderRadius: 3, padding: '0 6px', background: '#fff' };
const condCell = { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 };
const numIn = { height: 26, width: 96, fontSize: 12, border: '1px solid #c0c0c0', borderRadius: 3, padding: '0 6px', textAlign: 'right' };
const mdSel = { height: 26, fontSize: 12, border: '1px solid #c0c0c0', borderRadius: 3, padding: '0 4px', background: '#fff' };
const disStyle = { background: '#f3f4f6', color: '#9ca3af', borderColor: '#e5e7eb' };
const searchBtnStyle = { height: 26, padding: '0 14px', fontSize: 12, fontWeight: 700, border: 'none', background: '#2563eb', color: '#fff', borderRadius: 3, cursor: 'pointer' };
const resetBtnStyle = { height: 26, padding: '0 10px', fontSize: 12, border: '1px solid #d1d5db', background: '#fff', color: '#6b7280', borderRadius: 3, cursor: 'pointer' };
const gridWrapStyle = { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', borderTop: '1px solid #e5e7eb', borderBottom: '1px solid #e5e7eb', background: '#fff' };
const gridHeaderStyle = { display: 'flex', background: '#f3f4f6', borderBottom: '1px solid #d1d5db', fontSize: 12, fontWeight: 700, color: '#374151', userSelect: 'none' };
const thStyle = { padding: '6px 8px', borderRight: '1px solid #e5e7eb', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };
const gridBodyStyle = { flex: 1, minHeight: 0, overflow: 'auto' };
const rowStyle = { display: 'flex', alignItems: 'center', fontSize: 12, borderBottom: '1px solid #f3f4f6', cursor: 'default', userSelect: 'none', boxSizing: 'border-box' };
const tdStyle = { padding: '0 8px', display: 'flex', alignItems: 'center', borderRight: '1px solid #f3f4f6', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', height: '100%' };
const emptyRowStyle = { padding: '50px 20px', textAlign: 'center', color: '#9ca3af', fontSize: 13 };
const footerStyle = { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', background: '#fafafa', borderRadius: '0 0 10px 10px' };
const okBtnStyle = { padding: '7px 22px', fontSize: 13, fontWeight: 700, background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer' };
const flashStyle = { fontSize: 12, fontWeight: 700, color: '#059669', background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 999, padding: '3px 10px', whiteSpace: 'nowrap' };
const addedBadge = { marginLeft: 6, fontSize: 10, fontWeight: 700, color: '#059669', background: '#d1fae5', borderRadius: 4, padding: '1px 5px', verticalAlign: 'middle' };
const closeFtBtnStyle = { padding: '7px 16px', fontSize: 13, fontWeight: 500, background: '#e5e7eb', color: '#374151', border: 'none', borderRadius: 6, cursor: 'pointer' };

export default CustomerSelectDialog;
