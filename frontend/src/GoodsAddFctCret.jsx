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
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_goods_add_fct_cret';
const API = '/api/goods-add-fct';

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

/* ── 좌측 상품 목록 컬럼 ── */
const GOODS_LEFT_COLS = [
  { key: 'gd_id',   label: 'ID',   width: 70 },
  { key: 'gd_nm',   label: '상품명', width: 150 },
  { key: 'gd_uc',   label: '단가',  width: 70, type: 'num', noSum: true },
];

/* ── 세트 마스터 컬럼 (dw_1 = d_goods_spl_mst_rtv) ── */
const SPL_MASTER_COLS = [
  { key: 'gd_id',     label: 'ID',    width: 80 },
  { key: 'gd_nm',     label: '상품명',  width: 200 },
  { key: 'gd_spl_st', label: '구분',   width: 60, align: 'center' },
  { key: 'gd_prt_nm', label: '출력명', width: 120 },
  { key: 'gdmr_id',   label: '소분류', width: 80 },
  { key: 'gd_uc',     label: '단가',   width: 80, type: 'num', noSum: true },
];

/* ── 세트 구성 상세 컬럼 (dw_1_1 = d_goods_special_cret) ── */
const SPL_DETAIL_COLS = [
  { key: 'gds_id',       label: 'ID',          width: 80 },
  { key: 'gds_nm',       label: '구성 상품명',   width: 150, editable: true },
  { key: 'gdsmr_id',     label: '세트 분류',    width: 120, type: 'select', editable: true },
  { key: 'gds_prt_nm',   label: '영수증 출력명', width: 120, editable: true },
  { key: 'gds_bs_yn',    label: '기본',         width: 50, align: 'center', type: 'checkbox' },
  { key: 'gds_bs_sub_qty', label: '대체선택',   width: 70, type: 'num', editable: true, noSum: true },
  { key: 'gds_uc',       label: '세트 단가',    width: 80, type: 'num', editable: true, noSum: true },
  { key: 'gds_kd_qty',   label: '수량',         width: 50, type: 'num', editable: true, noSum: true },
  { key: 'live_yn',      label: '사용',         width: 50, align: 'center', type: 'checkbox' },
  { key: 'sort_no',      label: '순서',         width: 50, type: 'num', editable: true, noSum: true },
  { key: 'cret_usrid',   label: '등록ID',       width: 70 },
  { key: 'cret_dt',      label: '등록일',       width: 130, format: dtFmt },
  { key: 'mod_usrid',    label: '수정ID',       width: 70 },
  { key: 'mod_dt',       label: '수정일',       width: 130, format: dtFmt },
];

/* ── 즐겨찾기 컬럼 (dw_1_bookmark = d_goods_special_bookmark_cret) ── */
const BOOKMARK_COLS = [
  { key: 'gds_id',       label: 'ID',          width: 70 },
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
  { key: 'gdsmr_id', label: 'ID',      width: 80 },
  { key: 'gdsmr_nm', label: '분류명',   width: 200, editable: true },
  { key: 'sort_no',  label: '순서',     width: 60, type: 'num', editable: true, noSum: true },
  { key: 'live_yn',  label: '사용',     width: 50, align: 'center', type: 'checkbox' },
  { key: 'cret_usrid', label: '등록ID', width: 70 },
  { key: 'cret_dt',    label: '등록일', width: 130, format: dtFmt },
  { key: 'mod_usrid',  label: '수정ID', width: 70 },
  { key: 'mod_dt',     label: '수정일', width: 130, format: dtFmt },
];

