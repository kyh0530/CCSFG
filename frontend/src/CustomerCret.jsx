/**
 * 고객 관리 등록 (CustomerCret.jsx)
 * PB w_customer_cret / d_customer_cret 변환
 *
 * 개인정보 보호 설계 적용 (docs/고객관리_개인정보보호_설계.md):
 *  - 화면 접근: ccu_st in('A','P','H') (메뉴 필터 + 백엔드 403 이중 방어)
 *  - 기본 "보기 모드": 백엔드 마스킹된 값을 읽기 전용으로 표시
 *  - "편집 모드"(원본): 권한자(A/H/매장관리자)만 토글 → 원본 재조회 후 편집/저장 가능
 *    → 마스킹 값을 저장하는 사고를 구조적으로 차단
 *  - 이식 제외: 주민/사업자번호·계좌번호는 화면에 없음
 *  - 마스킹 제외(노출): 멤버십 카드번호, 생년월일, 성별, 결혼, 기념일
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import { apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_customer_cret';

const dtFmt = (v) => (v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '');
const dateFmt = (v) => (v ? String(v).slice(0, 10) : '');

const selectStyle = { height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 4px', maxWidth: 150 };

/* ── 컬럼 정의 (d_customer_cret visible=1 기준, 민감 컬럼 제외) ──
 * edit:true = 편집 모드에서 편집 가능. 마스킹 대상은 보기 모드에서 서버가 *** 처리.
 */
const BASE_COLUMNS = [
  { key: 'cs_id',          label: 'ID',        width: 80 },
  { key: 'cs_nm',          label: '고객명',     width: 90,  edit: true },
  { key: 'csmr_id',        label: '분류',       width: 110, type: 'select', edit: true, _dddw: true },
  { key: 'cs_card_nb',     label: '카드번호',    width: 120, edit: true },   // 멤버십 → 노출
  { key: 'cs_mst_tel',     label: '전화번호',    width: 120, edit: true },   // 마스킹
  { key: 'live_yn',        label: '사용',       width: 48,  align: 'center', type: 'checkbox', edit: true },
  { key: 'cs_sex',         label: '성별',       width: 52,  type: 'select', edit: true,
    options: [{ value: 'M', label: '남' }, { value: 'F', label: '여' }] },
  { key: 'cs_mail_id',     label: 'e메일',      width: 160, edit: true },   // 마스킹
  { key: 'cs_mail_rcv_yn', label: '메일',       width: 44,  align: 'center', type: 'checkbox', edit: true },
  { key: 'cs_sms_rcv_yn',  label: '문자',       width: 44,  align: 'center', type: 'checkbox', edit: true },
  { key: 'cs_info_rcv_yn', label: '개인정보',    width: 56,  align: 'center', type: 'checkbox', edit: true },
  { key: 'cs_bir_yr',      label: '생년',       width: 52,  edit: true },   // 노출
  { key: 'cs_bir_md',      label: '월일',       width: 50,  edit: true },   // 노출
  { key: 'cs_bir_sl',      label: '양/음',      width: 56,  type: 'select', edit: true,
    options: [{ value: 'S', label: '양력' }, { value: 'L', label: '음력' }] },
  { key: 'cs_mry_yn',      label: '결혼',       width: 44,  align: 'center', type: 'checkbox', edit: true },
  { key: 'cs_1st_anr_yr',  label: '기념연도',    width: 70,  edit: true },
  { key: 'cs_1st_tel',     label: '전화1',      width: 110, edit: true },   // 마스킹
  { key: 'cs_2nd_tel',     label: '전화2',      width: 110, edit: true },   // 마스킹
  { key: 'cs_postcode',    label: '우편번호',    width: 70,  edit: true },   // 마스킹
  { key: 'cs_1st_ads_info', label: '주소',      width: 180, edit: true },   // 마스킹
  { key: 'cs_etc_ads_info', label: '세부주소',   width: 160, edit: true },   // 마스킹
  { key: 'cs_note',        label: '특기사항',    width: 140, edit: true },   // 마스킹
  { key: 'memo',           label: 'Memo',      width: 140, edit: true },   // 마스킹
  { key: 'cs_noadd_pnt_yn', label: '적립없음',   width: 56,  align: 'center', type: 'checkbox', edit: true },
  { key: 'cs_shop_tick_amt', label: '미/선수금', width: 90,  type: 'num', noSum: true },
  { key: 'cs_bsn_amt',     label: '총매출',     width: 100, type: 'num' },
  { key: 'cs_vst_cnt',     label: '방문수',     width: 60,  type: 'num', noSum: true },
  { key: 'cs_vst_dt',      label: '마지막방문',  width: 110, align: 'center', format: dateFmt },
  { key: 'cs_add_pnt',     label: '적립P',      width: 70,  type: 'num' },
  { key: 'cs_use_pnt',     label: '사용P',      width: 70,  type: 'num' },
  { key: 'cs_avb_pnt',     label: '가용P',      width: 70,  type: 'num' },
  { key: 'cs_bsn_fm_dt',   label: '가입일자',    width: 110, align: 'center', format: dateFmt },
  { key: 'cret_usrid',     label: '등록ID',     width: 80 },
  { key: 'cret_dt',        label: '등록일',     width: 130, align: 'center', format: dtFmt },
  { key: 'mod_usrid',      label: '수정ID',     width: 80 },
  { key: 'mod_dt',         label: '수정일',     width: 130, align: 'center', format: dtFmt },
];

