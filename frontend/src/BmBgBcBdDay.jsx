import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import { numFmt } from './formatUtils';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';

/**
 * BmBgBcBdDay – 일 매출 통합 현황
 * PB: w_bm_bg_bc_bd_day / 메뉴 ID: m_bm_bg_bc_bd_day
 *
 * 특이사항:
 *   - sct_rtv_st='R' (유통업): 주문시간, 취소금액, 객수 컬럼 숨김
 *   - POS 검색: 클라이언트 사이드 필터
 *   - 행 클릭: 오른쪽 영수증 패널 (API 조회, f_make_receipt 로직 기반)
 *   - 취소행: live_yn='N' → DataGrid cancelField 처리
 */

const MENU_ID = 'm_bm_bg_bc_bd_day';

/** 영수증 전용: 금액 포맷 (천단위 콤마 + ' 원') */
const rcptFmt = (v) => {
  if (v === null || v === undefined || v === '') return '-';
  const n = Number(v);
  return isNaN(n) ? String(v) : numFmt(n) + ' 원';
};

// ── 컬럼 정의 ──
const buildColumns = (isRetail) => [
  { key: '_row_no',      label: 'No',       width: 45,  align: 'right'  },
  { key: 'shop_shop_nm', label: '매장명',   width: 120, align: 'left'   },
  { key: 'bsn_dt',       label: '일자',     width: 90,  align: 'center' },
  { key: 'bsn_no',       label: '판매번호', width: 65,  align: 'right'  },
  ...(!isRetail ? [{ key: 'b_odr_dt', label: '주문시간', width: 130, align: 'center' }] : []),
  { key: 'b_crg_dt',     label: '결제시간',  width: 130, align: 'center' },
  { key: 'b_crg_pos_id', label: 'POS',       width: 80,  align: 'center' },
  { key: 'gd_nm',        label: '상품명',    width: 200, align: 'left'   },
  { key: 'b_rcb_amt',    label: '결제금액',  width: 90,  align: 'right', type: 'num' },
  { key: 'b_dst_amt',    label: '할인금액',  width: 90,  align: 'right', type: 'num' },
  { key: 'b_crt_amt',    label: '카드',      width: 80,  align: 'right', type: 'num' },
  { key: 'b_cash_amt',   label: '현금',      width: 80,  align: 'right', type: 'num' },
  { key: 'b_etc_amt',    label: '선불카드',  width: 90,  align: 'right', type: 'num' },
  { key: 'b_pnt_amt',    label: '간편결제',  width: 90,  align: 'right', type: 'num' },
  ...(!isRetail ? [{ key: 'b_ccl_amt', label: '취소금액', width: 90, align: 'right', type: 'num' }] : []),
  ...(!isRetail ? [{ key: 'b_vst_cnt', label: '객수', width: 55, align: 'right', type: 'num' }] : []),
  { key: 'live_yn',      label: '상태',      width: 50,  align: 'center', format: v => v === 'N' ? '취소' : '' },
];

// ────────────────────────────────────────────
// 영수증 UI 서브 컴포넌트
// ────────────────────────────────────────────
const Dash  = () => <div style={{ borderTop: '1px dashed #bbb', margin: '8px 0' }} />;
const Solid = () => <div style={{ borderTop: '2px solid #333', margin: '8px 0' }} />;

/** 라벨-값 한 줄 */
const RRow = ({ label, value, accent, bold }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between',
    gap: 4, marginBottom: 4, lineHeight: 1.4 }}>
    <span style={{ color: '#555', fontSize: 12, whiteSpace: 'nowrap',
      minWidth: 58, fontWeight: bold ? 700 : 400 }}>{label}</span>
    <span style={{ fontWeight: bold ? 700 : 500, textAlign: 'right',
      fontSize: 12, wordBreak: 'break-all',
      color: accent ? '#c62828' : '#111' }}>{value}</span>
  </div>
);

/** 상품 한 줄 */
const GoodRow = ({ nm, barcode, uc, qty, realAmt, dstAmt, dstNm, cancelled: isCancelled }) => (
  <div style={{ marginBottom: 6, borderBottom: '1px dotted #e0e0e0', paddingBottom: 5 }}>
    <div style={{ fontWeight: 600, fontSize: 12, color: '#111',
      textDecoration: isCancelled ? 'line-through' : 'none' }}>{nm}</div>
    {dstAmt !== 0 && (
      <div style={{ fontSize: 11, color: '#c62828', textAlign: 'right' }}>
        (할인: {dstNm}  {numFmt(Math.abs(dstAmt))})
      </div>
    )}
    <div style={{ display: 'flex', justifyContent: 'space-between',
      fontSize: 11, color: '#444', marginTop: 2 }}>
      <span style={{ color: '#888' }}>{barcode}</span>
      <span>
        {numFmt(uc)} × {numFmt(qty)} ={' '}
        <strong style={{ color: '#111' }}>{numFmt(realAmt)}</strong>
      </span>
    </div>
  </div>
);

