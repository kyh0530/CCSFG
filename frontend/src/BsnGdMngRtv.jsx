/**
 * BsnGdMngRtv – 상품 영업 분석 (영업분석 > 상품 영업 분석)
 * PB 원본: w_bsn_gd_mng_rtv (ccBussiness_Etc.pbl) / 메뉴 m_bsn_gd_mng_rtv
 * API: backend/business/bsn_gd_mng_rtv_router.py (/api/bsn-gd-mng) · 그리드 배치 /api/pbdw/specs (d_bsn_gd_mng_gdmr_rtv)
 *
 * 분류별 매출 금액·수량과 비율, 분류 안에서 매출 금액이 가장 큰 상품(품명·금액·%)·수량이 가장 많은 상품(품명·수량·%).
 * 보이는 탭 1개만 전환(월별·요일별 이익률·매장별 세부 발행 탭 PB 숨김).
 * PB 화면의 상품 선택칸(uo_goods_all_dddw_rtv)은 조회 조건에 쓰이지 않아(ue_retrieve 미사용) 옮기지 않음.
 * 기간: 처음 이번 달 1일 ~ 오늘, 목록 '사용자 선택·오늘·어제·이번달·지난달'(PB ddlb_term 식, pbTerm.js)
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

const DW = 'd_bsn_gd_mng_gdmr_rtv';
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);

const BsnGdMngRtv = ({ user, onClose }) => {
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
      const d = await apiFetch('/api/bsn-gd-mng/list', {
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
    reportToExcel(res, { [DW]: spec }, `상품영업분석_${dates.fromDate}_${dates.toDate}`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
        <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doExcel}>엑셀</button>
      </PageToolbar>

      <div className="tab-header">
        <button type="button" className="tab-btn active">상품 영업 분석</button>
      </div>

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

export default BsnGdMngRtv;
