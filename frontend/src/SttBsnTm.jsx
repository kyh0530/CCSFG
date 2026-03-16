import React, { useState, useCallback, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import './page-common.css';

/**
 * SttBsnTm – 시간대별 분석
 *
 * PB 원본: w_stt_bsn_tm
 *   - 탭1: 시간대별 매출 분석 (d_stt_bsn_tm_crg)
 *   - 탭2: 시간대별 건수 분석 (d_stt_bsn_tm_bill_cnt)
 *
 * 매장 검색 조건 제거 → user props의 h_id, s_id, shop_id 직접 사용
 */

/* ── 탭1: 시간대별 매출 분석 컬럼 정의 ── */
const CRG_COLUMNS = [
  { key: 'tmmr_nm',        label: '분류명',    width: 80,  align: 'center' },
  { key: 'tm_id',          label: '시간대',    width: 70,  align: 'center' },
  { key: 'bsn_dt',         label: '판매일',    width: 65,  type: 'num' },
  { key: 'sbt_amt',        label: '총 금액',   width: 100, type: 'num' },
  { key: 'sbt_rtn_amt',    label: '반품 금액', width: 90,  type: 'num' },
  { key: 'sbt_ccl_amt',    label: '취소 금액', width: 90,  type: 'num' },
  { key: 'sbt_gd_dst_amt', label: '단품 할인', width: 90,  type: 'num' },
  { key: 'sbt_dst_amt',    label: '주문 할인', width: 90,  type: 'num' },
  { key: 'cal_real_amt',   label: '매출 금액', width: 110, type: 'num' },
  { key: 'pct_real_amt',   label: '매출비율',  width: 75,  align: 'right',
    format: (v) => v != null ? (v * 100).toFixed(2) + '%' : '' },
  { key: 'real_cnt',       label: '매출 건수', width: 80,  type: 'num' },
  { key: 'pct_real_cnt',   label: '건수비율',  width: 75,  align: 'right',
    format: (v) => v != null ? (v * 100).toFixed(2) + '%' : '' },
  { key: 'sbt_vos_amt',    label: '공급가액',  width: 100, type: 'num' },
  { key: 'sbt_tax_amt',    label: '세액',      width: 100, type: 'num' },
  { key: 'sbt_taxf_amt',   label: '면세액',    width: 100, type: 'num' },
  { key: 'sbt_ord_cnt',    label: '판매 건수', width: 80,  type: 'num' },
  { key: 'sbt_ccl_cnt',    label: '취소 건수', width: 80,  type: 'num' },
  { key: 'sbt_rtn_cnt',    label: '반품 건수', width: 80,  type: 'num' },
  { key: 'sbt_pkg_cnt',    label: '포장 건수', width: 80,  type: 'num' },
  { key: 'sbt_dlr_cnt',    label: '배달 건수', width: 80,  type: 'num' },
  { key: 'sbt_shop_cnt',   label: '매장 건수', width: 80,  type: 'num' },
  { key: 'sbt_rcb_amt',    label: '결제금액',  width: 100, type: 'num' },
  { key: 'sbt_cash_amt',   label: '현금금액',  width: 100, type: 'num' },
  { key: 'sbt_crt_amt',    label: '카드금액',  width: 100, type: 'num' },
  { key: 'sbt_vcr_amt',    label: '상품권',    width: 100, type: 'num' },
  { key: 'sbt_tick_amt',   label: '미수금액',  width: 100, type: 'num' },
  { key: 'sbt_pnt_amt',    label: '포인트',    width: 100, type: 'num' },
  { key: 'sbt_vst_cnt',    label: '총객수',    width: 80,  type: 'num' },
  { key: 'sbt_vst_1st_cnt',label: '1ST',       width: 80,  type: 'num' },
  { key: 'sbt_vst_2nd_cnt',label: '2ND',       width: 80,  type: 'num' },
];

/* ── 탭2: 시간대별 요일 건수 컬럼 정의 (일~토 순) ── */
const BILL_CNT_COLUMNS = [
  { key: 'tmmr_nm', label: '그룹',   width: 100, align: 'center' },
  { key: 'tm_id',   label: '시간대', width: 80,  align: 'center' },
  { key: 'sun',     label: '일',     width: 70,  type: 'num', headerStyle: { color: '#dc2626', fontWeight: 700 } },
  { key: 'mon',     label: '월',     width: 70,  type: 'num' },
  { key: 'tue',     label: '화',     width: 70,  type: 'num' },
  { key: 'wed',     label: '수',     width: 70,  type: 'num' },
  { key: 'thu',     label: '목',     width: 70,  type: 'num' },
  { key: 'fri',     label: '금',     width: 70,  type: 'num' },
  { key: 'sat',     label: '토',     width: 70,  type: 'num', headerStyle: { color: '#2563eb', fontWeight: 700 } },
];


const SttBsnTm = ({ user, onClose }) => {
  const { apiFetch } = useAbort();

  /* ── 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '',
    s_id: user?.s_id || '',
    b_id: user?.b_id || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [sbtSt, setSbtSt] = useState('STO');       // STO=VAT제외, STS=VAT포함
  const [activeTab, setActiveTab] = useState(0);    // 0=매출분석, 1=건수분석

  const [crgData, setCrgData] = useState([]);
  const [billData, setBillData] = useState([]);
  const [crgLoading, setCrgLoading] = useState(false);
  const [billLoading, setBillLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  /* ── 탭1: 매출 분석 조회 ── */
  const doSearchCrg = useCallback(async () => {
    if (!filters.h_id || !filters.s_id) {
      showMsg('본사/지사 정보가 없습니다.');
      return;
    }
    setCrgLoading(true);
    try {
      const d = await apiFetch('/api/stt-bsn-tm/crg', {
        h_id: filters.h_id,
        s_id: filters.s_id,
        shop_id: filters.shop_id || 'ALL',
        sbt_st: sbtSt,
        fm_dt: dates.fromDate,
        to_dt: dates.toDate,
      });
      if (!d) return;
      if (!d.data?.length) {
        showMsg('조회된 데이터가 없습니다.');
        setCrgData([]);
        return;
      }
      setCrgData(d.data);
    } catch (e) {
      showMsg(e.message);
    } finally {
      setCrgLoading(false);
    }
  }, [filters, sbtSt, dates]);

  /* ── 탭2: 건수 분석 조회 ── */
  const doSearchBill = useCallback(async () => {
    if (!filters.h_id || !filters.s_id) {
      showMsg('본사/지사 정보가 없습니다.');
      return;
    }
    if (!filters.shop_id || filters.shop_id === 'ALL') {
      showMsg('매장을 선택해야 합니다.');
      return;
    }
    setBillLoading(true);
    try {
      const d = await apiFetch('/api/stt-bsn-tm/bill-cnt', {
        h_id: filters.h_id,
        s_id: filters.s_id,
        shop_id: filters.shop_id,
        fm_dt: dates.fromDate,
        to_dt: dates.toDate,
      });
      if (!d) return;
      if (!d.data?.length) {
        showMsg('조회된 데이터가 없습니다.');
        setBillData([]);
        return;
      }
      setBillData(d.data);
    } catch (e) {
      showMsg(e.message);
    } finally {
      setBillLoading(false);
    }
  }, [filters, dates]);

  /* ── 조회 버튼 핸들러 ── */
  const doSearch = useCallback(() => {
    if (activeTab === 0) doSearchCrg();
    else doSearchBill();
  }, [activeTab, doSearchCrg, doSearchBill]);

  const onButton = useCallback((action) => {
    if (action === 'search') doSearch();
    else if (action === 'close') onClose?.();
  }, [doSearch, onClose]);

  /* ── 탭1 데이터: 계산 컬럼 추가 (cal_real_amt, real_cnt, 비율) ── */
  const processedCrgData = useMemo(() => {
    if (!crgData.length) return [];

    // 1) 계산 컬럼 추가
    const rows = crgData.map(row => ({
      ...row,
      cal_real_amt: (row.sbt_real_amt || 0) - (row.sbt_dst_amt || 0),
      real_cnt: (row.sbt_ord_cnt || 0) - (row.sbt_ccl_cnt || 0),
    }));

    // 2) 전체 합계로 비율 계산
    const totalRealAmt = rows.reduce((s, r) => s + r.cal_real_amt, 0);
    const totalRealCnt = rows.reduce((s, r) => s + r.real_cnt, 0);

    return rows.map(row => ({
      ...row,
      pct_real_amt: totalRealAmt ? row.cal_real_amt / totalRealAmt : 0,
      pct_real_cnt: totalRealCnt ? row.real_cnt / totalRealCnt : 0,
    }));
  }, [crgData]);


  /* ── 탭2: 행 최대값(시간대 내 요일 최대) / 열 최대값(요일 내 시간대 최대) ── */
  const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

  const billHighlight = useMemo(() => {
    if (!billData.length) return { rowMax: {}, colMax: {} };

    // 행 최대: 각 행(시간대)에서 가장 큰 요일 값
    const rowMax = {};
    billData.forEach((row, idx) => {
      let max = -1;
      DAY_KEYS.forEach(k => { if ((row[k] || 0) > max) max = row[k] || 0; });
      if (max > 0) {
        rowMax[idx] = new Set();
        DAY_KEYS.forEach(k => { if ((row[k] || 0) === max) rowMax[idx].add(k); });
      }
    });

    // 열 최대: 각 요일에서 가장 큰 시간대 값
    const colMax = {};
    DAY_KEYS.forEach(k => {
      let max = -1;
      billData.forEach(row => { if ((row[k] || 0) > max) max = row[k] || 0; });
      if (max > 0) {
        colMax[k] = new Set();
        billData.forEach((row, idx) => { if ((row[k] || 0) === max) colMax[k].add(idx); });
      }
    });

    return { rowMax, colMax };
  }, [billData]);

  const billCellClassName = useCallback((row, col, rowIdx) => {
    if (!DAY_KEYS.includes(col.key)) return '';
    const isRowMax = billHighlight.rowMax[rowIdx]?.has(col.key);
    const isColMax = billHighlight.colMax[col.key]?.has(rowIdx);
    if (isRowMax && isColMax) return 'cell-highlight-both';
    if (isRowMax) return 'cell-highlight-row';
    if (isColMax) return 'cell-highlight-col';
    return '';
  }, [billHighlight]);


  /* ── 렌더링 ── */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>

      {/* 하이라이트 스타일 */}
      <style>{`
        .cell-highlight-row {
          font-weight: 700;
          background: #dbeafe !important;
          color: #1e40af;
        }
        .cell-highlight-col {
          font-weight: 700;
          background: #fef3c7 !important;
          color: #b45309;
        }
        .cell-highlight-both {
          font-weight: 700;
          background: #dcfce7 !important;
          color: #15803d;
          box-shadow: inset 0 0 0 2px #22c55e;
        }
      `}</style>

      {/* ── 툴바 ── */}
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
          label="기간"
        />
        {activeTab === 0 && (
          <div className="toolbar-radio-group">
            <label>
              <input type="radio" name="sbt_st" value="STO"
                checked={sbtSt === 'STO'} onChange={() => setSbtSt('STO')} />
              <span>VAT제외</span>
            </label>
            <label>
              <input type="radio" name="sbt_st" value="STS"
                checked={sbtSt === 'STS'} onChange={() => setSbtSt('STS')} />
              <span>VAT포함</span>
            </label>
          </div>
        )}
      </PageToolbar>

      {/* ── 탭 헤더 ── */}
      <div className="tab-header">
        <button className={`tab-btn ${activeTab === 0 ? 'active' : ''}`}
          onClick={() => setActiveTab(0)}>시간대별 매출 분석</button>
        <button className={`tab-btn ${activeTab === 1 ? 'active' : ''}`}
          onClick={() => setActiveTab(1)}>시간대별 건수 분석</button>
      </div>

      {/* ── 탭 본문 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {activeTab === 0 && (
          <DataGrid
            menuId="stt_bsn_tm"
            gridId="dw_1"
            columns={CRG_COLUMNS}
            data={processedCrgData}
            loading={crgLoading}
            emptyMessage="조회 버튼을 눌러 시간대별 매출을 조회하세요."
            excelName="시간대별_매출분석"
            sheetName="매출분석"
            showFooter={true}
          />
        )}
        {activeTab === 1 && (
          <DataGrid
            menuId="stt_bsn_tm"
            gridId="dw_2"
            columns={BILL_CNT_COLUMNS}
            data={billData}
            loading={billLoading}
            emptyMessage={
              (!filters.shop_id || filters.shop_id === 'ALL')
                ? '매장을 선택한 후 조회하세요. (전체 매장은 지원하지 않습니다)'
                : '조회 버튼을 눌러 시간대별 건수를 조회하세요.'
            }
            excelName="시간대별_건수분석"
            sheetName="건수분석"
            showFooter={true}
            cellClassName={billCellClassName}
          />
        )}
      </div>
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SttBsnTm;