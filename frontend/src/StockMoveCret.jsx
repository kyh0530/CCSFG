/**
 * 점간이동 등록 (StockMoveCret.jsx)  - 메뉴: m_stock_move_cret
 *
 * F+Y 즉시완료 모드: 출고매장에서 입고매장으로 상품을 즉시 이동 마감.
 * 좌측 - 상품 검색/추가, 우측 - 이동 명세 그리드.
 * 저장 시 STOCK_MOVE INSERT + apply_stock_move 로 양쪽 STOCK_BOOK 동시 반영.
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { numFmt } from './formatUtils';

const MENU_ID = 'm_stock_move_cret';

const today = () => new Date().toISOString().slice(0, 10);

/* ── 좌측 상품 컬럼 ── */
const GOODS_COLUMNS = [
  { key: 'gd_id',      label: '상품ID',  width: 90,  align: 'center' },
  { key: 'gd_nm',      label: '상품명',  width: 180 },
  { key: 'unit_id',    label: '단위',   width: 50,  align: 'center' },
  { key: 'gd_prs_uc',  label: '단가',   width: 80,  type: 'num', noSum: true },
  { key: 'stk_qty',    label: '재고',   width: 70,  type: 'num', noSum: true,
    cellStyle: () => ({ color: '#0891b2', fontWeight: 600 }) },
];

/* ── 우측 이동 명세 컬럼 ── */
const DETAIL_COLUMNS = [
  { key: 'gd_id',     label: '상품ID',   width: 90,  align: 'center' },
  { key: 'gd_nm',     label: '상품명',   width: 180 },
  { key: 'unit_id',   label: '단위',    width: 50,  align: 'center' },
  { key: 'stkm_qty',  label: '이동수량', width: 100, type: 'num', editable: true,
    cellStyle: () => ({ color: '#1d4ed8', fontWeight: 600 }) },
  { key: 'stkm_uc',   label: '단가',    width: 90,  type: 'num', editable: true, noSum: true },
  { key: 'stkm_amt',  label: '금액',    width: 110, type: 'num',
    format: (_, row) => numFmt(Math.round((row?.stkm_qty || 0) * (row?.stkm_uc || 0))) },
  { key: 'memo',      label: '메모',    width: 220, editable: true },
];

const StockMoveCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const uidRef = useRef(0);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [stkmDt, setStkmDt] = useState(today());
  const [toShopId, setToShopId] = useState('');
  const [toShopList, setToShopList] = useState([]);
  const [goodsRaw, setGoodsRaw] = useState([]);
  const [details, setDetails] = useState([]);
  const [searchGd, setSearchGd] = useState('');
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [goodsWidth, setGoodsWidth] = useState(380);

  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const filteredDetailsRef = useRef([]);
  useEffect(() => { filteredDetailsRef.current = details; }, [details]);

  /* ── 좌우 분할 리사이즈 ── */
  const onResizeStart = useCallback((e) => {
    e.preventDefault();
    const startX = e.clientX; const startW = goodsWidth;
    const move = (ev) => setGoodsWidth(Math.max(220, Math.min(800, startW + ev.clientX - startX)));
    const up = () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  }, [goodsWidth]);

  /* ── 입고매장 + 상품 + 기존 이동내역 조회 ── */
  const doSearch = useCallback(async () => {
    const { h_id, s_id, shop_id } = filters;
    if (!s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!shop_id || shop_id === 'ALL') { showMsg('출고매장을 선택하세요.', 'warning'); return; }

    setLoading(true);
    try {
      const params = { h_id, s_id, shop_id };
      const [shopRes, goodsRes, listRes] = await Promise.all([
        apiFetchRaw('/api/stock-move-cret/to-shop-list', params),
        apiFetchRaw('/api/stock-move-cret/goods-list',   params),
        apiFetchRaw('/api/stock-move-cret/list',         { ...params, stkm_dt: stkmDt }),
      ]);
      const unwrap = (r) => Array.isArray(r) ? r : (r?.data || []);
      const shops = unwrap(shopRes);
      setToShopList(shops);
      if (shops.length && !toShopId) setToShopId(shops[0].shop_id);
      setGoodsRaw(unwrap(goodsRes));

      const dirtyMap = {};
      unwrap(listRes).forEach(r => {
        if (toShopId && r.stkm_to_shop_id !== toShopId) return;
        dirtyMap[r.gd_id] = {
          ...r,
          stkm_qty: Number(r.stkm_qty || 0),
          stkm_uc:  Number(r.stkm_uc  || 0),
        };
      });
      setDetails(Object.values(dirtyMap).map(r => ({
        ...r,
        _uid: ++uidRef.current,
        _existing: true,
      })));
      setSearched(true);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, stkmDt, toShopId]);

  /* ── 좌측 상품 필터 ── */
  const filteredGoods = useMemo(() => {
    if (!searchGd.trim()) return goodsRaw.slice(0, 200);
    const s = searchGd.trim().toLowerCase();
    return goodsRaw.filter(g =>
      (g.gd_id || '').toLowerCase().includes(s) ||
      (g.gd_nm || '').toLowerCase().includes(s) ||
      (g.gd_barcode || '').toLowerCase().includes(s)
    ).slice(0, 100);
  }, [goodsRaw, searchGd]);

  /* ── 좌측 → 우측 추가 ── */
  const addGoods = useCallback((gd) => {
    setDetails(prev => {
      const exists = prev.find(d => d.gd_id === gd.gd_id);
      if (exists) {
        return prev.map(d => d.gd_id === gd.gd_id
          ? { ...d, stkm_qty: (d.stkm_qty || 0) + 1, _dirty: true }
          : d
        );
      }
      return [{
        gd_id: gd.gd_id, gd_nm: gd.gd_nm,
        unit_id: gd.unit_nm || gd.unit_id,
        stkm_qty: 1,
        stkm_uc: gd.gd_prs_uc ?? gd.gd_uc ?? 0,
        stk_qty: gd.stk_qty || 0,
        memo: '',
        _uid: ++uidRef.current, _dirty: true,
      }, ...prev];
    });
  }, []);

  /* ── 셀 변경 ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredDetailsRef.current?.[rowIdx];
    if (!target) return;
    let v = value;
    if (key === 'stkm_qty' || key === 'stkm_uc') {
      const n = Number(value); v = isNaN(n) ? 0 : Math.max(0, n);
    }
    if (target[key] === v) return;
    setDetails(prev => prev.map(d =>
      d._uid === target._uid ? { ...d, [key]: v, _dirty: true } : d
    ));
  }, []);

  /* ── 행 삭제 ── */
  const removeDetail = useCallback((uid) => {
    setDetails(prev => prev.filter(d => d._uid !== uid));
  }, []);

  /* ── 저장 ── */
  const doSave = () => {
    if (!toShopId) { showMsg('입고매장을 선택하세요.', 'warning'); return; }
    const validRows = details.filter(d => (d.stkm_qty || 0) > 0);
    if (validRows.length === 0) { showMsg('이동수량 1 이상인 행이 없습니다.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${stkmDt}\n${validRows.length}건 점간이동 (즉시 완료)\n저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const body = {
            stkm_dt: stkmDt,
            to_shop_id: toShopId,
            b_id: filters.b_id || null,
            detail_list: validRows.map(d => ({
              gd_id: d.gd_id, gd_nm: d.gd_nm,
              unit_id: d.unit_id || 'EA',
              stkm_qty: Number(d.stkm_qty || 0),
              stkm_uc:  Number(d.stkm_uc  || 0),
              memo: d.memo || '',
            })),
          };
          const result = await apiFetch(
            `/api/stock-move-cret/save?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id)}`,
            null,
            { method: 'POST', body: JSON.stringify(body) },
          );
          if (!result) return;
          showMsg(`저장 완료: ${result.saved || validRows.length}건`, 'success');
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  /* ── 신규(전체 비움) ── */
  const doNew = () => {
    setDetails([]);
  };

  const handleButton = useCallback((action) => {
    switch (action) {
      case 'new':    doNew();    break;
      case 'search': doSearch(); break;
      case 'save':   doSave();   break;
      case 'close':  onClose?.(); break;
      default: break;
    }
  }, [filters, stkmDt, toShopId, details]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 합계 ── */
  const totalQty = useMemo(() => details.reduce((s, d) => s + (d.stkm_qty || 0), 0), [details]);
  const totalAmt = useMemo(
    () => details.reduce((s, d) => s + (d.stkm_qty || 0) * (d.stkm_uc || 0), 0),
    [details]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: true, search: true, save: true, close: true }}
          onButton={handleButton}
        >
          <span className="filter-label">이동일자</span>
          <input type="date" value={stkmDt} onChange={e => setStkmDt(e.target.value)}
            style={{ fontSize: 12, padding: '3px 6px', border: '1px solid #d1d5db', borderRadius: 4 }} />
          <span className="filter-label" style={{ marginLeft: 8 }}>입고매장</span>
          <select value={toShopId} onChange={e => setToShopId(e.target.value)}
            style={{ fontSize: 12, padding: '3px 6px', border: '1px solid #d1d5db', borderRadius: 4, minWidth: 130 }}>
            <option value="">선택</option>
            {toShopList.map(s => <option key={s.shop_id} value={s.shop_id}>{s.shop_nm}</option>)}
          </select>
        </PageToolbar>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', position: 'relative' }}>
        {/* 좌측: 상품 */}
        <div style={{ width: goodsWidth, minWidth: 220, maxWidth: 800, padding: 8, display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
          <div className="card-grid" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column',
            border: '1px solid #d1d5db', borderRadius: 10, overflow: 'hidden', background: '#fff' }}>
            <div style={{ padding: '7px 10px', background: '#f9fafb', borderBottom: '1px solid #e5e7eb',
              display: 'flex', gap: 6, alignItems: 'center' }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', whiteSpace: 'nowrap' }}>상품검색</span>
              <ClearableInput value={searchGd}
                onChange={e => setSearchGd(e.target.value)} onClear={() => setSearchGd('')}
                placeholder="상품ID/명/바코드" className="placeholder-faint"
                style={{ ...INPUT_STYLE, flex: 1, minWidth: 0 }}
                wrapperStyle={{ flex: 1, minWidth: 0 }} />
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
              <DataGrid menuId={MENU_ID} gridId="stk_move_goods"
                columns={GOODS_COLUMNS} data={filteredGoods}
                showFooter={false}
                onRowDblClick={(row) => addGoods(row)}
                onRowClick={(row) => addGoods(row)}
                emptyMessage={searched ? '재고관리 상품이 없습니다.' : '조회 버튼을 눌러 상품을 로드하세요.'} />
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

        {/* 우측: 이동 명세 */}
        <div style={{ flex: 1, padding: 8, display: 'flex', flexDirection: 'column' }}>
          <div className="card-grid" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column',
            border: '1px solid #d1d5db', borderRadius: 10, overflow: 'hidden', background: '#fff' }}>
            <div style={{ padding: '7px 10px', background: '#f9fafb', borderBottom: '1px solid #e5e7eb',
              display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: '#6b7280' }}>이동명세</span>
              <span style={{ fontSize: 11, color: '#9ca3af' }}>
                {details.length}건 · 수량 <b style={{ color: '#1f2937' }}>{numFmt(totalQty)}</b> · 금액 <b style={{ color: '#1f2937' }}>{numFmt(totalAmt)}원</b>
              </span>
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', position: 'relative' }}>
              <DataGrid menuId={MENU_ID} gridId="stk_move_detail"
                columns={DETAIL_COLUMNS} data={details}
                showFooter={true}
                onCellChange={handleCellChange}
                onCellDblClick={(row, _idx, col) => {
                  if (col === 'gd_nm' || col === 'gd_id') removeDetail(row._uid);
                }}
                emptyMessage="좌측에서 상품을 더블클릭하여 추가하세요." />
            </div>
          </div>
        </div>
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show}
        type={confirmDlg.type}
        message={confirmDlg.message}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default StockMoveCret;
