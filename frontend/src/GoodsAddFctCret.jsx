/**
 * 세트상품 등록 (GoodsAddFctCret.jsx)
 * PB w_goods_add_fct_cret 변환 — Tab1(세트/코스) 만 사용
 *
 * rb_1(세트상품): 좌측 상품목록 + 우측 마스터(세트상품) / 하단 상세(세트구성)
 *   + 즐겨찾기 패널 (cbx_1 토글, rb_3~7으로 번호 선택, cb_1으로 적용)
 * rb_2(분류등록): 특상 소분류 관리 (goods_special_minor CRUD)
 * [CCSFG 2026-11-12] PB 조리 방식·하위·옵션 상품 탭은 PB 에서도 숨긴 탭(visible=false) → 옮기지 않음.
 *   칸 이름·순서·'전체조회'(기본 체크) 를 PB 에 맞춤. 즐겨찾기 패널은 webCC 기능(PB SFG 에 없음)
 */
import { useWizardTab } from './screenHelp';
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import Toast from './Toast';
import { useAbort, apiFetchRaw } from './fetchUtils';
import ClearableInput, { INPUT_STYLE as inputStyle } from './ClearableInput';
import { FoldedRail, TopFoldToggle } from './PanelFold';

const MENU_ID = 'm_goods_add_fct_cret';
const API = '/api/goods-add-fct';

/* ── 상단(제목·조회조건)·좌측 상품 목록 접힘 상태 — 1024×768 POS 에서 매번 다시 접지 않도록 브라우저에 기억 ── */
const PANEL_KEY = 'ccsfg_set_panels';
const loadPanels = () => {
  try { return JSON.parse(localStorage.getItem(PANEL_KEY)) || {}; } catch { return {}; }
};

/* 한 줄로 유지할 헤더 항목 — 한글은 글자마다 줄을 끊을 수 있어 좁은 화면에서 "사/용/만" 처럼 세로로 쪼개진다 */
const NOWRAP = { whiteSpace: 'nowrap', flexShrink: 0 };

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

/* ── 값에 따라 자동으로 정해지는 숨은 플래그 (PB dw_1_1·dw_1_bookmark ue_autodata 이식) ──
   · 추가금액 ≠ 0      → gds_uc_reapl_yn 'Y'. 포스는 이 값이 'Y'일 때만 추가금을 받는다.
                         화면에 없는 컬럼이라 사용자가 직접 켤 방법이 없다.
   · 자동주문수량 ≠ 0  → gds_bs_sub_yn 'Y'
   PB 기준이 "<> 0" 이라 음수(할인 옵션)도 'Y'. */
const isNonZero = (v) => (Number(v) || 0) !== 0;
const autoFlags = (key, value) => {
  if (key === 'gds_uc') return { gds_uc_reapl_yn: isNonZero(value) ? 'Y' : 'N' };
  if (key === 'gds_bs_sub_qty') return { gds_bs_sub_yn: isNonZero(value) ? 'Y' : 'N' };
  return {};
};
const grayStyle = () => ({ color: '#999' });

/* ── 좌측 상품 목록 컬럼 ── */
const GOODS_LEFT_COLS = [
  { key: 'gd_id',   label: 'ID',   width: 70, align: 'center' },
  { key: 'gd_nm',   label: '상품명', width: 150 },
  { key: 'gd_uc',   label: '단가',  width: 70, type: 'num', noSum: true },
];

/* ── 세트 마스터 컬럼 (dw_1 = d_goods_spl_mst_rtv) — PB 보이는 칸·이름·순서 그대로 (2026-11-12) ── */
const SPL_MASTER_COLS = [
  { key: 'gd_id',     label: 'ID',    width: 80, align: 'center' },
  { key: 'gd_nm',     label: '상품 명칭',  width: 200 },
  { key: 'gd_spl_st', label: '구분',   width: 80, align: 'center', format: (v) => v === 'S' ? '세트상품' : v === 'C' ? '코스상품' : v },
];

/* ── 세트 구성 상세 컬럼 (dw_1_1 = d_goods_special_cret) — PB 보이는 칸·이름·순서 그대로 (2026-11-12)
   PB 에서 숨긴 칸: gds_bs_sub_yn(자동 주문 수량 ≠ 0 이면 'Y', autoFlags) · gds_kd_qty(수량, 기본 1) — 값은 그대로 저장 ── */
const SPL_DETAIL_COLS = [
  { key: 'gds_id',       label: 'ID',          width: 80, align: 'center' },
  { key: 'gds_nm',       label: '명칭',        width: 150, editable: true },
  { key: 'gdsmr_id',     label: '세트 분류',    width: 120, type: 'select', editable: true },
  { key: 'live_yn',      label: '사용',         width: 50, align: 'center', type: 'checkbox' },
  { key: 'sort_no',      label: '순서',         width: 50, type: 'num', align: 'center', noSum: true, editable: true,
    headerTitle: '숫자가 작을수록 위로 옵니다.\n같은 세트 분류 안에서만 적용됩니다.\n행을 끌어 옮기거나 숫자를 직접 입력할 수 있습니다.' },
  { key: 'gds_prt_nm',   label: '상품 출력명(주방)', width: 130, editable: true },
  { key: 'gds_bs_yn',    label: '메인 수량',     width: 64, align: 'center', type: 'checkbox' },
  { key: 'gds_bs_sub_qty', label: '자동 주문 수량', width: 90, type: 'num', editable: true, noSum: true },
  { key: 'gds_uc',       label: '추가 금액',     width: 80, type: 'num', editable: true, noSum: true },
  { key: 'cret_usrid',   label: '등록ID',       width: 70, align: 'center', cellStyle: grayStyle },
  { key: 'cret_dt',      label: '등록일',       width: 130, align: 'center', format: dtFmt, cellStyle: grayStyle },
  { key: 'mod_usrid',    label: '수정ID',       width: 70, align: 'center', cellStyle: grayStyle },
  { key: 'mod_dt',       label: '수정일',       width: 130, align: 'center', format: dtFmt, cellStyle: grayStyle },
];

/* ── 즐겨찾기 컬럼 (dw_1_bookmark = d_goods_special_bookmark_cret) ── */
const BOOKMARK_COLS = [
  { key: 'gds_id',       label: 'ID',          width: 70, align: 'center' },
  { key: 'gds_nm',       label: '구성 상품명',   width: 140, editable: true },
  { key: 'gdsmr_id',     label: '세트 분류',    width: 110, type: 'select', editable: true },
  { key: 'gds_prt_nm',   label: '출력명',       width: 100, editable: true },
  { key: 'gds_bs_yn',    label: '기본',         width: 45, align: 'center', type: 'checkbox' },
  { key: 'gds_bs_sub_qty', label: '대체',       width: 55, type: 'num', editable: true, noSum: true },
  { key: 'gds_uc',       label: '단가',         width: 70, type: 'num', editable: true, noSum: true },
  { key: 'gds_kd_qty',   label: '수량',         width: 45, type: 'num', editable: true, noSum: true },
  { key: 'sort_no',      label: '순서',         width: 45, type: 'num', editable: true, noSum: true },
];

/* ── 특상 소분류 컬럼 (dw_1_2 = d_goods_special_minor_cret, rb_2 모드) ── */
const SPL_MINOR_COLS = [
  { key: 'gdsmr_id', label: 'ID',      width: 80, align: 'center', editable: true },
  { key: 'gdsmr_nm', label: '세트 분류명', width: 180, editable: true },
  { key: 'gdsmr_prt_cp', label: '인쇄 자릿수', width: 80, type: 'num', editable: true, noSum: true,
    headerTitle: '영수증/주방 인쇄 시 분류명 자릿수' },
  { key: 'live_yn',  label: '사용',     width: 50, align: 'center', type: 'checkbox' },
  { key: 'sort_no',  label: '순서',     width: 60, type: 'num', editable: true, noSum: true },
  { key: 'gdsmr_odr_chk_yn', label: '제한수량 검증', width: 90, align: 'center', type: 'checkbox',
    headerTitle: '체크 시 아래 제한수량을 초과하는 주문을 차단합니다.' },
  { key: 'gdsmr_odr_cnt', label: '제한수량(0=무제한)', width: 130, type: 'num', editable: true, noSum: true,
    headerTitle: '제한 수량 1인 경우 상품 선택 기능' },
  { key: 'gdsmr_one_odr_chk_yn', label: '상품별수량 1개만', width: 110, align: 'center', type: 'checkbox',
    headerTitle: '키오스크, 태블릿 전용 옵션\n분류에 속한 상품은 1개 수량만 가능\n제한수량이 1인 경우 사용 금지' },
  { key: 'if_id', label: '테블릿연동 메인분류', width: 120, align: 'center', type: 'checkbox',
    checkedValue: 'M', uncheckedValue: 'S',
    headerTitle: '태블릿·QR 연동 전용 옵션\n체크 시 해당 분류는 필수 선택 그룹으로 동작합니다.\n분류에 상품이 1개인 경우 화면에 노출되지 않으며,\n세트상품은 1개의 필수선택 분류만 가질 수 있습니다.' },
  { key: 'cret_usrid', label: '등록ID', width: 70, align: 'center' },
  { key: 'cret_dt',    label: '등록일', width: 130, align: 'center', format: dtFmt },
  { key: 'mod_usrid',  label: '수정ID', width: 70, align: 'center' },
  { key: 'mod_dt',     label: '수정일', width: 130, align: 'center', format: dtFmt },
];

