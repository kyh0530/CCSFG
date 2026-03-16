/**
 * 매장별 등록상품 조회 (GoodsVrf.jsx)
 * PB w_goods_vrf 변환
 *
 * 3탭 구조:
 *   탭1: 상품현황 (크로스탭 - 상품 × 매장별 사용여부)
 *   탭2: 소분류현황 (크로스탭 - 소분류 × 매장별 사용여부)
 *   탭3: 변경이력 (goods_hist grid view)
 */
import { useState, useCallback, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';

const MENU_ID = 'm_goods_vrf';

/* ── 탭3: 변경이력 컬럼 ── */
const dtFmt = (v) => v ? String(v).slice(0, 10) : '';

const HIST_COLUMNS = [
  { key: 'flag',      label: '구분',       width: 50 },
  { key: 'shop_nm',   label: '매장명',      width: 100 },
  { key: 'gd_id',     label: '상품ID',     width: 90 },
  { key: 'gd_nm',     label: '상품명',      width: 150 },
  { key: 'gd_uc',     label: '현재단가',    width: 80,  type: 'num', noSum: true },
  { key: 'gdmr_id',   label: '소분류ID',   width: 80 },
  { key: 'gdmr_nm',   label: '소분류명',   width: 100 },
  { key: 'gh_dt',     label: '변경일자',    width: 100, formatter: dtFmt },
  { key: 'gh_bf_nm',  label: '변경전명',    width: 150 },
  { key: 'gh_bf_uc',  label: '변경전단가',  width: 80,  type: 'num', noSum: true },
  { key: 'gh_nm',     label: '변경후명',    width: 150 },
  { key: 'gh_uc',     label: '변경후단가',  width: 80,  type: 'num', noSum: true },
  { key: 'ccu_nm',    label: '작업자',      width: 80 },
  { key: 'live_yn',   label: '사용',       width: 50,  align: 'center' },
];

/* ── 탭 정의 ── */
const TABS = [
  { key: 'goods', label: '상품현황' },
  { key: 'minor', label: '소분류현황' },
  { key: 'hist',  label: '변경이력' },
];

/* ── 크로스탭 피벗 함수 ── */
function pivotGoods(flatData) {
  if (!flatData.length) return { columns: [], data: [] };

  /* 매장 목록 추출 (본사 우선, 나머지 출현순) */
  const shopSet = new Set();
  flatData.forEach(r => shopSet.add(r.shop_nm));
  const shopNames = ['-본사', ...([...shopSet].filter(n => n !== '-본사'))];

  /* 행 그룹핑: gd_id 기준 */
  const map = new Map();
  flatData.forEach(r => {
    if (!map.has(r.gd_id)) {
      map.set(r.gd_id, { gd_id: r.gd_id, gd_nm: '', gd_uc: 0 });
    }
    const row = map.get(r.gd_id);
    /* 본사 데이터에서 상품명/단가 가져옴 */
    if (r.shop_nm === '-본사') {
      row.gd_nm = r.gd_nm;
      row.gd_uc = r.gd_uc;
    }
    row[`s_${r.shop_nm}`] = r.live_yn;
  });

  /* 컬럼 생성 */
  const fixedCols = [
    { key: 'gd_id', label: '상품ID', width: 100 },
    { key: 'gd_nm', label: '상품명',  width: 250 },
    { key: 'gd_uc', label: '단가',   width: 100, type: 'num', noSum: true },
  ];
  const shopCols = shopNames.map(nm => ({
    key: `s_${nm}`,
    label: nm === '-본사' ? '본사' : nm,
    width: 70,
    align: 'center',
  }));

  return {
    columns: [...fixedCols, ...shopCols],
    data: [...map.values()],
  };
}

function pivotMinor(flatData) {
  if (!flatData.length) return { columns: [], data: [] };

  const shopSet = new Set();
  flatData.forEach(r => shopSet.add(r.shop_nm));
  const shopNames = ['-본사', ...([...shopSet].filter(n => n !== '-본사'))];

  const map = new Map();
  flatData.forEach(r => {
    if (!map.has(r.gdmr_id)) {
      map.set(r.gdmr_id, { gdmr_id: r.gdmr_id, gdmr_nm: '' });
    }
    const row = map.get(r.gdmr_id);
    if (r.shop_nm === '-본사') {
      row.gdmr_nm = r.gdmr_nm;
    }
    row[`s_${r.shop_nm}`] = r.live_yn;
  });

  const fixedCols = [
    { key: 'gdmr_id', label: '소분류ID', width: 100 },
    { key: 'gdmr_nm', label: '소분류명', width: 250 },
  ];
  const shopCols = shopNames.map(nm => ({
    key: `s_${nm}`,
    label: nm === '-본사' ? '본사' : nm,
    width: 70,
    align: 'center',
  }));

  return {
    columns: [...fixedCols, ...shopCols],
    data: [...map.values()],
  };
}

export default function GoodsVrf({ user, onClose }) {
  const { apiFetch } = useAbort();

  /* 공통 필터 */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [liveYn, setLiveYn] = useState('A');
  const [gdNm, setGdNm] = useState('');
  const [dates, setDates] = useState(getDefaultDates());

  /* 탭 상태 */
  const [activeTab, setActiveTab] = useState('goods');

  /* 데이터 (탭1/2: flat → 피벗용 원본 보관) */
  const [goodsRaw, setGoodsRaw] = useState([]);
  const [minorRaw, setMinorRaw] = useState([]);
  const [histData, setHistData] = useState([]);

  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  /* AlertDialog */
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  /* 크로스탭 피벗 결과 (useMemo) */
  const goodsPivot = useMemo(() => pivotGoods(goodsRaw), [goodsRaw]);
  const minorPivot = useMemo(() => pivotMinor(minorRaw), [minorRaw]);

  /* 조회 */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }

    setLoading(true);
    try {
      if (activeTab === 'goods') {
        /* 크로스탭: 전매장 flat 데이터 조회 */
        const data = await apiFetch('/api/goods-vrf/goods-xtab', {
          h_id: filters.h_id, s_id: filters.s_id,
          live_yn: liveYn, gd_nm: gdNm,
        });
        if (!data) return;
        setGoodsRaw(data);
      } else if (activeTab === 'minor') {
        /* 크로스탭: 전매장 flat 데이터 조회 */
        const data = await apiFetch('/api/goods-vrf/minor-xtab', {
          h_id: filters.h_id, s_id: filters.s_id,
          live_yn: liveYn,
        });
        if (!data) return;
        setMinorRaw(data);
      } else if (activeTab === 'hist') {
        const data = await apiFetch('/api/goods-vrf/hist', {
          h_id: filters.h_id, s_id: filters.s_id,
          shop_id: filters.shop_id || 'ALL',
          live_yn: liveYn,
          fm_dt: dates.fromDate, to_dt: dates.toDate,
          gd_nm: gdNm,
        });
        if (!data) return;
        setHistData(data);
      }
      setSearched(true);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, filters, liveYn, gdNm, dates, activeTab]);

  /* 탭 변경 */
  const handleTabChange = (tabKey) => {
    setActiveTab(tabKey);
    setSearched(false);
  };

  /* 현재 탭 데이터/컬럼 */
  const currentData = activeTab === 'goods' ? goodsPivot.data
    : activeTab === 'minor' ? minorPivot.data : histData;
  const currentColumns = activeTab === 'goods' ? goodsPivot.columns
    : activeTab === 'minor' ? minorPivot.columns : HIST_COLUMNS;
  const currentGridId = activeTab === 'goods' ? 'dw_1'
    : activeTab === 'minor' ? 'dw_2' : 'dw_3';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
      <PageToolbar
        title="매장별 등록상품 조회"
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        showShop={activeTab === 'hist'}
        buttons={{ new: false, delete: false, save: false }}
        onButton={(action) => {
          if (action === 'search') doSearch();
          if (action === 'close') onClose?.();
        }}
      >
        {/* 사용여부 라디오 */}
        <span className="filter-label">사용여부</span>
        <div className="toolbar-radio-group">
          <label><input type="radio" name="live_yn" value="A" checked={liveYn === 'A'} onChange={() => setLiveYn('A')} /><span>전체</span></label>
          <label><input type="radio" name="live_yn" value="Y" checked={liveYn === 'Y'} onChange={() => setLiveYn('Y')} /><span>사용</span></label>
          <label><input type="radio" name="live_yn" value="N" checked={liveYn === 'N'} onChange={() => setLiveYn('N')} /><span>미사용</span></label>
        </div>

        {/* 탭1/3에서 상품명 검색 */}
        {(activeTab === 'goods' || activeTab === 'hist') && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span className="filter-label">상품명</span>
            <input
              type="text"
              value={gdNm}
              onChange={(e) => setGdNm(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && doSearch()}
              placeholder="상품명 검색"
              style={{ width: 120, padding: '2px 6px', fontSize: 13 }}
            />
          </span>
        )}

        {/* 탭3에서 기간 필터 */}
        {activeTab === 'hist' && (
          <DateRangePicker
            fromDate={dates.fromDate}
            toDate={dates.toDate}
            onChange={setDates}
            label="기간"
          />
        )}
      </PageToolbar>
      </div>

      {/* 탭 헤더 */}
      <div style={{
        display: 'flex', borderBottom: '2px solid #e5e7eb', background: '#f9fafb',
        padding: '0 12px', flexShrink: 0,
      }}>
        {TABS.map((tab) => (
          <button
            type="button"
            key={tab.key}
            onClick={() => handleTabChange(tab.key)}
            style={{
              padding: '8px 20px',
              fontSize: 13, fontWeight: activeTab === tab.key ? 700 : 400,
              color: activeTab === tab.key ? '#1d4ed8' : '#6b7280',
              background: activeTab === tab.key ? '#fff' : 'transparent',
              border: 'none',
              borderBottom: activeTab === tab.key ? '2px solid #1d4ed8' : '2px solid transparent',
              cursor: 'pointer',
              marginBottom: -2,
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 그리드 */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId={currentGridId}
          columns={currentColumns}
          data={currentData}
          excelName={`매장별등록상품_${TABS.find(t => t.key === activeTab)?.label}`}
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
}
