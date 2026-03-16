import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { numFmt, fmtW } from './formatUtils';
import { useAbort, apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';

/* ─── 계산 필드 유틸 (PC와 동일) ─── */
function addComputedFields(data) {
  const totalAmt = data.reduce((s, r) => s + (Number(r.cal_sbg_real_amt) || 0), 0);
  const totalQty = data.reduce((s, r) => s + (Number(r.sbg_real_qty) || 0), 0);
  return data.map((r) => {
    const amt = Number(r.cal_sbg_real_amt) || 0;
    const qty = Number(r.sbg_real_qty) || 0;
    return {
      ...r,
      cal_real_uc: qty !== 0 ? Math.round(amt / qty) : 0,
      real_amt_per: totalAmt !== 0 ? ((amt / totalAmt) * 100).toFixed(1) : '0.0',
      real_qty_per: totalQty !== 0 ? ((qty / totalQty) * 100).toFixed(1) : '0.0',
      cal_dst_amt: (Number(r.sbg_gd_dst_amt) || 0) + (Number(r.sbg_dst_amt) || 0),
    };
  });
}

/* ─── 날짜 유틸 ─── */
const fmt = (d) => d.toISOString().slice(0, 10);
const today = () => fmt(new Date());
const monthStart = () => { const d = new Date(); d.setDate(1); return fmt(d); };

/* ─── 리치 텍스트 파서 (InfoTip용) ─── */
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

/* ─── InfoTip (모바일 전용) ─── */
const InfoTip = ({ text, light }) => {
  const [show, setShow] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, below: false });
  const ref = useRef(null);

  const open = () => {
    if (ref.current) {
      const rect = ref.current.getBoundingClientRect();
      const below = rect.top < 96;
      setPos({
        top: below ? rect.bottom + 8 : rect.top - 8,
        left: Math.min(Math.max(rect.left + rect.width / 2, 130), window.innerWidth - 130),
        below,
      });
    }
    setShow(true);
  };
  const close = () => setShow(false);

  return (
    <span ref={ref} style={{ display: 'inline-flex', alignItems: 'center', marginLeft: 4 }}
      onMouseEnter={open} onMouseLeave={close}
      onTouchStart={(e) => { e.stopPropagation(); show ? close() : open(); }}>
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
          transform: pos.below ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
          background: '#1f2937', color: '#f9fafb', fontSize: 11, lineHeight: '1.5',
          padding: '8px 12px', borderRadius: 8, whiteSpace: 'pre-line', width: 240,
          boxShadow: '0 4px 16px rgba(0,0,0,.25)', zIndex: 9999, fontWeight: 400,
          pointerEvents: 'none',
        }}>
          {parseRichText(text)}
          <div style={{
            position: 'absolute',
            ...(pos.below
              ? { bottom: '100%', borderBottom: '5px solid #1f2937', borderTop: 'none' }
              : { top: '100%', borderTop: '5px solid #1f2937', borderBottom: 'none' }),
            left: '50%', transform: 'translateX(-50%)', width: 0, height: 0,
            borderLeft: '5px solid transparent', borderRight: '5px solid transparent',
          }} />
        </div>
      )}
    </span>
  );
};


