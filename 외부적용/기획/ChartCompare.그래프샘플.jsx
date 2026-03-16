import React, { useState } from 'react';
import {
  PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer,
  Treemap, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  RadialBarChart, RadialBar,
} from 'recharts';

const COLORS = [
  '#00c896','#2563eb','#f59e0b','#ef4444','#8b5cf6','#ec4899',
  '#06b6d4','#84cc16','#f97316','#6366f1','#14b8a6','#e11d48',
];

/* 샘플 데이터 – 대/중/소분류 */
const HIGHER = [
  { name: '음료', value: 4800000 },
  { name: '식사', value: 3200000 },
  { name: '디저트', value: 1500000 },
  { name: '주류', value: 800000 },
];

const MAJOR = [
  { name: '커피류', value: 2800000 },
  { name: '음료류', value: 2000000 },
  { name: '한식', value: 1800000 },
  { name: '양식', value: 1400000 },
  { name: '케이크', value: 900000 },
  { name: '빵류', value: 600000 },
  { name: '맥주', value: 500000 },
  { name: '와인', value: 300000 },
];

const MINOR = [
  { name: '아메리카노', value: 1500000 },
  { name: '카페라떼', value: 800000 },
  { name: '에스프레소', value: 500000 },
  { name: '스무디', value: 700000 },
  { name: '주스', value: 600000 },
  { name: '차류', value: 700000 },
  { name: '비빔밥', value: 900000 },
  { name: '김치찌개', value: 500000 },
  { name: '파스타', value: 800000 },
  { name: '피자', value: 600000 },
  { name: '치즈케이크', value: 500000 },
  { name: '마카롱', value: 400000 },
];

/* Treemap용 계층 데이터 */
const TREE_DATA = [
  { name: '음료', children: [
    { name: '아메리카노', size: 1500 }, { name: '카페라떼', size: 800 },
    { name: '스무디', size: 700 }, { name: '차류', size: 700 },
    { name: '주스', size: 600 }, { name: '에스프레소', size: 500 },
  ]},
  { name: '식사', children: [
    { name: '비빔밥', size: 900 }, { name: '파스타', size: 800 },
    { name: '피자', size: 600 }, { name: '김치찌개', size: 500 },
    { name: '돈까스', size: 400 },
  ]},
  { name: '디저트', children: [
    { name: '치즈케이크', size: 500 }, { name: '마카롱', size: 400 },
    { name: '와플', size: 350 }, { name: '푸딩', size: 250 },
  ]},
  { name: '주류', children: [
    { name: '맥주', size: 500 }, { name: '와인', size: 300 },
  ]},
];

const numFmt = (v) => Number(v).toLocaleString();

const tabs = [
  '① 기존 파이 3개',
  '② Treemap (추천)',
  '③ 도넛 + 가로바',
  '④ Radar 비교',
  '⑤ 방사형 바',
];

/* ── Treemap 커스텀 셀 ── */
const TreemapCell = ({ x, y, width, height, name, size, depth, index, root }) => {
  if (width < 4 || height < 4) return null;
  const isParent = depth === 1;
  const color = isParent
    ? COLORS[index % COLORS.length]
    : COLORS[(root?.children?.findIndex(c => c.children?.some(ch => ch.name === name)) ?? index) % COLORS.length];
  const opacity = isParent ? 0.25 : 0.75;

  return (
    <g>
      <rect x={x} y={y} width={width} height={height} rx={isParent ? 6 : 3}
        fill={color} fillOpacity={opacity}
        stroke="#fff" strokeWidth={isParent ? 2 : 1} />
      {width > 50 && height > 28 && (
        <>
          <text x={x + width / 2} y={y + height / 2 - (height > 45 ? 6 : 0)}
            textAnchor="middle" dominantBaseline="middle"
            fill={isParent ? color : '#fff'} fontWeight={isParent ? 700 : 500}
            fontSize={isParent ? 13 : 11}>
            {name}
          </text>
          {!isParent && height > 45 && width > 55 && (
            <text x={x + width / 2} y={y + height / 2 + 14}
              textAnchor="middle" dominantBaseline="middle"
              fill="#ffffffcc" fontSize={10}>
              {numFmt(size)}만
            </text>
          )}
        </>
      )}
    </g>
  );
};

