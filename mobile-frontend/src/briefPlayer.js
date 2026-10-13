/**
 * briefPlayer.js – AI 매출 브리핑 음성 재생기 (앱 전체에 하나)
 *
 * - 대시보드 카드(BriefCard)와 지난 브리핑 화면(BriefMobile)이 같은 재생기를 쓴다.
 *   대시보드는 새로고침 때 카드가 다시 그려지는데, 재생기가 컴포넌트 밖에 있어 재생이 끊기지 않는다.
 * - 음성은 서버에 저장된 파일(/api/ai-brief/audio)만 재생한다 — 다시 들어도 음성 합성 비용이 없다.
 *   iOS 는 사용자가 누른 그 순간에 play() 해야 하므로 src 를 바로 넣고 바로 재생한다 (서버가 Range 응답 지원).
 * - 처음 재생할 때 한 번만 /api/ai-brief/play 로 청취를 기록한다.
 * - 상태 캐시: 대시보드 카드가 다시 그려질 때마다 상태 API 를 부르지 않게 3분 보관.
 */
import { useSyncExternalStore } from 'react';
import { apiFetchRaw } from './fetchUtils';

const RATES = [1.0, 1.25, 1.5];

let audio = null;
let state = { briefId: null, playing: false, loading: false, rate: 1.0, current: 0, duration: 0, error: '' };
const listeners = new Set();
const playedIds = new Set();
let priming = false;      // 소리 잠금 풀기용 무음 재생 중 (이때 나는 재생 이벤트는 화면에 반영하지 않는다)
let primed = false;
let noticeMode = false;   // 안내 음성 재생 중 — 파일이 없으면 조용히 (글은 화면에 이미 나와 있다)
// 브리핑을 새로 만드는 동안(10~30초) 한 재생기에서 차례로: '만들고 있어요' 안내 → 잔잔한 배경음 반복 → 브리핑.
// 운전 중 화면이 꺼져도 소리가 끊기지 않게 같은 재생기를 계속 쓴다 (iOS 는 소리 크기를 코드로 못 바꿔 배경음 파일 자체를 작게 만들었다)
let waitPhase = null;     // null | 'ment' | 'bgm'
const BGM_URL = `${(import.meta.env && import.meta.env.BASE_URL) || '/webcc-mobile/'}brief_wait.mp3`;

function emit(patch) {
  state = { ...state, ...patch };
  listeners.forEach(fn => fn());
}

function ensureAudio() {
  if (audio) return audio;
  audio = new Audio();
  audio.preload = 'none';
  const on = (ev, fn) => audio.addEventListener(ev, () => { if (!priming) fn(); });
  on('playing', () => emit({ playing: true, loading: false, error: '' }));
  on('pause', () => emit({ playing: false }));
  on('ended', () => {
    if (waitPhase === 'ment') { startBgm(); return; }   // 안내가 끝나면 배경음으로
    emit({ playing: false, current: 0 });
  });
  on('waiting', () => emit({ loading: true }));
  on('timeupdate', () => emit({ current: audio.currentTime || 0 }));
  on('loadedmetadata', () => emit({ duration: audio.duration || 0 }));
  on('error', () => {
    if (waitPhase === 'ment') { startBgm(); return; }    // 안내 파일이 아직 없으면 배경음만
    if (waitPhase === 'bgm') { waitPhase = null; emit({ playing: false, loading: false }); return; }
    emit({
      playing: false, loading: false,
      error: noticeMode ? '' : '음성을 불러오지 못했습니다. 잠시 후 다시 눌러 주세요.',
    });
  });
  return audio;
}

