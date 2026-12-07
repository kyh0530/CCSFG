/**
 * MenuMatrix.jsx – 상품 성적표 (메뉴 엔지니어링 4분면) — 상품 분석 화면의 마지막 탭  [CCSFG 2026-12-07 사용자 요청, PB 없음]
 *
 *  잘 팔리는지(판매 비중) × 세로 기준으로 상품을 4칸에 나눈다. 세로 기준은 둘 중 하나:
 *    [1개당 남는 돈] = 공급가 단가 − 원가 (원가가 있는 상품만) — 메뉴 엔지니어링 본래 방식
 *    [1개 판매가]   = 공급가 단가 (전 상품) — 원가를 등록하지 않은 본사도 쓸 수 있게 (신화푸드 2026-12 기준 원가 0건)
 *  처음 기준: 원가 등록률 50% 이상이면 남는 돈, 아니면 판매가
 *  그림(점 하나 = 상품, 마우스 올리면 상세) + 칸 카드(누르면 표 거르기) + 표(엑셀 가능)
 *  API: GET /api/gd-matrix (menu_matrix_router.py · menu_matrix_db.py) — 조회는 SttBsnGd 의 [조회]
 *  색: dataviz 기본 범주색 1~4 (색각 점검 통과, 대비 경고 → 이름 표시·표로 보완)
 * Props: data ({ rows, summary } | undefined), excelName
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ResponsiveContainer, ScatterChart, Scatter, XAxis, YAxis, ZAxis, CartesianGrid, Tooltip, ReferenceLine } from 'recharts';
import DataGrid from './DataGrid';
import InfoTip from './InfoTip';
import { numFmt } from './formatUtils';

const pct = (v) => (v === null || v === undefined || v === '' ? '' : Number(v).toFixed(Number(v) < 1 ? 2 : 1));

const COLOR = { star: '#257de0', horse: '#f47230', puzzle: '#00b894', dog: '#f2a600' };
const QUADS = {
  margin: [
    { key: 'star', icon: '⭐', label: '효자 메뉴', desc: '잘 팔리고 많이 남음 — 지금처럼 잘 보이게' },
    { key: 'horse', icon: '🐴', label: '박리다매', desc: '잘 팔리는데 적게 남음 — 원가·가격 점검' },
    { key: 'puzzle', icon: '🧩', label: '숨은 보석', desc: '많이 남는데 덜 팔림 — 메뉴판 위치·추천' },
    { key: 'dog', icon: '💤', label: '비인기 메뉴', desc: '덜 팔리고 적게 남음 — 구성·가격을 살펴보기' },   // 2026-12-07 사용자: '다시 보기'·돋보기 → 덜 자극적이고 알기 쉽게
  ],
  price: [
    { key: 'star', icon: '⭐', label: '대표 메뉴', desc: '잘 팔리고 단가도 높음 — 매출의 중심' },
    { key: 'horse', icon: '🐴', label: '인기 메뉴', desc: '잘 팔리는데 단가 낮음 — 곁들임·세트로 단가 올리기' },
    { key: 'puzzle', icon: '🧩', label: '고가 메뉴', desc: '단가 높은데 덜 팔림 — 추천·메뉴판 위치' },
    { key: 'dog', icon: '💤', label: '비인기 메뉴', desc: '덜 팔리고 단가 낮음 — 구성·가격을 살펴보기' },
  ],
};

const TIP = `[상품 성적표]
상품마다 **잘 팔리는지**(가로)와 세로 기준을 함께 봅니다.
· 잘 팔림 = 판매 비중이 (100% ÷ 상품 수) × 70% 이상
[세로 기준]
· **1개당 남는 돈** = 1개 판매가(부가세 뺀 금액) − 원가. 평균 이상이면 '많이 남음'
   원가 = [상품 원가] 매출정산 값, 없으면 상품에 등록한 원가. {#fbbf24}원가 없는 상품은 빠집니다.{/}
· **1개 판매가** = 부가세 뺀 1개 값. 평균 이상이면 '단가 높음' (원가 없이 전 상품)
처음에는 원가 등록률이 50% 넘으면 남는 돈, 아니면 판매가로 보여 줍니다.`;

const Tip = ({ active, payload, mode, qmap }) => {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  const qk = mode === 'margin' ? r.quad : r.quad_p;
  const q = qmap[qk];
  return (
    <div className="mx-tip">
      <div className="mx-tip-nm">{r.gd_nm}</div>
      <div><span className="mx-dot" style={{ background: COLOR[qk] }} />{q.icon} {q.label}</div>
      <div>판매 {numFmt(r.qty)}개 · 비중 {mode === 'margin' ? r.mix : r.mix_p}%</div>
      {mode === 'margin'
        ? <div>1개 {numFmt(r.price)}원 − 원가 {numFmt(r.cost)}원 = <b>{numFmt(r.margin)}원</b></div>
        : <div>1개 판매가 <b>{numFmt(r.price)}원</b> (부가세 뺀)</div>}
    </div>
  );
};

const MenuMatrix = ({ data, excelName = '상품성적표' }) => {
  const [pick, setPick] = useState('');
  const [mode, setMode] = useState('price');
  const rows = data?.rows || [];
  const sm = data?.summary || {};
  useEffect(() => { setMode((sm.cost_rate || 0) >= 50 ? 'margin' : 'price'); setPick(''); }, [data]);   // eslint-disable-line react-hooks/exhaustive-deps

  const quads = QUADS[mode];
  const qmap = useMemo(() => Object.fromEntries(quads.map((q) => [q.key, q])), [quads]);
  const qOf = (r) => (mode === 'margin' ? r.quad : r.quad_p);
  const cnt = (k) => (mode === 'margin' ? sm[k] : sm[`p_${k}`]) || 0;
  const xKey = mode === 'margin' ? 'mix' : 'mix_p';
  const yKey = mode === 'margin' ? 'margin' : 'price';
  const xLine = mode === 'margin' ? sm.pop_line : sm.pop_line_p;
  const yLine = mode === 'margin' ? sm.avg_margin : sm.avg_price;
  const canDraw = mode === 'price' || sm.costed > 0;

  const series = useMemo(() => quads.map((q) => ({ ...q, pts: rows.filter((r) => qOf(r) === q.key) })), [rows, mode]);   // eslint-disable-line react-hooks/exhaustive-deps
  const cols = useMemo(() => [
    { key: 'quad_nm', label: '성적', width: 100 },
    { key: 'gd_nm', label: '상품명', width: 180 },
    { key: 'gdmr_nm', label: '소분류', width: 110 },
    { key: 'qty', label: '판매 수량', width: 85, type: 'num' },
    { key: xKey, label: '판매 비중(%)', width: 90, type: 'num', noSum: true, format: pct },
    { key: 'amt', label: '매출 금액', width: 110, type: 'num' },
    { key: 'price', label: '1개 판매가(부가세 뺀)', width: 130, type: 'num', noSum: true },
    { key: 'cost', label: '1개 원가', width: 90, type: 'num', noSum: true },
    { key: 'cost_src', label: '원가 기준', width: 75, align: 'center' },
    { key: 'margin', label: '1개당 남는 돈', width: 105, type: 'num', noSum: true },
    { key: 'margin_rate', label: '남는 비율(%)', width: 90, type: 'num', noSum: true, format: pct },
  ], [xKey]);
  const tableRows = useMemo(() => rows
    .filter((r) => !pick || qOf(r) === pick)
    .map((r) => { const q = qmap[qOf(r)]; return { ...r, quad_nm: q ? `${q.icon} ${q.label}` : '원가 없음' }; }),
  [rows, pick, mode, qmap]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <div style={{ padding: 20, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>;
  if (!rows.length) return <div style={{ padding: 20, color: '#9ca3af', fontSize: 13 }}>조회 기간에 판매된 상품이 없습니다.</div>;

  return (
    <div className="mx-wrap">
      <div className="mx-head">
        <span className="mx-title">상품 성적표</span>
        <InfoTip text={TIP} width={400} />
        <div className="toolbar-radio-group" style={{ marginLeft: 6 }}>
          <label><input type="radio" name="mx_mode" checked={mode === 'margin'} onChange={() => { setMode('margin'); setPick(''); }} /><span>1개당 남는 돈</span></label>
          <label><input type="radio" name="mx_mode" checked={mode === 'price'} onChange={() => { setMode('price'); setPick(''); }} /><span>1개 판매가</span></label>
        </div>
        <span className="mx-sub">
          {mode === 'margin'
            ? `상품 ${sm.total}개 중 원가 있는 ${sm.costed}개(${sm.cost_rate}%) · 잘 팔림 기준 비중 ${sm.pop_line}% · 평균 남는 돈 ${numFmt(sm.avg_margin)}원`
            : `상품 ${sm.total}개 · 잘 팔림 기준 비중 ${sm.pop_line_p}% · 평균 판매가 ${numFmt(sm.avg_price)}원 · 원가 등록률 ${sm.cost_rate}%`}
        </span>
      </div>
      <div className="mx-cards">
        {quads.map((q) => (
          <button type="button" key={q.key} className={`mx-card${pick === q.key ? ' on' : ''}`} onClick={() => setPick(pick === q.key ? '' : q.key)}
            title="눌러서 그림·표를 이 칸만 보기 (다시 누르면 전체)">
            <div className="mx-card-top"><span className="mx-dot" style={{ background: COLOR[q.key] }} />{q.icon} {q.label} <b>{cnt(q.key)}개</b></div>
            <div className="mx-card-desc">{q.desc}</div>
          </button>
        ))}
        {mode === 'margin' && sm.none > 0 && (
          <button type="button" className={`mx-card none${pick === 'none' ? ' on' : ''}`} onClick={() => setPick(pick === 'none' ? '' : 'none')}>
            <div className="mx-card-top">원가 없음 <b>{sm.none}개</b></div>
            <div className="mx-card-desc">[상품 원가]에 원가를 넣으면 성적이 나옵니다</div>
          </button>
        )}
      </div>
      <div className="mx-body">
        <div className="mx-chart">
          {canDraw ? (
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 16, right: 20, bottom: 28, left: 10 }}>
                <CartesianGrid stroke="#eef0f3" />
                <XAxis type="number" dataKey={xKey} name="판매 비중" unit="%" tick={{ fontSize: 11, fill: '#6b7280' }} stroke="#d1d5db"
                  label={{ value: '잘 팔림 → (판매 비중 %)', position: 'insideBottom', offset: -14, fontSize: 11, fill: '#6b7280' }} />
                <YAxis type="number" dataKey={yKey} tick={{ fontSize: 11, fill: '#6b7280' }} stroke="#d1d5db" width={62}
                  tickFormatter={(v) => numFmt(v)}
                  label={{ value: mode === 'margin' ? '많이 남음 → (원)' : '단가 높음 → (원)', angle: -90, position: 'insideLeft', offset: 4, fontSize: 11, fill: '#6b7280' }} />
                <ZAxis range={[60, 60]} />
                <ReferenceLine x={xLine} stroke="#9ca3af" strokeDasharray="4 4" />
                <ReferenceLine y={yLine} stroke="#9ca3af" strokeDasharray="4 4" />
                <Tooltip content={<Tip mode={mode} qmap={qmap} />} cursor={{ strokeDasharray: '3 3' }} />
                {series.filter((s) => s.pts.length && (!pick || pick === s.key)).map((s) => (
                  <Scatter key={s.key} name={s.label} data={s.pts} fill={COLOR[s.key]} stroke="#fff" strokeWidth={2} isAnimationActive={false} />
                ))}
              </ScatterChart>
            </ResponsiveContainer>
          ) : <div className="mx-nocost">원가가 등록된 상품이 없어 '1개당 남는 돈' 그림을 그릴 수 없습니다. 위에서 [1개 판매가]로 보거나, [상품 원가] 화면에서 원가를 먼저 넣어 주세요.</div>}
        </div>
        <div className="mx-table">
          <DataGrid menuId="stt_bsn_gd" gridId="dw_mx" columns={cols} data={tableRows} showFooter excelName={excelName}
            emptyMessage="해당하는 상품이 없습니다." />
        </div>
      </div>
    </div>
  );
};

export default MenuMatrix;