/* ── 도넛 내부 합계 라벨 ── */
const DonutCenter = ({ cx, cy, total, label }) => (
  <>
    <text x={cx} y={cy - 8} textAnchor="middle" fill="#333" fontSize={10} fontWeight={600}>
      {label}
    </text>
    <text x={cx} y={cy + 12} textAnchor="middle" fill="#666" fontSize={10}>
      {(total / 10000).toFixed(0)}만
    </text>
  </>
);

export default function ChartCompare() {
  const [tab, setTab] = useState(1);
  const total = HIGHER.reduce((s, r) => s + r.value, 0);

  return (
    <div style={{ fontFamily: '"Pretendard", "Noto Sans KR", sans-serif', padding: 24,
      background: '#f8fafc', minHeight: '100vh' }}>
      <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 4, color: '#1e293b' }}>
        상품 분류별 매출 — 차트 유형 비교
      </h2>
      <p style={{ fontSize: 13, color: '#64748b', marginBottom: 16 }}>
        파이 대신 쓸 수 있는 대안들입니다. 탭을 눌러 비교해 보세요.
      </p>

      {/* 탭 */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 20, flexWrap: 'wrap' }}>
        {tabs.map((t, i) => (
          <button key={i} onClick={() => setTab(i)} style={{
            padding: '7px 14px', borderRadius: 8, fontSize: 12, fontWeight: tab === i ? 700 : 500,
            border: tab === i ? '2px solid #2563eb' : '1px solid #cbd5e1',
            background: tab === i ? '#eff6ff' : '#fff',
            color: tab === i ? '#2563eb' : '#475569', cursor: 'pointer',
          }}>
            {t}
          </button>
        ))}
      </div>

      {/* ────────────────────────────────────
          ① 기존 파이 3개
         ──────────────────────────────────── */}
      {tab === 0 && (
        <div>
          <div style={{ background: '#fff', borderRadius: 12, padding: 20, boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
            marginBottom: 12 }}>
            <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 8 }}>기존 방식 — 파이 3개 나란히</div>
            <div style={{ display: 'flex', gap: 12 }}>
              {[{ title: '대분류', data: HIGHER }, { title: '중분류', data: MAJOR }, { title: '소분류', data: MINOR }].map((c, ci) => (
                <div key={ci} style={{ flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, textAlign: 'center', marginBottom: 4 }}>{c.title}별 매출</div>
                  <ResponsiveContainer width="100%" height={260}>
                    <PieChart>
                      <Pie data={c.data} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80}
                        label={({ percent }) => percent > 0.05 ? `${(percent * 100).toFixed(0)}%` : ''}
                        labelLine={false} fontSize={10}>
                        {c.data.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                      </Pie>
                      <Tooltip formatter={v => numFmt(v) + '원'} />
                      <Legend wrapperStyle={{ fontSize: 10 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ))}
            </div>
          </div>
          <div style={{ padding: '12px 16px', background: '#fef3c7', borderRadius: 8, fontSize: 12, color: '#92400e' }}>
            단점: 파이 3개가 비슷비슷해서 시선이 분산됨. 대/중/소 계층 관계가 드러나지 않음.
          </div>
        </div>
      )}

      {/* ────────────────────────────────────
          ② Treemap (추천)
         ──────────────────────────────────── */}
      {tab === 1 && (
        <div>
          <div style={{ background: '#fff', borderRadius: 12, padding: 20, boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
            marginBottom: 12 }}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Treemap — 계층 구조를 한눈에</div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 12 }}>
              면적 = 매출 비중. 큰 블록 = 대분류, 내부 블록 = 소분류. 계층 관계가 직관적으로 보입니다.
            </div>
            <ResponsiveContainer width="100%" height={380}>
              <Treemap
                data={TREE_DATA}
                dataKey="size"
                aspectRatio={4 / 3}
                content={<TreemapCell />}
              />
            </ResponsiveContainer>
          </div>
          <div style={{ padding: '12px 16px', background: '#dcfce7', borderRadius: 8, fontSize: 12, color: '#166534' }}>
            <b>추천!</b> 대분류→소분류 계층을 면적으로 표현. 파이 3개보다 정보 밀도가 높고 시각적으로 임팩트 있음.
            recharts Treemap으로 구현 가능.
          </div>
        </div>
      )}

      {/* ────────────────────────────────────
          ③ 도넛 + 가로바
         ──────────────────────────────────── */}
      {tab === 2 && (
        <div>
          <div style={{ background: '#fff', borderRadius: 12, padding: 20, boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
            marginBottom: 12 }}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>도넛(대분류) + 가로 바(중분류/소분류)</div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 12 }}>
              대분류는 도넛으로 비중 표시, 중분류/소분류는 가로 막대로 크기 비교가 쉽게.
            </div>
            <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start' }}>
              {/* 도넛 */}
              <div style={{ flex: '0 0 240px' }}>
                <div style={{ fontSize: 12, fontWeight: 600, textAlign: 'center', marginBottom: 4 }}>대분류별</div>
                <ResponsiveContainer width="100%" height={260}>
                  <PieChart>
                    <Pie data={HIGHER} dataKey="value" nameKey="name" cx="50%" cy="50%"
                      innerRadius={55} outerRadius={90}
                      label={({ name, percent }) => percent > 0.05 ? `${name} ${(percent*100).toFixed(0)}%` : ''}
                      labelLine={false} fontSize={10} paddingAngle={2}>
                      {HIGHER.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip formatter={v => numFmt(v) + '원'} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              {/* 가로 바 2개 */}
              <div style={{ flex: 1, display: 'flex', gap: 16 }}>
                {[{ title: '중분류', data: MAJOR }, { title: '소분류', data: MINOR.slice(0, 8) }].map((c, ci) => (
                  <div key={ci} style={{ flex: 1 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>{c.title}별 매출</div>
                    <ResponsiveContainer width="100%" height={260}>
                      <BarChart data={c.data} layout="vertical" margin={{ left: 10, right: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" horizontal={false} />
                        <XAxis type="number" tick={{ fontSize: 10 }} tickFormatter={v => `${(v/10000).toFixed(0)}만`} />
                        <YAxis type="category" dataKey="name" width={70} tick={{ fontSize: 10 }} />
                        <Tooltip formatter={v => numFmt(v) + '원'} />
                        <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                          {c.data.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div style={{ padding: '12px 16px', background: '#dbeafe', borderRadius: 8, fontSize: 12, color: '#1e40af' }}>
            도넛으로 전체 비중, 가로 바로 크기 비교. 파이보다 정확한 크기 비교가 가능.
          </div>
        </div>
      )}

      {/* ────────────────────────────────────
          ④ Radar 비교
         ──────────────────────────────────── */}
      {tab === 3 && (
        <div>
          <div style={{ background: '#fff', borderRadius: 12, padding: 20, boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
            marginBottom: 12 }}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Radar — 대분류별 매출 균형</div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 12 }}>
              각 대분류의 매출 균형을 한눈에. 어느 쪽이 치우쳤는지 직관적으로 파악.
            </div>
            <div style={{ display: 'flex', gap: 20 }}>
              <div style={{ flex: '0 0 320px' }}>
                <ResponsiveContainer width="100%" height={300}>
                  <RadarChart data={HIGHER.map(d => ({ ...d, amt: d.value / 10000 }))}>
                    <PolarGrid stroke="#e2e8f0" />
                    <PolarAngleAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
                    <PolarRadiusAxis tick={{ fontSize: 10 }} />
                    <Radar dataKey="amt" name="매출(만원)" stroke="#2563eb" fill="#2563eb"
                      fillOpacity={0.25} strokeWidth={2} />
                    <Tooltip formatter={v => numFmt(v) + '만원'} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
              <div style={{ flex: 1 }}>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={MAJOR} margin={{ left: 10, right: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} tickFormatter={v => `${(v/10000).toFixed(0)}만`} />
                    <Tooltip formatter={v => numFmt(v) + '원'} />
                    <Bar dataKey="value" name="매출" radius={[4, 4, 0, 0]}>
                      {MAJOR.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
          <div style={{ padding: '12px 16px', background: '#fae8ff', borderRadius: 8, fontSize: 12, color: '#7e22ce' }}>
            대분류 4~6개 이하일 때 균형 파악에 좋음. 다만 분류가 많으면 복잡해짐.
          </div>
        </div>
      )}

      {/* ────────────────────────────────────
          ⑤ 방사형 바
         ──────────────────────────────────── */}
      {tab === 4 && (
        <div>
          <div style={{ background: '#fff', borderRadius: 12, padding: 20, boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
            marginBottom: 12 }}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Radial Bar — 중분류 순위</div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 12 }}>
              도넛을 펼친 느낌. 순위와 비중이 동시에 보임. 시각적으로 임팩트 있음.
            </div>
            <div style={{ display: 'flex', gap: 20 }}>
              <div style={{ flex: '0 0 400px' }}>
                <ResponsiveContainer width="100%" height={350}>
                  <RadialBarChart
                    innerRadius="15%" outerRadius="90%"
                    data={[...MAJOR].sort((a, b) => a.value - b.value).map((d, i) => ({
                      ...d, fill: COLORS[i % COLORS.length], amt: d.value / 10000,
                    }))}
                    startAngle={180} endAngle={0}>
                    <RadialBar
                      background={{ fill: '#f1f5f9' }}
                      dataKey="amt"
                      cornerRadius={6}
                      label={{ position: 'insideStart', fill: '#fff', fontSize: 10,
                        formatter: (v) => `${numFmt(v)}만` }}
                    />
                    <Legend
                      layout="vertical" verticalAlign="middle" align="right"
                      wrapperStyle={{ fontSize: 11, lineHeight: '20px' }}
                      payload={[...MAJOR].sort((a, b) => b.value - a.value).map((d, i) => ({
                        value: d.name, type: 'circle', color: COLORS[(MAJOR.length - 1 - i) % COLORS.length],
                      }))}
                    />
                    <Tooltip formatter={v => numFmt(v) + '만원'} />
                  </RadialBarChart>
                </ResponsiveContainer>
              </div>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 8 }}>
                {[...MAJOR].sort((a, b) => b.value - a.value).map((d, i) => {
                  const pct = (d.value / MAJOR.reduce((s, r) => s + r.value, 0) * 100);
                  return (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div style={{ width: 10, height: 10, borderRadius: 3, background: COLORS[i % COLORS.length], flexShrink: 0 }} />
                      <span style={{ fontSize: 12, width: 60, color: '#334155' }}>{d.name}</span>
                      <div style={{ flex: 1, height: 16, background: '#f1f5f9', borderRadius: 8, overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${pct}%`, background: COLORS[i % COLORS.length],
                          borderRadius: 8, transition: 'width 0.6s ease' }} />
                      </div>
                      <span style={{ fontSize: 11, color: '#64748b', width: 45, textAlign: 'right' }}>{pct.toFixed(1)}%</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          <div style={{ padding: '12px 16px', background: '#fff7ed', borderRadius: 8, fontSize: 12, color: '#c2410c' }}>
            Radial Bar + 프로그레스 바 조합. 순위 강조에 좋음. 다만 정확한 수치 비교보다는 느낌 전달용.
          </div>
        </div>
      )}
    </div>
  );
}
