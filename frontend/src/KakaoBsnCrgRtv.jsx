/**
 * KakaoBsnCrgRtv – 카카오페이 현황 (영업분석 > 카카오페이 현황)
 * PB 원본: w_kakao_pay_bsn_crg_rtv (ccBussiness_Etc.pbl) / 메뉴 m_kakao_pay_bsn_crg_rtv
 * API: backend/etcRtv/KakaoBsnCrgRtv_router.py (/api/etcRtv/kakaoBsnCrg/list) · 그리드 배치 /api/pbdw/specs
 *
 * 탭1 '매장별 합계' d_kakao_pay_bsn_crg_shop_sum · 탭2 '세부내역' d_kakao_pay_bsn_crg — PB DataWindow 그대로(PbGrid: 칸·순서·합계 줄)
 * 조회는 선택된 탭만(PB ue_retrieve 와 같음). 본사만 검사(PB 브랜드·매장 검사는 주석 처리).
 * 세부내역 거르기: PB rb_1 전체 · rb_2 승인 (bsn_crg_bc_crg_pt = 'L') · rb_3 취소 (= 'C') — PB ue_filter 는 조회 뒤·라디오 클릭 때 적용
 * PB '주문취소'·'봉사료 양식' 탭은 PB 에서도 숨긴 탭(visible=false)이라 옮기지 않음.
 * 기간: 처음 이번 달 1일 ~ 오늘, 목록 '사용자 선택·오늘·어제·이번달·지난달'(PB ddlb_term 계산 그대로)
 * [CCSFG 2026-11-12] DataGrid(칸 이름·순서가 PB 와 다르고 PB 에 없는 '취소' 칸) → PbGrid
 */
import React, { useEffect, useMemo, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { reportToExcel } from './pbdw/pbPrint';
import { pbTermPresets, firstOfMonth, todayStr } from './pbTerm';

const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);
const TABS = [
  { key: 'shopSum', label: '매장별 합계', dw: 'd_kakao_pay_bsn_crg_shop_sum' },
  { key: 'detail', label: '세부내역', dw: 'd_kakao_pay_bsn_crg' },
];
const CRG = [['ALL', '전체'], ['L', '승인'], ['C', '취소']];

const KakaoBsnCrgRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));
  const [tab, setTab] = useState('shopSum');
  const [crg, setCrg] = useState('ALL');
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const cur = TABS.find((t) => t.key === tab);

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: TABS.map((t) => t.dw).join(',') }).then((d) => d && setSpecs(d))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  /* PB ue_filter (세부내역만) */
  const rowFilter = useMemo(() => {
    if (tab !== 'detail' || crg === 'ALL') return undefined;
    return (r) => r.bsn_crg_bc_crg_pt === crg;
  }, [tab, crg]);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/etcRtv/kakaoBsnCrg/list', {
        kind: tab, h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (!d) return;
      setRes((p) => ({ ...p, [tab]: d }));
      if (!d.rows?.length) showMsg('조회된 자료가 없습니다.');   // PB f_msg(204)
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const doExcel = () => {
    const r = res[tab];
    const rows = r ? (rowFilter ? r.rows.filter(rowFilter) : r.rows) : [];
    if (!rows.length) { showMsg('변환할 자료가 없습니다.', 'warning'); return; }
    reportToExcel({ ...r, rows }, specs, `카카오페이현황_${cur.label.replace(/\s/g, '')}_${dates.fromDate}_${dates.toDate}`);
  };

  const spec = specs[cur.dw];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
        {tab === 'detail' && (
          <span className="toolbar-radio-group">
            {CRG.map(([v, l]) => (
              <label key={v}>
                <input type="radio" name="kakaoCrg" value={v} checked={crg === v} onChange={() => setCrg(v)} />
                <span>{l}</span>
              </label>
            ))}
          </span>
        )}
        <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doExcel}>엑셀</button>
      </PageToolbar>

      <div className="tab-header">
        {TABS.map((t) => (
          <button key={t.key} type="button" className={`tab-btn ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>{t.label}</button>
        ))}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {spec && res[tab]
          ? <PbGrid spec={spec} data={res[tab]} filter={rowFilter} />
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default KakaoBsnCrgRtv;
