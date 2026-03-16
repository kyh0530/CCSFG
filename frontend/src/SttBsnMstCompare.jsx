import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { numFmt } from './formatUtils';
import { useAbort } from './fetchUtils';
import './page-common.css';

/**
 * SttBsnMstCompare – 기간 대비 분석 화면
 *
 * PB 원본: w_stt_bsn_mst_compare_rtv
 * - 기준기간 vs 대비기간 매출 비교
 * - VAT 제외/포함 라디오 토글
 * - 계산필드: 매출금액, 일평균매출, 일평균빌수, 빌단가, 증감률
 * - 그룹(본사별) 소계 행 삽입
 */

const MENU_ID = 'stt_bsn_mst_compare';

/** 증감률 포맷 (색상 포함 JSX) */
const diffFmt = (v) => {
  if (v === null || v === undefined || v === '' || isNaN(v)) return '';
  const n = Number(v);
  const color = n < 0 ? '#dc2626' : n > 0 ? '#1d4ed8' : '#6b7280';
  const prefix = n > 0 ? '+' : '';
  return <span style={{ color, fontWeight: 600 }}>{prefix}{n.toFixed(1)}%</span>;
};

const safeDiv = (a, b) => (b ? a / b : 0);
const diffPct = (base, compare) => (!compare ? null : ((base - compare) / compare) * 100);

/* ──────────────────────────────────────────────
   데이터 가공: 계산필드 추가 + 그룹 소계 삽입
   ────────────────────────────────────────────── */
function processData(rawData, vatExclude) {
  const divisor = vatExclude ? 1.1 : 1;

  const computed = rawData.map((row, idx) => {
    const calRealAmt  = (row.sb_real_amt  || 0) - (row.sb_dst_amt  || 0);
    const calRealAmt2 = (row.sb_real_amt2 || 0) - (row.sb_dst_amt2 || 0);

    const cal_vos_amt  = Math.round(calRealAmt  / divisor);
    const cal_vos_amt2 = Math.round(calRealAmt2 / divisor);

    const day1 = row.day_cnt || 0, day2 = row.day_cnt2 || 0;
    const ord1 = row.sb_ord_cnt || 0, ord2 = row.sb_ord_cnt2 || 0;

    const cal_vos_avg_amt   = Math.round(safeDiv(cal_vos_amt, day1));
    const cal_vos_avg_amt2  = Math.round(safeDiv(cal_vos_amt2, day2));
    const cal_avg_bill_cnt  = Math.round(safeDiv(ord1, day1));
    const cal_avg_bill_cnt2 = Math.round(safeDiv(ord2, day2));
    const cal_avg_bill_amt  = Math.round(safeDiv(cal_vos_amt, ord1));
    const cal_avg_bill_amt2 = Math.round(safeDiv(cal_vos_amt2, ord2));

    return {
      ...row,
      _row_no: idx + 1,
      cal_vos_amt, cal_vos_avg_amt, cal_avg_bill_cnt, cal_avg_bill_amt,
      cal_vos_amt2, cal_vos_avg_amt2, cal_avg_bill_cnt2, cal_avg_bill_amt2,
      diff_amt_pct:      diffPct(cal_vos_amt,      cal_vos_amt2),
      diff_avg_pct:      diffPct(cal_vos_avg_amt,  cal_vos_avg_amt2),
      diff_bill_cnt_pct: diffPct(cal_avg_bill_cnt, cal_avg_bill_cnt2),
      diff_bill_amt_pct: diffPct(cal_avg_bill_amt, cal_avg_bill_amt2),
    };
  });

  /* 그룹(본사별) 소계 행 삽입 */
  const result = [];
  let currentGroup = null;
  let groupRows = [];

  const flushGroup = () => {
    if (groupRows.length === 0) return;
    result.push(...groupRows);
    const len = groupRows.length;
    const sumVos1     = groupRows.reduce((s, r) => s + r.cal_vos_amt, 0);
    const sumVos2     = groupRows.reduce((s, r) => s + r.cal_vos_amt2, 0);
    const sumDay1     = groupRows.reduce((s, r) => s + (r.day_cnt || 0), 0);
    const sumDay2     = groupRows.reduce((s, r) => s + (r.day_cnt2 || 0), 0);
    const avgVosAvg1  = Math.round(groupRows.reduce((s, r) => s + r.cal_vos_avg_amt, 0) / len);
    const avgVosAvg2  = Math.round(groupRows.reduce((s, r) => s + r.cal_vos_avg_amt2, 0) / len);
    const avgBillCnt1 = Math.round(groupRows.reduce((s, r) => s + r.cal_avg_bill_cnt, 0) / len);
    const avgBillCnt2 = Math.round(groupRows.reduce((s, r) => s + r.cal_avg_bill_cnt2, 0) / len);
    const avgBillAmt1 = Math.round(groupRows.reduce((s, r) => s + r.cal_avg_bill_amt, 0) / len);
    const avgBillAmt2 = Math.round(groupRows.reduce((s, r) => s + r.cal_avg_bill_amt2, 0) / len);

    result.push({
      _isSubtotal: true, _row_no: '',
      sbd_s_nm: '', shop_shop_nm: `[ ${currentGroup} ] 소계`,
      cal_vos_amt: sumVos1, cal_vos_avg_amt: avgVosAvg1,
      cal_avg_bill_cnt: avgBillCnt1, cal_avg_bill_amt: avgBillAmt1,
      day_cnt: sumDay1,
      cal_vos_amt2: sumVos2, cal_vos_avg_amt2: avgVosAvg2,
      cal_avg_bill_cnt2: avgBillCnt2, cal_avg_bill_amt2: avgBillAmt2,
      day_cnt2: sumDay2,
      diff_amt_pct:      diffPct(sumVos1, sumVos2),
      diff_avg_pct:      diffPct(avgVosAvg1, avgVosAvg2),
      diff_bill_cnt_pct: diffPct(avgBillCnt1, avgBillCnt2),
      diff_bill_amt_pct: diffPct(avgBillAmt1, avgBillAmt2),
    });
  };

  computed.forEach(row => {
    if (row.sbd_s_nm !== currentGroup) {
      flushGroup();
      currentGroup = row.sbd_s_nm;
      groupRows = [];
    }
    groupRows.push(row);
  });
  flushGroup();

  return result;
}

