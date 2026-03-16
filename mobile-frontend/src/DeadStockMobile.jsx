import React, { useState, useCallback, useEffect, useRef } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { numFmt, BRAND, today, monthStart } from './mobileUtils';
import { useAbort, apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';

/**
 * DeadStockMobile - 판매부진상품 분석 (모바일)
 *
 * API:
 *   GET /api/dead-stock/top20          - C등급 상품 Top 20
 *   GET /api/dead-stock/unsold-top     - 장기 미판매 Top 20
 *   GET /api/dead-stock/unsold-dist    - 미판매 기간 분포
 *   GET /api/dead-stock/category-grade - 분류별 C등급
 *   GET /api/dead-stock/categories     - 분류 목록
 */

/* ── 미판매 기간 분포 색상 (짧은 기간 → 긴 기간: 초록 → 빨강) ── */
const DIST_COLORS = ['#22c55e', '#84cc16', '#eab308', '#f97316', '#ef4444', '#dc2626'];

/* ── 리치 텍스트 파싱 (InfoTip용) ── */
const parseInline = (text) => {
  const parts = [];
  const regex = /\*\*(.+?)\*\*|\{(#[0-9a-fA-F]{3,8})\}(.+?)\{\/\}/g;
  let lastIdx = 0;
  let match;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) parts.push(text.slice(lastIdx, match.index));
    if (match[1]) {
      parts.push(<b key={match.index} style={{ color:'#fff', fontWeight:700 }}>{match[1]}</b>);
    } else if (match[2] && match[3]) {
      parts.push(<span key={match.index} style={{ color:match[2], fontWeight:600 }}>{match[3]}</span>);
    }
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < text.length) parts.push(text.slice(lastIdx));
  return parts.length ? parts : text;
};

const parseRichText = (text) => {
  if (!text) return null;
  const lines = text.split('\n');
  return lines.map((line, li) => {
    const hdrMatch = line.match(/^\[(.+?)\](.*)$/);
    if (hdrMatch) {
      return (
        <div key={li} style={{ marginTop: li > 0 ? 6 : 0, marginBottom: 2 }}>
          <span style={{ color:'#fbbf24', fontWeight:700, fontSize:11.5 }}>{hdrMatch[1]}</span>
          {hdrMatch[2] && <span>{parseInline(hdrMatch[2])}</span>}
        </div>
      );
    }
    return <div key={li}>{parseInline(line)}</div>;
  });
};

/* ── InfoTip (모바일 터치 지원 + 위치 자동 조정) ── */
const InfoTip = ({ text, light = false }) => {
  const [show, setShow] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, below: false });
  const ref = useRef(null);
  const open = () => {
    if (ref.current) {
      const r = ref.current.getBoundingClientRect();
      const centerX = r.left + r.width / 2;
      const fitsAbove = r.top > 96;
      setPos({
        top: fitsAbove ? r.top - 8 : r.bottom + 8,
        left: Math.min(Math.max(centerX, 130), window.innerWidth - 130),
        below: !fitsAbove,
      });
    }
    setShow(true);
  };
  const close = () => setShow(false);
  return (
    <span ref={ref} style={{ display: 'inline-flex', alignItems: 'center', marginLeft: 4 }}
      onMouseEnter={open} onMouseLeave={close}
      onTouchStart={e => { e.stopPropagation(); show ? close() : open(); }}>
      <span style={{
        width: 14, height: 14, borderRadius: '50%',
        background: light ? 'rgba(255,255,255,0.3)' : '#e5e7eb',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 9, fontWeight: 700, color: light ? '#fff' : '#6b7280',
        cursor: 'help', lineHeight: 1,
      }}>?</span>
      {show && (
        <div style={{
          position: 'fixed', top: pos.top, left: pos.left,
          transform: pos.below ? 'translate(-50%,0)' : 'translate(-50%,-100%)',
          background: '#1f2937', color: '#f9fafb', fontSize: 11, lineHeight: '1.5',
          padding: '8px 12px', borderRadius: 8, whiteSpace: 'pre-line', width: 240,
          boxShadow: '0 4px 16px rgba(0,0,0,.3)', zIndex: 9999, fontWeight: 400,
          pointerEvents: 'none',
        }}>
          {parseRichText(text)}
          <div style={{
            position: 'absolute',
            ...(pos.below
              ? { bottom: '100%', borderBottom: '5px solid #1f2937', borderTop: 'none' }
              : { top: '100%', borderTop: '5px solid #1f2937', borderBottom: 'none' }),
            left: '50%', transform: 'translateX(-50%)',
            width: 0, height: 0, borderLeft: '5px solid transparent', borderRight: '5px solid transparent',
          }} />
        </div>
      )}
    </span>
  );
};

