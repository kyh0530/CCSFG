import React, { useEffect, useState, useCallback } from 'react';
import { apiFetchRaw } from './fetchUtils';
import {
  useBriefPlayer, playBrief, playNotice, pauseBrief, nextRate, primeAudio, makeBrief, waitWhile, stopWaiting,
  getCachedStatus, setCachedStatus, clearCachedStatus, fmtSec, briefTargetOf, briefBasisTxt,
} from './briefPlayer';
import { useBriefFeedback, FeedbackButtons, FeedbackMessage } from './BriefFeedback';

/**
 * BriefCard – 대시보드 맨 위 "AI 매출 브리핑" 프리미엄 카드
 *
 * - 가운데 둥근 재생 버튼 + 재생 진행 링. 누르면 오늘 브리핑을 그 자리에서 만들어(처음 10~30초) 재생,
 *   한 번 만든 건 저장된 음성 재생. 종류(영업 시작·중간 보고·마감 보고)는 매장 영업 상태로 골라 둔다.
 * - 애니메이션: 카드 등장, 배경 빛 흐름, 대기 중 버튼 숨쉬기, 재생 중 음파 막대, 만드는 중 회전 링·문구 반짝임
 *   (휴대폰 '동작 줄이기' 설정이면 애니메이션을 끈다)
 * - AI 기능을 쓰지 않는 매장(인증 DB "AI 기능 사용" 꺼짐)은 카드를 그리지 않는다
 * props: user, onOpen(tab) — 날짜 골라 듣기·설정 화면 열기
 */
const GOLD = '#fcd34d';
const RING_R = 34;
const RING_C = 2 * Math.PI * RING_R;

