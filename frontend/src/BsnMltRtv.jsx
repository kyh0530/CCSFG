/**
 * 식권 조회 (BsnMltRtv.jsx)
 * PB w_bsn_mlt_rtv 변환
 *
 * 3탭 구조:
 *   Tab1: 식권사용내역(상세) - 상품별, 매장별 소계
 *   Tab2: 식권사용현황 - 건별, 매장별 소계
 *   Tab3: 월별 크로스탭 (천원 단위)
 */
import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import MonthPicker from './MonthPicker';
import { useAbort } from './fetchUtils';
import { numFmt } from './formatUtils';

const MENU_ID = 'bsn_mlt_rtv';

/* ── 탭1 컬럼: 식권사용내역(상세) - 거래 단위 그룹핑 ── */
const TAB1_COLUMNS = [
  { key: 'bsn_dt',        label: '일자',     width: 100, align: 'center', format: (v) => v ? String(v).substring(0, 10) : '' },
  { key: 'bg_odr_dt',     label: '시간',     width: 70,  align: 'center', format: (v) => v ? String(v).substring(11, 16) : '' },
  { key: 'shop_nm',       label: '매장명',    width: 130 },
  { key: 'bsn_no',        label: '주문번호',  width: 80,  align: 'center' },
  { key: 'gd_list',       label: '상품내역',  width: 320 },
  { key: 'bc_amt',        label: '식권금액',   width: 90,  type: 'num' },
  { key: 'vcr_nm',        label: '명칭',      width: 90 },
  { key: 'memo',          label: '내역',      width: 250 },
];

/* ── 탭2 컬럼: 식권사용현황 - SRD d_bsn_mlt_term x좌표 순 ── */
const TAB2_COLUMNS = [
  { key: 'bsn_dt',        label: '일자',     width: 100, align: 'center', format: (v) => v ? String(v).substring(0, 10) : '' },
  { key: 'shop_nm',       label: '매장명',    width: 160 },
  { key: 'vcr_nm',        label: '식권명',    width: 180 },
  { key: 'bc_amt',        label: '금액',      width: 160, type: 'num' },
  { key: 'memo',          label: '내역',      width: 400 },
];

const TABS = [
  { id: 'gd_term',    label: '식권사용내역(상세)' },
  { id: 'term',       label: '식권사용현황' },
  { id: 'term_month', label: '월별 현황' },
];

const BsnMltRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();

  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  /* ── 상태 ── */
  const [filters, setFilters] = useState({
    h_id:    user?.h_id || '',
    s_id:    user?.s_id || '',
    b_id:    user?.b_id || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [activeTab, setActiveTab] = useState('gd_term');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  // 각 탭 데이터
  const [tab1Data, setTab1Data] = useState([]);
  const [tab2Data, setTab2Data] = useState([]);
  const [tab3Data, setTab3Data] = useState([]);

  // 탭3 월 선택
  const [monthValue, setMonthValue] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

  /* ── 조회 ── */
  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.'); return; }

    let fm, to;
    if (activeTab === 'term_month') {
      // 월 선택 → 해당 월 1일~말일
      fm = monthValue + '-01';
      const dt = new Date(fm);
      dt.setMonth(dt.getMonth() + 1);
      dt.setDate(0);
      to = dt.toISOString().substring(0, 10);
    } else {
      fm = dates.fromDate;
      to = dates.toDate;
    }

    setLoading(true);
    try {
      const params = {
        h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id,
        shop_id: filters.shop_id, fm_dt: fm, to_dt: to,
      };

      let apiPath;
      if (activeTab === 'gd_term') apiPath = '/api/bsn-mlt/gd-term';
      else if (activeTab === 'term') apiPath = '/api/bsn-mlt/term';
      else apiPath = '/api/bsn-mlt/term-month';

      const data = await apiFetch(apiPath, params);
      if (!data) return;

      if (activeTab === 'gd_term') setTab1Data(data);
      else if (activeTab === 'term') setTab2Data(data);
      else setTab3Data(data);

      setSearched(true);
      if (data.length === 0) showMsg('조회 결과가 없습니다.');
    } catch (e) {
      showMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  };

  /* ── 탭1: 거래(bsn_no) 단위로 상품 그룹핑 ── */
  const groupByTransaction = useCallback((rawData) => {
    if (!rawData || rawData.length === 0) return [];
    const groupMap = new Map();
    rawData.forEach(row => {
      const key = `${row.bsn_dt}|${row.shop_id}|${row.bsn_no}`;
      if (!groupMap.has(key)) {
        groupMap.set(key, {
          bsn_dt: row.bsn_dt, bg_odr_dt: row.bg_odr_dt, shop_id: row.shop_id,
          shop_nm: row.shop_nm, bsn_no: row.bsn_no, vcr_nm: row.vcr_nm,
          memo: row.memo, s_nm: row.s_nm, bc_amt: Number(row.bc_amt) || 0, _goods: [],
        });
      }
      const g = groupMap.get(key);
      const qty = Number(row.bg_qty) || 0;
      const amt = Number(row.bg_amt) || 0;
      g._goods.push({ gd_nm: row.gd_nm || '(상품명없음)', qty, amt });
    });
    // 상품내역을 리스트 문자열로 변환
    for (const g of groupMap.values()) {
      g.gd_list = g._goods.map(item =>
        `${item.gd_nm} x${item.qty} = ${numFmt(item.amt)}`
      ).join(' / ');
      delete g._goods;
    }
    return [...groupMap.values()];
  }, []);

  /* ── 탭1,2: 매장별 소계행 삽입 ── */
  const buildSubtotalData = useCallback((rawData, amtKeys) => {
    if (!rawData || rawData.length === 0) return [];

    const result = [];
    let currentShop = null;
    let groupRows = [];

    const flushGroup = () => {
      if (groupRows.length === 0) return;
      result.push(...groupRows);
      // 소계행
      const sub = { _isSubtotal: true };
      sub.shop_nm = `[ ${groupRows[0].shop_nm || ''} ] 소계`;
      amtKeys.forEach(k => {
        sub[k] = groupRows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
      });
      result.push(sub);
      groupRows = [];
    };

    rawData.forEach(row => {
      if (row.shop_id !== currentShop) {
        flushGroup();
        currentShop = row.shop_id;
      }
      groupRows.push(row);
    });
    flushGroup();

    return result;
  }, []);

  const tab1Display = useMemo(() =>
    buildSubtotalData(groupByTransaction(tab1Data), ['bc_amt']),
    [tab1Data, groupByTransaction, buildSubtotalData]
  );

  const tab2Display = useMemo(() =>
    buildSubtotalData(tab2Data, ['bc_amt']),
    [tab2Data, buildSubtotalData]
  );

  /* ── 탭3: 크로스탭 변환 (일별 피벗) ── */
  const { tab3Columns, tab3Display } = useMemo(() => {
    if (!tab3Data || tab3Data.length === 0) return { tab3Columns: [], tab3Display: [] };

    // 고유 day_num 수집
    const dayNums = [...new Set(tab3Data.map(r => r.day_num))].sort((a, b) => parseInt(a) - parseInt(b));

    // 컬럼 생성
    const cols = [
      { key: 's_nm',      label: '브랜드',  width: 90 },
      { key: 'shop_nm',   label: '매장명',  width: 110 },
    ];
    dayNums.forEach(d => {
      cols.push({ key: `d_${d}`, label: `${parseInt(d)}일`, width: 65, type: 'num' });
    });
    cols.push({ key: '_avg',  label: '평균', width: 75, type: 'num' });
    cols.push({ key: '_sum',  label: '합계', width: 80, type: 'num' });

    // 피벗: (s_nm, shop_nm) 그룹
    const map = new Map();
    tab3Data.forEach(r => {
      const key = `${r.s_nm}||${r.shop_nm}`;
      if (!map.has(key)) map.set(key, { s_nm: r.s_nm, shop_nm: r.shop_nm });
      const row = map.get(key);
      const amt = Number(r.sb_mlt_amt) || 0;
      row[`d_${r.day_num}`] = (row[`d_${r.day_num}`] || 0) + amt;
    });

    const rows = [];
    // 브랜드별 소계용
    let currentSnm = null;
    let groupRows = [];

    const flushSnm = () => {
      if (groupRows.length === 0) return;
      rows.push(...groupRows);
      // 소계행
      const sub = { _isSubtotal: true, s_nm: '', shop_nm: `${groupRows[0].s_nm} Total` };
      dayNums.forEach(d => {
        sub[`d_${d}`] = groupRows.reduce((s, r) => s + (Number(r[`d_${d}`]) || 0), 0);
      });
      sub._sum = groupRows.reduce((s, r) => s + (r._sum || 0), 0);
      sub._avg = dayNums.length > 0 ? Math.round(sub._sum / dayNums.length) : 0;
      rows.push(sub);
      groupRows = [];
    };

    for (const row of map.values()) {
      // 합계/평균 계산
      let sum = 0, cnt = 0;
      dayNums.forEach(d => {
        const v = Number(row[`d_${d}`]) || 0;
        sum += v;
        if (v !== 0) cnt++;
      });
      row._sum = sum;
      row._avg = cnt > 0 ? Math.round(sum / cnt) : 0;

      if (row.s_nm !== currentSnm) {
        flushSnm();
        currentSnm = row.s_nm;
      }
      groupRows.push(row);
    }
    flushSnm();

    return { tab3Columns: cols, tab3Display: rows };
  }, [tab3Data]);

  /* ── 소계행 스타일 ── */
  const subtotalRowClass = useCallback((row) => {
    return row._isSubtotal ? 'subtotal-row' : '';
  }, []);

  /* ── 툴바 버튼 ── */
  const onButton = (action) => {
    if (action === 'search') doSearch();
    if (action === 'close') onClose?.();
  };

  /* ── 현재 탭에 맞는 그리드 렌더링 ── */
  const renderGrid = () => {
    const emptyMsg = searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.';

    if (activeTab === 'gd_term') {
      return (
        <DataGrid
          menuId={MENU_ID} gridId="dw_1"
          columns={TAB1_COLUMNS}
          data={tab1Display}
          showFooter
          excelName="식권사용내역_상세"
          emptyMessage={emptyMsg}
          rowClassName={subtotalRowClass}
        />
      );
    }
    if (activeTab === 'term') {
      return (
        <DataGrid
          menuId={MENU_ID} gridId="dw_2"
          columns={TAB2_COLUMNS}
          data={tab2Display}
          showFooter
          excelName="식권사용현황"
          emptyMessage={emptyMsg}
          rowClassName={subtotalRowClass}
        />
      );
    }
    // term_month
    return (
      <DataGrid
        menuId={MENU_ID} gridId="dw_3"
        columns={tab3Columns}
        data={tab3Display}
        showFooter
        excelName="식권_월별현황"
        emptyMessage={emptyMsg}
        rowClassName={subtotalRowClass}
      />
    );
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
      >
        {activeTab !== 'term_month' ? (
          <DateRangePicker
            fromDate={dates.fromDate}
            toDate={dates.toDate}
            onChange={setDates}
            label="기간"
          />
        ) : (
          <MonthPicker value={monthValue} onChange={setMonthValue} label="월 선택" />
        )}
      </PageToolbar>

      {/* ── 탭 헤더 ── */}
      <div style={{
        display: 'flex', borderBottom: '2px solid #1976d2', background: '#f5f5f5',
        paddingLeft: 8,
      }}>
        {TABS.map(tab => (
          <div
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              padding: '7px 18px', cursor: 'pointer', fontSize: 13, fontWeight: 600,
              borderTopLeftRadius: 6, borderTopRightRadius: 6,
              background: activeTab === tab.id ? '#1976d2' : 'transparent',
              color: activeTab === tab.id ? '#fff' : '#555',
              marginRight: 2, transition: 'all 0.15s',
            }}
          >
            {tab.label}
          </div>
        ))}
      </div>

      {/* ── 그리드 영역 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {renderGrid()}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnMltRtv;
