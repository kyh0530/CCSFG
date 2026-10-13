/**
 * ProductSelectDialog – 상품 조회 팝업 (라벨 인쇄 장바구니 추가용)
 *
 * 비모달 플로팅 창.
 *
 * 선택 규칙:
 *   · row 클릭          → 해당 row 단일 선택 (다른 선택 해제)
 *   · row 드래그(press+move) → 드래그 범위의 모든 row 선택
 *   · Ctrl/⌘ + 클릭      → 토글 (해당 row만 on/off)
 *   · Shift + 클릭       → 기준(anchor) ~ 클릭 row까지 범위 선택
 *   · row 더블클릭       → 해당 row를 장바구니에 즉시 추가 (onAdd)
 *
 * 추가 수단:
 *   · 상단 [선택 추가] 버튼 → 선택된 row들을 onAddMany로 전달
 *   · 더블클릭 즉시 추가
 *
 * Props:
 *   - show
 *   - h_id, s_id, shop_id
 *   - onAdd    : (row) => void
 *   - onAddMany: (rows) => void
 *   - onClose  : () => void
 *   - singleSelect : true면 Ctrl/Shift/드래그 다중선택을 막고 항상 0~1건만 선택되게 함
 *                    (기본 false — 미지정 시 기존 동작 그대로, 다른 화면에 영향 없음)
 *   - resetOnOpen  : true면 show가 false→true로 바뀔 때마다 이전 검색조건/결과/선택을 초기화
 *                    (기본 false — 미지정 시 기존 동작 그대로, 다른 화면에 영향 없음)
 *
 * 체크 방식 (onCheckChange 를 넘기면 켜짐 — 미지정 화면은 기존 동작 그대로):
 *   - checkedIds    : 체크된 gd_id Set
 *   - onCheckChange : (rows, checked) => void  — 체크칸 클릭(1건) 또는 [선택 체크]/[선택 해제](여러 건)
 *   - 체크칸 열 추가, '체크한 상품만' 보기, 푸터 [선택 추가] 대신 [선택 체크]/[선택 해제]
 *   - title / searchOnOpen(열릴 때 바로 조회) 와 함께 쓴다.
 *
 * 사용 화면: LabelPrint, GoodsKioskOptMapCret, PrinterGdCret, PromotionGoodsModal,
 *            ProductCret(생산품등록 [매장상품 가져오기] — 체크 방식)
 */
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { apiFetchRaw } from './fetchUtils';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import CategorySelectDialog from './CategorySelectDialog';
import AlertDialog from './AlertDialog';
import ClearableInput from './ClearableInput';
import { numFmt } from './formatUtils';

const DATE_TYPE_OPTIONS = [
  { value: '',    label: '미사용' },
  { value: 'reg', label: '등록일' },
  { value: 'upd', label: '수정일' },
];

/** 가상 스크롤 행 높이 (px) — 모든 행 고정 */
const ROW_HEIGHT = 28;
/** 화면 바깥 여유 렌더 수 (위/아래 각각) */
const OVERSCAN = 6;

/** row 고유 키 — (shop_id, gd_id) 조합 */
const rowKey = (r) => `${r.shop_id}_${r.gd_id}`;

