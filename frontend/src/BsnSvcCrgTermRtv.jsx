/**
 * BsnSvcCrgTermRtv – 봉사료 분석 (매출분석 > 봉사료 분석)
 * PB 원본: w_bsn_svc_crg_term_rtv (ccBussiness.pbl) / 메뉴 m_bsn_svc_crg_term_rtv
 * API: backend/business/bsn_svc_crg_term_rtv_router.py (/api/bsn-svc-crg)
 *
 * 탭 (PB 탭4 '봉사료 양식'은 PB 에서 숨김 → 전환 안 함)
 *   1) 봉사료 분석     : d_bsn_svc_crg_term_rtv — 봉사료 상품(gd_ref_id='SVC_CRG') 판매 내역
 *   2) 봉사료 양식     : 인쇄용. 매장별(d_bsn_svc_crg_term_prt_rtv) / 직원 월별 '봉사료 지급대장'(d_bsn_svc_crg_mm_prt_rtv)
 *                        / 직원 '친필서명 확인서'(d_bsn_svc_sign_freeform, 빈 양식)
 *   3) 봉사료 지급 등록 : d_stt_svc_crg_cret — 직원별 월 지급액 등록(stt_svc_crg). 봉사료 합계·지급 합계·잔액 표시
 * 조회 조건(PB tab selectionchanged): 탭1·매장별 양식 = 기간, 직원 월별 양식·지급 등록 = 월
 */
