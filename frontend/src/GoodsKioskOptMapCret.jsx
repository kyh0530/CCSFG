/**
 * 키오스크 옵션조합 매핑관리 (GoodsKioskOptMapCret.jsx)
 * 키오스크의 [기본품목 + 옵션조합] 판매를 POS의 완결형 단품코드로 매핑하는 규칙을 관리.
 * (본사 상품 합산 리포트의 "키오스크 옵션조합 매핑 적용" 옵션이 이 매핑을 사용해 재집계한다.)
 *
 * 탭1(등록/수정): 목표단품(POS 완결형, TARGET_GD_ID) · 세트상품(기본품목, BASE_GD_ID) · 세부옵션(OPT_GDS_ID)
 *   세 가지를 선택 순서 무관하게 고를 수 있다. 목표단품은 팝업(공용 ProductSelectDialog)에서 선택.
 *   본문 좌측=세트상품 선택 리스트 — GD_SPL_ST='S'인 상품만 표시.
 *   본문 우측=세부옵션 선택 리스트 — 세트상품을 고르기 전엔 비어있고, 고르고 나면 그 세트상품의
 *   goods_special 구성상품만 표시, 클릭할 때마다 누적 추가(다중 가능). 상단바에 조합이 실시간으로 조립되어 보임.
 * 탭2(등록현황): 보기 기준 2가지 (같은 매핑 목록을 묶는 기준만 다름)
 *   - 목표단품 기준: 좌측=목표단품 목록, 우측=그 목표단품으로 가는 구성(세트상품+옵션조합)
 *   - 세트상품 기준: 좌측=세트상품 목록, 우측=그 세트상품의 옵션조합별 목표단품
 *     (탭1 세트상품 목록의 'N건' 배지를 누르면 이 기준으로 바로 열린다)
 *   우측 행 클릭 시 탭1로 불러와 수정.
 * 매장 미선택 시 shop_id='ALL'(브랜드 전체 공통 매핑)로 저장.
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import ProductSelectDialog from './ProductSelectDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_goods_kiosk_opt_map';
const API = '/api/goods-kiosk-opt-map';
const TEMPLATE_HEADERS = ['매장코드', '기본품목코드', '옵션조합(콤마구분)', '목표단품코드'];

/* ── 탭2 좌측: 목표단품 그룹 목록 ── */
const TARGET_GROUP_COLS = [
  { key: 'target_gd_id', label: 'ID',      width: 80, align: 'center' },
  { key: 'target_gd_nm', label: '목표단품명', width: 170 },
  { key: 'cnt',          label: '구성수',    width: 60, type: 'num', noSum: true, align: 'center' },
];

/* ── 탭2 우측: 선택한 목표단품의 구성(세트상품+옵션조합) 상세 ── */
const DETAIL_COLS = [
  { key: 'shop_id',      label: '매장',           width: 70,  align: 'center' },
  { key: 'base_gd_nm',   label: '세트상품(기본품목)', width: 160 },
  { key: 'opt_combo_nm', label: '옵션조합',        width: 220 },
  { key: 'live_yn',      label: '사용',           width: 50,  align: 'center', type: 'checkbox' },
];

/* ── 탭2 세트상품 기준: 좌측 세트상품 목록 / 우측 옵션조합별 목표단품 ── */
const BASE_GROUP_COLS = [
  { key: 'base_gd_id', label: 'ID',       width: 80, align: 'center' },
  { key: 'base_gd_nm', label: '세트상품명', width: 170 },
  { key: 'cnt',        label: '등록조합',   width: 60, type: 'num', noSum: true, align: 'center' },
];

const BASE_DETAIL_COLS = [
  { key: 'shop_id',      label: '매장',       width: 70,  align: 'center' },
  { key: 'opt_combo_nm', label: '옵션조합',    width: 200 },
  { key: 'target_gd_id', label: '목표단품 ID', width: 90,  align: 'center' },
  { key: 'target_gd_nm', label: '목표단품명',  width: 170 },
  { key: 'live_yn',      label: '사용',       width: 50,  align: 'center', type: 'checkbox' },
];

/* 매핑 목록을 한 기준(목표단품/세트상품)으로 묶어 [{id, nm, cnt}] 로 만든다 — 탭2 두 보기가 같이 쓴다 */
const groupMapList = (list, idKey, nmKey) => {
  const map = new Map();
  for (const r of list) {
    const g = map.get(r[idKey]);
    if (g) g.cnt += 1;
    else map.set(r[idKey], { [idKey]: r[idKey], [nmKey]: r[nmKey], cnt: 1 });
  }
  return Array.from(map.values());
};

