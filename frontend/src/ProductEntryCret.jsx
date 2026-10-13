/**
 * 생산내역 등록 (ProductEntryCret.jsx)
 *
 * 일자 선택 → 생산가능 품목(PRODUCT ∪ goods.GD_PDT_YN='Y') 전체를 0수량으로 깔고
 * 생산량을 일괄 입력. 저장 시 0수량 행 skip, suser_id는 로그인 사용자로 고정.
 * 저장 후 goods.GD_PDT_YN='Y' 항목은 STOCK_BOOK.stk_pdt_qty에 자동 반영.
 * 목록 순서·묶음 제목 줄·빈 줄은 [생산품등록]에서 정한 생산표 그대로 (line_kd 'T'/'B').
 *   제목·빈 줄은 _isSubtotal 로 표시 → DataGrid 합계·건수 제외 + 헤더 정렬 잠금(생산표 모양 유지).
 */
import { useState, useCallback, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import { numFmt } from './formatUtils';
import { isItemLine as isItem, lineRowClass } from './productLineUtils';

const MENU_ID = 'm_product_entry_cret';

const today = () => new Date().toISOString().slice(0, 10);

const COLUMNS = [
  { key: 'src',            label: '구분',     width: 50,  align: 'center',
    format: (v, row) => (!isItem(row) ? '' : v === 'P' ? '반제품' : '판매') },
  { key: 'prd_id',         label: '품목 ID',   width: 95,  align: 'center',
    format: (v, row) => (isItem(row) ? v : '') },
  { key: 'prd_nm',         label: '품목명',    width: 220 },
  { key: 'unit_id',        label: '단위',     width: 50,  align: 'center' },
  { key: 'prd_uc',         label: '단가',     width: 80,  type: 'num', noSum: true },
  { key: 'prev_prd_qty',   label: '전일\n생산', width: 75,  type: 'num', noSum: true,
    cellStyle: () => ({ color: '#6b7280' }) },
  { key: 'prev_bsn_qty',   label: '전일\n판매', width: 75,  type: 'num', noSum: true,
    cellStyle: () => ({ color: '#6b7280' }) },
  { key: 'prev_stkae_qty', label: '전일\n폐기', width: 75,  type: 'num', noSum: true,
    cellStyle: () => ({ color: '#6b7280' }) },
  { key: 'prd_qty',        label: '생산량',   width: 90,  type: 'num', editable: isItem,
    cellStyle: (row) => ((row?.prd_qty || 0) > 0 ? { color: '#1d4ed8', fontWeight: 600 } : {}) },
  { key: 'prd_amt',        label: '금액',     width: 100, type: 'num',
    format: (v, row) => (isItem(row) ? numFmt(Math.round((row?.prd_qty || 0) * (row?.prd_uc || 0))) : '') },
  { key: 'memo',           label: '메모',     width: 200, editable: isItem },
];

const ProductEntryCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const uidRef = useRef(0);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [prdDt, setPrdDt] = useState(today());
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [data, setData] = useState([]);

  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const filteredRef = useRef([]);
  useEffect(() => { filteredRef.current = data; }, [data]);

  /* ── 조회 ── */
  const doSearch = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') {
      showMsg('매장을 선택하세요.', 'warning'); return;
    }
    if (!prdDt) { showMsg('생산일자를 선택하세요.', 'warning'); return; }

    const params = {
      h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
      prd_dt: prdDt,
    };
    setLoading(true);
    try {
      const rows = await apiFetch('/api/product-entry-cret/list', params);
      if (!rows) return;
      setData((rows || []).map(r => (r.line_kd
        // 제목·빈 줄 — 숫자 칸은 비워 둔다
        ? { ...r, unit_id: '', prd_uc: null, prd_qty: null,
            prev_prd_qty: null, prev_bsn_qty: null, prev_stkae_qty: null,
            _isSubtotal: true, _uid: ++uidRef.current }
        : {
          ...r,
          prd_qty: Number(r.prd_qty || 0),
          prd_uc:  Number(r.prd_uc  || 0),
          prev_prd_qty:   Number(r.prev_prd_qty   || 0),
          prev_bsn_qty:   Number(r.prev_bsn_qty   || 0),
          prev_stkae_qty: Number(r.prev_stkae_qty || 0),
          _uid: ++uidRef.current,
        })));
      setSearched(true);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 셀 변경 ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target) return;
    let v = value;
    if (key === 'prd_qty') {
      const n = Number(value);
      v = isNaN(n) ? 0 : n;
    }
    if (target[key] === v) return;
    setData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: v, _dirty: true } : r
    ));
  }, []);

  /* ── 저장 ── */
  const doSave = () => {
    if (!filters.s_id || !filters.shop_id || filters.shop_id === 'ALL') {
      showMsg('브랜드/매장을 선택하세요.', 'warning'); return;
    }
    const positiveRows = data.filter(r => Number(r.prd_qty || 0) > 0);
    if (positiveRows.length === 0) {
      showMsg('생산량을 입력한 행이 없습니다.', 'warning'); return;
    }

    setConfirmDlg({
      show: true,
      message: `${prdDt} 생산내역 ${positiveRows.length}건을 저장하시겠습니까?\n(0수량 행은 자동으로 제외됩니다)`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const saveRows = positiveRows.map(r => ({
            prd_id: r.prd_id,
            prd_qty: Number(r.prd_qty || 0),
            prd_uc:  Number(r.prd_uc  || 0),
            memo: r.memo || '',
          }));
          const result = await apiFetch(
            `/api/product-entry-cret/save?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id)}`,
            null,
            { method: 'POST', body: JSON.stringify({ prd_dt: prdDt, rows: saveRows }) },
          );
          if (!result) return;
          showMsg(`저장 완료: ${result.saved || positiveRows.length}건`, 'success');
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  /* ── 일자 전체 삭제 ── */
  const doDelete = () => {
    if (!searched) { showMsg('먼저 조회하세요.', 'warning'); return; }
    setConfirmDlg({
      show: true,
      type: 'error',
      message: `${prdDt} 본인 생산내역 전체를 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const result = await apiFetch(
            `/api/product-entry-cret/delete-day?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id)}`,
            null,
            { method: 'POST', body: JSON.stringify({ prd_dt: prdDt }) },
          );
          if (!result) return;
          showMsg(`삭제 완료: ${result.deleted || 0}건`, 'success');
          doSearch();
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  /* ── 신규 = 전체 0 초기화 ── */
  const doNew = () => {
    if (data.length === 0) { showMsg('먼저 조회하세요.', 'warning'); return; }
    setData(prev => prev.map(r => (isItem(r) ? { ...r, prd_qty: 0, memo: '', _dirty: true } : r)));
  };

  const handleButton = useCallback((action) => {
    switch (action) {
      case 'new':    doNew();    break;
      case 'search': doSearch(); break;
      case 'delete': doDelete(); break;
      case 'save':   doSave();   break;
      case 'close':  onClose?.(); break;
      default: break;
    }
  }, [filters, prdDt, data]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user}
          filters={filters}
          onFilterChange={setFilters}
          buttons={{ new: true, search: true, delete: true, save: true, close: true }}
          onButton={handleButton}
        >
          <span className="filter-label">생산일자</span>
          <input
            type="date"
            value={prdDt}
            onChange={e => setPrdDt(e.target.value)}
            style={{ fontSize: 12, padding: '3px 6px', border: '1px solid #d1d5db', borderRadius: 4 }}
          />
        </PageToolbar>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={COLUMNS}
          data={data}
          showFooter={true}
          emptyMessage={searched ? '생산가능 품목이 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          onCellChange={handleCellChange}
          rowClassName={lineRowClass}
        />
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

export default ProductEntryCret;
