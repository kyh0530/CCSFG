/**
 * 프로모션 상품 관리 모달 (PromotionGoodsModal.jsx)
 * PB w_promotion_goods_cret 변환
 *
 * - 행사 대상 상품 등록 (direction='L')
 * - 증정 사은품 등록 (direction='R')
 * - 상품 추가: ProductSelectDialog (라벨인쇄와 공용)
 *   · 클릭/드래그 다중 선택, Ctrl/Shift 보조, 더블클릭 즉시 추가
 *   · 대/중/소 분류 + 키워드 + 기준일 필터
 * - 상태 필터: 조회(R)/신규(N)/수정(M) + 사용(Y)/사용안함(N)
 * - 묶음 할인 단가 검증 (Bundle type)
 */
import { useState, useCallback, useRef, useMemo, useEffect } from 'react';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import ProductSelectDialog from './ProductSelectDialog';
import { apiFetchRaw } from './fetchUtils';
import ClearableInput from './ClearableInput';

/* ── 상품 그리드 컬럼 (d_promotion_goods_cret) ── */
const GOODS_COLUMNS = [
  { key: 'flag',              label: '상태',     width: 75, align: 'center',
    format: (v) => ({ R: '조회', N: '신규', D: '타행사 중복', M: '수정' }[v] || v) },
  { key: 'pmtg_gd_id',       label: '상품ID',   width: 80 },
  { key: 'goods_gd_nm',      label: '상품명',   width: 180 },
  { key: 'goods_gd_uc',      label: '판매가',   width: 80, type: 'num', noSum: true },
  { key: 'pmtg_gd_nm',       label: '행사상품명', width: 150, editable: true },
  { key: 'pmtg_gd_uc',       label: '행사단가', width: 80, type: 'num', editable: true, noSum: true },
  { key: 'pmtg_cse_add_yn',  label: '적립', width: 40, align: 'center', type: 'checkbox' },
  { key: 'live_yn',          label: '사용', width: 40, align: 'center', type: 'checkbox' },
  { key: 'memo',             label: '메모', width: 150, editable: true },
  { key: 'goods_gd_barcode', label: '바코드',   width: 120 },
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

const PromotionGoodsModal = ({ show, h_id, s_id, shop_id, pmtId, pmtNm, direction, pmtDstUc, onClose }) => {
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

  /* ── 상품 선택 팝업 (ProductSelectDialog) ── */
  const [showPop, setShowPop] = useState(false);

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
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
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

  /* ── 상품 추가 (ProductSelectDialog onAdd / onAddMany) ── */
  const addGoods = useCallback((rows) => {
    const goodsList = Array.isArray(rows) ? rows : [rows];
    if (goodsList.length === 0) return;

    // 묶음할인 단가 검증 (PB: pmt_dst_uc > gd_uc 체크)
    if (pmtDstUc > 0) {
      const invalid = goodsList.find(r => pmtDstUc > Number(r.gd_uc || 0));
      if (invalid) {
        showMsg(`묶음할인 개별단가보다 판매가가 낮을 수 없습니다: ${invalid.gd_nm}`, 'warning');
        return;
      }
    }

    let added = 0;
    let updated = 0;
    setData(prev => {
      let next = [...prev];
      for (const g of goodsList) {
        const existIdx = next.findIndex(r =>
          r.pmtg_gd_id === g.gd_id && r.pmt_id === pmtId
        );
        if (existIdx >= 0) {
          next[existIdx] = {
            ...next[existIdx],
            flag: 'M', _dirty: true,
            pmtg_gd_nm: g.gd_nm,
            pmtg_gd_uc: g.gd_uc,
          };
          updated += 1;
        } else {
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
          added += 1;
        }
      }
      return next;
    });

    showMsg(`신규 ${added}건 / 수정 ${updated}건. 저장 버튼을 눌러 반영하세요.`, 'info');
  }, [h_id, s_id, pmtId, direction, pmtDstUc, showMsg]);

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
            <button type="button" style={btnPrimaryStyle} onClick={() => setShowPop(true)}>상품추가</button>
            <button type="button" style={btnPrimaryStyle} onClick={doSave}>저장</button>
            <button type="button" style={btnStyle} onClick={onClose}>닫기</button>
            <button type="button" style={{ ...btnStyle, fontSize: 11 }} onClick={() => showMsg(
              '품목 불러오기로 행사 상품을 등록할 수 있습니다.\n\n' +
              '· 클릭/드래그로 범위 선택, Ctrl=토글, Shift=범위, 더블클릭 즉시 추가\n' +
              '· 대/중/소 분류, 상품명/바코드, 등록·수정일 기간으로 검색\n\n' +
              '※행사 상품명, 행사 판매가는 마스터 행사 시에만 사용합니다.'
            )}>?</button>
          </div>
        </div>

        {/* ── 검색/필터 바 ── */}
        <div style={{ padding: '6px 16px', borderBottom: '1px solid #eee', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', flexShrink: 0, fontSize: 12 }}>
          <ClearableInput placeholder="통합검색(품명, ID)" className="placeholder-faint"
            value={searchText}
            onChange={e => setSearchText(e.target.value)} onClear={() => setSearchText('')}
            style={{ width: 170, padding: '3px 6px', border: '1px solid #ccc', borderRadius: 3, fontSize: 12 }} />
          <ClearableInput placeholder="바코드 검색" className="placeholder-faint"
            value={searchBarcode}
            onChange={e => setSearchBarcode(e.target.value)} onClear={() => setSearchBarcode('')}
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

        {/* ═══ 상품 선택 팝업 (라벨인쇄와 공용) ═══ */}
        <ProductSelectDialog
          show={showPop}
          h_id={h_id} s_id={s_id} shop_id={shop_id || 'ALL'}
          onAdd={(row) => addGoods(row)}
          onAddMany={(rows) => addGoods(rows)}
          onClose={() => setShowPop(false)}
        />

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
