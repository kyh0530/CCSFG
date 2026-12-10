/**
 * BsnMstShopTerm.jsx – 본사 기간매출 조회
 *
 * PB 원본: w_bsn_mst_shop_term (매장별 분석_H)
 * 탭 구성:
 *   1) 매장별 매출(기간)      – d_bsn_mst_shop_term
 *   2) 본사 매출[브랜드]      – d_bsn_mst_s_term
 *   3) 매장별 매출(일)        – d_bsn_mst_shop  (em_to 숨김, 단일날짜)
 *   4) 일별 합산 매출[브랜드]  – d_bsn_mst_sum_term (매장메모 검색)
 *   + 매장별 시간대 매출 – d_bsn_mst_shop_tm_term(기간합계)·_day(일자별), 결제시간/주문시간 (2026-10-26 복원, PB 3번째 탭 자리)
 *   [2026-12-10 신화푸드 회신] 시간대 매출을 뺀 4개 탭은 PB 양식(PbGrid) — 칸 이름·순서·합계 PB 그대로
 *     (본사 ID·브랜드ID·매장ID 칸, '기타 페이'·'계좌' 이름). 매장정보 검색(PB sle_1): 기간·일 탭은 조회한 줄 거르기('!' = 제외), 일별 합산은 조회 조건
 *     PB 교차표(열 = 시간대 분류, 값 10개) → /api/bsn-mst-shop-term/shop-tm 이 펼쳐 보냄
 */

