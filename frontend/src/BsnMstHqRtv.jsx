import { useState, useCallback, useMemo, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import DateRangePicker, { getDefaultDates, SingleDatePicker } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { numFmt } from './formatUtils';
import { useAbort } from './fetchUtils';
import BmBgBcBdDay from './BmBgBcBdDay';

const MENU_ID = 'm_bsn_mst_hq_rtv';

/* ─── 날짜 포맷 함수 ─── */
const dateFmt = (v) => {
  if (!v) return '';
  const s = String(v);
  // "2024-06-04T15:54:50" → "2024-06-04 15:54"
  if (s.length >= 16) return s.slice(0, 10) + ' ' + s.slice(11, 16);
  return s.slice(0, 10);
};

/* ─── 탭1: 매장별 매출 컬럼 ─── */
const SHOP_COLUMNS = [
  { key: 'shop_shop_nm',    label: '매장명',           width: 130 },
  { key: 'day_min',         label: '첫 판매일시',      width: 130, align: 'center', format: dateFmt },
  { key: 'day_max',         label: '최종 판매일시',    width: 130, align: 'center', format: dateFmt },
  { key: 'sb_amt',          label: '총금액',           width: 110, type: 'num' },
  { key: 'cal_rtn_amt',     label: '취소(반품) 금액',  width: 110, type: 'num' },
  { key: 'cal_dst_amt',     label: '할인금액',         width: 110, type: 'num' },
  { key: 'sb_ord_cnt',      label: '빌수',             width:  70, type: 'num' },
  { key: 'cal_avg_amt',     label: '빌 평균',          width: 100, type: 'num' },
  { key: 'cal_real_amt',    label: '매출금액',         width: 130, type: 'num', highlight: true },
  { key: 'sb_vos_amt',      label: '공급가액',         width: 110, type: 'num' },
  { key: 'sb_tax_amt',      label: '부가세액',         width: 100, type: 'num' },
  { key: 'sb_taxf_amt',     label: '면세금액',         width: 100, type: 'num' },
  { key: 'sb_trd_amt',      label: '절사금액',         width:  90, type: 'num' },
  { key: 'sb_rcb_amt',      label: '결제금액',         width: 130, type: 'num' },
  { key: 'sb_cash_amt',     label: '현금결제',         width: 110, type: 'num' },
  { key: 'sb_crt_amt',      label: '카드결제',         width: 110, type: 'num' },
  { key: 'sbc_real_amt',    label: 'POS 승인 금액',   width: 120, type: 'num' },
  { key: 'sb_cash_rct_amt', label: '현금영수금액',     width: 110, type: 'num' },
  { key: 'sb_vcr_amt',      label: '상품권',           width: 100, type: 'num' },
  { key: 'sb_tick_amt',     label: '미수/선수',        width: 100, type: 'num' },
  { key: 'sb_mlt_amt',      label: '식권',             width: 100, type: 'num' },
  { key: 'sb_etc_amt',      label: '선불카드',         width: 100, type: 'num' },
  { key: 'sb_oln_amt',      label: '온라인',           width:  90, type: 'num' },
  { key: 'sb_pnt_amt',      label: '간편결제',         width:  90, type: 'num' },
];

/* ─── 탭2: 지사별 매출 컬럼 ─── */
const BRANCH_COLUMNS = [
  { key: 'branch_b_nm',     label: '지사명',           width: 130 },
  { key: 'day_min',         label: '첫 판매일시',      width: 130, align: 'center', format: dateFmt },
  { key: 'day_max',         label: '최종 판매일시',    width: 130, align: 'center', format: dateFmt },
  { key: 'sb_amt',          label: '총금액',           width: 110, type: 'num' },
  { key: 'cal_rtn_amt',     label: '취소(반품) 금액',  width: 110, type: 'num' },
  { key: 'cal_dst_amt',     label: '할인금액',         width: 110, type: 'num' },
  { key: 'cal_real_amt',    label: '매출금액',         width: 130, type: 'num', highlight: true },
  { key: 'sb_rcb_amt',      label: '결제금액',         width: 130, type: 'num' },
  { key: 'sb_vos_amt',      label: '공급가액',         width: 110, type: 'num' },
  { key: 'sb_tax_amt',      label: '부가세액',         width: 100, type: 'num' },
  { key: 'sb_taxf_amt',     label: '면세금액',         width: 100, type: 'num' },
  { key: 'sb_trd_amt',      label: '절사금액',         width:  90, type: 'num' },
  { key: 'sb_cash_amt',     label: '현금결제',         width: 110, type: 'num' },
  { key: 'sb_crt_amt',      label: '카드결제',         width: 110, type: 'num' },
  { key: 'sb_cash_rct_amt', label: '현금영수금액',     width: 110, type: 'num' },
  { key: 'sb_vcr_amt',      label: '상품권',           width: 100, type: 'num' },
  { key: 'sb_tick_amt',     label: '미수/선수',        width: 100, type: 'num' },
  { key: 'sb_mlt_amt',      label: '식권',             width: 100, type: 'num' },
  { key: 'sb_etc_amt',      label: '선불카드',         width: 100, type: 'num' },
  { key: 'sb_oln_amt',      label: '온라인',           width:  90, type: 'num' },
  { key: 'sb_pnt_amt',      label: '간편결제',         width:  90, type: 'num' },
];

/* ─── 탭3: 상품 합산 컬럼 (PB x좌표 순서 준수) ─── */
const GOODS_COLUMNS = [
  { key: 'gd_id',            label: 'ID',              width:  80, align: 'center' },
  { key: 'gd_nm',            label: '상품명',          width: 160 },
  { key: 'sbg_odr_num',      label: '주문 건수',       width:  80, type: 'num' },
  { key: 'sbg_ccl_num',      label: '취소 건수',       width:  80, type: 'num' },
  { key: 'gd_uc',            label: '상품 원단가',     width: 100, type: 'num' },
  { key: 'cal_real_uc',      label: '실 단가',         width: 100, type: 'num' },
  { key: 'sbg_real_qty',     label: '판매 수량',       width:  80, type: 'num' },
  { key: 'real_qty_per',     label: '%',               width:  70, type: 'num' },
  { key: 'cal_real_amt',     label: '매출 금액',       width: 130, type: 'num' },
  { key: 'real_amt_per',     label: '%',               width:  70, type: 'num' },
  { key: 'sbg_apl_vos_amt',  label: '공급가액',        width: 110, type: 'num' },
  { key: 'sbg_apl_tax_amt',  label: '부가세액',        width: 110, type: 'num' },
  { key: 'cal_dst_amt',      label: '할인금액',        width: 100, type: 'num' },
  { key: 'sbg_gd_dst_amt',   label: '단품 할인',       width: 100, type: 'num' },
  { key: 'sbg_dst_amt',      label: '주문 할인',       width: 100, type: 'num' },
  { key: 'sbg_ccl_amt',      label: '취소 금액',       width: 100, type: 'num' },
  { key: 'sbg_bgg_qty',      label: '세트수량',        width:  80, type: 'num' },
  { key: 'sbg_bgg_amt',      label: '세트추가금액',    width: 110, type: 'num' },
];

/* ─── 탭 정의 ─── */
const TABS = [
  { key: 'shop',   label: '매장별 매출' },
  { key: 'branch', label: '지사별 매출' },
  { key: 'goods',  label: '상품 합산 조회' },
];

/* ─── 오늘 날짜 ─── */
const today = () => new Date().toISOString().slice(0, 10);

const BsnMstHqRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();

  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  /* ─── state ─── */
  const [filters, setFilters] = useState({
    h_id:    user?.h_id    || '',
    s_id:    user?.s_id    || '',
    b_id:    user?.b_id    || '',
    shop_id: user?.shop_id || 'ALL',
  });

  // 탭1/2용 단일 날짜 (DateRangePicker의 fromDate를 단일 날짜로 사용)
  const [dates, setDates] = useState({ fromDate: today(), toDate: today() });
  // 탭3용 기간 범위 (동일 DateRangePicker 재사용)
  const [goodsDates, setGoodsDates] = useState(getDefaultDates());
  // 탭3 전용: 키오스크 [기본품목+옵션조합] 판매를 GOODS_KIOSK_OPT_MAP 매핑으로 재집계할지 여부
  const [mergeKioskOpt, setMergeKioskOpt] = useState(false);

  const [activeTab, setActiveTab] = useState('shop');
  const [shopData, setShopData] = useState([]);
  const [branchData, setBranchData] = useState([]);
  const [goodsData, setGoodsData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  /* ─── 계산 필드 추가 ─── */
  const enrichShopData = useCallback((rows) => {
    return rows.map(r => ({
      ...r,
      // 취소(반품) 금액 = sb_rtn_amt + sb_ccl_amt * -1
      cal_rtn_amt: (Number(r.sb_rtn_amt) || 0) + (Number(r.sb_ccl_amt) || 0) * -1,
      // 할인금액 = sb_gd_dst_amt + sb_dst_amt
      cal_dst_amt: (Number(r.sb_gd_dst_amt) || 0) + (Number(r.sb_dst_amt) || 0),
      // 매출금액 = sb_real_amt - sb_dst_amt
      cal_real_amt: (Number(r.sb_real_amt) || 0) - (Number(r.sb_dst_amt) || 0),
      // 빌 평균 = cal_real_amt / sb_ord_cnt
      cal_avg_amt: (Number(r.sb_ord_cnt) || 0) !== 0
        ? Math.round(((Number(r.sb_real_amt) || 0) - (Number(r.sb_dst_amt) || 0)) / (Number(r.sb_ord_cnt) || 1))
        : 0,
    }));
  }, []);

  const enrichBranchData = useCallback((rows) => {
    return rows.map(r => ({
      ...r,
      cal_rtn_amt: (Number(r.sb_rtn_amt) || 0) + (Number(r.sb_ccl_amt) || 0) * -1,
      cal_dst_amt: (Number(r.sb_gd_dst_amt) || 0) + (Number(r.sb_dst_amt) || 0),
      cal_real_amt: (Number(r.sb_real_amt) || 0) - (Number(r.sb_dst_amt) || 0),
    }));
  }, []);

  const enrichGoodsData = useCallback((rows) => {
    // 전체 합계 (수량비, 매출비 계산용)
    const totalRealQty = rows.reduce((s, r) => s + (Number(r.sbg_real_qty) || 0), 0);
    const totalRealAmt = rows.reduce((s, r) => {
      return s + ((Number(r.sbg_real_amt) || 0) - (Number(r.sbg_dst_amt) || 0));
    }, 0);

    return rows.map(r => {
      const realAmt = (Number(r.sbg_real_amt) || 0) - (Number(r.sbg_dst_amt) || 0);
      const realQty = Number(r.sbg_real_qty) || 0;
      return {
        ...r,
        cal_real_amt: realAmt,
        cal_dst_amt: (Number(r.sbg_gd_dst_amt) || 0) + (Number(r.sbg_dst_amt) || 0),
        cal_real_uc: realQty !== 0 ? Math.round(realAmt / realQty) : 0,
        real_qty_per: totalRealQty !== 0 ? Math.round((realQty / totalRealQty) * 10000) / 100 : 0,
        real_amt_per: totalRealAmt !== 0 ? Math.round((realAmt / totalRealAmt) * 10000) / 100 : 0,
      };
    });
  }, []);

  /* ─── 조회 ─── */
  const doSearch = useCallback(async () => {
    setLoading(true);
    try {
      setSearched(true);

      if (activeTab === 'shop' || activeTab === 'branch') {
        const endpoint = activeTab === 'shop' ? 'shop-list' : 'branch-list';
        const json = await apiFetch(`/api/bsn-mst-hq-rtv/${endpoint}`, {
          h_id:    filters.h_id,
          s_id:    filters.s_id,
          b_id:    filters.b_id,
          shop_id: filters.shop_id,
          bsn_dt:  dates.fromDate,
        });
        if (!json) return; // aborted

        if (activeTab === 'shop') {
          setShopData(enrichShopData(json));
        } else {
          setBranchData(enrichBranchData(json));
        }
      } else {
        // 탭3: 상품 합산 조회
        const json = await apiFetch('/api/bsn-mst-hq-rtv/goods-list', {
          h_id:    filters.h_id,
          s_id:    filters.s_id,
          shop_id: filters.shop_id,
          fm_dt:   goodsDates.fromDate,
          to_dt:   goodsDates.toDate,
          merge_kiosk_opt: mergeKioskOpt,
        });
        if (!json) return; // aborted
        setGoodsData(enrichGoodsData(json));
      }
    } catch (e) {
      showMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, [activeTab, filters, dates, goodsDates, mergeKioskOpt, enrichShopData, enrichBranchData, enrichGoodsData]);

  /* ─── 버튼 핸들러 ─── */
  const onButton = useCallback((action) => {
    if (action === 'search') {
      if (!filters.h_id) { showMsg('본사를 선택하세요.'); return; }
      // 탭3(상품)은 브랜드 필수, 매장은 ALL 허용
      if (activeTab === 'goods') {
        if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
      }
      doSearch();
    }
    if (action === 'close') onClose?.();
  }, [filters, activeTab, doSearch, onClose]);

  /* ─── 탭 변경 ─── */
  const handleTabChange = useCallback((tabKey) => {
    setActiveTab(tabKey);
    setSearched(false);
  }, []);

  /* ─── 탭1 더블클릭 → 일매출 통합현황 팝업 ─── */
  const [detailPopup, setDetailPopup] = useState(null);

  const handleShopDblClick = useCallback((row) => {
    if (!row?.sbm_shop_id) return;
    setDetailPopup({
      h_id:    row.sbm_h_id    || filters.h_id,
      s_id:    row.sbm_s_id    || filters.s_id,
      shop_id: row.sbm_shop_id,
      bsn_dt:  dates.fromDate,
    });
  }, [filters, dates]);

  /* ESC로 팝업 닫기 */
  useEffect(() => {
    if (!detailPopup) return;
    const onKey = (e) => { if (e.key === 'Escape') setDetailPopup(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detailPopup]);

  /* ─── 현재 탭에 따른 데이터/컬럼 ─── */
  const currentData = activeTab === 'shop' ? shopData
    : activeTab === 'branch' ? branchData
    : goodsData;

  const currentColumns = activeTab === 'shop' ? SHOP_COLUMNS
    : activeTab === 'branch' ? BRANCH_COLUMNS
    : GOODS_COLUMNS;

  const currentGridId = activeTab === 'shop' ? 'dw_1'
    : activeTab === 'branch' ? 'dw_2'
    : 'dw_3';

  /* ─── render ─── */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh',
                  overflow: 'hidden', position: 'relative' }}>

      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={onButton}
      >
        {/* 탭1/2: 단일 날짜, 탭3: 기간 범위 */}
        {activeTab !== 'goods' ? (
          <div className="toolbar-date">
            <label className="filter-label">조회일</label>
            <SingleDatePicker
              value={dates.fromDate}
              onChange={(v) => setDates({ fromDate: v, toDate: v })}
            />
          </div>
        ) : (
          <>
            <DateRangePicker
              fromDate={goodsDates.fromDate}
              toDate={goodsDates.toDate}
              onChange={setGoodsDates}
              label="기간"
            />
            <label className="filter-label" style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}
              title="키오스크의 [기본품목+옵션조합] 판매를 매핑 규칙에 따라 POS 완결형 단품코드로 재집계합니다.">
              <input
                type="checkbox"
                checked={mergeKioskOpt}
                onChange={(e) => setMergeKioskOpt(e.target.checked)}
              />
              키오스크 옵션조합 매핑 적용
            </label>
          </>
        )}
      </PageToolbar>

      {/* ─── 탭 ─── */}
      <div className="tab-header">
        {TABS.map(tab => (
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

      {/* ─── 안내 문구 (탭1 매장별에만, PB의 st_1과 동일) ─── */}
      {activeTab === 'shop' && (
        <div style={{ padding: '4px 16px', fontSize: 11, color: '#1976d2', flexShrink: 0 }}>
          ※더블 클릭 시 세부내역 조회가 가능합니다.
        </div>
      )}

      {/* ─── 그리드 ─── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId={currentGridId}
          columns={currentColumns}
          data={currentData}
          showFooter
          excelName={`실시간_매장별_${activeTab}`}
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          onRowDblClick={activeTab === 'shop' ? handleShopDblClick : undefined}
        />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />

      {/* ── 일매출 통합현황 팝업 ── */}
      {detailPopup && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.45)', zIndex: 9000,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }} onClick={() => setDetailPopup(null)}>
          <div style={{
            background: '#fff', borderRadius: 8,
            width: '92vw', height: '88vh',
            display: 'flex', flexDirection: 'column',
            boxShadow: '0 8px 32px rgba(0,0,0,0.25)',
            overflow: 'hidden',
          }} onClick={e => e.stopPropagation()}>
            <BmBgBcBdDay
              user={user}
              onClose={() => setDetailPopup(null)}
              initParams={detailPopup}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default BsnMstHqRtv;
