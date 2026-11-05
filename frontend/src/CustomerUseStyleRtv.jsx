/**
 * CustomerUseStyleRtv – 고객 이벤트 내역 (고객관리 > 고객 이벤트 내역)
 * PB 원본: w_customer_use_style_rtv (ccCustomer.pbl) / 메뉴 m_customer_use_style_rtv
 * API: backend/business/customer_use_style_rtv_router.py (/api/customer-use-style) · 그리드 배치 /api/pbdw/specs
 *
 * 탭 '이벤트 적립 내역' : 기간 동안 고객 적립·사용 내역(명칭·매장·고객·전화·일자·적립·사용) — PB 그리드 그대로(PbGrid)
 *   PB 숨김 탭(방문 세부 내역·매장별 방문 내역)은 옮기지 않음.
 * 개인정보: 고객명·전화는 서버에서 가린 값. 권한자에게만 [원본 보기] (가입 고객 분석과 같음).
 * 기간: 처음 이번 달 1일 ~ 오늘, 목록 '사용자 선택·오늘·어제·이번달·지난달'(PB ddlb_1 계산 그대로)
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

/* PB ddlb_1: 사용자 선택·오늘·어제·이번달·지난달 (계산식은 pbTerm.js 에 원본 식과 함께) */
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);
const DW = 'd_customer_use_style_rtv';

const CustomerUseStyleRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));
  const [unmask, setUnmask] = useState(false);
  const [canUnmask, setCanUnmask] = useState(false);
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

  const doSearch = async (um = unmask) => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/customer-use-style/list', {
        h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate, to_dt: dates.toDate, unmask: um ? 'Y' : 'N',
      });
      if (d) { setRes(d); setCanUnmask(!!d.can_unmask); }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const toggleUnmask = (v) => { setUnmask(v); if (res) doSearch(v); };

  const doExcel = () => {
    if (!res?.rows?.length) { showMsg('변환할 자료가 없습니다.', 'warning'); return; }
    reportToExcel(res, { [DW]: spec }, `고객이벤트내역_${dates.fromDate}_${dates.toDate}`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
        {canUnmask && (
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
            <input type="checkbox" checked={unmask} onChange={(e) => toggleUnmask(e.target.checked)} /> 원본 보기
          </label>
        )}
        <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doExcel}>엑셀</button>
      </PageToolbar>

      <div className="tab-header">
        <button type="button" className="tab-btn active">이벤트 적립 내역</button>
        <span style={{ marginLeft: 12, fontSize: 12, color: '#6b7280' }}>고객명·전화번호는 가려서 보입니다.</span>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {spec && res
          ? <PbGrid excelMask spec={spec} data={res} />
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default CustomerUseStyleRtv;
