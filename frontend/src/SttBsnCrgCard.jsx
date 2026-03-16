import React, { useState, useCallback } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import AlertDialog from './AlertDialog';
import MonthPicker from './MonthPicker';
import { useAbort } from './fetchUtils';

const MENU_ID = 'm_stt_bsn_crg_acq';

// ── 날짜 포맷 ──────────────────────────────────────────────────────────────
const dateFmt = (v) => v ? String(v).slice(0, 10) : '';                          // YYYY-MM-DD
const dtFmt  = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';  // YYYY-MM-DD HH:MM:SS

// PB DDLB: bc_crg_pt values="정상\tL/취소\tD/승\tC"
const crgPtFmt = (v) => ({ L: '정상', D: '취소', C: '승' })[v] || v || '';

// PB DDLB: flag (tab3-all) values="매출\tA/입금\tB/상품권\tC/선불카드\tD"
const flagAllFmt = (v) => ({ A: '매출', B: '입금', C: '상품권', D: '선불카드' })[v] || v || '';

// PB checkbox: apv_flag on="Y" off="N"
const chkFmt = (v) => v === 'Y' ? '✓' : '';

// live_yn은 반대: Y=살아있음(취소아님), N=취소됨 → 취소 컬럼이므로 N일때 ✓
const cancelChkFmt = (v) => v === 'N' ? '✓' : '';

// ── 컬럼 정의 ──────────────────────────────────────────────────────────────

const COLS_SUM_ALL = [
  { key: 'card_nm',             label: '카드사명',    width: 130 },
  { key: 'sdc_day',             label: '영업 일수',   width: 72,  type: 'num' },
  { key: 'sbc_gnr_amt',         label: '총 금액',     width: 110, type: 'num' },
  { key: 'sbc_ccl_amt',         label: '취소 금액',   width: 100, type: 'num' },
  { key: 'sbc_real_amt',        label: '실결제 금액', width: 110, type: 'num' },
  { key: 'sbc_apv_amt',         label: 'POS 금액',    width: 110, type: 'num' },
  { key: 'sbc_apv_mkr_amt',     label: '단말기 금액', width: 110, type: 'num' },
  { key: 'sbc_cnt',             label: '총 횟수',     width: 72,  type: 'num' },
  { key: 'sbc_apv_cnt',         label: 'POS 횟수',    width: 72,  type: 'num' },
  { key: 'sbc_apv_mkr_cnt',     label: '단말기 횟수', width: 80,  type: 'num' },
  { key: 'sbc_ccl_cnt',         label: '취소 횟수',   width: 72,  type: 'num' },
  { key: 'sbc_odr_apv_cnt',     label: 'POS 주문',    width: 72,  type: 'num' },
  { key: 'sbc_odr_apv_mkr_cnt', label: '단말기 주문', width: 82,  type: 'num' },
  { key: 'sbc_odr_gnr_cnt',     label: '전체 주문',   width: 72,  type: 'num' },
  { key: 'sbc_odr_ccl_cnt',     label: '취소 주문',   width: 72,  type: 'num' },
  { key: 'sbc_no',              label: '매입사 ID',   width: 90,  align: 'center' },
];

const COLS_ACQ_SUM = [
  { key: 'sbc_van_nm',          label: 'VAN 명칭',    width: 80  },
  { key: 'card_nm',             label: '카드사명',     width: 130 },
  { key: 'sdc_day',             label: '영업 일수',    width: 72,  type: 'num' },
  { key: 'sbc_gnr_amt',         label: '전체 금액',    width: 110, type: 'num' },
  { key: 'sbc_ccl_amt',         label: '취소 금액',    width: 100, type: 'num' },
  { key: 'sbc_real_amt',        label: '실결제 금액',  width: 110, type: 'num' },
  { key: 'sbc_apv_amt',         label: 'POS 금액',     width: 110, type: 'num' },
  { key: 'sbc_apv_mkr_amt',     label: '단말기 금액',  width: 110, type: 'num' },
  { key: 'sbc_cnt',             label: '총 횟수',      width: 72,  type: 'num' },
  { key: 'sbc_apv_cnt',         label: 'POS 횟수',     width: 72,  type: 'num' },
  { key: 'sbc_apv_mkr_cnt',     label: '단말기 횟수',  width: 80,  type: 'num' },
  { key: 'sbc_ccl_cnt',         label: '취소 횟수',    width: 72,  type: 'num' },
  { key: 'sbc_odr_apv_cnt',     label: 'POS 주문',     width: 72,  type: 'num' },
  { key: 'sbc_odr_apv_mkr_cnt', label: '단말기 주문',  width: 82,  type: 'num' },
  { key: 'sbc_odr_gnr_cnt',     label: '전체 주문',    width: 72,  type: 'num' },
  { key: 'sbc_odr_ccl_cnt',     label: '취소 주문',    width: 72,  type: 'num' },
  { key: 'sbc_no',              label: '매입사 ID',    width: 90,  align: 'center' },
];