const inputStyle = { height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 6px' };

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

  const [mode, setMode] = useState('set'); // 'set'=rb_1(세트상품), 'etc'=rb_2(기타)
  const [showLiveOnly, setShowLiveOnly] = useState(true);
  const uidRef = useRef(0);

  /* ── 좌측 상품 ── */
  const [goodsAll, setGoodsAll] = useState([]);
  const [gdSearch, setGdSearch] = useState('');

  /* ── 세트 마스터 + 상세 ── */
  const [splMaster, setSplMaster] = useState([]);
  const [splDetail, setSplDetail] = useState([]);
  const [splMinorList, setSplMinorList] = useState([]); // 세트분류 드롭다운
  const [selectedSplMaster, setSelectedSplMaster] = useState(null);

  /* ── 즐겨찾기 ── */
  const [showBookmark, setShowBookmark] = useState(false);
  const [bookmarkNo, setBookmarkNo] = useState(1); // 1~5
  const [bookmarkData, setBookmarkData] = useState([]);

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

  /* ── 좌측 상품 필터 ── */
  const filteredGoods = useMemo(() => {
    if (!goodsAll.length) return [];
    const kw = gdSearch.toLowerCase();
    return goodsAll.filter(r => {
      if (kw && !r.gd_nm?.toLowerCase().includes(kw) && !r.gd_id?.toLowerCase().includes(kw)
          && !r.gd_barcode?.toLowerCase().includes(kw)) return false;
      return true;
    });
  }, [goodsAll, gdSearch]);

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

  /* ═══════════════════════════════════════════ */
  /* 조회                                        */
  /* ═══════════════════════════════════════════ */
  const doSearch = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };
    const p = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id };
    const liveYn = showLiveOnly ? 'Y' : 'N';

    setLoading(true);
    try {
      if (mode === 'set') {
        const [goods, master, detail, minorList] = await Promise.all([
          apiFetchRaw(`${API}/goods-all`, p, opts),
          apiFetchRaw(`${API}/spl/master`, p, opts),
          apiFetchRaw(`${API}/spl/detail`, { ...p, live_yn: liveYn }, opts),
          apiFetchRaw(`${API}/spl/minor-list`, p, opts),
        ]);
        setGoodsAll((goods || []).map(r => ({ ...r, _uid: ++uidRef.current })));
        setSplMaster((master || []).map(r => ({ ...r, _uid: ++uidRef.current })));
        setSplDetail((detail || []).map(r => ({ ...r, _uid: ++uidRef.current })));
        setSplMinorList(minorList || []);
        setSelectedSplMaster(null);
        // 즐겨찾기 새로고침
        if (showBookmark) {
          const bm = await apiFetchRaw(`${API}/spl/bookmark`, { ...p, gdsb_no: bookmarkNo }, opts);
          setBookmarkData((bm || []).map(r => ({ ...r, _uid: ++uidRef.current })));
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
    if (!filters.shop_id || filters.shop_id === 'ALL') return;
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
  /* 좌측 상품 더블클릭 → 세트 구성에 추가        */
  /* ═══════════════════════════════════════════ */
  const handleGoodsLeftDblClick = useCallback((row) => {
    if (!row) return;
    if (mode !== 'set') return;
    if (!selectedSplMaster) { showMsg('세트상품을 먼저 선택하세요.', 'warning'); return; }
    const gd = row;
    if (splDetail.some(r => r.gd_id === selectedSplMaster.gd_id && r.gds_id === gd.gd_id)) {
      showMsg('이미 추가된 상품입니다.', 'warning'); return;
    }
    const newRow = {
      _uid: ++uidRef.current, _dirty: true,
      h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
      gd_id: selectedSplMaster.gd_id, gds_id: gd.gd_id, gds_nm: gd.gd_nm,
      gdsmr_id: '', gds_st: selectedSplMaster.gd_spl_st || 'S',
      gds_prt_nm: gd.gd_prt_nm || '', gds_bs_yn: 'N',
      gds_uc_reapl_yn: 'N', gds_kd_qty: 1, gds_uc: 0,
      gds_ovp_yn: 'Y', gds_bs_sub_yn: 'N', gds_bs_sub_qty: 0,
      live_yn: 'Y', sort_no: splDetail.filter(r => r.gd_id === selectedSplMaster.gd_id).length + 1,
    };
    setSplDetail(prev => [...prev, newRow]);
  }, [mode, selectedSplMaster, splDetail, filters]);

  /* ═══════════════════════════════════════════ */
  /* 셀 변경 핸들러 (filteredRef 패턴)            */
  /* ═══════════════════════════════════════════ */
  const filteredSplDetailRef = useRef(filteredSplDetail);
  filteredSplDetailRef.current = filteredSplDetail;
  const handleSplDetailChange = useCallback((rowIdx, key, value) => {
    const target = filteredSplDetailRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    const extra = {};
    // PB itemchanged 로직: gds_bs_sub_qty 변경 시 gds_bs_sub_yn 자동 설정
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
      setLoading(true);
      if (mode === 'set') {
        if (!selectedSplMaster) { showMsg('세트상품을 선택하세요.', 'warning'); return; }
        const dirtyRows = filteredSplDetail.filter(r => r._dirty);
        if (!dirtyRows.length) { showMsg('변경된 데이터가 없습니다.', 'warning'); return; }
        const noClass = dirtyRows.find(r => !r.gdsmr_id);
        if (noClass) { showMsg('세트 분류가 비어있는 행이 있습니다.', 'warning'); return; }
        const res = await apiFetch(`${API}/spl/detail/save`, {
          ...p, gd_id: selectedSplMaster.gd_id, rows: dirtyRows,
        }, { method: 'POST' });
        if (res) { showMsg(`${res.saved}건 저장 완료`, 'success'); doSearch(); }
      } else {
        const dirtyRows = splMinorCret.filter(r => r._dirty);
        if (!dirtyRows.length) { showMsg('변경된 데이터가 없습니다.', 'warning'); return; }
        const noNm = dirtyRows.find(r => !r.gdsmr_nm?.trim());
        if (noNm) { showMsg('분류명이 비어있는 행이 있습니다.', 'warning'); return; }
        const res = await apiFetch(`${API}/spl/minor/save`, { ...p, rows: dirtyRows }, { method: 'POST' });
        if (res) { showMsg(`${res.saved}건 저장 완료`, 'success'); doSearch(); }
      }
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('저장 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 즐겨찾기 저장 ── */
  const doBookmarkSave = async () => {
    const p = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id };
    try {
      setLoading(true);
      const noClass = bookmarkData.find(r => !r.gdsmr_id);
      if (noClass) { showMsg('세트 분류가 비어있는 행이 있습니다.', 'warning'); return; }
      const res = await apiFetch(`${API}/spl/bookmark/save`, {
        ...p, gdsb_no: bookmarkNo, rows: bookmarkData,
      }, { method: 'POST' });
      if (res) { showMsg(`즐겨찾기 ${bookmarkNo}번 저장 완료 (${res.saved}건)`, 'success'); }
    } catch (e) {
      showMsg('즐겨찾기 저장 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 즐겨찾기 적용 (PB cb_1 버튼) ── */
  const doBookmarkApply = async () => {
    if (!selectedSplMaster) { showMsg('세트상품을 먼저 선택하세요.', 'warning'); return; }
    const p = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id };
    setConfirmDlg({
      show: true, message: `즐겨찾기 ${bookmarkNo}번을 [${selectedSplMaster.gd_nm}]에 적용하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        try {
          setLoading(true);
          const res = await apiFetch(`${API}/spl/bookmark/apply`, {
            ...p, gd_id: selectedSplMaster.gd_id, gdsb_no: bookmarkNo,
          }, { method: 'POST' });
          if (res) { showMsg(`${res.applied}건 적용 완료`, 'success'); doSearch(); }
        } catch (e) {
          showMsg('적용 오류: ' + e.message, 'error');
        } finally { setLoading(false); }
      },
    });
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
            setLoading(true);
            const res = await apiFetch(`${API}/spl/detail/delete`, {
              ...filters, gd_id: selectedSplMaster.gd_id,
              gds_ids: rows.map(r => r.gds_id),
            }, { method: 'POST' });
            if (res) { showMsg(`${res.deleted}건 삭제 완료`, 'success'); doSearch(); }
          } catch (e) { showMsg('삭제 오류: ' + e.message, 'error'); }
          finally { setLoading(false); }
        },
      });
    } else {
      // rb_2: 소분류 삭제 (선택된 행)
      showMsg('소분류 삭제는 사용여부(live_yn)를 N으로 변경 후 저장하세요.', 'info');
    }
  };

  /* ── 신규 행 추가 ── */
  const doNew = () => {
    if (mode === 'etc') {
      setSplMinorCret(prev => [...prev, {
        _uid: ++uidRef.current, _dirty: true,
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        gdsmr_id: '', gdsmr_nm: '', sort_no: prev.length + 1, live_yn: 'Y',
      }]);
    }
  };

  /* ── 툴바 버튼 ── */
  const onButton = useCallback((type) => {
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
  }, [mode, selectedSplMaster, filters, searched]); // eslint-disable-line react-hooks/exhaustive-deps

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
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
            <input type="checkbox" checked={showLiveOnly}
              onChange={e => setShowLiveOnly(e.target.checked)} />
            사용만
          </label>
          {mode === 'set' && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
              <input type="checkbox" checked={showBookmark}
                onChange={toggleBookmark} />
              즐겨찾기
            </label>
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
              width: 280, minWidth: 280, maxWidth: 280,
              borderRight: '1px solid #ddd',
              display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#fafafa',
            }}>
              <div style={{ padding: '4px 6px', fontWeight: 700, fontSize: 12, borderBottom: '1px solid #ddd', background: '#e8eaf6' }}>
                상품 목록 (더블클릭→추가)
              </div>
              <div style={{ padding: '4px 6px' }}>
                <input type="text" value={gdSearch} onChange={e => setGdSearch(e.target.value)}
                  placeholder="상품명/ID 검색" style={{ ...inputStyle, width: '100%' }} />
              </div>
              <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                <DataGrid menuId={MENU_ID} gridId="dw_gd" columns={GOODS_LEFT_COLS}
                  data={filteredGoods}
                  onRowDblClick={handleGoodsLeftDblClick}
                  emptyMessage={searched ? '상품 없음' : '조회하세요'} />
              </div>
            </div>

            {/* 우측: 마스터 + 상세 (+ 즐겨찾기) */}
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              {/* 마스터 그리드 */}
              <div style={{ height: '35%', minHeight: 80, overflow: 'hidden', borderBottom: '2px solid #1976d2' }}>
                <DataGrid menuId={MENU_ID} gridId="dw_1" columns={SPL_MASTER_COLS}
                  data={splMaster}
                  onRowClick={(row) => setSelectedSplMaster(row)}
                  emptyMessage={searched ? '세트/코스 상품이 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
                  excelName="세트상품마스터" />
              </div>

              {/* 상세 + 즐겨찾기 영역 */}
              <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
                {/* 상세 그리드 */}
                <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                  <div style={{ padding: '2px 8px', fontSize: 11, color: '#666', background: '#f5f5f5', borderBottom: '1px solid #e0e0e0' }}>
                    {selectedSplMaster
                      ? `[${selectedSplMaster.gd_nm}] 세트 구성 — ${selectedSplMaster.gd_spl_st === 'S' ? '세트' : '코스'}`
                      : '상위 세트상품을 클릭하세요'}
                  </div>
                  <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                    <DataGrid menuId={MENU_ID} gridId="dw_1_1" columns={splDetailCols}
                      data={filteredSplDetail}
                      onCellChange={handleSplDetailChange}
                      emptyMessage={selectedSplMaster ? '구성 없음 (좌측 상품 더블클릭으로 추가)' : ''}
                      excelName="세트구성" />
                  </div>
                </div>

                {/* 즐겨찾기 패널 */}
                {showBookmark && (
                  <div style={{
                    width: 520, minWidth: 520, maxWidth: 520,
                    borderLeft: '2px solid #1976d2',
                    display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#fefefe',
                  }}>
                    {/* 즐겨찾기 헤더: 번호 선택 + 버튼 */}
                    <div style={{
                      padding: '4px 8px', display: 'flex', alignItems: 'center', gap: 6,
                      borderBottom: '1px solid #ddd', background: '#e8eaf6', flexWrap: 'wrap',
                    }}>
                      <span style={{ fontWeight: 700, fontSize: 12 }}>즐겨찾기</span>
                      <div className="toolbar-radio-group" style={{ marginLeft: 4 }}>
                        {[1, 2, 3, 4, 5].map(n => (
                          <label key={n}><input type="radio" name="bmNo" value={n}
                            checked={bookmarkNo === n} onChange={() => loadBookmark(n)} /><span>{n}</span></label>
                        ))}
                      </div>
                      <div style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
                        <button type="button" className="shop-toggle-btn" onClick={doBookmarkApply}
                          title="선택 세트상품에 즐겨찾기 적용">적용</button>
                        <button type="button" className="shop-toggle-btn" onClick={doBookmarkSave}
                          title="현재 즐겨찾기 저장">저장</button>
                      </div>
                    </div>
                    {/* 즐겨찾기 그리드 */}
                    <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                      <DataGrid menuId={MENU_ID} gridId="dw_1_bookmark" columns={bookmarkCols}
                        data={bookmarkData}
                        onCellChange={handleBookmarkChange}
                        emptyMessage="즐겨찾기 없음"
                        excelName="즐겨찾기" />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {/* ═══ rb_2: 분류등록 모드 ═══ */}
        {mode === 'etc' && (
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <DataGrid menuId={MENU_ID} gridId="dw_1_2" columns={SPL_MINOR_COLS}
              data={splMinorCret}
              onCellChange={handleSplMinorChange}
              emptyMessage={searched ? '소분류가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
              excelName="특상소분류" />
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
    </div>
  );
};

export default GoodsAddFctCret;