/* ──────────────────────────────────────────────
   컬럼 정의
   ────────────────────────────────────────────── */
function getColumns(vatExclude) {
  const amtLabel = vatExclude ? '매출금액(VAT제외)' : '매출금액(VAT포함)';
  return [
    { key: '_row_no',           label: 'No',           width: 45,  align: 'center' },
    { key: 'sbd_s_nm',         label: '본사',         width: 90 },
    { key: 'shop_shop_nm',     label: '매장명',       width: 130 },
    /* ── 기준기간 ── */
    { key: 'cal_vos_amt',      label: amtLabel,       width: 130, type: 'num' },
    { key: 'cal_vos_avg_amt',  label: '일평균매출',   width: 100, type: 'num' },
    { key: 'cal_avg_bill_cnt', label: '일평균빌수',   width: 90,  type: 'num' },
    { key: 'cal_avg_bill_amt', label: '빌단가',       width: 90,  type: 'num' },
    { key: 'day_cnt',          label: '판매일수',     width: 75,  type: 'num' },
    /* ── 증감률 ── */
    { key: 'diff_amt_pct',      label: '매출↕',    width: 80, align: 'right', format: diffFmt },
    { key: 'diff_avg_pct',      label: '일평균↕',  width: 80, align: 'right', format: diffFmt },
    { key: 'diff_bill_cnt_pct', label: '빌수↕',    width: 80, align: 'right', format: diffFmt },
    { key: 'diff_bill_amt_pct', label: '빌단가↕',  width: 80, align: 'right', format: diffFmt },
    /* ── 대비기간 ── */
    { key: 'cal_vos_amt2',      label: amtLabel,       width: 130, type: 'num' },
    { key: 'cal_vos_avg_amt2',  label: '일평균매출',   width: 100, type: 'num' },
    { key: 'cal_avg_bill_cnt2', label: '일평균빌수',   width: 90,  type: 'num' },
    { key: 'cal_avg_bill_amt2', label: '빌단가',       width: 90,  type: 'num' },
    { key: 'day_cnt2',          label: '판매일수',     width: 75,  type: 'num' },
  ];
}

