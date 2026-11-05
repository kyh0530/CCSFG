/**
 * SorderBsnMstMix – 매장별 매입비율 (경영관리 > 매장별 매입비율)
 * PB 원본: w_sorder_bsn_mst_mix_rpt (ccBussiness_Etc.pbl) / 메뉴 m_sorder_bsn_mst_mix_rpt
 * API: backend/business/sorder_bsn_mst_mix_router.py (/api/sorder-mix/list)
 *
 * 매장마다 매출액·일평균액·매입액·매입비율(만원) + 매입 분류(중분류/소분류)·보고용 비용 항목마다 금액·비율 — PB 교차표를 서버에서 펼쳐 DataGrid 로.
 * 하단 합계는 PB footer 식 그대로: 합(매출·매입·분류 금액), 평균(일평균액), 매입 합 ÷ 매출 합 × 100(매입비율), 분류 비율은 값이 있는 매장 평균(PB avg).
 * 중분류/소분류: PB 라디오처럼 바꾸면 표를 비우고 [조회]로 다시 불러온다.
 * 기간: 처음 이번 달 1일 ~ 어제, 목록 '사용자 선택·오늘·어제·이번달·지난달'(PB ddlb_term 계산 그대로)
 */
import React, { useMemo, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import { numFmt, fmtPct } from './formatUtils';
import { pbTermPresets, firstOfMonth, ymd, relDate } from './pbTerm';

const MENU_ID = 'm_sorder_bsn_mst_mix_rpt';
/* PB ddlb_term: 사용자 선택·오늘·어제·이번달·지난달 (계산식은 pbTerm.js 에 원본 식과 함께) */
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);
const amt = (v) => (v == null ? '' : numFmt(v));
const pct = (v) => (v == null ? '' : fmtPct(v));

const SorderBsnMstMix = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  // PB em_fm = 이번 달 1일, em_to = RelativeDate(Today(), -1) (어제)
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: ymd(relDate(new Date(), -1)) }));
  const [kind, setKind] = useState('mj');
  const [res, setRes] = useState({ cats: [], rows: [] });
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const changeKind = (k) => { if (k !== kind) { setKind(k); setRes({ cats: [], rows: [] }); setSearched(false); } };

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/sorder-mix/list', {
        kind, h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id || '', shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (d) { setRes(d); setSearched(true); }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const columns = useMemo(() => {
    const rows = res.rows || [];
    const sum = (k) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
    const avgNN = (k) => { const v = rows.map((r) => r[k]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + Number(b), 0) / v.length : null; };
    const cols = [
      { key: 'shop_nm', label: '매장명', width: 130 },
      { key: 'sbg_real_amt', label: '매출액', width: 90, type: 'num', format: amt },
      { key: 'sb_avg_amt', label: '일평균액', width: 90, type: 'num', format: amt, footerType: 'avg' },       // PB avg(sb_avg_amt for all)
      { key: 'sog_real_amt', label: '매입액', width: 90, type: 'num', format: amt },
      { key: 'sog_rate', label: '매입비율', width: 80, type: 'num', format: pct,
        footerValue: () => { const s = sum('sbg_real_amt'); return s ? fmtPct(sum('sog_real_amt') / s * 100) : ''; } },   // PB sum(sog)/sum(sbg)*100
    ];
    (res.cats || []).forEach((c) => {
      cols.push({ key: `${c.key}_amt`, label: `${c.nm} 금액`, width: 100, type: 'num', format: amt });
      cols.push({ key: `${c.key}_rate`, label: `${c.nm} 비율`, width: 80, type: 'num', format: pct,
        footerValue: () => pct(avgNN(`${c.key}_rate`)) });                                                       // PB avg(so_rate for all)
    });
    return cols;
  }, [res]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
        <span className="toolbar-radio-group">
          <label><input type="radio" checked={kind === 'mj'} onChange={() => changeKind('mj')} /> 중분류</label>
          <label><input type="radio" checked={kind === 'mr'} onChange={() => changeKind('mr')} /> 소분류</label>
        </span>
        <span className="filter-label" style={{ color: '#6b7280' }}>※단위(만원)</span>
      </PageToolbar>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid key={`${kind}_${(res.cats || []).length}`} menuId={MENU_ID} gridId="dw_1" columns={columns} data={res.rows || []}
          showFooter cancelField="" excelName="매장별매입비율"
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SorderBsnMstMix;