/** 결제수단 한 줄 */
const PayRow = ({ label, value, detail }) => (
  <div style={{ marginBottom: 5 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
      <span style={{ color: '#444', fontWeight: 500 }}>{label}</span>
      <span style={{ fontWeight: 600, color: '#111' }}>{numFmt(value)} 원</span>
    </div>
    {detail && detail.map((d, i) => (
      <div key={i} style={{ fontSize: 11, color: '#666', paddingLeft: 8, marginTop: 1 }}>{d}</div>
    ))}
  </div>
);

// ── 영수증 패널 ──
const ReceiptPanel = ({ receipt, loading, isRetail }) => {
  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center',
        height: '100%', color: '#aaa', fontSize: 12 }}>불러오는 중...</div>
    );
  }
  if (!receipt) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center',
        justifyContent: 'center', height: '100%', color: '#ccc',
        fontSize: 12, textAlign: 'center', gap: 10 }}>
        <span style={{ fontSize: 36 }}>🧾</span>
        <span>행을 선택하면<br/>영수증이 표시됩니다</span>
      </div>
    );
  }

  const { shop, mst, goods, payments, customer, discounts } = receipt;
  const cancelled = mst?.live_yn === 'N';
  const isReturn  = mst?.b_rtn_st === 'C';

  return (
    <div style={{
      fontFamily: "'Malgun Gothic', '맑은 고딕', sans-serif",
      fontSize: 12, color: '#111',
      background: '#fff', padding: '14px 14px',
      overflowY: 'auto', height: '100%', boxSizing: 'border-box',
    }}>
      {/* ── 헤더 ── */}
      <div style={{ textAlign: 'center', marginBottom: 10 }}>
        <div style={{ fontSize: 15, fontWeight: 800, letterSpacing: 4,
          color: '#111', marginBottom: 3 }}>영 수 증</div>
        {cancelled && (
          <div style={{ display: 'inline-block', background: '#c62828', color: '#fff',
            borderRadius: 3, padding: '2px 12px', fontSize: 12,
            fontWeight: 800, letterSpacing: 3, marginBottom: 4 }}>취 소</div>
        )}
        {isReturn && (
          <div style={{ fontSize: 11, color: '#c62828', fontWeight: 600 }}>반품 영수증</div>
        )}
        <div style={{ fontWeight: 700, fontSize: 14, color: '#111', marginTop: 2 }}>
          {shop?.shop_nm || ''}
        </div>
        {shop?.shop_onr_nm && (
          <div style={{ fontSize: 11, color: '#444', marginTop: 1 }}>
            {shop.shop_onr_nm}{shop.shop_key_tel ? `  ${shop.shop_key_tel}` : ''}
          </div>
        )}
        {shop?.shop_ads_info && (
          <div style={{ fontSize: 11, color: '#555' }}>{shop.shop_ads_info}</div>
        )}
        {shop?.shop_biz_no && (
          <div style={{ fontSize: 11, color: '#555' }}>
            사업자번호: {shop.shop_biz_no.replace(/(\d{3})(\d{2})(\d{5})/, '$1-$2-$3')}
          </div>
        )}
      </div>

      <Dash />

      {/* ── 기본 정보 ── */}
      <RRow label="결제시간" value={mst?.b_crg_dt || '-'} />
      <RRow label="빌번호"   value={mst?.bsn_no ?? '-'} />
      {!isRetail && mst?.b_odr_dt && <RRow label="주문시간" value={mst.b_odr_dt} />}
      {isReturn && (
        <RRow label="원주문" value={`${mst.b_rtn_bsn_dt?.slice(0,10) || ''} / ${mst.b_rtn_bsn_no || ''}`} accent />
      )}

      <Dash />

      {/* ── 상품 목록 ── */}
      {goods?.length > 0 && (
        <>
          {goods.map((g, i) => (
            <GoodRow key={i}
              nm={g.gd_nm} barcode={g.gd_barcode}
              uc={g.bg_uc} qty={g.bg_qty} realAmt={g.bg_real_amt}
              dstAmt={g.bg_gd_dst_amt} dstNm={g.dst_nm}
              cancelled={cancelled}
            />
          ))}
          <Dash />
        </>
      )}

      {/* ── 소계 / 할인 / 받을금액 ── */}
      <RRow label="주문합계"  value={rcptFmt(mst?.b_real_amt)} />
      {mst?.b_dst_amt > 0 && (
        <RRow label="전체할인" value={rcptFmt(mst.b_dst_amt)} accent />
      )}
      {discounts?.length > 0 && discounts.map((d, i) => (
        <div key={i} style={{ fontSize: 11, color: '#c62828', textAlign: 'right', marginBottom: 2 }}>
          └ {d.dst_nm}: {numFmt(Math.abs(d.bd_amt))} 원
        </div>
      ))}
      {!cancelled && (
        <RRow label="받을금액"
          value={rcptFmt((mst?.b_real_amt || 0) - (mst?.b_dst_amt || 0) + (mst?.b_trd_amt || 0))}
        />
      )}
      <RRow label="　공급가액" value={rcptFmt(mst?.b_vos_amt)} />
      <RRow label="　부가세액"  value={rcptFmt(mst?.b_tax_amt)} />

      <Solid />

      {/* ── 결제금액 ── */}
      {!cancelled && mst?.b_rcb_amt > 0 && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between',
            alignItems: 'baseline', padding: '4px 0 2px' }}>
            <span style={{ fontWeight: 800, fontSize: 14, color: '#111' }}>결제금액</span>
            <span style={{ fontWeight: 800, fontSize: 16, color: '#1565c0' }}>
              {rcptFmt(mst.b_rcb_amt)}
            </span>
          </div>
          <Dash />
        </>
      )}

      {/* ── 결제 수단 ── */}
      {payments?.length > 0 && (
        <>
          {payments.map((p, i) => (
            <PayRow key={i} label={p.label} value={p.bc_amt} detail={p.detail} />
          ))}
          <Dash />
        </>
      )}

      {/* ── 고객 정보 / 포인트 ── */}
      {customer && (
        <>
          <RRow label="고객명"   value={customer.cs_nm || '-'} bold />
          <RRow label="전화번호" value={customer.cs_mst_tel ? customer.cs_mst_tel.replace(/^(\d{2,3})-?(\d{3,4})-?(\d{4})$/, '$1-****-$3') : '-'} />
          {!cancelled && (
            <>
              {(customer.cse_use_pnt !== 0 || customer.cpe_amt !== 0) && (
                <RRow label="사용포인트"
                  value={`적립 ${numFmt(customer.cse_use_pnt||0)}  충전 ${numFmt(customer.cpe_amt||0)}`}
                  accent />
              )}
              {customer.cse_add_pnt !== 0 && (
                <RRow label="적립포인트" value={`${numFmt(customer.cse_add_pnt||0)}`} />
              )}
              {(customer.cs_avb_pnt !== 0 || customer.cpe_avb_amt !== 0) && (
                <RRow label="잔여포인트"
                  value={`적립 ${numFmt(customer.cs_avb_pnt||0)}  충전 ${numFmt(customer.cpe_avb_amt||0)}`}
                />
              )}
              {((customer.cs_avb_pnt || 0) + (customer.cpe_avb_amt || 0)) !== 0 && (
                <RRow label="합산포인트"
                  value={`${numFmt((customer.cs_avb_pnt||0)+(customer.cpe_avb_amt||0))}`}
                  bold
                />
              )}
            </>
          )}
          <Dash />
        </>
      )}

      <div style={{ textAlign: 'center', color: '#aaa', fontSize: 11, letterSpacing: 1 }}>
        {cancelled ? '* 취소된 거래입니다 *' : '* 감사합니다 *'}
      </div>
    </div>
  );
};