// tabpage_1/2 건별 공통
const COLS_ACQ_DETAIL = [
  { key: 'flag',        label: '구분',        width: 75,  align: 'center' },
  { key: 'bsn_dt',     label: '일자',        width: 95,  align: 'center', format: dateFmt },
  { key: 'bsn_no',     label: '판매번호',    width: 70,  type: 'num' },
  { key: 'card_nm',    label: '카드명',      width: 120 },
  { key: 'bc_amt',     label: '결제 금액',   width: 100, type: 'num' },
  { key: 'bc_crg_pt',  label: '상태',        width: 50,  align: 'center', format: crgPtFmt },
  { key: 'live_yn',    label: '포스취소',    width: 70,  align: 'center', format: cancelChkFmt },
  { key: 'bc_apv_dt',  label: '실 승인일자', width: 150, align: 'center', format: dtFmt },
  { key: 'bc_card_nb', label: '카드 번호',   width: 170 },
  { key: 'bc_biz_no',  label: '가맹점 번호', width: 125 },
  { key: 'bc_apv_nb',  label: '승인번호',    width: 115 },
  { key: 'bc_apv_ver', label: 'VER',         width: 50,  align: 'center' },
  { key: 'pos_id',     label: 'POS',         width: 85 },
  { key: 'acq_id',     label: '매입사 ID',   width: 90,  align: 'center' },
];

// tabpage_3 매출 (d_bsn_crg_card) — apv_flag, shop_nm, memo 포함
const COLS_TAB3_CARD = [
  { key: 'bsn_dt',     label: '일자',        width: 95,  align: 'center', format: dateFmt },
  { key: 'bsn_no',     label: '판매번호',    width: 70,  type: 'num' },
  { key: 'card_nm',    label: '카드명',      width: 120 },
  { key: 'bc_amt',     label: '결제 금액',   width: 100, type: 'num' },
  { key: 'bc_crg_pt',  label: '상태',        width: 50,  align: 'center', format: crgPtFmt },
  { key: 'apv_flag',   label: 'POS 승인',    width: 70,  align: 'center', format: chkFmt },
  { key: 'live_yn',    label: 'POS 취소',    width: 70,  align: 'center', format: cancelChkFmt },
  { key: 'bc_apv_dt',  label: '실 승인일자', width: 150, align: 'center', format: dtFmt },
  { key: 'bc_card_nb', label: '카드 번호',   width: 170 },
  { key: 'bc_biz_no',  label: '가맹점 번호', width: 125 },
  { key: 'bc_apv_nb',  label: '승인번호',    width: 115 },
  { key: 'bc_apv_ver', label: 'VER',         width: 50,  align: 'center' },
  { key: 'pos_id',     label: 'POS',         width: 85 },
  { key: 'acq_id',     label: '매입사 ID',   width: 90,  align: 'center' },
  { key: 'shop_nm',    label: '매장명',      width: 120 },
  { key: 'memo',       label: '매장정보',    width: 200 },
];

