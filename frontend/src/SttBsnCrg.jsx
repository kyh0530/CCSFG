/**
 * SttBsnCrg.jsx – 결제분석
 *
 * PB 원본: w_stt_bsn_crg (탭 4개) + webCC 추가 탭 2개
 *   기간 분석 (d_stt_bsn_crg_term) · 일별 분석 (d_stt_bsn_crg_day) · 온라인 결제 분석 (d_bsn_crg_online_dtl)
 *   · 현금영수증 조회 (d_bsn_crg_cash_rct_rtv, PbGrid, 식별번호 가림 — 2026-10-26 추가)
 *   webCC 추가: 결제별 면과세 분석 (d_stt_bsn_mst_vat) · 판매유형별 결제내역 (d_bsn_mst_rtv_odr_st_term)
 * [2026-12-10 신화푸드 회신] 기간·일별·온라인 탭도 PB 양식(PbGrid)으로 — 기간 분석 '건당 평균' 합계, 칸 이름·순서 PB 그대로
 */

import { useState, useCallback } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import usePbSpecs from './pbdw/usePbSpecs';

const MENU_ID = 'stt_bsn_crg';

/* ─── 날짜 포맷 유틸 ─── */
const dateFmt = (v) => {
  if (!v) return '';
  const s = String(v);
  if (s.length >= 10) return s.substring(0, 10);
  return s;
};

/* 요일 계산 */
const dayOfWeek = (v) => {
  if (!v) return '';
  const d = new Date(String(v).substring(0, 10));
  return ['일','월','화','수','목','금','토'][d.getDay()] || '';
};

/* ──────────────────────────────────────────────
   탭별 데이터 전처리 (조회 직후 계산 필드 추가)
   ────────────────────────────────────────────── */

/** 탭4: 결제별 면과세 분석 – 날짜 포맷 + 요일 */
function enrichTab4(rows) {
  return rows.map((r) => ({
    ...r,
    _day_nm: dayOfWeek(r.bsn_dt),
    bsn_dt:  dateFmt(r.bsn_dt),
  }));
}

/** 탭5: 판매유형별 결제내역 – 비율, 합계 */
function enrichTab5(rows) {
  return rows.map((r) => {
    const dAmt = Number(r.d_amt) || 0;
    const pAmt = Number(r.p_amt) || 0;
    const hAmt = Number(r.h_amt) || 0;
    const dCnt = Number(r.d_cnt) || 0;
    const pCnt = Number(r.p_cnt) || 0;
    const hCnt = Number(r.h_cnt) || 0;
    const sumAmt = dAmt + pAmt + hAmt;
    return {
      ...r,
      bsn_dt:   dateFmt(r.bsn_dt),
      _h_per:   sumAmt === 0 ? 0 : Number(((hAmt / sumAmt) * 100).toFixed(2)),
      _p_per:   sumAmt === 0 ? 0 : Number(((pAmt / sumAmt) * 100).toFixed(2)),
      _d_per:   sumAmt === 0 ? 0 : Number(((dAmt / sumAmt) * 100).toFixed(2)),
      _sum_cnt: dCnt + pCnt + hCnt,
      _sum_amt: sumAmt,
    };
  });
}

/** 탭 key → 전처리 함수 매핑 */
const ENRICH = {
  tab4: enrichTab4,
  tab5: enrichTab5,
};


/* ──────────────────────────────────────────────
   탭별 컬럼 정의 (format 함수 없음, 모두 실제 key 참조)
   ────────────────────────────────────────────── */

