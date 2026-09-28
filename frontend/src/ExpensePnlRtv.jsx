/**
 * 매장 손익계산서 (ExpensePnlRtv.jsx)
 *
 * 매출액 = POS 마감 순매출(할인 차감), 비용·수익 = 경상비 내역을 분류의 [손익 구분]으로 집계
 *   매출액 − 매출원가 = 매출총이익 − 판관비 = 영업이익 + 영업외수익 − 영업외비용 = 경상이익
 *   손익 제외(준비금 등)는 맨 아래 참고로만 표시
 * 기준월 포함 최근 6개월 + 전월 대비 + 매출 대비 비율 + 전년 동월
 * 부가세 포함 / 공급가 기준 전환 (공급가 = 매출 − 부가세, 경상비는 공급가 칸)
 * 백엔드: /api/expense-pnl-rtv/pnl
 */
import { useState, useCallback, useMemo, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import MonthPicker from './MonthPicker';
import InfoTip from './InfoTip';
import { useAbort } from './fetchUtils';
import { numFmt, fmtPct } from './formatUtils';

const MENU_ID = 'm_expense_pnl_rtv';

const SECTIONS = [
  { pnl: 'C', label: '매출원가' },
  { pnl: 'S', label: '판매비와관리비' },
  { pnl: 'I', label: '영업외수익' },
  { pnl: 'E', label: '영업외비용' },
];

/** 기본 기준월 = 지난달 (1일로 만든 뒤 빼서 31일 → 2월 같은 월말 넘침 방지) */
const defaultYm = () => {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const ymLabel = (ym) => `${ym.slice(2, 4)}.${ym.slice(4, 6)}`;
const signed = (v) => (v == null || v === '' ? '' : (v > 0 ? '+' : '') + numFmt(v));

/* 행 종류별 스타일: section(구분 합계) / total(이익) / group(분류) / item(계정) / note(참고) */
const LABEL_STYLE = {
  section: { fontWeight: 700 },
  total:   { fontWeight: 800, color: '#1d4ed8' },
  group:   { fontWeight: 600, paddingLeft: 22 },
  item:    { color: '#4b5563', paddingLeft: 38 },
  note:    { color: '#6b7280', fontStyle: 'italic' },
};

const kpiCard = {
  background: '#fff', border: '1px solid #e5e7eb', borderRadius: 10,
  padding: '10px 12px', position: 'relative', overflow: 'visible',
};
const kpiBar = (color) => ({
  position: 'absolute', top: 0, left: 0, right: 0, height: 3, borderRadius: '10px 10px 0 0', background: color,
});

export default function ExpensePnlRtv({ user, onClose }) {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [ym, setYm] = useState(defaultYm());        // yyyy-MM
  const [mode, setMode] = useState('vat');           // vat=부가세 포함 / sup=공급가 기준
  const [detail, setDetail] = useState(true);        // 계정 상세 펼침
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

  const cols = res?.cols || [];
  const cur = cols[cols.length - 1];
  const prev = cols[cols.length - 2];
  const yoy = res?.yoy;
  const allYms = useMemo(() => (yoy ? [...cols, yoy] : cols), [cols, yoy]);

  /* ── 손익계산서 행 구성 ── */
  const { rows, kpi } = useMemo(() => {
    if (!res) return { rows: [], kpi: null };
    const pick = (obj, k) => Number(obj?.[k]) || 0;
    const valsOf = (fn) => Object.fromEntries(allYms.map(k => [k, fn(k)]));
    const lines = res.lines || [];

    const revenue = valsOf(k => pick(res.revenue?.[k], mode));
    const sumOf = (list) => valsOf(k => list.reduce((s, ln) => s + pick(ln[mode], k), 0));

    const out = [];
    const push = (kind, label, vals, extra = {}) => {
      const row = { _kind: kind, _isSubtotal: kind === 'section' || kind === 'total', label, ...extra };
      allYms.forEach(k => { row[k] = vals[k]; });
      row.mom = cur && prev ? (vals[cur] || 0) - (vals[prev] || 0) : null;
      row.ratio = cur && revenue[cur] ? (vals[cur] || 0) / revenue[cur] * 100 : null;
      out.push(row);
      return row;
    };
    const pushDetail = (list) => {
      const groups = [];
      list.forEach(ln => {
        let g = groups.find(x => x.name === ln.group);
        if (!g) { g = { name: ln.group, items: [] }; groups.push(g); }
        g.items.push(ln);
      });
      groups.forEach(g => {
        push('group', g.name, sumOf(g.items));
        if (detail) g.items.forEach(ln => push('item', ln.name, sumOf([ln])));
      });
    };

    const secVals = {};
    push('section', '매출액', revenue);
    SECTIONS.forEach(sec => {
      const list = lines.filter(ln => ln.pnl_st === sec.pnl);
      secVals[sec.pnl] = sumOf(list);
      if (sec.pnl === 'S') {
        // 매출총이익은 판관비 앞에
        push('total', '매출총이익', valsOf(k => revenue[k] - secVals.C[k]));
      }
      if (sec.pnl === 'I') {
        push('total', '영업이익', valsOf(k => revenue[k] - secVals.C[k] - secVals.S[k]));
      }
      push('section', sec.label, secVals[sec.pnl]);
      pushDetail(list);
    });
    const ordinary = valsOf(k => revenue[k] - secVals.C[k] - secVals.S[k] + secVals.I[k] - secVals.E[k]);
    push('total', '경상이익', ordinary);

    const excluded = lines.filter(ln => ln.pnl_st === 'X');
    if (excluded.length) {
      const exRow = push('note', '(참고) 손익 제외 입출금', sumOf(excluded));
      exRow.ratio = null;
      exRow._isSubtotal = true;
      pushDetail(excluded);
    }

    const op = valsOf(k => revenue[k] - secVals.C[k] - secVals.S[k]);
    const r = revenue[cur] || 0;
    return {
      rows: out,
      kpi: cur ? {
        revenue: r,
        cogs: secVals.C[cur], cogsRate: r ? secVals.C[cur] / r * 100 : 0,
        sga: secVals.S[cur], sgaRate: r ? secVals.S[cur] / r * 100 : 0,
        op: op[cur], opRate: r ? op[cur] / r * 100 : 0,
        opMom: prev ? op[cur] - op[prev] : 0,
        ordinary: ordinary[cur],
      } : null,
    };
  }, [res, mode, detail, allYms, cur, prev]);

  /* ── 컬럼 ── */
  const columns = useMemo(() => {
    const redIfNeg = (key) => (row) => ({
      ...(row?._kind === 'total' ? { fontWeight: 800 } : row?._kind === 'section' ? { fontWeight: 700 } : {}),
      ...((Number(row?.[key]) || 0) < 0 ? { color: '#dc2626' } : {}),
    });
    const c = [
      { key: 'label', label: '항목', width: 190, cellStyle: row => LABEL_STYLE[row?._kind] || {} },
      ...cols.map(k => ({
        key: k, label: k === cur ? `${ymLabel(k)} (기준)` : ymLabel(k), width: 105, type: 'num',
        cellStyle: redIfNeg(k),
      })),
      { key: 'mom', label: '전월 대비', width: 100, align: 'right', format: v => signed(v),
        cellStyle: redIfNeg('mom'),
        headerTip: '[전월 대비]\n기준월 금액 − 전월 금액' },
      { key: 'ratio', label: '매출 대비', width: 75, align: 'right',
        format: v => (v == null ? '' : fmtPct(v)),
        headerTip: '[매출 대비]\n기준월 금액 ÷ 기준월 매출액 × 100\n영업이익 행은 **영업이익률**' },
    ];
    if (yoy) {
      c.push({ key: yoy, label: `전년 ${ymLabel(yoy)}`, width: 105, type: 'num', cellStyle: redIfNeg(yoy) });
    }
    return c;
  }, [cols, cur, yoy]);

  const rowClassName = useCallback((row) => (row?._isSubtotal ? 'subtotal-row' : ''), []);

  const onButton = useCallback((action) => {
    if (action === 'search') doSearch();
    if (action === 'close') onClose?.();
  }, [doSearch, onClose]);

  const KPIS = kpi ? [
    { label: '매출액', value: numFmt(kpi.revenue), sub: `${ymLabel(cur)} POS 순매출`, color: '#2563eb',
      tip: '[매출액]\nPOS 마감 **순매출**(할인 차감)\n공급가 기준이면 부가세를 뺀 금액' },
    { label: '매출원가', value: numFmt(kpi.cogs), sub: `원가율 ${fmtPct(kpi.cogsRate)}`, color: '#f59e0b',
      tip: "[매출원가]\n입출금 내역 중 분류의 손익 구분이 **매출원가**인 계정 합계\n{#fbbf24}입고 등록 금액은 아직 반영되지 않습니다{/}" },
    { label: '판관비', value: numFmt(kpi.sga), sub: `매출 대비 ${fmtPct(kpi.sgaRate)}`, color: '#8b5cf6',
      tip: '[판매비와관리비]\n손익 구분이 **판관비**인 계정 합계\n손익 구분이 비어 있는 분류의 지출 계정도 여기에 들어갑니다' },
    { label: '영업이익', value: numFmt(kpi.op), sub: `이익률 ${fmtPct(kpi.opRate)}`,
      color: kpi.op >= 0 ? '#10b981' : '#ef4444', valueColor: kpi.op >= 0 ? '#111827' : '#dc2626',
      tip: '[영업이익]\n매출액 − 매출원가 − 판관비' },
    { label: '전월 대비 영업이익', value: signed(kpi.opMom), sub: `경상이익 ${numFmt(kpi.ordinary)}`,
      color: '#6b7280', valueColor: kpi.opMom >= 0 ? '#059669' : '#dc2626',
      tip: '[전월 대비]\n기준월 영업이익 − 전월 영업이익\n[경상이익]\n영업이익 + 영업외수익 − 영업외비용' },
  ] : [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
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
          <div className="toolbar-radio-group">
            <label><input type="checkbox" checked={detail} onChange={e => setDetail(e.target.checked)} /><span>계정 상세</span></label>
          </div>
        </PageToolbar>
      </div>

      {/* KPI */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8, padding: '8px 12px',
                    background: '#f3f4f6', borderBottom: '1px solid #e5e7eb' }}>
        {KPIS.map(k => (
          <div key={k.label} style={kpiCard}>
            <div style={kpiBar(k.color)} />
            <div style={{ fontSize: 10, color: '#9ca3af', fontWeight: 500, display: 'flex', alignItems: 'center' }}>
              {k.label} <InfoTip text={k.tip} />
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, marginTop: 2, color: k.valueColor || '#111827' }}>{k.value}</div>
            <div style={{ fontSize: 10, color: '#4b5563', marginTop: 2 }}>{k.sub}</div>
          </div>
        ))}
        {!KPIS.length && (
          <div style={{ gridColumn: '1 / -1', fontSize: 12, color: '#9ca3af', padding: '10px 4px' }}>
            브랜드·매장과 기준월을 선택하면 손익이 표시됩니다.
          </div>
        )}
      </div>

      {/* 안내 */}
      <div style={{ padding: '6px 14px', fontSize: 11, color: '#6b7280', background: '#fff', borderBottom: '1px solid #f3f4f6' }}>
        입출금 내역은 <b>입력한 날짜의 달</b> 손익에 들어갑니다. 항목 위치는 [입출금 계정 등록] 분류의 <b>손익 구분</b>으로 정해집니다.
        {/* 공급가 기준 = 내역의 공급가(epse_amt). webCC 입력분은 증빙과 관계없이 합계 ÷ 1.1 로 나뉘어 있고,
            POS(PB) 입력분은 영수증이면 부가세 0 이라 공급가 = 입력 금액이다. */}
        {mode === 'sup' && ' 공급가 기준에서는 각 내역의 공급가 칸 금액으로 계산합니다. POS에서 부가세 없이 입력한 내역은 입력 금액 그대로 들어갑니다.'}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID} gridId="dw_1" columns={columns} data={rows}
          showFooter={false} rowClassName={rowClassName}
          excelName="매장손익계산서"
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
}
