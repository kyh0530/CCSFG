/**
 * 입출금 내역 등록 (ExpenseEntryCret.jsx)
 * PB w_expense_entry_cret(입출금 내역 등록) 변환 — 일자 1건 단위 대신 기간 조회 + 그리드 편집
 *
 * - 매장=전체: 조회 전용 (매장별 합계 확인)
 * - 매장 선택: 신규·수정·삭제. 계정 목록은 매장 전용이 1건이라도 있으면 매장 것, 없으면 브랜드 공통
 * - 입출금: 계정의 기본값으로 채우고 행마다 입금·지출 변경 가능
 * - 금액: 합계 입력 → 공급가 = 합계÷1.1, 부가세 = 나머지 (면세는 사용자가 부가세를 0으로).
 *         공급가·부가세를 고치면 합계는 고정, 둘이 서로 맞춰짐
 * - 비용구분(epse_st)은 화면에서 뺌 (저장값은 기존값 또는 G=일반)
 * - POS에서 올라온 내역·자동 생성 내역은 수정 불가 (webCC 에서 등록한 PC·모바일 내역만 편집)
 * - 저장 검증 (PB ue_save): 계정·금액 필수, 세금계산서·계산서·지출증빙은 거래처명·사업자번호 필수,
 *   세금계산서는 부가세 필수
 * 백엔드 API: /api/expense-entry-cret/* (모바일 ExpenseEntryCretMobile 과 공유)
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import DateRangePicker, { getToday } from './DateRangePicker';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { apiFetchRaw, useAbort } from './fetchUtils';
import { numFmt } from './formatUtils';

const MENU_ID = 'm_expense_entry_cret';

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
const DPS_OPTIONS = [
  { value: 'N', label: '지출' },
  { value: 'Y', label: '입금' },
];
const SRC_COLOR = { PC: '#2563eb', 모바일: '#059669', POS: '#9ca3af' };

/* 합계 입력 → 공급가 = 합계 ÷ 1.1(반올림), 부가세 = 합계 − 공급가 (모바일과 동일, 증빙과 무관)
   면세(인건비·보험료·면세 식자재 등)는 사용자가 부가세를 0으로 지운다 */
const splitVat = (total) => {
  const t = Number(total) || 0;
  const sup = Math.round(t / 1.1);
  return { sup, tax: t - sup };
};

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 16) : '';
const monthStart = () => getToday().slice(0, 8) + '01';

const isRowEditable = (row) => row?._isNew || row?.editable === 'Y';

/** 저장 전 검증 (PB ue_save 와 동일 규칙). 오류 문구 또는 '' */
const validateRow = (r) => {
  const nm = r.eps_nm || '내역';
  if (!r.bsn_dt) return '일자를 입력하세요.';
  if (!r.eps_id) return '계정을 선택하세요.';
  const amt = Number(r.epse_amt) || 0;
  const tax = Number(r.epse_tax_amt) || 0;
  if (amt < 0 || tax < 0) return `[${nm}] 공급가 또는 부가세가 합계보다 큽니다.`;
  if (amt + tax <= 0) return `[${nm}] 합계 금액을 입력하세요.`;
  if (BIZ_NEED_TRD.includes(r.epse_biz_st)) {
    if (!(r.epse_trd_nm || '').trim()) return `[${nm}] 세금계산서·계산서·지출증빙은 거래처명을 입력하세요.`;
    if ((r.epse_trd_biz_no || '').replace(/[^0-9]/g, '').length !== 10) return `[${nm}] 사업자번호 10자리를 입력하세요.`;
  }
  if (r.epse_biz_st === 'T' && tax <= 0) return `[${nm}] 세금계산서는 부가세를 입력하세요.`;
  return '';
};

