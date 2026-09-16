/**
 * POS 등록 (PosCret.jsx)
 * PB w_pos_cret 변환
 *
 * 구조: 좌측 POS 목록(dw_1) + 우측 선택 POS 설정 폼(dw_2: d_pos_cret_option1)
 * - 신규: POS ID 자동채번 (서버 처리), 기본값 설정
 * - 저장: 신규/수정 행 일괄 저장
 * - 삭제: 선택 POS 즉시 삭제 후 목록 갱신
 * - pos_mst_yn='Y' 설정 시 동일 매장 다른 POS 자동 'N' 처리
 */
import { useState, useCallback, useRef } from 'react';
import PageToolbar from './PageToolbar';
import ShopPosImportDialog from './ShopPosImportDialog';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_pos_cret';

/* ── 드롭다운 옵션 ── */
const OPT_POS_ST = [
  { value: 'R', label: '후불제' },
  { value: 'F', label: '선불제' },
  { value: 'K', label: '주방 관리(KDS)' },
  { value: 'P', label: '프린터 서버' },
];
const OPT_RUN_ST = [
  { value: 'F_ST_1', label: '후불제 메인' },
  { value: 'F_ST_2', label: '선불제 메인' },
];
const OPT_KDS_ID = [
  { value: '', label: '-' },
  { value: 'N', label: '기본' },
  { value: 'Y', label: '2 라인' },
];
const OPT_KDS_USE_ST = [
  { value: 'N', label: '사용 안함' },
  { value: 'A', label: '주문별 KDS' },
  { value: 'B', label: '상품별 KDS' },
  { value: 'K', label: '기본 KDS' },
];
const OPT_CRT_VER = [
  { value: '', label: '-' },
  { value: 'R4', label: 'R4' },
  { value: 'R5', label: 'R5' },
];
const OPT_LOGIN_ST = [
  { value: 'N', label: '기본 방식' },
  { value: 'Y', label: '에스원 근태 연동' },
];
const OPT_YN = [
  { value: 'Y', label: 'Y' },
  { value: 'N', label: 'N' },
];

/* ── 좌측 목록 컬럼 ── */
const LIST_COLS = [
  { key: 'pos_id', label: 'POS ID', width: 70 },
  { key: 'pos_nm', label: 'POS명', width: 150 },
  { key: 'pos_st', label: '상태', width: 90,
    format: v => OPT_POS_ST.find(o => o.value === v)?.label || v },
  { key: 'live_yn', label: '사용', width: 45, align: 'center' },
  { key: 'sort_no', label: '순번', width: 45, type: 'num', noSum: true },
];

