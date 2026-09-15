/**
 * 매장마스터 수신관리 (ShopMasterCret.jsx)
 * 매장별 다운로드 설정 현황을 그리드로 조회/수정
 *
 * Y축: 매장ID, 매장명 / X축: 다운로드 설정 컬럼 (editable)
 */
import { useState, useCallback, useRef } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_shop_master_cret';

/* ── 드롭다운 옵션 ── */
const OPT_DN = [
  { value: 'N', label: '수신안함' },
  { value: 'B', label: '본사' },
  { value: 'S', label: '매장' },
];
const OPT_DN_POS = [
  { value: 'N', label: '수신안함' },
  { value: 'Y', label: '매장' },
];

/* ── 다운로드 설정 컬럼 정의 ── */
const COLUMNS = [
  { key: 'shop_id',                label: '매장ID',       width: 60 },
  { key: 'shop_nm',                label: '매장명',       width: 120 },
  { key: 'dn_goods_higher',        label: '상품대분류',   width: 80, type: 'select', options: OPT_DN },
  { key: 'dn_goods_major',         label: '상품중분류',   width: 80, type: 'select', options: OPT_DN },
  { key: 'dn_goods_minor',         label: '상품소분류',   width: 80, type: 'select', options: OPT_DN },
  { key: 'dn_goods',               label: '상품',         width: 80, type: 'select', options: OPT_DN },
  { key: 'dn_goods_transform',     label: 'PLU상품, POS별분류', width: 120, type: 'select', options: OPT_DN },
  { key: 'dn_shop',                label: '매장정보',     width: 80, type: 'select', options: OPT_DN },
  { key: 'dn_voucher',             label: '상품권',       width: 80, type: 'select', options: OPT_DN },
  { key: 'dn_discount_minor',      label: '할인소분류',   width: 80, type: 'select', options: OPT_DN },
  { key: 'dn_discount',            label: '할인',         width: 80, type: 'select', options: OPT_DN },
  { key: 'dn_discount_goods',      label: '할인상품',     width: 80, type: 'select', options: OPT_DN },
  { key: 'dn_print_form',          label: '인쇄양식',     width: 80, type: 'select', options: OPT_DN },
  { key: 'dn_customer_use_style',  label: '고객사용형태', width: 90, type: 'select', options: OPT_DN },
  { key: 'dn_suser_minor',         label: '사원소분류',   width: 80, type: 'select', options: OPT_DN },
  { key: 'dn_component',           label: '객체',         width: 80, type: 'select', options: OPT_DN },
  { key: 'dn_pos',                 label: 'POS',          width: 80, type: 'select', options: OPT_DN_POS },
  { key: 'dn_pos_printer_gd',      label: '프린터상품',   width: 80, type: 'select', options: OPT_DN },
  { key: 'dn_goods_special_minor', label: '세트분류',     width: 80, type: 'select', options: OPT_DN },
  { key: 'dn_goods_special',       label: '세트상품',     width: 80, type: 'select', options: OPT_DN },
  { key: 'dn_stock_adjust',        label: '재고조정내역', width: 90, type: 'select', options: OPT_DN },
  { key: 'dn_file',                label: '파일',         width: 80, type: 'select', options: OPT_DN },
  { key: 'dn_trader',              label: '거래처',       width: 80, type: 'select', options: OPT_DN },
  { key: 'dn_del_pps_minor',       label: '취소원인',     width: 80, type: 'select', options: OPT_DN },
];

/* ── 셀 색상: N=빨강, B=파랑, S=초록, Y=초록 ── */
function cellClassName(row, col) {
  if (col.key === 'shop_id' || col.key === 'shop_nm') return '';
  const v = row[col.key];
  if (v === 'N') return 'dn-cell-n';
  if (v === 'B') return 'dn-cell-b';
  if (v === 'S' || v === 'Y') return 'dn-cell-s';
  return '';
}


export default function ShopMasterCret({ user, onClose }) {
  /* ── 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: '', shop_id: 'ALL',
  });
  const [liveOnly, setLiveOnly] = useState(true);
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const { apiFetch } = useAbort();

  const uidRef = useRef(0);
  const filteredRef = useRef(data);
  filteredRef.current = data;

  /* ── AlertDialog / ConfirmDialog ── */
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const result = await apiFetch('/api/shop-master-cret/list', {
        h_id: filters.h_id, s_id: filters.s_id,
        b_id: filters.b_id, shop_id: filters.shop_id,
        live_yn: liveOnly ? 'Y' : 'N',
      });
      if (!result) return;
      setData((result || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      setSearched(true);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, liveOnly, apiFetch]);

  /* ── 셀 클릭 → 값 순환 (N→B→S→N, POS: N→Y→N) ── */
  const handleCellClick = useCallback((row, rowIdx, col) => {
    if (col.key === 'shop_id' || col.key === 'shop_nm' || !col.options) return;
    const target = filteredRef.current?.[rowIdx];
    if (!target) return;
    const vals = col.options.map(o => o.value);
    const curIdx = vals.indexOf(target[col.key] || 'N');
    const nextVal = vals[(curIdx + 1) % vals.length];
    setData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [col.key]: nextVal, _dirty: true } : r
    ));
  }, []);

  /* ── 저장 ── */
  const doSave = useCallback(async () => {
    const dirtyRows = data.filter(r => r._dirty);
    if (!dirtyRows.length) { showMsg('변경된 데이터가 없습니다.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetchRaw('/api/shop-master-cret/save', null, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id,
              rows: dirtyRows,
            }),
          });
          if (res?.saved !== undefined) {
            showMsg(`저장 완료: ${res.saved}건`, 'success');
            setData(prev => prev.map(r => ({ ...r, _dirty: false })));
          }
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [data, filters]);

  /* ── 버튼 핸들러 ── */
  const handleButton = useCallback((action) => {
    if (action === 'search') doSearch();
    else if (action === 'save') doSave();
    else if (action === 'close') onClose?.();
  }, [doSearch, doSave, onClose]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        title="매장마스터 수신관리"
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: true, close: true }}
        onButton={handleButton}
        user={user}
      >
        <label className="filter-label" style={{ gap: 4 }}>
          <input type="checkbox" checked={liveOnly} onChange={e => setLiveOnly(e.target.checked)} />
          활성매장만
        </label>
        <span className="filter-label" style={{ color: '#6b7280', fontSize: 11 }}>
          내역 클릭 시 매장→본사→수신안함 변경 가능
        </span>
      </PageToolbar>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID} gridId="dw_1"
          columns={COLUMNS}
          data={data}
          onCellSingleClick={handleCellClick}
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          excelName="매장마스터수신관리"
          showFooter={false}
          cancelField=""
          cellClassName={cellClassName}
          freezeIndex={1}
        />
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />

      {/* 셀 색상 스타일 */}
      <style>{`
        .dn-cell-n { color: #ef4444; font-weight: 600; }
        .dn-cell-b { color: #3b82f6; font-weight: 600; }
        .dn-cell-s { color: #22c55e; font-weight: 600; }
      `}</style>
    </div>
  );
}
