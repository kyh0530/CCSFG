/**
 * 매장별 등록상품 조회 (GoodsVrf.jsx)
 * PB w_goods_vrf 변환 · [CCSFG 2026-11-13] 탭3 전체 비교형(교차표) 추가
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
import ClearableInput, { INPUT_STYLE } from './ClearableInput';

const MENU_ID = 'm_goods_vrf';

/* ── 상태코드 배경색 ── */
const STATUS_BG = {
  '—':  '#f3f4f6',  // 미등록 (연회색)
  '✓':  '#dcfce7',  // 일치+사용 (연초록)
  '명':  '#fef9c3',  // 명칭다름 (연노랑)
  '가':  '#ffedd5',  // 단가다름 (연주황)
  '명가': '#fee2e2', // 둘다다름 (연빨강)
  'N':  '#e5e7eb',  // 미사용 (회색)
  'Y':  '#dcfce7',  // 본사 사용 (연초록)
};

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

/* ── 탭3 '전체 비교형'(PB 기본, d_vrf_goods_hist_rtv 교차표) 칸 — 서버가 매장별로 펼침 (2026-11-13) ──
   행 = 상품ID·변경일, 매장마다 변경전·변경후 (신규상품은 변경전 '신규상품') */
const histXtabColumns = (shops) => [
  { key: 'gd_id', label: '상품ID', width: 90 },
  { key: 'gh_dt', label: '변경일', width: 90, align: 'center' },
  ...shops.flatMap((nm, i) => {
    const lb = nm === '-본사' ? '본사' : nm;
    return [
      { key: `s${i}_bf`, label: `${lb} 변경전`, width: 150 },
      { key: `s${i}_af`, label: `${lb} 변경후`, width: 150 },
    ];
  }),
];

/* ── 탭 정의 ── */
const TABS = [
  { key: 'goods', label: '상품' },   // PB 탭 이름 (2026-11-13)
  { key: 'minor', label: '상품 분류' },
  { key: 'hist',  label: '상품 히스토리 조회' },
];

/* ── 숫자 포맷 (툴팁용) ── */
const numFmt = (v) => (v == null || v === '' ? '0' : Math.round(Number(v)).toLocaleString());

/* ── 크로스탭 피벗 함수 (상품현황) ── */
function pivotGoods(flatData) {
  if (!flatData.length) return { columns: [], data: [] };

  /* 매장 목록 추출 (본사 우선, 나머지 출현순) */
  const shopSet = new Set();
  flatData.forEach(r => shopSet.add(r.shop_nm));
  const shopNames = ['-본사', ...([...shopSet].filter(n => n !== '-본사'))];

  /* 1차: 행 그룹핑 + 매장별 원본 데이터 수집 */
  const map = new Map();
  flatData.forEach(r => {
    if (!map.has(r.gd_id)) {
      map.set(r.gd_id, { gd_id: r.gd_id, gd_nm: '', gd_uc: 0, _shops: {} });
    }
    const row = map.get(r.gd_id);
    if (r.shop_nm === '-본사') {
      row.gd_nm = r.gd_nm;
      row.gd_uc = r.gd_uc;
    }
    row._shops[r.shop_nm] = { gd_nm: r.gd_nm, gd_uc: r.gd_uc, live_yn: r.live_yn };
  });

  /* 2차: 본사 대비 상태코드 + 툴팁 계산 */
  for (const row of map.values()) {
    const hq = row._shops['-본사'];
    /* 본사 컬럼 */
    row['s_-본사'] = hq ? hq.live_yn : '—';

    /* 매장 컬럼 */
    for (const nm of shopNames) {
      if (nm === '-본사') continue;
      const shop = row._shops[nm];

      if (!shop) {
        row[`s_${nm}`] = '—';
        row[`t_${nm}`] = '미등록 (매장에 상품 없음)';
        continue;
      }

      const nmDiff = hq && shop.gd_nm !== hq.gd_nm;
      const ucDiff = hq && shop.gd_uc !== hq.gd_uc;

      if (shop.live_yn === 'N') {
        const diffs = [];
        if (nmDiff) diffs.push(`명칭: ${shop.gd_nm}`);
        if (ucDiff) diffs.push(`단가: ${numFmt(shop.gd_uc)} (본사: ${numFmt(hq.gd_uc)})`);
        row[`s_${nm}`] = 'N';
        row[`t_${nm}`] = '미사용' + (diffs.length ? `\n${diffs.join('\n')}` : '');
      } else if (nmDiff && ucDiff) {
        row[`s_${nm}`] = '명가';
        row[`t_${nm}`] = `[명칭 다름]\n본사: ${hq.gd_nm}\n매장: ${shop.gd_nm}\n[단가 다름]\n본사: ${numFmt(hq.gd_uc)}원\n매장: ${numFmt(shop.gd_uc)}원`;
      } else if (nmDiff) {
        row[`s_${nm}`] = '명';
        row[`t_${nm}`] = `[명칭 다름]\n본사: ${hq.gd_nm}\n매장: ${shop.gd_nm}`;
      } else if (ucDiff) {
        row[`s_${nm}`] = '가';
        row[`t_${nm}`] = `[단가 다름]\n본사: ${numFmt(hq.gd_uc)}원\n매장: ${numFmt(shop.gd_uc)}원`;
      } else {
        row[`s_${nm}`] = '✓';
        row[`t_${nm}`] = '본사와 동일';
      }
    }
    delete row._shops;
  }

  /* 컬럼 생성 */
  const fixedCols = [
    { key: 'gd_id', label: '상품ID', width: 100 },
    { key: 'gd_nm', label: '상품명',  width: 250 },
    { key: 'gd_uc', label: '단가',   width: 100, type: 'num', noSum: true },
  ];
  const shopCols = shopNames.map(nm => {
    const isHq = nm === '-본사';
    return {
      key: `s_${nm}`,
      label: isHq ? '본사' : nm,
      width: 70,
      align: 'center',
      format: isHq
        ? undefined
        : (val, row) => <span title={row[`t_${nm}`] || ''}>{val ?? ''}</span>,
      cellStyle: (row) => {
        const code = row[`s_${nm}`];
        const bg = STATUS_BG[code];
        return bg ? { background: bg, cursor: isHq ? undefined : 'help' } : undefined;
      },
    };
  });

  return {
    columns: [...fixedCols, ...shopCols],
    data: [...map.values()],
  };
}

