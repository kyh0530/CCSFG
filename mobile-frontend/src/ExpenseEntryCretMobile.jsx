/**
 * ExpenseEntryCretMobile – 경상비 등록 (모바일, 매장 사장 입력용)
 *
 * 구조
 *   - 기간(기본: 이번 달 1일~오늘) 조회 → 일자별 내역 목록 + 지출/입금 합계
 *   - [+ 등록] → 전체 화면 입력 폼: 날짜 / 계정 / 내역 / [입출금|합계] / [공급가액|부가세] / [결제수단|증빙]
 *   - 입출금: 계정의 기본값으로 채우고 전표마다 변경. 합계 입력 → 공급가 = 합계÷1.1 (면세는 부가세를 지움)
 *   - 모바일/PC 에서 등록한 내역만 눌러서 수정·삭제. POS 내역은 보기만
 *   - 계정 목록: 매장 전용 계정이 1건이라도 있으면 매장 것, 없으면 브랜드 공통
 *
 * 백엔드 API: /api/expense-entry-cret/* (PC ExpenseEntryCret 과 공유, source='MOBILE')
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import MobileToolbar from './MobileToolbar';
import { BRAND, numFmt, today, monthStart } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';

/* ── 코드표 (PB CubePos d_expense_entry_cret) ── */
const CRG_OPTIONS = [
  { value: 'C', label: '현금' },
  { value: 'D', label: '카드' },
  { value: 'H', label: '체크카드' },
  { value: 'O', label: '계좌이체' },
  { value: 'P', label: '상품권' },
  { value: 'X', label: '기타' },
];
const BIZ_OPTIONS = [
  { value: 'B', label: '영수증' },
  { value: 'T', label: '세금계산서' },
  { value: 'F', label: '계산서' },
  { value: 'A', label: '지출증빙' },
];
const BIZ_NEED_TRD = ['T', 'F', 'A'];
const CRG_LABEL = Object.fromEntries(CRG_OPTIONS.map(o => [o.value, o.label]));
const BIZ_LABEL = Object.fromEntries(BIZ_OPTIONS.map(o => [o.value, o.label]));
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const MEMO_MAX = 100;

const dayLabel = (ymd) => {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  const w = WEEK[new Date(y, m - 1, d).getDay()];
  return `${m}월 ${d}일 (${w})`;
};
const onlyDigits = (s) => String(s ?? '').replace(/[^0-9]/g, '');
/* 합계 → 공급가 = 합계 ÷ 1.1(반올림), 부가세 = 합계 − 공급가 (PC 와 동일, 증빙과 무관)
   면세(인건비·보험료·면세 식자재 등)는 사용자가 부가세를 0으로 지운다 */
