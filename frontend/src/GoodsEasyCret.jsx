/**
 * 상품 PLU 관리 (GoodsEasyCret.jsx)
 * PB w_goods_easy_cret 변환
 *
 * 구조: 소분류 선택 → PLU 그리드 (CSS Grid) → 설정 패널
 * - 일반 소분류(gdmr): goods 테이블, 비활성만 가능 (live_yn='N')
 * - 변환 소분류(gdtmr): goods_transform 테이블, 추가/삭제 자유
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';
import './GoodsEasyCret.css';

const MENU_ID = 'goods_easy_cret';
const API = '/api/goods-easy-cret';

/* ── POS 고정 픽셀 상수 (PB DataWindow 기준) ── */
const MINOR_BTN_W = 112;   // 소분류 버튼 너비 (px)
const MINOR_BTN_H = 48;    // 소분류 버튼 높이 (px)
const MINOR_COLS  = 5;     // 소분류 고정 5칸
const PLU_BTN_H   = 72;    // PLU 버튼 높이 (px) - 상품명+가격 2줄
const MINOR_GRID_W = MINOR_BTN_W * MINOR_COLS;  // 소분류 그리드 너비 = 560px
const PLU_GRID_W = 600;  // PLU 그리드 너비 (POS 상품영역 기준)
// PLU 그리드 고정 높이: 소분류 줄수별 (1줄=435, 2줄=385, 3줄=335)
const PLU_GRID_H_BY_ROWS = { 1: 435, 2: 385, 3: 335 };

/* PB long color → CSS hex (#RRGGBB)
   PB 색상 규칙:
   - -1 또는 null : 색상 미지정 → null 반환 (CSS 기본값 사용)
   -  0           : "상위 색상 상속" → null 반환 (호출 측에서 소분류 색상 적용)
   -  양수        : 실제 RGB 값 */
const pbColorToCss = (c) => {
  if (c == null || c <= 0) return null;
  const r = c & 0xFF;
  const g = (c >> 8) & 0xFF;
  const b = (c >> 16) & 0xFF;
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
};

/* PLU 버튼 색상 결정 (PB: gd_dp_color=0이면 소분류 색상 상속) */
const resolvePluBg = (pluColor, minorColor) => {
  return pbColorToCss(pluColor) || pbColorToCss(minorColor) || null;
};
const resolvePluFg = (pluColor, minorColor) => {
  return pbColorToCss(pluColor) || pbColorToCss(minorColor) || null;
};

/* CSS hex → PB long color */
const cssToPbColor = (hex) => {
  if (!hex) return -1;
  const h = hex.replace('#', '');
  const r = parseInt(h.substring(0, 2), 16);
  const g = parseInt(h.substring(2, 4), 16);
  const b = parseInt(h.substring(4, 6), 16);
  return r + g * 256 + b * 65536;
};

