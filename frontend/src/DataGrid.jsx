import React, { useState, useRef, useCallback, useMemo, useEffect, memo } from 'react';
import { createPortal } from 'react-dom';
import * as XLSX from 'xlsx';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import useGridConfig from './useGridConfig';
import GridHeaderMenu from './GridHeaderMenu';
import InfoTip from './InfoTip';
import './page-common.css';
import { limitBytes, limitText } from './inputLimit';
import { isNonSumCol } from './sumRule';
import { sqlViewOn, openSqlView, openManualShot } from './sqlView';
import { openScreenHelp } from './screenHelp';   // [2026-12-03] 오른쪽 버튼 [❓ 이 화면 설명]
import { maskRowsForExport } from './excelMask';
import { autoExcelName } from './excelName';
import { canSaveFile } from './fileSavePerm';

/**
 * DataGrid – PB의 user-object DataWindow에 해당하는 공통 그리드 컴포넌트
 *
 * ★ 가상 스크롤 적용 – 화면에 보이는 행만 DOM에 렌더링
 *   → 500건, 5000건도 동일한 성능
 *
 * 내장 기능 (화면별 코딩 불필요):
 *   - 헤더 드래그&드롭 컬럼 순서 변경
 *   - 헤더 우클릭 → 컬럼 숨김/표시 + 가로 고정
 *   - 본문 우클릭 → 엑셀 전환 / 리포트 저장 / 리포트 초기화
 *   - 컬럼 리사이즈 (RAF 스로틀)
 *   - 컬럼 정렬 (클릭 토글)
 *   - 합계 행 하단 고정
 *   - 취소 행 스타일 (live_yn='N')
 *   - 사용자별 레이아웃 DB 저장/로드
 *
 * ★ 스크롤/푸터가 보이려면 부모가 반드시 height를 가져야 합니다.
 *   예) <div style={{ flex: 1, overflow: 'hidden' }}><DataGrid .../></div>
 */

/* ── 숫자 포맷 ── */
const numFmt = (v) => {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  return isNaN(n) ? v : Math.round(n).toLocaleString();
};

/** highlight 컬럼 공통 스타일 (매출금액 등 강조 표시) */
const HIGHLIGHT_STYLE = { color: '#1976d2', fontWeight: 700 };

/** 엑셀·클립보드용 format 호출 — 반환값이 JSX(객체)면 원본 값으로 되돌린다
 *  (배지·아이콘처럼 화면에만 필요한 렌더링이 엑셀에 [object Object]로 들어가는 것 방지) */
const plainFmt = (col, v, row, idx) => {
  const out = col.format(v, row, idx);
  if (out && typeof out === 'object') return v ?? '';   // JSX → 원본 값
  return out ?? '';
};

/** datetime 자동 포맷 (_dt로 끝나는 컬럼) — YYYY-MM-DD HH:MM:SS */
const autoDtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';
const isDtCol = (col) => !col.format && !col.dateFmt && !col.type && /(_dt|_tm|_date|_time)$/i.test(col.key);

/** dateFmt 컬럼 포맷 (YYYY-MM-DD, YYYY-MM-DD HH:mm 등) */
const applyDateFmt = (v, fmt) => {
  if (!v) return '';
  const s = String(v).replace('T', ' ');
  if (fmt === 'YYYY-MM-DD') return s.slice(0, 10);
  if (fmt === 'YYYY-MM-DD HH:mm') return s.slice(0, 16);
  if (fmt === 'YYYY-MM-DD HH:mm:ss') return s.slice(0, 19);
  if (fmt === 'HH:mm') return s.slice(11, 16);
  if (fmt === 'HH:mm:ss') return s.slice(11, 19);
  return s.slice(0, fmt.length);
};

/** 컬럼 정렬 CSS 클래스 (type:'num'→우측, type:'date'/'checkbox'→중앙, align 직접 지정도 동작)
 *  키가 _dt/_tm/_date/_time으로 끝나는 컬럼은 자동 중앙 정렬 */
const colAlignCls = (col) => {
  if (col.type === 'num' || col.align === 'right') return 'num';
  if (col.align === 'center' || col.type === 'date' || col.type === 'checkbox') return 'center';
  if (/(_dt|_tm|_date|_time)$/i.test(col.key)) return 'center';
  return '';
};

/* ── 옵션 많은 select 전용: 15행 + 스크롤 커스텀 드롭다운 (포털) ──
 *  - 셀에 라벨 span을 렌더하고, span 위치 기준 fixed dropdown을 portal로 띄움
 *  - 외부 클릭 / Escape / 외부 스크롤 → onClose
 */
