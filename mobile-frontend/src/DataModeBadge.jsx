/**
 * DataModeBadge – 메뉴 이름 옆 '실시간' / '마감' 배지
 *
 * 사용자들이 실시간으로 나오는 리포트와 마감해야 나오는 리포트를 헷갈려해서
 * 좌측 메뉴·즐겨찾기 목록에 표시한다 (App.jsx, FavoriteMenuSection.jsx).
 *
 * - live   : 영수증 원장(bsn_mst·bsn_gd·bsn_crg)을 읽는다 → POS 에서 결제하면 바로 반영
 * - closed : 마감 때 만들어지는 집계(stt_bsn_*)를 읽는다 → POS 에서 마감한 날까지만 나옴
 *
 * 분류 근거 = 각 화면이 부르는 백엔드 쿼리의 FROM 테이블 (2026-10-02 확인).
 * 새 리포트를 만들거나 화면이 읽는 테이블을 바꾸면 여기도 같이 고친다.
 * 여기 없는 메뉴(등록 화면 등)는 배지를 안 그린다.
 *
 * 사용: <DataModeBadge menuId={child.id} />
 */

export const REPORT_DATA_MODE = {
  /* 매출조회 */
  m_day_bsn_rtv:           'live',    // 일 매출현황        bsn_mst
  m_rt_sales_mix:          'live',    // 실시간 판매 분석   bsn_mst
  m_stt_bsn_mst:           'closed',  // 기간매출 조회      stt_bsn_mst
  m_stt_bsn_gd:            'closed',  // 상품 조회          stt_bsn_gd
  m_bsn_ccl_term:          'live',    // 취소 조회          bsn_mst + bsn_gd
  m_bsn_dst_term:          'closed',  // 할인 조회          stt_bsn_dst
  m_stt_bsn_crg:           'live',    // 결제 조회          bsn_mst + bsn_crg (메뉴 ID 와 달리 원장)
  /* 비즈니스 인사이트 */
  m_abc_menu_rtv:          'closed',  // ABC 상품 분석      stt_bsn_gd
  m_dead_stock:            'closed',  // 판매부진상품 분석  stt_bsn_gd
  m_day_of_week_rtv:       'closed',  // 요일·공휴일 분석   stt_bsn_mst
  m_wthr_sales:            'closed',  // 날씨매출 분석      stt_bsn_mst
  m_daypart_analysis:      'closed',  // 시간대별 심층분석  stt_bsn_tm
  /* 본사경영분석 */
  m_bsn_mst_hq_rtv:        'live',    // 전매장 실시간 현황 bsn_mst
  m_bsn_mst_shop_term_rtv: 'closed',  // 본사 기간매출 조회 stt_bsn_mst + stt_bsn_crg
};

const DataModeBadge = ({ menuId }) => {
  const mode = REPORT_DATA_MODE[menuId];
  if (!mode) return null;
  const live = mode === 'live';
  return (
    <span style={{ ...st.badge, ...(live ? st.live : st.closed) }}>
      {live && <span style={st.dot} />}
      {live ? '실시간' : '마감'}
    </span>
  );
};

export default DataModeBadge;

const st = {
  badge: {
    flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 3,
    fontSize: 10, fontWeight: 700, lineHeight: 1, padding: '3px 6px', borderRadius: 8,
    whiteSpace: 'nowrap',
  },
  live:   { color: '#e11d48', background: '#fff1f2', border: '1px solid #fecdd3' },
  closed: { color: '#6b7280', background: '#f3f4f6', border: '1px solid #e5e7eb' },
  dot:    { width: 5, height: 5, borderRadius: '50%', background: '#e11d48' },
};