import { useState, useCallback, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import { PbGrid } from './pbdw/PbReport';
import usePbSpecs from './pbdw/usePbSpecs';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';

const MENU_ID = 'm_bsn_mst_shop_term';

const TM_VALUES = [['sbt_real_amt', '매출금액'], ['sbt_ord_cnt', '빌수'], ['sbt_vst_cnt', '객수'], ['sbt_ccl_cnt', '취소건수'],
  ['sbt_rcb_amt', '결제금액'], ['sbt_cash_amt', '현금금액'], ['sbt_crt_amt', '카드금액'], ['sbt_etc_amt', '기타금액'],
  ['sbt_ccl_amt', '취소금액'], ['dst_amt', '할인금액']];

const TABS = [
  { key: 'shop_term',  label: '매장별 매출(기간)',     dw: 'd_bsn_mst_shop_term' },
  { key: 'brand_term', label: '본사 매출[브랜드]',     dw: 'd_bsn_mst_s_term' },
  { key: 'shop_tm',    label: '매장별 시간대 매출',     gridId: 'dw_3' },
  { key: 'shop_daily', label: '매장별 매출(일)',       dw: 'd_bsn_mst_shop' },
  { key: 'daily_sum',  label: '일별 합산 매출[브랜드]', dw: 'd_bsn_mst_sum_term' },
];

const DWS = TABS.filter((x) => x.dw).map((x) => x.dw);
/* 날수·회전율·매장수는 더하지 않는다 (PB 에 합계가 있는 칸은 PB 그대로) */
const NO_SUM = ['day_cnt', 'shop_cnt'];

/* API 칸 이름 → PB 양식 칸 이름 */
const toPb = (rows) => rows.map((r) => ({
  ...r, sbd_s_nm: r.s_nm, shop_shop_nm: r.shop_nm, sbm_h_id: r.h_id, sbm_s_id: r.s_id, sbm_shop_id: r.shop_id, sbm_bsn_dt: r.bsn_dt, sbm_info: r.info,
}));

/* ====================================================================
   메인 컴포넌트
   ==================================================================== */
const BsnMstShopTerm = ({ user, onClose }) => {
  const { apiFetch } = useAbort();

  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  /* ── state ── */
  const [filters, setFilters] = useState({
    h_id:    user?.h_id    || '',
    s_id:    user?.s_id    || '',
    b_id:    user?.b_id    || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates]   = useState(getDefaultDates());
  const [activeTab, setActiveTab] = useState(0);
  const [loading, setLoading]     = useState(false);

  // 각 탭별 데이터
  const [data1, setData1] = useState([]);
  const [data2, setData2] = useState([]);
  const [data3, setData3] = useState([]);
  const [data4, setData4] = useState([]);

  // 각 탭별 searched
  const [searched1, setSearched1] = useState(false);
  const [searched2, setSearched2] = useState(false);
  const [searched3, setSearched3] = useState(false);
  const [searched4, setSearched4] = useState(false);

  const [shopSearch, setShopSearch] = useState('');   // PB sle_1 매장정보 검색
  const specs = usePbSpecs(DWS);

  // 매장별 시간대 매출 (PB rb_1 주문시간 / rb_2 결제시간(기본), rb_3 기간합계(기본) / rb_4 일자별)
  const [tmSt, setTmSt] = useState('STS');
  const [tmKind, setTmKind] = useState('sum');
  const [tmData, setTmData] = useState({ cats: [], rows: [] });
  const [tmSearched, setTmSearched] = useState(false);
  const tmCols = useMemo(() => [
    { key: 'shop_nm', label: '매장명', width: 130 },
    ...(tmKind === 'day' ? [{ key: 'bsn_dt', label: '일자', width: 95, align: 'center' }] : []),
    ...tmData.cats.flatMap((c) => TM_VALUES.map(([v, l]) => ({ key: `${c.key}_${v}`, label: `${c.nm || '(분류 없음)'} ${l}`, width: 105, type: 'num' }))),
    ...TM_VALUES.map(([v, l]) => ({ key: `_total_${v}`, label: `합계 ${l}`, width: 110, type: 'num' })),
  ], [tmKind, tmData.cats]);
  const tabKey = TABS[activeTab].key;

  /* ── 조회 ── */
  const doSearch = async () => {
    setLoading(true);
    try {
      const base = {
        h_id:  filters.h_id,
        s_id:  filters.s_id,
        b_id:  filters.b_id,
        fm_dt: dates.fromDate,
        to_dt: dates.toDate,
      };

      switch (tabKey) {
        case 'shop_tm': { // 매장별 시간대 매출
          setTmSearched(true);
          const json = await apiFetch('/api/bsn-mst-shop-term/shop-tm', { ...base, shop_id: filters.shop_id, sbt_st: tmSt, kind: tmKind });
          if (!json) return;
          setTmData(json);
          break;
        }
        case 'shop_term': { // 매장별 매출(기간)
          setSearched1(true);
          const json = await apiFetch('/api/bsn-mst-shop-term/shop-term', { ...base, shop_id: filters.shop_id });
          if (!json) return;
          setData1(toPb(json));
          break;
        }
        case 'brand_term': { // 본사 매출[브랜드]
          setSearched2(true);
          const json = await apiFetch('/api/bsn-mst-shop-term/brand-term', base);
          if (!json) return;
          setData2(toPb(json));
          break;
        }
        case 'shop_daily': { // 매장별 매출(일)  — fm_dt만 사용
          setSearched3(true);
          const json = await apiFetch('/api/bsn-mst-shop-term/shop-daily', {
            h_id:  filters.h_id,
            s_id:  filters.s_id,
            fm_dt: dates.fromDate,
          });
          if (!json) return;
          setData3(toPb(json));
          break;
        }
        case 'daily_sum': { // 일별 합산 매출[브랜드]
          setSearched4(true);
          const memo = shopSearch.trim() ? `%${shopSearch.trim()}%` : '%%';
          const json = await apiFetch('/api/bsn-mst-shop-term/daily-sum', { ...base, memo });
          if (!json) return;
          setData4(toPb(json));
          break;
        }
        default:
          break;
      }
    } catch (e) {
      showMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  };

  /* ── 버튼 핸들러 ── */
  const onButton = useCallback((action) => {
    if (action === 'search') {
      if (!filters.h_id) { showMsg('본사를 선택하세요.'); return; }
      // 탭2, 탭3, 탭4는 본사만 필수 (브랜드·매장 선택 없이도 조회 가능)
      // 탭1은 매장 'ALL' 허용 (전체 매장 합산 가능)
      doSearch();
    }
    if (action === 'close') onClose?.();
  }, [filters, dates, activeTab, shopSearch, tmSt, tmKind]);

  /* ── 탭 전환 ── */
  const handleTabChange = (idx) => {
    setActiveTab(idx);
  };

  /* ── 현재 탭 데이터/컬럼/searched ── */
  const tabConfig = {
    shop_term:  { data: data1, searched: searched1 },
    brand_term: { data: data2, searched: searched2 },
    shop_tm:    { data: tmData.rows, cols: tmCols, searched: tmSearched },
    shop_daily: { data: data3, searched: searched3 },
    daily_sum:  { data: data4, searched: searched4 },
  };
  const cur = tabConfig[tabKey];
  const curDw = TABS[activeTab].dw;
  const pbData = useMemo(() => ({ dw: curDw, args: {}, rows: cur.data, nested: {} }), [curDw, cur.data]);
  /* PB ue_filter_all — 매장정보(대문자), '!' 로 시작하면 제외. 기간·일 탭만 */
  const memoFilter = useMemo(() => {
    const q = shopSearch.trim();
    if (!q || !['shop_term', 'shop_daily'].includes(tabKey)) return undefined;
    const not = q.startsWith('!');
    const k = (not ? q.slice(1) : q).toUpperCase();
    return (r) => String(r.shop_memo ?? '').toUpperCase().includes(k) !== not;
  }, [shopSearch, tabKey]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh',
                  overflow: 'hidden', position: 'relative' }}>

      {/* ── 툴바 (2줄 레이아웃) ── */}
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user}
          filters={filters}
          onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: false, save: false, close: true }}
          onButton={onButton}
        >
          <DateRangePicker
            fromDate={dates.fromDate}
            toDate={dates.toDate}
            onChange={setDates}
            label="기간"
            hideToDate={tabKey === 'shop_daily'}
          />
          {['shop_term', 'shop_daily', 'daily_sum'].includes(tabKey) && (
            <ClearableInput value={shopSearch} onChange={(e) => setShopSearch(e.target.value)} onClear={() => setShopSearch('')}
              placeholder="매장정보 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 130 }} />
          )}
          {tabKey === 'shop_tm' && (
            <>
              <span className="filter-label">방식</span>
              <div className="toolbar-radio-group">
                {[['STO', '주문시간'], ['STS', '결제시간']].map(([v, l]) => (
                  <label key={v}><input type="radio" name="tm_st" checked={tmSt === v} onChange={() => setTmSt(v)} /><span>{l}</span></label>
                ))}
              </div>
              <div className="toolbar-radio-group">
                {[['sum', '기간합계'], ['day', '일자별']].map(([v, l]) => (
                  <label key={v}><input type="radio" name="tm_kind" checked={tmKind === v}
                    onChange={() => { setTmKind(v); setTmData({ cats: [], rows: [] }); }} /><span>{l}</span></label>
                ))}
              </div>
            </>
          )}
        </PageToolbar>
      </div>

      {/* ── 탭 바 ── */}
      <div className="tab-header">
        {TABS.map((tab, idx) => (
          <button
            key={tab.key}
            type="button"
            className={`tab-btn ${activeTab === idx ? 'active' : ''}`}
            onClick={() => handleTabChange(idx)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── 표: 시간대 매출은 교차표(DataGrid), 나머지는 PB 양식 ── */}
      {tabKey === 'shop_tm' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid menuId={MENU_ID} gridId={`dw_3_${tmKind}`} columns={cur.cols} data={cur.data} showFooter excelName={TABS[activeTab].label}
            emptyMessage={cur.searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
        </div>
      ) : (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
          {specs[curDw] && cur.searched
            ? <PbGrid key={curDw} spec={specs[curDw]} data={pbData} filter={memoFilter} noSum={NO_SUM} excelName={TABS[activeTab].label} />
            : <div style={{ padding: 20, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
        </div>
      )}

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnMstShopTerm;