// tabpage_3 전체 (d_bsn_crg_card_all) — flag + apv_flag + shop_nm + memo
const COLS_TAB3_ALL = [
  { key: 'flag',        label: '구분',        width: 75,  align: 'center', format: flagAllFmt },
  { key: 'bsn_dt',     label: '일자',        width: 95,  align: 'center', format: dateFmt },
  { key: 'shop_nm',    label: '매장명',      width: 120 },
  { key: 'bsn_no',     label: '판매번호',    width: 70,  type: 'num' },
  { key: 'card_nm',    label: '카드명',      width: 120 },
  { key: 'bc_amt',     label: '결제 금액',   width: 100, type: 'num' },
  { key: 'bc_crg_pt',  label: '상태',        width: 50,  align: 'center', format: crgPtFmt },
  { key: 'apv_flag',   label: 'POS 승인',    width: 70,  align: 'center', format: chkFmt },
  { key: 'bc_apv_dt',  label: '실 승인일자', width: 150, align: 'center', format: dtFmt },
  { key: 'bc_card_nb', label: '카드 번호',   width: 170 },
  { key: 'bc_biz_no',  label: '가맹점 번호', width: 125 },
  { key: 'bc_apv_nb',  label: '승인번호',    width: 115 },
  { key: 'bc_apv_ver', label: 'VER',         width: 50,  align: 'center' },
  { key: 'pos_id',     label: 'POS',         width: 85 },
  { key: 'acq_id',     label: '매입사 ID',   width: 90,  align: 'center' },
  { key: 'memo',       label: '매장정보',    width: 200 },
];

// tabpage_4 단말기승인 내역 (d_bsn_apv_mkr_dtl) — 프리폼 리포트
// PB 헤더 순서: 일자 / 시간 / 매장명 / No / 상품명 / 승인금액 / 카드사 / 승인번호(수기)
// PB flag DDLB 없음 (A/B/C/D 그대로), 매장별 그루핑+소계
const tab4FlagFmt = (v) => ({ A: '매출', B: '미선수금', C: '상품권', D: '선불카드' })[v] || v || '';
const timeFmt = (v) => v ? String(v).slice(11, 19) : '';  // HH:MM:SS

const COLS_TAB4_MKR_DTL = [
  { key: 'bsn_dt',     label: '일자',          width: 95,  align: 'center', format: dateFmt },
  { key: 'bc_apv_dt',  label: '시간',          width: 80,  align: 'center', format: timeFmt },
  { key: 'shop_nm',    label: '매장명',        width: 130 },
  { key: 'bsn_no',     label: 'No',            width: 60,  type: 'num' },
  { key: 'gd_nm',      label: '상품명',        width: 250 },
  { key: 'bc_amt',     label: '승인 금액',     width: 110, type: 'num' },
  { key: 'card_nm',    label: '카드사',        width: 110 },
  { key: 'bc_apv_nb',  label: '승인번호(수기)', width: 120 },
  { key: 'flag',       label: '구분',          width: 75,  align: 'center', format: tab4FlagFmt },
];

// ── 탭/라디오 정의 ──────────────────────────────────────────────────────────
const TABS = [
  { id: 'tab1', label: '집계 분석' },
  { id: 'tab2', label: '카드사별 세부 내역' },
  { id: 'tab3', label: '전체 승인 내역' },
  { id: 'tab4', label: '단말기승인 내역' },
  { id: 'tab5', label: '단말기승인 월별 금액' },
];

const TAB1_RADIOS = [
  { value: 'all', label: '전체 카드',          endpoint: 'tab1-all', cols: COLS_SUM_ALL,    needSid: false },
  { value: 'acq', label: '매출',               endpoint: 'tab1-acq', cols: COLS_ACQ_SUM,    needSid: true  },
  { value: 'ppc', label: '선불카드 구매',      endpoint: 'tab1-ppc', cols: COLS_ACQ_DETAIL, needSid: true  },
  { value: 'bec', label: '상품권 판매',        endpoint: 'tab1-bec', cols: COLS_ACQ_DETAIL, needSid: true  },
  { value: 'bct', label: '미/선수금 카드입금', endpoint: 'tab1-bct', cols: COLS_ACQ_DETAIL, needSid: true  },
];