const DROPDOWN_ROW_PX  = 22;
const DROPDOWN_MAX_ROW = 15;
const CustomDropdownCell = ({ col, value, onChange, onClose }) => {
  const spanRef = useRef(null);
  const dropdownRef = useRef(null);
  const [pos, setPos] = useState(null);
  const _selOpt = col.options.find(o => o.value === value);
  const selectedLabel = _selOpt?.displayLabel ?? _selOpt?.label ?? (value ?? '');

  useEffect(() => {
    const td = spanRef.current?.closest('td');
    if (!td) return;
    const r = td.getBoundingClientRect();
    setPos({ left: r.left, top: r.bottom, width: Math.max(r.width, 220) });
  }, []);

  useEffect(() => {
    if (!pos) return;
    requestAnimationFrame(() => {
      const sel = dropdownRef.current?.querySelector('[data-selected="true"]');
      sel?.scrollIntoView({ block: 'center' });
    });
  }, [pos]);

  useEffect(() => {
    // 좌표 기반 hit-test: 스크롤바 클릭 시 e.target이 일관되지 않아 contains로는 불충분
    const isInside = (e, el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    };
    const onDocMouse = (e) => {
      if (isInside(e, dropdownRef.current)) return;   // 스크롤바 포함 dropdown 영역
      if (isInside(e, spanRef.current)) return;       // anchor 셀
      onClose();
    };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    const onScroll = (e) => {
      // dropdown 내부 스크롤은 무시
      if (dropdownRef.current && (dropdownRef.current === e.target || dropdownRef.current.contains(e.target))) return;
      onClose();
    };
    document.addEventListener('mousedown', onDocMouse);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onDocMouse);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [onClose]);

  return (
    <>
      <span ref={spanRef} style={{
        display: 'flex', alignItems: 'center',
        justifyContent: col.align === 'right' ? 'flex-end' : col.align === 'center' ? 'center' : 'flex-start',
        width: '100%', height: '100%',
      }}>
        {selectedLabel === '' || selectedLabel === null || selectedLabel === undefined ? ' ' : selectedLabel}
      </span>
      {pos && createPortal(
        <div ref={dropdownRef} style={{
          position: 'fixed', left: pos.left, top: pos.top, width: pos.width,
          maxHeight: DROPDOWN_MAX_ROW * DROPDOWN_ROW_PX + 4, overflowY: 'auto',
          background: '#fff', border: '1px solid #999', zIndex: 9999,
          boxShadow: '0 4px 8px rgba(0,0,0,.15)', fontSize: 12,
        }}>
          <div onClick={() => onChange('')} style={{
            padding: '1px 6px', cursor: 'pointer', lineHeight: `${DROPDOWN_ROW_PX - 2}px`,
            color: '#999', borderBottom: '1px solid #eee',
          }}>--</div>
          {col.options.map((o) => (
            <div key={o.value} data-selected={o.value === value}
              onClick={() => onChange(o.value)}
              onMouseEnter={(e) => { if (o.value !== value) e.currentTarget.style.background = '#f5f5f5'; }}
              onMouseLeave={(e) => { if (o.value !== value) e.currentTarget.style.background = 'transparent'; }}
              style={{
                padding: '1px 6px', cursor: 'pointer', lineHeight: `${DROPDOWN_ROW_PX - 2}px`,
                background: o.value === value ? '#e3f2fd' : 'transparent',
                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
              }}>
              {o.label}
            </div>
          ))}
        </div>,
        document.body
      )}
    </>
  );
};

/* [CCSFG 2026-10-15] 하단 합계 — 비율·단가·평균·번호 칸은 자동 제외 (sumRule.js, CLAUDE.md §26) */
const isSumCol = (col) => col.type === 'num' && !isNonSumCol(col);
/* 하단 합계 줄에 값이 나오는 칸인지 — 화면 합계 줄·엑셀 합계 줄·'합계 (N건)' 글자 자리가 같이 쓴다 */
const hasFooter = (col) => !!col.footerValue || isSumCol(col) || (col.type === 'num' && !col.noSum && !!col.footerType);
/* 합계 글자(12.5px 굵게)의 대략 너비(px) — 칸보다 길면 글자를 줄여 본문 칸과 어긋나지 않게 (잘림 금지, CLAUDE.md §24) */
const FOOT_PX = 12.5;
const footTextW = (s) => [...s].reduce((w, ch) => w + (/[,.\s()]/.test(ch) ? 4 : /[\d-]/.test(ch) ? 7.8 : 12.5), 0);
const footFit = (s, colW) => {
  const avail = (colW || 80) - 17;            // 좌우 여백 8+8
  const w = footTextW(s);
  return w > avail ? { fontSize: Math.max(8, Math.floor(FOOT_PX * avail / w * 10) / 10) } : null;
};

/* ── 인라인 편집 셀 ── */

