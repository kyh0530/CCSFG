/**
 * 직원 근무표 관리 (SuserWorkSchedule.jsx)
 *
 * 탭 구성:
 *   [월간 캘린더] – 한 달 시프트 카테고리 배정 (드래그)
 *   [주간표]      – 한 주 가로 표, 시간 표시 + 휴무 N번째 라벨
 *
 * ★ 공통 화면과 다르게, 매장선택 + 조회/저장/닫기 버튼(PageToolbar)을
 *   탭 페이지 밖 "공유 툴바"로 배치한다.
 *   - 두 탭이 동일한 매장/기간 컨텍스트를 공유 (매장선택·조회는 한 번만)
 *   - 월/주 이동 네비게이션은 툴바 2번째 줄에서 활성 탭에 따라 자동 교체
 *   - 조회/저장 버튼은 활성 탭(월간/주간)에 ref(imperative)로 위임
 *   - 필터/월·주 변경 시 활성 탭이 stale 상태면 자동 재조회 (탭 전환 포함)
 */
import React, { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import SuserWorkMon from './SuserWorkMon';
import SuserWorkWeek from './SuserWorkWeek';
import { apiFetchRaw } from './fetchUtils';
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

const arrowBtn = {
  width: 30, height: 30, border: '1px solid #d1d5db', background: '#fff',
  borderRadius: 6, cursor: 'pointer', fontSize: 14, color: '#6b7280',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
};
const navBox = { display: 'flex', alignItems: 'center', gap: 8 };
const selectStyle = { height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 4px', minWidth: 100 };

/* 목록 응답 키 대소문자 방어 (SUSERMR_ID / susermr_id 둘 다 대응) */
const pick = (o, key) => o?.[key.toUpperCase()] ?? o?.[key.toLowerCase()] ?? '';

/* ── ISO 주 시작(월요일) 구하기 ── */
const getMonday = (date) => {
  const d = new Date(date);
  const dow = d.getDay();
  const diff = dow === 0 ? -6 : 1 - dow;  // 일=>-6, 월=>0, 화=>-1, ...
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
};

export default function SuserWorkSchedule({ user, onClose }) {
  const [tab, setTab] = useState('month');

  /* ── 탭 공유 필터(매장선택) + 최초 조회 여부 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [hasSearched, setHasSearched] = useState(false);

  /* ── 직원분류(근태분류) 조회 조건 — 두 탭 공유 ── */
  const [minorList, setMinorList] = useState([]);
  const [selMinor, setSelMinor] = useState('');
  const minorCtrlRef = useRef(null);
  useEffect(() => () => { minorCtrlRef.current?.abort(); }, []);

  // 브랜드/매장 변경 시 분류 목록 재로드
  useEffect(() => {
    if (!filters.s_id) { setMinorList([]); return; }
    minorCtrlRef.current?.abort();
    const ctrl = new AbortController();
    minorCtrlRef.current = ctrl;
    setSelMinor('');
    (async () => {
      try {
        const list = await apiFetchRaw('/api/suser/minor-list', {
          h_id: filters.h_id, s_id: filters.s_id,
          shop_id: filters.shop_id || 'ALL', st: 'E',
        }, { signal: ctrl.signal });
        setMinorList(list || []);
      } catch (e) {
        if (e.name !== 'AbortError') setMinorList([]);
      }
    })();
  }, [filters.h_id, filters.s_id, filters.shop_id]);

  /* ── 월간 네비 상태 ── */
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [month, setMonth] = useState(() => new Date().getMonth() + 1);
  const changeMonth = useCallback((delta) => {
    let m = month + delta, y = year;
    if (m > 12) { m = 1; y++; }
    if (m < 1) { m = 12; y--; }
    setYear(y); setMonth(m);
  }, [year, month]);

  /* ── 주간 네비 상태 ── */
  const [weekStart, setWeekStart] = useState(() => getMonday(new Date()));
  const changeWeek = useCallback((delta) => {
    setWeekStart(prev => {
      const d = new Date(prev);
      d.setDate(d.getDate() + delta * 7);
      return d;
    });
  }, []);

  const weekRangeLabel = useMemo(() => {
    const first = new Date(weekStart);
    const last = new Date(weekStart);
    last.setDate(last.getDate() + 6);
    const sameMonth = first.getMonth() === last.getMonth();
    if (sameMonth) {
      return `${first.getFullYear()}년 ${first.getMonth()+1}월 ${first.getDate()}일 ~ ${last.getDate()}일`;
    }
    return `${first.getFullYear()}년 ${first.getMonth()+1}월 ${first.getDate()}일 ~ ${last.getMonth()+1}월 ${last.getDate()}일`;
  }, [weekStart]);

  /* ── 활성 탭 ref (조회/저장 위임) ── */
  const monRef = useRef(null);
  const weekRef = useRef(null);
  const activeRef = tab === 'month' ? monRef : weekRef;

  const onButton = useCallback((btn) => {
    if (btn === 'search') { setHasSearched(true); activeRef.current?.doSearch(); }
    else if (btn === 'save') activeRef.current?.doSave();
    else if (btn === 'close') onClose?.();
  }, [activeRef, onClose]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      {/* ── 공유 툴바 (탭 밖): 매장선택 + 조회/저장/닫기 + 월/주 네비(2번째 줄) ── */}
      <div className="toolbar-dates-below" style={{ flexShrink: 0 }}>
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ search: true, save: true, close: true }}
          onButton={onButton}
        >
          <span className="filter-label">직원분류</span>
          <select
            value={selMinor}
            onChange={e => setSelMinor(e.target.value)}
            style={selectStyle}
          >
            <option value="">전체</option>
            {/* 매장별로 같은 ID에 다른 명칭이 등록될 수 있어 key는 ID+명칭 */}
            {minorList.map(m => (
              <option key={`${pick(m, 'susermr_id')}|${pick(m, 'susermr_nm')}`}
                      value={pick(m, 'susermr_id')}>
                {pick(m, 'susermr_nm')}
              </option>
            ))}
          </select>
          {tab === 'month' ? (
            <div style={navBox}>
              <button type="button" style={arrowBtn} onClick={() => changeMonth(-1)}>◀</button>
              <span style={{ fontSize: 17, fontWeight: 700, minWidth: 120, textAlign: 'center' }}>
                {year}년 {month}월
              </span>
              <button type="button" style={arrowBtn} onClick={() => changeMonth(1)}>▶</button>
            </div>
          ) : (
            <div style={navBox}>
              <button type="button" style={arrowBtn} onClick={() => changeWeek(-1)}>◀</button>
              <span style={{ fontSize: 14, fontWeight: 700, minWidth: 220, textAlign: 'center' }}>
                {weekRangeLabel}
              </span>
              <button type="button" style={arrowBtn} onClick={() => changeWeek(1)}>▶</button>
            </div>
          )}
        </PageToolbar>
      </div>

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
          <SuserWorkMon
            ref={monRef} user={user} filters={filters}
            hasSearched={hasSearched} active={tab === 'month'}
            year={year} month={month} susermrEmpId={selMinor}
          />
        </div>
        <div style={{
          position: 'absolute', inset: 0,
          display: tab === 'week' ? 'block' : 'none',
        }}>
          <SuserWorkWeek
            ref={weekRef} user={user} filters={filters}
            hasSearched={hasSearched} active={tab === 'week'}
            weekStart={weekStart} susermrEmpId={selMinor}
          />
        </div>
      </div>
    </div>
  );
}
