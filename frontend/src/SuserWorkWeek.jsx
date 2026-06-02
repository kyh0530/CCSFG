/**
 * 직원 근무표 관리 - 주간표 (SuserWorkWeek.jsx)
 *
 * 엑셀 "Weekly Work Schedule" 양식과 동일한 구조의 주 단위 가로 표.
 *  - 좌측 직원명·직급 (sticky)
 *  - 월~일 7일 컬럼: 시프트 마스터의 시작/종료시간을 그대로 표시 (08:00~17:00)
 *  - 휴무/연차 등 시간 없는 시프트는 "휴무N", "연차N" 형식 (월 단위 N번째)
 *  - 우측: 주 총근무시간, 연장시간
 *
 * 데이터 :
 *  - 시프트 카테고리·시간은 SUSER_WORK_SKD (시프트 마스터)에서 옴
 *  - 배정 자체는 SUSER_WORK 테이블 → /api/suser-work-mon/calendar (월 단위 조회)
 *  - 휴무 인덱스는 월간 데이터에서 SUSER_ID + SUWS_ID 별 N번째로 계산
 *
 * 입력 :
 *  - 셀 클릭 → 상단 팔레트의 선택 시프트 적용
 *  - 드래그/배정 해제는 월간 화면과 동일 메커니즘
 */
import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { apiFetchRaw } from './fetchUtils';
import './page-common.css';

const MENU_ID = 'm_suser_work_mon';

/* ── PB BGR → CSS hex (월간 화면과 동일) ── */
const bgrToHex = (bgr, skipWhite = true) => {
  const v = parseInt(bgr, 10);
  if (v == null || isNaN(v)) return null;
  if (skipWhite && v === 16777215) return null;
  const r = v & 0xFF;
  const g = (v >> 8) & 0xFF;
  const b = (v >> 16) & 0xFF;
  return `#${r.toString(16).padStart(2,'0')}${g.toString(16).padStart(2,'0')}${b.toString(16).padStart(2,'0')}`;
};

const DEFAULT_COLORS = {
  T: { bg: '#dbeafe', color: '#1e40af' },
  A: { bg: '#f3e8ff', color: '#6b21a8' },
  I: { bg: '#d1fae5', color: '#065f46' },
  O: { bg: '#fee2e2', color: '#991b1b' },
  D: { bg: '#fef3c7', color: '#92400e' },
};

const getShiftColors = (shift) => {
  const dc = DEFAULT_COLORS[shift.SUWS_ST] || DEFAULT_COLORS.A;
  const bg = bgrToHex(shift.SUWS_DP_COLOR, true) || dc.bg;
  const fg = bgrToHex(shift.SUWS_DP_COLOR_TEXT, false) || dc.color;
  return { bg, fg };
};

const DOW_NAMES = ['일','월','화','수','목','금','토'];
const WEEK_DOW = [1, 2, 3, 4, 5, 6, 0];  // 월~일 순서

/* ── HH:MM 추출 (1900-01-01T08:00:00 → '08:00') ── */
const toHHMM = (dt) => (dt && typeof dt === 'string' && dt.length >= 16) ? dt.substring(11, 16) : '';

/* ── ISO 주 시작 (월요일) 구하기 ── */
const getMonday = (date) => {
  const d = new Date(date);
  const dow = d.getDay();
  const diff = dow === 0 ? -6 : 1 - dow;  // 일=>-6, 월=>0, 화=>-1, ...
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
};

const fmtDate = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

