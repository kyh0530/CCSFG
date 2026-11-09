/**
 * 직원 근무표 관리 (SuserWorkMon.jsx)
 * 월간 캘린더 - 상단 시프트 선택 + 드래그 배정
 *
 * UX:
 *   1. 상단에서 시프트(오픈/미들/마감...) 또는 '배정해제' 선택
 *   2. 캘린더에서 마우스 드래그(또는 클릭)로 여러 셀에 일괄 배정
 *   3. 마우스 업 → 선택된 셀들에 API 호출
 */
import React, { useState, useCallback, useRef, useEffect, useMemo, forwardRef, useImperativeHandle } from 'react';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { apiFetchRaw } from './fetchUtils';
import { getShiftColors } from './shiftUtils';   // 시프트 색상 공용 (PB BGR → CSS hex)
import SuserWorkMonImport from './SuserWorkMonImport';   // 엑셀 일괄등록
import * as XLSX from 'xlsx';   // vite alias → xlsx-js-style (셀 색상 지원)
import './page-common.css';
import { canSaveFile } from './fileSavePerm';

const MENU_ID = 'm_suser_work_mon';

const DOW_NAMES = ['일','월','화','수','목','금','토'];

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
};


/*
 * 매장선택 + 조회/저장/닫기 버튼은 부모(SuserWorkSchedule)의 공유 툴바에 있음.
 * filters·년/월·조회여부(hasSearched)·활성여부(active)는 props로 내려받고,
 * 조회/저장은 useImperativeHandle로 부모 버튼에 노출한다.
 */