/* ── 폼 섹션 정의 ── */
const FORM_SECTIONS = [
  {
    title: '기본 정보',
    fields: [
      // POS ID 는 매장 POS 와 같아야 포스별 분류 설정이 매장에서 먹는다. 직접 입력을 허용한다.
      { key: 'pos_id',    label: 'POS ID',    hint: '매장 POS ID 와 같게' },
      { key: 'pos_nm',    label: 'POS명',     wide: true },
      { key: 'pos_st',    label: 'POS 상태',  type: 'select', options: OPT_POS_ST },
      { key: 'pos_mst_yn',label: '마스터 POS', type: 'select', options: OPT_YN },
      { key: 'pos_open_yn',label: '개점여부', type: 'select', options: OPT_YN },
      { key: 'pos_run_st',label: '동작상태',  type: 'select', options: OPT_RUN_ST },
      { key: 'sort_no',   label: '순번',      type: 'num' },
      { key: 'live_yn',   label: '사용여부',  type: 'select', options: OPT_YN },
    ],
  },
  {
    title: 'KDS / 프린터',
    fields: [
      { key: 'van_id',          label: 'VAN ID' },
      { key: 'pos_kds_id',      label: 'KDS ID',       type: 'select', options: OPT_KDS_ID },
      { key: 'pos_kds_use_st',  label: 'KDS 사용상태', type: 'select', options: OPT_KDS_USE_ST },
      { key: 'pos_bs_prt_id',   label: '기본 프린터 ID' },
      { key: 'pos_prt_svr_yn',  label: '프린터 서버',  type: 'select', options: OPT_YN },
      { key: 'pos_prt_run_id',  label: '주문 프린터 ID' },
      { key: 'pos_bs_gdmr_id',  label: '기본 상품마스터 ID' },
      { key: 'pos_bs_tbmr_id',  label: '기본 테이블마스터 ID' },
      { key: 'pos_bs_tb_id',    label: '기본 테이블 ID' },
    ],
  },
  {
    title: '영수증 / CRT',
    fields: [
      { key: 'pos_crt_ver',              label: 'CRT 버전',         type: 'select', options: OPT_CRT_VER },
      { key: 'pos_crt_msr_jc',           label: 'MSR JC' },
      { key: 'pos_crt_rct_shop_prt_st',  label: '매장 영수증 출력', type: 'select', options: OPT_YN },
      { key: 'pos_crt_rct_van_prt_yn',   label: '카드사 영수증 출력', type: 'select', options: OPT_YN },
      { key: 'pos_crt_rct_vst_prt_yn',   label: '승인내역 포함',    type: 'select', options: OPT_YN },
      { key: 'pos_cash_rct_auto_st',     label: '현금영수증 자동',  type: 'select', options: OPT_YN },
      { key: 'pos_cash_rct_shop_prt_st', label: '현금영수증 매장출력', type: 'select', options: OPT_YN },
    ],
  },
  {
    title: '주방 전표 / 주문',
    fields: [
      { key: 'pos_gd_odr_dp_st',       label: '상품주문 표시',  type: 'select', options: OPT_YN },
      { key: 'pos_bill_prt_st',         label: '주방전표 출력',  type: 'select', options: OPT_YN },
      { key: 'pos_bill_odr_qty_st',     label: '주문수량 표시',  type: 'select', options: OPT_YN },
      { key: 'pos_bill_prt_add_odr_st', label: '추가주문 출력',  type: 'select', options: OPT_YN },
      { key: 'pos_bill_prt_add_yn',     label: '전표 추가출력',  type: 'select', options: OPT_YN },
      { key: 'pos_bill_prt_zero_yn',    label: '0수량 출력',     type: 'select', options: OPT_YN },
      { key: 'pos_odr_qty_add_st',      label: '주문수량 추가',  type: 'select', options: OPT_YN },
      { key: 'pos_cash_crg_st',         label: '현금충전',       type: 'select', options: OPT_YN },
      { key: 'pos_csx_open_st',         label: '현금서랍 오픈',  type: 'select', options: OPT_YN },
      { key: 'pos_auto_close_st',       label: '자동마감',       type: 'select', options: OPT_YN },
      { key: 'pos_auto_rct_st',         label: '자동영수증',     type: 'select', options: OPT_YN },
      { key: 'pos_dsn_st',              label: '디스플레이',     type: 'select', options: OPT_YN },
      { key: 'pos_fgt_yn',              label: '무료증정',       type: 'select', options: OPT_YN },
      { key: 'pos_bg_odr_st_yn',        label: '배경주문',       type: 'select', options: OPT_YN },
      { key: 'pos_odr_gd_yn',           label: '주문상품 표시',  type: 'select', options: OPT_YN },
    ],
  },
  {
    title: 'CDD / 스캐너 / 라벨',
    fields: [
      { key: 'pos_cdd_yn',       label: 'CDD 사용',    type: 'select', options: OPT_YN },
      { key: 'cdd_id',           label: 'CDD ID' },
      { key: 'pos_cdd_port',     label: 'CDD 포트',    type: 'num' },
      { key: 'pos_cdd_bdt',      label: 'CDD 속도',    type: 'num' },
      { key: 'pos_cdd_close_st', label: 'CDD 마감',    type: 'select', options: OPT_YN },
      { key: 'pos_scn_yn',       label: '스캐너 사용', type: 'select', options: OPT_YN },
      { key: 'pos_scn_port',     label: '스캐너 포트', type: 'num' },
      { key: 'pos_scn_bdt',      label: '스캐너 속도', type: 'num' },
      { key: 'pos_scn_value',    label: '스캐너 값' },
      { key: 'pos_lbt_st',       label: '라벨 바코드', type: 'select', options: OPT_YN },
      { key: 'pos_lbt_prt_st',   label: '라벨 출력',   type: 'select', options: OPT_YN },
    ],
  },
  {
    title: '저울 / 재고',
    fields: [
      { key: 'pos_scale_yn',       label: '저울 사용',  type: 'select', options: OPT_YN },
      { key: 'pos_scale_port',     label: '저울 포트',  type: 'num' },
      { key: 'pos_scale_baud',     label: '저울 속도' },
      { key: 'pos_gd_ea_yn',       label: '상품 수량',  type: 'select', options: OPT_YN },
      { key: 'pos_stk_dp_yn',      label: '재고 표시',  type: 'select', options: OPT_YN },
      { key: 'pos_sold_out_dp_yn', label: '품절 표시',  type: 'select', options: OPT_YN },
    ],
  },
  {
    title: '기타',
    fields: [
      { key: 'pos_login_st', label: '로그인 방식', type: 'select', options: OPT_LOGIN_ST },
      { key: 'if_id',        label: 'IF ID' },
      { key: 'pos_dp_min_x', label: '최소화 X', type: 'num' },
      { key: 'pos_dp_min_y', label: '최소화 Y', type: 'num' },
      { key: 'memo',         label: '메모',     wide: true },
      { key: 'info',         label: '정보',     wide: true },
    ],
  },
];

