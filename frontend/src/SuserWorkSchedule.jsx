/**
 * 직원 근무표 관리 (SuserWorkSchedule.jsx)
 *
 * 탭 구성:
 *   [월간 캘린더] – 한 달 시프트 카테고리 배정 (드래그)
 *   [주간표]      – 한 주 가로 표, 시간 표시 + 휴무 N번째 라벨
 *
 * 두 화면은 동일한 SUSER_WORK 데이터를 다른 시각으로 보여줄 뿐이라,
 * 본 래퍼는 탭 상태만 관리하고 내부 컴포넌트는 각자 데이터를 fetch.
 */
import React, { useState } from 'react';
import SuserWorkMon from './SuserWorkMon';
import SuserWorkWeek from './SuserWorkWeek';
import './page-common.css';

const tabStyle = (active) => ({
  padding: '8px 22px',
  fontSize: 13, fontWeight: active ? 700 : 500,
  color: active ? '#1d4ed8' : '#6b7280',
  background: active ? '#fff' : 'transparent',
  border: 'none',
  borderBottom: active ? '2px solid #1d4ed8' : '2px solid transparent',
  cursor: 'pointer',
  marginBottom: -2,
});

export default function SuserWorkSchedule({ user, onClose }) {
  const [tab, setTab] = useState('month');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      {/* 탭 바 */}
      <div style={{
        display: 'flex', borderBottom: '2px solid #e5e7eb', background: '#f9fafb',
        padding: '0 12px', flexShrink: 0,
      }}>
        <button type="button" style={tabStyle(tab === 'month')} onClick={() => setTab('month')}>
          📅 월간 캘린더
        </button>
        <button type="button" style={tabStyle(tab === 'week')} onClick={() => setTab('week')}>
          📋 주간표
        </button>
      </div>

      {/* 탭 컨텐츠 (양쪽 모두 mount 유지하여 탭 전환 시 상태/데이터 보존) */}
      <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        <div style={{
          position: 'absolute', inset: 0,
          display: tab === 'month' ? 'block' : 'none',
        }}>
          <SuserWorkMon user={user} onClose={onClose} />
        </div>
        <div style={{
          position: 'absolute', inset: 0,
          display: tab === 'week' ? 'block' : 'none',
        }}>
          <SuserWorkWeek user={user} onClose={onClose} />
        </div>
      </div>
    </div>
  );
}
