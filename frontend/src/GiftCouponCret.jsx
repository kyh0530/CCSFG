import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import * as XLSX from 'xlsx';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { numFmt, fmtPct } from './formatUtils';
import { isCcUser as isCcAccount } from './ccUser';

const MENU_ID = 'm_gift_coupon_cret';

/* 대량 등록은 1,000건씩 청크로 나눠 순차 전송 → 청크마다 별도 트랜잭션 커밋.
   504(타임아웃) 방지 + 단일 거대 트랜잭션이 막판에 전체 롤백되는 사고 차단.
   앞 청크는 즉시 확정 저장되므로, 중간 실패 시 남은 분만 다시 시도하면 됨. */
const CHUNK = 1000;
/* 파싱·검증 루프가 메인스레드를 블로킹하므로 파일당 상한을 둔다. */
const MAX_ROWS = 20000;

const todayStr = () => new Date().toISOString().slice(0, 10);

/* 툴바 2열 — 공간이 모자라면 '묶음 단위'로 줄을 넘긴다.
   공용 .toolbar-extra 는 flex-wrap 이 없어 넘칠 때 항목이 줄어드는데, 한글 라벨은
   글자 단위로 끊길 수 있어 POS 해상도(약 1,000px)에서 "발/행/묶/음" 처럼 세로로
   쪼개지고 날짜 선택은 오른쪽으로 잘려 나갔다. 라벨+입력을 한 묶음(nowrap)으로
   묶고 묶음 사이에서만 줄바꿈되게 한다. */
const TB_ROW = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 16px', flex: '1 1 auto', minWidth: 0 };
const TB_GROUP = { display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', flexShrink: 0 };
const pad2 = (n) => String(n).padStart(2, '0');
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/* 엑셀 셀값 → 'YYYY-MM-DD'. 못 읽으면 '' (PrepaidCardRtv.jsx 와 같은 규칙) */
const normalizeDate = (v) => {
  if (v === '' || v === null || v === undefined) return '';
  // Date 객체 (XLSX cellDates:true) — 로컬 연/월/일 사용 (타임존 하루 밀림 방지)
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return '';
    return `${v.getFullYear()}-${pad2(v.getMonth() + 1)}-${pad2(v.getDate())}`;
  }
  // 엑셀 날짜 일련번호
  if (typeof v === 'number' && isFinite(v)) {
    const o = XLSX.SSF && XLSX.SSF.parse_date_code ? XLSX.SSF.parse_date_code(v) : null;
    return (o && o.y) ? `${o.y}-${pad2(o.m)}-${pad2(o.d)}` : '';
  }
  const str = String(v).trim();
  if (!str) return '';
  const digits = str.replace(/[^0-9]/g, '');
  if (digits.length === 8) return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
  const m = str.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return m ? `${m[1]}-${pad2(m[2])}-${pad2(m[3])}` : '';
};

/* ── 탭1: 권종 컬럼 ── */
const MASTER_COLS = [
  { key: 'dst_id',      label: '권종ID',      width: 70 },
  { key: 'dst_nm',      label: '권종 이름',    width: 180, editable: true },
  { key: 'dst_amt',     label: '금액',        width: 90,  editable: true, type: 'num', noSum: true },
  { key: 'if_id',       label: '권종코드',     width: 100 },
  { key: 'dst_fm_dt',   label: '사용시작일',   width: 100, editable: true },
  { key: 'dst_to_dt',   label: '사용종료일',   width: 100, editable: true },
  { key: 'live_yn',     label: '사용',        width: 45,  editable: true, type: 'checkbox' },
  { key: 'issued_cnt',  label: '발행',        width: 75,  type: 'num' },
  { key: 'used_cnt',    label: '사용',        width: 75,  type: 'num' },
  { key: 'unused_cnt',  label: '미사용',       width: 75,  type: 'num' },
  { key: 'memo',        label: '메모',        width: 150, editable: true },
  { key: 'cret_usrid',  label: '등록ID',      width: 70 },
  { key: 'cret_dt',     label: '등록일',       width: 130 },
];

/* ── 탭2: 업로드 검증 그리드 컬럼 ──
   색 표시는 col.cellStyle 로 한다. col.format 은 엑셀 내보내기에서도 그대로 호출되므로
   (DataGrid.jsx 의 `if (c.format) return c.format(v)`) JSX 를 돌려주면 내보낸 파일이 깨진다.
   DataGrid 는 cellRenderer / freezeColumns / showCount prop 을 받지 않는다. */
const STATUS_STYLE = {
  '등록가능':  { background: '#dcfce7', color: '#15803d' },
  '권종 신규': { background: '#dbeafe', color: '#1d4ed8' },
  '오류':      { background: '#fee2e2', color: '#b91c1c' },
};

const UPLOAD_COLS = [
  {
    key: '_status', label: '상태', width: 80, align: 'center',
    cellStyle: (row) => ({ ...(STATUS_STYLE[row?._status] || {}), fontWeight: 700 }),
  },
  { key: 'dstc_no', label: '쿠폰 번호', width: 170, editable: true },
  { key: 'dst_amt', label: '금액',       width: 100, editable: true, type: 'num', noSum: true },
  { key: 'dst_nm',  label: '권종',       width: 150 },
  { key: 'dstc_avb_fm_dt', label: '사용시작일', width: 110, editable: true },
  { key: 'dstc_avb_to_dt', label: '사용종료일', width: 110, editable: true },
  {
    key: '_error', label: '확인 필요', width: 320,
    cellStyle: (row) => (row?._error ? { color: '#dc2626' } : undefined),
  },
];

/* ── 탭3: 발행·사용 현황 컬럼 ── */
/* row 가 undefined 로 호출되는 경우(헤더 렌더링) 대비 옵셔널 체이닝 필수 */
const isVoidable = (row) => row?.bsn_use_yn !== 'Y' && row?.live_yn === 'Y';

const STATUS_COLS = [
  {
    key: '_chk', label: '선택', width: 40, align: 'center', type: 'checkbox',
    cellClassName: (row) => (isVoidable(row) ? '' : 'chk-cell-disabled'),
  },
  { key: 'dstc_no',        label: '쿠폰 번호',  width: 170 },
  { key: 'dst_nm',         label: '권종',        width: 150 },
  { key: 'dst_amt',        label: '금액',        width: 90,  type: 'num', noSum: true },
  { key: 'bsn_use_yn',     label: '사용',        width: 50,  type: 'checkbox' },
  { key: 'bsn_use_dt',     label: '사용일시',     width: 140 },
  { key: 'bsn_shop_nm',    label: '사용매장',     width: 110 },
  { key: 'dstc_avb_fm_dt', label: '사용시작일',   width: 100 },
  { key: 'dstc_avb_to_dt', label: '사용종료일',   width: 100 },
  { key: 'live_yn',        label: '유효',        width: 45,  type: 'checkbox' },
  { key: 'info',           label: '발행묶음',     width: 150 },
  { key: 'memo',           label: '메모',        width: 140 },
  { key: 'cret_usrid',     label: '등록ID',      width: 70 },
  { key: 'cret_dt',        label: '등록일',       width: 130 },
];

/* 권종별 요약 그리드 높이 — 행 수에 맞추되 **최소 1행은 반드시 다 보이게** 한다.
   고정 150px 이면 권종이 1~2개일 때도 자리를 크게 차지해 작은 화면(POS)에서 상세 목록이
   밀려 사라졌고, 반대로 너무 딱 맞추면 가로 스크롤바가 1행을 가렸다. 이 그리드는 열이
   POS 폭보다 넓어 가로 스크롤바가 항상 생기므로 그 두께(Windows 기본 최대 17px)를 반드시
   잡아 둔다. 3행에서 멈추고 권종이 더 많으면 요약 안에서 스크롤(합계줄은 항상 보임). */
const SUM_HEAD = 36;      // 머릿줄
const SUM_ROW = 29;       // DataGrid 기본 rowHeight
const SUM_HSCROLL = 17;   // 가로 스크롤바
const SUM_FOOT = 38;      // 합계줄(위 테두리 2px 포함)
const SUM_PAD = 8;        // 바깥 테두리 + 여유
const summaryHeight = (n) =>
  SUM_HEAD + Math.min(Math.max(n, 1), 3) * SUM_ROW + SUM_HSCROLL + SUM_FOOT + SUM_PAD;