/* ── 신규 행 기본값 ── */
const DEFAULT_ROW = {
  pos_id: '', pos_nm: '', pos_st: 'R', pos_open_yn: 'N', pos_run_st: 'F_ST_1',
  pos_mst_yn: 'N', pos_kds_id: 'N', pos_kds_use_st: 'N',
  pos_bs_prt_id: '', pos_prt_svr_yn: 'N', pos_bs_gdmr_id: '', pos_bs_tbmr_id: '',
  pos_bs_tb_id: '', pos_prt_run_id: '', van_id: '',
  pos_crt_ver: '', pos_crt_msr_jc: 'C',
  pos_crt_rct_shop_prt_st: 'N', pos_crt_rct_van_prt_yn: 'N', pos_crt_rct_vst_prt_yn: 'Y',
  pos_cash_rct_auto_st: 'N', pos_cash_rct_shop_prt_st: 'N',
  pos_gd_odr_dp_st: 'N', pos_cash_crg_st: 'N',
  pos_bill_prt_st: 'N', pos_bill_odr_qty_st: 'P', pos_bill_prt_add_odr_st: 'N', pos_bill_prt_add_yn: 'Y',
  pos_bill_prt_zero_yn: 'N', pos_odr_qty_add_st: 'N',
  pos_csx_open_st: 'N', pos_auto_close_st: 'A', pos_auto_rct_st: 'N',
  pos_fgt_yn: 'N', pos_dsn_st: 'N', pos_bg_odr_st_yn: 'N', pos_odr_gd_yn: 'N',
  pos_cdd_yn: 'Y', cdd_id: '', pos_cdd_port: null, pos_cdd_bdt: null, pos_cdd_close_st: 'N',
  pos_scn_yn: 'N', pos_scn_port: null, pos_scn_bdt: null, pos_scn_value: '',
  pos_lbt_st: 'N', pos_lbt_prt_st: 'N',
  pos_cid_yn: 'N', pos_cid_mkr: '', pos_cid_st: '2', pos_cid_port: null, pos_cid_bdt: null,
  pos_pgr_yn: 'N', pos_pgr_mkr: '', pos_pgr_port: null, pos_pgr_bdt: null, pos_pgr_bs_id: null, pos_pgr_clt_yn: 'N',
  pos_dp_min_x: 0, pos_dp_min_y: 0,
  pos_scale_yn: 'N', pos_scale_port: null, pos_scale_baud: '',
  pos_gd_ea_yn: 'N', pos_stk_dp_yn: 'N', pos_sold_out_dp_yn: 'N',
  live_yn: 'Y', if_id: '', memo: '', info: '', sort_no: 0,
  pos_login_st: 'N',
};