import React, { useState, useCallback, useRef, useMemo, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import MonthPicker from './MonthPicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort } from './fetchUtils';
import { numFmt } from './formatUtils';
import PbReport, { PbGrid } from './pbdw/PbReport';
import usePbSpecs from './pbdw/usePbSpecs';

/* [2026-11-26 신화푸드 회신 '직원 월별 봉사료 지급대장 없음'] 봉사료 분석 표·봉사료 양식(매장별·직원 월별)은 PB 양식 그대로 — /api/bsn-svc-crg-pb */
const PB_DW = { list: 'd_bsn_svc_crg_term_rtv', term: 'd_bsn_svc_crg_term_prt_rtv', month: 'd_bsn_svc_crg_mm_prt_rtv' };
const PB_DWS = Object.values(PB_DW);

const MENU_ID = 'm_bsn_svc_crg_term_rtv';

const TABS = [
  { key: 'list', label: '봉사료 분석' },
  { key: 'prt',  label: '봉사료 양식' },
  { key: 'pay',  label: '봉사료 지급 등록' },
];

/* ── 포맷 (PB format) ── */
const dateFmt = (v) => (v ? String(v).slice(0, 10) : '');
/** 'DD일  HH:MM' */
const dayTimeFmt = (v) => {
  if (!v) return '';
  const m = String(v).match(/^\d{4}-\d{2}-(\d{2})T(\d{2}):(\d{2})/);
  return m ? `${m[1]}일 ${m[2]}:${m[3]}` : String(v);
};
const dtFmt = (v) => (v ? String(v).slice(0, 16).replace('T', ' ') : '');
const GD_ST = { S: '일반', N: '상품' };
const ODR_ST = { H: '테이블', D: '배달', P: '포장' };
/** 원천징수액 = 금액 × 5.5% (PB compute ssc_amt * 0.055) */
const withhold = (amt) => Math.round((Number(amt) || 0) * 0.055);
const thisMonth = () => new Date().toISOString().slice(0, 7);

/* ── 탭1 컬럼 (PB d_bsn_svc_crg_term_rtv 화면 순서) ── */
const COLS_LIST = [
  { key: 'shop_nm',        label: '매장명',       width: 150 },
  { key: 'bsn_dt',         label: '일자',         width: 92, align: 'center', format: dateFmt },
  { key: 'bsn_no',         label: '판매 번호',    width: 72, align: 'center' },
  { key: 'bg_otd_val_3',   label: '봉사료명',     width: 100 },
  { key: 'gd_nm',          label: '상품명',       width: 140 },
  { key: 'svc_crg_amt',    label: '금액',         width: 100, type: 'num' },
  { key: 'gd_st',          label: '구분',         width: 56, align: 'center', format: (v) => GD_ST[v] || v || '' },
  { key: 'bg_odr_dt',      label: '주문시간',     width: 90, align: 'center', format: dayTimeFmt },
  { key: 'b_crg_dt',       label: '결제 시간',    width: 90, align: 'center', format: dayTimeFmt },
  { key: 'b_amt',          label: '총 판매금액',  width: 100, type: 'num' },
  { key: 'b_rtn_amt',      label: '반품 금액',    width: 86, type: 'num' },
  { key: 'b_ccl_amt',      label: '취소 금액',    width: 86, type: 'num' },
  { key: 'b_gd_dst_amt',   label: '단품 할인',    width: 86, type: 'num' },
  { key: 'b_dst_amt',      label: '주문 할인',    width: 86, type: 'num' },
  { key: 'b_real_amt',     label: '매출 금액',    width: 100, type: 'num' },
  { key: 'b_vos_amt',      label: '공급가액',     width: 90, type: 'num' },
  { key: 'b_tax_amt',      label: '세액',         width: 82, type: 'num' },
  { key: 'b_taxf_amt',     label: '면세액',       width: 82, type: 'num' },
  { key: 'b_trd_amt',      label: '절사 금액',    width: 82, type: 'num' },
  { key: 'b_rcb_amt',      label: '결제 금액',    width: 100, type: 'num' },
  { key: 'b_cash_amt',     label: '현금',         width: 96, type: 'num' },
  { key: 'b_crt_amt',      label: '카드',         width: 100, type: 'num' },
  { key: 'b_vcr_amt',      label: '상품권',       width: 82, type: 'num' },
  { key: 'b_tick_amt',     label: '후불',         width: 82, type: 'num' },
  { key: 'b_pnt_amt',      label: '포인트',       width: 82, type: 'num' },
  { key: 'b_oln_amt',      label: '계좌 입금',    width: 82, type: 'num' },
  { key: 'b_etc_amt',      label: 'PP카드',       width: 90, type: 'num' },
  { key: 'b_rcv_amt',      label: '현금 받은금액', width: 96, type: 'num' },
  { key: 'b_smh_amt',      label: '거스름돈',     width: 90, type: 'num' },
  { key: 'b_cash_rct_amt', label: '현/영 금액',   width: 96, type: 'num' },
  { key: 'b_svc_crg_amt',  label: '봉사료',       width: 86, type: 'num' },
  { key: 'cs_id',          label: '고객 ID',      width: 86 },
  { key: 'cs_nm',          label: '고객명',       width: 96 },
  { key: 'b_odr_st',       label: '판매 형태',    width: 76, align: 'center', format: (v) => ODR_ST[v] || v || '' },
  { key: 'b_odr_pos_id',   label: '주문 POS',     width: 90, align: 'center' },
  { key: 'b_crg_pos_id',   label: '결제 POS',     width: 90, align: 'center' },
  { key: 'cret_usrid',     label: '등록ID',       width: 110 },
  { key: 'cret_dt',        label: '등록일',       width: 140, align: 'center', format: dtFmt },
  { key: 'mod_usrid',      label: '수정ID',       width: 110 },
  { key: 'mod_dt',         label: '수정일',       width: 140, align: 'center', format: dtFmt },
];

/* ── 탭3 컬럼 (PB d_stt_svc_crg_cret 화면 순서) ── */
const COLS_PAY = [
  { key: 'ssc_mm',      label: '월',         width: 76, align: 'center' },
  { key: 'shop_nm',     label: '매장명',     width: 150 },
  { key: 'if_id',       label: '사번',       width: 86, align: 'center' },
  { key: 'suser_nm',    label: '직원명',     width: 100 },
  { key: 'ssc_amt',     label: '금액',       width: 100, type: 'num', editable: true },
  { key: '_withhold',   label: '원천징수액', width: 100, type: 'num' },
  { key: 'memo',        label: 'Memo',       width: 260, editable: true },
  { key: 'live_yn',     label: '사용',       width: 52, type: 'checkbox', align: 'center', noSum: true },
  { key: 'suser_id',    label: '직원ID',     width: 86, align: 'center' },
  { key: 'cret_usrid',  label: '등록ID',     width: 110 },
  { key: 'cret_dt',     label: '등록일',     width: 140, align: 'center', format: dtFmt },
  { key: 'mod_usrid',   label: '수정ID',     width: 110 },
  { key: 'mod_dt',      label: '수정일',     width: 140, align: 'center', format: dtFmt },
];

/* ── 인쇄 (양식 영역만 출력) ── */
const PRINT_STYLE = (landscape) => `
@media print {
  body * { visibility: hidden !important; }
  #svc-print-area, #svc-print-area * { visibility: visible !important; }
  #svc-print-area { position: absolute; left: 0; top: 0; width: 100%; padding: 0 !important; overflow: visible !important; }
  #svc-print-area tr { page-break-inside: avoid; }
  @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 10mm; }
}`;
const P = {
  th: { border: '1px solid #333', padding: '4px 6px', fontWeight: 700, fontSize: 11, textAlign: 'center', background: '#f2f2f2', whiteSpace: 'nowrap' },
  td: { border: '1px solid #333', padding: '3px 6px', fontSize: 11, height: 22 },
};
P.tdR = { ...P.td, textAlign: 'right' };
P.tdC = { ...P.td, textAlign: 'center' };

/** 양식1: 매장별 봉사료 내역 (확인란 4칸 — 수기 서명용) */
const PrtTerm = ({ rows }) => {
  const sum = (k) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
      <thead>
        <tr>
          <th style={{ ...P.th, width: '12%' }} rowSpan={2}>매장명</th>
          <th style={{ ...P.th, width: '6%' }} rowSpan={2}>일자</th>
          <th style={{ ...P.th, width: '4%' }} rowSpan={2}>번호</th>
          <th style={{ ...P.th, width: '5%' }} rowSpan={2}>구분</th>
          <th style={{ ...P.th, width: '10%' }} rowSpan={2}>상품명</th>
          <th style={{ ...P.th, width: '8%' }} rowSpan={2}>주문 시간</th>
          <th style={{ ...P.th, width: '8%' }} rowSpan={2}>결제 시간</th>
          <th style={{ ...P.th, width: '4%' }} rowSpan={2}>수량</th>
          <th style={{ ...P.th, width: '7%' }} rowSpan={2}>봉사료</th>
          <th style={{ ...P.th, width: '8%' }} rowSpan={2}>결제금액</th>
          <th style={{ ...P.th, width: '7%' }} rowSpan={2}>현금</th>
          <th style={{ ...P.th, width: '7%' }} rowSpan={2}>카드</th>
          <th style={P.th} colSpan={4}>확인란</th>
        </tr>
        <tr>{[0, 1, 2, 3].map(i => <th key={i} style={{ ...P.th, height: 18 }} />)}</tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <td style={P.td}>{r.shop_nm}</td>
            <td style={P.tdC}>{dateFmt(r.bsn_dt).slice(5).replace('-', '/')}</td>
            <td style={P.tdC}>{r.bsn_no}</td>
            <td style={P.tdC}>{GD_ST[r.gd_st] || r.gd_st}</td>
            <td style={P.td}>{r.gd_nm}</td>
            <td style={P.tdC}>{dayTimeFmt(r.bg_odr_dt)}</td>
            <td style={P.tdC}>{dayTimeFmt(r.bg_stt_dt)}</td>
            <td style={P.tdR}>{numFmt(r.bg_qty)}</td>
            <td style={P.tdR}>{numFmt(r.bg_amt)}</td>
            <td style={P.tdR}>{numFmt(r.b_rcb_amt)}</td>
            <td style={P.tdR}>{numFmt(r.b_cash_amt)}</td>
            <td style={P.tdR}>{numFmt(r.b_crt_amt)}</td>
            {[0, 1, 2, 3].map(k => <td key={k} style={P.td} />)}
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr style={{ fontWeight: 700 }}>
          <td style={P.tdC} colSpan={7}>합계 ({rows.length}건)</td>
          <td style={P.tdR}>{numFmt(sum('bg_qty'))}</td>
          <td style={P.tdR}>{numFmt(sum('bg_amt'))}</td>
          <td style={P.tdR}>{numFmt(sum('b_rcb_amt'))}</td>
          <td style={P.tdR}>{numFmt(sum('b_cash_amt'))}</td>
          <td style={P.tdR}>{numFmt(sum('b_crt_amt'))}</td>
          <td style={P.td} colSpan={4} />
        </tr>
      </tfoot>
    </table>
  );
};

