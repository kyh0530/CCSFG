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
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';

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

// ── 컬럼 정의: 본사 ──────────────────────────────────────────
const HQ_COLUMNS = [
  { key: 'h_id',                label: 'ID',           width: 82,  editable: true },
  { key: 'h_nm',                label: '명칭',         width: 130, editable: true },
  { key: 'h_tel',               label: '전화번호',     width: 110, editable: true },
  { key: 'live_yn',             label: '사용',         width: 58,  editable: true, type: 'checkbox' },
  { key: 'p_id',                label: '대리점ID',     width: 80,  editable: true },
  { key: 'dealer_id',           label: '대리점명',     width: 80,  editable: true },
  { key: 'sort_no',             label: '순서',         width: 52,  editable: true, type: 'num', noSum: true },
  { key: 'branch_yn',           label: '지사관리',     width: 68,  editable: true, type: 'checkbox' },
  { key: 'bsn_close_yn',        label: '마감관리',     width: 68,  editable: true, type: 'checkbox' },
  { key: 'bbs_yn',              label: '게시판',       width: 60,  editable: true, type: 'checkbox' },
  { key: 'erp_if_yn',           label: 'ERP연동',      width: 60,  editable: true, type: 'checkbox' },
  { key: 'sorder_env_st',       label: '수발주환경',   width: 80,  editable: true, type: 'select', options: OPT_SORDER },
  { key: 'vacs_yn',             label: '가상계좌',     width: 68,  editable: true, type: 'checkbox' },
  { key: 'bbs_download_yn',     label: '공지수신',     width: 68,  editable: true, type: 'checkbox' },
  { key: 'suser_breaktime_yn',  label: '근태휴식',     width: 68,  editable: true, type: 'checkbox' },
  { key: 'cs_pnt_mng_yn',       label: '포인트소멸',   width: 80,  editable: true, type: 'checkbox' },
  { key: 'cs_tel_dup_check_yn', label: '전화중복',     width: 68,  editable: true, type: 'checkbox' },
  { key: 'mobile_bbs_yn',       label: '모바일공지',   width: 75,  editable: true, type: 'checkbox' },
  { key: 'ppc_use_shop_yn',     label: '매장별선불',   width: 75,  editable: true, type: 'checkbox' },
  { key: 'stock_env_st',        label: '재고관리',     width: 75,  editable: true, type: 'select', options: OPT_STOCK },
  { key: 'voucher_serial_yn',   label: '상품권발행',   width: 75,  editable: true, type: 'checkbox' },
  { key: 'h_ppc_len',           label: '선불자릿수',   width: 70,  editable: true, type: 'num', noSum: true },
  { key: 'h_ppc_tel_sct_yn',    label: '선불전화보안', width: 82,  editable: true, type: 'checkbox' },
  { key: 'h_ppc_m_add_yn',      label: '선불마일리지', width: 82,  editable: true, type: 'checkbox' },
  { key: 'h_ppc_m_add_per',     label: '마일리지율',   width: 75,  editable: true, type: 'num', noSum: true },
  { key: 'sms_id',              label: 'SMS ID',       width: 80,  editable: true },
  { key: 'sms_tel_nb',          label: 'SMS발신번호',  width: 110, editable: true },
  { key: 'kakao_id',            label: '카카오ID',     width: 130, editable: true },
  { key: 'if_id',               label: 'IF ID',        width: 80,  editable: true },
  { key: 'memo',                label: 'Memo',         width: 150, editable: true },
  { key: 'info',                label: 'Info',         width: 150, editable: true },
  { key: 'cret_usrid',          label: '등록ID',       width: 80  },
  { key: 'cret_dt',             label: '등록일',       width: 130 },
  { key: 'mod_usrid',           label: '수정ID',       width: 80  },
  { key: 'mod_dt',              label: '수정일',       width: 130 },
];