const COLS_TAB4 = [
  { key: 'shop_shop_nm',    label: '매장명',     width: 130 },
  { key: 'bsn_dt',          label: '일자',       width: 100, align: 'center' },
  { key: '_day_nm',          label: '요일',       width: 40,  align: 'center' },
  { key: 'sb_rcb_amt',      label: '결제 금액',  width: 120, type: 'num' },
  { key: 'sb_vos_amt',      label: '공급가액',   width: 110, type: 'num' },
  { key: 'sb_tax_amt',      label: '세액',       width: 100, type: 'num' },
  { key: 'sb_taxf_amt',     label: '면세액',     width: 100, type: 'num' },
  { key: 'sb_cash_amt',     label: '현금',       width: 100, type: 'num' },
  { key: 'cash_vos',        label: '공급가액',   width: 100, type: 'num' },
  { key: 'cash_tax',        label: '세액',       width: 80,  type: 'num' },
  { key: 'cash_taxf',       label: '면세액',     width: 100, type: 'num' },
  { key: 'sb_crt_amt',      label: '카드',       width: 100, type: 'num' },
  { key: 'card_vos',        label: '공급가액',   width: 100, type: 'num' },
  { key: 'card_tax',        label: '세액',       width: 80,  type: 'num' },
  { key: 'card_taxf',       label: '면세액',     width: 100, type: 'num' },
  { key: 'sb_cash_rct_amt', label: '현금영수증', width: 110, type: 'num' },
  { key: 'crct_vos',        label: '공급가액',   width: 100, type: 'num' },
  { key: 'crct_tax',        label: '세액',       width: 80,  type: 'num' },
  { key: 'crct_taxf',       label: '면세액',     width: 100, type: 'num' },
  { key: 'sb_oln_amt',      label: '온라인',     width: 100, type: 'num' },
  { key: 'oln_vos',         label: '공급가액',   width: 100, type: 'num' },
  { key: 'oln_tax',         label: '세액',       width: 80,  type: 'num' },
  { key: 'oln_taxf',        label: '면세액',     width: 100, type: 'num' },
  { key: 'cal_etc_amt',     label: '그 외 결제', width: 110, type: 'num' },
];

const COLS_TAB5 = [
  { key: 'bsn_dt',    label: '판매일자',     width: 110, align: 'center' },
  { key: 'h_cnt',     label: '매장건수',     width: 90,  type: 'num' },
  { key: 'h_amt',     label: '매장판매금액', width: 120, type: 'num' },
  { key: '_h_per',     label: '비율(%)',      width: 80,  type: 'num' },
  { key: 'p_cnt',     label: '포장건수',     width: 90,  type: 'num' },
  { key: 'p_amt',     label: '포장판매금액', width: 120, type: 'num' },
  { key: '_p_per',     label: '비율(%)',      width: 80,  type: 'num' },
  { key: 'd_cnt',     label: '배달건수',     width: 90,  type: 'num' },
  { key: 'd_amt',     label: '배달판매금액', width: 120, type: 'num' },
  { key: '_d_per',     label: '비율(%)',      width: 80,  type: 'num' },
  { key: '_sum_cnt',   label: '총건수',       width: 90,  type: 'num' },
  { key: '_sum_amt',   label: '총판매금액',   width: 120, type: 'num' },
];

const DWS = ['d_stt_bsn_crg_term', 'd_stt_bsn_crg_day', 'd_bsn_crg_online_dtl', 'd_bsn_crg_cash_rct_rtv'];   // PB 양식 탭

/* ─── 탭 정의 ─── */
const TABS = [
  { key: 'tab1', label: '기간 분석',          endpoint: '/pb', kind: 'term',   pbdw: 'd_stt_bsn_crg_term', needSid: false, needShop: false, noSum: ['bsn_dt'] },   // 결제일 = 날수(겹침)
  { key: 'tab2', label: '일별 분석',          endpoint: '/pb', kind: 'day',    pbdw: 'd_stt_bsn_crg_day', needSid: true,  needShop: false },
  { key: 'tab3', label: '온라인 결제 분석',   endpoint: '/pb', kind: 'online', pbdw: 'd_bsn_crg_online_dtl', needSid: true,  needShop: false },
  { key: 'cash', label: '현금영수증 조회',    endpoint: '/cash-rct',     pbdw: 'd_bsn_crg_cash_rct_rtv', needSid: true, needShop: false },
  { key: 'tab4', label: '결제별 면과세 분석', endpoint: '/tab4-vat',     cols: COLS_TAB4, gridId: 'dw_4', needSid: false, needShop: false },
  { key: 'tab5', label: '판매유형별 결제내역', endpoint: '/tab5-odr-st', cols: COLS_TAB5, gridId: 'dw_5', needSid: true,  needShop: true },
];

