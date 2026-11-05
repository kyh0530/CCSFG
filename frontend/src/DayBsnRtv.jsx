import React, { useState, useCallback, useEffect, useMemo } from 'react';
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

// [CCSFG 2026-10-23] PB d_bm_day 보이는 칸 66개 순서·제목·코드표 그대로 (docs/ccsfg-compare-bsn.md 1번 — 누락 39개 추가)
//  합계: PB summary 와 같게 취소 줄도 더한다. 단품 할인·주문수·주문상품수·객수만 정상 줄만(PB IF(live_yn='Y', …)) → LIVE_SUM
const code = (m) => (v) => (v == null || v === '' ? '' : (m[v] ?? v));
const ddHm = (v) => (v ? `${String(v).slice(8, 10)}일 ${String(v).slice(11, 16)}` : '');   // PB 'DD일  HH:MM'
const C = (key, label, width, extra = {}) => ({ key, label, width, ...extra });
const N = (key, label, width, extra = {}) => C(key, label, width, { align: 'right', type: 'num', ...extra });
const LIVE_SUM = ['b_gd_dst_amt', 'b_vst_cnt', 'b_odr_cnt', 'b_odr_gd_cnt'];
const COLUMNS = [
  C('bsn_dt', '일자', 90, { align: 'center' }),
  C('bsn_no', '판매 번호', 70, { align: 'center' }),
  C('b_odr_dt', '주문 시간', 80, { align: 'center', format: ddHm }),
  C('b_crg_dt', '결제 시간', 80, { align: 'center', format: ddHm }),
  N('b_amt', '총 판매금액', 95),
  N('b_rtn_amt', '반품 금액', 80),
  N('b_ccl_amt', '취소 금액', 80),
  N('b_gd_dst_amt', '단품 할인', 80),
  N('b_dst_amt', '주문 할인', 80),
  N('cal_real_amt', '매출 금액', 95),
  N('b_vos_amt', '공급가액', 85),
  N('b_tax_amt', '세액', 75),
  N('b_taxf_amt', '면세액', 75),
  N('b_trd_amt', '절사 금액', 75),
  N('b_rcb_amt', '결제 금액', 95),
  N('b_cash_amt', '현금', 90),
  C('b_cash_rct_yn', '현/영', 45, { align: 'center', format: code({ Y: '☑', N: '☐' }) }),
  N('b_crt_amt', '카드', 95),
  N('b_vcr_amt', '상품권', 80),
  N('b_tick_amt', '후불', 80),
  N('b_pnt_amt', '포인트', 80),
  N('b_oln_amt', '계좌 입금', 80),
  N('b_etc_amt', 'PP카드', 85),
  N('b_rcv_amt', '현금 받은금액', 95),
  N('b_smh_amt', '거스름돈', 85),
  N('b_svc_crg_amt', '봉사료', 80),
  C('b_odr_st', '판매 형태', 75, { align: 'center', format: code({ H: '테이블', D: '배달', P: '포장' }) }),
  C('b_st', '판매 구분', 75, { align: 'center', format: code({ N: '정상', R: '반품', H: '이동' }) }),
  C('del_id', '취소 원인', 90),
  C('stb_id', '테이블 ID', 80),
  C('stbmr_id', '테이블 분류 ID', 95),
  C('b_tax_st', 'VAT', 50, { align: 'center', format: code({ V: '과세', F: '면세' }) }),
  N('b_vst_cnt', '객수', 60),
  N('b_odr_cnt', '주문수', 65),
  N('b_odr_gd_cnt', '주문상품수', 80),
  C('b_tb_use_yn', '테이블 사용중', 90, { align: 'center', format: code({ Y: '☑', N: '☐' }) }),
  C('b_crg_st', '결제 완료', 70, { align: 'center', format: code({ Y: '☑', N: '☐' }) }),
  C('cs_id', '고객 ID', 80),
  C('cs_card_nb', '고객 카드번호', 100),
  C('b_bf_stb_id', '이전 테이블 ID', 95),
  C('b_bf_stb_st', '테이블 변동 원인', 110, { format: code({ M: '이동', S: '합석', P: '분리', A: '부분' }) }),
  C('b_suser_id', '판매 담당ID', 90, { align: 'center' }),
  C('b_crg_suser_id', '결제 담당ID', 90, { align: 'center' }),
  C('b_odr_pos_id', '주문 POS', 90, { align: 'center' }),
  C('b_crg_pos_id', '결제 POS', 90, { align: 'center' }),
  C('b_bf_no', '전 판매 번호', 85, { align: 'right' }),
  C('b_bf_spt_no', '판매 분리 번호', 95, { align: 'right' }),
  C('b_tick_crg_st', '후불 결제 상태', 95),
  C('b_tick_crg_dt', '후불 결제일', 140),
  C('csa_id', '연령대', 75),
  C('css_id', '유형', 75),
  C('b_trn_yn', '전송 여부', 70, { align: 'center', format: code({ Y: '전송', N: '미전송', R: '재전송' }) }),
  C('b_trn_dt', '전송 일자', 140, { align: 'center' }),
  C('b_rtn_st', '반품상태', 70),
  C('b_rtn_id', '반품ID', 80),
  C('b_rtn_bsn_dt', '반품 일자', 140),
  C('b_rtn_bsn_no', '반품 번호', 90, { align: 'right' }),
  C('b_rtn_pt', '반품 유형', 70),
  C('live_yn', '상태', 55, { align: 'center', format: code({ Y: '정상', N: '취소' }) }),
  C('memo', 'Memo', 190),
  C('info', '응모번호', 180),
  C('cret_usrid', '등록ID', 110, { align: 'center' }),
  C('cret_dt', '등록일', 140, { align: 'center' }),
  C('mod_usrid', '수정ID', 110, { align: 'center' }),
  C('mod_dt', '수정일', 140, { align: 'center' }),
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
      // PB d_bm_day: 매출 금액 = b_real_amt - b_dst_amt / 취소 금액 = 취소 줄이면 b_ccl_amt + b_gd_dst_amt
      setData(Array.isArray(result) ? result.map(r => ({
        ...r,
        cal_real_amt: (Number(r.b_real_amt) || 0) - (Number(r.b_dst_amt) || 0),
        b_ccl_amt: (Number(r.b_ccl_amt) || 0) + (r.live_yn === 'N' ? (Number(r.b_gd_dst_amt) || 0) : 0),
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
  // PB summary: 취소 줄도 더함(cancelField 끔) — LIVE_SUM 칸만 정상 줄만
  const columns = useMemo(() => {
    const live = {};
    displayData.forEach((r) => { if (r.live_yn !== 'N') LIVE_SUM.forEach((k) => { live[k] = (live[k] || 0) + (Number(r[k]) || 0); }); });
    return COLUMNS.map((c) => (LIVE_SUM.includes(c.key) ? { ...c, footerValue: () => numFmt(live[c.key] || 0) } : c));
  }, [displayData]);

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
          columns={columns}
          data={displayData}
          cancelField="_none"
          rowClassName={(r) => (r.live_yn === 'N' ? 'cancelled' : '')}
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