import React, { useState, useCallback, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import { fmtDec1 } from './formatUtils';
import './page-common.css';

/**
 * BsnMstTerm – 기간별 분석 (PB: w_bsn_mst_term)
 *
 * 탭 구성:
 *   1. 주별 매출   (week)    – 주차 시작 요일 라디오 포함
 *   2. 요일별 매출 (weekday) – 요일 컬럼(일=빨강, 토=파랑)
 *   3. 월별 매출   (month)
 *   4. 분기별 매출 (quarter)
 *
 * 기능:
 *   - 매장 다중 선택 (PageToolbar multiShop) – 'ALL' / 'S001' / 'S001,S002'
 *   - 매장정보 검색 (클라이언트 필터)
 *   - 정렬 토글: 기간순 / 매장순 (PB ue_sort_all의 TERM/SHOP 버튼)
 *   - 매장 2곳 이상 조회 시 그룹 소계행 자동 삽입
 *       · 기간순 → 주차/요일/월/분기별 소계
 *       · 매장순 → 매장별 소계
 */

/* ── 날짜 포맷 함수 ── */
const dateFmt = (v) => {
  if (!v) return '';
  const s = String(v);
  if (s.length >= 10) return s.slice(0, 10);
  return s;
};

/* ── 탭 정의 ── */
const TABS = [
  { key: 'week',    label: '주별 매출' },
  { key: 'weekday', label: '요일별 매출' },
  { key: 'month',   label: '월별 매출' },
  { key: 'quarter', label: '분기별 매출' },
];

/* ── 공통 컬럼 (기간 컬럼 뒤에 붙는 나머지) ── */
const COMMON_COLUMNS = [
  { key: 'shop_shop_nm',    label: '매장명',       width: 120 },
  { key: 'day_cnt',         label: '판매일',       width: 60,  type: 'num' },
  { key: 'day_min',         label: '최초판매일',   width: 100, align: 'center', format: dateFmt },
  { key: 'day_max',         label: '최종판매일',   width: 100, align: 'center', format: dateFmt },
  { key: 'sb_amt',          label: '총금액',       width: 100, type: 'num' },
  { key: 'sb_rtn_amt',      label: '반품금액',     width: 90,  type: 'num' },
  { key: 'sb_ccl_amt',      label: '취소금액',     width: 90,  type: 'num' },
  { key: 'sb_dst_amt',      label: '할인금액',     width: 90,  type: 'num' },
  { key: 'cal_real_amt',    label: '매출금액',     width: 100, type: 'num', highlight: true },
  { key: 'sb_ord_cnt',      label: '빌수',         width: 70,  type: 'num' },
  { key: 'bill_avg',        label: '빌 평균',      width: 90,  type: 'num', noSum: true },
  { key: 'sb_vst_cnt',      label: '객수',         width: 70,  type: 'num' },
  { key: 'sb_vos_amt',      label: '공급가액',     width: 100, type: 'num' },
  { key: 'sb_tax_amt',      label: '부가세액',     width: 90,  type: 'num' },
  { key: 'sb_taxf_amt',     label: '면세금액',     width: 80,  type: 'num' },
  { key: 'sb_trd_amt',      label: '절사금액',     width: 80,  type: 'num' },
  { key: 'sb_rcb_amt',      label: '결제금액',     width: 100, type: 'num' },
  { key: 'sb_cash_amt',     label: '현금결제',     width: 100, type: 'num' },
  { key: 'sb_crt_amt',      label: '카드결제',     width: 100, type: 'num' },
  { key: 'sb_vcr_amt',      label: '상품권',       width: 80,  type: 'num' },
  { key: 'sb_tick_amt',     label: '후불',         width: 80,  type: 'num' },
  { key: 'sb_pnt_amt',      label: '간편결제',     width: 80,  type: 'num' },
  { key: 'sb_cs_pnt_amt',   label: '고객포인트',   width: 100, type: 'num' },
  { key: 'sb_oln_amt',      label: '계좌',         width: 80,  type: 'num' },
  { key: 'sb_tb_trv_per',   label: '회전율',       width: 80,  type: 'num', noSum: true, format: fmtDec1 },
  { key: 'sb_ccl_cnt',      label: '취소횟수',     width: 80,  type: 'num' },
  { key: 'sb_rtn_cnt',      label: '반품횟수',     width: 80,  type: 'num' },
  { key: 'sb_shop_cnt',     label: '매장주문',     width: 80,  type: 'num' },
  { key: 'sb_pkg_cnt',      label: '포장수',       width: 80,  type: 'num' },
  { key: 'sb_dlr_cnt',      label: '배달수',       width: 80,  type: 'num' },
  { key: 'sb_cash_rct_cnt', label: '현금영수증수', width: 100, type: 'num' },
  { key: 'sb_cash_rct_amt', label: '현금영수금액', width: 100, type: 'num' },
];

/* ── 탭별 첫 번째 컬럼 ── */
const FIRST_COL = {
  week:    { key: 'week_num',  label: '주차', width: 60,  align: 'center' },
  weekday: { key: 'week_name', label: '요일', width: 70,  align: 'center',
             cellStyle: (row) => {
               if (row.week_num === 1) return { color: '#dc2626' };  // 일요일 빨강
               if (row.week_num === 7) return { color: '#2563eb' };  // 토요일 파랑
               return undefined;
             }},
  month:   { key: 'day_cd',    label: '년월', width: 80,  align: 'center' },
  quarter: { key: 'day_cd',    label: '분기', width: 80,  align: 'center' },
};

/* ── 탭별 전체 컬럼 생성 ── */
/* [CCSFG] PB d_bsn_mst_term_month 에만 '봉사료'(절사금액 뒤) */
const SVC_COL = { key: 'sb_svc_crg_amt', label: '봉사료', width: 80, type: 'num' };
const buildColumns = (tabKey) => {
  const cols = [FIRST_COL[tabKey], ...COMMON_COLUMNS];
  if (tabKey === 'month') cols.splice(cols.findIndex((c) => c.key === 'sb_trd_amt') + 1, 0, SVC_COL);
  return cols;
};

/* ── 탭별 기간 그룹핑 키 (요일 탭은 표시는 week_name, 그룹/정렬은 week_num) ── */
const PERIOD_KEY = {
  week:    'week_num',
  weekday: 'week_num',
  month:   'day_cd',
  quarter: 'day_cd',
};

/* ── 소계행에 표시할 기간 이름 ── */
const periodLabel = (tabKey, row) => {
  if (tabKey === 'week')    return `${row.week_num}주차`;
  if (tabKey === 'weekday') return row.week_name || '';
  return row.day_cd || '';
};

/* ── 소계행에서 단순 합산할 숫자 컬럼 (빌평균·회전율은 합산 불가 → 별도 계산) ── */
const SUM_KEYS = COMMON_COLUMNS
  .filter(c => c.type === 'num' && c.key !== 'bill_avg' && c.key !== 'sb_tb_trv_per')
  .map(c => c.key)
  .concat(SVC_COL.key);   // [CCSFG] 월별 봉사료 소계

/* ── 값 비교 (숫자면 숫자로, 아니면 문자열로) ── */
const cmp = (a, b) => {
  const na = Number(a), nb = Number(b);
  if (a !== null && a !== '' && b !== null && b !== '' && !Number.isNaN(na) && !Number.isNaN(nb)) {
    return na - nb;
  }
  return String(a ?? '').localeCompare(String(b ?? ''));
};

/* ── 정렬 (PB: w_bsn_mst_term.ue_sort_all) ──
   term = 기간 → 매장 / shop = 매장 → 기간 */
const sortRows = (rows, tabKey, mode) => {
  const pk = PERIOD_KEY[tabKey];
  return [...rows].sort((a, b) =>
    mode === 'term'
      ? cmp(a[pk], b[pk]) || cmp(a.shop_sort_no, b.shop_sort_no) || cmp(a.shop_shop_nm, b.shop_shop_nm)
      : cmp(a.shop_sort_no, b.shop_sort_no) || cmp(a.shop_shop_nm, b.shop_shop_nm) || cmp(a[pk], b[pk])
  );
};

/* ── 그룹 소계행 삽입 ──
   rows는 groupKey 기준으로 이미 정렬되어 있어야 한다.
   소계 라벨은 매장명 칸에, 기간 칸(firstColKey)은 비운다. */
const insertSubtotals = (rows, groupKey, labelFn, firstColKey) => {
  const result = [];
  let groupRows = [];

  const flush = () => {
    if (groupRows.length === 0) return;
    result.push(...groupRows);

    const sub = { _isSubtotal: true, [firstColKey]: '' };
    SUM_KEYS.forEach(k => {
      sub[k] = groupRows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
    });
    // 최초/최종 판매일 = 그룹 MIN / MAX
    const days = groupRows.map(r => r.day_min).filter(Boolean);
    const dayx = groupRows.map(r => r.day_max).filter(Boolean);
    sub.day_min = days.length ? days.reduce((a, b) => (a < b ? a : b)) : '';
    sub.day_max = dayx.length ? dayx.reduce((a, b) => (a > b ? a : b)) : '';
    // 빌 평균 = 소계 매출금액 ÷ 소계 빌수 (행별 평균의 합은 의미 없음)
    sub.bill_avg = sub.sb_ord_cnt > 0 ? Math.round(sub.cal_real_amt / sub.sb_ord_cnt) : 0;
    // 회전율 = 그룹 평균 (배수라 합산 불가)
    sub.sb_tb_trv_per = groupRows.reduce((s, r) => s + (Number(r.sb_tb_trv_per) || 0), 0) / groupRows.length;
    sub.shop_shop_nm = `[ ${labelFn(groupRows[0])} ] 소계`;

    result.push(sub);
    groupRows = [];
  };

  rows.forEach((row, i) => {
    if (i > 0 && row[groupKey] !== rows[i - 1][groupKey]) flush();
    groupRows.push(row);
  });
  flush();

  return result;
};

/* ── 계산 필드 추가 (cal_real_amt, bill_avg) ── */
const addComputeFields = (rows) =>
  rows.map(r => {
    const calReal = (Number(r.sb_real_amt) || 0) - (Number(r.cal_sb_dst_amt) || 0);
    const ordCnt  = Number(r.sb_ord_cnt) || 0;
    return {
      ...r,
      cal_real_amt: calReal,
      bill_avg: ordCnt > 0 ? Math.round(calReal / ordCnt) : 0,
    };
  });


const BsnMstTerm = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  /* ── state ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '',
    s_id: user?.s_id || '',
    b_id: user?.b_id || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates]           = useState(getDefaultDates());
  const [activeTab, setActiveTab]   = useState('week');
  const [datefirst, setDatefirst]   = useState('7');          // 주차 시작 요일 (7=일요일, 1=월요일)
  const [sortMode, setSortMode]     = useState('term');       // 'term'=기간순, 'shop'=매장순 (PB ue_sort_all)
  const [loading, setLoading]       = useState(false);

  // 탭별 데이터 캐시
  const [dataMap, setDataMap] = useState({ week: [], weekday: [], month: [], quarter: [] });

  /* ── 컬럼 메모 ── */
  const columns = useMemo(() => buildColumns(activeTab), [activeTab]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.h_id || !filters.s_id) {
      showMsg('본부/지사 정보가 필요합니다.');
      return;
    }
    setLoading(true);
    try {
      const queryParams = {
        tab_type: activeTab,
        h_id: filters.h_id,
        s_id: filters.s_id,
        shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate,
        to_dt: dates.toDate,
      };
      if (activeTab === 'week') {
        queryParams.datefirst = datefirst;
      }

      const d = await apiFetch('/api/bsn-mst-term', queryParams);
      if (!d) return;
      const rows = addComputeFields(d.data || []);
      setDataMap(prev => ({ ...prev, [activeTab]: rows }));
      if (rows.length === 0) showMsg('조회된 데이터가 없습니다.');
    } catch (err) {
      showMsg(err.message);
    } finally {
      setLoading(false);
    }
  }, [activeTab, filters, dates, datefirst]);

  /* ── 현재 탭 데이터: 정렬 + 그룹 소계행 ──
     매장이 2곳 이상일 때만 소계행을 넣는다 (1곳이면 그룹당 1행이라 의미 없음).
     소계행이 있으면 DataGrid 헤더 클릭 정렬은 그룹 구조 유지를 위해 비활성된다. */
  const currentData = useMemo(() => {
    const rows = dataMap[activeTab] || [];
    if (rows.length === 0) return rows;

    const sorted = sortRows(rows, activeTab, sortMode);
    const shopCnt = new Set(rows.map(r => r.shop_id ?? r.shop_shop_nm)).size;
    if (shopCnt < 2) return sorted;

    const firstColKey = FIRST_COL[activeTab].key;
    return sortMode === 'term'
      ? insertSubtotals(sorted, PERIOD_KEY[activeTab], r => periodLabel(activeTab, r), firstColKey)
      : insertSubtotals(sorted, 'shop_id', r => r.shop_shop_nm || '', firstColKey);
  }, [dataMap, activeTab, sortMode]);

  /* ── 소계행 스타일 ── */
  const subtotalRowClass = useCallback((row) => (row._isSubtotal ? 'subtotal-row' : ''), []);

  /* ── 버튼 핸들러 ── */
  const onButton = (action) => {
    if (action === 'search') doSearch();
    else if (action === 'close') onClose?.();
  };

  /* ── 탭 변경 ── */
  const onTabChange = (key) => {
    setActiveTab(key);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>

      {/* ── 툴바 ── */}
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={onButton}
        multiShop
      >
        <DateRangePicker
          fromDate={dates.fromDate}
          toDate={dates.toDate}
          onChange={setDates}
          label="기간"
        />
        <div className="toolbar-radio-group">
          <span style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginRight: 4 }}>정렬:</span>
          <label>
            <input
              type="radio"
              name="sortMode"
              value="term"
              checked={sortMode === 'term'}
              onChange={e => setSortMode(e.target.value)}
            />
            <span>기간순</span>
          </label>
          <label>
            <input
              type="radio"
              name="sortMode"
              value="shop"
              checked={sortMode === 'shop'}
              onChange={e => setSortMode(e.target.value)}
            />
            <span>매장순</span>
          </label>
        </div>
      </PageToolbar>

      {/* ── 탭 헤더 ── */}
      <div className="tab-header">
        {TABS.map(tab => (
          <button
            key={tab.key}
            className={`tab-btn ${activeTab === tab.key ? 'active' : ''}`}
            onClick={() => onTabChange(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── 주별 탭 전용: 주차 시작 요일 옵션 ── */}
      {activeTab === 'week' && (
        <div style={{ padding: '6px 12px', borderBottom: '1px solid #e5e7eb', flexShrink: 0 }}>
          <div className="toolbar-radio-group">
            <span style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginRight: 4 }}>주차 시작 요일:</span>
            <label>
              <input
                type="radio"
                name="datefirst"
                value="7"
                checked={datefirst === '7'}
                onChange={e => setDatefirst(e.target.value)}
              />
              <span>일요일</span>
            </label>
            <label>
              <input
                type="radio"
                name="datefirst"
                value="1"
                checked={datefirst === '1'}
                onChange={e => setDatefirst(e.target.value)}
              />
              <span>월요일</span>
            </label>
          </div>
        </div>
      )}

      {/* ── 그리드 영역 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          key={activeTab}
          menuId="bsn_mst_term"
          gridId={`dw_${activeTab}`}
          columns={columns}
          data={currentData}
          loading={loading}
          rowClassName={subtotalRowClass}
          emptyMessage="조회 버튼을 눌러 데이터를 조회하세요."
          excelName={`기간별분석_${TABS.find(t => t.key === activeTab)?.label || ''}`}
          showFooter={true}
        />
      </div>
      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnMstTerm;