/**
 * 매장 등록 (ShopCret.jsx)
 * PB w_shop_cret 변환
 *
 * 구조: 좌측 매장 목록 그리드(dw_1) + 우측 매장 상세 폼(dw_2)
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_shop_cret';

/* datetime → YYYY-MM-DD HH:MM:SS */
const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

/* ── 좌측 매장 목록 그리드 컬럼 ── */
const LIST_COLUMNS = [
  { key: 'shop_id',    label: '매장ID',   width: 60 },
  { key: 'shop_nm',    label: '매장명',   width: 110 },
];

/* ── 드롭다운 옵션 정의 ── */
const OPT_YN = [{ value: 'Y', label: 'Y' }, { value: 'N', label: 'N' }];

const OPT_AUTO_TRS = [
  { value: 'N', label: '전송 안함' },
  { value: 'Y', label: '매출 마감 후 전송' },
  { value: 'T', label: '리얼타임 매출 후 전송' },
];
const OPT_STT_TRS_ST = [
  { value: 'N', label: '실시간 전송' },
  { value: 'O', label: '일매출 유지' },
  { value: 'S', label: '시간별 유지' },
  { value: 'T', label: '실시간별 유지' },
  { value: 'A', label: '전체 유지' },
];
const OPT_BSN_ST = [
  { value: 'B', label: '매출형' },
  { value: 'P', label: '매입형' },
];
const OPT_CRC_ST = [
  { value: 'W', label: '일반' },
  { value: 'D', label: '직영' },
  { value: 'F', label: '프랜차이즈' },
];
const OPT_STC_MSG_ST = [
  { value: 'N', label: '재고 미체크' },
  { value: 'X', label: '확인 안함' },
  { value: 'M', label: '메시지만' },
  { value: 'B', label: '판매 차단' },
];
const OPT_RCT_PBS_ST = [
  { value: 'N', label: '미발행' },
  { value: 'S', label: '자동발행' },
];
const OPT_CASH_RCT_ST = [
  { value: '1', label: '1-현금영수증(구)' },
  { value: '2', label: '2-현금영수증(신)' },
  { value: '3', label: '3-현금영수증(신+자동)' },
];
const OPT_DST_ST = [
  { value: 'G', label: '상품별' },
  { value: 'O', label: '주문별' },
];
const OPT_TAX_ST = [
  { value: 'V', label: '부가세' },
  { value: 'F', label: '면세' },
  { value: 'M', label: '부가세+면세' },
];
const OPT_TAX_APL_ST = [
  { value: 'C', label: '절사' },
  { value: 'R', label: '반올림' },
  { value: 'F', label: '올림' },
];
const OPT_SCT_ODR_ST = [
  { value: 'N', label: '자동발급 안함' },
  { value: 'Y', label: '자동발급' },
  { value: 'C', label: '자동발급+선결제시' },
];
const OPT_SCT_ODR_ST_BS = [
  { value: 'Y', label: '매출발생시' },
  { value: 'A', label: '전체 매출시' },
];
const OPT_SM_AMT_ST = [
  { value: 'N', label: '미사용' },
  { value: 'Y', label: '절사' },
  { value: 'U', label: '올림' },
  { value: 'R', label: '반올림' },
];
const OPT_SM_AMT_IST = [
  { value: '10', label: '1원 단위' },
  { value: '100', label: '10원 단위' },
  { value: '50', label: '50원 단위' },
  { value: '1000', label: '100원 단위' },
];
const OPT_SVC_ST = [
  { value: 'V', label: 'VAT 포함 후' },
  { value: 'D', label: '공급가 기준 후' },
];
const OPT_SVC_APL_ST = [
  { value: 'N', label: '미적용' },
  { value: 'R', label: '매출에만' },
  { value: 'D', label: '공급가기준에만' },
  { value: 'A', label: '전체적용' },
  { value: 'C', label: '부가세별' },
  { value: 'M', label: '매출+부가세별 제외' },
];
const OPT_TB_MV_PRT_ST = [
  { value: 'N', label: '출력 안함' },
  { value: 'O', label: '매출시만' },
  { value: 'C', label: '취소시만' },
  { value: 'A', label: '전체 출력' },
];
const OPT_STT_USRID_ST = [
  { value: 'C', label: '취소 설정' },
  { value: 'S', label: '개인 설정' },
  { value: 'O', label: '매출시 설정' },
];
const OPT_VST_JC_ST = [
  { value: 'N', label: '미사용' },
  { value: 'O', label: '매출시 적립' },
  { value: 'C', label: '취소시 적립' },
];
const OPT_VST_JC_BSN_ST = [
  { value: 'N', label: '미사용' },
  { value: 'Y', label: '전체 매출시' },
  { value: 'H', label: '매장 매출시만' },
];
const OPT_CASH_MNG_ST = [
  { value: 'N', label: '미사용' },
  { value: 'S', label: '선' },
  { value: 'F', label: '후' },
  { value: 'T', label: '선/후' },
  { value: 'A', label: '전체' },
];
const OPT_CC_STK_ST = [
  { value: 'N', label: '미사용' },
  { value: 'S', label: '매장재고' },
  { value: 'C', label: 'CubeCenter 후' },
  { value: 'D', label: '자동발주 매장재고연동' },
];
const OPT_DN = [
  { value: 'N', label: '다운안함' },
  { value: 'B', label: '본사' },
  { value: 'S', label: '매장' },
];
const OPT_DN_POS = [
  { value: 'N', label: '다운안함' },
  { value: 'Y', label: '매장' },
];
const OPT_SHOP_ST = [
  { value: 'U', label: '일반매장' },
  { value: 'N', label: '일반매장(무인)' },
];
const OPT_PPC_ST = [
  { value: '', label: '매장 가격' },
  { value: 'A', label: '선불 가격' },
  { value: 'M', label: '구독결제별 가격' },
];
const OPT_PPC_CRG_ST = [
  { value: 'C', label: '합산' },
  { value: 'D', label: '건별' },
];
const OPT_GOODS_REPORT = [
  { value: 'S', label: '매장 설정' },
  { value: 'B', label: '본사 영업일 설정' },
];


