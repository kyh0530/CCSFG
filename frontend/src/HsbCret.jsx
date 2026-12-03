/**
 * 본사 등록 (HsbCret.jsx)
 * PB w_hsb_cret 변환
 *
 * 탭 구성:
 *   Tab1 (본사 등록)  – d_headquarters_cret → headquarters 테이블
 *   Tab2 (브랜드 등록) – d_subsidiary_cret   → subsidiary 테이블
 *   Tab3 (지사 등록)  – d_branch_cret        → branch 테이블 (branch_yn='Y' 본사에서 사용)
 *
 * 접근 제어:
 *   ccu_st='A' or 'P' → 본사·브랜드 탭 표시 (지사는 항상 표시)
 *   나머지(shop_admin_yn='Y') → 지사 탭만
 */
import { useWizardTab } from './screenHelp';
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import ToggleSwitch from './ToggleSwitch';
import { useAbort } from './fetchUtils';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { isCcUser as isCcAccount } from './ccUser';

const MENU_ID = 'm_hsb_cret';

// ── 본사 특수 옵션 ──
const OPT_SORDER = [
  { value: 'B', label: '브랜드' },
  { value: 'H', label: '본사' },
  { value: 'S', label: '매장' },
  { value: 'T', label: '업체별' },
];
const OPT_STOCK = [
  { value: 'N', label: '기본' },
  { value: 'H', label: '본사통합' },
];

// ── 브랜드 특수 옵션 ──
const OPT_STOCK_JC = [
  { value: 'F', label: '출고' },
  { value: 'S', label: '입고' },
  { value: 'Y', label: '완료' },
];
const OPT_PPC = [
  { value: 'Y', label: '사용' },
  { value: 'N', label: '사용안함' },
  { value: '', label: '본사상속' },
];
const OPT_GOODS_ST = [
  { value: 'B', label: '본사' },
  { value: 'S', label: '매장' },
];
const OPT_BSN_TYPE = [
  { value: 'FOOD',   label: '외식업' },
  { value: 'RETAIL', label: '유통업' },
];

// ── 컬럼 정의: 본사 — 좌측 간소화 그리드 (상세는 우측 패널에서 편집) ──
const HQ_LIST_COLS = [
  { key: 'h_id',       label: 'ID',       width: 90,  editable: true },
  { key: 'h_nm',       label: '명칭',     width: 160, editable: true },
  { key: 'h_tel',      label: '전화번호', width: 110, editable: true },
  { key: 'live_yn',    label: '사용',     width: 58,  editable: true, type: 'checkbox' },
  { key: 'sort_no',    label: '순서',     width: 52,  editable: true, type: 'num', noSum: true },
  { key: 'branch_yn',  label: '지사관리', width: 68,  editable: true, type: 'checkbox' },
  { key: 'p_id',       label: '업체 ID', width: 80 },
  { key: 'cret_dt',    label: '등록일',   width: 130 },
];

// ── 컬럼 정의: 본사 (전체) ────────────────────────────────────
const HQ_COLUMNS = [
  { key: 'h_id',                label: 'ID',           width: 82,  editable: true },
  { key: 'h_nm',                label: '명칭',         width: 130, editable: true },
  { key: 'h_tel',               label: '전화번호',     width: 110, editable: true },
  { key: 'live_yn',             label: '사용',         width: 58,  editable: true, type: 'checkbox' },
  { key: 'p_id',                label: '업체 ID',     width: 80,  editable: true },
  { key: 'dealer_id',           label: '대리점 명칭',     width: 80,  editable: true },
  { key: 'sort_no',             label: '순서',         width: 52,  editable: true, type: 'num', noSum: true },
  { key: 'branch_yn',           label: '지사관리',     width: 68,  editable: true, type: 'checkbox' },
  { key: 'bsn_close_yn',        label: '마감관리',     width: 68,  editable: true, type: 'checkbox' },
  { key: 'bbs_yn',              label: '게시판',       width: 60,  editable: true, type: 'checkbox' },
  { key: 'erp_if_yn',           label: 'ERP연동',      width: 60,  editable: true, type: 'checkbox' },
  { key: 'sorder_env_st',       label: '수발주환경',   width: 80,  editable: true, type: 'select', options: OPT_SORDER },
  { key: 'vacs_yn',             label: '가상계좌',     width: 68,  editable: true, type: 'checkbox' },
  { key: 'bbs_download_yn',     label: '공지사항 매장수신',     width: 68,  editable: true, type: 'checkbox' },
  { key: 'suser_breaktime_yn',  label: '근태휴식',     width: 68,  editable: true, type: 'checkbox' },
  { key: 'cs_pnt_mng_yn',       label: '고객포인트 소멸',   width: 80,  editable: true, type: 'checkbox' },
  { key: 'cs_tel_dup_check_yn', label: '고객 전화번호 중복',     width: 68,  editable: true, type: 'checkbox' },
  { key: 'mobile_bbs_yn',       label: '모바일 공지사항',   width: 75,  editable: true, type: 'checkbox' },
  { key: 'ppc_use_shop_yn',     label: '매장별 선불카드',   width: 75,  editable: true, type: 'checkbox' },
  { key: 'stock_env_st',        label: '재고관리 유형',     width: 75,  editable: true, type: 'select', options: OPT_STOCK },
  { key: 'voucher_serial_yn',   label: '상품권발행',   width: 75,  editable: true, type: 'checkbox' },
  { key: 'h_ppc_len',           label: '선불카드 자릿수',   width: 70,  editable: true, type: 'num', noSum: true },
  { key: 'h_ppc_tel_sct_yn',    label: '선불전화보안', width: 82,  editable: true, type: 'checkbox' },
  { key: 'h_ppc_m_add_yn',      label: '선불마일리지', width: 82,  editable: true, type: 'checkbox' },
  { key: 'h_ppc_m_add_per',     label: '마일리지율',   width: 75,  editable: true, type: 'num', noSum: true },
  { key: 'sms_id',              label: 'SMS ID',       width: 80,  editable: true },
  { key: 'sms_tel_nb',          label: 'SMS발신번호',  width: 110, editable: true },
  { key: 'kakao_id',            label: '카카오 알림톡 ID',     width: 130, editable: true },
  { key: 'if_id',               label: 'IF ID',        width: 80,  editable: true },
  { key: 'memo',                label: 'Memo',         width: 150, editable: true },
  { key: 'info',                label: 'Info',         width: 150, editable: true },
  { key: 'cret_usrid',          label: '등록ID',       width: 80  },
  { key: 'cret_dt',             label: '등록일',       width: 130 },
  { key: 'mod_usrid',           label: '수정ID',       width: 80  },
  { key: 'mod_dt',              label: '수정일',       width: 130 },
];

