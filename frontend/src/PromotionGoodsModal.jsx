/**
 * 프로모션 상품 관리 모달 (PromotionGoodsModal.jsx)
 * PB w_promotion_goods_cret + w_new_goods_list_pop 변환
 *
 * - 행사 대상 상품 등록 (direction='L')
 * - 증정 사은품 등록 (direction='R')
 * - 상품 추가: 팝업에서 다중 선택 후 추가
 * - 상태 필터: 조회(R)/신규(N)/수정(M) + 사용(Y)/사용안함(N)
 * - 묶음 할인 단가 검증 (Bundle type)
 */
import { useState, useCallback, useRef, useMemo, useEffect } from 'react';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { apiFetchRaw } from './fetchUtils';

/* ── 드롭다운 옵션 ── */
const OPT_GD_ST = [
  { value: '', label: '-' },
  { value: 'D', label: '할인' },
  { value: 'I', label: '증가' },
];
const OPT_GD_ST_VAL_ST = [
  { value: '', label: '-' },
  { value: 'R', label: '비율' },
  { value: 'A', label: '금액' },
  { value: 'C', label: '변경' },
];

/* ── 상품 그리드 컬럼 (d_promotion_goods_cret) ── */
const GOODS_COLUMNS = [
  { key: 'flag',              label: '상태',     width: 45 },
  { key: 'pmtg_gd_id',       label: '상품ID',   width: 80 },
  { key: 'goods_gd_nm',      label: '상품명',   width: 180 },
  { key: 'goods_gd_uc',      label: '판매가',   width: 80, type: 'num', noSum: true },
  { key: 'pmtg_gd_nm',       label: '행사상품명', width: 150, editable: true },
  { key: 'pmtg_gd_uc',       label: '행사단가', width: 80, type: 'num', editable: true, noSum: true },
  { key: 'pmtg_gd_st',       label: '할인/증가', width: 70, editable: true, type: 'select', options: OPT_GD_ST },
  { key: 'pmtg_gd_st_val_st',label: '값유형',   width: 65, editable: true, type: 'select', options: OPT_GD_ST_VAL_ST },
  { key: 'pmtg_gd_st_val',   label: '값',       width: 65, type: 'num', editable: true, noSum: true },
  { key: 'pmtg_cse_add_yn',  label: '적립', width: 40, align: 'center', type: 'checkbox' },
  { key: 'live_yn',          label: '사용', width: 40, align: 'center', type: 'checkbox' },
  { key: 'sort_no',          label: '순번', width: 50, type: 'num', editable: true, noSum: true },
  { key: 'memo',             label: '메모', width: 150, editable: true },
  { key: 'goods_gd_barcode', label: '바코드',   width: 120 },
];

/* ── 팝업 상품 컬럼 (d_goods_list_pop) ── */
const POP_COLUMNS = [
  { key: '_sel',      label: '선택', width: 50, align: 'center', type: 'checkbox' },
  { key: 'gd_id',     label: '상품ID', width: 80 },
  { key: 'gd_nm',     label: '상품명', width: 220 },
  { key: 'gd_uc',     label: '판매가', width: 80, type: 'num', noSum: true },
  { key: 'gd_barcode', label: '바코드', width: 130 },
  { key: 'gdmr_nm',   label: '분류', width: 120 },
];

/* ── 스타일 상수 ── */
const overlayStyle = {
  position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
  background: 'rgba(0,0,0,0.5)', zIndex: 1000,
  display: 'flex', alignItems: 'center', justifyContent: 'center',
};
const panelStyle = {
  width: '95vw', height: '92vh', background: '#fff', borderRadius: 8,
  display: 'flex', flexDirection: 'column', overflow: 'hidden',
  boxShadow: '0 8px 32px rgba(0,0,0,0.2)',
};
const headerStyle = {
  padding: '10px 16px', borderBottom: '1px solid #e0e0e0',
  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
  background: '#f5f5f5', flexShrink: 0,
};
const btnStyle = {
  padding: '5px 14px', fontSize: 12, border: '1px solid #ccc',
  borderRadius: 4, cursor: 'pointer', background: '#fff', fontWeight: 600,
};
const btnPrimaryStyle = { ...btnStyle, background: '#1976d2', color: '#fff', borderColor: '#1976d2' };

