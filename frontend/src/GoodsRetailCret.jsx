/**
 * 유통형 상품 등록 (GoodsRetailCret.jsx)
 * GoodsCret.jsx 기반으로 saveas. 유통형 전용 컬럼 구성 + 바코드 자동생성 규칙 연동 예정.
 *
 * 메뉴: m_good_retail_cret
 * 구조: 좌측 매장 선택 패널 + 우측 상품 그리드
 *   · 저장(doSave)     — `_dirty` 행을 상단 툴바 매장(특정 매장 또는 ALL)에 저장
 *   · 분배(doDistribute) — `flag='Y'` 행을 좌측에서 체크한 매장들에 복사 (상단 ALL일 때만)
 * 분류 필터: 대분류(gdh) → 중분류(gdmj) → 소분류(gdmr) 캐스케이딩
 *
 * TODO
 *   · grid 컬럼 축소 (유통형에 불필요한 외식형 컬럼 제거)
 *   · 신규 상품 저장 시 gd_barcode 빈 값이면 ID_ENV 규칙으로 자동 부여 (CLAUDE.md §18 참고)
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { saveGoodsChunked } from './goodsSaveUtils';
import { numFmt } from './formatUtils';
import CategorySelectDialog from './CategorySelectDialog';
import GoodsRetailCretDialog from './GoodsRetailCretDialog';
import ClearableInput, { INPUT_STYLE as inputStyle } from './ClearableInput';
import {
  marginRate, GD_TAX_ST_OPTIONS, STK_ST_OPTIONS, STK_ST_TIP, STK_ST_TIP_WIDTH,
} from './goodsRetailDefaults';

const MENU_ID = 'm_good_retail_cret';

/* datetime → YYYY-MM-DD HH:MM:SS */
const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

/* 변경된 컬럼 키 누적(중복 제거) — 저장 시 백엔드가 바뀐 컬럼만 UPDATE(대량 저장 성능) */
const addChg = (prev, keys) => {
  const s = new Set(prev || []);
  keys.forEach(k => s.add(k));
  return [...s];
};

/* ── 상품 그리드 컬럼 (SRD x좌표 순 / visible="1") ── */
const GOODS_COLUMNS = [
  { key: 'flag',            label: '분배',           width: 55,  align: 'center', type: 'checkbox' },
  { key: 'gd_barcode',      label: '바코드',          width: 120, editable: true },
  { key: 'gd_nm',           label: '상품명',          width: 200, editable: true },
  { key: 'live_yn',         label: '사용',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'gdmr_id',         label: '상품 소분류',     width: 150, type: 'select', editable: true, _dddw: true },
  { key: 'gd_uc',           label: '판매 단가',       width: 90,  type: 'num', editable: true, noSum: true },
  { key: 'gd_prs_uc',       label: '매입단가',        width: 90,  type: 'num', editable: true, noSum: true },
  { key: '_margin_rate',    label: '마진율',          width: 70,  align: 'right', noSum: true, editable: false,
    format: (_v, row) => {
      const rate = marginRate(row?.gd_uc, row?.gd_prs_uc);
      if (rate === null) return '';
      const color = rate >= 0 ? '#16a34a' : '#dc2626';
      return <span style={{ color, fontWeight: 700 }}>{rate.toFixed(1)}%</span>;
    } },
  { key: 'gd_uc_st',        label: '단가 체계',       width: 100, type: 'select', editable: true,
    headerTip:
      '[단가 체계] 이 상품의 판매 단가를 어떻게 정할지 선택합니다.\n' +
      '**기본** — 판매 단가 하나로 판매합니다.\n' +
      '**배달,포장 구분** — 매장·배달·포장 단가를 {#60a5fa}따로{/} 적용합니다.\n' +
      '**시간별** — 시간대에 따라 다른 단가를 적용합니다.\n' +
      '**저울단가** — 저울 바코드에 찍힌 금액으로 {#4ade80}무게를 계산{/}해 판매합니다.\n' +
      '**중량금액단가** — 수량·단가·금액을 모두 저울 바코드에서 가져옵니다.\n' +
      '※ 저울단가·중량금액단가는 [바코드 라벨출력 관리]의 저울 바코드 설정이 있어야 동작합니다.',
    headerTipWidth: 330, options: [
    { value: 'N', label: '기본' }, { value: 'Y', label: '배달,포장 구분' }, { value: 'T', label: '시간별' },
    { value: 'W', label: '저울단가' }, { value: 'H', label: '중량금액단가' },
  ] },
  { key: 'gd_origin_nm',    label: '원산지',          width: 100, editable: true },
  { key: 'gd_tax_st',       label: 'VAT 방식',       width: 80,  type: 'select', editable: true,
    options: GD_TAX_ST_OPTIONS },
  { key: 'gd_bsn_yn',       label: '판매',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'gd_prs_yn',       label: '매입',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'stk_st',          label: '재고관리',        width: 96,  type: 'select', editable: true,
    headerTip: STK_ST_TIP, headerTipWidth: STK_ST_TIP_WIDTH, options: STK_ST_OPTIONS },
  { key: 'unit_id',         label: '단위',           width: 60, editable: true },
  { key: 'gd_dp_yn',        label: '화면보임',        width: 55,  align: 'center', type: 'checkbox' },
  { key: 'gd_uc_input_yn',  label: '싯가',            width: 55,  align: 'center', type: 'checkbox' },
  { key: 'gd_pnt_yn',       label: '포인트 적립안함',     width: 55,  align: 'center', type: 'checkbox' },
  { key: 'gd_pnt_crg_yn',   label: '포인트 결제',     width: 55,  align: 'center', type: 'checkbox' },
  { key: 'gd_pnt',          label: '포인트 점수',     width: 70,  type: 'num', editable: true, noSum: true },
  { key: 'gd_evt_prt_yn',   label: '영수증 이벤트',    width: 55,  align: 'center', type: 'checkbox' },
  { key: 'gd_prt_nm',       label: '상품 인쇄 명칭',   width: 120, editable: true },
  { key: 'gd_env_crg_st',   label: '환경부담금 유형',  width: 110, type: 'select', editable: true, options: [
    { value: 'N', label: '사용안함' }, { value: 'P', label: '포장판매만' }, { value: 'H', label: '매장판매만' },
    { value: 'D', label: '배달판매만' }, { value: 'Y', label: '전체판매' },
  ] },
  { key: 'gd_env_crg_dval', label: '환경부담금 금액',  width: 80,  type: 'num', editable: true, noSum: true },
  { key: 'gd_tax_per',      label: 'VAT 비율',       width: 70,  type: 'num', editable: true, noSum: true },
  { key: 'gd_pdt_yn',       label: '생산',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'gd_ref_id',       label: '참조 ID',        width: 100, editable: true },
  { key: 'if_id',           label: '연동 ID',        width: 100, editable: true },
  { key: 'memo',            label: 'Memo(상품설명)',   width: 200, editable: true },
  { key: 'trd_id',          label: '거래처ID',        width: 100, editable: true },
  { key: 'gd_eng_nm',       label: '상품명(영어)',     width: 130, editable: true },
  { key: 'gd_chn_nm',       label: '상품명(중국어)',    width: 130, editable: true },
  { key: 'gd_jpn_nm',       label: '상품명(일본어)',    width: 130, editable: true },
  { key: 'gd_if_nm',        label: '연동 상품명',      width: 130, editable: true },
  { key: 'sort_no',         label: '순서',           width: 50,  type: 'num', editable: true, noSum: true },
  { key: 'gd_scale_yn',     label: '저울상품',        width: 55,  align: 'center', type: 'checkbox' },
  { key: 'gd_id',           label: 'ID',             width: 80, editable: true },
  { key: 'cret_usrid',      label: '등록ID',          width: 80 },
  { key: 'cret_dt',         label: '등록일자',         width: 150, align: 'center', format: dtFmt },
  { key: 'mod_usrid',       label: '수정ID',          width: 80 },
  { key: 'mod_dt',          label: '수정일자',         width: 150, align: 'center', format: dtFmt },
];

