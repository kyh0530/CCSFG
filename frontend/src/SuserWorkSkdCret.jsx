/**
 * 매장근무 스케쥴 등록 (SuserWorkSkdCret.jsx)
 * SUSER_WORK_SKD 테이블 CRUD
 *
 * 근무상태 코드 마스터: 결근, 주휴, 연차, 반차, 병가, 공가 등
 * - SUWS_DP_COLOR: PB BGR int → CSS RGB 변환
 * - SUWS_DP_YN: 캘린더 표시 여부
 * - SUWS_WORK_DAY: 근무일 환산 (1.0=전일, 0.5=반차, 0.0=미근무)
 * - SUWS_PAY_YN: 급여 계산 포함 여부
 */
import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import { INPUT_STYLE } from './ClearableInput';

const MENU_ID = 'm_suser_work_skd_cret';

/* ── PB BGR int ↔ CSS hex 변환 ── */
const bgrToHex = (bgr) => {
  const v = parseInt(bgr, 10) || 0;
  const r = v & 0xFF;
  const g = (v >> 8) & 0xFF;
  const b = (v >> 16) & 0xFF;
  return `#${r.toString(16).padStart(2,'0')}${g.toString(16).padStart(2,'0')}${b.toString(16).padStart(2,'0')}`;
};
const hexToBgr = (hex) => {
  const h = hex.replace('#', '');
  const r = parseInt(h.substring(0, 2), 16);
  const g = parseInt(h.substring(2, 4), 16);
  const b = parseInt(h.substring(4, 6), 16);
  return r + g * 256 + b * 65536;
};

/* ── 색상 팔레트 (자주 쓰는 색상) ── */
const COLOR_PALETTE = [
  '#FFFFFF','#F87171','#FB923C','#FBBF24','#A3E635','#34D399',
  '#22D3EE','#60A5FA','#818CF8','#C084FC','#F472B6','#9CA3AF',
  '#FCA5A5','#FDBA74','#FDE68A','#D9F99D','#A7F3D0','#A5F3FC',
  '#BFDBFE','#C7D2FE','#E9D5FF','#FBCFE8','#D1D5DB','#000000',
];

