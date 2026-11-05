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
import ClearableInput, { INPUT_STYLE as inputStyle } from './ClearableInput';
import DataGrid from './DataGrid';
import PluShopCopyDialog from './PluShopCopyDialog';
import PosGoodsMinorDialog, { posDeviceLabel } from './PosGoodsMinorDialog';
import ShopPosImportDialog from './ShopPosImportDialog';
import HelpPopover from './HelpPopover';
import { FoldedRail, TopFoldToggle } from './PanelFold';
import './GoodsEasyCret.css';

/* ── 좌측 상품마스터 컬럼 (GoodsAddFctCret 동일 패턴) ── */
const GOODS_MASTER_COLS = [
  { key: 'gd_id', label: 'ID',   width: 70, align: 'center' },
  { key: 'gd_nm', label: '상품명', width: 150 },
  { key: 'gd_uc', label: '단가',  width: 70, type: 'num', noSum: true },
];

const MENU_ID = 'goods_easy_cret';
const API = '/api/goods-easy-cret';

/* POS 바탕색 추천 팔레트 (7색). 8번째는 커스텀 색(color input)으로 별도 제공 */
const POS_COLORS = ['#E57373', '#FFB74D', '#FFF176', '#81C784', '#4DD0E1', '#64B5F6', '#BA68C8'];

/* ── POS 고정 픽셀 상수 (PB DataWindow 기준) ── */
const MINOR_BTN_W = 112;   // 소분류 버튼 너비 (px)
const MINOR_BTN_H = 48;    // 소분류 버튼 높이 (px)
const MINOR_COLS  = 5;     // 소분류 고정 5칸
const PLU_BTN_H   = 72;    // PLU 버튼 높이 (px) - 상품명+가격 2줄
const MINOR_GRID_W = MINOR_BTN_W * MINOR_COLS;  // 소분류 그리드 너비 = 560px
const PLU_GRID_W = 600;  // PLU 그리드 너비 (POS 상품영역 기준)
// PLU 그리드 고정 높이: 소분류 줄수별 (1줄=435, 2줄=385, 3줄=335)
const PLU_GRID_H_BY_ROWS = { 1: 435, 2: 385, 3: 335 };

/* ── POS별 분류 노출 도움말 (툴바 POS 선택 옆 ? 마크 클릭) ── */
const POS_HELP = (
  <>
    <div style={HelpPopover.H0}>POS 선택 (조회조건)</div>
    <ul style={HelpPopover.UL}>
      <li>POS(포스·태블릿·키오스크)를 고르면 <b>그 기기 화면에 나오는 분류만</b> 아래 소분류 영역에 보입니다.</li>
    </ul>
    <div style={HelpPopover.H}>설정 없음 → 전체 분류 노출</div>
    <ul style={HelpPopover.UL}>
      <li>그 POS에 체크한 분류가 하나도 없으면 매장 기기에서는 <b>모든 분류가 그대로 보입니다</b>(기기 기본 동작).</li>
    </ul>
    <div style={HelpPopover.H}>POS별 분류 설정</div>
    <ul style={HelpPopover.UL}>
      <li>표에서 POS마다 보일 분류를 체크하고 <b>저장</b>합니다. 일반 소분류와 PLU(가상)분류 모두 정할 수 있습니다.</li>
      <li>표에 없는 POS는 설정 창의 <b>[매장 POS 가져오기]</b>로 매장 기기의 POS를 불러온 뒤 설정합니다.</li>
    </ul>
  </>
);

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

