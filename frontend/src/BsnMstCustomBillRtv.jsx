/**
 * BsnMstCustomBillRtv – 육류빌/식사빌 현황 (영업분석 > 육류빌/식사빌 현황)
 * PB 원본: w_bsn_mst_custom_bill_rtv (ccBussiness_Etc.pbl) / 메뉴 m_bsn_mst_custom_bill_rtv
 * API: backend/business/bsn_mst_custom_bill_rtv_router.py (/api/bsn-custom-bill) · 그리드 배치 /api/pbdw/specs
 *
 * 매장·판매일자별 전체빌·전체매출, 육류빌(분류 연동 ID 'MAIN' 상품이 든 영수증)·육류매출, 식사 = 전체 - 육류.
 * 그리드는 PB DataWindow 칸·합계 그대로(PbGrid). 슈퍼바이저 계정은 담당 매장만(서버에서 제한).
 * 기간: 처음 이번 달 1일 ~ 오늘, 목록 '사용자 선택·오늘·어제·이번달·지난달'(PB ddlb_term 계산 그대로)
 * PB 두 번 클릭(영수증 상세)은 이 DataWindow 에 영수증 번호가 없어 PB 에서도 동작하지 않으므로 옮기지 않음.
 */
import React, { useEffect, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { reportToExcel } from './pbdw/pbPrint';
import { pbTermPresets, firstOfMonth, todayStr } from './pbTerm';

/* PB ddlb_term: 사용자 선택·오늘·어제·이번달·지난달 (계산식은 pbTerm.js 에 원본 식과 함께) */
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthB', 'lastMonthB']);
const DW = 'd_bsn_mst_custom_bill_rtv';

const BsnMstCustomBillRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));
  const [spec, setSpec] = useState(null);
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: DW }).then((d) => d && setSpec(d[DW]))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/bsn-custom-bill/list', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (d) setRes(d);
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const doExcel = () => {
    if (!res?.rows?.length) { showMsg('변환할 자료가 없습니다.', 'warning'); return; }
    reportToExcel(res, { [DW]: spec }, `육류빌식사빌현황_${dates.fromDate}_${dates.toDate}`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
        <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doExcel}>엑셀</button>
      </PageToolbar>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {spec && res
          ? <PbGrid spec={spec} data={res} />
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnMstCustomBillRtv;
