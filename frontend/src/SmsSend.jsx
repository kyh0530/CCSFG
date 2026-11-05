/**
 * SmsSend.jsx – SMS 발송 (PB w_sms_cret 포팅)
 *
 *   탭1 SMS 발송   : 본문 작성 + 대상(고객조회 팝업/수동번호/엑셀) → SureM 발송
 *   탭2 발송내역   : 원격 suredata_log 조회
 *
 * · SMS/LMS 자동분류(본문 80byte: non-ASCII 2 / ASCII 1). ≤80 SMS / >80 LMS
 * · 광고문구(무료거부) 자동삽입 · 금일 발송번호 제외 · 예약 발송
 * · 고객조회는 CustomerSelectDialog(=/api/customer-coupon/filter-preview) 재사용
 * · 수신번호는 백엔드가 cs_id 로 customer 재조회(팝업 전화는 마스킹) → 원본만 발송
 * · SureM 미설정 시 미발송(DRY-RUN)
 */

import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import CustomerSelectDialog from './CustomerSelectDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { numFmt, fmtW } from './formatUtils';
import { apiFetchRaw } from './fetchUtils';
import { smsErrText } from './smsErrCode';
import * as XLSX from 'xlsx';

const MENU_ID = 'm_customer_sms';
// 발송 kind → 매장 단가 컬럼 (LMS는 s_lms_uc)
const KIND_UC = { S: 's_sms_uc', L: 's_lms_uc', M: 's_lms_uc', T: 's_kakao_uc' };

// SMS 80byte 관례: non-ASCII(한글 등)=2, ASCII=1 (백엔드 sms_byte_len 미러, 표시용)
const smsByteLen = (s = '') => { let n = 0; for (const c of s) n += c.codePointAt(0) < 128 ? 1 : 2; return n; };
const smsKind = (s = '') => (smsByteLen(s) <= 80 ? 'S' : 'M');

const PHONE_ALIASES = ['전화번호', '전화', '휴대폰', '핸드폰', '연락처', '핸드폰번호', 'cs_mst_tel', 'phone', 'tel', 'mobile', 'hp'];
const onlyDigits = (v) => String(v || '').replace(/[^0-9]/g, '');

const CART_COLS = [
  { key: 'cs_id', label: '고객ID', width: 90 },
  { key: 'cs_nm', label: '고객명', width: 100 },
  { key: 'cs_mst_tel', label: '전화', width: 130 },
  { key: 'cs_sms_rcv_yn', label: 'SMS동의', width: 70, align: 'center', format: (v) => (v === 'Y' ? '✓' : '') },
  { key: 'src', label: '출처', width: 60, align: 'center' },
];
const KIND_LB = { S: 'SMS', L: 'LMS', M: 'LMS', T: '알림톡' };
// SUREData/SUREData_log RESULT — 버전에 따라 2/4(cube) 또는 Y/N(SureM 신) → 관대 매핑
const RESULT_LB = { '0': '대기', '1': '전송중', '2': '성공', 'Y': '성공', '4': '실패', 'N': '실패', '6': '미수신' };
const intimeFmt = (v) => {
  const s = String(v || '').trim();   // yyyymmddHHMMSS(14) → 'yyyy-mm-dd HH:MM'
  return s.length >= 12 ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)} ${s.slice(8, 10)}:${s.slice(10, 12)}` : s;
};
// 수신번호 표시 — 전체(하이픈) / 가운데 가림(서버 mask_utils.mask_tel 과 같은 규칙)
const telFmt = (v) => {
  const d = onlyDigits(v);
  if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
  if (d.length === 10) return d.startsWith('02') ? `02-${d.slice(2, 6)}-${d.slice(6)}` : `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return v;
};
const maskTel = (v) => {
  const d = onlyDigits(v);
  const n = d.length;
  if (!n) return '';
  if (n <= 4) return '*'.repeat(n);
  if (n === 11) return `${d.slice(0, 3)}-****-${d.slice(7)}`;
  if (n === 10) return d.startsWith('02') ? `02-****-${d.slice(6)}` : `${d.slice(0, 3)}-***-${d.slice(6)}`;
  if (n <= 7) return d.slice(0, 3) + '*'.repeat(n - 3);
  return d.slice(0, 3) + '*'.repeat(n - 7) + d.slice(-4);
};
const telKey = (r) => `${r.seqno}|${r.intime}`;
const HIST_COLS = [
  { key: 'intime', label: '요청시각', width: 130, format: intimeFmt },
  { key: 'callname', label: '수신자', width: 90 },
  // 가운데 가림 → 선택한 행만 전체 번호(_telOpen)
  { key: 'callphone', label: '수신번호', width: 120,
    cellStyle: (r) => (r._telOpen ? { color: '#2563eb', fontWeight: 600 } : undefined) },
  { key: 'kind', label: '구분', width: 56, align: 'center', format: (v) => KIND_LB[v] || v },
  { key: 'subject', label: '제목', width: 100 },
  { key: 'msg', label: '내용', width: 280 },
  { key: 'result', label: '상태', width: 60, align: 'center', format: (v) => RESULT_LB[String(v).trim()] || v },
  { key: 'failreason', label: '실패사유', width: 220 },   // errcode → 사유(실패행만)
  { key: 'senttime', label: '발송시각', width: 130, format: intimeFmt },
  // 비용은 성공건만 합계 대상(billcost=성공?unitcost:''). 실패/대기는 과금 제외 표기.
  { key: 'billcost', label: '비용', width: 70, type: 'num' },
];

