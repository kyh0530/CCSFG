import React, { useState, useEffect, useCallback, useRef } from 'react';
import MobileToolbar from './MobileToolbar';
import AlertDialog from './AlertDialog';
import PwaInstallBanner from './PwaInstallBanner';
import { apiFetchRaw } from './fetchUtils';
import { BRAND } from './mobileUtils';
import {
  useBriefPlayer, playBrief, playNotice, pauseBrief, nextRate, primeAudio, makeBrief, fmtSec, clearCachedStatus,
  waitWhile, stopWaiting,
  briefBasisTxt,
  takeBriefOpen,
} from './briefPlayer';
import { useBriefFeedback, FeedbackButtons, FeedbackMessage } from './BriefFeedback';

/**
 * BriefMobile – AI 매출 브리핑 (브리핑 듣기 · 설정)  ※ 메뉴가 아닌 특수 화면 '_ai_brief'
 *
 * 브리핑 듣기 (2026-10-01 — 배치 대신 누를 때 만든다)
 *   - 날짜를 고른다 (오늘 ~ 최근 30일). 지난 날짜 = 그날의 '일일 보고' 하나
 *   - 오늘 = 영업 시작 / 중간 보고 / 마감 보고 (처음엔 매장 영업 상태로 골라 둔다)
 *   - [듣기] → 처음이면 10~30초 걸려 만들고 재생, 한 번 만든 건 저장된 음성 바로 재생
 * 설정
 *   - 알림 시점과 시각: 하나라도 체크하고 저장하면 그 시각에 이 휴대폰으로 "들어 보세요" 알림 (도착 알림 칸 없음)
 *   - 목소리(성별·타입·미리듣기), 업종
 * 본사 계정: 매장 '전체'면 본사(브랜드) 브리핑, 매장을 고르면 그 매장 브리핑. 매장 화면에는 금액·한도를 보이지 않는다.
 */
const WD = '일월화수목금토';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

