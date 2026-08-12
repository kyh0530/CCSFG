import React from 'react';

/**
 * OpenBar – 개점률 게이지 바 (본사·파트너 대시보드 공용)
 * 90% 이상 초록 / 70% 이상 주황 / 그 미만 빨강
 */
const OpenBar = ({ pct }) => {
  const v = Math.max(0, Math.min(100, Number(pct) || 0));
  const color = v >= 90 ? '#00c896' : v >= 70 ? '#f59e0b' : '#ef4444';
  return (
    <div className="dash-open-bar">
      <div className="dash-open-bar-fill" style={{ width: `${v}%`, background: color }} />
      <span className="dash-open-bar-txt">{v.toFixed(1)}%</span>
    </div>
  );
};

export default OpenBar;
