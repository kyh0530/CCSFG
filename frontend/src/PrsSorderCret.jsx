import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { useAbort } from './fetchUtils';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';

/**
 * PrsSorderCret – 매장 입고 등록 (무발주입고)
 * 레이아웃: 좌측(상품 목록) / 우측 상단(입고 헤더) / 우측 하단(입고 상세)
 */

const MENU_ID = 'm_prs_sorder_cret';

const GOODS_COLUMNS = [
  { key: 'gd_nm',         label: '품명',     width: 160, align: 'left' },
  { key: 'gd_sorder_uc',  label: '단가',     width: 70,  align: 'right', type: 'num', noSum: true },
  { key: 'unit_nm',       label: '규격',     width: 50,  align: 'center' },
  { key: 'stk_qty',       label: '현재고',   width: 50,  align: 'right', type: 'num' },
  { key: 'gd_uc',         label: '판매단가', width: 70,  align: 'right', type: 'num', noSum: true },
  { key: 'gd_id',         label: 'ID',       width: 60,  align: 'center' },
];

const HEADER_COLUMNS = [
  { key: 'so_no',     label: 'No',    width: 40,  align: 'center', type: 'num', noSum: true },
  { key: 'so_st',     label: '상태',  width: 50,  align: 'center' },
  { key: 'so_amt',    label: '금액',  width: 90,  align: 'right', type: 'num' },
];

const DETAIL_COLUMNS = [
  { key: 'sog_no',      label: 'No',       width: 36,  align: 'center', type: 'num', noSum: true },
  { key: 'gd_id',       label: '상품ID',   width: 70,  align: 'center' },
  { key: 'gd_nm',       label: '상품명',   width: 150, align: 'left' },
  { key: 'unit_id',     label: '규격',     width: 40,  align: 'center' },
  { key: 'sog_si_qty',  label: '입고수량', width: 60,  align: 'right', type: 'num', editable: true },
  { key: 'sog_uc',      label: '단가',     width: 65,  align: 'right', type: 'num', editable: true, noSum: true },
  { key: 'gd_tax_st',   label: 'VAT',     width: 44,  align: 'center',
    format: v => ({ V:'포함', N:'X', F:'면세', Y:'별도' }[v] || v) },
  { key: 'sog_amt',     label: '금액',     width: 75,  align: 'right', type: 'num' },
  { key: 'memo',        label: '메모',     width: 120, align: 'left', editable: true },
  { key: 'sog_vos_amt', label: '공급가액', width: 75,  align: 'right', type: 'num',
    format: v => v == null || v === '' ? '' : Math.round(Number(v)).toLocaleString(),
    cellClassName: () => 'dg-muted' },
  { key: 'sog_tax_amt', label: '세액',     width: 65,  align: 'right', type: 'num',
    format: v => v == null || v === '' ? '' : Math.round(Number(v)).toLocaleString(),
    cellClassName: () => 'dg-muted' },
  { key: 'sog_taxf_amt', label: '면세액',  width: 65,  align: 'right', type: 'num',
    format: v => v == null || v === '' ? '' : Math.round(Number(v)).toLocaleString(),
    cellClassName: () => 'dg-muted' },
];


const PrsSorderCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: 'confirm', onOk: null });

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });

  // 입고일
  const [soDt, setSoDt] = useState(() => new Date().toISOString().slice(0, 10));

  // 좌측: 상품 목록
  const [goodsRaw, setGoodsRaw] = useState([]);
  const [searchGd, setSearchGd] = useState('');
  const searchInputRef = useRef(null);

  // 우측 상단: 헤더
  const [headers, setHeaders] = useState([]);
  const [selectedHeader, setSelectedHeader] = useState(null);

  // 우측 하단: 상세
  const [details, setDetails] = useState([]);
  const [selectedDetailUid, setSelectedDetailUid] = useState(null);
  const detailUidRef = useRef(0);
  const detailFilteredRef = useRef([]);

  const [loading, setLoading] = useState(false);

  // 좌측 패널 리사이즈
  const [goodsWidth, setGoodsWidth] = useState(420);
  const resizingRef = useRef(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(420);

  const onResizeStart = useCallback((e) => {
    e.preventDefault();
    resizingRef.current = true;
    startXRef.current = e.clientX;
    startWidthRef.current = goodsWidth;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev) => {
      if (!resizingRef.current) return;
      const diff = ev.clientX - startXRef.current;
      const next = Math.min(800, Math.max(200, startWidthRef.current + diff));
      setGoodsWidth(next);
    };
    const onUp = () => {
      resizingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, [goodsWidth]);

  // 상품 필터링
  const filteredGoods = useMemo(() => {
    if (!searchGd.trim()) return goodsRaw;
    const s = searchGd.trim().toLowerCase();
    return goodsRaw.filter(r =>
      (r.gd_id || '').toLowerCase().includes(s) ||
      (r.gd_nm || '').toLowerCase().includes(s) ||
      (r.gd_barcode || '').toLowerCase().includes(s)
    );
  }, [goodsRaw, searchGd]);

  // 메모
  const [headerMemo, setHeaderMemo] = useState('');
  useEffect(() => { setHeaderMemo(selectedHeader?.memo || ''); }, [selectedHeader]);

  // 상품검색 Enter → 결과 1건이면 등록 (한글 IME 대응 위해 keyUp 사용)
  const handleSearchKeyUp = useCallback((e) => {
    if (e.key !== 'Enter') return;
    if (e.nativeEvent?.isComposing) return;
    if (!searchGd.trim()) return;
    if (!selectedHeader) { showMsg('입고장을 먼저 선택하거나 신규 생성하세요.', 'warning'); return; }
    if (filteredGoods.length === 0) {
      showMsg('검색된 상품이 없습니다.', 'warning');
    } else if (filteredGoods.length === 1) {
      addGoodsToDetail(filteredGoods[0], 1);
      setSearchGd('');
      setTimeout(() => searchInputRef.current?.focus(), 50);
    } else {
      showMsg(`검색 결과 ${filteredGoods.length}건 - 한 건으로 좁혀주세요.`, 'warning');
    }
  }, [searchGd, filteredGoods, selectedHeader]);

  /* ── 조회: 상품목록 + 헤더 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    setLoading(true);
    setSelectedHeader(null);
    setSelectedDetailUid(null);
    setDetails([]);
    setHeaders([]);
    headerUidRef.current = 0;
    try {
      // 상품 목록
      const gRes = await apiFetch('/api/prs-sorder-cret/goods-list', {
        h_id, s_id: filters.s_id, shop_id: filters.shop_id,
      });
      if (gRes) setGoodsRaw((gRes.data ?? gRes) || []);

      // 헤더 목록
      const hRes = await apiFetch('/api/prs-sorder-cret/header-list', {
        h_id, s_id: filters.s_id, shop_id: filters.shop_id, so_dt: soDt,
      });
      if (hRes) setHeaders((hRes.data ?? hRes) || []);
    } catch (e) {
      showMsg(`조회 오류: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, soDt, user, apiFetch]);

  /* ── 헤더 클릭 → 상세 로드 ── */
  const handleHeaderClick = useCallback(async (row) => {
    setSelectedHeader(row);
    setSelectedDetailUid(null);
    setLoading(true);
    try {
      const res = await apiFetch('/api/prs-sorder-cret/detail-list', {
        h_id: filters.h_id, s_id: filters.s_id,
        shop_id: filters.shop_id, so_dt: soDt, so_no: row.so_no,
      });
      if (!res) return;
      const rows = (res.data ?? res) || [];
      setDetails(rows.map(r => ({
        ...r,
        sog_amt: (r.sog_si_qty || r.sog_qty || 0) * (r.sog_uc || 0),
        _uid: ++detailUidRef.current,
      })));
    } catch (e) {
      showMsg(`상세 조회 오류: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, soDt, apiFetch]);

  /* ── 좌측 상품 클릭 → 우측 상세에 추가 ── */
  // 포커싱을 위한 ref
  const pendingFocusUidRef = useRef(null);
  const pendingFocusRowIdx = useRef(null);

  const focusQtyCell = useCallback((rowIdx) => {
    setTimeout(() => {
      const grid = document.querySelector('[data-grid-id="prs_cret_detail"]');
      if (!grid) return;
      const rows = grid.querySelectorAll('tbody tr');
      const targetRow = rows[rowIdx];
      if (!targetRow) return;
      const qtyColIdx = DETAIL_COLUMNS.findIndex(c => c.key === 'sog_si_qty');
      const qtyCell = targetRow.querySelectorAll('td')[qtyColIdx];
      if (qtyCell) { qtyCell.click(); const inp = qtyCell.querySelector('input'); if (inp) inp.focus(); }
    }, 100);
  }, []);

  const handleAlertClose = useCallback(() => {
    setAlertMsg('');
    if (pendingFocusRowIdx.current !== null) {
      focusQtyCell(pendingFocusRowIdx.current);
      pendingFocusRowIdx.current = null;
    }
  }, [focusQtyCell]);

  const addGoodsToDetail = useCallback((gd, defaultQty = 0) => {
    if (!selectedHeader) {
      showMsg('입고장을 먼저 선택하거나 신규 생성하세요.', 'warning');
      return;
    }
    // 중복 체크 (ref로 최신 details 접근 → stale closure 방지)
    const currentDetails = detailFilteredRef.current || [];
    const existingIdx = currentDetails.findIndex(d => d.gd_id === gd.gd_id);
    if (existingIdx >= 0) {
      // 포커싱할 인덱스 저장 → AlertDialog 닫힌 후 포커싱
      pendingFocusRowIdx.current = existingIdx;
      showMsg(`${gd.gd_nm} - 이미 등록된 상품입니다. 수량을 수정하세요.`, 'warning');
      return;
    }
    const uid = ++detailUidRef.current;
    const newRow = {
      gd_id: gd.gd_id, gd_nm: gd.gd_nm, gd_barcode: gd.gd_barcode,
      unit_id: gd.unit_id, gd_tax_st: gd.gd_tax_st || 'V',
      sog_si_qty: defaultQty, sog_uc: gd.gd_sorder_uc ?? 0,
      sog_amt: defaultQty * (gd.gd_sorder_uc || gd.gd_uc || 0),
      _uid: uid, _dirty: true,
    };
    pendingFocusUidRef.current = uid;
    setDetails(prev => [...prev, newRow]);
  }, [selectedHeader]);

  // 추가된 row의 입고수량 셀에 포커스
  useEffect(() => {
    if (!pendingFocusUidRef.current) return;
    const idx = details.findIndex(d => d._uid === pendingFocusUidRef.current);
    if (idx >= 0) {
      pendingFocusUidRef.current = null;
      focusQtyCell(idx);
    }
  }, [details, focusQtyCell]);

  // 입고수량 엔터 → 상품검색 포커스
  const handleDetailKeyDown = useCallback((e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
      e.preventDefault();
      e.target.blur();
      setTimeout(() => searchInputRef.current?.focus(), 50);
    }
  }, []);

  // 입고내역 실시간 합산 → 입고장 헤더에 반영
  const headerLiveSummary = useMemo(() => {
    if (!selectedHeader) return null;
    let totalAmt = 0, totalVos = 0, totalTax = 0, totalTaxf = 0, totalQty = 0;
    details.forEach(d => {
      const amt = (d.sog_si_qty || 0) * (d.sog_uc || 0);
      const taxSt = d.gd_tax_st || 'V';
      totalAmt += amt;
      totalQty += (d.sog_si_qty || 0);
      if (taxSt === 'V') { totalVos += Math.round(amt / 1.1); totalTax += Math.round(amt - amt / 1.1); }
      else if (taxSt === 'N') { totalVos += amt; }
      else if (taxSt === 'F') { totalTaxf += amt; }
      else if (taxSt === 'Y') { totalVos += amt; totalTax += Math.round(amt * 0.1); }
      else { totalVos += amt; }
    });
    return { so_amt: totalAmt, so_vos_amt: totalVos, so_tax_amt: totalTax, so_taxf_amt: totalTaxf, gd_cnt: details.length, total_qty: totalQty };
  }, [selectedHeader, details]);

  const handleGoodsClick = useCallback((row) => {
    addGoodsToDetail(row, 1);
  }, [addGoodsToDetail]);

  /* ── 상세 셀 변경 ── */
  const handleDetailCellChange = useCallback((rowIdx, key, value) => {
    const target = detailFilteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setDetails(prev => prev.map(r => {
      if (r._uid !== target._uid) return r;
      const upd = { ...r, [key]: value, _dirty: true };
      if (key === 'sog_si_qty' || key === 'sog_uc') {
        upd.sog_amt = (upd.sog_si_qty || 0) * (upd.sog_uc || 0);
      }
      return upd;
    }));
  }, []);

  useEffect(() => { detailFilteredRef.current = details; }, [details]);

  /* ── 상세 행 클릭 (취소 대상 추적) ── */
  const handleDetailRowClick = useCallback((row) => {
    setSelectedDetailUid(row?._uid ?? null);
  }, []);

  const selectedDetailIdx = useMemo(
    () => details.findIndex(d => d._uid === selectedDetailUid),
    [details, selectedDetailUid],
  );

  /* ── 입고내역 상품 취소 (live_yn='N') ── */
  const doCancelDetail = useCallback(() => {
    if (!selectedHeader) { showMsg('입고장을 선택하세요.', 'warning'); return; }
    if (selectedDetailUid == null) { showMsg('취소할 상품을 선택하세요.', 'warning'); return; }
    const target = details.find(d => d._uid === selectedDetailUid);
    if (!target) { showMsg('취소할 상품을 선택하세요.', 'warning'); return; }

    // 아직 저장되지 않은 신규 행 → 로컬 state에서만 제거
    if (selectedHeader._isNew || target.sog_no == null) {
      setDetails(prev => prev.filter(d => d._uid !== selectedDetailUid));
      setSelectedDetailUid(null);
      return;
    }

    setConfirmDlg({
      show: true, type: 'error',
      message: `${target.gd_nm} - 취소하시겠습니까?\n재고가 역반영됩니다.`,
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading('취소 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetch('/api/prs-sorder-cret/cancel-detail', {
            h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
            so_dt: soDt, so_no: selectedHeader.so_no, sog_no: target.sog_no,
          }, { method: 'POST' });
          if (!res) return;
          showMsg('취소 완료', 'success');
          setSelectedDetailUid(null);

          // 헤더 + 상세 리로드
          const hRes = await apiFetch('/api/prs-sorder-cret/header-list', {
            h_id: filters.h_id, s_id: filters.s_id,
            shop_id: filters.shop_id, so_dt: soDt,
          });
          if (hRes) {
            const list = (hRes.data ?? hRes) || [];
            setHeaders(list);
            const saved = list.find(h => h.so_no === selectedHeader.so_no);
            if (saved) { setSelectedHeader(saved); handleHeaderClick(saved); }
            else { setSelectedHeader(null); setDetails([]); }
          }
        } catch (e) {
          showMsg(`취소 오류: ${e.message}`, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [selectedHeader, selectedDetailUid, details, filters, soDt, apiFetch, handleHeaderClick]);

  /* ── 신규 (프론트 state에만 추가, 저장 시 DB INSERT) ── */
  const headerUidRef = useRef(0);
  const doNew = useCallback(() => {
    if (!filters.shop_id || filters.shop_id === 'ALL') {
      showMsg('매장을 선택하세요.', 'warning'); return;
    }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }

    // 기존 입고 있으면 확인
    const existingNos = headers.filter(h => !h._isNew).map(h => h.so_no);
    const doCreate = () => {
      const tempNo = -(++headerUidRef.current); // 음수 임시 번호
      const newHeader = {
        so_no: tempNo, so_dt: soDt, so_st: 'I',
        so_amt: 0, so_vos_amt: 0, so_tax_amt: 0, so_taxf_amt: 0, so_real_amt: 0, memo: '',
        _isNew: true,
      };
      setHeaders(prev => [...prev, newHeader]);
      setSelectedHeader(newHeader);
      setSelectedDetailUid(null);
      setDetails([]);
      setHeaderMemo('');
    };

    if (existingNos.length > 0) {
      setConfirmDlg({
        show: true, message: `${soDt} 기존 입고(${existingNos.join(',')})가 있습니다.\n신규 입고장을 추가하시겠습니까?`,
        onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); doCreate(); },
      });
    } else {
      doCreate();
    }
  }, [filters, soDt, headers]);

  /* ── 저장 (신규 헤더면 create-header 먼저 → save) ── */
  const doSave = useCallback(() => {
    if (!selectedHeader) { showMsg('입고장을 선택하세요.', 'warning'); return; }
    const validDetails = details.filter(d => d.gd_id && d.sog_si_qty > 0);
    if (validDetails.length === 0) { showMsg('입고 상품이 없습니다.', 'warning'); return; }
    const noQty = validDetails.filter(d => !d.sog_si_qty || d.sog_si_qty <= 0);
    if (noQty.length > 0) { showMsg(`수량 미입력: ${noQty[0].gd_nm}`, 'warning'); return; }

    setConfirmDlg({
      show: true, message: `${validDetails.length}건 저장 + 재고 반영하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          let soNo = selectedHeader.so_no;

          // 신규 헤더면 DB에 먼저 생성
          if (selectedHeader._isNew) {
            const createRes = await apiFetch('/api/prs-sorder-cret/create-header', {
              h_id: filters.h_id, s_id: filters.s_id,
              shop_id: filters.shop_id, so_dt: soDt,
            }, { method: 'POST' });
            if (!createRes) return;
            soNo = createRes.so_no;
          }

          const res = await apiFetch('/api/prs-sorder-cret/save', {
            h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
          }, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              so_dt: soDt, so_no: soNo, memo: headerMemo,
              detail_list: validDetails.map(d => ({
                gd_id: d.gd_id, sog_qty: d.sog_si_qty || 0,
                sog_si_qty: d.sog_si_qty || 0, sog_uc: d.sog_uc || 0,
                gd_tax_st: d.gd_tax_st || 'V',
                memo: d.memo || '',
              })),
            }),
          });
          if (!res) return;
          showMsg('저장 + 재고 반영 완료', 'success');
          // 헤더 리로드
          const hRes = await apiFetch('/api/prs-sorder-cret/header-list', {
            h_id: filters.h_id, s_id: filters.s_id,
            shop_id: filters.shop_id, so_dt: soDt,
          });
          if (hRes) {
            const list = (hRes.data ?? hRes) || [];
            setHeaders(list);
            const saved = list.find(h => h.so_no === soNo);
            if (saved) { setSelectedHeader(saved); handleHeaderClick(saved); }
          }
        } catch (e) {
          showMsg(`저장 오류: ${e.message}`, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [selectedHeader, details, filters, soDt, headerMemo, apiFetch, handleHeaderClick]);

  /* ── 삭제 ── */
  const doDelete = useCallback(() => {
    if (!selectedHeader) { showMsg('입고장을 선택하세요.', 'warning'); return; }
    setConfirmDlg({
      show: true, type: 'error',
      message: `입고장 No.${selectedHeader.so_no}를 삭제하시겠습니까?\n재고가 역반영됩니다.`,
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          await apiFetch('/api/prs-sorder-cret/delete', {
            h_id: filters.h_id, s_id: filters.s_id,
            shop_id: filters.shop_id, so_dt: soDt, so_no: selectedHeader.so_no,
          }, { method: 'POST' });
          showMsg('삭제 완료', 'success');
          setSelectedHeader(null); setDetails([]);
          doSearch();
        } catch (e) {
          showMsg(`삭제 오류: ${e.message}`, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [selectedHeader, filters, soDt, apiFetch, doSearch]);

  /* ── 버튼 핸들러 ── */
  const handleButton = useCallback((action) => {
    switch (action) {
      case 'new': doNew(); break;
      case 'search': doSearch(); break;
      case 'save': doSave(); break;
      case 'delete': doDelete(); break;
      case 'close': onClose?.(); break;
    }
  }, [doNew, doSearch, doSave, doDelete, onClose]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* 도구모음 */}
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: true, search: true, delete: true, save: true, close: true }}
          onButton={handleButton}
        >
          <span className="filter-label">입고일</span>
          <input type="date" value={soDt} onChange={e => setSoDt(e.target.value)}
            style={{ fontSize: 12, padding: '3px 6px', border: '1px solid #d1d5db', borderRadius: 4 }} />
        </PageToolbar>
      </div>

      {/* 메인 영역 */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', position: 'relative' }}>
        {/* 좌측: 상품 검색 + 목록 */}
        <div style={{ width: goodsWidth, minWidth: 200, maxWidth: 800, padding: 8, display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
          <div className="card-grid" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column',
            border: '1px solid #d1d5db', borderRadius: 10, overflow: 'hidden', background: '#fff' }}>
            <div style={{ padding: '7px 10px', background: '#f9fafb', borderBottom: '1px solid #e5e7eb',
              display: 'flex', gap: 6, alignItems: 'center' }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', whiteSpace: 'nowrap' }}>상품검색</span>
              <ClearableInput ref={searchInputRef} value={searchGd}
                onChange={e => setSearchGd(e.target.value)} onClear={() => setSearchGd('')}
                onKeyUp={handleSearchKeyUp}
                placeholder="상품ID/명/바코드 (Enter로 등록)" className="placeholder-faint"
                style={{ ...INPUT_STYLE, flex: 1, minWidth: 0 }}
                wrapperStyle={{ flex: 1, minWidth: 0 }} />
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
              <DataGrid menuId={MENU_ID} gridId="prs_cret_goods"
                columns={GOODS_COLUMNS} data={filteredGoods}
                showFooter={false} onRowClick={handleGoodsClick}
                emptyMessage="조회 버튼을 눌러 상품을 로드하세요." />
            </div>
            <div style={{ padding: '4px 10px', borderTop: '1px solid #e5e7eb', background: '#f9fafb', fontSize: 11, color: '#6b7280', textAlign: 'right' }}>
              상품수: <b style={{ color: '#1f2937' }}>{filteredGoods.length.toLocaleString()}</b>
            </div>
          </div>
        </div>

        {/* 리사이즈 핸들 */}
        <div onMouseDown={onResizeStart}
          style={{ width: 7, cursor: 'col-resize', flexShrink: 0,
            background: 'transparent', position: 'relative', zIndex: 2 }}
          title="드래그하여 너비 조절">
          <div style={{ position: 'absolute', top: 0, bottom: 0, left: 2, width: 3, borderRadius: 2, background: '#93c5fd' }} />
        </div>

        {/* 우측 */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: 8, gap: 8 }}>
          {/* 우측 상단: 입고장 카드 (직접 렌더링) */}
          <div style={{ border: '1px solid #bfdbfe', borderRadius: 10, overflow: 'hidden', background: '#eff6ff', flexShrink: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 700, padding: '7px 10px', background: '#dbeafe', borderBottom: '1px solid #bfdbfe', color: '#1e40af' }}>
              입고장 ({soDt}) - {headers.length}건
            </div>
            <div style={{ height: 104, overflowY: 'auto' }}>{/* 헤더+3row 고정, 4row부터 스크롤 */}
              {headers.length > 0 ? (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                  <thead>
                    <tr style={{ background: '#dbeafe', position: 'sticky', top: 0, zIndex: 1 }}>
                      <th style={{ padding: '3px 6px', textAlign: 'center', width: 46, borderBottom: '1px solid #bfdbfe' }}>No</th>
                      <th style={{ padding: '3px 6px', textAlign: 'right', width: 36, borderBottom: '1px solid #bfdbfe' }}>품목</th>
                      <th style={{ padding: '3px 6px', textAlign: 'right', width: 42, borderBottom: '1px solid #bfdbfe' }}>수량</th>
                      <th style={{ padding: '3px 6px', textAlign: 'right', width: 76, borderBottom: '1px solid #bfdbfe' }}>입고총액</th>
                      <th style={{ padding: '3px 6px', textAlign: 'right', width: 66, borderBottom: '1px solid #bfdbfe' }}>공급가</th>
                      <th style={{ padding: '3px 6px', textAlign: 'right', width: 56, borderBottom: '1px solid #bfdbfe' }}>세액</th>
                      <th style={{ padding: '3px 6px', textAlign: 'right', width: 56, borderBottom: '1px solid #bfdbfe' }}>면세</th>
                      <th style={{ padding: '3px 6px', textAlign: 'left', borderBottom: '1px solid #bfdbfe' }}>메모</th>
                    </tr>
                  </thead>
                  <tbody>
                    {headers.map(h => {
                      const isSel = selectedHeader?.so_no === h.so_no;
                      const live = isSel && headerLiveSummary ? headerLiveSummary : h;
                      const gdCnt = isSel && headerLiveSummary ? headerLiveSummary.gd_cnt : (h.gd_cnt ?? '');
                      const totQty = isSel && headerLiveSummary ? headerLiveSummary.total_qty : (h.total_qty ?? '');
                      return (
                        <tr key={h.so_no}
                          onClick={() => handleHeaderClick(h)}
                          style={{ cursor: 'pointer', background: isSel ? '#bfdbfe' : 'transparent', fontWeight: isSel ? 600 : 400 }}>
                          <td style={{ padding: '3px 6px', textAlign: 'center', borderBottom: '1px solid #e0ecff', color: h._isNew ? '#f59e0b' : undefined }}>{h._isNew ? '신규' : h.so_no}</td>
                          <td style={{ padding: '3px 6px', textAlign: 'right', borderBottom: '1px solid #e0ecff' }}>{gdCnt}</td>
                          <td style={{ padding: '3px 6px', textAlign: 'right', borderBottom: '1px solid #e0ecff' }}>{totQty ? Number(totQty).toLocaleString() : ''}</td>
                          <td style={{ padding: '3px 6px', textAlign: 'right', borderBottom: '1px solid #e0ecff' }}>{(live.so_amt || 0).toLocaleString()}</td>
                          <td style={{ padding: '3px 6px', textAlign: 'right', borderBottom: '1px solid #e0ecff' }}>{(live.so_vos_amt || 0).toLocaleString()}</td>
                          <td style={{ padding: '3px 6px', textAlign: 'right', borderBottom: '1px solid #e0ecff' }}>{(live.so_tax_amt || 0).toLocaleString()}</td>
                          <td style={{ padding: '3px 6px', textAlign: 'right', borderBottom: '1px solid #e0ecff' }}>{(live.so_taxf_amt || 0).toLocaleString()}</td>
                          <td style={{ padding: '3px 6px', borderBottom: '1px solid #e0ecff' }}>
                            {isSel ? (
                              <input type="text" value={headerMemo} onChange={e => setHeaderMemo(e.target.value)}
                                onClick={e => e.stopPropagation()} placeholder="메모" className="placeholder-faint"
                                style={{ fontSize: 11, padding: '1px 4px', border: '1px solid #93c5fd', borderRadius: 3, width: '100%', background: '#fff' }} />
                            ) : (
                              <span style={{ color: '#6b7280' }}>{h.memo || ''}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <div style={{ height: 52, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', fontSize: 12 }}>
                  입고장이 없습니다. [신규]로 생성하세요.
                </div>
              )}
            </div>
          </div>

          {/* 우측 하단: 입고내역 카드 */}
          <div className="card-grid" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column',
            border: '1px solid #d1d5db', borderRadius: 10, overflow: 'hidden', background: '#fff' }}
            onKeyDown={handleDetailKeyDown} data-grid-id="prs_cret_detail">
            <div style={{ fontSize: 12, fontWeight: 600, padding: '7px 10px', background: '#f9fafb',
              borderBottom: '1px solid #e5e7eb', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ flex: 1 }}>
                {selectedHeader
                  ? `입고내역 - No.${selectedHeader.so_no} (${details.length}건)`
                  : '입고내역'}
              </span>
              <button type="button" onClick={doCancelDetail}
                disabled={!selectedHeader || selectedDetailUid == null}
                style={{ fontSize: 11, padding: '3px 10px', border: '1px solid #fca5a5',
                  borderRadius: 4, background: (!selectedHeader || selectedDetailUid == null) ? '#f3f4f6' : '#fee2e2',
                  color: (!selectedHeader || selectedDetailUid == null) ? '#9ca3af' : '#b91c1c',
                  fontWeight: 600, cursor: (!selectedHeader || selectedDetailUid == null) ? 'not-allowed' : 'pointer' }}>
                취소
              </button>
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
              <DataGrid menuId={MENU_ID} gridId="prs_cret_detail"
                columns={DETAIL_COLUMNS} data={details}
                showFooter={true} onCellChange={handleDetailCellChange}
                onRowClick={handleDetailRowClick}
                selectedRowIndex={selectedDetailIdx >= 0 ? selectedDetailIdx : null}
                emptyMessage={selectedHeader ? '좌측에서 상품을 클릭하여 추가하세요.' : '입고장을 선택하세요.'} />
            </div>
          </div>
        </div>
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} type={confirmDlg.type} message={confirmDlg.message}
        onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg(p => ({ ...p, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={handleAlertClose} />
    </div>
  );
};

export default PrsSorderCret;
