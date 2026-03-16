import React, { useState, useCallback, useMemo } from 'react';
import PageToolbar from './PageToolbar';
/* DateRangePicker 대신 기간 프리셋 사용 */
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import DataGrid from './DataGrid';
import { numFmt, fmtW, shortAmt, fmtPct } from './formatUtils';
import { useAbort } from './fetchUtils';
import InfoTip from './InfoTip';

const MENU_ID = 'm_rfm_analysis';

/* ── 세그먼트 정의 ── */
const SEG_META = {
  champion:  { name: '챔피언',    icon: '👑', color: '#7c3aed', bg: '#f5f3ff', border: '#ddd6fe' },
  loyal:     { name: '충성',      icon: '💎', color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe' },
  potential: { name: '잠재 충성', icon: '🌱', color: '#0891b2', bg: '#ecfeff', border: '#a5f3fc' },
  new:       { name: '신규',      icon: '✨', color: '#10b981', bg: '#ecfdf5', border: '#a7f3d0' },
  at_risk:   { name: '이탈 위험', icon: '⚠️', color: '#f59e0b', bg: '#fffbeb', border: '#fde68a' },
  sleeping:  { name: '휴면/이탈', icon: '💤', color: '#ef4444', bg: '#fef2f2', border: '#fecaca' },
};
const SEG_ORDER = ['champion', 'loyal', 'potential', 'new', 'at_risk', 'sleeping'];

/* ── 조회 기간 프리셋 ── */
const PERIOD_OPTIONS = [
  { label: '최근 1개월', value: 1 },
  { label: '최근 3개월', value: 3 },
  { label: '최근 6개월 (권장)', value: 6 },
  { label: '최근 12개월', value: 12 },
];

/* ── 점수 기준 산출 (백엔드와 동일 로직) ── */
const calcThresholds = (months) => {
  let f5 = Math.max(Math.floor(1.7 * months), 3);
  let f4 = Math.max(Math.floor(1.0 * months), 2);
  let f3 = Math.max(Math.floor(0.5 * months), 2);
  const f2 = 2;
  if (f3 >= f4) f3 = Math.max(f4 - 1, 2);
  if (f4 >= f5) f4 = Math.max(f5 - 1, f3 + 1);

  const m5 = 83000 * months;
  const m4 = 50000 * months;
  const m3 = 17000 * months;
  const m2 = 8000 * months;

  const fmtM = (v) => {
    if (v >= 10000) return `${(v / 10000).toFixed(v % 10000 === 0 ? 0 : 1)}만`;
    return `${v.toLocaleString()}`;
  };

  return {
    r: [
      { score: 5, label: '7일 이내' },
      { score: 4, label: '8~30일' },
      { score: 3, label: '31~60일' },
      { score: 2, label: '61~120일' },
      { score: 1, label: '121일 이상' },
    ],
    f: [
      { score: 5, label: `${f5}회 이상` },
      { score: 4, label: `${f4}~${f5 - 1}회` },
      { score: 3, label: `${f3}~${f4 - 1}회` },
      { score: 2, label: `${f2}회` },
      { score: 1, label: '1회' },
    ],
    m: [
      { score: 5, label: `${fmtM(m5)} 이상` },
      { score: 4, label: `${fmtM(m4)}~${fmtM(m5)}` },
      { score: 3, label: `${fmtM(m3)}~${fmtM(m4)}` },
      { score: 2, label: `${fmtM(m2)}~${fmtM(m3)}` },
      { score: 1, label: `${fmtM(m2)} 미만` },
    ],
  };
};

/* ── 점수 기준 팝업 ── */
const ScoreGuideModal = ({ months, onClose }) => {
  const th = calcThresholds(months);
  const cellStyle = { padding: '5px 10px', borderBottom: '1px solid #e5e7eb', fontSize: 12 };
  const headStyle = { ...cellStyle, fontWeight: 700, background: '#f3f4f6', textAlign: 'center' };
  const scoreColors = { 5: '#7c3aed', 4: '#2563eb', 3: '#0891b2', 2: '#f59e0b', 1: '#9ca3af' };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
         onClick={onClose}>
      <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.35)' }} />
      <div style={{ position: 'relative', background: '#fff', borderRadius: 12, padding: '20px 24px', width: 520,
                     boxShadow: '0 8px 32px rgba(0,0,0,.2)', maxHeight: '80vh', overflowY: 'auto' }}
           onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#111827' }}>
            📊 RFM 점수 산출 기준 ({months}개월)
          </div>
          <button onClick={onClose}
            style={{ background: 'none', border: 'none', fontSize: 18, cursor: 'pointer', color: '#6b7280', padding: '0 4px' }}>✕</button>
        </div>

        <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 12, lineHeight: 1.6 }}>
          각 지표를 5점 척도로 평가합니다. F(방문횟수)와 M(매출액)은 조회기간({months}개월)에 비례하여 기준값이 자동 조정됩니다.
        </div>

        {[
          { key: 'r', title: 'R · Recency (최근성)', desc: '마지막 방문 후 경과일 — 기간과 무관' },
          { key: 'f', title: 'F · Frequency (방문횟수)', desc: `월 기준 비율 × ${months}개월` },
          { key: 'm', title: 'M · Monetary (매출액)', desc: `월 기준 비율 × ${months}개월` },
        ].map(({ key, title, desc }) => (
          <div key={key} style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#111827', marginBottom: 4 }}>{title}</div>
            <div style={{ fontSize: 10, color: '#9ca3af', marginBottom: 6 }}>{desc}</div>
            <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #e5e7eb' }}>
              <thead>
                <tr>
                  <th style={headStyle}>점수</th>
                  <th style={{ ...headStyle, textAlign: 'left' }}>기준</th>
                </tr>
              </thead>
              <tbody>
                {th[key].map(({ score, label }) => (
                  <tr key={score}>
                    <td style={{ ...cellStyle, textAlign: 'center', fontWeight: 700, color: scoreColors[score], width: 60 }}>
                      {score}점
                    </td>
                    <td style={cellStyle}>{label}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

        <div style={{ marginTop: 8, padding: '10px 12px', background: '#f9fafb', borderRadius: 8, fontSize: 11, lineHeight: 1.7, color: '#374151' }}>
          <div style={{ fontWeight: 700, marginBottom: 4 }}>세그먼트 분류 규칙</div>
          · <span style={{ color: '#7c3aed', fontWeight: 600 }}>챔피언</span>: R·F·M 모두 4점 이상<br />
          · <span style={{ color: '#2563eb', fontWeight: 600 }}>충성</span>: R·F·M 모두 3점 이상<br />
          · <span style={{ color: '#10b981', fontWeight: 600 }}>신규</span>: R 3점+ & F 2점 이하<br />
          · <span style={{ color: '#0891b2', fontWeight: 600 }}>잠재</span>: R·F·M 모두 2점 이상<br />
          · <span style={{ color: '#f59e0b', fontWeight: 600 }}>이탈위험</span>: R 2점 이하 & F 3점+<br />
          · <span style={{ color: '#ef4444', fontWeight: 600 }}>휴면</span>: 위 조건에 해당 없음
        </div>
      </div>
    </div>
  );
};

/* ── KPI 카드 ── */
const KpiCard = ({ label, value, unit, sub, accentColor, tooltip }) => (
  <div style={{
    background: '#fff', borderRadius: 12, padding: '13px 12px 11px',
    boxShadow: '0 1px 3px rgba(0,0,0,.05)', position: 'relative', overflow: 'visible',
    border: '1px solid rgba(0,0,0,.04)',
  }}>
    <div style={{
      position: 'absolute', top: 0, left: 0, right: 0, height: 3,
      background: accentColor, borderRadius: '12px 12px 0 0',
    }} />
    <div style={{ fontSize: 10, color: '#9ca3af', fontWeight: 500, marginBottom: 3,
                  display: 'flex', alignItems: 'center' }}>
      {label}{tooltip && <InfoTip text={tooltip} />}
    </div>
    <div style={{ fontFamily:"'DM Sans','Noto Sans KR',sans-serif", fontSize: 20, fontWeight: 700, letterSpacing: -0.5, lineHeight: 1, color: accentColor || '#111827' }}>
      {value}<span style={{ fontSize: 11, fontWeight: 500, color: '#9ca3af', marginLeft: 2 }}>{unit}</span>
    </div>
    {sub && <div style={{ fontSize: 10, marginTop: 3, fontWeight: 500, color: '#4b5563' }}>{sub}</div>}
  </div>
);

/* ── 세그먼트 미니 카드 ── */
const SegCard = ({ seg, meta, totalAmt, totalCnt, selected, onClick }) => {
  const pct = totalCnt > 0 ? ((seg.cust_cnt / totalCnt) * 100).toFixed(1) : '0.0';
  const revPct = totalAmt > 0 ? ((seg.total_amt / totalAmt) * 100).toFixed(1) : '0.0';
  const revisitRate = seg.cust_cnt > 0
    ? ((seg.revisit_cnt / seg.cust_cnt) * 100).toFixed(1) : '0.0';
  const isActive = selected === seg.segment;

  return (
    <div onClick={() => onClick(seg.segment)} style={{
      background: isActive ? meta.bg : '#fff', borderRadius: 10, padding: '11px 10px',
      border: `1.5px solid ${isActive ? meta.color : '#f0f2f5'}`,
      cursor: 'pointer', transition: 'all .15s',
      boxShadow: isActive ? `0 2px 8px ${meta.color}22` : 'none',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{
          fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 12,
          background: `${meta.color}18`, color: meta.color,
        }}>{meta.icon} {meta.name}</span>
        <span style={{ fontSize: 11, fontWeight: 600, color: '#4b5563' }}>
          {numFmt(seg.cust_cnt)}명 ({pct}%)
        </span>
      </div>
      {/* 매출 기여 바 */}
      <div style={{ height: 5, background: '#f0f2f5', borderRadius: 3, overflow: 'hidden', marginBottom: 4 }}>
        <div style={{ height: '100%', width: `${revPct}%`, background: meta.color, borderRadius: 3,
                       transition: 'width .6s ease' }} />
      </div>
      <div style={{ fontSize: 9, color: meta.color, fontWeight: 600, marginBottom: 6 }}>
        매출 기여 {revPct}%
      </div>
      {/* R/F/M 점수 + 객단가 + 방문주기 + 재방문율 */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 3 }}>
        {[
          { v: (seg.avg_r || 0).toFixed(1), l: 'R점수' },
          { v: (seg.avg_f || 0).toFixed(1), l: 'F점수' },
          { v: (seg.avg_m || 0).toFixed(1), l: 'M점수' },
          { v: numFmt(Math.round(seg.avg_ticket || 0)), l: '객단가' },
          { v: Math.round(seg.avg_recency || 0) + '일', l: '방문주기' },
          { v: revisitRate + '%', l: '재방문율' },
        ].map((item, i) => (
          <div key={i} style={{
            textAlign: 'center', background: isActive ? '#fff' : '#f9fafb',
            borderRadius: 5, padding: '4px 2px',
          }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#111827' }}>{item.v}</div>
            <div style={{ fontSize: 8.5, color: '#9ca3af', marginTop: 1 }}>{item.l}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ── R×F 매트릭스 (Canvas) ── */
const RfMatrix = ({ data }) => {
  const canvasRef = React.useRef(null);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !data || data.length === 0) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.parentElement.clientWidth;
    const H = canvas.parentElement.clientHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.scale(dpr, dpr);

    const pad = { top: 20, right: 16, bottom: 32, left: 36 };
    const gw = W - pad.left - pad.right;
    const gh = H - pad.top - pad.bottom;
    const cellW = gw / 5;
    const cellH = gh / 5;

    // 최대값 구하기
    const maxCnt = Math.max(...data.map(d => d.cnt), 1);

    // 셀 색상 함수
    const getColor = (r, f) => {
      if (r >= 4 && f >= 4) return '#7c3aed';
      if (r >= 3 && f >= 3) return '#2563eb';
      if (r >= 3 && f <= 2) return '#10b981';
      if (r <= 2 && f >= 3) return '#f59e0b';
      if (r <= 2 && f <= 2) return '#ef4444';
      return '#0891b2';
    };

    ctx.clearRect(0, 0, W, H);

    // 그리드 그리기
    data.forEach(d => {
      const col = d.f_score - 1;
      const row = 5 - d.r_score;  // R=5가 위쪽
      const x = pad.left + col * cellW;
      const y = pad.top + row * cellH;
      const intensity = Math.max(0.15, d.cnt / maxCnt);
      const baseColor = getColor(d.r_score, d.f_score);

      ctx.fillStyle = baseColor;
      ctx.globalAlpha = intensity;
      ctx.beginPath();
      ctx.roundRect(x + 1, y + 1, cellW - 2, cellH - 2, 4);
      ctx.fill();
      ctx.globalAlpha = 1;

      // 셀 숫자
      ctx.fillStyle = intensity > 0.5 ? '#fff' : '#374151';
      ctx.font = '600 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(d.cnt, x + cellW / 2, y + cellH / 2);
    });

    // 축 라벨
    ctx.fillStyle = '#9ca3af';
    ctx.font = '500 9px sans-serif';
    ctx.textAlign = 'center';
    for (let i = 1; i <= 5; i++) {
      // F축 (하단)
      ctx.fillText(i, pad.left + (i - 0.5) * cellW, H - pad.bottom + 14);
      // R축 (좌측)
      ctx.textAlign = 'right';
      ctx.fillText(i, pad.left - 6, pad.top + (5 - i + 0.5) * cellH);
      ctx.textAlign = 'center';
    }

    // 축 타이틀
    ctx.fillStyle = '#6b7280';
    ctx.font = '500 9px sans-serif';
    ctx.fillText('빈도 (Frequency) →', W / 2, H - 4);

    ctx.save();
    ctx.translate(10, H / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('최근성 (Recency) →', 0, 0);
    ctx.restore();

    // 사분면 라벨
    ctx.globalAlpha = 0.4;
    ctx.font = '600 9px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#7c3aed'; ctx.fillText('👑 챔피언', pad.left + gw * 0.65, pad.top + 14);
    ctx.fillStyle = '#ef4444'; ctx.fillText('💤 휴면', pad.left + 4, pad.top + gh - 4);
    ctx.fillStyle = '#f59e0b'; ctx.fillText('⚠️ 이탈위험', pad.left + gw * 0.65, pad.top + gh - 4);
    ctx.fillStyle = '#10b981'; ctx.fillText('✨ 신규', pad.left + 4, pad.top + 14);
    ctx.globalAlpha = 1;

  }, [data]);

  return <canvas ref={canvasRef} style={{ width: '100%', height: '100%' }} />;
};

/* ── 도넛 차트 (Canvas) ── */
const DonutChart = ({ segments, totalAmt, totalCnt }) => {
  const canvasRef = React.useRef(null);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !segments || segments.length === 0) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.parentElement.clientWidth;
    const H = canvas.parentElement.clientHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, H);

    const cx = W * 0.42;
    const cy = H / 2;
    const outerR = Math.min(cx, cy) - 10;
    const midR = outerR * 0.68;
    const innerR = outerR * 0.42;

    const drawRing = (data, total, rOuter, rInner, isOuter) => {
      let startAngle = -Math.PI / 2;
      data.forEach(d => {
        const val = isOuter ? d.total_amt : d.cust_cnt;
        const sliceAngle = total > 0 ? (val / total) * Math.PI * 2 : 0;
        const meta = SEG_META[d.segment] || {};
        ctx.beginPath();
        ctx.arc(cx, cy, rOuter, startAngle, startAngle + sliceAngle);
        ctx.arc(cx, cy, rInner, startAngle + sliceAngle, startAngle, true);
        ctx.closePath();
        ctx.fillStyle = isOuter ? (meta.color || '#ccc') : ((meta.color || '#ccc') + '88');
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();
        startAngle += sliceAngle;
      });
    };

    drawRing(segments, totalAmt, outerR, midR, true);
    drawRing(segments, totalCnt, midR, innerR, false);

    // 범례 (오른쪽)
    const legX = W * 0.72;
    let legY = 24;
    ctx.font = '500 10px sans-serif';
    segments.forEach(d => {
      const meta = SEG_META[d.segment] || {};
      const custPct = totalCnt > 0 ? ((d.cust_cnt / totalCnt) * 100).toFixed(1) : '0.0';
      const revPct = totalAmt > 0 ? ((d.total_amt / totalAmt) * 100).toFixed(1) : '0.0';
      // dot
      ctx.fillStyle = meta.color || '#ccc';
      ctx.beginPath();
      ctx.roundRect(legX, legY - 4, 8, 8, 2);
      ctx.fill();
      // text
      ctx.fillStyle = '#374151';
      ctx.textAlign = 'left';
      ctx.fillText(`${meta.name}`, legX + 13, legY + 1);
      ctx.fillStyle = '#9ca3af';
      ctx.fillText(`${custPct}% / ${revPct}%`, legX + 13, legY + 13);
      legY += 28;
    });

    // 중앙 텍스트
    ctx.fillStyle = '#9ca3af';
    ctx.font = '500 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('고객/매출', cx, cy - 6);
    ctx.fillStyle = '#111827';
    ctx.font = '700 13px sans-serif';
    ctx.fillText(`${numFmt(totalCnt)}명`, cx, cy + 10);

  }, [segments, totalAmt, totalCnt]);

  return <canvas ref={canvasRef} style={{ width: '100%', height: '100%' }} />;
};

/* ── 날짜 포맷 ── */
const dateFmt = (v) => { if (!v) return ''; return String(v).slice(0, 10); };

/* ── 고객 목록 컬럼 정의 ── */
const CUST_COLUMNS = [
  { key: 'cs_id',        label: '고객ID',     width: 80 },
  { key: 'cs_nm',        label: '고객명',     width: 70 },
  { key: 'r_score',      label: 'R점수',      width: 50,  align: 'center' },
  { key: 'f_score',      label: 'F점수',      width: 50,  align: 'center' },
  { key: 'm_score',      label: 'M점수',      width: 50,  align: 'center' },
  { key: 'recency_days', label: '경과일수',    width: 70,  type: 'num' },
  { key: 'frequency',    label: '방문횟수',    width: 65,  type: 'num' },
  { key: 'monetary',     label: '총매출',      width: 100, type: 'num' },
  { key: 'discount_amt', label: '할인액',      width: 80,  type: 'num' },
  { key: 'avg_ticket',   label: '객단가',      width: 90,  type: 'num' },
  { key: 'last_visit',   label: '최근방문일',  width: 90,  align: 'center', format: dateFmt },
  { key: 'first_visit',  label: '최초방문일',  width: 90,  align: 'center', format: dateFmt },
];

/* ======================================================================== */
/*  RfmAnalysis 메인 컴포넌트                                                */
/* ======================================================================== */
const RfmAnalysis = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  /* ── state ── */
  const [filters, setFilters] = useState({
    h_id:    user?.h_id    || '',
    s_id:    user?.s_id    || '',
    b_id:    user?.b_id    || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [periodMonths, setPeriodMonths] = useState(6);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  // 데이터
  const [summaryData, setSummaryData] = useState([]);
  const [matrixData, setMatrixData] = useState([]);
  const [customerData, setCustomerData] = useState([]);
  const [selectedSeg, setSelectedSeg] = useState('champion');

  /* ── 파생 데이터 ── */
  const totals = useMemo(() => {
    const totalCnt = summaryData.reduce((s, r) => s + (r.cust_cnt || 0), 0);
    const totalAmt = summaryData.reduce((s, r) => s + (r.total_amt || 0), 0);
    return { totalCnt, totalAmt };
  }, [summaryData]);

  const segMap = useMemo(() => {
    const map = {};
    summaryData.forEach(r => { map[r.segment] = r; });
    return map;
  }, [summaryData]);

  /* ── 기간 계산 ── */
  const getDates = useCallback(() => {
    const to = new Date();
    const fm = new Date();
    fm.setMonth(fm.getMonth() - periodMonths);
    const fmt = (d) => d.toISOString().slice(0, 10);
    return { fm_dt: fmt(fm), to_dt: fmt(to) };
  }, [periodMonths]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    setLoading(true);
    try {
      setSearched(true);
      const { fm_dt, to_dt } = getDates();
      const params = {
        h_id: filters.h_id, s_id: filters.s_id,
        b_id: filters.b_id, shop_id: filters.shop_id,
        fm_dt, to_dt,
        segment: 'champion',
      };

      const json = await apiFetch('/api/rfm-analysis/all', params);
      if (!json) return; // abort된 경우

      setSummaryData(json.summary || []);
      setMatrixData(json.matrix || []);
      setCustomerData(json.customers || []);

      const firstSeg = json.summary?.length > 0 ? json.summary[0].segment : 'champion';
      setSelectedSeg(firstSeg);
    } catch (e) {
      showMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, [filters, getDates, apiFetch]);

  const handleSegClick = useCallback(async (seg) => {
    setSelectedSeg(seg);
    if (!searched) return;
    setLoading(true);
    try {
      const { fm_dt, to_dt } = getDates();
      const params = {
        h_id: filters.h_id, s_id: filters.s_id,
        b_id: filters.b_id, shop_id: filters.shop_id,
        fm_dt, to_dt, segment: seg,
      };
      const data = await apiFetch('/api/rfm-analysis/customers', params);
      if (!data) return;
      setCustomerData(data);
    } catch (e) {
      showMsg('고객 목록 조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, [filters, getDates, searched, apiFetch]);

  /* ── 툴바 ── */
  const onButton = useCallback((action) => {
    if (action === 'search') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
      if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.'); return; }
      doSearch();
    }
    if (action === 'close') onClose?.();
  }, [filters, doSearch, onClose]);

  /* ── KPI 데이터 ── */
  const champSeg  = segMap.champion  || {};
  const loyalSeg  = segMap.loyal     || {};
  const newSeg    = segMap.new       || {};
  const riskSeg   = segMap.at_risk   || {};
  const sleepSeg  = segMap.sleeping  || {};

  const selectedMeta = SEG_META[selectedSeg] || SEG_META.champion;

  /* ── 렌더링 ── */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh',
                  overflow: 'hidden', position: 'relative', background: '#fff' }}>

      {/* 툴바 */}
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={onButton}
      >
        <div className="toolbar-date">
          <span>분석 기간</span>
          <select
            value={periodMonths}
            onChange={(e) => setPeriodMonths(Number(e.target.value))}
            style={{ height: 28, border: '1px solid #d1d5db', borderRadius: 4, padding: '0 8px', fontSize: 12 }}
          >
            {PERIOD_OPTIONS.map(o => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
      </PageToolbar>

      {/* 본문 스크롤 영역 */}
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '6px 16px 16px', background: '#f3f4f6' }}>

        {/* ── 리포트 타이틀 ── */}
        <div style={{ display:'flex', alignItems:'flex-end', justifyContent:'space-between', paddingBottom:3, borderBottom:'1px solid #e5e7eb', marginBottom:6 }}>
          <div>
            <div style={{ fontSize:20, fontWeight:800, letterSpacing:-0.5, color:'#111827' }}>
              🔍 RFM 고객 세분화 분석
              <InfoTip text={"[왜 RFM 분석을 할까?]\n모든 고객에게 똑같은 마케팅을 하면 비용은 많이 들고 효과는 적습니다.\nRFM으로 고객을 나누면 각 그룹에 맞는 전략을 세울 수 있어 **매출을 극대화**할 수 있습니다.\n\n예) {#4ade80}챔피언 → VIP 혜택으로 유지{/} / {#fbbf24}이탈위험 → 할인 쿠폰으로 재방문 유도{/} / {#f87171}휴면 → 복귀 이벤트{/}\n\n[RFM이란?]\n· **R**(Recency): 최근에 언제 왔는가 → {#4ade80}최근 올수록 재방문 가능성 높음{/}\n· **F**(Frequency): 얼마나 자주 오는가 → {#4ade80}자주 올수록 충성도 높음{/}\n· **M**(Monetary): 얼마나 많이 쓰는가 → {#4ade80}많이 쓸수록 기여도 높음{/}\n\n각 지표를 **5점 척도**로 점수화하여 **6개 세그먼트**로 분류합니다.\n\n[6개 세그먼트]\n· {#4ade80}챔피언{/}: R·F·M 모두 높음 — 핵심 VIP, 특별 혜택으로 유지\n· {#60a5fa}충성{/}: R·F·M 고르게 양호 — 안정 고객, 감사 리워드 제공\n· {#4ade80}신규{/}: 최근 방문했으나 빈도 낮음 — 재방문 유도 프로모션\n· {#60a5fa}잠재{/}: 중간 수준 — 업셀링으로 충성 고객 전환 가능\n· {#fbbf24}이탈위험{/}: 과거엔 자주 왔으나 최근 안 옴 — 긴급 할인·쿠폰 발송\n· {#f87171}휴면{/}: 모든 지표 낮음 — 복귀 이벤트 또는 비용 효율 재검토"} />
              <button onClick={() => setShowGuide(true)}
                style={{ marginLeft:8, fontSize:11, fontWeight:600, color:'#4b5563', background:'#f3f4f6',
                         border:'1px solid #d1d5db', borderRadius:12, padding:'2px 10px', cursor:'pointer',
                         verticalAlign:'middle' }}>
                점수 기준
              </button>
              <span style={{ fontSize:12, fontWeight:400, color:'#9ca3af', marginLeft:8, letterSpacing:0 }}>RFM Customer Segmentation</span>
            </div>
          </div>
          {summaryData.length > 0 && (
            <div style={{ display:'flex', gap:8 }}>
              <span style={{ fontSize:11, fontWeight:500, color:'#4b5563', background:'#eef0f4', padding:'4px 10px', borderRadius:16 }}>
                전체 {numFmt(totals.totalCnt)}명 · {shortAmt(totals.totalAmt)}
              </span>
            </div>
          )}
        </div>

        {!searched ? (
          <div style={{ textAlign: 'center', padding: 80, color: '#9ca3af', fontSize: 14 }}>
            🔍 브랜드를 선택하고 조회 버튼을 눌러 RFM 분석을 실행하세요.<br />POS 고객관리 사용시에만 데이터 조회가 가능합니다.
          </div>
        ) : summaryData.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 80, color: '#9ca3af', fontSize: 14 }}>
            조회 결과가 없습니다. (cs_id가 있는 거래가 없습니다)
          </div>
        ) : (
          <>
            {/* ── KPI 카드 6개 ── */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 10, marginBottom: 8 }}>
              <KpiCard
                label="챔피언 고객" accentColor="#7c3aed"
                value={numFmt(champSeg.cust_cnt || 0)}
                unit={`명 (${totals.totalCnt > 0 ? ((champSeg.cust_cnt || 0) / totals.totalCnt * 100).toFixed(1) : '0.0'}%)`}
                sub={`매출 기여 ${totals.totalAmt > 0 ? ((champSeg.total_amt || 0) / totals.totalAmt * 100).toFixed(1) : '0.0'}%`}
                tooltip={"[챔피언 기준]\n**R·F·M** 모두 {#fbbf24}4점 이상{/}\n{#4ade80}최근 자주, 많이 구매하는 핵심 고객{/}\n매출 기여도가 가장 높은 **VIP 그룹**"}
              />
              <KpiCard
                label="충성 고객" accentColor="#2563eb"
                value={numFmt(loyalSeg.cust_cnt || 0)}
                unit={`명 (${totals.totalCnt > 0 ? ((loyalSeg.cust_cnt || 0) / totals.totalCnt * 100).toFixed(1) : '0.0'}%)`}
                sub={`매출 기여 ${totals.totalAmt > 0 ? ((loyalSeg.total_amt || 0) / totals.totalAmt * 100).toFixed(1) : '0.0'}%`}
                tooltip={"[충성 고객 기준]\n**R·F·M** 모두 {#fbbf24}3점 이상{/}\n{#4ade80}꾸준히 재방문하며 안정적 매출 기여{/}\n챔피언으로 **승급 가능성** 높은 그룹"}
              />
              <KpiCard
                label="신규 고객" accentColor="#10b981"
                value={numFmt(newSeg.cust_cnt || 0)}
                unit="명"
                sub={`평균 ${(newSeg.avg_frequency || 0).toFixed(1)}회 방문`}
                tooltip={"[신규 고객 기준]\n**R점수** {#4ade80}높음{/} + **F점수** {#fbbf24}낮음{/}\n최근 유입되었으나 아직 재방문 적음\n{#60a5fa}재방문 유도 프로모션{/}으로 충성 전환 가능"}
              />
              <KpiCard
                label="이탈 위험" accentColor="#f59e0b"
                value={numFmt(riskSeg.cust_cnt || 0)}
                unit={`명 (${totals.totalCnt > 0 ? ((riskSeg.cust_cnt || 0) / totals.totalCnt * 100).toFixed(1) : '0.0'}%)`}
                sub={`평균 마지막 방문 ${Math.round(riskSeg.avg_recency || 0)}일 전`}
                tooltip={"[이탈 위험 기준]\n**R점수** {#f87171}낮음{/} + **F점수** {#4ade80}높음{/}\n과거 자주 왔으나 {#f87171}최근 방문 줄어듦{/}\n{#fbbf24}긴급 할인·쿠폰 발송{/}으로 재방문 유도 필요"}
              />
              <KpiCard
                label="휴면/이탈" accentColor="#ef4444"
                value={numFmt(sleepSeg.cust_cnt || 0)}
                unit={`명 (${totals.totalCnt > 0 ? ((sleepSeg.cust_cnt || 0) / totals.totalCnt * 100).toFixed(1) : '0.0'}%)`}
                sub={`평균 마지막 방문 ${Math.round(sleepSeg.avg_recency || 0)}일 전`}
                tooltip={"[휴면/이탈 기준]\n**R·F** 모두 {#f87171}낮음{/}\n{#f87171}장기간 미방문{/}, 재활성화 캠페인 필요\n복귀 이벤트 또는 **비용 효율 재검토** 대상"}
              />
              <KpiCard
                label="전체 고객 수" accentColor="#6b7280"
                value={numFmt(totals.totalCnt)}
                unit="명"
                sub={`총 매출 ${shortAmt(totals.totalAmt)}`}
                tooltip={"[전체 고객]\n분석 기간 내 **cs_id**가 있는\n모든 **멤버십 고객** 합계\n{#60a5fa}6개 세그먼트{/} 고객 수의 총합"}
              />
            </div>

            {/* ── 중간 2컬럼: 도넛 + 매트릭스 ── */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
              {/* 도넛 차트 */}
              <div style={cardStyle}>
                <div style={cardHeaderStyle}>
                  <div>
                    <div style={cardTitleStyle}>
                      🍩 세그먼트별 고객 분포 vs 매출 기여
                      <InfoTip text={"[도넛 차트 보는 법]\n**바깥 고리**: {#4ade80}매출 비율{/}\n**안쪽 고리**: {#60a5fa}고객 비율{/}\n\n고객수 대비 {#4ade80}매출 기여가 높으면{/} 고가치 세그먼트\n고객수는 많지만 매출 기여 낮으면 {#fbbf24}객단가 개선 필요{/}"} />
                    </div>
                    <div style={cardDescStyle}>안쪽=고객 비율 / 바깥=매출 비율</div>
                  </div>
                </div>
                <div style={{ flex: 1, minHeight: 0 }}>
                  <DonutChart segments={summaryData} totalAmt={totals.totalAmt} totalCnt={totals.totalCnt} />
                </div>
              </div>

              {/* R×F 매트릭스 */}
              <div style={cardStyle}>
                <div style={cardHeaderStyle}>
                  <div>
                    <div style={cardTitleStyle}>
                      🎯 R × F 매트릭스 (고객 밀도)
                      <InfoTip text={"[차트 보는 법]\n가로(X축) = **빈도(F)**: 오른쪽일수록 자주 방문\n세로(Y축) = **최근성(R)**: 위쪽일수록 최근 방문\n숫자 = 해당 영역의 **고객 수**\n색상 = 진할수록 고객이 많이 몰려 있음\n\n[위치별 고객 유형]\n{#4ade80}좌상단{/} (R높↑ F낮←): **신규** — 최근 왔지만 아직 적게 방문\n{#4ade80}우상단{/} (R높↑ F높→): **챔피언** — 최근에도 자주 오는 핵심 고객\n{#f87171}좌하단{/} (R낮↓ F낮←): **휴면** — 오래 전 한두 번 오고 안 옴\n{#fbbf24}우하단{/} (R낮↓ F높→): **이탈위험** — 과거엔 자주 왔는데 최근 안 옴\n\n[활용 포인트]\n· {#4ade80}우상단에 고객이 많을수록{/} 건강한 매장\n· {#f87171}좌하단에 몰려 있으면{/} 고객 이탈 심각\n· {#fbbf24}우하단 고객{/} → 즉시 재방문 유도 필요"} />
                    </div>
                    <div style={cardDescStyle}>X=빈도(F) Y=최근성(R) · 진할수록 고객 많음</div>
                  </div>
                </div>
                <div style={{ flex: 1, minHeight: 0 }}>
                  <RfMatrix data={matrixData} />
                </div>
              </div>
            </div>

            {/* ── 하단: 세그먼트 카드 + 고객 목록 ── */}
            <div style={{ display: 'grid', gridTemplateColumns: '380px 1fr', gap: 12 }}>
              {/* 세그먼트 카드 */}
              <div style={{ ...cardStyle, maxHeight: 420 }}>
                <div style={cardHeaderStyle}>
                  <div>
                    <div style={cardTitleStyle}>
                      📊 세그먼트 상세 지표
                      <InfoTip text={"[세그먼트 상세]\n**카드를 클릭**하면 해당 세그먼트의\n고객 상세 목록이 {#60a5fa}우측 테이블{/}에 표시됩니다\n\n각 카드에 **R/F/M 평균 점수**, {#4ade80}객단가{/},\n**방문주기**, **재방문율** 표시"} />
                    </div>
                    <div style={cardDescStyle}>카드 클릭 → 고객 목록 조회</div>
                  </div>
                </div>
                <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'grid',
                              gridTemplateColumns: '1fr 1fr', gap: 8, alignContent: 'start' }}>
                  {SEG_ORDER.map(segKey => {
                    const seg = segMap[segKey];
                    if (!seg) return null;
                    return (
                      <SegCard key={segKey} seg={{ ...seg, segment: segKey }}
                               meta={SEG_META[segKey]} totalAmt={totals.totalAmt}
                               totalCnt={totals.totalCnt} selected={selectedSeg}
                               onClick={handleSegClick} />
                    );
                  })}
                </div>
              </div>

              {/* 고객 상세 목록 DataGrid */}
              <div style={{ ...cardStyle, maxHeight: 420 }}>
                <div style={cardHeaderStyle}>
                  <div>
                    <div style={cardTitleStyle}>
                      <span style={{
                        display: 'inline-block', padding: '2px 8px', borderRadius: 10,
                        background: `${selectedMeta.color}18`, color: selectedMeta.color,
                        fontSize: 11, fontWeight: 700, marginRight: 6,
                      }}>{selectedMeta.icon} {selectedMeta.name}</span>
                      고객 상세 목록
                      <InfoTip text={"[고객 상세 목록]\n선택한 세그먼트의 고객 목록\n**총매출** {#4ade80}내림차순{/} 정렬\n**우클릭** → {#60a5fa}엑셀 다운로드{/} 가능\n\nR/F/M 점수, 경과일수, 방문횟수,\n총매출, 할인액, **객단가** 등 확인"} />
                    </div>
                    <div style={cardDescStyle}>
                      {numFmt(customerData.length)}건
                    </div>
                  </div>
                </div>
                <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                  <DataGrid
                    menuId={MENU_ID}
                    gridId="dw_cust"
                    columns={CUST_COLUMNS}
                    data={customerData}
                    showFooter
                    excelName="RFM_고객목록"
                    emptyMessage={searched ? '해당 세그먼트에 고객이 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
                  />
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <LoadingOverlay show={loading} />
      {showGuide && <ScoreGuideModal months={periodMonths} onClose={() => setShowGuide(false)} />}
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

/* ── 공통 스타일 ── */
const cardStyle = {
  background: '#fff', borderRadius: 12, padding: '14px 16px',
  boxShadow: '0 1px 3px rgba(0,0,0,.05)', display: 'flex',
  flexDirection: 'column', border: '1px solid rgba(0,0,0,.04)',
  overflow: 'visible', minHeight: 220,
};
const cardHeaderStyle = {
  display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
  marginBottom: 10, flexShrink: 0,
};
const cardTitleStyle = {
  fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4,
};
const cardDescStyle = {
  fontSize: 10.5, color: '#9ca3af', marginTop: 1,
};

export default RfmAnalysis;
