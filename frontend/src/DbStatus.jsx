/**
 * DbStatus – DB 상태 (주인 계정 CC·CCSFG·CUBE 전용, 왼쪽 메뉴 아래 [DB 상태])  [CCSFG 2026-12-03 사용자 요청]
 *
 * SSMS 에 들어가지 않고 웹에서 '지금 누가 막고 있는지'를 본다 (db_scripts/ccsfg_lock_watch.sql 과 같은 내용).
 *  - 위: 센터 고르기(CC1·신규 서버 등 연결 문자열이 있는 것) · [새로고침] · 30초마다 자동
 *  - [지금 상태] 막힘 사슬 · 오래 열린 트랜잭션 · 프로그램별 접속 · 고객 표 잠금 통계 · 잠금 대기 많은 표 (시스템 정보만 읽어 가벼움)
 *  - [예약 작업] SQL Agent 작업 마지막 결과·다음 실행 · 예약 작업 기록(TRACKING_SP, 본사 작업 줄) — 누를 때만 불러옴
 *  - [기록 (10일)] (2026-12-10 사용자 지시) 막힘·오래 걸린 실행 — 웹 서버가 10초마다 살펴 남긴 것(backend/db_watch.py). 줄을 누르면 자세히 + [알림 글 복사]
 *  - [지금 접속자] (2026-12-17 사용자 지시) 웹에 로그인해 있는 사람 — 서버 메모리의 로그인 정보만 읽음(DB 조회 없음, backend/online_users.py), 센터 고르기와 상관없음
 *  - 줄을 누르면 아래에 그 세션의 SQL
 *  - [끊기] (2026-12-10 사용자 지시): 막힘 사슬의 막는 세션 · 오래 열린 트랜잭션. 포스·예전 프로그램·이 웹 같은 일반 사용자 접속만,
 *    예약 작업·SSMS·서버 작업·프로시저 실행 중·많이 쓴 세션은 '보호'(마우스를 올리면 이유). 판단은 서버(db_status_db._judge)가 하고 끊기 직전에 다시 확인, logs/db_kill.jsonl 기록
 * 웹 연결은 프로그램 이름 'CCSFG-WEB' (common_db.get_conn) — 막는 쪽이 웹인지 바로 보인다
 * API: backend/db_status_router.py (/api/db-status, 주인 계정 아니면 403)
 * 표는 기록·목록이라 합계 줄 없음(행끼리 더하는 의미 없음, §26 예외)
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import DataGrid from './DataGrid';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';

const MENU_ID = 'ccsfg_db_status';
const fmtSec = (s) => { const n = Number(s || 0); if (n < 60) return `${n}초`; if (n < 3600) return `${Math.floor(n / 60)}분`; if (n < 86400) return `${Math.floor(n / 3600)}시간`; return `${Math.floor(n / 86400)}일`; };

const COLS_BLOCK = [
  { key: 'wait_sid', label: '기다리는 세션', width: 80, align: 'center' },
  { key: 'wait_sec', label: '기다린 초', width: 70, type: 'num', noSum: true },
  { key: 'wait_program', label: '기다리는 프로그램', width: 150 },
  { key: 'wait_host', label: '기다리는 PC', width: 120 },
  { key: 'block_sid', label: '막는 세션', width: 70, align: 'center' },
  { key: 'block_program', label: '막는 프로그램', width: 150 },
  { key: 'block_host', label: '막는 PC', width: 120 },
  { key: 'block_login', label: '막는 로그인', width: 90 },
  { key: 'wait_type', label: '대기 종류', width: 100 },
];
const COLS_TRAN = [
  { key: 'sid', label: '세션', width: 60, align: 'center' },
  { key: 'program_nm', label: '프로그램', width: 160 },
  { key: 'host', label: 'PC', width: 130 },
  { key: 'login', label: '로그인', width: 80 },
  { key: 'open_txt', label: '열린 시간', width: 80, align: 'right' },
  { key: 'began', label: '시작', width: 140, align: 'center' },
  { key: 'log_kb', label: '쓰기(KB)', width: 75, type: 'num', noSum: true },
  { key: 'locks', label: '잡은 잠금', width: 75, type: 'num', noSum: true },
  { key: 'status', label: '상태', width: 70, align: 'center' },
];
const COLS_PROG = [
  { key: 'program', label: '프로그램', width: 260 },
  { key: 'sessions', label: '접속 수', width: 80, type: 'num' },
  { key: 'hosts', label: 'PC 수', width: 70, type: 'num', noSum: true },
  { key: 'running', label: '실행 중', width: 70, type: 'num' },
];
const COLS_CUST = [
  { key: 'tbl', label: '표', width: 130 },
  { key: 'idx', label: '색인', width: 190 },
  { key: 'row_waits', label: '행 잠금 대기(회)', width: 110, type: 'num' },
  { key: 'row_wait_sec', label: '행 대기(초)', width: 90, type: 'num' },
  { key: 'page_waits', label: '페이지 대기(회)', width: 110, type: 'num' },
  { key: 'esc_try', label: '표 잠금 확대 시도', width: 120, type: 'num' },
  { key: 'esc_done', label: '표 잠금 확대', width: 100, type: 'num' },
];
const COLS_TOP = [
  { key: 'tbl', label: '표', width: 200 },
  { key: 'waits', label: '잠금 대기(회)', width: 110, type: 'num' },
  { key: 'wait_sec', label: '대기 합계(초)', width: 110, type: 'num' },
  { key: 'esc_done', label: '표 잠금 확대', width: 100, type: 'num' },
];
const COLS_JOB = [
  { key: 'name', label: '작업', width: 240 },
  { key: 'enabled', label: '사용', width: 50, align: 'center' },
  { key: 'last_status', label: '마지막 결과', width: 85, align: 'center', cellStyle: (r) => (r.last_status === '실패' ? { color: '#dc2626', fontWeight: 700 } : r.last_status === '성공' ? { color: '#15803d' } : undefined) },
  { key: 'last_run', label: '마지막 실행', width: 140, align: 'center' },
  { key: 'duration', label: '걸린 시간', width: 95, align: 'right' },
  { key: 'next_run', label: '다음 실행', width: 140, align: 'center' },
  { key: 'message', label: '메시지', width: 380 },
];
const COLS_TRACK = [
  { key: 'CRET_DT', label: '기록 시각', width: 140, align: 'center' },
  { key: 'TSP_SP_NM', label: '작업(SP)', width: 280 },
  { key: 'TSP_RTN_CODE', label: '코드', width: 60, align: 'center', cellStyle: (r) => (Number(r.TSP_RTN_CODE) !== 0 ? { color: '#dc2626', fontWeight: 700 } : undefined) },
  { key: 'TSP_RTN_MSG', label: '메시지', width: 420 },
  { key: 'TSP_DT', label: '기준일', width: 140, align: 'center' },
];

const COLS_ONLINE = [
  { key: 'state', label: '상태', width: 75, align: 'center', cellStyle: (r) => ({ color: r.state === '사용 중' ? '#15803d' : '#9ca3af', fontWeight: 700 }) },
  { key: 'user_id', label: '아이디', width: 110, format: (v, r) => (r?.me ? `${v} (나)` : v) },
  { key: 'user_nm', label: '이름', width: 120 },
  { key: 'kind', label: '권한', width: 85, align: 'center' },
  { key: 's_nm', label: '브랜드', width: 130 },
  { key: 'shop_nm', label: '매장', width: 130 },
  { key: 'screen', label: '지금 화면', width: 170 },
  { key: 'idle_txt', label: '마지막 사용', width: 95, align: 'right' },
  { key: 'login', label: '로그인 시각', width: 155, align: 'center' },
  { key: 'device', label: '기기', width: 125 },
  { key: 'ip', label: 'IP', width: 115 },
  { key: 'h_id', label: '본사', width: 80 },
  { key: 'cc_id', label: '센터', width: 65, align: 'center' },
];
const COLS_LOG = [
  { key: 'begin', label: '시작', width: 160, align: 'center' },
  { key: 'kind', label: '구분', width: 75, align: 'center', cellStyle: (r) => ({ color: r.kind === '막힘' ? '#dc2626' : '#b45309', fontWeight: 700 }) },
  { key: 'sec_txt', label: '걸린 시간', width: 85, align: 'right' },
  { key: 'waiters', label: '기다린 수', width: 72, type: 'num', noSum: true },
  { key: 'who_kind', label: '실행한 곳', width: 125 },
  { key: 'who', label: '사용자·PC', width: 170 },
  { key: 'ip', label: 'IP', width: 110 },
  { key: 'shop_txt', label: '매장(조건)', width: 130 },
  { key: 'what', label: '무엇을', width: 260 },
  { key: 'locked', label: '막힌 표', width: 130 },
  { key: 'state', label: '상태', width: 70, align: 'center', cellStyle: (r) => (r.state === '진행 중' ? { color: '#dc2626', fontWeight: 700 } : undefined) },
  { key: 'cc_id', label: '센터', width: 60, align: 'center' },
];
const fmtLen = (s) => { const n = Number(s || 0); return n < 60 ? `${n}초` : n < 3600 ? `${Math.floor(n / 60)}분 ${n % 60}초` : `${Math.floor(n / 3600)}시간 ${Math.floor((n % 3600) / 60)}분`; };
const logRow = (r) => ({
  ...r, sec_txt: fmtLen(r.sec),
  who: r.user ? `${r.user}${r.user_nm ? ` (${r.user_nm})` : ''}` : (r.host || '-'),
  shop_txt: r.shop_nm || r.shop_id || '',
  what: r.path || r.proc || r.tables || r.command || '',
});
/* 그 PC 를 쓰는 사람에게 보낼 글 */
const noticeText = (r) => [
  `${r.begin.slice(0, 16)}에 ${r.user ? `${r.who} 계정` : `PC ${r.host || '-'}`}${r.shop_nm ? ` (${r.shop_nm})` : ''}에서 실행한 작업이 ${fmtLen(r.sec)} 동안 이어졌습니다.`,
  r.waiters > 0 ? `그동안 다른 작업 ${r.waiters}건이 기다려 매장 포스나 프로그램이 느려지거나 멈췄을 수 있습니다.` : '이런 작업이 길어지면 매장 포스가 느려질 수 있습니다.',
  '영업시간에는 전체를 한꺼번에 조회하지 마시고 매장이나 기간, 찾을 조건을 좁혀서 조회해 주세요. 전체 자료가 필요하면 영업이 끝난 뒤에 부탁드립니다.',
].join('\n');

