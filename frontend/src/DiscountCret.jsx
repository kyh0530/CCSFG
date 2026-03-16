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
import { useAbort } from './fetchUtils';

const MENU_ID = 'm_discount_cret';

/* ── 공통 옵션 ── */
const OPT_YN = [{ value: 'Y', label: 'Y' }, { value: 'N', label: 'N' }];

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
const inputStyle = {
  height: 26, fontSize: 12, border: '1px solid #ccc',
  borderRadius: 3, padding: '0 6px',
};

/* ── Tab2: 할인 상품 컬럼 (정적) ── */
const GOODS_COLUMNS = [
  { key: 'dst_id',     label: '할인ID',  width: 70 },
  { key: 'gd_id',      label: '상품ID',  width: 100, editable: true },
  { key: 'gd_nm',      label: '상품명',  width: 200 },
  { key: 'live_yn',    label: '사용',    width: 50, type: 'select', editable: true, options: OPT_YN },
  { key: 'sort_no',    label: '순서',    width: 55, type: 'num', editable: true, noSum: true },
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

  /* ── 다이얼로그 ── */
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: undefined, onOk: null });
  const [alertMsg,   setAlertMsg]   = useState('');
  const [alertType,  setAlertType]  = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const uidRef = useRef(0);

  /* ── Tab1 컬럼 (dstmr_id 드롭다운은 minorList 기반 동적 생성) ── */
  const MASTER_COLUMNS = useMemo(() => {
    const minorOpts = [{ value: '', label: '(전체)' }, ...minorList.map(m => ({ value: m.dstmr_id, label: `${m.dstmr_id} ${m.dstmr_nm}` }))];
    return [
      { key: 'dst_id',        label: '할인ID',    width: 70 },
      { key: 'dst_nm',        label: '할인명',    width: 160, editable: true },
      { key: 'dst_prt_nm',    label: '인쇄명',    width: 160, editable: true },
      { key: 'dstmr_id',      label: '소분류',    width: 110, type: 'select', editable: true, options: minorOpts },
      { key: 'dst_ext_yn',    label: '할인/할증', width: 70,  type: 'select', editable: true, options: OPT_DST_EXT },
      { key: 'dst_st',        label: '유형',      width: 90,  type: 'select', editable: true, options: OPT_DST_ST },
      { key: 'dst_per',       label: '할인율(%)', width: 75,  type: 'num', editable: true, noSum: true },
      { key: 'dst_amt',       label: '할인액',    width: 80,  type: 'num', editable: true, noSum: true },
      { key: 'dst_trd_st',    label: '버림방식',  width: 75,  type: 'select', editable: true, options: OPT_TRD_ST },
      { key: 'dst_trd_amt',   label: '버림단위',  width: 70,  type: 'num', editable: true, noSum: true },
      { key: 'dst_apl_amt_st',label: '적용금액',  width: 85,  type: 'select', editable: true, options: OPT_APL_AMT },
      { key: 'dst_min_amt',   label: '최소금액',  width: 80,  type: 'num', editable: true, noSum: true },
      { key: 'dst_max_amt',   label: '최대금액',  width: 80,  type: 'num', editable: true, noSum: true },
      { key: 'dst_auto_yn',   label: '자동적용',  width: 65,  type: 'select', editable: true, options: OPT_YN },
      { key: 'dst_gd_st',     label: '상품적용',  width: 100, type: 'select', editable: true, options: OPT_GD_ST },
      { key: 'dst_otd_st',    label: '기타할인',  width: 85,  type: 'select', editable: true, options: OPT_OTD_ST },
      { key: 'dst_ovp_yn',    label: '중복가능',  width: 65,  type: 'select', editable: true, options: OPT_YN },
      { key: 'dst_mt_yn',     label: '다중',      width: 55,  type: 'select', editable: true, options: OPT_YN },
      { key: 'dst_bs_st',     label: '사용구분',  width: 85,  type: 'select', editable: true, options: OPT_BS_ST },
      { key: 'dst_fm_dt',     label: '시작일',    width: 100, editable: true },
      { key: 'dst_to_dt',     label: '종료일',    width: 100, editable: true },
      { key: 'dst_fm_tm',     label: '시작시간',  width: 75,  editable: true },
      { key: 'dst_to_tm',     label: '종료시간',  width: 75,  editable: true },
      { key: 'dst_wkd_yn',    label: '평일',      width: 50,  type: 'select', editable: true, options: OPT_YN },
      { key: 'dst_mon_yn',    label: '월',        width: 45,  type: 'select', editable: true, options: OPT_YN },
      { key: 'dst_tue_yn',    label: '화',        width: 45,  type: 'select', editable: true, options: OPT_YN },
      { key: 'dst_wed_yn',    label: '수',        width: 45,  type: 'select', editable: true, options: OPT_YN },
      { key: 'dst_thu_yn',    label: '목',        width: 45,  type: 'select', editable: true, options: OPT_YN },
      { key: 'dst_fri_yn',    label: '금',        width: 45,  type: 'select', editable: true, options: OPT_YN },
      { key: 'dst_sat_yn',    label: '토',        width: 45,  type: 'select', editable: true, options: OPT_YN },
      { key: 'dst_sun_yn',    label: '일',        width: 45,  type: 'select', editable: true, options: OPT_YN },
      { key: 'dst_hday_yn',   label: '휴일',      width: 50,  type: 'select', editable: true, options: OPT_YN },
      { key: 'dst_dp_yn',     label: '진열',      width: 50,  type: 'select', editable: true, options: OPT_YN },
      { key: 'dst_pps_yn',    label: 'PPS',       width: 50,  type: 'select', editable: true, options: OPT_YN },
      { key: 'dst_qty_yn',    label: '수량연계',  width: 65,  type: 'select', editable: true, options: OPT_YN },
      { key: 'live_yn',       label: '사용',      width: 50,  type: 'select', editable: true, options: OPT_YN },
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

  /* ── 탭 전환 ── */
  const handleTabChange = useCallback((tab) => {
    setActiveTab(tab);
    if (tab === 'goods' && selRow) {
      doSearchGoods(selRow.dst_id);
    }
  }, [selRow, doSearchGoods]);

  filteredRef.current      = data;
  goodsFilteredRef.current = goodsData;

  /* ── Tab1: 셀 변경 ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData(prev => prev.map(r => r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r));
  }, []);

  /* ── Tab2: 셀 변경 ── */
  const handleGoodsCellChange = useCallback((rowIdx, key, value) => {
    const target = goodsFilteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setGoodsData(prev => prev.map(r => r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r));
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
        live_yn: 'Y', sort_no: 0, memo: '',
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
          setLoading(true);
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
          setLoading(true);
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
    else if (selRow) doSearchGoods(selRow.dst_id);
    else showMsg('할인 마스터 탭에서 할인을 선택 후 진입하세요.', 'warning');
  }, [activeTab, selRow, doSearchMaster, doSearchGoods]);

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
                <option key={m.dstmr_id} value={m.dstmr_id}>{m.dstmr_id} {m.dstmr_nm}</option>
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
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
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
          <DataGrid
            menuId={MENU_ID}
            gridId="dw_2"
            columns={GOODS_COLUMNS}
            data={goodsData}
            onRowClick={handleGoodsRowClick}
            onCellChange={handleGoodsCellChange}
            emptyMessage={
              !selRow
                ? '할인 마스터 탭에서 할인을 선택하세요.'
                : goodsSearched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'
            }
            cancelField="live_yn"
            excelName="할인상품등록"
          />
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