/* 0.1초 무음 WAV (iOS 소리 잠금 풀기용) */
let silentUrl = null;
function getSilentUrl() {
  if (silentUrl) return silentUrl;
  const n = 800;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  w(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  silentUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  return silentUrl;
}

/**
 * 브리핑을 만드는 동안(10~30초) 기다렸다가 재생하면 iOS 가 막는다.
 * 버튼 onClick 안에서 먼저 이걸 불러 같은 재생기로 무음을 한 번 틀어 두면, 나중에 재생할 수 있다.
 */
export function primeAudio() {
  const a = ensureAudio();
  if (primed || state.briefId) return;
  priming = true;
  a.src = getSilentUrl();
  const p = a.play();
  const done = () => { try { a.pause(); } catch { /* 무시 */ } priming = false; };
  if (p?.then) p.then(() => { primed = true; done(); }).catch(done);
  else done();
}

function startBgm() {
  const a = ensureAudio();
  waitPhase = 'bgm';
  a.loop = true;
  a.src = BGM_URL;
  const p = a.play();
  if (p?.catch) p.catch(() => {});
}

/**
 * 브리핑을 새로 만드는 동안 들려줄 것 — '브리핑을 만들고 있어요' 안내(목소리별 공통 파일) 뒤 잔잔한 배경음 반복.
 * 만들기를 누른 뒤 응답이 늦을 때 부른다. 끝은 playBrief/playNotice(같은 재생기 src 교체) 또는 stopWaiting.
 */
export function startWaiting(target) {
  if (!target) return;
  const a = ensureAudio();
  noticeMode = true;
  waitPhase = 'ment';
  a.loop = false;
  a.src = `/api/ai-brief/notice?${new URLSearchParams({ ...target, code: 'WAIT' })}`;
  emit({ briefId: 'wait', current: 0, duration: 0, error: '' });
  const p = a.play();
  if (p?.catch) p.catch(() => startBgm());
}

export function stopWaiting() {
  if (!waitPhase) return;
  waitPhase = null;
  if (audio) { audio.loop = false; audio.pause(); }
  emit({ playing: false, loading: false });
}

/** 만드는 동안 대기 소리를 켜 두는 묶음 — 응답이 delay(ms) 안에 오면 아무 소리도 내지 않는다 (저장된 브리핑) */
export function waitWhile(target, delay = 700) {
  const timer = setTimeout(() => startWaiting(target), delay);
  return () => clearTimeout(timer);
}

/**
 * 고른 날짜(와 오늘이면 종류)의 브리핑 — 서버가 저장본이 있으면 그대로, 없으면 지금 만든다.
 * 반환 { brief, slot_cd } / 실패는 Error(사유)
 */
export function makeBrief(target, briefDate, slotCd) {
  return apiFetchRaw('/api/ai-brief/make', null, {
    method: 'POST',
    body: JSON.stringify({ ...target, brief_date: briefDate, slot_cd: slotCd || null }),
  });
}

/** 브리핑 재생 (같은 브리핑이면 이어서). 반드시 버튼 onClick 안에서 부른다 (iOS). */
export function playBrief(brief) {
  if (!brief?.brief_id || !brief.has_audio) return;
  const a = ensureAudio();
  noticeMode = false;
  waitPhase = null;
  a.loop = false;
  if (state.briefId !== brief.brief_id) {
    a.src = `/api/ai-brief/audio?brief_id=${brief.brief_id}`;
    emit({ briefId: brief.brief_id, current: 0, duration: 0, error: '' });
  }
  a.playbackRate = state.rate;
  emit({ loading: true });
  const p = a.play();
  if (p?.catch) p.catch(() => emit({ loading: false }));
  if (!playedIds.has(brief.brief_id)) {
    playedIds.add(brief.brief_id);
    apiFetchRaw('/api/ai-brief/play', null, {
      method: 'POST', body: JSON.stringify({ brief_id: brief.brief_id }),
    }).catch(() => {});
  }
}

/**
 * 안내 음성 (매출 없음·마감 전·AI 연결 실패 등) — 서버가 목소리마다 한 번 만들어 둔 공통 파일이라 다시 들어도 무료.
 * 서버 응답의 notice 코드로 부른다. 파일이 없으면 소리 없이 지나간다 (글은 화면에). 버튼 onClick 흐름 안에서 부른다 (iOS).
 */
export function playNotice(target, code) {
  if (!target || !code) return;
  const a = ensureAudio();
  noticeMode = true;
  waitPhase = null;
  a.loop = false;
  a.src = `/api/ai-brief/notice?${new URLSearchParams({ ...target, code })}`;
  emit({ briefId: `notice:${code}`, current: 0, duration: 0, error: '' });
  a.playbackRate = state.rate;
  emit({ loading: true });
  const p = a.play();
  if (p?.catch) p.catch(() => emit({ loading: false }));
}

export function pauseBrief() {
  audio?.pause();
}

export function toggleBrief(brief) {
  if (state.playing && state.briefId === brief?.brief_id) pauseBrief();
  else playBrief(brief);
}

/** 1.0 → 1.25 → 1.5 → 1.0 */
export function nextRate() {
  const i = RATES.indexOf(state.rate);
  const rate = RATES[(i + 1) % RATES.length];
  if (audio) audio.playbackRate = rate;
  emit({ rate });
}

export function seekBrief(sec) {
  if (audio && Number.isFinite(sec)) audio.currentTime = Math.max(0, sec);
}

/** 로그아웃 등 — 재생을 멈추고 비운다 */
export function stopBrief() {
  waitPhase = null;
  if (audio) {
    audio.loop = false;
    audio.pause();
    audio.removeAttribute('src');
    try { audio.load(); } catch { /* 무시 */ }
  }
  playedIds.clear();
  statusCache.clear();
  emit({ briefId: null, playing: false, loading: false, current: 0, duration: 0, error: '' });
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useBriefPlayer() {
  return useSyncExternalStore(subscribe, () => state);
}

/* ── 상태 캐시 (대시보드 카드 재렌더용) ── */
const statusCache = new Map();   // key → { at, data }
const STATUS_TTL = 3 * 60 * 1000;   // 설정을 저장하면 바로 비운다 (clearCachedStatus)

export function getCachedStatus(key) {
  const hit = statusCache.get(key);
  return hit && Date.now() - hit.at < STATUS_TTL ? hit.data : null;
}

export function setCachedStatus(key, data) {
  statusCache.set(key, { at: Date.now(), data });
}

export function clearCachedStatus() {
  statusCache.clear();
}

/* 브리핑 화면을 열 때 처음 보여 줄 탭·날짜·종류 (카드 → 설정 탭 / 알림 → 그 날짜·종류) */
let openArgs = { tab: 'list', date: '', slot: '' };
export function setBriefOpen(args) { openArgs = { tab: 'list', date: '', slot: '', ...(args || {}) }; }
export function setBriefOpenTab(tab) { setBriefOpen({ tab: tab || 'list' }); }
export function takeBriefOpen() { const a = openArgs; openArgs = { tab: 'list', date: '', slot: '' }; return a; }
export function takeBriefOpenTab() { return takeBriefOpen().tab; }

/** 알림 주소(/webcc-mobile/?open=_ai_brief&d=2026-10-01&slot=LUNCH)에서 열기 정보 */
export function briefOpenFromUrl(url) {
  try {
    const q = new URL(url, window.location.origin).searchParams;
    if (q.get('open') !== '_ai_brief') return null;
    return { tab: 'list', date: q.get('d') || '', slot: q.get('slot') || '' };
  } catch { return null; }
}

/** 중간 보고 집계 기준 시각 '오후 7:35 기준' (다시 들을 때 언제 매출인지 오해하지 않게) — 그 밖은 '' */
export function briefBasisTxt(brief) {
  if (!brief || brief.slot_cd !== 'LUNCH' || !brief.mod_dt) return '';
  const m = String(brief.mod_dt).match(/[T ](\d{2}):(\d{2})/);
  if (!m) return '';
  const h = Number(m[1]);
  return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${m[2]} 기준`;
}

export function fmtSec(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** 브리핑 대상 (매장 계정 = 자기 매장, 그 외 = 브랜드 공통 ALL). 다중매장(U, 콤마 목록)은 아직 지원하지 않음 → null */
export function briefTargetOf(user) {
  const h_id = user?.h_id || '';
  const s_id = user?.s_id || '';
  if (!h_id || !s_id) return null;
  const isShop = user?.ccu_st === 'S' || user?.ccu_st === 'U';
  const shop = (user?.shop_id || '').trim();
  if (isShop) {
    if (!shop || shop === 'ALL' || shop.includes(',')) return null;
    return { h_id, s_id, shop_id: shop };
  }
  return { h_id, s_id, shop_id: 'ALL' };
}