// ────────────────────────────────────────────
// 메인 컴포넌트
// ────────────────────────────────────────────
const BmBgBcBdDay = ({ user, onClose, initParams }) => {
  const { apiFetch } = useAbort();
  const isRetail = user?.sct_rtv_st === 'R';
  const columns  = useMemo(() => buildColumns(isRetail), [isRetail]);

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [searched, setSearched] = useState(false);

  const [filters, setFilters] = useState({
    h_id:    initParams?.h_id    || user?.h_id    || '',
    s_id:    initParams?.s_id    || user?.s_id    || '',
    b_id:    initParams?.b_id    || user?.b_id    || '',
    shop_id: initParams?.shop_id || user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(
    initParams?.bsn_dt
      ? { fromDate: initParams.bsn_dt, toDate: initParams.bsn_dt }
      : getDefaultDates()
  );
  const [posSearch, setPosSearch] = useState('');
  const [rawData,   setRawData]   = useState([]);
  const [loading,   setLoading]   = useState(false);

  // 영수증 상태
  const [receipt,        setReceipt]        = useState(null);
  const [receiptLoading, setReceiptLoading] = useState(false);

  /* ── 검증 ── */
  const validate = useCallback(() => {
    if (!filters.h_id && !user?.h_id) { showMsg('본사 정보가 없습니다. 재로그인하세요.', 'warning'); return false; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return false; }
    if (!dates.fromDate || !dates.toDate) { showMsg('기간을 선택하세요.', 'warning'); return false; }
    return true;
  }, [filters, dates, user]);

  /* ── 목록 조회 ── */
  const doSearch = useCallback(async () => {
    if (!validate()) return;
    setLoading(true);
    setPosSearch('');
    setReceipt(null);
    try {
      const json = await apiFetch('/api/business/bm-bg-bc-bd-day', {
        h_id:    filters.h_id || user?.h_id || '',
        s_id:    filters.s_id,
        shop_id: filters.shop_id || 'ALL',
        fm_dt:   dates.fromDate,
        to_dt:   dates.toDate,
      });
      if (!json) return; // aborted
      setRawData(json.map((r, i) => ({ ...r, _row_no: i + 1 })));
      setSearched(true);
    } catch (e) {
      showMsg('조회 중 오류: ' + e.message, 'error'); setRawData([]);
    } finally {
      setLoading(false);
    }
  }, [validate, filters, dates, user]);

  /* ── initParams 전달 시 자동 조회 ── */
  const autoSearched = useRef(false);
  useEffect(() => {
    if (initParams && !autoSearched.current) {
      autoSearched.current = true;
      doSearch();
    }
  }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  /* ── POS 클라이언트 필터 ── */
  const displayData = useMemo(() => {
    if (!posSearch.trim()) return rawData;
    const kw = posSearch.trim().toUpperCase();
    return rawData.filter(r => (r.b_crg_pos_id || '').toUpperCase().includes(kw));
  }, [rawData, posSearch]);

  /* ── 행 클릭 → 영수증 API 조회 ── */
  const handleRowClick = useCallback(async (row) => {
    setReceiptLoading(true);
    setReceipt(null);
    try {
      const data = await apiFetch('/api/business/receipt', {
        h_id:    filters.h_id || user?.h_id || '',
        s_id:    filters.s_id,
        shop_id: row.shop_id || filters.shop_id,
        bsn_dt:  row.bsn_dt,
        bsn_no:  row.bsn_no,
      });
      if (!data) return; // aborted
      setReceipt(data);
    } catch (e) {
      showMsg('영수증 조회 오류: ' + e.message, 'error');
    } finally {
      setReceiptLoading(false);
    }
  }, [filters, user]);

  const onButton = (action) => {
    if (action === 'search') doSearch();
    else if (action === 'close') onClose?.();
  };

  const isPopup = !!initParams;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {isPopup ? (
        /* ── 팝업 모드: 간소한 헤더 ── */
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '8px 16px', borderBottom: '1px solid #e0e0e0',
          background: '#fafafa', flexShrink: 0,
        }}>
          <span style={{ fontSize: 14, fontWeight: 600, color: '#333' }}>
            일 매출 통합현황 — {initParams.bsn_dt}
          </span>
          <button
            type="button"
            onClick={() => onClose?.()}
            style={{
              padding: '4px 16px', fontSize: 12, fontWeight: 600,
              background: '#fff', border: '1px solid #bbb', borderRadius: 4,
              cursor: 'pointer', color: '#333',
            }}
          >닫기</button>
        </div>
      ) : (
        /* ── 일반 모드: 전체 툴바 ── */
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
              label="기간"
            />
            <div className="toolbar-date">
              <span>POS</span>
              <ClearableInput placeholder="POS 검색" className="placeholder-faint"
                value={posSearch}
                onChange={e => setPosSearch(e.target.value)} onClear={() => setPosSearch('')}
                style={{ ...INPUT_STYLE, width: 110 }} />
            </div>
          </PageToolbar>
        </div>
      )}

      {/* 그리드 + 영수증 좌우 분할 */}
      <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>

        {/* 좌: 그리드 */}
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <DataGrid
            menuId={MENU_ID}
            gridId="dw_1"
            columns={columns}
            data={displayData}
            cancelField="live_yn"
            excelName={`일매출통합현황_${dates.fromDate}_${dates.toDate}`}
            sheetName="일매출통합"
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
            onRowClick={handleRowClick}
          />
        </div>

        {/* 우: 영수증 패널 */}
        <div style={{
          width: 270, minWidth: 270,
          borderLeft: '1px solid #e0e0e0',
          background: '#fafafa',
          overflow: 'hidden',
        }}>
          <ReceiptPanel
            receipt={receipt}
            loading={receiptLoading}
            isRetail={isRetail}
          />
        </div>
      </div>
      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BmBgBcBdDay;