const SttBsnCrg = ({ user, onClose }) => {
  const { apiFetch } = useAbort();

  const [filters, setFilters] = useState({
    h_id:    user?.h_id    || '',
    s_id:    user?.s_id    || '',
    b_id:    user?.b_id    || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [activeTab, setActiveTab] = useState(0);
  const [tabData, setTabData] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);
  const specs = usePbSpecs(DWS);

  /* ── 조회 ── */
  const doSearch = useCallback(async (tabIdx) => {
    const tab = TABS[tabIdx ?? activeTab];
    setLoading(true);
    try {
      const raw = await apiFetch(`/api/stt_bsn_crg${tab.endpoint}`, {
        h_id:    filters.h_id,
        s_id:    filters.s_id,
        b_id:    filters.b_id,
        shop_id: filters.shop_id,
        fm_dt:   dates.fromDate,
        to_dt:   dates.toDate,
        ...(tab.kind ? { kind: tab.kind } : {}),
      });
      if (!raw) return;

      if (tab.pbdw) {   // PB 표 그대로 ({ dw, args, rows })
        setTabData((prev) => ({ ...prev, [tab.key]: raw }));
        if (!raw.rows?.length) showMsg('조회 결과가 없습니다.');
        return;
      }
      /* ★ 조회 직후 계산 필드 추가 (format 함수 대신) */
      const enrich = ENRICH[tab.key];
      const data = enrich ? enrich(raw) : raw;

      setTabData((prev) => ({ ...prev, [tab.key]: data }));
      if (!data.length) showMsg('조회 결과가 없습니다.');
    } catch (err) {
      showMsg(`조회 오류: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, [activeTab, filters, dates, apiFetch]);

  /* ── 버튼 핸들러 ── */
  const onButton = (action) => {
    if (action === 'search') {
      const tab = TABS[activeTab];
      if (tab.needSid && !filters.s_id) {
        showMsg('브랜드를 선택하세요.');
        return;
      }
      if (tab.needShop && (!filters.shop_id || filters.shop_id === 'ALL')) {
        showMsg('매장을 선택하세요.');
        return;
      }
      doSearch(activeTab);
    }
    if (action === 'close') onClose?.();
  };

  /* ── 탭 변경 ── */
  const handleTabChange = (idx) => {
    setActiveTab(idx);
  };

  const currentTab = TABS[activeTab];
  const currentData = currentTab.pbdw ? [] : (tabData[currentTab.key] || []);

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
        <DateRangePicker
          fromDate={dates.fromDate}
          toDate={dates.toDate}
          onChange={setDates}
          label="기간"
        />
      </PageToolbar>

      {/* ── 탭 헤더 (공용 표준 .tab-header/.tab-btn — 다른 화면과 통일) ── */}
      <div className="tab-header">
        {TABS.map((tab, idx) => (
          <button
            type="button"
            key={tab.key}
            className={`tab-btn ${activeTab === idx ? 'active' : ''}`}
            onClick={() => handleTabChange(idx)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── 그리드 영역 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: currentTab.pbdw ? 'auto' : 'hidden' }}>
        {currentTab.pbdw ? (
          specs[currentTab.pbdw] && tabData[currentTab.key]
            ? <PbGrid key={currentTab.key} spec={specs[currentTab.pbdw]} data={tabData[currentTab.key]} noSum={currentTab.noSum}
                excelName={`결제분석_${currentTab.label}`} />
            : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>
        ) : (
        <DataGrid
          key={currentTab.key}
          menuId={MENU_ID}
          gridId={currentTab.gridId}
          columns={currentTab.cols}
          data={currentData}
          showFooter
          excelName={`결제분석_${currentTab.label}`}
        />
        )}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SttBsnCrg;
