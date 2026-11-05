/**
 * CardLoanCompare – 카드승인 입금 현황 (경영관리 > 카드승인 입금 현황)  [CCSFG 2026-10-23]
 * PB 원본: w_card_loan_compare (ccBussiness_Etc.pbl) / 메뉴 m_card_loan_compare
 * API: backend/business/card_loan_compare_router.py (/api/card-loan/day)
 *
 * 탭 '일자별 비교 내역' (PB 교차표 d_card_loan_day): 줄 = 일자·매장, 칸 = 카드사마다 CC(POS 카드 승인)·여신(카드사 입금)·차액
 *   브랜드·매장 필수, 기간 31일까지(PB), 기간 목록 PB ddlb_term (기본 이번 달 1일 ~ 오늘)
 *   카드사 입금은 ERP 연결 서버(SH_KRP)에서 읽는다 — 연결이 안 되면 서버가 안내 문구를 돌려준다.
 */
import React, { useMemo, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import DateRangePicker from './DateRangePicker';
import DataGrid from './DataGrid';
import { useAbort } from './fetchUtils';
import { pbTermPresets, firstOfMonth, todayStr } from './pbTerm';

const MENU_ID = 'm_card_loan_compare';
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);   // PB ddlb_term

const CardLoanCompare = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id) { showMsg('매장을 선택하세요.', 'warning'); return; }
    if (dates.fromDate > dates.toDate) { showMsg('시작일이 종료일보다 늦습니다.', 'warning'); return; }
    if ((new Date(dates.toDate) - new Date(dates.fromDate)) / 86400000 > 31) { showMsg('조회 기간은 1개월을 초과할 수 없습니다.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/card-loan/day', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (d) { setRes(d); if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info'); }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  // PB 교차표 칸: 일자 · 매장명 · (카드사별 CC · 여신 · 차액) — 카드사 순서는 서버가 PB 와 같게(이름 순, 합계 먼저)
  const cols = useMemo(() => {
    const c = [{ key: 'bsn_dt', label: '일자', width: 90 }, { key: 'shop_nm', label: '매장명', width: 130 }];
    (res?.cards || []).forEach((card, i) => {
      const nm = card || '(카드사 없음)';
      c.push({ key: `c${i}_cc`, label: `${nm} CC`, width: 100, type: 'num' });
      c.push({ key: `c${i}_buy`, label: `${nm} 여신`, width: 100, type: 'num' });
      c.push({ key: `c${i}_gap`, label: `${nm} 차액`, width: 100, type: 'num', sum: true });
    });
    return c;
  }, [res]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: false, save: false, close: true }}
          onButton={(b) => (b === 'search' ? doSearch() : b === 'close' ? onClose?.() : null)}>
          <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
        </PageToolbar>
      </div>
      <div className="tab-header">
        <button type="button" className="tab-btn active">일자별 비교 내역</button>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid key={`c${(res?.cards || []).length}`} menuId={MENU_ID} gridId="dw_1" columns={cols} data={res?.rows || []}
          showFooter excelName={`카드승인입금현황_${dates.fromDate}_${dates.toDate}`}
          emptyMessage={res ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
      </div>
      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default CardLoanCompare;
