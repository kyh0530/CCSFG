/**
 * 직원 근무표 관리 (SuserWorkMon.jsx)
 * 월간 캘린더 - 상단 시프트 선택 + 드래그 배정
 *
 * UX:
 *   1. 상단에서 시프트(오픈/미들/마감...) 또는 '배정해제' 선택
 *   2. 캘린더에서 마우스 드래그(또는 클릭)로 여러 셀에 일괄 배정
 *   3. 마우스 업 → 선택된 셀들에 API 호출
 */
import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { apiFetchRaw } from './fetchUtils';
import * as XLSX from 'xlsx';   // vite alias → xlsx-js-style (셀 색상 지원)
import './page-common.css';

const MENU_ID = 'm_suser_work_mon';

/* ── PB BGR → CSS hex ── */
const bgrToHex = (bgr, skipWhite = true) => {
  const v = parseInt(bgr, 10);
  if (v == null || isNaN(v)) return null;
  if (skipWhite && v === 16777215) return null;  // 흰색 배경은 기본색 사용
  const r = v & 0xFF;
  const g = (v >> 8) & 0xFF;
  const b = (v >> 16) & 0xFF;
  return `#${r.toString(16).padStart(2,'0')}${g.toString(16).padStart(2,'0')}${b.toString(16).padStart(2,'0')}`;
};

const DOW_NAMES = ['일','월','화','수','목','금','토'];

const DEFAULT_COLORS = {
  T: { bg: '#dbeafe', color: '#1e40af' },
  A: { bg: '#f3e8ff', color: '#6b21a8' },
  I: { bg: '#d1fae5', color: '#065f46' },
  O: { bg: '#fee2e2', color: '#991b1b' },
  D: { bg: '#fef3c7', color: '#92400e' },
};

/* ── 시프트의 배경/글자색 결정 ── */
const getShiftColors = (shift) => {
  const dc = DEFAULT_COLORS[shift.SUWS_ST] || DEFAULT_COLORS.A;
  const bg = bgrToHex(shift.SUWS_DP_COLOR, true) || dc.bg;       // 흰색 배경 → 기본색 폴백
  const fg = bgrToHex(shift.SUWS_DP_COLOR_TEXT, false) || dc.color; // 검정(0) 유효, null만 폴백
  return { bg, fg };
};

