import React, { useState, useCallback } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import { useAbort } from './fetchUtils';

/**
 * BsnDtlDay – 일 매출 상세현황
 * PB: w_bsn_dtl_day  /  메뉴 ID: m_bsn_dtl_day
 *
 * 탭 구성:
 *   Tab1 dw_1  상품 상세  (d_bg_day.srd → bsn_gd)
 *   Tab2 dw_2  할인 상세  (d_bd_day.srd → bsn_dst)
 *   Tab3 dw_3  결제 상세  (d_bc_day.srd → bsn_crg)
 *
 * 그리드 기능(정렬, 드래그, 숨김, 엑셀, 레이아웃 저장 등)은 DataGrid가 처리.
 * 2026-10-23 PB 칸 보정(docs/ccsfg-compare-bsn.md #2): 상품 — 할인 비율·전체 할인(Y/N)·고객ID·주문 순서·Memo·대표상품명·그룹상품명·분류1~4,
 *   결제 — 매입사 ID·입금내역·Memo, 할인 — 고객ID (PB d_bg_day·d_bc_day·d_bd_day 보이는 칸)
 */

const MENU_ID = 'm_bsn_dtl_day';


// ──────────────────────────────────────────────
// Tab1 컬럼 – 상품 상세 (d_bg_day)
// ──────────────────────────────────────────────
const GOODS_COLUMNS = [
  { key: 'shop_shop_nm',   label: '매장명',        width: 120, align: 'left'   },
  { key: 'bsn_dt',         label: '일자',          width: 90,  align: 'center' },
  { key: 'bsn_no',         label: '판매번호',      width: 60,  align: 'right'  },
  { key: 'bg_no',          label: 'No',            width: 45,  align: 'right'  },
  { key: 'b_vst_cnt',      label: '객수',          width: 50,  align: 'right', type: 'num' },
  { key: 'gd_id',          label: '상품ID',        width: 70,  align: 'center' },
  { key: 'goods_gd_nm',    label: '상품명',        width: 160, align: 'left'   },
  { key: 'bg_st',          label: '형태',          width: 55,  align: 'center',
    format: v => ({ H: '매장', D: '배달', P: '포장' }[v] ?? v ?? '') },
  { key: 'bg_odr_st',      label: '상태',          width: 55,  align: 'center',
    format: v => ({ O: '주문', A: '추가', D: '취소', C: '반품' }[v] ?? v ?? '') },
  { key: 'bg_gd_st',       label: '유형',          width: 55,  align: 'center',
    format: v => ({ N: '정상', D: '할인' }[v] ?? v ?? '') },
  { key: 'bg_odr_dt',      label: '주문시간',      width: 115, align: 'center' },
  { key: 'bg_stt_dt',      label: '계산시간',      width: 115, align: 'center' },
  { key: 'bg_qty',         label: '수량',          width: 60,  align: 'right', type: 'num' },
  { key: 'bg_uc',          label: '단가',          width: 80,  align: 'right', type: 'num', noSum: true },
  { key: 'bg_amt',         label: '합계',          width: 90,  align: 'right', type: 'num' },
  { key: 'bg_gd_dst_amt',  label: '단품할인',      width: 80,  align: 'right', type: 'num' },
  { key: 'dst_per',        label: '할인 비율',     width: 65,  align: 'right', type: 'num', noSum: true },
  { key: 'bg_dst_amt',     label: '전체할인',      width: 80,  align: 'right', type: 'num' },
  { key: 'bg_real_amt',    label: '판매금액',      width: 90,  align: 'right', type: 'num' },
  { key: 'bg_vos_amt',     label: '공급가액',      width: 80,  align: 'right', type: 'num' },
  { key: 'bg_tax_amt',     label: '세액',          width: 75,  align: 'right', type: 'num' },
  { key: 'bg_tax_st',      label: 'VAT',           width: 55,  align: 'center',
    format: v => ({ V: '포함', F: '면세', M: '상품별' }[v] ?? v ?? '') },
  { key: 'cal_apl_amt',    label: '실공급+실세액', width: 100, align: 'right', type: 'num' },
  { key: 'bg_apl_vos_amt', label: '실공급가액',    width: 90,  align: 'right', type: 'num' },
  { key: 'bg_apl_tax_amt', label: '실세액',        width: 75,  align: 'right', type: 'num' },
  { key: 'bg_svc_crg_amt', label: '봉사료',        width: 75,  align: 'right', type: 'num' },
  { key: 'stb_id',         label: '테이블',        width: 70,  align: 'center' },
  { key: 'cs_id',          label: '고객ID',        width: 90,  align: 'center' },
  { key: 'bg_ord_sort_no', label: '주문 순서',     width: 65,  align: 'right'  },
  { key: 'bg_dst_yn',      label: '전체 할인',     width: 65,  align: 'center', format: v => v === 'Y' ? '✔' : '' },
  { key: 'bg_ord_pos_id',  label: '주문POS',       width: 80,  align: 'center' },
  { key: 'bg_mod_pos_id',  label: '변경POS',       width: 80,  align: 'center' },
  { key: 'del_id',         label: '취소원인',      width: 80,  align: 'center' },
  { key: 'dst_id',         label: '할인원인',      width: 80,  align: 'center' },
  { key: 'bg_bill_msg',    label: '메시지',        width: 160, align: 'left'   },
  { key: 'memo',           label: 'Memo',          width: 140, align: 'left'   },
  { key: 'goods_gd_kr_nm',         label: '대표상품명', width: 120, align: 'left' },
  { key: 'goods_gd_unit_nm',       label: '그룹상품명', width: 120, align: 'left' },
  { key: 'goods_gd_keep_desc',     label: '분류1',      width: 90,  align: 'left' },
  { key: 'goods_gd_origin_nm',     label: '분류2',      width: 90,  align: 'left' },
  { key: 'goods_gd_region_nm',     label: '분류3',      width: 90,  align: 'left' },
  { key: 'goods_gd_region_dtl_nm', label: '분류4',      width: 90,  align: 'left' },
  { key: 'live_yn',        label: '상태',          width: 50,  align: 'center',
    format: v => v === 'N' ? '취소' : '' },
  { key: 'shop_id',        label: '매장ID',        width: 70,  align: 'center' },
  { key: 'cret_usrid',     label: '등록ID',        width: 80,  align: 'center' },
  { key: 'cret_dt',        label: '등록일',        width: 115, align: 'center' },
  { key: 'mod_usrid',      label: '수정ID',        width: 80,  align: 'center' },
  { key: 'mod_dt',         label: '수정일',        width: 115, align: 'center' },
];