const SUMMARY_COLS = [
  { key: 'dst_nm',      label: '권종',      width: 170 },
  { key: 'dst_amt',     label: '금액',      width: 90,  type: 'num', noSum: true },
  { key: 'issued_cnt',  label: '발행 수량',  width: 90,  type: 'num' },
  { key: 'used_cnt',    label: '사용 수량',  width: 90,  type: 'num' },
  { key: 'unused_cnt',  label: '미사용 수량', width: 95, type: 'num' },
  {
    key: 'use_rate', label: '사용률', width: 80, align: 'right',
    format: (v) => fmtPct(v),
    // 합계 줄은 행별 % 의 합·평균이 아니라 전체 사용 ÷ 전체 발행
    footerValue: (t) => fmtPct(t.issued_cnt ? (t.used_cnt / t.issued_cnt) * 100 : 0),
  },
  { key: 'issued_amt',  label: '발행 금액',  width: 120, type: 'num' },
  { key: 'used_amt',    label: '사용 금액',  width: 120, type: 'num' },
  { key: 'unused_amt',  label: '미사용 금액', width: 120, type: 'num' },
];

/* ── 엑셀 헤더 별칭 ── */
const HEADER_NO = ['쿠폰번호', '할인쿠폰번호', '상품권번호', '시리얼', '시리얼번호', '일련번호', '번호', 'dstc_no'];
const HEADER_AMT = ['쿠폰금액', '금액', '권종', '액면가', '권종금액', 'dst_amt'];
const HEADER_FM = ['사용시작일', '시작일', '유효시작일', '사용개시일', 'dstc_avb_fm_dt'];
const HEADER_TO = ['사용종료일', '종료일', '유효종료일', '만료일', '사용만료일', 'dstc_avb_to_dt'];

const norm = (v) => String(v ?? '').replace(/\s+/g, '').toLowerCase();
const resolveField = (header) => {
  const h = norm(header);
  if (!h) return null;
  if (HEADER_NO.some(a => norm(a) === h)) return 'dstc_no';
  if (HEADER_AMT.some(a => norm(a) === h)) return 'dst_amt';
  if (HEADER_FM.some(a => norm(a) === h)) return 'dstc_avb_fm_dt';
  if (HEADER_TO.some(a => norm(a) === h)) return 'dstc_avb_to_dt';
  return null;
};

/**
 * 엑셀 셀값 → 쿠폰 번호 문자열.
 * xlsx@0.18.5 는 raw 옵션을 주지 않으면 raw=true 로 동작해 숫자 셀을 JS number 로 준다.
 * (raw:false 를 주면 12자리 이상 숫자가 toPrecision(6) 을 타서 "5.24026E+13" 으로 파괴된다.)
 * 여기서는 그 number 를 안전하게 문자열로 되돌리고, 이미 깨진 값은 걸러낸다.
 */
const cleanCouponNo = (v) => String(v ?? '').trim().replace(/[\s-]/g, '');

const readCouponNo = (v) => {
  if (v === null || v === undefined) return { no: '', err: '' };
  if (typeof v === 'number') {
    if (!Number.isSafeInteger(v)) {
      return { no: String(v), err: '번호가 너무 길어 엑셀에서 이미 잘렸습니다. 번호 열을 텍스트 서식으로 저장하세요.' };
    }
    return { no: String(v), err: '' };
  }
  const s = cleanCouponNo(v);
  if (!s) return { no: '', err: '' };
  if (/e\+/i.test(s)) {
    return { no: s, err: '번호가 지수 표기로 깨졌습니다. 번호 열을 텍스트 서식으로 저장하세요.' };
  }
  return { no: s, err: '' };
};

/* 금액 셀 → 숫자. 못 읽으면 입력한 값을 그대로 남겨 사용자가 무엇을 썼는지 보이게 한다
   (NaN 을 넣으면 그리드에 'NaN' 이 그대로 찍힌다). 검증은 Number() 로 다시 판정한다. */
const readAmt = (v) => {
  if (v === null || v === undefined || String(v).trim() === '') return '';
  const n = Number(String(v).replace(/[,\s원]/g, ''));
  return Number.isFinite(n) ? n : String(v).trim();
};

