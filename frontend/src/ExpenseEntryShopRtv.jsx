/**
 * ExpenseEntryShopRtv – 매장별 입출금 분석 (입출금관리 > 매장별 입출금 분석)  [CCSFG 2026-10-26]
 * PB 원본: w_expense_entry_shop_rtv (ccexpense.pbl) / 메뉴 m_expense_entry_shop_rtv
 * API: backend/expense/expense_entry_rtv_router.py GET /api/expense-entry-rtv/shop?kind= · 양식 배치 /api/pbdw/specs
 *
 * 탭 (PB 그대로, PbGrid): 계정별 · 일자별 · 매장별 세부 내역 · 결제내역 · 미등록 통장 내역
 *  - 공통: 기간(PB ddlb_term, 기본 이번 달 1일 ~ 오늘), 입금/출금/전체 라디오(PB is_epse_dps_yn — 계정별 탭에 있고 모든 탭에 적용), 탭별 '전체조회'(삭제한 내역까지)
 *  - 매장별 세부 내역: '결제예정' 체크 시 기간 = 예정 시작 2개월 전 ~ 예정 끝 달 말일로 조회 + 결제예정일로 거름(PB ue_retrieve·ue_filter_all)
 *    거르기(PB ue_filter_all 그대로): 결제구분·결제여부 체크, CFM 전체/승인/미승인, 기안전표 생성/미생성, 통장 매칭/미매칭,
 *    내역·명칭·업체명·지출액·매장정보 검색('!' 로 시작하면 그 글자가 없는 줄만)
 *    [예금주 파일생성] 보이는 줄 → 엑셀(은행명·계좌번호(-·공백 뺌)·금액·예금주·법인명=매장정보), [내역 인쇄] 고른 줄부터 끝까지 인쇄 양식으로
 *  - 결제내역: 결제예정 기간 필수(시작일보다 작을 수 없음), 내역·명칭·업체명·지출액(결제액)·매장정보 검색, 통장 매칭/미매칭
 *  - 미등록 통장 내역: 매장 목록 → 줄을 누르면 일자 목록 → 일자를 누르면 세부(PB rowfocuschanged), 매장정보 검색
 *    [전표생성] (2026-11-13, PB pb_1·wf_dpte_bill_cret): 부서 선택 + CFM '승인' 으로 거른 뒤, 보이는 줄 중 기안전표번호 없는 줄마다 기안(DEPARTMENT_ENTRY) —
 *      기안일 = 결제예정 시작일. 서버가 줄 키로 다시 읽어 만듦(POST /api/expense-entry-rtv/shop/dpte-bill). [전표생성 주의사항] PB 안내 그대로
 *    [저장] (2026-11-16, PB ue_save tabpage_3): 입력 칸 통장·결제예정일(CFM 승인 줄 잠김)·CFM·증빙여부·전자문서번호·통장 일련번호·은행명·계좌번호·예금주,
 *      결제예정일·CFM 두 번 누르면 그 줄부터 끝까지 같은 값(입출금 관리자만, PB doubleclicked)
 *    [통장매칭 정산] (PB pb_6): 결제예정 하루 + 보이는 줄을 그날 통장 거래와 맞춤(서버) → 건수 확인 후 저장
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { isCcUser } from './ccUser';
import DateRangePicker from './DateRangePicker';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import IfFtpDialog from './IfFtpDialog';
import { printReport } from './pbdw/pbPrint';
import { pbTermPresets, firstOfMonth, todayStr } from './pbTerm';
import { numFmt } from './formatUtils';
import { canSaveFile } from './fileSavePerm';

const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);   // PB ddlb_term
const TABS = [
  { k: 'id', label: '계정별', dw: 'd_expense_entry_id_shop_rtv' },
  { k: 'day_sum', label: '일자별', dw: 'd_expense_entry_day_sum_shop_rtv' },
  { k: 'dtl', label: '매장별 세부 내역', dw: 'd_expense_entry_shop_dtl_rtv' },
  { k: 'amt', label: '결제내역', dw: 'd_expense_entry_shop_dtl_amt_rtv' },
  { k: 'bank', label: '미등록 통장 내역' },
];
const BANK_DW = { shop: 'd_bank_entry_compare_shop', day: 'd_bank_entry_compare_day', dtl: 'd_bank_entry_compare_dtl' };
const PRINT_DW = 'd_expense_entry_shop_dtl_rtv_print';
const CRG = [['C', '현금'], ['D', '카드'], ['O', '온라인'], ['P', '상품권'], ['H', '체크카드'], ['X', '기타'], ['R', '외상']];   // PB cbx_crg_1~7
const CFM = [['Y', '완료'], ['H', '보류'], ['N', '미정']];   // PB cbx_cfm_1~3 (epse_crg_cfm_st)
const TEXT = [['memo', '내역 검색', 'expense_entry_memo'], ['eps', '명칭 검색', 'eps_nm'], ['trd', '업체명 검색', 'epse_trd_nm'],
  ['shop', '매장정보 검색', 'shop_memo']];

const up = (v) => String(v ?? '').toUpperCase();
const d10 = (v) => String(v ?? '').slice(0, 10);
const lastDay = (ymd) => { const [y, m] = ymd.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const addMonths = (ymd, n) => { const [y, m, d] = ymd.split('-').map(Number); const t = new Date(y, m - 1 + n, 1);
  const dd = Math.min(d, new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate());
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(dd).padStart(2, '0')}`; };
/** PB 검색: '!' 로 시작하면 그 글자가 없는 줄, 아니면 있는 줄 */
const textTest = (kw, v) => {
  const s = String(kw || '').trim();
  if (!s) return true;
  return s[0] === '!' ? !up(v).includes(up(s.slice(1))) : up(v).includes(up(s));
};

const ExpenseEntryShopRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [tab, setTab] = useState('id');
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));
  const [dps, setDps] = useState('');   // '' 전체 · Y 입금 · N 출금
  const [liveAll, setLiveAll] = useState({ id: false, day_sum: false, dtl: false });   // PB cbx_live·live2·live3 '전체조회'
  const [cfmUse, setCfmUse] = useState(false);   // PB cbx_dt '결제예정'
  const [cfm, setCfm] = useState(() => ({ fromDate: todayStr(), toDate: todayStr() }));   // PB dp_1 · dp_2
  const [crg, setCrg] = useState(() => new Set(CRG.map(([v]) => v)));
  const [cfmSt, setCfmSt] = useState(() => new Set(CFM.map(([v]) => v)));
  const [cfmYn, setCfmYn] = useState('A');   // PB rb_cfm_1 전체 · 2 승인(Y) · 3 미승인(N)
  const [bill, setBill] = useState({ Y: true, N: true });   // PB cbx_1 생성 · cbx_2 미생성
  const [bankbook, setBankbook] = useState({ Y: true, N: true });   // PB cbx_bankbook 매칭 · cbx_bankbook_1 미매칭
  const [kw, setKw] = useState({});
  const [amtKw, setAmtKw] = useState('');
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({});
  const [ftpRow, setFtpRow] = useState(null);   // 세부 내역 줄 첨부 (PB dw_3 clicked cal_iff_no → w_if_ftp_cret EXPENSE_ENTRY) [2026-11-10]
  const [bank, setBank] = useState({ shop: null, day: null, dtl: null, selShop: null, selDay: null });
  const [selDtl, setSelDtl] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const printRef = useRef(null);
  /* [전표생성] — PB dw_dpt(부서) · pb_1 */
  const [dpts, setDpts] = useState([]);
  const [dptId, setDptId] = useState('');
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  useEffect(() => {
    if (!filters.h_id) return;
    apiFetchRaw('/api/shop-mng/departments', { h_id: filters.h_id }).then((d) => setDpts(Array.isArray(d) ? d : [])).catch(() => setDpts([]));
  }, [filters.h_id]);
  const [printRows, setPrintRows] = useState(null);

  useEffect(() => {
    const dws = [...TABS.filter((t) => t.dw).map((t) => t.dw), ...Object.values(BANK_DW), PRINT_DW].join(',');
    apiFetchRaw('/api/pbdw/specs', { dws }).then((d) => d && setSpecs(d)).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const base = () => ({ h_id: filters.h_id, s_id: filters.s_id || '', b_id: filters.b_id || '', shop_id: filters.shop_id || 'ALL' });

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }   // PB f_msg(403)
    if (dates.fromDate > dates.toDate) { showMsg('시작일이 종료일보다 늦습니다.', 'warning'); return; }
    let fm = dates.fromDate; let to = dates.toDate;
    const p = { ...base(), epse_dps_yn: dps };
    if (tab === 'dtl' && cfmUse) {   // PB: 결제예정 체크 → 예정 시작 2개월 전 ~ 예정 끝 달 말일
      fm = addMonths(cfm.fromDate, -2);
      to = `${cfm.toDate.slice(0, 8)}${String(lastDay(cfm.toDate)).padStart(2, '0')}`;
    }
    if (tab === 'amt') {
      if (cfm.fromDate < dates.fromDate) { showMsg('결제예정일은 검색 시작일자보다 작을 수 없습니다.', 'warning'); return; }   // PB 문구
      Object.assign(p, { cfm_dt: cfm.fromDate, cfm_to_dt: cfm.toDate });
    }
    setLoading(true);
    try {
      if (tab === 'bank') {
        const d = await apiFetch('/api/expense-entry-rtv/shop', { ...base(), kind: 'bank_shop', fm_dt: fm, to_dt: to });
        if (!d) return;
        setBank({ shop: d, day: null, dtl: null, selShop: null, selDay: null });
        if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info');   // PB f_msg(204)
        else if (d.rows.length === 1) loadBankDay(d.rows[0]);   // PB: 한 매장이면 바로 일자 조회
        return;
      }
      const d = await apiFetch('/api/expense-entry-rtv/shop', { ...p, kind: tab, fm_dt: fm, to_dt: to, live_yn: liveAll[tab] ? 'Y' : 'N' });
      if (!d) return;
      setRes((r) => ({ ...r, [tab]: d }));
      if (tab === 'dtl') setSelDtl(null);
      if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info');
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  /* 미등록 통장 내역: 매장 → 일자 → 세부 (PB rowfocuschanged) */
  const loadBankDay = async (row) => {
    setBank((b) => ({ ...b, selShop: row, day: null, dtl: null, selDay: null }));
    try {
      const d = await apiFetchRaw('/api/expense-entry-rtv/shop', { h_id: filters.h_id, s_id: row.s_id, shop_id: row.shop_id,
        kind: 'bank_day', fm_dt: dates.fromDate, to_dt: dates.toDate });
      setBank((b) => ({ ...b, day: d }));
      if (d?.rows?.length) loadBankDtl(row, d.rows[0]);   // PB: 첫 줄 고름
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); }
  };
  const loadBankDtl = async (shopRow, dayRow) => {
    setBank((b) => ({ ...b, selDay: dayRow, dtl: null }));
    try {
      const d = await apiFetchRaw('/api/expense-entry-rtv/shop', { h_id: filters.h_id, s_id: shopRow.s_id, shop_id: shopRow.shop_id,
        kind: 'bank_dtl', fm_dt: d10(dayRow.bsn_dt) });
      setBank((b) => ({ ...b, dtl: d }));
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); }
  };

  /* PB ue_filter_all — 세부 내역·결제내역 */
  const amtBad = (() => { const s = amtKw.trim().replace(/^!/, '').replace(/,/g, ''); return s !== '' && Number.isNaN(Number(s)); })();
  const rowFilter = useMemo(() => {
    if (tab !== 'dtl' && tab !== 'amt') return undefined;
    const amtCol = tab === 'dtl' ? 'epse_out_amt' : 'epse_pay_amt';
    const a = amtKw.trim();
    return (r) => {
      if (tab === 'dtl') {
        if (cfmUse) { const c = d10(r.epse_crg_cfm_dt); if (!(c >= cfm.fromDate && c <= cfm.toDate)) return false; }
        if (cfmYn !== 'A' && r.epse_cfm_yn !== cfmYn) return false;
        if (!bill.Y && String(r.dpte_bill_no ?? '') !== '') return false;   // PB: 생성 해제 → dpte_bill_no = ''
        if (!bill.N && String(r.dpte_bill_no ?? '') === '') return false;
        if (cfmSt.size < CFM.length && !cfmSt.has(r.epse_crg_cfm_st)) return false;
        if (crg.size < CRG.length && !crg.has(r.expense_entry_epse_crg_st)) return false;
      }
      if (a && !amtBad) {
        const neg = a[0] === '!'; const n = Number(a.replace(/^!/, '').replace(/,/g, ''));
        if (neg ? Number(r[amtCol]) === n : Number(r[amtCol]) !== n) return false;
      }
      if (!TEXT.every(([k, , col]) => textTest(kw[k], r[col]))) return false;
      if (!bankbook.Y && r.epse_bankbook_yn === 'Y') return false;
      if (!bankbook.N && r.epse_bankbook_yn === 'N') return false;
      return true;
    };
  }, [tab, cfmUse, cfm, cfmYn, bill, cfmSt, crg, amtKw, amtBad, kw, bankbook]);
  const bankShopFilter = useMemo(() => (kw.shop ? (r) => textTest(kw.shop, r.shop_memo) : undefined), [kw.shop]);

  /* PB '예금주 파일생성' — 화면에 보이는 줄 */
  const makePayeeFile = () => {
    const rows = (res.dtl?.rows || []).filter(rowFilter || (() => true));
    if (!rows.length) { showMsg('조회된 자료가 없습니다.', 'warning'); return; }
    if (!canSaveFile()) return;   // [CCSFG] 파일 저장 권한 (fileSavePerm.js)
    const aoa = [['은행명', '계좌번호', '금액', '예금주', '법인명'],
      ...rows.map((r) => [r.epse_bank_nm ?? '', String(r.epse_anum ?? '').replace(/[-\s]/g, ''),
        numFmt(Number(r.epse_out_amt || 0)), r.epse_bank_onr_nm ?? '', r.shop_memo ?? ''])];
    const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = [{ wch: 12 }, { wch: 18 }, { wch: 14 }, { wch: 14 }, { wch: 24 }];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '예금주');
    XLSX.writeFile(wb, `예금주 파일 ${todayStr()}.xlsx`);
  };
  /* 세부 내역 입력·저장 (PB ue_save tabpage_3) */
  const epseAdmin = isCcUser(user) || user?.epse_admin_yn === 'Y';   // PB sct.epse_admin_yn — 두 번 눌러 채우기
  const onDtlEdit = (row, col, val) => setRes((p) => ({ ...p, dtl: { ...p.dtl, rows: p.dtl.rows.map((r) => (r === row ? { ...r, [col]: val, _dirty: true } : r)) } }));
  const onDtlDbl = (row, col) => {
    if (!epseAdmin || !['epse_crg_cfm_dt', 'epse_cfm_yn'].includes(col)) return;
    const vis = (res.dtl?.rows || []).filter(rowFilter || (() => true));
    const from = vis.indexOf(row);
    if (from < 0) return;
    const label = col === 'epse_crg_cfm_dt' ? '결제예정일' : '결제여부';
    const val = row[col];
    setConfirmDlg({
      show: true, message: `${from + 1} 라인 부터 ${label}${col === 'epse_crg_cfm_dt' ? '을' : '을'} 바꾸시겠습니까?${col === 'epse_crg_cfm_dt' ? `\n(${String(val || '').slice(0, 10)})` : ''}`,   // PB 문구
      onOk: () => {
        setConfirmDlg((p) => ({ ...p, show: false }));
        const targets = new Set(vis.slice(from).filter((r) => col !== 'epse_crg_cfm_dt' || r.epse_cfm_yn !== 'Y'));
        setRes((p) => ({ ...p, dtl: { ...p.dtl, rows: p.dtl.rows.map((r) => (targets.has(r) ? { ...r, [col]: val, _dirty: true } : r)) } }));
      },
    });
  };
  const dtlEdit = useMemo(() => ({
    cols: {
      epse_bankbook_yn: { check: true },
      epse_crg_cfm_dt: { date: true, when: (r) => r.epse_cfm_yn !== 'Y', dbl: true },   // PB protect: CFM 승인 줄 잠김
      epse_cfm_yn: { check: true, dbl: true },
      expense_entry_info: { maxBytes: 200 },
      expense_entry_suser_rgst_nb: { maxBytes: 20 },
      be_no: { num: true },
      epse_bank_nm: { maxBytes: 50 },
      epse_anum: { maxBytes: 50 },
      epse_bank_onr_nm: { maxBytes: 50 },
    },
    onChange: onDtlEdit,
    onDblClick: onDtlDbl,
  }), [res.dtl, rowFilter, epseAdmin]);
  const dtlKey = (r) => ({ s_id: r.expense_entry_s_id, shop_id: r.expense_entry_shop_id, bsn_dt: String(r.expense_entry_bsn_dt || '').slice(0, 10), eps_no: r.expense_entry_eps_no });
  const dirtyDtl = (res.dtl?.rows || []).filter((r) => r._dirty);
  const saveDtl = () => {
    if (!dirtyDtl.length) { showMsg('변경된 자료가 없습니다.', 'warning'); return; }
    setConfirmDlg({
      show: true, message: `${dirtyDtl.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg((p) => ({ ...p, show: false }));
        setLoading(true);
        try {
          await apiFetchRaw('/api/expense-entry-rtv/shop/dtl-save', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id,
              rows: dirtyDtl.map((r) => ({ ...dtlKey(r), epse_bankbook_yn: r.epse_bankbook_yn, epse_crg_cfm_dt: String(r.epse_crg_cfm_dt || '').slice(0, 10),
                epse_cfm_yn: r.epse_cfm_yn, info: r.expense_entry_info, suser_rgst_nb: r.expense_entry_suser_rgst_nb, be_no: r.be_no,
                epse_bank_nm: r.epse_bank_nm, epse_anum: r.epse_anum, epse_bank_onr_nm: r.epse_bank_onr_nm })),
            }),
          });
          showMsg('저장되었습니다.', 'success');
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + (e?.message || e), 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };
  /* PB '통장매칭 정산' */
  const matchBankbook = () => {
    if (!cfmUse) { showMsg('입금 정산을 하려면 결제예정일을 선택하세요.', 'warning'); return; }   // PB 문구
    if (cfm.fromDate !== cfm.toDate) { showMsg('입금 정산 시 결제예정일을 다르게 설정할 수 없습니다.', 'warning'); return; }   // PB 문구
    if (dirtyDtl.length) { showMsg('저장하지 않은 내용이 있습니다. 먼저 [저장]을 누른 뒤 진행하세요.', 'warning'); return; }
    const keys = (res.dtl?.rows || []).filter(rowFilter || (() => true)).map(dtlKey);
    if (!keys.length) { showMsg('조회된 자료가 없습니다.', 'warning'); return; }
    const call = (apply) => apiFetchRaw('/api/expense-entry-rtv/shop/bankbook-match', null,
      { method: 'POST', body: JSON.stringify({ h_id: filters.h_id, cfm_dt: cfm.fromDate, keys, apply }) });
    setConfirmDlg({
      show: true, message: `${cfm.fromDate} 일자의 입출금 정산을 하시겠습니까?`,   // PB 문구
      onOk: async () => {
        setConfirmDlg((p) => ({ ...p, show: false }));
        setLoading(true);
        try {
          const pre = await call(false);
          if (!pre?.matched) { showMsg('매칭 내역이 없습니다.', 'info'); return; }   // PB 문구
          setLoading(false);
          setConfirmDlg({
            show: true, message: `총 ${numFmt(pre.matched)}건 의 자료가 매칭 되었습니다.\n 매칭된 자료를 저장 하시겠습니까? `,   // PB 문구
            onOk: async () => {
              setConfirmDlg((p) => ({ ...p, show: false }));
              setLoading(true);
              try {
                const d = await call(true);
                showMsg(`${numFmt(d?.matched || 0)}건을 매칭해 저장했습니다.`, 'success');
                doSearch();
              } catch (e) {
                showMsg('통장매칭 오류: ' + (e?.message || e), 'error');
              } finally {
                setLoading(false);
              }
            },
          });
        } catch (e) {
          showMsg('통장매칭 오류: ' + (e?.message || e), 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };
  /* PB '전표생성 주의사항' */
  const billNotice = () => showMsg('사업자번호가 없는 경우 전표 생성을 할 수 없습니다.\n\n기안전표번호가 있으면 전표 생성을 할 수 없습니다.\n\n'
    + '전표생성일은 조회 조건 중 결제예정 시작일로 합니다.\n\n기존 자료를 수정하려면 기안관리에서 전표 삭제 후 생성하시기 바랍니다.', 'info');
  /* PB '전표생성' — 화면에 보이는 줄로 기안 전표 */
  const makeBills = () => {
    const rows = (res.dtl?.rows || []).filter(rowFilter || (() => true));
    if (!rows.length) { showMsg('조회된 자료가 없습니다.', 'warning'); return; }   // PB 문구
    if (cfmYn !== 'Y') { showMsg('전표생성을 하려면 조회 조건을 바꾸고 작업하세요.(CFM = 승인)', 'warning'); return; }   // PB 문구
    if (!dptId) { showMsg('전표생성을 하려면 반드시 부서선택을 해야합니다.', 'warning'); return; }   // PB 문구
    setConfirmDlg({
      show: true,
      message: `${rows.length} 건의 자료를 ${cfm.fromDate}일자로 기안 전표생성을 하시겠습니까?\n※기안이 확정된 내역은 수정할 수 없습니다.`,   // PB 문구
      onOk: async () => {
        setConfirmDlg((p) => ({ ...p, show: false }));
        setLoading(true);
        try {
          const d = await apiFetchRaw('/api/expense-entry-rtv/shop/dpte-bill', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id, dpt_id: dptId, cret_dt: cfm.fromDate,
              keys: rows.map((r) => ({ s_id: r.expense_entry_s_id, shop_id: r.expense_entry_shop_id, bsn_dt: String(r.expense_entry_bsn_dt || '').slice(0, 10), eps_no: r.expense_entry_eps_no })),
            }),
          });
          if (d) showMsg(`기안 전표 ${d.created}건을 만들었습니다.${d.skipped ? `\n(이미 전표가 있거나 승인 아닌 ${d.skipped}건은 건너뜀)` : ''}`, 'success');
          doSearch();
        } catch (e) {
          showMsg('전표생성 오류: ' + (e?.message || e), 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };
  /* PB '내역 인쇄' — 고른 줄부터 끝까지 인쇄 양식으로 */
  const printDtl = () => {
    const rows = (res.dtl?.rows || []).filter(rowFilter || (() => true));
    if (!rows.length) { showMsg('조회된 자료가 없습니다.', 'warning'); return; }
    const from = Math.max(0, rows.findIndex((r) => r === selDtl));
    setPrintRows(rows.slice(from));
  };
  useEffect(() => {
    if (!printRows) return;
    const t = setTimeout(() => {
      if (!printReport(printRef.current, '매장별 세부 내역')) showMsg('인쇄 창을 열지 못했습니다. 브라우저 팝업 차단을 확인하세요.', 'warning');
      setPrintRows(null);
    }, 50);
    return () => clearTimeout(t);
  }, [printRows]);

  const cur = TABS.find((t) => t.k === tab);
  const chk = (label, checked, onChange) => (
    <label key={label} style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />{label}
    </label>
  );
  const toggleSet = (setter, v) => (on) => setter((p) => { const n = new Set(p); if (on) n.add(v); else n.delete(v); return n; });
  const box = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '5px 10px', borderBottom: '1px solid #e5e7eb' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: false, save: tab === 'dtl', close: true }}
          onButton={(b) => (b === 'search' ? doSearch() : b === 'save' ? saveDtl() : b === 'close' ? onClose?.() : null)}>
          <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
          {tab !== 'bank' && (
            <div className="toolbar-radio-group">
              {[['', '전체'], ['Y', '입금'], ['N', '출금']].map(([v, l]) => (
                <label key={l}><input type="radio" name="eps_dps" checked={dps === v} onChange={() => setDps(v)} /><span>{l}</span></label>
              ))}
            </div>
          )}
          {['id', 'day_sum', 'dtl'].includes(tab) && chk('전체조회', liveAll[tab], (on) => setLiveAll((p) => ({ ...p, [tab]: on })))}
        </PageToolbar>
      </div>

      <div className="tab-header">
        {TABS.map((t) => (
          <button key={t.k} type="button" className={`tab-btn ${tab === t.k ? 'active' : ''}`} onClick={() => setTab(t.k)}>{t.label}</button>
        ))}
      </div>

      {(tab === 'dtl' || tab === 'amt') && (
        <>
          <div style={box}>
            {tab === 'dtl' && chk('결제예정', cfmUse, setCfmUse)}
            {tab === 'amt' && <span className="filter-label">결제예정</span>}
            <DateRangePicker fromDate={cfm.fromDate} toDate={cfm.toDate} onChange={setCfm} label="" />
            {TEXT.map(([k, ph]) => (
              <ClearableInput key={k} value={kw[k] || ''} onChange={(e) => setKw((p) => ({ ...p, [k]: e.target.value }))}
                onClear={() => setKw((p) => ({ ...p, [k]: '' }))} placeholder={ph} className="placeholder-faint" style={{ ...INPUT_STYLE, width: 110 }} />
            ))}
            <ClearableInput value={amtKw} onChange={(e) => setAmtKw(e.target.value)} onClear={() => setAmtKw('')}
              placeholder="지출액 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 100 }} />
            <span className="filter-label">통장</span>
            {chk('매칭', bankbook.Y, (on) => setBankbook((p) => ({ ...p, Y: on })))}
            {chk('미매칭', bankbook.N, (on) => setBankbook((p) => ({ ...p, N: on })))}
            {amtBad && <span style={{ fontSize: 12, color: '#dc2626' }}>지출액은 숫자만 입력 가능합니다.</span>}
          </div>
          {tab === 'dtl' && (
            <div style={box}>
              <span className="filter-label">결제구분</span>
              {CRG.map(([v, l]) => chk(l, crg.has(v), toggleSet(setCrg, v)))}
              <span className="filter-label">결제여부</span>
              {CFM.map(([v, l]) => chk(l, cfmSt.has(v), toggleSet(setCfmSt, v)))}
              <span className="filter-label">CFM</span>
              <div className="toolbar-radio-group">
                {[['A', '전체'], ['Y', '승인'], ['N', '미승인']].map(([v, l]) => (
                  <label key={v}><input type="radio" name="cfm_yn" checked={cfmYn === v} onChange={() => setCfmYn(v)} /><span>{l}</span></label>
                ))}
              </div>
              <span className="filter-label">기안전표</span>
              {chk('생성', bill.Y, (on) => setBill((p) => ({ ...p, Y: on })))}
              {chk('미생성', bill.N, (on) => setBill((p) => ({ ...p, N: on })))}
              <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={makePayeeFile}>예금주 파일생성</button>
              <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={printDtl}>내역 인쇄</button>
              <span className="filter-label">부서</span>
              <select value={dptId} onChange={(e) => setDptId(e.target.value)} style={{ height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, minWidth: 110 }}>
                <option value="">(선택)</option>
                {dpts.map((d) => <option key={d.dpt_id} value={d.dpt_id}>{d.dpt_nm || d.dpt_id}</option>)}
              </select>
              <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={makeBills}>전표생성</button>
              <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={matchBankbook}>통장매칭 정산</button>
              <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={billNotice}>전표생성 주의사항</button>
              <span style={{ fontSize: 12, color: '#6b7280' }}>※첫번째 글자에 ! 입력하면 검색 조건 제외 내용만 표시됨.</span>
            </div>
          )}
        </>
      )}
      {tab === 'bank' && (
        <div style={box}>
          <ClearableInput value={kw.shop || ''} onChange={(e) => setKw((p) => ({ ...p, shop: e.target.value }))}
            onClear={() => setKw((p) => ({ ...p, shop: '' }))} placeholder="매장정보 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 130 }} />
          <span style={{ fontSize: 12, color: '#6b7280' }}>매장 줄을 누르면 일자, 일자 줄을 누르면 세부 내역이 나옵니다.</span>
        </div>
      )}

      {tab !== 'bank' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
          {specs[cur.dw] && res[tab]
            ? <PbGrid spec={specs[cur.dw]} data={res[tab]} filter={rowFilter} edit={tab === 'dtl' ? dtlEdit : undefined}
                onRowClick={tab === 'dtl' ? (r) => setSelDtl(r) : undefined} selected={tab === 'dtl' ? (r) => r === selDtl : undefined}
                onCellClick={tab === 'dtl' ? (r, k) => { if (k === 'cal_iff_no') setFtpRow(r); } : undefined} />
            : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
        </div>
      ) : (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 6, padding: 6, overflow: 'hidden' }}>
          {[['shop', '매장', (r) => loadBankDay(r), (r) => r === bank.selShop],
            ['day', '일자', (r) => bank.selShop && loadBankDtl(bank.selShop, r), (r) => r === bank.selDay],
            ['dtl', '세부 내역']].map(([k, title, onClick, sel]) => (
            <div key={k} style={{ flex: k === 'dtl' ? 2 : 1, minWidth: 0, overflow: 'auto', border: '1px solid #e5e7eb' }}>
              <div style={{ fontSize: 12, fontWeight: 700, padding: '4px 8px', background: '#f8fafc', borderBottom: '1px solid #e5e7eb' }}>{title}</div>
              {specs[BANK_DW[k]] && bank[k]
                ? <PbGrid spec={specs[BANK_DW[k]]} data={bank[k]} filter={k === 'shop' ? bankShopFilter : undefined} onRowClick={onClick} selected={sel} />
                : null}
            </div>
          ))}
        </div>
      )}

      {/* 내역 인쇄용 (화면에는 안 보임) */}
      {printRows && specs[PRINT_DW] && (
        <div style={{ position: 'absolute', left: -99999, top: 0 }} ref={printRef}>
          <PbGrid spec={specs[PRINT_DW]} data={{ dw: PRINT_DW, rows: printRows, args: res.dtl?.args || {} }} />
        </div>
      )}

      <LoadingOverlay show={loading} />
      <IfFtpDialog show={!!ftpRow} kind="EXPENSE_ENTRY" title={ftpRow ? `입출금 ${ftpRow.expense_entry_memo || ''}` : ''}
        target={ftpRow ? { h_id: ftpRow.expense_entry_h_id, s_id: ftpRow.expense_entry_s_id, shop_id: ftpRow.expense_entry_shop_id,
          dt: ftpRow.expense_entry_bsn_dt, no: ftpRow.expense_entry_eps_no } : null}
        onClose={(changed, inf) => {   // PB: 다시 조회 → 웹은 그 줄 첨부 표시만
          const r0 = ftpRow;
          setFtpRow(null);
          if (changed && r0) setRes((p) => (p.dtl ? { ...p, dtl: { ...p.dtl, rows: p.dtl.rows.map((r) => (r === r0 ? { ...r, iff_no: inf?.iff_no || 0 } : r)) } } : p));
        }} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg((p) => ({ ...p, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default ExpenseEntryShopRtv;
