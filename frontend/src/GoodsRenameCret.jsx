/**
 * GoodsRenameCret – 상품명칭 등록 (상품관리 > 상품명칭 등록)  [CCSFG 2026-10-28]
 * PB 원본: w_goods_rename_cret (ccgoods.pbl) / 메뉴 m_goods_rename_cret — 표 d_goods_rename_cret
 * API: backend/master_data/goods_rename_cret_router.py (/api/goods-rename/list · /shops · /save) · 양식 배치 /api/pbdw/specs
 *
 *  - 브랜드 필수(PB f_msg 402). '매장전체조회' = 사용 안 하는 매장도, 전체·사용·중지 상품(PB rb_1 기본)
 *  - 입력 칸: 대표상품명·그룹상품명·분류1~4 (PB update 칸) — 칸 한도 GOODS varchar(sys.columns)
 *  - 조회구분(PB ddlb_space): 전체상품 / 스페이스 미포함 / 스페이스만 (상품 ID 의 공백)
 *  - [엑셀 업로드](PB wf_insert_excel): A 매장ID(본사 ALL)·B 상품ID·C 대표상품명·D 그룹상품명·E~H 분류1~4, 2행부터
 *    → 공백·대소문자 무시로 맞춰 있으면 '수정'(M), 없거나 비면 빨간 '에러'(E) 줄 → 바뀐 줄만 보임 → [저장] (E 줄이 있으면 저장 막음, PB)
 *    E 줄은 [삭제]로 화면에서 뺀다 (PB 기본 삭제는 상품 자체를 지울 수 있어 웹은 화면에서만)
 *  - [엑셀 형식 다운]·[매장ID 다운]·[엑셀 다운로드] (PB cb_3·cb_4·pb_1)
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';

const DW = 'd_goods_rename_cret';
// 칸 한도 = GOODS varchar 바이트 (sys.columns)
const EDIT_COLS = { gd_kr_nm: { maxBytes: 50 }, gd_unit_nm: { maxBytes: 50 }, gd_keep_desc: { maxBytes: 100 },
  gd_origin_nm: { maxBytes: 100 }, gd_region_nm: { maxBytes: 50 }, gd_region_dtl_nm: { maxBytes: 50 } };
const XL = ['shop_id', 'gd_id', 'gd_kr_nm', 'gd_unit_nm', 'gd_keep_desc', 'gd_origin_nm', 'gd_region_nm', 'gd_region_dtl_nm'];
const XL_HEAD = ['매장ID(본사: ALL)', '상품ID(필수)', '대표상품명', '그룹 상품명', '분류1', '분류2', '분류3', '분류4'];   // PB d_goods_rename_cret_excel_external
const BTN = { width: 'auto', flex: 'none', padding: '0 12px', height: 26 };
const nospace = (v) => String(v ?? '').toUpperCase().replace(/ /g, '');   // PB wf_nospace(Upper())
const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });
const saveXlsx = (aoa, name) => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Sheet1'); XLSX.writeFile(wb, name); };

const GoodsRenameCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [shopAll, setShopAll] = useState(false);     // cbx_live 매장전체조회
  const [goodsLive, setGoodsLive] = useState('A');   // rb_1 전체 · rb_2 사용 · rb_3 중지
  const [space, setSpace] = useState(1);             // ddlb_space 1 전체 · 2 스페이스 미포함 · 3 스페이스만
  const [onlyChanged, setOnlyChanged] = useState(false);   // 엑셀 뒤 PB filter "flag = 'M' or flag = 'E'"
  const [spec, setSpec] = useState(null);
  const [res, setRes] = useState(null);
  const [sel, setSel] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const uidRef = useRef(0);
  const fileRef = useRef(null);

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: DW }).then((d) => d && setSpec(d[DW])).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const need = () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return false; }   // PB f_msg(403)
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return false; }  // PB f_msg(402)
    return true;
  };
  const load = async (p) => {
    const d = await apiFetch('/api/goods-rename/list', p);
    return d ? { ...d, rows: (d.rows || []).map((r) => ({ ...r, _uid: ++uidRef.current })) } : null;
  };
  const dirty = () => (res?.rows || []).filter((r) => r._dirty || r.flag === 'E');
  const runSearch = async () => {
    setLoading(true);
    try {
      const d = await load({ h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', b_id: filters.b_id || '',
        shop_all: shopAll, goods_live: goodsLive });
      if (!d) return;
      setRes(d); setSel(null); setOnlyChanged(false);
      if (!d.rows.length) showMsg('조회된 자료가 없습니다.', 'info');
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  const doSearch = () => {
    if (!need()) return;
    if (dirty().length) {
      setConfirmDlg({ show: true, type: 'warning', message: '저장하지 않은 줄이 있습니다. 다시 조회하면 사라집니다. 조회하시겠습니까?',
        onOk: () => { closeConfirm(); runSearch(); } });
      return;
    }
    runSearch();
  };

  const onEdit = useCallback((row, key, v) => {
    setRes((p) => (p ? { ...p, rows: p.rows.map((r) => (r._uid === row._uid ? { ...r, [key]: v, _dirty: true, flag: r.flag === 'E' ? 'E' : 'M' } : r)) } : p));
  }, []);
  const edit = useMemo(() => ({ onChange: onEdit, cols: EDIT_COLS }), [onEdit]);
  const filter = useMemo(() => {   // PB wf_apply_space_filter + 엑셀 뒤 바뀐 줄만
    if (space === 1 && !onlyChanged) return undefined;
    return (r) => (space === 1 || (space === 2 ? !String(r.gd_id ?? '').includes(' ') : String(r.gd_id ?? '').includes(' ')))
      && (!onlyChanged || r.flag === 'M' || r.flag === 'E');
  }, [space, onlyChanged]);

  const doSave = () => {   // PB ue_save · ue_dw_validation
    if (!res) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const ch = dirty();
    if (!ch.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    const err = ch.find((r) => r.flag === 'E');
    if (err) {
      showMsg(`빨간 줄(상품 ${err.gd_id || '-'} / 매장 ${err.shop_id || '-'})에 에러 내역이 있어 저장할 수 없습니다. 데이터 확인 후 다시 시도하세요.\n(엑셀을 고쳐 다시 올리거나, 줄을 고르고 [삭제]로 빼세요)`, 'warning');   // PB 문구(줄 번호 대신 상품 — 표가 PB 정렬로 보임)
      return;
    }
    setConfirmDlg({ show: true, message: `${ch.length}건을 저장하시겠습니까?`, onOk: async () => {   // PB f_msg(206)
      closeConfirm(); setLoading(true);
      try {
        const rows = ch.map((r) => ({ _line: res.rows.indexOf(r) + 1, shop_id: r.shop_id, gd_id: r.gd_id, ...Object.fromEntries(Object.keys(EDIT_COLS).map((k) => [k, r[k] ?? null])) }));
        const d = await post('/api/goods-rename/save', { h_id: res.args?.h_id || filters.h_id, s_id: res.args?.s_id || filters.s_id, rows });
        showMsg(`저장했습니다. (${d?.updated ?? 0}건)`, 'success');   // PB f_msg(205)
        setRes((p) => ({ ...p, rows: p.rows.map((r) => (r._dirty ? { ...r, _dirty: false, flag: 'N' } : r)) })); setOnlyChanged(false);
      } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
    } });
  };
  const doDelete = () => {   // 엑셀 에러 줄만 화면에서 뺌 (DB 삭제 없음)
    const r = res?.rows.find((x) => x._uid === sel);
    if (!r) { showMsg('뺄 줄을 고르세요.', 'warning'); return; }
    if (r.flag !== 'E') { showMsg('상품은 이 화면에서 지우지 않습니다. 엑셀에서 들어온 빨간(에러) 줄만 뺄 수 있습니다.', 'warning'); return; }
    setRes((p) => ({ ...p, rows: p.rows.filter((x) => x._uid !== r._uid) })); setSel(null);
  };

  /* ── 엑셀 (PB pb_1·pb_2·cb_3·cb_4) ── */
  const excelDown = () => {
    const rows = (res?.rows || []).filter((r) => !filter || filter(r));
    if (!rows.length) { showMsg('변환할 자료가 없습니다.', 'warning'); return; }   // PB 문구
    saveXlsx([['상태', '매장 ID', '매장명', 'ID', '상품명', '판매 단가', ...XL_HEAD.slice(2)],
      ...rows.map((r) => [r.flag, r.shop_id, r.shop_nm, r.gd_id, r.gd_nm, r.gd_uc, ...XL.slice(2).map((k) => r[k] ?? '')])], '상품명칭.xlsx');
  };
  const formDown = () => saveXlsx([XL_HEAD], '상품명칭_엑셀형식.xlsx');
  const shopDown = async () => {
    if (!need()) return;
    try {
      const d = await apiFetchRaw('/api/goods-rename/shops', { h_id: filters.h_id });
      saveXlsx([['ID', 'NAME'], ...(d || []).map((s) => [s.id, s.name])], '매장ID.xlsx');
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); }
  };
  const pickExcel = () => {
    if (!need()) return;
    setConfirmDlg({ show: true, message: '엑셀 등록을 하시겠습니까?\n(A 매장ID · B 상품ID · C 대표상품명 · D 그룹상품명 · E~H 분류1~4, 2행부터)',
      onOk: () => { closeConfirm(); fileRef.current?.click(); } });
  };
  const onExcelFile = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const rd = new FileReader();
    rd.onload = async (ev) => {
      let lines;
      try {
        const wb = XLSX.read(ev.target.result, { type: 'array' });
        const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: false });
        lines = aoa.slice(1).map((a, i) => ({ _xl: i + 2, ...Object.fromEntries(XL.map((k, j) => [k, String(a[j] ?? '').trim()])) }))
          .filter((x) => XL.some((k) => x[k]));
      } catch (er) { showMsg('엑셀 파일을 읽지 못했습니다: ' + (er?.message || er), 'error'); return; }
      if (!lines.length) { showMsg('업로드할 엑셀 자료가 없습니다.', 'warning'); return; }   // PB 문구
      setLoading(true);
      try {
        // PB: 매장 조건 그대로·지사 없음·매장 전체(사용 안 함 포함)·상품 전체로 다시 조회한 뒤 맞춤
        const base = await load({ h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', b_id: '', shop_all: true, goods_live: 'A' });
        if (!base) return;
        const rows = [...base.rows];
        const idx = new Map(rows.map((r, i) => [`${nospace(r.shop_id)}|${nospace(r.gd_id)}`, i]));
        let ok = 0; const errs = [];
        lines.forEach((x) => {
          const vals = Object.fromEntries(XL.slice(2).map((k) => [k, x[k] || null]));
          const i = x.shop_id && x.gd_id ? idx.get(`${nospace(x.shop_id)}|${nospace(x.gd_id)}`) : undefined;
          if (i !== undefined) { rows[i] = { ...rows[i], ...vals, flag: 'M', _dirty: true }; ok += 1; return; }
          rows.push({ shop_id: x.shop_id, gd_id: x.gd_id.toUpperCase(), ...vals, flag: 'E', _uid: ++uidRef.current });
          errs.push(`  - ${x._xl}행: ${!x.shop_id || !x.gd_id ? '매장코드/상품ID 누락' : `미등록 상품 (${x.gd_id} / ${x.shop_id})`}`);
        });
        setRes(base.args ? { ...base, rows } : base); setOnlyChanged(true); setSel(null);
        if (errs.length) {
          showMsg(`엑셀 ${lines.length}건 처리 (정상 ${ok} / 확인필요 ${errs.length}).\n빨간색(에러) 행을 수정하거나 삭제 후 저장하세요.\n\n${errs.slice(0, 10).join('\n')}`, 'warning');   // PB 문구
        } else showMsg(`엑셀 ${lines.length}건을 표에 채웠습니다. 확인하고 [저장]을 누르세요.`, 'info');
      } catch (er) { showMsg('엑셀 처리 오류: ' + (er?.message || er), 'error'); } finally { setLoading(false); }
    };
    rd.readAsArrayBuffer(f);
  };

  const radio = (v, l) => (<label key={v}><input type="radio" name="gr_live" checked={goodsLive === v} onChange={() => setGoodsLive(v)} /><span>{l}</span></label>);
  const box = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '5px 10px', borderBottom: '1px solid #e5e7eb' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: true, save: true, close: true }}
          onButton={(b) => (b === 'search' ? doSearch() : b === 'save' ? doSave() : b === 'delete' ? doDelete() : b === 'close' ? onClose?.() : null)}>
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
            <input type="checkbox" checked={shopAll} onChange={(e) => setShopAll(e.target.checked)} />매장전체조회
          </label>
          <div className="toolbar-radio-group">{[radio('A', '전체 상품 조회'), radio('Y', '사용 상품 조회'), radio('N', '중지 상품 조회')]}</div>
          <span className="filter-label">조회구분</span>
          <select value={space} onChange={(e) => setSpace(Number(e.target.value))} style={{ height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3 }}>
            <option value={1}>전체상품</option><option value={2}>스페이스 미포함</option><option value={3}>스페이스만</option>
          </select>
        </PageToolbar>
      </div>

      <div style={box}>
        <button type="button" className="shop-toggle-btn" style={BTN} onClick={excelDown}>엑셀 다운로드</button>
        <button type="button" className="shop-toggle-btn distribute" style={BTN} onClick={pickExcel}>엑셀 업로드</button>
        <button type="button" className="shop-toggle-btn" style={BTN} onClick={formDown}>엑셀 형식 다운</button>
        <button type="button" className="shop-toggle-btn" style={BTN} onClick={shopDown}>매장ID 다운</button>
        <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={onExcelFile} />
        {onlyChanged && (
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
            <input type="checkbox" checked onChange={() => setOnlyChanged(false)} />바뀐 줄만
          </label>
        )}
        <span style={{ fontSize: 12, color: '#6b7280' }}>대표상품명·그룹상품명·분류1~4 를 고치고 [저장]합니다. 엑셀로 한꺼번에 넣을 수도 있습니다.</span>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {spec && res
          ? <PbGrid spec={spec} data={res} filter={filter} edit={edit} onRowClick={(r) => setSel(r._uid)} selected={(r) => r._uid === sel} />
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>브랜드를 고르고 조회 버튼을 눌러 주세요.</div>}
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default GoodsRenameCret;
