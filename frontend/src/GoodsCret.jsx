/**
 * 상품 등록 (GoodsCret.jsx)
 * PB w_goods_cret + uo_goods_all_dddw_rtv 변환
 *
 * 구조: 좌측 매장 선택 패널 + 우측 상품 그리드
 * 분류 필터: 대분류(gdh) → 중분류(gdmj) → 소분류(gdmr) 캐스케이딩
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { saveGoodsChunked, addChg } from './goodsSaveUtils';
import { numFmt } from './formatUtils';
import ClearableInput, { INPUT_STYLE as inputStyle } from './ClearableInput';

const MENU_ID = 'goods_cret';

/* datetime → YYYY-MM-DD HH:MM:SS */
const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

/* ── 상품 그리드 컬럼 (SRD x좌표 순 / visible="1") ── */
const GOODS_COLUMNS = [
  { key: 'flag',            label: '분배',           width: 55,  align: 'center', type: 'checkbox' },
  { key: 'gd_id',           label: 'ID',             width: 80, editable: true },
  { key: 'gd_nm',           label: '상품명',          width: 200, editable: true },
  { key: 'live_yn',         label: '사용',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'sort_no',         label: '순서',           width: 50,  type: 'num', editable: true, noSum: true },
  { key: 'gdmr_id',         label: '상품 소분류',     width: 150, type: 'select', editable: true, _dddw: true },
  { key: 'gd_uc',           label: '판매 단가',       width: 80,  type: 'num', editable: true, noSum: true },
  { key: 'gd_uc_st',        label: '단가 체계',       width: 100, align: 'center', type: 'select', editable: true, options: [
    { value: 'N', label: '기본' }, { value: 'Y', label: '배달,포장 구분' }, { value: 'T', label: '시간별' },
    { value: 'W', label: '저울단가' }, { value: 'H', label: '중량금액단가' },
  ] },
  { key: 'gd_pkg_uc',       label: '포장 단가',       width: 80,  type: 'num', editable: true, noSum: true },
  { key: 'gd_dlr_uc',       label: '배달 단가',       width: 80,  type: 'num', editable: true, noSum: true },
  { key: 'gd_cs_uc',        label: '회원 단가',       width: 80,  type: 'num', editable: true, noSum: true },
  { key: 'gd_scale_yn',     label: '저울상품',        width: 75,  align: 'center', type: 'checkbox' },
  { key: 'gd_origin_nm',    label: '원산지',          width: 100, editable: true },
  { key: 'gd_tax_st',       label: 'VAT 방식',       width: 80,  align: 'center', type: 'select', editable: true, options: [
    { value: 'V', label: '포함' }, { value: 'Y', label: '별도' }, { value: 'F', label: '면세' }, { value: 'N', label: '미사용' },
  ] },
  { key: 'gd_barcode',      label: '바코드',          width: 120, editable: true },
  { key: 'gd_bsn_yn',       label: '판매',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'gd_pdt_yn',       label: '생산',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'gd_prs_yn',       label: '매입',           width: 50,  align: 'center', type: 'checkbox' },
  { key: 'gd_prs_uc',       label: '매입단가',        width: 80,  type: 'num', editable: true, noSum: true },
  { key: 'stk_st',          label: '재고관리',        width: 96,  align: 'center', type: 'select', editable: true,
    headerTip:
      '[재고관리 유형] 상품별 재고를 어떻게 추적할지 선택합니다.\n' +
      '**관리 안함** — 재고를 세지 않음 (외식 메뉴 기본값).\n' +
      '**자동 관리** — 판매·입고 시 재고가 {#4ade80}자동으로 증감{/} (POS 판매 연동).\n' +
      '**수동 관리** — 자동 증감 없이 생산·폐기·실사를 {#60a5fa}날짜별로 직접 입력·마감{/} (빵집형 일자관리).\n' +
      '**대표 관리** — 여러 상품의 재고를 하나의 {#fbbf24}대표상품으로 묶어{/} 합산 관리.\n' +
      '**BOM 관리** — 완제품 판매 시 레시피(원재료) 단위로 차감.\n' +
      '※ 생산·폐기·이동의 재고 반영은 매장 [재고관리방식]이 켜져 있어야 동작합니다.',
    headerTipWidth: 320, options: [
    { value: 'N', label: '관리 안함' }, { value: 'Y', label: '자동 관리' }, { value: 'M', label: '수동 관리' },
    { value: 'P', label: '대표 관리' }, { value: 'B', label: 'BOM 관리' },
  ] },
  { key: 'unit_id',         label: '단위',           width: 55, editable: true },
  { key: 'gd_dp_yn',        label: '화면보임',        width: 70,  align: 'center', type: 'checkbox' },
  { key: 'gd_dp_spc_yn',    label: '공백상품',        width: 70,  align: 'center', type: 'checkbox' },
  { key: 'gd_cut_yn',       label: '상품커팅',        width: 70,  align: 'center', type: 'checkbox' },
  { key: 'gd_ea_cut_yn',    label: '수량커팅',        width: 70,  align: 'center', type: 'checkbox' },
  { key: 'gd_nm_mod_yn',    label: '품명팝업',        width: 70,  align: 'center', type: 'checkbox' },
  { key: 'gd_qty_mod_yn',   label: '수량팝업',        width: 70,  align: 'center', type: 'checkbox' },
  { key: 'gd_uc_input_yn',  label: '단가팝업',        width: 86,  align: 'center', type: 'checkbox' },
  { key: 'gd_st',           label: '사용방식',        width: 80,  align: 'center', type: 'select', editable: true, options: [
    { value: 'N', label: '정상' }, { value: 'M', label: '메시지' }, { value: 'E', label: '환경금' },
    { value: 'S', label: '봉사료' }, { value: 'B', label: '화면메시지' },
  ] },
  { key: 'gd_uc_mod_yn',    label: '단가 수정',       width: 75,  align: 'center', type: 'checkbox' },
  { key: 'gd_dst_yn',       label: '할인 수정',       width: 75,  align: 'center', type: 'checkbox' },
  { key: 'gd_pnt_yn',       label: '포인트 적립안함',     width: 75,  align: 'center', type: 'checkbox' },
  { key: 'gd_pnt_crg_yn',   label: '고객포인트 결제',     width: 75,  align: 'center', type: 'checkbox' },
  { key: 'gd_pnt',          label: '고객포인트 점수',     width: 70,  type: 'num', editable: true, noSum: true },
  { key: 'gd_evt_prt_yn',   label: '영수증 이벤트',    width: 80,  align: 'center', type: 'checkbox' },
  { key: 'gd_prt_nm',       label: '상품 인쇄 명칭',   width: 120, editable: true },
  { key: 'gd_env_crg_st',   label: '환경부담금 유형',  width: 90, align: 'center', type: 'select', editable: true, options: [
    { value: 'N', label: '사용안함' }, { value: 'P', label: '포장판매만' }, { value: 'H', label: '매장판매만' },
    { value: 'D', label: '배달판매만' }, { value: 'Y', label: '전체판매' },
  ] },
  { key: 'gd_env_crg_dval', label: '환경부담금 금액',  width: 80,  type: 'num', editable: true, noSum: true },
  { key: 'gdspt_id',        label: '상품 유형',       width: 100, type: 'select', editable: true, _dddw: true },
  { key: 'gd_pgr_yn',       label: '호출기 사용',     width: 75,  align: 'center', type: 'checkbox' },
  { key: 'gd_kds_yn',       label: 'KDS 출력',       width: 75,  align: 'center', type: 'checkbox' },
  { key: 'gd_opt_st',       label: '옵션 사용',       width: 75,  align: 'center', type: 'checkbox' },
  { key: 'gd_opt_yn',       label: '옵션 하위',       width: 75,  align: 'center', type: 'checkbox' },
  { key: 'gd_spl_st',       label: '(세트,코스)',     width: 80,  align: 'center', type: 'select', options: [
    { value: 'N', label: '일반' }, { value: 'S', label: '세트' }, { value: 'C', label: '코스' },
  ] },
  { key: 'gd_tax_per',      label: 'VAT 비율',       width: 70,  type: 'num', editable: true, noSum: true },
  { key: 'gd_ref_id',       label: '참조 ID',        width: 100, editable: true },
  { key: 'if_id',           label: '연동 ID',        width: 100, editable: true },
  { key: 'memo',            label: 'Memo',   width: 200, editable: true },
  { key: 'gd_bsn_min_qty',  label: '최소 주문수량',    width: 80,  type: 'num', editable: true, noSum: true },
  { key: 'gd_bsn_first_qty',label: '최초 주문수량',    width: 80,  type: 'num', editable: true, noSum: true },
  { key: 'tablet_use_yn',   label: '태블릿 연동',  width: 95,  align: 'center', type: 'checkbox' },
  { key: 'trd_id',          label: '거래처ID',        width: 100, editable: true },
  { key: 'gd_eng_nm',       label: '상품명(영어)',     width: 130, editable: true },
  { key: 'gd_chn_nm',       label: '상품명(중국어)',    width: 130, editable: true },
  { key: 'gd_jpn_nm',       label: '상품명(일본어)',    width: 130, editable: true },
  { key: 'gd_desc_eng',     label: '상품설명(영어)',    width: 200, editable: true },
  { key: 'gd_desc_chn',     label: '상품설명(중국어)',   width: 200, editable: true },
  { key: 'gd_desc_jpn',     label: '상품설명(일본어)',   width: 200, editable: true },
  { key: 'gd_if_nm',        label: '연동 상품명',      width: 130, editable: true },
  { key: 'cret_usrid',      label: '등록ID',          width: 80 },
  { key: 'cret_dt',         label: '등록일자',         width: 150, align: 'center', format: dtFmt },
  { key: 'mod_usrid',       label: '수정ID',          width: 80 },
  { key: 'mod_dt',          label: '수정일자',         width: 150, align: 'center', format: dtFmt },
];