const EditableCell = memo(({ col, value, realIdx, colIdx, onCellChange, onCellClick, onAutoEdit }) => {
  const [editing, setEditing] = useState(false);
  const [tempVal, setTempVal] = useState('');
  const inputRef = useRef(null);

  // ★ 훅은 조건부 return보다 반드시 위에 위치
  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      if (inputRef.current.tagName === 'SELECT') {
        // select는 focus만으로 드롭다운이 안 열리므로 showPicker로 자동 펼침
        try { inputRef.current.showPicker?.(); } catch (_) {}
      } else if (typeof inputRef.current.select === 'function') {
        inputRef.current.select();
      }
    }
  }, [editing]);

  // 체크박스: 클릭으로 토글 (col.checkedValue/uncheckedValue 로 on/off 값 커스텀, 기본 'Y'/'N')
  if (col.type === 'checkbox') {
    const checkedValue = col.checkedValue ?? 'Y';
    const uncheckedValue = col.uncheckedValue ?? 'N';
    return (
      <input type="checkbox" checked={value === checkedValue || value === true}
        onChange={(e) => {
          e.stopPropagation();
          onCellClick?.(realIdx, colIdx);
          onCellChange(realIdx, col.key, e.target.checked ? checkedValue : uncheckedValue);
        }}
        style={{ cursor: 'pointer', margin: 0 }} />
    );
  }

  // 드롭다운 (type:'select' + options) — Lazy: 평소엔 라벨 텍스트, 클릭 시 마운트
  // 옵션 > 15 → 포털 커스텀 드롭다운(15행 + 스크롤), 그 외 → native select + showPicker
  if (col.type === 'select' && col.options) {
    if (editing) {
      if (col.options.length > 15) {
        return (
          <CustomDropdownCell
            col={col}
            value={value}
            onChange={(v) => { onCellChange(realIdx, col.key, v); setEditing(false); }}
            onClose={() => setEditing(false)}
          />
        );
      }
      return (
        <select ref={inputRef} value={value ?? ''}
          onChange={(e) => {
            e.stopPropagation();
            onCellChange(realIdx, col.key, e.target.value);
            setEditing(false);
          }}
          onBlur={() => setEditing(false)}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setEditing(false); } }}
          style={{
            width: '100%', height: '100%', border: 'none', fontSize: 12,
            background: 'transparent', outline: 'none', cursor: 'pointer',
          }}>
          <option value="">--</option>
          {col.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
    }
    const _selOpt = col.options.find(o => o.value === value);
  const selectedLabel = _selOpt?.displayLabel ?? _selOpt?.label ?? (value ?? '');
    // col.selectArrow: 고르는 칸임을 보여 주는 ▼ 표시 (빈 값이면 흐린 '선택'). 켠 컬럼만 적용
    if (col.selectArrow) {
      const empty = selectedLabel === '' || selectedLabel === null || selectedLabel === undefined;
      return (
        <span onClick={(e) => {
          e.stopPropagation();
          onCellClick?.(realIdx, colIdx);
          setEditing(true);
        }} style={{ display: 'flex', alignItems: 'center', width: '100%', height: '100%', cursor: 'pointer' }}>
          <span style={{
            flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            textAlign: col.align === 'right' ? 'right' : col.align === 'center' ? 'center' : 'left',
            color: empty ? '#cbd5e1' : undefined,
          }}>{empty ? '선택' : selectedLabel}</span>
          <span style={{ flexShrink: 0, marginLeft: 4, fontSize: 9, color: '#9ca3af' }}>▼</span>
        </span>
      );
    }
    return (
      <span onClick={(e) => {
        e.stopPropagation();
        onCellClick?.(realIdx, colIdx);
        setEditing(true);
      }} style={{
        display: 'flex', alignItems: 'center',
        justifyContent: col.align === 'right' ? 'flex-end' : col.align === 'center' ? 'center' : 'flex-start',
        width: '100%', height: '100%', cursor: 'pointer',
      }}>
        {selectedLabel === '' || selectedLabel === null || selectedLabel === undefined ? ' ' : selectedLabel}
      </span>
    );
  }

  // 날짜: date picker
  if (col.type === 'date') {
    return (
      <input ref={inputRef} type="date"
        value={value ?? ''}
        onFocus={() => onCellClick?.(realIdx, colIdx)}
        onChange={(e) => { e.stopPropagation(); onCellChange(realIdx, col.key, e.target.value); }}
        onKeyDown={(e) => {
          if (e.key === 'Tab' || e.key === 'Enter') {
            e.preventDefault();
            onAutoEdit?.();
            e.target.blur();
            onCellClick?.(realIdx, colIdx + (e.shiftKey ? -1 : 1));
          }
        }}
        style={{
          width: '100%', height: '100%', border: 'none', fontSize: 12,
          background: 'transparent', outline: 'none', cursor: 'pointer',
          textAlign: 'center',
        }} />
    );
  }

  // 텍스트/숫자: 클릭으로 편집
  if (editing) {
    return (
      <input ref={inputRef} type="text"
        inputMode={col.type === 'num' ? 'numeric' : 'text'}
        value={tempVal}
        onChange={(e) => {
          if (col.type === 'num') {
            const v = e.target.value;
            if (v === '' || v === '-' || /^-?(0|[1-9]\d*)\.?\d*$/.test(v)) setTempVal(v);
          } else {
            // col.maxBytes: DB varchar 바이트 한도(한글 2바이트) — 넘는 입력은 받지 않음 (inputLimit.jsx)
            setTempVal(col.maxBytes ? limitBytes(e.target.value, col.maxBytes) : e.target.value);
          }
        }}
        title={col.maxBytes ? `${limitText(col.maxBytes)} 입력할 수 있습니다` : undefined}
        onBlur={() => {
          const finalVal = col.type === 'num' ? (tempVal === '' ? '' : Number(tempVal)) : tempVal;
          onCellChange(realIdx, col.key, finalVal);
          setEditing(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === 'Tab') {
            e.preventDefault();
            onAutoEdit?.();
            e.target.blur();
            onCellClick?.(realIdx, colIdx + (e.shiftKey ? -1 : 1));
          }
          if (e.key === 'Escape') setEditing(false);
        }}
        style={{
          width: '100%', height: '100%', border: '1px solid #2196f3', borderRadius: 2,
          padding: '0 4px', fontSize: 12, boxSizing: 'border-box', outline: 'none',
          textAlign: col.type === 'num' ? 'right' : 'left',
        }} />
    );
  }

  const display = col.format ? col.format(value)
    : col.dateFmt ? applyDateFmt(value, col.dateFmt)
    : col.type === 'num'
      ? (value === null || value === undefined || value === '' ? ''
        : isNaN(Number(value)) ? value : Math.round(Number(value)).toLocaleString())
      : isDtCol(col) ? autoDtFmt(value)
      : (value ?? '');

  return (
    <span onClick={() => {
      onCellClick?.(realIdx, colIdx);
      setTempVal(value === null || value === undefined ? '' : String(col.type === 'num' ? (Number(value) || 0) : value));
      setEditing(true);
    }} style={{ display: 'flex', alignItems: 'center', justifyContent: col.type === 'num' || col.align === 'right' ? 'flex-end' : col.align === 'center' ? 'center' : 'flex-start', width: '100%', height: '100%', cursor: 'text' }}>
      {display === '' || display === null || display === undefined ? '\u00A0' : display}
    </span>
  );
});

