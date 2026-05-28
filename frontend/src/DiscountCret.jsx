/**
 * 할인 등록 (DiscountCret.jsx)
 * PB w_discount_cret 변환
 *
 * Tab1 (할인 마스터) – discount 테이블 CRUD
 * Tab2 (할인 상품)   – discount_goods 테이블 CRUD (Tab1에서 행 선택 후 진입)
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import ClearableInput, { INPUT_STYLE as inputStyle } from './ClearableInput';

const MENU_ID = 'm_discount_cret';

/* ── 공통 옵션 ── */
const OPT_DSTG_ST = [
  { value: 'P', label: '상속' },
  { value: 'R', label: '비율' },
  { value: 'C', label: '금액' },
  { value: 'N', label: '비율미정' },
  { value: 'X', label: '금액미정' },
];

const OPT_DST_EXT = [
  { value: 'Y', label: '할인' },
  { value: 'N', label: '할증' },
];
const OPT_DST_ST = [
  { value: 'R', label: '비율' },
  { value: 'C', label: '금액' },
  { value: 'X', label: '비율(미정)' },
  { value: 'N', label: '금액(미정)' },
];
const OPT_TRD_ST = [
  { value: 'N', label: '사용안함' },
  { value: 'Y', label: '버림' },
  { value: 'U', label: '올림' },
  { value: 'R', label: '반올림' },
];
const OPT_APL_AMT = [
  { value: 'N', label: '미지정' },
  { value: 'R', label: '순판매' },
  { value: 'S', label: '실판매' },
  { value: 'T', label: '공급가' },
  { value: 'A', label: 'VAT포함' },
  { value: 'B', label: '판매금액' },
  { value: 'G', label: '결제금액' },
  { value: 'P', label: '결제잔액' },
];
const OPT_GD_ST = [
  { value: 'N', label: '사용안함' },
  { value: 'Y', label: '등록상품할인' },
  { value: 'R', label: '등록상품제외' },
];
const OPT_OTD_ST = [
  { value: 'N',     label: '사용안함' },
  { value: 'SUSER', label: '직원할인' },
  { value: 'Y',     label: '연동할인' },
];
const OPT_BS_ST = [
  { value: 'N', label: '공용사용' },
  { value: 'M', label: '단품사용' },
  { value: 'Y', label: '주문사용' },
];

/* ── 셀 스타일 ── */
const selectStyle = {
  height: 26, fontSize: 12, border: '1px solid #ccc',
  borderRadius: 3, padding: '0 4px', maxWidth: 130,
};

/* ── Tab2: 좌측 상품 전체 목록 컬럼 (dw_2_ts) ── */
const ALL_GOODS_COLUMNS = [
  { key: 'gd_id',      label: '상품ID',  width: 80 },
  { key: 'gd_nm',      label: '상품명',  width: 160 },
  { key: 'gd_barcode', label: '바코드',  width: 100 },
  { key: 'gd_uc',      label: '단가',    width: 70, type: 'num', noSum: true },
];

/* ── Tab2: 우하단 할인 상품 컬럼 (dw_2) ── */
const GOODS_COLUMNS = [
  { key: 'dst_id',     label: '할인ID',  width: 70 },
  { key: 'gd_id',      label: '상품ID',  width: 100, editable: true },
  { key: 'gd_nm',      label: '상품명',  width: 200 },
  { key: 'dstg_st',    label: '유형',    width: 85,  type: 'select', editable: true, options: OPT_DSTG_ST },
  { key: 'dstg_per',   label: '할인율(%)', width: 75, type: 'num', editable: (r) => r.dstg_st === 'R', noSum: true },
  { key: 'dstg_amt',   label: '할인액',  width: 80,  type: 'num', editable: (r) => r.dstg_st === 'C', noSum: true },
  { key: 'live_yn',    label: '사용',    width: 50, type: 'checkbox', align: 'center' },
  { key: 'sort_no',    label: '순서',    width: 55, type: 'num', editable: true, noSum: true },
  { key: 'if_id',      label: 'IF ID',   width: 90,  editable: true },
  { key: 'memo',       label: 'Memo',    width: 180, editable: true },
  { key: 'cret_usrid', label: '등록ID',  width: 75 },
  { key: 'cret_dt',    label: '등록일',  width: 130 },
  { key: 'mod_usrid',  label: '수정ID',  width: 75 },
  { key: 'mod_dt',     label: '수정일',  width: 130 },
];