const isPwa = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
const addDays = (s, n) => {
  const d = new Date(`${s}T00:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dayTxt = s => {
  const d = new Date(`${s}T00:00:00`);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})`;
};

const BriefMobile = ({ user, onBack, onMenuOpen }) => {
  const isShopUser = user?.ccu_st === 'S' || user?.ccu_st === 'U';
  const [open] = useState(() => takeBriefOpen());
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: isShopUser ? (user?.shop_id || '') : 'ALL',
  });
  const [tab, setTab] = useState(open.tab || 'list');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState(null);
  const [trialLeft, setTrialLeft] = useState(null);   // 무료 체험 남은 횟수 (만들 때마다 갱신)
  const [meta, setMeta] = useState(null);
  const [form, setForm] = useState(null);
  const [date, setDate] = useState(open.date || '');
  const [slot, setSlot] = useState(open.slot || '');
  const [dayRows, setDayRows] = useState([]);
  const [making, setMaking] = useState(false);
  const [note, setNote] = useState('');
  const [showText, setShowText] = useState(true);
  const fb = useBriefFeedback();
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const player = useBriefPlayer();
  const previewRef = useRef(null);
  const ctrlRef = useRef(null);
  const dayCtrlRef = useRef(null);

  const target = {
    h_id: filters.h_id, s_id: filters.s_id,
    shop_id: (filters.shop_id || 'ALL').includes(',') ? '' : (filters.shop_id || 'ALL'),
  };
  const tkey = `${target.h_id}|${target.s_id}|${target.shop_id}`;

  useEffect(() => () => {
    ctrlRef.current?.abort();
    dayCtrlRef.current?.abort();
    previewRef.current?.pause();
  }, []);

  /* ── 상태·설정 정보 ── */
  const load = useCallback(async () => {
    if (!target.h_id || !target.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!target.shop_id) { showMsg('매장을 하나 고르세요.', 'warning'); return; }
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };
    setLoading(true);
    try {
      const [st, mt] = await Promise.all([
        apiFetchRaw('/api/ai-brief/status', target, opts),
        apiFetchRaw('/api/ai-brief/meta', null, opts),
      ]);
      setStatus(st); setTrialLeft(null);
      setMeta(mt);
      const vs = (mt?.voices || []).map(v => v.voice_cd);
      setForm({
        voice_cd: (st.voice_cd && vs.includes(st.voice_cd)) ? st.voice_cd : (mt?.default_voice || vs[0] || ''),
        biz_type: st.biz_type || '',
        slots: (st.slots || []).map(s => ({ ...s })),
      });
      setDate(prev => (prev && prev >= addDays(st.today_date, -(st.max_past_days || 30)) && prev <= st.today_date)
        ? prev : st.today_date);
      setSlot(prev => ((st.today_slots || []).some(x => x.slot_cd === prev) ? prev : (st.today_slot || '')));
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      if (ctrlRef.current === ctrl) setLoading(false);
    }
  }, [tkey]);  // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  /* ── 고른 날짜에 이미 만든 브리핑 ── */
  useEffect(() => {
    if (!status || !date) return undefined;
    dayCtrlRef.current?.abort();
    const ctrl = new AbortController();
    dayCtrlRef.current = ctrl;
    setNote('');
    apiFetchRaw('/api/ai-brief/history', { ...target, brief_date: date }, { signal: ctrl.signal })
      .then(d => setDayRows(d?.rows || []))
      .catch(() => {});
    return () => ctrl.abort();
  }, [status, date, tkey]);  // eslint-disable-line react-hooks/exhaustive-deps

  const isToday = status && date === status.today_date;
  const minDate = status ? addDays(status.today_date, -(status.max_past_days || 30)) : '';
  const curCd = isToday ? slot : 'DAY';
  const slotNm = cd => (cd === 'DAY' ? (status?.day_slot_nm || '일일 보고')
    : ((status?.today_slots || []).find(x => x.slot_cd === cd)?.slot_nm || cd));
  const brief = dayRows.find(b => b.slot_cd === curCd) || null;
  const isCur = brief && player.briefId === brief.brief_id;
  const playing = isCur && player.playing;
  const progress = isCur && player.duration ? Math.min(player.current / player.duration, 1) : 0;

  /* ── 듣기: 있으면 그대로, 없으면 지금 만들고 재생 ── */
  const listen = useCallback(async () => {
    if (playing) { pauseBrief(); return; }
    primeAudio();                       // iOS: 누른 순간에 재생기를 깨워 둔다
    setMaking(true); setNote('');
    const cancelWait = waitWhile(target);   // 응답이 늦으면(새로 만드는 중) '만들고 있어요' + 잔잔한 배경음
    try {
      const d = await makeBrief(target, date, isToday ? slot : null);
      cancelWait();
      if (d?.trial) setTrialLeft(d.trial_remain ?? 0);
      const b = d?.brief;
      if (!b) {                          // 마감 전·만드는 중·AI 연결 실패 — 안내만
        if (d?.message) setNote(d.message);
        if (d?.notice) playNotice(target, d.notice);
        else stopWaiting();
        return;
      }
      setDayRows(prev => [b, ...prev.filter(x => x.brief_id !== b.brief_id && x.slot_cd !== b.slot_cd)]);
      clearCachedStatus();
      if (b.message) setNote(b.message);
      if (b.has_audio) playBrief(b);
      else if (b.notice) playNotice(target, b.notice);
      else stopWaiting();
    } catch (e) {
      stopWaiting();
      showMsg(e.message, 'error');
    } finally {
      cancelWait();
      setMaking(false);
    }
  }, [playing, tkey, date, slot, isToday]);  // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 이 휴대폰 알림 구독 (권한 → 구독 정보) — 안 되면 null ── */
  const getDevice = async () => {
    if (!isPwa() || !('serviceWorker' in navigator) || !('PushManager' in window)) return null;
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return null;
    const { publicKey } = await apiFetchRaw('/api/notify/vapid-key');
    const reg = await navigator.serviceWorker.ready;
    const s = (await reg.pushManager.getSubscription())
      || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
    return s.toJSON();
  };

  /* ── 설정 저장 ── */
  const save = useCallback(async () => {
    if (!form) return;
    for (const s of form.slots) {
      if (s.use_yn === 'Y' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.send_time || '')) {
        showMsg(`${s.slot_nm} 알림 시각을 넣으세요.`, 'warning'); return;
      }
    }
    const anyOn = form.slots.some(s => s.use_yn === 'Y');
    setLoading(true);
    try {
      let dev = null;
      if (anyOn) {
        try { dev = await getDevice(); } catch { dev = null; }
      }
      await apiFetchRaw('/api/ai-brief/settings', null, {
        method: 'POST',
        body: JSON.stringify({
          ...target, voice_cd: form.voice_cd || '', biz_type: form.biz_type || '',
          slots: form.slots.map(s => ({ slot_cd: s.slot_cd, use_yn: s.use_yn, send_time: s.send_time })),
          endpoint: dev?.endpoint, p256dh: dev?.keys?.p256dh, auth: dev?.keys?.auth,
        }),
      });
      clearCachedStatus();
      if (!anyOn) showMsg('저장했습니다. 브리핑 알림은 보내지 않습니다.', 'success');
      else if (dev) showMsg('저장했습니다. 체크한 시각에 이 휴대폰으로 브리핑 알림을 보내 드립니다.', 'success');
      else showMsg(isPwa()
        ? '저장했지만 알림 권한이 꺼져 있어 알림은 가지 않습니다.\n휴대폰 설정에서 이 앱의 알림을 허용해 주세요.'
        : '저장했지만 알림은 홈 화면에 추가한 앱에서만 받을 수 있습니다.\n아래 안내대로 홈 화면에 추가한 뒤 다시 저장해 주세요.',
      'warning');
      load();
    } catch (e) {
      showMsg(e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [form, tkey, load]);  // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 목소리 미리듣기 (목소리마다 서버가 한 번 만들어 둔 파일) ── */
  const preview = useCallback((voice) => {
    if (!previewRef.current) previewRef.current = new Audio();
    const a = previewRef.current;
    a.pause();
    const url = `/api/ai-brief/voice-preview?${new URLSearchParams({ ...target, voice_cd: voice })}`;
    a.src = url;
    a.play().catch(() => {
      apiFetchRaw(url)
        .then(() => showMsg('미리듣기를 재생하지 못했습니다. 한 번 더 눌러 주세요.', 'error'))
        .catch(e => showMsg(e.name === 'SyntaxError'
          ? '미리듣기를 재생하지 못했습니다. 한 번 더 눌러 주세요.' : '미리듣기를 만들지 못했습니다.\n' + e.message, 'error'));
    });
  }, [tkey]);  // eslint-disable-line react-hooks/exhaustive-deps

  const isHqTarget = target.shop_id === 'ALL';
  const voices = meta?.voices || [];
  const curVoice = voices.find(v => v.voice_cd === form?.voice_cd)
    || voices.find(v => v.voice_cd === meta?.default_voice) || voices[0];
  const curGender = curVoice?.gender || '';
  const genders = voices.filter((v, i) => voices.findIndex(x => x.gender === v.gender) === i);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f4f6f9',
                  fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>
      <style>{`@keyframes briefSpin{to{transform:rotate(360deg)}}`}</style>
      <MobileToolbar
        user={user} title="AI 매출 브리핑" filters={filters} onFilterChange={setFilters}
        onSearch={load} onBack={onBack} onMenuOpen={onMenuOpen} dateMode="none"
        skipValidation   /* 매장 빈칸 = 본사(브랜드) 브리핑이라 매장 필수 검사를 건너뛴다 (브랜드 검사는 load 에서) */
      />
      <div style={s.tabs}>
        {[['list', '브리핑 듣기'], ['settings', '설정']].map(([k, nm]) => (
          <button type="button" key={k} style={{ ...s.tab, ...(tab === k ? s.tabOn : {}) }}
            onClick={() => setTab(k)}>{nm}</button>
        ))}
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '8px 12px 0', WebkitOverflowScrolling: 'touch' }}>
        <div style={s.targetNm}>
          {isHqTarget ? '본사(브랜드) 브리핑' : '매장 브리핑'}
          {!isShopUser && <span style={{ color: '#9ca3af', fontWeight: 400 }}> · 🔍 에서 매장을 고르면 그 매장 브리핑</span>}
        </div>
        {loading && !status && <div style={s.empty}>불러오는 중...</div>}
        {status && !status.allowed && <div style={s.empty}>{status.reason || 'AI 기능을 쓸 수 없는 매장입니다.'}</div>}
        {status?.allowed && status.trial && (
          <div style={s.trialBox}>
            {trialLeft === null ? status.trial_msg
              : trialLeft > 0 ? `무료 체험 중이에요. 새로 만드는 브리핑 ${trialLeft}회 남았습니다.`
              : '무료 체험을 모두 쓰셨습니다. 계속 쓰시려면 설치 대리점에 문의해 주세요. 체험 중에 만든 브리핑은 다시 들으실 수 있습니다.'}
          </div>
        )}

        {/* ── 브리핑 듣기 ── */}
        {tab === 'list' && status?.allowed && date && (
          <>
            <div style={s.dateBar}>
              <button type="button" style={s.dayBtn} disabled={date <= minDate}
                onClick={() => setDate(addDays(date, -1))}>‹</button>
              <label style={s.dateLbl}>
                <span style={s.dateTxt}>{dayTxt(date)}</span>
                {isToday && <span style={s.todayBadge}>오늘</span>}
                <input type="date" value={date} min={minDate} max={status.today_date} style={s.dateInput}
                  onChange={e => { if (e.target.value) setDate(e.target.value); }} />
              </label>
              <button type="button" style={s.dayBtn} disabled={date >= status.today_date}
                onClick={() => setDate(addDays(date, 1))}>›</button>
            </div>

            {isToday ? (
              <div style={s.chips}>
                {(status.today_slots || []).map(x => (
                  <button type="button" key={x.slot_cd} disabled={making}
                    style={{ ...s.chip, ...(x.slot_cd === slot ? s.chipOn : {}) }}
                    onClick={() => { setSlot(x.slot_cd); setNote(''); }}>{x.slot_nm}</button>
                ))}
              </div>
            ) : (
              <div style={s.dayKind}>{slotNm('DAY')} · 그날 하루를 정리해 드립니다</div>
            )}

            <button type="button" style={{ ...s.mainBtn, ...(making ? s.mainBtnBusy : {}) }} disabled={making}
              onClick={listen}>
              {making ? (
                <><span style={s.spin} /> 브리핑을 만드는 중… (10~30초)</>
              ) : (
                <><span style={{ fontSize: 18 }}>{playing ? '❚❚' : '▶'}</span>
                  {playing ? '일시정지' : `${slotNm(curCd)} 듣기`}</>
              )}
            </button>
            {!brief && !making && (
              <div style={s.hint}>처음 들을 때 AI가 매출을 분석해 만들고, 그다음부터는 저장된 음성을 바로 들려 드립니다.</div>
            )}
            {note && <div style={s.warn}>{note}</div>}

            {brief && (
              <div style={s.box}>
                <div style={s.metaRow}>
                  <span style={s.when}>{slotNm(brief.slot_cd)}</span>
                  {briefBasisTxt(brief) && <span style={{ fontSize: 11.5, color: '#6b7280' }}>{briefBasisTxt(brief)}</span>}
                  {isCur && player.duration > 0 && (
                    <span style={s.time}>{fmtSec(player.current)} / {fmtSec(player.duration)}</span>
                  )}
                  {brief.has_audio && (
                    <button type="button" style={s.rateBtn} onClick={nextRate}>
                      {player.rate.toFixed(2).replace(/0$/, '')}x</button>
                  )}
                </div>
                {isCur && <div style={s.barWrap}><div style={{ ...s.bar, width: `${progress * 100}%` }} /></div>}
                {isCur && player.error && <div style={s.err}>{player.error}</div>}
                {brief.brief_text && (
                  <>
                    <button type="button" style={s.textToggle} onClick={() => setShowText(v => !v)}>
                      {showText ? '문장 접기 ▴' : '문장으로 보기 ▾'}
                    </button>
                    {showText && <div style={s.text}>{brief.brief_text}</div>}
                  </>
                )}
                {brief.gen_st !== 'N' && <div style={s.fbRow}>
                  <FeedbackButtons brief={brief} fb={fb} ask="이 브리핑 어떠셨어요?" />
                </div>}
                {brief.gen_st !== 'N' && <FeedbackMessage brief={brief} fb={fb} />}
              </div>
            )}
          </>
        )}

        {/* ── 설정 ── */}
        {tab === 'settings' && status?.allowed && form && (
          <>
            <div style={s.box}>
              <div style={s.label}>브리핑 알림</div>
              {form.slots.map((sl, i) => (
                <div key={sl.slot_cd} style={s.slotRow}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1 }}>
                    <input type="checkbox" checked={sl.use_yn === 'Y'}
                      onChange={e => setForm(f => ({ ...f, slots: f.slots.map((x, j) => j === i ? { ...x, use_yn: e.target.checked ? 'Y' : 'N' } : x) }))} />
                    {sl.slot_nm}
                  </label>
                  <input type="time" value={sl.send_time || ''} disabled={sl.use_yn !== 'Y'} style={s.timeInput}
                    onChange={e => setForm(f => ({ ...f, slots: f.slots.map((x, j) => j === i ? { ...x, send_time: e.target.value } : x) }))} />
                </div>
              ))}
              <div style={s.hint}>
                체크한 시각에 이 휴대폰으로 "브리핑을 들어 보세요" 알림을 보내 드립니다. 알림을 누르면 바로 들을 수 있어요.
                체크하지 않아도 [브리핑 듣기]에서 언제든 들을 수 있습니다.
              </div>
              {!isPwa() && <div style={{ marginTop: 8 }}><PwaInstallBanner dismissible={false} /></div>}
            </div>

            <div style={s.box}>
              <div style={s.label}>목소리</div>
              {meta && meta.tts_ready === false && (
                <div style={s.warn}>
                  음성 기능이 아직 준비되지 않아 지금은 브리핑이 글로만 나갑니다.
                  {!isShopUser && meta.tts_reason ? `\n(${meta.tts_reason})` : ' 본사나 설치 대리점에 문의해 주세요.'}
                </div>
              )}
              {voices.length > 0 && (
                <>
                  <div style={s.slotRow}>
                    <span style={s.fieldNm}>성별</span>
                    <select value={curGender} style={{ ...s.select, flex: 1 }}
                      onChange={e => {
                        const first = voices.find(v => v.gender === e.target.value);
                        if (first) setForm(f => ({ ...f, voice_cd: first.voice_cd }));
                      }}>
                      {genders.map(g => <option key={g.gender} value={g.gender}>{g.gender_nm}</option>)}
                    </select>
                  </div>
                  <div style={s.slotRow}>
                    <span style={s.fieldNm}>목소리 타입</span>
                    <select value={curVoice?.voice_cd || ''} style={{ ...s.select, flex: 1 }}
                      onChange={e => setForm(f => ({ ...f, voice_cd: e.target.value }))}>
                      {voices.filter(v => v.gender === curGender).map(v => (
                        <option key={v.voice_cd} value={v.voice_cd}>{v.type_nm}</option>
                      ))}
                    </select>
                    <button type="button" style={{ ...s.smallBtn, ...(meta?.tts_ready === false ? { opacity: 0.4 } : {}) }}
                      disabled={meta?.tts_ready === false || !curVoice}
                      onClick={() => preview(curVoice.voice_cd)}>▶ 미리듣기</button>
                  </div>
                </>
              )}
            </div>

            {!isHqTarget && (
              <div style={s.box}>
                <div style={s.label}>업종</div>
                <select value={form.biz_type} style={s.select}
                  onChange={e => setForm(f => ({ ...f, biz_type: e.target.value }))}>
                  <option value="">고르지 않음 (공통 제안만)</option>
                  {(meta?.biz_types || []).map(b => <option key={b.biz_type} value={b.biz_type}>{b.biz_nm}</option>)}
                </select>
                <div style={s.hint}>업종을 고르면 그 업종에 맞는 장사 제안이 함께 나옵니다.</div>
              </div>
            )}

            <button type="button" style={s.saveBtn} onClick={save} disabled={loading}>저장</button>
          </>
        )}
        <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BriefMobile;

