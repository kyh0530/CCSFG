/**
 * 매장 손익 추이 리포트 (ExpensePnlTrend.jsx)
 * 표 형식 [매장 손익계산서](ExpensePnlRtv)의 그림판 — 같은 API(/api/expense-pnl-rtv/pnl)를 그대로 사용
 *
 *   1행: 워터폴(기준월 매출 → 비용 → 이익 흐름)  |  매출 1만원의 행방(100% 막대)
 *   2행: 6개월 금액 추세(매출·영업이익)            |  6개월 비율 추세(영업이익률·주요 비용률)
 *
 * 차트 규칙 (dataviz): 눈금 하나(금액·비율은 차트를 나눔), 분류 색은 분류 순서로 고정(금액 순위와 무관),
 *   8번째 분류부터 '기타'로 묶음, 막대 ≤24px·끝 4px 라운드, 선 2px, 격자 가는 실선, 값은 글자로도 표시.
 *   숫자 상세·엑셀은 표 형식 손익계산서가 담당(표 보기 짝).
 */
import { useState, useCallback, useMemo, useEffect } from 'react';
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, Cell, LabelList, ReferenceLine,
} from 'recharts';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import MonthPicker from './MonthPicker';
import InfoTip from './InfoTip';
import { useAbort } from './fetchUtils';
import { numFmt, fmtMan, fmtPct, shortAmt } from './formatUtils';

const MENU_ID = 'm_expense_pnl_trend';

/* ── 색 (dataviz 기본 팔레트, 흰 카드 위 검증 통과) ── */
const COL = {
  total: '#2a78d6',        // 매출·이익(합계) — 1번 슬롯
  revenueCtx: '#86b6ef',   // 추세 차트의 매출(맥락, 같은 파랑의 옅은 단계)
  nonop: '#c3c2b7',        // 영업외
  other: '#898781',        // 기타(8번째 분류부터)
  grid: '#e1e0d9', axis: '#c3c2b7', muted: '#898781', ink: '#0b0b0b', ink2: '#52514e',
};
const CAT_COLORS = ['#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#4a3aa7', '#e34948'];
const DARK_FILL = new Set(['#2a78d6', '#eb6834', '#008300', '#4a3aa7', '#e34948', '#898781']);  // 흰 글자

const defaultYm = () => {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const ymShort = (ym) => `${Number(ym.slice(4, 6))}월`;
const ymLong = (ym) => `${ym.slice(0, 4)}.${ym.slice(4, 6)}`;
/* 차트 값 표기: 1억↑ 억(소수 1자리) / 1만↑ 만원(쉼표, 축과 같은 표기) / 그 밖은 원 — formatUtils 조합 */
const amtLabel = (v) => {
  const n = Math.abs(Number(v) || 0);
  if (n >= 100000000) return shortAmt(n);
  if (n >= 10000) return fmtMan(n);
  return `${numFmt(n)}원`;
};
const signedAmt = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + amtLabel(v);
const pct = (a, b) => (b ? (a / b) * 100 : null);

const CARD = {
  background: '#fff', border: '1px solid rgba(0,0,0,.04)', borderRadius: 12,
  padding: '12px 14px', boxShadow: '0 1px 3px rgba(0,0,0,.05)', minWidth: 0,
};
const CARD_TITLE = { fontSize: 13, fontWeight: 700, color: '#111827', display: 'flex', alignItems: 'center' };
const EMPTY = { height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: COL.muted };

/* ── 공용 툴팁 ── */
const TipBox = ({ title, rows }) => (
  <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, padding: '8px 10px',
                boxShadow: '0 4px 12px rgba(0,0,0,.08)', fontSize: 12, minWidth: 140 }}>
    <div style={{ fontWeight: 700, marginBottom: 4, color: COL.ink }}>{title}</div>
    {rows.map(r => (
      <div key={r.label} style={{ display: 'flex', alignItems: 'center', gap: 6, color: COL.ink2, lineHeight: '18px' }}>
        {r.color && <span style={{ width: 8, height: 8, borderRadius: 2, background: r.color, flexShrink: 0 }} />}
        <span style={{ flex: 1 }}>{r.label}</span>
        <b style={{ color: COL.ink }}>{r.value}</b>
      </div>
    ))}
  </div>
);

