/**
 * SttBsnMstShopDay – 매장별 일자분석 (매출분석 > 매장별 일자분석)
 * PB 원본: w_stt_bsn_mst_shop_day (ccBsn_stt.pbl) / 메뉴 m_stt_bsn_mst_shop_day
 * API: backend/business/stt_bsn_mst_shop_day_router.py (/api/stt-bsn-mst-shop-day)
 *
 * PB d_stt_bsn_mst_shop_day crosstab 그대로:
 *   행 = 브랜드명·매장명·매장 개점일 / 열 = 영업일(yyyy.mm.dd, 자료 있는 날만) / 값 = 순매출(마감 매출 - 할인)
 *   오른쪽 Grand Total = 행 합계, 브랜드마다 '<브랜드> Total' 소계 줄, 맨 아래 Grand Total 줄
 *   정렬: 브랜드 순서·브랜드명·매장명·개점일·매장 순서 / 브랜드명은 같은 브랜드 안에서 첫 줄만 표시(PB sparse)
 * PB 에서 보이는 탭 '일자별' 하나만 전환(결제·할인 탭 PB 숨김).
 */
import React, { useState, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import MonthPicker from './MonthPicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import { numFmt } from './formatUtils';

const MENU_ID = 'm_stt_bsn_mst_shop_day';

const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const amtFmt = (v) => (v === null || v === undefined || v === '' ? '' : numFmt(v));

/** 오름차순 비교 — null 은 앞 (PB/SQL 정렬과 같게) */
const cmp = (a, b) => {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  return a < b ? -1 : 1;
};

/** (매장, 영업일) 행 → 교차표 (행: 브랜드·매장·개점일 / 열: 영업일) + 브랜드 소계·전체 합계 */
const buildPivot = (rows) => {
  const dates = [...new Set(rows.map((r) => r.bsn_dt))].sort();
  const dtKey = (d) => `d_${d.replace(/-/g, '')}`;
  const byRow = new Map();
  rows.forEach((r) => {
    // PB crosstab 행 기준 = 표시 컬럼 값 (브랜드명·매장명·개점일·브랜드 순서·매장 순서)
    const k = [r.s_nm, r.shop_nm, r.shop_open_dt, r.sub_sort_no, r.shop_sort_no].join('\u0001');
    let o = byRow.get(k);
    if (!o) {
      o = { s_nm: r.s_nm, shop_nm: r.shop_nm, shop_open_dt: r.shop_open_dt,
            sub_sort_no: r.sub_sort_no, shop_sort_no: r.shop_sort_no, grand: 0 };
      byRow.set(k, o);
    }
    const ck = dtKey(r.bsn_dt);
    o[ck] = (o[ck] || 0) + Number(r.sb_real_amt || 0);
    o.grand += Number(r.sb_real_amt || 0);
  });
  const list = [...byRow.values()].sort((a, b) =>
    cmp(a.sub_sort_no, b.sub_sort_no) || cmp(a.s_nm, b.s_nm) || cmp(a.shop_nm, b.shop_nm)
    || cmp(a.shop_open_dt, b.shop_open_dt) || cmp(a.shop_sort_no, b.shop_sort_no));

  const addTo = (acc, r) => {
    dates.forEach((d) => { const k = dtKey(d); if (r[k] != null) acc[k] = (acc[k] || 0) + r[k]; });
    acc.grand = (acc.grand || 0) + r.grand;
  };
  const data = [];
  const total = { s_nm: 'Grand Total', _isSubtotal: true };
  let sub = null;
  list.forEach((r) => {
    if (!sub || sub._brand !== r.s_nm) {           // PB group by subsidiary_s_nm
      if (sub) data.push(sub);
      sub = { _brand: r.s_nm, s_nm: `${r.s_nm} Total`, _isSubtotal: true };
      data.push({ ...r });
    } else {
      data.push({ ...r, _sparse: true });
    }
    addTo(sub, r);
    addTo(total, r);
  });
  if (sub) data.push(sub);
  if (list.length) data.push(total);

  const columns = [
    { key: 's_nm', label: '브랜드명', width: 160, align: 'center',
      format: (v, row) => (row?._sparse ? '' : v) },
    { key: 'shop_nm', label: '매장명', width: 180 },
    { key: 'shop_open_dt', label: '매장 개점일', width: 100, align: 'center',
      format: (v) => (v ? String(v).slice(0, 10) : '') },
    ...dates.map((d) => ({ key: dtKey(d), label: d.replace(/-/g, '.'), width: 100, align: 'right', format: amtFmt })),
    { key: 'grand', label: 'Grand Total', width: 130, align: 'right', format: amtFmt },
  ];
  return { columns, data };
};

const SttBsnMstShopDay = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [ym, setYm] = useState(thisMonth());
  const [rows, setRows] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const pivot = useMemo(() => buildPivot(rows || []), [rows]);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/stt-bsn-mst-shop-day/list', {
        h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL', ym,
      });
      if (d) setRows(d);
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
        <MonthPicker value={ym} onChange={setYm} label="조회월" />
      </PageToolbar>

      <div className="tab-header">
        <button type="button" className="tab-btn active">일자별</button>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid key={pivot.columns.length} menuId={MENU_ID} gridId="dw_1" columns={pivot.columns} data={pivot.data}
          showFooter={false} cancelField="" excelName={`매장별일자분석_${ym}`} sheetName="일자별"
          rowClassName={(r) => (r._isSubtotal ? 'subtotal-row' : '')}
          emptyMessage={rows ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SttBsnMstShopDay;
