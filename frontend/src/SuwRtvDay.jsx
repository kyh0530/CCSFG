/**
 * SuwRtvDay – 기간별 근태조회 (근태관리 > 기간별 근태조회)   [2026-12-17 신화푸드 회신 'CC 기준 통일' — 전에는 webCC 근무일지를 열었음]
 * PB 원본: w_suw_rtv_day · d_suw_rtv_day / 메뉴 m_suw_rtv_day
 * API: /api/suw-rtv/day · /day/save (backend/suser_work/suw_rtv_pb_router.py)
 *  - 전체 · 근무자(출근 시각 있음) · 비근무 / 이름 검색(PB: 이름이 같은 사람)
 *  - 근태 관리자만 근태 코드·출근·퇴근 시간을 고치고 [저장] — 근무시간(분)은 다시 계산, 메모에 관리자 ID·수정 시간이 남음(PB)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { pbTermPresets, todayStr } from './pbTerm';

const DW = 'd_suw_rtv_day';
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);

const SuwRtvDay = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: todayStr(), toDate: todayStr() }));   // PB 처음: 오늘 ~ 오늘
  const [work, setWork] = useState('A');   // PB rb_1 전체 · rb_2 근무자 · rb_3 비근무
  const [nm, setNm] = useState('');
  const [spec, setSpec] = useState(null);
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const uidRef = useRef(0);

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: DW }).then((d) => d && setSpec(d[DW])).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const runSearch = async () => {
    setLoading(true);
    try {
      const d = await apiFetch('/api/suw-rtv/day', { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate });
      if (d) setRes({ ...d, rows: (d.rows || []).map((r) => ({ ...r, _uid: ++uidRef.current })) });
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };
  const doSearch = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }   // PB f_msg(402)
    if (dates.fromDate > dates.toDate) { showMsg('시작일이 종료일보다 늦습니다.', 'warning'); return; }
    if ((res?.rows || []).some((r) => r.chg?.length)) {
      setConfirmDlg({ show: true, type: 'warning', message: '저장하지 않은 줄이 있습니다. 다시 조회하면 사라집니다. 조회하시겠습니까?', onOk: () => { closeConfirm(); runSearch(); } });
      return;
    }
    runSearch();
  };

  const onEdit = useCallback((row, key, v) => {
    setRes((p) => ({ ...p, rows: p.rows.map((r) => (r._uid === row._uid ? { ...r, [key]: v, chg: [...new Set([...(r.chg || []), key])] } : r)) }));
  }, []);
  const edit = useMemo(() => (res?.can_save ? {
    onChange: onEdit,
    cols: { suws_id: { options: (res.codes || []).map(({ value, label }) => ({ value, label })) }, suw_fm_tm: { datetime: true }, suw_to_tm: { datetime: true } },
  } : undefined), [res?.can_save, res?.codes, onEdit]);

  const filter = useMemo(() => {   // PB ue_filter
    const k = nm.trim().toUpperCase();
    if (!k && work === 'A') return undefined;
    return (r) => (!k || String(r.suser_nm || '').trim().toUpperCase() === k) && (work === 'A' || (work === 'W' ? !!r.suw_fm_tm : !r.suw_fm_tm));
  }, [nm, work]);

  const doSave = () => {
    const rows = (res?.rows || []);
    const ch = rows.filter((r) => r.chg?.length);
    if (!ch.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    const late = ch.find((r) => r.suw_fm_tm && r.suw_to_tm && r.suw_fm_tm > r.suw_to_tm);
    if (late) { showMsg(`${late.suser_nm} ${String(late.suw_dt).slice(0, 10)} — 퇴근시간은 출근시간보다 작을수 없습니다.`, 'warning'); return; }
    const mod = new Set((res.codes || []).filter((c) => c.time_mod).map((c) => c.value));
    const noCode = mod.size > 0 && ch.some((r) => r.chg.some((k) => k !== 'suws_id') && !mod.has(r.suws_id));   // PB: 안내만 하고 저장은 계속
    setConfirmDlg({
      show: true, type: noCode ? 'warning' : undefined,
      message: `${noCode ? '시간 수정이 있는 경우 반드시 근태코드를 선택 하시기 바랍니다.\n\n' : ''}${ch.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          const d = await apiFetchRaw('/api/suw-rtv/day/save', null, { method: 'POST', body: JSON.stringify({
            h_id: res.args.h_id, s_id: res.args.s_id,
            rows: ch.map((r) => ({ _line: rows.indexOf(r) + 1, shop_id: r.shop_id, suser_id: r.suser_id, suw_dt: r.suw_dt, suw_no: r.suw_no,
              suws_id: r.suws_id, suw_fm_tm: r.suw_fm_tm, suw_to_tm: r.suw_to_tm, chg: r.chg })),
          }) });
          showMsg(`저장했습니다. (${d?.updated ?? 0}건)`, 'success');
          runSearch();
        } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
      },
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: false, save: !!res?.can_save, close: true }}
          onButton={(k) => (k === 'search' ? doSearch() : k === 'save' ? doSave() : k === 'close' ? onClose?.() : null)}>
          <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
          <div className="toolbar-radio-group">
            {[['A', '전체'], ['W', '근무자'], ['N', '비근무']].map(([v, l]) => (
              <label key={v}><input type="radio" name="suw_day_work" checked={work === v} onChange={() => setWork(v)} /><span>{l}</span></label>
            ))}
          </div>
          <ClearableInput value={nm} onChange={(e) => setNm(e.target.value)} onClear={() => setNm('')} placeholder="이름 검색" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 110 }} />
        </PageToolbar>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {spec && res ? (res.rows.length ? <PbGrid spec={spec} data={res} filter={filter} edit={edit} noSum={['swal_rest_cnt']} />
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 결과가 없습니다.</div>)
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>
      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SuwRtvDay;
