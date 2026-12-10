/**
 * GridHeaderMenu.jsx – 표 머리줄 오른쪽 버튼 메뉴 (가로 고정 · 칸 숨기기 · 숨긴 칸 다시 보기) 공용  [CCSFG 2026-12-10]
 *   grid: useGridConfig 결과, columns: [{ key, label }], noFreeze: 가로 고정 항목 없음(PbGrid — 칸 너비가 글자에 맞춰 바뀜)
 * 사용: DataGrid.jsx · pbdw/PbReport.jsx(PbGrid)
 */
const GridHeaderMenu = ({ grid, columns, noFreeze }) => (!grid.headerMenu ? null : (
  <>
      <div className="context-menu-overlay" onClick={grid.closeHeaderMenu} />
      <div className="context-menu header-col-menu" style={{ left: grid.headerMenu.x, top: grid.headerMenu.y }}>
        {!noFreeze && (<>
        {grid.freezeColKey === grid.headerMenu.colKey ? (
          <div className="context-menu-item" onClick={() => grid.unfreezeColumn()}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="1" y1="1" x2="23" y2="23"/><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/>
            </svg>
            고정 해제
          </div>
        ) : (
          <div className="context-menu-item" onClick={() => grid.freezeColumn(grid.headerMenu.colKey)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/>
            </svg>
            여기까지 고정
          </div>
        )}
        <div className="context-menu-divider" />
        </>)}
        <div className="context-menu-item danger" onClick={() => grid.hideColumn(grid.headerMenu.colKey)}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="1" y1="1" x2="23" y2="23"/>
            <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94"/>
            <path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19"/>
          </svg>
          이 컬럼 숨기기
        </div>
        {grid.hiddenCols.size > 0 && (
          <>
            <div className="context-menu-divider" />
            <div className="context-menu-sub-title">숨겨진 컬럼</div>
            {[...grid.hiddenCols].map(key => {
              const c = columns.find(d => d.key === key);
              return c ? (
                <div key={key} className="context-menu-item" onClick={() => grid.showColumn(key)}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>
                  </svg>
                  {c.label} 표시
                </div>
              ) : null;
            })}
            <div className="context-menu-divider" />
            <div className="context-menu-item" onClick={grid.showAllColumns}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>
              </svg>
              전체 컬럼 표시
            </div>
          </>
        )}
      </div>
    </>
));

export default GridHeaderMenu;
