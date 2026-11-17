/**
 * PbGraph.jsx – PB DataWindow 의 graph 객체를 SVG 로 그림  [CCSFG 공통 2026-10-22]
 *
 * 입력: o = srd_parser 의 graph 객체 (graphtype·series·category·values·축 제목·값 축 범위·legend)
 *       rows = 그 DataWindow 의 전체 행 (PB 그래프는 밴드와 상관없이 모든 행을 쓴다)
 * 자료: 행을 category(항목) × series(계열) 로 묶어 values 를 더한다. 정렬은 category.sort·series.sort (1 오름차순).
 * 종류: 12 선 · 1 영역 · 7~9 세로막대 · 10·11 세로 누적 · 2~6 가로막대(세로막대로 그림) — 원(13·17)은 아직 쓰는 양식이 없어 세로막대로
 * 값 축: values.autoscale=0 이면 SRD 의 최소·최대·눈금 수. 값이 최대보다 크면 잘리지 않게 눈금 단위로 늘린다.
 * 기호: PB 화면 스크립트 SetSeriesStyle 처럼 계열마다 기호를 다르게 (symbols prop: { 계열값: 'diamond'|'circle'|'box' })
 * SVG 라 인쇄 창(pbPrint)에도 그대로 복사된다.
 * 사용: PbReport.jsx (BsnTargetCret 영업 목표 분석)
 */
import React from 'react';
import { numFmt } from '../formatUtils';

const COLORS = ['#2563eb', '#dc2626', '#16a34a', '#d97706', '#7c3aed', '#0891b2', '#db2777', '#4b5563'];
const FONT = "'Malgun Gothic','맑은 고딕',sans-serif";

const cmp = (a, b) => {
  const na = Number(a); const nb = Number(b);
  if (!isNaN(na) && !isNaN(nb) && String(a).trim() !== '' && String(b).trim() !== '') return na - nb;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
};

const Symbol = ({ kind, x, y, color }) => {
  if (kind === 'diamond') return <path d={`M${x} ${y - 4}L${x + 4} ${y}L${x} ${y + 4}L${x - 4} ${y}Z`} fill={color} />;
  if (kind === 'box') return <rect x={x - 3.5} y={y - 3.5} width={7} height={7} fill="#fff" stroke={color} strokeWidth={1.5} />;
  return <circle cx={x} cy={y} r={3.5} fill={color} />;
};

const label = (v) => (v && v !== '(None)' ? v : '');   // PB 축 제목 '(None)' = 없음