const ProductSelectDialog = ({
  show, h_id, s_id, shop_id, onAdd, onAddMany, onClose, singleSelect = false, resetOnOpen = false,
  title = '📦 상품 조회', checkedIds, onCheckChange, searchOnOpen = false,
}) => {
  const checkMode = typeof onCheckChange === 'function';
  const [onlyChecked, setOnlyChecked] = useState(false);
  const [dateType, setDateType] = useState('');
  const [dates, setDates] = useState(getDefaultDates());
  const [keyword, setKeyword] = useState('');
  const [category, setCategory] = useState({
    level: '', gdh_id: '', gdh_nm: '', gdmj_id: '', gdmj_nm: '', gdmr_id: '', gdmr_nm: '',
  });
  const [catDlgOpen, setCatDlgOpen] = useState(false);

  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  const [alertMsg, setAlertMsg] = useState('');

  // ── 선택 상태 ──
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [anchorIdx, setAnchorIdx] = useState(-1);            // Shift 범위 기준
  const dragStartIdxRef = useRef(-1);
  const isDraggingRef = useRef(false);

  // ── 가상 스크롤 ──
  const bodyRef = useRef(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(0);

  useEffect(() => {
    if (!show) return;
    const el = bodyRef.current;
    if (!el) return;
    const onScroll = () => setScrollTop(el.scrollTop);
    const updateH = () => setViewportH(el.clientHeight);
    updateH();
    el.addEventListener('scroll', onScroll, { passive: true });
    let ro;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateH);
      ro.observe(el);
    } else {
      window.addEventListener('resize', updateH);
    }
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (ro) ro.disconnect(); else window.removeEventListener('resize', updateH);
    };
  }, [show]);

  const searchCtrlRef = useRef(null);
  useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

  // 드래그 종료를 전역에서 감지
  useEffect(() => {
    const onUp = () => {
      isDraggingRef.current = false;
      dragStartIdxRef.current = -1;
    };
    document.addEventListener('mouseup', onUp);
    return () => document.removeEventListener('mouseup', onUp);
  }, []);

  // ── 조회 ──
  const doSearch = useCallback(async () => {
    if (!h_id || !s_id) { setAlertMsg('브랜드를 선택하세요.'); return; }
    if (!shop_id) { setAlertMsg('매장을 선택하세요.'); return; }
    if (dateType && (!dates.fromDate || !dates.toDate)) {
      setAlertMsg('기간을 선택하세요.'); return;
    }

    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;

    const params = {
      h_id, s_id, shop_id,
      gdh_id:  category.gdh_id  || '',
      gdmj_id: category.gdmj_id || '',
      gdmr_id: category.gdmr_id || '',
      keyword: keyword.trim(),
      date_type: dateType,
      date_from: dateType ? dates.fromDate : '',
      date_to:   dateType ? dates.toDate   : '',
    };

    setLoading(true);
    try {
      const rows = await apiFetchRaw('/api/label-print/products/list', params, { signal: ctrl.signal });
      setData(rows || []);
      setSelectedIds(new Set());     // 새 조회 시 선택 초기화
      setAnchorIdx(-1);
      setSearched(true);
    } catch (e) {
      if (e.name === 'AbortError') return;
      setAlertMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, [h_id, s_id, shop_id, category, keyword, dateType, dates]);

  const handleResetFilter = () => {
    setKeyword('');
    setDateType('');
    setDates(getDefaultDates());
    setCategory({ level: '', gdh_id: '', gdh_nm: '', gdmj_id: '', gdmj_nm: '', gdmr_id: '', gdmr_nm: '' });
  };

  // resetOnOpen=true인 화면 전용: 열릴 때마다 이전 검색조건/결과/선택 초기화
  useEffect(() => {
    if (!show || !resetOnOpen) return;
    handleResetFilter();
    setData([]);
    setSearched(false);
    setSelectedIds(new Set());
    setAnchorIdx(-1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, resetOnOpen]);

  // searchOnOpen=true인 화면 전용: 열릴 때 바로 조회
  useEffect(() => {
    if (show && searchOnOpen) doSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, searchOnOpen]);

  // 화면에 보이는 행 — 체크 방식의 '체크한 상품만' 외에는 data 그대로
  const viewRows = useMemo(
    () => (checkMode && onlyChecked ? data.filter(r => checkedIds?.has(r.gd_id)) : data),
    [data, checkMode, onlyChecked, checkedIds]
  );

  const categoryText = useMemo(() => {
    if (!category.level) return '전체';
    if (category.level === 'gdmr') return `소분류: ${category.gdmr_nm}`;
    if (category.level === 'gdmj') return `중분류: ${category.gdmj_nm}`;
    return `대분류: ${category.gdh_nm}`;
  }, [category]);

  // ── 선택 헬퍼 ──
  const selectRange = (fromIdx, toIdx) => {
    if (fromIdx < 0 || toIdx < 0) return;
    const [lo, hi] = fromIdx <= toIdx ? [fromIdx, toIdx] : [toIdx, fromIdx];
    const next = new Set();
    for (let i = lo; i <= hi && i < viewRows.length; i += 1) {
      next.add(rowKey(viewRows[i]));
    }
    setSelectedIds(next);
  };

  const handleRowMouseDown = (e, idx, row) => {
    // 더블클릭은 별도 처리이므로 단일 pointerdown만 여기서
    if (e.button !== 0) return; // 좌클릭만
    // Ctrl/⌘ 토글 (singleSelect일 땐 다중선택 자체를 막음)
    if (!singleSelect && (e.ctrlKey || e.metaKey)) {
      setSelectedIds(prev => {
        const next = new Set(prev);
        const k = rowKey(row);
        if (next.has(k)) next.delete(k); else next.add(k);
        return next;
      });
      setAnchorIdx(idx);
      return;
    }
    // Shift 범위 (singleSelect일 땐 비활성)
    if (!singleSelect && e.shiftKey && anchorIdx >= 0) {
      e.preventDefault(); // 텍스트 드래그 방지
      selectRange(anchorIdx, idx);
      return;
    }
    // 일반 클릭: 단일 선택 + 드래그 시작 (singleSelect일 땐 드래그로 범위 확장 안 함)
    e.preventDefault();
    setSelectedIds(new Set([rowKey(row)]));
    setAnchorIdx(idx);
    if (!singleSelect) {
      dragStartIdxRef.current = idx;
      isDraggingRef.current = true;
    }
  };

  const handleRowMouseEnter = (idx) => {
    if (!isDraggingRef.current) return;
    const start = dragStartIdxRef.current;
    if (start < 0) return;
    selectRange(start, idx);
  };

  const handleRowDoubleClick = (row) => {
    onAdd?.(row);
  };

  const selectedRows = useMemo(
    () => viewRows.filter(r => selectedIds.has(rowKey(r))),
    [viewRows, selectedIds]
  );

  const handleAddSelected = () => {
    if (selectedRows.length === 0) { setAlertMsg('추가할 상품을 선택하세요.'); return; }
    onAddMany?.(selectedRows);
    // 선택 유지 (반복 추가 가능). 필요 시 초기화로 변경 가능.
  };

  /** 체크 방식: 선택한 줄 한꺼번에 체크/해제 — 상태가 바뀌는 줄만 넘긴다 */
  const handleCheckSelected = (checked) => {
    if (selectedRows.length === 0) { setAlertMsg('상품을 선택하세요.\n클릭·드래그로 여러 줄을 고를 수 있습니다.'); return; }
    const rows = selectedRows.filter(r => !!checkedIds?.has(r.gd_id) !== checked);
    if (rows.length) onCheckChange(rows, checked);
  };
  const checkedCount = useMemo(
    () => (checkMode ? data.filter(r => checkedIds?.has(r.gd_id)).length : 0),
    [checkMode, data, checkedIds]
  );

  if (!show) return null;

  return (
    <div style={dialogStyle} role="dialog" aria-label="상품 조회">
      {/* 헤더 */}
      <div style={headerStyle}>
        <span style={{ fontSize: 14, fontWeight: 700 }}>{title}</span>
        <span style={{ fontSize: 11, color: '#9ca3af', marginLeft: 10 }}>
          {checkMode ? '체크칸을 누르면 바로 반영 / 클릭·드래그로 여러 줄 고른 뒤 아래 버튼으로 한꺼번에'
            : singleSelect ? '클릭으로 선택 / 더블클릭 즉시 추가' : '클릭·드래그로 선택 / 더블클릭 즉시 추가 / Ctrl·Shift 보조 선택'}
        </span>
        <div style={{ flex: 1 }} />
        <button type="button" onClick={onClose} style={closeBtnStyle} title="닫기">×</button>
      </div>

      {/* 필터 */}
      <div style={filterBarStyle}>
        <label style={lblStyle}>
          <span style={lblSpanStyle}>기준일</span>
          <select value={dateType} onChange={(e) => setDateType(e.target.value)} style={selectStyle}>
            {DATE_TYPE_OPTIONS.map(o => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>

        <div style={{
          display: 'flex', alignItems: 'center', gap: 8,
          opacity: dateType ? 1 : 0.45,
          pointerEvents: dateType ? 'auto' : 'none',
          filter: dateType ? 'none' : 'grayscale(80%)',
          transition: 'opacity .15s',
        }}
          aria-disabled={!dateType}
        >
          <DateRangePicker
            fromDate={dates.fromDate} toDate={dates.toDate}
            onChange={setDates}
          />
        </div>

        <label style={lblStyle}>
          <span style={lblSpanStyle}>분류</span>
          <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
            <button type="button" onClick={() => setCatDlgOpen(true)}
              style={{
                ...selectStyle, minWidth: 110, textAlign: 'left',
                paddingRight: category.level ? 22 : 6,
                color: category.level ? '#1976d2' : '#666',
              }}>
              {categoryText}
            </button>
            {category.level && (
              <button
                type="button"
                onClick={() => setCategory({ level: '', gdh_id: '', gdh_nm: '', gdmj_id: '', gdmj_nm: '', gdmr_id: '', gdmr_nm: '' })}
                title="분류 해제"
                style={clearInlineBtnStyle}
              >×</button>
            )}
          </div>
        </label>

        <label style={lblStyle}>
          <span style={lblSpanStyle}>검색어</span>
          <ClearableInput
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onClear={() => setKeyword('')}
            onKeyDown={(e) => { if (e.key === 'Enter') doSearch(); }}
            placeholder="상품명/바코드" className="placeholder-faint"
            style={{ ...selectStyle, width: 160 }}
          />
        </label>

        <button type="button" onClick={doSearch} style={searchBtnStyle}>조회</button>
        <button type="button" onClick={handleResetFilter} style={resetBtnStyle}>조건 초기화</button>
        {checkMode && (
          <label style={{ ...lblStyle, cursor: 'pointer', marginLeft: 4 }}>
            <input type="checkbox" checked={onlyChecked}
              onChange={(e) => { setOnlyChecked(e.target.checked); setSelectedIds(new Set()); setAnchorIdx(-1); }} />
            <span style={lblSpanStyle}>체크한 상품만</span>
          </label>
        )}
      </div>

      {/* 그리드 */}
      <div style={gridWrapStyle}>
        <div style={gridHeaderStyle}>
          {checkMode && <div style={{ ...thStyle, width: 50, textAlign: 'center' }}>체크</div>}
          <div style={{ ...thStyle, width: 50, textAlign: 'center' }}>#</div>
          <div style={{ ...thStyle, width: 90 }}>상품코드</div>
          <div style={{ ...thStyle, flex: 2, minWidth: 200 }}>상품명</div>
          <div style={{ ...thStyle, width: 130 }}>바코드</div>
          <div style={{ ...thStyle, width: 90, textAlign: 'right' }}>판매가</div>
          <div style={{ ...thStyle, width: 100 }}>원산지</div>
          <div style={{ ...thStyle, width: 120 }}>매장명</div>
          <div style={{ ...thStyle, width: 96, textAlign: 'center' }}>등록일</div>
          <div style={{ ...thStyle, width: 96, textAlign: 'center' }}>수정일</div>
        </div>

        <div ref={bodyRef} style={gridBodyStyle}>
          {loading && <div style={emptyRowStyle}>불러오는 중…</div>}
          {!loading && viewRows.length === 0 && (
            <div style={emptyRowStyle}>
              {searched ? '조회 결과가 없습니다.' : '상단 조회 버튼을 눌러 데이터를 조회하세요.'}
            </div>
          )}
          {!loading && viewRows.length > 0 && (() => {
            const totalH = viewRows.length * ROW_HEIGHT;
            const visibleCount = Math.max(1, Math.ceil(viewportH / ROW_HEIGHT) + OVERSCAN * 2);
            const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
            const endIdx = Math.min(viewRows.length, startIdx + visibleCount);

            const rows = [];
            for (let idx = startIdx; idx < endIdx; idx += 1) {
              const row = viewRows[idx];
              const isSel = selectedIds.has(rowKey(row));
              const isChk = checkMode && !!checkedIds?.has(row.gd_id);
              rows.push(
                <div
                  key={rowKey(row)}
                  onMouseDown={(e) => handleRowMouseDown(e, idx, row)}
                  onMouseEnter={() => handleRowMouseEnter(idx)}
                  onDoubleClick={() => handleRowDoubleClick(row)}
                  style={{
                    ...rowStyle,
                    position: 'absolute',
                    top: idx * ROW_HEIGHT,
                    left: 0, right: 0,
                    height: ROW_HEIGHT,
                    background: isSel ? '#dbeafe' : (idx % 2 ? '#fafafa' : '#fff'),
                    color: isSel ? '#1d4ed8' : '#111',
                  }}
                  title={checkMode ? '클릭 또는 드래그로 선택' : '클릭 또는 드래그로 선택 / 더블클릭으로 즉시 추가'}
                >
                  {checkMode && (
                    <div style={{ ...tdStyle, width: 50, justifyContent: 'center' }}
                      onMouseDown={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked={isChk} style={{ cursor: 'pointer', margin: 0 }}
                        onChange={() => onCheckChange([row], !isChk)} />
                    </div>
                  )}
                  <div style={{ ...tdStyle, width: 50, textAlign: 'center', color: '#9ca3af' }}>{idx + 1}</div>
                  <div style={{ ...tdStyle, width: 90 }}>{row.gd_id}</div>
                  <div style={{ ...tdStyle, flex: 2, minWidth: 200, fontWeight: 500 }}>{row.gd_nm}</div>
                  <div style={{ ...tdStyle, width: 130, color: row.gd_barcode ? 'inherit' : '#d1d5db' }}>
                    {row.gd_barcode || '—'}
                  </div>
                  <div style={{ ...tdStyle, width: 90, textAlign: 'right', justifyContent: 'flex-end' }}>{numFmt(row.gd_uc)}</div>
                  <div style={{ ...tdStyle, width: 100 }}>{row.gd_origin_nm || ''}</div>
                  <div style={{ ...tdStyle, width: 120 }}>{row.shop_nm || ''}</div>
                  <div style={{ ...tdStyle, width: 96, textAlign: 'center', justifyContent: 'center' }}>{(row.cret_dt || '').slice(0, 10)}</div>
                  <div style={{ ...tdStyle, width: 96, textAlign: 'center', justifyContent: 'center' }}>{(row.mod_dt || '').slice(0, 10)}</div>
                </div>
              );
            }

            return (
              <div style={{ height: totalH, position: 'relative' }}>
                {rows}
              </div>
            );
          })()}
        </div>
      </div>

      {/* 푸터 */}
      <div style={footerStyle}>
        <div style={{ fontSize: 12, color: '#374151' }}>
          조회 <b>{data.length}</b>건
          {checkMode && <> · 체크 <b style={{ color: '#059669' }}>{checkedCount}</b>건</>}
          {' '}· 선택 <b style={{ color: '#1976d2' }}>{selectedRows.length}</b>건
        </div>
        <div style={{ flex: 1 }} />
        <button type="button" style={closeFtBtnStyle} onClick={onClose}>닫기</button>
        {checkMode ? (
          <>
            <button type="button" style={closeFtBtnStyle} onClick={() => handleCheckSelected(false)}
              disabled={selectedRows.length === 0}>선택 해제</button>
            <button type="button" style={okBtnStyle} onClick={() => handleCheckSelected(true)}
              disabled={selectedRows.length === 0}>선택 체크</button>
          </>
        ) : (
          <button type="button" style={okBtnStyle} onClick={handleAddSelected} disabled={selectedRows.length === 0}>
            선택 추가
          </button>
        )}
      </div>

      <CategorySelectDialog
        show={catDlgOpen}
        h_id={h_id} s_id={s_id} shop_id={shop_id}
        onSelect={(v) => { setCategory(v); setCatDlgOpen(false); }}
        onClear={() => setCategory({ level: '', gdh_id: '', gdh_nm: '', gdmj_id: '', gdmj_nm: '', gdmr_id: '', gdmr_nm: '' })}
        onClose={() => setCatDlgOpen(false)}
      />

      <AlertDialog
        show={!!alertMsg} message={alertMsg} type="warning"
        onClose={() => setAlertMsg('')}
      />
    </div>
  );
};

/* ── 스타일 ── */
const dialogStyle = {
  position: 'fixed',
  left: '50%', top: '50%',
  transform: 'translate(-50%, -50%)',
  width: 'min(1040px, 96vw)',
  height: 'min(640px, 86vh)',
  background: '#fff',
  borderRadius: 10,
  boxShadow: '0 18px 60px rgba(0,0,0,0.3)',
  display: 'flex', flexDirection: 'column',
  zIndex: 8500,
  border: '1px solid #e5e7eb',
};
const headerStyle = {
  display: 'flex', alignItems: 'center', gap: 8,
  padding: '10px 14px',
  borderBottom: '1px solid #e5e7eb',
  background: '#f9fafb',
  borderRadius: '10px 10px 0 0',
};
const closeBtnStyle = {
  width: 28, height: 28, border: 'none', background: 'transparent', cursor: 'pointer',
  fontSize: 22, color: '#6b7280', lineHeight: 1,
};
const filterBarStyle = {
  display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8,
  padding: '10px 14px',
  borderBottom: '1px solid #e5e7eb',
  background: '#fcfcfd',
};
const lblStyle = { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 };
const lblSpanStyle = { color: '#374151', fontWeight: 600 };
const selectStyle = {
  height: 26, fontSize: 12, border: '1px solid #c0c0c0', borderRadius: 3,
  padding: '0 6px', background: '#fff',
};
const searchBtnStyle = {
  height: 26, padding: '0 14px', fontSize: 12, fontWeight: 700,
  border: 'none', background: '#2563eb', color: '#fff',
  borderRadius: 3, cursor: 'pointer',
};
const clearInlineBtnStyle = {
  position: 'absolute', right: 2, top: '50%', transform: 'translateY(-50%)',
  width: 18, height: 18, padding: 0,
  border: 'none', background: 'transparent',
  color: '#9ca3af', fontSize: 16, fontWeight: 700,
  cursor: 'pointer', lineHeight: '16px', borderRadius: 9,
};
const resetBtnStyle = {
  height: 26, padding: '0 10px', fontSize: 12,
  border: '1px solid #d1d5db', background: '#fff', color: '#6b7280',
  borderRadius: 3, cursor: 'pointer',
};
const gridWrapStyle = {
  flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column',
  borderTop: '1px solid #e5e7eb', borderBottom: '1px solid #e5e7eb', background: '#fff',
};
const gridHeaderStyle = {
  display: 'flex', background: '#f3f4f6', borderBottom: '1px solid #d1d5db',
  fontSize: 12, fontWeight: 700, color: '#374151', userSelect: 'none',
};
const thStyle = {
  padding: '6px 8px', borderRight: '1px solid #e5e7eb',
  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
};
const gridBodyStyle = { flex: 1, minHeight: 0, overflow: 'auto' };
const rowStyle = {
  display: 'flex', alignItems: 'center',
  fontSize: 12, borderBottom: '1px solid #f3f4f6',
  cursor: 'default', userSelect: 'none',
  boxSizing: 'border-box',
};
const tdStyle = {
  padding: '0 8px',
  display: 'flex', alignItems: 'center',
  borderRight: '1px solid #f3f4f6',
  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
  height: '100%',
};
const emptyRowStyle = {
  padding: '50px 20px', textAlign: 'center', color: '#9ca3af', fontSize: 13,
};
const footerStyle = {
  display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px',
  background: '#fafafa', borderRadius: '0 0 10px 10px',
};
const okBtnStyle = {
  padding: '7px 22px', fontSize: 13, fontWeight: 700,
  background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer',
};
const closeFtBtnStyle = {
  padding: '7px 16px', fontSize: 13, fontWeight: 500,
  background: '#e5e7eb', color: '#374151', border: 'none', borderRadius: 6, cursor: 'pointer',
};

export default ProductSelectDialog;
