/**
 * 상품분류 등록 (GoodsKindCret.jsx)
 * PB w_goods_kind_cret 변환
 *
 * 구조: 좌측 매장 선택 패널 + 우측 탭 3개 (소분류/중분류/대분류) 그리드
 * 각 탭 편집 가능, 다매장 분배(flag 체크) 지원
 */
import { useWizardTab } from './screenHelp';
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_goods_kind_cret';

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

/* ── 소분류 컬럼 (d_goods_minor_cret visible=1) ── */
const MINOR_COLUMNS = [
  { key: 'flag',             label: '분배',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'gdmr_id',         label: 'ID',             width: 80, editable: true },
  { key: 'gdmr_nm',         label: '소분류명',        width: 160, editable: true },
  { key: 'live_yn',         label: '사용',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'gdmj_id',         label: '중분류명',        width: 120, type: 'select', editable: true, _dddw: true },
  { key: 'sort_no',         label: '순서',           width: 55,  type: 'num', editable: true, noSum: true },
  { key: 'gdmr_dp_yn',     label: '화면보임',        width: 55,  align: 'center', type: 'checkbox', uncheckedValue: 'C' },
  { key: 'gdmr_prs_yn',    label: '구매',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'gdmr_footer_yn', label: '상품화살표',      width: 65,  align: 'center', type: 'checkbox' },
  { key: 'gdmr_hgt_row',   label: '세로줄수',        width: 60,  type: 'num', editable: true, noSum: true },
  { key: 'gdmr_wdt_row',   label: '가로칸수',        width: 60,  type: 'num', editable: true, noSum: true },
  { key: 'gdmr_dp_st',     label: '상품화면스타일',    width: 100, type: 'select', editable: true, options: [
    { value: '0', label: '투톤' }, { value: '1', label: '단색' }, { value: '2', label: '이미지' },
  ] },
  { key: 'gdmr_dp_color',  label: '바탕색',          width: 70,  editable: true },
  { key: 'if_id',           label: '연동ID',          width: 80,  editable: true },
  { key: 'tablet_use_yn',  label: '태블릿연동',  width: 100, align: 'center', type: 'checkbox' },
  { key: 'memo',            label: 'Memo',           width: 160, editable: true },
  { key: 'gdmr_eng_nm',    label: '분류명(영문)',     width: 120, editable: true },
  { key: 'gdmr_chn_nm',    label: '분류명(중국어)',   width: 120, editable: true },
  { key: 'gdmr_jpn_nm',    label: '분류명(일본어)',   width: 120, editable: true },
  { key: 'info',            label: 'Info',           width: 140, editable: true },
  { key: 'gdt_dn_yn',      label: '분석',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'gdmr_bsn_yn',   label: '판매',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'cret_usrid',      label: '등록ID',          width: 80 },
  { key: 'cret_dt',         label: '등록일',          width: 130, align: 'center', format: dtFmt },
  { key: 'mod_usrid',       label: '수정ID',          width: 80 },
  { key: 'mod_dt',          label: '수정일',          width: 130, align: 'center', format: dtFmt },
];

/* ── 중분류 컬럼 (d_goods_major_cret visible=1) ── */
const MAJOR_COLUMNS = [
  { key: 'flag',             label: '분배',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'gdmj_id',         label: 'ID',             width: 80, editable: true },
  { key: 'gdmj_nm',         label: '중분류명',        width: 160, editable: true },
  { key: 'gdh_id',          label: '대분류명',        width: 120, type: 'select', editable: true, _dddw: true },
  { key: 'gdmj_dp_yn',     label: '화면보임',        width: 55,  align: 'center', type: 'checkbox' },
  { key: 'gdmj_prs_yn',    label: '구매',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'live_yn',         label: '사용',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'if_id',           label: '연동ID',          width: 80,  editable: true },
  { key: 'memo',            label: 'Memo',           width: 160, editable: true },
  { key: 'info',            label: 'Info',           width: 160, editable: true },
  { key: 'sort_no',         label: '순서',           width: 55,  type: 'num', editable: true, noSum: true },
  { key: 'cret_usrid',      label: '등록ID',          width: 80 },
  { key: 'cret_dt',         label: '등록일',          width: 130, align: 'center', format: dtFmt },
  { key: 'mod_usrid',       label: '수정ID',          width: 80 },
  { key: 'mod_dt',          label: '수정일',          width: 130, align: 'center', format: dtFmt },
];