// ── 컬럼 정의: 브랜드 ─────────────────────────────────────────
const SUB_COLUMNS = [
  { key: 'h_id',             label: '본사ID',       width: 80,  editable: true },
  { key: 's_id',             label: '브랜드ID',     width: 82,  editable: true },
  { key: 's_nm',             label: '명칭',         width: 130, editable: true },
  { key: 's_key_tel',        label: '대표전화',     width: 110, editable: true },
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
  { key: 's_goods_st',       label: '상품관리',     width: 72,  editable: true, type: 'select', options: OPT_GOODS_ST },
  { key: 's_stock_move_jc',  label: '점간재고',     width: 72,  editable: true, type: 'select', options: OPT_STOCK_JC },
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
  { key: 'b_id',       label: '지사ID',   width: 82,  editable: true },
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

// ── 탭 스트립 스타일 ──────────────────────────────────────────
const tabStyle = (active) => ({
  padding: '4px 14px', fontSize: 12, cursor: 'pointer',
  border: 'none', borderBottom: active ? '2px solid #1d4ed8' : '2px solid transparent',
  background: 'none',
  color: active ? '#1d4ed8' : '#6b7280',
  fontWeight: active ? 700 : 400,
  marginBottom: -2,
  whiteSpace: 'nowrap',
});


export default function HsbCret({ user, onClose }) {
  // CC 마스터 계정(master/admin/date_pw/bixdev)도 본사 관리 허용
  const isCcUser      = ['master', 'date_pw', 'admin', 'bixdev'].includes(user?.auth_type);
  const canManageHq   = isCcUser || user?.ccu_st === 'A' || user?.ccu_st === 'P';
  const isPartner     = user?.ccu_st === 'P';
  const shop_admin_yn = user?.shop_admin_yn || 'N';
  const p_id          = user?.p_id || '';

  const [activeTab, setActiveTab] = useState(canManageHq ? 'hq' : 'branch');
  const [liveOnly, setLiveOnly]   = useState(false);

  // ── 본사 탭 상태 ──
  const [hqData, setHqData]         = useState([]);
  const [hqLoading, setHqLoading]   = useState(false);
  const [hqSearched, setHqSearched] = useState(false);
  const [hqSel, setHqSel]           = useState(null);
  const [hqFilter, setHqFilter]     = useState('');
  const hqFilteredRef               = useRef([]);

  // ── 브랜드 탭 상태 ──
  const [hqList, setHqList]         = useState([]);   // 본사 드롭다운 (Tab2/3 공유)
  const [selHqId, setSelHqId]       = useState('');
  const [subData, setSubData]       = useState([]);
  const [subLoading, setSubLoading] = useState(false);
  const [subSel, setSubSel]         = useState(null);
  const subFilteredRef              = useRef([]);

  // ── 지사 탭 상태 ──
  const [selHqId3, setSelHqId3]           = useState(user?.h_id || '');
  const [subList, setSubList]             = useState([]);
  const [selSubId, setSelSubId]           = useState('');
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

  const uidRef          = useRef(0);
  const hqListLoadedRef = useRef(false);
  const { apiFetch }    = useAbort();

  // 대리점(P) 사용자: h_id, p_id 편집 불가
  const hqColumns = useMemo(() => {
    if (!isPartner) return HQ_COLUMNS;
    return HQ_COLUMNS.map(c =>
      c.key === 'h_id' || c.key === 'p_id' ? { ...c, editable: false } : c
    );
  }, [isPartner]);

  // ── 본사 드롭다운 로드 (Tab2/3 공유, 중복 방지) ─────────────
  const loadHqList = useCallback(async () => {
    if (hqListLoadedRef.current) return;
    const result = await apiFetch('/api/hsb-cret/hq-select', { p_id });
    if (!result) return;
    hqListLoadedRef.current = true;
    setHqList(result);
    if (result.length > 0) {
      setSelHqId(prev => prev || result[0].h_id);
      setSelHqId3(prev => prev || result[0].h_id);
    }
  }, [apiFetch, p_id]);

  // ── 브랜드 드롭다운 로드 (Tab3) ─────────────────────────────
  const loadSubList = useCallback(async (h_id) => {
    if (!h_id) { setSubList([]); setSelSubId(''); return; }
    const result = await apiFetch('/api/hsb-cret/sub-select', { h_id });
    if (!result) return;
    setSubList(result);
    setSelSubId(result.length > 0 ? result[0].s_id : '');
  }, [apiFetch]);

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

  // ── 탭 전환 시 자동 로드 ────────────────────────────────────
  useEffect(() => {
    if (activeTab === 'sub' || activeTab === 'branch') loadHqList();
  }, [activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (activeTab === 'sub' && selHqId) doSearchSub(selHqId);
  }, [selHqId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (activeTab === 'branch') loadSubList(selHqId3);
  }, [selHqId3, activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (activeTab === 'branch' && selHqId3 && selSubId) doSearchBranch(selHqId3, selSubId);
  }, [selSubId]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const handleSubCellChange = useCallback((rowIdx, key, value) => {
    const t = subFilteredRef.current?.[rowIdx];
    if (!t || t[key] === value) return;
    setSubData(prev => prev.map(r => r._uid === t._uid ? { ...r, [key]: value, _dirty: true } : r));
  }, []);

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
    } else if (activeTab === 'sub') {
      if (!selHqId) { showMsg('본사를 선택하세요.', 'warning'); return; }
      const newRow = { h_id: selHqId, s_id: '', s_nm: '', live_yn: 'Y', sort_no: 0,
        s_goods_st: 'S', s_stock_move_jc: 'Y', _uid: ++uidRef.current, _is_new: true };
      setSubData(prev => [newRow, ...prev]);
    } else {
      if (!selHqId3) { showMsg('본사를 선택하세요.', 'warning'); return; }
      if (!selSubId) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
      const newRow = { h_id: selHqId3, s_id: selSubId, b_id: '', b_nm: '', live_yn: 'Y', sort_no: 0,
        _uid: ++uidRef.current, _is_new: true };
      setBranchData(prev => [newRow, ...prev]);
    }
  }, [activeTab, selHqId, selHqId3, selSubId, p_id]);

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
            showMsg('삭제 완료', 'success'); doSearchBranch(selHqId3, selSubId);
          } catch (e) { showMsg('삭제 오류: ' + e.message, 'error'); }
          finally { setBranchLoading(false); }
        },
      });
    }
  }, [activeTab, hqSel, subSel, branchSel, selHqId, selHqId3, selSubId, apiFetch, doSearchHq, doSearchSub, doSearchBranch]);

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
            const rows = dirty.map(({ _uid, _dirty, ...rest }) => rest);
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
            const rows = dirty.map(({ _uid, _dirty, ...rest }) => rest);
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
            const rows = dirty.map(({ _uid, _dirty, ...rest }) => rest);
            const result = await apiFetch('/api/hsb-cret/branch/save', null, { method: 'POST', body: JSON.stringify({ rows }) });
            if (!result) return;
            showMsg(`${result.saved}건 저장 완료`, 'success'); doSearchBranch(selHqId3, selSubId);
          } catch (e) { showMsg('저장 오류: ' + e.message, 'error'); }
          finally { setBranchLoading(false); }
        },
      });
    }
  }, [activeTab, hqData, subData, branchData, selHqId, selHqId3, selSubId, apiFetch, p_id, doSearchHq, doSearchSub, doSearchBranch]);

  // ── 조회 ─────────────────────────────────────────────────────
  const doSearch = useCallback(() => {
    if (activeTab === 'hq')     doSearchHq();
    else if (activeTab === 'sub')    doSearchSub(selHqId);
    else doSearchBranch(selHqId3, selSubId);
  }, [activeTab, selHqId, selHqId3, selSubId, doSearchHq, doSearchSub, doSearchBranch]);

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
          buttons={{ new: true, search: true, delete: true, save: true, close: true }}
          onButton={handleButton}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>

            {/* 탭 스트립 (밑줄 스타일, 파란 버튼 아님) */}
            <div style={{ display: 'flex', borderBottom: '2px solid #e5e7eb', marginRight: 8 }}>
              {canManageHq && (
                <>
                  <button type="button" style={tabStyle(activeTab === 'hq')}    onClick={() => setActiveTab('hq')}>본사 등록</button>
                  <button type="button" style={tabStyle(activeTab === 'sub')}   onClick={() => setActiveTab('sub')}>브랜드 등록</button>
                </>
              )}
              <button type="button" style={tabStyle(activeTab === 'branch')} onClick={() => setActiveTab('branch')}>지사 등록</button>
            </div>

            {/* 본사 탭: 검색어 */}
            {activeTab === 'hq' && (
              <input
                type="text"
                value={hqFilter}
                onChange={e => setHqFilter(e.target.value.toUpperCase())}
                className="toolbar-date"
                placeholder="ID / 명칭 검색"
                style={{ width: 150 }}
              />
            )}

            {/* 브랜드 탭: 본사 선택 */}
            {activeTab === 'sub' && (
              <>
                <label className="filter-label">본사</label>
                <select value={selHqId} onChange={e => setSelHqId(e.target.value)} className="toolbar-date" style={{ width: 190 }}>
                  <option value="">-- 선택 --</option>
                  {hqList.map(h => <option key={h.h_id} value={h.h_id}>{h.h_id} {h.h_nm}</option>)}
                </select>
              </>
            )}

            {/* 지사 탭: 본사 + 브랜드 선택 */}
            {activeTab === 'branch' && (
              <>
                <label className="filter-label">본사</label>
                <select value={selHqId3} onChange={e => { setSelHqId3(e.target.value); setSelSubId(''); }} className="toolbar-date" style={{ width: 170 }}>
                  <option value="">-- 선택 --</option>
                  {hqList.map(h => <option key={h.h_id} value={h.h_id}>{h.h_id} {h.h_nm}</option>)}
                </select>
                <label className="filter-label">브랜드</label>
                <select value={selSubId} onChange={e => setSelSubId(e.target.value)} className="toolbar-date" style={{ width: 170 }}>
                  <option value="">-- 선택 --</option>
                  {subList.map(s => <option key={s.s_id} value={s.s_id}>{s.s_id} {s.s_nm}</option>)}
                </select>
              </>
            )}

            {/* 사용만 */}
            <label className="filter-label" style={{ cursor: 'pointer', userSelect: 'none' }}>
              <input type="checkbox" checked={liveOnly} onChange={e => setLiveOnly(e.target.checked)} style={{ marginRight: 3 }} />
              사용만
            </label>
          </div>
        </PageToolbar>
      </div>

      {/* 그리드 */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {activeTab === 'hq' && (
          <DataGrid menuId={MENU_ID} gridId="dw_1" columns={hqColumns} data={hqFiltered}
            onRowClick={row => setHqSel(row)} onCellChange={handleHqCellChange}
            emptyMessage={hqSearched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
            excelName="본사등록" />
        )}
        {activeTab === 'sub' && (
          <DataGrid menuId={MENU_ID} gridId="dw_2" columns={SUB_COLUMNS} data={subData}
            onRowClick={row => setSubSel(row)} onCellChange={handleSubCellChange}
            emptyMessage={selHqId ? '조회 결과가 없습니다.' : '본사를 선택하세요.'}
            excelName="브랜드등록" />
        )}
        {activeTab === 'branch' && (
          <DataGrid menuId={MENU_ID} gridId="dw_3" columns={BRANCH_COLUMNS} data={branchData}
            onRowClick={row => setBranchSel(row)} onCellChange={handleBranchCellChange}
            emptyMessage={selSubId ? '조회 결과가 없습니다.' : '브랜드를 선택하세요.'}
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
