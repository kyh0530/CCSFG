/**
 * GiftsetStockCret – 선물세트 재고관리 (재고관리HQ > 선물세트 재고관리)  [CCSFG 2026-10-28]
 * PB 원본: w_hq_goods_bom_giftset_cret (cchqstock.pbl) / 메뉴 m_68 — 보이는 탭 '물류상품등록' 하나 (엑셀·재료 기준·발주 분류 탭은 PB 숨김)
 * API: backend/stock/giftset_stock_cret_router.py (/api/giftset-cret/list · /goods · /save) · 양식 배치 /api/pbdw/specs
 *
 *  - 위 표(선물세트 d_goods_bom_giftset_cret): [신규] 줄 추가(ID 비우면 저장 때 GS+5자리 채번) · 물류상품명·기초수량·재고관리 기간·사용·메모·순서 입력
 *    품번(같은 값)·품명(포함) 검색, '전체 조회'를 끄면 사용 중만(PB cbx_live)
 *  - 아래 표(대표 품목 d_goods_cret_giftset): 고른 선물세트에 연결된 판매 상품(PB dw_1_1 ue_filter)
 *    [상품 찾기](PB p_rtv → w_new_goods_list_pop_giftset): 브랜드 필수, 사용·중지·전체, 상품명·ID 거르기, 여러 줄 골라 연결
 *    [연결 해제](PB ue_delete — 아래 표 줄): 상품은 지우지 않고 연결만 끊음 → [저장] 때 반영
 *  - [삭제](PB ue_delete — 위 표 줄): 확인 후 바로 저장(고친 내용도 함께, PB ue_save('D')). 새 줄은 화면에서만 지움
 *  - 저장 규칙은 backend/stock/giftset_stock_cret_db.py 머리말
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';

const DW_SET = 'd_goods_bom_giftset_cret';
const DW_GOODS = 'd_goods_cret_giftset';
const DW_POP = 'd_goods_list_pop_giftset';
// 칸 한도 = GOODS_BOM varchar 바이트 (sys.columns: GD_ID 10 · GDB_NM 200 · MEMO 200)
const SET_EDIT = {
  gd_id: { maxBytes: 10, when: (r) => !!r._new },              // PB itemchanged: 저장된 선물세트 ID 는 못 바꿈
  gdb_nm: { maxBytes: 200 }, gdb_qty: { num: true },
  goods_bom_gdb_stk_fm_dt: { date: true }, goods_bom_gdb_stk_to_dt: { date: true },
  live_yn: { check: true }, memo: { maxBytes: 200 }, sort_no: { num: true },
};
const BTN = { width: 'auto', flex: 'none', padding: '0 12px', height: 26 };
const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });
// PB sort 'sort_no A cret_dt A gdb_nm A' — 저장 오류 안내의 줄 번호를 표와 같게
const cmp = (a, b) => (a == null ? (b == null ? 0 : -1) : b == null ? 1 : (a < b ? -1 : a > b ? 1 : 0));
const pbOrder = (rows) => [...rows].sort((x, y) => cmp(x.sort_no == null || x.sort_no === '' ? null : Number(x.sort_no), y.sort_no == null || y.sort_no === '' ? null : Number(y.sort_no))
  || cmp(x.cret_dt || null, y.cret_dt || null) || cmp(x.gdb_nm || null, y.gdb_nm || null));

const GiftsetStockCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [specs, setSpecs] = useState({});
  const [sets, setSets] = useState(null);          // { dw, args, rows }
  const [goods, setGoods] = useState([]);          // 연결된 대표 품목
  const [dels, setDels] = useState([]);
  const [sel, setSel] = useState(null);            // 고른 선물세트 _uid
  const [selGoods, setSelGoods] = useState(null);  // 고른 대표 품목 _uid
  const [liveAll, setLiveAll] = useState(false);   // cbx_live 전체 조회
  const [kwId, setKwId] = useState('');            // sle_gd_id 품번 검색
  const [kwNm, setKwNm] = useState('');            // sle_gd_nm 품명 검색
  const [pop, setPop] = useState(null);            // 상품 찾기 { s_id, live, kwNm, kwId, rows, picked:Set }
  const [brands, setBrands] = useState([]);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const uidRef = useRef(0);

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: [DW_SET, DW_GOODS, DW_POP].join(',') })
      .then((d) => d && setSpecs(d)).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const dirtySets = () => (sets?.rows || []).filter((r) => r._new || r._dirty);
  const dirtyLinks = () => goods.filter((g) => g._link);
  const pending = () => dirtySets().length + dels.length + dirtyLinks().length;

  const load = async () => {
    const d = await apiFetch('/api/giftset-cret/list', { h_id: filters.h_id });
    if (!d) return null;
    const rows = (d.sets?.rows || []).map((r) => ({ ...r, _uid: ++uidRef.current }));
    setSets({ ...d.sets, rows }); setGoods((d.goods || []).map((g) => ({ ...g, _uid: ++uidRef.current })));
    setDels([]); setSelGoods(null);
    return rows;
  };
  const runSearch = async (keepId) => {
    setLoading(true);
    try {
      const rows = await load();
      if (!rows) return;
      const keep = rows.find((r) => r.gd_id === keepId) || rows[0];
      setSel(keep ? keep._uid : null);
      if (!rows.length) showMsg('조회된 자료가 없습니다.', 'info');
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  const doSearch = () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }   // PB f_msg(403)
    if (pending()) {
      setConfirmDlg({ show: true, type: 'warning', message: '저장하지 않은 내용이 있습니다. 다시 조회하면 사라집니다. 조회하시겠습니까?',
        onOk: () => { closeConfirm(); runSearch(); } });
      return;
    }
    runSearch();
  };

  /* ── 위 표: 선물세트 ── */
  const onSetEdit = useCallback((row, key, v) => {
    setSets((p) => (p ? { ...p, rows: p.rows.map((r) => (r._uid === row._uid ? { ...r, [key]: key === 'gd_id' ? String(v).toUpperCase() : v, _dirty: true } : r)) } : p));
  }, []);
  const setEdit = useMemo(() => ({ onChange: onSetEdit, cols: SET_EDIT }), [onSetEdit]);
  const setFilter = useMemo(() => {   // PB dw_1.ue_filter
    const id = kwId.trim().toUpperCase(); const nm = kwNm.trim();
    if (!id && !nm && liveAll) return undefined;
    return (r) => r._new || ((!nm || String(r.gdb_nm || '').includes(nm)) && (!id || String(r.gd_id || '').trim().toUpperCase() === id)
      && (liveAll || r.live_yn === 'Y'));
  }, [kwId, kwNm, liveAll]);
  const selRow = sets?.rows.find((r) => r._uid === sel) || null;
  const selId = String(selRow?.gd_id || '').trim();

  const doNew = () => {   // PB ue_new
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!sets) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const n = { h_id: filters.h_id, s_id: 'ALL', shop_id: 'ALL', gd_id: '', gdb_no: 1, gdb_mst_yn: 'Y', gdb_nm: '', live_yn: 'Y',
      _new: true, _uid: ++uidRef.current };
    setSets((p) => ({ ...p, rows: [...p.rows, n] })); setSel(n._uid);
  };

  const saveBody = (extraDel = []) => {
    const order = pbOrder(sets.rows);
    return {
      h_id: sets.args?.h_id || filters.h_id,
      sets: dirtySets().map((r) => ({ _line: order.indexOf(r) + 1, _new: !!r._new, gd_id: r.gd_id, gdb_nm: r.gdb_nm, gdb_qty: r.gdb_qty,
        fm_dt: r.goods_bom_gdb_stk_fm_dt, to_dt: r.goods_bom_gdb_stk_to_dt, live_yn: r.live_yn, memo: r.memo, sort_no: r.sort_no })),
      deletes: [...dels, ...extraDel],
      links: dirtyLinks().map((g) => ({ s_id: g.s_id, gd_id: g.gd_id, stk_gd_id: g.gd_stk_gd_id || '' })),
    };
  };
  const afterSave = async (d, keepId) => {
    showMsg(`저장했습니다. (추가 ${d?.inserted ?? 0} · 수정 ${d?.updated ?? 0} · 삭제 ${d?.deleted ?? 0} · 대표 품목 ${d?.linked ?? 0}건)`, 'success');   // PB f_msg(205)
    await runSearch(keepId);
  };
  const doSave = () => {
    if (!sets) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const n = pending();
    if (!n) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    setConfirmDlg({ show: true, message: `${n}건을 저장하시겠습니까?`, onOk: async () => {   // PB f_msg(206)
      closeConfirm(); setLoading(true);
      try { await afterSave(await post('/api/giftset-cret/save', saveBody()), selId); }
      catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
    } });
  };
  const doDelete = () => {   // PB ue_delete — 위 표 줄 (아래 표는 [연결 해제])
    if (!selRow) { showMsg('삭제할 선물세트를 고르세요.', 'warning'); return; }
    setConfirmDlg({ show: true, type: 'error', message: `선택한 상품 - ${selRow.gdb_nm || ''} 물류상품에서 삭제 하시겠습니까?`, onOk: async () => {   // PB 문구
      closeConfirm();
      if (selRow._new) { setSets((p) => ({ ...p, rows: p.rows.filter((r) => r._uid !== selRow._uid) })); setSel(null); return; }
      setLoading(true);
      try {
        const body = saveBody([selRow.gd_id]);
        body.sets = body.sets.filter((s) => s.gd_id !== selRow.gd_id || s._new);
        await afterSave(await post('/api/giftset-cret/save', body), '');
      } catch (e) { showMsg('삭제 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
    } });
  };

  /* ── 아래 표: 대표 품목 ── */
  const goodsView = useMemo(() => ({ rows: goods.filter((g) => selId && g.gd_stk_gd_id === selId), args: {} }), [goods, selId]);
  const unlink = () => {
    const g = goods.find((x) => x._uid === selGoods);
    if (!g) { showMsg('연결을 풀 대표 품목을 고르세요.', 'warning'); return; }
    setConfirmDlg({ show: true, message: '선택한 상품을 선물세트에서 제외하시겠습니까?\n(상품 자체는 삭제되지 않습니다.)', onOk: () => {   // PB 문구
      closeConfirm();
      setGoods((p) => p.map((x) => (x._uid === g._uid ? { ...x, gd_stk_gd_id: '', stk_st: 'N', _link: true } : x))); setSelGoods(null);
    } });
  };
  const openPop = async () => {   // PB p_rtv.clicked
    if (!selRow) { showMsg('선물세트를 먼저 선택하세요.', 'warning'); return; }
    if (!selId) { showMsg('물류 상품을 선택 하세요. ID가 없습니다.\n(ID 를 비워 둔 새 선물세트는 먼저 저장하세요)', 'warning'); return; }
    setPop({ s_id: filters.s_id || '', live: 'Y', kwNm: '', kwId: '', rows: null, picked: new Set() });
    if (!brands.length) {
      try { const d = await apiFetchRaw('/api/business/subsidiaries', { h_id: filters.h_id }); if (Array.isArray(d)) setBrands(d); } catch { /* 무시 */ }
    }
  };
  const popSearch = async () => {   // 팝업 ue_retrieve
    if (!pop.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }   // PB f_msg(402)
    setLoading(true);
    try {
      const rows = await apiFetch('/api/giftset-cret/goods', { h_id: filters.h_id, s_id: pop.s_id, live: pop.live });
      if (!rows) return;
      setPop((p) => ({ ...p, rows: { rows: rows.map((r) => ({ ...r, _uid: ++uidRef.current })), args: {} }, picked: new Set() }));
      if (!rows.length) showMsg('조회된 자료가 없습니다.', 'info');   // PB f_msg(204)
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  const popFilter = useMemo(() => {   // 팝업 dw_1.ue_filter
    if (!pop) return undefined;
    const nm = pop.kwNm.trim().toUpperCase(); const id = pop.kwId.trim().toUpperCase();
    if (!nm && !id) return undefined;
    return (r) => (!nm || String(r.goods_gd_nm || '').trim().toUpperCase().includes(nm)) && (!id || String(r.goods_gd_id || '').trim().toUpperCase() === id);
  }, [pop]);
  const popPick = (r) => setPop((p) => { const s = new Set(p.picked); if (s.has(r._uid)) s.delete(r._uid); else s.add(r._uid); return { ...p, picked: s }; });
  const popOk = () => {   // 팝업 p_rtv → 부모 p_rtv.clicked 뒤처리
    const picked = (pop.rows?.rows || []).filter((r) => pop.picked.has(r._uid));
    if (!picked.length) { showMsg('연결할 상품을 고르세요.', 'warning'); return; }
    setGoods((prev) => {
      const next = [...prev];
      picked.forEach((r) => {
        const i = next.findIndex((g) => g.h_id === r.h_id && g.s_id === r.s_id && g.shop_id === r.shop_id && g.gd_id === r.goods_gd_id);
        if (i >= 0) next[i] = { ...next[i], gd_stk_gd_id: selId, stk_st: 'W', _link: true };
        else {
          next.push({ subsidiary_s_nm: r.subsidiary_s_nm, h_id: r.h_id, s_id: r.s_id, shop_id: r.shop_id, gd_id: r.goods_gd_id, gd_nm: r.goods_gd_nm,
            gd_uc: r.goods_gd_uc, gd_stk_gd_id: selId, stk_st: 'W', _link: true, _uid: ++uidRef.current });
        }
      });
      return next;
    });
    setPop(null);
  };

  const box = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '5px 10px', borderBottom: '1px solid #e5e7eb' };
  const hint = { fontSize: 12, color: '#6b7280' };
  const empty = (t) => <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>{t}</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: true, search: true, delete: true, save: true, close: true }}
          onButton={(b) => (b === 'search' ? doSearch() : b === 'new' ? doNew() : b === 'save' ? doSave() : b === 'delete' ? doDelete()
            : b === 'close' ? onClose?.() : null)}>
          <ClearableInput value={kwId} onChange={(e) => setKwId(e.target.value)} onClear={() => setKwId('')}
            placeholder="품번 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 110 }} />
          <ClearableInput value={kwNm} onChange={(e) => setKwNm(e.target.value)} onClear={() => setKwNm('')}
            placeholder="품명 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 140 }} />
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
            <input type="checkbox" checked={liveAll} onChange={(e) => setLiveAll(e.target.checked)} />전체 조회
          </label>
        </PageToolbar>
      </div>

      <div style={box}>
        <span style={hint}>[신규]로 선물세트를 더하고 물류상품명·기초수량·재고관리 기간을 넣은 뒤 [저장]합니다. ID 를 비우면 GS00001 처럼 자동으로 붙습니다.</span>
      </div>
      <div style={{ flex: '1 1 55%', minHeight: 0, overflow: 'auto' }}>
        {specs[DW_SET] && sets
          ? <PbGrid spec={specs[DW_SET]} data={sets} filter={setFilter} edit={setEdit}
              onRowClick={(r) => { setSel(r._uid); setSelGoods(null); }} selected={(r) => r._uid === sel} />
          : empty('조회 버튼을 눌러 데이터를 조회하세요.')}
      </div>

      <div style={{ ...box, borderTop: '2px solid #e5e7eb', background: '#f9fafb' }}>
        <b style={{ fontSize: 12 }}>대표 품목</b>
        <span style={{ fontSize: 12, color: '#374151' }}>{selRow ? `${selRow.gdb_nm || '(이름 없음)'} ${selId ? `(${selId})` : ''}` : '위에서 선물세트를 고르세요'}</span>
        <button type="button" className="shop-toggle-btn distribute" style={BTN} onClick={openPop}>상품 찾기</button>
        <button type="button" className="shop-toggle-btn" style={BTN} onClick={unlink}>연결 해제</button>
        <span style={hint}>이 선물세트로 팔리는 상품입니다. 연결·해제한 뒤 [저장]하세요. 상품 자체는 지워지지 않습니다.</span>
      </div>
      <div style={{ flex: '1 1 45%', minHeight: 0, overflow: 'auto' }}>
        {specs[DW_GOODS] && sets
          ? <PbGrid spec={specs[DW_GOODS]} data={goodsView} onRowClick={(r) => setSelGoods(r._uid)} selected={(r) => r._uid === selGoods} />
          : empty('')}
      </div>

      {pop && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.25)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: '#fff', borderRadius: 8, width: '86%', height: '82%', display: 'flex', flexDirection: 'column', boxShadow: '0 8px 24px rgba(0,0,0,.2)' }}>
            <div style={{ padding: '10px 14px', fontWeight: 700, borderBottom: '1px solid #e5e7eb' }}>상품 찾기 · 물류 상품명: {selRow?.gdb_nm}</div>
            <div style={box}>
              <select value={pop.s_id} onChange={(e) => setPop((p) => ({ ...p, s_id: e.target.value }))} style={{ ...INPUT_STYLE, width: 150 }}>
                <option value="">브랜드 선택</option>
                {brands.map((b) => <option key={b.s_id} value={b.s_id}>{b.s_nm || b.label || b.s_id}</option>)}
              </select>
              <div className="toolbar-radio-group">
                {[['A', '전체 상품 조회'], ['Y', '사용 상품 조회'], ['N', '중지 상품 조회']].map(([v, l]) => (
                  <label key={v}><input type="radio" name="gs_pop_live" checked={pop.live === v} onChange={() => setPop((p) => ({ ...p, live: v }))} /><span>{l}</span></label>
                ))}
              </div>
              <button type="button" className="shop-toggle-btn distribute" style={BTN} onClick={popSearch}>조회</button>
              <ClearableInput value={pop.kwNm} onChange={(e) => setPop((p) => ({ ...p, kwNm: e.target.value }))} onClear={() => setPop((p) => ({ ...p, kwNm: '' }))}
                placeholder="상품명 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 140 }} />
              <ClearableInput value={pop.kwId} onChange={(e) => setPop((p) => ({ ...p, kwId: e.target.value }))} onClear={() => setPop((p) => ({ ...p, kwId: '' }))}
                placeholder="ID 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 110 }} />
              <span style={hint}>줄을 눌러 여러 개 고른 뒤 [선택]을 누르세요. ({pop.picked.size}개 고름)</span>
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
              {specs[DW_POP] && pop.rows
                ? <PbGrid spec={specs[DW_POP]} data={pop.rows} filter={popFilter} onRowClick={popPick} selected={(r) => pop.picked.has(r._uid)} />
                : empty('브랜드를 고르고 [조회]를 누르세요.')}
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', padding: 10, borderTop: '1px solid #e5e7eb' }}>
              <button type="button" className="shop-toggle-btn" style={BTN} onClick={() => setPop(null)}>닫기</button>
              <button type="button" className="shop-toggle-btn distribute" style={BTN} onClick={popOk}>선택</button>
            </div>
          </div>
        </div>
      )}

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default GiftsetStockCret;