// ──────────────────────────────────────────────
// Tab2 컬럼 – 할인 상세 (d_bd_day)
// ──────────────────────────────────────────────
const DISCOUNT_COLUMNS = [
  { key: 'bsn_dt',     label: '일자',       width: 90,  align: 'center' },
  { key: 'bsn_no',     label: '판매',       width: 55,  align: 'right'  },
  { key: 'bd_no',      label: '순번',       width: 45,  align: 'right'  },
  { key: 'bd_st',      label: '유형',       width: 55,  align: 'center' },
  { key: 'dst_id',     label: '할인ID',     width: 100, align: 'left'   },
  { key: 'pos_id',     label: 'POS',        width: 80,  align: 'center' },
  { key: 'bd_bs_amt',  label: '할인전금액', width: 90,  align: 'right', type: 'num' },
  { key: 'bd_amt',     label: '할인금액',   width: 90,  align: 'right', type: 'num' },
  { key: 'bd_per',     label: '비율',       width: 55,  align: 'right', noSum: true },
  { key: 'bd_uc',      label: '할인단가',   width: 90,  align: 'right', type: 'num', noSum: true },
  { key: 'bd_qty',     label: '할인수',     width: 60,  align: 'right', type: 'num' },
  { key: 'cs_id',      label: '고객ID',     width: 90,  align: 'center' },
  { key: 'bd_ccl_yn',  label: '취소',       width: 50,  align: 'center',
    format: v => v === 'Y' ? '✔' : '' },
  { key: 'bd_apv_yn',  label: '외부승인',   width: 65,  align: 'center',
    format: v => v === 'Y' ? '✔' : '' },
  { key: 'bg_no',      label: '상품NO',     width: 60,  align: 'right'  },
  { key: 'memo',       label: 'Memo',       width: 160, align: 'left'   },
  { key: 'cret_usrid', label: '등록ID',     width: 80,  align: 'center' },
  { key: 'cret_dt',    label: '등록일',     width: 115, align: 'center' },
  { key: 'mod_usrid',  label: '수정ID',     width: 80,  align: 'center' },
  { key: 'mod_dt',     label: '수정일',     width: 115, align: 'center' },
];

// ──────────────────────────────────────────────
// Tab3 컬럼 – 결제 상세 (d_bc_day)
// ──────────────────────────────────────────────
const BC_ST_MAP = {
  C: '현금', D: '카드', G: '상품권', E: '식권',
  P: '간편결제', R: '미수', B: '수표', T: '적립금',
  M: '고객포인트', S: 'PP카드', O: '온라인', A: '간편결제',
};