// 'yyyymmdd' → 'yyyy-mm-dd' (일자별 요약 표시용)
const dayFmt = (v) => {
  const s = String(v || '').trim();
  return s.length >= 8 ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : s;
};
// SureM RESULT → 요약 버킷. total = 성공+실패+미수신+대기 (모든 행 포함, 유실 없음)
const bucketOf = (result) => {
  const r = String(result ?? '').trim().toUpperCase();
  if (r === 'Y' || r === '2') return 'success';
  if (r === 'N' || r === '4') return 'fail';
  if (r === '6') return 'noreceive';
  return 'pending';                 // 0 대기 · 1 전송중 · R 예약 · 기타
};
// 일자별 요약 컬럼 (건수는 type:'num' → 우측정렬 + 푸터 자동합계)
const SUMM_COLS = [
  { key: 'sms_dt', label: '일자', width: 120, align: 'center', format: dayFmt },
  { key: 'total', label: '총건수', width: 90, type: 'num' },
  { key: 'success', label: '성공', width: 80, type: 'num' },
  { key: 'fail', label: '실패', width: 80, type: 'num' },
  { key: 'pending', label: '대기', width: 80, type: 'num' },
  { key: 'noreceive', label: '미수신', width: 80, type: 'num' },
  { key: 'cost', label: '비용', width: 100, type: 'num' },
];