/* ──────────────────────────────────────────────
   메인 컴포넌트
   ────────────────────────────────────────────── */
const SttBsnMstCompare = ({ user, onClose }) => {
  const { apiFetch } = useAbort();

  /* ── 필터 (PageToolbar 연동) ── */
  const [filters, setFilters] = useState({
    h_id:    user?.h_id    || '',
    s_id:    user?.s_id    || '',
    b_id:    user?.b_id    || '',
    shop_id: user?.shop_id || 'ALL',
  });

  /* ── 날짜 (DateRangePicker 패턴) ── */
  const [dates, setDates]               = useState(getDefaultDates());
  const [compareDates, setCompareDates] = useState(getDefaultDates());

  /* ── 조건 ── */
  const [vatExclude, setVatExclude] = useState(true);

  /* ── 데이터 ── */
  const [rawData, setRawData]   = useState([]);
  const [loading, setLoading]   = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다. 재로그인하세요.'); return; }

    setLoading(true);
    try {
      const json = await apiFetch('/api/stt/bsn-compare', {
        h_id,
        s_id:    filters.s_id || '',
        b_id:    filters.b_id || '',
        shop_id: filters.shop_id || 'ALL',
        fm_dt:   dates.fromDate,
        to_dt:   dates.toDate,
        fm_dt2:  compareDates.fromDate,
        to_dt2:  compareDates.toDate,
      });
      if (!json) return;
      setRawData(json.data || []);
      setSearched(true);
    } catch (err) {
      showMsg(`조회 오류: ${err.message}`);
      setRawData([]);
    } finally {
      setLoading(false);
    }
  }, [filters, user, dates, compareDates]);

  /* ── 버튼 핸들러 ── */
  const onButton = (action) => {
    if (action === 'search') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
      doSearch();
    }
    if (action === 'close') onClose?.();
  };

  /* ── 가공 데이터 (VAT에 따라 재계산) ── */
  const gridData = useMemo(() => processData(rawData, vatExclude), [rawData, vatExclude]);
  const columns  = useMemo(() => getColumns(vatExclude), [vatExclude]);

  /* ── 소계행 스타일 ── */
  const subtotalRowClass = useCallback((row) => {
    return row._isSubtotal ? 'subtotal-row' : '';
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* ── PageToolbar ── */}
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user}
          filters={filters}
          onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: false, save: false, close: true }}
          onButton={onButton}
        >
          <DateRangePicker
            fromDate={dates.fromDate}
            toDate={dates.toDate}
            onChange={setDates}
            label="기준"
          />
          <DateRangePicker
            fromDate={compareDates.fromDate}
            toDate={compareDates.toDate}
            onChange={setCompareDates}
            label="대비"
            showPreset
          />
          <div className="toolbar-radio-group">
            <label>
              <input type="radio" name="vat" checked={vatExclude}
                onChange={() => setVatExclude(true)} />
              <span>VAT제외</span>
            </label>
            <label>
              <input type="radio" name="vat" checked={!vatExclude}
                onChange={() => setVatExclude(false)} />
              <span>VAT포함</span>
            </label>
          </div>
        </PageToolbar>
      </div>

      {/* ── 기간 표시 배너 ── */}
      {rawData.length > 0 && (
        <div style={{
          display: 'flex', gap: 0, fontSize: 11.5, fontWeight: 500,
          borderBottom: '1px solid #e5e7eb', flexShrink: 0,
        }}>
          <div style={{ flex: 1, padding: '5px 12px', background: '#eff6ff', color: '#1e40af', textAlign: 'center' }}>
            기준 : {dates.fromDate} ~ {dates.toDate}
          </div>
          <div style={{ width: 320, padding: '5px 12px', background: '#f0fdf4', color: '#166534', textAlign: 'center' }}>
            증감률
          </div>
          <div style={{ flex: 1, padding: '5px 12px', background: '#fef2f2', color: '#991b1b', textAlign: 'center' }}>
            대비 : {compareDates.fromDate} ~ {compareDates.toDate}
          </div>
        </div>
      )}

      {/* ── 그리드 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={columns}
          data={gridData}
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          excelName="기간대비분석"
          sheetName="대비분석"
          cancelField="_never_cancel"
          showFooter
          rowClassName={subtotalRowClass}
        />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SttBsnMstCompare;
