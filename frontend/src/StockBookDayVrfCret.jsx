import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { useAbort } from './fetchUtils';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';

/**
 * StockBookDayVrfCret – 일별 실사 등록
 * stock_book.stk_user_input1~5 직접 기록, 재고 즉시 반영
 */

const MENU_ID = 'm_stock_book_day_vrf';

const StockBookDayVrfCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: 'confirm', onOk: null });

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });

  // 실사일 (변경 불가 — 조회 후 고정)
  const [stkDt, setStkDt] = useState(() => new Date().toISOString().slice(0, 10));
  const [searched, setSearched] = useState(false);

  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);

  // 슬롯 정보
  const [slotNo, setSlotNo] = useState(null);
  const [slotUsers, setSlotUsers] = useState([]); // [{no:1, usrid:'kim'}, ...]

  // 상품 필터
  const [searchGd, setSearchGd] = useState('');
  const searchInputRef = useRef(null);

  const uidRef = useRef(0);
  const filteredRef = useRef([]);

  // 행 선택 (개별 원복용)
  const [selectedUid, setSelectedUid] = useState(null);

  // 편집 가능한 컬럼 이름 (본인 슬롯)
  const inputColKey = slotNo ? `stk_user_input${slotNo}` : null;

  // 필터링
  const filteredData = useMemo(() => {
    if (!searchGd.trim()) return data;
    const s = searchGd.trim().toLowerCase();
    return data.filter(r =>
      (r.gd_id || '').toLowerCase().includes(s) ||
      (r.gd_nm || '').toLowerCase().includes(s) ||
      (r.gd_barcode || '').toLowerCase().includes(s)
    );
  }, [data, searchGd]);
  useEffect(() => { filteredRef.current = filteredData; }, [filteredData]);

  // 컬럼 정의 — 동적 (slotNo에 따라 편집 가능 컬럼 결정)
  const columns = useMemo(() => {
    const cols = [
      { key: 'gd_id',    label: '상품ID', width: 70,  align: 'center' },
      { key: 'gd_nm',    label: '상품명', width: 150, align: 'left' },
      { key: 'unit_nm',  label: '규격',   width: 45,  align: 'center' },
      { key: 'bf_qty',   label: '전일수량', width: 60, align: 'right', type: 'num' },
    ];

    // 슬롯 1~5
    for (let i = 1; i <= 5; i++) {
      const key = `stk_user_input${i}`;
      const usrInfo = slotUsers.find(u => u.no === i);
      const label = usrInfo?.usrid ? `${usrInfo.usrid}` : `실사${i}`;
      cols.push({
        key, label, width: 33, align: 'right', type: 'num', noSum: true,
        editable: slotNo === i,
      });
    }

    cols.push(
      { key: 'vrf_total',  label: '실사합계', width: 65, align: 'right', type: 'num' },
      { key: 'vrf_diff',   label: '차액',   width: 65, align: 'right', type: 'num',
        cellClassName: (row) => {
          const diff = row?.vrf_diff || 0;
          return diff < 0 ? 'dg-negative' : diff > 0 ? 'dg-positive' : '';
        }},
      // 충돌 정보
      { key: 'stk_bsn_qty',   label: '판매', width: 50, align: 'right', type: 'num',
        cellClassName: (row) => (row?.stk_bsn_qty || 0) !== 0 ? 'dg-warn' : '' },
      { key: 'stk_prs_qty',   label: '입고', width: 50, align: 'right', type: 'num',
        cellClassName: (row) => (row?.stk_prs_qty || 0) !== 0 ? 'dg-warn' : '' },
      { key: 'stk_stkae_qty', label: '조정', width: 50, align: 'right', type: 'num',
        cellClassName: (row) => (row?.stk_stkae_qty || 0) !== 0 ? 'dg-warn' : '' },
    );

    return cols;
  }, [slotNo, slotUsers]);

  // 조회 후 데이터 가공
  const processData = useCallback((rows) => {
    return (rows || []).map(r => {
      const total = (r.stk_user_input1 || 0) + (r.stk_user_input2 || 0) + (r.stk_user_input3 || 0)
                  + (r.stk_user_input4 || 0) + (r.stk_user_input5 || 0);
      return {
        ...r,
        vrf_total: r.stk_live_vrf_qty != null ? r.stk_live_vrf_qty : total,
        vrf_diff: r.stk_live_vrf_diff != null ? r.stk_live_vrf_diff : (total > 0 ? total - (r.bf_qty || 0) : 0),
        _uid: ++uidRef.current,
      };
    });
  }, []);

  // 슬롯 유저 추출
  const extractSlotUsers = useCallback((rows) => {
    const users = [];
    if (rows.length > 0) {
      for (let i = 1; i <= 5; i++) {
        const usrid = rows[0][`stk_input_usrid${i}`] || '';
        if (usrid) users.push({ no: i, usrid });
      }
    }
    return users;
  }, []);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    setLoading(true);
    setSearched(false);
    try {
      // 슬롯 확인
      const slotRes = await apiFetch('/api/stock-book-day-vrf-cret/slot-status', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, stk_dt: stkDt,
      });
      if (!slotRes) return;
      if (slotRes.code === 1) {
        showMsg(slotRes.message, 'warning');
        setSlotNo(null);
      } else {
        setSlotNo(slotRes.slot_no);
      }

      // 데이터 조회
      const res = await apiFetch('/api/stock-book-day-vrf-cret/list', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, stk_dt: stkDt,
      });
      if (!res) return;
      const rows = (res.data ?? res) || [];
      setData(processData(rows));
      setSlotUsers(extractSlotUsers(rows));
      setSearched(true);

      // 충돌 경고 (판매/입고/조정 수량이 있는 상품 건수)
      const conflictCnt = rows.filter(r =>
        (r.stk_bsn_qty || 0) !== 0 || (r.stk_prs_qty || 0) !== 0 || (r.stk_stkae_qty || 0) !== 0
      ).length;
      if (conflictCnt > 0) {
        showMsg(`실사일에 판매/입고/조정 거래가 있는 상품이 ${conflictCnt}건 있습니다.\n실사에 반영되지 않은 거래이므로 주의하세요.`, 'warning');
      }
    } catch (e) {
      showMsg(`조회 오류: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, stkDt, apiFetch, processData, extractSlotUsers]);

  /* ── 셀 변경 ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData(prev => prev.map(r => {
      if (r._uid !== target._uid) return r;
      const upd = { ...r, [key]: value, _dirty: true };
      const total = (upd.stk_user_input1 || 0) + (upd.stk_user_input2 || 0)
                  + (upd.stk_user_input3 || 0) + (upd.stk_user_input4 || 0)
                  + (upd.stk_user_input5 || 0);
      upd.vrf_total = total;
      upd.vrf_diff = total - (upd.bf_qty || 0);
      return upd;
    }));
  }, []);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    if (!slotNo) { showMsg('슬롯이 할당되지 않았습니다. 다시 조회하세요.', 'warning'); return; }
    const dirtyRows = data.filter(d => d._dirty);
    if (dirtyRows.length === 0) { showMsg('수정된 항목이 없습니다.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건 실사 저장 + 재고 반영하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetch('/api/stock-book-day-vrf-cret/save', {
            h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, stk_dt: stkDt,
          }, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              detail_list: dirtyRows.map(d => ({
                gd_id: d.gd_id,
                input_qty: d[inputColKey] || 0,
                bf_qty: d.bf_qty || 0,
              })),
            }),
          });
          if (!res) return;
          showMsg('실사 저장 + 재고 반영 완료', 'success');
          doSearch();
        } catch (e) {
          showMsg(`저장 오류: ${e.message}`, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [data, slotNo, inputColKey, filters, stkDt, apiFetch, doSearch]);

  /* ── 취소(원복) ── */
  const doCancel = useCallback(() => {
    if (!slotNo) { showMsg('슬롯이 할당되지 않았습니다.', 'warning'); return; }

    setConfirmDlg({
      show: true, type: 'error',
      message: `슬롯 ${slotNo}의 실사 입력값을 전체 원복하시겠습니까?\n재고가 역반영됩니다.`,
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading('원복 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetch('/api/stock-book-day-vrf-cret/cancel', {
            h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
            stk_dt: stkDt, slot_no: slotNo,
          }, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          });
          if (!res) return;
          showMsg('실사 원복 완료', 'success');
          doSearch();
        } catch (e) {
          showMsg(`원복 오류: ${e.message}`, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [slotNo, filters, stkDt, apiFetch, doSearch]);

  /* ── 행 선택 ── */
  const handleRowClick = useCallback((row) => {
    setSelectedUid(row?._uid ?? null);
  }, []);

  const selectedRowIdx = useMemo(
    () => filteredData.findIndex(d => d._uid === selectedUid),
    [filteredData, selectedUid],
  );

  /* ── 개별 상품 원복 ── */
  const doCancelOne = useCallback(() => {
    if (!slotNo) { showMsg('슬롯이 할당되지 않았습니다.', 'warning'); return; }
    if (selectedUid == null) { showMsg('원복할 상품을 선택하세요.', 'warning'); return; }
    const target = data.find(d => d._uid === selectedUid);
    if (!target) { showMsg('원복할 상품을 선택하세요.', 'warning'); return; }
    const inputVal = target[inputColKey] || 0;
    if (inputVal === 0) { showMsg('해당 상품에 실사 입력값이 없습니다.', 'warning'); return; }

    setConfirmDlg({
      show: true, type: 'error',
      message: `${target.gd_nm} 실사 원복하시겠습니까?\n재고가 역반영됩니다.`,
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading('원복 중...');
        try {
          const res = await apiFetch('/api/stock-book-day-vrf-cret/cancel', {
            h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
            stk_dt: stkDt, slot_no: slotNo,
          }, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ gd_ids: [target.gd_id] }),
          });
          if (!res) return;
          showMsg('원복 완료', 'success');
          setSelectedUid(null);
          doSearch();
        } catch (e) {
          showMsg(`원복 오류: ${e.message}`, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [slotNo, selectedUid, data, inputColKey, filters, stkDt, apiFetch, doSearch]);

  /* ── 버튼 핸들러 ── */
  const handleButton = useCallback((action) => {
    switch (action) {
      case 'search': doSearch(); break;
      case 'save': doSave(); break;
      case 'delete': doCancel(); break;
      case 'close': onClose?.(); break;
    }
  }, [doSearch, doSave, doCancel, onClose]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ search: true, save: true, delete: true, close: true }}
          buttonLabels={{ delete: '원복' }}
          onButton={handleButton}
        >
          <span className="filter-label">실사일</span>
          <input type="date" value={stkDt} onChange={e => { if (!searched) setStkDt(e.target.value); }}
            disabled={searched}
            style={{ fontSize: 12, padding: '3px 6px', border: '1px solid #d1d5db', borderRadius: 4,
                     background: searched ? '#f3f4f6' : '#fff' }} />
          <span className="filter-label">상품검색</span>
          <ClearableInput ref={searchInputRef} value={searchGd}
            onChange={e => setSearchGd(e.target.value)} onClear={() => setSearchGd('')}
            placeholder="상품ID/명/바코드" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 140 }} />
          {slotNo && (
            <span style={{ fontSize: 11, color: '#6b7280', marginLeft: 8 }}>
              슬롯: <b style={{ color: '#1d4ed8' }}>{slotNo}</b>
            </span>
          )}
        </PageToolbar>
      </div>

      {/* 슬롯 현황 */}
      {searched && slotUsers.length > 0 && (
        <div style={{ padding: '4px 12px', background: '#eff6ff', borderBottom: '1px solid #bfdbfe',
          fontSize: 11, display: 'flex', gap: 12, alignItems: 'center' }}>
          <span style={{ fontWeight: 600, color: '#1e40af' }}>실사자:</span>
          {slotUsers.map(u => (
            <span key={u.no} style={{ color: slotNo === u.no ? '#1d4ed8' : '#6b7280',
              fontWeight: slotNo === u.no ? 700 : 400 }}>
              {u.no}:{u.usrid}
            </span>
          ))}
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {/* 개별 원복 버튼 */}
        <div style={{ padding: '4px 12px', background: '#f9fafb', borderBottom: '1px solid #e5e7eb',
          display: 'flex', alignItems: 'center', gap: 8, fontSize: 11 }}>
          <span style={{ flex: 1, color: '#6b7280' }}>
            {selectedUid != null && data.find(d => d._uid === selectedUid)
              ? `선택: ${data.find(d => d._uid === selectedUid).gd_nm}`
              : '상품을 선택하면 개별 원복할 수 있습니다.'}
          </span>
          <button type="button" onClick={doCancelOne}
            disabled={!slotNo || selectedUid == null}
            style={{ fontSize: 11, padding: '3px 10px', border: '1px solid #fca5a5',
              borderRadius: 4, background: (!slotNo || selectedUid == null) ? '#f3f4f6' : '#fee2e2',
              color: (!slotNo || selectedUid == null) ? '#9ca3af' : '#b91c1c',
              fontWeight: 600, cursor: (!slotNo || selectedUid == null) ? 'not-allowed' : 'pointer' }}>
            선택 원복
          </button>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid menuId={MENU_ID} gridId="dw_1"
            columns={columns} data={filteredData}
            showFooter onCellChange={handleCellChange}
            onRowClick={handleRowClick}
            selectedRowIndex={selectedRowIdx >= 0 ? selectedRowIdx : null}
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
            excelName="일별실사" />
        </div>
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} type={confirmDlg.type} message={confirmDlg.message}
        onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg(p => ({ ...p, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default StockBookDayVrfCret;
