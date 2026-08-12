import React, { useState, useCallback, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { numFmt } from './formatUtils';
import { useAbort } from './fetchUtils';
import { SingleDatePicker } from './DateRangePicker';

/**
 * DayBsnRtv – 일 매출현황
 * PB: w_bsn_mst_day  /  메뉴 ID: m_day_bsn_rtv
 *
 * 이 화면은 컬럼 정의 + 조회 로직만 담당.
 * 그리드 기능(정렬, 드래그, 숨김, 엑셀, 레이아웃 저장 등)은 DataGrid가 처리.
 */

const MENU_ID = 'm_day_bsn_rtv';

const COLUMNS = [
  { key: 'bsn_no',        label: '매출No',    width: 70,  align: 'center' },
  { key: 'b_odr_dt',      label: '주문시간',   width: 140, align: 'center' },
  { key: 'b_crg_dt',      label: '결제시간',   width: 140, align: 'center' },
  { key: 'b_odr_st',      label: '주문유형',   width: 75,  align: 'center',
    format: (v) => ({ H: '매장', D: '배달', P: '포장' }[v] || v || '') },
  { key: 'b_st',          label: '상태',       width: 60,  align: 'center',
    format: (v) => ({ N: '정상', R: '반품', H: '이동', D: '할인' }[v] || v || '') },
  { key: 'live_yn',       label: '유효',       width: 50,  align: 'center',
    format: (v) => v === 'N' ? '취소' : '' },
  { key: 'b_amt',         label: '총 금액',    width: 100, align: 'right', type: 'num' },
  { key: 'cal_rtn_amt',   label: '취소(반품) 금액', width: 110, align: 'right', type: 'num' },
  { key: 'b_gd_dst_amt',  label: '상품할인',   width: 90,  align: 'right', type: 'num' },
  { key: 'b_dst_amt',     label: '할인액',     width: 90,  align: 'right', type: 'num' },
  { key: 'b_real_amt',    label: '실매출액',   width: 100, align: 'right', type: 'num' },
  { key: 'b_cash_amt',    label: '현금',       width: 90,  align: 'right', type: 'num' },
  { key: 'b_crt_amt',     label: '카드',       width: 90,  align: 'right', type: 'num' },
  { key: 'b_vcr_amt',     label: '상품권',     width: 90,  align: 'right', type: 'num' },
  { key: 'b_tick_amt',    label: '후불',       width: 90,  align: 'right', type: 'num' },
  { key: 'b_pnt_amt',     label: '간편결제',   width: 90,  align: 'right', type: 'num' },
  { key: 'b_oln_amt',     label: '온라인',     width: 90,  align: 'right', type: 'num' },
  { key: 'b_etc_amt',     label: '선불카드',   width: 90,  align: 'right', type: 'num' },
  { key: 'b_pnt_bsn_amt', label: '고객포인트', width: 90,  align: 'right', type: 'num' },
  { key: 'b_rcv_amt',     label: '현금 받은금액', width: 110, align: 'right', type: 'num' },
  { key: 'b_smh_amt',     label: '거스름돈',   width: 90,  align: 'right', type: 'num' },
  { key: 'b_pbs_tax_amt', label: '미방출금액', width: 95,  align: 'right', type: 'num' },
  { key: 'b_vst_cnt',     label: '방문수',     width: 65,  align: 'right', type: 'num' },
  { key: 'b_odr_cnt',     label: '주문수',     width: 65,  align: 'right', type: 'num' },
  { key: 'b_odr_gd_cnt',  label: '주문상품수', width: 80,  align: 'right', type: 'num' },
  { key: 'b_tax_amt',     label: '부가세',     width: 90,  align: 'right', type: 'num' },
  { key: 'b_svc_crg_amt', label: '봉사료',     width: 80,  align: 'right', type: 'num' },
  { key: 'stb_id',        label: '테이블',     width: 70,  align: 'center' },
];

const today = () => new Date().toISOString().slice(0, 10);


const DayBsnRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [bsnDt, setBsnDt] = useState(today());
  const [cancelFilter, setCancelFilter] = useState('Y');
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다. 재로그인하세요.'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.'); return; }
    if (!bsnDt) { showMsg('날짜를 선택하세요.'); return; }
    setLoading(true);
    setSearched(true);
    try {
      const result = await apiFetch('/api/business/day-bsn', {
        h_id, s_id: filters.s_id,
        shop_id: filters.shop_id || 'ALL', bsn_dt: bsnDt,
      });
      if (!result) return; // aborted
      // 실매출액 = b_real_amt - b_dst_amt (일반 할인 추가 차감)
      setData(Array.isArray(result) ? result.map(r => ({
        ...r,
        b_real_amt: (Number(r.b_real_amt) || 0) - (Number(r.b_dst_amt) || 0),
        // 취소(반품) 금액 = 반품금액 - 취소금액 (전매장 실시간 현황 BsnMstHqRtv 탭1 cal_rtn_amt와 동일)
        cal_rtn_amt: (Number(r.b_rtn_amt) || 0) - (Number(r.b_ccl_amt) || 0),
      })) : []);
    } catch (e) {
      showMsg('조회 중 오류: ' + e.message); setData([]);
    } finally { setLoading(false); }
  }, [filters, bsnDt, user]);

  const onButton = (action) => {
    if (action === 'search') doSearch();
    else if (action === 'close') onClose?.();
  };

  /* ── 취소 필터 적용 ── */
  const displayData = cancelFilter === 'N' ? data.filter(r => r.live_yn !== 'N') : data;

  /* ── 상세 팝업 ── */
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailRow, setDetailRow]   = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState({ goods: [], discounts: [], charges: [] });

  const CRG_ST_MAP = { C:'현금', D:'카드', G:'상품권', E:'식권', P:'간편결제', R:'미수', B:'수표', T:'적립금', M:'고객포인트', S:'선불카드', O:'온라인', A:'간편결제' };

  const handleRowDblClick = useCallback(async (row) => {
    if (!row?.bsn_no) return;
    setDetailRow(row);
    setDetailOpen(true);
    setDetailLoading(true);
    try {
      const h_id = filters.h_id || user?.h_id || '';
      const data = await apiFetch('/api/business/bsn-detail', {
        h_id, s_id: filters.s_id,
        shop_id: row.shop_id || filters.shop_id,
        bsn_dt: row.bsn_dt || bsnDt,
        bsn_no: row.bsn_no,
      });
      if (!data) return; // aborted
      setDetailData(data);
    } catch {
      setDetailData({ goods: [], discounts: [], charges: [] });
    } finally { setDetailLoading(false); }
  }, [filters, bsnDt, user]);

  /* ESC로 팝업 닫기 */
  useEffect(() => {
    if (!detailOpen) return;
    const onKey = (e) => { if (e.key === 'Escape') setDetailOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detailOpen]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}>
      <PageToolbar
        user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={onButton}
        multiShop
      >
        <div className="toolbar-date">
          <span>날짜</span>
          <SingleDatePicker value={bsnDt} onChange={setBsnDt} />
        </div>
        <div className="toolbar-radio-group">
          <label>
            <input type="radio" name="cancelFilter" value="Y"
              checked={cancelFilter === 'Y'} onChange={() => setCancelFilter('Y')} />
            <span>취소포함</span>
          </label>
          <label>
            <input type="radio" name="cancelFilter" value="N"
              checked={cancelFilter === 'N'} onChange={() => setCancelFilter('N')} />
            <span>취소제외</span>
          </label>
        </div>
      </PageToolbar>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={COLUMNS}
          data={displayData}
          excelName={`일매출현황_${bsnDt}`}
          sheetName="일매출현황"
          onRowDblClick={handleRowDblClick}
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>

      <LoadingOverlay show={loading} />

      {/* ── 상세 팝업 ── */}
      {detailOpen && (
        <div style={popSt.overlay} onClick={() => setDetailOpen(false)}>
          <div style={popSt.modal} onClick={e => e.stopPropagation()}>
            {/* 팝업 헤더 */}
            <div style={popSt.header}>
              <span style={popSt.headerTitle}>
                #{detailRow?.bsn_no} 매출 상세
              </span>
              <button style={popSt.closeBtn} onClick={() => setDetailOpen(false)}>✕</button>
            </div>

            {/* 팝업 본문 */}
            <div style={popSt.body}>
              {detailLoading ? (
                <div style={popSt.loading}>조회 중...</div>
              ) : (
                <>
                  {/* 상품 */}
                  <div style={popSt.section}>
                    <div style={popSt.sectionTitle}>🛒 상품</div>
                    {detailData.goods.length === 0 ? (
                      <div style={popSt.empty}>상품 내역 없음</div>
                    ) : (
                      <table style={popSt.table}>
                        <thead>
                          <tr>
                            <th style={popSt.th}>상품명</th>
                            <th style={{ ...popSt.th, textAlign: 'right' }}>단가</th>
                            <th style={{ ...popSt.th, textAlign: 'center' }}>수량</th>
                            <th style={{ ...popSt.th, textAlign: 'right' }}>상품할인</th>
                            <th style={{ ...popSt.th, textAlign: 'right' }}>금액</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detailData.goods.map((g, i) => (
                            <tr key={i} style={g.live_yn === 'N' || g.bg_odr_st === 'D' ? { opacity: 0.4 } : {}}>
                              <td style={popSt.td}>{g.gd_nm || g.gd_id}</td>
                              <td style={{ ...popSt.td, textAlign: 'right' }}>{numFmt(g.bg_uc)}</td>
                              <td style={{ ...popSt.td, textAlign: 'center' }}>{g.bg_qty}</td>
                              <td style={{ ...popSt.td, textAlign: 'right', color: Number(g.bg_gd_dst_amt) > 0 ? '#ef4444' : '#9ca3af' }}>
                                {Number(g.bg_gd_dst_amt) > 0 ? `-${numFmt(g.bg_gd_dst_amt)}` : '-'}
                              </td>
                              <td style={{ ...popSt.td, textAlign: 'right', fontWeight: 600 }}>{numFmt(g.bg_real_amt)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>

                  {/* 할인 */}
                  {detailData.discounts.length > 0 && (
                    <div style={popSt.section}>
                      <div style={popSt.sectionTitle}>🏷️ 할인</div>
                      <table style={popSt.table}>
                        <thead>
                          <tr>
                            <th style={popSt.th}>할인명</th>
                            <th style={{ ...popSt.th, textAlign: 'right' }}>금액</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detailData.discounts.map((d, i) => (
                            <tr key={i}>
                              <td style={popSt.td}>{d.dst_nm || '할인'}</td>
                              <td style={{ ...popSt.td, textAlign: 'right', color: '#ef4444', fontWeight: 600 }}>
                                -{numFmt(d.bd_amt)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* 결제 */}
                  <div style={popSt.section}>
                    <div style={popSt.sectionTitle}>💳 결제</div>
                    {detailData.charges.length === 0 ? (
                      <div style={popSt.empty}>결제 내역 없음</div>
                    ) : (
                      <table style={popSt.table}>
                        <thead>
                          <tr>
                            <th style={popSt.th}>결제수단</th>
                            <th style={popSt.th}>카드사</th>
                            <th style={popSt.th}>카드번호</th>
                            <th style={{ ...popSt.th, textAlign: 'right' }}>금액</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detailData.charges.map((c, i) => (
                            <tr key={i}>
                              <td style={popSt.td}>{CRG_ST_MAP[c.bc_st] || c.bc_st}</td>
                              <td style={popSt.td}>{c.acq_nm || ''}</td>
                              <td style={popSt.td}>{c.bc_card_nb || ''}</td>
                              <td style={{ ...popSt.td, textAlign: 'right', fontWeight: 600 }}>{numFmt(c.bc_amt)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

/* ── 팝업 스타일 ── */
const popSt = {
  overlay: {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(0,0,0,0.45)', zIndex: 9000,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  modal: {
    background: '#fff', borderRadius: 12, width: 580, maxWidth: '90vw',
    maxHeight: '80vh', display: 'flex', flexDirection: 'column',
    boxShadow: '0 8px 32px rgba(0,0,0,0.2)',
  },
  header: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '16px 20px', borderBottom: '1px solid #e5e7eb', flexShrink: 0,
  },
  headerTitle: { fontSize: 15, fontWeight: 700, color: '#111827' },
  closeBtn: {
    width: 28, height: 28, borderRadius: 6, border: '1px solid #e5e7eb',
    background: '#fff', fontSize: 14, color: '#6b7280', cursor: 'pointer',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  body: {
    flex: 1, overflowY: 'auto', padding: '16px 20px',
  },
  loading: {
    textAlign: 'center', color: '#9ca3af', padding: '40px 0', fontSize: 13,
  },
  section: { marginBottom: 16 },
  sectionTitle: {
    fontSize: 13, fontWeight: 700, color: '#374151', marginBottom: 8,
    paddingBottom: 4, borderBottom: '1px solid #f3f4f6',
  },
  empty: { fontSize: 12, color: '#9ca3af', padding: '8px 0' },
  table: {
    width: '100%', borderCollapse: 'collapse', fontSize: 12,
  },
  th: {
    textAlign: 'left', padding: '6px 8px', fontWeight: 600,
    color: '#6b7280', borderBottom: '1px solid #e5e7eb', fontSize: 11,
  },
  td: {
    padding: '6px 8px', borderBottom: '1px solid #f3f4f6', color: '#111827',
  },
};

export default DayBsnRtv;