export default function ExpenseEntryCret({ user, onClose }) {
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);
  useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ fromDate: monthStart(), toDate: getToday() });
  const [keyword, setKeyword] = useState('');
  const [dpsFilter, setDpsFilter] = useState('ALL');

  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = useCallback((msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); }, []);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  const [data, setData] = useState([]);
  const [epsOptions, setEpsOptions] = useState([]);   // 입력 가능한 계정
  const [epsScope, setEpsScope] = useState('');       // SHOP | ALL
  const [selUid, setSelUid] = useState(null);
  const uidRef = useRef(0);

  const isShopSelected = !!filters.shop_id && filters.shop_id !== 'ALL';

  /* ── 계정 드롭다운: 입력 가능 계정 + (목록에만 있는) 미사용·POS 계정 ── */
  const epsMap = useMemo(() => {
    const m = {};
    epsOptions.forEach(o => { m[o.eps_id] = o; });
    return m;
  }, [epsOptions]);
  const epsSelectOptions = useMemo(() => {
    const opts = epsOptions.map(o => ({
      value: o.eps_id,
      label: o.eps_nm,
    }));
    const seen = new Set(opts.map(o => o.value));
    data.forEach(r => {
      if (r.eps_id && !seen.has(r.eps_id)) {
        seen.add(r.eps_id);
        opts.push({ value: r.eps_id, label: `${r.eps_nm || r.eps_id} (미사용)` });
      }
    });
    return opts;
  }, [epsOptions, data]);

  const columns = useMemo(() => {
    const cols = [
      { key: 'bsn_dt',        label: '일자',       width: 100, type: 'date', align: 'center', editable: isRowEditable },
      { key: 'eps_id',        label: '계정',       width: 140, type: 'select', selectArrow: true, options: epsSelectOptions, editable: isRowEditable },
      { key: 'epsmr_nm',      label: '분류',       width: 90 },
      { key: 'epse_dps_yn',   label: '입출금',     width: 75, type: 'select', selectArrow: true, options: DPS_OPTIONS, align: 'center',
        editable: isRowEditable,
        cellStyle: row => ({ color: row?.epse_dps_yn === 'Y' ? '#2563eb' : '#dc2626', fontWeight: 600 }) },
      { key: 'memo',          label: '내역',       width: 260, editable: isRowEditable },
      { key: 'epse_real_amt', label: '합계',       width: 100, type: 'num', editable: isRowEditable,
        headerTip: '[합계]\n실제 낸(받은) 금액을 입력하면 **공급가 = 합계 ÷ 1.1**, **부가세 = 합계 − 공급가**로 자동 계산됩니다.\n'
                 + '{#fbbf24}면세(인건비·보험료·면세 식자재 등)는 부가세를 0으로 지우세요.{/}\n'
                 + '공급가·부가세를 고치면 **합계는 그대로** 두고 나머지 하나가 맞춰집니다.',
        cellStyle: () => ({ fontWeight: 700 }) },
      { key: 'epse_amt',      label: '공급가',     width: 95, type: 'num', editable: isRowEditable },
      { key: 'epse_tax_amt',  label: '부가세',     width: 80, type: 'num', editable: isRowEditable },
      { key: 'epse_crg_st',   label: '결제',       width: 85, type: 'select', selectArrow: true, options: CRG_OPTIONS, align: 'center', editable: isRowEditable },
      { key: 'epse_biz_st',   label: '증빙',       width: 95, type: 'select', selectArrow: true, options: BIZ_OPTIONS, align: 'center', editable: isRowEditable },
      { key: 'epse_trd_nm',   label: '거래처명',   width: 120, editable: isRowEditable },
      { key: 'epse_trd_biz_no', label: '사업자번호', width: 105, align: 'center', editable: isRowEditable },
      { key: 'src',           label: '등록처',     width: 60, align: 'center',
        cellStyle: row => ({ color: SRC_COLOR[row?.src] || '#6b7280', fontWeight: 600 }) },
      { key: 'cret_usrid',    label: '등록ID',     width: 80 },
      { key: 'cret_dt',       label: '등록일',     width: 115, align: 'center', format: dtFmt },
    ];
    if (!isShopSelected) {
      cols.unshift({ key: 'shop_nm', label: '매장', width: 120 });
    }
    return cols;
  }, [epsSelectOptions, isShopSelected]);

  /* ── 프론트 필터 ── */
  const filteredData = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return data.filter(r => {
      if (dpsFilter !== 'ALL' && (r.epse_dps_yn || 'N') !== dpsFilter) return false;
      if (kw) {
        const hay = `${r.eps_nm || ''} ${r.epsmr_nm || ''} ${r.epse_trd_nm || ''} ${r.memo || ''} ${r.shop_nm || ''}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [data, keyword, dpsFilter]);
  const filteredRef = useRef([]);
  filteredRef.current = filteredData;

  const summary = useMemo(() => {
    let out = 0, inn = 0;
    filteredData.forEach(r => {
      const v = Number(r.epse_real_amt) || 0;
      if (r.epse_dps_yn === 'Y') inn += v; else out += v;
    });
    return { out, inn, cnt: filteredData.length };
  }, [filteredData]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }

    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };
    const base = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL' };

    setLoading(true);
    try {
      const [rows, epsRes] = await Promise.all([
        apiFetchRaw('/api/expense-entry-cret/list', {
          ...base, b_id: filters.b_id || '', fm_dt: dates.fromDate, to_dt: dates.toDate,
        }, opts),
        isShopSelected
          ? apiFetchRaw('/api/expense-entry-cret/eps-options', base, opts)
          : Promise.resolve({ scope: '', list: [] }),
      ]);
      setData((rows || []).map(r => ({ ...r, _uid: ++uidRef.current, _orig_bsn_dt: r.bsn_dt })));
      setEpsOptions(epsRes?.list || []);
      setEpsScope(epsRes?.scope || '');
      setSelUid(null);
      setSearched(true);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      if (searchCtrlRef.current === ctrl) setLoading(false);
    }
  }, [filters, dates, isShopSelected, showMsg]);

  /* 브랜드·매장 변경 시 자동 조회 */
  useEffect(() => {
    if (filters.s_id) doSearch();
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 셀 변경 ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value || !isRowEditable(target)) return;
    setData(prev => prev.map(r => {
      if (r._uid !== target._uid) return r;
      const upd = { ...r, [key]: value, _dirty: true };
      const total = Number(upd.epse_real_amt) || 0;
      if (key === 'eps_id') {
        // 계정을 고르면 그 계정의 기본 입출금으로 채움 (이후 행에서 자유롭게 변경)
        const o = epsMap[value];
        if (o) {
          upd.eps_nm = o.eps_nm;
          upd.epsmr_nm = o.epsmr_nm;
          upd.epse_dps_yn = o.eps_dps_yn || 'N';
        }
      }
      // 합계 입력 → 공급가·부가세 자동 (÷1.1)
      if (key === 'epse_real_amt') {
        const { sup, tax } = splitVat(total);
        upd.epse_real_amt = total;
        upd.epse_amt = sup;
        upd.epse_tax_amt = tax;
      }
      // 합계는 고정: 공급가·부가세 중 하나를 고치면 나머지 하나만 맞춰짐
      if (key === 'epse_amt') upd.epse_tax_amt = total - (Number(value) || 0);
      if (key === 'epse_tax_amt') upd.epse_amt = total - (Number(value) || 0);
      return upd;
    }));
  }, [epsMap]);

  /* ── 신규 ── */
  const doNew = useCallback(() => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!isShopSelected) { showMsg('매장을 선택하세요.', 'warning'); return; }
    if (!searched) { showMsg('먼저 조회하세요.', 'warning'); return; }
    if (!epsOptions.length) {
      showMsg('사용할 수 있는 입출금 계정이 없습니다. [입출금 계정 등록]에서 계정을 먼저 등록하세요.', 'warning');
      return;
    }
    const today = getToday();
    const bsnDt = today >= dates.fromDate && today <= dates.toDate ? today : dates.toDate;
    const uid = ++uidRef.current;
    setKeyword('');
    setDpsFilter('ALL');
    setData(prev => [{
      _uid: uid, _isNew: true, _dirty: true,
      shop_id: filters.shop_id, bsn_dt: bsnDt, eps_no: null,
      eps_id: '', eps_nm: '', epsmr_nm: '', epse_dps_yn: 'N',
      epse_crg_st: 'C', epse_st: 'G', epse_biz_st: 'B',
      epse_amt: 0, epse_tax_amt: 0, epse_real_amt: 0,
      epse_trd_nm: '', epse_trd_biz_no: '', memo: '',
      src: 'PC', editable: 'Y',
    }, ...prev]);
    setSelUid(uid);
  }, [filters, isShopSelected, searched, epsOptions.length, dates, showMsg]);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    if (!isShopSelected) { showMsg('매장을 선택하세요.', 'warning'); return; }
    const dirty = data.filter(r => r._dirty && isRowEditable(r));
    if (!dirty.length) { showMsg('수정된 데이터가 없습니다.'); return; }
    for (const r of dirty) {
      const err = validateRow(r);
      if (err) { setSelUid(r._uid); showMsg(err, 'warning'); return; }
    }

    setConfirmDlg({
      show: true,
      message: `${dirty.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const rows = dirty.map(r => ({
            _isNew: !!r._isNew, _orig_bsn_dt: r._orig_bsn_dt || null,
            bsn_dt: r.bsn_dt, eps_no: r.eps_no, eps_id: r.eps_id, epse_dps_yn: r.epse_dps_yn || 'N',
            epse_crg_st: r.epse_crg_st, epse_st: r.epse_st || 'G', epse_biz_st: r.epse_biz_st,
            epse_amt: Number(r.epse_amt) || 0, epse_tax_amt: Number(r.epse_tax_amt) || 0,
            epse_trd_nm: r.epse_trd_nm || '', epse_trd_biz_no: r.epse_trd_biz_no || '',
            memo: r.memo || '',
          }));
          const res = await apiFetch('/api/expense-entry-cret/save', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
              source: 'WEBCC', rows,
            }),
          });
          if (!res) return;
          showMsg(`저장 완료: 신규 ${res.inserted}건 · 수정 ${res.updated}건`, 'success');
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [data, filters, isShopSelected, apiFetch, showMsg, doSearch]);

  /* ── 삭제 ── */
  const doDelete = useCallback(() => {
    const target = data.find(r => r._uid === selUid);
    if (!target) { showMsg('삭제할 행을 선택하세요.', 'warning'); return; }
    if (target._isNew) {
      setData(prev => prev.filter(r => r._uid !== target._uid));
      setSelUid(null);
      return;
    }
    if (!isRowEditable(target)) {
      showMsg('POS에서 등록했거나 자동 생성된 내역은 삭제할 수 없습니다.', 'warning');
      return;
    }
    setConfirmDlg({
      show: true,
      type: 'error',
      message: `${target.bsn_dt} [${target.eps_nm || ''}] ${numFmt(target.epse_real_amt)}원\n내역을 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetch('/api/expense-entry-cret/delete', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
              keys: [{ bsn_dt: target._orig_bsn_dt || target.bsn_dt, eps_no: target.eps_no }],
            }),
          });
          if (!res) return;
          showMsg('삭제 완료', 'success');
          doSearch();
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [data, selUid, filters, apiFetch, showMsg, doSearch]);

  const onButton = useCallback((action) => {
    switch (action) {
      case 'new':    doNew(); break;
      case 'search': doSearch(); break;
      case 'delete': doDelete(); break;
      case 'save':   doSave(); break;
      case 'close':  onClose?.(); break;
      default: break;
    }
  }, [doNew, doSearch, doDelete, doSave, onClose]);

  const selectedIdx = useMemo(
    () => filteredData.findIndex(r => r._uid === selUid),
    [filteredData, selUid],
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: isShopSelected, search: true, delete: isShopSelected, save: isShopSelected, close: true }}
          onButton={onButton}
        >
          <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" />
          <span className="filter-label">입출금</span>
          <select value={dpsFilter} onChange={e => setDpsFilter(e.target.value)} style={{ ...INPUT_STYLE, width: 80 }}>
            <option value="ALL">전체</option>
            <option value="N">지출</option>
            <option value="Y">입금</option>
          </select>
          <ClearableInput
            value={keyword} onChange={e => setKeyword(e.target.value)} onClear={() => setKeyword('')}
            placeholder="계정·거래처·내역 검색" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 170 }}
          />
        </PageToolbar>
      </div>

      {/* 요약 */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 18, padding: '7px 14px',
        background: '#f9fafb', borderBottom: '1px solid #e5e7eb', fontSize: 12, color: '#374151',
      }}>
        <span>지출 <b style={{ color: '#dc2626', fontSize: 14 }}>{numFmt(summary.out)}</b>원</span>
        <span>입금 <b style={{ color: '#2563eb', fontSize: 14 }}>{numFmt(summary.inn)}</b>원</span>
        <span style={{ color: '#6b7280' }}>{summary.cnt}건</span>
        {isShopSelected && searched && (
          <span style={{ color: '#6b7280' }}>
            계정: <b>{epsScope === 'SHOP' ? '매장 전용' : '브랜드 공통'}</b> {epsOptions.length}개
          </span>
        )}
        <span style={{ marginLeft: 'auto', color: '#9ca3af' }}>
          {isShopSelected
            ? '등록처가 POS인 내역은 수정할 수 없습니다.'
            : '매장을 선택하면 내역을 등록·수정할 수 있습니다.'}
        </span>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID} gridId="dw_1" columns={columns}
          data={filteredData} showFooter
          onCellChange={isShopSelected ? handleCellChange : undefined}
          onRowClick={(row) => setSelUid(row?._uid ?? null)}
          selectedRowIndex={selectedIdx >= 0 ? selectedIdx : null}
          excelName="입출금내역"
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>

      {/* loading 에 문구를 넣은 경우(저장 중 등) 그 문구를, true 면 기본 문구 */}
      <LoadingOverlay show={!!loading} message={typeof loading === 'string' ? loading : undefined} />
      <ConfirmDialog
        show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
}