/* ── 크로스탭 피벗 함수 (소분류현황) ── */
function pivotMinor(flatData) {
  if (!flatData.length) return { columns: [], data: [] };

  const shopSet = new Set();
  flatData.forEach(r => shopSet.add(r.shop_nm));
  const shopNames = ['-본사', ...([...shopSet].filter(n => n !== '-본사'))];

  /* 1차: 행 그룹핑 + 원본 수집 */
  const map = new Map();
  flatData.forEach(r => {
    if (!map.has(r.gdmr_id)) {
      map.set(r.gdmr_id, { gdmr_id: r.gdmr_id, gdmr_nm: '', _shops: {} });
    }
    const row = map.get(r.gdmr_id);
    if (r.shop_nm === '-본사') {
      row.gdmr_nm = r.gdmr_nm;
    }
    row._shops[r.shop_nm] = { gdmr_nm: r.gdmr_nm, live_yn: r.live_yn };
  });

  /* 2차: 본사 대비 상태코드 + 툴팁 */
  for (const row of map.values()) {
    const hq = row._shops['-본사'];
    row['s_-본사'] = hq ? hq.live_yn : '—';

    for (const nm of shopNames) {
      if (nm === '-본사') continue;
      const shop = row._shops[nm];

      if (!shop) {
        row[`s_${nm}`] = '—';
        row[`t_${nm}`] = '미등록 (매장에 소분류 없음)';
        continue;
      }

      const nmDiff = hq && shop.gdmr_nm !== hq.gdmr_nm;

      if (shop.live_yn === 'N') {
        row[`s_${nm}`] = 'N';
        row[`t_${nm}`] = '미사용' + (nmDiff ? `\n[명칭 다름]\n본사: ${hq.gdmr_nm}\n매장: ${shop.gdmr_nm}` : '');
      } else if (nmDiff) {
        row[`s_${nm}`] = '명';
        row[`t_${nm}`] = `[명칭 다름]\n본사: ${hq.gdmr_nm}\n매장: ${shop.gdmr_nm}`;
      } else {
        row[`s_${nm}`] = '✓';
        row[`t_${nm}`] = '본사와 동일';
      }
    }
    delete row._shops;
  }

  const fixedCols = [
    { key: 'gdmr_id', label: '소분류ID', width: 100 },
    { key: 'gdmr_nm', label: '소분류명', width: 250 },
  ];
  const shopCols = shopNames.map(nm => {
    const isHq = nm === '-본사';
    return {
      key: `s_${nm}`,
      label: isHq ? '본사' : nm,
      width: 70,
      align: 'center',
      format: isHq
        ? undefined
        : (val, row) => <span title={row[`t_${nm}`] || ''}>{val ?? ''}</span>,
      cellStyle: (row) => {
        const code = row[`s_${nm}`];
        const bg = STATUS_BG[code];
        return bg ? { background: bg, cursor: isHq ? undefined : 'help' } : undefined;
      },
    };
  });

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
  const [histView, setHistView] = useState('cross');   // PB rb_3_cross '전체 비교형'(기본) · rb_3_grid '리스트형(grid)'
  const [histXtab, setHistXtab] = useState({ shops: [], rows: [] });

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
      } else if (activeTab === 'hist' && histView === 'cross') {
        const data = await apiFetch('/api/goods-vrf/hist-xtab', {
          h_id: filters.h_id, s_id: filters.s_id,
          shop_id: filters.shop_id || 'ALL',
          live_yn: liveYn,
          fm_dt: dates.fromDate, to_dt: dates.toDate,
          gd_nm: gdNm,
        });
        if (!data) return;
        setHistXtab({ shops: data.shops || [], rows: data.rows || [] });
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
  }, [apiFetch, filters, liveYn, gdNm, dates, activeTab, histView]);

  /* 탭 변경 */
  const handleTabChange = (tabKey) => {
    setActiveTab(tabKey);
    setSearched(false);
  };

  /* 현재 탭 데이터/컬럼 */
  const histCross = activeTab === 'hist' && histView === 'cross';
  const currentData = activeTab === 'goods' ? goodsPivot.data
    : activeTab === 'minor' ? minorPivot.data : histCross ? histXtab.rows : histData;
  const currentColumns = activeTab === 'goods' ? goodsPivot.columns
    : activeTab === 'minor' ? minorPivot.columns : histCross ? histXtabColumns(histXtab.shops) : HIST_COLUMNS;
  const currentGridId = activeTab === 'goods' ? 'dw_1'
    : activeTab === 'minor' ? 'dw_2' : histCross ? 'dw_3_cross' : 'dw_3';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
      <PageToolbar
        title="매장별 등록상품 조회"
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        showShop={activeTab === 'hist'}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={(action) => {
          if (action === 'search') doSearch();
          if (action === 'close') onClose?.();
        }}
      >
        {/* 사용여부 라디오 */}
        <span className="filter-label">사용여부</span>
        <div className="toolbar-radio-group">
          <label><input type="radio" name="live_yn" value="A" checked={liveYn === 'A'} onChange={() => setLiveYn('A')} /><span>전체 조회</span></label>
          <label><input type="radio" name="live_yn" value="Y" checked={liveYn === 'Y'} onChange={() => setLiveYn('Y')} /><span>사용 조회</span></label>
          <label><input type="radio" name="live_yn" value="N" checked={liveYn === 'N'} onChange={() => setLiveYn('N')} /><span>중지 조회</span></label>
        </div>

        {/* 탭1/3에서 상품명 검색 */}
        {(activeTab === 'goods' || activeTab === 'hist') && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span className="filter-label">상품명</span>
            <ClearableInput
              value={gdNm}
              onChange={(e) => setGdNm(e.target.value)}
              onClear={() => setGdNm('')}
              onKeyDown={(e) => e.key === 'Enter' && doSearch()}
              placeholder="상품명 검색" className="placeholder-faint"
              style={{ ...INPUT_STYLE, width: 120 }}
            />
          </span>
        )}

        {/* 탭3 보기 — PB 전체 비교형(기본) · 리스트형(grid) */}
        {activeTab === 'hist' && (
          <div className="toolbar-radio-group">
            <label><input type="radio" name="hist_view" checked={histView === 'cross'} onChange={() => { setHistView('cross'); setSearched(false); }} /><span>전체 비교형</span></label>
            <label><input type="radio" name="hist_view" checked={histView === 'grid'} onChange={() => { setHistView('grid'); setSearched(false); }} /><span>리스트형(grid)</span></label>
          </div>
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
      <div className="tab-header">
        {TABS.map((tab) => (
          <button
            type="button"
            key={tab.key}
            className={`tab-btn ${activeTab === tab.key ? 'active' : ''}`}
            onClick={() => handleTabChange(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 범례 (탭1/2 크로스탭에서만 표시) */}
      {(activeTab === 'goods' || activeTab === 'minor') && (
        <div style={{
          display: 'flex', gap: 12, padding: '4px 12px', background: '#f9fafb',
          borderBottom: '1px solid #e5e7eb', fontSize: 11, color: '#6b7280', flexShrink: 0,
        }}>
          <span>범례:</span>
          {[
            ['✓', '#dcfce7', '일치'],
            ['명', '#fef9c3', '명칭다름'],
            ...(activeTab === 'goods' ? [['가', '#ffedd5', '단가다름'], ['명가', '#fee2e2', '명칭+단가']] : []),
            ['N', '#e5e7eb', '미사용'],
            ['—', '#f3f4f6', '미등록'],
          ].map(([code, bg, label]) => (
            <span key={code} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
              <span style={{
                display: 'inline-block', width: 22, height: 16, lineHeight: '16px',
                textAlign: 'center', background: bg, borderRadius: 3, fontSize: 10, fontWeight: 600,
              }}>{code}</span>
              {label}
            </span>
          ))}
        </div>
      )}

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