/* ════════════════════════════════════════════
   메인 컴포넌트
════════════════════════════════════════════ */
const DeadStockMobile = ({ user, onBack, onMenuOpen }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [periodMonths, setPeriodMonths] = useState(3);
  const [gdhId, setGdhId] = useState('');
  const [categories, setCategories] = useState([]);
  const [top20, setTop20] = useState([]);
  const [unsoldTop, setUnsoldTop] = useState([]);
  const [unsoldDist, setUnsoldDist] = useState([]);
  const [categoryGrade, setCategoryGrade] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  /* ── 분류 목록 로드 (브랜드/매장 변경 시) ── */
  useEffect(() => {
    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';
    if (!h_id || !s_id) { setCategories([]); setGdhId(''); return; }
    apiFetchRaw('/api/dead-stock/categories', { h_id, s_id, shop_id })
      .then(list => { setCategories(list); setGdhId(''); })
      .catch(() => { setCategories([]); setGdhId(''); });
  }, [filters.h_id, filters.s_id, filters.shop_id, user]);

  /* ── 전체 조회 (4개 API 병렬 호출) ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다.', 'warning'); return; }
    setLoading(true);
    setSearched(true);
    try {
      const params = {
        h_id,
        s_id: filters.s_id || '',
        b_id: filters.b_id || '',
        shop_id: filters.shop_id || 'ALL',
        period_months: String(periodMonths),
      };
      if (gdhId) params.gdh_id = gdhId;

      const result = await apiFetch('/api/dead-stock/all', params);
      if (!result) return; // aborted
      setTop20(result.top20 || []);
      setUnsoldTop(result.unsold_top || []);
      setUnsoldDist(result.unsold_dist || []);
      setCategoryGrade(result.category_grade || []);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
      setTop20([]); setUnsoldTop([]); setUnsoldDist([]); setCategoryGrade([]);
    } finally {
      setLoading(false);
    }
  }, [filters, periodMonths, gdhId, user]);

  /* ── 파생 데이터 ── */
  const distMax = Math.max(...unsoldDist.map(d => d.cnt || 0), 1);
  const cateMax = Math.max(...categoryGrade.map(d => d.cnt || 0), 1);
  /* ── 미판매 상태별 색상 ── */
  const statusColor = (status) => {
    if (!status) return '#6b7280';
    if (status.includes('1년')) return '#dc2626';
    if (status.includes('181') || status.includes('반기')) return '#ef4444';
    if (status.includes('91') || status.includes('분기')) return '#f97316';
    if (status.includes('61')) return '#eab308';
    if (status.includes('31')) return '#84cc16';
    return '#22c55e';
  };

  return (
    <div style={st.root}>
      <MobileToolbar
        user={user}
        title="판매부진상품 분석"
        filters={filters}
        onFilterChange={setFilters}
        onSearch={doSearch}
        onBack={onBack}
        onMenuOpen={onMenuOpen}
        dateMode="none"
      >
        {/* 기간 선택 라디오 */}
        <div style={fs.row}>
          <span style={fs.label}>기간</span>
          {[1, 3, 6, 12].map(m => (
            <div key={m}
              style={{ ...fs.radioBtn, flex: 1, textAlign: 'center', ...(periodMonths === m ? fs.radioBtnActive : {}) }}
              onClick={() => setPeriodMonths(m)}
            >
              {m}개월
            </div>
          ))}
        </div>
        {/* 분류 선택 */}
        {categories.length > 0 && (
          <div style={fs.row}>
            <span style={fs.label}>분류</span>
            <select
              style={{
                flex: 1, padding: '7px 8px', border: '1px solid #d1d5db',
                borderRadius: 8, fontSize: 12, color: '#111827',
                background: '#fff', boxSizing: 'border-box',
              }}
              value={gdhId}
              onChange={e => setGdhId(e.target.value)}
            >
              <option value="">전체 분류</option>
              {categories.map(c => (
                <option key={c.GDH_ID} value={c.GDH_ID}>{c.GDH_NM}</option>
              ))}
            </select>
          </div>
        )}
      </MobileToolbar>

      <div style={st.scrollArea}>
        {loading ? (
          <div style={st.emptyWrap}>
            <div style={st.spinner} />
            <span style={{ color: '#9ca3af', fontSize: 13 }}>조회 중...</span>
            <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
          </div>
        ) : !searched ? (
          <div style={st.emptyWrap}>
            <span style={{ color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</span>
          </div>
        ) : (top20.length === 0 && unsoldTop.length === 0 && unsoldDist.length === 0 && categoryGrade.length === 0) ? (
          <div style={st.emptyWrap}>
            <span style={{ color: '#9ca3af', fontSize: 13 }}>조회 결과가 없습니다.</span>
          </div>
        ) : (
          <>
            {/* ═══ 1. 미판매 기간 분포 ═══ */}
            {unsoldDist.length > 0 && (
              <div style={st.sectionCard}>
                <div style={st.sectionTitle}>
                  미판매 기간 분포
                  <InfoTip text={"[분석 기준]\n마지막 판매일 기준으로 미판매 기간을 구간별로 분류한 분포입니다.\n[색상 해석]\n{#4ade80}초록색{/} → 단기 미판매 (관리 가능)\n{#fbbf24}노란색{/} → 주의 필요 구간\n{#f87171}빨간색{/} → **장기 미판매** (즉시 조치 필요)\n[활용 방법]\n빨간색 비율이 높으면 재고 정리 또는 메뉴 폐기를 검토하세요."} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {unsoldDist.map((d, idx) => {
                    const pct = distMax > 0 ? ((d.cnt || 0) / distMax) * 100 : 0;
                    const color = DIST_COLORS[idx] || DIST_COLORS[DIST_COLORS.length - 1];
                    return (
                      <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 10, color: '#6b7280', width: 64, flexShrink: 0, textAlign: 'right' }}>
                          {d.label}
                        </span>
                        <div style={{ flex: 1, height: 16, background: '#f3f4f6', borderRadius: 4, overflow: 'hidden', position: 'relative' }}>
                          <div style={{
                            height: '100%', borderRadius: 4,
                            width: `${Math.max(pct, 2)}%`,
                            background: color,
                            transition: 'width 0.4s ease',
                          }} />
                        </div>
                        <span style={{ fontSize: 11, fontWeight: 600, color: '#374151', width: 32, textAlign: 'right', flexShrink: 0 }}>
                          {numFmt(d.cnt)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ═══ 3. C등급 상품 Top 20 ═══ */}
            {top20.length > 0 && (
              <div style={{ marginBottom: 10 }}>
                <div style={st.listHeader}>
                  <span style={st.listHeaderIcon}>C</span>
                  <span style={{ fontSize: 13, fontWeight: 700, color: '#dc2626' }}>C등급 상품 Top 20</span>
                  <InfoTip text={"[C등급이란?]\nABC 분석에서 매출 기여도가 **가장 낮은** 하위 그룹입니다.\n[정렬 기준]\n미판매 기간이 긴 순서로 상위 20개를 표시합니다.\n[표시 정보]\n메뉴명, 분류, 최종 판매일, 미판매 상태\n[조치 가이드]\n{#f87171}90일 이상{/} 미판매 → 폐기 또는 프로모션 검토\n{#fbbf24}30~90일{/} 미판매 → 판매 추이 모니터링\n{#4ade80}30일 이내{/} → 정상 관리 범위"} />
                  <span style={{ fontSize: 10, color: '#9ca3af', marginLeft: 'auto' }}>{top20.length}건</span>
                </div>
                {top20.map((row, idx) => (
                  <div key={idx} style={st.card}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: 1, minWidth: 0 }}>
                        <span style={{
                          ...st.rankBadge,
                          background: (row.rank_no || idx + 1) <= 3 ? '#fef2f2' : '#f3f4f6',
                          color: (row.rank_no || idx + 1) <= 3 ? '#dc2626' : '#9ca3af',
                        }}>
                          {row.rank_no || idx + 1}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: '#111827', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {row.menu_nm}
                          </div>
                          <div style={{ fontSize: 10, color: '#9ca3af', marginTop: 2 }}>
                            {row.cate_nm || '-'}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', flexShrink: 0, gap: 3 }}>
                        <span style={{
                          fontSize: 10, fontWeight: 700, padding: '2px 8px',
                          borderRadius: 10,
                          background: statusColor(row.no_sale_status) + '18',
                          color: statusColor(row.no_sale_status),
                        }}>
                          {row.no_sale_status || '-'}
                        </span>
                        <span style={{ ...st.gradeBadgeSmall, background: '#dc2626' }}>C</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, paddingTop: 6, borderTop: '1px solid #f3f4f6' }}>
                      <div style={{ fontSize: 10, color: '#6b7280' }}>
                        최종판매 <span style={{ fontWeight: 600, color: '#374151' }}>{row.last_sal_dt || '-'}</span>
                      </div>
                      <div style={{ fontSize: 10, color: '#ef4444', fontWeight: 600 }}>
                        {numFmt(row.no_sale_days)}일 미판매
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* ═══ 4. 장기 미판매 Top 20 ═══ */}
            {unsoldTop.length > 0 && (
              <div style={{ marginBottom: 10 }}>
                <div style={st.listHeader}>
                  <span style={{ ...st.listHeaderIcon, background: '#f97316' }}>!</span>
                  <span style={{ fontSize: 13, fontWeight: 700, color: '#f97316' }}>장기 미판매 Top 20</span>
                  <InfoTip text={"[분석 기준]\n판매 실적이 **전혀 없거나** 가장 오래 미판매된 상품 순위입니다.\n[위험도 판단]\n{#f87171}1년 이상{/} 미판매 → 즉시 폐기 검토 대상\n{#fbbf24}반기(181일) 이상{/} → 프로모션·할인 적용 검토\n{#60a5fa}분기(91일) 이상{/} → 판매 전략 재수립 필요\n[활용 방법]\n재고를 보유 중인 상품은 원가 손실이 누적되므로\n조기에 폐기 또는 할인 판매를 결정하세요."} />
                  <span style={{ fontSize: 10, color: '#9ca3af', marginLeft: 'auto' }}>{unsoldTop.length}건</span>
                </div>
                {unsoldTop.map((row, idx) => (
                  <div key={idx} style={st.card}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                        <span style={{
                          ...st.rankBadge,
                          background: (row.rank_no || idx + 1) <= 3 ? '#fff7ed' : '#f3f4f6',
                          color: (row.rank_no || idx + 1) <= 3 ? '#f97316' : '#9ca3af',
                        }}>
                          {row.rank_no || idx + 1}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: '#111827', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {row.menu_nm}
                          </div>
                          <div style={{ fontSize: 10, color: '#9ca3af', marginTop: 2 }}>
                            미판매 {numFmt(row.no_sale_days)}일
                          </div>
                        </div>
                      </div>
                      <span style={{
                        fontSize: 11, fontWeight: 700, padding: '3px 10px',
                        borderRadius: 10,
                        background: '#fff7ed',
                        color: '#f97316',
                      }}>
                        {row.no_sale_display || `${numFmt(row.no_sale_days)}일`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* ═══ 5. 분류별 C등급 분포 ═══ */}
            {categoryGrade.length > 0 && (
              <div style={st.sectionCard}>
                <div style={st.sectionTitle}>
                  분류별 C등급 상품
                  <InfoTip text={"[분석 기준]\n각 분류(카테고리)에 속한 **C등급 상품 수**를 집계합니다.\n[해석 방법]\n막대가 긴 분류일수록 부진 상품이 {#f87171}집중{/}되어 있습니다.\n[활용 방법]\nC등급 비율이 높은 분류는 메뉴 구성을 재검토하세요.\n{#60a5fa}분류 필터{/}를 활용해 해당 분류의 상세 상품을 확인할 수 있습니다."} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {categoryGrade.map((d, idx) => {
                    const pct = cateMax > 0 ? ((d.cnt || 0) / cateMax) * 100 : 0;
                    return (
                      <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 10, color: '#374151', fontWeight: 500, width: 72, flexShrink: 0, textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {d.cate_nm}
                        </span>
                        <div style={{ flex: 1, height: 16, background: '#f3f4f6', borderRadius: 4, overflow: 'hidden' }}>
                          <div style={{
                            height: '100%', borderRadius: 4,
                            width: `${Math.max(pct, 2)}%`,
                            background: '#ef4444',
                            opacity: 0.7 + (pct / 100) * 0.3,
                            transition: 'width 0.4s ease',
                          }} />
                        </div>
                        <span style={{ fontSize: 11, fontWeight: 600, color: '#ef4444', width: 32, textAlign: 'right', flexShrink: 0 }}>
                          {numFmt(d.cnt)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
        <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default DeadStockMobile;

/* ════════════════════════════════════════════
   스타일
════════════════════════════════════════════ */
const st = {
  root: {
    display: 'flex', flexDirection: 'column', height: '100%',
    background: '#f4f6f9', position: 'relative',
    fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif",
  },
  scrollArea: {
    flex: 1, overflowY: 'auto', padding: '8px 12px 0',
    WebkitOverflowScrolling: 'touch',
  },

  /* 섹션 카드 */
  sectionCard: {
    background: '#fff', borderRadius: 12, padding: '14px 14px 12px',
    marginBottom: 10, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  sectionTitle: {
    fontSize: 13, fontWeight: 700, color: '#111827', marginBottom: 12,
    display: 'flex', alignItems: 'center',
  },

  /* 리스트 헤더 */
  listHeader: {
    display: 'flex', alignItems: 'center', gap: 6,
    padding: '8px 4px 6px', marginBottom: 4,
    borderBottom: '1px solid #e5e7eb',
  },
  listHeaderIcon: {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    width: 18, height: 18, borderRadius: '50%',
    background: '#dc2626', color: '#fff', fontSize: 10, fontWeight: 800,
  },

  /* 카드 */
  card: {
    background: '#fff', borderRadius: 12, padding: '12px 14px',
    marginBottom: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },

  /* 순위 배지 */
  rankBadge: {
    width: 24, height: 24, borderRadius: 6,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontSize: 11, fontWeight: 800, flexShrink: 0,
  },

  /* 등급 배지 (작은) */
  gradeBadgeSmall: {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    width: 16, height: 16, borderRadius: '50%',
    color: '#fff', fontSize: 9, fontWeight: 800,
  },

  /* 빈/로딩 */
  emptyWrap: {
    display: 'flex', flexDirection: 'column', alignItems: 'center',
    justifyContent: 'center', padding: '60px 0', gap: 12,
  },
  spinner: {
    width: 28, height: 28, borderRadius: '50%',
    border: '3px solid #e5e7eb', borderTopColor: BRAND,
    animation: 'spin 0.8s linear infinite',
  },
};
