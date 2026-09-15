/**
 * 출퇴근 기록 관리 (SuserWorkCret.jsx) - m_suser_work_cret
 *
 * 모바일(AttendMobile)에서 기록된 출퇴근을 점장이 일별로 확인·보정.
 *  - 실제 출퇴근(SUW_REAL_FM_TM, SUW_REAL_TO_TM) : 읽기 전용 (감사용)
 *  - 보정 출퇴근(SUW_FM_TM, SUW_TO_TM)            : 편집 가능
 *      · 실제 기록과 값이 같으면(=보정한 적 없음) 화면에는 빈칸으로 두고,
 *        실제로 보정된 건만 값이 보이도록 한다 (DB 값은 그대로 유지)
 *  - 근무표 시프트(SUWS_*)                        : 읽기 전용 (참고용)
 *  - MEMO                                         : 편집 가능
 */
import React, { useState, useCallback, useRef, useMemo, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { shiftBadgeColumn } from './shiftUtils';
import './page-common.css';

const MENU_ID = 'm_suser_work_cret';

const INPUT_DATE_STYLE = {
  height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3,
  padding: '0 6px',
};
const selectStyle = { ...INPUT_DATE_STYLE, padding: '0 4px', minWidth: 100 };

/* 목록 응답 키 대소문자 방어 (SUSERMR_ID / susermr_id 둘 다 대응) */
const pick = (o, key) => o?.[key.toUpperCase()] ?? o?.[key.toLowerCase()] ?? '';

/* ── HH:MM 추출 ── */
const toHHMM = (dt) => (dt && typeof dt === 'string' && dt.length >= 16) ? dt.substring(11, 16) : '';

/* ── 보정값 표시 규칙 ──
   보정 시간이 실제 기록과 같으면 = 손대지 않은 것이므로 화면에는 비워 둔다.
   (DB의 SUW_FM_TM/SUW_TO_TM 원본은 그대로 유지 — 표시만 감춤) */
const corrDisp = (corrected, real) => (corrected && corrected !== real ? corrected : '');

/* ── 'HHMM' digits → 'HH:MM' ── */
const digitsToHHMM = (digits) => {
  const d = (digits || '').replace(/[^0-9]/g, '').substring(0, 4);
  if (d.length >= 3) return d.substring(0, 2) + ':' + d.substring(2);
  return d;
};

const COLUMNS = [
  { key: 'IF_ID', label: 'ID', width: 100 },
  { key: 'SUSER_NM', label: '직원명', width: 80 },
  { key: 'SUSERMR_NM', label: '근태분류', width: 100 },

  /* 시프트는 근무표에 등록된 색상 그대로 배지로 표시 (캘린더 화면과 동일) */
  shiftBadgeColumn(),
  { key: '_SCH_FM', label: '근무표시작', width: 70, align: 'center' },
  { key: '_SCH_TO', label: '근무표종료', width: 70, align: 'center' },

  { key: '_REAL_FM', label: '실제출근', width: 70, align: 'center',
    cellStyle: () => ({ background: '#f9fafb', color: '#4b5563' }) },
  { key: '_REAL_TO', label: '실제퇴근', width: 70, align: 'center',
    cellStyle: () => ({ background: '#f9fafb', color: '#4b5563' }) },

  { key: '_FM_DISP', label: '보정출근', width: 70, editable: true, align: 'center',
    cellStyle: () => ({ background: '#fffbeb' }) },
  { key: '_TO_DISP', label: '보정퇴근', width: 70, editable: true, align: 'center',
    cellStyle: () => ({ background: '#fffbeb' }) },

  { key: 'SUW_TOT_TM', label: '총(분)', width: 65, type: 'num', noSum: true, align: 'center' },
  { key: 'SUW_OT_TM',  label: '잔업(분)', width: 65, type: 'num', noSum: true, align: 'center' },
  { key: 'SUW_NIGHT_TM', label: '야간(분)', width: 65, type: 'num', noSum: true, align: 'center' },

  { key: 'SUW_LTE_YN', label: '지각', width: 50, align: 'center' },
  { key: 'SUW_LVE_YN', label: '조퇴', width: 50, align: 'center' },
  { key: 'SUW_ABS_YN', label: '결근', width: 50, align: 'center' },

  { key: 'SUW_FM_DIST', label: '출근거리', width: 70, type: 'num', noSum: true, align: 'center',
    format: v => v != null && v !== '' ? `${v}m` : '' },
  { key: 'SUW_TO_DIST', label: '퇴근거리', width: 70, type: 'num', noSum: true, align: 'center',
    format: v => v != null && v !== '' ? `${v}m` : '' },

  { key: 'MEMO', label: '메모', width: 200, editable: true,
    cellStyle: () => ({ background: '#fffbeb' }) },

  { key: 'MOD_USRID', label: '수정자', width: 70 },
  { key: 'MOD_DT', label: '수정일시', width: 130,
    format: v => v ? v.substring(0, 16).replace('T', ' ') : '' },

  { key: 'SUSER_ID', label: '직원ID', width: 70 },
  /* 회차(SUW_NO)는 화면에서 제거. 저장·삭제 키로는 계속 사용하므로 행 데이터에는 남아 있음 */
];

/* ── 오늘 'YYYY-MM-DD' ── */
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};