const SuserWorkMon = forwardRef(function SuserWorkMon({ user, filters, hasSearched, active, year, month, susermrEmpId = '' }, ref) {
  /* ── 병렬 API 호출용 공유 AbortController (CLAUDE.md §9) ── */
  const searchCtrlRef = useRef(null);
  useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

  /* ── 현재 로드된 데이터의 시그니처 (stale 판단·중복 조회 방지) ── */
  const loadedSigRef = useRef(null);

  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = useCallback((msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); }, []);

  const now = new Date();  // 오늘 날짜 하이라이트용 (년/월은 props)

  const [staff, setStaff] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [searched, setSearched] = useState(false);

  /* ── 우클릭 엑셀 메뉴 위치 ── */
  const [contextMenu, setContextMenu] = useState(null);  // { x, y } | null
  const [importOpen, setImportOpen] = useState(false);   // 엑셀 일괄등록 창

  /* ── 선택된 시프트 (상단 팔레트) ── */
  const [selectedShift, setSelectedShift] = useState(null);  // shift object or '__REMOVE__'

  /* ── 미저장 변경 사항 추적: Map<"suserId-day", { type:'assign'|'remove', shift }> ── */
  const [pendingChanges, setPendingChanges] = useState(new Map());
  const hasChanges = pendingChanges.size > 0;

  /* ── 드래그 상태 ── */
  const [dragging, setDragging] = useState(false);
  const [dragCells, setDragCells] = useState(new Set()); // "suserId-day" 세트
  const dragStartRef = useRef(null);  // { suserId, day }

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
    // 현재 조회 대상 시그니처를 낙관적으로 기록 → 자동조회 effect의 중복 호출 방지
    loadedSigRef.current = `${filters.s_id}|${filters.shop_id}|${year}|${month}|${susermrEmpId}`;
    setLoading(true);
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };
    try {
      const params = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id };
      const [staffRes, shiftRes, calRes] = await Promise.all([
        apiFetchRaw('/api/suser-work-mon/staff',
          { ...params, susermr_emp_id: susermrEmpId || '' }, opts),
        apiFetchRaw('/api/suser-work-mon/shifts', params, opts),
        apiFetchRaw('/api/suser-work-mon/calendar', { ...params, year, month }, opts),
      ]);
      setStaff(staffRes || []);
      setShifts(shiftRes || []);
      setAssignments(calRes || []);
      setSearched(true);
    } catch (e) {
      if (e.name !== 'AbortError') { loadedSigRef.current = null; showMsg('조회 오류: ' + e.message, 'error'); }
    } finally {
      setLoading(false);
    }
  }, [filters, year, month, susermrEmpId, showMsg]);

  /* ── 시프트 로드 후 첫 항목 자동 선택 (doSearch 의존성에서 분리) ── */
  useEffect(() => {
    if (shifts.length > 0 && !selectedShift) setSelectedShift(shifts[0]);
  }, [shifts, selectedShift]);

  /* ── 최초 조회 후: 활성 탭이면 필터/월 변경·탭 전환 시 stale 상태 자동 재조회 ── */
  const periodValid = !!(filters.s_id && filters.shop_id && filters.shop_id !== 'ALL');
  const searchSig = `${filters.s_id}|${filters.shop_id}|${year}|${month}|${susermrEmpId}`;
  useEffect(() => {
    if (!active || !hasSearched || !periodValid) return;
    if (loadedSigRef.current === searchSig) return;  // 이미 최신 → 재조회 불필요
    doSearch();
  }, [active, hasSearched, periodValid, searchSig]); // eslint-disable-line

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

  /* ── 엑셀 일괄등록 결과를 화면에 반영 (실제 저장은 [저장] 버튼에서) ── */
  const applyImport = useCallback((list) => {
    if (!list || list.length === 0) return;

    // 실제로 달라지는 칸만 추린다 (같은 시프트 그대로거나, 원래 비어 있는데 해제인 칸은 제외)
    const changes = [];
    for (const r of list) {
      const cur = assignMap[`${r.suserId}-${r.day}`];
      if (r.shift) {
        if (cur && cur.SUWS_ID === r.shift.SUWS_ID) continue;
      } else if (!cur) {
        continue;
      }
      changes.push(r);
    }
    if (changes.length === 0) {
      showMsg('올린 내용이 지금 근무표와 같습니다. 바뀌는 내용이 없습니다.', 'info');
      return;
    }

    const keys = new Set(changes.map(r => `${r.suserId}-${r.day}`));
    setAssignments(prev => {
      const updated = prev.filter(a => {
        const d = parseInt((a.SUW_DT || '').substring(8, 10), 10);
        return !keys.has(`${a.SUSER_ID}-${d}`);
      });
      for (const r of changes) {
        if (!r.shift) continue;
        const suwDt = `${year}-${String(month).padStart(2,'0')}-${String(r.day).padStart(2,'0')}`;
        updated.push({
          SUSER_ID: r.suserId,
          SUW_DT: `${suwDt}T00:00:00`,
          SUW_NO: 1,
          SUWS_ID: r.shift.SUWS_ID,
          SUWS_FM_TM: r.shift.SUWS_FM_TM || '',
          SUWS_TO_TM: r.shift.SUWS_TO_TM || '',
          SUW_FM_TM: '', SUW_TO_TM: '',
          _dirty: true,
        });
      }
      return updated;
    });

    setPendingChanges(prev => {
      const next = new Map(prev);
      for (const r of changes) {
        const key = `${r.suserId}-${r.day}`;
        next.set(key, r.shift
          ? { type: 'assign', suserId: r.suserId, day: r.day, shift: r.shift }
          : { type: 'remove', suserId: r.suserId, day: r.day });
      }
      return next;
    });

    const addCnt = changes.filter(r => r.shift).length;
    showMsg(
      `근무표에 반영했습니다. 배정 ${addCnt}건, 해제 ${changes.length - addCnt}건.
` +
      '내용을 확인한 뒤 위쪽 [저장] 단추를 눌러 저장하세요.', 'info');
  }, [assignMap, year, month, showMsg]);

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
          /* 셀이 수백 건이어도 요청 한두 번으로 끝나도록 일괄 저장 API 사용 */
          const items = [];
          for (const [, change] of pendingChanges) {
            const suwDt = `${year}-${String(month).padStart(2,'0')}-${String(change.day).padStart(2,'0')}`;
            items.push({
              suser_id: change.suserId,
              suw_dt: suwDt,
              suws_id: change.type === 'remove' ? '' : change.shift.SUWS_ID,
            });
          }
          const CHUNK = 2000;   // 서버 상한(5,000건)보다 넉넉히 아래로 잘라 보낸다
          for (let i = 0; i < items.length; i += CHUNK) {
            await apiFetchRaw('/api/suser-work-mon/bulk-assign', null, {
              method: 'POST',
              body: JSON.stringify({
                h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
                items: items.slice(i, i + CHUNK),
              }),
            });
          }
          setPendingChanges(new Map());
          showMsg(`저장 완료: ${items.length}건`, 'success');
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

  /* ── 부모 공유 툴바의 조회/저장 버튼에 노출 ── */
  useImperativeHandle(ref, () => ({ doSearch, doSave }), [doSearch, doSave]);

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
    header.push('근무일', '총시간', '직원ID');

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
      row.push(emp.SUSER_ID);   // 일괄등록으로 다시 올릴 때 직원을 정확히 찾는 열
      aoa.push(row);
      meta.push({ kind: 'emp', shiftPerCol });
    }

    /* 하단 합계: 근무자 수 */
    const cntRow = ['근무자'];
    for (let d = 1; d <= daysInMonth; d++) {
      const c = dailySummary.counts[d] || 0;
      cntRow.push(c > 0 ? c : '');
    }
    cntRow.push('', Object.values(dailySummary.counts).reduce((a, b) => a + b, 0), '');
    aoa.push(cntRow);
    meta.push({ kind: 'count' });

    /* 하단 합계: 시간합 */
    const hourRow = ['시간합'];
    for (let d = 1; d <= daysInMonth; d++) {
      const h = dailySummary.hours[d] || 0;
      hourRow.push(h > 0 ? Math.round(h) : '');
    }
    hourRow.push('', Math.round(Object.values(dailySummary.hours).reduce((a, b) => a + b, 0)), '');
    aoa.push(hourRow);
    meta.push({ kind: 'hours' });

    /* 시트 생성 + 열너비/헤더높이 */
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const totalCols = daysInMonth + 4;   // 날짜 + 직원 + 근무일/총시간/직원ID
    ws['!cols'] = [{ wpx: 96 }, ...Array.from({ length: daysInMonth }, () => ({ wpx: 42 })), { wpx: 52 }, { wpx: 52 }, { wpx: 64 }];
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
    if (!canSaveFile()) return;   // [CCSFG] 파일 저장 권한 (fileSavePerm.js)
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

          {/* 엑셀 일괄등록 — 직원이 많아 하나씩 배정하기 어려울 때 */}
          <button type="button" onClick={() => setImportOpen(true)}
            style={{
              display: 'flex', alignItems: 'center', gap: 4, marginLeft: 'auto',
              padding: '4px 12px', borderRadius: 6, cursor: 'pointer',
              fontSize: 12, fontWeight: 600,
              border: '1px solid #93c5fd', background: '#eff6ff', color: '#1d4ed8',
            }}>
            📥 엑셀 일괄등록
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

      {/* ── 엑셀 일괄등록 ── */}
      <SuserWorkMonImport
        show={importOpen}
        shifts={shifts}
        staff={staff}
        year={year}
        month={month}
        daysInMonth={daysInMonth}
        onApply={applyImport}
        onClose={() => setImportOpen(false)}
      />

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
            <div className="context-menu-item" onClick={() => { setContextMenu(null); setImportOpen(true); }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
              </svg>
              엑셀 일괄등록
            </div>
          </div>
        </>
      )}
    </div>
  );
});

export default SuserWorkMon;