/* ── 가상 스크롤 tbody (memo) ── */
const VirtualBody = memo(({
  sortedData, cols, selectedRow, selectedCell, cancelField, onCellChange,
  handleRowClick, handleRowDblClick, onCellClick, onCellDblClick, onCellSingleClick, cellClassName, rowClassName, getFreezeStyle,
  startIdx, endIdx, topPad, bottomPad, onAutoEdit, rowProps,
}) => (
  <tbody>
    {topPad > 0 && (
      <tr style={{ height: topPad }} aria-hidden="true">
        <td colSpan={cols.length} style={{ padding: 0, border: 'none' }} />
      </tr>
    )}
    {Array.from({ length: endIdx - startIdx }, (_, i) => {
      const realIdx = startIdx + i;
      const row = sortedData[realIdx];
      return (
        <tr key={realIdx}
          {...(rowProps ? rowProps(row, realIdx) : {})}
          className={`${realIdx % 2 ? 'odd' : ''} ${selectedRow === realIdx ? 'selected' : ''} ${row[cancelField] === 'N' ? 'cancelled' : ''} ${rowClassName ? rowClassName(row, realIdx) : ''}`}
          onDoubleClick={() => handleRowDblClick(row, realIdx)}>
          {cols.map((col, colIdx) => {
            const freezeS = getFreezeStyle ? getFreezeStyle(colIdx) : undefined;
            const cellS = col.highlight ? HIGHLIGHT_STYLE : col.cellStyle ? col.cellStyle(row) : undefined;
            const merged = freezeS ? { ...freezeS, ...(cellS || {}) } : cellS;
            const _colEditable = typeof col.editable === 'function' ? col.editable(row) : col.editable;
            const isEditable = (_colEditable || col.type === 'checkbox') && onCellChange;
            return (
              <td key={col.key}
                className={`${colAlignCls(col)} ${cellClassName ? cellClassName(row, col, realIdx) : ''} ${col.cellClassName ? col.cellClassName(row, col) : ''} ${freezeS ? 'frozen-col' : ''} ${selectedCell && selectedCell.row === realIdx && selectedCell.col === colIdx ? 'selected-cell' : ''} ${isEditable ? 'editable-cell' : ''}`}
                style={merged}
                onClick={(e) => {
                  e.stopPropagation(); handleRowClick(row, realIdx, e); onCellClick?.(realIdx, colIdx); onCellSingleClick?.(row, realIdx, col, colIdx);
                  // editable 셀 td 클릭 시 span 자동 클릭 → 편집 모드 진입
                  if (isEditable && e.target.tagName === 'TD') {
                    const span = e.target.querySelector('span');
                    if (span) span.click();
                  }
                }}
                onDoubleClick={() => { onCellDblClick?.(row, realIdx, col, colIdx); }}>
                {isEditable
                  ? <EditableCell col={col} value={row[col.key]} realIdx={realIdx} colIdx={colIdx} onCellChange={onCellChange} onCellClick={onCellClick} onAutoEdit={onAutoEdit} />
                  : (col.format ? col.format(row[col.key], row, realIdx)
                    : col.dateFmt ? applyDateFmt(row[col.key], col.dateFmt)
                    : col.type === 'num'
                      ? (row[col.key] === null || row[col.key] === undefined || row[col.key] === '' ? ''
                        : isNaN(Number(row[col.key])) ? row[col.key] : Math.round(Number(row[col.key])).toLocaleString())
                      : col.type === 'checkbox'
                        ? <input type="checkbox" checked={row[col.key] === (col.checkedValue ?? 'Y') || row[col.key] === true} disabled style={{ margin: 0 }} />
                        : col.type === 'select' && col.options
                          ? (col.options.find(o => o.value === row[col.key])?.label ?? (row[col.key] ?? ''))
                          : isDtCol(col) ? autoDtFmt(row[col.key])
                          : (row[col.key] ?? ''))}
              </td>
            );
          })}
        </tr>
      );
    })}
    {bottomPad > 0 && (
      <tr style={{ height: bottomPad }} aria-hidden="true">
        <td colSpan={cols.length} style={{ padding: 0, border: 'none' }} />
      </tr>
    )}
  </tbody>
));

