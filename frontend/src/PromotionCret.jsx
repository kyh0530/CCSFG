/**
 * 프로모션 등록 (PromotionCret.jsx)
 * PB w_promotion_cret 변환
 *
 * 구조: 좌측 매장 배정 패널 + 우측 프로모션 그리드 (편집)
 * - 프로모션별 매장 배정 (promotion_shop 테이블 연동)
 * - 유형 필터: 전체/증정(G)/묶음(B)/마스터(M) (클라이언트 사이드)
 * - 일자 필터: 프로모션 기간으로 필터링 (클라이언트 사이드)
 * - ID 자동채번: P001~P999 (서버 처리)
 * - PB ue_delete: 신규 추가 행만 삭제 가능 (기존 행은 live_yn='N' 처리)
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import { useAbort, apiFetchRaw } from './fetchUtils';
import InfoTip from './InfoTip';
import PromotionGoodsModal from './PromotionGoodsModal';

const MENU_ID = 'm_promotion_cret';

const dtTimeFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

/* ── 드롭다운 옵션 ── */
const OPT_PMT_ST = [
  { value: 'G', label: '증정' },
  { value: 'B', label: '묶음' },
  { value: 'D', label: '묶음2' },
  { value: 'M', label: '마스터' },
];

/* ── 프로모션 그리드 컬럼 ── */
const COLUMNS = [
  { key: 'pmt_id',             label: 'ID',         width: 65, align: 'center',
    format: (v) => (typeof v === 'string' && v.startsWith('__NEW_')) ? '(자동채번)' : v },
  { key: 'pmt_nm',             label: '프로모션명', width: 180, editable: true },
  { key: 'pmt_st',             label: '유형',       width: 65,  editable: true, type: 'select', options: OPT_PMT_ST },
  { key: 'pmt_fm_dt',          label: '시작일',     width: 120, editable: true, type: 'date' },
  { key: 'pmt_to_dt',          label: '종료일',     width: 120, editable: true, type: 'date' },
  { key: 'pmt_mon_yn',         label: '월', width: 33, align: 'center', type: 'checkbox' },
  { key: 'pmt_tue_yn',         label: '화', width: 33, align: 'center', type: 'checkbox' },
  { key: 'pmt_wed_yn',         label: '수', width: 33, align: 'center', type: 'checkbox' },
  { key: 'pmt_thu_yn',         label: '목', width: 33, align: 'center', type: 'checkbox' },
  { key: 'pmt_fri_yn',         label: '금', width: 33, align: 'center', type: 'checkbox' },
  { key: 'pmt_sat_yn',         label: '토', width: 33, align: 'center', type: 'checkbox' },
  { key: 'pmt_sun_yn',         label: '일', width: 33, align: 'center', type: 'checkbox' },
  { key: 'pmt_fm_tm',          label: '시작시간',   width: 65,  editable: true, align: 'center' },
  { key: 'pmt_to_tm',          label: '종료시간',   width: 65,  editable: true, align: 'center' },
  { key: 'pmt_bundle_qty',     label: '묶음수량',   width: 70,  type: 'num', align: 'right', editable: true, noSum: true },
  { key: 'pmt_bundle_dst_amt', label: '묶음최종금액',   width: 80,  type: 'num', align: 'right', editable: (row) => row.pmt_st === 'B', noSum: true },
  { key: 'pmt_bundle_dc_amt',  label: '묶음할인금액',   width: 80,  type: 'num', align: 'right', editable: (row) => row.pmt_st === 'D', noSum: true },
  { key: 'pmt_cs_yn',          label: '적립', width: 40, align: 'center', type: 'checkbox' },
  { key: 'live_yn',            label: '사용', width: 40, align: 'center', type: 'checkbox' },
  { key: 'sort_no',            label: '순번', width: 50, type: 'num', align: 'right', editable: true, noSum: true },
  { key: 'if_id',              label: 'I/F ID',     width: 80,  editable: true },
  { key: 'memo',               label: '메모',       width: 150, editable: true },
  { key: 'cret_usrid',         label: '등록ID',     width: 75 },
  { key: 'cret_dt',            label: '등록일',     width: 130, align: 'center', format: dtTimeFmt },
  { key: 'mod_usrid',          label: '수정ID',     width: 75 },
  { key: 'mod_dt',             label: '수정일',     width: 130, align: 'center', format: dtTimeFmt },
];