const TAB2_RADIOS = [
  { value: 'all', label: '전체',              endpoint: 'tab2-all', cols: COLS_ACQ_DETAIL },
  { value: 'acq', label: '매출',              endpoint: 'tab2-acq', cols: COLS_ACQ_DETAIL },
  { value: 'bec', label: '상품권 판매',       endpoint: 'tab2-bec', cols: COLS_ACQ_DETAIL },
  { value: 'bct', label: '미/선수금 카드입금',endpoint: 'tab2-bct', cols: COLS_ACQ_DETAIL },
  { value: 'ppc', label: '선불카드 구매',     endpoint: 'tab2-ppc', cols: COLS_ACQ_DETAIL },
];

// ★ PB: rb_1=전체, rb_2=매출(기본선택), rb_3=상품권, rb_4=미선수금, rb_14=선불카드
const TAB3_RADIOS = [
  { value: 'all',  label: '전체',              endpoint: 'tab3-all',  cols: COLS_TAB3_ALL  },
  { value: 'card', label: '매출',              endpoint: 'tab3-card', cols: COLS_TAB3_CARD },
  { value: 'bec',  label: '상품권 판매',       endpoint: 'tab3-bec',  cols: COLS_TAB3_CARD },
  { value: 'bct',  label: '미/선수금 카드입금',endpoint: 'tab3-bct',  cols: COLS_TAB3_CARD },
  { value: 'ppc',  label: '선불카드 구매',     endpoint: 'tab3-ppc',  cols: COLS_TAB3_CARD },
];

// ── 카드사별 그루핑 소계 (tab2용) ───────────────────────────────────────────
const insertGroupSubtotals = (rows) => {
  if (!rows || rows.length === 0) return rows;
  const result = [];
  let currentAcqId = null;
  let groupRows = [];
  const flushGroup = () => {
    if (groupRows.length === 0) return;
    result.push(...groupRows);
    const groupAmt = groupRows
      .filter(r => r.live_yn === 'Y')
      .reduce((sum, r) => sum + (Number(r.bc_amt) || 0), 0);
    result.push({
      _isSubtotal: true, flag: '', bsn_dt: '', bsn_no: '',
      card_nm: groupRows[0]?.card_nm || '',
      bc_amt: groupAmt,
      bc_crg_pt: '', live_yn: 'N',
      bc_apv_dt: '', bc_card_nb: '', bc_biz_no: '',
      bc_apv_nb: '', bc_apv_ver: '', pos_id: '',
      acq_id: groupRows[0]?.acq_id || '',
    });
    groupRows = [];
  };
  for (const row of rows) {
    if (row.acq_id !== currentAcqId) { flushGroup(); currentAcqId = row.acq_id; }
    groupRows.push(row);
  }
  flushGroup();
  return result;
};

// ── 공통 서브바 스타일 ─────────────────────────────────────────────────────
const subbarStyle = {
  padding: '6px 12px', borderBottom: '1px solid #eee', flexShrink: 0,
  display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap',
};

