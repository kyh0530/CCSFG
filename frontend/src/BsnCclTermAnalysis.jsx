/**
 * BsnCclTermAnalysis – 취소 분석 (매출분석, PB 메뉴 m_bsn_ccl_term_analysis)  [CCSFG 2026-11-26 PB 양식으로 다시 짬]
 *
 * PB 원본 w_bsn_ccl_term_analysis — 기간 처음 이번 달 1일 ~ 오늘(PB 기간 목록 없음)
 *   취소 분석  d_bsn_ccl_term_analysis — 줄을 고르면 아래에 그 영수증 상품 d_bsn_ccl_term_analysis_dtl (PB rowfocuschanged)
 *   상품취소   d_bsn_ccl_term_analysis_goods · 주문취소 d_bsn_ccl_term_analysis_bsn_mst  — 위 셋은 매장 1곳(PB f_msg 401)
 *   취소 양식  매장 1곳 d_bsn_ccl_term_prt_cret / 매장 전체 d_bsn_ccl_term_prt_all_rtv (PB 양식 그대로 PbReport)
 *              '주문시간 ~ 취소시간 범위' 시각을 넣으면 그 시간 이상 걸린 취소만 (PB dp_1 ue_filter)
 *   일별 반품 내역 · 상품별 반품 내역 — webCC 추가 탭(맨 끝), 예전 API·표 그대로
 * 신화푸드 회신(2026-11-24): 취소분석·상품취소·주문취소 항목 순서·명칭 / 취소 양식 항목·데이터 전체적으로 틀림 → PB 양식 그대로.
 *   취소 양식 '취소 상세사유'(노란 칸) 클릭 → 공용 MemoCretDialog(PB w_memo_cret) → POST /api/bsn-ccl-term-pb/memo (BSN_GD_COOK) → 다시 조회.
 *     매장 1곳 조회에서만(PB: 매장 ALL 이면 입력 안 함). [2026-11-26]
 * API: /api/bsn-ccl-term-pb (PB 탭) · /api/bsn-rtn-rtv, /api/bsn-rtn-gd-rtv (반품 탭)
 */
