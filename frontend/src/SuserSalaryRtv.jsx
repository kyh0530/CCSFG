/**
 * SuserSalaryRtv – 급여 조회 (m_suser_salary_rtv)
 *
 * 직원 급여 정산 내역 조회 전용 화면
 * - DateRangePicker + 직원 드롭다운 필터
 * - 조회/닫기만 지원 (신규/삭제/저장 없음)
 */
import { useState, useCallback, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';
import './page-common.css';

const MENU_ID = 'm_suser_salary_rtv';

const COLUMNS = [
  { key: 'SUSER_NM', label: '직원명', width: 80 },
  { key: 'SUS_DT', label: '정산일', width: 90, dateFmt: 'YYYY-MM-DD' },
  { key: 'SUD_WK_ST', label: '급여구분', width: 60, format: v => ({ M: '월급', W: '주급', D: '일급', T: '시급' }[v] || v) },
  { key: 'SUS_STT_YN', label: '확정', width: 45, format: v => v === 'Y' ? '확정' : '미확정' },
  { key: 'SUS_ATC_CNT', label: '출근', width: 45, type: 'num', noSum: true },
  { key: 'SUS_ABC_CNT', label: '결근', width: 45, type: 'num', noSum: true },
  { key: 'SUS_WORK_TM', label: '근무(분)', width: 65, type: 'num' },
  { key: 'SUS_AMT', label: '기본급', width: 85, type: 'num' },
  { key: 'SUS_ADD_AMT', label: '연장수당', width: 75, type: 'num' },
  { key: 'SUS_NIGHT_AMT', label: '야간수당', width: 75, type: 'num' },
  { key: 'SUS_HDAY_AMT', label: '휴일수당', width: 75, type: 'num' },
  { key: 'SUS_WHDAY_AMT', label: '주휴수당', width: 75, type: 'num' },
  { key: 'SUS_ANNUAL_AMT', label: '연차수당', width: 75, type: 'num' },
  { key: 'SUS_COM_AMT', label: '보너스', width: 75, type: 'num' },
  { key: 'SUS_MEAL_AMT', label: '식대', width: 65, type: 'num' },
  { key: 'SUS_TRNSP_AMT', label: '교통비', width: 65, type: 'num' },
  { key: 'SUS_SUM_AMT', label: '총지급액', width: 90, type: 'num', highlight: true },
  { key: 'SUS_INS_NP_AMT', label: '국민연금', width: 70, type: 'num' },
  { key: 'SUS_INS_HI_AMT', label: '건강보험', width: 70, type: 'num' },
  { key: 'SUS_INS_LTC_AMT', label: '장기요양', width: 65, type: 'num' },
  { key: 'SUS_INS_EI_AMT', label: '고용보험', width: 65, type: 'num' },
  { key: 'SUS_TAX_AMT', label: '소득세', width: 65, type: 'num' },
  { key: 'SUS_TAX_LOCAL_AMT', label: '지방세', width: 60, type: 'num' },
  { key: 'SUS_DEDUCT_AMT', label: '공제합계', width: 80, type: 'num' },
  { key: 'SUS_NET_AMT', label: '실수령액', width: 90, type: 'num', highlight: true },
];

const selectStyle = { height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 4px', minWidth: 100 };

const SuserSalaryRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const staffCtrlRef = useRef(null);

  /* ── 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [staffList, setStaffList] = useState([]);
  const [selSuser, setSelSuser] = useState('');
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  // 다이얼로그
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  useEffect(() => { return () => { staffCtrlRef.current?.abort(); }; }, []);

  /* ── 직원 목록 로드 (브랜드/매장 변경 시) ── */
  const loadStaff = useCallback(async (h_id, s_id, shop_id) => {
    if (!s_id) { setStaffList([]); return; }
    staffCtrlRef.current?.abort();
    const ctrl = new AbortController();
    staffCtrlRef.current = ctrl;
    try {
      const list = await apiFetchRaw('/api/suser/staff-list', {
        h_id, s_id, shop_id: shop_id || 'ALL',
      }, { signal: ctrl.signal });
      setStaffList(list || []);
    } catch (e) {
      if (e.name !== 'AbortError') setStaffList([]);
    }
  }, []);

  // 브랜드/매장 변경 시 직원 목록 재로드
  useEffect(() => {
    if (filters.s_id) {
      loadStaff(filters.h_id, filters.s_id, filters.shop_id);
      setSelSuser('');
    }
  }, [filters.h_id, filters.s_id, filters.shop_id, loadStaff]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    if (!dates.fromDate || !dates.toDate) { showMsg('기간을 선택하세요.', 'warning'); return; }

    setLoading(true);
    setSearched(true);
    try {
      const result = await apiFetch('/api/suser-salary-rtv/list', {
        h_id: filters.h_id,
        s_id: filters.s_id,
        shop_id: filters.shop_id,
        from_dt: dates.fromDate,
        to_dt: dates.toDate,
        suser_id: selSuser || '',
      });
      if (!result) return;
      const rows = Array.isArray(result) ? result : (result.data ?? []);
      setData(rows);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, selSuser, apiFetch]);

  /* ── 툴바 버튼 핸들러 ── */
  const handleButton = useCallback((action) => {
    switch (action) {
      case 'search': doSearch(); break;
      case 'close':  onClose?.(); break;
      default: break;
    }
  }, [doSearch, onClose]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user}
          filters={filters}
          onFilterChange={setFilters}
          buttons={{ search: true, close: true }}
          onButton={handleButton}
        >
          <DateRangePicker
            fromDate={dates.fromDate}
            toDate={dates.toDate}
            onChange={setDates}
            label="기간"
          />
          <span className="filter-label">직원</span>
          <select
            value={selSuser}
            onChange={e => setSelSuser(e.target.value)}
            style={selectStyle}
          >
            <option value="">전체</option>
            {staffList.map(s => (
              <option key={s.suser_id} value={s.suser_id}>
                {s.suser_nm}
              </option>
            ))}
          </select>
        </PageToolbar>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={COLUMNS}
          data={data}
          showFooter
          excelName="급여조회"
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SuserSalaryRtv;
