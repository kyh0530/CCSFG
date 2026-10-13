/**
 * RtSalesMixMobile.jsx – 실시간 판매 분석 (모바일)
 * 메뉴 ID: m_rt_sales_mix   (PC 화면 RtSalesMix.jsx 와 같은 API를 그대로 쓴다)
 *
 * 마감 전 영수증 원장을 직접 집계해 "지금 이 순간까지"의 판매를 본다.
 *  - 탭1 상품   : 상품/분류별 수량·실매출·비중
 *  - 탭2 결제   : 결제수단별 금액·건수·비중
 *  - 탭3 시간대 : 시간대별 실매출 오늘 vs 어제
 *  - 탭4 테이블 : 실시간 좌석 현황 (1열 목록 + 전체/사용중/공석 필터).
 *                 매장이 실시간 테이블 현황을 켠 경우에만 탭이 생긴다
 *
 * 규칙: 매장 1곳 필수(모바일 툴바는 멀티선택이 없다) + 단일 영업일.
 *       자동 갱신은 어느 탭에도 없다 — 모두 [조회] 버튼 기준이다.
 *       테이블 탭만 예외적으로 영업일을 쓰지 않는다. '현재 상태'라 지금 값만 읽는다.
 *
 * API : GET /api/rt-sales-mix/goods | /payment | /hourly   (h_id, s_id, shop_id, bsn_dt)
 *       GET /api/rt-sales-mix/table-shops                  (h_id, s_id, shop_id)  → 탭 노출 판정
 *       GET /api/rt-sales-mix/tables                       (h_id, s_id, shop_id)
 */

import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import MobileToolbar from './MobileToolbar';
import InfoTip from './MobileInfoTip';
import AlertDialog from './AlertDialog';
import { apiFetchRaw } from './fetchUtils';
import { BRAND, today } from './mobileUtils';
import { numFmt, fmtW, fmtMan, fmtPct, pbColorToCss } from './formatUtils';
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer,
} from 'recharts';

const BASE_TABS = [
  { key: 'goods',   label: '상품' },
  { key: 'payment', label: '결제' },
  { key: 'hourly',  label: '시간대' },
];
const TABLE_TAB = { key: 'tables', label: '테이블' };

const GOODS_VIEWS = [
  { key: 'gd',   label: '상품' },
  { key: 'gdmr', label: '소분류' },
  { key: 'gdmj', label: '중분류' },
  { key: 'gdh',  label: '대분류' },
];
const VIEW_KEYS = {
  gdmr: ['gdmr_id', 'gdmr_nm'],
  gdmj: ['gdmj_id', 'gdmj_nm'],
  gdh:  ['gdh_id',  'gdh_nm'],
};

