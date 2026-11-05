/**
 * BsnMstTermAnalysis – 기간 대비 분석 (매출분석 > 기간 대비 분석)
 * PB 원본: w_bsn_mst_term_analysis (ccBussiness.pbl) / 메뉴 m_bsn_mst_term_analysis
 * API: backend/business/bsn_mst_term_analysis_router.py (/api/bsn-mst-term-analysis)
 *
 * 기준일 하나로 기준 기간(주: 일~토 / 월 / 연)을 정하고 비교 기간과 마감 매출 합계를 나란히 보여 준다.
 * 탭: 주간(기준·전주·전월·전년) / 월간(기준·전월·전년) / 연간(기준·전년·전전년)
 * 증감율 행 = (윗행 - 아랫행) / 아랫행 × 100, 판매횟수·판매총액·매출금액 3칸만 (PB DataWindow compute 그대로)
 * PB 와 같이 탭을 바꿔도 자동 조회하지 않고, 조회 버튼은 선택된 탭만 조회한다.
 */
import React, { useState, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import { SingleDatePicker, getToday } from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import { numFmt } from './formatUtils';

const MENU_ID = 'm_bsn_mst_term_analysis';

const TABS = [
  { key: 'week',  label: '주간 대비 매출 분석', labels: ['기준', '전주', '전월', '전년'] },
  { key: 'month', label: '월간 대비 매출 분석', labels: ['기준', '전월', '전년'] },
  // PB 연간 DataWindow 는 세 번째 행 제목이 '전월'로 되어 있으나 실제 자료는 2년 전(DATEADD(year,-2)) → '전전년'으로 표시
  { key: 'year',  label: '연간 대비 매출 분석', labels: ['기준', '전년', '전전년'] },
];

const RATE_KEYS = ['sb_ord_cnt', 'sb_real_amt', 'sb_rcb_amt'];

const fmtCell = (v, row) => {
  if (v === null || v === undefined || v === '') return '';
  return row._rate ? Number(v).toFixed(2) : numFmt(v);
};

/* PB d_bsn_mst_term_analysis_* 헤더 순서 */
const COLUMNS = [
  { key: '_label',        label: '*',       width: 80, align: 'center' },
  { key: 'sb_ord_cnt',    label: '판매횟수', width: 96,  align: 'right', format: fmtCell },
  { key: 'sb_real_amt',   label: '판매총액', width: 120, align: 'right', format: fmtCell },
  { key: 'sb_rcb_amt',    label: '매출금액', width: 120, align: 'right', format: fmtCell },
  { key: 'sb_gd_dst_amt', label: '상품할인', width: 100, align: 'right', format: fmtCell },
  { key: 'sb_dst_amt',    label: '주문할인', width: 100, align: 'right', format: fmtCell },
  { key: 'sb_cash_amt',   label: '현금결제', width: 110, align: 'right', format: fmtCell },
  { key: 'sb_crt_amt',    label: '카드결제', width: 110, align: 'right', format: fmtCell },
  { key: 'sb_pkg_cnt',    label: '포장횟수', width: 90,  align: 'right', format: fmtCell },
  { key: 'sb_dlr_cnt',    label: '배달횟수', width: 90,  align: 'right', format: fmtCell },
  { key: 'sb_shop_cnt',   label: '매장횟수', width: 90,  align: 'right', format: fmtCell },
  { key: 'sb_vst_cnt',    label: '방문객수', width: 90,  align: 'right', format: fmtCell },
  { key: 'sb_rtn_cnt',    label: '반품횟수', width: 90,  align: 'right', format: fmtCell },
  { key: 'sb_rtn_amt',    label: '반품금액', width: 100, align: 'right', format: fmtCell },
];

/** 기간 합계 행 사이에 증감율 행을 끼운다 (PB: 1행 대비 2행, 2행 대비 3행, …) */
const buildRows = (tab, res) => {
  const src = res?.rows || [];
  const out = [];
  src.forEach((r, i) => {
    out.push({ ...r, _label: tab.labels[i] });
    const next = src[i + 1];
    if (!next) return;
    const rate = { _label: '증감율', _rate: true };
    RATE_KEYS.forEach((k) => {
      const a = Number(r[k] || 0), b = Number(next[k] || 0);
      rate[k] = b !== 0 ? ((a - b) / b) * 100 : 0;
    });
    out.push(rate);
  });
  return out;
};

const BsnMstTermAnalysis = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [baseDt, setBaseDt] = useState(getToday());
  const [tab, setTab] = useState('week');
  const [results, setResults] = useState({});   // 탭별 조회 결과 (PB 처럼 탭마다 따로 유지)
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const curTab = TABS.find((t) => t.key === tab);
  const res = results[tab];
  const rows = useMemo(() => buildRows(curTab, res), [curTab, res]);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/bsn-mst-term-analysis/list', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
        kind: tab, base_dt: baseDt,
      });
      if (d) setResults((prev) => ({ ...prev, [tab]: d }));
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
        <span className="filter-label">기준일</span>
        <SingleDatePicker value={baseDt} onChange={setBaseDt} />
      </PageToolbar>

      <div className="tab-header">
        {TABS.map((t) => (
          <button type="button" key={t.key} className={`tab-btn ${tab === t.key ? 'active' : ''}`}
            onClick={() => setTab(t.key)}>{t.label}</button>
        ))}
        {res && (
          <span style={{ marginLeft: 'auto', alignSelf: 'center', paddingRight: 12, fontSize: 12, color: '#4b5563' }}>
            기준 기간 {res.fm_dt} ~ {res.to_dt}
          </span>
        )}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid menuId={MENU_ID} gridId={`dw_${tab}`} columns={COLUMNS} data={rows}
          showFooter={false} cancelField="" excelName={`기간대비분석_${curTab.label}`} sheetName={curTab.label}
          rowClassName={(r) => (r._rate ? 'subtotal-row' : '')}
          emptyMessage="조회 버튼을 눌러 데이터를 조회하세요." />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnMstTermAnalysis;
