/**
 * SuserWorkRtv – 근무일지 조회/수정 (m_suser_work_rtv)
 *
 * 직원 출퇴근 기록 조회 및 지각/조퇴/결근/메모 수정, 신규 수동 등록, 삭제 기능
 *
 * 매장 미선택(ALL) 시 브랜드 전체 매장(본사) 조회. 이때 매장명 컬럼으로 구분하고
 * 수정/삭제는 행의 SHOP_ID 기준으로 처리한다. 신규 등록만 매장 지정 필수.
 */
import { useState, useCallback, useRef, useMemo, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import './page-common.css';

const MENU_ID = 'm_suser_work_rtv';

const COLUMNS = [
  { key: 'SHOP_NM', label: '매장명', width: 110 },
  { key: 'SUSER_NM', label: '직원명', width: 80 },
  { key: 'SUSERMR_NM', label: '직원분류', width: 100 },
  { key: 'SUW_DT', label: '근무일', width: 90, dateFmt: 'YYYY-MM-DD' },
  { key: 'SUW_FM_TM', label: '출근', width: 70,
    format: v => v ? v.substring(11, 16) : '' },
  { key: 'SUW_TO_TM', label: '퇴근', width: 70,
    format: v => v ? v.substring(11, 16) : '근무중' },
  { key: 'SUW_TOT_TM', label: '총시간(분)', width: 80, type: 'num' },
  /* ── 잔업·야간·지각·조퇴: 현재 운영에서 쓰지 않아 숨김 ──
     니즈 생기면 아래 블록 주석만 해제하면 복구된다.
     (백엔드 fetch_work_list가 계속 내려주는 값이라 서버 수정·재시작 불필요)
  { key: 'SUW_OT_TM',    label: '잔업(분)', width: 70, type: 'num' },
  { key: 'SUW_NIGHT_TM', label: '야간(분)', width: 70, type: 'num' },
  { key: 'SUW_LTE_YN', label: '지각', width: 50, type: 'select', editable: true,
    options: [{ value: 'Y', label: 'Y' }, { value: 'N', label: 'N' }, { value: '', label: '' }] },
  { key: 'SUW_LTE_MM', label: '지각(분)', width: 70, type: 'num' },
  { key: 'SUW_LVE_YN', label: '조퇴', width: 50, type: 'select', editable: true,
    options: [{ value: 'Y', label: 'Y' }, { value: 'N', label: 'N' }, { value: '', label: '' }] },
  { key: 'SUW_LVE_MM', label: '조퇴(분)', width: 70, type: 'num' },
  */
  { key: 'SUW_ABS_YN', label: '결근', width: 50, type: 'select', editable: true,
    options: [{ value: 'Y', label: 'Y' }, { value: 'N', label: 'N' }, { value: '', label: '' }] },
  { key: 'MEMO', label: '메모', width: 150, editable: true },
  /* ── 모바일 출퇴근 위치·기기 정보 (읽기전용, 시스템 기록) ──
     기기 컬럼은 "<지문해시>|<User-Agent>" 형식. 그리드는 말줄임되어 지문해시가
     우선 보이고, 엑셀에는 User-Agent까지 전체가 담겨 대리출석 색출에 활용. */
  { key: 'SUW_FM_DIST', label: '출근거리(m)', width: 80, type: 'num', noSum: true },
  { key: 'SUW_FM_ACC', label: '출근GPS오차(m)', width: 95, type: 'num', noSum: true },
  { key: 'SUW_FM_DEV', label: '출근기기', width: 120 },
  { key: 'SUW_TO_DIST', label: '퇴근거리(m)', width: 80, type: 'num', noSum: true },
  { key: 'SUW_TO_ACC', label: '퇴근GPS오차(m)', width: 95, type: 'num', noSum: true },
  { key: 'SUW_TO_DEV', label: '퇴근기기', width: 120 },
];

const selectStyle = { height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 4px', minWidth: 100 };

/* staff-list 응답 키 대소문자 방어 (SUSER_ID / suser_id 둘 다 대응) */
const pick = (o, key) => o?.[key.toUpperCase()] ?? o?.[key.toLowerCase()] ?? '';

const SuserWorkRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const staffCtrlRef = useRef(null);

  /* ── 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [staffList, setStaffList] = useState([]);
  const [minorList, setMinorList] = useState([]);   // 직원분류(근태분류) 목록
  const [selMinor, setSelMinor] = useState('');     // 선택 직원분류 (SUSERMR_EMP_ID)
  const [selSuser, setSelSuser] = useState('');
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [selectedRow, setSelectedRow] = useState(null);
  const uidRef = useRef(0);
  const isAllShops = !filters.shop_id || filters.shop_id === 'ALL';

  // 다이얼로그
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: 'confirm', onOk: null });

  useEffect(() => { return () => { staffCtrlRef.current?.abort(); }; }, []);

  /* ── 조건 드롭다운 목록 로드 (직원 + 직원분류) — 병렬이므로 apiFetchRaw ── */
  const loadOptions = useCallback(async (h_id, s_id, shop_id) => {
    if (!s_id) { setStaffList([]); setMinorList([]); return; }
    staffCtrlRef.current?.abort();
    const ctrl = new AbortController();
    staffCtrlRef.current = ctrl;
    const params = { h_id, s_id, shop_id: shop_id || 'ALL' };
    const opts = { signal: ctrl.signal };
    try {
      const [staff, minors] = await Promise.all([
        apiFetchRaw('/api/suser/staff-list', params, opts),
        apiFetchRaw('/api/suser/minor-list', { ...params, st: 'E' }, opts),
      ]);
      setStaffList(staff || []);
      setMinorList(minors || []);
    } catch (e) {
      if (e.name !== 'AbortError') { setStaffList([]); setMinorList([]); }
    }
  }, []);

  // 브랜드/매장 변경 시 조건 목록 재로드
  useEffect(() => {
    if (filters.s_id) {
      loadOptions(filters.h_id, filters.s_id, filters.shop_id);
      setSelMinor('');
      setSelSuser('');
    }
  }, [filters.h_id, filters.s_id, filters.shop_id, loadOptions]);

  /* ── 직원 드롭다운: 선택한 직원분류로 후보 축소 ── */
  const staffOptions = useMemo(() => (
    selMinor
      ? staffList.filter(s => pick(s, 'susermr_emp_id') === selMinor)
      : staffList
  ), [staffList, selMinor]);

  /* ── 조회 (매장 미선택=ALL이면 브랜드 전체 매장 조회) ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!dates.fromDate || !dates.toDate) { showMsg('기간을 선택하세요.', 'warning'); return; }

    // selSuser는 "매장|직원" 복합키 (매장별 SUSER_ID 중복 방지)
    const [selShop, selUser] = selSuser ? selSuser.split('|') : ['', ''];

    setLoading(true);
    setSearched(true);
    try {
      const result = await apiFetch('/api/suser-work/list', {
        h_id: filters.h_id,
        s_id: filters.s_id,
        shop_id: filters.shop_id || 'ALL',
        from_dt: dates.fromDate,
        to_dt: dates.toDate,
        suser_id: selUser || '',
        suser_shop_id: selShop || '',
        susermr_emp_id: selMinor || '',
      });
      if (!result) return;
      const rows = Array.isArray(result) ? result : (result.data ?? []);
      setData(rows.map(r => ({ ...r, _uid: ++uidRef.current })));
      setSelectedRow(null);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, selSuser, selMinor, apiFetch]);

  /* ── filteredRef + 셀 변경 (CRUD _uid 패턴) ── */
  const filteredRef = useRef(data);
  filteredRef.current = data;

  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, []);

  /* ── 셀 더블클릭: select 컬럼 일괄 적용 (PB doubleclicked) ── */
  const handleCellDblClick = useCallback((row, rowIdx, col) => {
    if (col.type !== 'select') return;
    const value = row[col.key];
    const label = col.label || col.key;
    setConfirmDlg({
      show: true,
      message: `[${label}] 컬럼을\n${rowIdx + 1}행부터 마지막 행까지\n동일 값으로 설정하시겠습니까?`,
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        const currentData = filteredRef.current;
        const targetUids = new Set();
        for (let i = rowIdx; i < currentData.length; i++) targetUids.add(currentData[i]._uid);
        setData(prev => prev.map(r =>
          targetUids.has(r._uid) ? { ...r, [col.key]: value, _dirty: true } : r
        ));
      },
    });
  }, []);

  /* ── 행 클릭 ── */
  const handleRowClick = useCallback((row) => {
    setSelectedRow(row);
  }, []);

  /* ── 신규 행 추가 (등록은 매장 지정 필수) ── */
  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') {
      showMsg('신규 등록은 매장을 선택한 후 가능합니다.', 'warning'); return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const matched = staffList.find(s => pick(s, 'shop_id') === filters.shop_id);
    const shopNm = pick(matched, 'shop_nm') || filters.shop_id;
    const newRow = {
      h_id: filters.h_id,
      s_id: filters.s_id,
      shop_id: filters.shop_id,
      SHOP_ID: filters.shop_id,
      SHOP_NM: shopNm,
      SUSER_ID: '',
      SUSER_NM: '',
      SUW_DT: today,
      SUW_NO: 0,
      SUW_FM_TM: '',
      SUW_TO_TM: '',
      SUW_TOT_TM: 0,
      SUW_OT_TM: 0,
      SUW_NIGHT_TM: 0,
      SUW_LTE_YN: 'N',
      SUW_LTE_MM: 0,
      SUW_LVE_YN: 'N',
      SUW_LVE_MM: 0,
      SUW_ABS_YN: 'N',
      MEMO: '',
      _uid: ++uidRef.current,
      _dirty: true,
      _isNew: true,
    };
    setData(prev => [newRow, ...prev]);
  };

  /* ── 저장 ── */
  const doSave = () => {
    const dirtyRows = data.filter(r => r._dirty);
    if (dirtyRows.length === 0) { showMsg('수정된 항목이 없습니다.'); return; }

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch('/api/suser-work/save', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id,
              s_id: filters.s_id,
              shop_id: filters.shop_id || 'ALL',  // ALL이면 백엔드가 행별 SHOP_ID 사용
              rows: dirtyRows,
            }),
          });
          if (!result) return;
          showMsg(`저장 완료: ${result.saved || dirtyRows.length}건 처리`, 'success');
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  /* ── 삭제 ── */
  const doDelete = () => {
    if (!selectedRow) { showMsg('삭제할 행을 선택하세요.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      type: 'error',
      message: `${selectedRow.SUSER_NM || ''} ${selectedRow.SUW_DT || ''} 근무기록을 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        // 신규 행은 프론트에서만 제거
        if (selectedRow._isNew) {
          setData(prev => prev.filter(r => r._uid !== selectedRow._uid));
          setSelectedRow(null);
          showMsg('삭제 완료', 'success');
          return;
        }
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          await apiFetch('/api/suser-work/delete', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id,
              s_id: filters.s_id,
              shop_id: selectedRow.SHOP_ID || filters.shop_id,  // ALL 조회 시 행의 매장
              suser_id: selectedRow.SUSER_ID,
              suw_dt: selectedRow.SUW_DT,
              suw_no: selectedRow.SUW_NO,
            }),
          });
          showMsg('삭제 완료', 'success');
          doSearch();
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  /* ── 툴바 버튼 핸들러 ── */
  const handleButton = useCallback((action) => {
    switch (action) {
      case 'new':    doNew(); break;
      case 'search': doSearch(); break;
      case 'delete': doDelete(); break;
      case 'save':   doSave(); break;
      case 'close':  onClose?.(); break;
      default: break;
    }
  }, [doSearch, onClose, data, selectedRow, filters]);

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
          <DateRangePicker
            fromDate={dates.fromDate}
            toDate={dates.toDate}
            onChange={setDates}
            label="기간"
          />
          <span className="filter-label">직원분류</span>
          <select
            value={selMinor}
            onChange={e => { setSelMinor(e.target.value); setSelSuser(''); }}
            style={selectStyle}
          >
            <option value="">전체</option>
            {/* 매장별로 같은 ID에 다른 명칭이 등록될 수 있어 key는 ID+명칭 */}
            {minorList.map(m => (
              <option key={`${pick(m, 'susermr_id')}|${pick(m, 'susermr_nm')}`}
                      value={pick(m, 'susermr_id')}>
                {pick(m, 'susermr_nm')}
              </option>
            ))}
          </select>
          <span className="filter-label">직원</span>
          <select
            value={selSuser}
            onChange={e => setSelSuser(e.target.value)}
            style={selectStyle}
          >
            <option value="">전체</option>
            {staffOptions.map(s => {
              const sid = pick(s, 'suser_id');
              const shop = pick(s, 'shop_id');
              const shopNm = pick(s, 'shop_nm') || shop;
              return (
                /* 매장별로 SUSER_ID가 중복될 수 있어 value는 "매장|직원" 복합키 */
                <option key={`${shop}|${sid}`} value={`${shop}|${sid}`}>
                  {isAllShops ? `${pick(s, 'suser_nm')} (${shopNm})` : pick(s, 'suser_nm')}
                </option>
              );
            })}
          </select>
        </PageToolbar>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={COLUMNS}
          data={data}
          onRowClick={handleRowClick}
          onCellChange={handleCellChange}
          onCellDblClick={handleCellDblClick}
          showFooter
          excelName="근무일지"
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SuserWorkRtv;