const CHARGE_COLUMNS = [
  { key: 'shop_shop_nm',   label: '매장명',     width: 120, align: 'left'   },
  { key: 'bsn_dt',         label: '일자',       width: 90,  align: 'center' },
  { key: 'bsn_no',         label: '판매번호',   width: 60,  align: 'right'  },
  { key: 'bc_no',          label: '순번',       width: 45,  align: 'right'  },
  { key: 'pos_id',         label: 'POS',        width: 80,  align: 'center' },
  { key: 'bc_dt',          label: '결제시간',   width: 115, align: 'center' },
  { key: 'bc_st',          label: '결제수단',   width: 70,  align: 'center',
    format: v => BC_ST_MAP[v] ?? v ?? '' },
  { key: 'bc_crg_pt',      label: '승인상태',   width: 70,  align: 'center',
    format: v => ({ L: '정상승인', D: '삭제', C: '취소승인' }[v] ?? v ?? '') },
  { key: 'bc_kd_st',       label: '결제종류',   width: 70,  align: 'center',
    format: v => ({ N: '정상', P: '선불', R: '온라인', C: '현금' }[v] ?? v ?? '') },
  { key: 'bc_amt',         label: '결제금액',   width: 90,  align: 'right', type: 'num' },
//  { key: 'bc_vos_amt',     label: '공급가액',   width: 80,  align: 'right', type: 'num' },
//  { key: 'bc_tax_amt',     label: '세액',       width: 75,  align: 'right', type: 'num' },
//  { key: 'bc_taxf_amt',    label: '면세금액',   width: 80,  align: 'right', type: 'num' },
//  { key: 'bc_svc_crg_amt', label: '봉사료',     width: 75,  align: 'right', type: 'num' },
//  { key: 'bc_pnt_amt',     label: '포인트',     width: 75,  align: 'right', type: 'num' },
  { key: 'acq_id',         label: '매입사 ID',  width: 80,  align: 'center' },
  { key: 'acq_nm',         label: '매입사',     width: 100, align: 'left'   },
  { key: 'isu_nm',         label: '발급사',     width: 100, align: 'left'   },
  { key: 'bc_card_nb',     label: '카드번호',   width: 140, align: 'center' },
  { key: 'bc_apv_dt',      label: '승인일시',   width: 115, align: 'center' },
  { key: 'bc_apv_nb',      label: '승인번호',   width: 100, align: 'center' },
//  { key: 'bc_qty',         label: '수량',       width: 55,  align: 'right', type: 'num' },
//  { key: 'bc_uc',          label: '단가',       width: 80,  align: 'right', type: 'num' },
//  { key: 'bc_dst_amt',     label: '할인금액',   width: 80,  align: 'right', type: 'num' },
  { key: 'bc_van_nm',      label: 'VAN',        width: 80,  align: 'center' },
  { key: 'onl_nm',         label: '온라인',     width: 80,  align: 'center' },
  { key: 'bc_biz_no',      label: '사업자번호', width: 110, align: 'center' },
  { key: 'bc_bill_no',     label: '영수증번호', width: 100, align: 'center' },
  { key: 'bc_otd_nm',      label: '입금내역',   width: 120, align: 'left'   },
  { key: 'memo',           label: 'Memo',       width: 140, align: 'left'   },
  { key: 'shop_id',        label: '매장ID',     width: 70,  align: 'center' },
];