/* ── 구성 순서 도움말 팝오버 ──
   세트 구성의 노출 순서가 "세트 분류 순 → 구성 순서"라는 점을 모르는 매장이 많아
   구성 헤더에 상시 노출되는 도움말 버튼을 둔다.
   부모(세트 구성 패널)가 overflow:hidden 이라 팝오버는 body 포털 + position:fixed 로 띄운다. */
const SortHelpPopover = ({ anchorRef, onClose }) => {
  const W = 430;
  const r = anchorRef.current?.getBoundingClientRect();
  const left = r
    ? Math.min(Math.max(8, r.right - W), window.innerWidth - W - 8)
    : 8;
  const top = r ? r.bottom + 6 : 60;
  const H = { fontWeight: 700, color: '#111827', margin: '10px 0 4px' };
  const UL = { margin: 0, paddingLeft: 17 };
  return createPortal(
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 9998 }} />
      <div style={{
        position: 'fixed', top, left, width: W, zIndex: 9999,
        background: '#fff', border: '1px solid #d1d5db', borderRadius: 8,
        boxShadow: '0 8px 24px rgba(0,0,0,0.18)', padding: '12px 14px',
        fontSize: 12, color: '#374151', lineHeight: 1.7, textAlign: 'left',
      }}>
        <div style={{ fontWeight: 700, fontSize: 13, color: '#111827', marginBottom: 6 }}>
          구성 순서 · 삭제 도움말
        </div>
        <div style={{ ...H, marginTop: 0 }}>손님 화면에 보이는 순서</div>
        <ul style={UL}>
          <li>포스·태블릿에는 <b>① 세트 분류 순서 → ② 구성 순서</b>로 나옵니다.</li>
          <li>세트 분류끼리의 순서는 위쪽 <b>분류등록</b>에서 정합니다. 이 화면에서는 바꿀 수 없습니다.</li>
          <li>구성 순서는 <b>같은 세트 분류 안에서만</b> 적용됩니다. 그래서 다른 분류 사이로는 끌어 옮길 수 없습니다.</li>
        </ul>
        <div style={H}>순서 바꾸는 방법 (두 가지)</div>
        <ul style={UL}>
          <li>행을 <b>위아래로 끌어서</b> 옮깁니다.</li>
          <li><b>순서</b> 칸을 눌러 숫자를 <b>직접 입력</b>합니다. 숫자가 작을수록 위로 옵니다.</li>
          <li>어느 쪽이든 바꾼 뒤 <b>저장</b>해야 매장에 내려갑니다.</li>
        </ul>
        <div style={H}>삭제할 때 주의</div>
        <ul style={UL}>
          <li>아직 저장하지 않은 구성은 바로 지워집니다.</li>
          <li>이미 저장한 구성은 지워도 <b style={{ color: '#c2410c' }}>매장 포스에는 반영되지 않습니다</b>.
            매장에서도 빼려면 삭제 대신 <b>사용</b> 체크를 해제하고 저장하세요.</li>
        </ul>
      </div>
    </>,
    document.body
  );
};

const GoodsAddFctCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);

  /* ── 공통 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null, type: 'confirm' });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  // 드래그·드롭 흐름 알림은 비차단식 토스트 (버튼 닫기 없이 자동 소멸)
  const [toast, setToast] = useState(null);
  const showToast = (msg, type = 'info') => setToast({ msg, type });

  // 드롭 후 해당 그리드 맨 아래(신규 행)로 스크롤 → 방금 추가한 행이 보이도록
  const masterGridRef = useRef(null);
  const detailGridRef = useRef(null);
  const pendingMasterScrollRef = useRef(false);
  const pendingDetailScrollRef = useRef(false);
  const scrollGridToBottom = (containerRef) => {
    const scroll = containerRef.current?.querySelector('.data-grid-scroll');
    if (scroll) requestAnimationFrame(() => { scroll.scrollTop = scroll.scrollHeight; });
  };

  /* ── 상단(제목·조회조건) / 좌측 상품 목록 접기 ── */
  const [topOpen, setTopOpen] = useState(() => loadPanels().top !== false);
  const [goodsOpen, setGoodsOpen] = useState(() => loadPanels().goods !== false);
  useEffect(() => {
    try {
      localStorage.setItem(PANEL_KEY, JSON.stringify({ top: topOpen, goods: goodsOpen }));
    } catch { /* 저장 불가 환경은 무시 */ }
  }, [topOpen, goodsOpen]);

  // 좌측 패널 리사이즈
  const [goodsWidth, setGoodsWidth] = useState(280);
  const resizingRef = useRef(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(280);

  const onResizeStart = useCallback((e) => {
    e.preventDefault();
    resizingRef.current = true;
    startXRef.current = e.clientX;
    startWidthRef.current = goodsWidth;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev) => {
      if (!resizingRef.current) return;
      const diff = ev.clientX - startXRef.current;
      const next = Math.min(600, Math.max(180, startWidthRef.current + diff));
      setGoodsWidth(next);
    };
    const onUp = () => {
      resizingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, [goodsWidth]);

  // 우측 상하 패널 리사이즈
  const [masterPct, setMasterPct] = useState(35);
  const vResizingRef = useRef(false);
  const startYRef = useRef(0);
  const startPctRef = useRef(35);
  const rightPanelRef = useRef(null);

  const onVResizeStart = useCallback((e) => {
    e.preventDefault();
    vResizingRef.current = true;
    startYRef.current = e.clientY;
    startPctRef.current = masterPct;
    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev) => {
      if (!vResizingRef.current || !rightPanelRef.current) return;
      const totalH = rightPanelRef.current.offsetHeight;
      if (!totalH) return;
      const diffPx = ev.clientY - startYRef.current;
      const diffPct = (diffPx / totalH) * 100;
      const next = Math.min(80, Math.max(15, startPctRef.current + diffPct));
      setMasterPct(next);
    };
    const onUp = () => {
      vResizingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, [masterPct]);

  const [mode, setMode] = useState('set'); // 'set'=rb_1(세트상품), 'etc'=rb_2(기타)
  useWizardTab('m_15', setMode);   // [2026-12-03] 도움말 '세트·예약·선물세트' → 상품등록·분류등록
  const [showAll, setShowAll] = useState(true);   // PB cbx_live '전체조회'(기본 체크) — 체크 풀면 사용 중인 줄만
  const [selectedMinorIdx, setSelectedMinorIdx] = useState(-1);
  const uidRef = useRef(0);

  /* ── 좌측 상품 ── */
  const [goodsAll, setGoodsAll] = useState([]);
  const [gdSearch, setGdSearch] = useState('');
  const [masterSearch, setMasterSearch] = useState('');
  const [selectedGoods, setSelectedGoods] = useState(null);

  /* ── 좌측 분류 필터 (대/중/소 캐스케이딩) ── */
  const [gdhList, setGdhList]   = useState([]);
  const [gdmjList, setGdmjList] = useState([]);
  const [gdmrList, setGdmrList] = useState([]);
  const [selGdh, setSelGdh]     = useState('');
  const [selGdmj, setSelGdmj]   = useState('');
  const [selGdmr, setSelGdmr]   = useState('');
  const gdhCtrlRef  = useRef(null);
  const gdmjCtrlRef = useRef(null);
  const gdmrCtrlRef = useRef(null);
  useEffect(() => () => {
    gdhCtrlRef.current?.abort(); gdmjCtrlRef.current?.abort(); gdmrCtrlRef.current?.abort();
  }, []);

  const loadGdh = useCallback(async (h_id, s_id, shop_id) => {
    if (!s_id) { setGdhList([]); return; }
    gdhCtrlRef.current?.abort();
    const ctrl = new AbortController();
    gdhCtrlRef.current = ctrl;
    try {
      const data = await apiFetchRaw('/api/goods-cret/gdh',
        { h_id, s_id, shop_id: shop_id || 'ALL' }, { signal: ctrl.signal });
      setGdhList(data || []);
    } catch (e) { if (e.name !== 'AbortError') setGdhList([]); }
  }, []);

  const loadGdmj = useCallback(async (gdh_id) => {
    if (!filters.s_id) { setGdmjList([]); return; }
    gdmjCtrlRef.current?.abort();
    const ctrl = new AbortController();
    gdmjCtrlRef.current = ctrl;
    try {
      const data = await apiFetchRaw('/api/goods-cret/gdmj', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', gdh_id: gdh_id || '',
      }, { signal: ctrl.signal });
      setGdmjList(data || []);
    } catch (e) { if (e.name !== 'AbortError') setGdmjList([]); }
  }, [filters.h_id, filters.s_id, filters.shop_id]);

  const loadGdmr = useCallback(async (gdmj_id) => {
    if (!filters.s_id) { setGdmrList([]); return; }
    gdmrCtrlRef.current?.abort();
    const ctrl = new AbortController();
    gdmrCtrlRef.current = ctrl;
    try {
      const data = await apiFetchRaw('/api/goods-cret/gdmr', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', gdmj_id: gdmj_id || '',
      }, { signal: ctrl.signal });
      setGdmrList(data || []);
    } catch (e) { if (e.name !== 'AbortError') setGdmrList([]); }
  }, [filters.h_id, filters.s_id, filters.shop_id]);

  const onGdhChange = useCallback((val) => {
    setSelGdh(val); setSelGdmj(''); setSelGdmr(''); setGdmrList([]);
    loadGdmj(val);
  }, [loadGdmj]);

  const onGdmjChange = useCallback((val) => {
    setSelGdmj(val); setSelGdmr('');
    loadGdmr(val);
  }, [loadGdmr]);

  /* ── 세트 마스터 + 상세 ── */
  const [splMaster, setSplMaster] = useState([]);
  const [splDetail, setSplDetail] = useState([]);
  const [splMinorList, setSplMinorList] = useState([]); // 세트분류 드롭다운
  const [selectedSplMaster, setSelectedSplMaster] = useState(null);
  // 행 선택은 배열 인덱스가 아니라 _uid 로 추적 — 순서 편집/정렬로 인덱스가 밀리면 엉뚱한 행이 지워진다
  const [selectedDetailUid, setSelectedDetailUid] = useState(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const helpBtnRef = useRef(null);

  /* ── 즐겨찾기 ── */
  const [showBookmark, setShowBookmark] = useState(false);
  const [bookmarkNo, setBookmarkNo] = useState(1); // 1~10
  const [bookmarkData, setBookmarkData] = useState([]);
  const [bookmarkTitles, setBookmarkTitles] = useState([]); // [{gdsb_no, title, cnt}]
  const [bookmarkTitle, setBookmarkTitle] = useState(''); // 현재 선택된 번호의 제목

  /* ── 특상 소분류 (rb_2) ── */
  const [splMinorCret, setSplMinorCret] = useState([]);

  useEffect(() => { return () => { searchCtrlRef.current?.abort(); }; }, []);

  /* ── 상단 필터 변경 시 자동 재조회 ── */
  const prevFiltersRef = useRef(filters);
  useEffect(() => {
    const prev = prevFiltersRef.current;
    prevFiltersRef.current = filters;
    if (prev.s_id === filters.s_id && prev.shop_id === filters.shop_id) return;
    if (!filters.s_id) return;
    if (!searched && prev.s_id === filters.s_id) return;
    doSearch();
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 모드(탭) 변경 시 자동 조회 ── */
  const prevModeRef = useRef(mode);
  useEffect(() => {
    if (prevModeRef.current === mode) return;
    prevModeRef.current = mode;
    if (!filters.s_id) return;
    doSearch();
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 좌측 상품 필터 ── */
  const filteredGoods = useMemo(() => {
    if (!goodsAll.length) return [];
    const kw = gdSearch.toLowerCase();
    return goodsAll.filter(r => {
      if (kw && !r.gd_nm?.toLowerCase().includes(kw) && !r.gd_id?.toLowerCase().includes(kw)
          && !r.gd_barcode?.toLowerCase().includes(kw)) return false;
      // 분류 캐스케이딩 필터: 하위 선택값 우선 (소분류 > 중분류 > 대분류)
      if (selGdmr && r.gdmr_id !== selGdmr) return false;
      if (!selGdmr && selGdmj && r.gdmj_id !== selGdmj) return false;
      if (!selGdmr && !selGdmj && selGdh && r.gdh_id !== selGdh) return false;
      return true;
    });
  }, [goodsAll, gdSearch, selGdh, selGdmj, selGdmr]);

  const filteredMaster = useMemo(() => {
    if (!masterSearch) return splMaster;
    const kw = masterSearch.toLowerCase();
    return splMaster.filter(r =>
      r.gd_nm?.toLowerCase().includes(kw) || r.gd_id?.toLowerCase().includes(kw)
    );
  }, [splMaster, masterSearch]);

  /* ── 선택된 마스터 인덱스 (DataGrid 행 하이라이트 동기화) ── */
  const selectedMasterIdx = useMemo(() => {
    if (!selectedSplMaster) return null;
    const idx = filteredMaster.findIndex(r => r.gd_id === selectedSplMaster.gd_id);
    return idx >= 0 ? idx : null;
  }, [selectedSplMaster, filteredMaster]);

  /* ── 세트분류 options → 컬럼에 주입 ── */
  const splDetailCols = useMemo(() => {
    const opts = splMinorList.map(m => ({ value: m.gdsmr_id, label: m.gdsmr_nm || m.gdsmr_id }));
    return SPL_DETAIL_COLS.map(c => c.key === 'gdsmr_id' ? { ...c, options: opts } : c);
  }, [splMinorList]);

  const bookmarkCols = useMemo(() => {
    const opts = splMinorList.map(m => ({ value: m.gdsmr_id, label: m.gdsmr_nm || m.gdsmr_id }));
    return BOOKMARK_COLS.map(c => c.key === 'gdsmr_id' ? { ...c, options: opts } : c);
  }, [splMinorList]);

  /* ── 세트 분류 표시 순서 (splMinorList 는 sort_no, 분류명 순으로 내려온다) ── */
  const splMinorOrder = useMemo(() => {
    const m = new Map();
    splMinorList.forEach((x, i) => m.set(x.gdsmr_id, i));
    return m;
  }, [splMinorList]);

  /* ── 선택된 마스터 기준 상세 필터 + 표시 정렬 ──
     정렬 기준은 백엔드 ORDER BY(gsm.sort_no, gs.sort_no, gs.gds_nm)와 동일하게 맞춘다.
     순서를 직접 입력하거나 끌어 옮겼을 때 저장 전에도 실제 순서를 그대로 보여주기 위함.
     분류가 아직 없는 행(새로 끌어다 놓은 행)은 맨 아래에 둔다. */
  const filteredSplDetail = useMemo(() => {
    if (!selectedSplMaster) return [];
    const grp = (r) => (splMinorOrder.has(r.gdsmr_id) ? splMinorOrder.get(r.gdsmr_id) : 9999);
    return splDetail
      .filter(r => r.gd_id === selectedSplMaster.gd_id)
      .sort((a, b) => (
        grp(a) - grp(b)
        || (Number(a.sort_no) || 0) - (Number(b.sort_no) || 0)
        || String(a.gds_nm || '').localeCompare(String(b.gds_nm || ''))
      ));
  }, [splDetail, selectedSplMaster, splMinorOrder]);

  /* 선택 행 인덱스 (하이라이트 동기화) — 정렬이 바뀌어도 같은 행을 따라간다 */
  const selectedDetailIdx = useMemo(() => {
    if (selectedDetailUid === null) return null;
    const idx = filteredSplDetail.findIndex(r => r._uid === selectedDetailUid);
    return idx >= 0 ? idx : null;
  }, [selectedDetailUid, filteredSplDetail]);

  /* ── 드롭으로 마스터/상세에 행 추가 시 해당 그리드 맨 아래로 스크롤 ── */
  useEffect(() => {
    if (!pendingMasterScrollRef.current) return;
    pendingMasterScrollRef.current = false;
    scrollGridToBottom(masterGridRef);
  }, [splMaster.length]);
  useEffect(() => {
    if (!pendingDetailScrollRef.current) return;
    pendingDetailScrollRef.current = false;
    scrollGridToBottom(detailGridRef);
  }, [filteredSplDetail.length]);

  /* ═══════════════════════════════════════════ */
  /* 조회                                        */
  /* ═══════════════════════════════════════════ */
  const doSearch = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }

    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };
    const p = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id };
    const liveYn = showAll ? 'N' : 'Y';   // 서버 SQL: 'Y' = 사용 중만 (PB 는 반대 값이지만 결과 같음)

    setLoading(true);
    try {
      if (mode === 'set') {
        const [goods, master, detail, minorList, bmTitles] = await Promise.all([
          apiFetchRaw(`${API}/goods-all`, p, opts),
          apiFetchRaw(`${API}/spl/master`, p, opts),
          apiFetchRaw(`${API}/spl/detail`, { ...p, live_yn: liveYn }, opts),
          apiFetchRaw(`${API}/spl/minor-list`, p, opts),
          apiFetchRaw(`${API}/spl/bookmark/titles`, p, opts),
        ]);
        const masterRows = (master || []).map(r => ({ ...r, _uid: ++uidRef.current }));
        setGoodsAll((goods || []).map(r => ({ ...r, _uid: ++uidRef.current })));
        // 분류 캐스케이딩 옵션 초기 로드 (중/소분류도 전체 로드 → 대분류 선택 없이도 소분류 선택 가능)
        setSelGdh(''); setSelGdmj(''); setSelGdmr('');
        loadGdh(filters.h_id, filters.s_id, filters.shop_id);
        loadGdmj('');
        loadGdmr('');
        setSplMaster(masterRows);
        setSplDetail((detail || []).map(r => ({ ...r, _uid: ++uidRef.current })));
        setSplMinorList(minorList || []);
        setBookmarkTitles(bmTitles || []);
        // 이전 선택 마스터 복원
        const prevId = selectedSplMaster?.gd_id;
        const restored = prevId ? masterRows.find(r => r.gd_id === prevId) : null;
        setSelectedSplMaster(restored || null);
        // 즐겨찾기 새로고침
        if (showBookmark) {
          const bm = await apiFetchRaw(`${API}/spl/bookmark`, { ...p, gdsb_no: bookmarkNo }, opts);
          setBookmarkData((bm || []).map(r => ({ ...r, _uid: ++uidRef.current })));
          const cur = (bmTitles || []).find(t => t.gdsb_no === bookmarkNo);
          setBookmarkTitle(cur?.title || '');
        }
      } else {
        const [minorCret, minorList] = await Promise.all([
          apiFetchRaw(`${API}/spl/minor-cret`, { ...p, live_yn: liveYn }, opts),
          apiFetchRaw(`${API}/spl/minor-list`, p, opts),
        ]);
        setSplMinorCret((minorCret || []).map(r => ({ ...r, _uid: ++uidRef.current })));
        setSplMinorList(minorList || []);
      }
      setSearched(true);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 즐겨찾기 번호 변경 시 재조회 ── */
  const loadBookmark = async (no) => {
    setBookmarkNo(no);
    const cur = bookmarkTitles.find(t => t.gdsb_no === no);
    setBookmarkTitle(cur?.title || '');
    if (!filters.s_id) return;
    const p = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, gdsb_no: no };
    try {
      const bm = await apiFetchRaw(`${API}/spl/bookmark`, p);
      setBookmarkData((bm || []).map(r => ({ ...r, _uid: ++uidRef.current })));
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('즐겨찾기 조회 오류: ' + e.message, 'error');
    }
  };

  /* ── 즐겨찾기 토글 ── */
  const toggleBookmark = () => {
    const next = !showBookmark;
    setShowBookmark(next);
    if (next && searched) loadBookmark(bookmarkNo);
  };

  /* ═══════════════════════════════════════════ */
  /* 상품 추가 (세트 구성 / 즐겨찾기)              */
  /* ═══════════════════════════════════════════ */
  const addToDetail = (gd) => {
    if (!selectedSplMaster) { showToast('세트상품을 먼저 선택하세요.', 'warning'); return; }
    if (splDetail.some(r => r.gd_id === selectedSplMaster.gd_id && r.gds_id === gd.gd_id)) {
      showToast('이미 추가된 상품입니다.', 'warning'); return;
    }
    pendingDetailScrollRef.current = true;
    setSplDetail(prev => {
      const groupRows = prev.filter(r => r.gd_id === selectedSplMaster.gd_id);
      const maxSort = groupRows.reduce((m, r) => Math.max(m, Number(r.sort_no) || 0), 0);
      return [...prev, {
        _uid: ++uidRef.current, _dirty: true, _isNew: true,
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        gd_id: selectedSplMaster.gd_id, gds_id: gd.gd_id, gds_nm: gd.gd_nm,
        gdsmr_id: '', gds_st: selectedSplMaster.gd_spl_st || 'S',
        gds_prt_nm: '', gds_bs_yn: 'N',
        gds_uc_reapl_yn: 'N', gds_kd_qty: 1, gds_uc: 0,
        gds_ovp_yn: 'Y', gds_bs_sub_yn: 'N', gds_bs_sub_qty: 0,
        live_yn: 'Y', sort_no: maxSort + 10,
      }];
    });
  };

  const addToBookmark = (gd) => {
    if (bookmarkData.some(r => r.gds_id === gd.gd_id)) {
      showToast('이미 즐겨찾기에 있는 상품입니다.', 'warning'); return;
    }
    setBookmarkData(prev => [...prev, {
      _uid: ++uidRef.current, _dirty: true,
      h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
      gdsb_no: bookmarkNo, gds_id: gd.gd_id, gds_nm: gd.gd_nm,
      gdsmr_id: '', gds_st: 'S', gds_prt_nm: '',
      gds_bs_yn: 'N', gds_uc_reapl_yn: 'N', gds_kd_qty: 1, gds_uc: 0,
      gds_ovp_yn: 'Y', gds_bs_sub_yn: 'N', gds_bs_sub_qty: 0,
      live_yn: 'Y', sort_no: prev.length + 1,
    }]);
  };

  /* 더블클릭: 즐겨찾기 열림→즐겨찾기, 닫힘→세트 구성 */
  const handleGoodsLeftDblClick = (row) => {
    if (!row || mode !== 'set') return;
    showBookmark ? addToBookmark(row) : addToDetail(row);
  };

  /* 드래그 시작: 상품 데이터를 전달 + 커스텀 드래그 이미지 */
  const dragRowRef = useRef(null);
  const dragGhostRef = useRef(null);
  const handleDragStart = (e, row) => {
    dragRowRef.current = row;
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData('text/plain', row.gd_id);
    // 커스텀 드래그 이미지 생성
    let ghost = dragGhostRef.current;
    if (!ghost) {
      ghost = document.createElement('div');
      ghost.style.cssText = 'position:fixed;top:-999px;left:-999px;padding:4px 10px;border-radius:4px;font-size:12px;font-weight:600;color:#fff;background:#1976d2;box-shadow:0 2px 8px rgba(0,0,0,.3);white-space:nowrap;z-index:99999;pointer-events:none;';
      document.body.appendChild(ghost);
      dragGhostRef.current = ghost;
    }
    ghost.textContent = `${row.gd_nm}`;
    e.dataTransfer.setDragImage(ghost, 0, 16);
  };

  /* 좌측 상품 행 개별 draggable — 가상 스크롤에서도 드래그한 "그 행"을 정확히 잡음.
     (기존: 래퍼 통째 draggable + tbody DOM 인덱스 계산 → 스크롤 내리면 다른 행이 잡히는 버그) */
  const handleGoodsRowMouseDown = useCallback((row) => setSelectedGoods(row), []);
  const goodsRowProps = useCallback((row) => ({
    draggable: true,
    onMouseDown: () => handleGoodsRowMouseDown(row),
    onDragStart: (e) => { setSelectedGoods(row); handleDragStart(e, row); },
    style: { cursor: 'grab' },
  }), [handleGoodsRowMouseDown]); // eslint-disable-line react-hooks/exhaustive-deps

  /* 드롭 핸들러 */
  const handleMasterDrop = (e) => {
    e.preventDefault();
    e.currentTarget.style.outline = '';
    if (!dragRowRef.current) return;
    const gd = dragRowRef.current;
    dragRowRef.current = null;
    // 이미 마스터에 있으면 무시
    if (splMaster.some(r => r.gd_id === gd.gd_id)) {
      showToast('이미 세트상품 목록에 있는 상품입니다.', 'warning'); return;
    }
    // 마스터에 임시 추가 + 선택 + 빈 세트 구성 상태로 전환
    const newMaster = {
      _uid: ++uidRef.current,
      gd_id: gd.gd_id, gd_nm: gd.gd_nm, gd_spl_st: 'S',
      gd_prt_nm: gd.gd_prt_nm || '', gdmr_id: gd.gdmr_id || '', gdmr_nm: '',
      gd_uc: gd.gd_uc || 0, live_yn: 'Y',
      h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
    };
    pendingMasterScrollRef.current = true;  // 추가 후 맨 아래(신규 행)로 스크롤
    setSplMaster(prev => [...prev, newMaster]);
    setSelectedSplMaster(newMaster);        // 신규 행 포커스(하이라이트)
    showToast(`[${gd.gd_nm}] 세트상품 추가 — 구성 등록 후 저장하세요.`, 'success');
  };
  const handleDetailDrop = (e) => {
    e.preventDefault();
    e.currentTarget.style.outline = '';
    if (dragRowRef.current) { addToDetail(dragRowRef.current); dragRowRef.current = null; }
  };
  const handleBookmarkDrop = (e) => {
    e.preventDefault();
    e.currentTarget.style.outline = '';
    if (dragRowRef.current) { addToBookmark(dragRowRef.current); dragRowRef.current = null; }
  };
  const handleDragOver = (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; e.currentTarget.style.outline = '2px dashed #1976d2'; };
  const handleDragLeave = (e) => { e.currentTarget.style.outline = ''; };

  /* ═══════════════════════════════════════════ */
  /* 세트 구성 상세 — 행 드래그로 순서 변경 (10 단위로 재부여) */
  /* ═══════════════════════════════════════════ */
  const detailDragUidRef = useRef(null);
  const [dragOverDetailUid, setDragOverDetailUid] = useState(null);
  const filteredSplDetailRef = useRef(filteredSplDetail);
  filteredSplDetailRef.current = filteredSplDetail;

  /* 표시 순서는 "세트 분류 순 → 구성 순서"라서 구성 순서는 같은 분류 안에서만 의미가 있다.
     다른 분류로 끌어 옮기면 저장 후 제자리로 돌아가므로 아예 막고 이유를 알려준다. */
  const handleDetailReorder = useCallback((targetRow) => {
    const dragUid = detailDragUidRef.current;
    detailDragUidRef.current = null;
    if (!dragUid || dragUid === targetRow._uid) return;

    const dragRow = filteredSplDetailRef.current?.find(r => r._uid === dragUid);
    if (!dragRow) return;
    if ((dragRow.gdsmr_id || '') !== (targetRow.gdsmr_id || '')) {
      showToast('순서는 같은 세트 분류 안에서만 바꿀 수 있습니다. 분류끼리의 순서는 [분류등록]에서 정합니다.', 'warning');
      return;
    }

    setSplDetail(prev => {
      const sameGroup = (r) => r.gd_id === targetRow.gd_id && (r.gdsmr_id || '') === (targetRow.gdsmr_id || '');
      const others = prev.filter(r => !sameGroup(r));
      // 화면에 보이는 순서대로 재배치해야 하므로 표시 정렬 기준을 그대로 적용한 뒤 옮긴다
      const groupRows = prev.filter(sameGroup).sort((a, b) => (
        (Number(a.sort_no) || 0) - (Number(b.sort_no) || 0)
        || String(a.gds_nm || '').localeCompare(String(b.gds_nm || ''))
      ));
      const f = groupRows.findIndex(r => r._uid === dragUid);
      const t = groupRows.findIndex(r => r._uid === targetRow._uid);
      if (f < 0 || t < 0) return prev;
      const [moved] = groupRows.splice(f, 1);
      groupRows.splice(t, 0, moved);
      const renumbered = groupRows.map((r, i) => ({ ...r, sort_no: (i + 1) * 10, _dirty: true }));
      return [...others, ...renumbered];
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const detailRowProps = useCallback((row) => ({
    draggable: true,
    onDragStart: (e) => {
      detailDragUidRef.current = row._uid;
      e.stopPropagation();
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(row._uid));
    },
    onDragOver: (e) => { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move'; setDragOverDetailUid(row._uid); },
    onDragLeave: (e) => { e.stopPropagation(); setDragOverDetailUid(prev => (prev === row._uid ? null : prev)); },
    onDrop: (e) => { e.preventDefault(); e.stopPropagation(); setDragOverDetailUid(null); handleDetailReorder(row); },
    onDragEnd: () => { detailDragUidRef.current = null; setDragOverDetailUid(null); },
    style: { cursor: 'grab' },
  }), [handleDetailReorder]);

  const detailRowClassName = useCallback((row) => (
    dragOverDetailUid === row._uid ? 'drag-over-row' : ''
  ), [dragOverDetailUid]);

  /* ═══════════════════════════════════════════ */
  /* 셀 변경 핸들러 (filteredRef 패턴)            */
  /* ═══════════════════════════════════════════ */
  const handleSplDetailChange = useCallback((rowIdx, key, rawValue) => {
    const target = filteredSplDetailRef.current?.[rowIdx];
    if (!target) return;
    setSelectedDetailUid(target._uid);
    // 순서를 직접 입력하는 칸 — 빈 값·문자는 0으로 맞춰야 정렬이 흔들리지 않는다
    const value = (key === 'sort_no') ? (Number(rawValue) || 0) : rawValue;
    if (target[key] === value) return;
    const extra = autoFlags(key, value);
    // 자동주문 체크 시 자동주문수량 1 설정, 해제 시 0
    if (key === 'gds_bs_sub_yn') {
      extra.gds_bs_sub_qty = (value === 'Y') ? 1 : 0;
    }
    setSplDetail(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, ...extra, _dirty: true } : r
    ));
  }, []);

  const splMinorCretRef = useRef(splMinorCret);
  splMinorCretRef.current = splMinorCret;
  const handleSplMinorChange = useCallback((rowIdx, key, value) => {
    const target = splMinorCretRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setSplMinorCret(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, []);

  const bookmarkRef = useRef(bookmarkData);
  bookmarkRef.current = bookmarkData;
  const handleBookmarkChange = useCallback((rowIdx, key, value) => {
    const target = bookmarkRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    // 구성 그리드와 같은 규칙. 빠져 있으면 추가금액을 넣어도 적용 플래그가 'N'으로 저장되고,
    // [적용]으로 구성에 옮기면 포스에서 추가금이 안 붙는다.
    const extra = autoFlags(key, value);
    setBookmarkData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, ...extra, _dirty: true } : r
    ));
  }, []);

  /* ═══════════════════════════════════════════ */
  /* 저장                                        */
  /* ═══════════════════════════════════════════ */
  /* ── 세트하위상품명 일괄변경 ──
     구성품 표시명(gds_nm)은 등록 시점 상품명이 박히는 값이라 상품등록에서 상품명을 바꿔도
     따라오지 않는다. 태블릿·CDPos 세트 화면과 PB 세트 주문서가 이 값을 쓰므로 어긋나면
     옛 이름이 계속 노출된다 → 상품 마스터(gd_nm)로 매장 전체를 한 번에 맞춘다.
     영수증 출력명(gds_prt_nm)은 매장이 따로 지정한 값이라 보존한다. */
  const doSyncGdsNm = () => {
    if (!filters.shop_id) { showMsg('매장을 선택하세요.', 'warning'); return; }
    setConfirmDlg({
      show: true, type: 'confirm',
      message: '세트 하위 상품명을 상품등록의 상품명으로 일괄 변경합니다.\n\n'
        + '· 대상: 사용중인 세트 구성품 전체(선택 매장)\n'
        + '· 영수증 출력명은 변경하지 않습니다.\n\n계속하시겠습니까?',
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        try {
          setLoading('구성 상품명을 변경하는 중입니다...');
          const res = await apiFetch(`${API}/spl/detail/sync-gds-nm`, null, {
            method: 'POST', body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
            }),
          });
          if (res) {
            showMsg(res.updated > 0 ? `${res.updated}건 변경 완료` : '변경할 항목이 없습니다.',
              res.updated > 0 ? 'success' : 'info');
            doSearch();
          }
        } catch (e) {
          showMsg('구성 상품명 변경 오류: ' + e.message, 'error');
        } finally {
          setLoading('');
        }
      },
    });
  };

  const doSave = async () => {
    const p = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id };
    try {
      setLoading('저장 중입니다. 잠시만 기다려주세요...');
      if (mode === 'set') {
        if (!selectedSplMaster) { showMsg('세트상품을 선택하세요.', 'warning'); return; }
        const dirtyRows = filteredSplDetail.filter(r => r._dirty);
        if (!dirtyRows.length) { showMsg('변경된 데이터가 없습니다.', 'warning'); return; }
        const noClass = dirtyRows.find(r => !r.gdsmr_id);
        if (noClass) { showMsg('세트 분류가 비어있는 행이 있습니다.', 'warning'); return; }
        const res = await apiFetch(`${API}/spl/detail/save`, null, {
          method: 'POST', body: JSON.stringify({ ...p, gd_id: selectedSplMaster.gd_id, rows: dirtyRows }),
        });
        if (res) { showMsg(`${res.saved}건 저장 완료`, 'success'); doSearch(); }
      } else {
        const dirtyRows = splMinorCret.filter(r => r._dirty);
        if (!dirtyRows.length) { showMsg('변경된 데이터가 없습니다.', 'warning'); return; }
        const noNm = dirtyRows.find(r => !r.gdsmr_nm?.trim());
        if (noNm) { showMsg('분류명이 비어있는 행이 있습니다.', 'warning'); return; }
        const res = await apiFetch(`${API}/spl/minor/save`, null, {
          method: 'POST', body: JSON.stringify({ ...p, rows: dirtyRows }),
        });
        if (res) { showMsg(`${res.saved}건 저장 완료`, 'success'); doSearch(); }
      }
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('저장 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 즐겨찾기 저장: 즐겨찾기 그리드 내용을 저장 (memo에 제목 포함) ── */
  const doBookmarkSave = async () => {
    if (!bookmarkData.length) { showMsg('저장할 즐겨찾기 데이터가 없습니다.', 'warning'); return; }
    const p = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id };
    // 모든 행에 memo = 현재 제목
    const rows = bookmarkData.map(r => ({ ...r, memo: bookmarkTitle }));
    try {
      setLoading('저장 중입니다. 잠시만 기다려주세요...');
      const res = await apiFetch(`${API}/spl/bookmark/save`, null, {
        method: 'POST', body: JSON.stringify({ ...p, gdsb_no: bookmarkNo, rows }),
      });
      if (res) {
        showMsg(`즐겨찾기 ${bookmarkNo}번 저장 완료 (${res.saved}건)`, 'success');
        // 제목 목록 갱신
        setBookmarkTitles(prev => prev.map(t =>
          t.gdsb_no === bookmarkNo ? { ...t, title: bookmarkTitle, cnt: rows.length } : t
        ));
      }
    } catch (e) {
      showMsg('즐겨찾기 저장 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 즐겨찾기 적용: 즐겨찾기 항목을 세트 구성 하단에 추가 (저장은 사용자가 직접) ── */
  const doBookmarkApply = () => {
    if (!selectedSplMaster) { showMsg('세트상품을 먼저 선택하세요.', 'warning'); return; }
    if (!bookmarkData.length) { showMsg('즐겨찾기 데이터가 없습니다.', 'warning'); return; }

    // 중복 체크: 세트 구성에 이미 있는 상품ID
    const existingIds = filteredSplDetail.map(r => r.gds_id);
    const dupes = bookmarkData.filter(r => existingIds.includes(r.gds_id));
    if (dupes.length) {
      showMsg(`이미 세트 구성에 존재하는 상품이 ${dupes.length}건 있습니다.\n(${dupes.map(r => r.gds_nm || r.gds_id).join(', ')})`, 'warning');
      return;
    }

    // 기존 행 이어서 하단에 추가 (10 단위로 순번 부여)
    let maxSort = filteredSplDetail.reduce((m, r) => Math.max(m, Number(r.sort_no) || 0), 0);
    const newRows = bookmarkData.map((r) => {
      maxSort += 10;
      return {
        _uid: ++uidRef.current, _dirty: true, _isNew: true,
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        gd_id: selectedSplMaster.gd_id, gds_id: r.gds_id, gds_nm: r.gds_nm,
        gdsmr_id: r.gdsmr_id || '', gds_st: selectedSplMaster.gd_spl_st || 'S',
        gds_prt_nm: r.gds_prt_nm || '', gds_bs_yn: r.gds_bs_yn || 'N',
        // 적용 플래그는 즐겨찾기 값을 믿지 않고 금액에서 다시 정한다 (예전에 잘못 저장된 즐겨찾기 대비)
        gds_uc_reapl_yn: isNonZero(r.gds_uc) ? 'Y' : 'N', gds_kd_qty: r.gds_kd_qty || 1,
        gds_uc: r.gds_uc || 0, gds_ovp_yn: r.gds_ovp_yn || 'Y',
        gds_bs_sub_yn: isNonZero(r.gds_bs_sub_qty) ? 'Y' : 'N', gds_bs_sub_qty: r.gds_bs_sub_qty || 0,
        live_yn: 'Y', sort_no: maxSort,
      };
    });
    setSplDetail(prev => [...prev, ...newRows]);
    showMsg(`${newRows.length}건 적용 완료`, 'success');
  };

  /* ═══════════════════════════════════════════ */
  /* 삭제                                        */
  /* ═══════════════════════════════════════════ */
  /* 이미 저장된 구성은 지워도 매장 포스에 삭제가 내려가지 않는다(매장은 변경분만 받아간다).
     그래서 저장 전 행은 그냥 지우고, 저장된 행은 이 경고를 먼저 띄운다. */
  const SAVED_DELETE_WARN =
    '이미 저장되어 매장으로 내려간 구성입니다.\n\n'
    + '삭제해도 매장 포스에는 반영되지 않아 그대로 남습니다.\n'
    + '매장에서도 빼려면 삭제 대신 [사용] 체크를 해제하고 저장하세요.\n\n'
    + '그래도 삭제하시겠습니까?';

  /* ── 구성 1행 삭제 (구성 헤더의 삭제 버튼) ── */
  const doDeleteDetailRow = () => {
    const target = filteredSplDetail.find(r => r._uid === selectedDetailUid);
    if (!target) { showMsg('삭제할 행을 선택하세요.', 'warning'); return; }

    // 저장 전에 추가한 행 — 화면에서만 빼면 된다
    if (target._isNew) {
      setSplDetail(prev => prev.filter(r => r._uid !== target._uid));
      setSelectedDetailUid(null);
      showToast(`[${target.gds_nm || target.gds_id}] 삭제`, 'info');
      return;
    }

    setConfirmDlg({
      show: true, type: 'warning',
      message: `[${target.gds_nm || target.gds_id}]\n\n${SAVED_DELETE_WARN}`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        try {
          setLoading('삭제 중입니다. 잠시만 기다려주세요...');
          const res = await apiFetch(`${API}/spl/detail/delete`, null, {
            method: 'POST', body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
              gd_id: target.gd_id, gds_ids: [target.gds_id],
            }),
          });
          // 재조회하면 편집 중이던 다른 행이 날아가므로 해당 행만 화면에서 제거
          if (res) {
            setSplDetail(prev => prev.filter(r => r._uid !== target._uid));
            setSelectedDetailUid(null);
            showToast(`[${target.gds_nm || target.gds_id}] 삭제 완료`, 'success');
          }
        } catch (e) { showMsg('삭제 오류: ' + e.message, 'error'); }
        finally { setLoading(false); }
      },
    });
  };

  const doDelete = () => {
    if (mode === 'set') {
      if (!selectedSplMaster) { showMsg('세트상품을 선택하세요.', 'warning'); return; }
      const rows = filteredSplDetail;
      if (!rows.length) { showMsg('삭제할 구성이 없습니다.', 'warning'); return; }
      const savedRows = rows.filter(r => !r._isNew);

      // 저장 전 행만 있으면 경고 없이 화면에서만 제거
      if (!savedRows.length) {
        setSplDetail(prev => prev.filter(r => r.gd_id !== selectedSplMaster.gd_id));
        setSelectedDetailUid(null);
        showToast(`${rows.length}건 삭제`, 'info');
        return;
      }

      setConfirmDlg({
        show: true, type: 'warning',
        message: `[${selectedSplMaster.gd_nm}]의 세트 구성 ${rows.length}건 중 ${savedRows.length}건은 `
          + `${SAVED_DELETE_WARN}`,
        onOk: async () => {
          setConfirmDlg(prev => ({ ...prev, show: false }));
          try {
            setLoading('삭제 중입니다. 잠시만 기다려주세요...');
            const res = await apiFetch(`${API}/spl/detail/delete`, null, {
              method: 'POST', body: JSON.stringify({
                h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
                gd_id: selectedSplMaster.gd_id, gds_ids: savedRows.map(r => r.gds_id),
              }),
            });
            if (res) {
              setSelectedDetailUid(null);
              showMsg(`${res.deleted}건 삭제 완료`, 'success');
              doSearch();
            }
          } catch (e) { showMsg('삭제 오류: ' + e.message, 'error'); }
          finally { setLoading(false); }
        },
      });
    } else {
      // rb_2: 선택 행 live_yn = 'N'으로 변경
      if (selectedMinorIdx < 0 || selectedMinorIdx >= splMinorCret.length) {
        showMsg('삭제할 행을 선택하세요.', 'warning'); return;
      }
      const target = splMinorCret[selectedMinorIdx];
      setSplMinorCret(prev => prev.map(r =>
        r._uid === target._uid ? { ...r, live_yn: 'N', _dirty: true } : r
      ));
    }
  };

  /* ── 신규 행 추가 ── */
  const pendingFocusRef = useRef(false);
  const minorGridRef = useRef(null);

  const focusNewRow = useCallback(() => {
    const scroll = minorGridRef.current?.querySelector('.data-grid-scroll');
    if (!scroll) return;
    // 1) 맨 아래로 스크롤
    scroll.scrollTop = scroll.scrollHeight;
    // 2) 가상 스크롤 렌더링 대기 후 셀 클릭
    setTimeout(() => {
      const trs = scroll.querySelectorAll('tbody tr:not([aria-hidden])');
      const lastTr = trs[trs.length - 1];
      if (!lastTr) return;
      // gdsmr_nm = 두 번째 컬럼 (index 1)
      const td = lastTr.querySelectorAll('td')[1];
      if (!td) return;
      td.click();
      setTimeout(() => {
        const span = td.querySelector('span');
        if (span) span.click();
      }, 30);
    }, 150);
  }, []);

  useEffect(() => {
    if (!pendingFocusRef.current) return;
    pendingFocusRef.current = false;
    focusNewRow();
  }, [splMinorCret.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const doNew = () => {
    if (mode === 'etc') {
      setSplMinorCret(prev => {
        const maxSort = prev.reduce((m, r) => Math.max(m, Number(r.sort_no) || 0), 0);
        const nextSort = Math.ceil((maxSort + 1) / 10) * 10;
        return [...prev, {
          _uid: ++uidRef.current, _dirty: true,
          h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
          gdsmr_id: '', gdsmr_nm: '', sort_no: nextSort, live_yn: 'Y',
          gdsmr_prt_cp: 0, gdsmr_odr_chk_yn: 'N', gdsmr_odr_cnt: 0,
          gdsmr_one_odr_chk_yn: 'N', if_id: 'S',
        }];
      });
      pendingFocusRef.current = true;
    }
  };

  /* ── 툴바 버튼 ── */
  const onButton = (type) => {
    switch (type) {
      case 'search': doSearch(); break;
      case 'save':
        setConfirmDlg({
          show: true, message: '저장하시겠습니까?',
          onOk: () => { setConfirmDlg(prev => ({ ...prev, show: false })); doSave(); },
        });
        break;
      case 'delete': doDelete(); break;
      case 'new': doNew(); break;
      case 'close': onClose?.(); break;
    }
  };

  /* ═══════════════════════════════════════════ */
  /* 렌더링                                      */
  /* ═══════════════════════════════════════════ */
  const detailTitle = selectedSplMaster
    ? `[${selectedSplMaster.gd_nm}] 세트 구성 — ${selectedSplMaster.gd_spl_st === 'S' ? '세트' : '코스'}`
    : '상위 세트상품을 클릭하세요';

  return (
    <div className={topOpen ? '' : 'top-folded'}
      style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* ── 툴바 ──
          상단 접기: 화면 제목 + 2열(조회조건)을 숨기고 1열(브랜드·매장·조회/저장 버튼)만 남긴다 (PanelFold.jsx) */}
      <div className="toolbar-dates-below top-fold-wrap">
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: mode === 'etc', search: true, delete: true, save: true, close: true }}
          onButton={onButton}
        >
          <div className="toolbar-radio-group">
            <label><input type="radio" name="mode" value="set"
              checked={mode === 'set'} onChange={() => setMode('set')} /><span>상품등록</span></label>
            <label><input type="radio" name="mode" value="etc"
              checked={mode === 'etc'} onChange={() => setMode('etc')} /><span>분류등록</span></label>
          </div>
          {mode === 'set' && (
            <ClearableInput value={masterSearch}
              onChange={e => setMasterSearch(e.target.value)} onClear={() => setMasterSearch('')}
              placeholder="세트상품 검색" className="placeholder-faint"
              style={{ height: 24, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 6px', width: 140 }} />
          )}
          {mode === 'set' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
              <span style={NOWRAP}>즐겨찾기 조회</span>
              <div onClick={toggleBookmark} style={{
                width: 48, height: 22, borderRadius: 11, cursor: 'pointer', position: 'relative',
                background: showBookmark ? '#1976d2' : '#bbb', transition: 'background 0.2s',
                display: 'flex', alignItems: 'center', justifyContent: showBookmark ? 'flex-start' : 'flex-end',
                padding: '0 6px', userSelect: 'none',
              }}>
                <span style={{ fontSize: 9, fontWeight: 700, color: '#fff', lineHeight: 1 }}>
                  {showBookmark ? 'ON' : 'OFF'}
                </span>
                <div style={{
                  width: 16, height: 16, borderRadius: '50%', background: '#fff', position: 'absolute',
                  top: 3, left: showBookmark ? 29 : 3, transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,.3)',
                }} />
              </div>
            </div>
          )}
          {mode === 'set' && (
            <button type="button" onClick={doSyncGdsNm}
              title="세트 하위 상품명(gds_nm)을 상품등록의 상품명으로 일괄 변경 — 선택 매장 전체, 영수증 출력명은 유지"
              style={{ height: 24, padding: '0 10px', fontSize: 12, fontWeight: 600, borderRadius: 3,
                border: '1px solid #f57c00', background: '#fff3e0', color: '#e65100', cursor: 'pointer' }}>
              세트하위상품명 일괄변경
            </button>
          )}
        </PageToolbar>
        {/* 상단 접기/펼치기 손잡이 — 툴바 아래 구분선 가운데 (접혀도 같은 자리) */}
        <TopFoldToggle open={topOpen} onToggle={() => setTopOpen(v => !v)} />
      </div>

      {/* ── 본문 ── */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>

        {/* ═══ rb_1: 세트상품 모드 ═══ */}
        {mode === 'set' && (
          <>
            {/* 좌측: 상품 목록 — 접으면 40px 세로 띠(띠 전체가 펼치기 버튼), 세트 구성 칸을 넓게 쓴다 */}
            {!goodsOpen && (
              <div style={{ width: 40, flexShrink: 0, marginRight: 7, display: 'flex', flexDirection: 'column',
                borderRadius: 6, overflow: 'hidden' }}>
                <FoldedRail label="상품 목록" side="left" onOpen={() => setGoodsOpen(true)} />
              </div>
            )}
            {goodsOpen && (<>
            <div style={{
              width: goodsWidth, minWidth: 180, maxWidth: 600, flexShrink: 0,
              borderRight: 'none',
              display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#fafafa',
            }}>
              <div className="fold-head" onClick={() => setGoodsOpen(false)} title="상품 목록 접기"
                style={{ padding: '4px 6px', fontWeight: 700, fontSize: 12, borderBottom: '1px solid #ddd', background: '#e8eaf6',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  상품 목록 (드래그 또는 더블클릭)
                </span>
                <span className="fold-btn" style={{ color: '#1e40af' }}>« 접기</span>
              </div>
              <div style={{ padding: '4px 6px', display: 'flex', flexDirection: 'column', gap: 3 }}>
                <ClearableInput value={gdSearch}
                  onChange={e => setGdSearch(e.target.value)} onClear={() => setGdSearch('')}
                  placeholder="상품명/ID/바코드 검색" className="placeholder-faint"
                  style={{ ...inputStyle, width: '100%' }}
                  wrapperStyle={{ display: 'flex', width: '100%' }} />
                {/* 분류 캐스케이딩 (대/중/소) — 한 줄 flex 배치 */}
                <div style={{ display: 'flex', gap: 3, minWidth: 0 }}>
                  <select value={selGdh} onChange={e => onGdhChange(e.target.value)}
                    title="대분류" style={{ ...inputStyle, flex: 1, minWidth: 0, padding: '0 2px' }}>
                    <option value="">대분류(전체)</option>
                    {gdhList.map(g => <option key={g.gdh_id} value={g.gdh_id}>{g.gdh_nm}</option>)}
                  </select>
                  <select value={selGdmj} onChange={e => onGdmjChange(e.target.value)}
                    title="중분류" style={{ ...inputStyle, flex: 1, minWidth: 0, padding: '0 2px' }}>
                    <option value="">중분류(전체)</option>
                    {gdmjList.map(g => <option key={g.gdmj_id} value={g.gdmj_id}>{g.gdmj_nm}</option>)}
                  </select>
                  <select value={selGdmr} onChange={e => setSelGdmr(e.target.value)}
                    title="소분류" style={{ ...inputStyle, flex: 1, minWidth: 0, padding: '0 2px' }}>
                    <option value="">소분류(전체)</option>
                    {gdmrList.map(g => <option key={g.gdmr_id} value={g.gdmr_id}>{g.gdmr_nm}</option>)}
                  </select>
                </div>
              </div>
              <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', userSelect: 'none' }}>
                <DataGrid menuId={MENU_ID} gridId="dw_gd" columns={GOODS_LEFT_COLS}
                  data={filteredGoods}
                  rowProps={goodsRowProps}
                  rowClassName={(r) => (selectedGoods && r._uid === selectedGoods._uid ? 'selected' : '')}
                  onRowClick={(row) => setSelectedGoods(row)}
                  onRowDblClick={handleGoodsLeftDblClick}
                  emptyMessage={searched ? '상품 없음' : '조회하세요'} />
              </div>
            </div>

            {/* 리사이즈 핸들 */}
            <div onMouseDown={onResizeStart}
              style={{ width: 7, cursor: 'col-resize', flexShrink: 0,
                background: 'transparent', position: 'relative', zIndex: 2 }}
              title="드래그하여 너비 조절">
              <div style={{ position: 'absolute', top: 0, bottom: 0, left: 2, width: 3, borderRadius: 2, background: '#93c5fd' }} />
            </div>
            </>)}

            {/* 우측: 마스터 + 상세 */}
            <div ref={rightPanelRef} style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'relative' }}>
              {/* 마스터 그리드 (드롭 존) */}
              <div ref={masterGridRef} style={{ height: `${masterPct}%`, minHeight: 80, overflow: 'hidden' }}
                onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleMasterDrop}>
                <DataGrid menuId={MENU_ID} gridId="dw_1" columns={SPL_MASTER_COLS}
                  data={filteredMaster}
                  selectedRowIndex={selectedMasterIdx}
                  onRowClick={(row) => setSelectedSplMaster(row)}
                  emptyMessage={searched ? '세트/코스 상품이 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
                  excelName="세트상품마스터" />
              </div>

              {/* 상하 리사이즈 핸들 */}
              <div onMouseDown={onVResizeStart}
                style={{ height: 7, cursor: 'row-resize', flexShrink: 0,
                  background: 'transparent', position: 'relative', zIndex: 2 }}
                title="드래그하여 높이 조절">
                <div style={{ position: 'absolute', left: 0, right: 0, top: 2, height: 3, borderRadius: 2, background: '#93c5fd' }} />
              </div>

              {/* 세트 구성 (드롭 존) */}
              <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden',
                border: '1px solid #d1d5db', borderRadius: 10, background: '#fff' }}
                onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDetailDrop}>
                {/* 폭이 좁으면(1024 POS) 제목 줄 / 버튼 줄 두 줄로 나뉜다. 넓으면 한 줄 */}
                <div style={{ padding: '4px 10px', fontSize: 11, color: '#666', background: '#f5f5f5', borderBottom: '1px solid #e0e0e0',
                  borderRadius: '10px 10px 0 0', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '3px 8px' }}>
                  <span style={{ flex: '1 1 200px', minWidth: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span title={detailTitle} style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {detailTitle}
                    </span>
                    <button type="button" ref={helpBtnRef} onClick={() => setHelpOpen(o => !o)}
                      title="구성 순서와 삭제 규칙 보기"
                      style={{ ...NOWRAP, padding: '1px 8px', fontSize: 11, fontWeight: 600, borderRadius: 3,
                        border: `1px solid ${helpOpen ? '#2563eb' : '#cbd5e1'}`,
                        background: helpOpen ? '#eff6ff' : '#fff', color: '#2563eb', cursor: 'pointer' }}>
                      ❓ 도움말
                    </button>
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: 'auto', flexShrink: 0 }}>
                    <label style={{ ...NOWRAP, display: 'flex', alignItems: 'center', gap: 3, fontSize: 11, color: '#555', cursor: 'pointer', userSelect: 'none' }}>
                      <input type="checkbox" checked={showAll}
                        onChange={e => setShowAll(e.target.checked)} />
                      전체조회
                    </label>
                    <div style={{ width: 1, height: 12, background: '#d1d5db' }} />
                    <span style={{ ...NOWRAP, fontSize: 11, color: '#555' }}>즐겨찾기</span>
                    <select value={bookmarkNo} onChange={e => loadBookmark(Number(e.target.value))}
                      style={{ height: 22, maxWidth: 140, fontSize: 11, border: '1px solid #ccc', borderRadius: 3, padding: '0 2px' }}>
                      {(bookmarkTitles.length ? bookmarkTitles : Array.from({ length: 10 }, (_, i) => ({ gdsb_no: i + 1, title: '', cnt: 0 }))).map(t => (
                        <option key={t.gdsb_no} value={t.gdsb_no}>{t.gdsb_no}번{t.title ? ` - ${t.title}` : ''}</option>
                      ))}
                    </select>
                    <button type="button" onClick={doBookmarkApply}
                      style={{ ...NOWRAP, padding: '1px 10px', fontSize: 11, fontWeight: 600, borderRadius: 3,
                        border: '1px solid #1976d2', background: '#e3f2fd', color: '#1565c0', cursor: 'pointer' }}>적용</button>
                    <button type="button" onClick={doDeleteDetailRow}
                      title="선택한 구성 1건 삭제 — 이미 저장된 구성은 확인 후 삭제됩니다."
                      style={{ ...NOWRAP, padding: '1px 10px', fontSize: 11, fontWeight: 600, borderRadius: 3,
                        border: '1px solid #d32f2f', background: '#ffebee', color: '#c62828', cursor: 'pointer' }}>삭제</button>
                  </div>
                </div>
                <div ref={detailGridRef} style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                  <DataGrid menuId={MENU_ID} gridId="dw_1_1" columns={splDetailCols}
                    data={filteredSplDetail}
                    onCellChange={handleSplDetailChange}
                    onRowClick={(row) => setSelectedDetailUid(row._uid)}
                    selectedRowIndex={selectedDetailIdx}
                    rowProps={detailRowProps}
                    rowClassName={detailRowClassName}
                    emptyMessage={selectedSplMaster ? (
                      <span style={{ textAlign: 'center' }}>
                        구성 없음 (좌측 상품 드래그 또는 더블클릭으로 추가)<br />
                        <span style={{ fontSize: 11 }}>순서는 행을 위아래로 끌거나 [순서] 칸에 숫자를 직접 입력해 바꿉니다.</span>
                      </span>
                    ) : ''}
                    excelName="세트구성" />
                </div>
              </div>

              {/* 즐겨찾기 오버레이 (드롭 존) */}
              {showBookmark && (
                <div style={{
                  position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10,
                  display: 'flex', flexDirection: 'column', overflow: 'hidden',
                  background: '#fff', borderLeft: '2px solid #1976d2',
                }} onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleBookmarkDrop}>
                  {/* 즐겨찾기 헤더 */}
                  <div style={{
                    padding: '6px 10px', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px 8px',
                    borderBottom: '1px solid #ddd', background: '#e8eaf6',
                  }}>
                    <span style={{ ...NOWRAP, fontWeight: 700, fontSize: 13 }}>즐겨찾기</span>
                    <select value={bookmarkNo} onChange={e => loadBookmark(Number(e.target.value))}
                      style={{ height: 26, fontSize: 12, border: '1px solid #aaa', borderRadius: 3, padding: '0 4px', minWidth: 140, maxWidth: 200 }}>
                      {(bookmarkTitles.length ? bookmarkTitles : Array.from({ length: 10 }, (_, i) => ({ gdsb_no: i + 1, title: '', cnt: 0 }))).map(t => (
                        <option key={t.gdsb_no} value={t.gdsb_no}>
                          {t.gdsb_no}번{t.title ? ` - ${t.title}` : ''}{t.cnt ? ` (${t.cnt}건)` : ''}
                        </option>
                      ))}
                    </select>
                    <span style={{ ...NOWRAP, fontSize: 11, color: '#666' }}>제목</span>
                    <input type="text" value={bookmarkTitle}
                      onChange={e => setBookmarkTitle(e.target.value)}
                      placeholder="즐겨찾기 제목 입력" className="placeholder-faint"
                      style={{ height: 26, fontSize: 12, border: '1px solid #aaa', borderRadius: 3, padding: '0 6px', flex: 1, minWidth: 100 }} />
                    <div style={{ marginLeft: 'auto' }}>
                      <button type="button" onClick={doBookmarkSave}
                        title="즐겨찾기 저장"
                        style={{ ...NOWRAP, padding: '4px 16px', fontSize: 12, fontWeight: 600, borderRadius: 4,
                          border: '1px solid #388e3c', background: '#e8f5e9', color: '#2e7d32', cursor: 'pointer' }}>저장</button>
                    </div>
                  </div>
                  {/* 즐겨찾기 그리드 */}
                  <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                    <DataGrid menuId={MENU_ID} gridId="dw_1_bookmark" columns={bookmarkCols}
                      data={bookmarkData}
                      onCellChange={handleBookmarkChange}
                      emptyMessage="즐겨찾기 없음 (좌측 상품 더블클릭으로 추가)"
                      excelName="즐겨찾기" />
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {/* ═══ rb_2: 분류등록 모드 ═══ */}
        {mode === 'etc' && (
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden',
            border: '1px solid #d1d5db', borderRadius: 10, background: '#fff' }}>
            <div style={{ padding: '4px 10px', fontSize: 11, color: '#666', background: '#f5f5f5', borderBottom: '1px solid #e0e0e0',
              borderRadius: '10px 10px 0 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span>특상 소분류 목록</span>
              <label style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 11, color: '#555', cursor: 'pointer', userSelect: 'none' }}>
                <input type="checkbox" checked={showAll}
                  onChange={e => setShowAll(e.target.checked)} />
                전체조회
              </label>
            </div>
            <div ref={minorGridRef} style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
              <DataGrid menuId={MENU_ID} gridId="dw_1_2" columns={SPL_MINOR_COLS}
                data={splMinorCret}
                onCellChange={handleSplMinorChange}
                onRowClick={(row, idx) => setSelectedMinorIdx(idx)}
                emptyMessage={searched ? '소분류가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
                excelName="특상소분류" />
            </div>
          </div>
        )}
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
      <Toast toast={toast} onClose={() => setToast(null)} />
      {mode === 'set' && helpOpen && <SortHelpPopover anchorRef={helpBtnRef} onClose={() => setHelpOpen(false)} />}
    </div>
  );
};

export default GoodsAddFctCret;
