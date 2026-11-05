/**
 * SuwExpenseRtv – 일용직 근태조회 (근태관리 > 일용직 근태조회)  [CCSFG 2026-10-26]
 * PB 원본: w_suw_expense_cret (ccsuser_work.pbl) / 메뉴 m_suw_expense_cret
 * API: backend/expense/expense_entry_rtv_router.py GET /api/expense-entry-rtv/suw-day · 양식 배치 /api/pbdw/specs
 *
 * 보이는 탭 '일자별 일용 근태 조회' 하나 (PB 탭2 '월별 근태 등록'은 숨김, 저장·신규는 PB 가 막아 둠) — PbGrid
 *  - 브랜드 필수(PB f_msg 402), 매장 '전체' 가능
 *  - 기간: PB ddlb_term(사용자 선택·오늘·어제·이번달·지난달), 처음 이번 달 1일 ~ 오늘
 *  - 정상(기본)·취소·전체 라디오
 *  - 일용직 전화번호·주민번호는 가려서 옴(서버)
 */
import React, { useEffect, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import DateRangePicker from './DateRangePicker';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { pbTermPresets, firstOfMonth, todayStr } from './pbTerm';

const DW = 'd_suw_expense_entry_day';
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);   // PB ddlb_term

const SuwExpenseRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));
  const [live, setLive] = useState('Y');   // PB rb_1 정상 'Y' · rb_2 취소 'N' · 전체 'A'
  const [spec, setSpec] = useState(null);
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: DW }).then((d) => d && setSpec(d[DW])).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }     // PB f_msg(403)
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }   // PB f_msg(402)
    if (dates.fromDate > dates.toDate) { showMsg('시작일이 종료일보다 늦습니다.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/expense-entry-rtv/suw-day', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate, live_yn: live,
      });
      if (d) { setRes(d); if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info'); }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: false, save: false, close: true }}
          onButton={(b) => (b === 'search' ? doSearch() : b === 'close' ? onClose?.() : null)}>
          <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
          <div className="toolbar-radio-group">
            {[['Y', '정상'], ['N', '취소'], ['A', '전체']].map(([v, l]) => (
              <label key={v}><input type="radio" name="suw_live" checked={live === v} onChange={() => setLive(v)} /><span>{l}</span></label>
            ))}
          </div>
        </PageToolbar>
      </div>

      <div className="tab-header">
        <button type="button" className="tab-btn active">일자별 일용 근태 조회</button>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {spec && res ? <PbGrid spec={spec} data={res} />
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SuwExpenseRtv;