/* ═══════════════════════════════════════════════ */
/*  메인 컴포넌트                                      */
/* ═══════════════════════════════════════════════ */
const SttBsnGdMobile = ({ user, onBack, onMenuOpen }) => {
  const { apiFetch } = useAbort();
  const BRAND = '#00c896';
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  /* ── 공통 state ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ fromDate: monthStart(), toDate: today() });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  /* ── 분류 드롭다운 state ── */
  const [gdClass, setGdClass] = useState({ gdh_id: '', gdmj_id: '', gdmr_id: '' });
  const [higherList, setHigherList] = useState([]);
  const [majorList, setMajorList] = useState([]);
  const [minorList, setMinorList] = useState([]);

  /* ── 데이터 state ── */
  const [data, setData] = useState([]);
  const [zeroExcl, setZeroExcl] = useState(true);

  /* ── 상세 바텀시트 state ── */
  const [detailRow, setDetailRow] = useState(null);

  /* ── 정렬 state ── */
  const [sortKey, setSortKey] = useState('cal_sbg_real_amt');
  const [sortDir, setSortDir] = useState('desc');

  /* ═══ 분류 드롭다운 캐스케이드 ═══ */
  const shopIdForClass = filters.shop_id === 'ALL' ? 'ALL' : filters.shop_id;

  useEffect(() => {
    if (!filters.h_id || !filters.s_id) return;
    apiFetchRaw('/api/stt_bsn_gd/goods-higher', {
      h_id: filters.h_id, s_id: filters.s_id, shop_id: shopIdForClass,
    }).then(setHigherList).catch(() => setHigherList([]));
    setGdClass({ gdh_id: '', gdmj_id: '', gdmr_id: '' });
    setMajorList([]); setMinorList([]);
  }, [filters.h_id, filters.s_id, shopIdForClass]);

  useEffect(() => {
    if (!filters.h_id || !filters.s_id) return;
    apiFetchRaw('/api/stt_bsn_gd/goods-major', {
      h_id: filters.h_id, s_id: filters.s_id, shop_id: shopIdForClass, gdh_id: gdClass.gdh_id,
    }).then(setMajorList).catch(() => setMajorList([]));
    setGdClass((p) => ({ ...p, gdmj_id: '', gdmr_id: '' }));
    setMinorList([]);
  }, [filters.h_id, filters.s_id, shopIdForClass, gdClass.gdh_id]);

  useEffect(() => {
    if (!filters.h_id || !filters.s_id) return;
    apiFetchRaw('/api/stt_bsn_gd/goods-minor', {
      h_id: filters.h_id, s_id: filters.s_id, shop_id: shopIdForClass, gdmj_id: gdClass.gdmj_id,
    }).then(setMinorList).catch(() => setMinorList([]));
    setGdClass((p) => ({ ...p, gdmr_id: '' }));
  }, [filters.h_id, filters.s_id, shopIdForClass, gdClass.gdmj_id]);


  /* ═══ 조회 함수 ═══ */
  const doSearch = useCallback(async () => {
    setLoading(true);
    setSearched(true);
    try {
      const json = await apiFetch('/api/stt_bsn_gd/tab1-gd', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        fm_dt: dates.fromDate, to_dt: dates.toDate,
        gdh_id: gdClass.gdh_id, gdmj_id: gdClass.gdmj_id, gdmr_id: gdClass.gdmr_id,
      });
      if (!json) return; // aborted
      setData(addComputedFields(json));
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, gdClass]);


  /* ═══ 필터 + 정렬 처리 ═══ */
  const processed = useMemo(() => {
    let d = data;
    if (zeroExcl) d = d.filter((r) => Number(r.cal_sbg_real_amt) !== 0);
    // 정렬
    d = [...d].sort((a, b) => {
      const av = Number(a[sortKey]) || 0;
      const bv = Number(b[sortKey]) || 0;
      return sortDir === 'desc' ? bv - av : av - bv;
    });
    return d;
  }, [data, zeroExcl, sortKey, sortDir]);

  /* ═══ 합계 계산 ═══ */
  const totals = useMemo(() => {
    const d = processed;
    return {
      cnt: d.length,
      realQty: d.reduce((s, r) => s + (Number(r.sbg_real_qty) || 0), 0),
      realAmt: d.reduce((s, r) => s + (Number(r.cal_sbg_real_amt) || 0), 0),
      odrNum: d.reduce((s, r) => s + (Number(r.sbg_odr_num) || 0), 0),
    };
  }, [processed]);


  /* ═══ 정렬 토글 ═══ */
  const toggleSort = useCallback((key) => {
    setSortKey((prev) => {
      if (prev === key) { setSortDir((d) => d === 'desc' ? 'asc' : 'desc'); return key; }
      setSortDir('desc');
      return key;
    });
  }, []);

  const SORT_OPTIONS = [
    { key: 'cal_sbg_real_amt', label: '매출액순' },
    { key: 'sbg_real_qty', label: '수량순' },
    { key: 'sbg_odr_num', label: '주문건순' },
    { key: 'real_amt_per', label: '매출%순' },
  ];


  /* ═══ 렌더링 ═══ */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <MobileToolbar
        user={user}
        title="상품 조회"
        filters={filters}
        onFilterChange={setFilters}
        onSearch={doSearch}
        onBack={onBack}
        onMenuOpen={onMenuOpen}
        dateMode="range"
        dates={dates}
        onDateChange={setDates}
      >
        {/* ── 분류 드롭다운 (children) ── */}
        <div style={fs.row}>
          <select value={gdClass.gdh_id} style={st.classSelect}
            onChange={(e) => setGdClass((p) => ({ ...p, gdh_id: e.target.value, gdmj_id: '', gdmr_id: '' }))}>
            <option value="">대분류 전체</option>
            {higherList.map((h) => <option key={h.gdh_id} value={h.gdh_id}>{h.gdh_nm}</option>)}
          </select>
          <select value={gdClass.gdmj_id} style={st.classSelect}
            onChange={(e) => setGdClass((p) => ({ ...p, gdmj_id: e.target.value, gdmr_id: '' }))}>
            <option value="">중분류 전체</option>
            {majorList.map((m) => <option key={m.gdmj_id} value={m.gdmj_id}>{m.gdmj_nm}</option>)}
          </select>
          <select value={gdClass.gdmr_id} style={st.classSelect}
            onChange={(e) => setGdClass((p) => ({ ...p, gdmr_id: e.target.value }))}>
            <option value="">소분류 전체</option>
            {minorList.map((mr) => <option key={mr.gdmr_id} value={mr.gdmr_id}>{mr.gdmr_nm}</option>)}
          </select>
        </div>

        {/* ── 0원 제외 체크박스 ── */}
        <div style={{ ...fs.row, gap: 8 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 }}
            onClick={() => setZeroExcl((p) => !p)}>
            <span style={{
              width: 16, height: 16, borderRadius: 3,
              border: `1.5px solid ${zeroExcl ? BRAND : '#ccc'}`,
              background: zeroExcl ? BRAND : '#fff',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              color: '#fff', fontSize: 11, fontWeight: 700, flexShrink: 0,
            }}>{zeroExcl ? '✓' : ''}</span>
            0원 상품 제외
          </label>
        </div>
      </MobileToolbar>

      {/* ═══ 합계 바 ═══ */}
      <div style={st.summaryBar}>
        <div style={st.summaryItem}>
          <span style={st.summaryLabel}>상품수</span>
          <span style={st.summaryValue}>{numFmt(totals.cnt)}</span>
        </div>
        <div style={st.summaryDivider} />
        <div style={st.summaryItem}>
          <span style={st.summaryLabel}>주문건</span>
          <span style={st.summaryValue}>{numFmt(totals.odrNum)}</span>
        </div>
        <div style={st.summaryDivider} />
        <div style={st.summaryItem}>
          <span style={st.summaryLabel}>판매수량</span>
          <span style={st.summaryValue}>{numFmt(totals.realQty)}</span>
        </div>
        <div style={st.summaryDivider} />
        <div style={st.summaryItem}>
          <span style={st.summaryLabel}>매출합계
            <InfoTip text={"[산출 방법]\n**매출금액** = 실판매금액 - 할인금액\n[세부 항목]\n{#60a5fa}공급가액{/}, {#60a5fa}부가세액{/}은 카드 터치 시 확인\n[비중 계산]\n매출% = 해당 상품 매출 / {#fbbf24}전체 매출{/} × 100\n수량% = 해당 상품 수량 / {#fbbf24}전체 수량{/} × 100\n[실단가]\n실단가 = {#4ade80}매출금액{/} ÷ {#4ade80}판매수량{/}"} />
          </span>
          <span style={{ ...st.summaryValue, color: BRAND, fontWeight: 700 }}>{fmtW(totals.realAmt)}</span>
        </div>
      </div>

      {/* ═══ 정렬 버튼 ═══ */}
      <div style={st.sortBar}>
        {SORT_OPTIONS.map((opt) => (
          <div key={opt.key}
            style={{
              ...st.sortBtn,
              ...(sortKey === opt.key ? st.sortBtnActive : {}),
            }}
            onClick={() => toggleSort(opt.key)}>
            {opt.label}
            {sortKey === opt.key && (
              <span style={{ marginLeft: 2, fontSize: 10 }}>{sortDir === 'desc' ? '▼' : '▲'}</span>
            )}
          </div>
        ))}
      </div>

      {/* ═══ 카드 리스트 ═══ */}
      <div style={{ flex: 1, overflowY: 'auto', WebkitOverflowScrolling: 'touch', padding: '4px 12px 0' }}>
        {!searched ? (
          <div style={st.emptyMsg}>🔍 조회 버튼을 눌러 데이터를 조회하세요.</div>
        ) : loading ? (
          <div style={st.emptyMsg}>조회 중...</div>
        ) : processed.length === 0 ? (
          <div style={st.emptyMsg}>조회 결과가 없습니다.</div>
        ) : (
          processed.map((row, idx) => (
            <div key={`${row.gd_id}_${idx}`} style={st.card}
              onClick={() => setDetailRow(row)}>
              {/* 카드 상단: 분류명 뱃지 + 상품명 */}
              <div style={st.cardHeader}>
                <span style={st.badge}>{row.gdmr_nm || '미분류'}</span>
                <span style={st.gdId}>#{row.gd_id}</span>
              </div>
              <div style={st.gdName}>{row.gd_nm}</div>

              {/* 카드 본문: 핵심 지표 */}
              <div style={st.cardBody}>
                <div style={st.metric}>
                  <span style={st.metricLabel}>매출금액</span>
                  <span style={{ ...st.metricValue, color: BRAND }}>{fmtW(row.cal_sbg_real_amt)}</span>
                </div>
                <div style={st.metric}>
                  <span style={st.metricLabel}>판매수량</span>
                  <span style={st.metricValue}>{numFmt(row.sbg_real_qty)}</span>
                </div>
                <div style={st.metric}>
                  <span style={st.metricLabel}>실단가</span>
                  <span style={st.metricValue}>{fmtW(row.cal_real_uc)}</span>
                </div>
              </div>

              {/* 카드 하단: 비율 바 */}
              <div style={st.cardFooter}>
                <div style={st.barWrap}>
                  <div style={st.barLabel}>매출 {row.real_amt_per}%</div>
                  <div style={st.barBg}>
                    <div style={{ ...st.barFill, width: `${Math.min(parseFloat(row.real_amt_per) || 0, 100)}%` }} />
                  </div>
                </div>
                <div style={st.barWrap}>
                  <div style={st.barLabel}>수량 {row.real_qty_per}%</div>
                  <div style={st.barBg}>
                    <div style={{
                      ...st.barFill, width: `${Math.min(parseFloat(row.real_qty_per) || 0, 100)}%`,
                      background: '#2563eb',
                    }} />
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
        <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>

      {/* ═══ 상세 바텀시트 ═══ */}
      {detailRow && (
        <>
          <div style={st.overlay} onClick={() => setDetailRow(null)} />
          <div style={st.sheet}>
            {/* 시트 헤더 */}
            <div style={st.sheetHandle} />
            <div style={st.sheetHeader}>
              <div>
                <span style={st.badge}>{detailRow.gdmr_nm || '미분류'}</span>
                <span style={{ ...st.gdId, marginLeft: 8 }}>#{detailRow.gd_id}</span>
              </div>
              <div style={{ fontSize: 11, color: '#999', cursor: 'pointer', padding: '4px 8px' }}
                onClick={() => setDetailRow(null)}>✕</div>
            </div>
            <div style={{ fontSize: 15, fontWeight: 700, padding: '0 16px 12px', color: '#1a1a1a' }}>
              {detailRow.gd_nm}
            </div>

            {/* 시트 본문: 전체 지표 */}
            <div style={{ overflowY: 'auto', flex: 1, padding: '0 16px 16px' }}>
              <DetailSection title="매출 요약">
                <DetailRow label="매출 금액" value={fmtW(detailRow.cal_sbg_real_amt)} highlight />
                <DetailRow label="매출 비중" value={`${detailRow.real_amt_per}%`} />
                <DetailRow label="실 단가" value={fmtW(detailRow.cal_real_uc)} />
                <DetailRow label="총 금액" value={fmtW(detailRow.sbg_amt)} />
              </DetailSection>

              <DetailSection title="주문·수량">
                <DetailRow label="주문 건수" value={numFmt(detailRow.sbg_odr_num)} />
                <DetailRow label="취소 건수" value={numFmt(detailRow.sbg_ccl_num)} />
                <DetailRow label="판매 수량" value={numFmt(detailRow.sbg_real_qty)} />
                <DetailRow label="수량 비중" value={`${detailRow.real_qty_per}%`} />
              </DetailSection>

              <DetailSection title="세금·할인">
                <DetailRow label="공급가액" value={fmtW(detailRow.sbg_apl_vos_amt)} />
                <DetailRow label="부가세액" value={fmtW(detailRow.sbg_apl_tax_amt)} />
                <DetailRow label="할인금액" value={fmtW(detailRow.cal_dst_amt)} />
                <DetailRow label="단품 할인" value={fmtW(detailRow.sbg_gd_dst_amt)} />
                <DetailRow label="취소 금액" value={fmtW(detailRow.sbg_ccl_amt)} />
              </DetailSection>

              <DetailSection title="채널·결제">
                <DetailRow label="매장 매출" value={fmtW(detailRow.sbg_shop_amt)} />
                <DetailRow label="매장 수량" value={numFmt(detailRow.sbg_shop_qty)} />
                <DetailRow label="포장 매출" value={fmtW(detailRow.sbg_pkg_amt)} />
                <DetailRow label="포장 수량" value={numFmt(detailRow.sbg_pkg_qty)} />
                <DetailRow label="카드금액" value={fmtW(detailRow.sbg_crt_amt)} />
                <DetailRow label="현금금액" value={fmtW(detailRow.sbg_cash_amt)} />
              </DetailSection>

              <DetailSection title="기타">
                <DetailRow label="반품수량" value={numFmt(detailRow.sbg_rtn_qty)} />
                <DetailRow label="반품금액" value={fmtW(detailRow.sbg_rtn_amt)} />
                <DetailRow label="세트수량" value={numFmt(detailRow.sbg_bgg_qty)} />
                <DetailRow label="세트추가금액" value={fmtW(detailRow.sbg_bgg_amt)} />
                {detailRow.gd_barcode && (
                  <DetailRow label="바코드" value={detailRow.gd_barcode} />
                )}
              </DetailSection>
            </div>
          </div>
        </>
      )}
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};


/* ── 상세 섹션 컴포넌트 ── */
const DetailSection = ({ title, children }) => (
  <div style={{ marginBottom: 12 }}>
    <div style={{
      fontSize: 11, fontWeight: 700, color: '#00a87e', textTransform: 'uppercase',
      letterSpacing: 0.5, padding: '6px 0 4px', borderBottom: '1px solid #f0f0f0',
      marginBottom: 4,
    }}>{title}</div>
    {children}
  </div>
);

const DetailRow = ({ label, value, highlight }) => (
  <div style={{
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    padding: '5px 0', fontSize: 13,
  }}>
    <span style={{ color: '#888' }}>{label}</span>
    <span style={{
      fontWeight: highlight ? 700 : 500,
      color: highlight ? '#00a87e' : '#1a1a1a',
      fontVariantNumeric: 'tabular-nums',
    }}>{value}</span>
  </div>
);


/* ═══════════════════════════════════════════════ */
/*  스타일 객체                                        */
/* ═══════════════════════════════════════════════ */
const st = {
  /* 분류 드롭다운 */
  classSelect: {
    flex: 1, minWidth: 0, height: 32, fontSize: 12, border: '1px solid #ddd',
    borderRadius: 6, padding: '0 6px', background: '#fff', color: '#333',
  },

  /* 합계 바 */
  summaryBar: {
    display: 'flex', alignItems: 'center', padding: '8px 12px',
    background: '#fff', borderBottom: '1px solid #eee', flexShrink: 0,
  },
  summaryItem: {
    flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1,
  },
  summaryLabel: {
    fontSize: 10, color: '#999', fontWeight: 500,
    display: 'flex', alignItems: 'center',
  },
  summaryValue: { fontSize: 13, fontWeight: 600, color: '#333', fontVariantNumeric: 'tabular-nums' },
  summaryDivider: { width: 1, height: 28, background: '#eee', flexShrink: 0 },

  /* 정렬 바 */
  sortBar: {
    display: 'flex', gap: 6, padding: '6px 12px',
    background: '#fafafa', borderBottom: '1px solid #eee', flexShrink: 0,
    overflowX: 'auto',
  },
  sortBtn: {
    fontSize: 11, padding: '4px 10px', borderRadius: 12, border: '1px solid #ddd',
    background: '#fff', color: '#666', whiteSpace: 'nowrap', cursor: 'pointer',
    display: 'flex', alignItems: 'center',
  },
  sortBtnActive: {
    background: '#00c896', color: '#fff', border: '1px solid #00c896', fontWeight: 600,
  },

  /* 카드 */
  card: {
    background: '#fff', borderRadius: 10, padding: '12px 14px',
    marginBottom: 8, boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
    border: '1px solid #f0f0f0', cursor: 'pointer',
  },
  cardHeader: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4,
  },
  badge: {
    fontSize: 10, fontWeight: 600, color: '#00a87e', background: '#e6faf4',
    padding: '2px 8px', borderRadius: 10,
  },
  gdId: { fontSize: 10, color: '#bbb', fontVariantNumeric: 'tabular-nums' },
  gdName: { fontSize: 14, fontWeight: 600, color: '#1a1a1a', marginBottom: 8, lineHeight: 1.3 },

  cardBody: { display: 'flex', gap: 8, marginBottom: 8 },
  metric: {
    flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center',
    background: '#f9fafb', borderRadius: 6, padding: '6px 4px',
  },
  metricLabel: { fontSize: 10, color: '#999', marginBottom: 2 },
  metricValue: { fontSize: 12, fontWeight: 600, color: '#333', fontVariantNumeric: 'tabular-nums' },

  cardFooter: { display: 'flex', gap: 12 },
  barWrap: { flex: 1 },
  barLabel: { fontSize: 9, color: '#aaa', marginBottom: 2, fontVariantNumeric: 'tabular-nums' },
  barBg: { height: 4, background: '#f0f0f0', borderRadius: 2, overflow: 'hidden' },
  barFill: { height: '100%', background: '#00c896', borderRadius: 2, transition: 'width 0.3s ease' },

  /* 빈 상태 */
  emptyMsg: {
    textAlign: 'center', color: '#aaa', fontSize: 13, padding: '60px 0',
  },

  /* 바텀시트 */
  overlay: {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(0,0,0,0.4)', zIndex: 1000,
  },
  sheet: {
    position: 'fixed', left: 0, right: 0, bottom: 0,
    maxHeight: '75dvh', background: '#fff',
    borderRadius: '20px 20px 0 0', zIndex: 1001,
    display: 'flex', flexDirection: 'column',
    boxShadow: '0 -4px 20px rgba(0,0,0,0.15)',
    paddingBottom: 'env(safe-area-inset-bottom)',
  },
  sheetHandle: {
    width: 36, height: 4, background: '#ddd', borderRadius: 2,
    margin: '10px auto 8px',
  },
  sheetHeader: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    padding: '0 16px 6px',
  },
};

export default SttBsnGdMobile;
