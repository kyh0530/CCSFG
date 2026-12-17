/**
 * SuwRtvTermAll – 전체 근태현황 (근태관리 > 전체 근태현황)   [2026-12-17 신화푸드 회신 'CC 기준 통일' — 전에는 webCC 직원별 출퇴근 조회를 열었음]
 * PB 원본: w_suw_rtv_term_all (d_suw_rtv_suser_term_all · _in_bk 교차표) / 메뉴 m_suw_rtv_term_all — 조회 전용
 * API: GET /api/suw-rtv/term-all (backend/suser_work/suw_rtv_pb_router.py)
 * 줄 = 근무일자, 칸 묶음 = 직원(이름순)마다 출근·퇴근·(휴식 — 본사가 휴식시간을 쓸 때)·상태. 매장 하나를 골라야 함(PB 도 매장 전체는 자료가 안 나옴)
 */
import { useMemo, useState } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import { pbTermPresets, firstOfMonth, todayStr } from './pbTerm';

const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);   // PB ddlb_term

const SuwRtvTermAll = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));   // PB 처음: 이번 달 1일 ~ 오늘
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const doSearch = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }   // PB f_msg(402)
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    if (dates.fromDate > dates.toDate) { showMsg('시작일이 종료일보다 늦습니다.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/suw-rtv/term-all', { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, fm_dt: dates.fromDate, to_dt: dates.toDate });
      if (d) setRes(d);
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const columns = useMemo(() => [
    { key: 'suw_dt', label: '근무일자', width: 90, align: 'center' },
    ...(res?.people || []).flatMap((p, i) => [
      { key: `c${i}_fm`, label: '출근', group: p.nm, width: 64, align: 'center' },
      { key: `c${i}_to`, label: '퇴근', group: p.nm, width: 64, align: 'center' },
      ...(res.in_bk ? [{ key: `c${i}_rest`, label: '휴식', group: p.nm, width: 55, align: 'center' }] : []),
      { key: `c${i}_st`, label: '상태', group: p.nm, width: 60, align: 'center' },
    ]),
  ], [res]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
      </PageToolbar>
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {/* 합계 끔: 출퇴근 시각표라 더할 숫자가 없음. 칸이 직원마다 달라 화면 구성 저장 안 함(menuId 없음) */}
        <DataGrid key={(res?.people || []).map((p) => p.id).join()} columns={columns} data={res?.rows || []} showFooter={false} cancelField=""
          excelName="전체근태현황" emptyMessage={res ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
      </div>
      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SuwRtvTermAll;