const SmsSend = ({ user, onClose }) => {
  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);
  const uidRef = useRef(0);
  const fileRef = useRef(null);

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (m, t = 'info') => { setAlertMsg(m); setAlertType(t); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: undefined, onOk: null });

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState('send');

  const [cfg, setCfg] = useState({ sender_tel: '', reject_nb: '', surem_enabled: false, can_send: true });

  // 작성 상태
  const [compose, setCompose] = useState({
    sender: '', msg: '', adYn: false, rejectNb: '',
    reserveYn: false, reserveDt: '', excludeTodayYn: true, consentOnlyYn: true,
  });
  const setC = (k, v) => setCompose((p) => ({ ...p, [k]: v }));

  // 발송 대상
  const [cart, setCart] = useState([]);
  const [custDlg, setCustDlg] = useState(false);
  const [manualTel, setManualTel] = useState('');

  // 발송내역
  const [hDates, setHDates] = useState(getDefaultDates());
  const [histRows, setHistRows] = useState([]);
  const [histSearched, setHistSearched] = useState(false);
  const [histView, setHistView] = useState('summary');   // 기본 일자별 요약 ('detail' 상세)
  const [histCanUnmask, setHistCanUnmask] = useState(false);
  const [selTelKey, setSelTelKey] = useState(null);      // 수신번호 전체를 보여줄 선택 행(telKey)

  // 매장 SMS 계정(SMS_SHOP)
  const [smsShop, setSmsShop] = useState(null);     // 로그인된 매장 계정 dict|null
  // remember=내 WebCC 로그인 계정(cc_user.SMS_ID/PW)에 저장 → 다음 접속에도 자동 적용(기본 저장)
  const [acctForm, setAcctForm] = useState({ sms_id: '', sms_pw: '', remember: true });

  // ── 설정 프리필 ──
  useEffect(() => {
    if (!filters.h_id || !filters.s_id) return;
    let alive = true;
    apiFetchRaw('/api/sms-send/config', { h_id: filters.h_id, s_id: filters.s_id })
      .then((d) => {
        if (!alive || !d) return;
        setCfg(d);
        if (d.shop) setSmsShop((prev) => prev || d.shop);   // WebCC 접속 ID의 매장 SMS 계정 자동 사용(수동 로그인 시 그게 우선)
        setCompose((p) => ({
          ...p,
          sender: p.sender || d.sender_tel || '',
          rejectNb: p.rejectNb || d.reject_nb || '',
        }));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [filters.h_id, filters.s_id]);

  // ── 매장 계정 로그인/잔액 (SMS_SHOP) ──
  // 로그인 성공 시: 백엔드가 세션에 즉시 반영 + save=true면 cc_user.SMS_ID/PW 에 저장(다음 접속 자동).
  const doShopLogin = useCallback(async (idArg, pwArg, save, silent) => {
    const sms_id = (idArg ?? acctForm.sms_id).trim();
    const sms_pw = (pwArg ?? acctForm.sms_pw);
    if (!sms_id) { if (!silent) showMsg('전송 ID를 입력하세요.', 'warning'); return; }
    const doSave = save ?? acctForm.remember;
    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/sms-send/shop-login', null,
        { method: 'POST', body: JSON.stringify({ sms_id, sms_pw, save: doSave }) });
      if (!d) return;
      setSmsShop(d);
      if (!silent) showMsg(
        d.saved ? `매장 로그인: ${d.shop_nm || d.shop_id} · 내 로그인 계정에 저장됨`
                : `매장 로그인: ${d.shop_nm || d.shop_id}`, 'success');
    } catch (e) {
      if (!silent) showMsg('로그인 실패: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [acctForm]);
  const doShopLogout = () => {
    setSmsShop(null);
    setAcctForm({ sms_id: '', sms_pw: '', remember: true });
  };
  const refreshBalance = useCallback(async () => {
    if (!smsShop) return;
    try {
      const d = await apiFetchRaw('/api/sms-send/shop-balance', { p_id: smsShop.p_id, shop_id: smsShop.shop_id });
      if (d) setSmsShop((prev) => (prev ? { ...prev, ...d } : prev));
    } catch { /* noop */ }
  }, [smsShop]);

  // (자동 로그인은 별도 불필요 — /config 가 세션(cc_user.SMS_ID/PW)의 매장 계정을 d.shop 으로 내려줘 자동 적용)

  // 최종 본문(광고 wrap 반영) — 카운터/분류는 이 값 기준(백엔드와 일치)
  const finalPreview = useMemo(
    () => (compose.adYn ? `(광고)${compose.msg}\n무료거부${compose.rejectNb}` : compose.msg),
    [compose.adYn, compose.msg, compose.rejectNb],
  );
  const bytes = smsByteLen(finalPreview);
  const kindCode = smsKind(finalPreview);           // 'S' | 'M'
  const kindLb = kindCode === 'S' ? 'SMS' : 'LMS';
  const unitCost = smsShop ? Number(smsShop[KIND_UC[kindCode]] || 0) : 0;
  const estCost = unitCost * cart.length;

  // ── 대상 추가 ──
  const addCustomers = useCallback((rows) => {
    const have = new Set(cart.filter((c) => c.cs_id).map((c) => c.cs_id));
    const add = [];
    for (const r of (rows || [])) {
      if (!r?.cs_id || have.has(r.cs_id)) continue;
      have.add(r.cs_id);
      add.push({ _uid: ++uidRef.current, cs_id: r.cs_id, cs_nm: r.cs_nm || '', cs_mst_tel: r.cs_mst_tel || '', cs_sms_rcv_yn: r.cs_sms_rcv_yn || '', src: '고객' });
    }
    if (add.length) setCart((prev) => {
      const seen = new Set(prev.filter((c) => c.cs_id).map((c) => c.cs_id));
      const fresh = add.filter((a) => !seen.has(a.cs_id));
      return fresh.length ? [...prev, ...fresh] : prev;
    });
    return { added: add.length, dup: (rows?.length || 0) - add.length };
  }, [cart]);

  const addPhones = useCallback((phones, src) => {
    setCart((prev) => {
      const have = new Set(prev.filter((c) => !c.cs_id).map((c) => c.cs_mst_tel));
      const add = [];
      for (const p of phones) {
        const d = onlyDigits(p);
        if (d.length < 9 || have.has(d)) continue;
        have.add(d);
        add.push({ _uid: ++uidRef.current, cs_id: '', cs_nm: '', cs_mst_tel: d, cs_sms_rcv_yn: '', src });
      }
      return add.length ? [...prev, ...add] : prev;
    });
  }, []);

  const onAddManual = () => {
    const d = onlyDigits(manualTel);
    if (d.length < 9) { showMsg('전화번호를 확인하세요.', 'warning'); return; }
    addPhones([d], '수동');
    setManualTel('');
  };

  const onExcelFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const wb = XLSX.read(ev.target.result, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
        if (!aoa.length) { showMsg('엑셀에 데이터가 없습니다.', 'warning'); return; }
        const hdr = (aoa[0] || []).map((h) => String(h || '').trim().replace(/\s+/g, '').toLowerCase());
        const col = hdr.findIndex((h) => PHONE_ALIASES.includes(h));
        const phones = [];
        if (col >= 0) {
          for (let i = 1; i < aoa.length; i += 1) phones.push(aoa[i][col]);
        } else {
          // 헤더 인식 실패 → 모든 셀에서 전화형태(9~12자리)만 수집
          for (const row of aoa) for (const cell of (row || [])) {
            const d = onlyDigits(cell);
            if (d.length >= 9 && d.length <= 12) phones.push(d);
          }
        }
        const valid = phones.map(onlyDigits).filter((d) => d.length >= 9);
        if (!valid.length) { showMsg('전화번호를 인식하지 못했습니다.\n헤더(전화번호/전화/휴대폰) 또는 번호 목록이어야 합니다.', 'warning'); return; }
        addPhones(valid, '엑셀');
        showMsg(`엑셀 ${numFmt(valid.length)}건 인식(중복 제외 후 추가).`, 'info');
      } catch (err) {
        showMsg('엑셀 읽기 오류: ' + err.message, 'error');
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const removeRow = (row) => { if (row) setCart((prev) => prev.filter((c) => c._uid !== row._uid)); };

  // ── 발송 ──
  const askSend = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (compose.msg.trim().length < 10) { showMsg('본문은 10자 이상 입력하세요.', 'warning'); return; }
    const senderDigits = onlyDigits(smsShop ? smsShop.shop_tel_nb : compose.sender);
    if (senderDigits.length < 7) { showMsg(smsShop ? '매장 계정에 발신번호가 없습니다.' : '발신번호를 확인하세요(7자리 이상).', 'warning'); return; }
    if (compose.adYn && !compose.rejectNb.trim()) { showMsg('광고 문구에는 무료거부번호가 필요합니다.', 'warning'); return; }
    if (compose.reserveYn && !compose.reserveDt) { showMsg('예약 일시를 선택하세요.', 'warning'); return; }
    if (cart.length === 0) { showMsg('발송 대상을 추가하세요.', 'warning'); return; }
    const shortfall = smsShop && cfg.surem_enabled && estCost > Number(smsShop.avb || 0);
    setConfirmDlg({
      show: true,
      message: `${numFmt(cart.length)}건에 발송합니다. (${kindLb} · ${bytes}byte)`
        + `${smsShop ? `\n매장: ${smsShop.shop_nm || smsShop.shop_id} · 발신 ${smsShop.shop_tel_nb} · 예상비용 ${fmtW(estCost)} / 잔액 ${fmtW(smsShop.avb)}` : ''}`
        + `${compose.reserveYn ? `\n예약: ${compose.reserveDt.replace('T', ' ')}` : ''}`
        + `${shortfall ? '\n\n⚠ 예상비용이 잔액을 초과합니다 — 발송이 거부될 수 있습니다.' : ''}`
        + `${!cfg.surem_enabled ? '\n\n⚠ SureM 미설정 상태 — 실제 발송되지 않습니다(DRY-RUN).' : ''}`
        + '\n계속하시겠습니까?',
      onOk: async () => { setConfirmDlg((p) => ({ ...p, show: false })); await doSend(); },
    });
  };

  const doSend = async () => {
    setLoading(true);
    try {
      const body = {
        sender_tel: smsShop ? smsShop.shop_tel_nb : compose.sender,
        msg: compose.msg,
        recipients: cart.map((c) => (c.cs_id ? { cs_id: c.cs_id } : { cs_mst_tel: c.cs_mst_tel })),
        ad_yn: compose.adYn ? 'Y' : 'N',
        reject_nb: compose.rejectNb,
        reserve_yn: compose.reserveYn ? 'Y' : 'N',
        reserve_dt: compose.reserveDt,
        exclude_today_yn: compose.excludeTodayYn ? 'Y' : 'N',
        consent_only_yn: compose.consentOnlyYn ? 'Y' : 'N',
        sms_shop: smsShop ? { p_id: smsShop.p_id, shop_id: smsShop.shop_id } : {},
      };
      const d = await apiFetchRaw('/api/sms-send/send',
        { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL' },
        { method: 'POST', body: JSON.stringify(body) });
      if (!d) return;
      const kb = KIND_LB[d.kind] || d.kind;
      const extra = `${d.excluded_consent ? `\n· 동의제외 ${numFmt(d.excluded_consent)}건` : ''}`
        + `${d.excluded_today ? `\n· 금일제외 ${numFmt(d.excluded_today)}건` : ''}`
        + `${d.estimated_cost != null ? `\n· 예상비용 ${fmtW(d.estimated_cost)}` : ''}`;
      if (d.dry_run) {
        showMsg(`미발송(DRY-RUN): ${d.reason || 'SureM 미설정'}\n대상 ${numFmt(d.planned)}건 (${kb})${extra}`, 'warning');
      } else {
        const failMsgs = [...new Set((d.results || []).filter((r) => !r.ok && r.msg).map((r) => r.msg))];
        const failReason = failMsgs.length ? `\n실패사유: ${failMsgs.join(' / ')}` : '';
        const allFailed = d.sent === 0 && d.failed > 0;
        showMsg(`발송 ${allFailed ? '실패' : '완료'} (${kb}${d.reserved ? ' · 예약' : ''})\n· 성공 ${numFmt(d.sent)} / 실패 ${numFmt(d.failed)}${extra}${failReason}`,
          allFailed ? 'error' : 'success');
        if (d.sent > 0) setCart([]);
        refreshBalance();
      }
    } catch (e) {
      showMsg('발송 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  // ── 발송내역 ──
  const loadHistory = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/sms-send/history',
        { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', fromDate: hDates.fromDate, toDate: hDates.toDate },
        { signal: ctrl.signal });
      setHistRows(d?.rows || []);
      setHistCanUnmask(!!d?.can_unmask);
      setSelTelKey(null);
      setHistSearched(true);
      if (d && !d.surem_enabled) showMsg('SMS DB 미설정 — 발송내역이 비어 있을 수 있습니다.', 'info');
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, hDates]);

  // 발송내역 → 일자별 요약(건수/상태별/비용 합). 상세와 동일 데이터에서 집계(숫자 일치).
  // 일자 = sms_dt(발송일) 우선, 없으면 intime 앞 8자리. 최신 일자 상단.
  // 상세 표시용 파생: 실패사유(errcode→텍스트, 실패행만) + billcost(성공건만 과금 → 합계 정확)
  // 수신번호: 권한자는 원본을 받아 화면에서 가운데 가림(고객 정보관리와 같은 방식). 비권한자는 서버가 가린 값 그대로.
  const histRowsBase = useMemo(() => histRows.map((r) => {
    const b = bucketOf(r.result);
    return {
      ...r,
      ...(histCanUnmask ? { callphone: maskTel(r.callphone), _tel: r.callphone } : {}),
      failreason: b === 'fail' ? smsErrText(r.errcode) : '',
      billcost: b === 'success' ? (Number(r.unitcost) || 0) : '',   // 실패/대기/미수신은 공란(합계 제외)
    };
  }), [histRows, histCanUnmask]);
  // 선택한 한 행만 전체 번호 — 다른 행을 누르면 앞 행은 다시 가려짐(엑셀도 화면 그대로)
  const histRowsView = useMemo(() => (
    selTelKey == null ? histRowsBase
      : histRowsBase.map((r) => (r._tel && telKey(r) === selTelKey ? { ...r, callphone: telFmt(r._tel), _telOpen: true } : r))
  ), [histRowsBase, selTelKey]);
  const onHistRowClick = useCallback((row) => { setSelTelKey(row ? telKey(row) : null); }, []);

  const histSummary = useMemo(() => {
    const map = new Map();
    for (const row of histRows) {
      // 일자 = INTIME(char14) 앞 8자리(yyyymmdd). cube_sms: CONVERT(date, LEFT(intime,8))
      const day = (String(row.intime || '').slice(0, 8) || String(row.sms_dt || '').slice(0, 10).replace(/-/g, ''));
      if (!day) continue;
      let g = map.get(day);
      if (!g) { g = { sms_dt: day, total: 0, success: 0, fail: 0, pending: 0, noreceive: 0, cost: 0 }; map.set(day, g); }
      g.total += 1;
      const b = bucketOf(row.result);
      g[b] += 1;
      if (b === 'success') g.cost += Number(row.unitcost) || 0;   // 비용은 성공건만 합계
    }
    return [...map.values()].sort((a, b) => (a.sms_dt < b.sms_dt ? 1 : a.sms_dt > b.sms_dt ? -1 : 0));
  }, [histRows]);

  const onButton = useCallback((action) => {
    if (action === 'search' && tab === 'history') loadHistory();
    if (action === 'close') onClose?.();
  }, [tab, loadHistory, onClose]);

  const buttons = tab === 'history'
    ? { new: false, search: true, delete: false, save: false, close: true }
    : { new: false, search: false, delete: false, save: false, close: true };

  const nowMinDt = () => {
    const d = new Date(Date.now() + 60000);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters} buttons={buttons} onButton={onButton}>
        {tab === 'history' && (
          <DateRangePicker fromDate={hDates.fromDate} toDate={hDates.toDate} onChange={setHDates} label="발송기간" />
        )}
      </PageToolbar>

      {/* 탭 헤더 */}
      <div className="tab-header">
        {[['send', 'SMS 발송'], ['history', '발송내역'], ['account', smsShop ? `매장계정 (${smsShop.shop_nm || smsShop.shop_id})` : '매장계정']].map(([k, lb]) => (
          <button key={k} type="button" className={`tab-btn ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{lb}</button>
        ))}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {tab === 'send' && (
          <div style={{ display: 'flex', height: '100%', overflow: 'hidden', gap: 10, padding: '10px 14px' }}>
            {/* 좌: 메시지 작성 */}
            <div style={{ width: 440, minWidth: 440, display: 'flex', flexDirection: 'column', overflow: 'auto', gap: 8 }}>
              {!cfg.surem_enabled && (
                <div style={st.dryBanner}>⚠ SureM 미설정 — 발송 시 <b>실제 전송 없이(DRY-RUN)</b> 계획 건수만 확인됩니다.</div>
              )}
              <div>
                <div style={st.sect}>발신번호</div>
                {smsShop ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                    <b>{smsShop.shop_tel_nb || '(발신번호 없음)'}</b>
                    <span style={st.acctBadge}>매장계정 · {smsShop.shop_nm || smsShop.shop_id}</span>
                  </div>
                ) : (
                  <ClearableInput value={compose.sender} onChange={(e) => setC('sender', e.target.value)} onClear={() => setC('sender', '')}
                    placeholder="사전 등록된 발신번호" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 200 }} />
                )}
              </div>
              {smsShop && (
                <div style={st.balBox}>
                  <span>잔액 <b style={{ color: '#059669' }}>{fmtW(smsShop.avb)}</b></span>
                  <span style={{ color: '#d1d5db' }}>|</span>
                  <span>예상비용 <b>{fmtW(estCost)}</b>
                    <span style={{ color: '#9ca3af', marginLeft: 4 }}>({numFmt(cart.length)}건×{numFmt(unitCost)}원 {kindLb})</span>
                  </span>
                  {estCost > Number(smsShop.avb || 0) && <span style={{ color: '#dc2626', fontWeight: 700 }}>잔액부족</span>}
                </div>
              )}
              <div>
                <div style={st.sect}>
                  본문
                  <span style={{ marginLeft: 8, fontWeight: 400, fontSize: 11, color: bytes > 80 ? '#d97706' : '#6b7280' }}>
                    {numFmt(bytes)} byte · {kindLb}
                  </span>
                </div>
                <textarea value={compose.msg} onChange={(e) => setC('msg', e.target.value)}
                  placeholder="발송할 문자 내용을 입력하세요 (10자 이상). 80byte 이하 SMS, 초과 시 자동 LMS."
                  className="placeholder-faint"
                  style={{ width: '100%', height: 150, resize: 'vertical', fontSize: 13, lineHeight: 1.5, padding: '8px 10px', border: '1px solid #ccc', borderRadius: 4, boxSizing: 'border-box', fontFamily: 'inherit' }} />
              </div>

              <label style={st.chk}>
                <input type="checkbox" checked={compose.adYn} onChange={(e) => setC('adYn', e.target.checked)} />
                광고 문구 포함 <span style={{ color: '#9ca3af', fontSize: 11 }}>(광고)…무료거부{'{번호}'} 자동삽입</span>
              </label>
              {compose.adYn && (
                <div style={{ marginLeft: 22 }}>
                  <ClearableInput value={compose.rejectNb} onChange={(e) => setC('rejectNb', e.target.value)} onClear={() => setC('rejectNb', '')}
                    placeholder="무료거부 번호 (필수)" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 200 }} />
                </div>
              )}

              <label style={st.chk}>
                <input type="checkbox" checked={compose.reserveYn} onChange={(e) => setC('reserveYn', e.target.checked)} />
                예약 발송
              </label>
              {compose.reserveYn && (
                <div style={{ marginLeft: 22 }}>
                  <input type="datetime-local" value={compose.reserveDt} min={nowMinDt()}
                    onChange={(e) => setC('reserveDt', e.target.value)}
                    style={{ ...INPUT_STYLE, width: 220 }} />
                </div>
              )}

              <label style={st.chk}>
                <input type="checkbox" checked={compose.excludeTodayYn} onChange={(e) => setC('excludeTodayYn', e.target.checked)} />
                금일 발송번호 제외
              </label>
              <label style={st.chk}>
                <input type="checkbox" checked={compose.consentOnlyYn} onChange={(e) => setC('consentOnlyYn', e.target.checked)} />
                미동의 고객 제외 <span style={{ color: '#9ca3af', fontSize: 11 }}>(수동/엑셀 번호는 항상 발송)</span>
              </label>

              <button type="button" onClick={askSend} style={st.sendBtn}>
                📨 SMS 발송 ({numFmt(cart.length)}건)
              </button>
            </div>

            {/* 우: 발송 대상 */}
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                <button type="button" onClick={() => setCustDlg(true)} style={st.primaryBtn}>＋ 고객 추가</button>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <ClearableInput value={manualTel} onChange={(e) => setManualTel(e.target.value)} onClear={() => setManualTel('')}
                    onKeyDown={(e) => { if (e.key === 'Enter') onAddManual(); }}
                    placeholder="전화번호 직접입력" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 150 }} />
                  <button type="button" onClick={onAddManual} style={st.ghostBtn}>추가</button>
                </div>
                <button type="button" onClick={() => fileRef.current?.click()} style={st.ghostBtn}>엑셀 업로드</button>
                <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" onChange={onExcelFile} style={{ display: 'none' }} />
                {cart.length > 0 && <button type="button" onClick={() => setCart([])} style={st.ghostBtn}>전체 삭제</button>}
                <div style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 700, color: '#374151' }}>
                  발송 대상 <span style={{ color: '#2563eb' }}>{numFmt(cart.length)}</span>건
                </div>
              </div>
              <div style={{ fontSize: 11, color: '#9ca3af', marginBottom: 4 }}>
                고객 전화는 마스킹 표시(발송 시 서버가 원본 재조회) · 행 더블클릭 시 제외
              </div>
              <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                <DataGrid excelMask menuId={MENU_ID} gridId="dw_cart" columns={CART_COLS} data={cart}
                  onRowDblClick={removeRow} excelName="발송대상"
                  emptyMessage="발송 대상이 없습니다. [＋ 고객 추가]·직접입력·엑셀로 추가하세요." />
              </div>
            </div>
          </div>
        )}

        {tab === 'history' && (
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', padding: '8px 14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <div style={st.viewToggle}>
                {[['detail', '상세'], ['summary', '일자별 요약']].map(([k, lb]) => (
                  <button key={k} type="button" onClick={() => setHistView(k)}
                    style={{ ...st.viewBtn, ...(histView === k ? st.viewBtnActive : {}) }}>{lb}</button>
                ))}
              </div>
              {histSearched && (
                <span style={{ fontSize: 12, color: '#6b7280' }}>
                  {histView === 'summary'
                    ? `${numFmt(histSummary.length)}일 · 총 ${numFmt(histRows.length)}건`
                    : `총 ${numFmt(histRows.length)}건`}
                </span>
              )}
              {histSearched && histView === 'detail' && histCanUnmask && histRows.length > 0 && (
                <span style={{ fontSize: 11, color: '#9ca3af' }}>행을 누르면 그 행의 수신번호 전체가 보입니다</span>
              )}
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
              {histView === 'summary' ? (
                <DataGrid menuId={MENU_ID} gridId="dw_hist_sum" columns={SUMM_COLS} data={histSummary}
                  excelName="SMS발송내역_일자요약" showFooter
                  emptyMessage={histSearched ? '조회 결과가 없습니다.' : '[조회] 버튼을 눌러 발송내역을 조회하세요.'} />
              ) : (
                <DataGrid excelMask={{ extra: { callname: 'name', callphone: 'tel' } }} menuId={MENU_ID} gridId="dw_hist" columns={HIST_COLS} data={histRowsView}
                  onRowClick={onHistRowClick}
                  excelName="SMS발송내역" showFooter
                  emptyMessage={histSearched ? '조회 결과가 없습니다.' : '[조회] 버튼을 눌러 발송내역을 조회하세요.'} />
              )}
            </div>
          </div>
        )}

        {tab === 'account' && (
          <div style={{ display: 'flex', justifyContent: 'center', height: '100%', overflow: 'auto', padding: '18px' }}>
            {!smsShop ? (
              <div style={st.loginCard}>
                <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 4 }}>🔐 매장 SMS 계정 로그인</div>
                <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 14 }}>SMS 전송 ID/비밀번호로 로그인하면 단가·잔액이 표시되고, 이 계정이 <b>내 WebCC 로그인 계정</b>에 저장되어 [SMS 발송]·[고객쿠폰]이 이 매장 계정으로 발송됩니다.</div>
                {!cfg.surem_enabled && <div style={{ ...st.dryBanner, marginBottom: 12 }}>⚠ SMS DB 미설정 시 로그인/잔액 조회가 되지 않습니다.</div>}
                <label style={st.field}><span style={st.fieldLb}>전송 ID</span>
                  <ClearableInput value={acctForm.sms_id} onChange={(e) => setAcctForm((p) => ({ ...p, sms_id: e.target.value }))} onClear={() => setAcctForm((p) => ({ ...p, sms_id: '' }))}
                    onKeyDown={(e) => { if (e.key === 'Enter') doShopLogin(undefined, undefined, acctForm.remember); }}
                    placeholder="SMS 전송 ID" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 220 }} />
                </label>
                <label style={st.field}><span style={st.fieldLb}>비밀번호</span>
                  <input type="password" value={acctForm.sms_pw} onChange={(e) => setAcctForm((p) => ({ ...p, sms_pw: e.target.value }))}
                    onKeyDown={(e) => { if (e.key === 'Enter') doShopLogin(undefined, undefined, acctForm.remember); }}
                    placeholder="비밀번호" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 220 }} />
                </label>
                <label style={{ ...st.chk, margin: '8px 0 14px' }}>
                  <input type="checkbox" checked={acctForm.remember} onChange={(e) => setAcctForm((p) => ({ ...p, remember: e.target.checked }))} />
                  내 로그인 계정에 저장 <span style={{ color: '#9ca3af', fontSize: 11 }}>(다음 접속에도 자동 적용)</span>
                </label>
                <button type="button" onClick={() => doShopLogin(undefined, undefined, acctForm.remember)} style={{ ...st.sendBtn, width: '100%', marginTop: 0 }}>로그인</button>
              </div>
            ) : (
              <div style={st.acctCard}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
                  <div style={{ fontSize: 17, fontWeight: 800 }}>{smsShop.shop_nm || smsShop.shop_id}</div>
                  <span style={{ fontSize: 11, color: '#6b7280' }}>매장코드 {smsShop.shop_id} · 발신 {smsShop.shop_tel_nb || '-'}</span>
                  <div style={{ flex: 1 }} />
                  <button type="button" onClick={refreshBalance} style={st.ghostBtn}>잔액 새로고침</button>
                  <button type="button" onClick={doShopLogout} style={st.ghostBtn}>로그아웃</button>
                </div>
                <div style={st.balGrid}>
                  {/* 가용 잔액만 표시 — 충전/사용 누적·손실은 '많이 썼다'는 부담감만 주어 제외 */}
                  <div style={st.balCard}>
                    <div style={{ fontSize: 11, color: '#9ca3af', marginBottom: 2 }}>가용 잔액</div>
                    <div style={{ fontSize: 22, fontWeight: 800, color: '#059669', letterSpacing: -0.5 }}>{fmtW(smsShop.avb)}</div>
                  </div>
                </div>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#374151', margin: '16px 0 6px' }}>단가(비용)</div>
                <div style={st.ucGrid}>
                  {[['SMS', smsShop.s_sms_uc], ['LMS', smsShop.s_lms_uc], ['MMS', smsShop.s_mms_uc], ['알림톡', smsShop.s_kakao_uc], ['친구톡', smsShop.s_kakao_mkt_uc]].map(([lb, v]) => (
                    <div key={lb} style={st.ucCard}>
                      <div style={{ fontSize: 11, color: '#9ca3af' }}>{lb}</div>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>{numFmt(v)}원</div>
                    </div>
                  ))}
                </div>
                <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 14, lineHeight: 1.5 }}>
                  이 계정으로 로그인한 상태에서 [SMS 발송]·[고객쿠폰] 발송 시 발신번호·귀속·잔액이 <b>이 매장 기준</b>으로 적용됩니다.
                  {smsShop.saved && ' · 내 로그인 계정에 저장되어 다음 접속에도 자동 적용됩니다.'}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <CustomerSelectDialog
        show={custDlg} h_id={filters.h_id} s_id={filters.s_id}
        cartCount={cart.length} addedIds={cart.filter((c) => c.cs_id).map((c) => c.cs_id)}
        onAddMany={(rows) => addCustomers(rows)}
        onClose={() => setCustDlg(false)} />

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg((p) => ({ ...p, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

const st = {
  sect: { fontSize: 12, fontWeight: 700, color: '#374151', marginBottom: 4, display: 'flex', alignItems: 'center' },
  chk: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#374151' },
  primaryBtn: { height: 28, border: 'none', background: '#2563eb', color: '#fff', borderRadius: 6, padding: '0 14px', fontSize: 12, fontWeight: 600, cursor: 'pointer' },
  viewToggle: { display: 'inline-flex', border: '1px solid #d1d5db', borderRadius: 8, overflow: 'hidden' },
  viewBtn: { height: 28, border: 'none', background: '#fff', color: '#374151', padding: '0 14px', fontSize: 12, fontWeight: 600, cursor: 'pointer' },
  viewBtnActive: { background: '#2563eb', color: '#fff' },
  ghostBtn: { height: 28, border: '1px solid #d1d5db', background: '#fff', color: '#374151', borderRadius: 6, padding: '0 12px', fontSize: 12, cursor: 'pointer' },
  sendBtn: { marginTop: 6, height: 40, border: 'none', background: '#059669', color: '#fff', borderRadius: 8, fontSize: 14, fontWeight: 700, cursor: 'pointer' },
  dryBanner: { background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', borderRadius: 6, padding: '8px 10px', fontSize: 11.5, lineHeight: 1.4 },
  acctBadge: { fontSize: 11, color: '#059669', background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 999, padding: '2px 8px' },
  balBox: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#374151', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 6, padding: '6px 10px', flexWrap: 'wrap' },
  loginCard: { width: 340, background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: '22px 22px 20px', boxShadow: '0 1px 3px rgba(0,0,0,.06)', height: 'fit-content', marginTop: 10 },
  acctCard: { width: 'min(720px, 96%)', background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 20, boxShadow: '0 1px 3px rgba(0,0,0,.06)', height: 'fit-content' },
  field: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 },
  fieldLb: { width: 60, fontSize: 12, color: '#374151', fontWeight: 600 },
  balGrid: { display: 'grid', gridTemplateColumns: 'minmax(180px, 300px)', gap: 10 },
  balCard: { background: '#fff', border: '1px solid rgba(0,0,0,.06)', borderRadius: 10, padding: '12px 14px', boxShadow: '0 1px 2px rgba(0,0,0,.04)' },
  ucGrid: { display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8 },
  ucCard: { background: '#f9fafb', border: '1px solid #eef1f5', borderRadius: 8, padding: '8px 10px', textAlign: 'center' },
};

export default SmsSend;