// ── 컬럼 정의: 브랜드 — 좌측 간소화 그리드 (상세는 우측 패널에서 편집) ──
const SUB_LIST_COLS = [
  { key: 'h_id',      label: '본사ID',   width: 80,  editable: true },
  { key: 's_id',      label: '브랜드ID', width: 82,  editable: true },
  { key: 's_nm',      label: '명칭',     width: 160, editable: true },
  { key: 's_key_tel', label: '전화번호', width: 110, editable: true },
  { key: 'live_yn',   label: '사용',     width: 58,  editable: true, type: 'checkbox' },
  { key: 'sort_no',   label: '순서',     width: 52,  editable: true, type: 'num', noSum: true },
  { key: 'bsn_type',  label: '업종',     width: 72,  editable: true, type: 'select', options: OPT_BSN_TYPE },
  { key: 'cret_dt',   label: '등록일',   width: 130 },
];

// ── 컬럼 정의: 브랜드 (전체) ──────────────────────────────────
const SUB_COLUMNS = [
  { key: 'h_id',             label: '본사ID',       width: 80,  editable: true },
  { key: 's_id',             label: '브랜드ID',     width: 82,  editable: true },
  { key: 's_nm',             label: '명칭',         width: 130, editable: true },
  { key: 's_key_tel',        label: '전화번호',     width: 110, editable: true },
  { key: 's_ads_info',       label: '주소',         width: 150, editable: true },
  { key: 's_bctr',           label: '업태',         width: 80,  editable: true },
  { key: 's_bcdt',           label: '업종',         width: 80,  editable: true },
  { key: 's_onr_nm',         label: '대표자명',     width: 90,  editable: true },
  { key: 's_biz_no',         label: '사업자번호',   width: 100, editable: true },
  { key: 's_fax_tel',        label: '팩스번호',     width: 90,  editable: true },
  { key: 'live_yn',          label: '사용',         width: 58,  editable: true, type: 'checkbox' },
  { key: 'sort_no',          label: '순서',         width: 52,  editable: true, type: 'num', noSum: true },
  { key: 'bsn_type',         label: '업종',         width: 72,  editable: true, type: 'select', options: OPT_BSN_TYPE },
  { key: 'qr_order_yn',      label: 'QR오더',       width: 60,  editable: true, type: 'checkbox' },
  { key: 'tablet_yn',        label: '태블릿',       width: 60,  editable: true, type: 'checkbox' },
  { key: 'kiosk_yn',         label: '키오스크',     width: 68,  editable: true, type: 'checkbox' },
  { key: 's_goods_st',       label: '상품관리 유형',     width: 72,  editable: true, type: 'select', options: OPT_GOODS_ST },
  { key: 's_stock_move_jc',  label: '점간이동 재고반영 시점',     width: 72,  editable: true, type: 'select', options: OPT_STOCK_JC },
  { key: 's_ppc_tel_sct_yn', label: '선불전화보안', width: 82,  editable: true, type: 'select', options: OPT_PPC },
  { key: 's_ppc_m_add_yn',   label: '선불마일리지', width: 82,  editable: true, type: 'select', options: OPT_PPC },
  { key: 's_ppc_m_add_per',  label: '마일리지율',   width: 75,  editable: true, type: 'num', noSum: true },
  { key: 'if_id',            label: 'IF ID',        width: 80,  editable: true },
  { key: 'memo',             label: 'Memo',         width: 150, editable: true },
  { key: 'info',             label: 'Info',         width: 150, editable: true },
  { key: 'cret_usrid',       label: '등록ID',       width: 80  },
  { key: 'cret_dt',          label: '등록일',       width: 130 },
  { key: 'mod_usrid',        label: '수정ID',       width: 80  },
  { key: 'mod_dt',           label: '수정일',       width: 130 },
];

// ── 컬럼 정의: 지사 ──────────────────────────────────────────
const BRANCH_COLUMNS = [
  { key: 'h_id',       label: '본사ID',   width: 80  },
  { key: 's_id',       label: '브랜드ID', width: 82  },
  { key: 'b_id',       label: '지사 ID',   width: 82,  editable: true },
  { key: 'b_nm',       label: '명칭',     width: 130, editable: true },
  { key: 'live_yn',    label: '사용',     width: 58,  editable: true, type: 'checkbox' },
  { key: 'sort_no',    label: '순서',     width: 52,  editable: true, type: 'num', noSum: true },
  { key: 'if_id',      label: 'IF ID',    width: 80,  editable: true },
  { key: 'memo',       label: 'Memo',     width: 150, editable: true },
  { key: 'info',       label: 'Info',     width: 150, editable: true },
  { key: 'cret_usrid', label: '등록ID',   width: 80  },
  { key: 'cret_dt',    label: '등록일',   width: 130 },
  { key: 'mod_usrid',  label: '수정ID',   width: 80  },
  { key: 'mod_dt',     label: '수정일',   width: 130 },
];