const BriefCard = ({ user, onOpen }) => {
  const target = briefTargetOf(user);
  const key = target ? `${target.h_id}|${target.s_id}|${target.shop_id}` : '';
  const [status, setStatus] = useState(() => (key ? getCachedStatus(key) : null));
  const [slot, setSlot] = useState(null);
  const [brief, setBrief] = useState(null);
  const [making, setMaking] = useState(false);
  const [msg, setMsg] = useState('');
  const [showText, setShowText] = useState(false);
  const fb = useBriefFeedback();
  const [trialLeft, setTrialLeft] = useState(null);   // 무료 체험 남은 횟수 (만들 때마다 서버가 알려 줌)
  const player = useBriefPlayer();

  useEffect(() => {
    if (!target || getCachedStatus(key)) return undefined;
    const ctrl = new AbortController();
    apiFetchRaw('/api/ai-brief/status', target, { signal: ctrl.signal })
      .then(d => { if (d) { setCachedStatus(key, d); setStatus(d); } })
      .catch(() => {});
    return () => ctrl.abort();
  }, [key]);  // eslint-disable-line react-hooks/exhaustive-deps

  const curSlot = slot || status?.today_slot || null;
  useEffect(() => {
    if (!status || brief) return;
    const found = (status.today || []).find(b => b.slot_cd === curSlot);
    if (found) setBrief(found);
  }, [status, curSlot]);  // eslint-disable-line react-hooks/exhaustive-deps

  const listen = useCallback(async () => {
    if (brief && player.briefId === brief.brief_id && player.playing) { pauseBrief(); return; }
    primeAudio();                  // iOS: 누른 순간에 재생기를 깨워 둔다 (만드는 동안 기다린 뒤 재생하려고)
    setMaking(true); setMsg('');
    const cancelWait = waitWhile(target);   // 응답이 늦으면(새로 만드는 중) '만들고 있어요' + 잔잔한 배경음
    try {
      const d = await makeBrief(target, status.today_date, curSlot);
      cancelWait();
      if (d?.trial) setTrialLeft(d.trial_remain ?? 0);
      const b = d?.brief;
      if (!b) {                          // 마감 전·만드는 중·AI 연결 실패 — 안내만
        if (d?.message) setMsg(d.message);
        if (d?.notice) playNotice(target, d.notice);
        else stopWaiting();
        return;
      }
      setBrief(b);
      clearCachedStatus();
      if (b.has_audio) playBrief(b);
      else {
        setMsg(b.message || '음성 없이 글로만 남은 브리핑입니다.');
        if (b.brief_text) setShowText(true);
        if (b.notice) playNotice(target, b.notice);
        else stopWaiting();
      }
    } catch (e) {
      stopWaiting();
      setMsg(e.message);
    } finally {
      cancelWait();
      setMaking(false);
    }
  }, [brief, player.briefId, player.playing, status, curSlot]);  // eslint-disable-line react-hooks/exhaustive-deps

  if (!target) {
    // 브랜드가 정해지지 않은 본사·대리점 계정: 브리핑 화면으로 가는 작은 입구만
    if (user?.ccu_st === 'S' || user?.ccu_st === 'U') return null;
    return (
      <div style={st.entry} onClick={() => onOpen?.('list')}>
        <style>{KEYFRAMES}</style>
        <span style={st.entryIcon}>🎧</span>
        <span style={{ fontWeight: 800 }}>AI 매출 브리핑</span>
        <span style={{ marginLeft: 'auto', color: 'rgba(255,255,255,.7)' }}>브랜드 고르고 듣기 ›</span>
      </div>
    );
  }
  if (!status || !status.allowed) return null;

  const slots = status.today_slots || [];
  const isCur = brief && player.briefId === brief.brief_id;
  const playing = isCur && player.playing;
  const progress = isCur && player.duration ? Math.min(player.current / player.duration, 1) : 0;
  const slotNm = cd => slots.find(x => x.slot_cd === cd)?.slot_nm || cd;
  const dateTxt = (() => {
    const d = new Date(`${status.today_date}T00:00:00`);
    return `${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`;
  })();

  return (
    <div className="brief-card" style={st.card}>
      <style>{KEYFRAMES}</style>
      <div style={st.glowA} className="brief-anim" />
      <div style={st.glowB} className="brief-anim" />
      <div style={st.shine} className="brief-anim" />

      {/* 머리 */}
      <div style={st.head}>
        <span style={st.badge}>AI</span>
        <span style={st.title}>매출 브리핑</span>
        <button type="button" style={st.linkBtn} onClick={() => onOpen?.('list')}>날짜 골라 듣기 ›</button>
      </div>
      <div style={st.sub}>
        {dateTxt} · 오늘의 장사를 목소리로
        {status.trial && (
          <span style={st.trial}>
            {(trialLeft ?? status.trial_remain) > 0 ? `무료 체험 ${trialLeft ?? status.trial_remain}회 남음` : '무료 체험 종료'}
          </span>
        )}
      </div>

      {/* 종류 */}
      {slots.length > 1 && (
        <div style={st.chips}>
          {slots.map(s => (
            <button type="button" key={s.slot_cd} disabled={making}
              style={{ ...st.chip, ...(s.slot_cd === curSlot ? st.chipOn : {}) }}
              onClick={() => {
                setSlot(s.slot_cd); setMsg('');
                setBrief((status.today || []).find(b => b.slot_cd === s.slot_cd) || null);
              }}>
              {s.slot_nm}
            </button>
          ))}
        </div>
      )}

      {/* 재생 */}
      <div style={st.playRow}>
        <button type="button" style={st.playWrap} disabled={making} onClick={listen}
          aria-label={playing ? '일시정지' : '브리핑 듣기'}>
          {!playing && !making && <span style={st.pulse} className="brief-anim" />}
          <svg width="84" height="84" viewBox="0 0 84 84" style={st.ring}>
            <circle cx="42" cy="42" r={RING_R} fill="none" stroke="rgba(255,255,255,.14)" strokeWidth="4" />
            {making ? (
              <circle cx="42" cy="42" r={RING_R} fill="none" stroke={GOLD} strokeWidth="4" strokeLinecap="round"
                strokeDasharray={`${RING_C * 0.28} ${RING_C}`} className="brief-anim" style={st.spinRing} />
            ) : (
              <circle cx="42" cy="42" r={RING_R} fill="none" stroke="url(#briefRing)" strokeWidth="4"
                strokeLinecap="round" strokeDasharray={RING_C} strokeDashoffset={RING_C * (1 - progress)}
                transform="rotate(-90 42 42)" style={{ transition: 'stroke-dashoffset .4s linear' }} />
            )}
            <defs>
              <linearGradient id="briefRing" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#6ee7b7" /><stop offset="100%" stopColor={GOLD} />
              </linearGradient>
            </defs>
          </svg>
          <span style={{ ...st.playBtn, ...(making ? st.playBtnBusy : {}) }}>
            {making ? <span style={st.dots}><i className="brief-dot" /><i className="brief-dot" /><i className="brief-dot" /></span>
              : playing ? <PauseIcon /> : <PlayIcon />}
          </span>
        </button>

        <div style={{ flex: 1, minWidth: 0 }}>
          {making ? (
            <>
              <div style={st.stateTxt} className="brief-shimmer">AI가 매출을 분석하고 있어요</div>
              <div style={st.stateSub}>처음 한 번만 10~30초 걸려요</div>
            </>
          ) : (
            <>
              <div style={st.stateTxt}>{playing ? `${slotNm(brief?.slot_cd)} 듣는 중` : `${slotNm(curSlot)} 듣기`}</div>
              <div style={st.eqRow}>
                {playing ? (
                  [0, 1, 2, 3, 4, 5, 6].map(i => (
                    <span key={i} style={{ ...st.eqBar, animationDelay: `${i * 0.11}s` }} className="brief-eq" />
                  ))
                ) : (
                  <span style={st.stateSub}>
                    {brief ? ((briefBasisTxt(brief) ? `${briefBasisTxt(brief)} · ` : '')
                      + (brief.has_audio ? '저장된 브리핑을 바로 들려 드려요' : '글로 남은 브리핑이 있어요'))
                      : '누르면 AI가 지금 만들어 들려 드려요'}
                  </span>
                )}
              </div>
              {isCur && player.duration > 0 && (
                <div style={st.timeRow}>
                  <span>{fmtSec(player.current)} / {fmtSec(player.duration)}</span>
                  <button type="button" style={st.rateBtn} onClick={nextRate}>
                    {player.rate.toFixed(2).replace(/0$/, '')}x</button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {isCur && player.error && <div style={st.msg}>{player.error}</div>}
      {msg && <div style={st.msg}>{msg}</div>}

      {/* 문장·평가 */}
      {brief && brief.gen_st !== 'N' && (
        <div style={st.footer}>
          {brief.brief_text && (
            <button type="button" style={st.textToggle} onClick={() => setShowText(v => !v)}>
              {showText ? '문장 접기 ▴' : '문장으로 보기 ▾'}
            </button>
          )}
          <span style={{ flex: 1 }} />
          <FeedbackButtons brief={brief} fb={fb} dark />
        </div>
      )}
      {brief && brief.gen_st !== 'N' && <FeedbackMessage brief={brief} fb={fb} dark />}
      {showText && brief?.brief_text && <div style={st.text} className="brief-in">{brief.brief_text}</div>}
    </div>
  );
};

export default BriefCard;

const PlayIcon = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" style={{ marginLeft: 3 }}>
    <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z" fill="#064e3b" />
  </svg>
);
const PauseIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24">
    <rect x="6" y="4.5" width="4" height="15" rx="1.2" fill="#064e3b" />
    <rect x="14" y="4.5" width="4" height="15" rx="1.2" fill="#064e3b" />
  </svg>
);

/* 카드 전용 애니메이션 (휴대폰 '동작 줄이기' 설정이면 끔) */
const KEYFRAMES = `
@keyframes briefIn { from { opacity:0; transform:translateY(10px) scale(.985) } to { opacity:1; transform:none } }
@keyframes briefGlow { 0%,100% { transform:translate(0,0) scale(1); opacity:.55 } 50% { transform:translate(-18px,12px) scale(1.15); opacity:.85 } }
@keyframes briefShine { 0% { transform:translateX(-120%) skewX(-20deg) } 60%,100% { transform:translateX(320%) skewX(-20deg) } }
@keyframes briefPulse { 0% { transform:scale(.82); opacity:.7 } 100% { transform:scale(1.35); opacity:0 } }
@keyframes briefSpin { to { transform:rotate(360deg) } }
@keyframes briefEq { 0%,100% { transform:scaleY(.25) } 50% { transform:scaleY(1) } }
@keyframes briefDot { 0%,80%,100% { transform:scale(.5); opacity:.35 } 40% { transform:scale(1); opacity:1 } }
@keyframes briefShimmer { 0% { background-position:-200% 0 } 100% { background-position:200% 0 } }
.brief-card { animation: briefIn .55s cubic-bezier(.2,.8,.2,1) both }
.brief-eq { animation: briefEq .9s ease-in-out infinite; transform-origin: bottom }
.brief-dot { display:inline-block; width:6px; height:6px; margin:0 2px; border-radius:50%; background:#064e3b;
             animation: briefDot 1.2s ease-in-out infinite }
.brief-dot:nth-child(2) { animation-delay:.15s } .brief-dot:nth-child(3) { animation-delay:.3s }
.brief-shimmer { background: linear-gradient(90deg, #fff 0%, ${GOLD} 25%, #fff 50%, #fff 100%);
                 background-size: 200% 100%; -webkit-background-clip:text; background-clip:text; color:transparent;
                 animation: briefShimmer 2.2s linear infinite }
.brief-in { animation: briefIn .35s ease both }
@media (prefers-reduced-motion: reduce) {
  .brief-card, .brief-anim, .brief-eq, .brief-dot, .brief-shimmer, .brief-in { animation: none !important }
}
`;

const st = {
  card: {
    position: 'relative', overflow: 'hidden', borderRadius: 18, padding: '14px 16px 14px', marginBottom: 12,
    background: 'linear-gradient(140deg, #0b1f1a 0%, #064e3b 48%, #047857 100%)',
    boxShadow: '0 10px 28px rgba(6,78,59,.35), inset 0 1px 0 rgba(255,255,255,.08)', color: '#fff',
  },
  glowA: {
    position: 'absolute', top: -60, right: -40, width: 180, height: 180, borderRadius: '50%', pointerEvents: 'none',
    background: 'radial-gradient(circle, rgba(110,231,183,.45) 0%, rgba(110,231,183,0) 70%)',
    animation: 'briefGlow 7s ease-in-out infinite',
  },
  glowB: {
    position: 'absolute', bottom: -70, left: -50, width: 170, height: 170, borderRadius: '50%', pointerEvents: 'none',
    background: `radial-gradient(circle, rgba(252,211,77,.22) 0%, rgba(252,211,77,0) 70%)`,
    animation: 'briefGlow 9s ease-in-out infinite reverse',
  },
  shine: {
    position: 'absolute', top: 0, bottom: 0, left: 0, width: '35%', pointerEvents: 'none',
    background: 'linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,.10), rgba(255,255,255,0))',
    animation: 'briefShine 6s ease-in-out infinite',
  },
  head: { position: 'relative', display: 'flex', alignItems: 'center', gap: 6 },
  badge: {
    fontSize: 10.5, fontWeight: 900, letterSpacing: .5, color: '#064e3b', padding: '2px 7px', borderRadius: 7,
    background: `linear-gradient(135deg, ${GOLD}, #f59e0b)`, boxShadow: '0 2px 6px rgba(245,158,11,.35)',
  },
  title: { fontSize: 15, fontWeight: 900, letterSpacing: -.3 },
  linkBtn: {
    marginLeft: 'auto', border: 'none', background: 'rgba(255,255,255,.1)', color: 'rgba(255,255,255,.9)',
    fontSize: 11.5, fontWeight: 700, padding: '4px 9px', borderRadius: 12,
  },
  sub: { position: 'relative', fontSize: 11.5, color: 'rgba(255,255,255,.65)', marginTop: 3 },
  trial: {
    marginLeft: 6, padding: '1px 7px', borderRadius: 9, fontSize: 10.5, fontWeight: 800, whiteSpace: 'nowrap',
    color: '#1f2937', background: GOLD,
  },
  chips: { position: 'relative', display: 'flex', gap: 6, marginTop: 10 },
  chip: {
    flex: 1, border: '1px solid rgba(255,255,255,.18)', background: 'rgba(255,255,255,.06)', color: 'rgba(255,255,255,.8)',
    borderRadius: 16, fontSize: 12, fontWeight: 700, padding: '6px 4px', transition: 'all .2s',
  },
  chipOn: {
    background: 'rgba(255,255,255,.95)', color: '#064e3b', borderColor: 'transparent',
    boxShadow: '0 4px 12px rgba(0,0,0,.18)',
  },
  playRow: { position: 'relative', display: 'flex', alignItems: 'center', gap: 14, marginTop: 12 },
  playWrap: {
    position: 'relative', width: 84, height: 84, flexShrink: 0, border: 'none', background: 'none', padding: 0,
    cursor: 'pointer',
  },
  pulse: {
    position: 'absolute', inset: 8, borderRadius: '50%', background: 'rgba(110,231,183,.45)',
    animation: 'briefPulse 2.2s ease-out infinite',
  },
  ring: { position: 'absolute', inset: 0 },
  spinRing: { transformOrigin: '42px 42px', animation: 'briefSpin 1s linear infinite' },
  playBtn: {
    position: 'absolute', inset: 13, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'linear-gradient(145deg, #ffffff, #d1fae5)', boxShadow: '0 6px 16px rgba(0,0,0,.28)',
    transition: 'transform .15s',
  },
  playBtnBusy: { background: 'linear-gradient(145deg, #fef3c7, #fde68a)' },
  dots: { display: 'flex', alignItems: 'center' },
  stateTxt: { fontSize: 15.5, fontWeight: 800, letterSpacing: -.3, lineHeight: 1.3 },
  stateSub: { fontSize: 11.5, color: 'rgba(255,255,255,.65)', lineHeight: 1.4 },
  eqRow: { display: 'flex', alignItems: 'flex-end', gap: 3, height: 20, marginTop: 4 },
  eqBar: { width: 4, height: 18, borderRadius: 2, background: `linear-gradient(180deg, ${GOLD}, #6ee7b7)` },
  timeRow: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, fontSize: 11.5, color: 'rgba(255,255,255,.75)' },
  rateBtn: {
    border: '1px solid rgba(255,255,255,.25)', background: 'rgba(255,255,255,.08)', color: '#fff', borderRadius: 8,
    fontSize: 11.5, fontWeight: 800, padding: '2px 8px',
  },
  msg: {
    position: 'relative', fontSize: 12, color: '#fde68a', marginTop: 10, lineHeight: 1.5, wordBreak: 'keep-all',
    background: 'rgba(0,0,0,.18)', borderRadius: 8, padding: '7px 10px',
  },
  footer: {
    position: 'relative', display: 'flex', alignItems: 'center', gap: 6, marginTop: 12, paddingTop: 10,
    borderTop: '1px solid rgba(255,255,255,.1)', flexWrap: 'wrap',
  },
  textToggle: { border: 'none', background: 'none', color: 'rgba(255,255,255,.75)', fontSize: 12, padding: 0 },
  text: {
    position: 'relative', fontSize: 13, color: 'rgba(255,255,255,.92)', lineHeight: 1.7, marginTop: 10,
    background: 'rgba(255,255,255,.07)', border: '1px solid rgba(255,255,255,.1)', borderRadius: 12,
    padding: '10px 12px', whiteSpace: 'pre-wrap', wordBreak: 'keep-all',
  },
  entry: {
    display: 'flex', alignItems: 'center', gap: 8, borderRadius: 14, padding: '12px 14px', marginBottom: 12,
    fontSize: 13, color: '#fff', cursor: 'pointer',
    background: 'linear-gradient(140deg, #0b1f1a 0%, #064e3b 60%, #047857 100%)',
    boxShadow: '0 6px 18px rgba(6,78,59,.3)',
  },
  entryIcon: { fontSize: 16 },
};
