import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { useAbort } from './fetchUtils';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';

/**
 * StockBookUserCret – 월별 실사 등록 (마감 실사)
 * stock_book_user 테이블, 재고 미반영. CC 마감(sbu_stt_yn='Y') 시 수정 차단.
 */

const MENU_ID = 'm_stock_book_user_cret';

const StockBookUserCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: 'confirm', onOk: null });

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });

  // 실사월 (YYYY-MM)
  const [sbuYm, setSbuYm] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  // 실사기준일
  const [bfDt, setBfDt] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return d.toISOString().slice(0, 10);
  });

  const [searched, setSearched] = useState(false);
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);

  // 헤더 정보
  const [header, setHeader] = useState(null);
  const isClosed = header?.sbu_stt_yn === 'Y';

  // 슬롯 정보
  const [slotNo, setSlotNo] = useState(null);
  const [slotUsers, setSlotUsers] = useState([]);

  // 상품 필터
  const [searchGd, setSearchGd] = useState('');

  const uidRef = useRef(0);
  const filteredRef = useRef([]);

  const inputColKey = slotNo ? `sbu_input_qty${slotNo}` : null;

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

  // 컬럼 정의
  const columns = useMemo(() => {
    const cols = [
      { key: 'gd_id',      label: '상품ID', width: 70,  align: 'center' },
      { key: 'gd_nm',      label: '상품명', width: 150, align: 'left' },
      { key: 'unit_nm',    label: '규격',   width: 45,  align: 'center' },
      { key: 'sbu_bf_qty', label: '기준일수량', width: 70, align: 'right', type: 'num' },
    ];

    for (let i = 1; i <= 6; i++) {
      const key = `sbu_input_qty${i}`;
      const usrInfo = slotUsers.find(u => u.no === i);
      const label = usrInfo?.nm || usrInfo?.usrid || `실사${i}`;
      cols.push({
        key, label, width: 65, align: 'right', type: 'num', noSum: true,
        editable: slotNo === i && !isClosed,
      });
    }

    cols.push(
      { key: 'sbu_qty', label: '실사합계', width: 65, align: 'right', type: 'num' },
      { key: 'gap_qty', label: '차액', width: 65, align: 'right', type: 'num',
        cellClassName: (row) => {
          const diff = row?.gap_qty || 0;
          return diff < 0 ? 'dg-negative' : diff > 0 ? 'dg-positive' : '';
        }},
      { key: 'memo', label: '메모', width: 120, align: 'left', editable: !isClosed },
      { key: 'info', label: '본사코멘트', width: 120, align: 'left' },
    );

    return cols;
  }, [slotNo, slotUsers, isClosed]);

  // 데이터 가공
  const processData = useCallback((rows) => {
    return (rows || []).map(r => ({
      ...r,
      gap_qty: (r.sbu_qty || 0) - (r.sbu_bf_qty || 0),
      _uid: ++uidRef.current,
    }));
  }, []);

  // 헤더에서 슬롯 유저 추출
  const extractSlotUsers = useCallback((hdr) => {
    const users = [];
    if (!hdr) return users;
    for (let i = 1; i <= 6; i++) {
      const usrid = hdr[`sbu_input_usrid${i}`] || '';
      const nm = hdr[`sbu_input_nm${i}`] || '';
      if (usrid) users.push({ no: i, usrid, nm });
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
      // 헤더 조회
      const hRes = await apiFetch('/api/stock-book-user-cret/header', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, sbu_yyyymm: sbuYm,
      });
      if (!hRes) return;
      const hdr = hRes.data;
      setHeader(hdr);
      setSlotUsers(extractSlotUsers(hdr));

      // 기준일 세팅 (기존 데이터가 있으면 헤더의 기준일 사용)
      if (hdr?.sbu_bf_dt) {
        const bfDtStr = typeof hdr.sbu_bf_dt === 'string' ? hdr.sbu_bf_dt.slice(0, 10) : '';
        if (bfDtStr && bfDtStr !== '1900-01-01') setBfDt(bfDtStr);
      }

      // 슬롯 확인
      const slotRes = await apiFetch('/api/stock-book-user-cret/slot-status', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, sbu_yyyymm: sbuYm,
      });
      if (slotRes) {
        if (slotRes.code === 1) {
          showMsg(slotRes.message, 'warning');
          setSlotNo(null);
        } else {
          setSlotNo(slotRes.slot_no);
        }
      }

      // 상세 조회
      const dRes = await apiFetch('/api/stock-book-user-cret/detail', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, sbu_yyyymm: sbuYm,
      });
      if (!dRes) return;
      const rows = (dRes.data ?? dRes) || [];
      setData(processData(rows));
      setSearched(true);

      if (hdr?.sbu_stt_yn === 'Y') {
        showMsg('마감이 완료된 자료입니다. 수정할 수 없습니다.', 'warning');
      }
    } catch (e) {
      showMsg(`조회 오류: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, sbuYm, apiFetch, processData, extractSlotUsers]);

  /* ── 셀 변경 ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData(prev => prev.map(r => {
      if (r._uid !== target._uid) return r;
      const upd = { ...r, [key]: value, _dirty: true };
      if (key.startsWith('sbu_input_qty')) {
        const total = (upd.sbu_input_qty1 || 0) + (upd.sbu_input_qty2 || 0)
                    + (upd.sbu_input_qty3 || 0) + (upd.sbu_input_qty4 || 0)
                    + (upd.sbu_input_qty5 || 0) + (upd.sbu_input_qty6 || 0);
        upd.sbu_qty = total;
        upd.gap_qty = total - (upd.sbu_bf_qty || 0);
      }
      return upd;
    }));
  }, []);

  /* ── 신규 ── */
  const doNew = useCallback(() => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    if (isClosed) { showMsg('마감 완료된 자료입니다.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${sbuYm}월의 새로운 실사 내역을 생성하시겠습니까?\n(실사기준일: ${bfDt})\n\n※ 상품이 많은 경우 최대 5분 정도 소요될 수 있습니다.`,
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading('실사 내역 생성 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetch('/api/stock-book-user-cret/new', {
            h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
            sbu_yyyymm: sbuYm, bf_dt: bfDt,
          }, { method: 'POST' });
          if (!res) return;
          showMsg(res.message || '생성 완료', 'success');
          doSearch();
        } catch (e) {
          showMsg(`생성 오류: ${e.message}`, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [filters, sbuYm, bfDt, isClosed, apiFetch, doSearch]);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    if (isClosed) { showMsg('마감 완료된 자료입니다.', 'warning'); return; }
    if (!slotNo) { showMsg('슬롯이 할당되지 않았습니다. 다시 조회하세요.', 'warning'); return; }
    const dirtyRows = data.filter(d => d._dirty);
    if (dirtyRows.length === 0) { showMsg('수정된 항목이 없습니다.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건 저장하시겠습니까?\n(재고에는 반영되지 않습니다)`,
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading('저장 중입니다...');
        try {
          const res = await apiFetch('/api/stock-book-user-cret/save', {
            h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, sbu_yyyymm: sbuYm,
          }, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              detail_list: dirtyRows.map(d => ({
                gd_id: d.gd_id,
                input_qty: d[inputColKey] || 0,
              })),
            }),
          });
          if (!res) return;
          showMsg('저장 완료', 'success');
          doSearch();
        } catch (e) {
          showMsg(`저장 오류: ${e.message}`, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [data, slotNo, inputColKey, isClosed, filters, sbuYm, apiFetch, doSearch]);

  /* ── 마감 ── */
  const doClose = useCallback(() => {
    if (isClosed) { showMsg('이미 마감된 자료입니다.', 'warning'); return; }
    if (data.length === 0) { showMsg('실사 데이터가 없습니다.', 'warning'); return; }

    setConfirmDlg({
      show: true, type: 'warning',
      message: `${sbuYm}월 실사를 마감하시겠습니까?\n마감 후에는 수정할 수 없습니다.`,
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading('마감 중입니다...');
        try {
          const res = await apiFetch('/api/stock-book-user-cret/close', {
            h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, sbu_yyyymm: sbuYm,
          }, { method: 'POST' });
          if (!res) return;
          showMsg('마감 완료', 'success');
          doSearch();
        } catch (e) {
          showMsg(`마감 오류: ${e.message}`, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [isClosed, data, sbuYm, filters, apiFetch, doSearch]);

  /* ── 원복 ── */
  const doCancelSlot = useCallback(() => {
    if (isClosed) { showMsg('마감 완료된 자료입니다.', 'warning'); return; }
    if (!slotNo) { showMsg('슬롯이 할당되지 않았습니다.', 'warning'); return; }

    setConfirmDlg({
      show: true, type: 'error',
      message: `슬롯 ${slotNo}의 입력값을 전체 원복하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading('원복 중입니다...');
        try {
          const res = await apiFetch('/api/stock-book-user-cret/cancel-slot', {
            h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
            sbu_yyyymm: sbuYm, slot_no: slotNo,
          }, { method: 'POST' });
          if (!res) return;
          showMsg('원복 완료', 'success');
          doSearch();
        } catch (e) {
          showMsg(`원복 오류: ${e.message}`, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [isClosed, slotNo, filters, sbuYm, apiFetch, doSearch]);

  /* ── 버튼 핸들러 ── */
  const handleButton = useCallback((action) => {
    switch (action) {
      case 'new': doNew(); break;
      case 'search': doSearch(); break;
      case 'save': doSave(); break;
      case 'delete': doCancelSlot(); break;
      case 'close': onClose?.(); break;
    }
  }, [doNew, doSearch, doSave, doCancelSlot, onClose]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: true, search: true, save: true, delete: true, close: true }}
          buttonLabels={{ delete: '원복' }}
          extraButtons={[
            { key: 'settle', label: '마감', onClick: doClose,
              style: { background: isClosed ? '#d1d5db' : '#fbbf24', color: isClosed ? '#6b7280' : '#78350f', fontWeight: 600 },
              disabled: isClosed },
          ]}
          onButton={handleButton}
        >
          <span className="filter-label">실사월</span>
          <input type="month" value={sbuYm} onChange={e => setSbuYm(e.target.value)}
            style={{ fontSize: 12, padding: '3px 6px', border: '1px solid #d1d5db', borderRadius: 4, width: 120 }} />
          <span className="filter-label">기준일</span>
          <input type="date" value={bfDt} onChange={e => setBfDt(e.target.value)}
            disabled={isClosed}
            style={{ fontSize: 12, padding: '3px 6px', border: '1px solid #d1d5db', borderRadius: 4,
                     background: isClosed ? '#f3f4f6' : '#fff' }} />
          <span className="filter-label">상품검색</span>
          <ClearableInput value={searchGd}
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

      {/* 헤더 정보: 마감 상태 + 실사자 목록 */}
      {searched && (
        <div style={{ padding: '4px 12px', borderBottom: '1px solid #e5e7eb',
          fontSize: 11, display: 'flex', gap: 12, alignItems: 'center',
          background: isClosed ? '#fef2f2' : '#eff6ff' }}>
          <span style={{ fontWeight: 600, color: isClosed ? '#b91c1c' : '#1e40af' }}>
            {isClosed ? '마감 완료' : '진행 중'}
          </span>
          {slotUsers.length > 0 && (
            <>
              <span style={{ color: '#9ca3af' }}>|</span>
              <span style={{ color: '#6b7280' }}>실사자:</span>
              {slotUsers.map(u => (
                <span key={u.no} style={{ color: slotNo === u.no ? '#1d4ed8' : '#6b7280',
                  fontWeight: slotNo === u.no ? 700 : 400 }}>
                  {u.no}:{u.nm || u.usrid}
                </span>
              ))}
            </>
          )}
          {!header && searched && (
            <span style={{ color: '#9ca3af' }}>실사 내역이 없습니다. [신규]로 생성하세요.</span>
          )}
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid menuId={MENU_ID} gridId="dw_1"
          columns={columns} data={filteredData}
          showFooter onCellChange={handleCellChange}
          emptyMessage={searched ? '조회 결과가 없습니다. [신규]로 생성하세요.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          excelName="월별실사" />
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} type={confirmDlg.type} message={confirmDlg.message}
        onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg(p => ({ ...p, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default StockBookUserCret;