export default function ShopCret({ user, onClose }) {
  /* ── 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: '', shop_id: 'ALL',
  });
  const [liveOnly, setLiveOnly] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [data, setData] = useState([]);
  const [selectedIdx, setSelectedIdx] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [shopptList, setShopptList] = useState([]);
  const [brandList, setBrandList] = useState([]);

  const uidRef = useRef(0);
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);

  /* ── AlertDialog / ConfirmDialog ── */
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  /* ── 선택 행 ── */
  const selected = useMemo(() => {
    if (selectedIdx < 0 || selectedIdx >= data.length) return null;
    return data[selectedIdx];
  }, [data, selectedIdx]);

  /* ── 검색 필터 ── */
  const filteredData = useMemo(() => {
    if (!searchText.trim()) return data;
    const q = searchText.trim().toLowerCase();
    return data.filter(r => (r.shop_nm || '').toLowerCase().includes(q) ||
                             (r.shop_id || '').toLowerCase().includes(q));
  }, [data, searchText]);

  /* ── 드롭다운 로드 ── */
  useEffect(() => {
    if (!filters.h_id) return;
    const ctrl = new AbortController();
    const opts = { signal: ctrl.signal };
    (async () => {
      try {
        const [sp, br] = await Promise.all([
          apiFetchRaw('/api/shop-cret/shoppt', { h_id: filters.h_id }, opts),
          apiFetchRaw('/api/shop-cret/brand', { h_id: filters.h_id, s_id: filters.s_id }, opts),
        ]);
        if (sp) setShopptList(sp);
        if (br) setBrandList(br);
      } catch { /* abort */ }
    })();
    return () => ctrl.abort();
  }, [filters.h_id, filters.s_id]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    setLoading(true);
    try {
      const result = await apiFetchRaw('/api/shop-cret/list', {
        h_id: filters.h_id, s_id: filters.s_id,
        b_id: filters.b_id || '', shop_id: filters.shop_id || 'ALL',
        live_yn: liveOnly ? 'Y' : 'N',
      }, { signal: ctrl.signal });
      if (!result) return;
      const rows = (result || []).map(r => ({ ...r, _uid: ++uidRef.current }));
      setData(rows);
      setSearched(true);
      setSelectedIdx(rows.length > 0 ? 0 : -1);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, liveOnly]);

  useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

  /* ── 브랜드/매장 변경 시 자동 조회 (PB itemchanged) ── */
  const initialLoadRef = useRef(true);
  useEffect(() => {
    if (initialLoadRef.current) { initialLoadRef.current = false; return; }
    if (filters.s_id) doSearch();
  }, [filters.s_id, filters.shop_id]);

  /* ── 신규 ── */
  const doNew = useCallback(() => {
    const newRow = {
      _uid: ++uidRef.current,
      _dirty: true,
      _isNew: true,
      h_id: filters.h_id,
      s_id: filters.s_id,
      b_id: filters.b_id || '',
      shop_id: '',
      shop_nm: '',
      shop_cc_id: '',
      shop_mst_yn: 'Y',
      shop_auto_trs_st: 'N',
      shop_stt_trs_yn: 'N',
      shop_stt_trs_st: 'N',
      shop_stt_trs_svr: 'CC1',
      shop_bsn_st: 'B',
      shop_crc_st: 'W',
      shop_stc_st: 'N',
      shop_stc_msg_st: 'N',
      shop_uc_dp_st: 'N',
      shop_rct_pbs_st: 'N',
      shop_cash_rct_st: '3',
      shop_dst_st: 'G',
      shop_tax_st: 'Y',
      shop_tax_per: 10,
      shop_tax_apl_st: 'C',
      shop_tax_dec_ist: 0,
      shop_tax_dec_ist_st: 'R',
      shop_tax_dec_bs_st: 'R',
      shop_sct_odr_ccl_yn: 'N',
      shop_sct_gds_ccl_yn: 'N',
      shop_sct_odr_st: 'N',
      shop_sct_odr_st_bs: 'Y',
      shop_sm_amt_st: 'Y',
      shop_sm_amt_st_ist: 10,
      shop_svc_yn: 'N',
      shop_svc_per: 10,
      shop_svc_st: 'D',
      shop_svc_apl_st: 'A',
      shop_tb_mv_prt_st: 'A',
      shop_crv_yn: 'N',
      shop_stt_usrid_st: 'C',
      shop_vst_1st_nm: '명',
      shop_vst_2nd_nm: '명',
      shop_vst_jc_st: 'N',
      shop_vst_jc_bsn_st: 'N',
      live_yn: 'Y',
      sort_no: (data.length + 1) * 10,
      shop_erp_if_id: '',
    };
    // 이전 행에서 다운로드 설정 복사
    if (data.length > 0) {
      const prev = data[data.length - 1];
      const dnKeys = Object.keys(prev).filter(k => k.startsWith('dn_'));
      dnKeys.forEach(k => { newRow[k] = prev[k]; });
      newRow.download_flag = prev.download_flag;
    }
    setData(prev => [...prev, newRow]);
    setSelectedIdx(data.length);
  }, [data, filters]);

  /* ── 상세 폼 필드 변경 ── */
  const handleDetailChange = useCallback((key, value) => {
    if (selectedIdx < 0) return;
    setData(prev => prev.map((r, i) =>
      i === selectedIdx ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, [selectedIdx]);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    const dirtyRows = data.filter(r => r._dirty);
    if (dirtyRows.length === 0) {
      showMsg('변경된 데이터가 없습니다.', 'warning');
      return;
    }
    // 유효성 검증 (PB ue_dw_validation)
    for (let i = 0; i < dirtyRows.length; i++) {
      const r = dirtyRows[i];
      if (!r.shop_id || !r.shop_id.trim()) {
        showMsg(`매장ID를 입력하세요.`, 'warning');
        return;
      }
      if (!r.shop_nm || !r.shop_nm.trim()) {
        showMsg(`매장명을 입력하세요.`, 'warning');
        return;
      }
    }
    // 매장ID 중복 체크 (신규 행들 간)
    const newIds = dirtyRows.filter(r => r._isNew).map(r => r.shop_id);
    const dupSet = new Set();
    for (const id of newIds) {
      if (dupSet.has(id)) {
        showMsg(`매장ID '${id}'가 중복됩니다.`, 'warning');
        return;
      }
      dupSet.add(id);
    }

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const res = await apiFetchRaw('/api/shop-cret/save', null, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ rows: dirtyRows }),
          });
          if (res) {
            showMsg(`저장 완료: ${res.saved}건`, 'success');
            doSearch();
          }
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [data, doSearch]);

  /* ── 삭제 ── */
  const doDelete = useCallback(() => {
    if (!selected) { showMsg('삭제할 매장을 선택하세요.', 'warning'); return; }
    if (selected._isNew) {
      setData(prev => prev.filter((_, i) => i !== selectedIdx));
      setSelectedIdx(prev => Math.min(prev, data.length - 2));
      return;
    }
    setConfirmDlg({
      show: true,
      type: 'error',
      message: `[${selected.shop_id}] ${selected.shop_nm}\n삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const res = await apiFetchRaw('/api/shop-cret/delete', null, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ h_id: selected.h_id, s_id: selected.s_id, shop_id: selected.shop_id }),
          });
          if (res) {
            showMsg('삭제 완료', 'success');
            doSearch();
          }
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [selected, selectedIdx, data, doSearch]);

  /* ── 버튼 핸들러 ── */
  const onButton = useCallback((btn) => {
    switch (btn) {
      case 'new':    doNew(); break;
      case 'search': doSearch(); break;
      case 'save':   doSave(); break;
      case 'delete': doDelete(); break;
      case 'close':  onClose?.(); break;
    }
  }, [doNew, doSearch, doSave, doDelete, onClose]);

  /* ── 행 클릭 ── */
  const handleRowClick = useCallback((row, idx) => {
    // filteredData에서의 idx → 원본 data에서의 idx
    const realIdx = data.findIndex(r => r._uid === filteredData[idx]?._uid);
    setSelectedIdx(realIdx >= 0 ? realIdx : idx);
  }, [data, filteredData]);

  /* ── 정렬번호 재부여 ── */
  const doReSort = useCallback(() => {
    setConfirmDlg({
      show: true,
      message: '전체 매장의 순서를 재부여하시겠습니까?',
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setData(prev => prev.map((r, i) => ({ ...r, sort_no: (i + 1) * 10, _dirty: true })));
        showMsg('순서가 재부여되었습니다.', 'success');
      },
    });
  }, []);

  /* ── 상세 패널 너비 ── */
  /* 우측 상세 패널: 남은 공간 전부 사용 */

  /* ── Select 필드 렌더 헬퍼 ── */
  const renderSelect = (label, key, options, disabled = false) => (
    <div className="detail-field">
      <label>{label}</label>
      <select value={selected?.[key] ?? ''} disabled={!selected || disabled}
        onChange={e => handleDetailChange(key, e.target.value)}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );

  /* ── Input 필드 렌더 헬퍼 ── */
  const renderInput = (label, key, opts = {}) => (
    <div className="detail-field" style={opts.style}>
      <label>{label}</label>
      <input
        type={opts.type || 'text'}
        value={selected?.[key] ?? ''}
        disabled={!selected || opts.disabled}
        readOnly={opts.readOnly}
        style={opts.inputStyle}
        onChange={e => handleDetailChange(key, opts.type === 'number' ? Number(e.target.value) : e.target.value)}
      />
    </div>
  );

  /* ── Checkbox 필드 렌더 헬퍼 ── */
  const renderCheck = (label, key) => (
    <div className="detail-field detail-field-check">
      <label>
        <input type="checkbox" checked={(selected?.[key] ?? 'N') === 'Y'}
          disabled={!selected}
          onChange={e => handleDetailChange(key, e.target.checked ? 'Y' : 'N')} />
        {label}
      </label>
    </div>
  );

  /* ── 다운로드 라디오 렌더 헬퍼 ── */
  const renderDnRadio = (label, key, opts) => {
    const options = opts || [{ value: 'N', label: '안함' }, { value: 'B', label: '본사' }, { value: 'S', label: '매장' }];
    return (
      <div className="dn-radio-field">
        <span className="dn-radio-label">{label}</span>
        <div className="dn-radio-group">
          {options.map(o => (
            <label key={o.value} className={`dn-radio-opt${(selected?.[key] ?? 'N') === o.value ? ' active' : ''}`}>
              <input type="radio" name={key} value={o.value} checked={(selected?.[key] ?? 'N') === o.value}
                disabled={!selected} onChange={() => handleDetailChange(key, o.value)} />
              {o.label}
            </label>
          ))}
        </div>
      </div>
    );
  };

  /* ── 렌더 ── */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: true, search: true, delete: true, save: true, close: true }}
          onButton={onButton}
        >
          <label className="filter-label" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <input type="checkbox" checked={liveOnly} onChange={e => setLiveOnly(e.target.checked)} />
            활성만
          </label>
          <input
            type="text" placeholder="매장명 검색" value={searchText}
            onChange={e => setSearchText(e.target.value)}
            style={{ width: 140, height: 26, fontSize: 12, padding: '0 6px', border: '1px solid #ccc', borderRadius: 3 }}
          />
          <button type="button" className="toolbar-btn" onClick={doReSort}
            style={{ fontSize: 11, padding: '2px 8px' }}>순서재부여</button>
        </PageToolbar>
      </div>

      {/* ── 메인 영역: 좌측 그리드 + 우측 상세 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', gap: 6, padding: '0 6px 6px 0' }}>
        {/* 좌측: 매장 목록 그리드 */}
        <div style={{ width: 180, flexShrink: 0, overflow: 'hidden' }}>
          <DataGrid
            columns={LIST_COLUMNS}
            data={filteredData}
            onRowClick={handleRowClick}
            selectedRow={selectedIdx >= 0 ? filteredData.findIndex(r => r._uid === data[selectedIdx]?._uid) : -1}
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
            cancelField=""
            showFooter={false}
          />
        </div>

        {/* 우측: 상세 폼 */}
        <div className="shop-detail-panel" style={{
            flex: 1, minWidth: 0, overflow: 'auto',
            background: '#f0f2f5',
            borderRadius: 10,
            boxShadow: '0 2px 8px rgba(0,0,0,.08), 0 0 0 1px rgba(0,0,0,.04)',
            padding: '10px 14px', fontSize: 12,
          }}>
            {!selected ? (
              <div style={{ color: '#9ca3af', textAlign: 'center', marginTop: 40 }}>
                좌측에서 매장을 선택하세요.
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', gap: 12, padding: '0 4px 6px', fontSize: 10, color: '#94a3b8' }}>
                  <span>본사 {selected.h_id || '-'}</span>
                  <span>브랜드 {selected.s_id || '-'}</span>
                </div>

                {/* ─── 기본 정보 ─── */}
                <DetailSection title="기본 정보" defaultOpen>
                  <div className="detail-row">
                    {renderInput('매장ID', 'shop_id', { disabled: !selected._isNew })}
                    {renderInput('매장명', 'shop_nm')}
                    {user.branch_yn === 'Y' ? renderSelect('지사', 'b_id', [{ value: '', label: '(없음)' }, ...brandList.map(b => ({ value: b.b_id, label: b.b_nm }))]) : renderInput('사업자번호', 'shop_biz_no')}
                  </div>
                  <div className="detail-row">
                    {user.branch_yn === 'Y' && renderInput('사업자번호', 'shop_biz_no')}
                    {renderInput('대표자명', 'shop_onr_nm')}
                    {renderInput('대표전화', 'shop_key_tel')}
                    {user.branch_yn !== 'Y' && renderInput('업태', 'shop_bctr')}
                  </div>
                  <div className="detail-row">
                    {user.branch_yn === 'Y' && renderInput('업태', 'shop_bctr')}
                    {renderInput('업종', 'shop_bcdt')}
                    {renderInput('매장개점일', 'shop_open_dt')}
                    {user.branch_yn !== 'Y' && renderInput('매장폐점일', 'shop_close_dt')}
                  </div>
                  {user.branch_yn === 'Y' && <div className="detail-row">
                    {renderInput('매장폐점일', 'shop_close_dt')}
                  </div>}
                  {renderInput('주소', 'shop_ads_info', { style: { gridColumn: '1 / -1' } })}
                </DetailSection>

                {/* ─── 부가 정보 ─── */}
                <DetailSection title="부가 정보">
                  <div className="detail-row">
                    {renderInput('CC ID', 'shop_cc_id')}
                    {renderInput('우편번호', 'shop_zip_id')}
                    {renderInput('순서', 'sort_no', { type: 'number' })}
                  </div>
                  <div className="detail-row">
                    {renderInput('부전화', 'shop_sub_tel')}
                    {renderInput('FAX', 'shop_fax_tel')}
                    {renderInput('e-Tax 매장명', 'etax_shop_nm')}
                  </div>
                  <div className="detail-row">
                    {renderInput('ERP 연동ID', 'shop_erp_if_id')}
                    {renderInput('발주 연동ID', 'shop_sorder_if_id')}
                    {renderInput('IF ID', 'if_id')}
                  </div>
                  <div className="detail-row">
                    {renderSelect('매장포인트유형', 'shoppt_id', [
                      { value: '', label: '(없음)' },
                      ...shopptList.map(s => ({ value: s.shoppt_id, label: s.shoppt_nm })),
                    ])}
                  </div>
                  {renderInput('메모', 'memo', { style: { gridColumn: '1 / -1' } })}
                  {renderInput('정보', 'info', { style: { gridColumn: '1 / -1' } })}
                </DetailSection>

                {/* ─── 영업 설정 ─── */}
                <DetailSection title="영업 설정">
                  <div className="detail-row">
                    {renderSelect('영업형태', 'shop_bsn_st', OPT_BSN_ST)}
                    {renderSelect('매장구분', 'shop_crc_st', OPT_CRC_ST)}
                    {renderSelect('매장유형', 'shop_st', OPT_SHOP_ST)}
                  </div>
                  <div className="detail-row">
                    {renderInput('P ID', 'p_id')}
                    {renderCheck('마스터매장', 'shop_mst_yn')}
                    {renderSelect('자동전송', 'shop_auto_trs_st', OPT_AUTO_TRS)}
                  </div>
                  <div className="detail-row">
                    {renderCheck('정산전송', 'shop_stt_trs_yn')}
                    {renderSelect('정산전송방식', 'shop_stt_trs_st', OPT_STT_TRS_ST)}
                    {renderInput('정산서버', 'shop_stt_trs_svr')}
                  </div>
                  <div className="detail-row">
                    {renderInput('정산서버코드', 'shop_stt_trs_svr_kd', { readOnly: true })}
                    {renderInput('보증금', 'shop_bs_amt', { type: 'number' })}
                    {renderInput('정산금', 'shop_stt_amt', { type: 'number' })}
                  </div>
                  <div className="detail-row">
                    {renderCheck('안정재고관리', 'shop_stbmr_st')}
                    {renderCheck('본사 일괄매장', 'shop_hq_yn')}
                    {renderInput('창고 ID', 'shop_suw_id')}
                  </div>
                  <div className="detail-row">
                    {renderSelect('재고관리방식', 'cc_stk_st', OPT_CC_STK_ST)}
                    {renderInput('SOE 우쿠 ID', 'shop_soe_uc_kd_id')}
                    {renderSelect('사용여부', 'live_yn', OPT_YN)}
                  </div>
                  <div className="detail-row">
                    {renderCheck('CC LIVE', 'cc_live_yn')}
                    {renderCheck('정산 자동생성', 'shop_stt_auto_crg')}
                  </div>
                </DetailSection>

                {/* ─── 세금/봉사료 ─── */}
                <DetailSection title="세금 / 봉사료">
                  <div className="detail-row">
                    {renderSelect('부가세방식', 'shop_tax_st', OPT_TAX_ST)}
                    {renderInput('부가세율(%)', 'shop_tax_per', { type: 'number' })}
                    {renderSelect('부가세절사', 'shop_tax_apl_st', OPT_TAX_APL_ST)}
                  </div>
                  <div className="detail-row">
                    {renderInput('절사단위', 'shop_tax_dec_ist', { type: 'number' })}
                    {renderSelect('절사단위방식', 'shop_tax_dec_ist_st', OPT_TAX_APL_ST)}
                    {renderSelect('기본단가절사', 'shop_tax_dec_bs_st', OPT_TAX_APL_ST)}
                  </div>
                  <div className="detail-row">
                    {renderCheck('봉사료', 'shop_svc_yn')}
                    {renderInput('봉사료율(%)', 'shop_svc_per', { type: 'number' })}
                    {renderSelect('봉사료기준', 'shop_svc_st', OPT_SVC_ST)}
                  </div>
                  <div className="detail-row">
                    {renderSelect('봉사료적용', 'shop_svc_apl_st', OPT_SVC_APL_ST)}
                  </div>
                </DetailSection>

                {/* ─── POS 설정 ─── */}
                <DetailSection title="POS 설정">
                  <div className="detail-row">
                    {renderSelect('할인방식', 'shop_dst_st', OPT_DST_ST)}
                    {renderCheck('재고관리', 'shop_stc_st')}
                    {renderSelect('재고초과메시지', 'shop_stc_msg_st', OPT_STC_MSG_ST)}
                  </div>
                  <div className="detail-row">
                    {renderCheck('단가표시', 'shop_uc_dp_st')}
                    {renderSelect('영수증 발행', 'shop_rct_pbs_st', OPT_RCT_PBS_ST)}
                    {renderSelect('현금영수증', 'shop_cash_rct_st', OPT_CASH_RCT_ST)}
                  </div>
                  <div className="detail-row">
                    {renderCheck('주문취소허용', 'shop_sct_odr_ccl_yn')}
                    {renderCheck('상품취소허용', 'shop_sct_gds_ccl_yn')}
                    {renderCheck('할인적용', 'shop_sct_dst_apl_yn')}
                  </div>
                  <div className="detail-row">
                    {renderCheck('정산적용', 'shop_sct_stt_apl_yn')}
                    {renderSelect('자동발급', 'shop_sct_odr_st', OPT_SCT_ODR_ST)}
                    {renderSelect('발급기준', 'shop_sct_odr_st_bs', OPT_SCT_ODR_ST_BS)}
                  </div>
                  <div className="detail-row">
                    {renderSelect('소액처리', 'shop_sm_amt_st', OPT_SM_AMT_ST)}
                    {renderSelect('소액단위', 'shop_sm_amt_st_ist', OPT_SM_AMT_IST)}
                    {renderSelect('테이블이동출력', 'shop_tb_mv_prt_st', OPT_TB_MV_PRT_ST)}
                  </div>
                  <div className="detail-row">
                    {renderCheck('예약관리', 'shop_crv_yn')}
                    {renderSelect('정산사원설정', 'shop_stt_usrid_st', OPT_STT_USRID_ST)}
                    {renderCheck('카드단말체크', 'shop_tml_card_chk_st')}
                  </div>
                  <div className="detail-row">
                    {renderInput('방문1 명칭', 'shop_vst_1st_nm')}
                    {renderInput('방문2 명칭', 'shop_vst_2nd_nm')}
                    {renderSelect('적립방식', 'shop_vst_jc_st', OPT_VST_JC_ST)}
                  </div>
                  <div className="detail-row">
                    {renderSelect('적립영업기준', 'shop_vst_jc_bsn_st', OPT_VST_JC_BSN_ST)}
                    {renderSelect('현금관리', 'shop_cash_mng_st', OPT_CASH_MNG_ST)}
                    {renderCheck('주문종료번호출력', 'shop_odr_end_no_prt_yn')}
                  </div>
                  <div className="detail-row">
                    {renderSelect('선불방식', 'shop_ppc_st', OPT_PPC_ST)}
                    {renderSelect('선불충전방식', 'shop_ppc_crg_st', OPT_PPC_CRG_ST)}
                    {renderInput('선불추가율(%)', 'shop_ppc_m_add_per', { type: 'number' })}
                  </div>
                  <div className="detail-row">
                    {renderSelect('상품레포트', 'goods_report_st', OPT_GOODS_REPORT)}
                    {renderCheck('CC 재고 강제', 'shop_cc_stock_force_yn')}
                    {renderCheck('프로모션', 'shop_promotion_yn')}
                  </div>
                </DetailSection>

                {/* ─── 다운로드 설정 ─── */}
                <DetailSection title="다운로드 설정">
                  <div className="dn-radio-grid">
                    {renderDnRadio('다운플래그', 'download_flag')}
                    {renderDnRadio('상품대분류', 'dn_goods_higher')}
                    {renderDnRadio('상품중분류', 'dn_goods_major')}
                    {renderDnRadio('상품소분류', 'dn_goods_minor')}
                    {renderDnRadio('상품', 'dn_goods')}
                    {renderDnRadio('상품변환', 'dn_goods_transform')}
                    {renderDnRadio('매장', 'dn_shop')}
                    {renderDnRadio('상품권', 'dn_voucher')}
                    {renderDnRadio('할인소분류', 'dn_discount_minor')}
                    {renderDnRadio('할인', 'dn_discount')}
                    {renderDnRadio('할인상품', 'dn_discount_goods')}
                    {renderDnRadio('인쇄양식', 'dn_print_form')}
                    {renderDnRadio('고객사용형태', 'dn_customer_use_style')}
                    {renderDnRadio('사원스케줄', 'dn_suser_schedule')}
                    {renderDnRadio('사원소분류', 'dn_suser_minor')}
                    {renderDnRadio('구성품', 'dn_component')}
                    {renderDnRadio('POS', 'dn_pos', [{ value: 'N', label: '안함' }, { value: 'Y', label: '매장' }])}
                    {renderDnRadio('프린터상품', 'dn_pos_printer_gd')}
                    {renderDnRadio('특수소분류', 'dn_goods_special_minor')}
                    {renderDnRadio('특수상품', 'dn_goods_special')}
                    {renderDnRadio('재고조정', 'dn_stock_adjust')}
                    {renderDnRadio('파일', 'dn_file')}
                    {renderDnRadio('거래처', 'dn_trader')}
                    {renderDnRadio('배달선불소분류', 'dn_del_pps_minor')}
                  </div>
                </DetailSection>

                {/* ─── 기타 설정 ─── */}
                <DetailSection title="기타 설정">
                  <div className="detail-row">
                    {renderCheck('모바일 조회', 'mobile_rtv_yn')}
                    {renderCheck('선불온라인', 'ppce_oln_use_yn')}
                    {renderCheck('단말사용', 'tml_use_yn')}
                  </div>
                  <div className="detail-row">
                    {renderCheck('태블릿', 'tablet_use_yn')}
                    {renderCheck('CS백업', 'shop_cs_backup_yn')}
                    {renderCheck('식권매장', 'cs_tick_mng_shop_yn')}
                  </div>
                  <div className="detail-row">
                    {renderCheck('식권메모', 'cs_tick_mng_memo_yn')}
                    {renderCheck('하이오더', 'highorder_use_yn')}
                  </div>
                  {renderInput('하이오더 콜백URL', 'highorder_callback_url', { style: { gridColumn: '1 / -1' } })}
                </DetailSection>

                {/* ─── 등록/수정 정보 ─── */}
                <div style={{ display: 'flex', gap: 16, padding: '8px 4px 4px', fontSize: 10, color: '#94a3b8' }}>
                  <span>등록: {selected.cret_usrid || '-'} ({selected.cret_dt ? String(selected.cret_dt).slice(0, 16).replace('T', ' ') : '-'})</span>
                  <span>수정: {selected.mod_usrid || '-'} ({selected.mod_dt ? String(selected.mod_dt).slice(0, 16).replace('T', ' ') : '-'})</span>
                </div>
              </>
            )}
          </div>
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />

      <style>{`
        .shop-detail-panel .detail-section {
          background: #fff;
          border-radius: 8px;
          margin-bottom: 10px;
          box-shadow: 0 1px 3px rgba(0,0,0,.06), 0 0 0 1px rgba(0,0,0,.04);
          overflow: hidden;
        }
        .shop-detail-panel .detail-section-hdr {
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 8px 12px;
          background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
          border-bottom: 1px solid #e2e8f0;
          font-weight: 700;
          font-size: 12px;
          color: #1e293b;
          user-select: none;
          letter-spacing: -0.3px;
        }
        .shop-detail-panel .detail-section-hdr:hover {
          background: linear-gradient(135deg, #f1f5f9 0%, #e2e8f0 100%);
        }
        .shop-detail-panel .detail-section-hdr .hdr-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 20px; height: 20px;
          border-radius: 5px;
          background: #3b82f6;
          color: #fff;
          font-size: 10px;
          flex-shrink: 0;
        }
        .shop-detail-panel .detail-section-hdr .hdr-arrow {
          margin-left: auto;
          font-size: 9px;
          color: #94a3b8;
          transition: transform .15s;
        }
        .shop-detail-panel .detail-section-body {
          padding: 10px 12px 6px;
        }
        .shop-detail-panel .detail-field {
          display: flex; flex-direction: column; gap: 2px; margin-bottom: 6px;
        }
        .shop-detail-panel .detail-field > label {
          font-size: 10px; color: #64748b; font-weight: 600; white-space: nowrap;
          text-transform: uppercase; letter-spacing: 0.3px;
        }
        .shop-detail-panel .detail-field input,
        .shop-detail-panel .detail-field select {
          height: 28px; font-size: 12px;
          border: 1px solid #e2e8f0; border-radius: 6px;
          padding: 0 8px; background: #fff; width: 100%; box-sizing: border-box;
          transition: border-color .15s, box-shadow .15s;
          color: #1e293b;
        }
        .shop-detail-panel .detail-field input:focus,
        .shop-detail-panel .detail-field select:focus {
          outline: none;
          border-color: #3b82f6;
          box-shadow: 0 0 0 3px rgba(59,130,246,.12);
        }
        .shop-detail-panel .detail-field input:read-only {
          background: #f8fafc; color: #64748b; border-color: #f1f5f9;
        }
        .shop-detail-panel .detail-field input:disabled,
        .shop-detail-panel .detail-field select:disabled {
          background: #f8fafc; color: #94a3b8; border-color: #f1f5f9;
        }
        .shop-detail-panel .detail-field-check {
          display: flex; align-items: center; min-height: 28px; margin-top: auto;
        }
        .shop-detail-panel .detail-field-check label {
          display: flex; align-items: center; gap: 6px; font-size: 12px;
          cursor: pointer; color: #334155; font-weight: 500;
          padding: 4px 8px; border-radius: 6px;
          transition: background .15s;
        }
        .shop-detail-panel .detail-field-check label:hover {
          background: #f1f5f9;
        }
        .shop-detail-panel .detail-field-check input[type="checkbox"] {
          width: 15px; height: 15px; accent-color: #3b82f6; border-radius: 3px;
        }
        .shop-detail-panel .detail-row {
          display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px;
        }
        /* ── 다운로드 라디오 ── */
        .shop-detail-panel .dn-radio-grid {
          display: grid; grid-template-columns: repeat(2, 1fr); gap: 4px 12px;
        }
        .shop-detail-panel .dn-radio-field {
          display: flex; align-items: center; gap: 6px; padding: 3px 0;
        }
        .shop-detail-panel .dn-radio-label {
          font-size: 11px; color: #475569; font-weight: 500;
          min-width: 80px; flex-shrink: 0;
        }
        .shop-detail-panel .dn-radio-group {
          display: flex; gap: 2px;
        }
        .shop-detail-panel .dn-radio-opt {
          display: flex; align-items: center; gap: 2px;
          font-size: 11px; color: #64748b; cursor: pointer;
          padding: 2px 7px; border-radius: 4px;
          transition: background .12s, color .12s;
        }
        .shop-detail-panel .dn-radio-opt:hover { background: #f1f5f9; }
        .shop-detail-panel .dn-radio-opt.active {
          background: #eff6ff; color: #2563eb; font-weight: 600;
        }
        .shop-detail-panel .dn-radio-opt input[type="radio"] {
          width: 12px; height: 12px; accent-color: #3b82f6; margin: 0;
        }
      `}</style>
    </div>
  );
}


/* ── 섹션별 아이콘 매핑 ── */
const SECTION_ICONS = {
  '기본 정보': 'S',
  '부가 정보': '+',
  '영업 설정': 'B',
  '세금 / 봉사료': 'T',
  'POS 설정': 'P',
  '다운로드 설정': 'D',
  '기타 설정': 'E',
  '등록/수정 정보': 'H',
};
const SECTION_COLORS = {
  '기본 정보': '#3b82f6',
  '부가 정보': '#8b5cf6',
  '영업 설정': '#10b981',
  '세금 / 봉사료': '#f59e0b',
  'POS 설정': '#ef4444',
  '다운로드 설정': '#06b6d4',
  '기타 설정': '#6366f1',
  '등록/수정 정보': '#64748b',
};

/* ── 접이식 섹션 컴포넌트 ── */
function DetailSection({ title, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  const color = SECTION_COLORS[title] || '#3b82f6';
  return (
    <div className="detail-section">
      <div className="detail-section-hdr" onClick={() => setOpen(p => !p)}>
        <span className="hdr-icon" style={{ background: color }}>
          {SECTION_ICONS[title] || '#'}
        </span>
        {title}
        <span className="hdr-arrow" style={{ transform: open ? 'rotate(180deg)' : 'rotate(0)' }}>▼</span>
      </div>
      {open && (
        <div className="detail-section-body">
          {children}
        </div>
      )}
    </div>
  );
}