const DataGrid = ({
  menuId,
  gridId = 'dw_1',
  columns,
  data = [],
  loading = false,
  emptyMessage = '조회 버튼을 눌러 데이터를 조회하세요.',
  excelName = 'export',
  sheetName = 'Sheet1',
  cancelField = 'live_yn',
  showFooter = true,
  rowHeight = 29,
  overscan = 10,
  onRowClick,
  onRowDblClick,
  onCellChange,
  onCellDblClick,
  onCellSingleClick,
  extraContextMenus = [],
  cellClassName,
  rowClassName,
  fitWidth = true,
  onAlert,
  selectedRowIndex,
  containerClassName,
  rowProps,
  excelMask,      // [CCSFG 2026-10-23] 고객관리 화면: 엑셀 전환 때 개인정보 '*' (excelMask.js)
}) => {
  const [internalAlertMsg, setInternalAlertMsg] = useState('');
  const [internalConfirm, setInternalConfirm] = useState({ show: false, message: '', onOk: null });
  const [internalAlertType, setInternalAlertType] = useState('info');
  const showAlert = useCallback((msg, type = 'info') => {
    if (onAlert) onAlert(msg, type);
    else { setInternalAlertMsg(msg); setInternalAlertType(type); }
  }, [onAlert]);
  const showConfirm = useCallback((msg, onOk) => {
    setInternalConfirm({ show: true, message: msg, onOk });
  }, []);
  const grid = useGridConfig(menuId, gridId, columns, { onAlert: showAlert, onConfirm: showConfirm });

  const [selectedRow, setSelectedRow] = useState(null);   // 정렬된 자리 번호 (화면 강조용)
  const [selectedCell, setSelectedCell] = useState(null); // { row, col }
  const [sortConfig, setSortConfig]   = useState({ key: null, dir: null });
  const [contextMenu, setContextMenu] = useState(null);
  const [scrollTop, setScrollTop]     = useState(0);
  const [viewHeight, setViewHeight]   = useState(600);

  const scrollRef = useRef(null);
  const footerRef = useRef(null);
  const viewRef   = useRef(null);
  const rafRef    = useRef(null);

  const cols = grid.visibleColumns;

  /* ── 가로 고정(freeze) 스타일 계산 ── */
  const freezeIndex = grid.freezeColKey
    ? cols.findIndex(c => c.key === grid.freezeColKey)
    : -1;

  const getFreezeStyle = useCallback((colIdx) => {
    if (freezeIndex < 0 || colIdx > freezeIndex) return undefined;
    let left = 0;
    for (let i = 0; i < colIdx; i++) {
      left += grid.colWidths[cols[i].key] || cols[i].width || 80;
    }
    return { position: 'sticky', left, zIndex: 3 };
  }, [freezeIndex, cols, grid.colWidths]);

  const getFreezeHeadStyle = useCallback((colIdx) => {
    if (freezeIndex < 0 || colIdx > freezeIndex) return undefined;
    let left = 0;
    for (let i = 0; i < colIdx; i++) {
      left += grid.colWidths[cols[i].key] || cols[i].width || 80;
    }
    return { position: 'sticky', left, zIndex: 4 };
  }, [freezeIndex, cols, grid.colWidths]);

  /* ── 정렬 (useMemo) ── */
  const toggleSort = (key) => {
    setSortConfig(prev => {
      if (prev.key === key) {
        if (prev.dir === 'asc')  return { key, dir: 'desc' };
        if (prev.dir === 'desc') return { key: null, dir: null };
      }
      return { key, dir: 'asc' };
    });
  };

  const sortedData = useMemo(() => {
    if (!sortConfig.key) return data;
    // 소계행이 포함된 데이터는 그룹 구조를 유지하기 위해 정렬 건너뜀
    if (data.some(r => r._isSubtotal)) return data;
    const sorted = [...data];
    sorted.sort((a, b) => {
      let va = a[sortConfig.key], vb = b[sortConfig.key];
      const col = columns.find(c => c.key === sortConfig.key);
      if (col?.type === 'num') { va = Number(va) || 0; vb = Number(vb) || 0; }
      else { va = String(va || ''); vb = String(vb || ''); }
      if (va < vb) return sortConfig.dir === 'asc' ? -1 : 1;
      if (va > vb) return sortConfig.dir === 'asc' ? 1 : -1;
      return 0;
    });
    return sorted;
  }, [data, sortConfig, columns]);

  /* ── 정렬 인덱스 ↔ 원본 data 인덱스 ── */
  // [CCSFG 2026-12-14] 줄 클릭(onRowClick·onRowDblClick)도 칸 편집처럼 원본 data 번호로 넘긴다.
  //   정렬된 번호를 넘기면 화면이 data[번호] 로 찾을 때 다른 줄이 골라졌다(매장 등록: 매장ID 정렬 뒤 다른 매장 정보).
  //   selectedRowIndex(화면이 주는 원본 번호)도 정렬된 자리로 바꿔 강조한다.
  const toOrigIdx = useCallback((sortedIdx) => {
    if (!sortConfig.key || sortedData === data) return sortedIdx;
    const row = sortedData[sortedIdx];
    const uid = row?._uid;
    const i = uid != null ? data.findIndex(r => r._uid === uid) : data.indexOf(row);
    return i >= 0 ? i : sortedIdx;
  }, [sortConfig.key, sortedData, data]);
  const toSortedIdx = useCallback((origIdx) => {
    if (!sortConfig.key || sortedData === data || origIdx == null || origIdx < 0) return origIdx;
    const row = data[origIdx];
    const i = sortedData.indexOf(row);
    return i >= 0 ? i : origIdx;
  }, [sortConfig.key, sortedData, data]);
  useEffect(() => {
    if (selectedRowIndex !== undefined && selectedRowIndex !== null) setSelectedRow(toSortedIdx(selectedRowIndex));
  }, [selectedRowIndex, toSortedIdx]);

  const wrappedCellChange = useCallback((sortedIdx, key, value) => {
    if (!onCellChange) return;
    if (!sortConfig.key) return onCellChange(sortedIdx, key, value);
    const row = sortedData[sortedIdx];
    const uid = row?._uid;
    const origIdx = uid != null ? data.findIndex(r => r._uid === uid) : data.indexOf(row);
    onCellChange(origIdx >= 0 ? origIdx : sortedIdx, key, value);
  }, [onCellChange, sortConfig.key, sortedData, data]);

  const wrappedCellDblClick = useCallback((row, sortedIdx, col, colIdx) => {
    if (!onCellDblClick) return;
    if (!sortConfig.key) return onCellDblClick(row, sortedIdx, col, colIdx);
    const uid = row?._uid;
    const origIdx = uid != null ? data.findIndex(r => r._uid === uid) : data.indexOf(row);
    onCellDblClick(row, origIdx >= 0 ? origIdx : sortedIdx, col, colIdx);
  }, [onCellDblClick, sortConfig.key, sortedData, data]);

  /* ── 합계 (useMemo) ── */
  const { totals, liveCount } = useMemo(() => {
    const sum = {};
    let live = 0;
    if (showFooter) {
      const numCols = cols.filter(c => c.type === 'num' && hasFooter(c));
      const numKeys = numCols.map(c => c.key);
      for (const row of data) {
        if (row[cancelField] !== 'N' && !row._isSubtotal) {
          live++;
          for (const k of numKeys) sum[k] = (sum[k] || 0) + (Number(row[k]) || 0);
        }
      }
      const avgKeys = numCols.filter(c => c.footerType === 'avg').map(c => c.key);
      if (live > 0) for (const k of avgKeys) sum[k] = Math.round(sum[k] / live);
    } else {
      live = data.filter(r => r[cancelField] !== 'N' && !r._isSubtotal).length;
    }
    return { totals: sum, liveCount: live };
  }, [data, cols, cancelField, showFooter]);

  /* ── 가상 스크롤 계산 ── */
  const totalHeight = sortedData.length * rowHeight;
  const startIdx = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const visibleCount = Math.ceil(viewHeight / rowHeight) + overscan * 2;
  const endIdx = Math.min(sortedData.length, startIdx + visibleCount);
  const topPad = startIdx * rowHeight;
  const bottomPad = Math.max(0, totalHeight - endIdx * rowHeight);

  /* ── 스크롤/리사이즈 이벤트 (RAF 스로틀) ── */
  const onScroll = useCallback((e) => {
    const target = e.target;
    if (footerRef.current) footerRef.current.scrollLeft = target.scrollLeft;
    if (rafRef.current) return;                   // 이미 예약된 RAF가 있으면 skip
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      setScrollTop(target.scrollTop);
    });
  }, []);

  // RAF cleanup
  useEffect(() => {
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, []);

  // viewHeight 측정 (ResizeObserver)
  const roRef = useRef(null);
  const measuredRef = useCallback((node) => {
    if (roRef.current) { roRef.current.disconnect(); roRef.current = null; }
    if (!node) return;
    viewRef.current = node;
    scrollRef.current = node;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const h = entry.contentRect.height;
        if (h > 0) setViewHeight(h);
      }
    });
    ro.observe(node);
    roRef.current = ro;
  }, []);

  /* ── 선택 행이 화면 밖이면 스크롤 이동 (키보드 이동 시) ── */
  const scrollRowIntoView = useCallback((rowIdx) => {
    const el = scrollRef.current;
    if (!el || rowIdx == null) return;
    // thead가 sticky라 헤더 높이만큼은 항상 가려진다 → 그만큼 보정
    const headH = el.querySelector('thead')?.offsetHeight || 0;
    const rowTop = rowIdx * rowHeight;                 // 헤더 아래 기준 행 위치
    if (rowTop < el.scrollTop) el.scrollTop = rowTop;                                   // 위로 벗어남
    else if (headH + rowTop + rowHeight > el.scrollTop + el.clientHeight)               // 아래로 벗어남
      el.scrollTop = headH + rowTop + rowHeight - el.clientHeight;
  }, [rowHeight]);

  /* ── 키보드 셀 이동 ── */
  const autoEditRef = useRef(false);
  const triggerAutoEdit = useCallback(() => { autoEditRef.current = true; }, []);
  const handleGridKeyDown = useCallback((e) => {
    const tag = e.target.tagName;
    // Ctrl+C: 선택된 셀 값 클립보드 복사
    if ((e.ctrlKey || e.metaKey) && e.key === 'c' && selectedCell && tag !== 'INPUT' && tag !== 'TEXTAREA') {
      const row = sortedData[selectedCell.row];
      const col = cols[selectedCell.col];
      if (row && col) {
        const v = row[col.key];
        const text = col.format ? plainFmt(col, v, row, selectedCell.row)
          : col.dateFmt ? applyDateFmt(v, col.dateFmt)
          : col.type === 'num' ? (v === null || v === undefined || v === '' ? '' : isNaN(Number(v)) ? String(v) : Math.round(Number(v)).toLocaleString())
          : isDtCol(col) ? autoDtFmt(v)
          : String(v ?? '');
        navigator.clipboard.writeText(String(text)).catch(() => {});
      }
      return;
    }
    // 드롭다운(SELECT)은 모든 방향키를 드롭다운 자체에서 처리하도록 차단
    if (tag === 'SELECT' || tag === 'TEXTAREA') return;
    // INPUT 편집 중: 좌우는 텍스트 커서 이동이므로 차단, 상하만 셀 이동 허용
    if (tag === 'INPUT') {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      autoEditRef.current = true;  // 이동 후 자동 편집 진입
      e.target.blur();
    }
    if (!selectedCell) return;
    const { row, col: c } = selectedCell;
    const maxRow = sortedData.length - 1;
    const maxCol = cols.length - 1;
    let nextRow = row, nextCol = c;
    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) { nextCol = c > 0 ? c - 1 : maxCol; if (nextCol === maxCol && c === 0) nextRow = Math.max(0, row - 1); }
      else { nextCol = c < maxCol ? c + 1 : 0; if (nextCol === 0 && c === maxCol) nextRow = Math.min(maxRow, row + 1); }
    } else if (e.key === 'ArrowRight') { nextCol = Math.min(maxCol, c + 1); }
    else if (e.key === 'ArrowLeft') { nextCol = Math.max(0, c - 1); }
    else if (e.key === 'ArrowDown') { nextRow = Math.min(maxRow, row + 1); }
    else if (e.key === 'ArrowUp') { nextRow = Math.max(0, row - 1); }
    else return;
    if (nextRow !== row || nextCol !== c) {
      e.preventDefault();
      setSelectedCell({ row: nextRow, col: nextCol });
      setSelectedRow(nextRow);
      // 키보드로 행이 바뀌면 부모에 알림 (마스터-디테일 동기화: 클릭과 동일하게 onRowClick 호출)
      if (nextRow !== row) { scrollRowIntoView(nextRow); onRowClick?.(sortedData[nextRow], toOrigIdx(nextRow)); }
    }
  }, [selectedCell, sortedData, cols, onRowClick, scrollRowIntoView, toOrigIdx]);

  // 상하 이동 후 자동 편집 진입
  useEffect(() => {
    if (!autoEditRef.current || !selectedCell) return;
    autoEditRef.current = false;
    requestAnimationFrame(() => {
      const td = scrollRef.current?.querySelector('td.selected-cell');
      if (!td) return;
      const span = td.querySelector('span');
      if (span) { span.click(); return; }
      const input = td.querySelector('input[type="checkbox"]');
      if (input) input.focus();
    });
  }, [selectedCell]);

  /* ── 우클릭 ── */
  const ctxElRef = useRef(null);   // 메뉴를 연 표 요소 — 기본 엑셀 이름(메뉴-서브 탭 날짜)을 그 화면에서 읽음
  const onBodyContext = (e) => { e.preventDefault(); ctxElRef.current = e.currentTarget; setContextMenu({ x: e.clientX, y: e.clientY }); };
  const closeContextMenu = () => setContextMenu(null);

  /* ── 엑셀 ── */
  const exportExcel = async () => {
    closeContextMenu();
    if (sortedData.length === 0) { showAlert('데이터가 없습니다.'); return; }
    if (!canSaveFile()) return;   // [CCSFG] 계정·화면 파일 저장 권한 (PB [파일로 저장])
    let src = sortedData;
    if (excelMask) {
      try { src = await maskRowsForExport(sortedData, excelMask); } catch (e) { showAlert(e.message || '개인정보 가리기에 실패했습니다.'); return; }
    }
    const header = cols.map(c => (c.group ? `${c.group} ${c.label}` : c.label));
    const rows   = src.map(row =>
      cols.map(c => {
        const v = row[c.key];
        if (c.format) return plainFmt(c, v, row);
        if (c.dateFmt) return applyDateFmt(v, c.dateFmt);
        if (c.type === 'num') return Number(v) || 0;
        if (isDtCol(c)) return autoDtFmt(v);
        return v ?? '';
      })
    );
    if (showFooter) {
      rows.push(cols.map((col, i) => {
        if (i === 0 && !hasFooter(col)) return `합계 (${liveCount}건)`;
        if (col.footerValue) return col.footerValue(totals, liveCount);
        return hasFooter(col) ? (totals[col.key] || 0) : '';   // 비율·단가처럼 더하지 않는 칸은 빈칸(화면과 같게)
      }));
    }
    const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
    ws['!cols'] = cols.map(c => ({ wpx: grid.colWidths[c.key] || c.width }));

    /* ── type:'num' 컬럼에 천단위 콤마 서식 적용 ── */
    const numColIndexes = cols.reduce((arr, c, i) => {
      if (c.type === 'num' && !c.format) arr.push(i);
      return arr;
    }, []);
    if (numColIndexes.length > 0) {
      const totalRows = rows.length;       // 데이터 + 합계
      for (const ci of numColIndexes) {
        for (let ri = 0; ri < totalRows; ri++) {
          const cellRef = XLSX.utils.encode_cell({ r: ri + 1, c: ci }); // +1: 헤더 행 건너뜀
          if (ws[cellRef] && ws[cellRef].t === 'n') {
            ws[cellRef].z = '#,##0';
          }
        }
      }
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    // excelName 을 주지 않은 화면(기본 'export')은 '메뉴 이름-서브 탭 날짜' (2026-10-23 사용자 지시)
    XLSX.writeFile(wb, `${excelName === 'export' ? autoExcelName(ctxElRef.current) : excelName}.xlsx`);
  };

  /* ── 행 클릭 ── */
  const handleRowClick = useCallback((row, idx, e) => {
    setSelectedRow(idx);
    onRowClick?.(row, toOrigIdx(idx), e);
  }, [onRowClick, toOrigIdx]);

  const handleRowDblClick = useCallback((row, idx) => {
    onRowDblClick?.(row, toOrigIdx(idx));
  }, [onRowDblClick, toOrigIdx]);

  const handleCellClick = useCallback((rowIdx, colIdx) => {
    setSelectedCell({ row: rowIdx, col: colIdx });
  }, []);

  /* ── 렌더링: 로딩 / 빈 데이터 ── */
  if (loading) {
    return (
      <div className="data-grid-wrap" style={{ height: '100%' }}>
        <div className="grid-loading"><div className="spinner" /><span>{typeof loading === 'string' ? loading : '조회 중...'}</span></div>
      </div>
    );
  }

  if (sortedData.length === 0) {
    return (
      <div className="data-grid-wrap" style={{ height: '100%' }}>
        <div className="grid-empty">{emptyMessage}</div>
      </div>
    );
  }

  return (
    <>
      <div
        className={`data-grid-container${containerClassName ? ' ' + containerClassName : ''}`}
        onContextMenu={onBodyContext}
        style={{ height: '100%', display: 'flex', flexDirection: 'column' }}
      >
        {/* ── 스크롤 영역 (thead + 가상 tbody) ── */}
        <div
          className="data-grid-scroll"
          ref={measuredRef}
          style={{ flex: 1, overflowX: 'auto', overflowY: 'auto', outline: 'none' }}
          tabIndex={0}
          onKeyDown={handleGridKeyDown}
          onScroll={onScroll}
        >
          <table className="data-grid" style={fitWidth ? undefined : { width: 'auto' }}>
            {/* 묶음 제목 줄이 있으면 첫 줄이 합친 칸이라 너비를 따로 정해 준다 */}
            {cols.some(c => c.group) && <colgroup>{cols.map(c => <col key={c.key} style={{ width: grid.colWidths[c.key] || c.width }} />)}</colgroup>}
            <thead>
              {/* [2026-12-17] col.group: 옆 칸과 묶는 윗줄 제목 (같은 group 이 이어지면 한 칸으로 합침) — 사용: SuwRtvTermAll(직원 이름) */}
              {cols.some(c => c.group) && (
                <tr>
                  {cols.reduce((a, c, i) => {
                    const last = a[a.length - 1];
                    if (c.group && last && last.group === c.group) last.span += 1;
                    else a.push({ group: c.group || '', span: 1, i });
                    return a;
                  }, []).map(g => (
                    <th key={g.i} colSpan={g.span} className="center" title={g.group || undefined}
                      style={{ cursor: 'default', borderBottomWidth: 1, ...(g.span === 1 ? getFreezeHeadStyle(g.i) || {} : {}) }}>{g.group}</th>
                  ))}
                </tr>
              )}
              <tr>
                {cols.map((col, colIdx) => {
                  const hp = grid.getHeaderProps(col);
                  const freezeS = getFreezeHeadStyle(colIdx);
                  return (
                    <th key={col.key}
                      {...hp}
                      title={col.headerTitle || undefined}
                      style={{
                        width: grid.colWidths[col.key], minWidth: grid.colWidths[col.key],
                        ...(freezeS || {}),
                        ...(col.headerStyle || {}),
                      }}
                      className={`sortable ${colAlignCls(col)} ${freezeS ? 'frozen-col' : ''}${col.headerClassName ? ' ' + col.headerClassName : ''}${col.cellClassName ? ' ' + col.cellClassName() : ''}`}
                      onClick={() => toggleSort(col.key)}>
                      {col.label}
                      {col.headerTip && (
                        <span onClick={(e) => e.stopPropagation()} style={{ cursor: 'default' }}>
                          <InfoTip text={col.headerTip} width={col.headerTipWidth} />
                        </span>
                      )}
                      {sortConfig.key === col.key && (
                        <span className="sort-indicator active">{sortConfig.dir === 'asc' ? '▲' : '▼'}</span>
                      )}
                      {/* 라벨 아래 줄에 붙는 헤더 전용 조작(열 일괄 체크 버튼 등). 헤더 높이가 그만큼 늘어난다.
                          label 은 문자열로 둬야 엑셀 헤더·숨김 컬럼 메뉴가 깨지지 않으므로 따로 받는다.
                          클릭이 정렬로 번지지 않게 막는다. */}
                      {col.headerExtra && (
                        <div onClick={(e) => e.stopPropagation()}
                          style={{ marginTop: 3, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 4, cursor: 'default' }}>
                          {col.headerExtra}
                        </div>
                      )}
                      <div className="col-resize-handle"
                        onMouseDown={(e) => grid.onResizeStart(e, col.key)}
                        onClick={(e) => e.stopPropagation()} />
                    </th>
                  );
                })}
              </tr>
            </thead>
            <VirtualBody
              sortedData={sortedData}
              cols={cols}
              selectedRow={selectedRow}
              selectedCell={selectedCell}
              cancelField={cancelField}
              onCellChange={wrappedCellChange}
              handleRowClick={handleRowClick}
              handleRowDblClick={handleRowDblClick}
              onCellClick={handleCellClick}
              onCellDblClick={wrappedCellDblClick}
              onCellSingleClick={onCellSingleClick}
              cellClassName={cellClassName}
              rowClassName={rowClassName}
              getFreezeStyle={getFreezeStyle}
              startIdx={startIdx}
              endIdx={endIdx}
              topPad={topPad}
              bottomPad={bottomPad}
              onAutoEdit={triggerAutoEdit}
              rowProps={rowProps}
            />
          </table>
        </div>

        {/* ── 하단 고정 합계 ── */}
        {showFooter && (
          <div
            className="data-grid-footer"
            ref={footerRef}
            style={{ flexShrink: 0, overflowX: 'hidden' }}
          >
            <table className="data-grid" style={fitWidth ? undefined : { width: 'auto' }}>
              <tfoot>
                <tr>
                  {cols.map((col, i) => {
                    const freezeS = getFreezeStyle(i);
                    // '합계 (N건)' 글자는 첫 칸. 둘째 칸에 합계가 없을 때만 두 칸에 걸친다
                    // (2026-12-10 사용자 신고: 둘째 칸이 금액인 표에서 그 합계가 가려짐). 첫 칸 자체가 합계 칸이면 값을 보인다
                    const labelOn0 = !hasFooter(cols[0]);
                    const span2 = labelOn0 && cols[1] && !hasFooter(cols[1]);
                    if (i === 0 && labelOn0) {
                      const col1 = span2 ? cols[1] : null;
                      const w0 = grid.colWidths[cols[0].key] || cols[0].width;
                      const w1 = col1 ? (grid.colWidths[col1.key] || col1.width) : 0;
                      const label = `합계 (${liveCount}건)`;
                      const short = !col1 && footTextW(label) > w0 - 17;   // 좁은 첫 칸(시간대 등)은 '합계'만
                      return (
                        <td key={col.key} colSpan={col1 ? 2 : 1} title={short ? label : undefined}
                          className={`center ${freezeS ? 'frozen-col' : ''}`}
                          style={{
                            width: w0 + w1,
                            minWidth: w0 + w1,
                            ...(freezeS || {}),
                            ...(col.headerStyle || {}),
                          }}>
                          {short ? '합계' : label}
                        </td>
                      );
                    }
                    if (i === 1 && span2) return null;
                    const sumText = !col.footerValue && hasFooter(col) ? numFmt(totals[col.key]) : '';
                    return (
                      <td key={col.key}
                        className={`${colAlignCls(col)} ${freezeS ? 'frozen-col' : ''}`}
                        style={{
                          width: grid.colWidths[col.key], minWidth: grid.colWidths[col.key],
                          ...(sumText ? footFit(String(sumText), grid.colWidths[col.key] || col.width) : null),
                          ...(freezeS || {}),
                          ...(col.headerStyle || {}),
                        }}>
                        {col.footerValue
                          /* 비율처럼 합산·단순평균이 틀리는 열은 화면이 합계값을 직접 준다.
                             예) 사용률 = 사용 합계 ÷ 발행 합계 (행별 % 를 더하거나 평균 내면 틀림) */
                          ? col.footerValue(totals, liveCount)
                          : sumText}
                      </td>
                    );
                  })}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* ── 본문 우클릭 메뉴 ── */}
      {contextMenu && (
        <>
          <div className="context-menu-overlay" onClick={closeContextMenu} />
          <div className="context-menu" style={{ left: contextMenu.x, top: contextMenu.y }}>
            <div className="context-menu-item" onClick={exportExcel}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
              </svg>
              엑셀 전환
            </div>
            {extraContextMenus.length > 0 && <div className="context-menu-divider" />}
            {extraContextMenus.map((item, i) => (
              <div key={i} className="context-menu-item" onClick={() => { closeContextMenu(); item.onClick?.(); }}>
                {item.icon || null}{item.label}
              </div>
            ))}
            <div className="context-menu-divider" />
            <div className="context-menu-item" onClick={() => { closeContextMenu(); grid.saveConfig(); }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>
              </svg>
              화면 구성 저장
            </div>
            <div className="context-menu-item" onClick={() => { closeContextMenu(); grid.resetConfig(); }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 105.16-10.49L1 10"/>
              </svg>
              화면 구성 초기화
            </div>
            <div className="context-menu-divider" />
            <div className="context-menu-item" onClick={() => { closeContextMenu(); openScreenHelp(); }}>❓ 이 화면 설명</div>
            {/* [CCSFG] CC 계정 전용 — 이 화면의 조회 SQL (sqlView.js · SqlViewDialog.jsx) */}
            {sqlViewOn() && (<>
              <div className="context-menu-divider" />
              <div className="context-menu-item" onClick={() => { closeContextMenu(); openSqlView(); }}>🧾 SQL 보기</div>
              <div className="context-menu-item" onClick={() => { closeContextMenu(); openManualShot(); }}>🖼 안내서 그림 저장</div>
            </>)}
          </div>
        </>
      )}

      {/* ── 헤더 우클릭 메뉴 ── */}
      <GridHeaderMenu grid={grid} columns={columns} />

      {!onAlert && <AlertDialog show={!!internalAlertMsg} message={internalAlertMsg} type={internalAlertType} onClose={() => setInternalAlertMsg('')} />}
      <ConfirmDialog
        show={internalConfirm.show}
        message={internalConfirm.message}
        onConfirm={() => { setInternalConfirm(prev => ({ ...prev, show: false })); internalConfirm.onOk?.(); }}
        onCancel={() => setInternalConfirm(prev => ({ ...prev, show: false }))}
      />
    </>
  );
};

export default DataGrid;