// ──────────────────────────────────────────────
// 메인 컴포넌트
// ──────────────────────────────────────────────
const BsnDtlDay = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [activeTab, setActiveTab] = useState(1);
  const [searched, setSearched] = useState(false);

  const [goodsData,    setGoodsData]    = useState([]);
  const [discountData, setDiscountData] = useState([]);
  const [chargeData,   setChargeData]   = useState([]);
  const [loading, setLoading] = useState(false);

  /* ── 공통 검증 ── */
  const validate = useCallback(() => {
    if (!filters.h_id && !user?.h_id) { showMsg('본사 정보가 없습니다. 재로그인하세요.', 'warning'); return false; }
    if (!filters.s_id)  { showMsg('브랜드를 선택하세요.', 'warning'); return false; }
    if (!dates.fromDate || !dates.toDate) { showMsg('기간을 선택하세요.', 'warning'); return false; }
    return true;
  }, [filters, dates, user]);

  /* ── 공통 파라미터 ── */
  const buildParams = useCallback((extra = {}) => ({
    h_id:    filters.h_id || user?.h_id || '',
    s_id:    filters.s_id,
    shop_id: filters.shop_id || 'ALL',
    fm_dt:   dates.fromDate,
    to_dt:   dates.toDate,
    ...extra,
  }), [filters, dates, user]);

  /* ── Tab1 : 상품 상세 ── */
  const fetchGoods = useCallback(async () => {
    if (!validate()) return;
    setLoading(true);
    try {
      const data = await apiFetch('/api/business/dtl-goods', buildParams({ shop_st: '' }));
      if (!data) return;
      setGoodsData(data);
      setSearched(true);
    } catch (e) { showMsg('조회 중 오류: ' + e.message, 'error'); setGoodsData([]); }
    finally { setLoading(false); }
  }, [validate, buildParams]);

  /* ── Tab2 : 할인 상세 ── */
  const fetchDiscount = useCallback(async () => {
    if (!validate()) return;
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('할인 상세는 매장을 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const data = await apiFetch('/api/business/dtl-discount', buildParams());
      if (!data) return;
      setDiscountData(data);
      setSearched(true);
    } catch (e) { showMsg('조회 중 오류: ' + e.message, 'error'); setDiscountData([]); }
    finally { setLoading(false); }
  }, [validate, buildParams, filters.shop_id]);

  /* ── Tab3 : 결제 상세 ── */
  const fetchCharge = useCallback(async () => {
    if (!validate()) return;
    setLoading(true);
    try {
      const data = await apiFetch('/api/business/dtl-charge', buildParams());
      if (!data) return;
      setChargeData(data);
      setSearched(true);
    } catch (e) { showMsg('조회 중 오류: ' + e.message, 'error'); setChargeData([]); }
    finally { setLoading(false); }
  }, [validate, buildParams]);

  /* ── 조회 버튼: 활성 탭만 조회 ── */
  const doSearch = useCallback(() => {
    if (activeTab === 1) fetchGoods();
    else if (activeTab === 2) fetchDiscount();
    else fetchCharge();
  }, [activeTab, fetchGoods, fetchDiscount, fetchCharge]);

  const onButton = (action) => {
    if (action === 'search') doSearch();
    else if (action === 'close') onClose?.();
  };

  /*
   * Tab1 취소 행 처리:
   * PB 원본 조건 → live_yn <> 'Y' OR bg_odr_st = 'D'
   * DataGrid의 cancelField는 단일 필드 비교만 지원하므로
   * API 응답 데이터에 _cancelled 플래그를 직접 주입하여 전달
   */
  const goodsDisplayData = goodsData.map(r => ({
    ...r,
    _cancelled: r.live_yn !== 'Y' || r.bg_odr_st === 'D' ? 'N' : 'Y',
  }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={onButton}
      >
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" />
      </PageToolbar>

      {/* ── 탭 헤더 ── */}
      <div className="tab-header">
        {[
          { id: 1, label: '상품 상세' },
          { id: 2, label: '할인 상세' },
          { id: 3, label: '결제 상세' },
        ].map(tab => (
          <button
            type="button"
            key={tab.id}
            className={`tab-btn${activeTab === tab.id ? ' active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {/* ── Tab1 : 상품 상세 ── */}
        {activeTab === 1 && (
          <DataGrid
            menuId={MENU_ID}
            gridId="dw_1"
            columns={GOODS_COLUMNS}
            data={goodsDisplayData}
            showFooter
            excelName={`일매출상세_상품_${dates.fromDate}`}
            sheetName="상품상세"
            cancelField="_cancelled"
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          />
        )}

        {/* ── Tab2 : 할인 상세 ── */}
        {activeTab === 2 && (
          <DataGrid
            menuId={MENU_ID}
            gridId="dw_2"
            columns={DISCOUNT_COLUMNS}
            data={discountData}
            showFooter
            excelName={`일매출상세_할인_${dates.fromDate}`}
            sheetName="할인상세"
            cancelField="live_yn"
            emptyMessage={searched ? '조회 결과가 없습니다.' : '매장을 선택 후 조회하세요.'}
          />
        )}

        {/* ── Tab3 : 결제 상세 ── */}
        {activeTab === 3 && (
          <DataGrid
            menuId={MENU_ID}
            gridId="dw_3"
            columns={CHARGE_COLUMNS}
            data={chargeData}
            showFooter
            excelName={`일매출상세_결제_${dates.fromDate}`}
            sheetName="결제상세"
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          />
        )}
      </div>
      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnDtlDay;
