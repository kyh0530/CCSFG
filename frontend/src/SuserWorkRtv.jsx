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
import { shiftBadgeColumn } from './shiftUtils';
import './page-common.css';

const MENU_ID = 'm_suser_work_rtv';

/* ── 오늘 'YYYY-MM-DD' (로컬 기준. toISOString은 UTC라 오전에 전날로 밀린다) ── */
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/* ── 퇴근 미기록 상태 판정 ──
   '' : 아직 출근 전 (근무표에 시프트만 배정된 행)
   '근무중' : 오늘(또는 미래) 근무건이라 퇴근을 아직 찍을 수 있는 상태
   '퇴근X'  : 지난 날짜인데 퇴근이 안 찍힌 기록 (보정 대상) */
const noCheckoutText = (row) => {
  if (row?.SUW_TO_TM || !row?.SUW_FM_TM) return '';
  return String(row.SUW_DT || '').substring(0, 10) >= todayStr() ? '근무중' : '퇴근X';
};

const COLUMNS = [
  { key: 'SHOP_NM', label: '매장명', width: 110 },
  { key: 'SUSER_NM', label: '직원명', width: 80 },
  { key: 'SUSERMR_NM', label: '직원분류', width: 100 },
  { key: 'SUW_DT', label: '근무일', width: 90, dateFmt: 'YYYY-MM-DD' },
  /* 근무표에서 배정된 시프트 — 등록된 색상 그대로 배지 표시 */
  shiftBadgeColumn(),
  { key: 'SUW_FM_TM', label: '출근', width: 70,
    format: v => v ? v.substring(11, 16) : '' },
  /* 퇴근 미기록: 오늘 건이면 '근무중', 지난 날짜면 '퇴근X'(빨강).
     근무표에 시프트만 배정된 행(출근시간 없음)은 아직 출근 전이므로 빈칸. */
  { key: 'SUW_TO_TM', label: '퇴근', width: 70,
    format: (v, row) => (v ? v.substring(11, 16) : noCheckoutText(row)),
    cellStyle: (row) => (noCheckoutText(row) === '퇴근X'
      ? { color: '#dc2626', fontWeight: 700 } : undefined) },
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
  { key: 'MEMO', label: '메모', width: 150, editable: true, maxBytes: 200 },   // [CCSFG] SUSER_WORK.MEMO varchar(200) (sys.columns)
  /* ── 모바일 출퇴근 위치·기기 정보 (읽기전용, 시스템 기록) ──
     기기번호는 폰마다 한 번 발급해 저장해두는 고유번호(UUID).
     같은 번호가 서로 다른 직원 행에 보이면 한 폰으로 찍은 것 → 대리출석 색출.
     예전 '출근기기/퇴근기기'(지문해시)는 같은 폰도 값이 바뀌고 같은 기종이면 값이 겹쳐
     신뢰할 수 없어 화면에서 제거했다 (2026-09-07). 과거 데이터는 테이블에 그대로 남아 있다. */
  { key: 'SUW_FM_DIST', label: '출근거리(m)', width: 80, type: 'num', noSum: true },
  { key: 'SUW_FM_ACC', label: '출근GPS오차(m)', width: 95, type: 'num', noSum: true },
  { key: 'SUW_FM_DEVID', label: '출근기기번호', width: 130 },
  { key: 'SUW_TO_DIST', label: '퇴근거리(m)', width: 80, type: 'num', noSum: true },
  { key: 'SUW_TO_ACC', label: '퇴근GPS오차(m)', width: 95, type: 'num', noSum: true },
  { key: 'SUW_TO_DEVID', label: '퇴근기기번호', width: 130 },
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
  const [shiftList, setShiftList] = useState([]);   // 시프트 목록
  const [selShift, setSelShift] = useState('');     // 선택 시프트 (SUWS_ID)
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

  /* ── 조건 드롭다운 목록 로드 (직원 + 직원분류 + 시프트) — 병렬이므로 apiFetchRaw ── */
  const loadOptions = useCallback(async (h_id, s_id, shop_id) => {
    if (!s_id) { setStaffList([]); setMinorList([]); setShiftList([]); return; }
    staffCtrlRef.current?.abort();
    const ctrl = new AbortController();
    staffCtrlRef.current = ctrl;
    const params = { h_id, s_id, shop_id: shop_id || 'ALL' };
    const opts = { signal: ctrl.signal };
    try {
      const [staff, minors, shiftsRes] = await Promise.all([
        apiFetchRaw('/api/suser/staff-list', params, opts),
        apiFetchRaw('/api/suser/minor-list', { ...params, st: 'E' }, opts),
        apiFetchRaw('/api/suser/shift-list', params, opts),
      ]);
      setStaffList(staff || []);
      setMinorList(minors || []);
      setShiftList(shiftsRes || []);
    } catch (e) {
      if (e.name !== 'AbortError') { setStaffList([]); setMinorList([]); setShiftList([]); }
    }
  }, []);

  // 브랜드/매장 변경 시 조건 목록 재로드
  useEffect(() => {
    if (filters.s_id) {
      loadOptions(filters.h_id, filters.s_id, filters.shop_id);
      setSelMinor('');
      setSelSuser('');
      setSelShift('');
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
        suws_id: selShift || '',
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
  }, [filters, dates, selSuser, selMinor, selShift, apiFetch]);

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

    const today = todayStr();   // toISOString은 UTC라 오전 9시 이전에 전날로 들어간다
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
          <span className="filter-label">시프트</span>
          <select
            value={selShift}
            onChange={e => setSelShift(e.target.value)}
            style={selectStyle}
          >
            <option value="">전체</option>
            {shiftList.map(k => {
              const id = pick(k, 'suws_id');
              const nm = pick(k, 'suws_nm');
              const prt = pick(k, 'suws_prt_nm');
              return (
                <option key={id} value={id}>
                  {prt && prt !== nm ? `${nm} (${prt})` : nm}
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