/** 양식2: 봉사료 지급대장 (직원 월별) */
const PrtMonth = ({ shop, rows }) => {
  const s = shop || {};
  const lab = { ...P.th, background: '#fafafa' };
  return (
    <div style={{ maxWidth: 820 }}>
      <div style={{ textAlign: 'center', fontSize: 24, fontWeight: 800, letterSpacing: 8, margin: '4px 0 16px' }}>봉사료 지급대장</div>
      <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
        <colgroup><col style={{ width: '17%' }} /><col style={{ width: '17%' }} /><col style={{ width: '22%' }} /><col style={{ width: '17%' }} /><col /></colgroup>
        <tbody>
          <tr>
            <td style={{ ...lab, lineHeight: 1.8 }} rowSpan={3}>사 업 자<br />인적사항</td>
            <td style={lab}>사업장소재지</td>
            <td style={P.td} colSpan={3}>{s.shop_ads_info}</td>
          </tr>
          <tr>
            <td style={lab}>상&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;호</td>
            <td style={P.td}>{s.shop_nm}</td>
            <td style={lab}>사업자 등록번호</td>
            <td style={P.td}>{s.shop_biz_no}</td>
          </tr>
          <tr>
            <td style={lab}>대&nbsp;&nbsp;표&nbsp;&nbsp;자</td>
            <td style={P.td}>{s.shop_onr_nm}</td>
            <td style={lab}>생년월일</td>
            <td style={P.td} />
          </tr>
        </tbody>
      </table>
      <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 13, margin: '18px 0 8px' }}>봉사료 수령사실 확인(수령인 기재)</div>
      <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
        <thead>
          <tr>{['연월일', '수령인성명', '생년월일', '봉사료 금액', '원천징수액', '수령확인'].map(h => <th key={h} style={P.th}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td style={P.tdC}>{dateFmt(r.ssc_to_dt)}</td>
              <td style={P.td}>{r.suser_nm}</td>
              <td style={P.td} />
              <td style={P.tdR}>{numFmt(r.ssc_amt)}</td>
              <td style={P.tdR}>{numFmt(withhold(r.ssc_amt))}</td>
              <td style={P.td} />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/** 양식3: 친필서명 확인서 (빈 양식 — 수령인이 직접 기재) */
const PrtSign = () => {
  const line = { borderBottom: '1px solid #333', display: 'inline-block', minWidth: 160, height: 18, verticalAlign: 'bottom' };
  return (
    <div style={{ maxWidth: 760, fontSize: 13, lineHeight: 2.2 }}>
      <div style={{ textAlign: 'center', fontSize: 24, fontWeight: 800, letterSpacing: 6, margin: '4px 0 18px' }}>친필서명 확인서</div>
      <div style={{ border: '1px solid #333', height: 260, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#666', marginBottom: 24 }}>
        주민등록증 또는 운전면허증 복사
      </div>
      <div>지급업소 상호 : <span style={line} />&nbsp;&nbsp;&nbsp;사업자등록번호 : <span style={line} /></div>
      <div>수령인 성명 : <span style={line} />&nbsp;&nbsp;&nbsp;생년월일 : <span style={{ ...line, minWidth: 120 }} />&nbsp;&nbsp;&nbsp;연락처 : <span style={{ ...line, minWidth: 120 }} /></div>
      <div>주 소 : <span style={{ ...line, minWidth: 560 }} /></div>
      <div style={{ marginTop: 18 }}>위 본인 <span style={{ ...line, minWidth: 110 }} /> 이(가) 봉사료 지급대장에 봉사료 수령사실을 확인하는데<br />사용하는 서명은 아래와 같습니다.</div>
      <div style={{ border: '1px solid #333', width: 420, height: 90, display: 'flex', alignItems: 'center', padding: '0 20px', margin: '10px 0 20px' }}>
        <b style={{ fontSize: 18 }}>서 명</b>
      </div>
      <div style={{ textAlign: 'right' }}>년&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;월&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;일</div>
      <div style={{ textAlign: 'right', marginTop: 12 }}>성명 <span style={{ ...line, minWidth: 140 }} /> (인)</div>
      <div style={{ textAlign: 'center', marginTop: 28, fontSize: 12 }}>※ 위 사항은 반드시 봉사료 수령자가 자필로 기재해야만 합니다.</div>
    </div>
  );
};

/** 직원 불러오기 (PB w_suser_list_pop: 매장 직원 전체, 이름·사번 거르기, 여러 명 선택) */
const StaffDialog = ({ staff, onOk, onCancel }) => {
  const [kw, setKw] = useState('');
  const [sel, setSel] = useState(() => new Set());
  const list = useMemo(() => {
    const k = kw.trim().toUpperCase();
    return k ? staff.filter(s => String(s.suser_nm).toUpperCase().includes(k) || String(s.if_id).toUpperCase().includes(k)) : staff;
  }, [staff, kw]);
  const toggle = (id) => setSel(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  return (
    <div className="modal-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ background: '#fff', width: 560, maxHeight: '80vh', display: 'flex', flexDirection: 'column', borderRadius: 4, boxShadow: '0 10px 30px rgba(0,0,0,.2)' }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid #e5e7eb', fontWeight: 700 }}>직원 불러오기</div>
        <div style={{ padding: '10px 16px', display: 'flex', gap: 8, alignItems: 'center' }}>
          <ClearableInput value={kw} onChange={e => setKw(e.target.value)} onClear={() => setKw('')}
            placeholder="직원명 또는 사번" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 220 }} />
          <span style={{ fontSize: 12, color: '#6b7280' }}>{sel.size}명 선택</span>
        </div>
        <div style={{ flex: 1, overflow: 'auto', borderTop: '1px solid #f0f0f0' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead><tr style={{ background: '#f8f8f8' }}>
              {['', '매장명', '사번', '직원명', '재직'].map(h => <th key={h} style={{ padding: 6, borderBottom: '1px solid #e5e7eb', position: 'sticky', top: 0, background: '#f8f8f8' }}>{h}</th>)}
            </tr></thead>
            <tbody>
              {list.map(s => (
                <tr key={s.suser_id} onClick={() => toggle(s.suser_id)} style={{ cursor: 'pointer', background: sel.has(s.suser_id) ? 'var(--sfg-primary-soft, #e8efe9)' : undefined }}>
                  <td style={{ padding: 6, textAlign: 'center' }}><input type="checkbox" readOnly checked={sel.has(s.suser_id)} /></td>
                  <td style={{ padding: 6 }}>{s.shop_nm}</td>
                  <td style={{ padding: 6, textAlign: 'center' }}>{s.if_id}</td>
                  <td style={{ padding: 6 }}>{s.suser_nm}</td>
                  <td style={{ padding: 6, textAlign: 'center', color: s.live_yn === 'Y' ? undefined : '#b42318' }}>{s.live_yn === 'Y' ? '재직' : '퇴사'}</td>
                </tr>
              ))}
              {list.length === 0 && <tr><td colSpan={5} style={{ padding: 20, textAlign: 'center', color: '#9ca3af' }}>직원이 없습니다.</td></tr>}
            </tbody>
          </table>
        </div>
        <div style={{ padding: '10px 16px', borderTop: '1px solid #e5e7eb', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="tbtn" onClick={onCancel} style={{ padding: '6px 14px' }}>취소</button>
          <button type="button" className="tbtn go" disabled={!sel.size} onClick={() => onOk(staff.filter(s => sel.has(s.suser_id)))}
            style={{ padding: '6px 14px', background: 'var(--sfg-primary, #184221)', color: '#fff', border: 'none' }}>추가</button>
        </div>
      </div>
    </div>
  );
};

const BsnSvcCrgTermRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [month, setMonth] = useState(thisMonth());
  const [tab, setTab] = useState('list');
  const [loading, setLoading] = useState(false);

  const [listData, setListData] = useState(null);
  const pbSpecs = usePbSpecs(PB_DWS);
  const [listSearched, setListSearched] = useState(false);

  const [prtKind, setPrtKind] = useState('term');   // term=매장별 / month=직원 월별 / sign=직원(친필서명)
  const [prtTerm, setPrtTerm] = useState(null);
  const [prtMonth, setPrtMonth] = useState(null);

  const [payData, setPayData] = useState([]);
  const [payDeleted, setPayDeleted] = useState([]);
  const [svcTotal, setSvcTotal] = useState(0);
  const [paySearched, setPaySearched] = useState(false);
  const [payUid, setPayUid] = useState(null);   // 선택 행(_uid) — 정렬과 무관하게 원본 행을 찾기 위함
  const [staffDlg, setStaffDlg] = useState(null);
  const uidRef = useRef(0);

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  const singleShop = filters.shop_id && filters.shop_id !== 'ALL' && !String(filters.shop_id).includes(',');
  const useMonth = tab === 'pay' || (tab === 'prt' && prtKind === 'month');
  const base = () => ({ h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL' });

  const searchList = async () => {
    const d = await apiFetch('/api/bsn-svc-crg-pb/list', { ...base(), kind: 'list', fm_dt: dates.fromDate, to_dt: dates.toDate });
    if (!d) return;
    setListData(d); setListSearched(true);
  };
  const searchPrt = async () => {
    if (prtKind === 'sign') return;
    if (prtKind === 'term') {
      const d = await apiFetch('/api/bsn-svc-crg-pb/list', { ...base(), kind: 'term', fm_dt: dates.fromDate, to_dt: dates.toDate });
      if (d) setPrtTerm(d);
    } else {
      if (!singleShop) { showMsg('매장을 선택하세요.', 'warning'); return; }
      const d = await apiFetch('/api/bsn-svc-crg-pb/list', { ...base(), kind: 'month', fm_mm: month });
      if (d) setPrtMonth(d);
    }
  };
  const searchPay = async () => {
    const d = await apiFetch('/api/bsn-svc-crg/pay', { ...base(), ssc_mm: month });
    if (!d) return;
    setPayData((d.rows || []).map(r => ({ ...r, _uid: ++uidRef.current })));
    setPayDeleted([]); setSvcTotal(d.svc_total || 0); setPaySearched(true); setPayUid(null);
  };

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (tab === 'pay' && payData.some(r => r._dirty || !r.auto_pk) ) {
      setConfirmDlg({ show: true, type: 'warning', message: '저장하지 않은 내용이 있습니다. 다시 조회할까요?',
        onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); run(searchPay); } });
      return;
    }
    run(tab === 'list' ? searchList : tab === 'prt' ? searchPrt : searchPay);
  };
  const run = async (fn) => {
    setLoading(true);
    try { await fn(); } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); }
    finally { setLoading(false); }
  };

  /* PB dw_shop itemchanged: 지급 등록 탭에서 매장을 바꾸면 다시 조회 */
  const firstRef = useRef(true);
  useEffect(() => {
    if (firstRef.current) { firstRef.current = false; return; }
    if (tab === 'pay' && filters.h_id && filters.s_id) { setPayData([]); run(searchPay); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.shop_id]);

  /* ── 지급 등록 편집 ── */
  const payView = useMemo(() => payData.map(r => ({ ...r, _withhold: withhold(r.ssc_amt) })), [payData]);
  const payTotal = useMemo(() => payData.reduce((s, r) => s + (Number(r.ssc_amt) || 0), 0), [payData]);
  const viewRef = useRef(payView); viewRef.current = payView;
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = viewRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    const v = key === 'ssc_amt' ? (value === '' ? '' : Number(String(value).replace(/,/g, '')) || 0) : value;
    setPayData(prev => prev.map(r => r._uid === target._uid ? { ...r, [key]: v, _dirty: true } : r));
  }, []);

  const openStaff = async () => {
    if (!singleShop) { showMsg('매장을 선택하세요.', 'warning'); return; }
    if (!paySearched) { showMsg('먼저 조회하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const list = await apiFetch('/api/suser/staff-list', { ...base(), include_retired: 'Y' });
      if (!list) return;
      // staff-list 응답 키는 대문자 → 소문자로 맞춤
      setStaffDlg(list.map(s => Object.fromEntries(Object.entries(s).map(([k, v]) => [k.toLowerCase(), v]))));
    } catch (e) { showMsg('직원 조회 오류: ' + (e?.message || e), 'error'); }
    finally { setLoading(false); }
  };
  const addStaff = (picked) => {
    setStaffDlg(null);
    const dup = picked.find(s => payData.some(r => r.suser_id === s.suser_id));
    if (dup) { showMsg(`${dup.suser_nm} 님은 이미 등록된 직원입니다.\n기존 직원 자료를 수정하시기 바랍니다.`, 'warning'); return; }
    setPayData(prev => [...prev, ...picked.map(s => ({
      _uid: ++uidRef.current, _dirty: true, auto_pk: null,
      ssc_mm: month, shop_id: filters.shop_id, shop_nm: s.shop_nm, suser_id: s.suser_id, suser_nm: s.suser_nm,
      if_id: s.if_id, ssc_amt: '', live_yn: 'Y', memo: '',
    }))]);
  };

  const savePay = async (deleted = payDeleted, data = payData, silent = false) => {
    const rows = data.filter(r => r._dirty || !r.auto_pk);
    if (!rows.length && !deleted.length) { if (!silent) showMsg('변경된 내용이 없습니다.', 'info'); return; }
    const bad = rows.findIndex(r => !Number(r.ssc_amt));
    if (bad >= 0) { showMsg(`${rows[bad].suser_nm} 님의 금액을 입력하세요.`, 'warning'); return; }
    setLoading(true);
    try {
      const res = await apiFetch('/api/bsn-svc-crg/pay/save', null, {
        method: 'POST', body: JSON.stringify({ ...base(), ssc_mm: month, rows, deleted }),
      });
      if (!res) return;
      showMsg(`저장했습니다. (추가 ${res.inserted} · 수정 ${res.updated} · 삭제 ${res.deleted})`, 'success');
      await searchPay();
    } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); }
    finally { setLoading(false); }
  };

  const doSave = () => {
    if (tab !== 'pay') return;
    if (!singleShop) { showMsg('매장을 선택하세요.', 'warning'); return; }
    const n = payData.filter(r => r._dirty || !r.auto_pk).length + payDeleted.length;
    if (!n) { showMsg('변경된 내용이 없습니다.', 'info'); return; }
    setConfirmDlg({ show: true, message: `${n}건을 저장하시겠습니까?`,
      onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); savePay(); } });
  };
  const doDelete = () => {
    if (tab !== 'pay') return;
    const target = payData.find(r => r._uid === payUid);
    if (!target) { showMsg('선택된 항목이 없습니다.', 'warning'); return; }
    if (!target.auto_pk) { setPayData(prev => prev.filter(r => r._uid !== target._uid)); setPayUid(null); return; }
    setConfirmDlg({ show: true, type: 'error', message: `${target.suser_nm} 님의 지급 내역을 삭제하시겠습니까?`,
      onOk: () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        const rest = payData.filter(r => r._uid !== target._uid);
        savePay([...payDeleted, target.auto_pk], rest);   // PB: 삭제 후 바로 저장(ue_save 'D')
      } });
  };

  const handleButton = (k) => {
    if (k === 'search') doSearch();
    else if (k === 'save') doSave();
    else if (k === 'delete') doDelete();
    else if (k === 'close') onClose?.();
  };

  const prtLandscape = prtKind === 'term';
  const prtReady = prtKind === 'sign' || (prtKind === 'term' ? prtTerm : prtMonth);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: tab === 'pay', save: tab === 'pay', close: true }}
          onButton={handleButton}>
          {useMonth
            ? <MonthPicker value={month} onChange={setMonth} label={tab === 'pay' ? '지급월' : '조회월'} />
            : <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" />}
          {tab === 'prt' && (
            <div className="toolbar-radio-group">
              {[['term', '매장별'], ['month', '직원 월별'], ['sign', '직원(친필서명)']].map(([k, l]) => (
                <label key={k}><input type="radio" name="svc-prt" checked={prtKind === k} onChange={() => setPrtKind(k)} />{l}</label>
              ))}
            </div>
          )}
        </PageToolbar>
      </div>

      <div className="tab-header">
        {TABS.map(t => (
          <button type="button" key={t.key} className={`tab-btn ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>{t.label}</button>
        ))}
      </div>

      {tab === 'list' && (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
          {pbSpecs[PB_DW.list] && listData
            ? <PbGrid spec={pbSpecs[PB_DW.list]} data={listData} excelName={`봉사료분석_${dates.fromDate}_${dates.toDate}`} />
            : <div style={{ padding: 20, color: '#9ca3af', fontSize: 13 }}>{listSearched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}</div>}
        </div>
      )}

      {tab === 'prt' && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <style>{PRINT_STYLE(prtLandscape)}</style>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 14px', borderBottom: '1px solid #e5e7eb', background: '#fafafa', flexShrink: 0 }}>
            <span style={{ fontSize: 12, color: '#6b7280' }}>
              {prtKind === 'term' && `기간 ${dates.fromDate} ~ ${dates.toDate} · 매장별 봉사료 내역`}
              {prtKind === 'month' && `${month} · 봉사료 지급대장 (매장 1곳)`}
              {prtKind === 'sign' && '친필서명 확인서 (빈 양식 — 수령인이 직접 기재)'}
            </span>
            <span style={{ flex: 1 }} />
            <button type="button" className="tbtn" disabled={!prtReady} onClick={() => window.print()}
              style={{ padding: '6px 16px', background: 'var(--sfg-primary, #184221)', color: '#fff', border: 'none', borderRadius: 2, fontWeight: 700 }}>🖨️ 인쇄</button>
          </div>
          <div id="svc-print-area" style={{ flex: 1, overflow: 'auto', padding: '14px 18px', background: '#fff' }}>
            {prtKind === 'sign' && <PrtSign />}
            {prtKind === 'term' && (prtTerm
              ? (prtTerm.rows?.length ? <PbReport specs={pbSpecs} data={prtTerm} excelName={`봉사료양식_매장별_${dates.fromDate}_${dates.toDate}`} printTitle="봉사료 양식" /> : <Empty text="조회 결과가 없습니다." />)
              : <Empty text="조회 버튼을 눌러 데이터를 조회하세요." />)}
            {prtKind === 'month' && (prtMonth
              ? <>{!prtMonth.rows?.length && <div style={{ fontSize: 12, color: '#9ca3af', marginBottom: 6 }}>해당 월의 지급 등록 내역이 없습니다. (빈 지급대장 양식)</div>}
                  <PbReport specs={pbSpecs} data={prtMonth} excelName={`봉사료지급대장_${month}`} printTitle="봉사료 지급대장" /></>
              : <Empty text="매장과 월을 고른 뒤 조회 버튼을 누르세요." />)}
          </div>
        </div>
      )}

      {tab === 'pay' && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 22, padding: '8px 14px', borderBottom: '1px solid #e5e7eb', background: '#fafafa', flexShrink: 0, fontSize: 13 }}>
            <span><b>{month.slice(5)}월</b> 봉사료 합계 금액: <b>{numFmt(svcTotal)}원</b></span>
            <span>지급 합계 금액: <b>{numFmt(payTotal)}원</b></span>
            <span>잔액: <b style={{ color: svcTotal - payTotal < 0 ? 'var(--sfg-danger, #b42318)' : undefined }}>{numFmt(svcTotal - payTotal)}원</b></span>
            <span style={{ flex: 1 }} />
            <button type="button" className="tbtn" onClick={openStaff} style={{ padding: '6px 14px' }}>👤 직원 불러오기</button>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <DataGrid menuId={MENU_ID} gridId="dw_3" columns={COLS_PAY} data={payView} showFooter cancelField="live_yn"
              onCellChange={handleCellChange} onRowClick={(row) => setPayUid(row?._uid ?? null)}
              excelName="봉사료지급" sheetName="봉사료 지급"
              emptyMessage={paySearched ? '지급 등록 내역이 없습니다. [직원 불러오기]로 추가하세요.' : '매장·지급월을 고른 뒤 조회 버튼을 누르세요.'} />
          </div>
        </div>
      )}

      {staffDlg && <StaffDialog staff={staffDlg} onOk={addStaff} onCancel={() => setStaffDlg(null)} />}
      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg(p => ({ ...p, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

const Empty = ({ text }) => <div style={{ padding: 40, textAlign: 'center', color: '#9ca3af' }}>{text}</div>;

export default BsnSvcCrgTermRtv;
