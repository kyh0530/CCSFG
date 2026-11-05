/**
 * ShopMoneyRtv – 시재금 현황 (경영관리 > 시재금 현황)  [CCSFG 2026-10-22]
 * PB 원본: w_shop_money_rtv (ccBussiness_Etc.pbl) / 메뉴 m_shop_money_rtv
 * API: backend/business/shop_money_rtv_router.py (/api/shop-money/flow · /now · /keep) · 양식 배치 /api/pbdw/specs
 *
 * 탭 '현금흐름'      기간(PB ddlb_term, 기본 이번 달 1일 ~ 어제) + 일자별·합계 라디오 → PbGrid. PB 처럼 라디오를 바꾸면 표가 비워진다.
 * 탭 '시재금 현황'   PB 는 끝 날짜 칸을 숨기고 시작일 하루만 본다 → 일자 하나.
 * 탭 '시재금 보유액' 매장별 시재금 보유액 — 표에서 고쳐 [저장] (2026-10-23). PB ue_save 권한: ccu_st A·P 또는 dpte_admin_yn Y(CC 계정 포함)만 [저장] 버튼.
 *                    PB d_shop_money_cret: 순서 sort_no·매장명, No 칸 = 줄 번호(새 줄 '+', 고친 줄 '*')
 * '매장정보 검색'(PB sle_memo): 현금흐름·시재금 현황에서 매장 메모에 그 글자가 든 줄만 (화면에서 거름, PB ue_filter)
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import DateRangePicker, { SingleDatePicker } from './DateRangePicker';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import DataGrid from './DataGrid';
import ConfirmDialog from './ConfirmDialog';
import { isCcUser } from './ccUser';
import { pbTermPresets, firstOfMonth, ymd, relDate } from './pbTerm';

const FLOW = [
  { k: 'day', label: '일자별', dw: 'd_shop_money_rtv_type1' },
  { k: 'sum', label: '합계', dw: 'd_shop_money_rtv_type2' },
];
const DW_NOW = 'd_shop_money_rtv';
const DW_KEEP = 'd_shop_money_cret';
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);   // PB ddlb_term
const KEEP_COLUMNS = [
  { key: '_no', label: 'No', width: 45, align: 'center', noSum: true },
  { key: 'shop_id', label: '매장 ID', width: 70, align: 'center' },
  { key: 'shop_nm', label: '매장명', width: 140 },
  { key: 'shop_bs_amt', label: '시재금 보유액', width: 120, align: 'right', type: 'num', editable: true },
];
const TABS = [{ k: 'flow', label: '현금흐름' }, { k: 'now', label: '시재금 현황' }, { k: 'keep', label: '시재금 보유액' }];

const ShopMoneyRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [tab, setTab] = useState('flow');
  const [flow, setFlow] = useState('day');
  // PB em_fm = 이번 달 1일, em_to = 어제
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: ymd(relDate(new Date(), -1)) }));
  const [memo, setMemo] = useState('');
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({ flow: null, now: null, keep: null });
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  // 탭3 시재금 보유액 — 고칠 수 있는 표
  const [keepRows, setKeepRows] = useState([]);
  const [keepSearched, setKeepSearched] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const uidRef = useRef(0);
  const keepRef = useRef(keepRows); keepRef.current = keepRows;
  // PB ue_save: sct.ccu_st 'A'·'P' 또는 dpte_admin_yn 'Y' (서버도 같은 검사)
  const canSaveKeep = isCcUser(user) || ['A', 'P'].includes(user?.ccu_st) || user?.dpte_admin_yn === 'Y';

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: [...FLOW.map((x) => x.dw), DW_NOW, DW_KEEP].join(',') }).then((d) => d && setSpecs(d))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const pickFlow = (k) => { if (k !== flow) { setFlow(k); setRes((p) => ({ ...p, flow: null })); } };

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (tab === 'flow' && dates.fromDate > dates.toDate) { showMsg('시작일이 종료일보다 늦습니다.', 'warning'); return; }
    setLoading(true);
    try {
      const base = { h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL' };
      let d;
      if (tab === 'flow') d = await apiFetch('/api/shop-money/flow', { ...base, fm_dt: dates.fromDate, to_dt: dates.toDate, kind: flow });
      else if (tab === 'now') d = await apiFetch('/api/shop-money/now', { ...base, fm_dt: dates.fromDate });
      else d = await apiFetch('/api/shop-money/keep', { ...base, b_id: filters.b_id || '' });
      if (d && tab === 'keep') setKeepFrom(d.rows);
      if (d) {
        setRes((p) => ({ ...p, [tab]: d }));
        if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info');   // PB f_msg(204)
      }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const setKeepFrom = (rows) => {
    const sorted = [...(rows || [])].sort((a, b) => (Number(a.sort_no) || 0) - (Number(b.sort_no) || 0)
      || String(a.shop_nm || '').localeCompare(String(b.shop_nm || '')));   // PB sort="sort_no A shop_nm A"
    setKeepRows(sorted.map((r, i) => ({ ...r, _no: String(i + 1), _uid: ++uidRef.current })));
    setKeepSearched(true);
  };
  const onKeepChange = useCallback((idx, key, value) => {
    const t = keepRef.current[idx];
    if (!t || t[key] === value) return;
    const n = Number(String(value ?? '').replace(/,/g, ''));
    const v = String(value ?? '').trim() === '' ? null : Number.isNaN(n) ? value : n;
    setKeepRows((p) => p.map((r, i) => (r._uid === t._uid ? { ...r, [key]: v, _dirty: true, _no: `*${i + 1}` } : r)));
  }, []);
  const doSave = () => {
    if (tab !== 'keep') return;
    const dirty = keepRows.filter((r) => r._dirty);
    if (!dirty.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    setConfirmDlg({
      show: true, message: `${dirty.length}건을 저장하시겠습니까?`,   // PB f_msg(206)
      onOk: async () => {
        setConfirmDlg((p) => ({ ...p, show: false })); setLoading(true);
        try {
          const rows = dirty.map((r) => ({ s_id: r.s_id, shop_id: r.shop_id, shop_nm: r.shop_nm, shop_bs_amt: r.shop_bs_amt }));
          const d = await apiFetchRaw('/api/shop-money/keep/save', null, { method: 'POST', body: JSON.stringify({ h_id: filters.h_id, rows }) });
          showMsg(`저장했습니다. (${d?.updated ?? 0}건)`, 'success');
          const again = await apiFetchRaw('/api/shop-money/keep', { h_id: filters.h_id, s_id: filters.s_id || '', b_id: filters.b_id || '', shop_id: filters.shop_id || 'ALL' });
          if (again) setKeepFrom(again.rows);
        } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
      },
    });
  };

  // PB ue_filter: shop_memo LIKE '%검색어%' (PB 는 입력을 대문자로 받음 → 대소문자 구분 없이)
  const kw = memo.trim().toUpperCase();
  const memoFilter = useCallback((r) => String(r.shop_memo ?? '').toUpperCase().includes(kw), [kw]);
  const dw = tab === 'flow' ? FLOW.find((x) => x.k === flow)?.dw : tab === 'now' ? DW_NOW : DW_KEEP;
  const spec = specs[dw];
  const canMemo = tab !== 'keep' && spec?.columns?.some((c) => c.name === 'shop_memo');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: false, save: tab === 'keep' && canSaveKeep, close: true }}
          onButton={(k) => (k === 'search' ? doSearch() : k === 'save' ? doSave() : k === 'close' ? onClose?.() : null)}>
          {tab === 'flow' && (
            <>
              <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
              <div className="toolbar-radio-group">
                {FLOW.map((x) => (
                  <label key={x.k}>
                    <input type="radio" name="money_flow" checked={flow === x.k} onChange={() => pickFlow(x.k)} />
                    <span>{x.label}</span>
                  </label>
                ))}
              </div>
            </>
          )}
          {tab === 'now' && (
            <>
              <span className="filter-label">일자</span>
              <SingleDatePicker value={dates.fromDate} onChange={(v) => setDates((p) => ({ ...p, fromDate: v }))} />
            </>
          )}
          {tab !== 'keep' && (
            <ClearableInput value={memo} onChange={(e) => setMemo(e.target.value)} onClear={() => setMemo('')}
              placeholder="매장정보 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 130 }} />
          )}
        </PageToolbar>
      </div>

      <div className="tab-header">
        {TABS.map((t) => (
          <button key={t.k} type="button" className={`tab-btn ${tab === t.k ? 'active' : ''}`} onClick={() => setTab(t.k)}>{t.label}</button>
        ))}
      </div>
      {tab === 'flow' && <div style={{ fontSize: 12, color: '#2563eb', padding: '4px 10px' }}>※매장등록에 업종 정보가 등록 되어 있는 매장만 조회됩니다.</div>}
      {tab === 'now' && (
        <div style={{ fontSize: 12, color: '#2563eb', padding: '4px 10px', display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <span>※매장별 시재금액을 파악합니다. POS 운영시 자동으로 산출합니다.</span>
          <span>본사입금전달: 입출금내역 INFO → CASH_OUT_1, _2</span>
          <span>업장간이동시재: 입출금내역 INFO → Between_Dept</span>
          <span>본사시재지원: 입출금내역 INFO → CASH_IN_SHOP</span>
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {tab === 'keep' ? (
          <DataGrid menuId="m_shop_money_rtv" gridId="dw_3" columns={canSaveKeep ? KEEP_COLUMNS : KEEP_COLUMNS.map((c) => ({ ...c, editable: false }))}
            data={keepRows} onCellChange={onKeepChange} cancelField="_none" excelName="export"
            emptyMessage={keepSearched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
        ) : spec ? <PbGrid spec={spec} data={res[tab]} filter={canMemo && kw ? memoFilter : undefined} /> : null}
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg((p) => ({ ...p, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default ShopMoneyRtv;