const PromotionGoodsModal = ({ show, h_id, s_id, pmtId, pmtNm, direction, pmtDstUc, onClose }) => {
  const uidRef = useRef(0);
  const ctrlRef = useRef(null);

  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = useCallback((msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); }, []);

  /* ── 검색/필터 ── */
  const [searchText, setSearchText] = useState('');
  const [searchBarcode, setSearchBarcode] = useState('');
  const [showFlag, setShowFlag] = useState({ R: true, N: true, M: true });
  const [showLive, setShowLive] = useState({ Y: true, N: false });

  /* ── 팝업 ── */
  const [showPop, setShowPop] = useState(false);
  const [popData, setPopData] = useState([]);
  const [popSearch, setPopSearch] = useState('');
  const [popBarcode, setPopBarcode] = useState('');
  const [popLoading, setPopLoading] = useState(false);

  const filteredRef = useRef([]);
  const dirLabel = direction === 'R' ? '증정 사은품' : '행사 상품';

  useEffect(() => { return () => { ctrlRef.current?.abort(); }; }, []);

  /* ── 상품 조회 ── */
  const doSearch = useCallback(async () => {
    if (!pmtId) return;
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    try {
      const rows = await apiFetchRaw('/api/promotion-cret/goods', {
        h_id, s_id, pmt_id: pmtId, direction,
      }, { signal: ctrl.signal });
      setData((rows || []).map(r => ({ ...r, _uid: ++uidRef.current })));
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally { setLoading(false); }
  }, [h_id, s_id, pmtId, direction, showMsg]);

  useEffect(() => { if (show && pmtId) doSearch(); }, [show, pmtId]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 클라이언트 필터 (PB ue_filter) ── */
  const filteredData = useMemo(() => {
    let result = data;
    if (!showFlag.R) result = result.filter(r => r.flag !== 'R');
    if (!showFlag.N) result = result.filter(r => r.flag !== 'N');
    if (!showFlag.M) result = result.filter(r => r.flag !== 'M');
    if (!showLive.Y) result = result.filter(r => r.live_yn !== 'Y');
    if (!showLive.N) result = result.filter(r => r.live_yn !== 'N');
    const st = searchText.toUpperCase().trim();
    if (st) {
      result = result.filter(r =>
        (r.goods_gd_nm || '').toUpperCase().includes(st) ||
        (r.pmtg_gd_id || '').toUpperCase().includes(st)
      );
    }
    const bc = searchBarcode.trim();
    if (bc) {
      result = result.filter(r => (r.goods_gd_barcode || '').includes(bc));
    }
    return result;
  }, [data, showFlag, showLive, searchText, searchBarcode]);

  useMemo(() => { filteredRef.current = filteredData; }, [filteredData]);

  /* ── 셀 변경 ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData(prev => prev.map(r =>
      r._uid === target._uid
        ? { ...r, [key]: value, _dirty: true, flag: r.flag === 'R' ? 'M' : r.flag }
        : r
    ));
  }, []);

  /* ── 저장 (PB p_rtv) ── */
  const doSave = () => {
    const dirtyRows = data.filter(r => r._dirty || r._isNew);
    if (dirtyRows.length === 0) { showMsg('수정된 데이터가 없습니다.'); return; }

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const result = await apiFetchRaw(
            `/api/promotion-cret/goods-save?h_id=${encodeURIComponent(h_id)}&s_id=${encodeURIComponent(s_id)}`,
            null,
            { method: 'POST', body: JSON.stringify({ pmt_id: pmtId, direction, rows: dirtyRows }) },
          );
          showMsg(`저장 완료: ${result.saved}건`, 'success');
          doSearch();
        } catch (e) { showMsg('저장 오류: ' + e.message, 'error'); }
        finally { setLoading(false); }
      },
    });
  };

  /* ═══════════════════ 상품 선택 팝업 (w_new_goods_list_pop) ═══════════════════ */

  const openGoodsPop = async () => {
    setShowPop(true);
    setPopSearch('');
    setPopBarcode('');
    setPopLoading(true);
    try {
      const rows = await apiFetchRaw('/api/promotion-cret/goods-pop', {
        h_id, s_id, shop_id: 'ALL',
      });
      setPopData((rows || []).map(r => ({ ...r, _sel: 'N' })));
    } catch (e) { showMsg('상품 목록 조회 오류: ' + e.message, 'error'); }
    finally { setPopLoading(false); }
  };

  /* 팝업 필터 */
  const filteredPop = useMemo(() => {
    let result = popData;
    const st = popSearch.toUpperCase().trim();
    if (st) {
      result = result.filter(r =>
        (r.gd_nm || '').toUpperCase().includes(st) ||
        (r.gd_id || '').toUpperCase().includes(st)
      );
    }
    const bc = popBarcode.trim();
    if (bc) {
      result = result.filter(r => (r.gd_barcode || '').includes(bc));
    }
    return result;
  }, [popData, popSearch, popBarcode]);

  const handlePopCell = useCallback((rowIdx, key, value) => {
    setPopData(prev => {
      const target = filteredPop[rowIdx];
      if (!target) return prev;
      return prev.map(r => r.gd_id === target.gd_id ? { ...r, [key]: value } : r);
    });
  }, [filteredPop]);

  /* 팝업 확인 → 상품 추가 (PB p_4 clicked) */
  const confirmPop = () => {
    const selected = popData.filter(r => r._sel === 'Y');
    if (selected.length === 0) { showMsg('선택된 상품이 없습니다.'); return; }

    // 묶음할인 단가 검증 (PB: pmt_dst_uc > gd_uc 체크)
    if (pmtDstUc > 0) {
      const invalid = selected.find(r => pmtDstUc > Number(r.gd_uc || 0));
      if (invalid) {
        showMsg(`묶음할인 개별단가보다 판매가가 낮을 수 없습니다: ${invalid.gd_nm}`, 'warning');
        return;
      }
    }

    setData(prev => {
      let next = [...prev];
      for (const g of selected) {
        const existIdx = next.findIndex(r =>
          r.pmtg_gd_id === g.gd_id && r.pmt_id === pmtId
        );
        if (existIdx >= 0) {
          // 기존 → flag='M' (수정)
          next[existIdx] = {
            ...next[existIdx],
            flag: 'M', _dirty: true,
            pmtg_gd_nm: g.gd_nm,
            pmtg_gd_uc: g.gd_uc,
          };
        } else {
          // 신규 → INSERT
          next.push({
            _uid: ++uidRef.current, _isNew: true, _dirty: true,
            flag: 'N',
            h_id, s_id, shop_id: 'ALL', pmt_id: pmtId,
            pmtg_direction: direction,
            pmtg_gd_id: g.gd_id,
            goods_gd_nm: g.gd_nm,
            goods_gd_uc: g.gd_uc,
            goods_gd_barcode: g.gd_barcode || '',
            pmtg_gd_nm: g.gd_nm,
            pmtg_gd_uc: g.gd_uc,
            pmtg_gd_st: '', pmtg_gd_st_val_st: '', pmtg_gd_st_val: 0,
            pmtg_cse_add_yn: 'Y', live_yn: 'Y',
            if_id: '', memo: '', info: '', sort_no: 0,
          });
        }
      }
      return next;
    });

    setShowPop(false);
    showMsg(`${selected.length}건 추가/수정되었습니다. 저장 버튼을 눌러 저장하세요.`, 'info');
  };

  if (!show) return null;

  return (
    <div style={overlayStyle}>
      <div style={panelStyle}>
        {/* ── 헤더 ── */}
        <div style={headerStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 15, fontWeight: 700 }}>{pmtNm} - {dirLabel} 등록</span>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" style={btnPrimaryStyle} onClick={openGoodsPop}>상품추가</button>
            <button type="button" style={btnPrimaryStyle} onClick={doSave}>저장</button>
            <button type="button" style={btnStyle} onClick={onClose}>닫기</button>
            <button type="button" style={{ ...btnStyle, fontSize: 11 }} onClick={() => showMsg(
              '품목 불러오기, 엑셀 불러오기 2가지 방식으로 행사 상품을 등록할 수 있습니다.\n\n' +
              '품목 불러오기 - 상품추가 클릭 후 다중 선택 가능\n\n' +
              '※행사 상품명, 행사 판매가는 마스터 행사 시에만 사용합니다.'
            )}>?</button>
          </div>
        </div>

        {/* ── 검색/필터 바 ── */}
        <div style={{ padding: '6px 16px', borderBottom: '1px solid #eee', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', flexShrink: 0, fontSize: 12 }}>
          <input placeholder="통합검색(품명, ID)" value={searchText}
            onChange={e => setSearchText(e.target.value)}
            style={{ width: 170, padding: '3px 6px', border: '1px solid #ccc', borderRadius: 3, fontSize: 12 }} />
          <input placeholder="바코드 검색" value={searchBarcode}
            onChange={e => setSearchBarcode(e.target.value)}
            style={{ width: 130, padding: '3px 6px', border: '1px solid #ccc', borderRadius: 3, fontSize: 12 }} />
          <span style={{ color: '#888', marginLeft: 8 }}>상태:</span>
          {[['R', '조회'], ['N', '신규'], ['M', '수정']].map(([k, l]) => (
            <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <input type="checkbox" checked={showFlag[k]}
                onChange={e => setShowFlag(prev => ({ ...prev, [k]: e.target.checked }))} />
              <span>{l}</span>
            </label>
          ))}
          <span style={{ color: '#888', marginLeft: 8 }}>사용:</span>
          {[['Y', '사용'], ['N', '사용안함']].map(([k, l]) => (
            <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <input type="checkbox" checked={showLive[k]}
                onChange={e => setShowLive(prev => ({ ...prev, [k]: e.target.checked }))} />
              <span>{l}</span>
            </label>
          ))}
        </div>

        {/* ── 상품 그리드 ── */}
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', position: 'relative' }}>
          <DataGrid menuId="m_promotion_cret" gridId="dw_goods"
            columns={GOODS_COLUMNS}
            data={filteredData}
            onCellChange={handleCellChange}
            showFooter
            emptyMessage="상품추가 버튼으로 상품을 등록하세요."
            excelName={`프로모션상품_${pmtId}`}
          />
          <LoadingOverlay show={loading} />
        </div>

        {/* ═══ 상품 선택 팝업 (w_new_goods_list_pop) ═══ */}
        {showPop && (
          <div style={{ ...overlayStyle, zIndex: 1100, background: 'rgba(0,0,0,0.4)' }}>
            <div style={{ width: '80vw', height: '78vh', background: '#fff', borderRadius: 8, display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 8px 32px rgba(0,0,0,0.25)' }}>
              {/* 팝업 헤더 */}
              <div style={headerStyle}>
                <span style={{ fontSize: 14, fontWeight: 700 }}>품목 불러오기</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" style={btnPrimaryStyle} onClick={confirmPop}>확인</button>
                  <button type="button" style={btnStyle} onClick={() => setShowPop(false)}>취소</button>
                </div>
              </div>
              {/* 팝업 검색 */}
              <div style={{ padding: '6px 16px', borderBottom: '1px solid #eee', display: 'flex', gap: 10, alignItems: 'center', flexShrink: 0 }}>
                <input placeholder="통합검색(품명, ID)" value={popSearch}
                  onChange={e => setPopSearch(e.target.value)}
                  style={{ width: 200, padding: '3px 6px', border: '1px solid #ccc', borderRadius: 3, fontSize: 12 }} />
                <input placeholder="바코드" value={popBarcode}
                  onChange={e => setPopBarcode(e.target.value)}
                  style={{ width: 150, padding: '3px 6px', border: '1px solid #ccc', borderRadius: 3, fontSize: 12 }} />
                <span style={{ fontSize: 11, color: '#999' }}>
                  {filteredPop.length}건 / {popData.length}건
                </span>
              </div>
              {/* 팝업 그리드 */}
              <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', position: 'relative' }}>
                <DataGrid menuId="m_promotion_cret" gridId="dw_goods_pop"
                  columns={POP_COLUMNS}
                  data={filteredPop}
                  onCellChange={handlePopCell}
                  emptyMessage="검색 결과가 없습니다."
                />
                <LoadingOverlay show={popLoading} />
              </div>
            </div>
          </div>
        )}

        <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message}
          type={confirmDlg.type} onConfirm={confirmDlg.onOk}
          onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))} />
        <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType}
          onClose={() => setAlertMsg('')} />
      </div>
    </div>
  );
};

export default PromotionGoodsModal;