const S = {
  weekWrap: {
    background: '#fff', border: '1px solid #e5e7eb', borderRadius: 10,
    overflow: 'auto', boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
    flex: 1, minHeight: 0,
  },
  headerCell: {
    padding: '8px 4px', fontSize: 12, fontWeight: 600, color: '#374151',
    textAlign: 'center', borderBottom: '2px solid #e5e7eb',
    borderRight: '1px solid #f0f1f3', position: 'sticky', top: 0,
    background: '#f9fafb', zIndex: 2, lineHeight: 1.3,
  },
  empCell: {
    padding: '8px 12px', fontSize: 13, fontWeight: 600,
    borderBottom: '1px solid #f0f1f3', borderRight: '2px solid #e5e7eb',
    background: '#fafbfc', position: 'sticky', left: 0, zIndex: 1,
    display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 2,
    minWidth: 110,
  },
  dayCell: {
    padding: '8px 6px', textAlign: 'center', borderBottom: '1px solid #f0f1f3',
    borderRight: '1px solid #f0f1f3', cursor: 'pointer', minHeight: 50,
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
    fontSize: 12, lineHeight: 1.3, transition: 'background 0.08s',
  },
  summaryCell: {
    padding: '6px 8px', textAlign: 'center', fontSize: 12, fontWeight: 700,
    color: '#374151', borderBottom: '1px solid #f0f1f3',
    borderLeft: '2px solid #e5e7eb', background: '#fafbfc',
    position: 'sticky', right: 0, zIndex: 1,
  },
  weekNav: { display: 'flex', alignItems: 'center', gap: 8 },
  arrowBtn: {
    width: 30, height: 30, border: '1px solid #d1d5db', background: '#fff',
    borderRadius: 6, cursor: 'pointer', fontSize: 14, color: '#6b7280',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
};


export default function SuserWorkWeek({ user, onClose }) {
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

  /* ── 주 시작일 (월요일) 상태 ── */
  const [weekStart, setWeekStart] = useState(() => getMonday(new Date()));

  const [staff, setStaff] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [assignments, setAssignments] = useState([]);  // 월 단위 (휴무 N번째 계산용)
  const [searched, setSearched] = useState(false);

  /* ── 상단 팔레트 선택 시프트 ── */
  const [selectedShift, setSelectedShift] = useState(null);  // shift object or '__REMOVE__'

  /* ── 미저장 변경: Map<"suserId-YYYY-MM-DD", {type, shift}> ── */
  const [pendingChanges, setPendingChanges] = useState(new Map());

  /* ── 주 7일 날짜 배열 (월~일) ── */
  const weekDays = useMemo(() => {
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(weekStart);
      d.setDate(d.getDate() + i);
      days.push(d);
    }
    return days;
  }, [weekStart]);

  /* ── 표시 월 (주 시작 기준) ── */
  const displayMonth = useMemo(() => ({
    year: weekStart.getFullYear(), month: weekStart.getMonth() + 1,
  }), [weekStart]);

  const changeWeek = useCallback((delta) => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + delta * 7);
    setWeekStart(d);
  }, [weekStart]);

  const shiftMap = useMemo(() => {
    const map = {};
    for (const s of shifts) map[s.SUWS_ID] = s;
    return map;
  }, [shifts]);

  /* ── 배정 Map: "suserId|YYYY-MM-DD" → assignment ── */
  const assignMap = useMemo(() => {
    const map = {};
    for (const a of assignments) {
      const dt = (a.SUW_DT || '').substring(0, 10);
      if (dt) map[`${a.SUSER_ID}|${dt}`] = a;
    }
    return map;
  }, [assignments]);

  /* ── 월 단위 휴무·기타 인덱스 계산
        키: "suserId|suwsId" → ['2026-05-03', '2026-05-10', ...]  날짜 정렬
        셀 렌더 시 indexOf(현재일) + 1 = N번째 ── */
  const monthLabelIndex = useMemo(() => {
    const map = {};
    const sortedByDt = [...assignments].sort((a, b) =>
      (a.SUW_DT || '').localeCompare(b.SUW_DT || '')
    );
    for (const a of sortedByDt) {
      const shift = shiftMap[a.SUWS_ID];
      if (!shift) continue;
      // 시간 없는 시프트 (휴무/연차/병가 등) 만 번호 매김
      if (shift.SUWS_FM_TM || shift.SUWS_TO_TM) continue;
      const key = `${a.SUSER_ID}|${a.SUWS_ID}`;
      if (!map[key]) map[key] = [];
      const dt = (a.SUW_DT || '').substring(0, 10);
      if (dt && !map[key].includes(dt)) map[key].push(dt);
    }
    return map;
  }, [assignments, shiftMap]);

  /* ── 조회 (주 시작 기준 월 전체) ── */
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
        apiFetchRaw('/api/suser-work-mon/calendar',
          { ...params, year: displayMonth.year, month: displayMonth.month }, opts),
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
  }, [filters, displayMonth, showMsg]);

  /* ── 시프트 로드 후 첫 항목 자동 선택 ── */
  useEffect(() => {
    if (shifts.length > 0 && !selectedShift) setSelectedShift(shifts[0]);
  }, [shifts, selectedShift]);

  useEffect(() => { if (searched) doSearch(); }, [displayMonth.year, displayMonth.month]); // eslint-disable-line
  const initRef = useRef(true);
  useEffect(() => {
    if (initRef.current) { initRef.current = false; return; }
    if (filters.s_id && filters.shop_id && filters.shop_id !== 'ALL') doSearch();
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line

  /* ── 셀 클릭: 단건 배정/해제 (로컬 상태만, 저장은 별도 버튼) ── */
  const handleCellClick = useCallback((suserId, dtStr) => {
    if (shifts.length === 0) {
      showMsg('등록된 시프트가 없습니다. 근태 기초정보 등록 화면에서 시프트를 먼저 추가하세요.', 'warning');
      return;
    }
    if (!selectedShift) { showMsg('상단에서 배정할 시프트를 먼저 선택하세요.', 'info'); return; }

    const isRemove = selectedShift === '__REMOVE__';
    const cellKey = `${suserId}|${dtStr}`;

    setAssignments(prev => {
      const filtered = prev.filter(a => {
        const d = (a.SUW_DT || '').substring(0, 10);
        return !(a.SUSER_ID === suserId && d === dtStr);
      });
      if (isRemove) return filtered;
      return [
        ...filtered,
        {
          SUSER_ID: suserId,
          SUW_DT: `${dtStr}T00:00:00`,
          SUW_NO: 1,
          SUWS_ID: selectedShift.SUWS_ID,
          SUWS_FM_TM: selectedShift.SUWS_FM_TM || '',
          SUWS_TO_TM: selectedShift.SUWS_TO_TM || '',
          SUW_FM_TM: '', SUW_TO_TM: '',
          _dirty: true,
        },
      ];
    });

    setPendingChanges(prev => {
      const next = new Map(prev);
      if (isRemove) {
        next.set(cellKey, { type: 'remove', suserId, dt: dtStr });
      } else {
        next.set(cellKey, { type: 'assign', suserId, dt: dtStr, shift: selectedShift });
      }
      return next;
    });
  }, [selectedShift, shifts.length, showMsg]);

  /* ── 저장 ── */
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  const doSave = useCallback(() => {
    if (pendingChanges.size === 0) { showMsg('변경된 내용이 없습니다.', 'info'); return; }
    setConfirmDlg({
      show: true,
      message: `${pendingChanges.size}건의 변경사항을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          for (const [, change] of pendingChanges) {
            if (change.type === 'remove') {
              await apiFetchRaw('/api/suser-work-mon/remove', null, {
                method: 'POST',
                body: JSON.stringify({
                  h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
                  suser_id: change.suserId, suw_dt: change.dt,
                }),
              });
            } else {
              await apiFetchRaw('/api/suser-work-mon/assign', null, {
                method: 'POST',
                body: JSON.stringify({
                  h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
                  suser_id: change.suserId, suw_dt: change.dt,
                  suws_id: change.shift.SUWS_ID,
                  suws_fm_tm: change.shift.SUWS_FM_TM || null,
                  suws_to_tm: change.shift.SUWS_TO_TM || null,
                }),
              });
            }
          }
          const saved = pendingChanges.size;
          setPendingChanges(new Map());
          showMsg(`저장 완료: ${saved}건`, 'success');
          setAssignments(prev => prev.map(a => ({ ...a, _dirty: false })));
        } catch (e) {
          if (e.name !== 'AbortError') showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [pendingChanges, filters, showMsg]);

  const onButton = useCallback((btn) => {
    if (btn === 'search') doSearch();
    else if (btn === 'save') doSave();
    else if (btn === 'close') onClose?.();
  }, [doSearch, doSave, onClose]);

  /* ── 컬럼 너비: 직원(110) + 7일(각 minmax 88) + 합계 2개(56) ── */
  const gridCols = `110px repeat(7, minmax(88px, 1fr)) 64px 64px`;

  const todayStr = useMemo(() => fmtDate(new Date()), []);

  /* ── 주 합계 (직원별 총근무시간) ── */
  const weekTotals = useMemo(() => {
    const totals = {};  // suserId → { hours: N, days: N }
    for (const emp of staff) totals[emp.SUSER_ID] = { hours: 0, days: 0 };
    for (const a of assignments) {
      const dt = (a.SUW_DT || '').substring(0, 10);
      if (!totals[a.SUSER_ID]) continue;
      // 주 범위 내만 합산
      const inWeek = weekDays.some(d => fmtDate(d) === dt);
      if (!inWeek) continue;
      const shift = shiftMap[a.SUWS_ID];
      if (!shift) continue;
      const wd = parseFloat(shift.SUWS_WORK_DAY) || 0;
      totals[a.SUSER_ID].days += wd;
      const fm = a.SUWS_FM_TM || shift.SUWS_FM_TM || '';
      const to = a.SUWS_TO_TM || shift.SUWS_TO_TM || '';
      if (fm && to) {
        const fmMin = (parseInt(fm.substring(11,13),10)||0)*60 + (parseInt(fm.substring(14,16),10)||0);
        const toMin = (parseInt(to.substring(11,13),10)||0)*60 + (parseInt(to.substring(14,16),10)||0);
        totals[a.SUSER_ID].hours += (toMin - fmMin) / 60;
      }
    }
    return totals;
  }, [assignments, weekDays, shiftMap, staff]);

  const weekRangeLabel = useMemo(() => {
    const first = weekDays[0];
    const last = weekDays[6];
    const sameMonth = first.getMonth() === last.getMonth();
    if (sameMonth) {
      return `${first.getFullYear()}년 ${first.getMonth()+1}월 ${first.getDate()}일 ~ ${last.getDate()}일`;
    }
    return `${first.getFullYear()}년 ${first.getMonth()+1}월 ${first.getDate()}일 ~ ${last.getMonth()+1}월 ${last.getDate()}일`;
  }, [weekDays]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ search: true, save: true, close: true }}
          onButton={onButton}
        >
          <div style={S.weekNav}>
            <button type="button" style={S.arrowBtn} onClick={() => changeWeek(-1)}>◀</button>
            <span style={{ fontSize: 14, fontWeight: 700, minWidth: 220, textAlign: 'center' }}>
              {weekRangeLabel}
            </span>
            <button type="button" style={S.arrowBtn} onClick={() => changeWeek(1)}>▶</button>
          </div>
        </PageToolbar>
      </div>

      {/* ── 시프트 팔레트 (월간 화면과 동일) ── */}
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
            const fm = toHHMM(s.SUWS_FM_TM);
            const to = toHHMM(s.SUWS_TO_TM);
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
          <button type="button" onClick={() => setSelectedShift('__REMOVE__')}
            style={{
              display: 'flex', alignItems: 'center', gap: 4,
              padding: '4px 10px', borderRadius: 6, cursor: 'pointer',
              fontSize: 12, fontWeight: 600, marginLeft: 8,
              border: selectedShift === '__REMOVE__' ? '2px solid #dc2626' : '1px solid #fca5a5',
              background: selectedShift === '__REMOVE__' ? '#fee2e2' : '#fff',
              color: '#dc2626',
            }}>
            🗑 해제
          </button>
        </div>
      )}

      {/* ── 주간표 ── */}
      {!searched ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', fontSize: 14 }}>
          매장을 선택하고 조회하세요.
        </div>
      ) : (
        <div style={S.weekWrap}>
          <div style={{ display: 'grid', gridTemplateColumns: gridCols, minWidth: 920 }}>
            {/* 헤더 */}
            <div style={{ ...S.headerCell, position: 'sticky', left: 0, zIndex: 3, borderRight: '2px solid #e5e7eb' }}>
              직원
            </div>
            {weekDays.map((d, i) => {
              const dow = d.getDay();
              const dtStr = fmtDate(d);
              const isToday = dtStr === todayStr;
              return (
                <div key={i} style={{
                  ...S.headerCell,
                  color: dow === 0 ? '#ef4444' : dow === 6 ? '#3b82f6' : '#6b7280',
                  background: isToday ? '#dbeafe' : '#f9fafb',
                }}>
                  <div>{DOW_NAMES[dow]}</div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#111827' }}>{d.getDate()}</div>
                </div>
              );
            })}
            <div style={{ ...S.headerCell, borderLeft: '2px solid #e5e7eb' }}>근무일</div>
            <div style={S.headerCell}>총시간</div>

            {/* 직원 행 */}
            {staff.map(emp => {
              const totals = weekTotals[emp.SUSER_ID] || { hours: 0, days: 0 };
              return (
                <React.Fragment key={emp.SUSER_ID}>
                  <div style={S.empCell}>
                    <span>{emp.SUSER_NM}</span>
                    {emp.SUSER_EMP_ST && (
                      <span style={{ fontSize: 10, color: '#9ca3af', fontWeight: 400 }}>
                        {{ E: '정직원', C: '계약직', A: '아르바이트' }[emp.SUSER_EMP_ST] || ''}
                      </span>
                    )}
                  </div>
                  {weekDays.map((d, i) => {
                    const dow = d.getDay();
                    const dtStr = fmtDate(d);
                    const isToday = dtStr === todayStr;
                    const assign = assignMap[`${emp.SUSER_ID}|${dtStr}`];
                    const shift = assign ? shiftMap[assign.SUWS_ID] : null;

                    let content = null;
                    let cellBg, cellFg;
                    if (shift) {
                      const sc = getShiftColors(shift);
                      cellBg = sc.bg; cellFg = sc.fg;
                      const fm = toHHMM(assign.SUWS_FM_TM || shift.SUWS_FM_TM);
                      const to = toHHMM(assign.SUWS_TO_TM || shift.SUWS_TO_TM);
                      if (fm && to) {
                        // 시간 표시
                        content = (
                          <>
                            <div style={{ fontWeight: 700 }}>{fm}</div>
                            <div style={{ fontWeight: 700 }}>~{to}</div>
                          </>
                        );
                      } else {
                        // 시간 없는 시프트 → 라벨 + N번째
                        const label = shift.SUWS_PRT_NM || shift.SUWS_NM || '';
                        const key = `${emp.SUSER_ID}|${shift.SUWS_ID}`;
                        const dates = monthLabelIndex[key] || [];
                        const idx = dates.indexOf(dtStr);
                        content = (
                          <div style={{ fontWeight: 700 }}>
                            {label}{idx >= 0 ? idx + 1 : ''}
                          </div>
                        );
                      }
                    }

                    return (
                      <div key={i}
                        onClick={() => handleCellClick(emp.SUSER_ID, dtStr)}
                        style={{
                          ...S.dayCell,
                          background: cellBg
                            ? cellBg
                            : isToday ? '#eff6ff'
                            : dow === 0 ? '#fff5f5' : undefined,
                          color: cellFg || undefined,
                        }}>
                        {content}
                      </div>
                    );
                  })}
                  <div style={S.summaryCell}>
                    {totals.days % 1 === 0 ? totals.days : totals.days.toFixed(1)}일
                  </div>
                  <div style={S.summaryCell}>
                    {totals.hours % 1 === 0 ? totals.hours : totals.hours.toFixed(0)}h
                  </div>
                </React.Fragment>
              );
            })}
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
    </div>
  );
}