/* ── 매장 선택 그리드 컬럼 ── */
const SHOP_COLUMNS = [
  { key: 'use_yn',   label: '등록', width: 50, align: 'center', type: 'checkbox' },
  { key: 'shop_nm',  label: '매장명', width: 130 },
  { key: 'shop_id',  label: '매장 ID', width: 70 },
];

/* ── 셀렉트 공통 스타일 ── */
const selectStyle = { height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 4px', maxWidth: 140 };

const GoodsCret = ({ user, onClose }) => {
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
  const [liveFilter, setLiveFilter] = useState('all');
  const [bsnYnFilter, setBsnYnFilter] = useState(true);

  // ── 분류 캐스케이딩 상태 ──
  const [gdhList, setGdhList]   = useState([]);  // 대분류 옵션 (헤더)
  const [gdmjList, setGdmjList] = useState([]);  // 중분류 옵션 (헤더)
  const [gdmrList, setGdmrList] = useState([]);  // 소분류 옵션 (헤더, 중분류에 종속)
  const [gdmrListAll, setGdmrListAll] = useState([]); // 소분류 옵션 (그리드 셀용, 항상 전체)
  const [gdsptList, setGdsptList] = useState([]); // 상품 유형 옵션
  const [selGdh, setSelGdh]     = useState('');   // 선택된 대분류 ID
  const [selGdmj, setSelGdmj]   = useState('');   // 선택된 중분류 ID
  const [selGdmr, setSelGdmr]   = useState('');   // 선택된 소분류 ID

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

      const [goods, shops, gdspt, gdmrAll] = await Promise.all([
        apiFetchRaw('/api/goods-cret/list', { ...params, bsn_yn: bsnYnFilter ? 'Y' : 'N' }, opts),
        apiFetchRaw('/api/goods-cret/shop-sel', { h_id: filters.h_id, s_id: filters.s_id }, opts),
        apiFetchRaw('/api/goods-cret/gdspt', params, opts),
        apiFetchRaw('/api/goods-cret/gdmr', { ...params, gdmj_id: '' }, opts), // 그리드 셀용 전체 소분류
      ]);

      setGoodsData((goods || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      // 좌측 매장 패널 구성
      if (isShopSelected) {
        // 상단 특정 매장 선택: 해당 매장만 표시, 체크 고정
        const selected = (shops || []).filter(s => s.shop_id === filters.shop_id);
        setShopData(selected.map(s => ({ ...s, use_yn: 'Y' })));
      } else {
        // 상단 ALL: 좌측 패널은 실매장만 표시.
        // 분배는 체크한 실매장 대상. 본사 공통(shop_id='ALL') 저장은 [저장] 버튼이 담당.
        setShopData((shops || [])
          .filter(s => s.shop_id !== 'ALL')
          .map(s => ({ ...s, use_yn: s.use_yn || 'N' })));
      }
      setGdsptList(gdspt || []);
      setGdmrListAll(gdmrAll || []);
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

  /* ── 공통: 검증 + gd_prt_nm 자동 채움 ── */
  const _validateGoods = (rows) => {
    const noName = rows.find(r => !r.gd_nm || !r.gd_nm.trim());
    if (noName) { showMsg('상품명이 입력되지 않은 상품이 있습니다.'); return false; }
    const noGdmr = rows.find(r => !r.gdmr_id || !String(r.gdmr_id).trim());
    if (noGdmr) { showMsg('분류가 입력되지 않은 상품이 있습니다.'); return false; }
    rows.forEach(r => {
      if ((!r.gd_st || String(r.gd_st).trim() !== 'M') && (!r.gd_prt_nm || !String(r.gd_prt_nm).trim())) {
        r.gd_prt_nm = r.gd_nm;
      }
    });
    return true;
  };

  /* ── 저장: 수정된 행만 현재 매장에 저장 ── */
  const doSave = () => {
    const dirtyGoods = goodsData.filter(r => r._dirty);
    if (dirtyGoods.length === 0) { showMsg('수정된 상품이 없습니다.'); return; }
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

  /* ── 분배: 분배 체크된 상품을 좌측 선택 매장에 분배 ── */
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
        } catch (e) { showMsg('분배 오류: ' + e.message); }
        finally { setLoading(false); }
      },
    });
  };

  /* ── 신규 행 추가 ── */
  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    /* SRD initial= 기본값 기반 */
    const newRow = {
      flag: 'Y', h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
      gd_id: '', gd_nm: '', gdmr_id: selGdmr || '', live_yn: 'Y', sort_no: 0,
      // 단가
      gd_uc: 0, gd_pkg_uc: 0, gd_dlr_uc: 0, gd_cs_uc: 0, gd_prs_uc: 0, gd_pcost: 0,
      gd_uc_st: 'N', gd_tax_st: 'V', gd_tax_per: 10, unit_id: 'EA', stk_st: 'N',
      // 화면·커팅·팝업
      gd_dp_yn: 'Y', gd_dp_spc_yn: 'N', gd_cut_yn: 'N', gd_ea_cut_yn: 'N',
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
      gd_text_bold_yn: 'Y', gd_kds_yn: 'Y', gd_bsn_yn: 'Y', tablet_use_yn: 'N',
      gd_svc_crg_dval: 0, gd_env_crg_dval: 0, gd_env_crg_st: 'N',
      stk_qty: 0, gd_scale_yn: 'N',
      gd_bsn_min_qty: 0, gd_bsn_first_qty: 0,
      gd_chn_nm: '', gd_jpn_nm: '', gd_if_nm: '',
      gd_desc_eng: '', gd_desc_chn: '', gd_desc_jpn: '',
      _uid: ++uidRef.current,
      _isNew: true,   // 백엔드 INSERT 분기 진입용
      _dirty: true,   // 편집 없이도 저장 대상 포함
    };
    setGoodsData(prev => [newRow, ...prev]);
  };

  /* ── 선택 행 삭제 ── */
  const doDelete = () => {
    const flagged = goodsData.filter(r => r.flag === 'Y');
    if (flagged.length === 0) { showMsg('삭제할 상품을 선택하세요. (분배 체크박스)'); return; }
    setConfirmDlg({
      show: true,
      message: `선택한 ${flagged.length}개 상품을 목록에서 제거하시겠습니까?`,
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setGoodsData(prev => prev.filter(r => r.flag !== 'Y'));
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

  /* ── 컬럼에 소분류 DDDW 옵션 주입 + 매장 선택 시 분배 컬럼 제거 ── */
  const goodsColumns = useMemo(() => {
    // 그리드 셀 dropdown은 헤더 분류 필터와 무관하게 전체 소분류 사용
    const gdmrOptions = gdmrListAll.map(g => ({
      value: g.gdmr_id,
      label: `${g.gdmr_id} ${g.gdmr_nm}`, // dropdown 안에 ID + 이름
      displayLabel: g.gdmr_nm,            // 셀 표시 모드는 이름만
    }));
    const gdsptOptions = gdsptList.map(g => ({ value: g.gdspt_id, label: g.gdspt_nm }));
    let cols = GOODS_COLUMNS;
    if (isShopSelected) cols = cols.filter(c => c.key !== 'flag');
    return cols.map(col => {
      if (col._dddw && col.key === 'gdmr_id') return { ...col, options: gdmrOptions };
      if (col._dddw && col.key === 'gdspt_id') return { ...col, options: gdsptOptions };
      return col;
    });
  }, [gdmrListAll, gdsptList, isShopSelected]);

  /* ── 필터된 상품 데이터 (저장 스냅샷 우선, 아니면 필터 적용) ── */
  const filteredGoods = useMemo(() => {
    if (savedSnapshot) return savedSnapshot;
    return goodsData.filter(r => {
      if (liveFilter === 'Y' && r.live_yn !== 'Y') return false;
      if (liveFilter === 'N' && r.live_yn !== 'N') return false;
      if (searchGdNm && !(r.gd_nm || '').includes(searchGdNm)) return false;
      if (searchGdId && !(r.gd_id || '').toUpperCase().includes(searchGdId.toUpperCase())) return false;
      if (selGdmr && r.gdmr_id !== selGdmr) return false;
      if (!selGdmr && selGdmj && r.gdmj_id !== selGdmj) return false;
      if (!selGdmr && !selGdmj && selGdh && r.gdh_id !== selGdh) return false;
      return true;
    });
  }, [goodsData, savedSnapshot, liveFilter, searchGdNm, searchGdId, selGdh, selGdmj, selGdmr]);

  /* ── 매장 패널 ── */
  const toggleAllShops = useCallback(() => {
    const allChecked = shopData.every(r => r.use_yn === 'Y');
    setShopData(prev => prev.map(r => ({ ...r, use_yn: allChecked ? 'N' : 'Y' })));
  }, [shopData]);


  const filteredGoodsRef = useRef(filteredGoods);
  filteredGoodsRef.current = filteredGoods;

  const handleGoodsCellChange = useCallback((rowIdx, key, value) => {
    // filteredGoods의 rowIdx → _uid로 원본 goodsData에서 정확한 행을 찾아 수정
    const target = filteredGoodsRef.current?.[rowIdx];
    if (!target) return;
    if (target[key] === value) return;  // 값 변경 없으면 무시
    setSavedSnapshot(null);  // 스냅샷 해제 → goodsData 기반으로 복귀
    const uid = target._uid;
    // 'flag'(분배)는 goods 테이블 컬럼이 아닌 화면 전용 선택값 (유통형 GoodsRetailCret 과 같은 처리).
    // _dirty 를 세우면 [저장] 시 전체 컬럼 UPDATE 가 일어나 다른 값(번역 등)까지 그리드 값으로 덮어쓴다.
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
  const handleShopCellChange = useCallback((rowIdx, key, value) => {
    setShopData(prev => { const next = [...prev]; next[rowIdx] = { ...next[rowIdx], [key]: value }; return next; });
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

      {/* ── 2행: 분류 + 텍스트 + 라디오 필터 ── */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8, padding: '4px 10px',
        borderBottom: '1px solid #e0e0e0', background: '#f9fafb', flexWrap: 'wrap', minHeight: 34,
      }}>
        <label className="filter-label">대분류</label>
        <select value={selGdh} onChange={e => onGdhChange(e.target.value)} style={selectStyle}>
          <option value="">전체</option>
          {gdhList.map(g => <option key={g.gdh_id} value={g.gdh_id}>{g.gdh_nm}</option>)}
        </select>

        <label className="filter-label">중분류</label>
        <select value={selGdmj} onChange={e => onGdmjChange(e.target.value)} style={selectStyle}>
          <option value="">전체</option>
          {gdmjList.map(g => <option key={g.gdmj_id} value={g.gdmj_id}>{g.gdmj_nm}</option>)}
        </select>

        <label className="filter-label">소분류</label>
        <select value={selGdmr} onChange={e => { setSavedSnapshot(null); setSelGdmr(e.target.value); }} style={selectStyle}>
          <option value="">전체</option>
          {gdmrList.map(g => <option key={g.gdmr_id} value={g.gdmr_id}>{g.gdmr_nm}</option>)}
        </select>

        <div style={{ width: 1, height: 18, background: '#ccc', margin: '0 4px' }} />

        <label className="filter-label">상품명</label>
        <ClearableInput value={searchGdNm}
          onChange={e => { setSavedSnapshot(null); setSearchGdNm(e.target.value); }}
          onClear={() => { setSavedSnapshot(null); setSearchGdNm(''); }}
          placeholder="상품명 검색" className="placeholder-faint"
          style={{ ...inputStyle, width: 110 }} />

        <label className="filter-label">ID</label>
        <ClearableInput value={searchGdId}
          onChange={e => { setSavedSnapshot(null); setSearchGdId(e.target.value); }}
          onClear={() => { setSavedSnapshot(null); setSearchGdId(''); }}
          placeholder="ID 검색" className="placeholder-faint"
          style={{ ...inputStyle, width: 80 }} />

        <div style={{ width: 1, height: 18, background: '#ccc', margin: '0 4px' }} />

        <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 3 }}>
          <input type="checkbox" checked={bsnYnFilter} onChange={e => { setSavedSnapshot(null); setBsnYnFilter(e.target.checked); }} />
          판매
        </label>

        <div style={{ width: 1, height: 18, background: '#ccc', margin: '0 4px' }} />

        <div className="toolbar-radio-group">
          <label><input type="radio" name="liveFilter" value="all" checked={liveFilter === 'all'} onChange={() => { setSavedSnapshot(null); setLiveFilter('all'); }} /><span>전체 상품 조회</span></label>
          <label><input type="radio" name="liveFilter" value="Y" checked={liveFilter === 'Y'} onChange={() => { setSavedSnapshot(null); setLiveFilter('Y'); }} /><span>사용 상품 조회</span></label>
          <label><input type="radio" name="liveFilter" value="N" checked={liveFilter === 'N'} onChange={() => { setSavedSnapshot(null); setLiveFilter('N'); }} /><span>중지 상품 조회</span></label>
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
            cancelField="" excelName="상품등록"
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
        </div>
      </div>

      <LoadingOverlay show={!!loading} message={typeof loading === 'string' ? loading : '조회 중...'} />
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

export default GoodsCret;
