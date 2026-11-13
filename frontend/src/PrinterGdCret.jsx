/**
 * 프린터상품 등록 (PrinterGdCret.jsx)
 * PB w_pos_printer_gd_cret 변환
 *
 * 구조: 메인 그리드(프린터상품) + [+ 상품 추가] 버튼 → ProductSelectDialog 팝업
 *   · 팝업에서 선택한 상품을 현재 프린터에 추가
 *   · 그리드에서 표시 상품명/사용 편집, 삭제, 저장
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import ProductSelectDialog from './ProductSelectDialog';
import ShopPrinterImportDialog from './ShopPrinterImportDialog';
import { ShopImportButton } from './ShopSnapshotImportDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_pos_printer_gd_cret';

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

/* ── 프린터상품 그리드 컬럼 (d_pos_printer_gd_cret visible 기반) ── */
const PRT_GD_COLUMNS = [
  { key: 'pprt_id',      label: '프린터명',          width: 90 },
  { key: 'ppg_no',       label: 'Key',              width: 60, type: 'num', noSum: true },
  { key: 'gd_id',        label: '상품 ID',           width: 90 },
  { key: 'goods_gd_nm',  label: '기본 출력 상품명',        width: 160 },
  { key: 'ppg_gd_nm',    label: '출력 상품명(변경시)', width: 180, editable: true },
  { key: 'live_yn',      label: '사용',              width: 55, align: 'center', type: 'checkbox' },
  { key: 'shop_id',      label: '매장 ID',           width: 80 },
  { key: 'cret_usrid',   label: '등록ID',            width: 80 },
  { key: 'cret_dt',      label: '등록일',           width: 150, align: 'center', format: dtFmt },
  { key: 'mod_usrid',    label: '수정ID',            width: 80 },
  { key: 'mod_dt',       label: '수정일',           width: 150, align: 'center', format: dtFmt },
];

