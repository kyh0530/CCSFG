/**
 * KakaoGiftRtv – 카카오선물하기 조회 (PB: w_kakao_bsn_crg_rtv)
 *
 * 탭 구성:
 *   1. 매장별 합계 (shopSum)     – d_kakao_bsn_crg_shop_sum
 *   2. 세부내역    (detail)      – d_kakao_bsn_crg
 *   3. 정산 자료   (settlement)  – d_kakao_stt_bsn_crg (SHINHWA 전용)
 *   4. 정산 상세   (settlementDetail) – d_kakao_bsn_crg_dtl (SHINHWA 전용)
 */
import { useState, useCallback, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import './page-common.css';

const MENU_ID = 'm_kakao_bsn_crg_rtv';

/* ── 날짜·시간 포맷 ── */
const dateFmt = (v) => v ? String(v).slice(0, 10) : '';
const datetimeFmt = (v) => {
  if (!v) return '';
  const s = String(v);
  if (s.length >= 19) return s.slice(0, 10) + ' ' + s.slice(11, 19);
  if (s.length >= 10) return s.slice(0, 10);
  return s;
};

/* ── bc_crg_pt 코드 → 표시명 ── */
const crgPtMap = { L: '승인', D: '보류', C: '취소' };
const crgPtFmt = (v) => crgPtMap[v] || v || '';

/* ── vcr_id 코드 → 표시명 ── */
const vcrIdMap = { COOP: '상품권', PAYS: '금액권' };
const vcrIdFmt = (v) => vcrIdMap[v] || v || '';

/* [CCSFG 2026-11-13] 탭1·2·4 칸: PB 양식 보이는 칸을 PB 순서·이름으로, webCC 가 더한 칸은 뒤에 (매장정보·취소·카드 번호 추가) */
const ynCancel = (v) => (v === 'N' ? 'Y' : '');   // PB '취소' 칸 = bsn_crg.live_yn 'N'
/* ── 탭1: 매장별 합계 컬럼 (d_kakao_bsn_crg_shop_sum) ── */
const COLS_SHOP_SUM = [
  { key: 's_nm',           label: '브랜드명',           width: 120 },
  { key: 'shop_nm',        label: '매장명',             width: 140 },
  { key: 'bc_amt_pays',    label: '금액권 사용합계',    width: 130, type: 'num' },
  { key: 'bc_otd_use_amt', label: '금액권 잔액 합계',   width: 130, type: 'num' },
  { key: 'cnt_coop',       label: '상품권 건수',        width: 100, type: 'num' },
  { key: 'cnt_pays',       label: '금액권 건수',        width: 100, type: 'num' },
  { key: '_cnt_total',     label: '건수합계',           width: 100, type: 'num' },
  { key: 'bc_amt_coop',    label: '상품권 실사용',      width: 130, type: 'num' },
  { key: 'bc_amt',         label: '최종영수증 합계',    width: 130, type: 'num' },
  { key: 'shop_memo',      label: '매장정보',           width: 160 },
];

/* ── 탭2: 세부내역 컬럼 (d_kakao_bsn_crg) ── */
const COLS_DETAIL = [
  { key: 'shop_nm',        label: '매장명',       width: 140 },
  { key: 'bsn_dt',         label: '일자',         width: 100, align: 'center', format: dateFmt },
  { key: 'bsn_no',         label: '판매번호',     width: 80,  align: 'center' },
  { key: 'bc_amt',         label: '결제 금액',    width: 110, type: 'num' },
  { key: 'bc_crg_pt',      label: '상태',         width: 60,  align: 'center', format: crgPtFmt },
  { key: 'bc_apv_dt',      label: '실 승인일자',  width: 150, align: 'center', format: datetimeFmt },
  { key: 'bc_card_nb',     label: '카드 번호',    width: 200, align: 'center' },
  { key: 'card_nm',        label: '대행사',       width: 80,  align: 'center', format: vcrIdFmt },
  { key: 'bc_otd_use_amt', label: '잔액',         width: 100, type: 'num' },
  { key: 'bc_apv_nb',      label: '승인번호',     width: 130, align: 'center' },
  { key: 'live_yn',        label: '취소',         width: 50,  align: 'center', format: ynCancel },
  { key: 'b_real_amt',     label: '최종 영수증 금액', width: 120, type: 'num' },
  { key: 'bc_otd_acc_amt', label: '상품권 액면가액', width: 110, type: 'num' },
  { key: 'shop_memo',      label: '매장정보',     width: 160 },
];

/* ── 탭3: 정산 자료 컬럼 (d_kakao_stt_bsn_crg) ──
 *  POS 매출(bsn_crg)과 PAYS 정산(interface_data)을 UNION ALL로 합산 비교.
 *  - POS 매출: 카카오선물하기 결제 승인/취소 내역 (bc_* 컬럼)
 *  - PAYS 정산: 카카오 정산 데이터 (IFD_AMT* 컬럼)
 *  - 비교: POS 정산금액(결제금액×89%) vs PAYS 정산금액 차액 산출
 *  - 숨김: IFD_AMT3(미사용), IFD_AMT9, bc_otd_amt
 */
const hdrPos  = { headerStyle: { background: '#dbeafe', color: '#1e40af' } };  // POS 매출 (파랑)
const hdrPays = { headerStyle: { background: '#dcfce7', color: '#166534' } };  // PAYS 정산 (초록)
const hdrCmp  = { headerStyle: { background: '#fef3c7', color: '#92400e' } };  // 비교 (주황)

const COLS_SETTLEMENT = [
  { key: 'S_NM',                label: '브랜드명',       width: 120 },
  { key: 'SHOP_NM',            label: '매장명',         width: 140 },
  // ── POS 매출 (bsn_crg) ──
  { key: 'bc_amt',             label: '결제 금액',      width: 110, type: 'num', ...hdrPos },
  { key: 'BC_QTY',             label: '사용건',         width: 80,  type: 'num', ...hdrPos },
  { key: 'BC_CCL_QTY',         label: '취소건',         width: 80,  type: 'num', ...hdrPos },
  { key: 'bc_CCL_amt',         label: '취소 금액 합계',  width: 110, type: 'num', ...hdrPos },
  { key: 'bc_otd_acc_amt',     label: '액면가액',       width: 110, type: 'num', ...hdrPos },
  { key: 'bc_otd_use_amt',     label: '잔액',           width: 100, type: 'num', ...hdrPos },
  // ── PAYS 정산 (interface_data) ──
  { key: 'IFD_AMT1',           label: '액면가액',       width: 100, type: 'num', ...hdrPays },
  { key: 'IFD_QTY',            label: '사용건',         width: 80,  type: 'num', ...hdrPays },
  { key: 'IFD_CCL_qty',        label: '취소건',         width: 80,  type: 'num', ...hdrPays },
  { key: 'IFD_AMT2',           label: '발행가',         width: 100, type: 'num', ...hdrPays },
  { key: 'IFD_AMT5',           label: '사용금액 합계',  width: 110, type: 'num', ...hdrPays },
  { key: 'IFD_AMT4',           label: '잔액',           width: 100, type: 'num', ...hdrPays },
  { key: 'IFD_AMT6',           label: '수수료',         width: 100, type: 'num', ...hdrPays },
  { key: 'IFD_AMT7',           label: '정산금액 합계',  width: 110, type: 'num', ...hdrPays },
  { key: 'IFD_AMT8',           label: '할인금액',       width: 100, type: 'num', ...hdrPays },
  // ── POS vs PAYS 비교 ──
  { key: '_cal_pos_stt_amt',   label: '정산금액 합계(POS)', width: 120, type: 'num', ...hdrCmp },
  { key: '_cal_gap_amt',       label: '차액',           width: 100, type: 'num', ...hdrCmp },
  // ── 기타 ──
  { key: 'SHOP_MEMO',          label: '매장정보',       width: 160 },
];

/* ── 탭4: 정산 상세 컬럼 (d_kakao_bsn_crg_dtl) ──
 *  건별 POS 매출(bsn_crg) + LEFT JOIN PAYS 정산(interface_data) 비교.
 *  탭3과 동일 구조이나 매장 합산 없이 건별 상세 표시.
 *  숨김: IFD_AMT3(미사용), IFD_AMT9
 */
const COLS_SETTLEMENT_DTL = [
  { key: 'shop_nm',        label: '매장명',       width: 140 },
  { key: 'bsn_dt',         label: '일자',         width: 100, align: 'center', format: dateFmt },
  { key: 'bsn_no',         label: '판매번호',     width: 80,  align: 'center' },
  // ── POS 매출 ──
  { key: 'bc_crg_pt',      label: '상태',         width: 60,  align: 'center', format: crgPtFmt, ...hdrPos },
  { key: 'bc_amt',         label: '결제 금액',    width: 110, type: 'num', ...hdrPos },
  { key: 'bc_apv_dt',      label: '실 승인일자',  width: 150, align: 'center', format: datetimeFmt, ...hdrPos },
  { key: 'bc_card_nb',     label: '카드 번호',    width: 200, align: 'center', ...hdrPos },
  { key: 'bc_apv_nb',      label: '승인번호',     width: 130, align: 'center', ...hdrPos },
  { key: 'live_yn',        label: '취소',         width: 50,  align: 'center', format: ynCancel, ...hdrPos },
  // ── PAYS 정산 ──
  { key: 'IFD_AMT1',       label: '액면가액',     width: 100, type: 'num', ...hdrPays },
  { key: 'IFD_AMT2',       label: '발행가',       width: 100, type: 'num', ...hdrPays },
  { key: 'IFD_AMT5',       label: '사용금액',     width: 100, type: 'num', ...hdrPays },
  { key: 'IFD_AMT4',       label: '잔액',         width: 100, type: 'num', ...hdrPays },
  { key: 'IFD_AMT6',       label: '수수료',       width: 100, type: 'num', ...hdrPays },
  { key: 'IFD_AMT7',       label: '정산금액',     width: 100, type: 'num', ...hdrPays },
  { key: 'IFD_AMT8',       label: '할인금액',     width: 100, type: 'num', ...hdrPays },
  // ── POS vs PAYS 비교 ──
  { key: '_cal_pos_stt_amt', label: '정산금액(POS)', width: 110, type: 'num', ...hdrCmp },
  { key: '_cal_gap_amt',     label: '차액',          width: 100, type: 'num', ...hdrCmp },
  // ── 기타 ──
  { key: 'SHOP_MEMO',      label: '매장정보',     width: 160 },
  // ── webCC 가 더한 칸 ──
  { key: 'card_nm',        label: '대행사',       width: 80,  align: 'center', format: vcrIdFmt },
  { key: 'bc_otd_acc_amt', label: 'POS 액면가액', width: 100, type: 'num', ...hdrPos },
  { key: 'bc_otd_use_amt', label: 'POS 잔액',     width: 100, type: 'num', ...hdrPos },
];

/* ── 취소/보류 행 빨간색 표시 ── */
const cancelRowClass = (row) => {
  if (row.bc_crg_pt && row.bc_crg_pt !== 'L') return 'cancel-row';
  return '';
};

/* ── 탭 정의 ── */
const TABS_BASE = [
  { key: 'shopSum',           label: '매장별 합계',   api: '/api/etcRtv/kakaoGift/shopSum',           gridId: 'dw_1', columns: COLS_SHOP_SUM },
  { key: 'detail',            label: '세부내역',      api: '/api/etcRtv/kakaoGift/detail',            gridId: 'dw_2', columns: COLS_DETAIL },
];
const TABS_SHINHWA = [
  { key: 'settlement',        label: '정산 자료',     api: '/api/etcRtv/kakaoGift/settlement',        gridId: 'dw_3', columns: COLS_SETTLEMENT },
  { key: 'settlementDetail',  label: '정산 세부 자료',     api: '/api/etcRtv/kakaoGift/settlementDetail',  gridId: 'dw_4', columns: COLS_SETTLEMENT_DTL },
];


const KakaoGiftRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  /* ── SHINHWA 여부 ── */
  const isShinhwa = (user?.h_id || '').toUpperCase() === 'SHINHWA';
  const TABS = useMemo(() => isShinhwa ? [...TABS_BASE, ...TABS_SHINHWA] : TABS_BASE, [isShinhwa]);

  /* ── state ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '',
    s_id: user?.s_id || '',
    b_id: user?.b_id || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates]         = useState(getDefaultDates());
  const [activeTab, setActiveTab] = useState('shopSum');
  const [loading, setLoading]     = useState(false);
  const [searched, setSearched]   = useState(false);

  // 탭별 데이터 캐시
  const [dataMap, setDataMap] = useState({});

  // 탭2 필터: 전체/승인/취소
  const [crgFilter, setCrgFilter] = useState('L');   // PB 세부내역 라디오 기본 '정상' (2026-11-13)

  /* ── 현재 탭 정보 ── */
  const currentTab = TABS.find(t => t.key === activeTab) || TABS[0];

  /* ── 현재 탭 데이터 (필터 적용 + 계산 필드) ── */
  const currentData = useMemo(() => {
    let rows = dataMap[activeTab] || [];

    // 탭1: 건수합계 계산 필드
    if (activeTab === 'shopSum') {
      rows = rows.map(r => ({
        ...r,
        _cnt_total: (Number(r.cnt_coop) || 0) + (Number(r.cnt_pays) || 0),
      }));
    }

    // 탭2: 충전구분 필터 (전체/승인L/취소C)
    if (activeTab === 'detail' && crgFilter !== 'ALL') {
      rows = rows.filter(r => r.bc_crg_pt === crgFilter);
    }

    // 탭3·4: 정산금액(POS) = 결제금액 × 89%, 차액 = 정산금액(POS) - PAYS 정산금액
    if (activeTab === 'settlement' || activeTab === 'settlementDetail') {
      rows = rows.map(r => {
        const posAmt = Math.round((Number(r.bc_amt) || 0) * 0.89);
        return { ...r, _cal_pos_stt_amt: posAmt, _cal_gap_amt: posAmt - (Number(r.IFD_AMT7) || 0) };
      });
    }

    return rows;
  }, [dataMap, activeTab, crgFilter]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        h_id: filters.h_id,
        s_id: filters.s_id,
        shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate,
        to_dt: dates.toDate,
      };
      const data = await apiFetch(currentTab.api, params);
      if (!data) return;

      setDataMap(prev => ({ ...prev, [activeTab]: data }));
      setSearched(true);
    } catch (e) {
      showMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, [activeTab, filters, dates, currentTab]);

  /* ── 버튼 핸들러 ── */
  const onButton = (action) => {
    if (action === 'search') doSearch();
    else if (action === 'close') onClose?.();
  };

  /* ── 탭2/4에서 취소행 표시 여부 ── */
  const showCancel = activeTab === 'detail' || activeTab === 'settlementDetail';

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
        <DateRangePicker
          fromDate={dates.fromDate}
          toDate={dates.toDate}
          onChange={setDates}
          label="기간"
        />
      </PageToolbar>

      {/* ── 탭 헤더 ── */}
      <div className="tab-header">
        {TABS.map(tab => (
          <button
            key={tab.key}
            type="button"
            className={`tab-btn ${activeTab === tab.key ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── 탭2 전용: 필터 옵션 ── */}
      {activeTab === 'detail' && (
        <div style={{ padding: '6px 12px', borderBottom: '1px solid #e5e7eb', flexShrink: 0, display: 'flex', gap: 16, alignItems: 'center' }}>
          <div className="toolbar-radio-group">
            <span className="filter-label">구분:</span>
            {[['ALL', '전체'], ['L', '정상'], ['C', '취소']].map(([val, lbl]) => (
              <label key={val}>
                <input type="radio" name="crgFilter" value={val} checked={crgFilter === val} onChange={e => setCrgFilter(e.target.value)} />
                <span>{lbl}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* ── 그리드 영역 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          key={activeTab}
          menuId={MENU_ID}
          gridId={currentTab.gridId}
          columns={currentTab.columns}
          data={currentData}
          showFooter
          cancelField={showCancel ? 'live_yn' : undefined}
          rowClassName={showCancel ? cancelRowClass : undefined}
          excelName={`카카오선물하기_${currentTab.label}`}
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default KakaoGiftRtv;