export default function GiftCouponCret({ user, onClose }) {
  const { apiFetch } = useAbort();
  const saveCtrlRef = useRef(null);
  useEffect(() => () => { saveCtrlRef.current?.abort(); }, []);

  /* 브랜드 이상 권한 (지사 R / 매장 S / 업로드 U 는 등록 불가) */
  const isCcUser = isCcAccount(user);
  const canRegister = isCcUser || !['R', 'S', 'U'].includes(user?.ccu_st || '');

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [activeTab, setActiveTab] = useState(0);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = useCallback((msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); }, []);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: undefined, onOk: null });
  const closeConfirm = () => setConfirmDlg(prev => ({ ...prev, show: false }));

  /* ── 탭1 상태 ── */
  const [masters, setMasters] = useState([]);
  const [searched1, setSearched1] = useState(false);
  const [liveFilter, setLiveFilter] = useState('A');
  const uidRef1 = useRef(0);
  const mastersRef = useRef([]);
  mastersRef.current = masters;

  /* ── 탭2 상태 ── */
  const [upload, setUpload] = useState([]);
  const [fileName, setFileName] = useState('');
  const [avbDates, setAvbDates] = useState({ fromDate: '', toDate: '' });
  const [noLen, setNoLen] = useState('');
  const fileInputRef = useRef(null);
  const uidRef2 = useRef(0);
  /* 번호 범위 생성 — 업체가 난수 없이 순차 일련번호로 발행한 카드용.
     고정번호(자릿수 무관) + 일련번호 시작~끝 으로 n장을 한 번에 만든다.
     예) 고정 52402605 + 000001~000100 → 52402605000001 ~ 52402605000100 (100장) */
  /* 등록 방식 — 'manual'(직접 입력) / 'excel'(엑셀 파일). 첫 화면은 직접 입력. */
  const [inputMode, setInputMode] = useState('manual');
  const [genFixed, setGenFixed] = useState('');
  const [genFrom, setGenFrom] = useState('');
  const [genTo, setGenTo] = useState('');
  const [genAmt, setGenAmt] = useState('');
  /* 사용기간은 선택 입력. 비우면 상단 [기본 사용기간] → 권종에 등록된 기간 순으로 적용된다. */
  const [genFmDt, setGenFmDt] = useState('');
  const [genToDt, setGenToDt] = useState('');
  const uploadRef = useRef([]);
  uploadRef.current = upload;

  /* ── 탭3 상태 ── */
  const [status, setStatus] = useState({ kpi: null, summary: [], rows: [], truncated: false });
  const [searched3, setSearched3] = useState(false);
  const [useFilter, setUseFilter] = useState('ALL');
  const [selDstId, setSelDstId] = useState('');
  const [batchKey, setBatchKey] = useState('');
  const [batches, setBatches] = useState([]);
  const [dates, setDates] = useState(getDefaultDates());
  const [useDateFilter, setUseDateFilter] = useState(false);

  /* ── 권종 목록 (탭2 매칭·탭3 필터 공용) ── */
  const loadMasters = useCallback(async (silent = false) => {
    if (!filters.s_id) return null;
    const res = await apiFetch('/api/gift-coupon-cret/master-list', {
      h_id: filters.h_id, s_id: filters.s_id, live_yn: silent ? 'A' : liveFilter,
    });
    return res;
  }, [filters.h_id, filters.s_id, liveFilter, apiFetch]);

  /* 금액 → 권종 (탭2 매칭용). 사용여부와 무관하게 전체를 들고 있는다. */
  const [amtMap, setAmtMap] = useState({});
  const refreshAmtMap = useCallback(async () => {
    const res = await loadMasters(true);
    if (res) {
      const m = {};
      res.forEach(r => { m[Number(r.dst_amt)] = r; });
      setAmtMap(m);
    }
  }, [loadMasters]);

  useEffect(() => { refreshAmtMap(); }, [refreshAmtMap]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      if (activeTab === 0) {
        const res = await apiFetch('/api/gift-coupon-cret/master-list', {
          h_id: filters.h_id, s_id: filters.s_id, live_yn: liveFilter,
        });
        if (res) {
          setMasters(res.map(r => ({ ...r, _uid: ++uidRef1.current })));
          setSearched1(true);
        }
      } else if (activeTab === 2) {
        const params = {
          h_id: filters.h_id, s_id: filters.s_id,
          dst_id: selDstId, use_filter: useFilter, batch_key: batchKey,
        };
        if (useDateFilter) { params.fm_dt = dates.fromDate; params.to_dt = dates.toDate; }
        const res = await apiFetch('/api/gift-coupon-cret/coupon-list', params);
        if (res) {
          setStatus({
            kpi: res.kpi,
            summary: (res.summary || []).map(r => ({
              ...r,
              use_rate: r.issued_cnt ? (r.used_cnt / r.issued_cnt) * 100 : 0,
            })),
            rows: (res.rows || []).map(r => ({ ...r, _chk: false })),
            truncated: !!res.truncated,
          });
          setSearched3(true);
          if (res.truncated) {
            showMsg(`목록이 많아 앞 ${numFmt(res.list_cap)}건만 표시합니다.\n상단 요약과 지표는 전체 기준입니다. 권종·발행묶음·기간으로 좁혀 보세요.`, 'warning');
          }
        }
      }
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [activeTab, filters, liveFilter, selDstId, useFilter, batchKey,
      useDateFilter, dates, apiFetch, showMsg]);

  /* 탭3 진입 시 발행묶음 목록 로드 */
  useEffect(() => {
    if (activeTab !== 2 || !filters.s_id) return;
    let alive = true;
    (async () => {
      const res = await apiFetch('/api/gift-coupon-cret/batch-list', {
        h_id: filters.h_id, s_id: filters.s_id,
      });
      if (alive && res) setBatches(res);
    })();
    return () => { alive = false; };
  }, [activeTab, filters.h_id, filters.s_id, apiFetch]);

  /* ── 탭1: 신규 / 편집 / 저장 ── */
  const doNewMaster = () => {
    if (!canRegister) { showMsg('브랜드 이상 권한만 등록할 수 있습니다.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setMasters(prev => [...prev, {
      _uid: ++uidRef1.current, _is_new: true, _dirty: true,
      dst_id: '(신규)', dst_nm: '', dst_amt: 0, if_id: '',
      dst_fm_dt: todayStr(), dst_to_dt: '2099-12-31',
      live_yn: 'Y', memo: '', sort_no: 0,
      issued_cnt: 0, used_cnt: 0, unused_cnt: 0,
    }]);
  };

  const handleMasterCellChange = useCallback((rowIdx, key, value) => {
    const target = mastersRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setMasters(prev => prev.map(r => {
      if (r._uid !== target._uid) return r;
      const next = { ...r, [key]: value, _dirty: true };
      if (key === 'dst_amt') {
        const amt = Math.round(Number(String(value).replace(/[,\s]/g, '')) || 0);
        next.if_id = amt > 0 ? `GIFT_${amt}` : '';
        // 이름을 아직 안 지었거나 자동 생성된 이름이면 금액에 맞춰 갱신
        if (!r.dst_nm || /^(?:상품교환권|할인쿠폰) [\d,]+원$/.test(r.dst_nm)) {
          next.dst_nm = amt > 0 ? `할인쿠폰 ${numFmt(amt)}원` : '';
        }
      }
      return next;
    }));
  }, []);

  const doSaveMaster = () => {
    if (!canRegister) { showMsg('브랜드 이상 권한만 등록할 수 있습니다.', 'warning'); return; }
    const rows = masters.filter(r => r._is_new || r._dirty);
    if (!rows.length) { showMsg('변경된 내용이 없습니다.', 'warning'); return; }
    const bad = rows.find(r => !String(r.dst_nm || '').trim());
    if (bad) { showMsg('권종 이름을 입력하세요.', 'warning'); return; }
    const badAmt = rows.find(r => !(Number(String(r.dst_amt).replace(/[,\s]/g, '')) > 0));
    if (badAmt) { showMsg('권종 금액을 입력하세요.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${rows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        closeConfirm();
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetch('/api/gift-coupon-cret/master-save', null, {
            method: 'POST',
            body: JSON.stringify({ rows, h_id: filters.h_id, s_id: filters.s_id }),
          });
          if (res) {
            showMsg(`저장 완료: ${res.saved}건`, 'success');
            doSearch();
            refreshAmtMap();
          }
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  /* ── 탭2: 검증 ── */
  const validateRows = useCallback((rows, existing = {}) => {
    const seen = new Map();
    const wantLen = Number(noLen) || 0;
    return rows.map(r => {
      const errs = [];
      const no = cleanCouponNo(r.dstc_no);
      const amt = Number(r.dst_amt);

      if (r._readErr) errs.push(r._readErr);
      if (!no) errs.push('쿠폰 번호를 입력하세요.');
      else {
        if (no.length > 20) errs.push('번호는 20자를 넘을 수 없습니다.');
        if (!/^\d+$/.test(no)) errs.push('번호는 숫자만 입력하세요.');
        if (wantLen && no.length !== wantLen) errs.push(`번호가 ${wantLen}자리가 아닙니다(${no.length}자리).`);
        if (existing[no]) errs.push('이미 등록된 번호입니다.');
        if (seen.has(no)) errs.push('파일 안에 같은 번호가 중복됩니다.');
        else seen.set(no, true);
      }
      if (!Number.isFinite(amt) || amt <= 0) errs.push('금액을 입력하세요.');

      // 사용시작일·사용종료일은 미입력 가능. 넣었을 때만 형식과 앞뒤 순서를 본다.
      const fm = String(r.dstc_avb_fm_dt || '').trim();
      const to = String(r.dstc_avb_to_dt || '').trim();
      if (fm && !DATE_RE.test(fm)) errs.push('사용시작일은 YYYY-MM-DD 형식으로 입력하세요.');
      if (to && !DATE_RE.test(to)) errs.push('사용종료일은 YYYY-MM-DD 형식으로 입력하세요.');
      if (fm && to && DATE_RE.test(fm) && DATE_RE.test(to) && fm > to) {
        errs.push('사용종료일이 사용시작일보다 빠릅니다.');
      }

      const master = Number.isFinite(amt) ? amtMap[amt] : null;
      const isNewKind = !errs.length && !master;
      return {
        ...r,
        dstc_no: no,
        dst_nm: master ? master.dst_nm : (isNewKind ? `할인쿠폰 ${numFmt(amt)}원 (신규)` : ''),
        _error: errs.join(' '),
        _status: errs.length ? '오류' : (isNewKind ? '권종 신규' : '등록가능'),
      };
    });
  }, [amtMap, noLen]);

  /* 검증 조건(자릿수·권종목록)이 바뀌면 이미 올린 목록도 다시 판정한다 */
  useEffect(() => {
    setUpload(prev => (prev.length ? validateRows(prev) : prev));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amtMap, noLen]);

  const applyRows = useCallback(async (rows) => {
    setLoading('번호를 확인하는 중입니다...');
    try {
      let existing = {};
      const nos = rows.map(r => String(r.dstc_no || '').trim()).filter(Boolean);
      if (nos.length) {
        const res = await apiFetch('/api/gift-coupon-cret/check-dup', null, {
          method: 'POST',
          body: JSON.stringify({ h_id: filters.h_id, s_id: filters.s_id, nos }),
        });
        (res?.existing || []).forEach(e => { existing[e.dstc_no] = e.dst_id; });
      }
      setUpload(validateRows(rows, existing));
    } catch (e) {
      showMsg('중복 확인 오류: ' + e.message + '\n중복 표시 없이 목록만 불러옵니다.', 'warning');
      setUpload(validateRows(rows));
    } finally {
      setLoading(false);
    }
  }, [filters.h_id, filters.s_id, apiFetch, validateRows, showMsg]);

  /* ── 탭2: 엑셀 파싱 ── */
  const parseExcel = useCallback((file) => {
    if (!canRegister) { showMsg('브랜드 이상 권한만 등록할 수 있습니다.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        // ★ raw 옵션을 지정하지 않는다 (raw:false 는 12자리 이상 숫자를 지수표기로 파괴)
        // raw 옵션은 절대 주지 않는다(12자리 이상 번호가 지수표기로 깨짐).
        // cellDates 는 날짜 서식 셀만 Date 로 바꾸므로 번호 열에는 영향이 없다.
        const wb = XLSX.read(e.target.result, { type: 'array', cellDates: true });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', blankrows: false });
        if (!aoa.length) { showMsg('엑셀에 데이터가 없습니다.', 'warning'); return; }

        const row0 = aoa[0] || [];
        const recognized = row0.map(c => resolveField(c));
        let colMap, dataRows;
        if (recognized.filter(Boolean).length >= 1) {
          colMap = recognized;                     // 헤더명 기준
          dataRows = aoa.slice(1);
        } else {
          // 열 위치 기준 (A=번호, B=금액, C=사용시작일, D=사용종료일)
          colMap = ['dstc_no', 'dst_amt', 'dstc_avb_fm_dt', 'dstc_avb_to_dt'];
          const amtIsText = row0[1] !== '' && row0[1] != null
            && isNaN(Number(String(row0[1]).replace(/[,\s]/g, '')));
          dataRows = amtIsText ? aoa.slice(1) : aoa;
        }

        const mapped = [];
        for (const arr of dataRows) {
          const out = {};
          (arr || []).forEach((val, i) => {
            const key = colMap[i];
            if (key && (out[key] === undefined || out[key] === '')) out[key] = val;
          });
          if (out.dstc_no === undefined && out.dst_amt === undefined) continue;
          const { no, err } = readCouponNo(out.dstc_no);
          if (!no && !String(out.dst_amt ?? '').trim()) continue;
          mapped.push({
            _uid: ++uidRef2.current,
            dstc_no: no,
            dst_amt: readAmt(out.dst_amt),
            // 사용기간은 선택 입력. 비우면 상단 기본값 → 권종 기간 순으로 적용된다.
            dstc_avb_fm_dt: normalizeDate(out.dstc_avb_fm_dt),
            dstc_avb_to_dt: normalizeDate(out.dstc_avb_to_dt),
            _readErr: err,
          });
          if (mapped.length > MAX_ROWS) break;
        }

        if (!mapped.length) {
          showMsg('불러올 내용이 없습니다.\n첫 번째 열에 쿠폰 번호, 두 번째 열에 금액을 넣어 주세요.', 'warning');
          return;
        }
        if (mapped.length > MAX_ROWS) {
          showMsg(`한 번에 ${numFmt(MAX_ROWS)}건까지 불러올 수 있습니다.\n파일을 나눠서 올려 주세요.`, 'warning');
          return;
        }

        setFileName(file.name);
        await applyRows(mapped);
      } catch (err) {
        showMsg('엑셀 파일을 읽을 수 없습니다: ' + err.message, 'error');
      }
    };
    reader.readAsArrayBuffer(file);
  }, [canRegister, filters.s_id, applyRows, showMsg]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) parseExcel(file);
    e.target.value = '';
  };
  const handleDragOver = (e) => { e.preventDefault(); };
  const handleDrop = (e) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (!/\.(xlsx?|csv)$/i.test(file.name)) {
      showMsg('엑셀 파일(.xlsx, .xls, .csv)만 올릴 수 있습니다.', 'warning');
      return;
    }
    parseExcel(file);
  };

  /* ── 탭2: 양식 다운로드 ── */
  const writeSample = () => {
    const headers = ['쿠폰번호', '쿠폰금액', '사용시작일', '사용종료일'];
    // 번호는 문자열로 넣어 텍스트 셀이 되게 한다(숫자로 두면 서식에 따라 지수 표기로 보인다)
    const sample = [
      ['52402610000001', 10000, '2026-09-01', '2026-12-31'],
      ['52402605000001', 5000, '', ''],
    ];
    const ws = XLSX.utils.aoa_to_sheet([headers, ...sample]);
    ws['!cols'] = [{ wch: 22 }, { wch: 14 }, { wch: 14 }, { wch: 14 }];

    const guide = [
      ['할인쿠폰 일괄등록 — 입력 안내'],
      [''],
      ['쿠폰번호', '실물 쿠폰에 인쇄된 번호. 숫자만, 최대 20자리.'],
      ['', '★ 번호 열은 반드시 [텍스트] 서식으로 저장하세요.'],
      ['', '   일반/숫자 서식이면 12자리가 넘는 번호가 5.24026E+13 처럼 깨지고,'],
      ['', '   맨 앞의 0 도 사라집니다.'],
      ['쿠폰금액', '권종 금액. 예) 10000, 5000. 쉼표는 있어도 됩니다.'],
      ['', '해당 금액의 권종이 없으면 저장할 때 자동으로 만들어집니다.'],
      ['사용시작일', '선택 입력. 비워도 됩니다. 예) 2026-09-01, 20260901'],
      ['사용종료일', '선택 입력. 비워도 됩니다.'],
      ['', '비워 두면 → 화면 상단 [기본 사용기간] → 그것도 비면 권종에 등록된 기간이 쓰입니다.'],
      [''],
      ['첫 줄(머릿글)은 지우지 마세요. 두 번째 줄부터 입력합니다.'],
      ['한 번에 최대 20,000건까지 올릴 수 있습니다.'],
    ];
    const wsG = XLSX.utils.aoa_to_sheet(guide);
    wsG['!cols'] = [{ wch: 14 }, { wch: 70 }];
    wsG['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '할인쿠폰');
    XLSX.utils.book_append_sheet(wb, wsG, '입력안내');
    XLSX.writeFile(wb, '할인쿠폰등록_양식.xlsx');
  };

  const downloadSample = () => setConfirmDlg({
    show: true,
    message: '할인쿠폰 등록 양식(엑셀)을 다운로드하시겠습니까?',
    onOk: () => { closeConfirm(); writeSample(); },
  });

  /* ── 탭2: 번호 범위 생성 ── */
  /* 일련번호 자릿수는 입력한 시작·끝 문자열 중 긴 쪽을 따른다.
     '000001'~'000100' → 6자리 / '1'~'100' → 3자리. 앞의 0 을 살리기 위함. */
  const rangeInfo = useMemo(() => {
    const fixed = cleanCouponNo(genFixed);
    const from = String(genFrom).trim();
    const to = String(genTo).trim();
    if (!fixed || !from || !to) return null;
    if (!/^\d+$/.test(fixed) || !/^\d+$/.test(from) || !/^\d+$/.test(to)) return null;
    const fromN = Number(from);
    const toN = Number(to);
    if (!Number.isSafeInteger(fromN) || !Number.isSafeInteger(toN)) return null;
    const pad = Math.max(from.length, to.length, String(toN).length);
    return {
      fixed, pad, fromN, toN,
      count: toN - fromN + 1,
      first: fixed + String(fromN).padStart(pad, '0'),
      last: fixed + String(toN).padStart(pad, '0'),
      len: fixed.length + pad,
    };
  }, [genFixed, genFrom, genTo]);

  /* 권종 금액 — 미리보기 배지와 생성 검증이 같은 값을 쓰도록 한 곳에서 판정한다 */
  const genAmtNum = useMemo(() => {
    const n = Number(String(genAmt).replace(/[,\s원]/g, ''));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [genAmt]);

  const doGenerateRange = async () => {
    if (!canRegister) { showMsg('브랜드 이상 권한만 등록할 수 있습니다.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }

    const fixed = cleanCouponNo(genFixed);
    if (!fixed) { showMsg('고정 번호를 입력하세요.', 'warning'); return; }
    if (!/^\d+$/.test(fixed)) { showMsg('고정 번호는 숫자만 입력하세요.', 'warning'); return; }
    if (!String(genFrom).trim() || !String(genTo).trim()) {
      showMsg('일련번호 시작번호와 끝번호를 입력하세요.', 'warning'); return;
    }
    if (!rangeInfo) { showMsg('일련번호는 숫자만 입력하세요.', 'warning'); return; }
    if (rangeInfo.count < 1) {
      showMsg('끝번호가 시작번호보다 작습니다.', 'warning'); return;
    }
    if (rangeInfo.len > 20) {
      showMsg(`쿠폰 번호가 ${rangeInfo.len}자리가 됩니다. 20자리를 넘을 수 없습니다.
고정 번호나 일련번호 자릿수를 줄여주세요.`, 'warning');
      return;
    }
    const amt = genAmtNum;
    if (!amt) { showMsg('권종 금액을 입력하세요.', 'warning'); return; }

    // 사용기간은 선택 입력. 둘 다 넣었을 때만 앞뒤 순서를 본다.
    const fmDt = String(genFmDt || '').trim();
    const toDt = String(genToDt || '').trim();
    if (fmDt && toDt && fmDt > toDt) {
      showMsg('사용종료일이 사용시작일보다 빠릅니다.', 'warning'); return;
    }

    const room = MAX_ROWS - uploadRef.current.length;
    if (rangeInfo.count > room) {
      showMsg(`한 번에 ${numFmt(MAX_ROWS)}건까지 만들 수 있습니다.
지금 ${numFmt(rangeInfo.count)}건을 만들려고 하는데 ${numFmt(Math.max(room, 0))}건만 더 담을 수 있습니다.`, 'warning');
      return;
    }

    setConfirmDlg({
      show: true,
      message: `${rangeInfo.first} ~ ${rangeInfo.last}

총 ${numFmt(rangeInfo.count)}장 발행 · 카드자릿수 ${rangeInfo.len}자리 · 권종금액 ${numFmt(amt)}원
사용기간 ${(fmDt || toDt) ? `${fmDt || '제한없음'} ~ ${toDt || '제한없음'}` : '권종 기간 적용'}

이대로 목록을 만들까요?`,
      onOk: async () => {
        closeConfirm();
        const made = [];
        for (let n = rangeInfo.fromN; n <= rangeInfo.toN; n++) {
          made.push({
            _uid: ++uidRef2.current,
            dstc_no: rangeInfo.fixed + String(n).padStart(rangeInfo.pad, '0'),
            dst_amt: amt,
            dstc_avb_fm_dt: fmDt, dstc_avb_to_dt: toDt, _readErr: '',
          });
        }
        // 기존 목록 뒤에 붙인 뒤 한 번에 중복확인·검증한다
        await applyRows([...uploadRef.current, ...made]);
        setGenFrom(''); setGenTo('');   // 고정번호·금액은 연속 발행이 잦아 남겨 둔다
      },
    });
  };

  /* ── 탭2: 직접 입력 행 추가 ── */
  const addManualRow = () => {
    if (!canRegister) { showMsg('브랜드 이상 권한만 등록할 수 있습니다.', 'warning'); return; }
    setUpload(prev => validateRows([...prev, {
      _uid: ++uidRef2.current, dstc_no: '', dst_amt: 0,
      dstc_avb_fm_dt: '', dstc_avb_to_dt: '', _readErr: '',
    }]));
  };

  const handleUploadCellChange = useCallback((rowIdx, key, value) => {
    const target = uploadRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    const conv = (v) => {
      // 붙여넣기·손입력한 번호의 앞뒤 공백과 중간 공백·하이픈을 정리한다(엑셀과 같은 규칙)
      if (key === 'dstc_no') return cleanCouponNo(v);
      if (key === 'dst_amt') return readAmt(v);
      if (key === 'dstc_avb_fm_dt' || key === 'dstc_avb_to_dt') {
        // 정규화에 실패하면 입력한 값을 그대로 남겨 검증에서 사유가 보이게 한다
        return normalizeDate(v) || String(v ?? '').trim();
      }
      return v;
    };
    setUpload(prev => validateRows(prev.map(r => (
      r._uid === target._uid ? { ...r, [key]: conv(value), _readErr: '' } : r
    ))));
  }, [validateRows]);

  const uploadStats = useMemo(() => ({
    total: upload.length,
    ok: upload.filter(r => !r._error).length,
    err: upload.filter(r => r._error).length,
    newKind: upload.filter(r => r._status === '권종 신규').length,
  }), [upload]);

  /* ── 탭2: 저장 (1,000건 청크) ── */
  const doSaveUpload = () => {
    if (!canRegister) { showMsg('브랜드 이상 권한만 등록할 수 있습니다.', 'warning'); return; }
    const rows = upload.filter(r => !r._error);
    if (!rows.length) { showMsg('저장할 수 있는 내용이 없습니다.', 'warning'); return; }

    const bk = `GIFT:${todayStr().replace(/-/g, '')}:${String(Date.now()).slice(-4)}`;
    setConfirmDlg({
      show: true,
      message: uploadStats.err
        ? `확인이 필요한 ${numFmt(uploadStats.err)}건을 빼고 ${numFmt(rows.length)}건을 등록하시겠습니까?`
        : `${numFmt(rows.length)}건을 등록하시겠습니까?`,
      onOk: async () => {
        closeConfirm();
        saveCtrlRef.current?.abort();
        const ctrl = new AbortController();
        saveCtrlRef.current = ctrl;

        const clean = rows.map(r => ({
          dstc_no: r.dstc_no,
          dst_amt: r.dst_amt,
          dstc_avb_fm_dt: r.dstc_avb_fm_dt || '',
          dstc_avb_to_dt: r.dstc_avb_to_dt || '',
        }));
        let inserted = 0, skipped = 0, stopIdx = -1, errMsg = '';
        const errList = [], newKinds = [];
        const okSet = new Set();

        for (let i = 0; i < clean.length; i += CHUNK) {
          const chunk = clean.slice(i, i + CHUNK);
          setLoading(`저장 중... ${numFmt(Math.min(i + CHUNK, clean.length))} / ${numFmt(clean.length)}건`);
          try {
            const res = await apiFetchRaw('/api/gift-coupon-cret/coupon-save', null, {
              method: 'POST', signal: ctrl.signal,
              body: JSON.stringify({
                h_id: filters.h_id, s_id: filters.s_id, rows: chunk,
                batch_key: bk, row_offset: i,
                avb_fm_dt: avbDates.fromDate || '', avb_to_dt: avbDates.toDate || '',
              }),
            });
            inserted += res?.inserted || 0;
            skipped += res?.skipped || 0;
            (res?.errors || []).forEach(m => errList.push(m));
            (res?.new_masters || []).forEach(m => newKinds.push(m));
            (res?.inserted_nos || []).forEach(n => okSet.add(n));
          } catch (e) {
            if (e.name === 'AbortError') { setLoading(false); return; }
            stopIdx = i; errMsg = e.message; break;
          }
        }
        setLoading(false);

        // 저장된 행만 목록에서 제거 → 남은 건 고쳐서 다시 시도할 수 있다
        setUpload(prev => validateRows(prev.filter(r => !okSet.has(r.dstc_no))));
        if (okSet.size >= upload.length) setFileName('');
        refreshAmtMap();

        const kindTxt = newKinds.length
          ? `\n\n새로 만든 권종: ${newKinds.map(k => k.dst_nm).join(', ')}`
          : '';
        if (stopIdx >= 0) {
          showMsg(`${numFmt(inserted)}건 저장 후 중단되었습니다.\n${errMsg}\n\n남은 내용은 목록에 그대로 있습니다. 다시 저장하세요.${kindTxt}`, 'error');
        } else if (errList.length) {
          showMsg(`등록 ${numFmt(inserted)}건, 제외 ${numFmt(skipped)}건${kindTxt}\n\n제외 사유:\n${errList.slice(0, 20).join('\n')}${errList.length > 20 ? `\n… 외 ${errList.length - 20}건` : ''}`, 'warning');
        } else {
          showMsg(`등록 완료: ${numFmt(inserted)}건${kindTxt}`, 'success');
        }
      },
    });
  };

  /* ── 탭3: 선택 · 무효화 ── */
  const handleStatusCellChange = useCallback((rowIdx, key, value) => {
    if (key !== '_chk') return;
    setStatus(prev => {
      const row = prev.rows[rowIdx];
      if (!row) return prev;
      if (!isVoidable(row)) {
        showMsg(row.bsn_use_yn === 'Y'
          ? '이미 사용된 쿠폰은 선택할 수 없습니다.'
          : '이미 등록취소된 쿠폰입니다.', 'warning');
        return prev;
      }
      const rows = prev.rows.map((r, i) => (i === rowIdx ? { ...r, _chk: value === 'Y' } : r));
      return { ...prev, rows };
    });
  }, [showMsg]);

  const toggleSelectAll = () => {
    const eligible = status.rows.filter(isVoidable);
    if (!eligible.length) { showMsg('선택할 수 있는 쿠폰이 없습니다.', 'warning'); return; }
    const allChecked = eligible.every(r => r._chk);
    setStatus(prev => ({
      ...prev,
      rows: prev.rows.map(r => (isVoidable(r) ? { ...r, _chk: !allChecked } : r)),
    }));
  };

  const POS_WARN = '\n\n※ 등록취소한 쿠폰도 현재 POS에서는 그대로 사용 처리됩니다.\n   POS 연동 작업이 끝나야 실제로 막힙니다.';

  const runVoid = async (payload, okMsg) => {
    closeConfirm();
    setLoading('처리 중입니다...');
    try {
      const res = await apiFetch('/api/gift-coupon-cret/coupon-void', null, {
        method: 'POST',
        body: JSON.stringify({ h_id: filters.h_id, s_id: filters.s_id, ...payload }),
      });
      if (res) {
        showMsg(`${okMsg}: ${numFmt(res.voided)}건`, 'success');
        doSearch();
      }
    } catch (e) {
      showMsg('등록취소 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const doVoidSelected = () => {
    if (!canRegister) { showMsg('브랜드 이상 권한만 등록취소할 수 있습니다.', 'warning'); return; }
    const targets = status.rows.filter(r => r._chk && isVoidable(r));
    if (!targets.length) { showMsg('등록취소할 쿠폰을 선택하세요.', 'warning'); return; }
    setConfirmDlg({
      show: true, type: 'error',
      message: `선택한 ${numFmt(targets.length)}건을 등록취소하시겠습니까?${POS_WARN}`,
      onOk: () => runVoid({ dstc_nos: targets.map(r => r.dstc_no), reason: '등록취소' }, '등록취소 완료'),
    });
  };

  const doVoidBatch = () => {
    if (!canRegister) { showMsg('브랜드 이상 권한만 등록취소할 수 있습니다.', 'warning'); return; }
    if (!batchKey) { showMsg('발행묶음을 선택하세요.', 'warning'); return; }
    setConfirmDlg({
      show: true, type: 'error',
      message: `발행묶음 [${batchKey}] 의 미사용 쿠폰을 모두 등록취소하시겠습니까?${POS_WARN}`,
      onOk: () => runVoid({ batch_key: batchKey, reason: '발행묶음 등록취소' }, '등록취소 완료'),
    });
  };

  /* ── 툴바 버튼 ── */
  const handleButton = (action) => {
    if (action === 'new') {
      if (activeTab === 0) doNewMaster();
      // 탭2 의 [신규]는 선택한 등록 방식에 맞춰 동작한다
      else if (activeTab === 1) {
        if (inputMode === 'excel') fileInputRef.current?.click();
        else addManualRow();
      }
    } else if (action === 'search') doSearch();
    else if (action === 'save') {
      if (activeTab === 0) doSaveMaster();
      else if (activeTab === 1) doSaveUpload();
    } else if (action === 'close') onClose?.();
  };

  /* 번호 범위 입력 패널 — 빈 화면과 목록 화면에서 같은 모양으로 쓴다 */
  const renderRangePanel = (boxed) => (
    <div style={boxed ? {
      border: '1px solid #e5e7eb', borderRadius: 10, padding: '14px 16px', background: '#fff',
    } : {
      border: '1px solid #e5e7eb', borderRadius: 8, padding: '10px 12px', background: '#fff',
    }}>
      {boxed && (
        <>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: '#111827', marginBottom: 4 }}>
            번호 범위로 한 번에 만들기
          </div>
          <div style={{ fontSize: 12, color: '#6b7280', lineHeight: 1.6, marginBottom: 10 }}>
            난수 없이 일련번호가 1씩 늘어나는 카드를 받았을 때 씁니다.
            앞에 공통으로 붙는 고정 번호와 일련번호 시작·끝을 넣으면 그 사이 장수만큼 만들어 줍니다.
          </div>
        </>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span className="filter-label">고정 번호</span>
        <ClearableInput
          value={genFixed} onChange={e => setGenFixed(e.target.value)}
          onClear={() => setGenFixed('')} placeholder="52402605"
          className="placeholder-faint" style={{ ...INPUT_STYLE, width: 130 }}
        />
        <span className="filter-label" style={{ marginLeft: 6 }}>일련번호</span>
        <ClearableInput
          value={genFrom} onChange={e => setGenFrom(e.target.value.replace(/\D/g, ''))}
          onClear={() => setGenFrom('')} placeholder="000001"
          className="placeholder-faint" style={{ ...INPUT_STYLE, width: 90, textAlign: 'right' }}
        />
        <span style={{ fontSize: 12, color: '#6b7280' }}>~</span>
        <ClearableInput
          value={genTo} onChange={e => setGenTo(e.target.value.replace(/\D/g, ''))}
          onClear={() => setGenTo('')} placeholder="000100"
          className="placeholder-faint" style={{ ...INPUT_STYLE, width: 90, textAlign: 'right' }}
        />
        <span className="filter-label" style={{ marginLeft: 6 }}>금액</span>
        <ClearableInput
          value={genAmt} onChange={e => setGenAmt(e.target.value)}
          onClear={() => setGenAmt('')} placeholder="10000"
          className="placeholder-faint" style={{ ...INPUT_STYLE, width: 90, textAlign: 'right' }}
        />
      </div>

      {/* 사용기간 — 선택 입력. 비워도 저장된다. */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
        <span className="filter-label">사용기간</span>
        <ClearableInput
          type="date" value={genFmDt}
          onChange={e => setGenFmDt(e.target.value)} onClear={() => setGenFmDt('')}
          style={{ ...INPUT_STYLE, width: 135 }}
        />
        <span style={{ fontSize: 12, color: '#6b7280' }}>~</span>
        <ClearableInput
          type="date" value={genToDt}
          onChange={e => setGenToDt(e.target.value)} onClear={() => setGenToDt('')}
          style={{ ...INPUT_STYLE, width: 135 }}
        />
        <span style={{ fontSize: 11.5, color: '#9ca3af' }}>
          선택 입력 · 비우면 권종에 등록된 기간이 쓰입니다
        </span>
        <div style={{ flex: 1 }} />
        <button type="button" onClick={doGenerateRange}
          style={{ padding: '5px 18px', fontSize: 12.5, fontWeight: 700, background: '#2563eb', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}>
          목록 만들기
        </button>
      </div>
      <div style={{ fontSize: 12, marginTop: 10, minHeight: 52 }}>
        {rangeInfo && rangeInfo.count >= 1 && rangeInfo.len <= 20 ? (
          <>
            <div style={{ fontSize: 12.5, color: '#1d4ed8', letterSpacing: 0.2 }}>
              <b>{rangeInfo.first}</b> ~ <b>{rangeInfo.last}</b>
            </div>
            {/* 장수·자릿수는 발행 규모를 좌우해서 잘못 보면 손실이 크다 → 크게 띄운다 */}
            <div style={{ display: 'flex', gap: 8, marginTop: 7, flexWrap: 'wrap' }}>
              <span style={{
                display: 'inline-flex', alignItems: 'baseline', gap: 4,
                padding: '5px 13px', borderRadius: 7, fontWeight: 700,
                border: '1px solid #bfdbfe', background: '#eff6ff', color: '#1d4ed8',
              }}>
                총
                <b style={{ fontFamily: "'DM Sans','Noto Sans KR',sans-serif", fontSize: 17, letterSpacing: -0.3 }}>
                  {numFmt(rangeInfo.count)}
                </b>
                장 발행
              </span>
              <span style={{
                display: 'inline-flex', alignItems: 'baseline', gap: 4,
                padding: '5px 13px', borderRadius: 7, fontWeight: 700,
                border: '1px solid #e9d5ff', background: '#faf5ff', color: '#7c3aed',
              }}>
                카드자릿수
                <b style={{ fontFamily: "'DM Sans','Noto Sans KR',sans-serif", fontSize: 17, letterSpacing: -0.3 }}>
                  {rangeInfo.len}
                </b>
                자리
              </span>
              {genAmtNum > 0 ? (
                <span style={{
                  display: 'inline-flex', alignItems: 'baseline', gap: 4,
                  padding: '5px 13px', borderRadius: 7, fontWeight: 700,
                  border: '1px solid #bbf7d0', background: '#f0fdf4', color: '#15803d',
                }}>
                  권종금액
                  <b style={{ fontFamily: "'DM Sans','Noto Sans KR',sans-serif", fontSize: 17, letterSpacing: -0.3 }}>
                    {numFmt(genAmtNum)}
                  </b>
                  원
                </span>
              ) : (
                <span style={{
                  display: 'inline-flex', alignItems: 'center',
                  padding: '5px 13px', borderRadius: 7, fontWeight: 700,
                  border: '1px solid #fde68a', background: '#fffbeb', color: '#b45309',
                }}>
                  권종금액을 입력하세요
                </span>
              )}
            </div>
          </>
        ) : rangeInfo && rangeInfo.count < 1 ? (
          <span style={{ color: '#dc2626', fontWeight: 600 }}>끝번호가 시작번호보다 작습니다.</span>
        ) : rangeInfo && rangeInfo.len > 20 ? (
          <span style={{ color: '#dc2626', fontWeight: 600 }}>
            카드자릿수가 {rangeInfo.len}자리가 됩니다. 20자리를 넘을 수 없습니다.
          </span>
        ) : (
          <span style={{ color: '#9ca3af' }}>고정 번호와 일련번호를 넣으면 만들어질 번호가 여기에 보입니다.</span>
        )}
      </div>
    </div>
  );

  /* ── 탭2 · 입력 방식 ── 번호 범위 생성 + 한 건씩 입력 */
  const renderManualArea = () => {
    const wide = upload.length === 0;   // 목록이 비어 있을 때만 설명을 펼친다
    return (
      <div style={{ padding: wide ? 24 : '10px 12px' }}>
        <div style={wide ? { maxWidth: 760, margin: '0 auto' } : undefined}>
          {wide && (
            <>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#111827', marginBottom: 6 }}>
                번호를 직접 입력해서 등록
              </div>
              <div style={{ fontSize: 12.5, color: '#4b5563', lineHeight: 1.7, marginBottom: 16 }}>
                일련번호가 1씩 순서대로 늘어나는 카드는 <b>번호 범위</b>로 한 번에 만드세요.
                몇 장만 보충할 때는 아래 <b>한 건씩 입력</b>을 쓰면 됩니다.<br />
                금액에 맞는 권종이 없으면 저장할 때 자동으로 만들어집니다.
              </div>
            </>
          )}
          {/* 범위 입력부는 목록을 만들기 전에만 보인다. 목록이 생긴 뒤에는
              화면이 복잡해져서 [한 건씩 입력]만 남긴다(운영 요청). */}
          {wide && renderRangePanel(true)}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: wide ? 'center' : 'flex-start', marginTop: wide ? 14 : 0 }}>
            <button type="button" onClick={addManualRow}
              style={{ padding: wide ? '7px 16px' : '4px 12px', fontSize: wide ? 13 : 12, background: '#fff', color: '#374151', border: '1px solid #d1d5db', borderRadius: wide ? 6 : 4, cursor: 'pointer' }}>
              한 건씩 입력 (빈 줄 추가)
            </button>
            {!wide && (
              <span style={{ fontSize: 11.5, color: '#9ca3af' }}>
                빈 줄이 아래 목록 맨 끝에 추가됩니다. 다른 번호 범위는 [저장]하면 입력칸이 다시 나타납니다.
              </span>
            )}
          </div>
        </div>
      </div>
    );
  };

  /* ── 탭2 · 엑셀 방식 ── 파일 업로드 */
  const renderExcelArea = () => {
    const wide = upload.length === 0;
    if (!wide) {
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => fileInputRef.current?.click()}
            style={{ padding: '4px 14px', fontSize: 12.5, fontWeight: 600, background: '#2563eb', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}>
            엑셀 파일 선택
          </button>
          <button type="button" onClick={downloadSample}
            style={{ padding: '4px 12px', fontSize: 12, background: '#fff', color: '#374151', border: '1px solid #d1d5db', borderRadius: 4, cursor: 'pointer' }}>
            양식 다운로드
          </button>
          <span style={{ fontSize: 11.5, color: '#9ca3af' }}>
            파일을 다시 고르면 아래 목록이 새 파일 내용으로 바뀝니다.
          </span>
        </div>
      );
    }
    return (
      <div style={{ padding: 24 }}>
        <div style={{ maxWidth: 760, margin: '0 auto' }}>
          <div style={{ fontSize: 18, fontWeight: 800, color: '#111827', marginBottom: 6 }}>
            엑셀 파일로 한 번에 등록
          </div>
          <div style={{ fontSize: 12.5, color: '#4b5563', lineHeight: 1.7, marginBottom: 16 }}>
            엑셀은 <b>쿠폰번호</b>·<b>쿠폰금액</b> 두 칸만 있으면 됩니다.
            사용시작일·사용종료일은 넣어도 되고 비워도 됩니다.<br />
            금액에 맞는 권종이 없으면 저장할 때 자동으로 만들어집니다.
          </div>

          <div style={{
            padding: '10px 14px', marginBottom: 18, borderRadius: 8,
            background: '#fffbeb', border: '1px solid #fde68a',
            fontSize: 12.5, color: '#92400e', lineHeight: 1.7,
          }}>
            ⚠ 엑셀에서 <b>쿠폰번호 칸은 반드시 [텍스트] 서식</b>으로 저장하세요.<br />
            일반·숫자 서식이면 12자리가 넘는 번호가 <code>5.24026E+13</code>처럼 깨지고,
            맨 앞의 0도 사라집니다.
          </div>

          <div
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            style={{
              border: '2px dashed #cbd5e1', borderRadius: 12, padding: '38px 20px',
              textAlign: 'center', cursor: 'pointer', background: '#fff',
            }}
          >
            <div style={{ fontSize: 34, lineHeight: 1, marginBottom: 10 }}>📄</div>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#374151' }}>
              엑셀 파일을 여기로 끌어다 놓거나 클릭해서 선택하세요
            </div>
            <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 6 }}>
              .xlsx, .xls, .csv · 한 번에 최대 {numFmt(MAX_ROWS)}건
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 14 }}>
            <button type="button" onClick={downloadSample}
              style={{ padding: '7px 16px', fontSize: 13, background: '#fff', color: '#374151', border: '1px solid #d1d5db', borderRadius: 6, cursor: 'pointer' }}>
              양식 다운로드
            </button>
          </div>
        </div>
      </div>
    );
  };


  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user}
          filters={filters}
          onFilterChange={setFilters}
          buttons={{
            new: canRegister && activeTab !== 2,
            search: activeTab !== 1,
            save: canRegister && activeTab !== 2,
            close: true,
          }}
          onButton={handleButton}
        >
          {activeTab === 0 && (
            <span className="toolbar-radio-group">
              <label><input type="radio" name="gcLive" checked={liveFilter === 'A'} onChange={() => setLiveFilter('A')} /> 전체</label>
              <label><input type="radio" name="gcLive" checked={liveFilter === 'Y'} onChange={() => setLiveFilter('Y')} /> 사용</label>
              <label><input type="radio" name="gcLive" checked={liveFilter === 'N'} onChange={() => setLiveFilter('N')} /> 미사용</label>
            </span>
          )}

          {activeTab === 1 && (
            <div style={TB_ROW}>
              <span style={TB_GROUP} title="행에 사용기간이 없을 때만 적용됩니다. 둘 다 비우면 권종 기간이 쓰입니다.">
                <span className="filter-label">기본 사용기간</span>
                <ClearableInput
                  type="date" value={avbDates.fromDate}
                  onChange={e => setAvbDates(p => ({ ...p, fromDate: e.target.value }))}
                  onClear={() => setAvbDates(p => ({ ...p, fromDate: '' }))}
                  style={{ ...INPUT_STYLE, width: 130 }}
                />
                <span style={{ fontSize: 12, color: '#6b7280' }}>~</span>
                <ClearableInput
                  type="date" value={avbDates.toDate}
                  onChange={e => setAvbDates(p => ({ ...p, toDate: e.target.value }))}
                  onClear={() => setAvbDates(p => ({ ...p, toDate: '' }))}
                  style={{ ...INPUT_STYLE, width: 130 }}
                />
              </span>
              <span style={TB_GROUP}>
                <span className="filter-label">번호 자릿수</span>
                <ClearableInput
                  value={noLen} onChange={e => setNoLen(e.target.value.replace(/\D/g, ''))}
                  onClear={() => setNoLen('')} placeholder="선택"
                  className="placeholder-faint" style={{ ...INPUT_STYLE, width: 60 }}
                />
              </span>
            </div>
          )}

          {activeTab === 2 && (
            <div style={TB_ROW}>
              <span className="toolbar-radio-group" style={TB_GROUP}>
                <label><input type="radio" name="gcUse" checked={useFilter === 'ALL'} onChange={() => setUseFilter('ALL')} /> 전체</label>
                <label><input type="radio" name="gcUse" checked={useFilter === 'N'} onChange={() => setUseFilter('N')} /> 미사용</label>
                <label><input type="radio" name="gcUse" checked={useFilter === 'Y'} onChange={() => setUseFilter('Y')} /> 사용</label>
                <label><input type="radio" name="gcUse" checked={useFilter === 'V'} onChange={() => setUseFilter('V')} /> 등록취소</label>
              </span>
              <span style={TB_GROUP}>
                <span className="filter-label">권종</span>
                <select value={selDstId} onChange={e => setSelDstId(e.target.value)}
                  style={{ ...INPUT_STYLE, width: 150 }}>
                  <option value="">전체</option>
                  {Object.values(amtMap)
                    .sort((a, b) => a.dst_amt - b.dst_amt)
                    .map(m => <option key={m.dst_id} value={m.dst_id}>{m.dst_nm}</option>)}
                </select>
              </span>
              <span style={TB_GROUP}>
                <span className="filter-label">발행묶음</span>
                <select value={batchKey} onChange={e => setBatchKey(e.target.value)}
                  style={{ ...INPUT_STYLE, width: 170 }}>
                  <option value="">전체</option>
                  {batches.filter(b => b.batch_key).map(b => (
                    <option key={b.batch_key} value={b.batch_key}>
                      {b.batch_key} ({numFmt(b.cnt)}건)
                    </option>
                  ))}
                </select>
              </span>
              {/* 등록일 체크 + 기간선택은 한 묶음. 체크 여부와 무관하게 항상 자리를 차지하게
                  둔다(조건부 렌더링하면 체크할 때마다 툴바 폭이 흔들린다). */}
              <span style={TB_GROUP}>
                <label style={{ fontSize: 12, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                  title="체크하면 등록일 기간으로 걸러서 조회합니다.">
                  <input type="checkbox" checked={useDateFilter}
                    onChange={e => setUseDateFilter(e.target.checked)} />
                  등록일
                </label>
                <span
                  aria-disabled={!useDateFilter}
                  style={{
                    display: 'inline-flex', alignItems: 'center',
                    opacity: useDateFilter ? 1 : 0.4,
                    pointerEvents: useDateFilter ? 'auto' : 'none',
                    userSelect: useDateFilter ? 'auto' : 'none',
                  }}
                >
                  <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate}
                    onChange={setDates} />
                </span>
              </span>
            </div>
          )}
        </PageToolbar>
      </div>

      <div className="tab-header">
        <button type="button" className={`tab-btn ${activeTab === 0 ? 'active' : ''}`} onClick={() => setActiveTab(0)}>권종 등록</button>
        <button type="button" className={`tab-btn ${activeTab === 1 ? 'active' : ''}`} onClick={() => setActiveTab(1)}>쿠폰 등록</button>
        <button type="button" className={`tab-btn ${activeTab === 2 ? 'active' : ''}`} onClick={() => setActiveTab(2)}>발행·사용 현황</button>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {/* ── 탭1: 권종 등록 ── */}
        {activeTab === 0 && (
          <DataGrid
            menuId={MENU_ID} gridId="dw_1"
            columns={MASTER_COLS}
            data={masters}
            onCellChange={canRegister ? handleMasterCellChange : undefined}
            showFooter
            emptyMessage={searched1 ? '등록된 권종이 없습니다. [신규]로 권종을 만들거나, 쿠폰 등록 탭에서 금액을 올리면 자동으로 만들어집니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
            excelName="할인쿠폰_권종"
          />
        )}

        {/* ── 탭2: 쿠폰 등록 ── */}
        {activeTab === 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
            {/* 등록 방식 선택 — 한 화면에 다 보이면 헷갈려서 둘로 나눈다 */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: 6, padding: '8px 12px',
              borderBottom: '1px solid #e5e7eb', background: '#f9fafb', flexWrap: 'wrap',
            }}>
              {[
                { key: 'manual', label: '입력 방식', hint: '번호를 직접 만들거나 한 건씩 입력합니다.' },
                { key: 'excel', label: '엑셀 방식', hint: '엑셀 파일로 한 번에 올립니다.' },
              ].map(m => {
                const on = inputMode === m.key;
                return (
                  <button key={m.key} type="button" onClick={() => setInputMode(m.key)}
                    style={{
                      padding: '5px 18px', fontSize: 12.5, fontWeight: 700, borderRadius: 5, cursor: 'pointer',
                      border: on ? '1px solid #2563eb' : '1px solid #d1d5db',
                      background: on ? '#2563eb' : '#fff',
                      color: on ? '#fff' : '#4b5563',
                    }}>
                    {m.label}
                  </button>
                );
              })}
              <span style={{ fontSize: 11.5, color: '#9ca3af', marginLeft: 6 }}>
                {inputMode === 'manual'
                  ? '번호를 직접 만들거나 한 건씩 입력합니다.'
                  : '엑셀 파일로 한 번에 올립니다.'}
              </span>
            </div>

            {/* 방식별 입력 영역 — 목록이 없으면 화면을 채우고, 있으면 위에 얇게 붙는다 */}
            <div style={{
              flex: upload.length ? '0 0 auto' : 1, minHeight: 0, overflow: 'auto',
              background: upload.length ? '#fff' : '#f9fafb',
              borderBottom: upload.length ? '1px solid #e5e7eb' : 'none',
            }}>
              {inputMode === 'manual' ? renderManualArea() : renderExcelArea()}
            </div>

            {/* 불러온 목록 (두 방식 공용) */}
            {upload.length > 0 && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderBottom: '1px solid #e5e7eb', background: '#f9fafb', flexWrap: 'wrap' }}>
                  {fileName && <span style={{ fontSize: 12, color: '#374151', fontWeight: 600 }}>{fileName}</span>}
                  <span style={{ fontSize: 12, color: '#6b7280' }}>총 {numFmt(uploadStats.total)}건</span>
                  <span style={{ fontSize: 11, padding: '1px 7px', borderRadius: 10, background: '#dcfce7', color: '#15803d', fontWeight: 700 }}>등록가능 {numFmt(uploadStats.ok)}</span>
                  {uploadStats.newKind > 0 && (
                    <span style={{ fontSize: 11, padding: '1px 7px', borderRadius: 10, background: '#dbeafe', color: '#1d4ed8', fontWeight: 700 }}>권종 신규 {numFmt(uploadStats.newKind)}</span>
                  )}
                  {uploadStats.err > 0 && (
                    <span style={{ fontSize: 11, padding: '1px 7px', borderRadius: 10, background: '#fee2e2', color: '#b91c1c', fontWeight: 700 }}>확인 필요 {numFmt(uploadStats.err)}</span>
                  )}
                  <div style={{ flex: 1 }} />
                  <button type="button" onClick={() => { setUpload([]); setFileName(''); }}
                    style={{ padding: '3px 10px', fontSize: 12, background: '#fff', color: '#374151', border: '1px solid #d1d5db', borderRadius: 3, cursor: 'pointer' }}>목록 비우기</button>
                </div>
                <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                  <DataGrid
                    menuId={MENU_ID} gridId="dw_2"
                    columns={UPLOAD_COLS}
                    data={upload}
                    onCellChange={canRegister ? handleUploadCellChange : undefined}
                    emptyMessage="불러온 내용이 없습니다."
                    excelName="할인쿠폰_등록목록"
                  />
                </div>
              </>
            )}

            {/* 파일 input 은 방식 전환과 무관하게 항상 같은 자리에 둔다 */}
            <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv"
              style={{ display: 'none' }} onChange={handleFileChange} />
          </div>
        )}

        {/* ── 탭3: 발행·사용 현황 ── */}
        {activeTab === 2 && (
          /* 작은 화면(POS 약 1,000×650)에서는 탭 전체가 세로로 스크롤된다.
             각 영역은 flexShrink:0 으로 제 높이를 지키고, 상세 목록만 minHeight 를 두어
             남는 공간이 적어도 일정 높이는 보장한다. 큰 화면에서는 종전처럼 꽉 찬다. */
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflowY: 'auto', overflowX: 'hidden' }}>
            {status.summary.length > 0 && (
              <div style={{ height: summaryHeight(status.summary.length), flexShrink: 0, borderBottom: '1px solid #e5e7eb' }}>
                <DataGrid
                  menuId={MENU_ID} gridId="dw_3_sum"
                  columns={SUMMARY_COLS}
                  data={status.summary}
                  showFooter
                  emptyMessage=""
                  excelName="할인쿠폰_권종별요약"
                />
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderBottom: '1px solid #e5e7eb', background: '#f9fafb', flexWrap: 'wrap', flexShrink: 0 }}>
              <button type="button" onClick={toggleSelectAll}
                style={{ padding: '3px 10px', fontSize: 12, background: '#6b7280', color: '#fff', border: 'none', borderRadius: 3, cursor: 'pointer' }}>전체선택/해제</button>
              <button type="button" onClick={doVoidSelected}
                style={{ padding: '3px 10px', fontSize: 12, background: '#dc2626', color: '#fff', border: 'none', borderRadius: 3, cursor: 'pointer' }}>선택 등록취소</button>
              <button type="button" onClick={doVoidBatch}
                style={{ padding: '3px 10px', fontSize: 12, background: '#b91c1c', color: '#fff', border: 'none', borderRadius: 3, cursor: 'pointer' }}>발행묶음 전체 등록취소</button>
              <span style={{ fontSize: 11, color: '#9ca3af' }}>이미 사용된 쿠폰은 선택되지 않습니다.</span>
            </div>

            <div style={{ flex: '1 1 0', minHeight: 300, overflow: 'hidden' }}>
              <DataGrid
                menuId={MENU_ID} gridId="dw_3"
                columns={STATUS_COLS}
                data={status.rows}
                onCellChange={canRegister ? handleStatusCellChange : undefined}
                cancelField="live_yn"
                emptyMessage={searched3 ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
                excelName="할인쿠폰_발행현황"
              />
            </div>
          </div>
        )}
      </div>

      {/* loading 에 문자열을 넣으면 진행률이 그대로 표시된다 */}
      <LoadingOverlay show={!!loading} message={typeof loading === 'string' ? loading : '조회 중...'} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={closeConfirm}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
}