const autoTax = (total) => {
  const t = Number(total) || 0;
  return t - Math.round(t / 1.1);
};
const DPS_OPTIONS = [
  { value: 'N', label: '지출' },
  { value: 'Y', label: '입금' },
];
const fmtBizNo = (s) => {
  const d = onlyDigits(s).slice(0, 10);
  if (d.length <= 3) return d;
  if (d.length <= 5) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}`;
};

const EMPTY_FORM = {
  _isNew: true, _orig_bsn_dt: '', eps_no: null,
  bsn_dt: '', eps_id: '', dps: 'N', epse_crg_st: 'C', epse_st: 'G', epse_biz_st: 'B',
  total: 0, tax: 0, taxAuto: true,
  epse_trd_nm: '', epse_trd_biz_no: '', memo: '',
};

const ExpenseEntryCretMobile = ({ user, onBack, onMenuOpen }) => {
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ fromDate: monthStart(), toDate: today() });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: 'confirm', onOk: null });

  const [rows, setRows] = useState([]);
  const [epsOptions, setEpsOptions] = useState([]);
  const [epsScope, setEpsScope] = useState('');
  const [form, setForm] = useState(null);        // null = 폼 닫힘

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const isShopSelected = !!filters.shop_id && filters.shop_id !== 'ALL';
  const baseParams = useMemo(() => ({
    h_id: filters.h_id || user?.h_id || '', s_id: filters.s_id || '', shop_id: filters.shop_id,
  }), [filters, user]);

  /* ── 조회 (내역 + 계정 목록 병렬) ── */
  const doSearch = useCallback(async () => {
    if (!baseParams.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!isShopSelected) { showMsg('매장을 선택하세요.', 'warning'); return; }

    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };

    setLoading(true);
    try {
      const [list, epsRes] = await Promise.all([
        apiFetchRaw('/api/expense-entry-cret/list',
          { ...baseParams, fm_dt: dates.fromDate, to_dt: dates.toDate }, opts),
        apiFetchRaw('/api/expense-entry-cret/eps-options', baseParams, opts),
      ]);
      setRows(list || []);
      setEpsOptions(epsRes?.list || []);
      setEpsScope(epsRes?.scope || '');
      setSearched(true);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      if (ctrlRef.current === ctrl) setLoading(false);
    }
  }, [baseParams, dates, isShopSelected]);

  /* 매장이 정해져 있으면 진입·매장 변경 시 바로 조회 (사장님은 조회 버튼 없이 바로 목록) */
  useEffect(() => {
    if (filters.s_id && isShopSelected) doSearch();
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 합계·일자별 그룹 ── */
  const summary = useMemo(() => {
    let out = 0, inn = 0;
    rows.forEach(r => {
      const v = Number(r.epse_real_amt) || 0;
      if (r.epse_dps_yn === 'Y') inn += v; else out += v;
    });
    return { out, inn, cnt: rows.length };
  }, [rows]);

  const groups = useMemo(() => {
    const map = new Map();
    rows.forEach(r => {
      if (!map.has(r.bsn_dt)) map.set(r.bsn_dt, []);
      map.get(r.bsn_dt).push(r);
    });
    return [...map.entries()].map(([dt, list]) => ({
      dt, list,
      out: list.filter(r => r.epse_dps_yn !== 'Y').reduce((s, r) => s + (Number(r.epse_real_amt) || 0), 0),
    }));
  }, [rows]);

  /* 계정 select: 분류별 묶음 */
  const epsGroups = useMemo(() => {
    const map = new Map();
    epsOptions.forEach(o => {
      const k = o.epsmr_nm || '기타';
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(o);
    });
    return [...map.entries()];
  }, [epsOptions]);
  const epsMap = useMemo(() => Object.fromEntries(epsOptions.map(o => [o.eps_id, o])), [epsOptions]);

  /* ── 폼 열기 ── */
  const openNew = useCallback(() => {
    if (!searched) { showMsg('먼저 [조회]로 매장을 불러오세요.', 'warning'); return; }
    if (!epsOptions.length) {
      showMsg('사용할 수 있는 입출금 계정이 없습니다.\n본사 또는 PC [입출금 계정 등록]에서 계정을 먼저 등록하세요.', 'warning');
      return;
    }
    setForm({ ...EMPTY_FORM, bsn_dt: today() });
  }, [searched, epsOptions.length]);

  const openEdit = useCallback((r) => {
    if (r.editable !== 'Y') {
      showMsg('POS에서 등록한 내역은 휴대폰에서 수정할 수 없습니다.');
      return;
    }
    const tax = Number(r.epse_tax_amt) || 0;
    setForm({
      _isNew: false, _orig_bsn_dt: r.bsn_dt, eps_no: r.eps_no,
      bsn_dt: r.bsn_dt, eps_id: r.eps_id, _eps_nm: r.eps_nm, dps: r.epse_dps_yn === 'Y' ? 'Y' : 'N',
      epse_crg_st: r.epse_crg_st || 'C', epse_st: r.epse_st || 'G', epse_biz_st: r.epse_biz_st || 'B',
      total: Number(r.epse_real_amt) || 0, tax, taxAuto: false,
      epse_trd_nm: r.epse_trd_nm || '', epse_trd_biz_no: r.epse_trd_biz_no || '', memo: r.memo || '',
    });
  }, []);

  /* ── 폼 입력 ── */
  const setField = useCallback((key, val) => {
    setForm(prev => {
      if (!prev) return prev;
      const next = { ...prev, [key]: val };
      // 합계 입력 → 부가세 자동 (PC 와 같이 합계를 고칠 때마다 다시 나눔)
      if (key === 'total') { next.tax = autoTax(val); next.taxAuto = true; }
      // 부가세를 고치면(면세면 0) 합계는 그대로, 공급가만 따라감
      if (key === 'tax') next.taxAuto = false;
      // 공급가액을 고치면 합계는 그대로, 부가세 = 합계 − 공급가 (공급가는 따로 저장하지 않고 합계−부가세로 계산)
      if (key === 'sup') {
        next.tax = (Number(next.total) || 0) - (Number(val) || 0);
        next.taxAuto = false;
        delete next.sup;
      }
      return next;
    });
  }, []);

  const showTax = !!form;
  const needTrd = !!form && BIZ_NEED_TRD.includes(form.epse_biz_st);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    if (!form) return;
    const total = Number(form.total) || 0;
    const tax = showTax ? (Number(form.tax) || 0) : 0;
    if (!form.bsn_dt) { showMsg('날짜를 선택하세요.', 'warning'); return; }
    if (!form.eps_id) { showMsg('계정을 선택하세요.', 'warning'); return; }
    if (total <= 0) { showMsg('금액을 입력하세요.', 'warning'); return; }
    if (tax < 0 || tax > total) { showMsg('공급가액·부가세는 합계 금액보다 클 수 없습니다.', 'warning'); return; }
    if (needTrd) {
      if (!form.epse_trd_nm.trim()) { showMsg('거래처명을 입력하세요.', 'warning'); return; }
      if (onlyDigits(form.epse_trd_biz_no).length !== 10) { showMsg('사업자번호 10자리를 입력하세요.', 'warning'); return; }
    }
    if (form.epse_biz_st === 'T' && tax <= 0) { showMsg('세금계산서는 부가세를 입력하세요.', 'warning'); return; }

    const nm = epsMap[form.eps_id]?.eps_nm || form._eps_nm || '';
    const dpsLabel = form.dps === 'Y' ? '입금' : '지출';
    setConfirmDlg({
      show: true, type: 'confirm',
      message: `${form.bsn_dt} ${nm} (${dpsLabel})\n${numFmt(total)}원을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const row = {
            _isNew: form._isNew, _orig_bsn_dt: form._orig_bsn_dt || null,
            bsn_dt: form.bsn_dt, eps_no: form.eps_no, eps_id: form.eps_id, epse_dps_yn: form.dps,
            epse_crg_st: form.epse_crg_st, epse_st: form.epse_st || 'G', epse_biz_st: form.epse_biz_st,
            epse_amt: total - tax, epse_tax_amt: tax,
            epse_trd_nm: needTrd ? form.epse_trd_nm.trim() : '',
            epse_trd_biz_no: needTrd ? form.epse_trd_biz_no : '',
            memo: form.memo.trim(),
          };
          await apiFetchRaw('/api/expense-entry-cret/save', null, {
            method: 'POST',
            body: JSON.stringify({ ...baseParams, source: 'MOBILE', rows: [row] }),
          });
          setForm(null);
          showMsg('저장했습니다.', 'success');
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [form, showTax, needTrd, epsMap, baseParams, doSearch]);

  /* ── 삭제 ── */
  const doDelete = useCallback(() => {
    if (!form || form._isNew) return;
    setConfirmDlg({
      show: true, type: 'error',
      message: '이 내역을 삭제하시겠습니까?',
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          await apiFetchRaw('/api/expense-entry-cret/delete', null, {
            method: 'POST',
            body: JSON.stringify({ ...baseParams, keys: [{ bsn_dt: form._orig_bsn_dt, eps_no: form.eps_no }] }),
          });
          setForm(null);
          showMsg('삭제했습니다.', 'success');
          doSearch();
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [form, baseParams, doSearch]);

  const selectedEps = form ? epsMap[form.eps_id] : null;
  const formEpsMissing = !!form && !!form.eps_id && !selectedEps;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', position: 'relative',
                  background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>
      <MobileToolbar
        user={user} title="입출금 등록" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="range" dates={dates} onDateChange={setDates}
        buttons={{ search: true }}
      />

      {/* ── 합계 카드 ── */}
      <div style={st.summary}>
        <div>
          <div style={{ fontSize: 11, color: '#6b7280' }}>{dates.fromDate} ~ {dates.toDate} 지출</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#dc2626', marginTop: 2 }}>{numFmt(summary.out)}원</div>
        </div>
        <div style={{ textAlign: 'right', fontSize: 12, color: '#6b7280', lineHeight: '18px' }}>
          <div>입금 <b style={{ color: '#2563eb' }}>{numFmt(summary.inn)}</b>원</div>
          <div>{summary.cnt}건{searched && epsScope ? ` · ${epsScope === 'SHOP' ? '매장 전용 계정' : '브랜드 공통 계정'}` : ''}</div>
        </div>
      </div>

      {/* ── 목록 ── */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '0 12px', WebkitOverflowScrolling: 'touch' }}>
        {!searched ? (
          <div style={st.emptyMsg}>매장을 선택하고 조회하세요.</div>
        ) : rows.length === 0 ? (
          <div style={st.emptyMsg}>이 기간에 등록한 입출금 내역이 없습니다.<br />아래 [+ 등록]을 눌러 입력하세요.</div>
        ) : groups.map(g => (
          <div key={g.dt} style={{ marginBottom: 10 }}>
            <div style={st.dayHead}>
              <span>{dayLabel(g.dt)}</span>
              {g.out > 0 && <span style={{ color: '#dc2626' }}>{numFmt(g.out)}원</span>}
            </div>
            {g.list.map(r => {
              const isIn = r.epse_dps_yn === 'Y';
              const sub = [CRG_LABEL[r.epse_crg_st], r.epse_biz_st && r.epse_biz_st !== 'B' ? BIZ_LABEL[r.epse_biz_st] : '',
                           r.epse_trd_nm, r.memo].filter(Boolean).join(' · ');
              return (
                <div key={`${r.bsn_dt}-${r.eps_no}`} style={st.card} onClick={() => openEdit(r)}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontWeight: 700, fontSize: 14, color: '#1f2937' }}>{r.eps_nm || r.eps_id}</span>
                      {r.epsmr_nm && <span style={st.tag}>{r.epsmr_nm}</span>}
                      {r.src === 'POS' && <span style={{ ...st.tag, background: '#f3f4f6', color: '#9ca3af' }}>POS</span>}
                    </div>
                    {sub && <div style={st.sub}>{sub}</div>}
                  </div>
                  <div style={{ fontWeight: 800, fontSize: 15, whiteSpace: 'nowrap',
                                color: isIn ? '#2563eb' : '#1f2937' }}>
                    {isIn ? '+' : ''}{numFmt(r.epse_real_amt)}원
                  </div>
                </div>
              );
            })}
          </div>
        ))}
        <div style={{ height: 'calc(80px + env(safe-area-inset-bottom))' }} />
      </div>

      {/* ── 등록 버튼 ── */}
      {searched && (
        <button type="button" onClick={openNew} style={st.fab}>+ 등록</button>
      )}

      {/* ── 입력 폼 (전체 화면) ── */}
      {form && (
        <div style={st.sheet}>
          <div style={st.sheetHead}>
            <button type="button" onClick={() => setForm(null)} style={st.headBtn}>✕</button>
            <div style={{ fontSize: 16, fontWeight: 700 }}>{form._isNew ? '입출금 등록' : '입출금 수정'}</div>
            {form._isNew ? <span style={{ width: 36 }} /> : (
              <button type="button" onClick={doDelete} style={st.trashBtn} aria-label="삭제" title="삭제">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                     strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 6h18" />
                  <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                  <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                  <path d="M10 11v6" />
                  <path d="M14 11v6" />
                </svg>
              </button>
            )}
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: '12px 16px', WebkitOverflowScrolling: 'touch' }}>
            <label style={st.label}>날짜</label>
            <input type="date" value={form.bsn_dt} onChange={e => setField('bsn_dt', e.target.value)} style={st.input} />

            <label style={st.label}>계정</label>
            <div style={{ position: 'relative' }}>
              <select value={form.eps_id}
                onChange={e => {
                  const v = e.target.value;
                  // 계정을 고르면 그 계정의 기본 입출금으로 채움 (아래에서 자유롭게 변경)
                  setForm(prev => (prev ? { ...prev, eps_id: v, dps: epsMap[v]?.eps_dps_yn === 'Y' ? 'Y' : (epsMap[v] ? 'N' : prev.dps) } : prev));
                }}
                style={{ ...st.input, ...st.selectBox, color: form.eps_id ? '#111827' : '#9ca3af' }}>
                <option value="">계정을 선택하세요</option>
                {formEpsMissing && <option value={form.eps_id}>{form._eps_nm || form.eps_id} (미사용)</option>}
                {epsGroups.map(([grp, list]) => (
                  <optgroup key={grp} label={grp}>
                    {list.map(o => <option key={o.eps_id} value={o.eps_id}>{o.eps_nm}</option>)}
                  </optgroup>
                ))}
              </select>
              <span style={st.selectArrow}>▼</span>
            </div>
            {selectedEps?.memo && <div style={st.hint}>{selectedEps.memo}</div>}

            <label style={st.label}>내역 <span style={{ color: '#9ca3af', fontWeight: 400 }}>({form.memo.length}/{MEMO_MAX})</span></label>
            <textarea value={form.memo} maxLength={MEMO_MAX} rows={2}
              onChange={e => setField('memo', e.target.value)}
              placeholder="예: 8월분 전기요금" style={{ ...st.input, height: 'auto', padding: 10, resize: 'none' }} />

            {/* 입출금 | 합계 금액 */}
            <div style={st.row}>
              <div style={{ flexShrink: 0 }}>
                <label style={st.label}>입출금</label>
                <div style={st.seg}>
                  {DPS_OPTIONS.map(o => (
                    <button type="button" key={o.value} onClick={() => setField('dps', o.value)}
                      style={form.dps === o.value
                        ? { ...st.segBtn, ...st.segOn, background: o.value === 'Y' ? '#2563eb' : '#ef4444' }
                        : st.segBtn}>{o.label}</button>
                  ))}
                </div>
              </div>
              <div style={st.col}>
                <label style={st.label}>합계 금액</label>
                <div style={{ position: 'relative' }}>
                  <input type="text" inputMode="numeric" pattern="[0-9]*"
                    value={form.total ? numFmt(form.total) : ''}
                    onChange={e => setField('total', Number(onlyDigits(e.target.value).slice(0, 10)) || 0)}
                    placeholder="0"
                    style={{ ...st.input, fontSize: 20, fontWeight: 800, textAlign: 'right', paddingRight: 32 }} />
                  <span style={st.won}>원</span>
                </div>
              </div>
            </div>

            {/* 공급가액 | 부가세 — 합계는 고정, 한쪽을 고치면 다른 쪽이 맞춰짐 */}
            {showTax && (
              <>
                <div style={st.row}>
                  <div style={st.col}>
                    <label style={st.label}>공급가액</label>
                    <input type="text" inputMode="numeric" pattern="[0-9]*"
                      value={form.total ? numFmt((Number(form.total) || 0) - (Number(form.tax) || 0)) : ''}
                      onChange={e => setField('sup', Number(onlyDigits(e.target.value).slice(0, 10)) || 0)}
                      placeholder="0" style={{ ...st.input, textAlign: 'right' }} />
                  </div>
                  <div style={st.col}>
                    <label style={st.label}>부가세 {form.taxAuto && <span style={st.auto}>자동</span>}</label>
                    <input type="text" inputMode="numeric" pattern="[0-9]*"
                      value={form.tax ? numFmt(form.tax) : ''}
                      onChange={e => setField('tax', Number(onlyDigits(e.target.value).slice(0, 10)) || 0)}
                      placeholder="0" style={{ ...st.input, textAlign: 'right' }} />
                  </div>
                </div>
                <div style={{ ...st.hint, color: '#b45309' }}>합계 ÷ 1.1 로 자동 계산 · 면세(인건비·보험료 등)는 부가세를 지우세요</div>
              </>
            )}

            {/* 결제수단 | 증빙 */}
            <div style={st.row}>
              <div style={st.col}>
                <label style={st.label}>결제수단</label>
                <div style={{ position: 'relative' }}>
                  <select value={form.epse_crg_st} onChange={e => setField('epse_crg_st', e.target.value)}
                    style={{ ...st.input, ...st.selectBox }}>
                    {CRG_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  <span style={st.selectArrow}>▼</span>
                </div>
              </div>
              <div style={st.col}>
                <label style={st.label}>증빙</label>
                <div style={{ position: 'relative' }}>
                  <select value={form.epse_biz_st} onChange={e => setField('epse_biz_st', e.target.value)}
                    style={{ ...st.input, ...st.selectBox }}>
                    {BIZ_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  <span style={st.selectArrow}>▼</span>
                </div>
              </div>
            </div>

            {/* 세금계산서·계산서·지출증빙: 거래처명 | 사업자번호 */}
            {needTrd && (
              <div style={st.row}>
                <div style={st.col}>
                  <label style={st.label}>거래처명</label>
                  <input type="text" value={form.epse_trd_nm} maxLength={25}
                    onChange={e => setField('epse_trd_nm', e.target.value)}
                    placeholder="상호" style={st.input} />
                </div>
                <div style={st.col}>
                  <label style={st.label}>사업자번호</label>
                  <input type="text" inputMode="numeric" value={fmtBizNo(form.epse_trd_biz_no)}
                    onChange={e => setField('epse_trd_biz_no', onlyDigits(e.target.value).slice(0, 10))}
                    placeholder="000-00-00000" style={st.input} />
                </div>
              </div>
            )}
            <div style={{ height: 16 }} />
          </div>

          <div style={st.sheetFoot}>
            <button type="button" onClick={() => setForm(null)} style={st.closeBtn}>닫기</button>
            <button type="button" onClick={doSave} style={st.saveBtn}>저장</button>
          </div>
        </div>
      )}

      {loading && <div style={st.loadingOverlay}><div style={st.spinner} /><style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style></div>}
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))} />
    </div>
  );
};