const s = {
  tabs: { display: 'flex', background: '#fff', borderBottom: '1px solid #e5e7eb', flexShrink: 0 },
  tab: {
    flex: 1, border: 'none', background: 'none', padding: '11px 0', fontSize: 14, color: '#6b7280',
    borderBottom: '2px solid transparent', fontWeight: 600,
  },
  tabOn: { color: '#047857', borderBottomColor: BRAND, fontWeight: 800 },
  targetNm: { fontSize: 12, color: '#374151', fontWeight: 700, margin: '4px 2px 8px' },
  empty: { textAlign: 'center', color: '#9ca3af', fontSize: 13, padding: '40px 12px', lineHeight: 1.6 },
  trialBox: { margin: '8px 12px 0', padding: '9px 12px', borderRadius: 10, background: '#fffbeb',
              border: '1px solid #fde68a', color: '#92400e', fontSize: 12.5, lineHeight: 1.55 },
  dateBar: {
    display: 'flex', alignItems: 'center', gap: 8, background: '#fff', borderRadius: 12, padding: '8px 10px',
    marginBottom: 10, boxShadow: '0 1px 3px rgba(0,0,0,.06)',
  },
  dayBtn: {
    width: 36, height: 36, borderRadius: 10, border: '1px solid #e5e7eb', background: '#f9fafb',
    fontSize: 20, color: '#374151', flexShrink: 0,
  },
  dateLbl: {
    flex: 1, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
    height: 36,
  },
  dateTxt: { fontSize: 15, fontWeight: 800, color: '#111827' },
  todayBadge: { fontSize: 11, fontWeight: 700, color: '#fff', background: BRAND, borderRadius: 8, padding: '1px 7px' },
  dateInput: { position: 'absolute', inset: 0, opacity: 0, width: '100%', height: '100%' },
  chips: { display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' },
  chip: {
    flex: 1, minWidth: 90, border: '1px solid #e5e7eb', background: '#fff', color: '#374151', borderRadius: 18,
    fontSize: 13, padding: '7px 10px', fontWeight: 600,
  },
  chipOn: { borderColor: BRAND, background: '#ecfdf5', color: '#047857', fontWeight: 800 },
  dayKind: { fontSize: 12.5, color: '#047857', fontWeight: 700, margin: '0 2px 10px' },
  mainBtn: {
    width: '100%', height: 54, borderRadius: 14, border: 'none',
    background: `linear-gradient(135deg, ${BRAND}, #00a87e)`, color: '#fff',
    fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
    marginBottom: 8, boxShadow: '0 4px 12px rgba(0,168,126,.25)',
  },
  mainBtnBusy: { background: '#9ca3af', fontSize: 14, boxShadow: 'none' },
  spin: {
    width: 16, height: 16, borderRadius: '50%', border: '2px solid rgba(255,255,255,.5)',
    borderTopColor: '#fff', animation: 'briefSpin 0.8s linear infinite', display: 'inline-block',
  },
  box: { background: '#fff', borderRadius: 12, padding: '12px 14px', marginBottom: 10, boxShadow: '0 1px 3px rgba(0,0,0,.06)' },
  metaRow: { display: 'flex', alignItems: 'center', gap: 8 },
  when: { fontSize: 13, color: '#111827', fontWeight: 800 },
  time: { fontSize: 11.5, color: '#6b7280', marginLeft: 'auto' },
  rateBtn: {
    marginLeft: 'auto', border: '1px solid #a7f3d0', background: '#f0fdf9', color: '#059669', borderRadius: 8,
    fontSize: 12, fontWeight: 700, padding: '3px 8px',
  },
  barWrap: { height: 4, background: '#e5e7eb', borderRadius: 2, marginTop: 8, overflow: 'hidden' },
  bar: { height: '100%', background: BRAND, transition: 'width .3s linear' },
  err: { fontSize: 12, color: '#dc2626', marginTop: 6 },
  textToggle: { border: 'none', background: 'none', color: '#6b7280', fontSize: 12, padding: '8px 0 0' },
  text: {
    fontSize: 13.5, color: '#1f2937', lineHeight: 1.7, background: '#f9fafb', borderRadius: 8,
    padding: '10px 12px', marginTop: 6, whiteSpace: 'pre-wrap', wordBreak: 'keep-all',
  },
  fbRow: { display: 'flex', alignItems: 'center', gap: 6, marginTop: 10, fontSize: 12, flexWrap: 'wrap' },
  label: { fontSize: 13.5, fontWeight: 700, color: '#111827', marginBottom: 6 },
  hint: { fontSize: 11.5, color: '#9ca3af', margin: '2px 2px 8px', lineHeight: 1.5, wordBreak: 'keep-all' },
  warn: {
    fontSize: 12, color: '#b45309', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8,
    padding: '8px 10px', margin: '2px 0 8px', lineHeight: 1.5, whiteSpace: 'pre-line', wordBreak: 'keep-all',
  },
  slotRow: { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', fontSize: 13, color: '#374151' },
  fieldNm: { width: 72, flexShrink: 0, fontSize: 13, color: '#374151', whiteSpace: 'nowrap' },
  timeInput: { height: 30, fontSize: 13, border: '1px solid #d1d5db', borderRadius: 6, padding: '0 6px' },
  smallBtn: {
    border: '1px solid #d1d5db', background: '#fff', borderRadius: 8, fontSize: 12, padding: '4px 10px', color: '#374151',
  },
  select: { width: '100%', height: 34, fontSize: 13, border: '1px solid #d1d5db', borderRadius: 6, padding: '0 6px' },
  saveBtn: {
    width: '100%', height: 46, border: 'none', borderRadius: 12, background: BRAND, color: '#fff',
    fontSize: 15, fontWeight: 800, marginBottom: 10,
  },
};
