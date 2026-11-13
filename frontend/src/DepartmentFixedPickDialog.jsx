/**
 * DepartmentFixedPickDialog – '고정비 기안 등록' 고르기 창 (기안 관리 > 고정비 등록 > 기안요청)  [CCSFG #42 4단계, 2026-11-10]
 * PB 원본: w_department_entry_fix_rtv_pop (d_department_entry_fixed_cret — 사용·확정된 고정비만)
 *  - 위쪽 고르는 칸으로 거름 (PB ue_filter_all) — 부서는 기안 관리 화면 위쪽 부서로 시작
 *  - '선택' 체크한 줄만 돌려준다 (PB p_confirm) · '선택' 칸 더블클릭 = 그 줄부터 끝까지 같은 값
 *  - '+' 더블클릭 = 같은 고정비를 한 줄 더 (한 달에 두 번 내는 경우) / '-' 더블클릭 = 더한 줄 지움
 *      줄 구분 번호(dptf_no_dec) = 원본은 고정비 번호, 더한 줄은 번호 + 0.1·0.2… (PB add_cnt) — 기안 줄을 다시 만들 때 같은 줄을 찾는 데 씀
 * props: show · h_id · spec(DW 배치) · codes({depts, traders, users}) · dpt(시작 부서) · onClose(고른 줄 배열 | null)
 * 사용: DepartmentEntryCret
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';

const S = {
  overlay: { position: 'fixed', inset: 0, background: 'rgba(15,23,42,.35)', zIndex: 9000, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  box: { width: 'min(1280px, 96vw)', height: 'min(760px, 92vh)', background: '#fff', borderRadius: 10, boxShadow: '0 12px 40px rgba(0,0,0,.25)',
    display: 'flex', flexDirection: 'column', overflow: 'hidden', fontFamily: "'Malgun Gothic','맑은 고딕',sans-serif" },
  head: { display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderBottom: '1px solid #e5e7eb', background: '#f8fafc', fontSize: 14, fontWeight: 700 },
  bar: { display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', flexWrap: 'wrap', fontSize: 12, borderBottom: '1px solid #f1f5f9' },
};
const SEARCHES = [['corp', '법인정보 검색', 'shop_memo'], ['crg', '결제방식 검색', 'dptf_crg_st'], ['memo', '메모 검색', 'memo'],
  ['content', '내용 검색', 'dptf_content'], ['nm', '계정명 검색', 'dptf_nm'], ['sub', '세부계정 검색', 'dptf_sub_nm']];
const DAYS = ['정기결제', '10일', '25일', '말일', '수시'];   // PB ddplb_1 — '정기결제' = 거르지 않음
// PB sort: sort_no · dptf_no · department_dpt_nm · dptf_nm (화면이 한 번 정렬 — 더한 줄이 원본 바로 아래에 있게)
const pbSort = (a, b) => (Number(a.sort_no || 0) - Number(b.sort_no || 0)) || (Number(a.dptf_no || 0) - Number(b.dptf_no || 0))
  || String(a.department_dpt_nm ?? '').localeCompare(String(b.department_dpt_nm ?? '')) || String(a.dptf_nm ?? '').localeCompare(String(b.dptf_nm ?? ''));
const textTest = (q, v) => {
  const s = String(q || '').trim();
  if (!s) return true;
  const not = s.startsWith('!');
  const has = String(v ?? '').toUpperCase().includes((not ? s.slice(1) : s).toUpperCase());
  return not ? !has : has;
};

const DepartmentFixedPickDialog = ({ show, h_id, spec, codes, dpt: dptIn, onClose }) => {
  const [data, setData] = useState(null);
  const [dpt, setDpt] = useState('');
  const [trd, setTrd] = useState('');
  const [usr, setUsr] = useState('');
  const [day, setDay] = useState('정기결제');
  const [kw, setKw] = useState({});
  const [msg, setMsg] = useState('');
  const [confirm, setConfirm] = useState(null);
  const uidRef = useRef(0);
  const visRef = useRef([]);

  useEffect(() => {
    if (!show || !h_id) return undefined;
    setDpt(dptIn || ''); setTrd(''); setUsr(''); setDay('정기결제'); setKw({}); setData(null);
    const ctrl = new AbortController();
    apiFetchRaw('/api/department-entry/fixed/pick', { h_id }, { signal: ctrl.signal })
      .then((d) => d && setData({ ...d, rows: [...(d.rows || [])].sort(pbSort)
        .map((r) => ({ ...r, flag: 'Y', check_flag: '+', add_cnt: 0, _uid: ++uidRef.current })) }))
      .catch((e) => { if (e?.name !== 'AbortError') setMsg('조회 오류: ' + (e?.message || e)); });
    return () => ctrl.abort();
  }, [show, h_id, dptIn]);

  const filter = useMemo(() => (r) => {
    if (dpt && r.dpt_id !== dpt) return false;
    if (trd && String(r.trd_id || '').toUpperCase() !== trd.toUpperCase()) return false;
    if (usr && r.dptf_cret_usrid !== usr) return false;
    if (!SEARCHES.every(([k, , col]) => textTest(kw[k], r[col]))) return false;
    const d = Number(r.dptf_cfm_day);
    if (day === '10일' && d !== 10) return false;
    if (day === '25일' && d !== 25) return false;
    if (day === '말일' && d !== 32) return false;
    if (day === '수시' && ['10', '25', '32'].includes(String(r.trd_crg_dt ?? '').trim())) return false;   // PB: trd_crg_dt not in(10, 25, 32)
    return true;
  }, [dpt, trd, usr, kw, day]);
  const visible = useMemo(() => (data ? data.rows.filter(filter) : []), [data, filter]);
  visRef.current = visible;

  const setRows = (fn) => setData((p) => ({ ...p, rows: fn(p.rows) }));
  const edit = useMemo(() => ({
    cols: { flag: { check: true } },
    onChange: (row, key, val) => setRows((rows) => rows.map((r) => (r._uid === row._uid ? { ...r, [key]: val } : r))),
    onDblClick: (row, key) => {
      if (key !== 'flag') return;
      setConfirm({ message: '선택 라인 부터 체크를 바꾸시겠습니까?', onOk: () => {   // PB 문구
        setConfirm(null);
        const vis = visRef.current; const i = vis.findIndex((r) => r._uid === row._uid);
        const ids = new Set(vis.slice(i).map((r) => r._uid));
        setRows((rows) => rows.map((r) => (ids.has(r._uid) ? { ...r, flag: row.flag } : r)));
      } });
    },
  }), []);
  // PB dw_1 doubleclicked check_flag: '+' = 바로 아래에 같은 고정비 한 줄 더 / '-' = 그 줄 지우고 원본 add_cnt − 1
  const onCellDblClick = (row, key) => {
    if (key !== 'check_flag') return;
    if (row.check_flag === '+') {
      setRows((rows) => {
        const i = rows.findIndex((r) => r._uid === row._uid);
        const cnt = Number(row.add_cnt || 0) + 1;
        const copy = { ...row, _uid: ++uidRef.current, check_flag: '-', flag: 'Y', add_cnt: cnt / 10 };
        const next = rows.map((r) => (r._uid === row._uid ? { ...r, add_cnt: cnt } : r));
        next.splice(i + 1, 0, copy);
        return next;
      });
    } else if (row.check_flag === '-') {
      setRows((rows) => rows.filter((r) => r._uid !== row._uid)
        .map((r) => (r.check_flag === '+' && r.dptf_no === row.dptf_no ? { ...r, add_cnt: Number(r.add_cnt || 0) - 1 } : r)));
    }
  };
  const doOk = () => {
    // PB p_confirm: 원본(add_cnt ≥ 1 이거나 0) = 고정비 번호, 더한 줄 = 번호 + add_cnt
    const out = (data?.rows || []).filter((r) => r.flag === 'Y').map((r) => {
      const add = Number(r.add_cnt || 0);
      return { ...r, dptf_no_dec: add >= 1 ? Number(r.dptf_no) : Math.round((Number(r.dptf_no) + add) * 10) / 10 };
    });
    onClose?.(out);
  };

  if (!show) return null;
  const sel = { ...INPUT_STYLE, height: 26 };
  return (
    <div style={S.overlay}>
      <div style={S.box}>
        <div style={S.head}>
          고정비 기안 등록
          <span style={{ fontSize: 11, fontWeight: 400, color: '#6b7280' }}>※고정비 확정된 내역만 기안요청이 가능합니다. · ※더블 클릭 시 기안전표를 추가할 수 있습니다.</span>
          <span style={{ flex: 1 }} />
          <button type="button" className="tbtn" style={{ height: 28, padding: '0 14px' }} onClick={doOk}>확인</button>
          <button type="button" className="tbtn" style={{ height: 28, padding: '0 14px' }} onClick={() => onClose?.(null)}>닫기</button>
        </div>
        <div style={S.bar}>
          <select value={dpt} onChange={(e) => setDpt(e.target.value)} style={{ ...sel, width: 110 }} title="주관부서">
            <option value="">부서 전체</option>
            {(codes?.depts || []).map((d) => <option key={d.dpt_id} value={d.dpt_id}>{d.dpt_nm}</option>)}
          </select>
          <select value={trd} onChange={(e) => setTrd(e.target.value)} style={{ ...sel, width: 140 }} title="업체">
            <option value="">업체 전체</option>
            {(codes?.traders || []).map((t) => <option key={t.trd_id} value={t.trd_id}>{t.trd_nm}</option>)}
          </select>
          <select value={usr} onChange={(e) => setUsr(e.target.value)} style={{ ...sel, width: 120 }} title="기안요청자">
            <option value="">기안요청자 전체</option>
            {(codes?.users || []).map((u) => <option key={u.ccu_id} value={u.ccu_id}>{u.ccu_nm}</option>)}
          </select>
          <select value={day} onChange={(e) => setDay(e.target.value)} style={{ ...sel, width: 90 }} title="정기 결제일">
            {DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          {SEARCHES.map(([k, ph]) => (
            <ClearableInput key={k} value={kw[k] || ''} placeholder={ph} className="placeholder-faint"
              onChange={(e) => setKw((p) => ({ ...p, [k]: e.target.value }))} onClear={() => setKw((p) => ({ ...p, [k]: '' }))}
              style={{ ...INPUT_STYLE, width: 110 }} title="맨 앞에 ! 를 넣으면 그 글자가 없는 줄만 보입니다" />
          ))}
        </div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
          {spec && data ? <PbGrid spec={{ ...spec, sort: '' }} data={{ ...data, rows: visible }} edit={edit} onCellDblClick={onCellDblClick} />
            : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>불러오는 중…</div>}
        </div>
      </div>
      <ConfirmDialog show={!!confirm} message={confirm?.message} onConfirm={confirm?.onOk} onCancel={() => setConfirm(null)} />
      <AlertDialog show={!!msg} message={msg} type="error" onClose={() => setMsg('')} />
    </div>
  );
};

export default DepartmentFixedPickDialog;