const GoodsEasyCret = ({ user, onClose }) => {
  /* ── 필터 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || 'ALL', shop_id: user?.shop_id || 'ALL',
  });

  /* ── 상태 ── */
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [toast, setToast] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);
  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2000);
  }, []);

  /* ── 소분류 ── */
  const [minors, setMinors] = useState([]);
  const [selectedMinorId, setSelectedMinorId] = useState(null);
  const [minorRows, setMinorRows] = useState(2); // 소분류 표시 줄수
  const [minorOffset, setMinorOffset] = useState(0); // 소분류 페이지 오프셋 (행 단위)
  const [onlyWithPlu, setOnlyWithPlu] = useState(false); // 상품 있는 분류만 표시

  /* ── PLU ── */
  const [pluItems, setPluItems] = useState([]);
  const [selectedPluIdx, setSelectedPluIdx] = useState(-1);
  const [pluOffset, setPluOffset] = useState(0);  // 페이지 오프셋 (표시 시작 인덱스)
  const [showPageArrows, setShowPageArrows] = useState(false); // 페이지이동 화살표 표시 여부

  /* ── 상품마스터 (gdtmr 전용) ── */
  const [masterGoods, setMasterGoods] = useState([]);
  const [masterSearch, setMasterSearch] = useState('');

  /* ── 설정 패널 ── */
  const [settingsOpen, setSettingsOpen] = useState(true);

  /* ── refs ── */
  const searchCtrlRef = useRef(null);
  const pluCtrlRef = useRef(null);
  const { apiFetch } = useAbort();

  useEffect(() => () => {
    searchCtrlRef.current?.abort();
    pluCtrlRef.current?.abort();
  }, []);

  /* ── 선택된 소분류 객체 ── */
  const selectedMinor = useMemo(
    () => minors.find(m => m.gdmr_id === selectedMinorId) || null,
    [minors, selectedMinorId],
  );

  /* ── 표시용 소분류 목록 (상품 있는 분류만 필터) ── */
  const minorsView = useMemo(() => {
    if (!onlyWithPlu) return minors;
    return minors.filter(m => (m.plu_cnt || 0) > 0);
  }, [minors, onlyWithPlu]);

  const isTransform = selectedMinor?.flag === 'gdtmr';

  /* ── 소분류 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.'); return; }

    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };

    setLoading(true);
    try {
      const params = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id };
      const data = await apiFetchRaw(`${API}/minor-list`, params, opts);
      if (!data) return;
      setMinors(data || []);
      setMinorOffset(0);
      setSearched(true);
      setSelectedMinorId(null);
      setPluItems([]);
      setSelectedPluIdx(-1);
      setMasterGoods([]);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg(`조회 오류: ${e.message}`);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  /* ── 브랜드/매장 변경 시 자동 조회 ── */
  const prevFiltersRef = useRef(filters);
  useEffect(() => {
    const prev = prevFiltersRef.current;
    prevFiltersRef.current = filters;
    if (prev.s_id === filters.s_id && prev.shop_id === filters.shop_id) return;
    if (!filters.s_id || !filters.shop_id || filters.shop_id === 'ALL') return;
    if (!searched && prev.s_id === filters.s_id) return;
    doSearch();
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 소분류 변경 시 화살표 표시 여부 초기화 ── */
  useEffect(() => {
    if (!selectedMinor) { setShowPageArrows(false); return; }
    const key = selectedMinor.flag === 'gdtmr' ? 'gdtmr_footer_yn' : 'gdmr_footer_yn';
    setShowPageArrows(selectedMinor[key] === 'Y');
  }, [selectedMinorId]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 소분류 선택 → PLU 로드 ── */
  const loadPlu = useCallback(async (minor) => {
    if (!minor) return;
    setSelectedMinorId(minor.gdmr_id);
    setSelectedPluIdx(-1);
    setPluOffset(0);

    pluCtrlRef.current?.abort();
    const ctrl = new AbortController();
    pluCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };

    const params = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, gdmr_id: minor.gdmr_id };

    setLoading(true);
    try {
      if (minor.flag === 'gdtmr') {
        // PLU(가상)분류: PLU + 상품마스터 병렬 조회
        const [plu, master] = await Promise.all([
          apiFetchRaw(`${API}/transform-plu`, params, opts),
          apiFetchRaw(`${API}/goods-master`, { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id }, opts),
        ]);
        if (!plu) return;
        setPluItems(plu || []);
        setMasterGoods(master || []);
      } else {
        // 일반소분류: PLU만 조회
        const plu = await apiFetchRaw(`${API}/goods-plu`, params, opts);
        if (!plu) return;
        setPluItems(plu || []);
        setMasterGoods([]);
      }
    } catch (e) {
      if (e.name !== 'AbortError') showMsg(`PLU 조회 오류: ${e.message}`);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  /* ── 소분류 설정 저장 ── */
  const saveMinorSettings = useCallback(async (settingsObj) => {
    if (!selectedMinor) return;
    setLoading(true);
    try {
      const res = await apiFetch(`${API}/minor-settings`, null, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
          flag: selectedMinor.flag, gdmr_id: selectedMinor.gdmr_id,
          settings: settingsObj,
        }),
      });
      if (!res) return;
      // 로컬 갱신
      setMinors(prev => prev.map(m =>
        m.gdmr_id === selectedMinor.gdmr_id
          ? { ...m, ...settingsObj }
          : m
      ));
      showMsg('설정 저장 완료');
    } catch (e) {
      showMsg(`설정 저장 오류: ${e.message}`);
    } finally {
      setLoading(false);
    }
  }, [selectedMinor, filters, apiFetch]);

  /* ── PLU 순서/속성 저장 ── */
  const savePlu = useCallback(async () => {
    if (!selectedMinor || pluItems.length === 0) { showMsg('저장할 PLU가 없습니다.'); return; }

    setConfirmDlg({
      show: true,
      message: `${pluItems.length}건의 PLU를 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const items = pluItems.map((p, i) => ({ ...p, sort_no: (i + 1) * 10 }));
          if (isTransform) {
            await apiFetch(`${API}/transform-plu`, null, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
                gdmr_id: selectedMinor.gdmr_id, items,
              }),
            });
          } else {
            await apiFetch(`${API}/goods-plu`, null, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, items,
              }),
            });
          }
          showMsg('PLU 저장 완료');
          loadPlu(selectedMinor); // 재조회
        } catch (e) {
          showMsg(`PLU 저장 오류: ${e.message}`);
        } finally {
          setLoading(false);
        }
      },
    });
  }, [selectedMinor, pluItems, isTransform, filters, apiFetch, loadPlu]);

  /* ── PLU 삭제 (비활성 / 실제삭제) ── */
  const deletePlu = useCallback(async () => {
    if (selectedPluIdx < 0) { showMsg('삭제할 PLU를 선택하세요.'); return; }
    const target = pluItems[selectedPluIdx];
    if (!target) return;

    setConfirmDlg({
      show: true,
      message: `[${target.gd_dp_spc_yn === 'Y' ? '공백' : target.gd_nm}] PLU를 ${isTransform ? '삭제' : '비활성'}하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        // 신규 미저장 항목은 로컬에서만 제거
        if (target._isNew) {
          setPluItems(prev => prev.filter((_, i) => i !== selectedPluIdx));
          setSelectedPluIdx(-1);
          return;
        }
        setLoading(true);
        try {
          if (isTransform) {
            await apiFetch(`${API}/transform-plu?` + new URLSearchParams({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
              gdmr_id: selectedMinor.gdmr_id, gdt_no: target.gdt_no,
            }), null, { method: 'DELETE' });
          } else {
            await apiFetch(`${API}/goods-plu?` + new URLSearchParams({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
              gd_id: target.gd_id,
            }), null, { method: 'DELETE' });
          }
          showMsg('PLU 삭제 완료');
          loadPlu(selectedMinor);
        } catch (e) {
          showMsg(`PLU 삭제 오류: ${e?.message || e?.detail || String(e)}`);
        } finally {
          setLoading(false);
        }
      },
    });
  }, [selectedPluIdx, pluItems, isTransform, selectedMinor, filters, apiFetch, loadPlu]);

  /* ── PLU(가상)분류 추가 ── */
  const [newMinorName, setNewMinorName] = useState('');
  const addTransformMinor = useCallback(async () => {
    if (!newMinorName.trim()) { showMsg('소분류명을 입력하세요.'); return; }
    setLoading(true);
    try {
      const res = await apiFetch(`${API}/transform-minor`, null, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
          gdtmr_nm: newMinorName.trim(),
        }),
      });
      if (!res) return;
      showMsg(`PLU(가상)분류 추가 완료 (${res.gdtmr_id})`);
      setNewMinorName('');
      doSearch(); // 소분류 재조회
    } catch (e) {
      showMsg(`PLU(가상)분류 추가 오류: ${e.message}`);
    } finally {
      setLoading(false);
    }
  }, [newMinorName, filters, apiFetch, doSearch]);

  /* ── 상품마스터 → PLU 추가 (gdtmr 전용) ── */
  const addMasterToPlu = useCallback((masterItem) => {
    if (!isTransform) return;
    const newItem = {
      _isNew: true,
      gd_id: masterItem.gd_id,
      gd_nm: masterItem.gd_nm,
      gd_uc: masterItem.gd_uc,
      gd_dp_color: selectedMinor?.gdmr_dp_color ?? 0,
      gd_dp_color_text: selectedMinor?.gdmr_dp_color_text ?? 0,
      gd_dp_spc_yn: 'N',
      gd_dp_yn: 'Y',
      gd_text_bold_yn: 'Y',
      gd_text_size: 0,
      sort_no: (pluItems.length + 1) * 10,
    };
    setPluItems(prev => [...prev, newItem]);
  }, [isTransform, pluItems]);

  /* ── PLU 공백 추가 ── */
  const addSpacer = useCallback(async () => {
    if (!selectedMinor) return;
    if (selectedPluIdx < 0) {
      showMsg('상품을 선택하면 상품뒤에 생성됩니다.');
      return;
    }
    if (isTransform) {
      // 가상분류: goods에서 공백상품 조회 후 transform에 추가
      try {
        const spacer = await apiFetch(`${API}/spacer-goods`, {
          h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        });
        if (!spacer) return;
        const newItem = {
          _isNew: true,
          gd_id: spacer.gd_id,
          gd_nm: spacer.gd_nm || '공백',
          gd_uc: 0,
          gd_dp_spc_yn: 'Y',
          gd_dp_yn: 'Y',
          gd_dp_color: null,
          gd_text_bold_yn: 'Y',
          gd_text_size: 0,
          sort_no: 0,
        };
        setPluItems(prev => {
          const arr = [...prev];
          arr.splice(selectedPluIdx + 1, 0, newItem);
          return arr;
        });
        setSelectedPluIdx(selectedPluIdx + 1);
      } catch (e) {
        showMsg(e?.detail || e?.message || '상품에 최소 1개 이상의 공백상품을 생성하세요.');
      }
    } else {
      // 실제분류: goods 테이블에 직접 공백상품 신규 생성
      const newItem = {
        _isNew: true,
        gd_id: '',
        gd_nm: '공백',
        gdmr_id: selectedMinor.gdmr_id,
        gd_uc: 0,
        gd_dp_spc_yn: 'Y',
        gd_dp_yn: 'Y',
        gd_dp_color: null,
        gd_text_bold_yn: 'Y',
        gd_text_size: 0,
        sort_no: 0,
      };
      setPluItems(prev => {
        const arr = [...prev];
        arr.splice(selectedPluIdx + 1, 0, newItem);
        return arr;
      });
      setSelectedPluIdx(selectedPluIdx + 1);
    }
  }, [selectedMinor, selectedPluIdx, filters, apiFetch, isTransform]);

  /* ── 그리드 칸 수 (wdtRow) ── */
  const wdtRow = selectedMinor?.gdmr_wdt_row || 5;

  /* ── PLU 페이지 이동 (▲▼ 버튼: 1행 단위 스크롤) ── */
  const pageUpPlu = useCallback((visibleCount) => {
    setPluOffset(prev => Math.max(0, prev - visibleCount));
  }, []);

  const pageDownPlu = useCallback((visibleCount) => {
    setPluOffset(prev => {
      const lastPageOffset = Math.floor((pluItems.length - 1) / visibleCount) * visibleCount;
      return Math.min(lastPageOffset, prev + visibleCount);
    });
  }, [pluItems.length]);

  /* ── 설정값 변경 핸들러 ── */
  const handleSettingChange = useCallback((key, value) => {
    if (!selectedMinor) return;
    setMinors(prev => prev.map(m =>
      m.gdmr_id === selectedMinor.gdmr_id ? { ...m, [key]: value } : m
    ));
  }, [selectedMinor]);

  /* ── PLU 속성 변경 핸들러 ── */
  const handlePluPropChange = useCallback((idx, key, value) => {
    setPluItems(prev => prev.map((p, i) => i === idx ? { ...p, [key]: value } : p));
  }, []);

  /* ── 소분류 보이는 개수 계산 ── */
  const visibleMinorCount = minorRows * MINOR_COLS;
  const minorGridH = minorRows * MINOR_BTN_H + 2; // +2 for border

  /* ── 그리드 레이아웃 (고정 픽셀) ── */
  const hgtRow = selectedMinor?.gdmr_hgt_row || 0;
  const pluBtnW = Math.floor(PLU_GRID_W / wdtRow);  // PLU 버튼 너비 (px)

  /* PLU 그리드 고정 높이 (소분류 줄수에 따라), 버튼 높이 계산 */
  const pluGridH = PLU_GRID_H_BY_ROWS[minorRows] ?? 385;
  // 자동 모드: 상품 수 기준으로 필요한 행 수 계산
  const autoRows = Math.ceil((pluItems.length || 1) / wdtRow);
  const autoTooMany = hgtRow === 0 && autoRows > 10;  // 자동 모드에서 10줄 초과 시 불가
  const pluPageRows = hgtRow > 0 ? hgtRow : autoRows;
  // 자동 모드는 모든 상품이 pluGridH 안에 들어오도록 버튼 높이 계산
  const pluBtnH = Math.max(30, Math.floor(pluGridH / pluPageRows));
  // 자동 모드는 모든 상품 표시(페이징 없음), 고정 모드는 페이지 단위
  const pluVisibleCount = hgtRow === 0 ? pluItems.length : wdtRow * pluPageRows;

  // 고정 줄수 모드에서 상품이 한 화면에 안 들어오는 경우
  const needsPaging = hgtRow > 0 && pluItems.length > pluVisibleCount;

  /* ── 페이징 필요 시 화살표 자동 on ── */
  useEffect(() => {
    if (needsPaging) setShowPageArrows(true);
  }, [needsPaging]);

  /* ── 상품마스터 필터 ── */
  const filteredMaster = useMemo(() => {
    if (!masterSearch.trim()) return masterGoods;
    const q = masterSearch.toLowerCase();
    return masterGoods.filter(g =>
      g.gd_nm?.toLowerCase().includes(q) || g.gd_id?.toLowerCase().includes(q)
    );
  }, [masterGoods, masterSearch]);

  /* ── 드래그앤드롭: 마스터 상품 → PLU (PLU(가상)분류 전용) ── */
  const [dragOverIdx, setDragOverIdx] = useState(-1);

  const handleDragStart = useCallback((e, masterItem) => {
    e.dataTransfer.setData('application/json', JSON.stringify(masterItem));
    e.dataTransfer.effectAllowed = 'copy';
  }, []);

  const handleDragOver = useCallback((e, idx) => {
    if (e.dataTransfer.types.includes('application/json')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      setDragOverIdx(idx);
    }
  }, []);

  const handleDragLeave = useCallback(() => {
    setDragOverIdx(-1);
  }, []);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setDragOverIdx(-1);
    try {
      const masterItem = JSON.parse(e.dataTransfer.getData('application/json'));
      addMasterToPlu(masterItem);
    } catch { /* ignore */ }
  }, [addMasterToPlu]);

  /* ── 드래그앤드롭: PLU 순서 재정렬 ── */
  const [pluDragOverIdx, setPluDragOverIdx] = useState(-1);

  const handlePluDragStart = useCallback((e, actualIdx) => {
    e.dataTransfer.setData('text/plu-idx', String(actualIdx));
    e.dataTransfer.effectAllowed = 'move';
    setSelectedPluIdx(actualIdx);
  }, []);

  const handlePluDragOver = useCallback((e, actualIdx) => {
    const types = e.dataTransfer.types;
    if (types.includes('text/plu-idx') || types.includes('application/json')) {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = types.includes('text/plu-idx') ? 'move' : 'copy';
      setPluDragOverIdx(actualIdx);
    }
  }, []);

  const handlePluDragLeave = useCallback(() => {
    setPluDragOverIdx(-1);
  }, []);

  const handlePluDrop = useCallback((e, toActualIdx) => {
    e.preventDefault();
    e.stopPropagation();
    setPluDragOverIdx(-1);

    // 마스터 상품 드롭 → 해당 위치에 삽입
    if (e.dataTransfer.types.includes('application/json')) {
      try {
        const masterItem = JSON.parse(e.dataTransfer.getData('application/json'));
        const newItem = {
          _isNew: true,
          gd_id: masterItem.gd_id,
          gd_nm: masterItem.gd_nm,
          gd_uc: masterItem.gd_uc,
          gd_dp_color: selectedMinor?.gdmr_dp_color ?? 0,
          gd_dp_color_text: selectedMinor?.gdmr_dp_color_text ?? 0,
          gd_dp_spc_yn: 'N',
          gd_dp_yn: 'Y',
          gd_text_bold_yn: 'Y',
          gd_text_size: 0,
          sort_no: (toActualIdx + 1) * 10,
        };
        setPluItems(prev => {
          const arr = [...prev];
          arr.splice(toActualIdx, 0, newItem);
          return arr;
        });
        setSelectedPluIdx(toActualIdx);
      } catch { /* ignore */ }
      return;
    }

    // PLU 순서 재정렬
    const fromIdx = parseInt(e.dataTransfer.getData('text/plu-idx'), 10);
    if (isNaN(fromIdx) || fromIdx === toActualIdx) return;
    setPluItems(prev => {
      const arr = [...prev];
      const item = arr.splice(fromIdx, 1)[0];
      arr.splice(toActualIdx, 0, item);
      return arr;
    });
    setSelectedPluIdx(toActualIdx);
  }, [pluItems, selectedMinor, showMsg]);

  /* ── 드래그앤드롭: 소분류 순서 재정렬 (viewIdx 기준, 내부에서 원본 인덱스로 변환) ── */
  const [minorDragOverIdx, setMinorDragOverIdx] = useState(-1);

  // viewIdx → 원본 minors 배열의 인덱스
  const _viewToOrigIdx = useCallback((viewIdx) => {
    const item = minorsView[viewIdx];
    if (!item) return -1;
    return minors.findIndex(m => m.flag === item.flag && m.gdmr_id === item.gdmr_id);
  }, [minors, minorsView]);

  const handleMinorDragStart = useCallback((e, viewIdx) => {
    e.dataTransfer.setData('text/minor-idx', String(_viewToOrigIdx(viewIdx)));
    e.dataTransfer.effectAllowed = 'move';
  }, [_viewToOrigIdx]);

  const handleMinorDragOver = useCallback((e, viewIdx) => {
    if (e.dataTransfer.types.includes('text/minor-idx')) {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      setMinorDragOverIdx(viewIdx);
    }
  }, []);

  const handleMinorDragLeave = useCallback(() => {
    setMinorDragOverIdx(-1);
  }, []);

  const handleMinorDrop = useCallback((e, toViewIdx) => {
    e.preventDefault();
    e.stopPropagation();
    setMinorDragOverIdx(-1);
    const fromOrigIdx = parseInt(e.dataTransfer.getData('text/minor-idx'), 10);
    const toOrigIdx = _viewToOrigIdx(toViewIdx);
    if (isNaN(fromOrigIdx) || fromOrigIdx < 0 || toOrigIdx < 0 || fromOrigIdx === toOrigIdx) return;
    setMinors(prev => {
      const arr = [...prev];
      const item = arr.splice(fromOrigIdx, 1)[0];
      arr.splice(toOrigIdx, 0, item);
      // sort_no 재부여 (10단위)
      const updated = arr.map((m, i) => ({ ...m, sort_no: (i + 1) * 10 }));
      // DB 저장
      apiFetchRaw(`${API}/minor-sort`, {}, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          h_id: filters.h_id,
          s_id: filters.s_id,
          shop_id: filters.shop_id,
          items: updated.map(m => ({ flag: m.flag, gdmr_id: m.gdmr_id, sort_no: m.sort_no })),
        }),
      }).catch(() => {});
      return updated;
    });
  }, [filters, API, _viewToOrigIdx]);

  /* ── 툴바 버튼 ── */
  const onButton = useCallback((action) => {
    switch (action) {
      case 'search': doSearch(); break;
      case 'save': savePlu(); break;
      case 'delete': deletePlu(); break;
      case 'close': onClose?.(); break;
      default: break;
    }
  }, [doSearch, savePlu, deletePlu, onClose]);

  /* ═════════════════ 렌더링 ═════════════════ */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: false, search: true, save: true, delete: false, close: true }}
        onButton={onButton}
      >
        {/* 소분류 줄수 선택 */}
        <span className="filter-label">소분류줄수</span>
        <div className="toolbar-radio-group">
          {[1, 2, 3].map(n => (
            <label key={n}>
              <input type="radio" name="minorRows" value={n}
                checked={minorRows === n}
                onChange={() => setMinorRows(n)}
              /> {n}줄
            </label>
          ))}
        </div>
        {/* 상품 있는 분류만 표시 */}
        <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 3 }}>
          <input type="checkbox" checked={onlyWithPlu}
            onChange={e => { setOnlyWithPlu(e.target.checked); setMinorOffset(0); }} />
          상품 있는 분류만
        </label>
      </PageToolbar>

      {/* ── 메인 영역 ── */}
      <div className="plu-main">
        {/* ── 좌측: 소분류 + PLU ── */}
        <div className="plu-content">
          {/* 소분류 영역 */}
          <div className="plu-minor-area">
            <div className="plu-section-title">소분류</div>
            <div style={{ position: 'relative', width: PLU_GRID_W }}>
              <div className="plu-minor-grid" style={{ height: minorGridH, width: '100%', overflow: 'hidden' }}>
                {minorsView.slice(minorOffset * MINOR_COLS, minorOffset * MINOR_COLS + visibleMinorCount).map((m, dispI) => {
                  const actualI = minorOffset * MINOR_COLS + dispI;
                  const bg = pbColorToCss(m.gdmr_dp_color);
                  const fg = pbColorToCss(m.gdmr_dp_color_text);
                  return (
                    <div
                      key={`${m.flag}_${m.gdmr_id}`}
                      className={`plu-minor-btn${m.flag === 'gdtmr' ? ' gdtmr' : ''}${selectedMinorId === m.gdmr_id ? ' selected' : ''}${minorDragOverIdx === actualI ? ' minor-drag-over' : ''}`}
                      style={{
                        ...(bg ? { backgroundColor: bg } : {}),
                        ...(fg ? { color: fg } : {}),
                        cursor: 'grab',
                      }}
                      draggable
                      onDragStart={e => handleMinorDragStart(e, actualI)}
                      onDragOver={e => handleMinorDragOver(e, actualI)}
                      onDragLeave={handleMinorDragLeave}
                      onDrop={e => handleMinorDrop(e, actualI)}
                      onClick={() => loadPlu(m)}
                      title={`${m.gdmr_nm} (${m.flag === 'gdtmr' ? 'PLU(가상)분류' : '일반'}) [${m.gdmr_id}]\n가로: ${m.gdmr_wdt_row}칸 / 세로: ${m.gdmr_hgt_row === 0 ? '자동' : m.gdmr_hgt_row + '줄'}`}
                    >
                      {m.gdmr_nm}
                      {m.flag === 'gdtmr' && (
                        <span className="plu-minor-badge-virtual">가상</span>
                      )}
                    </div>
                  );
                })}
                {/* 빈 슬롯으로 소분류 영역 채우기 */}
                {(() => {
                  const shown = Math.min(minorsView.length - minorOffset * MINOR_COLS, visibleMinorCount);
                  const empties = visibleMinorCount - shown;
                  if (empties <= 0) return null;
                  return Array.from({ length: empties }).map((_, i) => (
                    <div key={`minor_empty_${i}`} className="plu-minor-btn" style={{ background: '#d9d9d9', color: 'transparent', cursor: 'default' }}>
                      &nbsp;
                    </div>
                  ));
                })()}
              </div>
              {/* 소분류 스크롤 화살표 (분류가 넘칠 때만) */}
              {minorsView.length > visibleMinorCount && (
                <div className="plu-minor-scroll-btns">
                  <button
                    type="button"
                    className="plu-minor-scroll-btn"
                    disabled={minorOffset === 0}
                    onClick={() => setMinorOffset(p => Math.max(0, p - 1))}
                    title="이전 분류"
                  >▲</button>
                  <button
                    type="button"
                    className="plu-minor-scroll-btn"
                    disabled={(minorOffset + 1) * MINOR_COLS >= minorsView.length}
                    onClick={() => setMinorOffset(p => {
                      const maxOffset = Math.ceil(minorsView.length / MINOR_COLS) - minorRows;
                      return Math.min(maxOffset, p + 1);
                    })}
                    title="다음 분류"
                  >▼</button>
                </div>
              )}
            </div>
          </div>

          {/* PLU 그리드 영역 (flex: 1, 액션바 위) */}
          <div className="plu-grid-middle">
            {selectedMinor ? (
              <div className="plu-grid-area"
                onDragOver={isTransform ? (e) => handleDragOver(e, -1) : undefined}
                onDragLeave={isTransform ? handleDragLeave : undefined}
                onDrop={isTransform ? handleDrop : undefined}
              >
                {autoTooMany && (
                  <div style={{
                    width: PLU_GRID_W, height: pluGridH,
                    display: 'flex', flexDirection: 'column',
                    alignItems: 'center', justifyContent: 'center',
                    background: '#fef2f2', border: '2px solid #fca5a5',
                    color: '#dc2626', textAlign: 'center', gap: 8,
                  }}>
                    <div style={{ fontSize: 18, fontWeight: 700 }}>자동줄수 설정 불가</div>
                    <div style={{ fontSize: 13, color: '#6b7280' }}>
                      상품 {pluItems.length}건 → {autoRows}줄 필요 (최대 10줄)<br />
                      세로줄수를 직접 지정하거나 상품 수를 줄여주세요.
                    </div>
                  </div>
                )}
                {!autoTooMany && <div style={{ position: 'relative', width: PLU_GRID_W, height: pluGridH }}>
                {pluItems.length === 0 && (
                  <div style={{
                    position: 'absolute', inset: 0,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: '#9ca3af', fontSize: 13, textAlign: 'center',
                    background: 'rgba(255,255,255,0.85)', zIndex: 1,
                    pointerEvents: 'none',
                  }}>
                    {isTransform
                      ? '우측 상품마스터에서 상품을 드래그하여 추가하세요.'
                      : 'PLU 데이터가 없습니다.'}
                  </div>
                )}
                <div className="plu-grid" style={{
                  gridTemplateColumns: `repeat(${wdtRow}, ${pluBtnW}px)`,
                  gridAutoRows: `${pluBtnH}px`,
                  width: PLU_GRID_W,
                  height: pluGridH,
                }}>
                  {pluItems.slice(pluOffset, pluOffset + pluVisibleCount).map((p, dispI) => {
                    const actualI = pluOffset + dispI;
                    const isSpacer = p.gd_dp_spc_yn === 'Y';
                    const isInactive = (p.goods_live_yn === 'N') || (p.goods_transform_live_yn === 'N');
                    const bg = isSpacer ? null : resolvePluBg(p.gd_dp_color, selectedMinor?.gdmr_dp_color);
                    const fg = isSpacer ? null : resolvePluFg(p.gd_dp_color_text, selectedMinor?.gdmr_dp_color_text);
                    return (
                      <div
                        key={`${p.gd_id}_${p.gdt_no || actualI}`}
                        className={`plu-btn${isSpacer ? ' spacer' : ''}${selectedPluIdx === actualI ? ' selected' : ''}${isInactive ? ' inactive' : ''}${pluDragOverIdx === actualI ? ' plu-drag-over' : ''}`}
                        style={{
                          ...(bg ? { backgroundColor: bg } : {}),
                          ...(fg ? { color: fg } : {}),
                          fontWeight: p.gd_text_bold_yn === 'Y' ? 'bold' : 'normal',
                          fontSize: `${p.gd_text_size > 0 ? p.gd_text_size : (selectedMinor?.gdmr_text_size || 9)}pt`,
                        }}
                        draggable
                        onDragStart={e => handlePluDragStart(e, actualI)}
                        onDragOver={e => handlePluDragOver(e, actualI)}
                        onDragLeave={handlePluDragLeave}
                        onDrop={e => handlePluDrop(e, actualI)}
                        onClick={() => setSelectedPluIdx(actualI)}
                        title={`${p.gd_nm}\n${p.gd_id} | ${numFmt(p.gd_uc || p.gd_dp_uc || 0)}원`}
                      >
                        {isSpacer
                          ? <span className="plu-badge-spacer">공백</span>
                          : <span className="plu-name">{p.gd_nm}</span>
                        }
                        {!isSpacer && <span className="plu-price">{numFmt(p.gd_uc || p.gd_dp_uc || 0)}</span>}
                      </div>
                    );
                  })}
                  {/* 현재 페이지 남은 슬롯 채우기 */}
                  {Array.from({ length: Math.max(0, pluVisibleCount - Math.min(pluVisibleCount, pluItems.length - pluOffset)) }).map((_, i) => {
                    const slotI = i;
                    return (
                      <div
                        key={`empty_${pluOffset}_${slotI}`}
                        className={`plu-empty-slot${dragOverIdx === slotI ? ' drag-over' : ''}`}
                        onDragOver={isTransform ? (e) => handleDragOver(e, slotI) : undefined}
                        onDragLeave={isTransform ? handleDragLeave : undefined}
                        onDrop={isTransform ? handleDrop : undefined}
                      >
                      </div>
                    );
                  })}
                </div>
                </div>}
                <div className="plu-info-bar" style={{ width: PLU_GRID_W }}>
                  {needsPaging && (
                    <div className="plu-info-page">
                      {Math.floor(pluOffset / pluVisibleCount) + 1}페이지 / 전체 {Math.ceil(pluItems.length / pluVisibleCount)}페이지
                    </div>
                  )}
                  <div className="plu-info-detail">
                    {selectedMinor.gdmr_nm} ({isTransform ? '변환' : '일반'}) | {wdtRow}칸×{hgtRow === 0 ? '자동' : hgtRow + '줄'} | {pluItems.length}건
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', fontSize: 14 }}>
                {searched ? '소분류를 선택하세요.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
              </div>
            )}
            {/* 액션 바 – 그리드 바로 아래 */}
            <div className="plu-action-bar" style={{ width: PLU_GRID_W }}>
              {selectedMinor && (
                <label className="plu-toggle-label" title="상품 화살표(페이지이동) 표시 on/off">
                  <span className="plu-toggle-text">상품 화살표(페이지이동)</span>
                  <span
                    className={`plu-toggle-switch${showPageArrows ? ' on' : ''}`}
                    onClick={() => {
                      const next = !showPageArrows;
                      setShowPageArrows(next);
                      const key = selectedMinor.flag === 'gdtmr' ? 'gdtmr_footer_yn' : 'gdmr_footer_yn';
                      handleSettingChange(key, next ? 'Y' : 'N');
                    }}
                  >
                    <span className="plu-toggle-label-text">{showPageArrows ? 'ON' : 'OFF'}</span>
                    <span className="plu-toggle-thumb" />
                  </span>
                </label>
              )}
              {showPageArrows && (
                <>
                  <button type="button" onClick={() => pageUpPlu(pluVisibleCount)} disabled={hgtRow === 0 || pluOffset <= 0} title="이전 페이지">▲</button>
                  <button type="button" onClick={() => pageDownPlu(pluVisibleCount)} disabled={hgtRow === 0 || pluOffset + pluVisibleCount >= pluItems.length} title="다음 페이지">▼</button>
                </>
              )}
              <div style={{ flex: 1 }} />
              {selectedMinor && (
                <button type="button" onClick={addSpacer} title="공백 상품 추가">공백생성</button>
              )}
              {selectedMinor && (
                <button type="button" className="danger" onClick={deletePlu}>
                  {isTransform ? '삭제' : '비활성'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 상품마스터 목록 (gdtmr 전용, 설정 패널 왼쪽) */}
        {isTransform && (
          <div className="plu-master-area">
            <div className="plu-master-header">상품 마스터</div>
            <div className="plu-master-search">
              <input type="text" placeholder="상품명/ID 검색..."
                value={masterSearch}
                onChange={e => setMasterSearch(e.target.value)}
              />
            </div>
            <div className="plu-master-list">
              {filteredMaster.slice(0, 200).map(g => (
                <div
                  key={g.gd_id}
                  className="plu-master-item"
                  draggable
                  onDragStart={e => handleDragStart(e, g)}
                  onDoubleClick={() => addMasterToPlu(g)}
                  title={`더블클릭 또는 드래그하여 PLU에 추가\n${g.gd_id}: ${g.gd_nm}`}
                >
                  <span className="gd-id">{g.gd_id}</span>
                  <span className="gd-nm">{g.gd_nm}</span>
                  <span className="gd-uc">{numFmt(g.gd_uc)}</span>
                </div>
              ))}
              {filteredMaster.length > 200 && (
                <div style={{ padding: 8, textAlign: 'center', color: '#9ca3af', fontSize: 11 }}>
                  +{filteredMaster.length - 200}건 더 (검색어로 필터링)
                </div>
              )}
              {filteredMaster.length === 0 && (
                <div style={{ padding: 16, textAlign: 'center', color: '#9ca3af', fontSize: 12 }}>
                  {masterSearch ? '검색 결과 없음' : '상품 없음'}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── 우측: 설정 패널 ── */}
        <div className={`plu-settings-panel${settingsOpen ? '' : ' collapsed'}`}>
          <div className="plu-settings-header" onClick={() => setSettingsOpen(p => !p)}>
            {settingsOpen ? '설정' : ''}
            <span>{settingsOpen ? '◀' : '▶'}</span>
          </div>

          {settingsOpen && (
            <div className="plu-settings-body">
              {selectedMinor ? (
                <>
                  {/* 소분류 설정 */}
                  <div className="plu-settings-section">
                    <h4>소분류 설정</h4>
                    <div className="plu-settings-row">
                      <label>소분류명</label>
                      <input
                        type="text"
                        value={selectedMinor.gdmr_nm || ''}
                        onChange={e => handleSettingChange('gdmr_nm', e.target.value)}
                        style={{ fontSize: 12, fontWeight: 600 }}
                      />
                    </div>
                    <div className="plu-settings-row">
                      <label>분류ID</label>
                      <span style={{ fontSize: 11, color: '#6b7280' }}>{selectedMinor.gdmr_id}</span>
                    </div>
                    <div className="plu-settings-row">
                      <label>유형</label>
                      <span style={{ fontSize: 12, color: isTransform ? '#2563eb' : '#374151' }}>
                        {isTransform ? 'PLU(가상)분류' : '일반소분류'}
                      </span>
                    </div>
                    <div className="plu-settings-row">
                      <label>가로칸수</label>
                      <select value={selectedMinor.gdmr_wdt_row || 5}
                        onChange={e => handleSettingChange('gdmr_wdt_row', Number(e.target.value))}>
                        {[3, 4, 5, 6, 7, 8].map(n => <option key={n} value={n}>{n}칸</option>)}
                      </select>
                    </div>
                    <div className="plu-settings-row">
                      <label>세로줄수</label>
                      <select value={selectedMinor.gdmr_hgt_row || 0}
                        onChange={e => handleSettingChange('gdmr_hgt_row', Number(e.target.value))}>
                        <option value={0}>자동</option>
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => <option key={n} value={n}>{n}줄</option>)}
                      </select>
                    </div>
                    <div className="plu-settings-row">
                      <label>바탕색</label>
                      <input type="color"
                        value={pbColorToCss(selectedMinor.gdmr_dp_color) || '#ffffff'}
                        onChange={e => handleSettingChange('gdmr_dp_color', cssToPbColor(e.target.value))}
                      />
                    </div>
                    <div className="plu-settings-row">
                      <label>글자색</label>
                      <input type="color"
                        value={pbColorToCss(selectedMinor.gdmr_dp_color_text) || '#000000'}
                        onChange={e => handleSettingChange('gdmr_dp_color_text', cssToPbColor(e.target.value))}
                      />
                    </div>
                    <div className="plu-settings-row">
                      <label>상품 글자크기</label>
                      <input type="number" min={8} max={20}
                        value={selectedMinor.gdmr_text_size || 10}
                        onChange={e => handleSettingChange('gdmr_text_size', Number(e.target.value))}
                      />
                    </div>
                    <div style={{ marginTop: 8 }}>
                      <button type="button" className="plu-settings-save-btn"
                        onClick={() => saveMinorSettings({
                          gdmr_nm: selectedMinor.gdmr_nm,
                          gdmr_wdt_row: selectedMinor.gdmr_wdt_row,
                          gdmr_hgt_row: selectedMinor.gdmr_hgt_row,
                          gdmr_dp_color: selectedMinor.gdmr_dp_color,
                          gdmr_dp_color_text: selectedMinor.gdmr_dp_color_text,
                          gdmr_dp_color_fcs: selectedMinor.gdmr_dp_color_fcs,
                          gdmr_text_size: selectedMinor.gdmr_text_size,
                          gdmr_footer_yn: selectedMinor.gdmr_footer_yn,
                          gdmr_dp_st: selectedMinor.gdmr_dp_st || '',
                        })}
                      >
                        소분류 설정 저장
                      </button>
                    </div>
                  </div>

                  {/* 선택된 PLU 속성 */}
                  {selectedPluIdx >= 0 && pluItems[selectedPluIdx] && (
                    <div className="plu-settings-section">
                      <h4>PLU 속성</h4>
                      <div className="plu-settings-row">
                        <label>상품명</label>
                        <span style={{ fontSize: 12, fontWeight: 500 }}>{pluItems[selectedPluIdx].gd_nm}</span>
                      </div>
                      <div className="plu-settings-row">
                        <label>상품ID</label>
                        <span style={{ fontSize: 11, color: '#6b7280' }}>{pluItems[selectedPluIdx].gd_id}</span>
                      </div>
                      <div className="plu-settings-row">
                        <label>순서</label>
                        <span style={{ fontSize: 11, color: '#374151' }}>
                          {selectedPluIdx + 1}번 / 전체 {pluItems.length}건
                        </span>
                      </div>
                      <div className="plu-settings-row">
                        <label>바탕색</label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <input type="color"
                            value={pbColorToCss(pluItems[selectedPluIdx].gd_dp_color) || '#ffffff'}
                            onChange={e => handlePluPropChange(selectedPluIdx, 'gd_dp_color', cssToPbColor(e.target.value))}
                          />
                          <button type="button" className="plu-reset-btn"
                            onClick={() => { handlePluPropChange(selectedPluIdx, 'gd_dp_color', null); showToast('바탕색이 초기화되었습니다.'); }}
                          >↺ 초기화</button>
                        </div>
                      </div>
                      <div className="plu-settings-row">
                        <label>글자 굵게</label>
                        <select value={pluItems[selectedPluIdx].gd_text_bold_yn || 'Y'}
                          onChange={e => handlePluPropChange(selectedPluIdx, 'gd_text_bold_yn', e.target.value)}>
                          <option value="Y">굵게</option>
                          <option value="N">보통</option>
                        </select>
                      </div>
                      <div className="plu-settings-row">
                        <label>글자크기</label>
                        <input type="number" min={0} max={20}
                          value={pluItems[selectedPluIdx].gd_text_size || 0}
                          onChange={e => handlePluPropChange(selectedPluIdx, 'gd_text_size', Number(e.target.value))}
                        />
                      </div>
                      <div className="plu-settings-row">
                        <label>공백상품</label>
                        <select value={pluItems[selectedPluIdx].gd_dp_spc_yn || 'N'}
                          onChange={e => handlePluPropChange(selectedPluIdx, 'gd_dp_spc_yn', e.target.value)}>
                          <option value="N">아니오</option>
                          <option value="Y">예</option>
                        </select>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div style={{ padding: 16, color: '#9ca3af', fontSize: 13, textAlign: 'center' }}>
                  소분류를 선택하면<br />설정을 변경할 수 있습니다.
                </div>
              )}

              {/* PLU(가상)분류 추가 */}
              <div className="plu-settings-section" style={{ marginTop: 8 }}>
                <h4>PLU(가상)분류 추가</h4>
                <div className="plu-add-minor-row">
                  <input type="text" placeholder="분류명 입력"
                    value={newMinorName}
                    onChange={e => setNewMinorName(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && addTransformMinor()}
                  />
                  <button type="button" onClick={addTransformMinor}>추가</button>
                </div>
              </div>
            </div>
          )}

          {/* 가상분류 표시 */}
          {settingsOpen && isTransform && (
            <div style={{ padding: '4px 8px', textAlign: 'right', fontSize: 10, color: '#9ca3af', borderTop: '1px solid #e5e7eb', flexShrink: 0 }}>
              가상분류
            </div>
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
      {toast && <div className="plu-toast">{toast}</div>}
    </div>
  );
};

export default GoodsEasyCret;