const toggleBtnStyle = (on) => ({
  height: 26, fontSize: 12, fontWeight: 700, cursor: 'pointer', padding: '0 10px',
  border: `1px solid ${on ? '#1976d2' : '#ccc'}`, borderRadius: 4,
  background: on ? '#e3f2fd' : '#fff', color: on ? '#1976d2' : '#555',
});

const CustomerCret = ({ user, onClose }) => {
  // 원본(언마스킹) 열람·편집 권한: 전체관리자(A)/본사(H)/매장관리자
  const canUnmask = user?.ccu_st === 'A' || user?.ccu_st === 'H' || user?.shop_admin_yn === 'Y';

  const searchCtrlRef = useRef(null);
  const optCtrlRef = useRef(null);
  const saveCtrlRef = useRef(null);
  const uidRef = useRef(0);
  const dataRef = useRef([]);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [csmrId, setCsmrId] = useState('');
  const [status, setStatus] = useState('A');   // A=전체 / Y=가입 / N=탈퇴
  const [kwNm, setKwNm] = useState('');
  const [kwTel, setKwTel] = useState('');
  const [kwId, setKwId] = useState('');
  const [useDate, setUseDate] = useState(false);
  const [dates, setDates] = useState(getDefaultDates());

  const [data, setData] = useState([]);
  const [minorOptions, setMinorOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(-1);

  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  useEffect(() => () => {
    searchCtrlRef.current?.abort();
    optCtrlRef.current?.abort();
    saveCtrlRef.current?.abort();
  }, []);

  dataRef.current = data;

  const withUid = (rows) => (rows || []).map(r => ({ ...r, _uid: ++uidRef.current }));

  /* ── 분류 드롭다운 로드 (브랜드/매장 변경 시) ── */
  useEffect(() => {
    if (!filters.s_id) { setMinorOptions([]); return; }
    optCtrlRef.current?.abort();
    const ctrl = new AbortController();
    optCtrlRef.current = ctrl;
    (async () => {
      try {
        const d = await apiFetchRaw('/api/customer-cret/minor-options',
          { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL' },
          { signal: ctrl.signal });
        setMinorOptions(d || []);
      } catch (e) {
        if (e.name === 'AbortError') return;
        setMinorOptions([]);
      }
    })();
  }, [filters.h_id, filters.s_id, filters.shop_id]);

  /* ── 조회 ── */
  const doSearch = async (modeOverride) => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    const mode = modeOverride !== undefined ? modeOverride : editMode;
    const shopId = filters.shop_id || 'ALL';
    if (shopId === 'ALL' && !(kwNm || kwTel || kwId)) {
      showMsg('전체 매장 조회 시 고객명/전화/고객ID 중 하나 이상을 입력하세요.', 'warning');
      return;
    }

    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;

    const params = {
      h_id: filters.h_id, s_id: filters.s_id, shop_id: shopId,
      csmr_id: csmrId, status,
      kw_nm: kwNm, kw_tel: kwTel, kw_id: kwId,
      fm_dt: useDate ? dates.fromDate : '', to_dt: useDate ? dates.toDate : '',
      unmask: mode ? 'Y' : 'N',
    };

    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/customer-cret/list', params, { signal: ctrl.signal });
      setData(withUid(d.rows));
      setEditMode(!!d.unmasked);
      setSelectedIdx(-1);
      setSearched(true);
      if (d.truncated) {
        showMsg(`결과가 많아 ${d.max_rows}건만 표시합니다. 검색 조건을 좁혀주세요.`, 'warning');
      }
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 보기/편집(원본) 모드 토글 ── */
  const toggleEdit = () => {
    if (!canUnmask) return;
    const next = !editMode;
    if (searched) doSearch(next);
    else setEditMode(next);
  };

  /* ── 신규 행 (편집 모드 + 특정 매장) ── */
  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') {
      showMsg('신규 등록은 매장을 선택하세요.', 'warning'); return;
    }
    setData(prev => [{
      _uid: ++uidRef.current, _isNew: true, _dirty: true,
      h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
      cs_id: '', cs_nm: '', csmr_id: '', cs_card_nb: '',
      cs_mst_tel: '', cs_1st_tel: '', cs_2nd_tel: '',
      cs_mail_id: '', cs_mail_rcv_yn: 'N', cs_sms_rcv_yn: 'N', cs_info_rcv_yn: 'N',
      cs_sex: 'F', cs_bir_yr: '', cs_bir_md: '', cs_bir_sl: 'S', cs_mry_yn: 'N',
      cs_1st_anr_yr: '', cs_1st_anr_md: '',
      cs_postcode: '', cs_1st_ads_info: '', cs_etc_ads_info: '',
      cs_note: '', memo: '', live_yn: 'Y', cs_noadd_pnt_yn: 'N',
      cs_shop_tick_amt: 0, cs_bsn_amt: 0, cs_vst_cnt: 0,
      cs_add_pnt: 0, cs_use_pnt: 0, cs_avb_pnt: 0,
    }, ...prev]);
    setSelectedIdx(0);
  };

  /* ── 삭제: 미저장 신규 행만 로컬 제거 (기존 고객은 탈퇴 처리로 안내, PB 동일) ── */
  const doDelete = () => {
    const filtered = dataRef.current || [];
    if (selectedIdx < 0 || selectedIdx >= filtered.length) {
      showMsg('삭제할 행을 선택하세요.', 'warning'); return;
    }
    const target = filtered[selectedIdx];
    if (target._isNew) {
      setData(prev => prev.filter(r => r._uid !== target._uid));
      setSelectedIdx(-1);
      return;
    }
    showMsg("기존 고객은 삭제할 수 없습니다. 탈퇴 처리하려면 '사용' 체크를 해제하고 저장하세요.", 'warning');
  };

  /* ── 저장: _isNew/_dirty 행 → 현재 매장에 저장 ── */
  const doSave = () => {
    const dirty = data.filter(r => r._isNew || r._dirty);
    if (dirty.length === 0) { showMsg('저장할 데이터가 없습니다.', 'warning'); return; }

    const noName = dirty.find(r => !(r.cs_nm || '').trim());
    if (noName) { showMsg('고객명이 입력되지 않은 항목이 있습니다.', 'warning'); return; }

    const hasNew = dirty.some(r => r._isNew);
    if (hasNew && (!filters.shop_id || filters.shop_id === 'ALL')) {
      showMsg('신규 등록은 매장을 선택하세요.', 'warning'); return;
    }

    setConfirmDlg({
      show: true,
      message: `${dirty.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        saveCtrlRef.current?.abort();
        const ctrl = new AbortController();
        saveCtrlRef.current = ctrl;
        setLoading(true);
        try {
          const qs = `h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id || 'ALL')}`;
          const res = await apiFetchRaw(`/api/customer-cret/save?${qs}`, null, {
            method: 'POST', body: JSON.stringify({ rows: dirty }), signal: ctrl.signal,
          });
          showMsg(`저장 완료: ${res.saved}건`, 'success');
          doSearch(editMode);
        } catch (e) {
          if (e.name === 'AbortError') return;
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  const onButton = (action) => {
    if (action === 'new') doNew();
    if (action === 'search') doSearch();
    if (action === 'delete') doDelete();
    if (action === 'save') doSave();
    if (action === 'close') onClose?.();
  };

  /* ── 셀 변경: _uid로 원본 매칭 (§14) ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = dataRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData(prev => prev.map(r => r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r));
  }, []);

  /* ── 셀 더블클릭: checkbox/select → 해당 행~끝까지 일괄 (PB doubleclicked) ── */
  const handleCellDblClick = useCallback((row, rowIdx, col) => {
    if (!editMode) return;
    if (col.type !== 'checkbox' && col.type !== 'select') return;
    const value = row[col.key];
    setConfirmDlg({
      show: true,
      message: `[${col.label}] 컬럼을\n${rowIdx + 1}행부터 마지막 행까지\n동일 값으로 설정하시겠습니까?`,
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        const filtered = dataRef.current;
        const uids = new Set();
        for (let i = rowIdx; i < filtered.length; i++) uids.add(filtered[i]._uid);
        setData(prev => prev.map(r => uids.has(r._uid) ? { ...r, [col.key]: value, _dirty: true } : r));
      },
    });
  }, [editMode]);

  /* ── 상단 브랜드/매장 변경 시 자동 조회 (특정 매장일 때만, PB itemchanged) ── */
  const prevKeyRef = useRef('');
  useEffect(() => {
    const key = `${filters.s_id}|${filters.shop_id}`;
    if (prevKeyRef.current === key) return;
    prevKeyRef.current = key;
    if (!filters.s_id) return;
    if (filters.shop_id && filters.shop_id !== 'ALL') doSearch();
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 컬럼: 편집 모드 토글 + 분류 드롭다운 옵션 주입 ── */
  const columns = useMemo(() => {
    const opts = minorOptions.map(m => ({ value: m.csmr_id, label: m.csmr_nm }));
    return BASE_COLUMNS.map(col => {
      const c = { ...col, editable: editMode && !!col.edit };
      if (col._dddw && col.key === 'csmr_id') c.options = opts;
      return c;
    });
  }, [editMode, minorOptions]);

  const onEnter = (e) => { if (e.key === 'Enter') doSearch(); };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative', background: '#fff' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: editMode, search: true, delete: editMode, save: editMode, close: true }}
          onButton={onButton}
        >
          {/* 분류 */}
          <label className="filter-label">분류</label>
          <select value={csmrId} onChange={e => setCsmrId(e.target.value)} style={selectStyle}>
            <option value="">전체</option>
            {minorOptions.map(m => <option key={m.csmr_id} value={m.csmr_id}>{m.csmr_nm}</option>)}
          </select>

          {/* 상태 */}
          <div className="toolbar-radio-group">
            <label><input type="radio" name="cstatus" checked={status === 'A'} onChange={() => setStatus('A')} /><span>전체</span></label>
            <label><input type="radio" name="cstatus" checked={status === 'Y'} onChange={() => setStatus('Y')} /><span>가입</span></label>
            <label><input type="radio" name="cstatus" checked={status === 'N'} onChange={() => setStatus('N')} /><span>탈퇴</span></label>
          </div>

          {/* 검색어 */}
          <ClearableInput value={kwNm} onChange={e => setKwNm(e.target.value)} onClear={() => setKwNm('')}
            placeholder="고객명" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 100 }} onKeyDown={onEnter} />
          <ClearableInput value={kwTel} onChange={e => setKwTel(e.target.value)} onClear={() => setKwTel('')}
            placeholder="전화번호" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 120 }} onKeyDown={onEnter} />
          <ClearableInput value={kwId} onChange={e => setKwId(e.target.value)} onClear={() => setKwId('')}
            placeholder="고객ID" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 100 }} onKeyDown={onEnter} />

          {/* 가입일 */}
          <label className="filter-label" style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
            <input type="checkbox" checked={useDate} onChange={e => setUseDate(e.target.checked)} />가입일
          </label>
          {useDate && (
            <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="" />
          )}

          {/* 보기/편집 토글 (권한자만) */}
          {canUnmask && (
            <button type="button" onClick={toggleEdit} style={toggleBtnStyle(editMode)}
              title="원본(편집) 모드와 마스킹(보기) 모드를 전환합니다.">
              {editMode ? '🔓 편집(원본)' : '🔒 보기(마스킹)'}
            </button>
          )}
        </PageToolbar>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID} gridId="dw_1" columns={columns}
          data={data}
          onCellChange={editMode ? handleCellChange : undefined}
          onCellDblClick={handleCellDblClick}
          onRowClick={(row, idx) => setSelectedIdx(idx)}
          excelName="고객목록"
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default CustomerCret;
