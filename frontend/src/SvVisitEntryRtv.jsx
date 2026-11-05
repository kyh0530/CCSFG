/**
 * SvVisitEntryRtv – 슈퍼바이저 관리 (영업분석 > 슈퍼바이저 관리)
 * PB 원본: w_sv_visit_entry_rtv (ccBussiness_Etc.pbl) / 메뉴 m_sv_visit_entry_rtv
 * API: backend/business/sv_visit_entry_rtv_router.py (/api/sv-visit) · 그리드 배치 /api/pbdw/specs
 *
 * 탭 '매장 방문 분석' : 슈퍼바이저 매장 방문 기록(방문·퇴점 카드번호, 실 방문·퇴점 일시, 머문 시간) — PB 그리드 그대로(PbGrid)
 *   PB 탭2 '구매 상품 분석'은 숨김·조회 없음이라 옮기지 않음.
 * 이름 검색: PB sle_1 → 조회 결과 안에서 이름 필터('!' 로 시작하면 그 이름 제외), 입력할 때마다 바로 적용
 * 브랜드는 선택(PB 402 검사 주석) — 비우면 본사 전 매장.
 * 기간: 처음 이번 달 1일 ~ 오늘, 목록 '사용자 선택·오늘·올해·이번달·지난달'(PB ddlb_1 계산 그대로)
 */
import React, { useEffect, useMemo, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { reportToExcel } from './pbdw/pbPrint';
import { pbTermPresets, firstOfMonth, todayStr } from './pbTerm';

/* PB ddlb_1: 사용자 선택·오늘·올해·이번달·지난달 (계산식은 pbTerm.js 에 원본 식과 함께) */
const PRESETS = pbTermPresets(['user', 'today', 'yearOfYesterday', 'monthA', 'lastMonthA']);
const DW = 'd_sv_visit_entry_rtv';

/* PB dw_1.ue_filter: '!이름' → 이름 NOT LIKE, 그 외 → 이름 LIKE (대문자로). PbGrid filter 로 넘겨 건수·합계도 거른 행 기준(PB Filter 와 같음) */
const makeNameFilter = (kw) => {
  const k = (kw || '').trim();
  if (!k || k === '!') return undefined;
  const name = (r) => String(r.suser_suser_nm ?? '').toUpperCase();
  if (k.startsWith('!')) { const x = k.slice(1).toUpperCase(); return (r) => !name(r).includes(x); }
  const x = k.toUpperCase();
  return (r) => name(r).includes(x);
};

const SvVisitEntryRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));
  const [kw, setKw] = useState('');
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

  const rowFilter = useMemo(() => makeNameFilter(kw), [kw]);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/sv-visit/list', {
        h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (d) setRes(d);
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const doExcel = () => {
    const rows = rowFilter ? (res?.rows || []).filter(rowFilter) : res?.rows;
    if (!rows?.length) { showMsg('변환할 자료가 없습니다.', 'warning'); return; }
    reportToExcel({ ...res, rows }, { [DW]: spec }, `슈퍼바이저방문_${dates.fromDate}_${dates.toDate}`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
        <ClearableInput value={kw} onChange={(e) => setKw(e.target.value)} onClear={() => setKw('')}
          placeholder="이름 검색 (!이름 = 제외)" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 170 }} />
        <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doExcel}>엑셀</button>
      </PageToolbar>

      <div className="tab-header">
        <button type="button" className="tab-btn active">매장 방문 분석</button>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {spec && res
          ? <PbGrid spec={spec} data={res} filter={rowFilter} />
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SvVisitEntryRtv;