export default function SuserWorkCret({ user, onClose }) {
  const { apiFetch } = useAbort();

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [workDt, setWorkDt] = useState(todayStr());
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(-1);

  const uidRef = useRef(0);
  const filteredRef = useRef([]);
  filteredRef.current = data;

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = useCallback((msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); }, []);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: 'confirm', onOk: null });

  /* ── 직원분류(근태분류) 조회 조건 ── */
  const [minorList, setMinorList] = useState([]);
  const [selMinor, setSelMinor] = useState('');
  const [shiftList, setShiftList] = useState([]);   // 시프트 목록
  const [selShift, setSelShift] = useState('');     // 선택 시프트 (SUWS_ID)
  const minorCtrlRef = useRef(null);
  useEffect(() => () => { minorCtrlRef.current?.abort(); }, []);

  useEffect(() => {
    if (!filters.s_id) { setMinorList([]); setShiftList([]); return; }
    minorCtrlRef.current?.abort();
    const ctrl = new AbortController();
    minorCtrlRef.current = ctrl;
    setSelMinor('');
    setSelShift('');
    (async () => {
      const params = {
        h_id: filters.h_id, s_id: filters.s_id,
        shop_id: filters.shop_id || 'ALL',
      };
      const opts = { signal: ctrl.signal };
      try {
        /* 병렬이므로 apiFetch 대신 apiFetchRaw + 공유 AbortController (CLAUDE.md §9) */
        const [minors, shiftsRes] = await Promise.all([
          apiFetchRaw('/api/suser/minor-list', { ...params, st: 'E' }, opts),
          apiFetchRaw('/api/suser/shift-list', params, opts),
        ]);
        setMinorList(minors || []);
        setShiftList(shiftsRes || []);
      } catch (e) {
        if (e.name !== 'AbortError') { setMinorList([]); setShiftList([]); }
      }
    })();
  }, [filters.h_id, filters.s_id, filters.shop_id]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    if (!workDt) { showMsg('근무일을 선택하세요.', 'warning'); return; }

    setLoading(true);
    try {
      const rows = await apiFetch('/api/suser-work-cret/list', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        work_dt: workDt, susermr_emp_id: selMinor || '',
        suws_id: selShift || '',
      });
      if (!rows) return;
      setData((rows || []).map(r => {
        const realFm = toHHMM(r.SUW_REAL_FM_TM);
        const realTo = toHHMM(r.SUW_REAL_TO_TM);
        return {
          ...r,
          _uid: ++uidRef.current,
          // 실제 기록과 동일하면 보정 컬럼은 빈칸 (실제 보정한 건만 눈에 띄도록)
          _FM_DISP: corrDisp(toHHMM(r.SUW_FM_TM), realFm),
          _TO_DISP: corrDisp(toHHMM(r.SUW_TO_TM), realTo),
          _SCH_FM:  toHHMM(r.SUWS_FM_TM),
          _SCH_TO:  toHHMM(r.SUWS_TO_TM),
          _REAL_FM: realFm,
          _REAL_TO: realTo,
        };
      }));
      setSearched(true);
      setSelectedIdx(-1);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, workDt, selMinor, selShift, apiFetch, showMsg]);

  /* ── 자동 조회 (브랜드·매장·날짜·직원분류 변경 시) ── */
  const initRef = useRef(true);
  useEffect(() => {
    if (initRef.current) { initRef.current = false; return; }
    if (filters.s_id && filters.shop_id && filters.shop_id !== 'ALL') doSearch();
  }, [filters.s_id, filters.shop_id, workDt, selMinor, selShift]); // eslint-disable-line

  /* ── 셀 변경 (보정 시간/메모) ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;

    const updates = { _dirty: true };

    if (key === '_FM_DISP' || key === '_TO_DISP') {
      const formatted = digitsToHHMM(value);
      updates[key] = formatted;
      const digits = (value || '').replace(/[^0-9]/g, '').substring(0, 4);
      // datetime 원본 갱신 (날짜는 workDt 고정)
      const dtKey = key === '_FM_DISP' ? 'SUW_FM_TM' : 'SUW_TO_TM';
      if (digits.length >= 3) {
        const hh = formatted.substring(0, 2);
        const mm = formatted.substring(3, 5).padEnd(2, '0');
        updates[dtKey] = `${workDt}T${hh}:${mm}:00`;
      } else if (digits.length === 0) {
        updates[dtKey] = null;
      }
      // 총시간 즉시 재계산
      const fmTm = key === '_FM_DISP' ? updates.SUW_FM_TM : target.SUW_FM_TM;
      const toTm = key === '_TO_DISP' ? updates.SUW_TO_TM : target.SUW_TO_TM;
      if (fmTm && toTm) {
        const fmMin = parseInt(fmTm.substring(11,13),10)*60 + parseInt(fmTm.substring(14,16),10);
        const toMin = parseInt(toTm.substring(11,13),10)*60 + parseInt(toTm.substring(14,16),10);
        const diff = toMin - fmMin;
        updates.SUW_TOT_TM = diff > 0 ? diff : 0;
      } else {
        updates.SUW_TOT_TM = 0;
      }
    } else {
      updates[key] = value;
    }

    setData(prev => prev.map(r => r._uid === target._uid ? { ...r, ...updates } : r));
  }, [workDt]);

  /* ── 저장 (dirty 행만) ── */
  const doSave = useCallback(() => {
    const dirty = data.filter(r => r._dirty);
    if (!dirty.length) { showMsg('변경된 내용이 없습니다.', 'info'); return; }

    setConfirmDlg({
      show: true,
      message: `${dirty.length}건의 보정사항을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const rows = dirty.map(r => ({
            SUSER_ID: r.SUSER_ID,
            SUW_DT: workDt,
            SUW_NO: r.SUW_NO,
            SUW_FM_TM: r.SUW_FM_TM || null,
            SUW_TO_TM: r.SUW_TO_TM || null,
            MEMO: r.MEMO || '',
          }));
          const res = await apiFetch('/api/suser-work-cret/save', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
              rows,
            }),
          });
          if (!res) return;
          showMsg(`저장 완료: ${res.saved}건`, 'success');
          doSearch();
        } catch (e) {
          if (e.name !== 'AbortError') showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [data, workDt, filters, apiFetch, showMsg, doSearch]);

  /* ── 삭제 (논리 삭제 LIVE_YN='N') ── */
  const doDelete = useCallback(() => {
    if (selectedIdx < 0 || selectedIdx >= data.length) {
      showMsg('삭제할 행을 선택하세요.', 'warning'); return;
    }
    const target = data[selectedIdx];
    setConfirmDlg({
      show: true,
      type: 'error',
      message: `[${target.SUSER_NM}] ${workDt} ${target.SUW_NO}회차 기록을 삭제하시겠습니까?\n(실제 출퇴근 기록은 보존됩니다)`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          await apiFetch('/api/suser-work-cret/delete', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
              suser_id: target.SUSER_ID, suw_dt: workDt, suw_no: target.SUW_NO,
            }),
          });
          showMsg('삭제 완료', 'success');
          doSearch();
        } catch (e) {
          if (e.name !== 'AbortError') showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [selectedIdx, data, workDt, filters, apiFetch, showMsg, doSearch]);

  /* ── 날짜 ◀/▶ 이동 ── */
  const shiftDay = useCallback((delta) => {
    const [y, m, d] = workDt.split('-').map(n => parseInt(n, 10));
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + delta);
    setWorkDt(`${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`);
  }, [workDt]);

  const onButton = useCallback((btn) => {
    switch (btn) {
      case 'search': doSearch(); break;
      case 'save':   doSave(); break;
      case 'delete': doDelete(); break;
      case 'close':  onClose?.(); break;
      default: break;
    }
  }, [doSearch, doSave, doDelete, onClose]);

  /* ── 행 스타일 (논리 삭제) ── */
  const rowClassName = useCallback((row) => {
    if (row.LIVE_YN === 'N') return 'cancelled';
    return '';
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ search: true, delete: true, save: true, close: true }}
          onButton={onButton}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="filter-label">근무일:</span>
            <button type="button" onClick={() => shiftDay(-1)}
              style={{ width: 26, height: 26, border: '1px solid #d1d5db', background: '#fff',
                       borderRadius: 4, cursor: 'pointer', fontSize: 12 }}>◀</button>
            <input type="date" value={workDt}
              onChange={e => setWorkDt(e.target.value)}
              style={{ ...INPUT_DATE_STYLE, width: 130 }} />
            <button type="button" onClick={() => shiftDay(1)}
              style={{ width: 26, height: 26, border: '1px solid #d1d5db', background: '#fff',
                       borderRadius: 4, cursor: 'pointer', fontSize: 12 }}>▶</button>
            <button type="button" onClick={() => setWorkDt(todayStr())}
              style={{ height: 26, padding: '0 10px', fontSize: 11, fontWeight: 600,
                       background: '#f3f4f6', color: '#374151',
                       border: '1px solid #d1d5db', borderRadius: 4, cursor: 'pointer' }}>오늘</button>
          </div>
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
          <span className="filter-label">시프트</span>
          <select
            value={selShift}
            onChange={e => setSelShift(e.target.value)}
            style={selectStyle}
          >
            <option value="">전체</option>
            {shiftList.map(k => {
              const id = pick(k, 'suws_id');
              const nm = pick(k, 'suws_nm');
              const prt = pick(k, 'suws_prt_nm');
              return (
                <option key={id} value={id}>
                  {prt && prt !== nm ? `${nm} (${prt})` : nm}
                </option>
              );
            })}
          </select>
        </PageToolbar>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={COLUMNS}
          data={data}
          showFooter={false}
          onCellChange={handleCellChange}
          onRowClick={(row, idx) => setSelectedIdx(idx)}
          selectedRowIndex={selectedIdx}
          rowClassName={rowClassName}
          excelName={`출퇴근보정_${workDt}`}
          emptyMessage={searched ? '조회된 출퇴근 기록이 없습니다.' : '매장과 근무일을 선택하고 조회하세요.'}
          cancelField="LIVE_YN"
        />
      </div>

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