const PALETTE = ['#2563eb', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#64748b'];
const C_TODAY = '#2563eb';
const C_YEST  = '#cbd5e1';

/* 좌석 상태 색 — PC 배치도와 같은 규칙 */
const SEAT_STYLE = {
  free:    { bg: '#f8fafc', bd: '#e2e8f0', fg: '#94a3b8', label: '공석' },
  used:    { bg: '#dcfce7', bd: '#4ade80', fg: '#14532d', label: '사용중' },
  paid:    { bg: '#fef3c7', bd: '#fbbf24', fg: '#78350f', label: '결제완료' },
  fixture: { bg: '#eceff3', bd: '#e2e8f0', fg: '#b6bfcc', label: '' },
};
const STAY_WARN = 120;
const STAY_LONG = 180;

const pctOf = (v, total) => (total ? (Number(v) / Number(total)) * 100 : 0);
const hourLabel = (h) => (h < 24 ? `${h}시` : `익일 ${h - 24}시`);
const fmtTime = (d) => (d ? d.toLocaleTimeString('ko-KR', { hour12: false }) : '');
/* 주문 상품 문자열 풀기.
 * STB_ODR_GD_NM 은 '상품명@수량' 을 '@@' 로 이은 값이다
 * (CubeStation tablet_order_db._build_stb_gd_list, PB sf_bsn_gd_list 와 같은 형식).
 * 상품명 앞에는 단가가 붙어 온다 — 예: '5500 찬스반찬@1@@8000 찬스반찬@2' */
const parseOrders = (raw) => {
  if (!raw) return [];
  return String(raw).split('@@').map(part => {
    const i = part.lastIndexOf('@');
    return i < 0
      ? { nm: part.trim(), qty: '' }
      : { nm: part.slice(0, i).trim(), qty: part.slice(i + 1).trim() };
  }).filter(o => o.nm);
};

const fmtStay = (m) => {
  if (m === null || m === undefined) return '-';
  const n = Math.max(0, Number(m) || 0);
  return n >= 60 ? `${Math.floor(n / 60)}시간 ${n % 60}분` : `${n}분`;
};


/* ════════════════════════════════════════════
   공용 조각
════════════════════════════════════════════ */
const KpiCard = ({ label, value, sub, accent, tip }) => (
  <div style={{ ...st.kpiCard, overflow: 'visible' }}>
    <div style={{ ...st.kpiAccent, background: accent }} />
    <div style={st.kpiLabel}><span style={st.kpiLabelText}>{label}</span>{tip && <InfoTip text={tip} />}</div>
    <div style={st.kpiValue}>{value}</div>
    {sub !== undefined && <div style={st.kpiSub}>{sub}</div>}
  </div>
);

const KpiGrid = ({ cards }) => (
  <div style={st.kpiGrid}>
    {cards.map((c, i) => <KpiCard key={i} {...c} />)}
  </div>
);

const SectionHeader = ({ title, tip, right }) => (
  <div style={st.sectionHeader}>
    <span style={{ display: 'flex', alignItems: 'center' }}>{title}{tip && <InfoTip text={tip} />}</span>
    <span style={{ marginLeft: 'auto' }}>{right}</span>
  </div>
);

const Picks = ({ options, value, onChange }) => (
  <div style={st.pickRow}>
    {options.map(o => (
      <button type="button" key={o.key}
        onClick={() => onChange(o.key)}
        style={{ ...st.pick, ...(o.key === value ? st.pickOn : {}) }}>
        {o.label}
      </button>
    ))}
  </div>
);

const RatioBar = ({ pct, color }) => (
  <div style={st.barBg}>
    <div style={{ ...st.barFill, width: `${Math.min(100, Math.max(0, pct))}%`, background: color }} />
  </div>
);

const EmptyMsg = ({ children }) => <div style={st.emptyMsg}>{children}</div>;


/* ════════════════════════════════════════════
   탭1: 상품
════════════════════════════════════════════ */
const GoodsPane = ({ data, searched, view, onView }) => {
  const rows = data?.rows || [];
  const s = data?.summary || {};

  const grouped = useMemo(() => {
    let list;
    if (view === 'gd') {
      list = rows.map(r => ({ ...r, cls_nm: r.gd_nm, sub_nm: r.gdmr_nm || r.gdh_nm || '' }));
    } else {
      const [idK, nmK] = VIEW_KEYS[view];
      const map = new Map();
      for (const r of rows) {
        const key = `${r[idK]}|${r[nmK]}`;
        let g = map.get(key);
        if (!g) { g = { cls_nm: r[nmK] || '미분류', gd_cnt: 0, qty: 0, real_amt: 0 }; map.set(key, g); }
        g.gd_cnt  += 1;
        g.qty     += Number(r.qty) || 0;
        g.real_amt += Number(r.real_amt) || 0;
      }
      list = [...map.values()]
        .sort((a, b) => (b.real_amt - a.real_amt) || (b.qty - a.qty))
        .map(g => ({ ...g, sub_nm: `${g.gd_cnt}가지` }));
    }
    const total = list.reduce((a, r) => a + (Number(r.real_amt) || 0), 0);
    return list.map((r, i) => ({ ...r, rank: i + 1, pct: pctOf(r.real_amt, total) }));
  }, [rows, view]);

  if (!data) return <EmptyMsg>조회 버튼을 눌러 데이터를 조회하세요.</EmptyMsg>;
  if (!rows.length) return <EmptyMsg>조회 결과가 없습니다.</EmptyMsg>;

  return (
    <>
      <KpiGrid cards={[
        { label: '총 실매출', value: fmtMan(s.real_amt), sub: fmtW(s.real_amt), accent: '#2563eb',
          tip: '[총 실매출]\n영수증 기준 **총매출 − 할인**\n{#60a5fa}취소 영수증 제외{/}' },
        { label: '판매수량', value: numFmt(s.qty), sub: `상품 ${numFmt(s.gd_cnt)}가지`, accent: '#10b981',
          tip: '[판매수량]\n오늘 팔린 상품의 **수량 합계**' },
        { label: '영수건수', value: `${numFmt(s.bill_cnt)}건`, sub: `객수 ${numFmt(s.vst_cnt)}명`, accent: '#8b5cf6',
          tip: '[영수건수 · 객수]\n**영수건수** = 결제 완료 영수증 수\n**객수** = 영수증에 입력된 방문 인원 합계' },
        { label: '객단가', value: fmtW(s.atv), sub: s.vst_cnt > 0 ? '객수 기준' : '영수건수 기준', accent: '#ec4899',
          tip: '[객단가]\n**총 실매출 ÷ 객수**\n객수를 입력하지 않는 매장은 {#60a5fa}영수건수{/}로 나눕니다.' },
      ]} />

      <SectionHeader title="📋 판매 순위"
        tip={'[판매 순위]\n실매출이 큰 순서입니다.\n**보기**를 바꾸면 소분류·중분류·대분류로 묶어서 봅니다.'} />
      <Picks options={GOODS_VIEWS} value={view} onChange={onView} />

      {grouped.map((r, i) => (
        <div key={i} style={st.card}>
          <div style={st.rowTop}>
            <span style={st.rank}>{r.rank}</span>
            <span style={st.rowName}>{r.cls_nm || '미등록'}</span>
            <span style={st.rowAmt}>{numFmt(r.real_amt)}</span>
          </div>
          <div style={st.rowSub}>
            <span>{r.sub_nm}</span>
            <span>{numFmt(r.qty)}개 · 비중 {fmtPct(r.pct)}</span>
          </div>
          <RatioBar pct={r.pct} color={PALETTE[i % PALETTE.length]} />
        </div>
      ))}
    </>
  );
};


/* ════════════════════════════════════════════
   탭2: 결제
════════════════════════════════════════════ */
const PaymentPane = ({ data }) => {
  const s = data?.summary || {};
  const rows = useMemo(() => (
    (data?.rows || []).map(r => ({ ...r, pct: pctOf(r.amt, s.crg_amt) }))
  ), [data, s.crg_amt]);

  if (!data) return <EmptyMsg>조회 버튼을 눌러 데이터를 조회하세요.</EmptyMsg>;
  if (!rows.length) return <EmptyMsg>조회 결과가 없습니다.</EmptyMsg>;

  const main = rows.reduce((m, r) => (m === null || r.amt > m.amt ? r : m), null);
  const diff = Number(s.diff_amt) || 0;

  return (
    <>
      <KpiGrid cards={[
        { label: '결제 합계', value: fmtMan(s.crg_amt), sub: fmtW(s.crg_amt), accent: '#2563eb',
          tip: '[결제 합계]\n오늘 **정상 승인된 결제금액 합계**(취소 승인은 차감 반영)' },
        { label: '결제 건수', value: `${numFmt(s.crg_cnt)}건`, sub: `영수건수 ${numFmt(s.bill_cnt)}건`, accent: '#10b981',
          tip: '[결제 건수]\n한 영수증을 여러 수단으로 나눠 내면 영수건수보다 많아집니다.' },
        { label: '실매출 대조', value: fmtMan(s.real_amt),
          sub: diff === 0 ? '결제 합계와 일치' : `차이 ${diff > 0 ? '+' : ''}${fmtW(diff)}`,
          accent: diff === 0 ? '#10b981' : '#ef4444',
          tip: '[실매출 대조]\n영수증 실매출과 결제 합계의 **차이**\n{#4ade80}0원{/}이면 정상. 차이가 크면 {#f87171}미수·외상{/} 등을 확인하세요.' },
        { label: '주 결제수단', value: main?.bc_nm || '-', sub: `비중 ${fmtPct(main?.pct)}`, accent: '#f59e0b',
          tip: '[주 결제수단]\n결제 금액 비중이 **가장 큰 수단**' },
      ]} />

      <SectionHeader title="💳 결제수단별 현황"
        tip={'[결제수단별 현황]\n**결제금액** = 정상 승인 − 취소 승인\n간편결제는 제휴사에 따라 카카오페이·선불카드·카드로 나뉘어 보일 수 있습니다.'} />

      {[...rows].sort((a, b) => b.amt - a.amt).map((r, i) => (
        <div key={r.bc_st || i} style={st.card}>
          <div style={st.rowTop}>
            <span style={st.rowName}>{r.bc_nm}</span>
            <span style={st.rowAmt}>{numFmt(r.amt)}</span>
          </div>
          <div style={st.rowSub}>
            <span>{numFmt(r.cnt)}건</span>
            <span>비중 {fmtPct(r.pct)}</span>
          </div>
          <RatioBar pct={r.pct} color={PALETTE[i % PALETTE.length]} />
        </div>
      ))}
    </>
  );
};


/* ════════════════════════════════════════════
   탭3: 시간대 (오늘 vs 어제)
════════════════════════════════════════════ */
const hasHourData = (r) => (
  (r.today_amt || 0) !== 0 || (r.yest_amt || 0) !== 0
  || (r.today_cnt || 0) !== 0 || (r.yest_cnt || 0) !== 0
);

const HourlyPane = ({ data }) => {
  const s   = data?.summary || {};
  const cut = data?.cut || {};
  const isToday = !!cut.is_today;
  const tLabel = isToday ? '오늘' : '당일';
  const yLabel = isToday ? '어제' : '전일';

  const rows = useMemo(() => {
    const t = data?.today || [];
    const y = data?.yest  || [];
    const tMap = new Map(t.map(r => [r.hr, r]));
    const yMap = new Map(y.map(r => [r.hr, r]));
    const maxHr = Math.max(23, ...t.map(r => r.hr), ...y.map(r => r.hr));
    const cutHour = isToday && cut.cut_hour != null ? cut.cut_hour : Infinity;
    const out = [];
    for (let h = 0; h <= maxHr; h++) {
      const future = h > cutHour;
      const y_amt = Number(yMap.get(h)?.real_amt) || 0;
      const t_amt = future ? null : (Number(tMap.get(h)?.real_amt) || 0);
      const t_cnt = future ? null : (Number(tMap.get(h)?.bill_cnt) || 0);
      const y_cnt = Number(yMap.get(h)?.bill_cnt) || 0;
      out.push({
        hr: h, tm: hourLabel(h),
        yest_amt: y_amt, today_amt: t_amt,
        yest_cnt: y_cnt, today_cnt: t_cnt,
        diff_amt: future ? null : t_amt - y_amt,
      });
    }
    return out.filter(hasHourData);
  }, [data, isToday, cut.cut_hour]);

  const peak = useMemo(() => (
    rows.reduce((m, r) => (r.today_amt != null && (m === null || r.today_amt > m.today_amt) ? r : m), null)
  ), [rows]);

  if (!data) return <EmptyMsg>조회 버튼을 눌러 데이터를 조회하세요.</EmptyMsg>;
  if (!rows.length) return <EmptyMsg>조회 결과가 없습니다.</EmptyMsg>;

  const tBase = s.today_vst > 0 ? s.today_vst : s.today_cnt;
  const tAtv = tBase ? Math.round(s.today_amt / tBase) : 0;
  const achieve = s.yest_total_amt ? pctOf(s.today_amt, s.yest_total_amt) : 0;
  const cmp = isToday ? `${yLabel} 동시간 대비` : `${yLabel} 대비`;
  const delta = s.yest_cut_amt ? ((s.today_amt - s.yest_cut_amt) / s.yest_cut_amt * 100) : null;

  return (
    <>
      <KpiGrid cards={[
        { label: isToday ? '누적 실매출' : '당일 실매출', value: fmtMan(s.today_amt),
          sub: delta === null ? cmp : `${delta >= 0 ? '▲' : '▼'} ${fmtPct(Math.abs(delta))} ${cmp}`,
          accent: '#2563eb',
          tip: '[현재까지 누적 매출]\n오늘 **조회 시각까지** 실매출 누적\n비교값은 {#60a5fa}어제 같은 시각까지{/}의 누적입니다.' },
        { label: '영수건수', value: `${numFmt(s.today_cnt)}건`, sub: `객수 ${numFmt(s.today_vst)}명`, accent: '#10b981',
          tip: '[누적 영수건수]\n오늘 조회 시각까지의 영수증 수' },
        { label: '객단가', value: fmtW(tAtv), sub: s.today_vst > 0 ? '객수 기준' : '영수건수 기준', accent: '#8b5cf6',
          tip: '[객단가]\n누적 실매출 ÷ 객수(미입력 시 영수건수)' },
        { label: '피크 시간대', value: peak ? peak.tm : '-', sub: peak ? fmtW(peak.today_amt) : '', accent: '#f59e0b',
          tip: '[피크 시간대]\n오늘 **실매출이 가장 높은 1시간 구간**' },
      ]} />

      <div style={{ ...st.card, padding: '12px 8px 8px' }}>
        <SectionHeader title="📊 시간대별 매출 비교"
          tip={`[시간대별 비교]\n막대 = 시간별 실매출(**${tLabel}** vs **${yLabel}**)\n선 = ${tLabel} 영수건수\n{#60a5fa}아직 오지 않은 시간{/}은 표시하지 않습니다.`} />
        <div style={{ height: 210 }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
              <XAxis dataKey="tm" tick={{ fontSize: 8 }} interval={0} angle={-40} textAnchor="end" height={38} />
              <YAxis yAxisId="l" tick={{ fontSize: 8 }} tickFormatter={(v) => fmtMan(v)} width={44} />
              <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 8 }} width={26} />
              <Tooltip formatter={(v, n) => (String(n).includes('건수') ? `${numFmt(v)}건` : fmtW(v))}
                       contentStyle={{ fontSize: 11, borderRadius: 8 }} />
              <Legend wrapperStyle={{ fontSize: 9 }} />
              <Bar yAxisId="l" dataKey="yest_amt"  name={`${yLabel} 매출`} fill={C_YEST}  radius={[2, 2, 0, 0]} />
              <Bar yAxisId="l" dataKey="today_amt" name={`${tLabel} 매출`} fill={C_TODAY} radius={[2, 2, 0, 0]} />
              <Line yAxisId="r" dataKey="today_cnt" name={`${tLabel} 건수`} type="monotone"
                    stroke="#ec4899" strokeWidth={2} dot={false} connectNulls={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div style={st.rowSub}>
          <span>{yLabel} 종일 {fmtMan(s.yest_total_amt)}</span>
          <span>달성률 {fmtPct(achieve)}</span>
        </div>
      </div>

      <SectionHeader title="🕒 시간대별 증감"
        tip={'[시간대별 증감]\n**증감** = 오늘 − 어제\n매출과 건수가 모두 없는 시간은 빼고 보여줍니다.'} />
      {rows.map(r => (
        <div key={r.hr} style={st.card}>
          <div style={st.rowTop}>
            <span style={st.rowName}>{r.tm}</span>
            <span style={st.rowAmt}>{r.today_amt == null ? '-' : numFmt(r.today_amt)}</span>
          </div>
          <div style={st.rowSub}>
            <span>{yLabel} {numFmt(r.yest_amt)}</span>
            <span style={{
              color: r.diff_amt == null ? '#9ca3af' : (r.diff_amt >= 0 ? '#ef4444' : '#2563eb'),
              fontWeight: 600,
            }}>
              {r.diff_amt == null ? '' : `${r.diff_amt >= 0 ? '▲' : '▼'} ${numFmt(Math.abs(r.diff_amt))}`}
            </span>
          </div>
        </div>
      ))}
    </>
  );
};


/* ════════════════════════════════════════════
   탭4: 테이블 현황 (1열 목록)
════════════════════════════════════════════ */
/* 모바일은 폭이 좁아 바둑판으로 깔면 한 줄에 3칸밖에 안 들어가고 글씨도 작아진다.
 * 자리 배치를 보여주는 대신 한 줄에 한 테이블씩 놓고 필요한 값을 모두 펼친다.
 * 벽·통로 같은 공백 칸(STB_DP_SPC_YN='Y')은 배치가 없는 목록에서는 의미가 없어 아예 뺀다. */

const SEAT_FILTERS = [
  { key: 'all',  label: '전체', dot: null },
  { key: 'used', label: '사용중', dot: '#22c55e' },   // 결제완료(정리 대기) 포함 — 자리는 아직 차 있다
  { key: 'free', label: '공석', dot: '#cbd5e1' },
];

/* 상태 필터 — 분류 칩(Picks)과 헷갈리지 않도록 분절형 컨트롤로 따로 만든다.
 * 분류는 매장이 등록한 개수만큼 늘어나지만 이쪽은 항상 셋이라 폭을 3등분해 고정한다. */
const SeatFilterBar = ({ value, onChange, counts }) => (
  <div style={st.segWrap}>
    {SEAT_FILTERS.map(f => {
      const on = f.key === value;
      return (
        <button type="button" key={f.key} onClick={() => onChange(f.key)}
          style={{ ...st.seg, ...(on ? st.segOn : {}) }}>
          {f.dot && <i style={{ ...st.segDot, background: f.dot }} />}
          <span>{f.label}</span>
          <span style={{ ...st.segCnt, ...(on ? st.segCntOn : {}) }}>{counts[f.key]}</span>
        </button>
      );
    })}
  </div>
);

const SeatRow = ({ r }) => {
  const stl = SEAT_STYLE[r.state] || SEAT_STYLE.free;
  const busy = r.state !== 'free';
  const el = r.elapsed_min ?? 0;
  const isLong = r.state === 'used' && el >= STAY_LONG;
  const isWarn = r.state === 'used' && !isLong && el >= STAY_WARN;
  const accent = isLong ? '#ef4444' : isWarn ? '#f97316' : (pbColorToCss(r.dp_color) || stl.bd);

  const orders = parseOrders(r.gd_nm);
  const facts = [
    Number(r.vst_cnt) > 0 ? `${r.vst_cnt}명` : null,
    busy ? fmtStay(r.elapsed_min) : null,
    r.suser_nm || null,
    r.cs_nm || null,
    r.mts_yn === 'Y' ? '합석' : null,
  ].filter(Boolean);

  return (
    <div style={{ ...st.seatRow, borderLeft: `3px solid ${accent}` }}>
      <div style={st.seatRowTop}>
        <span style={st.seatName}>{r.stb_nm}</span>
        <span style={{ ...st.seatBadge, background: stl.bg, color: stl.fg, borderColor: stl.bd }}>
          {stl.label}
        </span>
        {busy && <span style={st.seatAmt}>{numFmt(r.amt)}</span>}
      </div>

      {busy && facts.length > 0 && (
        <div style={st.seatFacts}>{facts.join(' · ')}</div>
      )}

      {/* 지금 주문 중인 상품 — 매장 계산대 화면과 같은 '상품명 · 수량' 줄 */}
      {orders.length > 0 && (
        <div style={st.seatOrders}>
          {orders.map((o, i) => (
            <div key={i} style={st.seatOrderLine}>
              <span style={{ flex: 1, minWidth: 0 }}>{o.nm}</span>
              <span style={{ fontWeight: 700 }}>{o.qty}</span>
            </div>
          ))}
        </div>
      )}
      {r.memo && <div style={st.seatMemo}>{r.memo}</div>}
    </div>
  );
};


const TablePane = ({ data, fetchedAt }) => {
  const [minorId, setMinorId] = useState('');
  const [seatFilter, setSeatFilter] = useState('used');   // 기본은 지금 차 있는 자리만

  const minors = data?.minors  || [];
  const seats  = data?.seats   || [];
  const s      = data?.summary || {};

  useEffect(() => {
    setMinorId(prev => (minors.some(m => m.stbmr_id === prev) ? prev : (minors[0]?.stbmr_id ?? '')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const curMinor = minors.find(m => m.stbmr_id === minorId) || minors[0] || null;
  /* 분류 유형 'A' = 매장 전 좌석을 모아 보는 가상 분류 */
  const isAll = (curMinor?.stbmr_st || '') === 'A';

  /* 공백 칸은 목록에서 제외한다 (테이블 수에도 들어가지 않는다) */
  const viewSeats = useMemo(() => {
    const base = isAll ? seats : seats.filter(r => r.stbmr_id === (curMinor?.stbmr_id ?? ''));
    return base.filter(r => r.state !== 'fixture');
  }, [seats, isAll, curMinor]);

  const counts = useMemo(() => ({
    all:  viewSeats.length,
    used: viewSeats.filter(r => r.state !== 'free').length,
    free: viewSeats.filter(r => r.state === 'free').length,
  }), [viewSeats]);

  const listSeats = useMemo(() => {
    if (seatFilter === 'used') return viewSeats.filter(r => r.state !== 'free');
    if (seatFilter === 'free') return viewSeats.filter(r => r.state === 'free');
    return viewSeats;
  }, [viewSeats, seatFilter]);

  if (!data) return <EmptyMsg>매장을 선택하면 테이블 현황을 보여줍니다.</EmptyMsg>;
  if (data.enabled === false) return <EmptyMsg>이 매장은 실시간 테이블 현황을 사용하지 않습니다.</EmptyMsg>;
  if (!seats.length) return <EmptyMsg>등록된 테이블이 없습니다.</EmptyMsg>;

  return (
    <>
      <KpiGrid cards={[
        { label: '전체 테이블', value: numFmt(s.total), sub: `공석 ${numFmt(s.free)}개`, accent: '#2563eb',
          tip: '[전체 테이블]\n매장에 등록된 **주문 가능한 자리** 수\n벽·입구처럼 주문을 받지 않는 칸은 빼고 셉니다.' },
        { label: '사용중', value: numFmt(s.occupied), sub: `점유율 ${fmtPct(s.occupy_pct)}`, accent: '#10b981',
          tip: '[사용중]\n손님이 앉아 있는 자리 수 (계산을 마치고 정리 전인 자리 포함)' },
        { label: '재석 인원', value: `${numFmt(s.vst_cnt)}명`, sub: `정리 대기 ${numFmt(s.paid)}개`, accent: '#8b5cf6',
          tip: '[재석 인원]\n사용중인 자리에 입력된 **인원 수의 합**\n\n**정리 대기** = 계산은 끝났는데 아직 비워지지 않은 자리' },
        { label: '미결제 금액', value: fmtMan(s.open_amt), sub: `평균 체류 ${fmtStay(s.avg_stay)}`, accent: '#f59e0b',
          tip: '[미결제 금액]\n아직 계산하지 않은 자리의 **주문 금액 합계**\n지금 앉아 있는 손님이 만들고 있는 매출입니다.' },
      ]} />

      <SectionHeader
        title="🪑 테이블 현황"
        tip={'[테이블 현황]\n매장 계산대가 올려보낸 **지금 이 순간**의 자리 상태입니다.\n\n· 왼쪽 색 막대 — {#4ade80}초록{/} 사용중 · {#fbbf24}노랑{/} 계산 끝나고 정리 대기 · 회색 빈자리\n· {#fb923c}주황{/} 2시간 초과 · {#f87171}빨강{/} 3시간 초과\n· 화면이 저절로 바뀌지는 않습니다. 최신 상태를 보려면 **조회** 버튼을 누르세요.'}
        right={<span style={{ fontSize: 10, color: '#9ca3af' }}>갱신 {fmtTime(fetchedAt)}</span>}
      />

      {minors.length > 1 && (
        <Picks
          options={minors.map(m => ({ key: m.stbmr_id, label: m.stbmr_nm }))}
          value={curMinor?.stbmr_id ?? ''}
          onChange={setMinorId}
        />
      )}

      <SeatFilterBar value={seatFilter} onChange={setSeatFilter} counts={counts} />

      {listSeats.length === 0
        ? <EmptyMsg>{seatFilter === 'used' ? '지금 사용중인 테이블이 없습니다.' : '해당하는 테이블이 없습니다.'}</EmptyMsg>
        : listSeats.map(r => <SeatRow key={r.stb_id} r={r} />)}
    </>
  );
};


/* ════════════════════════════════════════════
   메인 컴포넌트
════════════════════════════════════════════ */
const RtSalesMixMobile = ({ user, onBack, onMenuOpen }) => {
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ date: today() });
  const [activeTab, setActiveTab] = useState('goods');
  const [loading, setLoading] = useState(false);

  const [tabData, setTabData]     = useState({ goods: null, payment: null, hourly: null });
  const [loadedKey, setLoadedKey] = useState({ goods: '', payment: '', hourly: '' });
  const appliedRef = useRef(null);
  const searchCtrlRef = useRef(null);

  const [goodsView, setGoodsView] = useState('gd');

  /* ── 테이블 탭 ── */
  const [tableOn,    setTableOn]    = useState(false);
  const [tableData,  setTableData]  = useState(null);
  const [tableAt,    setTableAt]    = useState(null);
  const shopsCtrlRef = useRef(null);
  const tableCtrlRef = useRef(null);

  const TABS = useMemo(() => (tableOn ? [...BASE_TABS, TABLE_TAB] : BASE_TABS), [tableOn]);

  useEffect(() => () => {
    searchCtrlRef.current?.abort();
    shopsCtrlRef.current?.abort();
    tableCtrlRef.current?.abort();
  }, []);

  /* 매장이 실시간 테이블 현황을 켰는지 판정 → 탭 노출 */
  useEffect(() => {
    const { h_id, s_id, shop_id } = filters;
    if (!s_id || !shop_id || shop_id === 'ALL') { setTableOn(false); return; }
    let alive = true;
    shopsCtrlRef.current?.abort();
    const ctrl = new AbortController();
    shopsCtrlRef.current = ctrl;
    (async () => {
      try {
        const list = await apiFetchRaw('/api/rt-sales-mix/table-shops',
          { h_id, s_id, shop_id }, { signal: ctrl.signal });
        if (alive) setTableOn(Array.isArray(list) && list.length > 0);
      } catch (e) {
        if (e.name !== 'AbortError') setTableOn(false);
      }
    })();
    return () => { alive = false; };
  }, [filters]);

  /* 탭이 사라졌으면 첫 탭으로 */
  useEffect(() => {
    if (!tableOn) setActiveTab(prev => (prev === 'tables' ? 'goods' : prev));
  }, [tableOn]);

  /* ── 매출 탭 1개 조회 ── */
  const fetchTab = useCallback(async (tabKey, params, key) => {
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    setLoading(true);
    try {
      const d = await apiFetchRaw(`/api/rt-sales-mix/${tabKey}`, params, { signal: ctrl.signal });
      setTabData(p => ({ ...p, [tabKey]: d }));
      setLoadedKey(p => ({ ...p, [tabKey]: key }));
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  /* ── 테이블 현황 조회 (영업일 무관) ── */
  const fetchTables = useCallback(async () => {
    const { h_id, s_id, shop_id } = filters;
    if (!shop_id || shop_id === 'ALL') return;
    tableCtrlRef.current?.abort();
    const ctrl = new AbortController();
    tableCtrlRef.current = ctrl;
    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/rt-sales-mix/tables',
        { h_id, s_id, shop_id }, { signal: ctrl.signal });
      setTableData(d);
      setTableAt(new Date());
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('테이블 현황 조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  /* ── 조회 버튼: 활성 탭만 ── */
  const doSearch = useCallback(() => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    if (activeTab === 'tables') { fetchTables(); return; }
    if (!dates.date) { showMsg('영업일을 선택하세요.', 'warning'); return; }
    const params = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, bsn_dt: dates.date };
    const key = `${params.h_id}|${params.s_id}|${params.shop_id}|${params.bsn_dt}`;
    appliedRef.current = { params, key };
    fetchTab(activeTab, params, key);
  }, [filters, dates, activeTab, fetchTab, fetchTables]);

  /* ── 탭 전환: 같은 조건으로 아직 안 불러온 탭이면 자동 조회 ── */
  useEffect(() => {
    if (activeTab === 'tables') { fetchTables(); return; }
    const ap = appliedRef.current;
    if (!ap) return;
    if (loadedKey[activeTab] !== ap.key) fetchTab(activeTab, ap.params, ap.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  return (
    <div style={st.root}>
      <MobileToolbar
        user={user} title="실시간 판매 분석" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="single" dates={dates} onDateChange={setDates}
        buttons={{ search: true }}
      />

      <div style={st.tabBar}>
        {TABS.map(t => (
          <button type="button" key={t.key}
            onClick={() => setActiveTab(t.key)}
            style={{ ...st.tabBtn, ...(activeTab === t.key ? st.tabBtnOn : {}) }}>
            {t.label}
          </button>
        ))}
      </div>

      <div style={st.scrollArea}>
        {activeTab === 'goods'   && <GoodsPane data={tabData.goods} view={goodsView} onView={setGoodsView} />}
        {activeTab === 'payment' && <PaymentPane data={tabData.payment} />}
        {activeTab === 'hourly'  && <HourlyPane data={tabData.hourly} />}
        {activeTab === 'tables'  && (
          <TablePane data={tableData} fetchedAt={tableAt} />
        )}
        <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>

      {loading && <div style={st.loadingOverlay}><div style={st.spinner} /></div>}
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};


/* ════════════════════════════════════════════
   스타일
════════════════════════════════════════════ */
const st = {
  root: {
    display: 'flex', flexDirection: 'column', height: '100%',
    background: '#f4f6f9', position: 'relative',
    fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif",
  },
  scrollArea: { flex: 1, overflowY: 'auto', padding: '8px 12px 0', WebkitOverflowScrolling: 'touch' },

  /* 탭 바 */
  tabBar: {
    display: 'flex', background: '#fff', borderBottom: '1px solid #e5e7eb', flexShrink: 0,
  },
  tabBtn: {
    flex: 1, padding: '10px 0', fontSize: 12.5, fontWeight: 600,
    color: '#6b7280', background: 'none', border: 'none',
    borderBottom: '2px solid transparent', cursor: 'pointer',
  },
  tabBtnOn: { color: BRAND, borderBottomColor: BRAND },

  /* KPI 4개 한 줄 (2×2 는 세로로 길어 아래 목록이 가려짐) */
  kpiGrid: { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6, marginBottom: 8 },
  kpiCard: {
    background: '#fff', borderRadius: 10, padding: '8px 6px 6px', minWidth: 0,
    boxShadow: '0 1px 3px rgba(0,0,0,0.06)', position: 'relative',
  },
  kpiAccent: { position: 'absolute', top: 0, left: 0, right: 0, height: 3, borderRadius: '10px 10px 0 0' },
  kpiLabel: { fontSize: 9.5, fontWeight: 600, color: '#9ca3af', marginBottom: 2, display: 'flex', alignItems: 'center', minWidth: 0 },
  kpiLabelText: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  kpiValue: {
    fontSize: 15, fontWeight: 700, color: '#111827', lineHeight: 1.2, letterSpacing: -0.3,
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },
  kpiSub: {
    fontSize: 9, color: '#6b7280', marginTop: 2, lineHeight: 1.3, wordBreak: 'keep-all',
    display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
  },

  /* 섹션 헤더 */
  sectionHeader: {
    display: 'flex', alignItems: 'center', gap: 2,
    fontSize: 13, fontWeight: 700, color: '#111827',
    padding: '6px 2px', marginBottom: 2,
  },

  /* 목록 카드 */
  card: {
    background: '#fff', borderRadius: 12, padding: '10px 12px',
    marginBottom: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  rowTop: { display: 'flex', alignItems: 'center', gap: 6 },
  rank: {
    fontSize: 10, fontWeight: 700, color: '#9ca3af',
    minWidth: 18, textAlign: 'center', flexShrink: 0,
  },
  rowName: {
    flex: 1, fontSize: 12.5, fontWeight: 600, color: '#111827',
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },
  rowAmt: { fontSize: 13, fontWeight: 700, color: '#111827', flexShrink: 0 },
  rowSub: {
    display: 'flex', justifyContent: 'space-between',
    fontSize: 10.5, color: '#9ca3af', marginTop: 3,
  },
  barBg: { height: 4, background: '#f3f4f6', borderRadius: 2, overflow: 'hidden', marginTop: 5 },
  barFill: { height: '100%', borderRadius: 2, transition: 'width .4s ease' },

  /* 고르기 칩 */
  pickRow: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 },
  pick: {
    fontSize: 11.5, fontWeight: 600, color: '#4b5563', background: '#fff',
    border: '1px solid #e5e7eb', borderRadius: 14, padding: '5px 12px', cursor: 'pointer',
  },
  pickOn: { background: BRAND, borderColor: BRAND, color: '#fff' },

  /* 상태 필터 — 분절형(세그먼트) 컨트롤. 분류 칩과 다른 모양이라 한눈에 구분된다 */
  segWrap: {
    display: 'flex', gap: 2, padding: 3, marginBottom: 8,
    background: '#eef1f5', borderRadius: 10,
  },
  seg: {
    flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4,
    padding: '7px 4px', fontSize: 12, fontWeight: 600, color: '#6b7280',
    background: 'transparent', border: 'none', borderRadius: 8, cursor: 'pointer',
  },
  segOn: { background: '#fff', color: '#111827', boxShadow: '0 1px 2px rgba(0,0,0,.12)' },
  segDot: { width: 7, height: 7, borderRadius: '50%', display: 'inline-block', flexShrink: 0 },
  segCnt: { fontSize: 11, fontWeight: 700, color: '#9ca3af' },
  segCntOn: { color: BRAND },

  /* 테이블 현황 — 1열 목록 */
  seatRow: {
    background: '#fff', borderRadius: 10, padding: '10px 12px',
    marginBottom: 6, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  seatRowTop: { display: 'flex', alignItems: 'center', gap: 6 },
  seatName: {
    fontSize: 14, fontWeight: 700, color: '#111827',
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },
  seatBadge: {
    fontSize: 10, fontWeight: 700, padding: '2px 7px',
    borderRadius: 10, borderStyle: 'solid', borderWidth: 1, flexShrink: 0,
  },
  seatAmt: { marginLeft: 'auto', fontSize: 14, fontWeight: 700, color: '#111827', flexShrink: 0 },
  seatFacts: { fontSize: 11, color: '#6b7280', marginTop: 4 },
  seatOrders: { marginTop: 5, paddingTop: 5, borderTop: '1px solid #f1f5f9' },
  seatOrderLine: { display: 'flex', gap: 8, fontSize: 12, color: '#374151', lineHeight: 1.6 },
  seatMemo: { fontSize: 11, color: '#b45309', marginTop: 3, lineHeight: 1.5 },
  /* 빈 메시지 / 로딩 */
  emptyMsg: { textAlign: 'center', padding: 48, color: '#9ca3af', fontSize: 13 },
  loadingOverlay: {
    position: 'absolute', inset: 0, background: 'rgba(255,255,255,0.6)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100,
  },
  spinner: {
    width: 30, height: 30, borderRadius: '50%',
    border: '3px solid #e5e7eb', borderTopColor: BRAND,
    animation: 'spin 0.8s linear infinite',
  },
};

export default RtSalesMixMobile;