/* ── 스타일 ── */
const S = {
  calWrap: {
    background: '#fff', border: '1px solid #e5e7eb', borderRadius: 10,
    overflow: 'auto', boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
    flex: 1, minHeight: 0, userSelect: 'none',
  },
  headerCell: {
    padding: '6px 2px', fontSize: 11, fontWeight: 600, color: '#6b7280',
    textAlign: 'center', borderBottom: '2px solid #e5e7eb',
    borderRight: '1px solid #f0f1f3', position: 'sticky', top: 0,
    background: '#f9fafb', zIndex: 2, lineHeight: 1.3,
  },
  empCell: {
    padding: '6px 10px', fontSize: 13, fontWeight: 600,
    borderBottom: '1px solid #f0f1f3', borderRight: '2px solid #e5e7eb',
    background: '#fafbfc', position: 'sticky', left: 0, zIndex: 1,
    display: 'flex', alignItems: 'center', gap: 4, minWidth: 100,
  },
  dayCell: {
    padding: '3px 2px', textAlign: 'center', borderBottom: '1px solid #f0f1f3',
    borderRight: '1px solid #f0f1f3', cursor: 'crosshair', minHeight: 36,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    transition: 'background 0.05s',
  },
  summaryCell: {
    padding: '6px 4px', textAlign: 'center', fontSize: 11, fontWeight: 600,
    color: '#6b7280', borderBottom: '1px solid #f0f1f3',
    borderLeft: '2px solid #e5e7eb', background: '#fafbfc',
    position: 'sticky', right: 0, zIndex: 1,
  },
  badge: {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    padding: '2px 4px', borderRadius: 4, fontSize: 10, fontWeight: 700,
    letterSpacing: 0.3, width: '100%', maxWidth: 38, pointerEvents: 'none',
  },
  monthNav: { display: 'flex', alignItems: 'center', gap: 8 },
  arrowBtn: {
    width: 30, height: 30, border: '1px solid #d1d5db', background: '#fff',
    borderRadius: 6, cursor: 'pointer', fontSize: 14, color: '#6b7280',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
};


export default function SuserWorkMon({ user, onClose }) {
  /* ── 병렬 API 호출용 공유 AbortController (CLAUDE.md §9) ── */
  const searchCtrlRef = useRef(null);
  useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = useCallback((msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); }, []);

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);

  const [staff, setStaff] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [searched, setSearched] = useState(false);

  /* ── 우클릭 엑셀 메뉴 위치 ── */
  const [contextMenu, setContextMenu] = useState(null);  // { x, y } | null

  /* ── 선택된 시프트 (상단 팔레트) ── */
  const [selectedShift, setSelectedShift] = useState(null);  // shift object or '__REMOVE__'

  /* ── 미저장 변경 사항 추적: Map<"suserId-day", { type:'assign'|'remove', shift }> ── */
  const [pendingChanges, setPendingChanges] = useState(new Map());
  const hasChanges = pendingChanges.size > 0;

  /* ── 드래그 상태 ── */
  const [dragging, setDragging] = useState(false);
  const [dragCells, setDragCells] = useState(new Set()); // "suserId-day" 세트
  const dragStartRef = useRef(null);  // { suserId, day }

  const changeMonth = useCallback((delta) => {
    let m = month + delta, y = year;
    if (m > 12) { m = 1; y++; }
    if (m < 1) { m = 12; y--; }
    setYear(y); setMonth(m);
  }, [year, month]);

  const daysInMonth = useMemo(() => new Date(year, month, 0).getDate(), [year, month]);

  const assignMap = useMemo(() => {
    const map = {};
    for (const a of assignments) {
      const day = parseInt((a.SUW_DT || '').substring(8, 10), 10);
      if (day > 0) map[`${a.SUSER_ID}-${day}`] = a;
    }
    return map;
  }, [assignments]);

  const shiftMap = useMemo(() => {
    const map = {};
    for (const s of shifts) map[s.SUWS_ID] = s;
    return map;
  }, [shifts]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') {
      showMsg('매장을 선택하세요.', 'warning'); return;
    }
    setLoading(true);
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };
    try {
      const params = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id };
      const [staffRes, shiftRes, calRes] = await Promise.all([
        apiFetchRaw('/api/suser-work-mon/staff', params, opts),
        apiFetchRaw('/api/suser-work-mon/shifts', params, opts),
        apiFetchRaw('/api/suser-work-mon/calendar', { ...params, year, month }, opts),
      ]);
      setStaff(staffRes || []);
      setShifts(shiftRes || []);
      setAssignments(calRes || []);
      setSearched(true);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, year, month, showMsg]);

  /* ── 시프트 로드 후 첫 항목 자동 선택 (doSearch 의존성에서 분리) ── */
  useEffect(() => {
    if (shifts.length > 0 && !selectedShift) setSelectedShift(shifts[0]);
  }, [shifts, selectedShift]);

  useEffect(() => { if (searched) doSearch(); }, [year, month]); // eslint-disable-line
  const initRef = useRef(true);
  useEffect(() => {
    if (initRef.current) { initRef.current = false; return; }
    if (filters.s_id && filters.shop_id && filters.shop_id !== 'ALL') doSearch();
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line

  /* ── 드래그: mousedown ── */
  const handleMouseDown = useCallback((suserId, day, e) => {
    if (e.button !== 0) return;  // 좌클릭만 드래그 배정 (우클릭은 엑셀 컨텍스트 메뉴)
    if (shifts.length === 0) {
      showMsg('등록된 시프트가 없습니다. 근태 기초정보 등록 화면에서 시프트를 먼저 추가하세요.', 'warning');
      return;
    }
    if (!selectedShift) { showMsg('상단에서 배정할 시프트를 먼저 선택하세요.', 'info'); return; }
    e.preventDefault();
    setDragging(true);
    dragStartRef.current = { suserId, day };
    setDragCells(new Set([`${suserId}-${day}`]));
  }, [selectedShift, shifts.length, showMsg]);

  /* ── 드래그: mouseover (같은 직원 행에서만) ── */
  const handleMouseOver = useCallback((suserId, day) => {
    if (!dragging || !dragStartRef.current) return;
    // 같은 직원 행에서만 드래그 허용
    if (suserId !== dragStartRef.current.suserId) return;
    const startDay = dragStartRef.current.day;
    const minD = Math.min(startDay, day);
    const maxD = Math.max(startDay, day);
    const newCells = new Set();
    for (let d = minD; d <= maxD; d++) {
      newCells.add(`${suserId}-${d}`);
    }
    setDragCells(newCells);
  }, [dragging]);

  /* ── 드래그: mouseup → 로컬 변경만 (저장 버튼에서 일괄 API) ── */
  const handleMouseUp = useCallback(() => {
    if (!dragging || dragCells.size === 0) {
      setDragging(false);
      setDragCells(new Set());
      return;
    }
    setDragging(false);

    const cells = Array.from(dragCells).map(key => {
      const [suserId, dayStr] = key.split('-');
      return { suserId, day: parseInt(dayStr, 10) };
    });

    const isRemove = selectedShift === '__REMOVE__';

    // 로컬 assignments 업데이트
    setAssignments(prev => {
      let updated = [...prev];
      for (const cell of cells) {
        updated = updated.filter(a => {
          const d = parseInt((a.SUW_DT || '').substring(8, 10), 10);
          return !(a.SUSER_ID === cell.suserId && d === cell.day);
        });
        if (!isRemove) {
          const suwDt = `${year}-${String(month).padStart(2,'0')}-${String(cell.day).padStart(2,'0')}`;
          updated.push({
            SUSER_ID: cell.suserId,
            SUW_DT: `${suwDt}T00:00:00`,
            SUW_NO: 1,
            SUWS_ID: selectedShift.SUWS_ID,
            SUWS_FM_TM: selectedShift.SUWS_FM_TM || '',
            SUWS_TO_TM: selectedShift.SUWS_TO_TM || '',
            SUW_FM_TM: '', SUW_TO_TM: '',
            _dirty: true,
          });
        }
      }
      return updated;
    });

    // 변경 추적에 추가
    setPendingChanges(prev => {
      const next = new Map(prev);
      for (const cell of cells) {
        const key = `${cell.suserId}-${cell.day}`;
        if (isRemove) {
          next.set(key, { type: 'remove', suserId: cell.suserId, day: cell.day });
        } else {
          next.set(key, { type: 'assign', suserId: cell.suserId, day: cell.day, shift: selectedShift });
        }
      }
      return next;
    });

    setDragCells(new Set());
  }, [dragging, dragCells, selectedShift, year, month]);

  /* ── 전역 mouseup (드래그 끝) ── */
  useEffect(() => {
    const onUp = () => { if (dragging) handleMouseUp(); };
    window.addEventListener('mouseup', onUp);
    return () => window.removeEventListener('mouseup', onUp);
  }, [dragging, handleMouseUp]);

  /* ── 저장: 미저장 변경 일괄 API 호출 ── */
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  const doSave = useCallback(() => {
    if (pendingChanges.size === 0) { showMsg('변경된 내용이 없습니다.', 'info'); return; }

    setConfirmDlg({
      show: true,
      message: `${pendingChanges.size}건의 변경사항을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          for (const [, change] of pendingChanges) {
            const suwDt = `${year}-${String(month).padStart(2,'0')}-${String(change.day).padStart(2,'0')}`;
            if (change.type === 'remove') {
              await apiFetchRaw('/api/suser-work-mon/remove', null, {
                method: 'POST',
                body: JSON.stringify({
                  h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
                  suser_id: change.suserId, suw_dt: suwDt,
                }),
              });
            } else {
              await apiFetchRaw('/api/suser-work-mon/assign', null, {
                method: 'POST',
                body: JSON.stringify({
                  h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
                  suser_id: change.suserId, suw_dt: suwDt,
                  suws_id: change.shift.SUWS_ID,
                  suws_fm_tm: change.shift.SUWS_FM_TM || null,
                  suws_to_tm: change.shift.SUWS_TO_TM || null,
                }),
              });
            }
          }
          setPendingChanges(new Map());
          showMsg(`저장 완료: ${pendingChanges.size}건`, 'success');
          // _dirty 플래그 제거
          setAssignments(prev => prev.map(a => ({ ...a, _dirty: false })));
        } catch (e) {
          if (e.name !== 'AbortError') showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [pendingChanges, year, month, filters, showMsg]);

  const onButton = useCallback((btn) => {
    if (btn === 'search') doSearch();
    else if (btn === 'save') doSave();
    else if (btn === 'close') onClose?.();
  }, [doSearch, doSave, onClose]);

  const todayDate = (now.getFullYear() === year && now.getMonth() + 1 === month) ? now.getDate() : -1;
  const gridCols = `100px repeat(${daysInMonth}, minmax(36px, 1fr)) 56px 56px`;

  /* ── 일별 합계 (근무자수, 근무시간) ── */
  const dailySummary = useMemo(() => {
    const counts = {};  // day → 근무자수
    const hours = {};   // day → 총시간
    for (let d = 1; d <= daysInMonth; d++) { counts[d] = 0; hours[d] = 0; }
    for (const a of assignments) {
      const day = parseInt((a.SUW_DT || '').substring(8, 10), 10);
      if (day < 1 || day > daysInMonth) continue;
      const shift = shiftMap[a.SUWS_ID];
      if (!shift) continue;
      const wd = parseFloat(shift.SUWS_WORK_DAY) || 0;
      if (wd > 0) counts[day]++;
      const fm = a.SUWS_FM_TM || shift.SUWS_FM_TM || '';
      const to = a.SUWS_TO_TM || shift.SUWS_TO_TM || '';
      if (fm && to) {
        const fmMin = (parseInt(fm.substring(11,13),10)||0)*60 + (parseInt(fm.substring(14,16),10)||0);
        const toMin = (parseInt(to.substring(11,13),10)||0)*60 + (parseInt(to.substring(14,16),10)||0);
        hours[day] += (toMin - fmMin) / 60;
      }
    }
    return { counts, hours };
  }, [assignments, shiftMap, daysInMonth]);

  /* ── 엑셀 내보내기 (화면 색상 그대로, xlsx-js-style) ── */
  const exportExcel = useCallback(() => {
    setContextMenu(null);
    if (!searched || staff.length === 0) { showMsg('조회된 데이터가 없습니다.', 'warning'); return; }

    const hex = (h) => (h || '').replace('#', '').toUpperCase();
    const solid = (rgb) => ({ patternType: 'solid', fgColor: { rgb } });
    const FONT = '맑은 고딕';
    const BORDER = {
      top:    { style: 'thin', color: { rgb: 'E5E7EB' } },
      bottom: { style: 'thin', color: { rgb: 'E5E7EB' } },
      left:   { style: 'thin', color: { rgb: 'EEF0F3' } },
      right:  { style: 'thin', color: { rgb: 'EEF0F3' } },
    };

    /* 헤더 행 (직원 | 1~N일(요일) | 근무일 | 총시간) */
    const dows = [];
    const header = ['직원'];
    for (let d = 1; d <= daysInMonth; d++) {
      const dow = new Date(year, month - 1, d).getDay();
      dows.push(dow);
      header.push(`${d}\n${DOW_NAMES[dow]}`);
    }
    header.push('근무일', '총시간');

    const aoa = [header];
    const meta = [];  // 데이터 행별 스타일 메타

    /* 직원 행 */
    for (const emp of staff) {
      let workDays = 0, totalHours = 0;
      const empSt = { E: '정', C: '계', A: '알' }[emp.SUSER_EMP_ST] || '';
      const row = [emp.SUSER_NM + (empSt ? ` (${empSt})` : '')];
      const shiftPerCol = [null];  // col0 = 직원명 (시프트 없음)
      for (let d = 1; d <= daysInMonth; d++) {
        const assign = assignMap[`${emp.SUSER_ID}-${d}`];
        const shift = assign ? shiftMap[assign.SUWS_ID] : null;
        if (shift) {
          const wd = parseFloat(shift.SUWS_WORK_DAY) || 0;
          if (wd > 0) workDays += wd;
          const fm = assign.SUWS_FM_TM || shift.SUWS_FM_TM || '';
          const to = assign.SUWS_TO_TM || shift.SUWS_TO_TM || '';
          if (fm && to) {
            const fmMin = (parseInt(fm.substring(11,13),10)||0)*60 + (parseInt(fm.substring(14,16),10)||0);
            const toMin = (parseInt(to.substring(11,13),10)||0)*60 + (parseInt(to.substring(14,16),10)||0);
            totalHours += (toMin - fmMin) / 60;
          }
          row.push(shift.SUWS_PRT_NM || shift.SUWS_NM || '');
        } else {
          row.push('');
        }
        shiftPerCol.push(shift);
      }
      row.push(workDays % 1 === 0 ? workDays : Number(workDays.toFixed(1)));
      row.push(Math.round(totalHours));
      aoa.push(row);
      meta.push({ kind: 'emp', shiftPerCol });
    }

    /* 하단 합계: 근무자 수 */
    const cntRow = ['근무자'];
    for (let d = 1; d <= daysInMonth; d++) {
      const c = dailySummary.counts[d] || 0;
      cntRow.push(c > 0 ? c : '');
    }
    cntRow.push('', Object.values(dailySummary.counts).reduce((a, b) => a + b, 0));
    aoa.push(cntRow);
    meta.push({ kind: 'count' });

    /* 하단 합계: 시간합 */
    const hourRow = ['시간합'];
    for (let d = 1; d <= daysInMonth; d++) {
      const h = dailySummary.hours[d] || 0;
      hourRow.push(h > 0 ? Math.round(h) : '');
    }
    hourRow.push('', Math.round(Object.values(dailySummary.hours).reduce((a, b) => a + b, 0)));
    aoa.push(hourRow);
    meta.push({ kind: 'hours' });

    /* 시트 생성 + 열너비/헤더높이 */
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const totalCols = daysInMonth + 3;
    ws['!cols'] = [{ wpx: 96 }, ...Array.from({ length: daysInMonth }, () => ({ wpx: 42 })), { wpx: 52 }, { wpx: 52 }];
    ws['!rows'] = [{ hpx: 30 }];

    /* 헤더 스타일 (주말 색상) */
    for (let c = 0; c < totalCols; c++) {
      const ref = XLSX.utils.encode_cell({ r: 0, c });
      if (!ws[ref]) ws[ref] = { t: 's', v: '' };
      let fc = '6B7280';
      if (c >= 1 && c <= daysInMonth) {
        const dow = dows[c - 1];
        if (dow === 0) fc = 'EF4444';
        else if (dow === 6) fc = '3B82F6';
      }
      ws[ref].s = {
        fill: solid('F3F4F6'),
        font: { name: FONT, sz: 10, bold: true, color: { rgb: fc } },
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
        border: BORDER,
      };
    }

    /* 데이터/합계 셀 스타일 (시프트 색상 그대로) */
    for (let ri = 0; ri < meta.length; ri++) {
      const m = meta[ri];
      const r = ri + 1;
      for (let c = 0; c < totalCols; c++) {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (!ws[ref]) ws[ref] = { t: 's', v: '' };
        const s = {
          alignment: { horizontal: c === 0 ? 'left' : 'center', vertical: 'center' },
          border: BORDER,
          font: { name: FONT, sz: 10 },
        };
        if (m.kind === 'emp') {
          const shift = m.shiftPerCol[c];
          if (c === 0) {
            s.fill = solid('FAFBFC');
            s.font = { name: FONT, sz: 11, bold: true, color: { rgb: '111827' } };
          } else if (shift) {
            const sc = getShiftColors(shift);
            s.fill = solid(hex(sc.bg));
            s.font = { name: FONT, sz: 10, bold: true, color: { rgb: hex(sc.fg) } };
          } else if (c > daysInMonth) {  // 근무일/총시간 요약열
            s.fill = solid('FAFBFC');
            s.font = { name: FONT, sz: 10, bold: true, color: { rgb: '6B7280' } };
          }
        } else if (m.kind === 'count') {
          s.fill = solid('EFF6FF');
          s.font = { name: FONT, sz: 10, bold: true, color: { rgb: '2563EB' } };
        } else if (m.kind === 'hours') {
          s.fill = solid('F0FDF4');
          s.font = { name: FONT, sz: 10, bold: true, color: { rgb: '16A34A' } };
        }
        ws[ref].s = s;
      }
    }

    const title = `${year}년 ${month}월`;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `${title} 근무표`);
    XLSX.writeFile(wb, `근무표_${title}.xlsx`);
  }, [searched, staff, assignMap, shiftMap, dailySummary, daysInMonth, year, month, showMsg]);

  /* ── 캘린더 우클릭 → 엑셀 메뉴 ── */
  const onContext = useCallback((e) => {
    if (!searched || staff.length === 0) return;
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY });
  }, [searched, staff.length]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ search: true, save: true, close: true }}
          onButton={onButton}
        >
          {/* 월 네비게이션 */}
          <div style={S.monthNav}>
            <button type="button" style={S.arrowBtn} onClick={() => changeMonth(-1)}>◀</button>
            <span style={{ fontSize: 17, fontWeight: 700, minWidth: 120, textAlign: 'center' }}>
              {year}년 {month}월
            </span>
            <button type="button" style={S.arrowBtn} onClick={() => changeMonth(1)}>▶</button>
          </div>
        </PageToolbar>
      </div>

      {/* ── 시프트 선택 팔레트 ── */}
      {searched && shifts.length === 0 && (
        <div style={{
          display: 'flex', gap: 8, padding: '10px 16px',
          background: '#fffbeb', borderBottom: '1px solid #fde68a',
          alignItems: 'center', fontSize: 12, color: '#92400e',
        }}>
          <span style={{ fontSize: 14 }}>⚠</span>
          <span style={{ fontWeight: 600 }}>등록된 시프트가 없습니다.</span>
          <span>좌측 메뉴 [근태 기초정보 등록] 화면에서 시프트(오픈/미들/마감 등)를 먼저 추가하세요.</span>
        </div>
      )}
      {searched && shifts.length > 0 && (
        <div style={{
          display: 'flex', flexWrap: 'wrap', gap: 6, padding: '8px 16px',
          background: '#f9fafb', borderBottom: '1px solid #e5e7eb', alignItems: 'center',
        }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: '#6b7280', marginRight: 4 }}>배정:</span>
          {shifts.map(s => {
            const sc = getShiftColors(s);
            const isSelected = selectedShift && selectedShift !== '__REMOVE__' && selectedShift.SUWS_ID === s.SUWS_ID;
            const fm = s.SUWS_FM_TM ? s.SUWS_FM_TM.substring(11, 16) : '';
            const to = s.SUWS_TO_TM ? s.SUWS_TO_TM.substring(11, 16) : '';
            const timeStr = fm && to ? `${fm}~${to}` : '';
            return (
              <button type="button" key={s.SUWS_ID} onClick={() => setSelectedShift(s)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 5,
                  padding: '4px 10px', borderRadius: 6, cursor: 'pointer',
                  fontSize: 12, fontWeight: 600, transition: 'all 0.1s',
                  border: isSelected ? '2px solid #1f2937' : '1px solid #d1d5db',
                  background: isSelected ? sc.bg : '#fff',
                  color: isSelected ? sc.fg : '#374151',
                  boxShadow: isSelected ? '0 2px 8px rgba(0,0,0,0.15)' : 'none',
                  transform: isSelected ? 'scale(1.05)' : 'scale(1)',
                }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: sc.bg, flexShrink: 0 }} />
                {s.SUWS_PRT_NM || s.SUWS_NM}
                {timeStr && <span style={{ fontSize: 10, fontWeight: 400, color: isSelected ? sc.fg : '#9ca3af' }}>{timeStr}</span>}
              </button>
            );
          })}

          {/* 배정 해제 버튼 */}
          <button type="button" onClick={() => setSelectedShift('__REMOVE__')}
            style={{
              display: 'flex', alignItems: 'center', gap: 4,
              padding: '4px 10px', borderRadius: 6, cursor: 'pointer',
              fontSize: 12, fontWeight: 600, marginLeft: 8,
              border: selectedShift === '__REMOVE__' ? '2px solid #dc2626' : '1px solid #fca5a5',
              background: selectedShift === '__REMOVE__' ? '#fee2e2' : '#fff',
              color: '#dc2626',
              boxShadow: selectedShift === '__REMOVE__' ? '0 2px 8px rgba(220,38,38,0.2)' : 'none',
            }}>
            🗑 해제
          </button>
        </div>
      )}

      {/* ── 캘린더 ── */}
      {!searched ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', fontSize: 14 }}>
          매장을 선택하고 조회하세요.
        </div>
      ) : (
        <div style={S.calWrap} onContextMenu={onContext}>
          <div style={{ display: 'grid', gridTemplateColumns: gridCols, minWidth: 1100 }}>
            {/* 헤더 */}
            <div style={{ ...S.headerCell, position: 'sticky', left: 0, zIndex: 3, borderRight: '2px solid #e5e7eb' }}>직원</div>
            {Array.from({ length: daysInMonth }, (_, i) => {
              const d = i + 1;
              const dow = new Date(year, month - 1, d).getDay();
              return (
                <div key={d} style={{
                  ...S.headerCell,
                  color: dow === 0 ? '#ef4444' : dow === 6 ? '#3b82f6' : '#6b7280',
                  background: d === todayDate ? '#dbeafe' : '#f9fafb',
                }}>
                  {d}<br/>{DOW_NAMES[dow]}
                </div>
              );
            })}
            <div style={{ ...S.headerCell, borderLeft: '2px solid #e5e7eb' }}>근무일</div>
            <div style={S.headerCell}>총시간</div>

            {/* 직원 행 */}
            {staff.map(emp => {
              let workDays = 0, totalHours = 0;

              const cells = Array.from({ length: daysInMonth }, (_, i) => {
                const d = i + 1;
                const dow = new Date(year, month - 1, d).getDay();
                const cellKey = `${emp.SUSER_ID}-${d}`;
                const isDragTarget = dragCells.has(cellKey);
                const assign = assignMap[cellKey];
                const shift = assign ? shiftMap[assign.SUWS_ID] : null;

                if (shift) {
                  const wd = parseFloat(shift.SUWS_WORK_DAY) || 0;
                  if (wd > 0) workDays += wd;
                  const fm = assign.SUWS_FM_TM || shift.SUWS_FM_TM || '';
                  const to = assign.SUWS_TO_TM || shift.SUWS_TO_TM || '';
                  if (fm && to) {
                    const fmMin = (parseInt(fm.substring(11,13),10)||0)*60 + (parseInt(fm.substring(14,16),10)||0);
                    const toMin = (parseInt(to.substring(11,13),10)||0)*60 + (parseInt(to.substring(14,16),10)||0);
                    totalHours += (toMin - fmMin) / 60;
                  }
                }

                const sc = shift ? getShiftColors(shift) : null;
                const label = shift ? (shift.SUWS_PRT_NM || shift.SUWS_NM || '') : '';

                // 드래그 하이라이트 색상
                let dragBg = undefined;
                if (isDragTarget && selectedShift && selectedShift !== '__REMOVE__') {
                  const dsc = getShiftColors(selectedShift);
                  dragBg = dsc.bg + '60';  // 반투명
                } else if (isDragTarget && selectedShift === '__REMOVE__') {
                  dragBg = '#fee2e280';
                }

                return (
                  <div key={d}
                    onMouseDown={e => handleMouseDown(emp.SUSER_ID, d, e)}
                    onMouseOver={() => handleMouseOver(emp.SUSER_ID, d)}
                    style={{
                      ...S.dayCell,
                      background: dragBg || (d === todayDate ? '#eff6ff' : dow === 0 ? '#fff5f5' : undefined),
                      outline: isDragTarget ? '2px solid #2563eb' : 'none',
                      outlineOffset: -2,
                    }}>
                    {shift && (
                      <span style={{ ...S.badge, background: sc.bg, color: sc.fg }}>
                        {label}
                      </span>
                    )}
                  </div>
                );
              });

              const empSt = { E: '정', C: '계', A: '알' }[emp.SUSER_EMP_ST] || '';

              return (
                <React.Fragment key={emp.SUSER_ID}>
                  <div style={S.empCell}>
                    {emp.SUSER_NM}
                    {empSt && <span style={{ fontSize: 10, color: '#9ca3af', fontWeight: 400 }}>{empSt}</span>}
                  </div>
                  {cells}
                  <div style={S.summaryCell}>{workDays % 1 === 0 ? workDays : workDays.toFixed(1)}일</div>
                  <div style={S.summaryCell}>{totalHours % 1 === 0 ? totalHours : totalHours.toFixed(0)}h</div>
                </React.Fragment>
              );
            })}

            {/* ── 하단 합계: 근무자수 ── */}
            <div style={{ ...S.empCell, fontSize: 11, fontWeight: 700, color: '#2563eb', background: '#eff6ff', borderTop: '2px solid #e5e7eb' }}>
              근무자
            </div>
            {Array.from({ length: daysInMonth }, (_, i) => {
              const d = i + 1;
              const cnt = dailySummary.counts[d] || 0;
              return (
                <div key={d} style={{
                  ...S.dayCell, cursor: 'default', fontSize: 11, fontWeight: 700,
                  color: cnt > 0 ? '#2563eb' : '#d1d5db',
                  background: '#eff6ff', borderTop: '2px solid #e5e7eb',
                }}>
                  {cnt > 0 ? `${cnt}명` : '-'}
                </div>
              );
            })}
            <div style={{ ...S.summaryCell, background: '#eff6ff', borderTop: '2px solid #e5e7eb', color: '#2563eb' }}>
              {Object.values(dailySummary.counts).reduce((a, b) => a + b, 0)}명
            </div>
            <div style={{ ...S.summaryCell, background: '#eff6ff', borderTop: '2px solid #e5e7eb' }} />

            {/* ── 하단 합계: 근무시간 ── */}
            <div style={{ ...S.empCell, fontSize: 11, fontWeight: 700, color: '#16a34a', background: '#f0fdf4' }}>
              시간합
            </div>
            {Array.from({ length: daysInMonth }, (_, i) => {
              const d = i + 1;
              const h = dailySummary.hours[d] || 0;
              return (
                <div key={d} style={{
                  ...S.dayCell, cursor: 'default', fontSize: 10, fontWeight: 600,
                  color: h > 0 ? '#16a34a' : '#d1d5db',
                  background: '#f0fdf4',
                }}>
                  {h > 0 ? `${h % 1 === 0 ? h : h.toFixed(0)}h` : '-'}
                </div>
              );
            })}
            <div style={{ ...S.summaryCell, background: '#f0fdf4' }} />
            <div style={{ ...S.summaryCell, background: '#f0fdf4', color: '#16a34a' }}>
              {(() => { const t = Object.values(dailySummary.hours).reduce((a, b) => a + b, 0); return `${t % 1 === 0 ? t : t.toFixed(0)}h`; })()}
            </div>
          </div>
        </div>
      )}

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />

      {/* ── 우클릭 → 엑셀 전환 메뉴 ── */}
      {contextMenu && (
        <>
          <div className="context-menu-overlay" onClick={() => setContextMenu(null)} />
          <div className="context-menu" style={{ left: contextMenu.x, top: contextMenu.y }}>
            <div className="context-menu-item" onClick={exportExcel}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
              </svg>
              엑셀 전환
            </div>
          </div>
        </>
      )}
    </div>
  );
}