// ── 메인 컴포넌트 ──────────────────────────────────────────────────────────
const SttBsnCrgCard = ({ user, onClose }) => {
  const { apiFetch } = useAbort();

  const [activeTab, setActiveTab] = useState('tab1');
  const [dates, setDates]         = useState(getDefaultDates());
  const [filters, setFilters]     = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });

  const [tab1Radio, setTab1Radio] = useState('all');
  const [tab1Data, setTab1Data]   = useState([]);
  const [tab1Loading, setTab1Loading] = useState(false);

  const [tab2Radio, setTab2Radio] = useState('all');
  const [tab2Data, setTab2Data]   = useState([]);
  const [tab2Loading, setTab2Loading] = useState(false);

  // ★ tab3: 라디오 기본값 'card'=매출 (PB rb_2 checked=true)
  const [tab3Radio, setTab3Radio]     = useState('card');
  const [tab3CbxPos, setTab3CbxPos]   = useState(true);   // cbx_1 포스승인 (기본 체크)
  const [tab3CbxMkr, setTab3CbxMkr]   = useState(true);   // cbx_2 단말기승인 (기본 체크)
  const [tab3RawData, setTab3RawData] = useState([]);       // 원본 (필터 전)
  const [tab3Loading, setTab3Loading] = useState(false);

  const [tab4Data, setTab4Data]       = useState([]);
  const [tab4Loading, setTab4Loading] = useState(false);

  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  // ── tabpage_5 상태 (월 선택 + 크로스탭) ──
  const [tab5Month, setTab5Month]     = useState(() => {
    const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [tab5Data, setTab5Data]       = useState([]);
  const [tab5Loading, setTab5Loading] = useState(false);

  // ★ tab3 클라이언트 필터 (PB ue_filter 로직)
  // cbx_1(포스승인) 해제 → apv_flag='N'만 표시 (단말기만)
  // cbx_2(단말기승인) 해제 → apv_flag='Y'만 표시 (포스만)
  const tab3Data = tab3RawData.filter(row => {
    if (!row.apv_flag) return true;
    if (!tab3CbxPos && row.apv_flag === 'Y') return false;
    if (!tab3CbxMkr && row.apv_flag === 'N') return false;
    return true;
  });

  const doSearch = useCallback(async () => {
    const baseParams = {
      h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id,
      shop_id: filters.shop_id, fm_dt: dates.fromDate, to_dt: dates.toDate,
    };

    if (activeTab === 'tab1') {
      const radio = TAB1_RADIOS.find(r => r.value === tab1Radio);
      if (radio.needSid && !filters.s_id) { showMsg('지사를 선택하세요.'); return; }
      setTab1Loading(true); setTab1Data([]);
      try {
        const data = await apiFetch(`/api/stt-bsn-crg-card/${radio.endpoint}`, baseParams);
        if (!data) return;
        setTab1Data(data);
      } catch (e) { showMsg('조회 오류: ' + e.message); }
      finally { setTab1Loading(false); }

    } else if (activeTab === 'tab2') {
      const radio = TAB2_RADIOS.find(r => r.value === tab2Radio);
      if (!filters.s_id) { showMsg('지사를 선택하세요.'); return; }
      setTab2Loading(true); setTab2Data([]);
      try {
        let rows = await apiFetch(`/api/stt-bsn-crg-card/${radio.endpoint}`, baseParams);
        if (!rows) return;
        if (tab2Radio === 'all' || tab2Radio === 'acq') rows = insertGroupSubtotals(rows);
        setTab2Data(rows);
      } catch (e) { showMsg('조회 오류: ' + e.message); }
      finally { setTab2Loading(false); }

    } else if (activeTab === 'tab3') {
      const radio = TAB3_RADIOS.find(r => r.value === tab3Radio);
      if (!filters.s_id) { showMsg('지사를 선택하세요.'); return; }
      setTab3Loading(true); setTab3RawData([]);
      try {
        const data = await apiFetch(`/api/stt-bsn-crg-card/${radio.endpoint}`, baseParams);
        if (!data) return;
        setTab3RawData(data);
      } catch (e) { showMsg('조회 오류: ' + e.message); }
      finally { setTab3Loading(false); }

    } else if (activeTab === 'tab4') {
      if (!filters.s_id) { showMsg('지사를 선택하세요.'); return; }
      setTab4Loading(true); setTab4Data([]);
      try {
        const data = await apiFetch(`/api/stt-bsn-crg-card/tab4-mkr-dtl`, baseParams);
        if (!data) return;
        setTab4Data(data);
      } catch (e) { showMsg('조회 오류: ' + e.message); }
      finally { setTab4Loading(false); }

    } else if (activeTab === 'tab5') {
      if (!filters.s_id) { showMsg('지사를 선택하세요.'); return; }
      // PB: fm_dt = 해당 월 1일, to_dt = 해당 월 말일
      const fm = `${tab5Month}-01`;
      const lastDay = new Date(Number(tab5Month.slice(0, 4)), Number(tab5Month.slice(5, 7)), 0).getDate();
      const to = `${tab5Month}-${String(lastDay).padStart(2, '0')}`;
      setTab5Loading(true); setTab5Data([]);
      try {
        const data = await apiFetch(`/api/stt-bsn-crg-card/tab5-mkr-month`, {
          h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id,
          shop_id: filters.shop_id, fm_dt: fm, to_dt: to,
        });
        if (!data) return;
        setTab5Data(data);
      } catch (e) { showMsg('조회 오류: ' + e.message); }
      finally { setTab5Loading(false); }
    }
  }, [activeTab, tab1Radio, tab2Radio, tab3Radio, tab5Month, filters, dates, apiFetch]);

  const onButton = useCallback((action) => {
    if (action === 'search') doSearch();
    else if (action === 'close') onClose?.();
  }, [doSearch, onClose]);

  const tab1Info = TAB1_RADIOS.find(r => r.value === tab1Radio);
  const tab2Info = TAB2_RADIOS.find(r => r.value === tab2Radio);
  const tab3Info = TAB3_RADIOS.find(r => r.value === tab3Radio);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={onButton}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" />
      </PageToolbar>

      <div style={{ display: 'flex', borderBottom: '2px solid #ddd', background: '#f8f8f8', flexShrink: 0 }}>
        {TABS.map(t => (
          <button key={t.id} onClick={() => setActiveTab(t.id)}
            style={{ padding: '8px 16px', border: 'none',
              borderBottom: activeTab === t.id ? '2px solid #1890ff' : '2px solid transparent',
              background: 'none', cursor: 'pointer',
              fontWeight: activeTab === t.id ? 700 : 400,
              color: activeTab === t.id ? '#1890ff' : '#555', fontSize: 13 }}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ── tabpage_1 ── */}
      <div style={{ display: activeTab === 'tab1' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        <div className="toolbar-radio-group" style={subbarStyle}>
          {TAB1_RADIOS.map(r => (
            <label key={r.value}><input type="radio" name="tab1radio" value={r.value}
              checked={tab1Radio === r.value} onChange={() => { setTab1Radio(r.value); setTab1Data([]); }} />
              <span>{r.label}</span></label>
          ))}
        </div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid key={`tab1_${tab1Radio}`} menuId={MENU_ID} gridId={`dw_tab1_${tab1Radio}`}
            columns={tab1Info.cols} data={tab1Data} loading={tab1Loading}
            cancelField="live_yn" showFooter excelName={`카드사별분석_집계_${tab1Info.label}`} />
        </div>
      </div>

      {/* ── tabpage_2 ── */}
      <div style={{ display: activeTab === 'tab2' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        <div className="toolbar-radio-group" style={subbarStyle}>
          {TAB2_RADIOS.map(r => (
            <label key={r.value}><input type="radio" name="tab2radio" value={r.value}
              checked={tab2Radio === r.value} onChange={() => { setTab2Radio(r.value); setTab2Data([]); }} />
              <span>{r.label}</span></label>
          ))}
        </div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid key={`tab2_${tab2Radio}`} menuId={MENU_ID} gridId={`dw_tab2_${tab2Radio}`}
            columns={tab2Info.cols} data={tab2Data} loading={tab2Loading}
            cancelField="live_yn" showFooter excelName={`카드사별분석_세부_${tab2Info.label}`}
            cellClassName={(row) => row._isSubtotal ? 'subtotal-row' : ''} />
        </div>
      </div>

      {/* ── tabpage_3: 전체 승인 내역 ── */}
      <div style={{ display: activeTab === 'tab3' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        <div style={subbarStyle}>
          <div className="toolbar-radio-group">
            {TAB3_RADIOS.map(r => (
              <label key={r.value}><input type="radio" name="tab3radio" value={r.value}
                checked={tab3Radio === r.value} onChange={() => { setTab3Radio(r.value); setTab3RawData([]); }} />
                <span>{r.label}</span></label>
            ))}
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', fontSize: 13 }}>
            <input type="checkbox" checked={tab3CbxPos} onChange={e => setTab3CbxPos(e.target.checked)} />
            포스승인
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', fontSize: 13 }}>
            <input type="checkbox" checked={tab3CbxMkr} onChange={e => setTab3CbxMkr(e.target.checked)} />
            단말기승인
          </label>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid key={`tab3_${tab3Radio}`} menuId={MENU_ID} gridId={`dw_tab3_${tab3Radio}`}
            columns={tab3Info.cols} data={tab3Data} loading={tab3Loading}
            cancelField="live_yn" showFooter excelName={`카드사별분석_승인내역_${tab3Info.label}`} />
        </div>
      </div>

      {/* ── tabpage_4: 단말기승인 내역 (PB 프리폼 리포트) ── */}
      <div style={{ display: activeTab === 'tab4' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        <div style={subbarStyle}>
          <button className="toolbar-btn"
            onClick={() => {
              const el = document.getElementById('tab4-print-area');
              if (!el) return;
              const win = window.open('', '_blank');
              win.document.write(`<html><head><title>단말기 승인 현황</title>
                <style>
                  body { font-family: '맑은 고딕', sans-serif; font-size: 12px; margin: 20px; }
                  table { width: 100%; border-collapse: collapse; }
                  th, td { padding: 5px 6px; border: 1px solid #999; }
                  th { background: #f0f0f0; font-weight: 700; }
                  td:nth-child(5), th:nth-child(5) { width: 40%; }
                  .sub { background: #e8f0ff; font-weight: 700; }
                  .total { border-top: 2px solid #111; font-weight: 700; font-size: 13px; }
                  .r { text-align: right; font-variant-numeric: tabular-nums; }
                  .c { text-align: center; }
                </style></head><body>${el.innerHTML}</body></html>`);
              win.document.close();
              win.focus();
              win.print();
              win.close();
            }}
            style={{ gap: 6 }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2"/>
              <rect x="6" y="14" width="12" height="8"/>
            </svg>
            인쇄
          </button>
        </div>
        <div id="tab4-print-area" style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '0 12px 12px' }}>
          {tab4Loading ? (
            <div className="grid-loading"><div className="spinner" /><span>조회 중...</span></div>
          ) : tab4Data.length === 0 ? (
            <div className="grid-empty">조회 버튼을 눌러 데이터를 조회하세요.</div>
          ) : (() => {
            // 매장별 그루핑
            const groups = [];
            let cur = null;
            for (const row of tab4Data) {
              if (!cur || cur.shop !== row.shop_nm) {
                cur = { shop: row.shop_nm, rows: [] };
                groups.push(cur);
              }
              cur.rows.push(row);
            }
            const grandTotal = tab4Data.reduce((s, r) => s + (Number(r.bc_amt) || 0), 0);
            const now = new Date();
            return (
              <div className="freeform-report">
                {/* ── 리포트 헤더 ── */}
                <div style={{ textAlign: 'center', fontSize: 18, fontWeight: 700, padding: '16px 0 8px', color: '#1f2937' }}>
                  [ 단말기 승인 현황 ]
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#4b5563', padding: '0 4px 10px' }}>
                  <span>기 간 : {dates.fromDate} ~ {dates.toDate}</span>
                  <span>출력일자 : {now.toISOString().slice(0, 10)} {now.toTimeString().slice(0, 8)}</span>
                </div>

                {/* ── 테이블 ── */}
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr style={{ borderTop: '2px solid #111', borderBottom: '2px solid #111' }}>
                      {['일자','시간','매장명','No','상품명','승인 금액','카드사','승인번호(수기)'].map((h, i) => (
                        <th key={i} style={{
                          padding: '7px 6px', fontWeight: 700, color: '#1f2937', textAlign: 'center',
                          whiteSpace: 'nowrap', background: '#f8f9fb',
                          width: [90, 70, 120, 50, 0, 100, 100, 110][i] || undefined,
                        }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {groups.map((g, gi) => {
                      const shopTotal = g.rows.reduce((s, r) => s + (Number(r.bc_amt) || 0), 0);
                      return (
                        <React.Fragment key={gi}>
                          {g.rows.map((row, ri) => (
                            <tr key={ri} style={{ borderBottom: '1px solid #e5e7eb' }}>
                              <td style={{ padding: '5px 6px', textAlign: 'center', whiteSpace: 'nowrap' }}>{dateFmt(row.bsn_dt)}</td>
                              <td style={{ padding: '5px 6px', textAlign: 'center', whiteSpace: 'nowrap' }}>{timeFmt(row.bc_apv_dt)}</td>
                              <td style={{ padding: '5px 6px', whiteSpace: 'nowrap' }}>{row.shop_nm || ''}</td>
                              <td style={{ padding: '5px 6px', textAlign: 'center' }}>{row.bsn_no}</td>
                              <td style={{ padding: '5px 6px' }}>{row.gd_nm || ''}</td>
                              <td style={{ padding: '5px 6px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                                {Number(row.bc_amt) ? Number(row.bc_amt).toLocaleString() : ''}
                              </td>
                              <td style={{ padding: '5px 6px', whiteSpace: 'nowrap' }}>{row.card_nm || ''}</td>
                              <td style={{ padding: '5px 6px' }}>{row.bc_apv_nb || ''}</td>
                            </tr>
                          ))}
                          {/* 매장별 소계 (PB group trailer) */}
                          <tr style={{ borderBottom: '2px solid #d1d5db', background: '#f0f7ff' }}>
                            <td colSpan={5} style={{ padding: '6px 6px', fontWeight: 700, textAlign: 'right', color: '#1f2937' }}>
                              {g.shop} 소계 ({g.rows.length}건)
                            </td>
                            <td style={{ padding: '6px 6px', fontWeight: 700, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                              {shopTotal.toLocaleString()}
                            </td>
                            <td colSpan={2} />
                          </tr>
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr style={{ borderTop: '2px solid #111' }}>
                      <td colSpan={5} style={{ padding: '8px 6px', fontWeight: 700, fontSize: 13, textAlign: 'right' }}>
                        총 합계 ({tab4Data.length}건)
                      </td>
                      <td style={{ padding: '8px 6px', fontWeight: 700, fontSize: 13, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        {grandTotal.toLocaleString()}
                      </td>
                      <td colSpan={2} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            );
          })()}
        </div>
      </div>

      {/* ── tabpage_5: 단말기승인 월별 금액 (크로스탭) ── */}
      <div style={{ display: activeTab === 'tab5' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        <div style={subbarStyle}>
          <MonthPicker value={tab5Month} onChange={setTab5Month} label="조회월" />
          <span style={{ fontSize: 11, color: '#9ca3af' }}>(단위: 만원)</span>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
          {tab5Loading ? (
            <div className="grid-loading"><div className="spinner" /><span>조회 중...</span></div>
          ) : tab5Data.length === 0 ? (
            <div className="grid-empty">조회 버튼을 눌러 데이터를 조회하세요.</div>
          ) : (() => {
            const maxDay = tab5Data[0]?.max_day || 31;
            const year = Number(tab5Month.slice(0, 4));
            const month = Number(tab5Month.slice(5, 7)) - 1;
            const dayNames = ['일', '월', '화', '수', '목', '금', '토'];
            return (
              <div className="cross-tab-wrap">
                <table className="cross-tab">
                  <thead>
                    <tr>
                      <th className="row-label" style={{ minWidth: 120 }}>매장명</th>
                      {Array.from({ length: maxDay }, (_, i) => {
                        const d = i + 1;
                        const dow = new Date(year, month, d).getDay();
                        const color = dow === 0 ? '#dc2626' : dow === 6 ? '#2563eb' : '#1d1f23';
                        return (
                          <th key={d} style={{ color, minWidth: 60 }}>
                            {d}<br /><span style={{ fontSize: 10 }}>({dayNames[dow]})</span>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {tab5Data.map((row, idx) => (
                      <tr key={idx}>
                        <td className="row-label">{row.shop_nm || ''}</td>
                        {Array.from({ length: maxDay }, (_, i) => {
                          const v = Number(row[`suws_dt_${String(i + 1).padStart(2, '0')}`]) || 0;
                          return (
                            <td key={i + 1} className="num">
                              {v === 0 ? '' : v.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })()}
        </div>
      </div>
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SttBsnCrgCard;