const Card = ({ label, value, sub, color = '#184221', warn }) => (
  <div style={{ background: '#fff', border: '1px solid rgba(0,0,0,.06)', borderRadius: 10, padding: '10px 12px', position: 'relative', minWidth: 0 }}>
    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, borderRadius: '10px 10px 0 0', background: warn ? '#dc2626' : color }} />
    <div style={{ fontSize: 10.5, color: '#6b7280', marginBottom: 3 }}>{label}</div>
    <div style={{ fontSize: 18, fontWeight: 700, color: warn ? '#dc2626' : '#111827', lineHeight: 1.1 }}>{value}</div>
    {sub && <div style={{ fontSize: 10.5, color: '#4b5563', marginTop: 3 }}>{sub}</div>}
  </div>
);
const Sec = ({ title, note, children, h = 180 }) => (
  <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, padding: '6px 8px 8px', marginBottom: 10 }}>
    <div style={{ fontSize: 12.5, fontWeight: 700, color: '#374151', margin: '2px 2px 6px' }}>{title}{note && <span style={{ fontWeight: 400, color: '#9ca3af', marginLeft: 8 }}>{note}</span>}</div>
    <div style={{ height: h }}>{children}</div>
  </div>
);

const DbStatus = ({ onClose }) => {
  const { apiFetch } = useAbort();
  const jobsAbort = useAbort();
  const [servers, setServers] = useState([]);
  const [cc, setCc] = useState('');
  const [tab, setTab] = useState('now');
  const [sum, setSum] = useState(null);
  const [jobs, setJobs] = useState(null);
  const [auto, setAuto] = useState(false);
  const [at, setAt] = useState('');
  const [sel, setSel] = useState(null);       // 줄을 누르면 SQL 보기
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsgRaw] = useState('');
  const [alertType, setAlertType] = useState('error');
  const setAlertMsg = useCallback((m, t = 'error') => { setAlertMsgRaw(m); setAlertType(t); }, []);
  const [ask, setAsk] = useState(null);       // 끊기 확인 { sid, login_time, message }
  const busy = useRef(false);
  const logAbort = useAbort();
  const onAbort = useAbort();
  const [online, setOnline] = useState(null);
  const [logs, setLogs] = useState(null);
  const [logFlt, setLogFlt] = useState({ day: '', kind: '', who: '' });
  const [logSel, setLogSel] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    apiFetch('/api/db-status/servers').then((d) => {
      if (!d) return;
      setServers(d);
      if (d.length) setCc(d.find((x) => x.cc_id === 'CCSFG')?.cc_id || d[0].cc_id);
    }).catch((e) => setAlertMsg('센터 목록 오류: ' + e.message));
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const loadNow = useCallback(async (quiet = false) => {
    if (!cc || busy.current) return;
    busy.current = true;
    if (!quiet) setLoading(true);
    try {
      const d = await apiFetch('/api/db-status/summary', { cc_id: cc });
      if (d) { setSum(d); setAt(new Date().toLocaleTimeString('ko-KR')); }
    } catch (e) {
      if (!quiet) setAlertMsg('DB 상태 조회 오류: ' + e.message);
    } finally { busy.current = false; if (!quiet) setLoading(false); }
  }, [cc, apiFetch]);

  const loadJobs = useCallback(async () => {
    if (!cc) return;
    setLoading(true);
    try {
      const d = await jobsAbort.apiFetch('/api/db-status/jobs', { cc_id: cc });
      if (d) setJobs(d);
    } catch (e) {
      setAlertMsg('예약 작업 조회 오류: ' + e.message);
    } finally { setLoading(false); }
  }, [cc, jobsAbort]);

  const loadLog = useCallback(async () => {
    setLoading(true);
    try {
      const d = await logAbort.apiFetch('/api/db-status/log');
      if (d) { setLogs({ ...d, rows: (d.rows || []).map(logRow) }); setLogSel(null); }
    } catch (e) {
      setAlertMsg('기록 조회 오류: ' + e.message);
    } finally { setLoading(false); }
  }, [logAbort, setAlertMsg]);
  const loadOnline = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const d = await onAbort.apiFetch('/api/db-status/online');
      if (d) {
        setOnline({ ...d, rows: d.rows.map((r) => ({ ...r, idle_txt: r.idle_sec < 10 ? '방금' : `${fmtSec(r.idle_sec)} 전` })) });
        setAt(new Date().toLocaleTimeString('ko-KR'));
      }
    } catch (e) {
      if (!quiet) setAlertMsg('접속자 조회 오류: ' + e.message);
    } finally { if (!quiet) setLoading(false); }
  }, [onAbort, setAlertMsg]);
  useEffect(() => { if (tab === 'online') loadOnline(); }, [tab]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (tab === 'log') loadLog(); }, [tab]);   // eslint-disable-line react-hooks/exhaustive-deps
  const logRows = useMemo(() => (logs?.rows || []).filter((r) => (!logFlt.day || r.begin.startsWith(logFlt.day)) && (!logFlt.kind || r.kind === logFlt.kind) && (!logFlt.who || r.who_kind === logFlt.who)), [logs, logFlt]);
  const logDays = useMemo(() => [...new Set((logs?.rows || []).map((r) => r.begin.slice(0, 10)))], [logs]);
  const copyNotice = async () => {
    try { await navigator.clipboard.writeText(noticeText(logSel)); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { setAlertMsg('복사하지 못했습니다. 글을 마우스로 끌어 복사해 주세요.', 'warning'); }
  };

  useEffect(() => { setSum(null); setJobs(null); setSel(null); if (cc) loadNow(); }, [cc]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (tab === 'jobs' && !jobs && cc) loadJobs(); }, [tab, cc, jobs]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!auto) return undefined;
    const t = setInterval(() => { if (tab === 'now') loadNow(true); else if (tab === 'online') loadOnline(true); }, 30000);
    return () => clearInterval(t);
  }, [auto, tab, loadNow, loadOnline]);

  /* ── 세션 끊기 ── */
  const askKill = useCallback((r) => {
    const blk = r.block_sid !== undefined;
    const prog = (blk ? r.block_program : r.program) || '포스·예전 프로그램';
    const idle = !blk && !Number(r.log_kb) && !Number(r.locks);
    setAsk({
      sid: r.kill_sid, login_time: r.kill_login_time,
      message: `[${cc}] 세션 ${r.kill_sid} 를 끊으시겠습니까?\n\n${prog} · PC ${(blk ? r.block_host : r.host) || '-'}${blk ? '' : ` · ${fmtSec(r.open_sec)}째 열림`}\n\n`
        + (idle ? '조회만 하고 쉬는 연결이라 그대로 두어도 괜찮습니다.\n' : '그 PC 에서 저장하던 내용은 취소됩니다.\n')
        + '끊긴 PC 는 프로그램을 다시 켜야 할 수 있습니다.',
    });
  }, [cc]);
  const doKill = async () => {
    const k = ask;
    setAsk(null); setLoading(true);
    try {
      const d = await apiFetchRaw('/api/db-status/kill', null, { method: 'POST', body: JSON.stringify({ cc_id: cc, sid: k.sid, login_time: k.login_time }) });
      setAlertMsg(d?.message || '끊었습니다.', 'success');
    } catch (e) {
      setAlertMsg(e.message, 'warning');
    } finally { setLoading(false); setSel(null); loadNow(true); }
  };
  const [colsBlock, colsTran] = useMemo(() => {
    const kill = { key: 'kill_sid', label: '끊기', width: 62, align: 'center', format: (v, r) => (r?.kill_why
      ? <span title={r.kill_why} style={{ color: '#9ca3af', fontSize: 11, cursor: 'help' }}>🔒 보호</span>
      : <button type="button" className="tbtn" style={{ height: 20, padding: '0 8px', fontSize: 11, color: '#dc2626', borderColor: '#fca5a5' }}
          onClick={(e) => { e.stopPropagation(); askKill(r); }}>끊기</button>) };
    return [[kill, ...COLS_BLOCK], [kill, ...COLS_TRAN]];
  }, [askKill]);

  const s = sum?.server?.[0] || {};
  const oc = sum?.open_tran_cnt?.[0] || {};
  const dataF = (sum?.files || []).find((f) => f.kind === 'ROWS') || {};
  const logF = (sum?.files || []).find((f) => f.kind === 'LOG') || {};
  const cust = sum?.customer_locks || [];
  const custEsc = cust.reduce((a, r) => a + Number(r.esc_done || 0), 0);
  const custWait = cust.reduce((a, r) => a + Number(r.row_wait_sec || 0) + Number(r.page_wait_sec || 0), 0);
  const trans = (sum?.open_tran || []).map((r) => ({ ...r, program_nm: r.program || '(이름 없음)', open_txt: fmtSec(r.open_sec) }));
  const btn = { padding: '4px 10px', height: 26 };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative', background: '#fff' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', borderBottom: '1px solid #e5e7eb', flexWrap: 'wrap' }}>
        <b style={{ fontSize: 15 }}>🩺 DB 상태</b>
        <span style={{ fontSize: 12, color: '#64748b' }}>주인 계정 전용</span>
        <select value={cc} onChange={(e) => setCc(e.target.value)} style={{ height: 26, fontSize: 12 }}>
          {servers.map((x) => <option key={x.cc_id} value={x.cc_id}>{x.cc_id === 'CCSFG' ? 'CCSFG (신규 서버)' : x.cc_id}</option>)}
        </select>
        {[['now', '지금 상태'], ['online', '지금 접속자'], ['log', '기록 (10일)'], ['jobs', '예약 작업']].map(([k, label]) => (
          <button key={k} type="button" className="tbtn" onClick={() => { setTab(k); setSel(null); }}
            style={{ ...btn, fontWeight: tab === k ? 800 : 400, borderColor: tab === k ? '#184221' : undefined, color: tab === k ? '#184221' : undefined }}>{label}</button>
        ))}
        <span style={{ flex: 1 }} />
        {(tab === 'now' || tab === 'online') && (
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 3, cursor: 'pointer' }}>
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />30초마다 새로고침
          </label>
        )}
        {at && (tab === 'now' || tab === 'online') && <span style={{ fontSize: 11, color: '#9ca3af' }}>{at} 기준</span>}
        <button type="button" className="tbtn" style={btn} onClick={() => (tab === 'now' ? loadNow() : tab === 'online' ? loadOnline() : tab === 'log' ? loadLog() : loadJobs())}>새로고침</button>
        <button type="button" className="tbtn" style={btn} onClick={onClose}>닫기</button>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '10px 14px', background: '#f3f4f6' }}>
        {tab === 'now' && (<>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 8, marginBottom: 10 }}>
            <Card label="지금 막힘" value={sum ? `${numFmt(s.blocked)}건` : '-'} sub={sum ? (s.blocked ? '아래 막힘 사슬을 보세요' : '막힌 요청 없음') : ''} warn={s.blocked > 0} />
            <Card label="10초 넘게 열린 트랜잭션" value={sum ? `${numFmt(oc.total)}개` : '-'} sub={sum ? `그중 쓰는 중 ${numFmt(oc.writing || 0)}개` : ''} warn={(oc.writing || 0) > 0} />
            <Card label="접속" value={sum ? `${numFmt(s.sessions)}개` : '-'} sub={s.machine ? `${s.machine} · ${s.db}` : ''} />
            <Card label="SQL Server 메모리" value={s.sql_mb ? `${numFmt(Math.round(s.sql_mb / 1024))}GB` : '-'} sub={s.total_mb ? `서버 ${numFmt(Math.round(s.total_mb / 1024))}GB · 남은 ${numFmt(Math.round(s.free_mb / 1024))}GB` : ''} warn={s.total_mb && s.free_mb < 1024} />
            <Card label="DB 크기" value={dataF.size_mb ? `${numFmt(Math.round(dataF.size_mb / 1024))}GB` : '-'} sub={logF.size_mb ? `로그 ${numFmt(logF.used_mb)}/${numFmt(logF.size_mb)}MB 사용` : ''} />
            <Card label="고객 표 잠금 (서버 시작 뒤)" value={sum ? `${numFmt(custWait)}초` : '-'} sub={sum ? `표 잠금 확대 ${custEsc}번 · 시작 ${String(s.started || '').slice(0, 16)}` : ''} warn={custEsc > 0} />
          </div>
          <Sec title="막힘 사슬" note="막는 세션의 프로그램·PC 가 원인 — 'CCSFG-WEB' 이면 이 웹, 이름이 비면 포스·예전 프로그램 · 줄을 누르면 SQL · [끊기]는 막는 세션을 끊음" h={sum?.blocking?.length ? 150 : 40}>
            {sum?.blocking?.length
              ? <DataGrid menuId={MENU_ID} gridId="blocking" columns={colsBlock} data={sum.blocking} showFooter={false} onRowClick={(r) => setSel({ title: `세션 ${r.wait_sid} ← 막는 세션 ${r.block_sid}`, a: r.wait_sql, b: r.block_sql, why: r.kill_why })} />
              : <div style={{ padding: '10px 6px', fontSize: 12.5, color: '#15803d' }}>{sum ? '✓ 지금 막힌 요청이 없습니다.' : '불러오는 중…'}</div>}
          </Sec>
          <Sec title="10초 넘게 열린 트랜잭션 (위 30개)" note="쓰기(KB)·잡은 잠금이 0 이면 조회만 하고 쉬는 연결이라 해가 없음 · 쓰는 중인 것이 위로 · 🔒 는 예약 작업·서버 작업 등이라 끊을 수 없음" h={200}>
            <DataGrid menuId={MENU_ID} gridId="open_tran" columns={colsTran} data={trans} showFooter={false}
              onRowClick={(r) => setSel({ title: `세션 ${r.sid} · ${r.program_nm} · ${r.host}`, b: r.last_sql, why: r.kill_why })} emptyMessage={sum ? '없음' : '불러오는 중…'} />
          </Sec>
          {sel && (
            <div style={{ background: '#fff', border: '1px solid #cbd5e1', borderRadius: 8, padding: '8px 10px', marginBottom: 10, fontSize: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}>
                <b>{sel.title}</b><span style={{ flex: 1 }} />
                <button type="button" className="tbtn" style={{ padding: '2px 8px' }} onClick={() => setSel(null)}>닫기</button>
              </div>
              {sel.why && <div style={{ color: '#92400e', background: '#fffbeb', padding: '4px 6px', marginBottom: 6 }}>🔒 끊을 수 없음: {sel.why}</div>}
              {sel.a !== undefined && <><div style={{ color: '#64748b' }}>기다리는 SQL</div><pre style={{ whiteSpace: 'pre-wrap', margin: '2px 0 8px', fontSize: 11, background: '#f8fafc', padding: 6 }}>{sel.a || '(없음)'}</pre></>}
              <div style={{ color: '#64748b' }}>{sel.a !== undefined ? '막는 세션의 마지막 SQL' : '마지막 SQL'}</div>
              <pre style={{ whiteSpace: 'pre-wrap', margin: '2px 0 0', fontSize: 11, background: '#f8fafc', padding: 6 }}>{sel.b || '(없음)'}</pre>
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Sec title="프로그램별 접속" h={200}>
              <DataGrid menuId={MENU_ID} gridId="programs" columns={COLS_PROG} data={sum?.programs || []} showFooter={false} emptyMessage={sum ? '없음' : '불러오는 중…'} />
            </Sec>
            <Sec title="잠금 대기 많은 표" note="서버 시작 뒤 누적" h={200}>
              <DataGrid menuId={MENU_ID} gridId="top_waits" columns={COLS_TOP} data={sum?.top_waits || []} showFooter={false} emptyMessage={sum ? '잠금 대기 없음' : '불러오는 중…'} />
            </Sec>
          </div>
          <Sec title="고객 표(CUSTOMER · CUSTOMER_ENTRY) 잠금 통계" note="서버 시작 뒤 누적 · 표 잠금 확대가 늘면 대량 작업(예: 매월 1일 포인트 소멸)이 표 전체를 잠근 것" h={190}>
            <DataGrid menuId={MENU_ID} gridId="customer_locks" columns={COLS_CUST} data={cust} showFooter={false} emptyMessage={sum ? '없음' : '불러오는 중…'} />
          </Sec>
        </>)}

        {tab === 'online' && (<>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 220px))', gap: 8, marginBottom: 10 }}>
            <Card label="지금 쓰는 중" value={online ? `${numFmt(online.using)}곳` : '-'} sub={online ? `최근 ${online.idle_min}분 안에 사용` : ''} />
            <Card label="로그인되어 있음" value={online ? `${numFmt(online.total)}곳` : '-'} sub={online ? `${online.timeout_min}분 동안 안 쓰면 저절로 로그아웃` : ''} />
            <Card label="아이디 수" value={online ? `${numFmt(online.people)}개` : '-'} sub="한 아이디로 여러 곳에서 접속할 수 있음" />
          </div>
          <Sec title="지금 접속자" note="이 웹에 로그인한 사람만(포스·예전 프로그램은 [지금 상태]의 프로그램별 접속) · 센터 고르기와 상관없음 · 창을 그냥 닫은 사람은 잠시 남아 보임" h={560}>
            <DataGrid menuId={MENU_ID} gridId="online" columns={COLS_ONLINE} data={online?.rows || []} showFooter={false} cancelField="" excelName="지금접속자"
              emptyMessage={online ? '없음' : '불러오는 중…'} />
          </Sec>
        </>)}

        {tab === 'log' && (<>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, fontSize: 12, flexWrap: 'wrap' }}>
            <select value={logFlt.day} onChange={(e) => setLogFlt((p) => ({ ...p, day: e.target.value }))} style={{ height: 26, fontSize: 12 }}>
              <option value="">모든 날짜</option>{logDays.map((d) => <option key={d}>{d}</option>)}
            </select>
            {[['kind', '모든 구분', ['막힘', '오래 실행']], ['who', '모든 곳', ['웹', '포스·예전 프로그램', '서버 작업·기타']]].map(([k, all, opts]) => (
              <select key={k} value={logFlt[k]} onChange={(e) => setLogFlt((p) => ({ ...p, [k]: e.target.value }))} style={{ height: 26, fontSize: 12 }}>
                <option value="">{all}</option>{opts.map((o) => <option key={o}>{o}</option>)}
              </select>
            ))}
            <b>{numFmt(logRows.length)}건</b>
            <span style={{ flex: 1 }} />
            {logs && !logs.on && <span style={{ color: '#dc2626', fontWeight: 700 }}>지금은 기록하지 않습니다 (WEBCC_DB_WATCH=N)</span>}
            {logs?.on && (logs.centers || []).map((c) => (
              <span key={c.cc_id} title={c.error} style={{ color: c.error ? '#dc2626' : '#15803d' }}>{c.error ? `⚠ ${c.cc_id} 확인 못 함` : `● ${c.cc_id} 살펴보는 중`}{c.ok ? ` · ${c.ok.slice(11)}` : ''}</span>
            ))}
          </div>
          <Sec title="막힘 · 오래 걸린 실행" note={`센터 고르기와 상관없음 · 막힘 = 다른 작업을 ${logs?.rule?.block ?? 5}초 넘게 기다리게 함 · 오래 실행 = ${logs?.rule?.long ?? 30}초 넘게 돎 · ${logs?.rule?.interval ?? 10}초마다 확인해 그보다 짧은 것은 빠질 수 있음`} h={logSel ? 300 : 520}>
            <DataGrid menuId={MENU_ID} gridId="watch_log" columns={COLS_LOG} data={logRows} showFooter={false} excelName="DB_막힘_오래걸린실행"
              onRowClick={(r) => { setLogSel(r); setCopied(false); }} emptyMessage={logs ? '기록이 없습니다.' : '불러오는 중…'} />
          </Sec>
          {logSel && (
            <div style={{ background: '#fff', border: '1px solid #cbd5e1', borderRadius: 8, padding: '8px 10px', marginBottom: 10, fontSize: 12, lineHeight: 1.6 }}>
              <div style={{ display: 'flex', alignItems: 'center', marginBottom: 4 }}>
                <b>{logSel.kind} · {logSel.who} · {logSel.begin}{logSel.end ? ` ~ ${logSel.end.slice(11)}` : ''} ({logSel.sec_txt})</b><span style={{ flex: 1 }} />
                <button type="button" className="tbtn" style={{ padding: '2px 8px' }} onClick={() => setLogSel(null)}>닫기</button>
              </div>
              <div>PC {logSel.host || '-'} · IP {logSel.ip || '-'} · 프로그램 {logSel.program || '(이름 없음)'} · 로그인 {logSel.login} · 세션 {logSel.sid}{logSel.h_id ? ` · 본사 ${logSel.h_id}` : ''}{logSel.s_id ? ` · 브랜드 ${logSel.s_id}` : ''}</div>
              {logSel.path && <div style={{ wordBreak: 'break-all' }}>웹 주소 {logSel.path}{logSel.query ? `?${logSel.query}` : ''}</div>}
              {logSel.kind === '막힘'
                ? <div>가장 오래 기다린 시간 {fmtLen(logSel.wait_max)} · 한꺼번에 기다린 수 최대 {logSel.waiters} · 기다린 PC {(logSel.wait_hosts || []).join(', ') || '-'}{logSel.idle ? ' · 실행은 끝났는데 저장을 마무리하지 않고 잡고 있던 연결' : ''}</div>
                : <div>CPU {fmtLen(logSel.cpu_sec)} · 읽은 양 {numFmt(logSel.reads)}쪽{logSel.wait_type ? ` · 대기 ${logSel.wait_type}` : ''}</div>}
              {logSel.who_kind !== '서버 작업·기타' && (
                <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 6, padding: '6px 8px', margin: '6px 0' }}>
                  <div style={{ display: 'flex', alignItems: 'center' }}><b>알림 글</b><span style={{ flex: 1 }} />
                    <button type="button" className="tbtn" style={{ padding: '2px 8px' }} onClick={copyNotice}>{copied ? '복사했습니다' : '알림 글 복사'}</button></div>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{noticeText(logSel)}</div>
                </div>
              )}
              <div style={{ color: '#64748b' }}>실행한 SQL{logSel.proc ? ` (프로시저 ${logSel.proc})` : ''}</div>
              <pre style={{ whiteSpace: 'pre-wrap', margin: '2px 0 0', fontSize: 11, background: '#f8fafc', padding: 6 }}>{logSel.sql || '(없음)'}</pre>
            </div>
          )}
        </>)}

        {tab === 'jobs' && (<>
          <Sec title="SQL Agent 예약 작업" note="마지막 결과 · 걸린 시간 · 다음 실행" h={300}>
            {jobs?.jobs_error
              ? <div style={{ padding: 8, color: '#dc2626', fontSize: 12 }}>작업 목록을 읽지 못했습니다(msdb 권한): {jobs.jobs_error}</div>
              : <DataGrid menuId={MENU_ID} gridId="jobs" columns={COLS_JOB} data={jobs?.jobs || []} showFooter={false} emptyMessage={jobs ? '없음' : '불러오는 중…'} />}
          </Sec>
          <Sec title="예약 작업 기록 (TRACKING_SP · SHINHWA 본사 작업 줄, 최근 3개월)" note="코드가 0 이 아니면 오류 · 예: 포인트 소멸 '업데이트 완료'" h={300}>
            <DataGrid menuId={MENU_ID} gridId="tracking" columns={COLS_TRACK} data={jobs?.tracking || []} showFooter={false} emptyMessage={jobs ? '기록 없음' : '불러오는 중…'} />
          </Sec>
        </>)}
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={!!ask} type="warning" message={ask?.message} onConfirm={doKill} onCancel={() => setAsk(null)} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default DbStatus;