export default ExpenseEntryCretMobile;

/* ── 스타일 ── */
const st = {
  summary: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end',
    margin: '10px 12px', padding: '12px 16px', background: '#fff', borderRadius: 12,
    boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  dayHead: {
    display: 'flex', justifyContent: 'space-between', padding: '6px 4px',
    fontSize: 12, fontWeight: 700, color: '#6b7280',
  },
  card: {
    display: 'flex', alignItems: 'center', gap: 10,
    background: '#fff', borderRadius: 12, padding: '12px 14px', marginBottom: 6,
    boxShadow: '0 1px 3px rgba(0,0,0,0.06)', cursor: 'pointer',
  },
  tag: {
    fontSize: 10, fontWeight: 600, padding: '1px 6px', borderRadius: 8,
    background: '#ecfdf5', color: '#047857', whiteSpace: 'nowrap',
  },
  sub: {
    fontSize: 12, color: '#6b7280', marginTop: 3,
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },
  fab: {
    position: 'absolute', right: 16, bottom: 'calc(16px + env(safe-area-inset-bottom))',
    height: 48, padding: '0 22px', borderRadius: 24, border: 'none',
    background: BRAND, color: '#fff', fontSize: 15, fontWeight: 700,
    boxShadow: '0 4px 12px rgba(0,200,150,0.35)', cursor: 'pointer', zIndex: 20,
  },
  sheet: {
    position: 'fixed', inset: 0, zIndex: 200, background: '#f4f6f9',
    display: 'flex', flexDirection: 'column',
  },
  sheetHead: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '10px 12px', paddingTop: 'calc(10px + env(safe-area-inset-top))',
    background: '#fff', borderBottom: '1px solid #e5e7eb', flexShrink: 0,
  },
  headBtn: {
    width: 36, height: 36, border: 'none', background: 'none', fontSize: 20,
    color: '#6b7280', cursor: 'pointer',
  },
  label: { display: 'block', fontSize: 12, fontWeight: 700, color: '#374151', margin: '14px 0 6px' },
  input: {
    width: '100%', height: 44, padding: '0 12px', border: '1px solid #d1d5db',
    borderRadius: 10, fontSize: 15, background: '#fff', boxSizing: 'border-box', color: '#111827',
  },
  won: { position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', fontSize: 15, color: '#6b7280' },
  /* 두 칸을 한 줄에 */
  row: { display: 'flex', gap: 8, alignItems: 'flex-end' },
  col: { flex: 1, minWidth: 0 },
  /* 입출금 세그먼트 (입력칸과 같은 높이) */
  seg: { display: 'flex', height: 44, border: '1px solid #d1d5db', borderRadius: 10, overflow: 'hidden', background: '#fff' },
  segBtn: {
    width: 56, border: 'none', background: '#fff', color: '#374151',
    fontSize: 14, fontWeight: 700, cursor: 'pointer', padding: 0,
  },
  segOn: { color: '#fff' },
  /* 고르는 칸임이 보이도록 기본 화살표를 끄고 ▼ 를 직접 표시 (기종마다 기본 화살표가 없거나 흐림) */
  selectBox: { WebkitAppearance: 'none', MozAppearance: 'none', appearance: 'none', paddingRight: 36, cursor: 'pointer' },
  selectArrow: {
    position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)',
    fontSize: 11, color: '#6b7280', pointerEvents: 'none',
  },
  hint: { fontSize: 11, color: '#6b7280', marginTop: 4 },
  auto: { fontSize: 11, fontWeight: 500, color: '#059669', marginLeft: 4 },
  sheetFoot: {
    display: 'flex', gap: 8, padding: '10px 16px', background: '#fff',
    borderTop: '1px solid #e5e7eb', flexShrink: 0,
    paddingBottom: 'calc(10px + env(safe-area-inset-bottom))',
  },
  trashBtn: {
    width: 36, height: 36, border: 'none', background: 'none', padding: 0,
    color: '#ef4444', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  closeBtn: {
    flex: 1, height: 48, borderRadius: 10, border: '1px solid #d1d5db',
    background: '#fff', color: '#374151', fontSize: 15, fontWeight: 700, cursor: 'pointer',
  },
  saveBtn: {
    flex: 2, height: 48, borderRadius: 10, border: 'none',
    background: BRAND, color: '#fff', fontSize: 15, fontWeight: 700, cursor: 'pointer',
  },
  emptyMsg: { textAlign: 'center', padding: 40, color: '#9ca3af', fontSize: 13, lineHeight: '20px' },
  loadingOverlay: {
    position: 'fixed', inset: 0, background: 'rgba(255,255,255,0.6)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 300,
  },
  spinner: {
    width: 32, height: 32, border: '3px solid #e5e7eb', borderTop: `3px solid ${BRAND}`,
    borderRadius: '50%', animation: 'spin 0.8s linear infinite',
  },
};