/* ── 매장 선택 그리드 컬럼 (분배 대상 체크) ── */
const SHOP_COLUMNS = [
  { key: 'use_yn',   label: '등록', width: 50, align: 'center', type: 'checkbox' },
  { key: 'shop_nm',  label: '매장명', width: 130 },
  { key: 'shop_id',  label: '매장 ID', width: 70 },
];

/* ── 셀렉트 공통 스타일 ── */
const selectStyle = { height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 4px', maxWidth: 140 };

const GoodsRetailCret = ({ user, onClose }) => {
  /** 매장 고정 사용자(ccu_st='S' 매장 / 'U' 업로드전용)는 좌측 매장 선택 패널을 숨긴다.
   *  PageToolbar의 매장 드롭다운 잠금 조건(['S','U'])과 동일 — 매장이 자기 매장으로 고정되어
   *  분배 대상을 고를 여지가 없다. */
  const isShopUser = ['S', 'U'].includes(user?.ccu_st || '');
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);
  /* 저장·분배는 여러 번 나눠 호출하므로 조회와 별도의 취소 컨트롤러를 쓴다
     (apiFetch는 호출마다 이전 요청을 취소해 청크 전송이 끊긴다) */
  const saveCtrlRef = useRef(null);

  /* ── 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  const [goodsData, setGoodsData] = useState([]);
  const uidRef = useRef(0);       // 행 고유 ID 채번용
  const [savedSnapshot, setSavedSnapshot] = useState(null); // 저장 직후 스냅샷
  const [shopData, setShopData] = useState([]);
  // 초기값도 상단 매장 기준으로 맞춘다 (펼쳤다 접히는 첫 프레임 깜빡임 방지)
  const [shopPanelOpen, setShopPanelOpen] = useState(!(user?.shop_id && user.shop_id !== 'ALL'));

  // 텍스트 필터
  const [searchGdNm, setSearchGdNm] = useState('');
  const [searchGdId, setSearchGdId] = useState('');
  const [searchGdBarcode, setSearchGdBarcode] = useState('');
  const [liveFilter, setLiveFilter] = useState('all');
  const [bsnYnFilter, setBsnYnFilter] = useState(true);
  const [noBarcodeOnly, setNoBarcodeOnly] = useState(false);  // 미등록 바코드 상품만
  const [dupBarcodeOnly, setDupBarcodeOnly] = useState(false); // 중복 바코드 상품만
  const [dupNameOnly, setDupNameOnly]       = useState(false); // 중복 상품명 상품만
  const [autoBarcode, setAutoBarcode] = useState(false);        // 바코드 자동생성 토글 (CLAUDE.md §18)
  const [selectedUid, setSelectedUid] = useState(null);         // 삭제 대상 선택 행 _uid

  // ── 분류 캐스케이딩 상태 ──
  const [gdhList, setGdhList]   = useState([]);  // 대분류 옵션
  const [gdmjList, setGdmjList] = useState([]);  // 중분류 옵션
  const [gdmrList, setGdmrList] = useState([]);  // 소분류 옵션
  const [gdsptList, setGdsptList] = useState([]); // 상품 유형 옵션
  const [selGdh, setSelGdh]     = useState('');   // 선택된 대분류 ID
  const [selGdmj, setSelGdmj]   = useState('');   // 선택된 중분류 ID
  const [selGdmr, setSelGdmr]   = useState('');   // 선택된 소분류 ID
  const [catDlgOpen, setCatDlgOpen] = useState(false);

  /* ── 특정 매장 선택 여부 ──
     (간편등록 창·컬럼 구성·저장 대상 판정에서 두루 쓰므로 상태 바로 아래에 둔다) */
  const isShopSelected = filters.shop_id && filters.shop_id !== 'ALL';

  // ── 간편등록 창 ([신규] 버튼) ──
  const [newDlgOpen, setNewDlgOpen] = useState(false);
  const modalSaveCtrlRef = useRef(null);   // 간편등록 저장 전용 (조회·대량저장과 분리)

  useEffect(() => {
    return () => {
      searchCtrlRef.current?.abort();
      saveCtrlRef.current?.abort();
      modalSaveCtrlRef.current?.abort();
    };
  }, []);

  // 상단 필터(브랜드/매장) 변경 시 자동 재조회 (PB dw_shop itemchanged 동작)
  const prevFiltersRef = useRef(filters);
  useEffect(() => {
    const prev = prevFiltersRef.current;
    prevFiltersRef.current = filters;
    // 브랜드 또는 매장이 변경되었고, 브랜드가 선택된 상태면 자동 재조회
    if (prev.s_id === filters.s_id && prev.shop_id === filters.shop_id) return;
    if (!filters.s_id) return;
    // 첫 렌더링은 무시 (searched=false)
    if (!searched && prev.s_id === filters.s_id) return;
    doSearch();
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  // 상단에서 특정 매장을 고르면 좌측 패널 자동 접기(분배 불가 → 자리만 차지),
  // 다시 '전체(ALL)'로 돌아오면 자동 펼치기. 이후 사용자가 수동으로 여닫는 것은 그대로 유지.
  useEffect(() => {
    setShopPanelOpen(!(filters.shop_id && filters.shop_id !== 'ALL'));
  }, [filters.shop_id]);

  /* ── 분류 로드: 독립 AbortController로 요청 (apiFetch 공유 abort 방지) ── */
  const gdhCtrlRef = useRef(null);
  const gdmjCtrlRef = useRef(null);
  const gdmrCtrlRef = useRef(null);
  useEffect(() => {
    return () => { gdhCtrlRef.current?.abort(); gdmjCtrlRef.current?.abort(); gdmrCtrlRef.current?.abort(); };
  }, []);

  const loadGdh = useCallback(async (h_id, s_id, shop_id) => {
    if (!s_id) { setGdhList([]); return; }
    gdhCtrlRef.current?.abort();
    const ctrl = new AbortController();
    gdhCtrlRef.current = ctrl;
    try {
      const data = await apiFetchRaw('/api/goods-cret/gdh', { h_id, s_id, shop_id: shop_id || 'ALL' }, { signal: ctrl.signal });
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

  /* ── 대분류 선택 변경 → 중분류 리로드, 소분류 초기화 ── */
  const onGdhChange = useCallback((val) => {
    setSavedSnapshot(null);
    setSelGdh(val);
    setSelGdmj('');
    setSelGdmr('');
    setGdmrList([]);
    loadGdmj(val);
  }, [loadGdmj]);

  /* ── 중분류 선택 변경 → 소분류 리로드 ── */
  const onGdmjChange = useCallback((val) => {
    setSavedSnapshot(null);
    setSelGdmj(val);
    setSelGdmr('');
    loadGdmr(val);
  }, [loadGdmr]);

  /* ── 조회 ── */
  const doSearch = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;

    setLoading(true);
    try {
      const opts = { signal: ctrl.signal };
      const params = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id };

      const [goods, shops, gdspt] = await Promise.all([
        apiFetchRaw('/api/goods-cret/list', { ...params, bsn_yn: bsnYnFilter ? 'Y' : 'N' }, opts),
        apiFetchRaw('/api/goods-cret/shop-sel', { h_id: filters.h_id, s_id: filters.s_id }, opts),
        apiFetchRaw('/api/goods-cret/gdspt', params, opts),
      ]);

      setGoodsData((goods || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      // 좌측 매장 패널 구성 ('전체(ALL)' 행은 분배 대상이 아니므로 표시하지 않는다)
      if (isShopSelected) {
        // 상단 특정 매장 선택: 해당 매장만 표시, 체크 고정 (분배 불가)
        setShopData((shops || [])
          .filter(s => s.shop_id === filters.shop_id)
          .map(s => ({ ...s, use_yn: 'Y' })));
      } else {
        setShopData((shops || [])
          .filter(s => s.shop_id !== 'ALL')
          .map(s => ({ ...s, use_yn: s.use_yn || 'N' })));
      }
      setGdsptList(gdspt || []);
      setSearched(true);

      // 분류 드롭다운 초기 로드
      setSelGdh(''); setSelGdmj(''); setSelGdmr('');
      loadGdh(filters.h_id, filters.s_id, filters.shop_id);
      loadGdmj('');
      loadGdmr('');
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  };

  /* ── 바코드 자동 생성 (CLAUDE.md §18: /api/barcode-rule/generate 재사용) ── */
  const _generateBarcode = async () => {
    try {
      const d = await apiFetchRaw('/api/barcode-rule/generate', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
      });
      return d?.gd_barcode || '';
    } catch { return ''; }
  };

  /* ── 공통: 검증 + gd_prt_nm 자동 채움 ── */
  const _validateGoods = (rows) => {
    const noName = rows.find(r => !r.gd_nm || !r.gd_nm.trim());
    if (noName) { showMsg('상품명이 입력되지 않은 상품이 있습니다.'); return false; }
    const noGdmr = rows.find(r => !r.gdmr_id || !String(r.gdmr_id).trim());
    if (noGdmr) { showMsg('분류가 입력되지 않은 상품이 있습니다.'); return false; }

    // ── 바코드 중복 체크 (빈값 제외) ──
    // 1) 저장 대상(rows) 내 중복
    const seenInDirty = new Map(); // barcode → gd_id
    for (const r of rows) {
      const bc = (r.gd_barcode || '').toString().trim();
      if (!bc) continue;
      if (seenInDirty.has(bc)) {
        showMsg(`바코드 [${bc}]가 중복 입력되었습니다.\n(상품: ${seenInDirty.get(bc)}, ${r.gd_id || '(신규)'})`);
        return false;
      }
      seenInDirty.set(bc, r.gd_id || '(신규)');
    }
    // 2) 동일 화면 내 기존 상품(dirty 아님)과의 중복
    const dirtyUids = new Set(rows.map(r => r._uid).filter(Boolean));
    const others = goodsData.filter(r => !dirtyUids.has(r._uid));
    for (const r of rows) {
      const bc = (r.gd_barcode || '').toString().trim();
      if (!bc) continue;
      const conflict = others.find(o => (o.gd_barcode || '').toString().trim() === bc);
      if (conflict) {
        showMsg(`바코드 [${bc}]가 이미 사용중입니다.\n기존 상품: ${conflict.gd_id} / ${conflict.gd_nm || ''}`);
        return false;
      }
    }

    rows.forEach(r => {
      if ((!r.gd_st || String(r.gd_st).trim() !== 'M') && (!r.gd_prt_nm || !String(r.gd_prt_nm).trim())) {
        r.gd_prt_nm = r.gd_nm;
      }
    });
    return true;
  };

  /* ── 저장: 수정된 행만 현재 매장에 저장 ── */
  const doSave = async () => {
    const dirtyGoods = goodsData.filter(r => r._dirty);
    if (dirtyGoods.length === 0) { showMsg('수정된 상품이 없습니다.'); return; }

    // 바코드 자동생성 토글 ON → 빈 바코드 행에 자동 부여 (저장 직전)
    if (autoBarcode) {
      const emptyRows = dirtyGoods.filter(r => !(r.gd_barcode || '').toString().trim());
      if (emptyRows.length > 0) {
        setLoading('바코드 자동 생성 중...');
        try {
          for (const r of emptyRows) {
            const bc = await _generateBarcode();
            if (bc) r.gd_barcode = bc;
          }
          const assignedUids = new Set(emptyRows.map(r => r._uid));
          setGoodsData(prev => prev.map(r => {
            if (!assignedUids.has(r._uid)) return r;
            const src = emptyRows.find(e => e._uid === r._uid);
            return src ? { ...r, gd_barcode: src.gd_barcode } : r;
          }));
        } finally { setLoading(false); }
      }
    }

    if (!_validateGoods(dirtyGoods)) return;

    // 현재 매장에 저장 (상단 선택 매장 또는 ALL)
    const shopIds = isShopSelected ? [filters.shop_id] : ['ALL'];
    const shopLabel = isShopSelected ? `매장 [${filters.shop_id}]에` : '전체 매장(ALL)에';

    setConfirmDlg({
      show: true,
      message: `${dirtyGoods.length}개 상품을\n${shopLabel} 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        saveCtrlRef.current?.abort();
        const ctrl = new AbortController();
        saveCtrlRef.current = ctrl;
        try {
          const result = await saveGoodsChunked({
            h_id: filters.h_id, s_id: filters.s_id,
            targetShopIds: shopIds, rows: dirtyGoods,
            options: { signal: ctrl.signal },
            // 채번 즉시 화면에 반영 (중간에 끊겨도 다시 저장하면 같은 번호로 이어짐)
            onIdsReserved: (ids) => {
              const m = new Map(ids.map(x => [x._uid, x.gd_id]));
              setGoodsData(prev => prev.map(r => m.has(r._uid) ? { ...r, gd_id: m.get(r._uid) } : r));
            },
            onProgress: (done, total) => {
              if (total > 500) setLoading(`저장 중입니다... (${numFmt(done)}/${numFmt(total)})`);
            },
          });
          if (!result) return;
          showMsg(`저장 완료: ${result.saved}건 처리`);
          // 채번된 gd_id를 _uid로 매칭하여 반영
          const newIdMap = new Map((result.new_ids || []).map(x => [x._uid, x.gd_id]));
          const applyNewId = (r) => {
            const newId = newIdMap.get(r._uid);
            const base = { ...r, _dirty: false, _isNew: false, _chg: undefined };
            return newId ? { ...base, gd_id: newId } : base;
          };
          setGoodsData(prev => prev.map(r => newIdMap.has(r._uid) || dirtyGoods.some(d => d._uid === r._uid) ? applyNewId(r) : r));
          setSavedSnapshot(dirtyGoods.map(applyNewId));
        } catch (e) { showMsg('저장 오류: ' + e.message); }
        finally { setLoading(false); }
      },
    });
  };

  /* ── 분배: 분배 체크(flag='Y')된 상품을 좌측에서 선택한 매장들에 복사 ──
     저장(doSave)과 분리된 동작. 백엔드는 /api/goods-cret/save를 그대로 재사용하며
     target_shop_ids에 대상 매장을 넘기면 매장별로 등록/수정한다. */
  const doDistribute = () => {
    const flaggedGoods = goodsData.filter(r => r.flag === 'Y');
    if (flaggedGoods.length === 0) { showMsg('분배할 상품을 선택하세요. (분배 체크박스)'); return; }
    if (!_validateGoods(flaggedGoods)) return;

    const targetShops = shopData.filter(r => r.use_yn === 'Y');
    if (targetShops.length === 0) { showMsg('분배할 매장을 선택하세요.'); return; }
    const shopIds = targetShops.map(s => s.shop_id);

    setConfirmDlg({
      show: true,
      message: `분배 선택한 ${flaggedGoods.length}개 상품을\n${targetShops.length}개 매장에 분배하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('분배 중입니다. 잠시만 기다려주세요...');
        saveCtrlRef.current?.abort();
        const ctrl = new AbortController();
        saveCtrlRef.current = ctrl;
        try {
          const result = await saveGoodsChunked({
            h_id: filters.h_id, s_id: filters.s_id,
            targetShopIds: shopIds, rows: flaggedGoods,
            options: { signal: ctrl.signal },
            onIdsReserved: (ids) => {
              const m = new Map(ids.map(x => [x._uid, x.gd_id]));
              setGoodsData(prev => prev.map(r => m.has(r._uid) ? { ...r, gd_id: m.get(r._uid) } : r));
            },
            onProgress: (done, total) => {
              if (total > 100) setLoading(`분배 중입니다... (${numFmt(done)}/${numFmt(total)})`);
            },
          });
          if (!result) return;
          showMsg(`분배 완료: ${result.saved}건 처리`);
          setSavedSnapshot(flaggedGoods.map(r => ({ ...r, flag: 'N' })));
          setGoodsData(prev => prev.map(r =>
            flaggedGoods.some(f => f._uid === r._uid) ? { ...r, flag: 'N' } : r));
        } catch (e) { showMsg('분배 오류: ' + e.message); }
        finally { setLoading(false); }
      },
    });
  };

  /* ── 신규: 간편등록 창을 연다 ──
     예전에는 그리드 맨 위에 빈 행을 만들었는데, 47칸 중 어디를 채워야 할지
     알기 어렵다는 피드백이 있어 바코드부터 시작하는 입력 창으로 바꿨다.
     목록에서 직접 고치는 방식은 그대로 쓸 수 있다. */
  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    setNewDlgOpen(true);
  };

  /* 간편등록 창이 목록을 들여다볼 때 쓰는 조회 함수.
     goodsData 배열 자체를 넘기면 창이 매번 다시 그려지므로 함수로만 넘긴다. */
  const findGridRow = useCallback(({ gd_id, gd_barcode } = {}) => {
    if (gd_id) {
      const key = String(gd_id).trim().toUpperCase();
      return goodsData.find(r => String(r.gd_id || '').trim().toUpperCase() === key);
    }
    if (gd_barcode) {
      const bc = String(gd_barcode).trim();
      return goodsData.find(r => String(r.gd_barcode || '').trim() === bc);
    }
    return undefined;
  }, [goodsData]);

  /* 상단 매장 표시용 라벨 (간편등록 창 머리말의 "저장 대상") */
  const shopSaveLabel = useMemo(() => {
    if (!isShopSelected) return '전체 매장(ALL)';
    const s = shopData.find(x => x.shop_id === filters.shop_id);
    return s?.shop_nm ? `${s.shop_nm}(${filters.shop_id})` : filters.shop_id;
  }, [isShopSelected, shopData, filters.shop_id]);

  /* ── 간편등록 창의 저장 ──
     실제 API 호출은 여기(부모)가 맡는다. 상품번호 사전 채번과 목록 반영이 부모 몫이라서다.
     대량저장과 같은 saveGoodsChunked 를 쓰는 이유: 상품번호를 저장 전에 확정해두므로
     응답을 못 받고 다시 눌러도 같은 번호로 들어가 같은 상품이 두 번 등록되지 않는다. */
  const handleModalSave = useCallback(async (payload) => {
    const { mode, row, chg, patch, meta } = payload;

    if (!filters.h_id || !filters.s_id) {
      return { ok: false, message: '본사·브랜드 정보가 없습니다. 창을 닫고 다시 시도해 주세요.' };
    }
    // 안전장치: 수정인데 바뀐 항목이 없으면 보내지 않는다.
    // 그냥 보내면 백엔드가 100개 넘는 컬럼을 통째로 다시 써서 나머지 값이 지워진다.
    if (mode === 'edit' && (!chg || chg.length === 0)) {
      return { ok: false, message: '변경된 항목이 없습니다.' };
    }

    // 저장 대상 매장. 행의 매장이 이 값과 같아야 백엔드가 "바뀐 항목만 저장"을 적용한다
    // (다르면 다른 매장으로 복사하는 분배로 보고 전체 컬럼을 덮어쓴다).
    const shopIds = isShopSelected ? [filters.shop_id] : ['ALL'];
    row.shop_id = shopIds[0];
    row.h_id = filters.h_id;
    row.s_id = filters.s_id;

    modalSaveCtrlRef.current?.abort();
    const ctrl = new AbortController();
    modalSaveCtrlRef.current = ctrl;

    try {
      const result = await saveGoodsChunked({
        h_id: filters.h_id, s_id: filters.s_id,
        targetShopIds: shopIds, rows: [row],
        options: { signal: ctrl.signal },
      });
      if (!result) return { ok: false, message: '저장이 취소되었습니다.' };

      const savedId = (row.gd_id || result.new_ids?.[0]?.gd_id || '').trim();

      // 저장 직후 스냅샷이 걸려 있으면 목록이 스냅샷을 보여줘 새 상품이 안 보인다.
      setSavedSnapshot(null);

      if (mode === 'new') {
        // 대·중분류 ID도 함께 넣는다. 목록의 분류 필터가 이 값으로 걸러내기 때문에
        // 없으면 방금 등록한 상품이 화면에서 사라진 것처럼 보인다.
        const savedRow = {
          ...row, gd_id: savedId,
          gdh_id: meta.gdh_id || '', gdmj_id: meta.gdmj_id || '',
          _uid: ++uidRef.current, _isNew: false, _dirty: false, _chg: undefined,
          flag: isShopSelected ? 'N' : 'Y',
        };
        setGoodsData(prev => [savedRow, ...prev]);
      } else if (meta.uid != null) {
        // 목록에 있는 상품 수정 → 그 행만 갱신.
        // 목록에서 따로 고쳐둔(아직 저장 안 한) 항목은 지우지 않고 남긴다.
        setGoodsData(prev => prev.map(r => {
          if (r._uid !== meta.uid) return r;
          const restChg = (r._chg || []).filter(k => !(k in patch));
          return {
            ...r, ...patch, gd_id: savedId,
            _chg: restChg.length ? restChg : undefined,
            _dirty: restChg.length > 0,
            _isNew: false,
          };
        }));
      } else {
        // 목록에 없는 상품을 수정한 경우.
        // 조회 결과는 항목이 20개뿐이라 그대로 목록에 넣으면 빈 칸투성이 행이 되고,
        // 그 행이 [분배]되면 다른 매장에 빈 값으로 등록되는 2차 사고가 난다. 넣지 않는다.
        showMsg('저장했습니다. 목록에 반영하려면 [조회]를 다시 실행하세요.');
      }

      return { ok: true, gd_id: savedId };
    } catch (e) {
      if (e.name === 'AbortError') return { ok: false, message: '저장이 취소되었습니다.' };
      // 사전 채번된 상품번호를 창에 돌려준다 → 다시 시도해도 같은 번호로 저장된다
      return { ok: false, gd_id: (row.gd_id || '').trim(), message: e.message };
    }
  }, [filters.h_id, filters.s_id, filters.shop_id, isShopSelected]);

  /* ── 선택 행 삭제: 그리드에서 선택한 행 기준.
     bsn_gd 최근 1년 판매 이력 있으면 사용 해제, 없으면 실제 DELETE ── */
  const doDelete = () => {
    const target = goodsData.find(r => r._uid === selectedUid);
    if (!target) { showMsg('삭제할 상품 행을 선택하세요.'); return; }

    const isNew = target._isNew || !(target.gd_id || '').trim();
    const label = `${target.gd_id || '(신규)'} ${target.gd_nm || ''}`.trim();

    setConfirmDlg({
      show: true,
      type: 'warning',
      message:
        `선택한 상품 [${label}]을(를) 삭제합니다.\n\n` +
        `· 최근 판매 기록이 없으면 완전히 삭제됩니다.\n` +
        `· 이미 매장에 수신된 상품이라면 '사용' 체크를 해제하세요.\n` +
        `  (삭제 시 매장에 반영되지 않습니다.)\n\n` +
        `그럼에도 불구하고 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));

        // 미저장 신규 행 → 목록에서만 제거
        if (isNew) {
          setGoodsData(prev => prev.filter(r => r._uid !== target._uid));
          setSelectedUid(null);
          showMsg('신규 행을 목록에서 제거했습니다.');
          return;
        }

        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch('/api/goods-cret/delete-retail', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
              gd_ids: [target.gd_id],
            }),
          });
          if (!result) return;

          const deleted = (result.deleted || []).includes(target.gd_id);
          const disabled = (result.disabled || []).includes(target.gd_id);

          setGoodsData(prev =>
            deleted
              ? prev.filter(r => r._uid !== target._uid)
              : disabled
                ? prev.map(r => r._uid === target._uid ? { ...r, live_yn: 'N' } : r)
                : prev
          );
          if (deleted) setSelectedUid(null);

          if (deleted) showMsg(`[${label}] 삭제되었습니다.`);
          else if (disabled) showMsg(`[${label}] 판매 이력이 있어 '사용' 해제되었습니다.`);
          else showMsg('처리된 항목이 없습니다.');
        } catch (e) { showMsg('삭제 오류: ' + e.message); }
        finally { setLoading(false); }
      },
    });
  };

  // 스냅샷 해제 (사용자 액션 시 전체 목록으로 복귀)
  const clearSnapshot = useCallback(() => { if (savedSnapshot) setSavedSnapshot(null); }, [savedSnapshot]);

  const onButton = (action) => {
    if (action !== 'save') clearSnapshot();
    if (action === 'new') doNew();
    if (action === 'search') doSearch();
    if (action === 'delete') doDelete();
    if (action === 'save') doSave();
    if (action === 'close') onClose?.();
  };

  /* ── 컬럼에 소분류 DDDW 옵션 주입 + 분배 컬럼 노출 제어 ──
     상단에서 특정 매장을 고른 상태면 분배 대상이 자기 매장뿐이라 '분배' 컬럼을 숨긴다. */
  const goodsColumns = useMemo(() => {
    const gdmrOptions = gdmrList.map(g => ({ value: g.gdmr_id, label: g.gdmr_nm }));
    const gdsptOptions = gdsptList.map(g => ({ value: g.gdspt_id, label: g.gdspt_nm }));
    let cols = GOODS_COLUMNS;
    if (isShopSelected) cols = cols.filter(c => c.key !== 'flag');
    return cols.map(col => {
      if (col._dddw && col.key === 'gdmr_id') return { ...col, options: gdmrOptions };
      if (col._dddw && col.key === 'gdspt_id') return { ...col, options: gdsptOptions };
      return col;
    });
  }, [gdmrList, gdsptList, isShopSelected]);

  /* ── 현재 화면 데이터 기준 "중복 바코드" 집합 (빈값 제외) ── */
  const duplicateBarcodeSet = useMemo(() => {
    const counts = new Map();
    for (const r of goodsData) {
      const bc = (r.gd_barcode || '').toString().trim();
      if (!bc) continue;
      counts.set(bc, (counts.get(bc) || 0) + 1);
    }
    const dups = new Set();
    for (const [bc, c] of counts) if (c > 1) dups.add(bc);
    return dups;
  }, [goodsData]);

  /* ── 현재 화면 데이터 기준 "중복 상품명" 집합 (빈값 제외) ── */
  const duplicateNameSet = useMemo(() => {
    const counts = new Map();
    for (const r of goodsData) {
      const nm = (r.gd_nm || '').toString().trim();
      if (!nm) continue;
      counts.set(nm, (counts.get(nm) || 0) + 1);
    }
    const dups = new Set();
    for (const [nm, c] of counts) if (c > 1) dups.add(nm);
    return dups;
  }, [goodsData]);

  /* ── 필터된 상품 데이터 (저장 스냅샷 우선, 아니면 필터 적용) ── */
  const filteredGoods = useMemo(() => {
    if (savedSnapshot) return savedSnapshot;
    return goodsData.filter(r => {
      if (liveFilter === 'Y' && r.live_yn !== 'Y') return false;
      if (liveFilter === 'N' && r.live_yn !== 'N') return false;
      if (searchGdNm && !(r.gd_nm || '').includes(searchGdNm)) return false;
      if (searchGdId && !(r.gd_id || '').toUpperCase().includes(searchGdId.toUpperCase())) return false;
      if (searchGdBarcode && !(r.gd_barcode || '').toUpperCase().includes(searchGdBarcode.toUpperCase())) return false;
      if (noBarcodeOnly && (r.gd_barcode || '').toString().trim() !== '') return false;
      if (dupBarcodeOnly) {
        const bc = (r.gd_barcode || '').toString().trim();
        if (!bc || !duplicateBarcodeSet.has(bc)) return false;
      }
      if (dupNameOnly) {
        const nm = (r.gd_nm || '').toString().trim();
        if (!nm || !duplicateNameSet.has(nm)) return false;
      }
      if (selGdmr && r.gdmr_id !== selGdmr) return false;
      if (!selGdmr && selGdmj && r.gdmj_id !== selGdmj) return false;
      if (!selGdmr && !selGdmj && selGdh && r.gdh_id !== selGdh) return false;
      return true;
    });
  }, [goodsData, savedSnapshot, liveFilter, searchGdNm, searchGdId, searchGdBarcode,
      noBarcodeOnly, dupBarcodeOnly, duplicateBarcodeSet, dupNameOnly, duplicateNameSet,
      selGdh, selGdmj, selGdmr]);

  /* ── 매장 패널 ── */
  const toggleAllShops = useCallback(() => {
    const allChecked = shopData.every(r => r.use_yn === 'Y');
    setShopData(prev => prev.map(r => ({ ...r, use_yn: allChecked ? 'N' : 'Y' })));
  }, [shopData]);

  const handleShopCellChange = useCallback((rowIdx, key, value) => {
    setShopData(prev => { const next = [...prev]; next[rowIdx] = { ...next[rowIdx], [key]: value }; return next; });
  }, []);

  const filteredGoodsRef = useRef(filteredGoods);
  filteredGoodsRef.current = filteredGoods;

  const handleGoodsCellChange = useCallback((rowIdx, key, value) => {
    // filteredGoods의 rowIdx → _uid로 원본 goodsData에서 정확한 행을 찾아 수정
    const target = filteredGoodsRef.current?.[rowIdx];
    if (!target) return;
    if (target[key] === value) return;  // 값 변경 없으면 무시
    setSavedSnapshot(null);  // 스냅샷 해제 → goodsData 기반으로 복귀
    const uid = target._uid;
    // 'flag'(분배)는 goods 테이블 컬럼이 아닌 화면 전용 선택값.
    // _dirty를 세우면 [저장] 시 불필요한 전체 컬럼 UPDATE가 발생하므로 값만 바꾼다.
    if (key === 'flag') {
      setGoodsData(prev => prev.map(r => r._uid === uid ? { ...r, flag: value } : r));
      return;
    }
    const extra = key === 'gd_prs_yn' ? { gd_sorder_yn: value }
                : key === 'gd_prs_uc' ? { gd_sorder_uc: value } : {};
    const chgKeys = [key, ...Object.keys(extra)];
    setGoodsData(prev => prev.map(r => r._uid === uid
      ? { ...r, [key]: value, ...extra, _dirty: true, _chg: addChg(r._chg, chgKeys) } : r));
  }, []);

  /* ── 셀 더블클릭: checkbox/select 컬럼 일괄 적용 (PB doubleclicked) ── */
  const handleGoodsCellDblClick = useCallback((row, rowIdx, col) => {
    if (col.type !== 'checkbox' && col.type !== 'select') return;
    const value = row[col.key];
    const label = col.label || col.key;
    setConfirmDlg({
      show: true,
      message: `[${label}] 컬럼을\n${rowIdx + 1}행부터 마지막 행까지\n동일 값으로 설정하시겠습니까?`,
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        const filtered = filteredGoodsRef.current;
        const targetUids = new Set();
        for (let i = rowIdx; i < filtered.length; i++) targetUids.add(filtered[i]._uid);
        // 'flag'(분배)는 화면 전용 선택값 → _dirty 없이 값만 일괄 적용
        if (col.key === 'flag') {
          setGoodsData(prev => prev.map(r => targetUids.has(r._uid) ? { ...r, flag: value } : r));
          return;
        }
        const extra = col.key === 'gd_prs_yn' ? { gd_sorder_yn: value } : {};
        const chgKeys = [col.key, ...Object.keys(extra)];
        setGoodsData(prev => prev.map(r =>
          targetUids.has(r._uid) ? { ...r, [col.key]: value, ...extra, _dirty: true, _chg: addChg(r._chg, chgKeys) } : r
        ));
      },
    });
  }, []);

  const shopPanelWidth = shopPanelOpen ? 280 : 40;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* ── 툴바 ── */}
      <PageToolbar
        user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={onButton}
      />

      {/* ── 검색 조건 (2행) ── */}
      <div style={{
        padding: '4px 10px',
        borderBottom: '1px solid #e0e0e0', background: '#f9fafb',
        display: 'flex', flexDirection: 'column', gap: 4,
      }}>
        {/* 1행: 분류 + 텍스트 + 판매/사용여부 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minHeight: 30 }}>
          <label className="filter-label">분류</label>
          {(() => {
            const sel = (() => {
              if (selGdmr) { const it = gdmrList.find(r => r.gdmr_id === selGdmr); return `소분류: ${it?.gdmr_nm || selGdmr}`; }
              if (selGdmj) { const it = gdmjList.find(r => r.gdmj_id === selGdmj); return `중분류: ${it?.gdmj_nm || selGdmj}`; }
              if (selGdh)  { const it = gdhList.find(r => r.gdh_id === selGdh);   return `대분류: ${it?.gdh_nm || selGdh}`; }
              return '전체';
            })();
            const hasSel = !!(selGdh || selGdmj || selGdmr);
            return (
              <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => setCatDlgOpen(true)}
                  style={{
                    ...selectStyle, minWidth: 150, textAlign: 'left',
                    paddingRight: hasSel ? 22 : 6,
                    color: hasSel ? '#1976d2' : '#666',
                  }}
                  title="클릭하여 상품 분류 선택"
                >
                  {sel}
                </button>
                {hasSel && (
                  <button
                    type="button"
                    onClick={() => {
                      setSavedSnapshot(null);
                      setSelGdh(''); setSelGdmj(''); setSelGdmr('');
                      loadGdmj(''); loadGdmr('');
                    }}
                    title="분류 해제"
                    style={{
                      position: 'absolute', right: 2, top: '50%', transform: 'translateY(-50%)',
                      width: 18, height: 18, padding: 0,
                      border: 'none', background: 'transparent',
                      color: '#9ca3af', fontSize: 16, fontWeight: 700,
                      cursor: 'pointer', lineHeight: '16px', borderRadius: 9,
                    }}
                  >×</button>
                )}
              </div>
            );
          })()}

          <div style={{ width: 1, height: 18, background: '#ccc', margin: '0 4px' }} />

          <label className="filter-label">상품명</label>
          <ClearableInput
            value={searchGdNm}
            onChange={e => { setSavedSnapshot(null); setSearchGdNm(e.target.value); }}
            onClear={() => { setSavedSnapshot(null); setSearchGdNm(''); }}
            placeholder="상품명 검색" className="placeholder-faint"
            style={{ ...inputStyle, width: 110 }}
          />

          <label className="filter-label">ID</label>
          <ClearableInput
            value={searchGdId}
            onChange={e => { setSavedSnapshot(null); setSearchGdId(e.target.value); }}
            onClear={() => { setSavedSnapshot(null); setSearchGdId(''); }}
            placeholder="ID 검색" className="placeholder-faint"
            style={{ ...inputStyle, width: 80 }}
          />

          <label className="filter-label">바코드</label>
          <ClearableInput
            value={searchGdBarcode}
            onChange={e => { setSavedSnapshot(null); setSearchGdBarcode(e.target.value); }}
            onClear={() => { setSavedSnapshot(null); setSearchGdBarcode(''); }}
            placeholder="바코드 검색" className="placeholder-faint"
            style={{ ...inputStyle, width: 120 }}
          />

          <div style={{ width: 1, height: 18, background: '#ccc', margin: '0 4px' }} />

          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 3 }}>
            <input type="checkbox" checked={bsnYnFilter}
              onChange={e => { setSavedSnapshot(null); setBsnYnFilter(e.target.checked); }} />
            판매
          </label>

          <div style={{ width: 1, height: 18, background: '#ccc', margin: '0 4px' }} />

          <div className="toolbar-radio-group">
            <label><input type="radio" name="liveFilter" value="all" checked={liveFilter === 'all'} onChange={() => { setSavedSnapshot(null); setLiveFilter('all'); }} /><span>전체</span></label>
            <label><input type="radio" name="liveFilter" value="Y" checked={liveFilter === 'Y'} onChange={() => { setSavedSnapshot(null); setLiveFilter('Y'); }} /><span>사용</span></label>
            <label><input type="radio" name="liveFilter" value="N" checked={liveFilter === 'N'} onChange={() => { setSavedSnapshot(null); setLiveFilter('N'); }} /><span>미사용</span></label>
          </div>
        </div>

        {/* 2행: 바코드/상품명 중복 체크 그룹박스 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 10,
            padding: '3px 10px',
            border: '1px solid #cbd5e1', borderRadius: 6,
            background: '#f8fafc',
          }}>
            <span style={{ fontSize: 11, color: '#475569', fontWeight: 700 }}>바코드·상품명 검수</span>
            <span style={{ width: 1, height: 14, background: '#cbd5e1' }} />

            <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 3 }}>
              <input type="checkbox" checked={noBarcodeOnly}
                onChange={e => { setSavedSnapshot(null); setNoBarcodeOnly(e.target.checked); }} />
              미등록 바코드
            </label>

            <label
              style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 3,
                       color: dupBarcodeOnly ? '#dc2626' : undefined, fontWeight: dupBarcodeOnly ? 700 : undefined }}
              title="현재 목록에서 같은 바코드를 2건 이상 갖는 상품"
            >
              <input type="checkbox" checked={dupBarcodeOnly}
                onChange={e => { setSavedSnapshot(null); setDupBarcodeOnly(e.target.checked); }} />
              중복 바코드
              {duplicateBarcodeSet.size > 0 && (
                <span style={{ color: '#dc2626', fontWeight: 700, marginLeft: 2 }}>
                  ({duplicateBarcodeSet.size})
                </span>
              )}
            </label>

            <label
              style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 3,
                       color: dupNameOnly ? '#dc2626' : undefined, fontWeight: dupNameOnly ? 700 : undefined }}
              title="현재 목록에서 같은 상품명을 2건 이상 갖는 상품"
            >
              <input type="checkbox" checked={dupNameOnly}
                onChange={e => { setSavedSnapshot(null); setDupNameOnly(e.target.checked); }} />
              중복 상품명
              {duplicateNameSet.size > 0 && (
                <span style={{ color: '#dc2626', fontWeight: 700, marginLeft: 2 }}>
                  ({duplicateNameSet.size})
                </span>
              )}
            </label>
          </div>

          {/* 바코드 자동생성 토글 (CLAUDE.md §18) */}
          <button
            type="button"
            onClick={() => setAutoBarcode(v => !v)}
            title={autoBarcode
              ? '신규/수정 시 바코드 빈 값이면 ID_ENV 규칙으로 자동 부여'
              : '클릭하여 바코드 자동생성 켜기'}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '3px 10px', height: 26, fontSize: 12, fontWeight: 700,
              border: `1px solid ${autoBarcode ? '#16a34a' : '#cbd5e1'}`,
              background: autoBarcode ? '#dcfce7' : '#f8fafc',
              color: autoBarcode ? '#15803d' : '#475569',
              borderRadius: 6, cursor: 'pointer',
            }}
          >
            <span style={{
              width: 22, height: 12, borderRadius: 8, position: 'relative',
              background: autoBarcode ? '#16a34a' : '#cbd5e1', transition: 'background 0.15s',
            }}>
              <span style={{
                position: 'absolute', top: 1, left: autoBarcode ? 11 : 1,
                width: 10, height: 10, borderRadius: '50%', background: '#fff',
                transition: 'left 0.15s',
              }} />
            </span>
            🏷️ 바코드 자동생성 {autoBarcode ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* ── 본문: 좌측 매장 + 우측 상품 ── */}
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
                    onCellChange={isShopSelected ? undefined : handleShopCellChange}
                    emptyMessage={searched ? '매장 없음' : '조회하세요'} excelName="매장선택" />
                </div>
              </>
            )}
          </div>
        )}

        {/* ── 우측: 상품 그리드 ── */}
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid menuId={MENU_ID} gridId="dw_1" columns={goodsColumns}
            data={filteredGoods} onCellChange={handleGoodsCellChange}
            onCellDblClick={handleGoodsCellDblClick}
            onRowClick={(row) => setSelectedUid(row?._uid ?? null)}
            cancelField="" excelName="상품등록"
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
        </div>
      </div>

      <LoadingOverlay show={!!loading} message={typeof loading === 'string' ? loading : '조회 중...'} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />

      {/* 분류 선택 팝업 (대/중/소 통합) */}
      <CategorySelectDialog
        show={catDlgOpen}
        h_id={filters.h_id}
        s_id={filters.s_id}
        shop_id={filters.shop_id || 'ALL'}
        onSelect={(v) => {
          setSavedSnapshot(null);
          setSelGdh(v.gdh_id || '');
          setSelGdmj(v.gdmj_id || '');
          setSelGdmr(v.gdmr_id || '');
          // DataGrid 소분류 드롭다운 옵션 동기화
          loadGdmj(v.gdh_id || '');
          loadGdmr(v.gdmj_id || '');
          setCatDlgOpen(false);
        }}
        onClear={() => {
          setSavedSnapshot(null);
          setSelGdh(''); setSelGdmj(''); setSelGdmr('');
          loadGdmj(''); loadGdmr('');
        }}
        onClose={() => setCatDlgOpen(false)}
      />

      {/* 간편등록 창 ([신규] 버튼) */}
      <GoodsRetailCretDialog
        show={newDlgOpen}
        h_id={filters.h_id} s_id={filters.s_id} shop_id={filters.shop_id}
        shopLabel={shopSaveLabel}
        initialCategory={{ gdh_id: selGdh, gdmj_id: selGdmj, gdmr_id: selGdmr }}
        autoBarcode={autoBarcode}
        findGridRow={findGridRow}
        onSave={handleModalSave}
        onClose={() => setNewDlgOpen(false)}
      />
    </div>
  );
};

export default GoodsRetailCret;