/* ── 인라인 스타일 ── */
const fldStyle = {
  height: 26, fontSize: 12, border: '1px solid #d1d5db', borderRadius: 3,
  padding: '0 6px', width: '100%', boxSizing: 'border-box', background: '#fff',
};
const fldStyleRo = { ...fldStyle, background: '#f3f4f6', color: '#6b7280' };
const lblStyle = {
  fontSize: 11, color: '#6b7280', whiteSpace: 'nowrap',
  width: 130, flexShrink: 0, paddingTop: 5,
};

export default function PosCret({ user, onClose }) {
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: '', shop_id: '',
  });
  const [liveAll, setLiveAll] = useState(true);  // true=전체, false=사용만
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [selectedUid, setSelectedUid] = useState(null);

  const { apiFetch } = useAbort();
  const uidRef = useRef(0);
  const filteredRef = useRef(data);
  filteredRef.current = data;

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: 'confirm', onOk: null });
  const [importDlg, setImportDlg] = useState(false);   // 매장 POS 설정 가져오기

  /* ── 선택된 행 ── */
  const selectedRow = data.find(r => r._uid === selectedUid) || null;
  const selectedIdx = data.findIndex(r => r._uid === selectedUid);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    setLoading(true);
    setSelectedUid(null);
    try {
      const result = await apiFetch('/api/pos-cret/list', {
        h_id: filters.h_id, s_id: filters.s_id,
        shop_id: filters.shop_id,
        live_yn: liveAll ? 'Y' : 'N',
      });
      if (!result) return;
      // _orig_pos_id: POS ID 를 바꿔 저장할 때 서버가 어느 행이었는지 알아야 한다
      setData((result || []).map(r => ({ ...r, _uid: ++uidRef.current, _orig_pos_id: r.pos_id })));
      setSearched(true);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, liveAll, apiFetch]);

  /* ── 신규 ── */
  const doNew = useCallback(() => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    const uid = ++uidRef.current;
    const newRow = { ...DEFAULT_ROW, _uid: uid, _isNew: true };
    setData(prev => [...prev, newRow]);
    setSelectedUid(uid);
    setSearched(true);
  }, [filters]);

  /* ── 삭제 ── */
  const doDelete = useCallback(() => {
    if (!selectedRow) { showMsg('삭제할 POS를 선택하세요.', 'warning'); return; }

    // 신규 행(미저장)은 그냥 목록에서 제거
    if (selectedRow._isNew) {
      setData(prev => prev.filter(r => r._uid !== selectedUid));
      setSelectedUid(null);
      return;
    }

    setConfirmDlg({
      show: true,
      type: 'error',
      message: `[${selectedRow.pos_id}] ${selectedRow.pos_nm}\n삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          await apiFetchRaw('/api/pos-cret/delete', null, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id,
              shop_id: filters.shop_id,
              pos_id: selectedRow.pos_id,
            }),
          });
          showMsg('삭제되었습니다.', 'success');
          setData(prev => prev.filter(r => r._uid !== selectedUid));
          setSelectedUid(null);
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [selectedRow, selectedUid, filters, apiFetch]);

  /* ── 저장 ── */
  const doSave = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    const saveRows = data.filter(r => r._isNew || r._dirty);
    if (!saveRows.length) { showMsg('변경된 데이터가 없습니다.', 'warning'); return; }

    // 유효성 검사
    for (const r of saveRows) {
      if (!r.pos_nm || r.pos_nm.trim() === '') {
        showMsg(`POS명이 비어 있는 행이 있습니다.`, 'warning');
        setSelectedUid(r._uid);
        return;
      }
      const pid = String(r.pos_id || '').trim();
      if (pid.length > 10) {
        showMsg('POS ID 는 10자 이내로 입력하세요.', 'warning');
        setSelectedUid(r._uid); return;
      }
      if (!r._isNew && !pid) {
        showMsg('POS ID 는 비워 둘 수 없습니다.', 'warning');
        setSelectedUid(r._uid); return;
      }
      if (pid && data.some(o => o._uid !== r._uid
          && String(o.pos_id || '').trim().toUpperCase() === pid.toUpperCase())) {
        showMsg(`POS ID 가 중복됩니다: ${pid}`, 'warning');
        setSelectedUid(r._uid); return;
      }
    }

    setConfirmDlg({
      show: true,
      message: `${saveRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetchRaw('/api/pos-cret/save', null, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id,
              shop_id: filters.shop_id, b_id: filters.b_id || '',
              rows: saveRows,
            }),
          });
          if (res?.saved !== undefined) {
            // 신규 행에 서버에서 채번된 pos_id 반영
            const assigned = res.assigned_ids || {};
            // 저장 후 _orig_pos_id 를 현재 값으로 맞춘다.
            // 그대로 두면 POS ID 를 연달아 바꿀 때 서버가 옛 ID 를 찾다가 조용히 넘어간다.
            setData(prev => prev.map(r => {
              if (r._isNew && assigned[r._uid]) {
                return { ...r, pos_id: assigned[r._uid], _orig_pos_id: assigned[r._uid],
                         _isNew: false, _dirty: false };
              }
              return r._dirty ? { ...r, _dirty: false, _orig_pos_id: r.pos_id } : r;
            }));
            showMsg(`저장 완료: ${res.saved}건`, 'success');
          }
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [data, filters, apiFetch]);

  /* ── 폼 필드 변경 ── */
  const handleFormChange = useCallback((field, value) => {
    if (!selectedUid) return;
    setData(prev => prev.map(r => {
      if (r._uid !== selectedUid) {
        // pos_mst_yn='Y' 설정 시 다른 POS는 'N'으로
        if (field === 'pos_mst_yn' && value === 'Y' && r.pos_mst_yn === 'Y') {
          return { ...r, pos_mst_yn: 'N', _dirty: !r._isNew };
        }
        return r;
      }
      return { ...r, [field]: value, _dirty: !r._isNew };
    }));
  }, [selectedUid]);

  /* ── 버튼 핸들러 ── */
  const handleButton = useCallback((action) => {
    if (action === 'new') doNew();
    else if (action === 'search') doSearch();
    else if (action === 'delete') doDelete();
    else if (action === 'save') doSave();
    else if (action === 'close') onClose?.();
  }, [doNew, doSearch, doDelete, doSave, onClose]);

  /* ── 행 클릭 ── */
  const handleRowClick = useCallback((row) => {
    setSelectedUid(row._uid);
  }, []);

  /* ── 폼 렌더 ── */
  const renderForm = () => {
    if (!selectedRow) {
      return (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center',
          height: '100%', color: '#9ca3af', fontSize: 13 }}>
          좌측 목록에서 POS를 선택하거나 [신규] 버튼을 누르세요.
        </div>
      );
    }

    return (
      <div style={{ padding: '8px 12px', overflowY: 'auto', height: '100%', boxSizing: 'border-box' }}>
        {selectedRow._isNew && (
          <div style={{ marginBottom: 8, padding: '4px 10px', background: '#eff6ff',
            border: '1px solid #bfdbfe', borderRadius: 4, fontSize: 12, color: '#1d4ed8' }}>
            ✨ 신규 POS. POS ID 를 비워 두면 자동으로 매겨집니다.
            매장 기기와 맞추려면 매장에서 쓰는 POS ID 를 그대로 입력하세요.
          </div>
        )}
        {FORM_SECTIONS.map(section => (
          <div key={section.title} style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#374151',
              borderBottom: '1px solid #e5e7eb', paddingBottom: 4, marginBottom: 8 }}>
              {section.title}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 12px' }}>
              {section.fields.map(f => {
                const val = selectedRow[f.key] ?? '';
                const isRo = f.readOnly;
                const isWide = f.wide;
                return (
                  <div key={f.key}
                    style={{ display: 'flex', alignItems: 'flex-start', gap: 6,
                      gridColumn: isWide ? 'span 2' : undefined }}>
                    <span style={lblStyle}>{f.label}</span>
                    {f.type === 'select' ? (
                      <select value={val ?? ''}
                        onChange={e => handleFormChange(f.key, e.target.value)}
                        style={fldStyle}>
                        {f.options.map(o => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                    ) : (
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <input
                          type={f.type === 'num' ? 'number' : 'text'}
                          value={val ?? ''}
                          readOnly={isRo}
                          onChange={e => !isRo && handleFormChange(f.key, e.target.value)}
                          style={{ ...(isRo ? fldStyleRo : fldStyle), width: '100%' }}
                        />
                        {f.hint && (
                          <div style={{ fontSize: 10, color: '#9ca3af', marginTop: 1 }}>{f.hint}</div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        {/* 등록/수정 정보 */}
        {!selectedRow._isNew && (
          <div style={{ fontSize: 11, color: '#9ca3af', borderTop: '1px solid #f3f4f6',
            paddingTop: 6, marginTop: 4 }}>
            등록: {selectedRow.cret_usrid} {String(selectedRow.cret_dt || '').slice(0, 19)}
            {selectedRow.mod_usrid && (
              <> &nbsp;|&nbsp; 수정: {selectedRow.mod_usrid} {String(selectedRow.mod_dt || '').slice(0, 19)}</>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh',
      overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        title="POS 등록"
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={handleButton}
        user={user}
      >
        <label className="filter-label" style={{ gap: 4 }}>
          <input type="checkbox" checked={liveAll}
            onChange={e => setLiveAll(e.target.checked)} />
          전체조회
        </label>
        <button type="button" className="pos-import-btn"
          disabled={!filters.s_id || !filters.shop_id || filters.shop_id === 'ALL'}
          onClick={() => setImportDlg(true)}>
          매장 POS 가져오기
        </button>
      </PageToolbar>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex' }}>
        {/* 좌측: POS 목록 */}
        <div style={{ width: 370, flexShrink: 0, borderRight: '1px solid #e5e7eb',
          display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <DataGrid
            menuId={MENU_ID}
            gridId="dw_1"
            columns={LIST_COLS}
            data={data}
            onRowClick={handleRowClick}
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
            showFooter={false}
            cancelField="live_yn"
            rowClassName={(row) =>
              row._uid === selectedUid ? 'pos-row-selected' :
              row._isNew ? 'pos-row-new' : ''
            }
          />
        </div>

        {/* 우측: 설정 폼 */}
        <div style={{ flex: 1, minWidth: 0, overflow: 'hidden',
          background: '#f9fafb', display: 'flex', flexDirection: 'column' }}>
          {renderForm()}
        </div>
      </div>

      <ShopPosImportDialog
        show={importDlg}
        h_id={filters.h_id} s_id={filters.s_id} b_id={filters.b_id}
        shop_id={filters.shop_id}
        onClose={() => setImportDlg(false)}
        onDone={doSearch}
      />
      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType}
        onClose={() => setAlertMsg('')} />

      <style>{`
        .pos-row-selected td { background: #eff6ff !important; }
        .pos-row-new td { background: #f0fdf4 !important; }
        .pos-import-btn { height: 26px; padding: 0 10px; font-size: 12px; font-weight: 600;
          color: #2563eb; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 4px;
          cursor: pointer; white-space: nowrap; }
        .pos-import-btn:hover:not(:disabled) { background: #dbeafe; border-color: #60a5fa; }
        .pos-import-btn:disabled { opacity: .45; cursor: not-allowed; }
      `}</style>
    </div>
  );
}
