/**
 * SuwRtvTerm – 직원별 근태조회 (근태관리 > 직원별 근태조회)   [2026-12-17 신화푸드 회신 — 전에는 webCC 근무일지를 열었음]
 * PB 원본: w_suw_rtv_term / 메뉴 m_suw_rtv_term. API: /api/suw-rtv/susers · term · term/save · shop-sum (backend/suser_work/suw_rtv_pb_router.py)
 *  - 탭1 '직원별 내역': 왼쪽 직원을 누르면 그 직원의 하루하루(d_suw_rtv_suser_term). 기록이 없는 날은 '미등록' 줄이 저절로 더해짐(노란 줄, PB ue_insert)
 *    근태 관리자만 근태코드·이동 매장·메모·상태를 고치고 [저장] — 저절로 더해진 줄도 함께 저장됨(PB)
 *  - 탭2 '매장별 합산 내역': 매장별 근무 인원·시간 합계(d_suw_rtv_shop_sum), 매장 '전체' 가능
 *  - 다른 해는 한 번에 조회할 수 없음(PB)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { pbTermPresets, firstOfMonth, todayStr } from './pbTerm';

const DW = 'd_suw_rtv_suser_term';
const DW_SUM = 'd_suw_rtv_shop_sum';
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);
const ABS_ST = [['W', '출근'], ['N', '퇴근'], ['H', '휴무'], ['Y', '결근'], ['Q', '미등']].map(([value, label]) => ({ value, label }));
const SUSER_COLS = [
  { key: 'suser_nm', label: '이름', width: 85 },
  { key: 'live_yn', label: '근무', width: 45, align: 'center', type: 'checkbox' },
  { key: 'suser_id', label: 'ID', width: 70 },
  { key: 'sort_no', label: '순서', width: 45, align: 'right' },
  { key: 'emp_nm', label: '근태분류', width: 75 },
];

const SuwRtvTerm = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));
  const [tab, setTab] = useState(1);
  const [specs, setSpecs] = useState({});
  const [susers, setSusers] = useState(null);
  const [sel, setSel] = useState(null);
  const [term, setTerm] = useState(null);
  const [sum, setSum] = useState(null);
  const [loading, setLoading] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const uidRef = useRef(0);
  const termCtrl = useRef(null);
  useEffect(() => () => termCtrl.current?.abort(), []);

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: `${DW},${DW_SUM}` }).then((d) => d && setSpecs(d)).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);
  /* 매장이 바뀌면 직원 목록을 비움 (PB itemchanged) */
  useEffect(() => { termCtrl.current?.abort(); setSusers(null); setSel(null); setTerm(null); setSum(null); }, [filters.h_id, filters.s_id, filters.shop_id]);

  const scope = () => ({ h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL' });
  const edited = () => (term?.rows || []).some((r) => r.chg?.length);

  const loadTerm = async (s) => {
    termCtrl.current?.abort();
    const c = new AbortController(); termCtrl.current = c;
    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/suw-rtv/term', { ...scope(), suser_id: s.suser_id, fm_dt: dates.fromDate, to_dt: dates.toDate }, { signal: c.signal });
      if (d) setTerm({ ...d, rows: (d.rows || []).map((r) => ({ ...r, _uid: ++uidRef.current })) });
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };
  const guarded = (fn) => {
    if (!edited()) { fn(); return; }
    setConfirmDlg({ show: true, type: 'warning', message: '저장하지 않은 줄이 있습니다. 계속하면 사라집니다. 계속하시겠습니까?', onOk: () => { closeConfirm(); fn(); } });
  };
  const pick = (s) => guarded(() => { setSel(s); setTerm(null); loadTerm(s); });

  const checkTerm = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return false; }   // PB f_msg(402)
    if (dates.fromDate > dates.toDate) { showMsg('시작일이 종료일보다 늦습니다.', 'warning'); return false; }
    if (dates.fromDate.slice(0, 4) !== dates.toDate.slice(0, 4)) { showMsg('다른 해는 조회할 수 없습니다.', 'warning'); return false; }   // PB 문구
    return true;
  };
  const doSearch = () => {
    if (!checkTerm()) return;
    if (tab === 2) {
      setLoading(true);
      apiFetch('/api/suw-rtv/shop-sum', { ...scope(), fm_dt: dates.fromDate, to_dt: dates.toDate })
        .then((d) => d && setSum(d)).catch((e) => showMsg('조회 오류: ' + (e?.message || e), 'error')).finally(() => setLoading(false));
      return;
    }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    guarded(async () => {
      setLoading(true);
      try {
        const d = await apiFetch('/api/suw-rtv/susers', scope());
        if (!d) return;
        setSusers(d);
        const keep = d.find((x) => x.suser_id === sel?.suser_id) || d[0] || null;   // PB 는 첫 직원이 골라진 채 조회
        setSel(keep); setTerm(null);
        if (keep) await loadTerm(keep);
      } catch (e) {
        showMsg('조회 오류: ' + (e?.message || e), 'error');
      } finally {
        setLoading(false);
      }
    });
  };

  const onEdit = useCallback((row, key, v) => {
    setTerm((p) => ({ ...p, rows: p.rows.map((r) => (r._uid === row._uid ? { ...r, [key]: v, chg: [...new Set([...(r.chg || []), key])] } : r)) }));
  }, []);
  const edit = useMemo(() => (term?.can_save ? {
    onChange: onEdit,
    cols: { suws_id: { options: (term.codes || []).map(({ value, label }) => ({ value, label })) }, suw_shop_id: { options: term.shops || [] },
      memo: { maxBytes: 200 }, suw_abs_yn: { options: ABS_ST } },
  } : undefined), [term?.can_save, term?.codes, term?.shops, onEdit]);
  const autoCnt = (term?.rows || []).filter((r) => r._auto).length;

  const doSave = () => {
    if (tab !== 1 || !term) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }
    const rows = term.rows.filter((r) => r._auto || r.chg?.length);
    if (!rows.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    const fixed = rows.filter((r) => !r._auto).length;
    const auto = rows.length - fixed;
    setConfirmDlg({
      show: true,
      message: `${sel?.suser_nm || ''} — ${rows.length}건을 저장하시겠습니까?${auto ? `\n(고친 줄 ${fixed}건 · 기록이 없어 저절로 더해진 날 ${auto}건)` : ''}`,
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          const d = await apiFetchRaw('/api/suw-rtv/term/save', null, { method: 'POST', body: JSON.stringify({
            h_id: term.args.h_id, s_id: term.args.s_id, shop_id: term.args.shop_id, suser_id: term.args.suser_id,
            rows: rows.map((r) => ({ suw_dt: r.suw_dt, suw_no: r.suw_no, _auto: !!r._auto, suws_id: r.suws_id, suw_shop_id: r.suw_shop_id, memo: r.memo, suw_abs_yn: r.suw_abs_yn, chg: r.chg || [] })),
          }) });
          showMsg(`저장했습니다. (추가 ${d?.inserted ?? 0}건 · 수정 ${d?.updated ?? 0}건)`, 'success');
          loadTerm(sel);
        } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
      },
    });
  };

  const empty = (t) => <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>{t}</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: tab === 1 && !!term?.can_save, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'save' ? doSave() : k === 'close' ? onClose?.() : null)}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
      </PageToolbar>
      <div className="tab-header">
        <button type="button" className={`tab-btn ${tab === 1 ? 'active' : ''}`} onClick={() => setTab(1)}>직원별 내역</button>
        <button type="button" className={`tab-btn ${tab === 2 ? 'active' : ''}`} onClick={() => setTab(2)}>매장별 합산 내역</button>
      </div>
      {tab === 1 ? (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
          <div style={{ width: 345, flexShrink: 0, borderRight: '1px solid #e5e7eb', overflow: 'hidden' }}>
            {/* 합계 끔: 직원 명단 */}
            <DataGrid menuId="m_suw_rtv_term" gridId="dw_1_1" columns={SUSER_COLS} data={susers || []} showFooter={false} cancelField="live_yn"
              selectedRowIndex={susers ? susers.findIndex((x) => x.suser_id === sel?.suser_id) : undefined}
              onRowClick={(r) => pick(r)} excelName="직원목록" emptyMessage={susers ? '직원이 없습니다.' : '매장을 고르고 조회하세요.'} />
          </div>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            {sel && (
              <div style={{ padding: '6px 12px', borderBottom: '1px solid #eef0f4', fontSize: 12, color: '#374151' }}>
                선택: <b>{sel.suser_nm}</b> ({sel.suser_id})
                {autoCnt > 0 && <span style={{ marginLeft: 12, color: '#6b7280' }}>기록이 없는 날 {autoCnt}일은 '미등록'으로 저절로 더해 보입니다{term?.can_save ? ' (저장하면 함께 저장됩니다)' : ''}.</span>}
              </div>
            )}
            <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
              {specs[DW] && term ? (term.rows.length ? <PbGrid spec={specs[DW]} data={term} edit={edit} selected={(r) => !!r._auto} /> : empty('조회 결과가 없습니다.')) : empty('왼쪽에서 직원을 고르세요.')}
            </div>
          </div>
        </div>
      ) : (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
          {specs[DW_SUM] && sum ? (sum.rows.length ? <PbGrid spec={specs[DW_SUM]} data={sum} noSum={['compute_6']} /> : empty('조회 결과가 없습니다.')) : empty('조회 버튼을 눌러 데이터를 조회하세요.')}
        </div>
      )}
      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SuwRtvTerm;
