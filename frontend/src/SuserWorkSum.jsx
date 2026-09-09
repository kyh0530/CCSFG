/**
 * SuserWorkSum – 직원별 출퇴근 조회 (m_suser_work_sum)
 *
 * 출퇴근 조회(SuserWorkRtv)가 '하루 한 줄'인 일별 명세라면,
 * 이 화면은 조회기간 전체를 **직원 1명당 한 줄**로 합산해서 보여주는 조회 전용 리포트.
 *
 * 매장 미선택(ALL) 시 브랜드 전체 매장(본사) 합산. 이때 매장명 컬럼으로 구분한다.
 */
import { useState, useCallback, useRef, useMemo, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import './page-common.css';

const MENU_ID = 'm_suser_work_sum';

const COLUMNS = [
  { key: 'SHOP_NM', label: '매장명', width: 110 },
  { key: 'SUSER_NM', label: '직원명', width: 90 },
  { key: 'SUSERMR_NM', label: '직원분류', width: 100 },
  { key: 'WORK_DAYS', label: '총근무일수', width: 85, type: 'num' },
  /* 총근무시간은 '205시간40분'(표시용)과 분(집계용) 두 컬럼.
     표시용 문자열은 백엔드에서 만들어 내려주므로 합계 대상이 아니다. */
  { key: 'TOT_HHMM', label: '총근무시간', width: 105, align: 'right' },
  { key: 'TOT_MIN', label: '총근무시간(분)', width: 100, type: 'num' },
  /* 퇴근 누락: 출근은 찍었는데 퇴근이 없는 '지난 날짜' 건수 (조회 화면의 '퇴근X') */
  { key: 'NO_OUT_CNT', label: '퇴근 누락수', width: 85, type: 'num',
    cellStyle: (row) => (Number(row?.NO_OUT_CNT) > 0
      ? { color: '#dc2626', fontWeight: 700 } : undefined) },
  /* 출퇴근에 사용한 서로 다른 단말기 수. 2 이상이면 여러 기기로 찍은 것 */
  { key: 'DEV_CNT', label: '등록 핸드폰수', width: 95, type: 'num', noSum: true,
    cellStyle: (row) => (Number(row?.DEV_CNT) > 1
      ? { color: '#b45309', fontWeight: 700 } : undefined) },
  { key: 'FIRST_DT', label: '최초 출근일', width: 95, dateFmt: 'YYYY-MM-DD' },
  { key: 'LAST_DT', label: '마지막 출근일', width: 100, dateFmt: 'YYYY-MM-DD' },
  { key: 'SUSER_ID', label: '직원ID', width: 80 },
];

const selectStyle = { height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 4px', minWidth: 100 };

/* staff-list 응답 키 대소문자 방어 (SUSER_ID / suser_id 둘 다 대응) */
const pick = (o, key) => o?.[key.toUpperCase()] ?? o?.[key.toLowerCase()] ?? '';

const SuserWorkSum = ({ user, onClose }) => {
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
  const isAllShops = !filters.shop_id || filters.shop_id === 'ALL';

  // 다이얼로그
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = useCallback((msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); }, []);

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
      const result = await apiFetch('/api/suser-work-sum/list', {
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
      setData(Array.isArray(result) ? result : (result.data ?? []));
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, selSuser, selMinor, apiFetch, showMsg]);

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

      {/* 등록 핸드폰수 집계 기준 안내 (오해가 잦은 항목이라 화면 상단에 고정) */}
      <div style={{
        margin: '8px 12px 0', padding: '8px 12px', borderRadius: 6,
        background: '#eff6ff', border: '1px solid #bfdbfe',
        color: '#1e40af', fontSize: 12, lineHeight: 1.5,
      }}>
        ℹ️ <b>등록 핸드폰수</b>는 조회기간 동안 출근과 퇴근을 찍는 데 사용된 <b>휴대폰의 수</b>입니다.
        단, 인터넷 사용기록을 지우면 새 번호로 부여됩니다.
        어느 휴대폰인지 확인하려면 <b>[출퇴근 조회]</b> 화면의 <b>출근기기번호</b> 항목을 보세요.
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', marginTop: 8 }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={COLUMNS}
          data={data}
          showFooter
          excelName="직원별출퇴근"
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SuserWorkSum;