const filterGroups = (groups, kw, idKey, nmKey) => {
  const k = kw.trim().toLowerCase();
  if (!k) return groups;
  return groups.filter(r => r[nmKey]?.toLowerCase().includes(k) || r[idKey]?.toLowerCase().includes(k));
};

const badgeStyle = (bg, fg, border) => ({
  display: 'inline-flex', alignItems: 'center', gap: 4,
  padding: '3px 9px', borderRadius: 12, fontSize: 12, fontWeight: 600,
  background: bg, color: fg, border: `1px solid ${border}`,
});

const actionBtnStyle = (bg, fg, border, disabled) => ({
  padding: '5px 12px', fontSize: 11, fontWeight: 600,
  border: `1px solid ${disabled ? '#e2e8f0' : border}`, borderRadius: 5,
  background: disabled ? '#f8fafc' : bg, color: disabled ? '#cbd5e1' : fg,
  cursor: disabled ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap',
});

const GoodsKioskOptMapCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const fileRef = useRef(null);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null, type: 'confirm' });

  const [activeTab, setActiveTab] = useState('edit'); // 'edit' | 'list'

  /* ── 데이터 ── */
  const [goodsAll, setGoodsAll] = useState([]);
  const [mapList, setMapList] = useState([]);
  const [selectedCombo, setSelectedCombo] = useState(null);

  /* ── 세부옵션 후보: 기본품목(세트상품)의 goods_special 구성상품만 (전체 상품 아님) ── */
  const [specialOptList, setSpecialOptList] = useState([]);
  const [specialOptLoading, setSpecialOptLoading] = useState(false);
  const specialCtrlRef = useRef(null);
  useEffect(() => () => { specialCtrlRef.current?.abort(); }, []);

  const loadSpecialOpts = useCallback(async (baseGdId, shopId) => {
    if (!filters.h_id || !filters.s_id || !baseGdId) { setSpecialOptList([]); return; }
    specialCtrlRef.current?.abort();
    const ctrl = new AbortController();
    specialCtrlRef.current = ctrl;
    setSpecialOptLoading(true);
    try {
      const d = await apiFetchRaw(`${API}/goods-special`, {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: shopId || 'ALL', base_gd_id: baseGdId,
      }, { signal: ctrl.signal });
      setSpecialOptList((d || []).map(r => ({ gd_id: r.gds_id, gd_nm: r.gds_nm, gdsmr_nm: r.gdsmr_nm })));
    } catch (e) {
      if (e.name !== 'AbortError') setSpecialOptList([]);
    } finally {
      setSpecialOptLoading(false);
    }
  }, [filters.h_id, filters.s_id]);

  /* ── 탭1 본문 리스트 검색 ── */
  const [targetSearch, setTargetSearch] = useState('');
  const [optSearch, setOptSearch] = useState('');
  /* ── 탭2 검색 · 보기 기준 ('target'=목표단품 기준 / 'base'=세트상품 기준) ── */
  const [listSearch, setListSearch] = useState('');
  const [listMode, setListMode] = useState('target');
  const changeListMode = useCallback((mode) => {
    setListMode(mode);
    setListSearch('');
  }, []);

  /* ── 목표단품 선택 팝업 (공용 ProductSelectDialog 재사용 - PromotionGoodsModal 등과 동일 패턴) ──
     여기서 고른 상품이 TARGET_GD_ID(POS 완결형, 집계 목적지)가 된다. 세트상품/세부옵션을
     먼저 고른 뒤에 여기서 목표단품을 나중에 골라도 된다(순서 무관). */
  const [targetPopup, setTargetPopup] = useState(false);
  const openTargetPopup = useCallback(() => setTargetPopup(true), []);

  const pickTargetItem = useCallback((row) => {
    const shopId = filters.shop_id && filters.shop_id !== 'ALL' ? filters.shop_id : 'ALL';
    setSelectedCombo(prev => prev
      ? { ...prev, target_gd_id: row.gd_id, target_gd_nm: row.gd_nm }
      : {
          _isNew: true,
          shop_id: shopId,
          base_gd_id: '', base_gd_nm: '',
          map_no: null,
          target_gd_id: row.gd_id, target_gd_nm: row.gd_nm,
          opts: [],
          live_yn: 'Y', memo: '', sort_no: 0,
        });
    setTargetPopup(false);
    setActiveTab('edit');
  }, [filters.shop_id]);

  /* ── 세트상품(기본품목=BASE_GD_ID) 선택: 본문 좌측 리스트, gd_spl_st='S'만.
     목표단품을 아직 안 골랐어도 세트상품/세부옵션부터 먼저 고를 수 있다 (순서 무관). ── */
  const pickBaseSet = useCallback((row) => {
    const shopId = selectedCombo?.shop_id || (filters.shop_id && filters.shop_id !== 'ALL' ? filters.shop_id : 'ALL');
    setSelectedCombo(prev => prev
      ? { ...prev, base_gd_id: row.gd_id, base_gd_nm: row.gd_nm, opts: [] }
      : {
          _isNew: true,
          shop_id: shopId,
          base_gd_id: row.gd_id, base_gd_nm: row.gd_nm,
          map_no: null,
          target_gd_id: '', target_gd_nm: '',
          opts: [],
          live_yn: 'Y', memo: '', sort_no: 0,
        });
    loadSpecialOpts(row.gd_id, shopId);
  }, [selectedCombo, filters.shop_id, loadSpecialOpts]);

  /* ── 조회 (apiFetch는 Promise.all에서 서로를 abort시키므로 apiFetchRaw + 공유 컨트롤러 사용) ── */
  const searchCtrlRef = useRef(null);
  useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };
    const p = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL' };

    setLoading(true);
    try {
      setSearched(true);
      const [goods, maps] = await Promise.all([
        apiFetchRaw(`${API}/goods-master`, p, opts),
        apiFetchRaw(`${API}/list`, p, opts),
      ]);
      setGoodsAll(goods || []);
      setMapList(maps || []);
      setSelectedListTarget(null);
      setSelectedListBase(null);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  /* ── 탭1 본문 리스트 (세트상품=기본품목 후보 / 세부옵션 후보) ── */
  const splGoodsAll = useMemo(() => goodsAll.filter(r => r.gd_spl_st === 'S'), [goodsAll]);

  const filteredSetList = useMemo(() => {
    const kw = targetSearch.trim().toLowerCase();
    if (!kw) return splGoodsAll;
    return splGoodsAll.filter(r => r.gd_nm?.toLowerCase().includes(kw) || r.gd_id?.toLowerCase().includes(kw));
  }, [splGoodsAll, targetSearch]);

  const filteredOptList = useMemo(() => {
    const kw = optSearch.trim().toLowerCase();
    if (!kw) return specialOptList;
    return specialOptList.filter(r => r.gd_nm?.toLowerCase().includes(kw) || r.gd_id?.toLowerCase().includes(kw));
  }, [specialOptList, optSearch]);

  const baseComboCountMap = useMemo(() => {
    const map = new Map();
    for (const r of mapList) {
      map.set(r.base_gd_id, (map.get(r.base_gd_id) || 0) + 1);
    }
    return map;
  }, [mapList]);

  /* 'N건' 배지 클릭 → 등록현황을 세트상품 기준으로 열고 그 세트상품을 선택 (행 선택은 일으키지 않음) */
  const openBaseInList = useCallback((baseGdId) => {
    setListMode('base');
    setListSearch('');
    setSelectedListBase(baseGdId);
    setActiveTab('list');
  }, []);

  const setCols = useMemo(() => [
    { key: 'gd_id', label: 'ID',   width: 70, align: 'center' },
    { key: '_combo_cnt', label: '등록조합', width: 66, align: 'center', noSum: true,
      format: (v, row) => {
        const cnt = baseComboCountMap.get(row.gd_id) || 0;
        return cnt > 0 ? (
          <span title={`등록된 조합 ${cnt}건 — 누르면 어떤 단품으로 등록됐는지 봅니다`}
            onClick={(e) => { e.stopPropagation(); openBaseInList(row.gd_id); }}
            style={{
              fontSize: 11, fontWeight: 700, color: '#0f766e', background: '#ccfbf1',
              border: '1px solid #5eead4', borderRadius: 8, padding: '1px 8px', cursor: 'pointer',
            }}>{cnt}건</span>
        ) : <span style={{ color: '#cbd5e1' }}>-</span>;
      } },
    { key: 'gd_nm', label: '상품명', width: 160,
      format: (v, row) => row.gd_id === selectedCombo?.base_gd_id ? `✓ ${v}` : v },
    { key: 'gd_uc', label: '단가',  width: 70, type: 'num', noSum: true },
  ], [selectedCombo?.base_gd_id, baseComboCountMap, openBaseInList]);

  const optCols = useMemo(() => [
    { key: 'gd_id', label: 'ID',   width: 70, align: 'center' },
    { key: 'gd_nm', label: '상품명', width: 150,
      format: (v, row) => selectedCombo?.opts?.some(o => o.gd_id === row.gd_id) ? `✓ ${v}` : v },
    { key: 'gdsmr_nm', label: '분류', width: 90 },
  ], [selectedCombo?.opts]);

  const selectedBaseIdx = useMemo(() => {
    if (!selectedCombo?.base_gd_id) return null;
    const idx = filteredSetList.findIndex(r => r.gd_id === selectedCombo.base_gd_id);
    return idx >= 0 ? idx : null;
  }, [selectedCombo, filteredSetList]);

  /* ── 탭2: 목표단품 기준 그룹(좌) + 선택한 목표단품의 구성 상세(우) ── */
  const [selectedListTarget, setSelectedListTarget] = useState(null); // target_gd_id

  const targetGroups = useMemo(() => groupMapList(mapList, 'target_gd_id', 'target_gd_nm'), [mapList]);

  const filteredTargetGroups = useMemo(
    () => filterGroups(targetGroups, listSearch, 'target_gd_id', 'target_gd_nm'),
    [targetGroups, listSearch]);

  const selectedListTargetIdx = useMemo(() => {
    if (!selectedListTarget) return null;
    const idx = filteredTargetGroups.findIndex(r => r.target_gd_id === selectedListTarget);
    return idx >= 0 ? idx : null;
  }, [selectedListTarget, filteredTargetGroups]);

  const targetDetailList = useMemo(() => {
    if (!selectedListTarget) return [];
    return mapList.filter(r => r.target_gd_id === selectedListTarget);
  }, [mapList, selectedListTarget]);

  /* ── 탭2: 세트상품 기준 그룹(좌) + 선택한 세트상품의 옵션조합별 목표단품(우) ── */
  const [selectedListBase, setSelectedListBase] = useState(null); // base_gd_id

  const baseGroups = useMemo(() => groupMapList(mapList, 'base_gd_id', 'base_gd_nm'), [mapList]);

  const filteredBaseGroups = useMemo(
    () => filterGroups(baseGroups, listSearch, 'base_gd_id', 'base_gd_nm'),
    [baseGroups, listSearch]);

  const selectedListBaseIdx = useMemo(() => {
    if (!selectedListBase) return null;
    const idx = filteredBaseGroups.findIndex(r => r.base_gd_id === selectedListBase);
    return idx >= 0 ? idx : null;
  }, [selectedListBase, filteredBaseGroups]);

  const baseDetailList = useMemo(() => {
    if (!selectedListBase) return [];
    return mapList.filter(r => r.base_gd_id === selectedListBase);
  }, [mapList, selectedListBase]);

  /* ── 조합 편집 동작 ── */
  /* 세부옵션 리스트 클릭 = 토글: 안 골랐으면 추가, 이미 골랐으면(다시 클릭) 제거 */
  const toggleOption = useCallback((row) => {
    if (!selectedCombo?.base_gd_id) { showMsg('먼저 세트상품을 선택하세요.', 'warning'); return; }
    setSelectedCombo(prev => {
      const exists = prev.opts.some(o => o.gd_id === row.gd_id);
      const opts = exists
        ? prev.opts.filter(o => o.gd_id !== row.gd_id)
        : [...prev.opts, { gd_id: row.gd_id, gd_nm: row.gd_nm }];
      return { ...prev, opts };
    });
  }, [selectedCombo]);

  const removeOption = useCallback((gdId) => {
    setSelectedCombo(prev => prev ? { ...prev, opts: prev.opts.filter(o => o.gd_id !== gdId) } : prev);
  }, []);

  const resetCombo = useCallback(() => {
    setSelectedCombo(null);
    setSpecialOptList([]);
  }, []);

  const selectExistingCombo = useCallback((row) => {
    const ids = (row.opt_combo || '').split(',').map(s => s.trim()).filter(Boolean);
    const nms = (row.opt_combo_nm || '').split(',').map(s => s.trim());
    setSelectedCombo({
      _isNew: false,
      shop_id: row.shop_id,
      base_gd_id: row.base_gd_id, base_gd_nm: row.base_gd_nm,
      map_no: row.map_no,
      target_gd_id: row.target_gd_id, target_gd_nm: row.target_gd_nm,
      opts: ids.map((id, i) => ({ gd_id: id, gd_nm: nms[i] || id })),
      live_yn: row.live_yn, memo: row.memo, sort_no: row.sort_no,
    });
    setActiveTab('edit');
    loadSpecialOpts(row.base_gd_id, row.shop_id);
  }, [loadSpecialOpts]);

  /* ── 저장/삭제 ── */
  const doSaveCombo = useCallback(async () => {
    if (!selectedCombo?.target_gd_id) { showMsg('목표단품(POS완결형)을 먼저 선택하세요.', 'warning'); return; }
    if (!selectedCombo.base_gd_id) { showMsg('세트상품(기본품목)을 선택하세요.', 'warning'); return; }
    if (selectedCombo.opts.length === 0) { showMsg('세부옵션을 1개 이상 추가하세요.', 'warning'); return; }

    setLoading(true);
    try {
      const row = {
        shop_id: selectedCombo.shop_id || 'ALL',
        base_gd_id: selectedCombo.base_gd_id,
        map_no: selectedCombo.map_no,
        target_gd_id: selectedCombo.target_gd_id,
        opt_combo: selectedCombo.opts.map(o => o.gd_id).join(','),
        live_yn: selectedCombo.live_yn || 'Y',
        memo: selectedCombo.memo || '',
        sort_no: selectedCombo.sort_no || 0,
      };
      const res = await apiFetch(`${API}/save`, null, {
        method: 'POST',
        body: JSON.stringify({ h_id: filters.h_id, s_id: filters.s_id, shop_id: row.shop_id, rows: [row] }),
      });
      if (!res) return; // aborted
      showMsg('저장되었습니다.', 'success');
      setSelectedCombo(null);
      doSearch();
    } catch (e) {
      showMsg('저장 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedCombo, filters, apiFetch, doSearch]);

  const doDeleteCombo = useCallback(() => {
    if (!selectedCombo) { showMsg('삭제할 조합이 없습니다. 등록현황에서 조합을 선택하세요.', 'warning'); return; }
    if (selectedCombo._isNew) { setSelectedCombo(null); return; }

    setConfirmDlg({
      show: true, type: 'error',
      message: `[${selectedCombo.base_gd_nm}] → [${selectedCombo.target_gd_nm}] 매핑을 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const res = await apiFetch(`${API}/delete`, {
            h_id: filters.h_id, s_id: filters.s_id, shop_id: selectedCombo.shop_id,
            base_gd_id: selectedCombo.base_gd_id, map_no: selectedCombo.map_no,
          }, { method: 'DELETE' });
          if (!res) return; // aborted
          showMsg('삭제되었습니다.', 'success');
          setSelectedCombo(null);
          doSearch();
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [selectedCombo, filters, apiFetch, doSearch]);

  /* ── 템플릿 다운로드 / 엑셀 업로드 (일괄 저장 - 인케이코리아 회신용 매핑표) ── */
  const downloadTemplate = useCallback(() => {
    const ws = XLSX.utils.aoa_to_sheet([
      TEMPLATE_HEADERS,
      ['S001', 'AMERICANO', 'OPT_ICE,OPT_DECAF', 'A103'],
    ]);
    ws['!cols'] = TEMPLATE_HEADERS.map(() => ({ wch: 20 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '옵션조합매핑');
    XLSX.writeFile(wb, '키오스크_옵션조합_매핑_양식.xlsx');
  }, []);

  const parseExcel = useCallback((file) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(e.target.result, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const raw = XLSX.utils.sheet_to_json(ws, { defval: '' });
        if (raw.length === 0) { showMsg('엑셀에 데이터가 없습니다.', 'warning'); return; }

        const rows = raw.map(row => ({
          shop_id: String(row['매장코드'] ?? row['SHOP_ID'] ?? row['매장ID'] ?? '').trim() || 'ALL',
          base_gd_id: String(row['기본품목코드'] ?? row['BASE_GD_ID'] ?? '').trim(),
          opt_combo: String(row['옵션조합(콤마구분)'] ?? row['옵션조합'] ?? row['OPT_COMBO'] ?? '').trim(),
          target_gd_id: String(row['목표단품코드'] ?? row['TARGET_GD_ID'] ?? '').trim(),
        })).filter(r => r.base_gd_id && r.opt_combo && r.target_gd_id);

        if (rows.length === 0) {
          showMsg('매핑 가능한 데이터가 없습니다. 엑셀 헤더를 확인하세요. (매장코드/기본품목코드/옵션조합(콤마구분)/목표단품코드)', 'warning');
          return;
        }

        setConfirmDlg({
          show: true,
          message: `엑셀에서 ${rows.length}건을 읽었습니다. 바로 저장하시겠습니까? (매장코드 비우면 ALL=브랜드 전체 공통으로 저장)`,
          onOk: async () => {
            setConfirmDlg(prev => ({ ...prev, show: false }));
            setLoading(true);
            try {
              const res = await apiFetch(`${API}/save`, null, {
                method: 'POST',
                body: JSON.stringify({ h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', rows }),
              });
              if (!res) return; // aborted
              showMsg(`엑셀 업로드 저장 완료: ${res.saved}건`, 'success');
              doSearch();
            } catch (err) {
              showMsg('저장 오류: ' + err.message, 'error');
            } finally {
              setLoading(false);
            }
          },
        });
      } catch (err) {
        showMsg('엑셀 파일을 읽을 수 없습니다: ' + err.message, 'error');
      }
    };
    reader.readAsArrayBuffer(file);
  }, [filters, apiFetch, doSearch]);

  const handleFileChange = useCallback((e) => {
    const file = e.target.files?.[0];
    if (file) parseExcel(file);
    e.target.value = '';
  }, [parseExcel]);

  /* ── 버튼 ── */
  const onButton = useCallback((action) => {
    if (action === 'new') resetCombo();
    if (action === 'search') doSearch();
    if (action === 'delete') doDeleteCombo();
    if (action === 'save') doSaveCombo();
    if (action === 'close') onClose?.();
  }, [resetCombo, doSearch, doDeleteCombo, doSaveCombo, onClose]);

  /* ── render ── */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={onButton}
      />

      {/* ── 탭 ── */}
      <div className="tab-header">
        <button type="button" className={`tab-btn ${activeTab === 'edit' ? 'active' : ''}`} onClick={() => setActiveTab('edit')}>등록/수정</button>
        <button type="button" className={`tab-btn ${activeTab === 'list' ? 'active' : ''}`} onClick={() => setActiveTab('list')}>등록현황</button>
      </div>

      {activeTab === 'edit' ? (
        <>
          {/* ── 유틸리티 버튼 줄 (양식/엑셀) ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, padding: '6px 16px', flexShrink: 0, borderBottom: '1px solid #eef1f8' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 11, color: '#94a3b8' }}>
                ※ 상단 <b>신규</b>: 지금 만들고 있는 조합을 지웁니다 (저장된 데이터는 그대로) · <b>삭제</b>: 이미 저장된 조합을 삭제합니다 (등록현황에서 불러온 경우)
              </span>
              <span style={{ flex: 1 }} />
              <button type="button" onClick={downloadTemplate} style={actionBtnStyle('#f8fafc', '#334155', '#cbd5e1', false)}>양식 다운로드</button>
              <button type="button" onClick={() => fileRef.current?.click()} style={actionBtnStyle('#eff6ff', '#1d4ed8', '#3b82f6', false)}>엑셀 업로드</button>
            </div>
            <span style={{ fontSize: 11, color: '#1d4ed8' }}>
              ※ 매핑 적용 결과는 <b> [본사경영분석 - 전매장 실시간 현황 → 상품 합산 조회] </b> 탭의 <b>"키오스크 옵션조합 매핑 적용"</b> 체크하면 합산 조회할 수 있습니다.
            </span>
            <span style={{ fontSize: 11, color: '#94a3b8' }}>
              ※ 등록한 옵션조합은 <b>포함매칭</b>됩니다 — 여기 등록한 옵션이 판매건에 다 들어있으면, 등록하지 않은 다른 옵션(예: 샷추가·연하게)이 더 붙어있어도 매칭됩니다. 핵심 옵션 조합 1개만 등록하면 충분합니다.
            </span>
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={handleFileChange} />
          </div>

          {/* ── 작업중인 조합 요약 카드 (플로팅 - 아래 목록들과 시각적으로 분리) ── */}
          <div style={{ margin: '10px 16px', flexShrink: 0 }}>
            <div style={{
              display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
              padding: '12px 16px', background: '#fff', border: '1px solid #e2e8f0',
              borderRadius: 12, boxShadow: '0 4px 16px rgba(15,23,42,0.08)',
            }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#0f766e', whiteSpace: 'nowrap' }}>🧩 만들고 있는 조합</span>
              <button type="button" onClick={openTargetPopup} style={actionBtnStyle('#eff6ff', '#1d4ed8', '#3b82f6', false)}>목표단품 선택</button>
              <span style={{ width: 1, height: 20, background: '#e2e8f0' }} />

              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontSize: 10, color: '#94a3b8', fontWeight: 600 }}>목표단품(POS 완결형)</span>
                {selectedCombo?.target_gd_nm ? (
                  <span style={badgeStyle('#fff7ed', '#c2410c', '#fdba74')}>{selectedCombo.target_gd_nm}</span>
                ) : (
                  <span style={{ fontSize: 12, color: '#cbd5e1' }}>선택 안 됨</span>
                )}
              </div>

              {selectedCombo && (
                <>
                  <span style={{ fontSize: 16, color: '#cbd5e1' }}>←</span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontSize: 10, color: '#94a3b8', fontWeight: 600 }}>세트상품</span>
                    <span style={badgeStyle('#f0fdf4', '#15803d', '#86efac')}>{selectedCombo.base_gd_nm || '왼쪽 목록에서 선택'}</span>
                  </div>
                  <span style={{ fontSize: 16, color: '#cbd5e1' }}>+</span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontSize: 10, color: '#94a3b8', fontWeight: 600 }}>옵션</span>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {selectedCombo.opts.length === 0
                        ? <span style={{ fontSize: 12, color: '#cbd5e1' }}>없음</span>
                        : selectedCombo.opts.map(o => (
                          <span key={o.gd_id} style={badgeStyle('#f5f3ff', '#6d28d9', '#c4b5fd')}>
                            {o.gd_nm}
                            <span onClick={() => removeOption(o.gd_id)} style={{ cursor: 'pointer', fontWeight: 800, marginLeft: 2 }}>×</span>
                          </span>
                        ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* ── 본문: 세트상품(기본품목) 리스트(좌) / 세부옵션 리스트(우) - 2열
               목표단품을 아직 안 골랐어도 세트상품·세부옵션부터 먼저 고를 수 있다 (선택 순서 무관). ── */}
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'row', overflow: 'hidden' }}>
            <div style={{ flex: '0 0 50%', minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', borderRight: '2px solid #e2e8f0' }}>
              <div style={{ padding: '6px 10px', display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid #f1f5f9', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#15803d' }}>세트상품(기본품목) 선택</span>
                <ClearableInput value={targetSearch} onChange={e => setTargetSearch(e.target.value)} onClear={() => setTargetSearch('')}
                  placeholder="상품명·ID 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 180 }} />
                <span style={{ fontSize: 11, color: '#9ca3af' }}>※ 세트상품만 표시됩니다.</span>
              </div>
              <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                <DataGrid menuId={MENU_ID} gridId="dw_set" columns={setCols} data={filteredSetList}
                  onRowClick={pickBaseSet} selectedRowIndex={selectedBaseIdx} showFooter={false}
                  emptyMessage={searched ? '세트상품이 없습니다.' : '조회 버튼을 눌러 상품을 불러오세요.'} />
              </div>
            </div>
            <div style={{ flex: '0 0 50%', minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <div style={{ padding: '6px 10px', display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid #f1f5f9', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#6d28d9' }}>세부옵션 선택 (클릭하여 선택/해제)</span>
                <ClearableInput value={optSearch} onChange={e => setOptSearch(e.target.value)} onClear={() => setOptSearch('')}
                  placeholder="상품명·ID 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 180 }} />
                {selectedCombo?.base_gd_id && (
                  <span style={{ fontSize: 11, color: '#9ca3af' }}>※ [{selectedCombo.base_gd_nm}]의 세트 구성품만 표시됩니다. 같은 행을 다시 클릭하면 해제됩니다.</span>
                )}
              </div>
              <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                <DataGrid menuId={MENU_ID} gridId="dw_opt" columns={optCols} data={filteredOptList}
                  onRowClick={toggleOption} showFooter={false}
                  emptyMessage={
                    !selectedCombo?.base_gd_id
                      ? '먼저 왼쪽 목록에서 세트상품을 선택하세요.'
                      : specialOptLoading ? '불러오는 중…'
                      : specialOptList.length === 0
                        ? `[${selectedCombo.base_gd_nm}]에 등록된 세트 구성이 없습니다. 먼저 "세트상품 등록" 화면에서 구성하세요.`
                        : '검색 결과가 없습니다.'
                  } />
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
          <div style={{ padding: 8, borderBottom: '1px solid #f1f5f9', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#334155', whiteSpace: 'nowrap' }}>보기 기준</span>
            <button type="button" onClick={() => changeListMode('target')}
              style={actionBtnStyle(listMode === 'target' ? '#0f766e' : '#fff', listMode === 'target' ? '#fff' : '#334155', listMode === 'target' ? '#0f766e' : '#cbd5e1', false)}>
              목표단품 기준
            </button>
            <button type="button" onClick={() => changeListMode('base')}
              style={actionBtnStyle(listMode === 'base' ? '#0f766e' : '#fff', listMode === 'base' ? '#fff' : '#334155', listMode === 'base' ? '#0f766e' : '#cbd5e1', false)}>
              세트상품 기준
            </button>
            <ClearableInput value={listSearch} onChange={e => setListSearch(e.target.value)} onClear={() => setListSearch('')}
              placeholder={listMode === 'base' ? '세트상품명 검색' : '목표단품명 검색'} className="placeholder-faint" style={{ ...INPUT_STYLE, width: 220 }} />
            <span style={{ fontSize: 11, color: '#1976d2' }}>
              {listMode === 'base'
                ? '※ 왼쪽에서 세트상품을 선택하면 오른쪽에 옵션조합별로 어떤 단품으로 등록됐는지 보입니다. 오른쪽 행을 클릭하면 [등록/수정] 탭으로 불러와 수정할 수 있습니다.'
                : '※ 왼쪽에서 목표단품을 선택하면 오른쪽에 구성이 보입니다. 오른쪽 행을 클릭하면 [등록/수정] 탭으로 불러와 수정할 수 있습니다.'}
            </span>
          </div>
          {listMode === 'base' ? (
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'row', overflow: 'hidden' }}>
              <div style={{ flex: '0 0 40%', minWidth: 0, borderRight: '2px solid #e2e8f0', overflow: 'hidden' }}>
                <DataGrid menuId={MENU_ID} gridId="dw_base_group" columns={BASE_GROUP_COLS} data={filteredBaseGroups}
                  onRowClick={(row) => setSelectedListBase(row.base_gd_id)} selectedRowIndex={selectedListBaseIdx} showFooter={false}
                  emptyMessage={searched ? '등록된 조합이 없습니다.' : '조회 버튼을 눌러 조합 목록을 불러오세요.'} />
              </div>
              <div style={{ flex: '0 0 60%', minWidth: 0, overflow: 'hidden' }}>
                <DataGrid menuId={MENU_ID} gridId="dw_base_detail" columns={BASE_DETAIL_COLS} data={baseDetailList}
                  onRowClick={selectExistingCombo} showFooter={false}
                  excelName="키오스크_옵션조합_매핑_세트상품기준"
                  emptyMessage={selectedListBase ? '등록된 조합이 없습니다.' : '왼쪽에서 세트상품을 선택하세요.'} />
              </div>
            </div>
          ) : (
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'row', overflow: 'hidden' }}>
              <div style={{ flex: '0 0 40%', minWidth: 0, borderRight: '2px solid #e2e8f0', overflow: 'hidden' }}>
                <DataGrid menuId={MENU_ID} gridId="dw_target_group" columns={TARGET_GROUP_COLS} data={filteredTargetGroups}
                  onRowClick={(row) => setSelectedListTarget(row.target_gd_id)} selectedRowIndex={selectedListTargetIdx} showFooter={false}
                  emptyMessage={searched ? '등록된 조합이 없습니다.' : '조회 버튼을 눌러 조합 목록을 불러오세요.'} />
              </div>
              <div style={{ flex: '0 0 60%', minWidth: 0, overflow: 'hidden' }}>
                <DataGrid menuId={MENU_ID} gridId="dw_target_detail" columns={DETAIL_COLS} data={targetDetailList}
                  onRowClick={selectExistingCombo} showFooter={false}
                  excelName="키오스크_옵션조합_매핑"
                  emptyMessage={selectedListTarget ? '구성이 없습니다.' : '왼쪽에서 목표단품을 선택하세요.'} />
              </div>
            </div>
          )}
        </>
      )}

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />

      {/* ── 목표단품 선택 팝업 (프로모션 등에서 쓰는 것과 동일한 공용 컴포넌트) ── */}
      <ProductSelectDialog
        show={targetPopup}
        h_id={filters.h_id}
        s_id={filters.s_id}
        shop_id={filters.shop_id || 'ALL'}
        singleSelect
        resetOnOpen
        onAdd={pickTargetItem}
        onAddMany={(rows) => { if (rows?.[0]) pickTargetItem(rows[0]); }}
        onClose={() => setTargetPopup(false)}
      />
    </div>
  );
};

export default GoodsKioskOptMapCret;
