/**
 * 세트상품 등록 (GoodsAddFctCret.jsx)
 * PB w_goods_add_fct_cret 변환 — Tab1(세트/코스) 만 사용
 *
 * rb_1(세트상품): 좌측 상품목록 + 우측 마스터(세트상품) / 하단 상세(세트구성)
 *   + 즐겨찾기 패널 (cbx_1 토글, rb_3~7으로 번호 선택, cb_1으로 적용)
 * rb_2(기타): 특상 소분류 관리 (goods_special_minor CRUD)
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import Toast from './Toast';
import { useAbort, apiFetchRaw } from './fetchUtils';
import ClearableInput, { INPUT_STYLE as inputStyle } from './ClearableInput';

const MENU_ID = 'm_goods_add_fct_cret';
const API = '/api/goods-add-fct';

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';
const grayStyle = () => ({ color: '#999' });

/* ── 좌측 상품 목록 컬럼 ── */
const GOODS_LEFT_COLS = [
  { key: 'gd_id',   label: 'ID',   width: 70, align: 'center' },
  { key: 'gd_nm',   label: '상품명', width: 150 },
  { key: 'gd_uc',   label: '단가',  width: 70, type: 'num', noSum: true },
];

/* ── 세트 마스터 컬럼 (dw_1 = d_goods_spl_mst_rtv) ── */
const SPL_MASTER_COLS = [
  { key: 'gd_id',     label: 'ID',    width: 80, align: 'center' },
  { key: 'gd_nm',     label: '상품명',  width: 200 },
  { key: 'gd_uc',     label: '단가',   width: 80, type: 'num', noSum: true },
  { key: 'gdmr_nm',   label: '소분류',  width: 100 },
  { key: 'gdtmr_nm',  label: '가상분류', width: 100 },
  { key: 'gd_spl_st', label: '구분',   width: 80, align: 'center', format: (v) => v === 'S' ? '세트상품' : v === 'C' ? '코스상품' : v },
];