/* ── 매장 배정 패널 컬럼 ── */
const SHOP_COLUMNS = [
  { key: 'use_yn',  label: '배정', width: 50, align: 'center', type: 'checkbox' },
  { key: 'shop_nm', label: '매장명', width: 110 },
  { key: 'shop_id', label: '매장ID', width: 60 },
];

const PromotionCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);
  const uidRef = useRef(0);

  const isShopUser = user?.ccu_st === 'S';

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = useCallback((msg, type = 'info') => {
    setAlertMsg(msg); setAlertType(type);
  }, []);

  /* ── 필터 상태 (클라이언트 사이드 필터) ── */
  const [filterType, setFilterType] = useState('');       // '' = 전체, G, B, M
  const [filterLive, setFilterLive] = useState('Y');     // 'Y' = 사용, 'N' = 미사용, '' = 전체
  const [useDateFilter, setUseDateFilter] = useState(false);
  const [dates, setDates] = useState(getDefaultDates());

  /* ── 데이터 상태 ── */
  const [data, setData] = useState([]);
  const dataRef = useRef([]);
  const [shopData, setShopData] = useState([]);
  const [selectedIdx, setSelectedIdx] = useState(-1);
  const [shopPanelOpen, setShopPanelOpen] = useState(true);

  /* ── 상품 관리 모달 상태 ── */
  const [goodsModal, setGoodsModal] = useState({
    show: false, pmtId: '', pmtNm: '', direction: '', pmtDstUc: 0,
  });

  /* ── 프로모션-매장 매핑 (ref로 관리) ── */
  const pmtShopsRef = useRef({});              // { pmt_id: Set<shop_id> }
  const dirtyPmtShopsRef = useRef(new Set());  // 변경된 pmt_id 집합
  const selectedPmtIdRef = useRef('');

  const filteredRef = useRef([]);

  // dataRef 항상 최신 유지
  useEffect(() => { dataRef.current = data; }, [data]);

  useEffect(() => { return () => { searchCtrlRef.current?.abort(); }; }, []);

  /* ── 상단 브랜드 변경 시 자동 재조회 ── */
  const prevFiltersRef = useRef(filters);
  useEffect(() => {
    const prev = prevFiltersRef.current;
    prevFiltersRef.current = filters;
    if (prev.s_id === filters.s_id) return;
    if (!filters.s_id) return;
    if (!searched) return;
    doSearch();
  }, [filters.s_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── _uid 부여 + 날짜 정리 ── */
  const withUid = (rows) => (rows || []).map(r => ({
    ...r,
    _uid: ++uidRef.current,
    pmt_fm_dt: r.pmt_fm_dt ? String(r.pmt_fm_dt).slice(0, 10) : '',
    pmt_to_dt: r.pmt_to_dt ? String(r.pmt_to_dt).slice(0, 10) : '',
  }));

  /* ── 조회 ── */
  const doSearch = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }

    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };

    setLoading(true);
    try {
      const [rows, shops, pmtShopList] = await Promise.all([
        apiFetchRaw('/api/promotion-cret/list',
          { h_id: filters.h_id, s_id: filters.s_id,
            shop_id: filters.shop_id || 'ALL' }, opts),
        apiFetchRaw('/api/promotion-cret/shop-sel',
          { h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id,
            shop_id: filters.shop_id || 'ALL' }, opts),
        apiFetchRaw('/api/promotion-cret/pmt-shops',
          { h_id: filters.h_id, s_id: filters.s_id }, opts),
      ]);

      setData(withUid(rows));
      setShopData((shops || []).map(s => ({ ...s, use_yn: 'N' })));

      // 프로모션-매장 매핑 구성
      const map = {};
      for (const r of (pmtShopList || [])) {
        if (!map[r.pmt_id]) map[r.pmt_id] = new Set();
        map[r.pmt_id].add(r.shop_id);
      }
      pmtShopsRef.current = map;
      dirtyPmtShopsRef.current = new Set();
      selectedPmtIdRef.current = '';

      setSelectedIdx(-1);
      setSearched(true);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 프로모션 행 선택 → 매장 체크 동기화 (fix #1: 즉시 동기화) ── */
  const handleRowClick = useCallback((row, idx) => {
    setSelectedIdx(idx);
    const pmtId = row?.pmt_id || '';
    selectedPmtIdRef.current = pmtId;
    // pmtShopsRef에서 즉시 읽어서 동기화
    const assigned = pmtShopsRef.current[pmtId] || new Set();
    setShopData(prev => prev.map(s => ({
      ...s, use_yn: assigned.has(s.shop_id) ? 'Y' : 'N',
    })));
  }, []);

  /* ── 매장 체크 변경 (현재 선택 프로모션에 대해) ── */
  const handleShopCell = useCallback((rowIdx, key, value) => {
    const pmtId = selectedPmtIdRef.current;
    if (!pmtId) {
      showMsg('먼저 프로모션 행을 선택하세요.');
      return;
    }
    setShopData(prev => {
      const shopId = prev[rowIdx]?.shop_id;
      if (!shopId) return prev;

      // pmtShopsRef 업데이트
      if (!pmtShopsRef.current[pmtId]) pmtShopsRef.current[pmtId] = new Set();
      if (value === 'Y') {
        pmtShopsRef.current[pmtId].add(shopId);
      } else {
        pmtShopsRef.current[pmtId].delete(shopId);
      }
      dirtyPmtShopsRef.current.add(pmtId);

      const next = [...prev];
      next[rowIdx] = { ...next[rowIdx], [key]: value };
      return next;
    });
  }, [showMsg]);

  /* ── 매장 전체 선택/해제 ── */
  const toggleAllShops = useCallback(() => {
    const pmtId = selectedPmtIdRef.current;
    if (!pmtId) {
      showMsg('먼저 프로모션 행을 선택하세요.');
      return;
    }
    const allChecked = shopData.every(r => r.use_yn === 'Y');
    const newVal = allChecked ? 'N' : 'Y';

    if (!pmtShopsRef.current[pmtId]) pmtShopsRef.current[pmtId] = new Set();
    for (const s of shopData) {
      if (newVal === 'Y') pmtShopsRef.current[pmtId].add(s.shop_id);
      else pmtShopsRef.current[pmtId].delete(s.shop_id);
    }
    dirtyPmtShopsRef.current.add(pmtId);
    setShopData(prev => prev.map(r => ({ ...r, use_yn: newVal })));
  }, [shopData, showMsg]);

  /* ── 클라이언트 사이드 필터링 (PB ue_filter) ── */
  const filteredData = useMemo(() => {
    let result = data;
    if (filterType) {
      result = result.filter(r => r.pmt_st === filterType);
    }
    if (filterLive) {
      result = result.filter(r => (r.live_yn || 'Y') === filterLive);
    }
    if (useDateFilter && dates.fromDate && dates.toDate) {
      result = result.filter(r => {
        const fm = (r.pmt_fm_dt || '').slice(0, 10);
        const to = (r.pmt_to_dt || '').slice(0, 10);
        if (!fm && !to) return true;
        return fm <= dates.toDate && to >= dates.fromDate;
      });
    }
    return result;
  }, [data, filterType, filterLive, useDateFilter, dates]);

  useMemo(() => { filteredRef.current = filteredData; }, [filteredData]);

  /* ── 셀 변경: _uid로 원본 매칭 ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, []);

  /* ── 셀 더블클릭: checkbox/select 일괄 적용 (PB doubleclicked) ── */
  const handleCellDblClick = useCallback((row, rowIdx, col) => {
    if (col.type !== 'checkbox' && col.type !== 'select') return;
    const value = row[col.key];
    const label = col.label || col.key;
    setConfirmDlg({
      show: true,
      message: `[${label}] 컬럼을\n${rowIdx + 1}행부터 마지막 행까지\n동일 값으로 설정하시겠습니까?`,
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        const filtered = filteredRef.current;
        const targetUids = new Set();
        for (let i = rowIdx; i < filtered.length; i++) targetUids.add(filtered[i]._uid);
        setData(prev => prev.map(r =>
          targetUids.has(r._uid) ? { ...r, [col.key]: value, _dirty: true } : r
        ));
      },
    });
  }, []);

  /* ── 신규 행 (PB ue_new) ── */
  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }

    // ID는 서버가 브랜드 전체(h_id+s_id) 기준으로 저장 시 채번한다.
    // 현재 화면 data는 매장 선택 시 그 매장에 배정된 프로모션만 담긴
    // 부분집합이라 여기서 max를 미리 계산하면 실제 채번값과 어긋난다.
    // → 저장 전에는 임시 키만 부여하고 ID 컬럼은 '(자동채번)'으로 표시.
    const uid = ++uidRef.current;
    const newPmtId = `__NEW_${uid}__`;

    const newRow = {
      _uid: uid, _isNew: true, _dirty: true,
      h_id: filters.h_id, s_id: filters.s_id, shop_id: 'ALL',
      pmt_id: newPmtId, pmt_nm: '', pmt_st: '',
      pmt_fm_dt: '', pmt_to_dt: '',
      pmt_mon_yn: 'Y', pmt_tue_yn: 'Y', pmt_wed_yn: 'Y', pmt_thu_yn: 'Y',
      pmt_fri_yn: 'Y', pmt_sat_yn: 'Y', pmt_sun_yn: 'Y',
      pmt_fm_tm: '0000', pmt_to_tm: '2359',
      pmt_andor_st: 'A', pmt_min_amt: 0,
      pmt_bundle_qty: 0, pmt_bundle_dst_amt: 0, pmt_bundle_dc_amt: 0,
      pmt_cs_yn: 'Y', live_yn: 'Y',
      if_id: '', memo: '', info: '', sort_no: 1,
    };
    setData(prev => [...prev, newRow]);

    // 신규 행 선택 + 매장 전체 체크
    selectedPmtIdRef.current = newPmtId;
    // filteredData 기준으로 마지막 행이 될 것이므로, 다음 렌더 후 인덱스 설정
    setTimeout(() => {
      const filtered = filteredRef.current;
      const idx = filtered.findIndex(r => r.pmt_id === newPmtId);
      if (idx >= 0) setSelectedIdx(idx);
    }, 0);

    // 매장 전체 체크
    const allShopIds = new Set(shopData.map(s => s.shop_id));
    pmtShopsRef.current[newPmtId] = allShopIds;
    dirtyPmtShopsRef.current.add(newPmtId);
    setShopData(prev => prev.map(s => ({ ...s, use_yn: 'Y' })));
  };

  /* ── 삭제 (PB ue_delete: 신규 행만 삭제 가능) ── */
  const doDelete = () => {
    const filtered = filteredRef.current || [];
    if (selectedIdx < 0 || selectedIdx >= filtered.length) {
      showMsg('삭제할 행을 선택하세요.');
      return;
    }
    const target = filtered[selectedIdx];

    if (!target._isNew) {
      showMsg('신규 추가한 행만 삭제할 수 있습니다.\n기존 프로모션은 사용여부를 N으로 변경하세요.', 'warning');
      return;
    }

    setData(prev => prev.filter(r => r._uid !== target._uid));
    setSelectedIdx(-1);
  };

  /* ── 저장 (PB ue_save + ue_dw_validation) ── */
  const doSave = () => {
    const dirtyRows = data.filter(r => r._dirty || r._isNew);
    const hasDirtyShops = dirtyPmtShopsRef.current.size > 0;

    if (dirtyRows.length === 0 && !hasDirtyShops) {
      showMsg('수정된 데이터가 없습니다.');
      return;
    }

    // ── 유효성 검사 (PB ue_dw_validation) ──
    for (const r of dirtyRows) {
      if (!(r.pmt_nm || '').trim()) {
        showMsg('프로모션명이 입력되지 않은 항목이 있습니다.', 'warning');
        return;
      }
      if (!r.pmt_st) {
        showMsg('행사 유형이 선택되지 않은 항목이 있습니다.', 'warning');
        return;
      }
      const sortNo = Number(r.sort_no) || 0;
      if (sortNo <= 0) {
        showMsg('순번이 0보다 커야 합니다.', 'warning');
        return;
      }
      if (r.pmt_st === 'B') {
        const qty = Number(r.pmt_bundle_qty) || 0;
        const amt = Number(r.pmt_bundle_dst_amt) || 0;
        if (qty <= 0) {
          showMsg(`[${r.pmt_nm}] 묶음 유형은 묶음수량이 0보다 커야 합니다.`, 'warning');
          return;
        }
        if (amt <= 0) {
          showMsg(`[${r.pmt_nm}] 묶음 유형은 묶음할인액이 0보다 커야 합니다.`, 'warning');
          return;
        }
        if (amt % qty !== 0) {
          showMsg(`[${r.pmt_nm}] 묶음최종금액(${amt})은 묶음수량(${qty})으로 나누어떨어져야 합니다.`, 'warning');
          return;
        }
      }
      if (r.pmt_st === 'D') {
        const qty = Number(r.pmt_bundle_qty) || 0;
        const dcAmt = Number(r.pmt_bundle_dc_amt) || 0;
        if (qty <= 0) {
          showMsg(`[${r.pmt_nm}] 묶음2 유형은 묶음수량이 0보다 커야 합니다.`, 'warning');
          return;
        }
        if (dcAmt <= 0) {
          showMsg(`[${r.pmt_nm}] 묶음2 유형은 묶음할인금액이 0보다 커야 합니다.`, 'warning');
          return;
        }
      }
    }

    // pmt_shops 페이로드 구성
    const pmtShopsPayload = {};
    for (const pmtId of dirtyPmtShopsRef.current) {
      const shopSet = pmtShopsRef.current[pmtId] || new Set();
      pmtShopsPayload[pmtId] = [...shopSet];
    }

    setConfirmDlg({
      show: true,
      message: `프로모션 ${dirtyRows.length}건${hasDirtyShops ? `, 매장배정 ${dirtyPmtShopsRef.current.size}건` : ''}\n저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch(
            `/api/promotion-cret/save?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}`,
            null,
            {
              method: 'POST',
              body: JSON.stringify({ rows: dirtyRows, pmt_shops: pmtShopsPayload }),
            },
          );
          if (!result) return;
          showMsg(`저장 완료: ${result.saved}건`, 'success');
          doSearch();
        } catch (e) { showMsg('저장 오류: ' + e.message, 'error'); }
        finally { setLoading(false); }
      },
    });
  };

  /* ── 선택된 프로모션 행 가져오기 (fix #4: ref 기반으로 stale 방지) ── */
  const getSelectedRow = () => {
    const pmtId = selectedPmtIdRef.current;
    if (!pmtId) return null;
    return dataRef.current.find(r => r.pmt_id === pmtId) || null;
  };

  /* ── 행사 대상 상품 등록 (PB p_3: direction='L') ── */
  const openTargetGoods = () => {
    const row = getSelectedRow();
    if (!row) { showMsg('프로모션을 선택하세요.', 'warning'); return; }
    if (row._isNew) { showMsg('프로모션 저장 후 사용하세요.', 'warning'); return; }
    if (!row.pmt_st) { showMsg('행사 유형이 선택되지 않은 프로모션입니다.', 'warning'); return; }
    // 묶음 유형: 수량/금액 검증
    if (row.pmt_st === 'B') {
      const qty = Number(row.pmt_bundle_qty) || 0;
      const amt = Number(row.pmt_bundle_dst_amt) || 0;
      if (qty === 0 || amt === 0) {
        showMsg('묶음할인은 반드시 수량, 금액을 입력하세요.', 'warning'); return;
      }
    }
    if (row.pmt_st === 'D') {
      const qty = Number(row.pmt_bundle_qty) || 0;
      const dcAmt = Number(row.pmt_bundle_dc_amt) || 0;
      if (qty === 0 || dcAmt === 0) {
        showMsg('묶음2 할인은 반드시 수량, 할인금액을 입력하세요.', 'warning'); return;
      }
    }
    const stLabel = { G: '증정행사', B: '묶음행사', D: '묶음2행사', M: '마스터행사' }[row.pmt_st] || '';
    const dstUc = row.pmt_st === 'B' && Number(row.pmt_bundle_qty) > 0
      ? Number(row.pmt_bundle_dst_amt) / Number(row.pmt_bundle_qty)
      : row.pmt_st === 'D' && Number(row.pmt_bundle_qty) > 0
      ? Number(row.pmt_bundle_dc_amt) / Number(row.pmt_bundle_qty) : 0;
    setGoodsModal({
      show: true, pmtId: row.pmt_id,
      pmtNm: `${row.pmt_nm}(${stLabel})`,
      direction: 'L', pmtDstUc: dstUc,
    });
  };

  /* ── 증정 상품 등록 (PB p_2: direction='R', 증정행사만) (fix #4) ── */
  const openGiftGoods = () => {
    const row = getSelectedRow();
    if (!row) { showMsg('프로모션을 선택하세요.', 'warning'); return; }
    if (row._isNew) { showMsg('프로모션 저장 후 사용하세요.', 'warning'); return; }
    if (row.pmt_st !== 'G') {
      showMsg('증정행사만 증정 상품 등록이 가능합니다.', 'warning'); return;
    }
    setGoodsModal({
      show: true, pmtId: row.pmt_id,
      pmtNm: `${row.pmt_nm}(증정행사)`,
      direction: 'R', pmtDstUc: 0,
    });
  };

  /* ── 도움말 텍스트 (InfoTip 마크업) ── */
  const HELP_TEXT =
    '[프로모션 4가지 유형]\n' +
    '▸ {#4ade80}**증정행사(G)**{/}: 수량 조건 충족 시 **상품을 증정**\n' +
    '▸ {#60a5fa}**마스터행사(M)**{/}: 지정한 기간 동안 **상품명, 상품단가를 변경**\n' +
    '   → 할인처리가 아닌 {#fbbf24}마스터 변경{/}으로 판매됨\n' +
    '▸ {#f87171}**묶음행사(B)**{/}: 수량 조건 충족 시 **최종금액으로 판매**\n' +
    '   → 입력값은 {#fbbf24}묶음최종금액{/} (판매가)\n' +
    '   예) 3개 묶음 → 10,000원에 판매\n' +
    '▸ {#fb923c}**묶음2행사(D)**{/}: 수량 조건 충족 시 **금액만큼 할인**\n' +
    '   → 입력값은 {#fbbf24}묶음할인금액{/} (차감액)\n' +
    '   예) 3개 묶음 → 1,000원 할인\n' +
    '   ※ 묶음/묶음2 모두 단품할인으로 적용되어\n' +
    '      {#fbbf24}다른 단품할인과 중복 불가{/}\n' +
    '\n' +
    '[묶음 vs 묶음2 차이점]\n' +
    '▸ {#f87171}묶음(B){/}: **최종 판매가**를 직접 지정\n' +
    '   → 원가가 변동되어도 판매가 고정\n' +
    '▸ {#fb923c}묶음2(D){/}: **할인 금액**을 지정\n' +
    '   → 원가가 변동되면 판매가도 함께 변동\n' +
    '   → 정상가 - 할인금액 = 판매가\n' +
    '\n' +
    '[필수 입력 필드]\n' +
    '▸ **묶음 수량**: 묶음/묶음2 충족 수량\n' +
    '   증정행사에서는 {#60a5fa}증정 충족수량{/}으로 사용\n' +
    '▸ **묶음최종금액(B 전용)**: 조건 달성 시 **실판매금액**\n' +
    '   증정행사에서는 {#60a5fa}증정품 수량{/}을 입력\n' +
    '▸ **묶음할인금액(D 전용)**: 조건 달성 시 **차감금액**\n' +
    '\n' +
    '[순서 주의사항]\n' +
    '▸ **순번은 반드시 입력** 필요\n' +
    '▸ 동일 상품이 여러 프로모션에 등록된 경우\n' +
    '   → {#4ade80}순번이 작은 프로모션{/}에만 적용\n' +
    '▸ ⚠ {#f87171}하나의 프로모션만 적용{/}되므로 주의';

  const onButton = (action) => {
    if (action === 'new') doNew();
    if (action === 'search') doSearch();
    if (action === 'delete') doDelete();
    if (action === 'save') doSave();
    if (action === 'close') onClose?.();
  };

  const shopPanelWidth = shopPanelOpen ? 210 : 40;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* ── 툴바 (2줄 레이아웃) ── */}
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: true, search: true, delete: true, save: true, close: true }}
          onButton={onButton}
        >
          {/* 2열: 행사 유형 라디오 + 일자 필터 + 상품 버튼 */}
          <div className="toolbar-radio-group">
            <span className="filter-label">행사유형</span>
            {[
              { value: '', label: '전체' },
              { value: 'G', label: '증정' },
              { value: 'B', label: '묶음' },
              { value: 'D', label: '묶음2' },
              { value: 'M', label: '마스터' },
            ].map(opt => (
              <label key={opt.value}>
                <input type="radio" name="pmtStFilter"
                  checked={filterType === opt.value}
                  onChange={() => setFilterType(opt.value)} />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
          <div className="toolbar-radio-group">
            <span className="filter-label">사용여부</span>
            {[
              { value: 'Y', label: '사용' },
              { value: 'N', label: '미사용' },
              { value: '', label: '전체' },
            ].map(opt => (
              <label key={opt.value}>
                <input type="radio" name="liveFilter"
                  checked={filterLive === opt.value}
                  onChange={() => setFilterLive(opt.value)} />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
          <div className="toolbar-date" style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'nowrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3, whiteSpace: 'nowrap', flexShrink: 0 }}>
              <input type="checkbox" checked={useDateFilter}
                onChange={e => setUseDateFilter(e.target.checked)} />
              <span>일자검색</span>
            </label>
            <div style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0, opacity: useDateFilter ? 1 : 0.4, pointerEvents: useDateFilter ? 'auto' : 'none' }}>
              <DateRangePicker
                fromDate={dates.fromDate} toDate={dates.toDate}
                onChange={setDates} label="" />
            </div>
          </div>
        </PageToolbar>
      </div>

      {/* ── 3열: 상품 관리 버튼 바 ── */}
      <div style={{
        padding: '3px 12px', borderBottom: '1px solid #e0e0e0',
        display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0, background: '#f8f9fa',
      }}>
        <button type="button" className="toolbar-btn search" onClick={openTargetGoods}>행사대상 상품</button>
        <button type="button" className="toolbar-btn delete" onClick={openGiftGoods}>증정 상품</button>
        <span style={{ display: 'inline-flex', alignItems: 'center', fontSize: 11, color: '#6b7280', marginLeft: 6 }}>
          도움말<InfoTip text={HELP_TEXT} width={420} />
        </span>
      </div>

      {/* ── 본문: 좌측 매장 배정 + 우측 그리드 ── */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden', gap: 4 }}>
        {/* ── 좌측: 매장 배정 패널 (매장 사용자에게는 숨김) ── */}
        {!isShopUser && (
          <div style={{
            width: shopPanelWidth, minWidth: shopPanelWidth, maxWidth: shopPanelWidth,
            transition: 'width 0.2s', borderRight: '1px solid #ddd',
            display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#fafafa',
          }}>
            <div style={{
              height: 30, display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer', borderBottom: '1px solid #ddd', fontSize: 12, fontWeight: 700,
              background: '#e8eaf6', userSelect: 'none',
            }}
              onClick={() => setShopPanelOpen(prev => !prev)}
              title={shopPanelOpen ? '매장 패널 접기' : '매장 패널 펼치기'}>
              {shopPanelOpen ? '◀ 매장 배정' : '▶'}
            </div>
            {shopPanelOpen && (
              <>
                <div style={{ padding: '4px 6px', borderBottom: '1px solid #eee', display: 'flex', gap: 4 }}>
                  <button type="button" className="shop-toggle-btn" onClick={toggleAllShops}>전체 선택/해제</button>
                </div>
                <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                  <DataGrid menuId={MENU_ID} gridId="dw_shop_sel" columns={SHOP_COLUMNS}
                    data={shopData}
                    onCellChange={handleShopCell}
                    emptyMessage={searched ? '매장 없음' : '조회하세요'} />
                </div>
              </>
            )}
          </div>
        )}

        {/* ── 우측: 프로모션 그리드 ── */}
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid menuId={MENU_ID} gridId="dw_1" columns={COLUMNS}
            data={filteredData}
            onCellChange={handleCellChange}
            onCellDblClick={handleCellDblClick}
            onRowClick={handleRowClick}
            showFooter
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
            excelName="프로모션등록"
            cancelField="live_yn"
          />
        </div>
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog
        show={!!alertMsg}
        message={alertMsg}
        type={alertType}
        onClose={() => setAlertMsg('')}
      />

      {/* ── 프로모션 상품 관리 모달 ── */}
      <PromotionGoodsModal
        show={goodsModal.show}
        h_id={filters.h_id}
        s_id={filters.s_id}
        shop_id={filters.shop_id}
        pmtId={goodsModal.pmtId}
        pmtNm={goodsModal.pmtNm}
        direction={goodsModal.direction}
        pmtDstUc={goodsModal.pmtDstUc}
        onClose={() => setGoodsModal(prev => ({ ...prev, show: false }))}
      />
    </div>
  );
};

export default PromotionCret;