const PbGraph = ({ o, rows, width, height, symbols = {} }) => {
  const sKey = o.series; const cKey = o.category; const vKey = o.values;
  const cats = []; const sers = []; const val = new Map();
  (rows || []).forEach((r) => {
    const c = String(r[cKey] ?? '').trim(); const s = sKey ? String(r[sKey] ?? '').trim() : '';
    if (!cats.includes(c)) cats.push(c);
    if (!sers.includes(s)) sers.push(s);
    const k = `${s}\u0001${c}`;
    val.set(k, (val.get(k) || 0) + (Number(r[vKey]) || 0));
  });
  if (String(o['category.sort'] ?? '1') !== '0') cats.sort((a, b) => cmp(a, b) * (String(o['category.sort']) === '2' ? -1 : 1));
  if (String(o['series.sort'] ?? '1') !== '0') sers.sort((a, b) => cmp(a, b) * (String(o['series.sort']) === '2' ? -1 : 1));

  const type = Number(o.graphtype || 12);
  const stacked = type === 10 || type === 11;
  const isLine = type === 12; const isArea = type === 1;
  const v = (s, c) => val.get(`${s}\u0001${c}`) || 0;

  // 값 축 범위
  let lo = 0; let hi = 0;
  cats.forEach((c) => {
    if (stacked) { hi = Math.max(hi, sers.reduce((t, s) => t + Math.max(0, v(s, c)), 0)); lo = Math.min(lo, sers.reduce((t, s) => t + Math.min(0, v(s, c)), 0)); }
    else sers.forEach((s) => { hi = Math.max(hi, v(s, c)); lo = Math.min(lo, v(s, c)); });
  });
  let div = Number(o['values.majordivisions']) || 5;
  let yMin = lo; let yMax = hi || 1;
  // [2026-11-16 화면 점검] 고정 최대값보다 값이 훨씬 크면(예: 최대 900 에 1,234만) 눈금을 한 칸씩 늘리는 반복이 수십만 번 돌아
  // 화면이 멈췄다 → 더할 눈금이 20칸을 넘으면 고정 축 대신 자동 눈금으로
  const fixMax0 = Number(o['values.maximumvalue']);
  const fixStep0 = (fixMax0 - Number(o['values.minimumvalue'] || 0)) / div;
  const fixOk = !(fixStep0 > 0) || hi <= fixMax0 || (hi - fixMax0) / fixStep0 <= 20;
  if (fixOk && String(o['values.autoscale']) === '0' && o['values.maximumvalue'] !== undefined && Number(o['values.maximumvalue']) > Number(o['values.minimumvalue'] || 0)) {
    yMin = Math.min(Number(o['values.minimumvalue'] || 0), lo);
    const fixMax = Number(o['values.maximumvalue']);
    const step = (fixMax - Number(o['values.minimumvalue'] || 0)) / div;
    yMax = fixMax;
    while (yMax < hi && step > 0) { yMax += step; div += 1; }   // 값이 SRD 최대보다 크면 잘리지 않게 눈금을 더한다
  } else {
    const raw = (yMax - yMin) / div; const mag = 10 ** Math.floor(Math.log10(raw || 1));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw) || raw;
    yMin = Math.floor(yMin / step) * step; yMax = Math.ceil(yMax / step) * step || step;
    div = Math.max(1, Math.round((yMax - yMin) / step));
  }

  const legendRight = String(o.legend) === '2' && sers.length > 0 && sKey;
  const legendW = legendRight ? 70 : 0;
  const padL = 56; const padR = 12 + legendW; const padT = o.title ? 26 : 12; const padB = 38;
  const pw = Math.max(10, width - padL - padR); const ph = Math.max(10, height - padT - padB);
  const X = (i) => padL + (cats.length <= 1 ? pw / 2 : (pw * (i + 0.5)) / cats.length);
  const Y = (y) => padT + ph - ((y - yMin) / (yMax - yMin || 1)) * ph;
  const ticks = Array.from({ length: div + 1 }, (_, i) => yMin + ((yMax - yMin) * i) / div);
  const grid = String(o['values.majorgridline'] ?? '0') !== '0';
  const bandW = pw / Math.max(1, cats.length);
  const barW = stacked ? bandW * 0.6 : (bandW * 0.8) / Math.max(1, sers.length);

  return (
    <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, fontFamily: FONT, overflow: 'visible' }}>
      {o.title ? <text x={padL + pw / 2} y={16} textAnchor="middle" fontSize={12} fontWeight={700}>{o.title}</text> : null}
      {/* 값 축 */}
      {ticks.map((t, i) => (
        <g key={`t${i}`}>
          {grid && i > 0 ? <line x1={padL} x2={padL + pw} y1={Y(t)} y2={Y(t)} stroke="#d1d5db" strokeDasharray="2 3" /> : null}
          <line x1={padL - 4} x2={padL} y1={Y(t)} y2={Y(t)} stroke="#6b7280" />
          <text x={padL - 6} y={Y(t) + 4} textAnchor="end" fontSize={10} fill="#374151">{Number.isInteger(Math.round(t * 100) / 100) ? numFmt(t) : String(Math.round(t * 100) / 100)}</text>
        </g>
      ))}
      <line x1={padL} x2={padL} y1={padT} y2={padT + ph} stroke="#6b7280" />
      <line x1={padL} x2={padL + pw} y1={Y(Math.max(yMin, 0))} y2={Y(Math.max(yMin, 0))} stroke="#6b7280" />
      {label(o['values.label']) ? (
        <text x={12} y={padT + ph / 2} fontSize={11} fill="#111827" textAnchor="middle" transform={`rotate(-90 12 ${padT + ph / 2})`}>{label(o['values.label'])}</text>
      ) : null}
      {/* 항목 축 */}
      {cats.map((c, i) => <text key={`c${i}`} x={X(i)} y={padT + ph + 14} textAnchor="middle" fontSize={10} fill="#374151">{c}</text>)}
      {label(o['category.label']) ? <text x={padL + pw / 2} y={padT + ph + 32} textAnchor="middle" fontSize={11} fill="#111827">{label(o['category.label'])}</text> : null}
      {/* 자료 */}
      {sers.map((s, si) => {
        const color = COLORS[si % COLORS.length];
        if (isLine || isArea) {
          const pts = cats.map((c, i) => [X(i), Y(v(s, c))]);
          const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join('');
          return (
            <g key={`s${si}`}>
              {isArea && pts.length ? <path d={`${d}L${pts[pts.length - 1][0]} ${Y(Math.max(yMin, 0))}L${pts[0][0]} ${Y(Math.max(yMin, 0))}Z`} fill={color} opacity={0.25} /> : null}
              <path d={d} fill="none" stroke={color} strokeWidth={1.6} />
              {isLine ? pts.map((p, i) => <Symbol key={i} kind={symbols[s] || 'circle'} x={p[0]} y={p[1]} color={color} />) : null}
            </g>
          );
        }
        return (
          <g key={`s${si}`}>
            {cats.map((c, i) => {
              const val0 = v(s, c);
              let base = 0;
              if (stacked) for (let k = 0; k < si; k += 1) base += v(sers[k], c);
              const x = stacked ? X(i) - barW / 2 : X(i) - (barW * sers.length) / 2 + barW * si;
              const y1 = Y(base + Math.max(val0, 0)); const y2 = Y(base + Math.min(val0, 0));
              return <rect key={i} x={x} y={y1} width={Math.max(1, barW - 1)} height={Math.max(0, y2 - y1)} fill={color} />;
            })}
          </g>
        );
      })}
      {/* 범례 (legend=2 오른쪽) */}
      {legendRight ? sers.map((s, si) => (
        <g key={`l${si}`} transform={`translate(${padL + pw + 16}, ${padT + 8 + si * 18})`}>
          <line x1={0} x2={18} y1={0} y2={0} stroke={COLORS[si % COLORS.length]} strokeWidth={isLine ? 1.6 : 8} />
          {isLine ? <Symbol kind={symbols[s] || 'circle'} x={9} y={0} color={COLORS[si % COLORS.length]} /> : null}
          <text x={24} y={4} fontSize={11} fill="#111827">{s}</text>
        </g>
      )) : null}
    </svg>
  );
};

export default PbGraph;
