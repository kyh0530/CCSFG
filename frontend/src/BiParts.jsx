/**
 * BiParts.jsx – 비즈니스 인사이트 화면 공용 부품  [CCSFG 2026-12-07 사용자 요청, PB 없음]
 *   BiPage   : 화면 틀 (툴바 + 회색 본문 스크롤 + 로딩 + 알림창) — CLAUDE.md §5·§6·§12 analysis 리포트 규칙
 *   BiHead   : 리포트 제목 + InfoTip + 영어 이름 + 오른쪽 보조 글
 *   BiKpis   : 요약 숫자 카드 줄 (DaypartAnalysis 카드 모양)
 *   pctFmt   : 비율 칸 표시 (소수 1자리, 빈값은 빈칸)
 * 사용: BiStoreCheck · BiGoalForecast · BiPriceEffect · BiNewGoods · BiStaffHour (메뉴 '비즈니스 인사이트' — bi_menu.py, 주인 계정만)
 */
import React from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import InfoTip from './InfoTip';

export const pctFmt = (v) => (v === null || v === undefined || v === '' ? '' : `${Number(v).toFixed(1)}`);

export const BiHead = ({ title, en, tip, sub }) => (
  <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
    paddingBottom: 3, borderBottom: '1px solid #e5e7eb', marginBottom: 6 }}>
    <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: -0.5, color: '#111827', display: 'flex', alignItems: 'center', gap: 6 }}>
      {title}
      {tip && <InfoTip text={tip} width={380} />}
      {en && <span style={{ fontSize: 12, fontWeight: 400, color: '#9ca3af', marginLeft: 8, letterSpacing: 0 }}>{en}</span>}
    </div>
    {sub && <div style={{ fontSize: 12, color: '#6b7280' }}>{sub}</div>}
  </div>
);

export const BiKpis = ({ items }) => (
  <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(150px, 1fr))`, gap: 10, marginBottom: 8 }}>
    {items.map((k) => (
      <div key={k.label} style={{ background: '#fff', border: '1px solid rgba(0,0,0,.04)', borderRadius: 12,
        padding: '13px 12px 11px', boxShadow: '0 1px 3px rgba(0,0,0,.05)', position: 'relative', overflow: 'visible' }}>
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, borderRadius: '12px 12px 0 0', background: k.color || '#257de0' }} />
        <div style={{ fontSize: 10, color: '#9ca3af', fontWeight: 500, marginBottom: 3, display: 'flex', alignItems: 'center' }}>
          {k.label}{k.tip && <InfoTip text={k.tip} />}
        </div>
        <div style={{ fontFamily: "'DM Sans','Noto Sans KR',sans-serif", fontSize: 20, fontWeight: 700, letterSpacing: -0.5, lineHeight: 1 }}>{k.value}</div>
        {k.sub && <div style={{ fontSize: 10, marginTop: 3, fontWeight: 500, color: '#4b5563' }}>{k.sub}</div>}
      </div>
    ))}
  </div>
);

/** 화면 틀 — children = 본문, toolbar = 툴바 children(기간 등) */
export const BiPage = ({ user, filters, setFilters, onButton, toolbar, loading, alert, setAlert, children }) => (
  <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative', background: '#fff' }}>
    <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
      buttons={{ new: false, search: true, delete: false, save: false, close: true }} onButton={onButton}>
      {toolbar}
    </PageToolbar>
    <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '6px 16px 16px', background: '#f3f4f6', display: 'flex', flexDirection: 'column' }}>
      {children}
    </div>
    <LoadingOverlay show={loading} />
    <AlertDialog show={!!alert?.msg} message={alert?.msg} type={alert?.type || 'warning'} onClose={() => setAlert({ msg: '' })} />
  </div>
);
