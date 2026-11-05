/**
 * GiftsetStockRtv – 선물세트 재고분석 (재고관리HQ > 선물세트 재고분석)  [CCSFG 2026-10-28]
 * PB 원본: w_hq_goods_bom_giftset_rtv (cchqstock.pbl) / 메뉴 m_hq_goods_bom_giftset_cret
 * API: backend/stock/giftset_stock_rtv_router.py (/api/giftset-stock/list · /sales) · 양식 배치 /api/pbdw/specs
 *
 * 탭 (PB 에서 보이는 3개) — 본사만 필수(PB f_msg 403), '전체 조회' 체크 = 사용 안 함 선물세트도(PB cbx_1)
 *  - 실시간 재고조회: 선물세트별 기초·판매·남은 수량 (d_goods_bom_giftset_rtv)
 *  - 판매수량 조회: 왼쪽 선물세트를 고르면 오른쪽에 매장·상품별 판매(재고관리 시작일~오늘) — PB rowfocuschanged, 조회 뒤 첫 줄 자동
 *    품번·품명 검색: PB 거르기는 이 표에 없는 칸(gd_nm·gdmr_id·trd_id·stk_st)을 써서 PB 에서도 걸러지지 않았다 →
 *    PB 탭 1 주석의 대응(품명 = gdb_nm, 품번 = gd_id)대로 동작하게 함. 분류·거래처 거르기는 대응 칸이 없어 뺌
 *  - 기간별 판매조회: 기간(처음 이번 달 1일~오늘, PB em_fm·em_to) + 고른 선물세트의 일자·매장·상품별 판매,
 *    위쪽 브랜드·매장으로 오른쪽 표를 거름(PB dw_3_shop 필터)
 *  - 조회 전용 (PB 탭 1 저장 코드는 없는 하위 표를 가리켜 PB 에서도 동작하지 않음)
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import DateRangePicker from './DateRangePicker';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { pbTermPresets, firstOfMonth, todayStr } from './pbTerm';

const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthB', 'lastMonthB']);   // PB tabpage_3 ddlb_term
const TABS = [
  { k: 'stock', label: '실시간 재고조회' },
  { k: 'sales', label: '판매수량 조회', sub: 'd_goods_bom_giftset_bsn_gd_rtv' },
  { k: 'term', label: '기간별 판매조회', sub: 'd_goods_bom_giftset_bsn_gd_term_rtv' },
];
const LIST_DW = 'd_goods_bom_giftset_rtv';

const GiftsetStockRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [tab, setTab] = useState('stock');
  const [liveAll, setLiveAll] = useState(false);                     // cbx_1 전체 조회
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));
  const [gdId, setGdId] = useState('');                               // sle_gd_id2 품번 검색
  const [gdNm, setGdNm] = useState('');                               // sle_gd_nm2 품명 검색
  const [specs, setSpecs] = useState({});
  const [list, setList] = useState(null);
  const [sel, setSel] = useState(null);                               // 고른 선물세트 gd_id
  const [sub, setSub] = useState({});                                 // { sales, term }
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const subCtrl = useRef(null);
  useEffect(() => () => subCtrl.current?.abort(), []);

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: [LIST_DW, ...TABS.filter((t) => t.sub).map((t) => t.sub)].join(',') })
      .then((d) => d && setSpecs(d)).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const loadSub = async (t, id) => {   // PB dw_2_1·dw_3_1.ue_retrieve
    if (!id || (t !== 'sales' && t !== 'term')) return;
    subCtrl.current?.abort();
    const ctrl = new AbortController(); subCtrl.current = ctrl;
    const p = { h_id: filters.h_id, gd_id: id };
    if (t === 'term') Object.assign(p, { fm_dt: dates.fromDate, to_dt: dates.toDate });
    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/giftset-stock/sales', p, { signal: ctrl.signal });
      if (d) setSub((s) => ({ ...s, [t]: d }));
    } catch (e) {
      if (e?.name !== 'AbortError') showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally { if (subCtrl.current === ctrl) setLoading(false); }
  };

  const listFilter = useMemo(() => {   // 품번(같은 값)·품명(포함) — 판매수량 조회 탭
    const id = gdId.trim().toUpperCase(); const nm = gdNm.trim().toUpperCase();
    if (tab !== 'sales' || (!id && !nm)) return undefined;
    return (r) => (!id || String(r.gd_id || '').trim().toUpperCase() === id) && (!nm || String(r.gdb_nm || '').toUpperCase().includes(nm));
  }, [tab, gdId, gdNm]);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }   // PB f_msg(403)
    if (tab === 'term' && dates.fromDate > dates.toDate) { showMsg('시작일이 종료일보다 늦습니다.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/giftset-stock/list', { h_id: filters.h_id, live_all: liveAll });
      if (!d) return;
      setList(d); setSub({});
      if (!d.rows?.length) { setSel(null); showMsg('조회된 자료가 없습니다.', 'info'); return; }
      const keep = d.rows.find((r) => r.gd_id === sel) || d.rows.find((r) => !listFilter || listFilter(r)) || d.rows[0];
      setSel(keep.gd_id);
      if (tab !== 'stock') await loadSub(tab, keep.gd_id);   // PB: 조회 뒤 첫 줄 rowfocuschanged
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally { setLoading(false); }
  };

  const pick = (r) => { setSel(r.gd_id); loadSub(tab, r.gd_id); };
  const changeTab = (k) => { setTab(k); if (k !== 'stock' && sel && !sub[k]) loadSub(k, sel); };

  const termFilter = useMemo(() => {   // PB dw_3_1 필터 — dw_3_shop 의 브랜드·매장
    const s = filters.s_id; const sh = filters.shop_id;
    if ((!s || s === 'ALL') && (!sh || sh === 'ALL')) return undefined;
    return (r) => (!s || s === 'ALL' || r.s_id === s) && (!sh || sh === 'ALL' || r.shop_id === sh);
  }, [filters.s_id, filters.shop_id]);

  const cur = TABS.find((t) => t.k === tab);
  const selName = list?.rows?.find((r) => r.gd_id === sel)?.gdb_nm || '';
  const box = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '5px 10px', borderBottom: '1px solid #e5e7eb' };
  const hint = { fontSize: 12, color: '#6b7280' };
  const empty = (t) => <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>{t}</div>;
  const listGrid = specs[LIST_DW] && list
    ? <PbGrid spec={specs[LIST_DW]} data={list} filter={listFilter}
        onRowClick={tab === 'stock' ? undefined : pick} selected={tab === 'stock' ? undefined : (r) => r.gd_id === sel} />
    : empty('조회 버튼을 눌러 데이터를 조회하세요.');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: false, save: false, close: true }}
          onButton={(b) => (b === 'search' ? doSearch() : b === 'close' ? onClose?.() : null)}>
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
            <input type="checkbox" checked={liveAll} onChange={(e) => setLiveAll(e.target.checked)} />전체 조회
          </label>
          {tab === 'term' && <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />}
        </PageToolbar>
      </div>

      <div className="tab-header">
        {TABS.map((t) => (
          <button key={t.k} type="button" className={`tab-btn ${tab === t.k ? 'active' : ''}`} onClick={() => changeTab(t.k)}>{t.label}</button>
        ))}
      </div>

      <div style={box}>
        {tab === 'stock' && <span style={hint}>남은수량 = 기초수량 − 판매수량(전일까지 합계 + 금일 합계). '전체 조회'를 켜면 사용하지 않는 선물세트도 봅니다.</span>}
        {tab === 'sales' && (
          <>
            <ClearableInput value={gdId} onChange={(e) => setGdId(e.target.value)} onClear={() => setGdId('')}
              placeholder="품번 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 110 }} />
            <ClearableInput value={gdNm} onChange={(e) => setGdNm(e.target.value)} onClear={() => setGdNm('')}
              placeholder="품명 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 140 }} />
            <span style={hint}>왼쪽 선물세트를 누르면 오른쪽에 매장·상품별 판매수량(재고관리 시작일 ~ 오늘)이 나옵니다.</span>
          </>
        )}
        {tab === 'term' && <span style={hint}>기간을 고르고 [조회] 뒤 왼쪽 선물세트를 누릅니다. 위쪽 브랜드·매장을 고르면 오른쪽 표를 그 매장만 봅니다.</span>}
      </div>

      {tab === 'stock' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>{listGrid}</div>
      ) : (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
          <div style={{ flex: '0 0 44%', minWidth: 0, overflow: 'auto', borderRight: '1px solid #e5e7eb' }}>{listGrid}</div>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '4px 10px', fontSize: 12, fontWeight: 700, color: '#374151', borderBottom: '1px solid #eef0f4' }}>
              {sel ? `${selName || sel} (${sel})` : '선물세트를 고르세요'}{tab === 'term' && sub.term ? ` · ${sub.term.args?.fm_dt} ~ ${sub.term.args?.to_dt}` : ''}
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
              {specs[cur.sub] && sub[tab]
                ? <PbGrid spec={specs[cur.sub]} data={sub[tab]} filter={tab === 'term' ? termFilter : undefined} />
                : empty('왼쪽 선물세트를 누르면 판매 내역이 나옵니다.')}
            </div>
          </div>
        </div>
      )}

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default GiftsetStockRtv;