export default function HsbCret({ user, onClose }) {
  // CC 마스터 계정(master/admin/date_pw/bixdev)도 본사 관리 허용
  const isCcUser      = isCcAccount(user);
  const canManageHq   = isCcUser || user?.ccu_st === 'A' || user?.ccu_st === 'P';
  const isPartner     = user?.ccu_st === 'P';
  const shop_admin_yn = user?.shop_admin_yn || 'N';
  const p_id          = user?.p_id || '';

  const [activeTab, setActiveTab] = useState(canManageHq ? 'hq' : 'branch');
  useWizardTab('m_hsb_cret', (t) => { if (t === 'branch' || canManageHq) setActiveTab(t); });   // [2026-12-03] 도움말 '매장 열기' — 본사·브랜드 탭은 관리 권한만
  const [liveOnly, setLiveOnly]   = useState(false);

  // ── PageToolbar 공용 필터 (브랜드 선택 → h_id/s_id 동시 세팅) ──
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '',
    s_id: user?.s_id || '',
    b_id: user?.b_id || '',
    shop_id: user?.shop_id || 'ALL',
  });

  // ── 본사 탭 상태 ──
  const [hqData, setHqData]         = useState([]);
  const [hqLoading, setHqLoading]   = useState(false);
  const [hqSearched, setHqSearched] = useState(false);
  const [hqSel, setHqSel]           = useState(null);
  const [hqFilter, setHqFilter]     = useState('');
  const hqFilteredRef               = useRef([]);

  // ── 브랜드 탭 상태 ──
  // Tab2 전용 본사 드롭다운 (신규 등록한 h_id는 PageToolbar 브랜드 목록에 없으므로 별도 조회)
  const [hqList, setHqList]         = useState([]);
  const [selHqId, setSelHqId]       = useState('');
  const [subData, setSubData]       = useState([]);
  const [subLoading, setSubLoading] = useState(false);
  const [subSel, setSubSel]         = useState(null);
  const subFilteredRef              = useRef([]);

  // ── 지사 탭 상태 ──
  const [branchData, setBranchData]       = useState([]);
  const [branchLoading, setBranchLoading] = useState(false);
  const [branchSel, setBranchSel]         = useState(null);
  const branchFilteredRef                 = useRef([]);

  // ── 다이얼로그 ──
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: undefined, onOk: null });
  const [alertMsg, setAlertMsg]     = useState('');
  const [alertType, setAlertType]   = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  // 접근 차단: A/P도 아니고 shop_admin_yn도 'Y'가 아닌 경우
  const [noAccess, setNoAccess] = useState(!canManageHq && shop_admin_yn !== 'Y');

  const uidRef       = useRef(0);
  const { apiFetch } = useAbort();

  // 대리점(P) 사용자: h_id, p_id 편집 불가
  const hqColumns = useMemo(() => {
    if (!isPartner) return HQ_COLUMNS;
    return HQ_COLUMNS.map(c =>
      c.key === 'h_id' || c.key === 'p_id' ? { ...c, editable: false } : c
    );
  }, [isPartner]);
  const hqListCols = useMemo(() => {
    if (!isPartner) return HQ_LIST_COLS;
    return HQ_LIST_COLS.map(c =>
      c.key === 'h_id' || c.key === 'p_id' ? { ...c, editable: false } : c
    );
  }, [isPartner]);

  // ── Tab2 전용 본사 드롭다운 로드 (신규 h_id 포함) ──────────
  const loadHqList = useCallback(async () => {
    const result = await apiFetch('/api/hsb-cret/hq-select', { p_id });
    if (!result) return;
    setHqList(result);
    setSelHqId(prev => prev || (result.length > 0 ? result[0].h_id : ''));
  }, [apiFetch, p_id]);

  // ── 본사 조회 ───────────────────────────────────────────────
  const doSearchHq = useCallback(async () => {
    setHqLoading(true);
    try {
      const result = await apiFetch('/api/hsb-cret/hq', { live_yn: liveOnly ? 'Y' : 'N', p_id });
      if (!result) return;
      setHqData(result.map(r => ({ ...r, _uid: ++uidRef.current })));
      setHqSearched(true);
      setHqSel(null);
    } catch (e) {
      showMsg('본사 조회 오류: ' + e.message, 'error');
    } finally {
      setHqLoading(false);
    }
  }, [apiFetch, liveOnly, p_id]);

  // ── 브랜드 조회 ─────────────────────────────────────────────
  const doSearchSub = useCallback(async (h_id) => {
    if (!h_id) return;
    setSubLoading(true);
    try {
      const result = await apiFetch('/api/hsb-cret/sub', { h_id, live_yn: liveOnly ? 'Y' : 'N' });
      if (!result) return;
      setSubData(result.map(r => ({ ...r, _uid: ++uidRef.current })));
      setSubSel(null);
    } catch (e) {
      showMsg('브랜드 조회 오류: ' + e.message, 'error');
    } finally {
      setSubLoading(false);
    }
  }, [apiFetch, liveOnly]);

  // ── 지사 조회 ───────────────────────────────────────────────
  const doSearchBranch = useCallback(async (h_id, s_id) => {
    if (!h_id || !s_id) return;
    setBranchLoading(true);
    try {
      const result = await apiFetch('/api/hsb-cret/branch', { h_id, s_id, live_yn: liveOnly ? 'Y' : 'N' });
      if (!result) return;
      setBranchData(result.map(r => ({ ...r, _uid: ++uidRef.current })));
      setBranchSel(null);
    } catch (e) {
      showMsg('지사 조회 오류: ' + e.message, 'error');
    } finally {
      setBranchLoading(false);
    }
  }, [apiFetch, liveOnly]);

  // ── 탭 전환 시 Tab2 본사 드롭다운 로드 ──────────────────────
  useEffect(() => {
    if (activeTab === 'sub') loadHqList();
  }, [activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Tab2: 본사 선택 시 자동 조회 ────────────────────────────
  useEffect(() => {
    if (activeTab === 'sub' && selHqId) doSearchSub(selHqId);
  }, [activeTab, selHqId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Tab3: 상단 브랜드(h_id+s_id) 변경 시 자동 조회 ─────────
  useEffect(() => {
    if (activeTab === 'branch' && filters.h_id && filters.s_id) {
      doSearchBranch(filters.h_id, filters.s_id);
    }
  }, [activeTab, filters.h_id, filters.s_id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── 클라이언트 필터 (Tab1 검색어) ───────────────────────────
  const hqFiltered = useMemo(() => {
    if (!hqFilter.trim()) return hqData;
    const kw = hqFilter.trim().toUpperCase();
    return hqData.filter(r =>
      String(r.h_id || '').toUpperCase().includes(kw) ||
      String(r.h_nm || '').toUpperCase().includes(kw)
    );
  }, [hqData, hqFilter]);

  hqFilteredRef.current    = hqFiltered;
  subFilteredRef.current   = subData;
  branchFilteredRef.current = branchData;

  // ── 셀 변경 핸들러 ──────────────────────────────────────────
  const handleHqCellChange = useCallback((rowIdx, key, value) => {
    const t = hqFilteredRef.current?.[rowIdx];
    if (!t || t[key] === value) return;
    setHqData(prev => prev.map(r => r._uid === t._uid ? { ...r, [key]: value, _dirty: true } : r));
  }, []);

  // ── 우측 상세 패널: 선택 행 (hqData 최신 상태 참조) ─────────
  const currentHqSel = useMemo(() => {
    if (!hqSel) return null;
    return hqData.find(r => r._uid === hqSel._uid) || null;
  }, [hqSel, hqData]);

  // ── 우측 상세 패널: 필드 변경 ───────────────────────────────
  const handleHqDetailChange = useCallback((keyOrPatch, value) => {
    if (!hqSel) return;
    const patch = typeof keyOrPatch === 'object' ? keyOrPatch : { [keyOrPatch]: value };
    setHqData(prev => prev.map(r =>
      r._uid === hqSel._uid ? { ...r, ...patch, _dirty: true } : r
    ));
  }, [hqSel]);

  const handleSubCellChange = useCallback((rowIdx, key, value) => {
    const t = subFilteredRef.current?.[rowIdx];
    if (!t || t[key] === value) return;
    setSubData(prev => prev.map(r => r._uid === t._uid ? { ...r, [key]: value, _dirty: true } : r));
  }, []);

  // ── 우측 상세 패널: 브랜드 선택 행 (subData 최신 상태 참조) ──
  const currentSubSel = useMemo(() => {
    if (!subSel) return null;
    return subData.find(r => r._uid === subSel._uid) || null;
  }, [subSel, subData]);

  // ── 우측 상세 패널: 브랜드 필드 변경 ────────────────────────
  const handleSubDetailChange = useCallback((keyOrPatch, value) => {
    if (!subSel) return;
    const patch = typeof keyOrPatch === 'object' ? keyOrPatch : { [keyOrPatch]: value };
    setSubData(prev => prev.map(r =>
      r._uid === subSel._uid ? { ...r, ...patch, _dirty: true } : r
    ));
  }, [subSel]);

  const handleBranchCellChange = useCallback((rowIdx, key, value) => {
    const t = branchFilteredRef.current?.[rowIdx];
    if (!t || t[key] === value) return;
    setBranchData(prev => prev.map(r => r._uid === t._uid ? { ...r, [key]: value, _dirty: true } : r));
  }, []);

  // ── 신규 ─────────────────────────────────────────────────────
  const doNew = useCallback(() => {
    if (activeTab === 'hq') {
      const newRow = {
        h_id: '', h_nm: '', live_yn: 'Y', sort_no: 0, branch_yn: 'N',
        bsn_close_yn: 'N', bbs_yn: 'N', erp_if_yn: 'N', sorder_env_st: 'B',
        vacs_yn: 'N', bbs_download_yn: 'N', suser_breaktime_yn: 'N',
        cs_pnt_mng_yn: 'N', cs_tel_dup_check_yn: 'N', mobile_bbs_yn: 'N',
        ppc_use_shop_yn: 'N', stock_env_st: 'N', voucher_serial_yn: 'N',
        h_ppc_len: 0, h_ppc_tel_sct_yn: 'N', h_ppc_m_add_yn: 'N', h_ppc_m_add_per: 0,
        p_id, dealer_id: p_id,
        _uid: ++uidRef.current, _is_new: true,
      };
      setHqData(prev => [newRow, ...prev]);
      setHqSearched(true);
      setHqSel(newRow); // 신규 행 자동 선택 → 상세 패널 열림
    } else if (activeTab === 'sub') {
      if (!selHqId) { showMsg('본사를 선택하세요.', 'warning'); return; }
      const newRow = {
        h_id: selHqId, s_id: '', s_nm: '', live_yn: 'Y', sort_no: 0,
        s_goods_st: 'S', s_stock_move_jc: 'Y',
        bsn_type: 'FOOD', qr_order_yn: 'N', tablet_yn: 'N', kiosk_yn: 'N',
        s_ppc_tel_sct_yn: '', s_ppc_m_add_yn: '', s_ppc_m_add_per: 0,
        _uid: ++uidRef.current, _is_new: true,
      };
      setSubData(prev => [newRow, ...prev]);
      setSubSel(newRow);
    } else {
      if (!filters.h_id || !filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
      const newRow = { h_id: filters.h_id, s_id: filters.s_id, b_id: '', b_nm: '', live_yn: 'Y', sort_no: 0,
        _uid: ++uidRef.current, _is_new: true };
      setBranchData(prev => [newRow, ...prev]);
    }
  }, [activeTab, selHqId, filters.h_id, filters.s_id, p_id]);

  // ── 삭제 ─────────────────────────────────────────────────────
  const doDelete = useCallback(() => {
    if (activeTab === 'hq') {
      if (!hqSel) { showMsg('삭제할 행을 선택하세요.', 'warning'); return; }
      if (hqSel._is_new) { setHqData(prev => prev.filter(r => r._uid !== hqSel._uid)); setHqSel(null); return; }
      setConfirmDlg({
        show: true, type: 'error', message: `본사 [${hqSel.h_id}]를 삭제하시겠습니까?`,
        onOk: async () => {
          setConfirmDlg(p => ({ ...p, show: false })); setHqLoading(true);
          try {
            await apiFetch('/api/hsb-cret/hq/delete', null, { method: 'POST', body: JSON.stringify({ h_id: hqSel.h_id }) });
            showMsg('삭제 완료', 'success'); doSearchHq();
          } catch (e) { showMsg('삭제 오류: ' + e.message, 'error'); }
          finally { setHqLoading(false); }
        },
      });
    } else if (activeTab === 'sub') {
      if (!subSel) { showMsg('삭제할 행을 선택하세요.', 'warning'); return; }
      if (subSel._is_new) { setSubData(prev => prev.filter(r => r._uid !== subSel._uid)); setSubSel(null); return; }
      setConfirmDlg({
        show: true, type: 'error', message: `브랜드 [${subSel.s_id}]를 삭제하시겠습니까?`,
        onOk: async () => {
          setConfirmDlg(p => ({ ...p, show: false })); setSubLoading(true);
          try {
            await apiFetch('/api/hsb-cret/sub/delete', null, { method: 'POST', body: JSON.stringify({ h_id: subSel.h_id, s_id: subSel.s_id }) });
            showMsg('삭제 완료', 'success'); doSearchSub(selHqId);
          } catch (e) { showMsg('삭제 오류: ' + e.message, 'error'); }
          finally { setSubLoading(false); }
        },
      });
    } else {
      if (!branchSel) { showMsg('삭제할 행을 선택하세요.', 'warning'); return; }
      if (branchSel._is_new) { setBranchData(prev => prev.filter(r => r._uid !== branchSel._uid)); setBranchSel(null); return; }
      setConfirmDlg({
        show: true, type: 'error', message: `지사 [${branchSel.b_id}]를 삭제하시겠습니까?`,
        onOk: async () => {
          setConfirmDlg(p => ({ ...p, show: false })); setBranchLoading(true);
          try {
            await apiFetch('/api/hsb-cret/branch/delete', null, { method: 'POST', body: JSON.stringify({ h_id: branchSel.h_id, s_id: branchSel.s_id, b_id: branchSel.b_id }) });
            showMsg('삭제 완료', 'success'); doSearchBranch(filters.h_id, filters.s_id);
          } catch (e) { showMsg('삭제 오류: ' + e.message, 'error'); }
          finally { setBranchLoading(false); }
        },
      });
    }
  }, [activeTab, hqSel, subSel, branchSel, selHqId, filters.h_id, filters.s_id, apiFetch, doSearchHq, doSearchSub, doSearchBranch]);

  // ── 저장 ─────────────────────────────────────────────────────
  const doSave = useCallback(() => {
    if (activeTab === 'hq') {
      const dirty = hqData.filter(r => r._is_new || r._dirty);
      if (!dirty.length) { showMsg('저장할 변경 사항이 없습니다.', 'warning'); return; }
      if (dirty.find(r => !r.h_nm?.trim())) { showMsg('명칭을 입력하세요.', 'warning'); return; }
      setConfirmDlg({
        show: true, message: `${dirty.length}건을 저장하시겠습니까?`,
        onOk: async () => {
          setConfirmDlg(p => ({ ...p, show: false })); setHqLoading(true);
          try {
            const rows = dirty.map(({ _uid, ...rest }) => rest);
            const result = await apiFetch('/api/hsb-cret/hq/save', null, { method: 'POST', body: JSON.stringify({ rows, p_id }) });
            if (!result) return;
            showMsg(`${result.saved}건 저장 완료`, 'success'); doSearchHq();
          } catch (e) { showMsg('저장 오류: ' + e.message, 'error'); }
          finally { setHqLoading(false); }
        },
      });
    } else if (activeTab === 'sub') {
      const dirty = subData.filter(r => r._is_new || r._dirty);
      if (!dirty.length) { showMsg('저장할 변경 사항이 없습니다.', 'warning'); return; }
      if (dirty.find(r => !r.h_id?.trim() || !r.s_id?.trim() || !r.s_nm?.trim())) {
        showMsg('본사ID, 브랜드ID, 명칭은 필수 입력입니다.', 'warning'); return;
      }
      setConfirmDlg({
        show: true, message: `${dirty.length}건을 저장하시겠습니까?`,
        onOk: async () => {
          setConfirmDlg(p => ({ ...p, show: false })); setSubLoading(true);
          try {
            const rows = dirty.map(({ _uid, ...rest }) => rest);
            const result = await apiFetch('/api/hsb-cret/sub/save', null, { method: 'POST', body: JSON.stringify({ rows }) });
            if (!result) return;
            showMsg(`${result.saved}건 저장 완료`, 'success'); doSearchSub(selHqId);
          } catch (e) { showMsg('저장 오류: ' + e.message, 'error'); }
          finally { setSubLoading(false); }
        },
      });
    } else {
      const dirty = branchData.filter(r => r._is_new || r._dirty);
      if (!dirty.length) { showMsg('저장할 변경 사항이 없습니다.', 'warning'); return; }
      if (dirty.find(r => !r.h_id?.trim() || !r.s_id?.trim() || !r.b_id?.trim() || !r.b_nm?.trim())) {
        showMsg('본사ID, 브랜드ID, 지사ID, 명칭은 필수 입력입니다.', 'warning'); return;
      }
      setConfirmDlg({
        show: true, message: `${dirty.length}건을 저장하시겠습니까?`,
        onOk: async () => {
          setConfirmDlg(p => ({ ...p, show: false })); setBranchLoading(true);
          try {
            const rows = dirty.map(({ _uid, ...rest }) => rest);
            const result = await apiFetch('/api/hsb-cret/branch/save', null, { method: 'POST', body: JSON.stringify({ rows }) });
            if (!result) return;
            showMsg(`${result.saved}건 저장 완료`, 'success'); doSearchBranch(filters.h_id, filters.s_id);
          } catch (e) { showMsg('저장 오류: ' + e.message, 'error'); }
          finally { setBranchLoading(false); }
        },
      });
    }
  }, [activeTab, hqData, subData, branchData, selHqId, filters.h_id, filters.s_id, apiFetch, p_id, doSearchHq, doSearchSub, doSearchBranch]);

  // ── 조회 ─────────────────────────────────────────────────────
  const doSearch = useCallback(() => {
    if (activeTab === 'hq')     doSearchHq();
    else if (activeTab === 'sub')    doSearchSub(selHqId);
    else doSearchBranch(filters.h_id, filters.s_id);
  }, [activeTab, selHqId, filters.h_id, filters.s_id, doSearchHq, doSearchSub, doSearchBranch]);

  const handleButton = useCallback((action) => {
    if (action === 'new')    doNew();
    if (action === 'search') doSearch();
    if (action === 'delete') doDelete();
    if (action === 'save')   doSave();
    if (action === 'close')  onClose();
  }, [doNew, doSearch, doDelete, doSave, onClose]);

  const isLoading = hqLoading || subLoading || branchLoading;

  // ── 렌더 ─────────────────────────────────────────────────────
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user}
          filters={filters}
          onFilterChange={setFilters}
          buttons={{ new: true, search: true, delete: true, save: true, close: true }}
          onButton={handleButton}
        >
          {/* 본사 탭: ID/명칭 검색어 */}
          {activeTab === 'hq' && (
            <>
              <span className="filter-label">검색</span>
              <ClearableInput
                value={hqFilter}
                onChange={e => setHqFilter(e.target.value.toUpperCase())}
                onClear={() => setHqFilter('')}
                className="placeholder-faint"
                placeholder="ID / 명칭 검색"
                style={{ ...INPUT_STYLE, width: 150 }}
              />
            </>
          )}

          {/* 브랜드 탭: 본사 선택 (신규 h_id 포함) */}
          {activeTab === 'sub' && (
            <>
              <span className="filter-label">본사</span>
              <select
                value={selHqId}
                onChange={e => setSelHqId(e.target.value)}
                className="toolbar-date"
                style={{ width: 200 }}
              >
                <option value="">-- 선택 --</option>
                {hqList.map(h => (
                  <option key={h.h_id} value={h.h_id}>{h.h_id} {h.h_nm}</option>
                ))}
              </select>
            </>
          )}

          {/* 사용만 */}
          <label className="filter-label" style={{ cursor: 'pointer', userSelect: 'none' }}>
            <input type="checkbox" checked={liveOnly} onChange={e => setLiveOnly(e.target.checked)} style={{ marginRight: 3 }} />
            사용만
          </label>
        </PageToolbar>
      </div>

      {/* 탭 바 (PageToolbar 아래 별도 행) */}
      <div className="tab-header">
        {canManageHq && (
          <>
            <button type="button" className={`tab-btn ${activeTab === 'hq' ? 'active' : ''}`}  onClick={() => setActiveTab('hq')}>본사 등록</button>
            <button type="button" className={`tab-btn ${activeTab === 'sub' ? 'active' : ''}`} onClick={() => setActiveTab('sub')}>브랜드 등록</button>
          </>
        )}
        <button type="button" className={`tab-btn ${activeTab === 'branch' ? 'active' : ''}`} onClick={() => setActiveTab('branch')}>지사 등록</button>
      </div>

      {/* 그리드 */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {activeTab === 'hq' && (
          <div style={{ display: 'flex', width: '100%', height: '100%', overflow: 'hidden' }}>
            {/* 좌측: 간소화 그리드 */}
            <div style={{ width: '42%', minWidth: 480, flexShrink: 0, overflow: 'hidden' }}>
              <DataGrid menuId={MENU_ID} gridId="dw_1" columns={hqListCols} data={hqFiltered}
                onRowClick={row => setHqSel(row)} onCellChange={handleHqCellChange}
                emptyMessage={hqSearched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
                excelName="본사등록" showFooter={false} />
            </div>
            {/* 우측: 상세 편집 패널 */}
            <div style={{ flex: 1, overflow: 'auto', padding: '10px 12px',
                          background: '#f9fafb', borderLeft: '1px solid #e5e7eb' }}>
              {currentHqSel ? (
                <HqDetailPanel row={currentHqSel} onChange={handleHqDetailChange} isPartner={isPartner} />
              ) : (
                <div style={{ textAlign: 'center', color: '#9ca3af', marginTop: 80, fontSize: 13 }}>
                  좌측에서 본사를 선택하거나 <b>[신규]</b> 버튼을 누르세요.
                </div>
              )}
            </div>
          </div>
        )}
        {activeTab === 'sub' && (
          <div style={{ display: 'flex', width: '100%', height: '100%', overflow: 'hidden' }}>
            {/* 좌측: 간소화 그리드 */}
            <div style={{ width: '42%', minWidth: 480, flexShrink: 0, overflow: 'hidden' }}>
              <DataGrid menuId={MENU_ID} gridId="dw_2" columns={SUB_LIST_COLS} data={subData}
                onRowClick={row => setSubSel(row)} onCellChange={handleSubCellChange}
                emptyMessage={selHqId ? '조회 결과가 없습니다.' : '본사를 선택하세요.'}
                excelName="브랜드등록" showFooter={false} />
            </div>
            {/* 우측: 상세 편집 패널 */}
            <div style={{ flex: 1, overflow: 'auto', padding: '10px 12px',
                          background: '#f9fafb', borderLeft: '1px solid #e5e7eb' }}>
              {currentSubSel ? (
                <SubDetailPanel row={currentSubSel} onChange={handleSubDetailChange} />
              ) : (
                <div style={{ textAlign: 'center', color: '#9ca3af', marginTop: 80, fontSize: 13 }}>
                  좌측에서 브랜드를 선택하거나 <b>[신규]</b> 버튼을 누르세요.
                </div>
              )}
            </div>
          </div>
        )}
        {activeTab === 'branch' && (
          <DataGrid menuId={MENU_ID} gridId="dw_3" columns={BRANCH_COLUMNS} data={branchData}
            onRowClick={row => setBranchSel(row)} onCellChange={handleBranchCellChange}
            emptyMessage={filters.s_id ? '조회 결과가 없습니다.' : '브랜드를 선택하세요.'}
            excelName="지사등록" />
        )}
      </div>

      <LoadingOverlay show={isLoading} />
      <ConfirmDialog
        show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(p => ({ ...p, show: false }))}
      />
      <AlertDialog
        show={noAccess || !!alertMsg}
        message={noAccess ? '사용 권한이 없습니다.' : alertMsg}
        type={noAccess ? 'warning' : alertType}
        onClose={() => {
          if (noAccess) { onClose(); return; }
          setAlertMsg('');
        }}
      />
    </div>
  );
}


/* ═══════════════════════════════════════════════════════
 *  우측 본사 상세 편집 패널 (PB: dw_hq_detail)
 * ═══════════════════════════════════════════════════════ */
const _inp   = { width: '100%', height: 26, border: '1px solid #d1d5db', borderRadius: 3, fontSize: 12, padding: '0 8px' };
const _inpRo = { ..._inp, background: '#f3f4f6', color: '#6b7280' };
const _sel   = { ..._inp, padding: '0 4px' };

const Field = ({ label, children, bg }) => (
  <div style={{ display: 'flex', alignItems: 'center', marginBottom: 4, minHeight: 28 }}>
    <div style={{
      width: 92, fontSize: 11, fontWeight: 600, color: '#374151', flexShrink: 0,
      background: bg || '#eef2ff', padding: '4px 8px', borderRadius: 3,
    }}>
      {label}
    </div>
    <div style={{ flex: 1, marginLeft: 6 }}>{children}</div>
  </div>
);

const Section = ({ title, color, children }) => (
  <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 6, padding: 10, marginBottom: 8 }}>
    <div style={{
      fontSize: 12, fontWeight: 800, color: color || '#1d4ed8',
      marginBottom: 8, paddingBottom: 5,
      borderBottom: `2px solid ${color || '#1d4ed8'}22`,
    }}>
      {title}
    </div>
    {children}
  </div>
);

const Chk = ({ row, onChange, k, label }) => {
  const on = (row[k] || 'N') === 'Y';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, padding: '3px 0' }}>
      <ToggleSwitch
        checked={on}
        onChange={v => onChange(k, v ? 'Y' : 'N')}
        compact
      />
      <span style={{ color: on ? '#16a34a' : '#9ca3af', fontWeight: on ? 600 : 400 }}>{label}</span>
    </div>
  );
};

