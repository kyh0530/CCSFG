import React, { useState, useMemo, useCallback } from 'react';
import { numFmt } from './mobileUtils';

/**
 * MobileDataGrid – 모바일 그리드 리포트 공통 컴포넌트
 *
 * PC DataGrid의 모바일 버전. 좌우 스크롤 테이블 + 헤더 클릭 정렬 지원.
 *
 * Props:
 *   columns    : [{ key, label, width, align, fmt, num, highlight }]
 *   data       : 행 배열
 *   showFooter : true면 num 컬럼 합계행 표시
 *   emptyMessage : 데이터 없을 때 메시지
 *   onRowClick : (row, idx) => void
 */

const MobileDataGrid = ({
  columns = [],
  data = [],
  showFooter = false,
  emptyMessage = '조회 결과가 없습니다.',
  onRowClick,
  stickyFirstCol = false,
}) => {
  const [sortConfig, setSortConfig] = useState({ key: null, dir: null });

  const totalWidth = useMemo(
    () => columns.reduce((s, c) => s + (c.width || 80), 0),
    [columns]
  );

  /* ── 정렬 토글: asc → desc → 해제 ── */
  const toggleSort = useCallback((key) => {
    setSortConfig(prev => {
      if (prev.key === key) {
        if (prev.dir === 'asc') return { key, dir: 'desc' };
        if (prev.dir === 'desc') return { key: null, dir: null };
      }
      return { key, dir: 'asc' };
    });
  }, []);

  /* ── 정렬된 데이터 ── */
  const sortedData = useMemo(() => {
    if (!sortConfig.key) return data;
    const col = columns.find(c => c.key === sortConfig.key);
    const sorted = [...data];
    sorted.sort((a, b) => {
      let va = a[sortConfig.key], vb = b[sortConfig.key];
      if (col?.num) { va = Number(va) || 0; vb = Number(vb) || 0; }
      else { va = String(va ?? ''); vb = String(vb ?? ''); }
      if (va < vb) return sortConfig.dir === 'asc' ? -1 : 1;
      if (va > vb) return sortConfig.dir === 'asc' ? 1 : -1;
      return 0;
    });
    return sorted;
  }, [data, sortConfig, columns]);

  /* ── 합계 계산 ── */
  const totals = useMemo(() => {
    if (!showFooter) return null;
    const sum = {};
    const numKeys = columns.filter(c => c.num).map(c => c.key);
    numKeys.forEach(k => { sum[k] = 0; });
    data.forEach(row => {
      numKeys.forEach(k => { sum[k] += Number(row[k]) || 0; });
    });
    return sum;
  }, [data, columns, showFooter]);

  if (data.length === 0) {
    return (
      <div style={st.emptyWrap}>
        <span style={{ color: '#9ca3af', fontSize: 13 }}>{emptyMessage}</span>
      </div>
    );
  }

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div style={{ flex: 1, overflowY: 'auto', overflowX: 'auto',
                    WebkitOverflowScrolling: 'touch', padding: '4px 0 0' }}>
        <table style={{ minWidth: totalWidth, borderCollapse: 'separate', borderSpacing: 0, fontSize: 11, width: '100%' }}>
          <thead>
            <tr>
              {columns.map((c, ci) => {
                const isActive = sortConfig.key === c.key;
                return (
                  <th key={c.key}
                    style={{
                      ...st.th, width: c.width, cursor: 'pointer', userSelect: 'none',
                      ...(stickyFirstCol && ci === 0 ? st.stickyTh : {}),
                    }}
                    onClick={() => toggleSort(c.key)}
                  >
                    {c.label}
                    {isActive && (
                      <span style={st.sortArrow}>
                        {sortConfig.dir === 'asc' ? ' ▲' : ' ▼'}
                      </span>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sortedData.map((row, idx) => (
              <tr key={idx}
                onClick={onRowClick ? () => onRowClick(row, idx) : undefined}
                style={onRowClick ? { cursor: 'pointer' } : undefined}
              >
                {columns.map((c, ci) => {
                  const val = row[c.key];
                  const display = c.fmt ? c.fmt(val) : (c.num ? numFmt(val) : (val ?? ''));
                  return (
                    <td key={c.key} style={{
                      ...st.td,
                      textAlign: c.align || 'left',
                      ...(c.highlight ? { color: '#1976d2', fontWeight: 700 } : {}),
                      ...(stickyFirstCol && ci === 0 ? st.stickyTd : {}),
                    }}>
                      {display}
                    </td>
                  );
                })}
              </tr>
            ))}
            {/* 합계행 */}
            {showFooter && totals && (
              <tr>
                {columns.map((c, ci) => (
                  <td key={c.key} style={{
                    ...st.td, ...st.footerTd,
                    textAlign: c.align || 'left',
                    ...(stickyFirstCol && ci === 0 ? st.stickyTd : {}),
                  }}>
                    {ci === 0 ? '합계' : (c.num ? numFmt(totals[c.key]) : '')}
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default MobileDataGrid;

/* ── 스타일 ── */
const st = {
  th: {
    padding: '7px 4px', fontWeight: 700, fontSize: 10,
    textAlign: 'center', whiteSpace: 'nowrap',
    background: '#f0f2f5', borderBottom: '2px solid #d1d5db',
    color: '#374151', position: 'sticky', top: 0, zIndex: 1,
  },
  td: {
    padding: '5px 4px', fontSize: 11, whiteSpace: 'nowrap',
    borderBottom: '1px solid #e5e7eb', color: '#111827',
    background: '#fff',
  },
  footerTd: {
    background: '#f9fafb', fontWeight: 700, borderTop: '2px solid #d1d5db',
    color: '#111827',
  },
  stickyTh: {
    position: 'sticky', left: 0, zIndex: 3,
    background: '#f0f2f5', borderRight: '2px solid #d1d5db',
  },
  stickyTd: {
    position: 'sticky', left: 0, zIndex: 1,
    background: '#fff', borderRight: '2px solid #e5e7eb',
  },
  sortArrow: {
    fontSize: 8, color: '#2563eb', fontWeight: 700,
  },
  emptyWrap: {
    flex: 1, display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center',
    padding: '60px 0', gap: 12,
  },
};