export default function DiscountCret({ user, onClose }) {
  const { apiFetch } = useAbort();

  /* ── 공통 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [activeTab, setActiveTab] = useState('master');
  const [liveOnly,  setLiveOnly]  = useState(false);
  const [selDstmrId, setSelDstmrId] = useState('');  // 소분류 필터
  const [minorList, setMinorList] = useState([]);     // 소분류 드롭다운 목록

  /* ── Tab1 상태 ── */
  const [data,     setData]     = useState([]);
  const [loading,  setLoading]  = useState(false);
  const [searched, setSearched] = useState(false);
  const [selRow,   setSelRow]   = useState(null);
  const filteredRef = useRef([]);

  /* ── Tab2 상태 ── */
  const [goodsData,     setGoodsData]     = useState([]);
  const [goodsLoading,  setGoodsLoading]  = useState(false);
  const [goodsSearched, setGoodsSearched] = useState(false);
  const [selGoodsRow,   setSelGoodsRow]   = useState(null);
  const goodsFilteredRef = useRef([]);

  /* ── Tab2: 좌측 상품 전체 목록 (dw_2_ts) ── */
  const [allGoods,      setAllGoods]      = useState([]);
  const [goodsSearch,   setGoodsSearch]   = useState({ gd_nm: '', barcode: '' });
  const [goodsPanelOpen, setGoodsPanelOpen] = useState(true);
  const [selectedGdIds, setSelectedGdIds] = useState(new Set());
  const [dragOver, setDragOver] = useState(false);
  const dragSelRef = useRef({ active: false, startIdx: -1 });
  const lastGdIdx = useRef(-1);
  const filteredAllGoodsRef = useRef([]);

  useEffect(() => {
    const onUp = () => { dragSelRef.current.active = false; };
    window.addEventListener('mouseup', onUp);
    return () => window.removeEventListener('mouseup', onUp);
  }, []);

  /* ── 다이얼로그 ── */
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: undefined, onOk: null });
  const [alertMsg,   setAlertMsg]   = useState('');
  const [alertType,  setAlertType]  = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const uidRef = useRef(0);

  /* ── Tab1 컬럼 (dstmr_id 드롭다운은 minorList 기반 동적 생성) ── */
  const MASTER_COLUMNS = useMemo(() => {
    const minorOpts = [{ value: '', label: '(전체)' }, ...minorList.map(m => ({ value: m.dstmr_id, label: m.dstmr_nm }))];
    return [
      { key: 'dst_id',        label: '할인ID',    width: 70 },
      { key: 'dst_nm',        label: '할인명',    width: 160, editable: true },
      { key: 'dst_prt_nm',    label: '인쇄명',    width: 160, editable: true },
      { key: 'dstmr_id',      label: '소분류',    width: 110, type: 'select', editable: true, options: minorOpts },
      { key: 'dst_ext_yn',    label: '할인/할증', width: 70,  type: 'select', editable: true, options: OPT_DST_EXT },
      { key: 'dst_st',        label: '유형',      width: 90,  type: 'select', editable: true, options: OPT_DST_ST },
      { key: 'dst_per',       label: '할인율(%)', width: 75,  type: 'num', editable: (r) => r.dst_st === 'R', noSum: true },
      { key: 'dst_amt',       label: '할인액',    width: 80,  type: 'num', editable: (r) => r.dst_st === 'C', noSum: true },
      { key: 'dst_trd_st',    label: '버림방식',  width: 75,  type: 'select', editable: true, options: OPT_TRD_ST },
      { key: 'dst_trd_amt',   label: '버림단위',  width: 70,  type: 'num', editable: true, noSum: true },
      { key: 'dst_apl_amt_st',label: '적용금액',  width: 85,  type: 'select', editable: true, options: OPT_APL_AMT },
      { key: 'dst_min_amt',   label: '최소금액',  width: 80,  type: 'num', editable: true, noSum: true },
      { key: 'dst_max_amt',   label: '최대금액',  width: 80,  type: 'num', editable: true, noSum: true },
      { key: 'dst_auto_yn',   label: '자동적용',  width: 65,  type: 'checkbox', align: 'center' },
      { key: 'dst_gd_st',     label: '상품적용',  width: 100, type: 'select', editable: true, options: OPT_GD_ST },
      { key: 'dst_otd_st',    label: '기타할인',  width: 85,  type: 'select', editable: true, options: OPT_OTD_ST },
      { key: 'dst_ovp_yn',    label: '중복가능',  width: 65,  type: 'checkbox', align: 'center' },
      { key: 'dst_mt_yn',     label: '다중',      width: 55,  type: 'checkbox', align: 'center' },
      { key: 'dst_bs_st',     label: '사용구분',  width: 85,  type: 'select', editable: true, options: OPT_BS_ST },
      { key: 'dst_fm_dt',     label: '시작일',    width: 100, editable: true },
      { key: 'dst_to_dt',     label: '종료일',    width: 100, editable: true },
      { key: 'dst_fm_tm',     label: '시작시간',  width: 75,  editable: true },
      { key: 'dst_to_tm',     label: '종료시간',  width: 75,  editable: true },
      { key: 'dst_wkd_yn',    label: '평일',      width: 50,  type: 'checkbox', align: 'center' },
      { key: 'dst_mon_yn',    label: '월',        width: 45,  type: 'checkbox', align: 'center' },
      { key: 'dst_tue_yn',    label: '화',        width: 45,  type: 'checkbox', align: 'center' },
      { key: 'dst_wed_yn',    label: '수',        width: 45,  type: 'checkbox', align: 'center' },
      { key: 'dst_thu_yn',    label: '목',        width: 45,  type: 'checkbox', align: 'center' },
      { key: 'dst_fri_yn',    label: '금',        width: 45,  type: 'checkbox', align: 'center' },
      { key: 'dst_sat_yn',    label: '토',        width: 45,  type: 'checkbox', align: 'center' },
      { key: 'dst_sun_yn',    label: '일',        width: 45,  type: 'checkbox', align: 'center' },
      { key: 'dst_hday_yn',   label: '휴일',      width: 50,  type: 'checkbox', align: 'center' },
      { key: 'dst_dp_yn',     label: '진열',      width: 50,  type: 'checkbox', align: 'center' },
      { key: 'dst_pps_yn',    label: '원인입력',  width: 65,  type: 'checkbox', align: 'center' },
      { key: 'dst_qty_yn',    label: '수량연계',  width: 65,  type: 'checkbox', align: 'center' },
      { key: 'live_yn',       label: '사용',      width: 50,  type: 'checkbox', align: 'center' },
      { key: 'sort_no',       label: '순서',      width: 55,  type: 'num', editable: true, noSum: true },
      { key: 'if_id',         label: 'IF ID',     width: 90,  editable: true },
      { key: 'memo',          label: 'Memo',      width: 180, editable: true },
      { key: 'cret_usrid',    label: '등록ID',    width: 75 },
      { key: 'cret_dt',       label: '등록일',    width: 130 },
      { key: 'mod_usrid',     label: '수정ID',    width: 75 },
      { key: 'mod_dt',        label: '수정일',    width: 130 },
    ];
  }, [minorList]);

  /* ── 소분류 로드 ── */
  const loadMinorList = useCallback(async (h_id, s_id, shop_id) => {
    if (!h_id || !s_id) { setMinorList([]); return; }
    try {
      const result = await apiFetch('/api/discount-cret/minor-list', { h_id, s_id, shop_id: shop_id || 'ALL' });
      setMinorList(result || []);
    } catch {
      setMinorList([]);
    }
  }, [apiFetch]);

  // 브랜드/매장 변경 시 소분류 재로드
  useEffect(() => {
    if (filters.s_id) loadMinorList(filters.h_id, filters.s_id, filters.shop_id);
    else setMinorList([]);
  }, [filters.h_id, filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Tab1: 조회 ── */
  const doSearchMaster = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const result = await apiFetch('/api/discount-cret/list', {
        h_id: filters.h_id, s_id: filters.s_id,
        shop_id: filters.shop_id || 'ALL',
        live_yn:  liveOnly ? 'Y' : 'N',
        dstmr_id: selDstmrId,
      });
      if (!result) return;
      setData((result || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      setSearched(true);
      setSelRow(null);
    } catch (e) {
      showMsg('할인 조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, filters, liveOnly, selDstmrId]);

  /* ── Tab2: 조회 ── */
  const doSearchGoods = useCallback(async (dst_id) => {
    if (!dst_id) return;
    setGoodsLoading(true);
    try {
      const result = await apiFetch('/api/discount-cret/goods', {
        h_id: filters.h_id, s_id: filters.s_id,
        shop_id: filters.shop_id || 'ALL',
        dst_id, live_yn: liveOnly ? 'Y' : 'N',
      });
      if (!result) return;
      setGoodsData((result || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      setGoodsSearched(true);
      setSelGoodsRow(null);
    } catch (e) {
      showMsg('할인 상품 조회 오류: ' + e.message, 'error');
    } finally {
      setGoodsLoading(false);
    }
  }, [apiFetch, filters, liveOnly]);

  /* ── Tab2: 상품 전체 목록 로드 (apiFetchRaw로 분리 — apiFetch와 abort 충돌 방지) ── */
  const goodsAllCtrlRef = useRef(null);
  useEffect(() => () => { goodsAllCtrlRef.current?.abort(); }, []);
  const loadAllGoods = useCallback(async () => {
    if (!filters.s_id) return;
    goodsAllCtrlRef.current?.abort();
    const ctrl = new AbortController();
    goodsAllCtrlRef.current = ctrl;
    try {
      const result = await apiFetchRaw('/api/discount-cret/goods-all', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
      }, { signal: ctrl.signal });
      setAllGoods(result || []);
    } catch (e) {
      if (e.name !== 'AbortError') { console.error('goods-all 조회 실패:', e); setAllGoods([]); }
    }
  }, [filters]);

  /* ── 탭 전환 ── */
  const handleTabChange = useCallback((tab) => {
    setActiveTab(tab);
    if (tab === 'goods') {
      loadAllGoods();
      if (selRow) doSearchGoods(selRow.dst_id);
    }
  }, [selRow, doSearchGoods, loadAllGoods]);

  filteredRef.current      = data;
  goodsFilteredRef.current = goodsData;

  /* ── Tab1: 셀 변경 ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;

    const patch = { [key]: value, _dirty: true };
    // 유형 변경 시 비활성 필드 0으로 초기화
    if (key === 'dst_st') {
      if (value === 'R')                    patch.dst_amt = 0;
      if (value === 'C')                    patch.dst_per = 0;
      if (value === 'X' || value === 'N')   { patch.dst_per = 0; patch.dst_amt = 0; }
    }

    setData(prev => prev.map(r => r._uid === target._uid ? { ...r, ...patch } : r));
  }, []);

  /* ── Tab2: 셀 변경 ── */
  const handleGoodsCellChange = useCallback((rowIdx, key, value) => {
    const target = goodsFilteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;

    const patch = { [key]: value, _dirty: true };
    if (key === 'dstg_st') {
      if (value === 'R' || value === 'P')                patch.dstg_amt = 0;
      if (value === 'C')                                  patch.dstg_per = 0;
      if (value === 'X' || value === 'N')                { patch.dstg_per = 0; patch.dstg_amt = 0; }
    }
    setGoodsData(prev => prev.map(r => r._uid === target._uid ? { ...r, ...patch } : r));
  }, []);

  /* ── Tab1: 더블클릭 일괄 적용 (PB doubleclicked) ── */
  const handleCellDblClick = useCallback((row, rowIdx, col) => {
    if (col.type !== 'checkbox' && col.type !== 'select') return;
    const value = row[col.key];
    setConfirmDlg({
      show: true,
      message: `[${col.label}] 컬럼을\n${rowIdx + 1}행부터 마지막 행까지\n동일 값으로 설정하시겠습니까?`,
      onOk: () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        const uids = new Set(filteredRef.current.slice(rowIdx).map(r => r._uid));
        setData(prev => prev.map(r => uids.has(r._uid) ? { ...r, [col.key]: value, _dirty: true } : r));
      },
    });
  }, []);

  /* ── 신규 ── */
  const doNew = useCallback(() => {
    if (activeTab === 'master') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
      const newRow = {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
        dst_id: '', dst_nm: '', dst_prt_nm: '', dstmr_id: '',
        dst_ext_yn: 'Y', dst_st: 'R', dst_per: 0, dst_amt: 0,
        dst_trd_st: 'N', dst_trd_amt: 0, dst_qty_yn: 'N',
        dst_apl_amt_st: 'R', dst_min_amt: 0, dst_max_amt: 0,
        dst_pps_yn: 'N', dst_dp_yn: 'Y', dst_auto_yn: 'N',
        dst_gd_st: 'N', dst_otd_st: 'N', dst_ovp_yn: 'Y', dst_mt_yn: 'Y', dst_bs_st: 'N',
        dst_fm_dt: '2000-01-01', dst_to_dt: '2099-01-01',
        dst_fm_tm: '0000', dst_to_tm: '2359',
        dst_wkd_yn: 'Y', dst_mon_yn: 'Y', dst_tue_yn: 'Y', dst_wed_yn: 'Y',
        dst_thu_yn: 'Y', dst_fri_yn: 'Y', dst_sat_yn: 'Y', dst_sun_yn: 'Y', dst_hday_yn: 'Y',
        live_yn: 'Y', sort_no: 0, if_id: '', memo: '',
        _uid: ++uidRef.current, _is_new: true,
      };
      setData(prev => [newRow, ...prev]);
      setSearched(true);
    } else {
      // Tab2: 선택된 할인에 상품 신규 추가
      if (!selRow) { showMsg('할인 마스터 탭에서 할인을 선택 후 진입하세요.', 'warning'); return; }
      const newRow = {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
        dst_id: selRow.dst_id, gd_id: '', gd_nm: '',
        dstg_st: 'P', dstg_per: 0, dstg_amt: 0,
        live_yn: 'Y', sort_no: 0, if_id: '', memo: '',
        _uid: ++uidRef.current, _is_new: true,
      };
      setGoodsData(prev => [newRow, ...prev]);
      setGoodsSearched(true);
    }
  }, [activeTab, filters, selRow]);

  /* ── 삭제 ── */
  const doDelete = useCallback(() => {
    if (activeTab === 'master') {
      if (!selRow) { showMsg('삭제할 행을 선택하세요.', 'warning'); return; }
      if (selRow._is_new) {
        setData(prev => prev.filter(r => r._uid !== selRow._uid));
        setSelRow(null);
        return;
      }
      setConfirmDlg({
        show: true, type: 'error',
        message: `할인 [${selRow.dst_id}] ${selRow.dst_nm}을(를) 삭제하시겠습니까?`,
        onOk: async () => {
          setConfirmDlg(p => ({ ...p, show: false }));
          setLoading('삭제 중입니다. 잠시만 기다려주세요...');
          try {
            await apiFetch('/api/discount-cret/delete', null, {
              method: 'POST',
              body: JSON.stringify({
                h_id: filters.h_id, s_id: filters.s_id,
                shop_id: filters.shop_id || 'ALL', dst_id: selRow.dst_id,
              }),
            });
            showMsg('삭제 완료', 'success');
            doSearchMaster();
          } catch (e) {
            showMsg('삭제 오류: ' + e.message, 'error');
          } finally {
            setLoading(false);
          }
        },
      });
    } else {
      if (!selGoodsRow) { showMsg('삭제할 행을 선택하세요.', 'warning'); return; }
      if (selGoodsRow._is_new) {
        setGoodsData(prev => prev.filter(r => r._uid !== selGoodsRow._uid));
        setSelGoodsRow(null);
        return;
      }
      setConfirmDlg({
        show: true, type: 'error',
        message: `상품 [${selGoodsRow.gd_id}] ${selGoodsRow.gd_nm}을(를) 삭제하시겠습니까?`,
        onOk: async () => {
          setConfirmDlg(p => ({ ...p, show: false }));
          setGoodsLoading(true);
          try {
            await apiFetch('/api/discount-cret/goods/delete', null, {
              method: 'POST',
              body: JSON.stringify({
                h_id: filters.h_id, s_id: filters.s_id,
                shop_id: filters.shop_id || 'ALL',
                dst_id: selGoodsRow.dst_id, gd_id: selGoodsRow.gd_id,
              }),
            });
            showMsg('삭제 완료', 'success');
            doSearchGoods(selRow?.dst_id || selGoodsRow.dst_id);
          } catch (e) {
            showMsg('삭제 오류: ' + e.message, 'error');
          } finally {
            setGoodsLoading(false);
          }
        },
      });
    }
  }, [activeTab, selRow, selGoodsRow, filters, apiFetch, doSearchMaster, doSearchGoods]);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    if (activeTab === 'master') {
      const dirty = data.filter(r => r._is_new || r._dirty);
      if (!dirty.length) { showMsg('저장할 변경 사항이 없습니다.', 'warning'); return; }

      // 유효성 검사
      for (const r of dirty) {
        if (!r.dst_nm?.trim()) { showMsg('할인명을 입력하세요.', 'warning'); return; }
        if (!r.dstmr_id?.trim()) { showMsg('소분류를 선택하세요.', 'warning'); return; }
        if (r.dst_otd_st === 'SUSER' && r.dst_bs_st !== 'Y') {
          showMsg('직원할인(SUSER)은 사용구분을 "주문사용(Y)"으로 설정해야 합니다.', 'warning');
          return;
        }
      }

      setConfirmDlg({
        show: true, message: `${dirty.length}건을 저장하시겠습니까?`,
        onOk: async () => {
          setConfirmDlg(p => ({ ...p, show: false }));
          setLoading('저장 중입니다. 잠시만 기다려주세요...');
          try {
            const rows = dirty.map(({ _uid, _dirty, ...rest }) => rest);
            const result = await apiFetch('/api/discount-cret/save', null, {
              method: 'POST',
              body: JSON.stringify({
                rows,
                h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
              }),
            });
            if (!result) return;
            showMsg(`${result.saved}건 저장 완료`, 'success');
            doSearchMaster();
          } catch (e) {
            showMsg('저장 오류: ' + e.message, 'error');
          } finally {
            setLoading(false);
          }
        },
      });
    } else {
      const dirty = goodsData.filter(r => r._is_new || r._dirty);
      if (!dirty.length) { showMsg('저장할 변경 사항이 없습니다.', 'warning'); return; }
      for (const r of dirty) {
        if (!r.gd_id?.trim()) { showMsg('상품 ID를 입력하세요.', 'warning'); return; }
        if (!r.dst_id?.trim()) { showMsg('할인 ID가 없습니다.', 'warning'); return; }
      }
      setConfirmDlg({
        show: true, message: `${dirty.length}건을 저장하시겠습니까?`,
        onOk: async () => {
          setConfirmDlg(p => ({ ...p, show: false }));
          setGoodsLoading(true);
          try {
            const rows = dirty.map(({ _uid, _dirty, ...rest }) => rest);
            const result = await apiFetch('/api/discount-cret/goods/save', null, {
              method: 'POST',
              body: JSON.stringify({
                rows,
                h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
              }),
            });
            if (!result) return;
            showMsg(`${result.saved}건 저장 완료`, 'success');
            doSearchGoods(selRow?.dst_id || dirty[0]?.dst_id);
          } catch (e) {
            showMsg('저장 오류: ' + e.message, 'error');
          } finally {
            setGoodsLoading(false);
          }
        },
      });
    }
  }, [activeTab, data, goodsData, filters, apiFetch, doSearchMaster, doSearchGoods, selRow]);

  /* ── 조회 통합 ── */
  const doSearch = useCallback(() => {
    if (activeTab === 'master') doSearchMaster();
    else {
      loadAllGoods();
      if (selRow) doSearchGoods(selRow.dst_id);
      else showMsg('할인 마스터 탭에서 할인을 선택 후 진입하세요.', 'warning');
    }
  }, [activeTab, selRow, doSearchMaster, doSearchGoods, loadAllGoods]);

  /* ── 버튼 핸들러 ── */
  const handleButton = useCallback((action) => {
    if (action === 'new')    doNew();
    if (action === 'search') doSearch();
    if (action === 'delete') doDelete();
    if (action === 'save')   doSave();
    if (action === 'close')  onClose();
  }, [doNew, doSearch, doDelete, doSave, onClose]);

  /* ── Tab1 행 클릭: Tab2 연동 ── */
  const handleRowClick = useCallback((row) => {
    setSelRow(row);
  }, []);

  const handleGoodsRowClick = useCallback((row) => {
    setSelGoodsRow(row);
  }, []);

  /* ── Tab2: 좌측 상품 필터링 (PB dw_2_ts ue_filter) ── */
  const filteredAllGoods = useMemo(() => {
    let list = allGoods;
    // 이미 등록된 상품 제외
    const registeredIds = new Set(goodsData.map(r => r.gd_id));
    list = list.filter(g => !registeredIds.has(g.gd_id));
    // 상품명 검색
    if (goodsSearch.gd_nm.trim()) {
      const kw = goodsSearch.gd_nm.trim().toUpperCase();
      list = list.filter(g => (g.gd_nm || '').toUpperCase().includes(kw));
    }
    // 바코드 검색
    if (goodsSearch.barcode.trim()) {
      const kw = goodsSearch.barcode.trim().toUpperCase();
      list = list.filter(g => (g.gd_barcode || '').toUpperCase().includes(kw));
    }
    return list;
  }, [allGoods, goodsData, goodsSearch]);
  filteredAllGoodsRef.current = filteredAllGoods;

  /* ── Tab2: ID 목록으로 상품 추가 (공통) ── */
  const addGoodsByIds = useCallback((ids) => {
    if (!selRow) { showMsg('할인 마스터를 먼저 선택하세요.', 'warning'); return; }
    const idSet = new Set(ids);
    const newRows = [];
    for (const gd of filteredAllGoodsRef.current) {
      if (!idSet.has(gd.gd_id)) continue;
      newRows.push({
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
        dst_id: selRow.dst_id, gd_id: gd.gd_id, gd_nm: gd.gd_nm,
        dstg_st: 'P', dstg_per: 0, dstg_amt: 0,
        live_yn: 'Y', sort_no: 0, if_id: '', memo: '',
        _uid: ++uidRef.current, _is_new: true,
      });
    }
    if (!newRows.length) return;
    setGoodsData(prev => [...prev, ...newRows]);
    setSelectedGdIds(new Set());
    setGoodsSearched(true);
  }, [selRow, filters]);

  /* ── Tab2: 좌측 행 드래그 선택 + HTML5 드래그 (Shift/Ctrl 지원) ── */
  const goodsRowProps = useCallback((row, ri) => {
    const isSelected = selectedGdIds.has(row.gd_id);
    return {
      draggable: isSelected,
      onMouseDown: (e) => {
        if (isSelected) return; // 이미 선택 → HTML5 드래그 허용
        e.preventDefault();
        if (e.shiftKey && lastGdIdx.current >= 0) {
          const [from, to] = lastGdIdx.current < ri ? [lastGdIdx.current, ri] : [ri, lastGdIdx.current];
          const ids = new Set();
          for (let i = from; i <= to; i++) {
            const g = filteredAllGoodsRef.current[i];
            if (g) ids.add(g.gd_id);
          }
          setSelectedGdIds(ids);
        } else if (e.ctrlKey || e.metaKey) {
          setSelectedGdIds(prev => {
            const next = new Set(prev);
            next.has(row.gd_id) ? next.delete(row.gd_id) : next.add(row.gd_id);
            return next;
          });
        } else {
          dragSelRef.current = { active: true, startIdx: ri };
          setSelectedGdIds(new Set([row.gd_id]));
        }
        lastGdIdx.current = ri;
      },
      onMouseEnter: () => {
        if (!dragSelRef.current.active) return;
        const start = dragSelRef.current.startIdx;
        const [from, to] = start < ri ? [start, ri] : [ri, start];
        const ids = new Set();
        for (let i = from; i <= to; i++) {
          const g = filteredAllGoodsRef.current[i];
          if (g) ids.add(g.gd_id);
        }
        setSelectedGdIds(ids);
      },
      onDragStart: (e) => {
        const ids = [...selectedGdIds];
        e.dataTransfer.setData('application/json', JSON.stringify(ids));
        e.dataTransfer.effectAllowed = 'copy';
        const ghost = document.createElement('div');
        ghost.textContent = `${ids.length}건 이동`;
        ghost.style.cssText = 'position:fixed;left:-999px;top:-999px;padding:6px 14px;background:#3b82f6;color:#fff;border-radius:6px;font-size:13px;font-weight:700;';
        document.body.appendChild(ghost);
        e.dataTransfer.setDragImage(ghost, 40, 16);
        setTimeout(() => document.body.removeChild(ghost), 0);
      },
      style: {
        userSelect: 'none',
        cursor: isSelected ? 'grab' : 'default',
        background: isSelected ? '#dbeafe' : undefined,
      },
    };
  }, [selectedGdIds]);

  /* ── Tab2: 우측 드롭 영역 ── */
  const onDragOver = useCallback((e) => { e.preventDefault(); setDragOver(true); }, []);
  const onDragLeave = useCallback(() => setDragOver(false), []);
  const onDrop = useCallback((e) => {
    e.preventDefault();
    setDragOver(false);
    try {
      const ids = JSON.parse(e.dataTransfer.getData('application/json'));
      if (Array.isArray(ids) && ids.length > 0) addGoodsByIds(ids);
    } catch { /* ignore */ }
  }, [addGoodsByIds]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* ── 툴바 (1행: 브랜드/매장 + 버튼) ── */}
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={handleButton}
      />

      {/* ── 2행: 탭 + 보조 필터 ── */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8, padding: '4px 10px',
        borderBottom: '1px solid #e0e0e0', background: '#f9fafb', flexWrap: 'wrap', minHeight: 34,
      }}>
        {/* 탭 버튼 */}
        <div style={{ display: 'flex', gap: 2 }}>
          {[
            { id: 'master', label: '할인 마스터' },
            { id: 'goods',  label: '할인 상품' },
          ].map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => handleTabChange(t.id)}
              style={{
                padding: '3px 12px', fontSize: 12, cursor: 'pointer',
                border: '1px solid #ccc', borderRadius: 3,
                background: activeTab === t.id ? '#1d4ed8' : '#f3f4f6',
                color:      activeTab === t.id ? '#fff'    : '#374151',
                fontWeight: activeTab === t.id ? 700       : 400,
              }}
            >{t.label}</button>
          ))}
        </div>

        <div style={{ width: 1, height: 18, background: '#ccc', margin: '0 2px' }} />

        {/* Tab1: 소분류 필터 */}
        {activeTab === 'master' && (
          <>
            <label className="filter-label">소분류</label>
            <select
              value={selDstmrId}
              onChange={e => setSelDstmrId(e.target.value)}
              style={{ ...selectStyle, width: 160 }}
            >
              <option value="">(전체)</option>
              {minorList.map(m => (
                <option key={m.dstmr_id} value={m.dstmr_id}>{m.dstmr_nm}</option>
              ))}
            </select>
          </>
        )}

        {/* Tab2: 선택된 할인 표시 */}
        {activeTab === 'goods' && selRow && (
          <span style={{ fontSize: 12, color: '#374151' }}>
            선택 할인: <strong>{selRow.dst_id}</strong> {selRow.dst_nm}
          </span>
        )}
        {activeTab === 'goods' && !selRow && (
          <span style={{ fontSize: 12, color: '#9ca3af' }}>할인 마스터 탭에서 할인을 선택하세요.</span>
        )}

        {/* 사용만 */}
        <label className="filter-label" style={{ cursor: 'pointer', userSelect: 'none', marginLeft: 'auto' }}>
          <input
            type="checkbox"
            checked={liveOnly}
            onChange={e => setLiveOnly(e.target.checked)}
            style={{ marginRight: 3 }}
          />
          사용만
        </label>
      </div>

      {/* ── 그리드 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {activeTab === 'master' && (
          <DataGrid
            menuId={MENU_ID}
            gridId="dw_1"
            columns={MASTER_COLUMNS}
            data={data}
            onRowClick={handleRowClick}
            onCellChange={handleCellChange}
            onCellDblClick={handleCellDblClick}
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
            cancelField="live_yn"
            excelName="할인등록"
          />
        )}
        {activeTab === 'goods' && (
          <div style={{ display: 'flex', flex: 1, minHeight: 0, height: '100%', overflow: 'hidden' }}>
            {/* ── 좌측: 상품 마스터 패널 (PrinterGdCret 방식) ── */}
            <div style={{
              width: goodsPanelOpen ? 420 : 40, minWidth: goodsPanelOpen ? 420 : 40,
              transition: 'width 0.2s', borderRight: '1px solid #ddd',
              display: 'flex', flexDirection: 'column', overflow: 'hidden',
            }}>
              <button type="button" onClick={() => setGoodsPanelOpen(p => !p)} style={{
                height: 28, border: 'none', cursor: 'pointer',
                background: '#f0f0f0', fontSize: 11, fontWeight: 700,
                borderBottom: '1px solid #ddd',
              }}>
                {goodsPanelOpen ? '◀ 상품 목록' : '▶'}
              </button>
              {goodsPanelOpen && (
                <>
                  <div style={{ padding: '4px 6px', display: 'flex', gap: 4, flexWrap: 'wrap', borderBottom: '1px solid #eee' }}>
                    <ClearableInput style={{ ...inputStyle, flex: 1, minWidth: 80 }}
                      placeholder="상품명 검색" className="placeholder-faint"
                      value={goodsSearch.gd_nm}
                      onChange={e => setGoodsSearch(p => ({ ...p, gd_nm: e.target.value }))}
                      onClear={() => setGoodsSearch(p => ({ ...p, gd_nm: '' }))}
                      wrapperStyle={{ flex: 1, minWidth: 80 }} />
                    <ClearableInput style={{ ...inputStyle, width: 110 }}
                      placeholder="바코드 검색" className="placeholder-faint"
                      value={goodsSearch.barcode}
                      onChange={e => setGoodsSearch(p => ({ ...p, barcode: e.target.value }))}
                      onClear={() => setGoodsSearch(p => ({ ...p, barcode: '' }))} />
                  </div>
                  <div style={{ fontSize: 11, color: '#94a3b8', padding: '4px 8px', background: '#f8fafc', borderBottom: '1px solid #eee' }}>
                    드래그로 선택 → 우측에 드롭 ({filteredAllGoods.length}건)
                  </div>
                  <div className="no-row-select" style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                    <DataGrid
                      columns={ALL_GOODS_COLUMNS}
                      data={filteredAllGoods}
                      rowProps={goodsRowProps}
                      emptyMessage={allGoods.length ? '검색 결과 없음' : '조회하세요'}
                    />
                  </div>
                </>
              )}
            </div>
            {/* ── 우측: 할인 상품 등록 (dw_2) - 드롭 영역 ── */}
            <div style={{
              flex: 1, minHeight: 0, overflow: 'hidden', position: 'relative',
              outline: dragOver ? '3px dashed #3b82f6' : 'none',
              outlineOffset: -3,
              background: dragOver ? '#eff6ff' : undefined,
              transition: 'background 0.15s, outline 0.15s',
            }}
              onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}
            >
              {dragOver && (
                <div style={{
                  position: 'absolute', inset: 0, zIndex: 10,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  pointerEvents: 'none',
                }}>
                  <span style={{
                    padding: '10px 24px', background: 'rgba(59,130,246,0.9)',
                    color: '#fff', borderRadius: 8, fontSize: 14, fontWeight: 700,
                  }}>여기에 드롭하여 추가</span>
                </div>
              )}
              <DataGrid
                menuId={MENU_ID} gridId="dw_2"
                columns={GOODS_COLUMNS}
                data={goodsData}
                onRowClick={handleGoodsRowClick}
                onCellChange={handleGoodsCellChange}
                emptyMessage={
                  !selRow
                    ? '할인 마스터 탭에서 할인을 선택하세요.'
                    : goodsSearched ? '조회 결과가 없습니다.' : '할인을 선택하세요.'
                }
                cancelField="live_yn"
                excelName="할인상품등록"
              />
            </div>
          </div>
        )}
      </div>

      <LoadingOverlay show={loading || goodsLoading} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(p => ({ ...p, show: false }))}
      />
      <AlertDialog
        show={!!alertMsg}
        message={alertMsg}
        type={alertType}
        onClose={() => setAlertMsg('')}
      />
    </div>
  );
}
