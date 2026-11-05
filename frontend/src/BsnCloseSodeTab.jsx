/**
 * BsnCloseSodeTab – 등록 마감 관리 > 발주 미수 마감관리 탭  [CCSFG 2026-11-05]
 * PB 원본: w_bsn_close tabpage_3 (d_sorder_deposit_settle_cret) / 사용: BsnClose.jsx (BsnCloseCret 의 cfg.extra)
 * API: /api/bsn-close/sode · /sode/compute · /sode/save (backend/business/bsn_close_sode_db.py)
 *
 *  - 집계년월·업체(비우면 전체)·결제일 거르기(PB sle_5, '!' 로 시작하면 아닌 것)
 *  - [마감](PB ue_sode_close): 업체별 발주 금액·정산 금액을 계산해 줄에 채움(형태 마감) → 확인 후 [저장]
 *  - 입력: 삭제 체크(live_yn on 'N')·형태(해제 O / 마감 C)·Memo, 삭제 칸 더블클릭 = 이 줄~끝 같은 값(PB)
 *  - [저장]: 삭제 체크 줄이 있으면 막음(PB) / [삭제]: 삭제 체크한 줄을 확인 후 바로 지움(PB)
 *  - 부모(BsnCloseCret)가 ref 로 search·save·del·pending·newRow 를 부른다
 */
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';

const DW = 'd_sorder_deposit_settle_cret';
const pad = (n) => String(n).padStart(2, '0');
const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });

