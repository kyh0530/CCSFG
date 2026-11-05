/**
 * ShopAssetCret – 매장 자산 등록 (환경관리 > 매장 자산 등록)  [CCSFG 2026-10-29]
 * PB 원본: w_shop_asset_cret (ccshop.pbl) / 메뉴 m_shop_asset_cret — 보이는 탭 2개 (지사 등록 탭은 PB 숨김)
 * API: backend/master_data/shop_asset_cret_router.py (/api/shop-asset/shops · /list · /base · /save · /base/save) · 양식 배치 /api/pbdw/specs
 *
 *  - 매장 자산 등록: 왼쪽 매장(브랜드의 사용 중 매장, 매장 '전체'면 '전체 조회' 줄)을 누르면 오른쪽 자산을 그 매장으로 거름(PB dw_shop_sel.ue_filter)
 *    '전체조회'(처음 켜짐) 끄면 사용 중만, ID·자산명·별칭 검색(같은 값만 — PB)
 *    [신규]: 매장 필수 → 먼저 기본자산 중 그 매장에 없는 것을 채움(PB ue_base_cret), 채운 게 없으면 빈 줄
 *    [삭제]: 관리자·대리점·본사 또는 매장관리자만(PB), 확인 후 바로
 *  - 기본자산 등록: 모든 매장에 넣을 기본 자산 목록(COMMON 'ASSET') — 신규·저장·삭제 모두 위 권한만
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { isCcUser } from './ccUser';

const DW_SHOP = 'd_shop_select_rtv';
const DW_ASSET = 'd_shop_asset_cret';
const DW_BASE = 'd_common_cret_asset';
// 칸 한도 = SHOP_ASSET / COMMON varchar 바이트 (sys.columns)
const ASSET_EDIT = { sat_id: { maxBytes: 10, when: (r) => !!r._new }, sat_nm: { maxBytes: 100 }, sat_qty: { num: true }, sat_amt: { num: true },
  sat_ab_nm: { maxBytes: 100 }, live_yn: { check: true }, if_id: { maxBytes: 20 }, sort_no: { num: true }, memo: { maxBytes: 200 }, info: { maxBytes: 200 } };
const BASE_EDIT = { cmn_id: { maxBytes: 20, when: (r) => !!r._new }, cmn_nm: { maxBytes: 50 }, memo: { maxBytes: 200 }, sort_no: { num: true },
  live_yn: { check: true }, info: { maxBytes: 200 } };
const A_KEYS = ['s_id', 'shop_id', ...Object.keys(ASSET_EDIT)];
const B_KEYS = Object.keys(BASE_EDIT);
const TABS = [{ k: 'asset', label: '매장 자산 등록' }, { k: 'base', label: '기본자산 등록' }];
const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });

const ShopAssetCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const admin = isCcUser(user) || ['A', 'P', 'H'].includes(user?.ccu_st) || String(user?.shop_admin_yn || 'N').toUpperCase() === 'Y';
  const [tab, setTab] = useState('asset');
  const [liveAll, setLiveAll] = useState(true);   // cbx_live (PB 처음 켜짐)
  const [kwId, setKwId] = useState('');           // sle_2 ID 검색
  const [kwNm, setKwNm] = useState('');           // sle_3 자산명 검색
  const [kwAb, setKwAb] = useState('');           // sle_4 별칭 검색
  const [specs, setSpecs] = useState({});
  const [shops, setShops] = useState(null);
  const [selShop, setSelShop] = useState(null);   // 고른 매장 행
  const [assets, setAssets] = useState(null);
  const [base, setBase] = useState(null);
  const [aDels, setADels] = useState([]);
  const [bDels, setBDels] = useState([]);
  const [selRow, setSelRow] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const uidRef = useRef(0);
  const tagRows = (d) => (d ? { ...d, rows: (Array.isArray(d) ? d : d.rows || []).map((r) => ({ ...r, _uid: ++uidRef.current })) } : d);

  const loadAsset = async () => {
    const [sh, as] = await Promise.all([
      filters.s_id ? apiFetchRaw('/api/shop-asset/shops', { h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id || '', shop_id: filters.shop_id || 'ALL' }) : Promise.resolve([]),
      apiFetchRaw('/api/shop-asset/list', { h_id: filters.h_id }),
    ]);
    const shopRows = { rows: (sh || []).map((r) => ({ ...r, _uid: ++uidRef.current })), args: {} };
    setShops(shopRows); setSelShop(shopRows.rows[0] || null);
    setAssets(tagRows(as)); setADels([]); setSelRow(null);
  };
  const loadBase = async () => {
    const d = await apiFetch('/api/shop-asset/base', { h_id: filters.h_id });
    if (d) { setBase(tagRows(d)); setBDels([]); setSelRow(null); }
    return d;
  };
  const runSearch = async (t = tab) => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try { if (t === 'asset') await loadAsset(); else await loadBase(); }
    catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  useEffect(() => {   // PB selectionchanged(tabpage_1) — 처음 조회
    apiFetchRaw('/api/pbdw/specs', { dws: [DW_SHOP, DW_ASSET, DW_BASE].join(',') })
      .then((d) => d && setSpecs(d)).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
    if (filters.h_id) runSearch('asset');
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const cur = tab === 'asset' ? assets : base;
  const setCur = tab === 'asset' ? setAssets : setBase;
  const dels = tab === 'asset' ? aDels : bDels;
  const dirty = (d = cur) => (d?.rows || []).filter((r) => r._new || r._dirty);
  const doSearch = () => {
    if (dirty().length || dels.length) {
      setConfirmDlg({ show: true, type: 'warning', message: '저장하지 않은 줄이 있습니다. 다시 조회하면 사라집니다. 조회하시겠습니까?',
        onOk: () => { closeConfirm(); runSearch(); } });
      return;
    }
    runSearch();
  };
  const changeTab = (k) => { setTab(k); setSelRow(null); if (k === 'base' && !base && filters.h_id) runSearch('base'); };

  const onEdit = useCallback((row, key, v) => {
    setCur((p) => (p ? { ...p, rows: p.rows.map((r) => (r._uid === row._uid ? { ...r, [key]: ['sat_id', 'cmn_id'].includes(key) ? String(v).toUpperCase() : v, _dirty: true } : r)) } : p));
  }, [setCur]);
  const edit = useMemo(() => ({ onChange: onEdit, cols: tab === 'asset' ? ASSET_EDIT : BASE_EDIT }), [onEdit, tab]);

  const assetFilter = useMemo(() => {   // PB dw_shop_sel.ue_filter + dw_1.ue_filter
    const sh = selShop?.shop_id;
    return (r) => (r._new || !sh || sh === 'ALL' || r.shop_id === sh) && (liveAll || r.live_yn === 'Y')
      && (!kwId || r.sat_id === kwId) && (!kwNm || r.sat_nm === kwNm) && (!kwAb || r.sat_ab_nm === kwAb);
  }, [selShop, liveAll, kwId, kwNm, kwAb]);

  const doNew = async () => {   // PB ue_new
    if (tab === 'base') {
      if (!admin) { showMsg('권한이 없습니다.', 'warning'); return; }   // PB 문구
      if (!base) { showMsg('먼저 조회하세요.', 'warning'); return; }
      const n = { h_id: filters.h_id, s_id: 'ALL', shop_id: 'ALL', cmnm_id: 'ASSET', cmnp_id: '', sys_yn: 'Y', live_yn: 'Y', _new: true, _uid: ++uidRef.current };
      setBase((p) => ({ ...p, rows: [...p.rows, n] })); setSelRow(n._uid);
      return;
    }
    if (!assets) { showMsg('먼저 조회하세요.', 'warning'); return; }
    if (!selShop || selShop.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }   // PB 문구
    // PB ue_base_cret — 기본자산 중 그 매장에 없는 것을 먼저 채운다
    let b = base;
    if (!b) { setLoading(true); try { b = await loadBase(); } catch { b = null; } finally { setLoading(false); } }
    const have = new Set(assets.rows.filter((r) => r.shop_id === selShop.shop_id && r.s_id === selShop.s_id).map((r) => r.sat_id));
    const fill = (b?.rows || []).filter((x) => !have.has(x.cmn_id)).map((x) => ({ h_id: filters.h_id, s_id: selShop.s_id, shop_id: selShop.shop_id,
      shop_shop_nm: selShop.shop_nm, sat_id: x.cmn_id, sat_nm: x.cmn_nm, memo: x.memo, sort_no: x.sort_no, sat_qty: 0, sat_amt: 0, live_yn: 'Y',
      info: '기본자산', _new: true, _uid: ++uidRef.current }));
    if (fill.length) {
      setAssets((p) => ({ ...p, rows: [...p.rows, ...fill] }));
      showMsg(`기본자산 ${fill.length}건을 이 매장에 채웠습니다. 수량·금액을 넣고 [저장]하세요.`, 'info');
      return;
    }
    const n = { h_id: filters.h_id, s_id: selShop.s_id, shop_id: selShop.shop_id, shop_shop_nm: selShop.shop_nm, sat_qty: 0, sat_amt: 0, live_yn: 'Y',
      _new: true, _uid: ++uidRef.current };
    setAssets((p) => ({ ...p, rows: [...p.rows, n] })); setSelRow(n._uid);
  };

  const send = async (extra = []) => {
    const rowsAll = cur.rows;
    const keys = tab === 'asset' ? A_KEYS : B_KEYS;
    const rows = dirty().map((r) => ({ _line: rowsAll.indexOf(r) + 1, _new: !!r._new, ...Object.fromEntries(keys.map((k) => [k, r[k] ?? null])) }));
    return tab === 'asset'
      ? post('/api/shop-asset/save', { h_id: filters.h_id, rows, deletes: [...aDels, ...extra] })
      : post('/api/shop-asset/base/save', { h_id: filters.h_id, rows, deletes: [...bDels, ...extra] });
  };
  const doSave = () => {
    if (!cur) { showMsg('먼저 조회하세요.', 'warning'); return; }
    if (tab === 'base' && !admin) { showMsg('권한이 없습니다.', 'warning'); return; }   // PB 문구
    const n = dirty().length + dels.length;
    if (!n) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    setConfirmDlg({ show: true, message: `${n}건을 저장하시겠습니까?`, onOk: async () => {   // PB f_msg(206)
      closeConfirm(); setLoading(true);
      try {
        const d = await send();
        showMsg(`저장했습니다. (추가 ${d?.inserted ?? 0} · 수정 ${d?.updated ?? 0} · 삭제 ${d?.deleted ?? 0}건)`, 'success');   // PB f_msg(205)
        const keep = selShop?.shop_id;
        if (tab === 'asset') { const as = await apiFetchRaw('/api/shop-asset/list', { h_id: filters.h_id }); setAssets(tagRows(as)); setADels([]);
          setSelShop((p) => (p && p.shop_id === keep ? p : p)); } else await loadBase();
      } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
    } });
  };
  const doDelete = () => {   // PB ue_delete
    if (!admin) { showMsg('권한이 없습니다.', 'warning'); return; }   // PB 문구
    const r = cur?.rows.find((x) => x._uid === selRow);
    if (!r) { showMsg('선택된 항목이 없습니다.', 'warning'); return; }
    if (r._new) { setCur((p) => ({ ...p, rows: p.rows.filter((x) => x._uid !== r._uid) })); setSelRow(null); return; }
    setConfirmDlg({ show: true, type: 'error', message: `${r.sat_nm || r.cmn_nm || ''} 을(를) 삭제하시겠습니까?`, onOk: async () => {   // PB f_msg(104)
      closeConfirm(); setLoading(true);
      try {
        setCur((p) => ({ ...p, rows: p.rows.filter((x) => x._uid !== r._uid) }));
        const d = await send([tab === 'asset' ? { s_id: r.s_id, shop_id: r.shop_id, sat_id: r.sat_id } : r.cmn_id]);
        showMsg(`삭제했습니다. (${d?.deleted ?? 0}건)`, 'success');
        if (tab === 'asset') { const as = await apiFetchRaw('/api/shop-asset/list', { h_id: filters.h_id }); setAssets(tagRows(as)); setADels([]); } else await loadBase();
      } catch (e) { showMsg('삭제 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
    } });
  };

  const box = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '5px 10px', borderBottom: '1px solid #e5e7eb' };
  const empty = (t) => <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>{t}</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: true, search: true, delete: true, save: true, close: true }}
          onButton={(b) => (b === 'search' ? doSearch() : b === 'new' ? doNew() : b === 'save' ? doSave() : b === 'delete' ? doDelete()
            : b === 'close' ? onClose?.() : null)}>
          {tab === 'asset' && (
            <>
              <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
                <input type="checkbox" checked={liveAll} onChange={(e) => setLiveAll(e.target.checked)} />전체조회
              </label>
              <ClearableInput value={kwId} onChange={(e) => setKwId(e.target.value)} onClear={() => setKwId('')} placeholder="ID 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 90 }} />
              <ClearableInput value={kwNm} onChange={(e) => setKwNm(e.target.value)} onClear={() => setKwNm('')} placeholder="자산명 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 110 }} />
              <ClearableInput value={kwAb} onChange={(e) => setKwAb(e.target.value)} onClear={() => setKwAb('')} placeholder="별칭 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 110 }} />
            </>
          )}
        </PageToolbar>
      </div>

      <div className="tab-header">
        {TABS.map((t) => (<button key={t.k} type="button" className={`tab-btn ${tab === t.k ? 'active' : ''}`} onClick={() => changeTab(t.k)}>{t.label}</button>))}
      </div>

      {tab === 'asset' ? (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
          <div style={{ flex: '0 0 260px', minWidth: 0, overflow: 'auto', borderRight: '1px solid #e5e7eb' }}>
            {specs[DW_SHOP] && shops
              ? <PbGrid spec={specs[DW_SHOP]} data={shops} onRowClick={(r) => { setSelShop(r); setSelRow(null); }} selected={(r) => r._uid === selShop?._uid} />
              : empty(filters.s_id ? '' : '브랜드를 고르고 조회하면 매장이 나옵니다.')}
          </div>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            <div style={{ ...box, fontSize: 12, color: '#6b7280' }}>
              {selShop && selShop.shop_id !== 'ALL' ? <b style={{ color: '#374151' }}>{selShop.shop_nm}</b> : <b style={{ color: '#374151' }}>전체 매장</b>}
              <span>[신규]를 누르면 기본자산 중 이 매장에 없는 것이 먼저 채워집니다. 수량·금액을 넣고 [저장]하세요.</span>
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
              {specs[DW_ASSET] && assets
                ? <PbGrid spec={specs[DW_ASSET]} data={assets} filter={assetFilter} edit={edit} onRowClick={(r) => setSelRow(r._uid)} selected={(r) => r._uid === selRow} />
                : empty('조회 버튼을 눌러 주세요.')}
            </div>
          </div>
        </div>
      ) : (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <div style={{ ...box, fontSize: 12, color: '#6b7280' }}>모든 매장에 넣을 기본 자산 목록입니다. {admin ? '' : '(관리자·대리점·본사·매장관리자만 고칠 수 있습니다)'}</div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
            {specs[DW_BASE] && base
              ? <PbGrid spec={specs[DW_BASE]} data={base} edit={admin ? edit : undefined} onRowClick={(r) => setSelRow(r._uid)} selected={(r) => r._uid === selRow} />
              : empty('조회 버튼을 눌러 주세요.')}
          </div>
        </div>
      )}

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default ShopAssetCret;