const HqDetailPanel = ({ row, onChange, isPartner }) => {
  const isNew = !!row._is_new;
  const inp   = _inp;
  const inpRo = _inpRo;
  const sel   = _sel;

  const txt = (k) => (
    <input
      style={inp}
      value={row[k] ?? ''}
      onChange={e => onChange(k, e.target.value)}
    />
  );
  const num = (k) => (
    <input
      type="number"
      style={inp}
      value={row[k] ?? 0}
      onChange={e => onChange(k, parseInt(e.target.value) || 0)}
    />
  );

  return (
    <div>
      {/* ── 기본 정보 ── */}
      <Section title="기본 정보" color="#1d4ed8">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px' }}>
          <Field label="본사 ID">
            <input
              style={isNew && !isPartner ? inp : inpRo}
              readOnly={!isNew || isPartner}
              value={row.h_id ?? ''}
              onChange={e => onChange('h_id', e.target.value.toUpperCase())}
            />
          </Field>
          <Field label="명칭">{txt('h_nm')}</Field>
          <Field label="전화번호">{txt('h_tel')}</Field>
          <Field label="사용">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 26 }}>
              <ToggleSwitch
                checked={(row.live_yn || 'Y') === 'Y'}
                onChange={v => onChange('live_yn', v ? 'Y' : 'N')}
                compact
              />
              <span style={{ fontSize: 12, fontWeight: 600, color: (row.live_yn || 'Y') === 'Y' ? '#16a34a' : '#9ca3af' }}>
                {(row.live_yn || 'Y') === 'Y' ? '사용' : '미사용'}
              </span>
            </div>
          </Field>
          <Field label="순서">{num('sort_no')}</Field>
          <Field label="대리점 ID">
            <input
              style={isPartner ? inpRo : inp}
              readOnly={isPartner}
              value={row.p_id ?? ''}
              onChange={e => onChange('p_id', e.target.value)}
            />
          </Field>
          <Field label="대리점명">{txt('dealer_id')}</Field>
        </div>
      </Section>

      {/* ── 운영 옵션 ── */}
      <Section title="운영 옵션" color="#16a34a">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px', marginBottom: 6 }}>
          <Field label="수발주환경" bg="#f0fdf4">
            <select style={sel} value={row.sorder_env_st || 'B'} onChange={e => onChange('sorder_env_st', e.target.value)}>
              {OPT_SORDER.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          <Field label="재고관리" bg="#f0fdf4">
            <select style={sel} value={row.stock_env_st || 'N'} onChange={e => onChange('stock_env_st', e.target.value)}>
              {OPT_STOCK.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0 8px' }}>
          <Chk row={row} onChange={onChange} k="branch_yn"         label="지사관리" />
          <Chk row={row} onChange={onChange} k="bsn_close_yn"      label="마감관리" />
          <Chk row={row} onChange={onChange} k="bbs_yn"            label="게시판" />
          <Chk row={row} onChange={onChange} k="erp_if_yn"         label="ERP연동" />
          <Chk row={row} onChange={onChange} k="vacs_yn"           label="가상계좌" />
          <Chk row={row} onChange={onChange} k="voucher_serial_yn" label="상품권발행" />
          <Chk row={row} onChange={onChange} k="bbs_download_yn"   label="공지수신" />
          <Chk row={row} onChange={onChange} k="mobile_bbs_yn"     label="모바일공지" />
          <Chk row={row} onChange={onChange} k="suser_breaktime_yn" label="근태휴식" />
        </div>
      </Section>

      {/* ── 고객/선불 ── */}
      <Section title="고객 / 선불" color="#a16207">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0 8px', marginBottom: 6 }}>
          <Chk row={row} onChange={onChange} k="cs_pnt_mng_yn"       label="포인트소멸" />
          <Chk row={row} onChange={onChange} k="cs_tel_dup_check_yn" label="전화중복체크" />
          <Chk row={row} onChange={onChange} k="ppc_use_shop_yn"     label="매장별선불" />
          <Chk row={row} onChange={onChange} k="h_ppc_tel_sct_yn"    label="선불전화보안" />
          <Chk row={row} onChange={onChange} k="h_ppc_m_add_yn"      label="선불마일리지" />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px' }}>
          <Field label="선불자릿수" bg="#fefce8">{num('h_ppc_len')}</Field>
          <Field label="마일리지율" bg="#fefce8">{num('h_ppc_m_add_per')}</Field>
        </div>
      </Section>

      {/* ── 외부 연동 ── */}
      <Section title="외부 연동" color="#7c3aed">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px' }}>
          <Field label="SMS ID" bg="#f5f3ff">{txt('sms_id')}</Field>
          <Field label="SMS 발신번호" bg="#f5f3ff">{txt('sms_tel_nb')}</Field>
        </div>
        <Field label="카카오 ID" bg="#f5f3ff">{txt('kakao_id')}</Field>
      </Section>

      {/* ── 메모 / 시스템 ── */}
      <Section title="메모 / 시스템" color="#6b7280">
        <Field label="IF ID" bg="#f3f4f6">{txt('if_id')}</Field>
        <Field label="Memo" bg="#f3f4f6">
          <textarea
            style={{ ...inp, height: 44, resize: 'vertical', padding: '4px 8px' }}
            value={row.memo || ''}
            onChange={e => onChange('memo', e.target.value)}
          />
        </Field>
        <Field label="Info" bg="#f3f4f6">
          <textarea
            style={{ ...inp, height: 44, resize: 'vertical', padding: '4px 8px' }}
            value={row.info || ''}
            onChange={e => onChange('info', e.target.value)}
          />
        </Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px' }}>
          <Field label="등록" bg="#f3f4f6">
            <span style={{ fontSize: 11, color: '#9ca3af' }}>{row.cret_usrid || ''} / {(row.cret_dt || '').slice(0, 19)}</span>
          </Field>
          <Field label="수정" bg="#f3f4f6">
            <span style={{ fontSize: 11, color: '#9ca3af' }}>{row.mod_usrid || ''} / {(row.mod_dt || '').slice(0, 19)}</span>
          </Field>
        </div>
      </Section>
    </div>
  );
};