import React, { useState, useCallback, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import MemoCretDialog from './MemoCretDialog';
import { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import PbReport, { PbGrid } from './pbdw/PbReport';
import usePbSpecs from './pbdw/usePbSpecs';
import { firstOfMonth, todayStr } from './pbTerm';

const MENU_ID = 'm_bsn_ccl_term_analysis';
const MEMO_CLICK = new Set(['bsn_gd_cook_memo']);   // BSN_GD_COOK.MEMO varchar(200)
const TABS = [   // PB tab_1 순서 + webCC 반품 탭
  { key: 'analysis', label: '취소 분석' },
  { key: 'goods', label: '상품취소' },
  { key: 'bsn_mst', label: '주문취소' },
  { key: 'prt', label: '취소 양식' },
  { key: 'rtn', label: '일별 반품 내역' },
  { key: 'rtnGoods', label: '상품별 반품 내역' },
];
const DW = {
  analysis: 'd_bsn_ccl_term_analysis', dtl: 'd_bsn_ccl_term_analysis_dtl', goods: 'd_bsn_ccl_term_analysis_goods',
  bsn_mst: 'd_bsn_ccl_term_analysis_bsn_mst', prt: 'd_bsn_ccl_term_prt_cret', prt_all: 'd_bsn_ccl_term_prt_all_rtv',
};
const DWS = Object.values(DW);

const dateFmt = (v) => (v ? String(v).slice(0, 10) : '');
const dateTimeFmt = (v) => {
  if (!v) return '';
  const s = String(v); const m = s.match(/(\d{2}):(\d{2})/);
  return m ? `${s.slice(0, 10)} ${m[1]}:${m[2]}` : s.slice(0, 10);
};
/* webCC 반품 탭 칸 — 예전 그대로 */
const COLS_RTN = [
  { key: 'shop_nm', label: '매장명', width: 120 },
  { key: 'bsn_dt', label: '일자', width: 95, align: 'center', format: dateFmt },
  { key: 'bsn_cancel_cnt', label: '반품횟수', width: 80, type: 'num' },
  { key: 'b_rtn_amt', label: '반품 금액', width: 100, type: 'num' },
  { key: 'b_real_amt', label: '매출 금액', width: 100, type: 'num' },
  { key: 'b_rcb_amt', label: '결제 금액', width: 100, type: 'num' },
  { key: 'b_cash_amt', label: '현금', width: 90, type: 'num' },
  { key: 'b_crt_amt', label: '카드', width: 90, type: 'num' },
  { key: 'b_cash_rct_amt', label: '현/영 금액', width: 100, type: 'num' },
  { key: 'b_odr_gd_cnt', label: '주문상품수', width: 80, type: 'num' },
];
const COLS_RTN_GD = [
  { key: 'bsn_dt', label: '일자', width: 95, align: 'center', format: dateFmt },
  { key: 'bsn_no', label: 'No', width: 60, type: 'num' },
  { key: 'gd_id', label: '상품코드', width: 80 },
  { key: 'gd_nm', label: '상품명', width: 150 },
  { key: 'bg_st', label: '형태', width: 60, align: 'center' },
  { key: 'gap_time', label: '시간차이(분)', width: 90, type: 'num' },
  { key: 'bg_odr_dt', label: '주문 시간', width: 130, align: 'center', format: dateTimeFmt },
  { key: 'bg_qty', label: '수량', width: 60, type: 'num' },
  { key: 'bg_uc', label: '단가', width: 80, type: 'num' },
  { key: 'bg_amt', label: '합계', width: 90, type: 'num' },
  { key: 'bg_real_amt', label: '실 반품 금액', width: 90, type: 'num' },
  { key: 'cret_usrid', label: '등록ID', width: 80 },
  { key: 'cret_dt', label: '등록일', width: 130, align: 'center', format: dateTimeFmt },
];

const BsnCclTermAnalysis = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));
  const [tab, setTab] = useState('analysis');
  const [res, setRes] = useState({});
  const [sel, setSel] = useState(null);          // 취소 분석에서 고른 줄
  const [dtl, setDtl] = useState(null);
  const [gapTm, setGapTm] = useState('');        // 취소 양식 '주문시간 ~ 취소시간 범위' (HH:MM)
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const [memoRow, setMemoRow] = useState(null);   // 취소 양식에서 '취소 상세사유'를 누른 줄
  const [memoBusy, setMemoBusy] = useState(false);
  const specs = usePbSpecs(DWS);
  const showMsg = (m, t = 'warning') => { setAlertMsg(m); setAlertType(t); };

  const doSearch = useCallback(async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    const shop = filters.shop_id || 'ALL';
    if (['analysis', 'goods', 'bsn_mst'].includes(tab) && shop === 'ALL') { showMsg('매장을 선택하세요.'); return; }   // PB f_msg 401
    setLoading(true);
    try {
      const base = { h_id: filters.h_id, s_id: filters.s_id, shop_id: shop, fm_dt: dates.fromDate, to_dt: dates.toDate };
      let d;
      if (tab === 'rtn' || tab === 'rtnGoods') {
        const rows = await apiFetch(tab === 'rtn' ? '/api/bsn-rtn-rtv' : '/api/bsn-rtn-gd-rtv', base);
        if (!rows) return;
        d = { rows };
      } else {
        d = await apiFetch('/api/bsn-ccl-term-pb/list', { ...base, kind: tab, b_id: filters.b_id || '' });
        if (!d) return;
      }
      setRes((p) => ({ ...p, [tab]: d }));
      if (tab === 'analysis') { setSel(null); setDtl(null); }
      if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info');
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally { setLoading(false); }
  }, [filters, dates, tab, apiFetch]);

  /* PB rowfocuschanged → 그 영수증의 상품 */
  const pickRow = useCallback((row) => {
    setSel(row);
    if (!row || row.bsn_no == null) return;
    apiFetchRaw('/api/bsn-ccl-term-pb/dtl', { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, bsn_dt: String(row.bsn_dt).slice(0, 10), bsn_no: row.bsn_no })
      .then((d) => d && setDtl(d))
      .catch((e) => showMsg('상세 조회 오류: ' + e.message, 'error'));
  }, [filters]);

  /* 취소 양식: 시각을 넣으면 '주문~취소 시간이 그 시간 이상'만 (PB: cal_date <> '1900-01-01' or cal_time > 입력) */
  const prtData = useMemo(() => {
    const d = res.prt; if (!d) return null;
    const m = gapTm.match(/^(\d{1,2}):?(\d{2})$/);
    if (!m) return d;
    const lim = `${m[1].padStart(2, '0')}:${m[2]}:00`;
    const rows = (d.rows || []).filter((r) => {
      const cd = String(r.cal_date ?? '').slice(0, 10);
      const ct = String(r.cal_time ?? '').match(/(\d{2}):(\d{2}):?(\d{2})?/);
      const t = ct ? `${ct[1]}:${ct[2]}:${ct[3] || '00'}` : '';
      return (cd && cd !== '1900-01-01') || t > lim;
    });
    return { ...d, rows };
  }, [res.prt, gapTm]);

  /* 취소 양식 '취소 상세사유' (PB dw_4 clicked → w_memo_cret '취소 상세사유' → BSN_GD_COOK 저장 → 다시 조회). 매장 전체 조회는 PB 도 입력 안 됨 */
  const prtShopOne = !!filters.shop_id && filters.shop_id !== 'ALL' && res.prt?.dw === DW.prt;
  const onPrtClick = useCallback((name, i, dw, row) => { if (name === 'bsn_gd_cook_memo' && row) setMemoRow(row); }, []);
  const saveMemo = async (text) => {
    if (!String(text || '').trim()) { setMemoRow(null); return; }   // PB: 빈 사유는 저장 안 함
    const r = memoRow;
    setMemoBusy(true);
    try {
      await apiFetchRaw('/api/bsn-ccl-term-pb/memo', null, {
        method: 'POST',
        body: JSON.stringify({
          h_id: r.bsn_gd_h_id || filters.h_id, s_id: r.bsn_gd_s_id || filters.s_id, shop_id: r.bsn_gd_shop_id || filters.shop_id,
          bsn_dt: String(r.bsn_dt ?? '').slice(0, 10), bsn_no: r.bsn_no, bg_no: r.bg_no, gd_id: r.gd_id, memo: text,
        }),
      });
      setMemoRow(null);
      showMsg('저장되었습니다.', 'success');   // PB f_msg 205
      doSearch();
    } catch (e) {
      showMsg('저장 오류: ' + e.message, 'error');
    } finally {
      setMemoBusy(false);
    }
  };

  const onButton = (k) => { if (k === 'search') doSearch(); else if (k === 'close') onClose?.(); };
  const empty = <div style={{ padding: 20, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>;
  const xl = (lbl) => `취소분석_${lbl}_${dates.fromDate}_${dates.toDate}`;
  const prtDw = res.prt?.dw || DW.prt;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }} onButton={onButton}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} showPreset={false} />
      </PageToolbar>
      <div className="tab-header">
        {TABS.map((t) => <button type="button" key={t.key} className={`tab-btn ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>{t.label}</button>)}
      </div>

      {tab === 'analysis' && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <div style={{ flex: 3, minHeight: 0, overflow: 'auto', padding: 8 }}>
            {specs[DW.analysis] && res.analysis
              ? <PbGrid spec={specs[DW.analysis]} data={res.analysis} onRowClick={pickRow} selected={(r) => r === sel} excelName={xl('취소분석')} />
              : empty}
          </div>
          <div style={{ flex: 2, minHeight: 0, overflow: 'auto', padding: 8, borderTop: '2px solid #e5e7eb' }}>
            {specs[DW.dtl] && dtl
              ? <PbGrid spec={specs[DW.dtl]} data={dtl} excelName={xl('취소상세')} />
              : <div style={{ padding: 12, color: '#9ca3af', fontSize: 12 }}>위 표에서 줄을 고르면 그 영수증의 상품이 여기에 나옵니다.</div>}
          </div>
        </div>
      )}
      {(tab === 'goods' || tab === 'bsn_mst') && (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
          {specs[DW[tab]] && res[tab] ? <PbGrid spec={specs[DW[tab]]} data={res[tab]} excelName={xl(TABS.find((t) => t.key === tab).label)} /> : empty}
        </div>
      )}
      {tab === 'prt' && (<>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderBottom: '1px solid #e5e7eb', flexWrap: 'wrap' }}>
          <span className="filter-label">주문시간 ~ 취소시간 범위:</span>
          <input value={gapTm} onChange={(e) => setGapTm(e.target.value.replace(/[^0-9:]/g, '').slice(0, 5))} placeholder="00:30"
            className="placeholder-faint" style={{ ...INPUT_STYLE, width: 70, textAlign: 'center' }} />
          <span style={{ fontSize: 12, fontWeight: 700, color: '#2563eb' }}>※주문-취소시간이 입력한 시간 이상 자료만 조회합니다.</span>
          {prtShopOne && <span style={{ fontSize: 12, color: '#6b7280' }}>· 노란 '취소 상세사유' 칸을 누르면 사유를 입력할 수 있습니다.</span>}
        </div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
          {specs[prtDw] && prtData ? <PbReport specs={specs} data={prtData} excelName={xl('취소양식')} printTitle="취소 양식"
              clickable={prtShopOne ? MEMO_CLICK : undefined} onObjectClick={prtShopOne ? onPrtClick : undefined} /> : empty}
        </div>
      </>)}
      {(tab === 'rtn' || tab === 'rtnGoods') && (
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid menuId={MENU_ID} gridId={tab === 'rtn' ? 'dw_rtn' : 'dw_rtn_gd'} columns={tab === 'rtn' ? COLS_RTN : COLS_RTN_GD}
            data={res[tab]?.rows || []} showFooter excelName={xl(tab === 'rtn' ? '일별반품' : '상품별반품')}
            emptyMessage="조회 버튼을 눌러 데이터를 조회하세요." />
        </div>
      )}

      <LoadingOverlay show={loading} />
      {memoRow && <MemoCretDialog title="취소 상세사유" value={memoRow.bsn_gd_cook_memo ?? ''} max={200} busy={memoBusy} okLabel="저장"
        onOk={saveMemo} onCancel={() => setMemoRow(null)} />}
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnCclTermAnalysis;