/* ── 상단(제목·조회조건)·우측 패널(상품 마스터·설정) 접힘 상태 — 1024×768 POS 에서 매번 다시 접지 않도록 브라우저에 기억 ── */
const PANEL_KEY = 'ccsfg_plu_panels';
const loadPanels = () => {
  try { return JSON.parse(localStorage.getItem(PANEL_KEY)) || {}; } catch { return {}; }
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

  /* ── 타매장 PLU 복사 ── */
  const [copyDlg, setCopyDlg] = useState(false);
  /** 자기 매장만 쓰는 계정(ccu_st 'S' 매장 / 'U' 업로드전용)에게는 감춘다.
   *  다른 매장 데이터를 바꾸는 기능이라 백엔드에서도 한 번 더 막는다. */
  const canCopyPlu = !['S', 'U'].includes(user?.ccu_st || '');

  /* ── POS별 분류 노출 (본사 POS_GOODS_MINOR → 매장 마스터 업데이트로 내려감) ── */
  const [posList, setPosList] = useState([]);      // 매장의 사용중 POS 목록 (/api/pos-cret/list)
  const [posGdmr, setPosGdmr] = useState([]);      // POS별 노출 분류 (live 행, 매장 전체)
  const [posFilter, setPosFilter] = useState('');  // 툴바 POS 조회조건 ('' = 전체 POS)
  const [posDlg, setPosDlg] = useState(false);
  const [posImportDlg, setPosImportDlg] = useState(false);   // 매장 POS 가져오기 (POS 등록 화면과 같은 팝업)
  const posCtrlRef = useRef(null);
  const posListCtrlRef = useRef(null);

  /* ── 소분류 ── */
  const [minors, setMinors] = useState([]);
  const [selectedMinorId, setSelectedMinorId] = useState(null);
  const [minorRows, setMinorRows] = useState(2); // 소분류 표시 줄수
  const [minorOffset, setMinorOffset] = useState(0); // 소분류 페이지 오프셋 (행 단위)
  const [onlyWithPlu, setOnlyWithPlu] = useState(false); // 상품 있는 분류만 표시
  const [onlyDpYn, setOnlyDpYn] = useState(false); // 화면보임(gdmr_dp_yn='Y')만 표시 (가상분류는 무조건 표시)

  /* ── PLU ── */
  const [pluItems, setPluItems] = useState([]);
  const [selectedPluIdx, setSelectedPluIdx] = useState(-1);
  const [pluOffset, setPluOffset] = useState(0);  // 페이지 오프셋 (표시 시작 인덱스)
  const [showPageArrows, setShowPageArrows] = useState(false); // 페이지이동 화살표 표시 여부
  // 매장/포장 조회조건: POS 매장·포장 주문 화면에 보이는 상품만 미리보기 (둘 다 체크 = 전체, 둘 다 해제는 막음)
  const [odrShow, setOdrShow] = useState({ h: true, p: true });
  const odrCol = odrShow.h && odrShow.p ? null : (odrShow.h ? 'gd_bsn_h_yn' : 'gd_bsn_p_yn');
  const odrNm = odrCol === 'gd_bsn_h_yn' ? '매장' : '포장';

  /* ── PLU 화면 표시 목록 = pluItems 원본 인덱스 배열 ──
     드래그·삭제·브러시·공백생성이 모두 pluItems 인덱스로 동작하므로, 매장/포장으로 걸러도 원본 인덱스로 그린다.
     POS(CubeStation _sale_filter)와 같은 규칙: 매장=IFNULL(GD_BSN_H_YN,'Y')='Y' / 포장=IFNULL(GD_BSN_P_YN,'Y')='Y' */
  const pluView = useMemo(() => {
    const idx = pluItems.map((_, i) => i);
    return odrCol ? idx.filter(i => pluItems[i][odrCol] !== 'N') : idx;
  }, [pluItems, odrCol]);
  const pluViewLen = pluView.length;

  const toggleOdr = (k) => {
    const next = { ...odrShow, [k]: !odrShow[k] };
    if (!next.h && !next.p) { showToast('매장·포장 중 하나는 체크해야 합니다.'); return; }
    setOdrShow(next);
    setPluOffset(0);
    setSelectedPluIdx(-1);   // 숨겨진 상품이 선택된 채로 삭제·공백생성되지 않도록
  };

  /* 추가한 상품 중 지금 매장/포장 조건에서 안 보이는 건수 안내 (끌어다 놓았는데 사라진 것처럼 보이지 않게) */
  const noticeHiddenAdds = useCallback((items) => {
    if (!odrCol) return;
    const n = items.filter(m => m[odrCol] === 'N').length;
    if (n) showToast(`추가한 ${n}건은 ${odrNm} 판매 상품이 아니라 지금 조건에서는 안 보입니다.`);
  }, [odrCol, odrNm, showToast]);

  /* ── 상품마스터 (gdtmr 전용) ── */
  const [masterGoods, setMasterGoods] = useState([]);
  const [gdSearch, setGdSearch] = useState('');

  /* ── 좌측 상품 분류 캐스케이딩 (대/중/소) ── */
  const [gdhList, setGdhList] = useState([]);
  const [gdmjList, setGdmjList] = useState([]);
  const [gdmrList, setGdmrList] = useState([]);
  const [selGdh, setSelGdh] = useState('');
  const [selGdmj, setSelGdmj] = useState('');
  const [selGdmr, setSelGdmr] = useState('');
  const gdhCtrlRef = useRef(null);
  const gdmjCtrlRef = useRef(null);
  const gdmrCtrlRef = useRef(null);

  /* ── 상품마스터 다중선택 (Ctrl/Shift+click) ── */
  const [selectedGdIds, setSelectedGdIds] = useState(() => new Set());
  const lastSelectedGdIdRef = useRef(null);

  /* ── 상단(제목·조회조건) / 설정 패널 / 상품마스터 패널 접기 ── */
  const [topOpen, setTopOpen] = useState(() => loadPanels().top !== false);
  const [settingsOpen, setSettingsOpen] = useState(() => loadPanels().settings !== false);
  const [masterOpen, setMasterOpen] = useState(() => loadPanels().master !== false);
  useEffect(() => {
    try {
      localStorage.setItem(PANEL_KEY, JSON.stringify({ top: topOpen, settings: settingsOpen, master: masterOpen }));
    } catch { /* 저장 불가 환경은 무시 */ }
  }, [topOpen, settingsOpen, masterOpen]);
  /* 설정 내 3개 서브섹션 접기/펴기 */
  const [openSec, setOpenSec] = useState({ add: true, minor: true, brush: true });
  const toggleSec = useCallback((k) => setOpenSec(s => ({ ...s, [k]: !s[k] })), []);
  /* 속성 브러시: active 속성을 좌측 상품 클릭 시 적용 (PB w_goods_easy_cret is_command 방식) */
  const [brush, setBrush] = useState({ active: 'color', color: cssToPbColor(POS_COLORS[0]), size: 10, bold: 'Y' });

  /* ── refs ── */
  const searchCtrlRef = useRef(null);
  const pluCtrlRef = useRef(null);
  const { apiFetch } = useAbort();

  useEffect(() => () => {
    searchCtrlRef.current?.abort();
    pluCtrlRef.current?.abort();
    gdhCtrlRef.current?.abort();
    gdmjCtrlRef.current?.abort();
    gdmrCtrlRef.current?.abort();
    posCtrlRef.current?.abort();
    posListCtrlRef.current?.abort();
  }, []);

  /* ── 대/중/소 분류 캐스케이딩 로더 (GoodsAddFctCret 동일 패턴) ── */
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

  /* ── 선택된 소분류 객체 ── */
  const selectedMinor = useMemo(
    () => minors.find(m => m.gdmr_id === selectedMinorId) || null,
    [minors, selectedMinorId],
  );

  /* ── 툴바 POS 조회조건: 선택한 POS 에 노출되는 분류 집합 (설정 없으면 빈 Set → 전체 표시, 도움말 참고) ── */
  const posAllowed = useMemo(() => {
    if (!posFilter) return null;
    return new Set(posGdmr.filter(r => r.pos_id === posFilter).map(r => r.gdmr_id));
  }, [posGdmr, posFilter]);

  /* ── 표시용 소분류 목록 (상품 있는 분류만 + 화면보임만 + POS별 노출 필터) ── */
  const minorsView = useMemo(() => {
    let list = minors;
    if (onlyWithPlu) list = list.filter(m => (m.plu_cnt || 0) > 0);
    // 화면보임 필터: gdmr_dp_yn='Y' 또는 가상분류(gdtmr)는 무조건 표시
    if (onlyDpYn) list = list.filter(m => m.flag === 'gdtmr' || m.gdmr_dp_yn === 'Y');
    if (posAllowed && posAllowed.size) list = list.filter(m => posAllowed.has(m.gdmr_id));
    return list;
  }, [minors, onlyWithPlu, onlyDpYn, posAllowed]);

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
      // POS별 노출 정보는 보조 조회 — 실패해도 소분류 화면은 살린다 (테이블 미생성 등)
      const aux = (e) => { if (e?.name !== 'AbortError') showToast('POS별 분류 정보를 불러오지 못했습니다.'); return null; };
      const [data, pgm, plist] = await Promise.all([
        apiFetchRaw(`${API}/minor-list`, params, opts),
        apiFetchRaw(`${API}/pos-goods-minor`, params, opts).catch(aux),
        // POS 등록 화면 API 재사용. live_yn 은 'Y'=전체(사용중지 포함) / 그 외='사용중만'
        // (pos_cret_db.fetch_pos_list 의 CASE 문) → 'N' 을 넘겨 사용중 POS 만 받는다.
        apiFetchRaw('/api/pos-cret/list', { ...params, live_yn: 'N' }, opts).catch(aux),
      ]);
      if (!data) return;
      setMinors(data || []);
      setPosGdmr(pgm || []);
      setPosList(plist || []);
      setPosFilter('');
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
  }, [filters, showToast]);

  /* ── POS별 노출 분류만 다시 읽기 (다이얼로그 저장 후 — 분류/PLU 선택 상태는 유지) ── */
  const reloadPosGdmr = useCallback(async () => {
    posCtrlRef.current?.abort();
    const ctrl = new AbortController();
    posCtrlRef.current = ctrl;
    try {
      const pgm = await apiFetchRaw(`${API}/pos-goods-minor`,
        { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id }, { signal: ctrl.signal });
      if (pgm) setPosGdmr(pgm);
    } catch (e) {
      if (e.name !== 'AbortError') showToast('POS별 분류 정보를 다시 불러오지 못했습니다.');
    }
  }, [filters, showToast]);

  /* ── 사용중 POS 목록만 다시 읽기 (매장 POS 가져오기 후 — 설정 창의 체크 상태는 유지) ──
     설정 창이 떠 있어 토스트는 가려지므로 실패는 알림창으로 띄운다. */
  const reloadPosList = useCallback(async () => {
    posListCtrlRef.current?.abort();
    const ctrl = new AbortController();
    posListCtrlRef.current = ctrl;
    try {
      const plist = await apiFetchRaw('/api/pos-cret/list', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, live_yn: 'N',
      }, { signal: ctrl.signal });
      if (!plist) return;
      setPosList(plist);
      setPosFilter(f => (f && !plist.some(p => p.pos_id === f) ? '' : f));
    } catch (e) {
      if (e.name !== 'AbortError') showMsg(`POS 목록을 다시 불러오지 못했습니다: ${e.message}`);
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

  /* ── 소분류 변경 시 화살표 표시 = FOOTER_YN 컬럼값 그대로 ──
     fetch가 gdmr/gdtmr 모두 gdmr_footer_yn(별칭)으로 내려주므로 통일 키로 읽는다.
     (상품 갯수와 무관하게 오직 FOOTER_YN 컬럼으로 on/off 결정) */
  useEffect(() => {
    if (!selectedMinor) { setShowPageArrows(false); return; }
    setShowPageArrows(selectedMinor.gdmr_footer_yn === 'Y');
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
        // PLU(가상)분류: PLU + 상품마스터 + 분류 캐스케이딩 옵션 병렬 조회
        const [plu, master] = await Promise.all([
          apiFetchRaw(`${API}/transform-plu`, params, opts),
          apiFetchRaw(`${API}/goods-master`, { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id }, opts),
        ]);
        if (!plu) return;
        setPluItems(plu || []);
        setMasterGoods(master || []);
        // 분류 캐스케이딩 옵션 로드 (전체 옵션을 한 번에 로드 → 대분류 미선택 상태에서도 중/소 선택 가능)
        setSelGdh(''); setSelGdmj(''); setSelGdmr('');
        loadGdh(filters.h_id, filters.s_id, filters.shop_id);
        loadGdmj('');
        loadGdmr('');
        // 다중선택 초기화
        setSelectedGdIds(new Set());
        lastSelectedGdIdRef.current = null;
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

  /* ── 소분류 설정 payload (색상/효과/줄수/footer 등) ── */
  const buildMinorSettings = useCallback((m) => ({
    gdmr_nm: m.gdmr_nm,
    gdmr_wdt_row: m.gdmr_wdt_row,
    gdmr_hgt_row: m.gdmr_hgt_row,
    gdmr_dp_color: m.gdmr_dp_color,
    gdmr_dp_color_text: m.gdmr_dp_color_text,
    gdmr_dp_color_fcs: m.gdmr_dp_color_fcs,
    gdmr_text_size: m.gdmr_text_size,
    gdmr_footer_yn: m.gdmr_footer_yn,
    gdmr_dp_st: m.gdmr_dp_st || '',
  }), []);

  /* 소분류 설정 POST (메시지 없이 저장만 — 설정 버튼/상단 저장에서 공용 사용) */
  const postMinorSettings = useCallback((m) =>
    apiFetch(`${API}/minor-settings`, null, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        flag: m.flag, gdmr_id: m.gdmr_id, settings: buildMinorSettings(m),
      }),
    }), [filters, apiFetch, buildMinorSettings]);

  /* ── 상단 저장: 소분류 설정(색상/효과/글자크기 등) + PLU 순서/속성 함께 저장 ──
     설정 패널의 '소분류 설정 저장'을 누르지 않고 상단 저장만 눌러도 색상 등 설정이 반영되도록 함께 저장한다. */
  const savePlu = useCallback(async () => {
    if (!selectedMinor) { showMsg('소분류를 선택하세요.'); return; }

    setConfirmDlg({
      show: true,
      message: `[${selectedMinor.gdmr_nm}] 설정과 상품 ${pluItems.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          // ① 소분류 설정 저장 (바탕색/글자색/상품색상효과/글자크기/footer 등)
          await postMinorSettings(selectedMinor);
          // ② PLU 순서/속성 저장 (상품이 있을 때만)
          if (pluItems.length > 0) {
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
          }
          showMsg('저장 완료');
          loadPlu(selectedMinor); // 재조회
        } catch (e) {
          showMsg(`저장 오류: ${e.message}`);
        } finally {
          setLoading(false);
        }
      },
    });
  }, [selectedMinor, pluItems, isTransform, filters, apiFetch, loadPlu, postMinorSettings]);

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

  /* ── PLU(가상)분류 삭제 (분류 + 하위 PLU 함께 삭제) ── */
  const deleteTransformMinor = useCallback(() => {
    if (!selectedMinor || selectedMinor.flag !== 'gdtmr') {
      showMsg('가상분류만 삭제할 수 있습니다.');
      return;
    }
    const cnt = pluItems.length;
    setConfirmDlg({
      show: true,
      type: 'error',
      message: `가상분류 [${selectedMinor.gdmr_nm}]을(를) 삭제하시겠습니까?`
        + (cnt > 0 ? `\n포함된 PLU ${cnt}건도 함께 삭제됩니다.` : ''),
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          await apiFetch(`${API}/transform-minor?` + new URLSearchParams({
            h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
            gdtmr_id: selectedMinor.gdmr_id,
          }), null, { method: 'DELETE' });
          showMsg('가상분류 삭제 완료');
          setSelectedMinorId(null);
          setPluItems([]);
          setSelectedPluIdx(-1);
          setMasterGoods([]);
          doSearch(); // 소분류 재조회
        } catch (e) {
          showMsg(`가상분류 삭제 오류: ${e?.message || e?.detail || String(e)}`);
        } finally {
          setLoading(false);
        }
      },
    });
  }, [selectedMinor, pluItems, filters, apiFetch, doSearch]);

  /* ── 마스터 상품 → 신규 PLU 행으로 변환 ── */
  const _newPluFromMaster = useCallback((m) => ({
    _isNew: true,
    gd_id: m.gd_id,
    gd_nm: m.gd_nm,
    gd_uc: m.gd_uc,
    gd_dp_color: selectedMinor?.gdmr_dp_color ?? 0,
    gd_dp_color_text: selectedMinor?.gdmr_dp_color_text ?? 0,
    gd_dp_spc_yn: 'N',
    gd_dp_yn: 'Y',
    gd_text_bold_yn: 'Y',
    gd_text_size: 0,
    gd_bsn_h_yn: m.gd_bsn_h_yn,   // 매장/포장 조회조건 표시용 (저장 대상 아님)
    gd_bsn_p_yn: m.gd_bsn_p_yn,
    sort_no: 0,  // 호출 측에서 갱신
  }), [selectedMinor]);

  /* ── 상품마스터 → PLU 끝에 추가 (단일/다중) ── */
  const addMastersToPlu = useCallback((items) => {
    if (!isTransform || !items?.length) return;
    setPluItems(prev => {
      const newRows = items.map((m, i) => ({
        ..._newPluFromMaster(m),
        sort_no: (prev.length + i + 1) * 10,
      }));
      return [...prev, ...newRows];
    });
    noticeHiddenAdds(items);
  }, [isTransform, _newPluFromMaster, noticeHiddenAdds]);

  /* ── 하위호환: 단일 추가 (더블클릭) ── */
  const addMasterToPlu = useCallback((masterItem) => {
    addMastersToPlu([masterItem]);
  }, [addMastersToPlu]);

  /* ── PLU 공백 추가 ── */
  const addSpacer = useCallback(async () => {
    if (!selectedMinor) return;
    if (selectedPluIdx < 0) {
      showMsg('상품을 선택하면 상품뒤에 생성됩니다.');
      return;
    }
    if (isTransform) {
      // 가상분류: goods에서 공백상품 조회 후 transform에 추가
      // [CCSFG 2026-10-29] 공백상품이 없으면 만든다 (PB w_goods_easy_cret_plu.wf_spc_gd_cret — SPC+3자리)
      try {
        const spacer = await apiFetch(`${API}/spacer-goods/ensure?` + new URLSearchParams({
          h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        }), null, { method: 'POST' });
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
      const lastPageOffset = Math.floor((pluViewLen - 1) / visibleCount) * visibleCount;
      return Math.min(lastPageOffset, prev + visibleCount);
    });
  }, [pluViewLen]);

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

  /* ── 상품 클릭 시: 선택 + 활성 브러시 속성 적용 ── */
  const applyBrush = useCallback((idx) => {
    setSelectedPluIdx(idx);
    if (brush.active === 'color') handlePluPropChange(idx, 'gd_dp_color', brush.color);
    else if (brush.active === 'size') handlePluPropChange(idx, 'gd_text_size', brush.size);
    else if (brush.active === 'bold') handlePluPropChange(idx, 'gd_text_bold_yn', brush.bold);
  }, [brush, handlePluPropChange]);

  /* ── 소분류 보이는 개수 계산 ── */
  const visibleMinorCount = minorRows * MINOR_COLS;
  const minorGridH = minorRows * MINOR_BTN_H + 2; // +2 for border

  /* ── 그리드 레이아웃 (고정 픽셀) ── */
  const hgtRow = selectedMinor?.gdmr_hgt_row || 0;
  const pluBtnW = Math.floor(PLU_GRID_W / wdtRow);  // PLU 버튼 너비 (px)

  /* PLU 그리드 고정 높이 (소분류 줄수에 따라), 버튼 높이 계산 */
  const pluGridH = PLU_GRID_H_BY_ROWS[minorRows] ?? 385;
  // 자동 모드: 상품 수 기준으로 필요한 행 수 계산 (매장/포장 조건으로 걸러진 화면 표시 건수 기준)
  const autoRows = Math.ceil((pluViewLen || 1) / wdtRow);
  const autoTooMany = hgtRow === 0 && autoRows > 10;  // 자동 모드에서 10줄 초과 시 불가
  const pluPageRows = hgtRow > 0 ? hgtRow : autoRows;
  // 자동 모드는 모든 상품이 pluGridH 안에 들어오도록 버튼 높이 계산
  const pluBtnH = Math.max(30, Math.floor(pluGridH / pluPageRows));
  // 자동 모드는 모든 상품 표시(페이징 없음), 고정 모드는 페이지 단위
  const pluVisibleCount = hgtRow === 0 ? pluViewLen : wdtRow * pluPageRows;

  // 고정 줄수 모드에서 상품이 한 화면에 안 들어오는 경우
  const needsPaging = hgtRow > 0 && pluViewLen > pluVisibleCount;

  /* 화살표 on/off는 오직 FOOTER_YN 컬럼으로 결정 (상품 갯수로 강제 ON 하지 않음) */

  /* ── 상품마스터 필터 (검색어 + 대/중/소 캐스케이딩) ── */
  const filteredMaster = useMemo(() => {
    if (!masterGoods.length) return [];
    const q = gdSearch.trim().toLowerCase();
    return masterGoods.filter(g => {
      if (q && !g.gd_nm?.toLowerCase().includes(q) && !g.gd_id?.toLowerCase().includes(q)
          && !g.gd_barcode?.toLowerCase().includes(q)) return false;
      // 캐스케이딩: 하위 선택값 우선 (소 > 중 > 대)
      if (selGdmr && g.gdmr_id !== selGdmr) return false;
      if (!selGdmr && selGdmj && g.gdmj_id !== selGdmj) return false;
      if (!selGdmr && !selGdmj && selGdh && g.gdh_id !== selGdh) return false;
      return true;
    });
  }, [masterGoods, gdSearch, selGdh, selGdmj, selGdmr]);

  /* ── 다중선택 (Ctrl/Shift+click on master row) ── */
  /** DataGrid의 onRowClick은 click 이벤트라서 드래그 시작 전 selection 갱신이 안 됨.
   *  → wrapper div의 mousedown에서 tr 위치를 찾아 selection을 미리 갱신 (GoodsAddFctCret 패턴 응용). */
  const filteredMasterRef = useRef(filteredMaster);
  filteredMasterRef.current = filteredMaster;
  const selectedGdIdsRef = useRef(selectedGdIds);
  selectedGdIdsRef.current = selectedGdIds;

  const handleMasterMouseDown = useCallback((e) => {
    // 셀 클릭 시 발생하는 input/select 내부 클릭은 무시
    if (e.target.closest('input, select, textarea')) return;
    const tr = e.target.closest('tr');
    if (!tr) return;
    // DataGrid는 가상스크롤(보이는 행만 렌더)이라 DOM 행 위치(indexOf)로 매핑하면
    // 스크롤을 내린 뒤엔 엉뚱한(맨 위) 항목이 선택된다 → 각 행에 박아둔 data-gd-id로 직접 식별
    const id = tr.dataset.gdId;
    if (!id) return;  // 헤더/스페이서 등 상품이 아닌 행
    const list = filteredMasterRef.current;
    const isCtrl = e.ctrlKey || e.metaKey;
    const isShift = e.shiftKey;

    setSelectedGdIds(prev => {
      const next = new Set(prev);
      if (isShift && lastSelectedGdIdRef.current) {
        const ids = list.map(g => g.gd_id);
        const a = ids.indexOf(lastSelectedGdIdRef.current);
        const b = ids.indexOf(id);
        if (a >= 0 && b >= 0) {
          const [lo, hi] = a < b ? [a, b] : [b, a];
          for (let i = lo; i <= hi; i++) next.add(ids[i]);
        } else {
          next.clear(); next.add(id);
        }
      } else if (isCtrl) {
        if (next.has(id)) next.delete(id); else next.add(id);
      } else if (!next.has(id)) {
        // 일반 클릭: 이미 다중선택에 포함되어 있으면 유지(=드래그 다중), 아니면 단일 선택
        next.clear(); next.add(id);
      }
      return next;
    });
    lastSelectedGdIdRef.current = id;
  }, []);

  /* ── 드래그앤드롭: 마스터 상품 → PLU (PLU(가상)분류 전용) ── */
  const [dragOverIdx, setDragOverIdx] = useState(-1);

  /** 마스터 wrapper의 onDragStart: 현재 selectedGdIds로부터 items 배열 추출하여 전송 */
  const handleMasterDragStart = useCallback((e) => {
    const list = filteredMasterRef.current;
    const sel = selectedGdIdsRef.current;
    const items = list.filter(g => sel.has(g.gd_id));
    if (items.length === 0) { e.preventDefault(); return; }
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData('application/json', JSON.stringify(items));
    // 커스텀 드래그 이미지: 다중선택 시 건수 표시
    let ghost = document.getElementById('__ge_drag_ghost');
    if (!ghost) {
      ghost = document.createElement('div');
      ghost.id = '__ge_drag_ghost';
      ghost.style.cssText = 'position:fixed;top:-999px;left:-999px;padding:4px 10px;border-radius:4px;font-size:12px;font-weight:600;color:#fff;background:#1976d2;box-shadow:0 2px 8px rgba(0,0,0,.3);white-space:nowrap;z-index:99999;pointer-events:none;';
      document.body.appendChild(ghost);
    }
    ghost.textContent = items.length > 1 ? `${items[0].gd_nm} 외 ${items.length - 1}건` : items[0].gd_nm;
    e.dataTransfer.setDragImage(ghost, 0, 16);
  }, []);

  /** 더블클릭: 단일 행만 즉시 추가 */
  const handleMasterDblClick = useCallback((row) => {
    if (row) addMasterToPlu(row);
  }, [addMasterToPlu]);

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
    e.stopPropagation();   // 빈 슬롯 → .plu-grid-area 버블링 시 중복 추가 방지
    setDragOverIdx(-1);
    try {
      const payload = JSON.parse(e.dataTransfer.getData('application/json'));
      const items = Array.isArray(payload) ? payload : [payload];
      addMastersToPlu(items);
    } catch { /* ignore */ }
  }, [addMastersToPlu]);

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

    // 마스터 상품 드롭 → 해당 위치에 삽입 (다중선택 시 여러 건 동시 삽입)
    if (e.dataTransfer.types.includes('application/json')) {
      try {
        const payload = JSON.parse(e.dataTransfer.getData('application/json'));
        const items = Array.isArray(payload) ? payload : [payload];
        const newRows = items.map(m => _newPluFromMaster(m));
        setPluItems(prev => {
          const arr = [...prev];
          arr.splice(toActualIdx, 0, ...newRows);
          return arr;
        });
        setSelectedPluIdx(toActualIdx);
        noticeHiddenAdds(items);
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
  }, [pluItems, _newPluFromMaster, noticeHiddenAdds]);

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
    <div className={topOpen ? '' : 'top-folded'}
      style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* 조건이 많아 2줄 레이아웃(1열 브랜드·매장+버튼 / 2열 화면별 조건)
          상단 접기: 화면 제목 + 2열(조회조건)을 숨기고 1열(브랜드·매장·조회/저장 버튼)만 남긴다 (PanelFold.jsx) */}
      <div className="toolbar-dates-below top-fold-wrap">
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
        {/* 화면보임 분류만 표시 (가상분류는 무조건 표시) */}
        <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 3 }}
          title="화면보임(gdmr_dp_yn='Y')인 소분류만 표시 · 가상분류는 무조건 표시">
          <input type="checkbox" checked={onlyDpYn}
            onChange={e => { setOnlyDpYn(e.target.checked); setMinorOffset(0); }} />
          화면보임
        </label>
        {/* 매장/포장: POS 매장·포장 주문 화면에 보이는 상품만 표시 (둘 다 체크 = 전체) */}
        <span className="plu-odr-group"
          title={'POS 주문 화면에 보이는 상품만 표시합니다.\n매장만 체크 = 매장 주문 화면 / 포장만 체크 = 포장 주문 화면 / 둘 다 = 전체'}>
          <label>
            <input type="checkbox" checked={odrShow.h} onChange={() => toggleOdr('h')} /> 매장
          </label>
          <label>
            <input type="checkbox" checked={odrShow.p} onChange={() => toggleOdr('p')} /> 포장
          </label>
        </span>
        {/* POS별 분류 노출 묶음 — 조회조건(선택한 POS 에 노출되는 분류만, 설정 없으면 전체) + 설정 버튼.
            [타매장 PLU 복사]와는 다른 기능이라 한 테두리로 묶고 버튼 색도 구분한다 */}
        <span className="plu-pos-group">
          <HelpPopover title="POS별 분류 노출 도움말" width={460}>{POS_HELP}</HelpPopover>
          <select title="POS별 분류 노출 조회조건" style={{ ...inputStyle, width: 140, height: 22 }} value={posFilter}
            disabled={!posList.length}
            onChange={e => { setPosFilter(e.target.value); setMinorOffset(0); }}>
            <option value="">전체 POS</option>
            {posList.map(p => (
              <option key={p.pos_id} value={p.pos_id}>
                {p.pos_id} {p.pos_nm} · {posDeviceLabel(p.pos_run_st)}
              </option>
            ))}
          </select>
          {/* POS 가 0대여도 연다 — 설정 창에서 [매장 POS 가져오기]로 불러올 수 있다 */}
          <button type="button" className="plu-pos-btn" disabled={!searched}
            onClick={() => setPosDlg(true)}>
            POS별 분류 설정
          </button>
        </span>
        {canCopyPlu && (
          <button type="button" className="plu-copy-btn" disabled={!filters.s_id}
            title="다른 매장(또는 본사 기준)의 PLU 구성을 가져와 원하는 매장에 넣습니다"
            onClick={() => setCopyDlg(true)}>
            📋 타매장 PLU 복사
          </button>
        )}
      </PageToolbar>
      {/* 상단 접기/펼치기 손잡이 — 툴바 아래 구분선 가운데 (접혀도 같은 자리) */}
      <TopFoldToggle open={topOpen} onToggle={() => setTopOpen(v => !v)} />
      </div>

      {/* ── 메인 영역 ── */}
      <div className="plu-main">
        {/* ── 좌측: 소분류 + PLU ── */}
        <div className="plu-content">
          {/* 소분류 영역 */}
          <div className="plu-minor-area">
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
                      상품 {pluViewLen}건 → {autoRows}줄 필요 (최대 10줄)<br />
                      세로줄수를 직접 지정하거나 상품 수를 줄여주세요.
                    </div>
                  </div>
                )}
                {!autoTooMany && <div style={{ position: 'relative', width: PLU_GRID_W, height: pluGridH }}>
                {pluViewLen === 0 && (
                  <div style={{
                    position: 'absolute', inset: 0,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: '#9ca3af', fontSize: 13, textAlign: 'center',
                    background: 'rgba(255,255,255,0.85)', zIndex: 1,
                    pointerEvents: 'none',
                  }}>
                    {pluItems.length > 0
                      ? `${odrNm} 판매 상품이 없습니다. (전체 ${pluItems.length}건)`
                      : isTransform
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
                  {pluView.slice(pluOffset, pluOffset + pluVisibleCount).map((actualI) => {
                    const p = pluItems[actualI];   // actualI = pluItems 원본 인덱스 (매장/포장으로 걸러도 편집 대상이 어긋나지 않게)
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
                        onClick={() => applyBrush(actualI)}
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
                  {Array.from({ length: Math.max(0, pluVisibleCount - Math.min(pluVisibleCount, pluViewLen - pluOffset)) }).map((_, i) => {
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
                      {Math.floor(pluOffset / pluVisibleCount) + 1}페이지 / 전체 {Math.ceil(pluViewLen / pluVisibleCount)}페이지
                    </div>
                  )}
                  <div className="plu-info-detail">
                    {selectedMinor.gdmr_nm} ({isTransform ? '변환' : '일반'}) | {wdtRow}칸×{hgtRow === 0 ? '자동' : hgtRow + '줄'} | {odrCol
                      ? <b style={{ color: '#2563eb' }}>{odrNm} 판매 {pluViewLen}건 (전체 {pluItems.length}건)</b>
                      : `${pluItems.length}건`}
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
                      // fetch가 gdmr/gdtmr 모두 gdmr_footer_yn(별칭)으로 내려주므로 통일 키 사용
                      handleSettingChange('gdmr_footer_yn', next ? 'Y' : 'N');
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
                  <button type="button" onClick={() => pageDownPlu(pluVisibleCount)} disabled={hgtRow === 0 || pluOffset + pluVisibleCount >= pluViewLen} title="다음 페이지">▼</button>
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

        {/* 상품마스터 목록 (gdtmr 전용, 설정 패널 왼쪽) — DataGrid + 분류 캐스케이딩 필터 + 다중선택 */}
        {isTransform && !masterOpen && (
          <div className="plu-master-area collapsed">
            <FoldedRail label="상품 마스터" className="master" onOpen={() => setMasterOpen(true)} />
          </div>
        )}
        {isTransform && masterOpen && (
          <div className="plu-master-area">
            <div className="plu-master-header" onClick={() => setMasterOpen(false)} title="상품 마스터 접기">
              <span>상품 마스터</span>
              <span className="fold-btn">접기 »</span>
            </div>
            <div className="plu-master-search" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <ClearableInput placeholder="상품명/ID/바코드" className="placeholder-faint"
                value={gdSearch}
                onChange={e => setGdSearch(e.target.value)}
                onClear={() => setGdSearch('')}
                style={{ ...inputStyle, width: '100%' }}
                wrapperStyle={{ display: 'flex', width: '100%' }}
              />
              <div style={{ display: 'flex', gap: 3, minWidth: 0 }}>
                <select value={selGdh} onChange={e => onGdhChange(e.target.value)} title="대분류"
                  style={{ ...inputStyle, flex: 1, minWidth: 0, padding: '0 2px' }}>
                  <option value="">대분류(전체)</option>
                  {gdhList.map(g => <option key={g.gdh_id} value={g.gdh_id}>{g.gdh_nm}</option>)}
                </select>
                <select value={selGdmj} onChange={e => onGdmjChange(e.target.value)} title="중분류"
                  style={{ ...inputStyle, flex: 1, minWidth: 0, padding: '0 2px' }}>
                  <option value="">중분류(전체)</option>
                  {gdmjList.map(g => <option key={g.gdmj_id} value={g.gdmj_id}>{g.gdmj_nm}</option>)}
                </select>
                <select value={selGdmr} onChange={e => setSelGdmr(e.target.value)} title="소분류"
                  style={{ ...inputStyle, flex: 1, minWidth: 0, padding: '0 2px' }}>
                  <option value="">소분류(전체)</option>
                  {gdmrList.map(g => <option key={g.gdmr_id} value={g.gdmr_id}>{g.gdmr_nm}</option>)}
                </select>
              </div>
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', userSelect: 'none' }}
              draggable
              onMouseDown={handleMasterMouseDown}
              onDragStart={handleMasterDragStart}>
              <DataGrid menuId={MENU_ID} gridId="dw_master" columns={GOODS_MASTER_COLS}
                data={filteredMaster}
                rowProps={(row) => ({ 'data-gd-id': row.gd_id })}
                rowClassName={(row) => selectedGdIds.has(row.gd_id) ? 'multi-selected' : ''}
                onRowDblClick={handleMasterDblClick}
                emptyMessage={searched ? '상품 없음' : '조회하세요'} />
            </div>
            {/* 사용법 안내 (헤더에 접기 버튼이 들어가 아래로 옮김) + 다중선택 건수 */}
            <div className="plu-master-status">
              <span>드래그/더블클릭 · Ctrl/Shift 다중선택</span>
              {selectedGdIds.size > 0 && <b>{selectedGdIds.size}건 선택</b>}
            </div>
          </div>
        )}

        {/* ── 우측: 설정 패널 ── */}
        <div className={`plu-settings-panel${settingsOpen ? '' : ' collapsed'}`}>
          {settingsOpen ? (
            <div className="plu-settings-header" onClick={() => setSettingsOpen(false)} title="설정 접기">
              <span>설정</span>
              <span className="fold-btn">접기 »</span>
            </div>
          ) : (
            <FoldedRail label="설정" className="settings" onOpen={() => setSettingsOpen(true)} />
          )}

          {settingsOpen && (
            <div className="plu-settings-body">
              {/* ① PLU(가상)분류 추가 — 설정 맨 위 */}
              <div className="plu-settings-section">
                <h4 className="plu-sec-head" onClick={() => toggleSec('add')}>
                  <span>PLU(가상)분류 추가</span>
                  <span className="plu-sec-arrow">{openSec.add ? '▼' : '▶'}</span>
                </h4>
                {openSec.add && (
                  <div className="plu-add-minor-row">
                    <input type="text" placeholder="분류명 입력" className="placeholder-faint"
                      value={newMinorName}
                      onChange={e => setNewMinorName(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && addTransformMinor()}
                    />
                    <button type="button" onClick={addTransformMinor}>추가</button>
                  </div>
                )}
              </div>

              {selectedMinor ? (
                <>
                  {/* ② 소분류 설정 */}
                  <div className="plu-settings-section">
                    <h4 className="plu-sec-head" onClick={() => toggleSec('minor')}>
                      <span>소분류 설정</span>
                      <span className="plu-sec-arrow">{openSec.minor ? '▼' : '▶'}</span>
                    </h4>
                    {openSec.minor && (
                      <>
                    <div className="plu-settings-row">
                      <label>소분류명</label>
                      <input
                        type="text"
                        value={selectedMinor.gdmr_nm || ''}
                        onChange={e => handleSettingChange('gdmr_nm', e.target.value)}
                        style={{ fontSize: 12, fontWeight: 600 }}
                      />
                    </div>
                    {/* 분류ID + 유형 (1행) */}
                    <div className="plu-settings-row">
                      <label>분류ID</label>
                      <span style={{ fontSize: 11, color: '#6b7280', flex: 1, minWidth: 0,
                                     overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {selectedMinor.gdmr_id}
                      </span>
                      <span style={{ fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap',
                                     color: isTransform ? '#2563eb' : '#374151' }}>
                        {isTransform ? '가상분류' : '일반'}
                      </span>
                    </div>
                    {/* 가로칸수 + 세로줄수 (1행) */}
                    <div className="plu-settings-row">
                      <label>가로·세로</label>
                      <select title="가로 칸수" value={selectedMinor.gdmr_wdt_row || 5}
                        onChange={e => handleSettingChange('gdmr_wdt_row', Number(e.target.value))}>
                        {[3, 4, 5, 6, 7, 8].map(n => <option key={n} value={n}>{n}칸</option>)}
                      </select>
                      <select title="세로 줄수" value={selectedMinor.gdmr_hgt_row || 0}
                        onChange={e => handleSettingChange('gdmr_hgt_row', Number(e.target.value))}>
                        <option value={0}>자동</option>
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => <option key={n} value={n}>{n}줄</option>)}
                      </select>
                    </div>
                    {/* 바탕색 + 글자색 (1행) · 일반·가상분류 공통 */}
                    <div className="plu-settings-row">
                      <label>바탕·글자색</label>
                      <input type="color" title="바탕색"
                        value={pbColorToCss(selectedMinor.gdmr_dp_color) || '#ffffff'}
                        onChange={e => handleSettingChange('gdmr_dp_color', cssToPbColor(e.target.value))}
                      />
                      <input type="color" title="글자색"
                        value={pbColorToCss(selectedMinor.gdmr_dp_color_text) || '#000000'}
                        onChange={e => handleSettingChange('gdmr_dp_color_text', cssToPbColor(e.target.value))}
                      />
                    </div>
                    <div className="plu-settings-row">
                      <label>상품색상 효과</label>
                      <select value={selectedMinor.gdmr_dp_st === '1' ? '1' : '0'}
                        onChange={e => handleSettingChange('gdmr_dp_st',
                          e.target.value === '1' ? '1' : (isTransform ? '0' : ''))}>
                        <option value="1">단색</option>
                        <option value="0">투톤</option>
                      </select>
                    </div>
                    <div className="plu-settings-row">
                      <label>상품 글자크기</label>
                      <input type="number" min={8} max={20}
                        value={selectedMinor.gdmr_text_size || 10}
                        onChange={e => handleSettingChange('gdmr_text_size', Number(e.target.value))}
                      />
                    </div>
                    <div style={{ marginTop: 6, fontSize: 11, color: '#9ca3af', textAlign: 'center' }}>
                      상단 <b style={{ color: '#6b7280' }}>저장</b> 버튼을 누르면 저장됩니다.
                    </div>
                    {/* 가상분류 삭제 (PLU(가상)분류만 가능) */}
                    {isTransform && (
                      <div style={{ marginTop: 6 }}>
                        <button type="button" className="plu-delete-minor-btn"
                          onClick={deleteTransformMinor}>
                          🗑 가상분류 삭제
                        </button>
                      </div>
                    )}
                      </>
                    )}
                  </div>

                  {/* ③ 속성 적용 (브러시) — 속성 선택 후 좌측 상품 클릭 시 적용 */}
                  <div className="plu-settings-section">
                    <h4 className="plu-sec-head" onClick={() => toggleSec('brush')}>
                      <span>속성 적용 (상품 클릭)</span>
                      <span className="plu-sec-arrow">{openSec.brush ? '▼' : '▶'}</span>
                    </h4>
                    {openSec.brush && (
                      <>
                        <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 6 }}>
                          속성을 고른 뒤 <b style={{ color: '#2563eb' }}>좌측 상품을 클릭</b>하면 적용
                        </div>
                        {/* 바탕색 팔레트 (추천 7색 + 커스텀 + 기본) */}
                        <div className="plu-settings-row" style={{ alignItems: 'flex-start' }}>
                          <label className={brush.active === 'color' ? 'brush-active' : ''}>바탕색</label>
                          <div className="plu-color-palette">
                            {POS_COLORS.map(hex => {
                              const pb = cssToPbColor(hex);
                              return (
                                <button key={hex} type="button" title={hex}
                                  className={`plu-swatch${brush.active === 'color' && brush.color === pb ? ' sel' : ''}`}
                                  style={{ background: hex }}
                                  onClick={() => setBrush(b => ({ ...b, active: 'color', color: pb }))}
                                />
                              );
                            })}
                            <input type="color" className="plu-swatch-custom" title="커스텀 색"
                              value={brush.color != null ? (pbColorToCss(brush.color) || '#ffffff') : '#ffffff'}
                              onChange={e => setBrush(b => ({ ...b, active: 'color', color: cssToPbColor(e.target.value) }))}
                            />
                            <button type="button" className="plu-swatch-clear" title="기본(초기화)"
                              onClick={() => setBrush(b => ({ ...b, active: 'color', color: null }))}>×</button>
                          </div>
                        </div>
                        {/* 글자크기 */}
                        <div className="plu-settings-row">
                          <label className={brush.active === 'size' ? 'brush-active' : ''}>글자크기</label>
                          <input type="number" min={0} max={20}
                            value={brush.size}
                            onFocus={() => setBrush(b => ({ ...b, active: 'size' }))}
                            onChange={e => setBrush(b => ({ ...b, active: 'size', size: Number(e.target.value) }))}
                          />
                        </div>
                        {/* 굵기 */}
                        <div className="plu-settings-row">
                          <label className={brush.active === 'bold' ? 'brush-active' : ''}>굵기</label>
                          <div className="plu-bold-toggle">
                            <button type="button" className={brush.active === 'bold' && brush.bold === 'Y' ? 'sel' : ''}
                              onClick={() => setBrush(b => ({ ...b, active: 'bold', bold: 'Y' }))}>굵게</button>
                            <button type="button" className={brush.active === 'bold' && brush.bold === 'N' ? 'sel' : ''}
                              onClick={() => setBrush(b => ({ ...b, active: 'bold', bold: 'N' }))}>보통</button>
                          </div>
                        </div>
                        {/* 활성 속성 표시 */}
                        <div style={{ fontSize: 11, marginTop: 4, color: '#374151' }}>
                          적용할 속성:{' '}
                          <b style={{ color: '#2563eb' }}>
                            {brush.active === 'color' ? (brush.color == null ? '바탕색(기본)' : '바탕색')
                              : brush.active === 'size' ? `글자크기 ${brush.size}`
                              : `굵기 ${brush.bold === 'Y' ? '굵게' : '보통'}`}
                          </b>
                        </div>
                        {/* 선택 상품 표시 */}
                        {selectedPluIdx >= 0 && pluItems[selectedPluIdx] && (
                          <div style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid #eef2f7' }}>
                            <div className="plu-settings-row">
                              <label>선택상품</label>
                              <span style={{ fontSize: 11, color: '#374151', flex: 1, minWidth: 0,
                                             overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {pluItems[selectedPluIdx].gd_dp_spc_yn === 'Y' ? '[공백]' : pluItems[selectedPluIdx].gd_nm}
                              </span>
                            </div>
                            <div className="plu-settings-row">
                              <label>상품ID</label>
                              <span style={{ fontSize: 11, color: '#6b7280', flex: 1, minWidth: 0,
                                             overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {pluItems[selectedPluIdx].gd_id || '-'}
                              </span>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </>
              ) : (
                <div style={{ padding: 16, color: '#9ca3af', fontSize: 13, textAlign: 'center' }}>
                  소분류를 선택하면<br />설정을 변경할 수 있습니다.
                </div>
              )}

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

      <PluShopCopyDialog
        show={copyDlg}
        h_id={filters.h_id} s_id={filters.s_id} b_id={filters.b_id}
        curShopId={filters.shop_id}
        onClose={() => setCopyDlg(false)}
        onDone={(dstShopId) => { if (dstShopId === filters.shop_id) doSearch(); }}
      />
      <PosGoodsMinorDialog
        show={posDlg}
        h_id={filters.h_id} s_id={filters.s_id} b_id={filters.b_id} shop_id={filters.shop_id}
        minors={minors} posList={posList}
        onClose={() => setPosDlg(false)}
        onDone={reloadPosGdmr}
        onImportPos={() => setPosImportDlg(true)}
      />
      {/* 설정 창 위에 뜬다 (같은 z-index, 뒤에 그려짐). 형제로 두어 배경 클릭이 설정 창까지 번지지 않게 한다 */}
      <ShopPosImportDialog
        show={posImportDlg}
        h_id={filters.h_id} s_id={filters.s_id} b_id={filters.b_id}
        shop_id={filters.shop_id}
        onClose={() => setPosImportDlg(false)}
        onDone={reloadPosList}
      />
      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
      {toast && <div className="plu-toast">{toast}</div>}
    </div>
  );
};

export default GoodsEasyCret;