const BsnCloseSodeTab = forwardRef(({ filters, allowed, showMsg, setConfirmDlg, closeConfirm, setLoading }, ref) => {
  const { apiFetch } = useAbort();
  const [spec, setSpec] = useState(null);
  const [ym, setYm] = useState(thisMonth());   // PB em_month3
  const [trd, setTrd] = useState('');          // PB uo_trd_ts
  const [crg, setCrg] = useState('');          // PB sle_5 결제일
  const [data, setData] = useState(null);
  const uidRef = useRef(0);
  const dataRef = useRef(null);
  dataRef.current = data;

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: DW }).then((d) => d && setSpec(d[DW])).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const search = async () => {
    if (!allowed) { showMsg('사용 권한이 없습니다.', 'warning'); return; }
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/bsn-close/sode', { h_id: filters.h_id, s_id: filters.s_id || '', trd_id: trd, ym });
      if (d) setData({ ...d, rows: d.rows.map((r) => ({ ...r, _uid: ++uidRef.current })) });
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  const dirty = () => (dataRef.current?.rows || []).filter((r) => r._new || r._dirty);

  const doClose = () => {   // PB ue_sode_close
    if (!data) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const sid = ym.replace('-', '');
    const tnm = (data.traders || []).find((t) => t.trd_id === trd)?.trd_nm || trd;
    setConfirmDlg({ show: true, type: 'warning', message: (trd ? `${sid}월의 '${tnm}' 업체 자료를 마감 하시겠습니까?` : `${sid}월의 전체 업체 자료를 마감 하시겠습니까?`)
      + '\n\n※마감 후에는 정산금액을 수정할 수 없습니다.\n   자료가 많은 경우 시간이 걸릴 수 있습니다.', onOk: async () => {   // PB 문구
      closeConfirm(); setLoading(true);
      try {
        const c = crg.trim();
        const d = await apiFetchRaw('/api/bsn-close/sode/compute', { h_id: filters.h_id, trd_id: trd, ym, crg_dt: c.startsWith('!') ? '' : c });
        const names = Object.fromEntries((data.traders || []).map((t) => [t.trd_id, t.trd_nm]));
        setData((p) => {
          const rows = [...p.rows];
          (d?.rows || []).forEach((x) => {
            const i = rows.findIndex((r) => String(r.trd_id).trim() === x.trd_id);
            if (i >= 0) rows[i] = { ...rows[i], sode_amt: x.sode_amt, so_real_amt: x.so_amt, sode_st: 'C', _dirty: true };
            else rows.push({ h_id: filters.h_id, s_id: 'ALL', shop_id: 'ALL', trd_id: x.trd_id, sode_id: sid, sode_st: 'C', sode_amt: x.sode_amt,
              so_real_amt: x.so_amt, so_vos_amt: 0, so_tax_amt: 0, so_taxf_amt: 0, live_yn: 'Y', trader_trd_nm: names[x.trd_id] || '', _new: true, _uid: ++uidRef.current });
          });
          return { ...p, rows };
        });
        showMsg('마감이 완료 되었습니다.\n자료 확인 후 저장 바랍니다.', 'success');   // PB 문구
      } catch (e) { showMsg('마감 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
    } });
  };

  const send = (deletes = [], skip = new Set()) => {
    const all = dataRef.current.rows;
    const rows = dirty().filter((r) => !skip.has(r._uid)).map((r) => ({ _line: all.indexOf(r) + 1, _new: !!r._new, trd_id: r.trd_id, sode_amt: r.sode_amt,
      so_real_amt: r.so_real_amt, sode_st: r.sode_st, memo: r.memo ?? null, live_yn: r.live_yn }));
    return post('/api/bsn-close/sode/save', { h_id: filters.h_id, ym: dataRef.current.args?.sode_id ? `${dataRef.current.args.sode_id.slice(0, 4)}-${dataRef.current.args.sode_id.slice(4)}` : ym, rows, deletes });
  };
  const save = () => {
    if (!dataRef.current) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const n = dirty().length;
    if (!n) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }
    setConfirmDlg({ show: true, message: `${n}건을 저장하시겠습니까?`, onOk: async () => {
      closeConfirm(); setLoading(true);
      try {
        const d = await send();
        showMsg(`저장했습니다. (추가 ${d?.inserted ?? 0} · 수정 ${d?.updated ?? 0}건)`, 'success');
        await search();
      } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); setLoading(false); }
    } });
  };
  const del = () => {   // PB ue_delete (탭 3)
    const marked = (dataRef.current?.rows || []).filter((r) => r.live_yn === 'N');
    if (!marked.length) { showMsg('자료를 지우시려면 삭제 항목을 체크 하시기 바랍니다.', 'warning'); return; }   // PB 문구(오타 바로잡음)
    setConfirmDlg({ show: true, type: 'error', message: `삭제 체크한 ${marked.length}건을 삭제하시겠습니까?`, onOk: async () => {
      closeConfirm(); setLoading(true);
      try {
        const d = await send(marked.filter((r) => !r._new).map((r) => r.trd_id), new Set(marked.map((r) => r._uid)));
        showMsg(`삭제했습니다. (${d?.deleted ?? 0}건)`, 'success');
        await search();
      } catch (e) { showMsg('삭제 오류: ' + (e?.message || e), 'error'); setLoading(false); }
    } });
  };
  useImperativeHandle(ref, () => ({ search, save, del, pending: () => dirty().length,
    newRow: () => showMsg('[마감]을 누르면 업체별 줄이 만들어집니다.', 'info') }));

  const onEdit = useCallback((row, key, v) => {
    setData((p) => (p ? { ...p, rows: p.rows.map((r) => (r._uid === row._uid ? { ...r, [key]: v, _dirty: true } : r)) } : p));
  }, []);
  const onDbl = useCallback((row, key) => {   // PB doubleclicked — 삭제 칸
    if (key !== 'live_yn' || !dataRef.current) return;
    const i = dataRef.current.rows.findIndex((r) => r._uid === row._uid);
    setConfirmDlg({ show: true, message: '선택 라인 부터 체크를 바꾸시겠습니까?', onOk: () => {   // PB 문구
      closeConfirm();
      setData((q) => ({ ...q, rows: q.rows.map((r, j) => (j >= i && r.live_yn !== row.live_yn ? { ...r, live_yn: row.live_yn, _dirty: true } : r)) }));
    } });
  }, [setConfirmDlg, closeConfirm]);
  const edit = useMemo(() => ({ onChange: onEdit, onDblClick: onDbl, cols: {
    live_yn: { check: { on: 'N', off: 'Y' } },
    sode_st: { options: [{ value: 'O', label: '해제' }, { value: 'C', label: '마감' }] },
    memo: { maxBytes: 200 },   // SORDER_DEPOSIT_SETTLE.MEMO varchar(200)
  } }), [onEdit, onDbl]);
  const filter = useMemo(() => {   // PB dw_3.ue_filter — 결제일
    const c = crg.trim().toUpperCase();
    if (!c) return undefined;
    return c.startsWith('!') ? (r) => String(r.trd_crg_dt || '').trim() !== c.slice(1) : (r) => String(r.trd_crg_dt || '').trim() === c;
  }, [crg]);

  const box = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '5px 10px', borderBottom: '1px solid #e5e7eb', fontSize: 12 };
  const btn = { height: 26, fontSize: 12, padding: '0 12px', border: '1px solid #f59e0b', borderRadius: 3, background: '#fffbeb', cursor: 'pointer', fontWeight: 600 };
  return (
    <>
      <div style={box}>
        <label>집계년월 <input type="month" value={ym} onChange={(e) => setYm(e.target.value)} style={{ ...INPUT_STYLE, width: 130 }} /></label>
        <label>업체 <select value={trd} onChange={(e) => setTrd(e.target.value)} style={{ ...INPUT_STYLE, width: 200 }}>
          <option value="">전체</option>
          {(data?.traders || []).map((t) => <option key={t.trd_id} value={t.trd_id}>{t.trd_nm || t.trd_id}</option>)}
        </select></label>
        <label>결제일 <input value={crg} onChange={(e) => setCrg(e.target.value.toUpperCase().slice(0, 4))} placeholder="말일은 32"
          className="placeholder-faint" style={{ ...INPUT_STYLE, width: 80 }} /></label>
        <button type="button" style={btn} onClick={doClose}>마감</button>
        <span style={{ color: '#1d4ed8' }}>※말일은 32 입력 · '!' 로 시작하면 그 결제일이 아닌 업체 · 지우려면 삭제에 체크하고 [삭제]</span>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {spec && data
          ? <PbGrid spec={spec} data={data} filter={filter} edit={allowed ? edit : undefined} />
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>집계년월을 고르고 조회 버튼을 눌러 주세요.</div>}
      </div>
    </>
  );
});

export default BsnCloseSodeTab;