const selectStyle = { height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 4px', maxWidth: 240 };

// 프린터 코드 비교 — PB ue_filter 처럼 대소문자를 가리지 않고(upper), 앞뒤 공백도 무시한다
const prtKey = (v) => String(v ?? '').trim().toUpperCase();

// 상품을 새로 붙일 수 있는 프린터 = 사용 중인 주문서 프린터 (PB dddw retrieve 'O')
// 값이 없으면(예전 백엔드 응답) 주문서 프린터로 본다
const isOrderPrinter = (p) => (p.pprt_odr_yn ?? 'Y') === 'Y' && (p.live_yn ?? 'Y') === 'Y';

const PrinterGdCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);

  /* ── 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '',
    s_id: user?.s_id || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  /* 프린터 드롭다운 */
  const [printers, setPrinters] = useState([]);
  const [pprtId, setPprtId] = useState('');
  // cbx_live (PB '사용조회'). 체크 = 사용 안 함까지 전체, 해제 = 사용 중만 (기본 체크)
  const [liveYn, setLiveYn] = useState(true);

  /* 프린터상품 데이터 */
  const [prtGdData, setPrtGdData] = useState([]);
  const uidRef = useRef(0);

  /* 선택된 행 */
  const [selectedPrtRow, setSelectedPrtRow] = useState(null);

  /* 상품 추가 팝업 */
  const [productDlgOpen, setProductDlgOpen] = useState(false);

  /* 매장 프린터 가져오기 팝업 (매장이 올린 프린터 목록 → 본사 프린터) */
  const [importDlg, setImportDlg] = useState(false);
  const shopPicked = !!filters.s_id && !!filters.shop_id && filters.shop_id !== 'ALL';

  /* ── 프린터ID별 필터 ── */
  const filteredPrtGd = useMemo(() => {
    if (!pprtId) return prtGdData;
    const k = prtKey(pprtId);
    return prtGdData.filter(r => prtKey(r.pprt_id) === k);
  }, [prtGdData, pprtId]);

  /* ── 프린터 드롭다운 항목 ──
     사용 중인 주문서 프린터 + 상품이 걸려 있는 나머지 프린터.
     나머지를 빼면 그 프린터에 등록된 상품은 어느 항목을 골라도 보이지 않는다
     (사용 안 함·주문서 출력 안 함으로 바뀐 프린터, 본사 프린터에 없는 코드). */
  const printerOptions = useMemo(() => {
    const cnt = new Map();
    for (const r of prtGdData) {
      const k = prtKey(r.pprt_id);
      cnt.set(k, (cnt.get(k) || 0) + 1);
    }
    const byKey = new Map(printers.map(p => [prtKey(p.pprt_id), p]));
    const opts = printers.filter(isOrderPrinter).map(p => ({ ...p, canAdd: true }));
    const shown = new Set(opts.map(p => prtKey(p.pprt_id)));
    for (const r of prtGdData) {
      const k = prtKey(r.pprt_id);
      if (!k || shown.has(k)) continue;
      shown.add(k);
      const p = byKey.get(k);
      const note = !p ? '프린터 목록에 없음'
        : (p.live_yn ?? 'Y') !== 'Y' ? '사용 안 함 프린터'
        : '주문서 출력 안 함';
      opts.push({ pprt_id: p?.pprt_id ?? r.pprt_id, pprt_nm: p?.pprt_nm || '', canAdd: false, note });
    }
    return opts.map(p => ({ ...p, cnt: searched ? (cnt.get(prtKey(p.pprt_id)) || 0) : null }));
  }, [printers, prtGdData, searched]);

  // 상품 추가는 사용 중인 주문서 프린터에만 (PB 드롭다운에 그것만 나오던 것과 같다)
  const checkAddable = useCallback(() => {
    if (!pprtId) { showMsg('상품을 넣을 프린터를 선택하세요.', 'warning'); return false; }
    const opt = printerOptions.find(p => prtKey(p.pprt_id) === prtKey(pprtId));
    if (opt && !opt.canAdd) {
      showMsg(`이 프린터(${pprtId})는 '${opt.note}' 상태라 상품을 새로 넣을 수 없습니다.\n등록된 상품을 확인하거나 사용을 끄거나 삭제만 할 수 있습니다.`, 'warning');
      return false;
    }
    return true;
  }, [pprtId, printerOptions]);

  /* filteredRef for cell change */
  const filteredRef = useRef(filteredPrtGd);
  filteredRef.current = filteredPrtGd;

  /* ── 프린터 드롭다운 로드 ── */
  const loadPrinters = useCallback(async (h_id, s_id, shop_id) => {
    if (!h_id || !s_id || !shop_id || shop_id === 'ALL') {
      setPrinters([]);
      setPprtId('');
      return;
    }
    try {
      const data = await apiFetch('/api/printer-gd-cret/printers', { h_id, s_id, shop_id });
      if (!data) return;
      setPrinters(data || []);
      const first = (data || []).find(isOrderPrinter);
      setPprtId(first ? first.pprt_id : '');
    } catch { /* */ }
  }, [apiFetch]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const { h_id, s_id, shop_id } = filters;
    if (!s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!shop_id || shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    setLoading(true);
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };

    try {
      const prtGdRes = await apiFetchRaw('/api/printer-gd-cret/list', {
        h_id, s_id, shop_id, live_yn: liveYn ? 'Y' : 'N',
      }, opts);
      setPrtGdData((prtGdRes || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      setSearched(true);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, liveYn]);

  useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

  /* 매장 변경 시 프린터 드롭다운 재로드
     앞 매장의 조회 결과는 비운다 — 남겨 두면 그 매장 프린터·건수가 새 매장 드롭다운에 섞인다 */
  useEffect(() => {
    const { h_id, s_id, shop_id } = filters;
    setPrtGdData([]);
    setSearched(false);
    setSelectedPrtRow(null);
    if (h_id && s_id && shop_id && shop_id !== 'ALL') {
      loadPrinters(h_id, s_id, shop_id);
    }
  }, [filters.h_id, filters.s_id, filters.shop_id, loadPrinters]);

  /* ── 셀 변경 ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setPrtGdData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, []);

  /* ── ProductSelectDialog → 우측 그리드에 추가 ── */
  const addGoodsRows = useCallback((rows) => {
    if (!checkAddable()) return;
    if (!rows || rows.length === 0) return;
    const { h_id, s_id, shop_id } = filters;

    // 이미 추가된 (pprt_id, gd_id) 중복 제외
    const existing = new Set(
      prtGdData.filter(r => prtKey(r.pprt_id) === prtKey(pprtId)).map(r => r.gd_id)
    );

    let dup = 0;
    const newRows = [];
    for (const gd of rows) {
      if (existing.has(gd.gd_id)) { dup += 1; continue; }
      newRows.push({
        _uid: ++uidRef.current,
        _dirty: true,
        _isNew: true,
        h_id, s_id, shop_id,
        pprt_id: pprtId,
        ppg_no: 0,
        gd_id: gd.gd_id,
        goods_gd_nm: gd.gd_nm || '',
        // 표시 상품명은 비워 둔다 — PB f_pos_prt_get_bsn_gd 는 PPG_GD_NM 이 있으면
        // goods.GD_PRT_NM 보다 **우선** 쓴다. 등록 시점 상품명을 박아 두면 나중에
        // GD_PRT_NM 을 바꿔도 주문서에는 옛 이름이 계속 찍힌다(2026-09-04 매장 확인).
        // 빈 값이면 PB 가 GD_PRT_NM -> GD_NM 순으로 폴백한다.
        // 프린터별로 다른 이름이 필요할 때만 그리드에서 직접 입력(editable).
        ppg_gd_nm: '',
        live_yn: 'Y',
        stbmr_id: '', if_id: '', memo: '', info: '',
        sort_no: 0, cret_usrid: '', cret_dt: '', mod_usrid: '', mod_dt: '',
      });
      existing.add(gd.gd_id);
    }

    if (newRows.length === 0) {
      showMsg('이미 추가된 상품입니다.', 'warning');
      return;
    }
    setPrtGdData(prev => [...prev, ...newRows]);
    if (dup > 0) {
      showMsg(`${newRows.length}건 추가, ${dup}건은 이미 추가됨`, 'info');
    }
  }, [pprtId, prtGdData, filters, checkAddable]);

  /* ── [신규] = [+ 상품 추가] ──
     상품 ID 칸은 직접 입력할 수 없어 빈 행으로는 상품을 넣을 방법이 없다.
     빈 행을 만들지 않고 상품 조회 창을 연다. */
  const doNew = useCallback(() => {
    if (!checkAddable()) return;
    setProductDlgOpen(true);
  }, [checkAddable]);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    const dirtyRows = filteredPrtGd.filter(r => r._dirty);
    if (dirtyRows.length === 0) { showMsg('변경된 데이터가 없습니다.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          // 2번째 인자(params)는 쿼리스트링용 — rows 배열은 반드시 body(JSON)로 보낸다
          const res = await apiFetch('/api/printer-gd-cret/save', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
              pprt_id: pprtId,
              rows: dirtyRows,
            }),
          });
          if (res) {
            showMsg(`저장 완료: ${res.saved}건`, 'success');
            doSearch();
          }
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [filteredPrtGd, filters, pprtId, apiFetch, doSearch]);

  /* ── 삭제 ── */
  const doDelete = useCallback(() => {
    if (selectedPrtRow === null) { showMsg('삭제할 행을 선택하세요.', 'warning'); return; }
    const target = filteredPrtGd[selectedPrtRow];
    if (!target) return;

    // 신규 행은 바로 제거
    if (target._isNew) {
      setPrtGdData(prev => prev.filter(r => r._uid !== target._uid));
      setSelectedPrtRow(null);
      return;
    }

    setConfirmDlg({
      show: true,
      type: 'error',
      message: '선택한 행을 삭제하시겠습니까?',
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetch('/api/printer-gd-cret/delete', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
              rows: [{ pprt_id: target.pprt_id, ppg_no: target.ppg_no }],
            }),
          });
          if (res) {
            showMsg(`삭제 완료: ${res.deleted}건`, 'success');
            doSearch();
          }
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
          setSelectedPrtRow(null);
        }
      },
    });
  }, [selectedPrtRow, filteredPrtGd, filters, apiFetch, doSearch]);

  /* ── 렌더링 ── */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* ── 툴바 ── */}
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user}
          filters={filters}
          onFilterChange={setFilters}
          buttons={{ new: true, search: true, delete: true, save: true, close: true }}
          onButton={(action) => {
            if (action === 'new') doNew();
            else if (action === 'search') doSearch();
            else if (action === 'delete') doDelete();
            else if (action === 'save') doSave();
            else if (action === 'close') onClose?.();
          }}
        >
          {/* 프린터 선택 */}
          <span className="filter-label">프린터</span>
          <select
            style={selectStyle}
            value={pprtId}
            onChange={e => setPprtId(e.target.value)}
          >
            <option value="">
              {shopPicked && !printerOptions.length
                ? '등록된 프린터 없음'
                : `전체 프린터${searched ? ` · ${prtGdData.length}건` : ''}`}
            </option>
            {printerOptions.map(p => (
              <option key={p.pprt_id} value={p.pprt_id}>
                {p.pprt_nm ? `${p.pprt_nm} (${p.pprt_id})` : p.pprt_id}
                {p.cnt != null ? ` · ${p.cnt}건` : ''}
                {p.note ? ` - ${p.note}` : ''}
              </option>
            ))}
          </select>

          {/* 사용 안 함 포함 (PB 사용조회) — 체크하면 사용 안 함으로 바꾼 상품까지 모두 조회 */}
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, marginLeft: 8 }}
                 title="체크하면 사용 안 함으로 바꾼 상품까지 모두 보여 줍니다. [조회]를 눌러야 반영됩니다.">
            <input
              type="checkbox"
              checked={liveYn}
              onChange={e => setLiveYn(e.target.checked)}
            />
            전체조회
          </label>

          {/* + 상품 추가 */}
          <button
            type="button"
            onClick={() => { if (checkAddable()) setProductDlgOpen(true); }}
            style={{
              marginLeft: 8, height: 26, padding: '0 12px', fontSize: 12, fontWeight: 700,
              background: '#2563eb', color: '#fff', border: 'none',
              borderRadius: 3, cursor: 'pointer',
            }}
          >
            + 상품 추가
          </button>

          {/* 매장이 올린 프린터를 본사 프린터로 옮겨 적는다 (프린터 코드를 매장과 맞추기 위함) */}
          <ShopImportButton disabled={!shopPicked} onClick={() => setImportDlg(true)}
            style={{ marginLeft: 8 }}>
            매장 프린터 가져오기
          </ShopImportButton>
        </PageToolbar>
      </div>

      {/* ── 본문: 프린터상품 그리드 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={PRT_GD_COLUMNS}
          data={filteredPrtGd}
          onRowClick={(idx) => setSelectedPrtRow(idx)}
          onCellChange={handleCellChange}
          excelName="프린터상품등록"
          emptyMessage={!searched ? '조회 버튼을 눌러 데이터를 조회하세요.'
            : prtGdData.length > 0
              ? `선택한 프린터에는 등록된 상품이 없습니다. 다른 프린터에 ${prtGdData.length}건이 있습니다 — 프린터를 '전체 프린터'나 건수가 있는 프린터로 바꿔 보세요.`
              : '조회 결과가 없습니다.'}
        />
      </div>

      {/* 상품 조회 팝업 (비모달) */}
      <ProductSelectDialog
        show={productDlgOpen}
        h_id={filters.h_id}
        s_id={filters.s_id}
        shop_id={filters.shop_id}
        onAdd={(row) => addGoodsRows([row])}
        onAddMany={(rows) => addGoodsRows(rows)}
        onClose={() => setProductDlgOpen(false)}
      />

      {/* 가져온 뒤 프린터 드롭다운을 다시 읽어 바로 상품을 연결할 수 있게 한다 */}
      <ShopPrinterImportDialog
        show={importDlg}
        h_id={filters.h_id} s_id={filters.s_id} shop_id={filters.shop_id}
        onClose={() => setImportDlg(false)}
        onDone={() => loadPrinters(filters.h_id, filters.s_id, filters.shop_id)}
      />

      {/* loading 에 문구를 넣은 경우(저장 중 등) 그 문구를, true 면 기본 문구 */}
      <LoadingOverlay show={!!loading} message={typeof loading === 'string' ? loading : undefined} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default PrinterGdCret;