/* ── 대분류 컬럼 (d_goods_higher_cret visible=1) ── */
const HIGHER_COLUMNS = [
  { key: 'flag',             label: '분배',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'gdh_id',          label: 'ID',             width: 80, editable: true },
  { key: 'gdh_nm',          label: '대분류명',        width: 160, editable: true },
  { key: 'live_yn',         label: '사용',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'if_id',           label: '연동ID',          width: 80,  editable: true },
  { key: 'memo',            label: 'Memo',           width: 160, editable: true },
  { key: 'sort_no',         label: '순서',           width: 55,  type: 'num', editable: true, noSum: true },
  { key: 'cret_usrid',      label: '등록ID',          width: 80 },
  { key: 'cret_dt',         label: '등록일',          width: 130, align: 'center', format: dtFmt },
  { key: 'mod_usrid',       label: '수정ID',          width: 80 },
  { key: 'mod_dt',          label: '수정일',          width: 130, align: 'center', format: dtFmt },
];

/* ── 매장 선택 컬럼 ── */
const SHOP_COLUMNS = [
  { key: 'use_yn',   label: '등록', width: 50, align: 'center', type: 'checkbox' },
  { key: 'shop_nm',  label: '매장명', width: 130 },
  { key: 'shop_id',  label: '매장ID', width: 70 },
];

const TAB_LIST = [
  { key: 'minor',  label: '상품 소분류' },
  { key: 'major',  label: '상품 중분류' },
  { key: 'higher', label: '상품 대분류' },
];