/* ── 세트 구성 상세 컬럼 (dw_1_1 = d_goods_special_cret) ── */
const SPL_DETAIL_COLS = [
  { key: 'gds_id',       label: 'ID',          width: 80, align: 'center' },
  { key: 'gds_nm',       label: '구성 상품명',   width: 150, editable: true },
  { key: 'gdsmr_id',     label: '세트 분류',    width: 120, type: 'select', editable: true },
  { key: 'gds_uc',       label: '세트 단가',    width: 80, type: 'num', editable: true, noSum: true },
  { key: 'gds_bs_yn',    label: '기본',         width: 50, align: 'center', type: 'checkbox' },
  { key: 'gds_bs_sub_yn',  label: '자동주문',   width: 60, align: 'center', type: 'checkbox' },
  { key: 'gds_bs_sub_qty', label: '자동주문수량',   width: 70, type: 'num', editable: true, noSum: true },
  { key: 'gds_kd_qty',   label: '수량',         width: 50, type: 'num', editable: true, noSum: true },
  { key: 'live_yn',      label: '사용',         width: 50, align: 'center', type: 'checkbox' },
  { key: 'sort_no',      label: '순서',         width: 50, type: 'num', align: 'center', noSum: true },
  { key: 'gds_prt_nm',   label: '영수증 출력명', width: 120, editable: true },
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
  { key: 'if_id', label: '필수선택', width: 80, align: 'center', type: 'checkbox',
    checkedValue: 'M', uncheckedValue: 'S',
    headerTitle: '태블릿·QR 연동 전용 옵션\n체크 시 해당 분류는 필수 선택 그룹으로 동작합니다.\n분류에 상품이 1개인 경우 화면에 노출되지 않으며,\n세트상품은 1개의 필수선택 분류만 가질 수 있습니다.' },
  { key: 'cret_usrid', label: '등록ID', width: 70, align: 'center' },
  { key: 'cret_dt',    label: '등록일', width: 130, align: 'center', format: dtFmt },
  { key: 'mod_usrid',  label: '수정ID', width: 70, align: 'center' },
  { key: 'mod_dt',     label: '수정일', width: 130, align: 'center', format: dtFmt },
];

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
  const [showLiveOnly, setShowLiveOnly] = useState(true);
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
  const [selectedDetailIdx, setSelectedDetailIdx] = useState(-1);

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

  /* ── 선택된 마스터 기준 상세 필터 ── */
  const filteredSplDetail = useMemo(() => {
    if (!selectedSplMaster) return [];
    return splDetail.filter(r => r.gd_id === selectedSplMaster.gd_id);
  }, [splDetail, selectedSplMaster]);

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
    const liveYn = showLiveOnly ? 'Y' : 'N';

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
        _uid: ++uidRef.current, _dirty: true,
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

  const handleDetailReorder = useCallback((targetRow) => {
    const dragUid = detailDragUidRef.current;
    detailDragUidRef.current = null;
    if (!dragUid || dragUid === targetRow._uid) return;
    setSplDetail(prev => {
      const groupId = targetRow.gd_id;
      const groupRows = prev.filter(r => r.gd_id === groupId);
      const others = prev.filter(r => r.gd_id !== groupId);
      const fromIdx = groupRows.findIndex(r => r._uid === dragUid);
      const toIdx = groupRows.findIndex(r => r._uid === targetRow._uid);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const reordered = [...groupRows];
      const [moved] = reordered.splice(fromIdx, 1);
      reordered.splice(toIdx, 0, moved);
      const renumbered = reordered.map((r, i) => ({ ...r, sort_no: (i + 1) * 10, _dirty: true }));
      return [...others, ...renumbered];
    });
  }, []);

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
  const filteredSplDetailRef = useRef(filteredSplDetail);
  filteredSplDetailRef.current = filteredSplDetail;
  const handleSplDetailChange = useCallback((rowIdx, key, value) => {
    setSelectedDetailIdx(rowIdx);
    const target = filteredSplDetailRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    const extra = {};
    // 자동주문 체크 시 자동주문수량 1 설정, 해제 시 0
    if (key === 'gds_bs_sub_yn') {
      extra.gds_bs_sub_qty = (value === 'Y') ? 1 : 0;
    }
    // 자동주문수량 변경 시 자동주문 자동 설정
    if (key === 'gds_bs_sub_qty') {
      extra.gds_bs_sub_yn = (Number(value) > 0) ? 'Y' : 'N';
    }
    // gds_uc 변경 시 gds_uc_reapl_yn 자동 설정
    if (key === 'gds_uc') {
      extra.gds_uc_reapl_yn = (Number(value) > 0) ? 'Y' : 'N';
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
    setBookmarkData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, []);

  /* ═══════════════════════════════════════════ */
  /* 저장                                        */
  /* ═══════════════════════════════════════════ */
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
        _uid: ++uidRef.current, _dirty: true,
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        gd_id: selectedSplMaster.gd_id, gds_id: r.gds_id, gds_nm: r.gds_nm,
        gdsmr_id: r.gdsmr_id || '', gds_st: selectedSplMaster.gd_spl_st || 'S',
        gds_prt_nm: r.gds_prt_nm || '', gds_bs_yn: r.gds_bs_yn || 'N',
        gds_uc_reapl_yn: r.gds_uc_reapl_yn || 'N', gds_kd_qty: r.gds_kd_qty || 1,
        gds_uc: r.gds_uc || 0, gds_ovp_yn: r.gds_ovp_yn || 'Y',
        gds_bs_sub_yn: r.gds_bs_sub_yn || 'N', gds_bs_sub_qty: r.gds_bs_sub_qty || 0,
        live_yn: 'Y', sort_no: maxSort,
      };
    });
    setSplDetail(prev => [...prev, ...newRows]);
    showMsg(`${newRows.length}건 적용 완료`, 'success');
  };

  /* ═══════════════════════════════════════════ */
  /* 삭제                                        */
  /* ═══════════════════════════════════════════ */
  const doDelete = () => {
    if (mode === 'set') {
      if (!selectedSplMaster) { showMsg('세트상품을 선택하세요.', 'warning'); return; }
      const rows = filteredSplDetail;
      if (!rows.length) { showMsg('삭제할 구성이 없습니다.', 'warning'); return; }
      setConfirmDlg({
        show: true, type: 'error',
        message: `[${selectedSplMaster.gd_nm}]의 세트 구성 ${rows.length}건을 삭제하시겠습니까?`,
        onOk: async () => {
          setConfirmDlg(prev => ({ ...prev, show: false }));
          try {
            setLoading('삭제 중입니다. 잠시만 기다려주세요...');
            const res = await apiFetch(`${API}/spl/detail/delete`, null, {
              method: 'POST', body: JSON.stringify({
                h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
                gd_id: selectedSplMaster.gd_id, gds_ids: rows.map(r => r.gds_id),
              }),
            });
            if (res) { showMsg(`${res.deleted}건 삭제 완료`, 'success'); doSearch(); }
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
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* ── 툴바 ── */}
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: mode === 'etc', search: true, delete: true, save: true, close: true }}
          onButton={onButton}
        >
          <div className="toolbar-radio-group">
            <label><input type="radio" name="mode" value="set"
              checked={mode === 'set'} onChange={() => setMode('set')} /><span>세트상품</span></label>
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
              <span>즐겨찾기 조회</span>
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
        </PageToolbar>
      </div>

      {/* ── 본문 ── */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>

        {/* ═══ rb_1: 세트상품 모드 ═══ */}
        {mode === 'set' && (
          <>
            {/* 좌측: 상품 목록 */}
            <div style={{
              width: goodsWidth, minWidth: 180, maxWidth: 600, flexShrink: 0,
              borderRight: 'none',
              display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#fafafa',
            }}>
              <div style={{ padding: '4px 6px', fontWeight: 700, fontSize: 12, borderBottom: '1px solid #ddd', background: '#e8eaf6' }}>
                상품 목록 (드래그 또는 더블클릭)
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
                <div style={{ padding: '4px 10px', fontSize: 11, color: '#666', background: '#f5f5f5', borderBottom: '1px solid #e0e0e0',
                  borderRadius: '10px 10px 0 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span>
                    {selectedSplMaster
                      ? `[${selectedSplMaster.gd_nm}] 세트 구성 — ${selectedSplMaster.gd_spl_st === 'S' ? '세트' : '코스'}`
                      : '상위 세트상품을 클릭하세요'}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 11, color: '#555', cursor: 'pointer', userSelect: 'none' }}>
                      <input type="checkbox" checked={showLiveOnly}
                        onChange={e => setShowLiveOnly(e.target.checked)} />
                      사용만
                    </label>
                    <div style={{ width: 1, height: 12, background: '#d1d5db' }} />
                    <span style={{ fontSize: 11, color: '#555' }}>즐겨찾기</span>
                    <select value={bookmarkNo} onChange={e => loadBookmark(Number(e.target.value))}
                      style={{ height: 22, fontSize: 11, border: '1px solid #ccc', borderRadius: 3, padding: '0 2px' }}>
                      {(bookmarkTitles.length ? bookmarkTitles : Array.from({ length: 10 }, (_, i) => ({ gdsb_no: i + 1, title: '', cnt: 0 }))).map(t => (
                        <option key={t.gdsb_no} value={t.gdsb_no}>{t.gdsb_no}번{t.title ? ` - ${t.title}` : ''}</option>
                      ))}
                    </select>
                    <button type="button" onClick={doBookmarkApply}
                      style={{ padding: '1px 10px', fontSize: 11, fontWeight: 600, borderRadius: 3,
                        border: '1px solid #1976d2', background: '#e3f2fd', color: '#1565c0', cursor: 'pointer' }}>적용</button>
                    <button type="button" onClick={() => {
                      if (selectedDetailIdx < 0 || selectedDetailIdx >= filteredSplDetail.length) {
                        showMsg('삭제할 행을 선택하세요.', 'warning'); return;
                      }
                      const target = filteredSplDetail[selectedDetailIdx];
                      setSplDetail(prev => prev.filter(r => r._uid !== target._uid));
                      setSelectedDetailIdx(-1);
                    }}
                      style={{ padding: '1px 10px', fontSize: 11, fontWeight: 600, borderRadius: 3,
                        border: '1px solid #d32f2f', background: '#ffebee', color: '#c62828', cursor: 'pointer' }}>삭제</button>
                  </div>
                </div>
                <div ref={detailGridRef} style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                  <DataGrid menuId={MENU_ID} gridId="dw_1_1" columns={splDetailCols}
                    data={filteredSplDetail}
                    onCellChange={handleSplDetailChange}
                    onRowClick={(row, idx) => setSelectedDetailIdx(idx)}
                    rowProps={detailRowProps}
                    rowClassName={detailRowClassName}
                    emptyMessage={selectedSplMaster ? (
                      <span style={{ textAlign: 'center' }}>
                        구성 없음 (좌측 상품 드래그 또는 더블클릭으로 추가)<br />
                        <span style={{ fontSize: 11 }}>추가된 행은 위아래로 드래그하여 순서를 정렬할 수 있습니다.</span>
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
                    padding: '6px 10px', display: 'flex', alignItems: 'center', gap: 8,
                    borderBottom: '1px solid #ddd', background: '#e8eaf6',
                  }}>
                    <span style={{ fontWeight: 700, fontSize: 13 }}>즐겨찾기</span>
                    <select value={bookmarkNo} onChange={e => loadBookmark(Number(e.target.value))}
                      style={{ height: 26, fontSize: 12, border: '1px solid #aaa', borderRadius: 3, padding: '0 4px', minWidth: 160 }}>
                      {(bookmarkTitles.length ? bookmarkTitles : Array.from({ length: 10 }, (_, i) => ({ gdsb_no: i + 1, title: '', cnt: 0 }))).map(t => (
                        <option key={t.gdsb_no} value={t.gdsb_no}>
                          {t.gdsb_no}번{t.title ? ` - ${t.title}` : ''}{t.cnt ? ` (${t.cnt}건)` : ''}
                        </option>
                      ))}
                    </select>
                    <span style={{ fontSize: 11, color: '#666' }}>제목</span>
                    <input type="text" value={bookmarkTitle}
                      onChange={e => setBookmarkTitle(e.target.value)}
                      placeholder="즐겨찾기 제목 입력" className="placeholder-faint"
                      style={{ height: 26, fontSize: 12, border: '1px solid #aaa', borderRadius: 3, padding: '0 6px', flex: 1, minWidth: 100 }} />
                    <div style={{ marginLeft: 'auto' }}>
                      <button type="button" onClick={doBookmarkSave}
                        title="즐겨찾기 저장"
                        style={{ padding: '4px 16px', fontSize: 12, fontWeight: 600, borderRadius: 4,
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
                <input type="checkbox" checked={showLiveOnly}
                  onChange={e => setShowLiveOnly(e.target.checked)} />
                사용만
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
    </div>
  );
};

export default GoodsAddFctCret;