/* ═══════════════════════════════════════════════════════
 *  우측 브랜드 상세 편집 패널 (PB: dw_subsidiary_detail)
 * ═══════════════════════════════════════════════════════ */
const SubDetailPanel = ({ row, onChange }) => {
  const isNew = !!row._is_new;
  const inp   = _inp;
  const inpRo = _inpRo;
  const sel   = _sel;

  const txt = (k) => (
    <input style={inp} value={row[k] ?? ''} onChange={e => onChange(k, e.target.value)} />
  );
  const num = (k) => (
    <input
      type="number"
      style={inp}
      value={row[k] ?? 0}
      onChange={e => onChange(k, parseFloat(e.target.value) || 0)}
    />
  );

  return (
    <div>
      {/* ── 기본 정보 ── */}
      <Section title="기본 정보" color="#1d4ed8">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px' }}>
          <Field label="본사 ID">
            <input
              style={inpRo}
              readOnly
              value={row.h_id ?? ''}
            />
          </Field>
          <Field label="브랜드 ID">
            <input
              style={isNew ? inp : inpRo}
              readOnly={!isNew}
              value={row.s_id ?? ''}
              onChange={e => onChange('s_id', e.target.value.toUpperCase())}
            />
          </Field>
          <Field label="명칭">{txt('s_nm')}</Field>
          <Field label="대표자명">{txt('s_onr_nm')}</Field>
          <Field label="대표전화">{txt('s_key_tel')}</Field>
          <Field label="팩스번호">{txt('s_fax_tel')}</Field>
          <Field label="사업자번호">{txt('s_biz_no')}</Field>
          <Field label="사용">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 26 }}>
              <ToggleSwitch
                checked={(row.live_yn || 'Y') === 'Y'}
                onChange={v => onChange('live_yn', v ? 'Y' : 'N')}
                compact
              />
              <span style={{ fontSize: 12, fontWeight: 600, color: (row.live_yn || 'Y') === 'Y' ? '#16a34a' : '#9ca3af' }}>
                {(row.live_yn || 'Y') === 'Y' ? '사용' : '미사용'}
              </span>
            </div>
          </Field>
          <Field label="순서">{num('sort_no')}</Field>
        </div>
        <Field label="주소">{txt('s_ads_info')}</Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px' }}>
          <Field label="업태">{txt('s_bctr')}</Field>
          <Field label="업종">{txt('s_bcdt')}</Field>
        </div>
      </Section>

      {/* ── 업종 / POS 옵션 ── */}
      <Section title="업종 / POS 옵션" color="#16a34a">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px', marginBottom: 6 }}>
          <Field label="업종 구분" bg="#f0fdf4">
            <select style={sel} value={row.bsn_type || 'FOOD'} onChange={e => onChange('bsn_type', e.target.value)}>
              {OPT_BSN_TYPE.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          <Field label="상품관리" bg="#f0fdf4">
            <select style={sel} value={row.s_goods_st || 'S'} onChange={e => onChange('s_goods_st', e.target.value)}>
              {OPT_GOODS_ST.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          <Field label="점간재고" bg="#f0fdf4">
            <select style={sel} value={row.s_stock_move_jc || 'Y'} onChange={e => onChange('s_stock_move_jc', e.target.value)}>
              {OPT_STOCK_JC.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0 8px' }}>
          <Chk row={row} onChange={onChange} k="qr_order_yn" label="QR오더" />
          <Chk row={row} onChange={onChange} k="tablet_yn"   label="태블릿" />
          <Chk row={row} onChange={onChange} k="kiosk_yn"    label="키오스크" />
        </div>
      </Section>

      {/* ── 선불 옵션 ── */}
      <Section title="선불 옵션" color="#a16207">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px' }}>
          <Field label="선불전화보안" bg="#fefce8">
            <select style={sel} value={row.s_ppc_tel_sct_yn ?? ''} onChange={e => onChange('s_ppc_tel_sct_yn', e.target.value)}>
              {OPT_PPC.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          <Field label="선불마일리지" bg="#fefce8">
            <select style={sel} value={row.s_ppc_m_add_yn ?? ''} onChange={e => onChange('s_ppc_m_add_yn', e.target.value)}>
              {OPT_PPC.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          <Field label="마일리지율" bg="#fefce8">{num('s_ppc_m_add_per')}</Field>
        </div>
      </Section>

      {/* ── 메모 / 시스템 ── */}
      <Section title="메모 / 시스템" color="#6b7280">
        <Field label="IF ID" bg="#f3f4f6">{txt('if_id')}</Field>
        <Field label="Memo" bg="#f3f4f6">
          <textarea
            style={{ ...inp, height: 44, resize: 'vertical', padding: '4px 8px' }}
            value={row.memo || ''}
            onChange={e => onChange('memo', e.target.value)}
          />
        </Field>
        <Field label="Info" bg="#f3f4f6">
          <textarea
            style={{ ...inp, height: 44, resize: 'vertical', padding: '4px 8px' }}
            value={row.info || ''}
            onChange={e => onChange('info', e.target.value)}
          />
        </Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px' }}>
          <Field label="등록" bg="#f3f4f6">
            <span style={{ fontSize: 11, color: '#9ca3af' }}>{row.cret_usrid || ''} / {(row.cret_dt || '').slice(0, 19)}</span>
          </Field>
          <Field label="수정" bg="#f3f4f6">
            <span style={{ fontSize: 11, color: '#9ca3af' }}>{row.mod_usrid || ''} / {(row.mod_dt || '').slice(0, 19)}</span>
          </Field>
        </div>
      </Section>
    </div>
  );
};