const selectStyle = { height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 4px', maxWidth: 140 };

const GoodsKindCret = ({ user, onClose }) => {
  /** 매장 사용자(ccu_st='S')는 좌측 매장 선택 패널을 숨긴다 (자기 매장 고정) */
  const isShopUser = user?.ccu_st === 'S';
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);
  const uidRef = useRef(0);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [activeTab, setActiveTab] = useState('minor');
  useWizardTab('m_goods_kind_cret', setActiveTab);   // [2026-12-03] 도움말 '상품 등록 순서' [화면 열기] → 대·중·소분류 탭
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  // 선택 행 인덱스 (탭별)
  const [selectedIdx, setSelectedIdx] = useState(-1);
  // 전체조회 체크
  const [showAll, setShowAll] = useState(false);
  // 화면보임만 조회 (소분류 탭 cbx_1)
  const [dpOnlyFilter, setDpOnlyFilter] = useState(false);
  // 판매만 조회 (소분류 탭 gdmr_bsn_yn)
  const [bsnYnFilter, setBsnYnFilter] = useState(true);

  // 각 탭 데이터
  const [minorData, setMinorData] = useState([]);
  const [majorData, setMajorData] = useState([]);
  const [higherData, setHigherData] = useState([]);

  // 매장 선택
  const [shopData, setShopData] = useState([]);
  const [shopPanelOpen, setShopPanelOpen] = useState(true);

  // 드롭다운 옵션
  const [gdhOptions, setGdhOptions] = useState([]);
  const [gdmjOptions, setGdmjOptions] = useState([]);

  // 필터값 (중분류 탭: 대분류 필터, 소분류 탭: 대분류+중분류 필터)
  const [filterGdh, setFilterGdh] = useState('');
  const [filterGdmj, setFilterGdmj] = useState('');

  useEffect(() => { return () => { searchCtrlRef.current?.abort(); }; }, []);

  // 특정 매장 선택 여부
  const isShopSelected = filters.shop_id && filters.shop_id !== 'ALL';

  // 상단 브랜드/매장 변경 시 자동 재조회 (PB dw_shop itemchanged)
  const prevFiltersRef = useRef(filters);
  useEffect(() => {
    const prev = prevFiltersRef.current;
    prevFiltersRef.current = filters;
    if (prev.s_id === filters.s_id && prev.shop_id === filters.shop_id) return;
    if (!filters.s_id) return;
    if (!searched && prev.s_id === filters.s_id) return;
    doSearch();
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── _uid 부여 + 원본 ID 보존 헬퍼 ── */
  const withUid = (rows) => (rows || []).map(r => ({
    ...r, _uid: ++uidRef.current,
    _orig_gdh_id: r.gdh_id || '', _orig_gdmj_id: r.gdmj_id || '', _orig_gdmr_id: r.gdmr_id || '',
  }));

  /* ── 조회 ── */
  const doSearch = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }

    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;

    const liveYn = showAll ? 'Y' : 'N';
    const params = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', live_yn: liveYn };

    setLoading(true);
    try {
      const opts = { signal: ctrl.signal };

      if (activeTab === 'minor') {
        const [data, shops, gdh, gdmj] = await Promise.all([
          apiFetchRaw('/api/goods-kind-cret/minor', { ...params, gdmj_id: filterGdmj, bsn_yn: bsnYnFilter ? 'Y' : 'N' }, opts),
          apiFetchRaw('/api/goods-kind-cret/shop-sel', { h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id }, opts),
          apiFetchRaw('/api/goods-kind-cret/gdh-options', params, opts),
          apiFetchRaw('/api/goods-kind-cret/gdmj-options', { ...params, gdh_id: filterGdh }, opts),
        ]);
        setMinorData(withUid(data));
        buildShopPanel(shops);
        setGdhOptions(gdh || []);
        setGdmjOptions(gdmj || []);
      } else if (activeTab === 'major') {
        const [data, shops, gdh] = await Promise.all([
          apiFetchRaw('/api/goods-kind-cret/major', { ...params, gdh_id: filterGdh }, opts),
          apiFetchRaw('/api/goods-kind-cret/shop-sel', { h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id }, opts),
          apiFetchRaw('/api/goods-kind-cret/gdh-options', params, opts),
        ]);
        setMajorData(withUid(data));
        buildShopPanel(shops);
        setGdhOptions(gdh || []);
      } else {
        const [data, shops] = await Promise.all([
          apiFetchRaw('/api/goods-kind-cret/higher', params, opts),
          apiFetchRaw('/api/goods-kind-cret/shop-sel', { h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id }, opts),
        ]);
        setHigherData(withUid(data));
        buildShopPanel(shops);
      }
      setSearched(true);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  };

  /* ── 매장 패널 구성 (§14 조건 분기) ── */
  const buildShopPanel = (shops) => {
    if (isShopSelected) {
      const selected = (shops || []).filter(s => s.shop_id === filters.shop_id);
      setShopData(selected.map(s => ({ ...s, use_yn: 'Y' })));
    } else {
      const list = (shops || []).map(s => ({ ...s, use_yn: s.use_yn || 'N' }));
      if (!list.some(s => s.shop_id === 'ALL')) {
        list.unshift({ shop_id: 'ALL', shop_nm: '전체(ALL)', use_yn: 'Y' });
      }
      setShopData(list);
    }
  };

  /* ── 활성 탭 정보 ── */
  const getActiveInfo = () => {
    if (activeTab === 'minor')  return { data: minorData, setData: setMinorData, tabType: 'minor',  nameKey: 'gdmr_nm', nameLabel: '소분류명', idKey: 'gdmr_id', parentKey: 'gdmj_id', parentLabel: '중분류' };
    if (activeTab === 'major')  return { data: majorData, setData: setMajorData, tabType: 'major',  nameKey: 'gdmj_nm', nameLabel: '중분류명', idKey: 'gdmj_id', parentKey: 'gdh_id',  parentLabel: '대분류' };
    return { data: higherData, setData: setHigherData, tabType: 'higher', nameKey: 'gdh_nm', nameLabel: '대분류명', idKey: 'gdh_id' };
  };

  /* ── 상위분류 필수 검증 (중분류→대분류, 소분류→중분류) ── */
  const findNoParentRow = (rows, parentKey, nameKey) => {
    if (!parentKey) return null;
    return rows.find(r => !String(r[parentKey] ?? '').trim()) || null;
  };

  /* ── 삭제: 선택 행 삭제 ── */
  const doDelete = () => {
    const { data, setData: setActiveData, tabType, idKey } = getActiveInfo();
    const filteredRef = activeTab === 'minor' ? filteredMinorRef : activeTab === 'major' ? filteredMajorRef : filteredHigherRef;
    const filtered = filteredRef.current || [];
    if (selectedIdx < 0 || selectedIdx >= filtered.length) {
      showMsg('삭제할 행을 선택하세요.');
      return;
    }
    const target = filtered[selectedIdx];
    const idVal = (target[idKey] || '').trim();

    // 신규 행(ID 비어있음)이면 로컬에서만 제거
    if (!idVal) {
      setActiveData(prev => prev.filter(r => r._uid !== target._uid));
      setSelectedIdx(-1);
      return;
    }

    setConfirmDlg({
      show: true,
      message: `[${idVal}] 행을 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch(
            `/api/goods-kind-cret/delete?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id || 'ALL')}`,
            null,
            { method: 'POST', body: JSON.stringify({ tab_type: tabType, id_value: idVal }) },
          );
          if (!result) return;
          showMsg('삭제 완료');
          setSelectedIdx(-1);
          doSearch();
        } catch (e) { showMsg('삭제 오류: ' + e.message); }
        finally { setLoading(false); }
      },
    });
  };

  /* ── 저장: _dirty 행 → 현재 매장에 저장 + flag='Y' 행 → 선택 매장에 분배 ── */
  const doSave = () => {
    const { data, tabType, nameKey, nameLabel, parentKey, parentLabel } = getActiveInfo();
    const dirtyRows = data.filter(r => r._dirty);
    const flaggedRows = data.filter(r => r.flag === 'Y');

    if (dirtyRows.length === 0 && flaggedRows.length === 0) {
      showMsg('수정된 데이터가 없습니다.'); return;
    }

    // 이름 미입력 검증 (dirty + flagged 합집합)
    const checkRows = [...new Map([...dirtyRows, ...flaggedRows].map(r => [r._uid, r])).values()];
    const noName = checkRows.find(r => !(r[nameKey] || '').trim());
    if (noName) { showMsg(`${nameLabel}이(가) 입력되지 않은 항목이 있습니다.`); return; }

    // 상위분류 필수 (중분류 저장 → 대분류 / 소분류 저장 → 중분류)
    const noParent = findNoParentRow(checkRows, parentKey, nameKey);
    if (noParent) {
      showMsg(`[${(noParent[nameKey] || '').trim() || '(이름없음)'}] 행의 ${parentLabel}을(를) 선택하세요.`);
      return;
    }

    // 분배 대상 매장
    const targetShops = flaggedRows.length > 0
      ? shopData.filter(r => r.use_yn === 'Y' && r.shop_id !== 'ALL')
      : [];

    if (flaggedRows.length > 0 && targetShops.length === 0) {
      showMsg('분배할 매장을 선택하세요.'); return;
    }

    const shopIds = isShopSelected ? [filters.shop_id] : ['ALL'];
    const msgs = [];
    if (dirtyRows.length > 0) {
      const shopLabel = isShopSelected ? `매장 [${filters.shop_id}]` : '전체 매장(ALL)';
      msgs.push(`수정 ${dirtyRows.length}건 → ${shopLabel} 저장`);
    }
    if (flaggedRows.length > 0) {
      msgs.push(`분배 ${flaggedRows.length}건 → ${targetShops.length}개 매장 분배`);
    }

    setConfirmDlg({
      show: true,
      message: msgs.join('\n') + '\n\n저장하시겠습니까?',
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const results = [];

          // 1) _dirty 행 저장 (현재 매장)
          if (dirtyRows.length > 0) {
            const saveResult = await apiFetch(
              `/api/goods-kind-cret/save?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(shopIds[0])}`,
              null,
              { method: 'POST', body: JSON.stringify({ tab_type: tabType, rows: dirtyRows }) },
            );
            if (!saveResult) return;
            results.push(`저장 ${saveResult.saved}건`);
          }

          // 2) flag='Y' 행 → 선택 매장에 분배 (insert/update)
          if (flaggedRows.length > 0 && targetShops.length > 0) {
            const distResult = await apiFetch(
              `/api/goods-kind-cret/distribute?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}`,
              null,
              {
                method: 'POST',
                body: JSON.stringify({
                  tab_type: tabType,
                  target_shop_ids: targetShops.map(s => s.shop_id),
                  rows: flaggedRows,
                }),
              },
            );
            if (!distResult) return;
            results.push(`분배 ${distResult.saved}건 (${targetShops.length}개 매장)`);
          }

          showMsg(`완료: ${results.join(', ')}`);
          doSearch();
        } catch (e) { showMsg('저장 오류: ' + e.message); }
        finally { setLoading(false); }
      },
    });
  };

  /* ── 분배: flag='Y' 행 → 좌측 선택 매장에 분배 ── */
  const doDistribute = () => {
    const { data, setData: setActiveData, tabType, nameKey, nameLabel, parentKey, parentLabel } = getActiveInfo();
    const flagged = data.filter(r => r.flag === 'Y');
    if (flagged.length === 0) { showMsg('분배할 항목을 선택하세요. (분배 체크박스)'); return; }

    const noName = flagged.find(r => !(r[nameKey] || '').trim());
    if (noName) { showMsg(`${nameLabel}이(가) 입력되지 않은 항목이 있습니다.`); return; }

    // 상위분류 필수 (중분류 분배 → 대분류 / 소분류 분배 → 중분류)
    const noParent = findNoParentRow(flagged, parentKey, nameKey);
    if (noParent) {
      showMsg(`[${(noParent[nameKey] || '').trim() || '(이름없음)'}] 행의 ${parentLabel}을(를) 선택하세요.`);
      return;
    }

    const targetShops = shopData.filter(r => r.use_yn === 'Y');
    const realShopCount = targetShops.filter(r => r.shop_id !== 'ALL').length;
    if (realShopCount === 0) { showMsg('분배할 매장을 선택하세요.'); return; }

    setConfirmDlg({
      show: true,
      message: `분배 선택한 ${flagged.length}건을\n${realShopCount}개 매장에 분배하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('분배 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch(
            `/api/goods-kind-cret/distribute?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}`,
            null,
            {
              method: 'POST',
              body: JSON.stringify({
                tab_type: tabType,
                target_shop_ids: targetShops.map(s => s.shop_id),
                rows: flagged,
              }),
            },
          );
          if (!result) return;
          showMsg(`분배 완료: ${result.saved}건`);
          setActiveData(prev => prev.map(r => ({ ...r, flag: 'N' })));
        } catch (e) { showMsg('분배 오류: ' + e.message); }
        finally { setLoading(false); }
      },
    });
  };

  /* ── 순서 자동 계산 (기존 max + 10, 10단위) ── */
  const calcNextSortNo = (data) => {
    const max = data.reduce((m, r) => Math.max(m, Number(r.sort_no) || 0), 0);
    return Math.ceil((max + 1) / 10) * 10;
  };

  /* ── 신규 행 추가 후 분류명 셀 편집 포커스 ── */
  const pendingFocusRef = useRef(null);
  useEffect(() => {
    if (!pendingFocusRef.current) return;
    const { nameKey } = pendingFocusRef.current;
    pendingFocusRef.current = null;
    // 데이터 변경 후 렌더링 대기 → 마지막 행의 분류명 셀 클릭
    requestAnimationFrame(() => {
      setTimeout(() => {
        const { data: curData } = getActiveInfo();
        const lastIdx = curData.length - 1;
        if (lastIdx < 0) return;
        // 해당 탭의 컬럼에서 nameKey 인덱스 찾기
        const cols = activeTab === 'minor' ? minorColumns : activeTab === 'major' ? majorColumns : higherColumns;
        const colIdx = cols.findIndex(c => c.key === nameKey);
        if (colIdx < 0) return;
        // DataGrid 내부 스크롤 → 마지막 행으로 이동
        const gridWrap = document.querySelector('.data-grid-wrap .data-grid-body');
        if (gridWrap) gridWrap.scrollTop = gridWrap.scrollHeight;
        // 약간의 딜레이 후 셀 클릭
        setTimeout(() => {
          const rows = document.querySelectorAll('.data-grid-body tbody tr:not([aria-hidden])');
          const lastTr = rows[rows.length - 1];
          if (!lastTr) return;
          const td = lastTr.querySelectorAll('td')[colIdx];
          if (!td) return;
          td.click(); // 셀 선택
          const span = td.querySelector('span');
          if (span) span.click(); // 편집 모드 진입
        }, 50);
      }, 0);
    });
  }); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 신규 행 ── */
  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }

    if (activeTab === 'higher') {
      const nextSort = calcNextSortNo(higherData);
      setHigherData(prev => [...prev, {
        _uid: ++uidRef.current, _dirty: true, _isNew: true, flag: 'N',
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
        gdh_id: '', gdh_nm: '', live_yn: 'Y', if_id: '', memo: '', info: '', sort_no: nextSort,
      }]);
      pendingFocusRef.current = { nameKey: 'gdh_nm' };
    } else if (activeTab === 'major') {
      const nextSort = calcNextSortNo(majorData);
      setMajorData(prev => [...prev, {
        _uid: ++uidRef.current, _dirty: true, _isNew: true, flag: 'N',
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
        gdmj_id: '', gdmj_nm: '', gdh_id: filterGdh || '', gdmj_dp_yn: 'Y', gdmj_prs_yn: 'N',
        live_yn: 'Y', if_id: '', memo: '', info: '', sort_no: nextSort,
      }]);
      pendingFocusRef.current = { nameKey: 'gdmj_nm' };
    } else {
      const nextSort = calcNextSortNo(minorData);
      setMinorData(prev => [...prev, {
        _uid: ++uidRef.current, _dirty: true, _isNew: true, flag: 'N',
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
        gdmr_id: '', gdmr_nm: '', gdmj_id: filterGdmj || '',
        // PB w_goods_kind_cret 신규 소분류 기본값. 색상 3컬럼은 NULL(0 아님)
        gdmr_dp_yn: 'Y', gdmr_dp_color: null, gdmr_dp_color_fcs: null, gdmr_dp_color_text: null,
        gdmr_text_size: 10, gdmr_dp_aln: 'C', gdmr_bsn_yn: 'Y', gdmr_prs_yn: 'Y',
        gdmr_footer_yn: 'N', gdmr_hgt_row: null, gdmr_wdt_row: 5,
        gdmr_dp_st: '0', tablet_use_yn: 'N', gdt_dn_yn: 'N', gdmr_eng_nm: '',
        gdmr_chn_nm: '', gdmr_jpn_nm: '',
        live_yn: 'Y', if_id: '', memo: '', info: '', sort_no: nextSort,
      }]);
      pendingFocusRef.current = { nameKey: 'gdmr_nm' };
    }
  };

  const onButton = (action) => {
    if (action === 'new') doNew();
    if (action === 'search') doSearch();
    if (action === 'delete') doDelete();
    if (action === 'save') doSave();
    if (action === 'close') onClose?.();
  };

  /* ── 셀 변경: _uid로 원본 매칭 (§14 filteredRef 패턴) ── */
  const filteredMinorRef = useRef([]);
  const filteredMajorRef = useRef([]);
  const filteredHigherRef = useRef([]);

  const makeCellHandler = (setData, filteredRef) => (rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData(prev => prev.map(r => r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r));
  };

  const handleMinorCell = useCallback(makeCellHandler(setMinorData, filteredMinorRef), []);
  const handleMajorCell = useCallback(makeCellHandler(setMajorData, filteredMajorRef), []);
  const handleHigherCell = useCallback(makeCellHandler(setHigherData, filteredHigherRef), []);

  const handleShopCell = useCallback((rowIdx, key, value) => {
    setShopData(prev => {
      const next = [...prev];
      if (next[rowIdx].shop_id === 'ALL') return prev;
      next[rowIdx] = { ...next[rowIdx], [key]: value };
      return next;
    });
  }, []);

  /* ── 셀 더블클릭: checkbox/select 일괄 적용 (PB doubleclicked) ── */
  const handleCellDblClick = useCallback((row, rowIdx, col) => {
    if (col.type !== 'checkbox' && col.type !== 'select') return;
    const value = row[col.key];
    const label = col.label || col.key;
    const { setData: setActiveData } = getActiveInfo();
    const filteredRef = activeTab === 'minor' ? filteredMinorRef : activeTab === 'major' ? filteredMajorRef : filteredHigherRef;

    setConfirmDlg({
      show: true,
      message: `[${label}] 컬럼을\n${rowIdx + 1}행부터 마지막 행까지\n동일 값으로 설정하시겠습니까?`,
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        const filtered = filteredRef.current;
        const targetUids = new Set();
        for (let i = rowIdx; i < filtered.length; i++) targetUids.add(filtered[i]._uid);
        setActiveData(prev => prev.map(r =>
          targetUids.has(r._uid) ? { ...r, [col.key]: value, _dirty: true } : r
        ));
      },
    });
  }, [activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 매장 전체 선택/해제 ── */
  const toggleAllShops = useCallback(() => {
    const allChecked = shopData.every(r => r.use_yn === 'Y');
    setShopData(prev => prev.map(r => ({ ...r, use_yn: allChecked ? 'N' : 'Y' })));
  }, [shopData]);

  /* ── 소분류 컬럼에 중분류 DDDW 주입 + 매장 선택 시 분배 컬럼 제거 ── */
  const minorColumns = useMemo(() => {
    const opts = gdmjOptions.map(g => ({ value: g.gdmj_id, label: g.gdmj_nm }));
    let cols = MINOR_COLUMNS;
    if (isShopSelected) cols = cols.filter(c => c.key !== 'flag');
    return cols.map(col =>
      col._dddw && col.key === 'gdmj_id' ? { ...col, options: opts } : col
    );
  }, [gdmjOptions, isShopSelected]);

  /* ── 중분류 컬럼에 대분류 DDDW 주입 + 매장 선택 시 분배 컬럼 제거 ── */
  const majorColumns = useMemo(() => {
    const opts = gdhOptions.map(g => ({ value: g.gdh_id, label: g.gdh_nm }));
    let cols = MAJOR_COLUMNS;
    if (isShopSelected) cols = cols.filter(c => c.key !== 'flag');
    return cols.map(col =>
      col._dddw && col.key === 'gdh_id' ? { ...col, options: opts } : col
    );
  }, [gdhOptions, isShopSelected]);

  /* ── 대분류 컬럼: 매장 선택 시 분배 컬럼 제거 ── */
  const higherColumns = useMemo(() => {
    if (isShopSelected) return HIGHER_COLUMNS.filter(c => c.key !== 'flag');
    return HIGHER_COLUMNS;
  }, [isShopSelected]);

  /* ── 소분류 필터 (화면보임만 cbx_1) ── */
  const filteredMinorData = useMemo(() => {
    const result = !dpOnlyFilter ? minorData : minorData.filter(r => r.gdmr_dp_yn === 'Y');
    filteredMinorRef.current = result;
    return result;
  }, [minorData, dpOnlyFilter]);

  // 중분류/대분류는 필터 없지만 ref 동기화
  useMemo(() => { filteredMajorRef.current = majorData; }, [majorData]);
  useMemo(() => { filteredHigherRef.current = higherData; }, [higherData]);

  /* ── 대분류 필터 변경 → 중분류 옵션 리로드 ── */
  const onFilterGdhChange = useCallback(async (val) => {
    setFilterGdh(val);
    setFilterGdmj('');
    if (!filters.s_id || !filters.shop_id) return;
    try {
      const data = await apiFetch('/api/goods-kind-cret/gdmj-options', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, gdh_id: val,
      });
      if (data) setGdmjOptions(data);
    } catch { /* ignore */ }
  }, [apiFetch, filters]);

  const shopPanelWidth = shopPanelOpen ? 280 : 40;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* ── 툴바 ── */}
      <PageToolbar
        user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={onButton}
      >
        <div className="toolbar-radio-group">
          <label>
            <input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} />
            <span>전체조회</span>
          </label>
        </div>
      </PageToolbar>

      {/* ── 탭 바 + 필터 ── */}
      <div style={{ display: 'flex', alignItems: 'center', borderBottom: '1px solid #e0e0e0', background: '#fafafa', padding: '0 10px', gap: 8 }}>
        <div className="tab-header">
          {TAB_LIST.map(t => (
            <button type="button" key={t.key}
              className={`tab-btn ${activeTab === t.key ? 'active' : ''}`}
              onClick={() => { setActiveTab(t.key); setSearched(false); }}>
              {t.label}
            </button>
          ))}
        </div>

        <div style={{ width: 1, height: 22, background: '#ccc', margin: '0 6px' }} />

        {/* 소분류 탭: 대분류·중분류 필터 + 화면보임 체크 */}
        {activeTab === 'minor' && (
          <>
            <label className="filter-label">대분류</label>
            <select value={filterGdh} onChange={e => onFilterGdhChange(e.target.value)} style={selectStyle}>
              <option value="">전체</option>
              {gdhOptions.map(g => <option key={g.gdh_id} value={g.gdh_id}>{g.gdh_nm}</option>)}
            </select>
            <label className="filter-label">중분류</label>
            <select value={filterGdmj} onChange={e => setFilterGdmj(e.target.value)} style={selectStyle}>
              <option value="">전체</option>
              {gdmjOptions.map(g => <option key={g.gdmj_id} value={g.gdmj_id}>{g.gdmj_nm}</option>)}
            </select>
            <label style={{ fontSize: 12, marginLeft: 8, display: 'flex', alignItems: 'center', gap: 3 }}>
              <input type="checkbox" checked={bsnYnFilter} onChange={e => setBsnYnFilter(e.target.checked)} />
              판매
            </label>
            <label style={{ fontSize: 12, marginLeft: 8, display: 'flex', alignItems: 'center', gap: 3 }}>
              <input type="checkbox" checked={dpOnlyFilter} onChange={e => setDpOnlyFilter(e.target.checked)} />
              화면보임만 조회
            </label>
          </>
        )}

        {/* 중분류 탭: 대분류 필터 */}
        {activeTab === 'major' && (
          <>
            <label className="filter-label">대분류</label>
            <select value={filterGdh} onChange={e => setFilterGdh(e.target.value)} style={selectStyle}>
              <option value="">전체</option>
              {gdhOptions.map(g => <option key={g.gdh_id} value={g.gdh_id}>{g.gdh_nm}</option>)}
            </select>
          </>
        )}
      </div>

      {/* ── 본문: 좌측 매장 + 우측 그리드 ── */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden', gap: 4 }}>
        {/* ── 좌측: 매장 선택 패널 (매장 사용자에게는 숨김) ── */}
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
            }} onClick={() => setShopPanelOpen(prev => !prev)}
               title={shopPanelOpen ? '매장 패널 접기' : '매장 패널 펼치기'}>
              {shopPanelOpen ? '◀ 매장 선택' : '▶'}
            </div>
            {shopPanelOpen && (
              <>
                {!isShopSelected && (
                  <div style={{ padding: '4px 6px', borderBottom: '1px solid #eee', display: 'flex', gap: 4 }}>
                    <button type="button" className="shop-toggle-btn" onClick={toggleAllShops}>전체 선택/해제</button>
                    <button type="button" className="shop-toggle-btn distribute" onClick={doDistribute}>분배</button>
                  </div>
                )}
                <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                  <DataGrid menuId={MENU_ID} gridId="dw_shop_sel" columns={SHOP_COLUMNS}
                    data={shopData}
                    onCellChange={isShopSelected ? undefined : handleShopCell}
                    emptyMessage={searched ? '매장 없음' : '조회하세요'} excelName="매장선택" />
                </div>
              </>
            )}
          </div>
        )}

        {/* ── 우측: 탭별 그리드 ── */}
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          {activeTab === 'minor' && (
            <DataGrid menuId={MENU_ID} gridId="dw_1" columns={minorColumns}
              data={filteredMinorData} onCellChange={handleMinorCell}
              onCellDblClick={handleCellDblClick}
              onRowClick={(row, idx) => setSelectedIdx(idx)}
              cancelField=""
              excelName="소분류"
              emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
          )}
          {activeTab === 'major' && (
            <DataGrid menuId={MENU_ID} gridId="dw_2" columns={majorColumns}
              data={majorData} onCellChange={handleMajorCell}
              onCellDblClick={handleCellDblClick}
              onRowClick={(row, idx) => setSelectedIdx(idx)}
              cancelField=""
              excelName="중분류"
              emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
          )}
          {activeTab === 'higher' && (
            <DataGrid menuId={MENU_ID} gridId="dw_3" columns={higherColumns}
              data={higherData} onCellChange={handleHigherCell}
              onCellDblClick={handleCellDblClick}
              onRowClick={(row, idx) => setSelectedIdx(idx)}
              cancelField=""
              excelName="대분류"
              emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
          )}
        </div>
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default GoodsKindCret;
