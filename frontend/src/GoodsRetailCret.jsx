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
import ClearableInput, { INPUT_STYLE as inputStyle } from './ClearableInput';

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
      const uc = Number(row?.gd_uc) || 0;
      const cost = Number(row?.gd_prs_uc) || 0;
      if (!uc || !cost) return '';
      const rate = (uc - cost) / uc * 100;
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
  { key: 'gd_tax_st',       label: 'VAT 방식',       width: 80,  type: 'select', editable: true, options: [
    { value: 'V', label: '포함' }, { value: 'Y', label: '별도' }, { value: 'F', label: '면세' }, { value: 'N', label: '미사용' },
  ] },
  { key: 'gd_bsn_yn',       label: '판매',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'gd_prs_yn',       label: '매입',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'stk_st',          label: '재고관리',        width: 96,  type: 'select', editable: true,
    headerTip:
      '[재고관리 유형] 상품별 재고를 어떻게 추적할지 선택합니다.\n' +
      '**관리 안함** — 재고를 세지 않음.\n' +
      '**자동 관리** — 판매·입고 시 재고가 {#4ade80}자동으로 증감{/} (POS 판매 연동).\n' +
      '**수동 관리** — 자동 증감 없이 생산·폐기·실사를 {#60a5fa}날짜별로 직접 입력·마감{/} (빵집형 일자관리).\n' +
      '**대표 관리** — 여러 상품의 재고를 하나의 {#fbbf24}대표상품으로 묶어{/} 합산 관리.\n' +
      '**BOM 관리** — 완제품 판매 시 레시피(원재료) 단위로 차감.\n' +
      '※ 생산·폐기·이동의 재고 반영은 매장 [재고관리방식]이 켜져 있어야 동작합니다.',
    headerTipWidth: 320, options: [
    { value: 'N', label: '관리 안함' }, { value: 'Y', label: '자동 관리' }, { value: 'M', label: '수동 관리' },
    { value: 'P', label: '대표 관리' }, { value: 'B', label: 'BOM 관리' },
  ] },
  { key: 'unit_id',         label: '단위',           width: 60, editable: true },
  { key: 'gd_dp_yn',        label: '화면보임',        width: 55,  align: 'center', type: 'checkbox' },
  { key: 'gd_uc_input_yn',  label: '싯가',            width: 55,  align: 'center', type: 'checkbox' },
  { key: 'gd_pnt_yn',       label: '포인트 적립',     width: 55,  align: 'center', type: 'checkbox' },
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

  useEffect(() => { return () => { searchCtrlRef.current?.abort(); saveCtrlRef.current?.abort(); }; }, []);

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

  /* ── 신규 행 추가 ── */
  const doNew = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    const autoBc = autoBarcode ? await _generateBarcode() : '';
    /* SRD initial= 기본값 기반 */
    const newRow = {
      flag: 'Y', h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
      gd_id: '', gd_nm: '', gd_barcode: autoBc, gdmr_id: selGdmr || '', live_yn: 'Y', sort_no: 0,
      // 단가
      gd_uc: 0, gd_pkg_uc: 0, gd_dlr_uc: 0, gd_cs_uc: 0, gd_prs_uc: 0, gd_pcost: 0,
      gd_uc_st: 'N', gd_tax_st: 'V', gd_tax_per: 10, unit_id: 'EA', stk_st: 'N',
      // 화면·커팅·팝업
      gd_dp_yn: 'N', gd_dp_spc_yn: 'N', gd_cut_yn: 'N', gd_ea_cut_yn: 'N',  // 유통형은 화면보임 기본 N
      gd_nm_mod_yn: 'N', gd_qty_mod_yn: 'N', gd_uc_mod_yn: 'Y', gd_uc_input_yn: 'N',
      // 할인·사용방식
      gd_dst_yn: 'Y', gd_st: 'N', gd_spl_st: 'N', gd_upp_st: 'N',
      gd_cook_yn: 'N', gd_opt_st: 'N', gd_pgr_yn: 'N',
      // 포인트
      gd_pnt_yn: 'N', gd_pnt: 0, gd_pnt_crg_yn: 'Y', gd_cms_yn: 'N',
      // 요일·시간
      gd_mon_yn: 'Y', gd_tue_yn: 'Y', gd_wed_yn: 'Y', gd_thu_yn: 'Y',
      gd_fri_yn: 'Y', gd_sat_yn: 'Y', gd_sun_yn: 'Y', gd_hday_yn: 'Y',
      gd_bsn_fm_tm: '0000', gd_bsn_to_tm: '2359',
      // 표시·기타
      gd_text_bold_yn: 'Y', gd_kds_yn: 'Y', gd_bsn_yn: 'Y',
      gd_svc_crg_dval: 0, gd_env_crg_dval: 0, gd_env_crg_st: 'N',
      stk_qty: 0, gd_scale_yn: 'N',
      gd_eng_nm: '', gd_chn_nm: '', gd_jpn_nm: '',
      _uid: ++uidRef.current,
      _isNew: true,   // 백엔드 INSERT 분기 진입용
      _dirty: true,   // 편집 없이도 저장 대상 포함
    };
    setGoodsData(prev => [newRow, ...prev]);
  };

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

  /* ── 특정 매장 선택 여부 ── */
  const isShopSelected = filters.shop_id && filters.shop_id !== 'ALL';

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
    </div>
  );
};

export default GoodsRetailCret;