/* ── 색상 선택 모달 ── */
function ColorPickerModal({ show, currentColor, onSelect, onClose }) {
  if (!show) return null;
  const currentHex = bgrToHex(currentColor);
  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      background: 'rgba(0,0,0,0.3)', zIndex: 10000,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }} onClick={onClose}>
      <div style={{
        background: '#fff', borderRadius: 12, padding: '20px 24px', width: 300,
        boxShadow: '0 16px 48px rgba(0,0,0,0.2)',
      }} onClick={e => e.stopPropagation()}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 14, color: '#1f2937' }}>색상 선택</div>

        {/* 팔레트 */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6, marginBottom: 14 }}>
          {COLOR_PALETTE.map(hex => (
            <button type="button" key={hex} onClick={() => onSelect(hexToBgr(hex))}
              style={{
                width: 36, height: 36, borderRadius: 6, border: currentHex === hex.toLowerCase() ? '3px solid #2563eb' : '1px solid #d1d5db',
                background: hex, cursor: 'pointer', transition: 'transform 0.1s',
              }}
              onMouseOver={e => e.currentTarget.style.transform = 'scale(1.15)'}
              onMouseOut={e => e.currentTarget.style.transform = 'scale(1)'}
            />
          ))}
        </div>

        {/* 직접 입력 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
          <span style={{ fontSize: 12, color: '#6b7280' }}>직접 선택:</span>
          <input type="color" value={currentHex}
            onChange={e => onSelect(hexToBgr(e.target.value))}
            style={{ width: 40, height: 32, border: 'none', cursor: 'pointer', padding: 0 }} />
          <span style={{ fontSize: 12, color: '#9ca3af', fontFamily: 'monospace' }}>{currentHex}</span>
        </div>

        <div style={{ textAlign: 'center' }}>
          <button type="button" onClick={onClose} style={{
            height: 32, padding: '0 24px', fontSize: 13, fontWeight: 600,
            background: '#f3f4f6', color: '#374151', border: '1px solid #d1d5db',
            borderRadius: 6, cursor: 'pointer',
          }}>닫기</button>
        </div>
      </div>
    </div>
  );
}

/* ── 상태구분 옵션 ── */
const OPT_ST = [
  { value: 'T', label: '시간제' },
  { value: 'A', label: '전일' },
  { value: 'I', label: '입사' },
  { value: 'O', label: '퇴사' },
  { value: 'D', label: '이동' },
  { value: 'X', label: '시스템' },
  { value: 'B', label: '기타' },
];

/* ── 그리드 컬럼 정의 ── */
const COLUMNS = [
  { key: 'SUWS_ID', label: '코드', width: 70 },
  { key: 'SUWS_NM', label: '명칭', width: 140, editable: true },
  { key: 'SUWS_PRT_NM', label: '약어', width: 70, editable: true },
  { key: 'SUWS_ST', label: '구분', width: 70, type: 'select', editable: true, options: OPT_ST },
  { key: '_FM_DISP', label: '시작시간', width: 75, editable: true },
  { key: '_TO_DISP', label: '종료시간', width: 75, editable: true },
  { key: 'SUWS_WORK_DAY', label: '근무일환산', width: 80, type: 'num', editable: true, noSum: true,
    format: v => v != null && v !== '' ? Number(v).toFixed(1) : '' },
  { key: 'SUWS_PAY_YN', label: '급여포함', width: 65, type: 'checkbox', editable: true, align: 'center' },
  { key: 'SUWS_DP_YN', label: '캘린더표시', width: 75, type: 'checkbox', editable: true, align: 'center' },
  { key: 'SUWS_TIME_MOD_YN', label: '시간수정', width: 65, type: 'checkbox', editable: true, align: 'center' },
  { key: 'SUWS_DP_COLOR', label: '배경색', width: 55, align: 'center',
    format: () => '',
    cellStyle: (row) => {
      const hex = bgrToHex(row.SUWS_DP_COLOR);
      return hex ? { background: hex } : {};
    },
  },
  { key: 'SUWS_DP_COLOR_TEXT', label: '글자색', width: 55, align: 'center',
    format: () => '',
    cellStyle: (row) => {
      const hex = bgrToHex(row.SUWS_DP_COLOR_TEXT);
      return hex ? { background: hex } : {};
    },
  },
  { key: '_COLOR_PREVIEW', label: '미리보기', width: 60, align: 'center',
    format: (v, row) => row?.SUWS_PRT_NM || row?.SUWS_NM || '',
    cellStyle: (row) => {
      const bg = bgrToHex(row.SUWS_DP_COLOR);
      const fg = bgrToHex(row.SUWS_DP_COLOR_TEXT);
      return {
        ...(bg ? { background: bg } : {}),
        ...(fg ? { color: fg } : {}),
        fontWeight: 700, fontSize: 11,
      };
    },
  },
  { key: 'LIVE_YN', label: '사용', width: 50, type: 'checkbox', editable: true, align: 'center' },
  { key: 'SORT_NO', label: '순번', width: 55, type: 'num', editable: true, noSum: true },
  { key: 'MEMO', label: '메모', width: 150, editable: true },
];

export default function SuserWorkSkdCret({ user, onClose }) {
  const { apiFetch } = useAbort();

  /* ── 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(-1);
  const [selectedUid, setSelectedUid] = useState(null);

  /* ── 상단 조회 옵션 (프론트 필터) ── */
  const [liveFilter, setLiveFilter] = useState('ALL');  // ALL=전체 / Y=사용 / N=미사용
  const [stFilter, setStFilter] = useState('ALL');      // ALL=전체 / OPT_ST 코드

  const filteredData = useMemo(() => data.filter(r => {
    if (liveFilter !== 'ALL') {
      const live = r.LIVE_YN === 'Y' ? 'Y' : 'N';
      if (live !== liveFilter) return false;
    }
    if (stFilter !== 'ALL' && (r.SUWS_ST || '') !== stFilter) return false;
    return true;
  }), [data, liveFilter, stFilter]);

  /* 필터 변경 시 선택 해제 (표시 인덱스가 어긋나는 것 방지) */
  useEffect(() => { setSelectedIdx(-1); setSelectedUid(null); }, [liveFilter, stFilter]);

  const uidRef = useRef(0);
  const filteredRef = useRef([]);
  filteredRef.current = filteredData;   // 셀 변경 시 표시중인 행 → 원본(_uid) 매칭용

  /* ── AlertDialog / ConfirmDialog ── */
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = useCallback((msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); }, []);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [colorPicker, setColorPicker] = useState({ show: false, uid: null, field: '', currentColor: 0 });

  /* ── 셀 더블클릭: 배경색/글자색 → 색상 피커 ── */
  const handleCellDblClick = useCallback((row, rowIdx, col) => {
    if (col.key === 'SUWS_DP_COLOR') {
      setColorPicker({ show: true, uid: row._uid, field: 'SUWS_DP_COLOR', currentColor: parseInt(row.SUWS_DP_COLOR, 10) || 0 });
    } else if (col.key === 'SUWS_DP_COLOR_TEXT') {
      setColorPicker({ show: true, uid: row._uid, field: 'SUWS_DP_COLOR_TEXT', currentColor: parseInt(row.SUWS_DP_COLOR_TEXT, 10) || 0 });
    }
  }, []);

  const handleColorSelect = useCallback((bgrVal) => {
    setData(prev => prev.map(r =>
      r._uid === colorPicker.uid ? { ...r, [colorPicker.field]: bgrVal, _dirty: true } : r
    ));
    setColorPicker({ show: false, uid: null, field: '', currentColor: 0 });
  }, [colorPicker.uid, colorPicker.field]);

  /* ── 셀 변경 ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    if (key === 'SUWS_ID' && !target._isNew) return;

    const updates = { _dirty: true };

    // 시간 컬럼: 숫자+콜론만 허용, 자동 HH:MM 포맷팅
    if (key === '_FM_DISP' || key === '_TO_DISP') {
      let digits = (value || '').replace(/[^0-9]/g, '').substring(0, 4);
      let formatted = '';
      if (digits.length >= 3) {
        formatted = digits.substring(0, 2) + ':' + digits.substring(2);
      } else {
        formatted = digits;
      }
      updates[key] = formatted;
      // datetime 원본 변환
      const dtKey = key === '_FM_DISP' ? 'SUWS_FM_TM' : 'SUWS_TO_TM';
      if (digits.length >= 4) {
        const hh = digits.substring(0, 2);
        const mm = digits.substring(2, 4);
        updates[dtKey] = `1900-01-01T${hh}:${mm}:00`;
      } else {
        updates[dtKey] = null;
      }
    } else {
      updates[key] = value;
    }

    setData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, ...updates } : r
    ));
  }, []);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const rows = await apiFetch('/api/suser-work-skd/list', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
      });
      if (!rows) return;
      setData((rows || []).map(r => ({
        ...r,
        _uid: ++uidRef.current,
        _FM_DISP: r.SUWS_FM_TM ? r.SUWS_FM_TM.substring(11, 16) : '',
        _TO_DISP: r.SUWS_TO_TM ? r.SUWS_TO_TM.substring(11, 16) : '',
      })));
      setSearched(true);
      setSelectedIdx(-1);
      setSelectedUid(null);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, apiFetch, showMsg]);

  /* ── 자동 조회 ── */
  const initRef = useRef(true);
  useEffect(() => {
    if (initRef.current) { initRef.current = false; return; }
    if (filters.s_id) doSearch();
  }, [filters.s_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 기본마스터 불러오기 ── */
  const doLoadMaster = useCallback(() => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: '기본 마스터 데이터를 불러오시겠습니까?\n현재 목록에 추가됩니다.',
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('마스터 데이터 불러오는 중...');
        try {
          const masterRows = await apiFetch('/api/suser-work-skd/master');
          if (!masterRows || !masterRows.length) {
            showMsg('기본 마스터 데이터가 없습니다.', 'info'); return;
          }
          // 기존 SUWS_ID와 중복 제거
          const existIds = new Set(data.map(r => r.SUWS_ID));
          const newRows = masterRows
            .filter(r => !existIds.has(r.SUWS_ID))
            .map(r => ({
              ...r,
              _uid: ++uidRef.current,
              _dirty: true,
              _isNew: true,
              _FM_DISP: r.SUWS_FM_TM ? r.SUWS_FM_TM.substring(11, 16) : '',
              _TO_DISP: r.SUWS_TO_TM ? r.SUWS_TO_TM.substring(11, 16) : '',
            }));
          if (!newRows.length) {
            showMsg('추가할 새로운 항목이 없습니다. (이미 등록됨)', 'info'); return;
          }
          setData(prev => [...prev, ...newRows]);
          showMsg(`${newRows.length}건 불러오기 완료. 저장 버튼을 눌러 확정하세요.`, 'success');
        } catch (e) {
          if (e.name !== 'AbortError') showMsg('불러오기 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [filters, data, apiFetch, showMsg]);

  /* ── 신규 ── */
  const doNew = useCallback(() => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    const newRow = {
      SUWS_ID: '',
      SUWS_NM: '',
      SUWS_PRT_NM: '',
      SUWS_ST: 'A',
      SUWS_WORK_DAY: 1.0,
      SUWS_PAY_YN: 'Y',
      SUWS_DP_YN: 'Y',
      SUWS_TIME_MOD_YN: 'N',
      SUWS_DP_COLOR: 16777215,  // white
      SUWS_DP_COLOR_TEXT: 0,
      LIVE_YN: 'Y',
      MEMO: '',
      SORT_NO: data.length + 1,
      _uid: ++uidRef.current,
      _dirty: true,
      _isNew: true,
    };
    // 조회 옵션 때문에 새 행이 안 보이는 것을 막기 위해 필터를 전체로 되돌린다
    setLiveFilter('ALL');
    setStFilter('ALL');
    setData(prev => [...prev, newRow]);
    setSelectedIdx(data.length);
    setSelectedUid(newRow._uid);
  }, [data.length, filters, showMsg]);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    const dirty = data.filter(r => r._dirty);
    if (!dirty.length) { showMsg('변경된 데이터가 없습니다.', 'info'); return; }

    // 명칭 필수 체크
    const noName = dirty.find(r => !(r.SUWS_NM || '').trim());
    if (noName) { showMsg('명칭을 입력하세요.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${dirty.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const rows = dirty.map(({ _uid, _dirty, _isNew, ...rest }) => rest);
          const res = await apiFetch('/api/suser-work-skd/save', null, {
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
  }, [data, filters, apiFetch, showMsg, doSearch]);

  /* ── 삭제 ── */
  const doDelete = useCallback(() => {
    const target = selectedUid != null ? data.find(r => r._uid === selectedUid) : null;
    if (!target) { showMsg('삭제할 행을 선택하세요.', 'warning'); return; }

    if (target._isNew) {
      setData(prev => prev.filter(r => r._uid !== target._uid));
      showMsg('신규 행이 삭제되었습니다.', 'info');
      return;
    }

    setConfirmDlg({
      show: true,
      type: 'error',
      message: `"${target.SUWS_NM}" (${target.SUWS_ID})을(를) 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          await apiFetch('/api/suser-work-skd/delete', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
              suws_id: target.SUWS_ID,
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
  }, [selectedUid, data, filters, apiFetch, showMsg, doSearch]);

  /* ── 버튼 핸들러 ── */
  const onButton = useCallback((btn) => {
    switch (btn) {
      case 'new':    doNew(); break;
      case 'search': doSearch(); break;
      case 'delete': doDelete(); break;
      case 'save':   doSave(); break;
      case 'close':  onClose?.(); break;
    }
  }, [doNew, doSearch, doDelete, doSave, onClose]);

  /* ── 행 스타일: 색상 미리보기 ── */
  const rowClassName = useCallback((row) => {
    if (row.LIVE_YN === 'N') return 'cancelled';
    return '';
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: true, search: true, delete: true, save: true, close: true }}
          onButton={onButton}
        >
          <button type="button" onClick={doLoadMaster}
            style={{
              height: 28, padding: '0 14px', fontSize: 12, fontWeight: 600,
              background: '#7c3aed', color: '#fff', border: 'none', borderRadius: 4,
              cursor: 'pointer',
            }}>
            기본마스터 불러오기
          </button>

          {/* 사용여부 */}
          <div className="toolbar-radio-group">
            <label><input type="radio" checked={liveFilter === 'ALL'} onChange={() => setLiveFilter('ALL')} /><span>전체</span></label>
            <label><input type="radio" checked={liveFilter === 'Y'} onChange={() => setLiveFilter('Y')} /><span>사용</span></label>
            <label><input type="radio" checked={liveFilter === 'N'} onChange={() => setLiveFilter('N')} /><span>미사용</span></label>
          </div>

          {/* 구분 */}
          <span className="filter-label">구분</span>
          <select value={stFilter} onChange={e => setStFilter(e.target.value)}
            style={{ ...INPUT_STYLE, width: 100 }}>
            <option value="ALL">전체</option>
            {OPT_ST.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>

          <span style={{ fontSize: 12, color: '#6b7280' }}>
            {filteredData.length}건{filteredData.length !== data.length ? ` / 전체 ${data.length}건` : ''}
          </span>
        </PageToolbar>
      </div>

      {/* 사용 안내 스트립 (항시 표시) — 본사(전체)/매장 스케줄 적용 규칙 */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '8px 14px',
        background: 'linear-gradient(to right, #eff6ff, #dbeafe)',
        borderBottom: '1px solid #bfdbfe',
        fontSize: 12, color: '#1e3a8a',
      }}>
        <span style={{ fontSize: 14 }}>💡</span>
        <span>
          매장을 <b>전체</b>로 두고 등록하면 <b>전 매장이 공통으로</b> 사용합니다.
          &nbsp;·&nbsp; 단, <b>매장에 등록된 스케줄이 1건이라도 있으면</b> 그 매장은
          본사(전체) 스케줄을 쓰지 않고 <b>자기 매장 스케줄만</b> 사용합니다.
        </span>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={COLUMNS}
          data={filteredData}
          showFooter={false}
          onCellChange={handleCellChange}
          onCellDblClick={handleCellDblClick}
          onRowClick={(row, idx) => { setSelectedIdx(idx); setSelectedUid(row?._uid ?? null); }}
          selectedRowIndex={selectedIdx}
          rowClassName={rowClassName}
          excelName="근태기초정보"
          emptyMessage={!searched ? '브랜드를 선택하고 조회하세요.'
            : (data.length ? '조회 옵션(사용여부·구분)에 맞는 항목이 없습니다.' : '조회 결과가 없습니다.')}
          cancelField="LIVE_YN"
        />
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType}
        onClose={() => setAlertMsg('')} />
      <ColorPickerModal
        show={colorPicker.show}
        currentColor={colorPicker.currentColor}
        onSelect={handleColorSelect}
        onClose={() => setColorPicker({ show: false, uid: null, currentColor: 0 })}
      />
    </div>
  );
}