/* 워터폴 가로축: 긴 분류명은 두 줄 (가운뎃점이 있으면 그 뒤에서, 없으면 반으로) */
const WrapTick = ({ x, y, payload }) => {
  const s = String(payload?.value ?? '');
  let parts = [s];
  if (s.length > 4) {
    const dot = s.indexOf('·');
    const cut = dot > 0 ? dot + 1 : Math.ceil(s.length / 2);
    parts = [s.slice(0, cut), s.slice(cut)];
  }
  return (
    <text x={x} y={y + 12} textAnchor="middle" fontSize={11} fill={COL.ink2}>
      {parts.map((t, i) => <tspan key={i} x={x} dy={i ? 13 : 0}>{t}</tspan>)}
    </text>
  );
};

const LegendKey = ({ items }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: 11, color: COL.ink2, marginTop: 4 }}>
    {items.map(it => (
      <span key={it.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
        <span style={it.line
          ? { width: 14, height: 2, borderRadius: 1, background: it.color }
          : { width: 10, height: 10, borderRadius: 3, background: it.color }} />
        {it.label}
      </span>
    ))}
  </div>
);

export default function ExpensePnlTrend({ user, onClose }) {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [ym, setYm] = useState(defaultYm());
  const [mode, setMode] = useState('vat');     // vat=부가세 포함 / sup=공급가 기준
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = useCallback((msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); }, []);
  const [res, setRes] = useState(null);

  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const data = await apiFetch('/api/expense-pnl-rtv/pnl', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
        b_id: filters.b_id || '', ym: ym.replace('-', ''),
      });
      if (!data) return;
      setRes(data);
      setSearched(true);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, ym, apiFetch, showMsg]);

  useEffect(() => {
    if (filters.s_id) doSearch();
  }, [filters.s_id, filters.shop_id, ym]); // eslint-disable-line react-hooks/exhaustive-deps

  const onButton = useCallback((action) => {
    if (action === 'search') doSearch();
    if (action === 'close') onClose?.();
  }, [doSearch, onClose]);

  /* ── 데이터 가공 ── */
  const v = useMemo(() => {
    if (!res) return null;
    const cols = res.cols || [];
    const cur = cols[cols.length - 1];
    const prev = cols[cols.length - 2];
    const yoy = res.yoy;
    const allYms = yoy ? [...cols, yoy] : cols;
    const num = (o, k) => Number(o?.[k]) || 0;
    const rev = Object.fromEntries(allYms.map(k => [k, num(res.revenue?.[k], mode)]));
    const lines = res.lines || [];

    // 비용 분류(매출원가·판관비) — 백엔드 정렬 순서(손익구분 → 분류 순서)로 색 고정, 8번째부터 기타
    const cats = [];
    const catOf = {};
    lines.forEach(ln => {
      if (ln.pnl_st !== 'C' && ln.pnl_st !== 'S') return;
      const key = `${ln.pnl_st}|${ln.group}`;
      if (!catOf[key]) {
        const idx = cats.filter(c => !c.folded).length;
        if (idx < CAT_COLORS.length) {
          const c = { key, label: ln.group, pnl: ln.pnl_st, color: CAT_COLORS[idx], lines: [] };
          cats.push(c);
          catOf[key] = c;
        } else {
          let other = cats.find(c => c.folded);
          if (!other) { other = { key: '__other', label: '기타', pnl: 'S', color: COL.other, lines: [], folded: true }; cats.push(other); }
          catOf[key] = other;
        }
      }
      catOf[key].lines.push(ln);
    });
    const catAmt = (c, k) => c.lines.reduce((s, ln) => s + num(ln[mode], k), 0);
    const sumPnl = (p, k) => lines.filter(ln => ln.pnl_st === p).reduce((s, ln) => s + num(ln[mode], k), 0);

    const at = {};
    allYms.forEach(k => {
      const C = sumPnl('C', k), S = sumPnl('S', k), I = sumPnl('I', k), E = sumPnl('E', k);
      const gross = rev[k] - C;
      const op = gross - S;
      at[k] = { rev: rev[k], C, S, I, E, gross, op, ord: op + I - E };
    });
    return { cols, cur, prev, yoy, rev, cats, catAmt, at };
  }, [res, mode]);

  /* ── 1) 워터폴 ── */
  const waterfall = useMemo(() => {
    if (!v?.cur) return [];
    const k = v.cur;
    const a = v.at[k];
    const out = [];
    let run = 0;
    const total = (name, val) => { out.push({ name, range: [Math.min(0, val), Math.max(0, val)], amt: val, kind: 'total', color: COL.total }); run = val; };
    const step = (name, amt, color, kind) => {
      if (!amt) return;
      const next = run - amt;
      out.push({ name, range: [Math.min(run, next), Math.max(run, next)], amt: -amt, kind, color });
      run = next;
    };
    total('매출', a.rev);
    const costCats = v.cats.filter(c => c.pnl === 'C');
    costCats.forEach(c => step(c.label, v.catAmt(c, k), c.color, 'cost'));
    if (a.C) total('매출총이익', a.gross);
    v.cats.filter(c => c.pnl === 'S').forEach(c => step(c.label, v.catAmt(c, k), c.color, 'cost'));
    total('영업이익', a.op);
    if (a.I || a.E) {
      step('영업외수익', -a.I, COL.nonop, 'nonop');
      step('영업외비용', a.E, COL.nonop, 'nonop');
      total('경상이익', a.ord);
    }
    return out.map(d => ({ ...d, label: d.kind === 'total' ? signedAmt(d.amt).replace('+', '') : signedAmt(d.amt) }));
  }, [v]);

  /* ── 2) 매출 1만원의 행방 ── */
  const per10k = useMemo(() => {
    if (!v?.cur) return null;
    const k = v.cur;
    const a = v.at[k];
    if (a.rev <= 0) return null;
    const seg = [];
    const profit = a.ord;
    if (profit > 0) seg.push({ key: 'profit', label: '남는 돈', color: COL.total, amt: profit });
    v.cats.forEach(c => {
      const amt = v.catAmt(c, k);
      if (amt > 0) seg.push({ key: c.key, label: c.label, color: c.color, amt });
    });
    const nonopNet = a.E - a.I;
    if (nonopNet > 0) seg.push({ key: 'nonop', label: '영업외', color: COL.nonop, amt: nonopNet });
    const base = Math.max(a.rev, seg.reduce((s, x) => s + x.amt, 0));
    // 비교: 지난달·작년 같은 달의 매출 1만원당 남은 돈(경상이익)
    const keep = (m) => (m && m.rev > 0 ? Math.round(m.ord / m.rev * 10000) : null);
    return {
      seg: seg.map(x => ({ ...x, won: Math.round(x.amt / a.rev * 10000), w: x.amt / base * 100 })),
      loss: profit < 0 ? Math.round(-profit / a.rev * 10000) : 0,
      now: Math.round(profit / a.rev * 10000),
      prev: keep(v.prev ? v.at[v.prev] : null),
      yoy: keep(v.yoy ? v.at[v.yoy] : null),
    };
  }, [v]);

  /* ── 3) 6개월 금액 추세 ── */
  const trendAmt = useMemo(() => (v ? v.cols.map(k => ({
    ym: k, name: ymShort(k), rev: v.at[k].rev, op: v.at[k].op,
    opRate: pct(v.at[k].op, v.at[k].rev),
  })) : []), [v]);

  /* ── 4) 6개월 비율 추세: 영업이익률 + 기준월 금액 상위 3개 비용 분류 ── */
  const { trendRate, rateSeries } = useMemo(() => {
    if (!v?.cur) return { trendRate: [], rateSeries: [] };
    const top = [...v.cats]
      .map(c => ({ c, amt: v.catAmt(c, v.cur) }))
      .filter(x => x.amt > 0)
      .sort((x, y) => y.amt - x.amt)
      .slice(0, 3)
      .map(x => x.c);
    const series = [{ key: 'op', label: '영업이익률', color: COL.total },
      ...top.map(c => ({ key: c.key, label: `${c.label} 비율`, color: c.color, cat: c }))];
    const data = v.cols.map(k => {
      const row = { name: ymShort(k), ym: k };
      series.forEach(s => {
        const val = s.key === 'op' ? v.at[k].op : v.catAmt(s.cat, k);
        const p = pct(val, v.at[k].rev);
        row[s.key] = p == null ? null : Math.round(p * 10) / 10;
      });
      return row;
    });
    return { trendRate: data, rateSeries: series };
  }, [v]);

  /* ── 0) 주요 비율 (매출 대비 %): 원가율 · 금액 큰 판관비 분류 3개 · 판관비율 · 영업이익률 (· 경상이익률) ──
     cost=true 는 오르면 나쁨(빨강 ▲), 이익률은 오르면 좋음(초록 ▲) */
  const ratioTiles = useMemo(() => {
    if (!v?.cur) return [];
    const k = v.cur;
    const a0 = v.at[k];
    const p0 = v.prev ? v.at[v.prev] : null;
    const rate = (val, m) => (m && m.rev > 0 ? val / m.rev * 100 : null);
    const tiles = [];
    const cCats = v.cats.filter(c => c.pnl === 'C');
    if (a0.C || cCats.length) {
      tiles.push({ key: 'cogs', label: '원가율', amt: a0.C, now: rate(a0.C, a0), prev: rate(p0?.C, p0),
                   color: cCats[0]?.color || CAT_COLORS[0], cost: true,
                   tip: '[원가율]\n매출원가 ÷ 매출 × 100\n손익 구분이 **매출원가**인 분류(기본: 매입) 합계' });
    }
    [...v.cats.filter(c => c.pnl === 'S')]
      .map(c => ({ c, amt: v.catAmt(c, k) }))
      .filter(x => x.amt > 0)
      .sort((x1, x2) => x2.amt - x1.amt)
      .slice(0, 3)
      .forEach(({ c, amt }) => tiles.push({
        key: c.key, label: `${c.label} 비율`, amt, now: rate(amt, a0),
        prev: p0 ? rate(v.catAmt(c, v.prev), p0) : null, color: c.color, cost: true,
        tip: `[${c.label} 비율]\n${c.label} ÷ 매출 × 100\n기준월 금액이 큰 판관비 분류 3개를 보여줍니다.`,
      }));
    tiles.push({ key: 'sga', label: '판관비율', amt: a0.S, now: rate(a0.S, a0), prev: rate(p0?.S, p0),
                 color: COL.other, cost: true, tip: '[판관비율]\n판매비와관리비 합계 ÷ 매출 × 100' });
    tiles.push({ key: 'op', label: '영업이익률', amt: a0.op, now: rate(a0.op, a0), prev: rate(p0?.op, p0),
                 color: COL.total, cost: false, tip: '[영업이익률]\n(매출 − 매출원가 − 판관비) ÷ 매출 × 100' });
    if (a0.I || a0.E) {
      tiles.push({ key: 'ord', label: '경상이익률', amt: a0.ord, now: rate(a0.ord, a0), prev: rate(p0?.ord, p0),
                   color: COL.total, cost: false, tip: '[경상이익률]\n(영업이익 + 영업외수익 − 영업외비용) ÷ 매출 × 100' });
    }
    return tiles;
  }, [v]);

  const cur = v?.cur;
  const a = cur ? v.at[cur] : null;
  const p = v?.prev ? v.at[v.prev] : null;
  const y = v?.yoy ? v.at[v.yoy] : null;
  const hasData = !!a && (a.rev || a.C || a.S);

  /* 선택 라벨: 금액 추세는 기준월 막대에만 값 표시 */
  const lastIdx = trendAmt.length - 1;
  const lastLabel = (props) => {
    const { x, y: yy, width, value, index } = props;
    if (index !== lastIdx || value == null) return null;
    return (
      <text x={x + width / 2} y={value >= 0 ? yy - 5 : yy + 14} textAnchor="middle" fontSize={11} fill={COL.ink}>
        {(value < 0 ? '−' : '') + amtLabel(value)}
      </text>
    );
  };
  /* 비율 추세: 선 끝(기준월)에만 값 표시 */
  const endLabel = () => (props) => {
    const { x, y: yy, index, value } = props;
    if (index !== trendRate.length - 1 || value == null) return null;
    return <text x={x + 8} y={yy + 4} fontSize={11} fill={COL.ink2}>{value.toFixed(1)}%</text>;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative', background: '#fff' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: false, save: false, close: true }}
          onButton={onButton}
        >
          <MonthPicker value={ym} onChange={setYm} label="기준월" />
          <div className="toolbar-radio-group">
            <label><input type="radio" checked={mode === 'vat'} onChange={() => setMode('vat')} /><span>부가세 포함</span></label>
            <label><input type="radio" checked={mode === 'sup'} onChange={() => setMode('sup')} /><span>공급가 기준</span></label>
          </div>
        </PageToolbar>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '6px 16px', background: '#f3f4f6' }}>
        {/* 타이틀 */}
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between',
                      paddingBottom: 3, borderBottom: '1px solid #e5e7eb', marginBottom: 6 }}>
          <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: -0.5, color: '#111827',
                        display: 'flex', alignItems: 'center', gap: 6 }}>
            📈 매장 손익 추이 리포트
            <InfoTip text={'[매장 손익 추이 리포트]\n**매출**(POS 순매출)과 **입출금 내역**으로 만든 손익을 그림으로 봅니다.\n'
              + '[항목 위치]\n[입출금 계정 등록] 분류의 **손익 구분**(매출원가·판관비·영업외)\n'
              + '[귀속월]\n입출금 내역은 **입력한 날짜의 달**에 들어갑니다\n'
              + '[숫자 상세]\n{#60a5fa}[매장 손익계산서]{/}에서 표·엑셀로 확인'} />
            <span style={{ fontSize: 12, fontWeight: 400, color: '#9ca3af', marginLeft: 8, letterSpacing: 0 }}>Store P&amp;L Trend</span>
          </div>
          {cur && (
            <span style={{ fontSize: 11, color: '#6b7280' }}>
              기준월 {ymLong(cur)} · {mode === 'vat' ? '부가세 포함' : '공급가 기준'}
            </span>
          )}
        </div>

        {!searched ? (
          <div style={{ ...CARD, ...EMPTY }}>브랜드·매장과 기준월을 선택하면 손익이 표시됩니다.</div>
        ) : !hasData ? (
          <div style={{ ...CARD, ...EMPTY }}>{ymLong(cur || ym.replace('-', ''))} 매출과 입출금 내역이 없습니다.</div>
        ) : (
          <>
            {/* ── 주요 비율 ── */}
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${ratioTiles.length}, minmax(0, 1fr))`, gap: 10, marginBottom: 8 }}>
              {ratioTiles.map(t => {
                const d = t.now != null && t.prev != null ? t.now - t.prev : null;
                const flat = d != null && Math.abs(d) < 0.05;
                const bad = d != null && !flat && (t.cost ? d > 0 : d < 0);
                return (
                  <div key={t.key} style={{ background: '#fff', border: '1px solid rgba(0,0,0,.04)', borderRadius: 12,
                                            padding: '13px 12px 11px', boxShadow: '0 1px 3px rgba(0,0,0,.05)',
                                            position: 'relative', overflow: 'visible', minWidth: 0 }}>
                    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3,
                                  borderRadius: '12px 12px 0 0', background: t.color }} />
                    <div style={{ fontSize: 10, color: '#9ca3af', fontWeight: 500, marginBottom: 3,
                                  display: 'flex', alignItems: 'center', whiteSpace: 'nowrap' }}>
                      {t.label} <InfoTip text={t.tip} />
                    </div>
                    <div style={{ fontFamily: "'DM Sans','Noto Sans KR',sans-serif", fontSize: 20, fontWeight: 700,
                                  letterSpacing: -0.5, lineHeight: 1,
                                  color: !t.cost && (t.now || 0) < 0 ? '#d03b3b' : '#111827' }}>
                      {t.now == null ? '-' : fmtPct(t.now)}
                    </div>
                    <div style={{ fontSize: 10, marginTop: 3, fontWeight: 500, color: '#4b5563', whiteSpace: 'nowrap',
                                  overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {signedAmt(t.amt).replace('+', '')}
                      {d != null && (
                        <span style={{ marginLeft: 6, color: flat ? '#6b7280' : bad ? '#d03b3b' : '#006300' }}>
                          전월 {flat ? '같음' : `${d > 0 ? '▲' : '▼'}${Math.abs(d).toFixed(1)}%p`}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* ── 1행 ── */}
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)', gap: 10, marginBottom: 10 }}>
              {/* 워터폴 */}
              <div style={CARD}>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div style={CARD_TITLE}>
                    {ymLong(cur)} 손익 흐름
                    <InfoTip text={'[손익 흐름 (워터폴)]\n**매출**에서 비용이 한 칸씩 빠지고 남는 **이익**을 보여줍니다.\n'
                      + '{#60a5fa}파랑{/} 매출·이익 합계 / 색 막대 = 분류별 비용 / 회색 = 영업외\n'
                      + '막대에 마우스를 올리면 금액과 매출 대비 비율이 나옵니다.'} />
                  </div>
                  <div style={{ fontSize: 12, color: COL.ink2 }}>
                    매출 <b style={{ color: COL.ink }}>{fmtMan(a.rev)}</b>
                    <span style={{ margin: '0 6px', color: '#d1d5db' }}>|</span>
                    영업이익 <b style={{ color: a.op < 0 ? '#d03b3b' : COL.ink }}>{fmtMan(a.op)}</b>
                    {a.rev ? <span style={{ color: COL.muted }}> ({fmtPct(pct(a.op, a.rev))})</span> : null}
                    {p && <><span style={{ margin: '0 6px', color: '#d1d5db' }}>|</span>전월 대비 <b style={{ color: COL.ink }}>{signedAmt(a.op - p.op)}</b></>}
                  </div>
                </div>
                <div style={{ height: 270, marginTop: 6 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={waterfall} margin={{ top: 20, right: 8, left: 4, bottom: 4 }}>
                      <CartesianGrid vertical={false} stroke={COL.grid} />
                      <XAxis dataKey="name" interval={0} tickLine={false} axisLine={{ stroke: COL.axis }}
                             height={36} tick={<WrapTick />} />
                      <YAxis tickFormatter={fmtMan} tickLine={false} axisLine={false} width={64}
                             tick={{ fontSize: 11, fill: COL.muted }} />
                      <ReferenceLine y={0} stroke={COL.axis} />
                      <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const d = payload[0].payload;
                          return <TipBox title={d.name} rows={[
                            { label: d.kind === 'total' ? '금액' : (d.amt < 0 ? '비용' : '증가'), value: `${numFmt(Math.abs(d.amt))}원`, color: d.color },
                            ...(a.rev ? [{ label: '매출 대비', value: fmtPct(Math.abs(d.amt) / a.rev * 100) }] : []),
                          ]} />;
                        }} />
                      <Bar dataKey="range" maxBarSize={24} radius={[4, 4, 4, 4]} isAnimationActive={false}>
                        {waterfall.map((d, i) => <Cell key={i} fill={d.color} />)}
                        <LabelList dataKey="label" position="top" fontSize={11} fill={COL.ink} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <LegendKey items={[
                  { label: '매출·이익', color: COL.total },
                  { label: '비용(분류별 색)', color: CAT_COLORS[0] },
                  ...(a.I || a.E ? [{ label: '영업외', color: COL.nonop }] : []),
                ]} />
              </div>

              {/* 매출 1만원의 행방 */}
              <div style={CARD}>
                <div style={CARD_TITLE}>
                  매출 1만원의 행방
                  <InfoTip text={'[매출 1만원의 행방]\n매출 **1만 원**이 어디로 나갔는지 원 단위로 나눠 봅니다.\n'
                    + '{#60a5fa}남는 돈{/} = 경상이익(영업이익 + 영업외수익 − 영업외비용)\n'
                    + '{#f87171}적자{/}면 비용이 매출보다 많아 1만 원을 넘깁니다.'} />
                </div>
                {!per10k ? (
                  <div style={EMPTY}>기준월 매출이 없습니다.</div>
                ) : (
                  <>
                    <div style={{ fontSize: 12, color: COL.ink2, margin: '10px 0 6px' }}>
                      {per10k.loss
                        ? <>매출 1만원당 <b style={{ color: '#d03b3b' }}>{numFmt(per10k.loss)}원 적자</b></>
                        : <>매출 1만원당 <b style={{ color: COL.ink, fontSize: 16 }}>{numFmt(per10k.seg.find(s => s.key === 'profit')?.won || 0)}원</b> 남음</>}
                    </div>
                    <div style={{ display: 'flex', gap: 2, height: 30, borderRadius: 6, overflow: 'hidden' }}>
                      {per10k.seg.map(s => (
                        <div key={s.key} title={`${s.label} ${numFmt(s.won)}원`}
                          style={{ width: `${s.w}%`, background: s.color, display: 'flex', alignItems: 'center',
                                   justifyContent: 'center', fontSize: 11, fontWeight: 700,
                                   color: DARK_FILL.has(s.color) ? '#fff' : COL.ink, whiteSpace: 'nowrap' }}>
                          {s.w >= 12 ? numFmt(s.won) : ''}
                        </div>
                      ))}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 14, rowGap: 5, marginTop: 12 }}>
                      {[...per10k.seg].sort((s1, s2) => (s1.key === 'profit' ? -1 : s2.key === 'profit' ? 1 : s2.won - s1.won)).map(s => (
                        <div key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, minWidth: 0 }}>
                          <span style={{ width: 10, height: 10, borderRadius: 3, background: s.color, flexShrink: 0 }} />
                          <span style={{ color: COL.ink2, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.label}</span>
                          <b style={{ color: COL.ink, fontVariantNumeric: 'tabular-nums' }}>{numFmt(s.won)}원</b>
                          <span style={{ color: COL.muted, fontSize: 11, width: 42, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                            {fmtPct(s.won / 100)}
                          </span>
                        </div>
                      ))}
                    </div>
                    {(per10k.prev != null || per10k.yoy != null) && (
                      <div style={{ marginTop: 14, paddingTop: 10, borderTop: '1px solid #f3f4f6',
                                    display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 12, color: COL.ink2 }}>
                        {[['지난달', per10k.prev], ['작년 같은 달', per10k.yoy]].filter(([, w]) => w != null).map(([lb, w]) => {
                          const d = per10k.now - w;
                          return (
                            <span key={lb}>
                              {lb} <b style={{ color: COL.ink }}>{w >= 0 ? `${numFmt(w)}원 남음` : `${numFmt(-w)}원 적자`}</b>
                              {d !== 0 && (
                                <span style={{ marginLeft: 6, fontWeight: 600, color: d > 0 ? '#006300' : '#d03b3b' }}>
                                  {d > 0 ? '▲' : '▼'} {numFmt(Math.abs(d))}원 {d > 0 ? '증가' : '감소'}
                                </span>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* ── 2행 ── */}
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 10, marginBottom: 10 }}>
              {/* 금액 추세 */}
              <div style={CARD}>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div style={CARD_TITLE}>
                    6개월 매출·영업이익
                    <InfoTip text={'[6개월 매출·영업이익]\n기준월 포함 최근 6개월. 기준월 막대에만 값을 표시합니다.\n'
                      + '[전년 동월]\n기준월과 1년 전 같은 달 비교'} />
                  </div>
                  {y && (
                    <div style={{ fontSize: 12, color: COL.ink2 }}>
                      전년 동월 대비 매출 <b style={{ color: COL.ink }}>{y.rev ? fmtPct((a.rev - y.rev) / y.rev * 100) : '-'}</b>
                      <span style={{ margin: '0 6px', color: '#d1d5db' }}>|</span>
                      영업이익 <b style={{ color: COL.ink }}>{signedAmt(a.op - y.op)}</b>
                    </div>
                  )}
                </div>
                <div style={{ height: 230, marginTop: 6 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trendAmt} barGap={2} margin={{ top: 20, right: 8, left: 4, bottom: 4 }}>
                      <CartesianGrid vertical={false} stroke={COL.grid} />
                      <XAxis dataKey="name" tickLine={false} axisLine={{ stroke: COL.axis }} tick={{ fontSize: 11, fill: COL.ink2 }} />
                      <YAxis tickFormatter={fmtMan} tickLine={false} axisLine={false} width={64} tick={{ fontSize: 11, fill: COL.muted }} />
                      <ReferenceLine y={0} stroke={COL.axis} />
                      <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const d = payload[0].payload;
                          return <TipBox title={ymLong(d.ym)} rows={[
                            { label: '매출', value: `${numFmt(d.rev)}원`, color: COL.revenueCtx },
                            { label: '영업이익', value: `${numFmt(d.op)}원`, color: COL.total },
                            { label: '영업이익률', value: d.opRate == null ? '-' : fmtPct(d.opRate) },
                          ]} />;
                        }} />
                      <Bar dataKey="rev" fill={COL.revenueCtx} maxBarSize={20} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                        <LabelList dataKey="rev" content={lastLabel} />
                      </Bar>
                      <Bar dataKey="op" fill={COL.total} maxBarSize={20} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                        <LabelList dataKey="op" content={lastLabel} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <LegendKey items={[{ label: '매출', color: COL.revenueCtx }, { label: '영업이익', color: COL.total }]} />
              </div>

              {/* 비율 추세 */}
              <div style={CARD}>
                <div style={CARD_TITLE}>
                  6개월 이익률·비용률
                  <InfoTip text={'[6개월 이익률·비용률]\n매출 대비 비율(%) 추이. **영업이익률**과 기준월 금액이 큰 비용 분류 **3개**를 보여줍니다.\n'
                    + '비용률이 오르면 같은 매출에서 그 비용이 더 많이 나간 것입니다.'} />
                </div>
                <div style={{ height: 230, marginTop: 6 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trendRate} margin={{ top: 16, right: 44, left: 4, bottom: 4 }}>
                      <CartesianGrid vertical={false} stroke={COL.grid} />
                      <XAxis dataKey="name" tickLine={false} axisLine={{ stroke: COL.axis }} tick={{ fontSize: 11, fill: COL.ink2 }} />
                      <YAxis tickFormatter={t => `${t}%`} tickLine={false} axisLine={false} width={44} tick={{ fontSize: 11, fill: COL.muted }} />
                      <ReferenceLine y={0} stroke={COL.axis} />
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const d = payload[0].payload;
                          return <TipBox title={ymLong(d.ym)} rows={rateSeries.map(s => ({
                            label: s.label, color: s.color, value: d[s.key] == null ? '-' : fmtPct(d[s.key]),
                          }))} />;
                        }} />
                      {rateSeries.map(s => (
                        <Line key={s.key} type="monotone" dataKey={s.key} stroke={s.color} strokeWidth={2}
                          strokeLinecap="round" strokeLinejoin="round" connectNulls isAnimationActive={false}
                          dot={{ r: 4, fill: s.color, stroke: '#fff', strokeWidth: 2 }}
                          activeDot={{ r: 5, fill: s.color, stroke: '#fff', strokeWidth: 2 }}>
                          <LabelList dataKey={s.key} content={endLabel()} />
                        </Line>
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <LegendKey items={rateSeries.map(s => ({ label: s.label, color: s.color, line: true }))} />
              </div>
            </div>

            <div style={{ fontSize: 11, color: COL.muted, padding: '0 2px 12px' }}>
              숫자 상세와 엑셀 내려받기는 [매장 손익계산서]에서 확인하세요.
            </div>
          </>
        )}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
}
