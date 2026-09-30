/**
 * aiUtils.js – AI 기능 공통 프론트 유틸 (모든 AI 화면이 같이 쓴다)
 *
 * 백엔드 공통 기반: backend/ai/core (설계 문서 docs/AI_공통기반_설계.md)
 *   · AI 사용 허용은 매장별 "AI 기능 사용" 체크 (인증 DB) — 화면은 status API 의 allowed/reason 만 보여준다
 *   · 한 번에 많이 보내면 AI 호출이 길어져 시간 초과가 나므로 runAiChunks 로 나눠서 순서대로 보낸다
 */
import { apiFetchRaw } from './fetchUtils';
import { fmtPct, fmtW, numFmt } from './formatUtils';

export const AI_LANGS = [
  { key: 'en', label: '영어' },
  { key: 'zh', label: '중국어' },
  { key: 'ja', label: '일본어' },
];

/** 요청 묶음 추적용 ID (사용량 기록에 남는다) */
export function newReqId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * runAiChunks – ids 를 chunkSize 개씩 나눠 순서대로 POST 한다.
 *
 * @param {Object} o
 * @param {string}   o.url        POST 경로
 * @param {string[]} o.ids        대상 키 목록
 * @param {number}   o.chunkSize  한 번에 보낼 개수 (status API 의 batch_size)
 * @param {Function} o.buildBody  (chunkIds) => 요청 본문 객체
 * @param {AbortSignal} o.signal  취소 신호
 * @param {Function} [o.onChunk]  (resp, doneCount, total) => void  — 묶음마다 호출 (그리드 즉시 반영용)
 * @param {Function} [o.shouldStop] (resp) => boolean — true 면 남은 묶음을 보내지 않음 (한도 소진 등)
 * @returns {Promise<{done:number,total:number,stopped:boolean,aborted:boolean,error:string}>}
 */
export async function runAiChunks({ url, ids, chunkSize, buildBody, signal, onChunk, shouldStop }) {
  const total = ids.length;
  const size = Math.max(1, chunkSize || 40);
  let done = 0;
  for (let i = 0; i < total; i += size) {
    if (signal?.aborted) return { done, total, stopped: true, aborted: true, error: '' };
    const chunk = ids.slice(i, i + size);
    let resp;
    try {
      resp = await apiFetchRaw(url, null, {
        method: 'POST', body: JSON.stringify(buildBody(chunk)), signal,
      });
    } catch (e) {
      if (e.name === 'AbortError') return { done, total, stopped: true, aborted: true, error: '' };
      return { done, total, stopped: true, aborted: false, error: e.message || String(e) };
    }
    done += chunk.length;
    onChunk?.(resp, done, total);
    if (shouldStop?.(resp)) return { done, total, stopped: true, aborted: false, error: '' };
  }
  return { done, total, stopped: false, aborted: false, error: '' };
}

/** 금액(원) — 10원 미만은 소수 1자리 (번역 40개 한 번이 몇 원이라 0원으로 보이지 않게) */
const wonText = (v) => {
  const n = Number(v) || 0;
  return n > 0 && n < 10 ? `${n.toFixed(1)}원` : fmtW(Math.round(n));
};

/** 사용 비율 — 조금이라도 썼으면 0.0% 로 보이지 않게 */
const pctText = (v) => {
  const n = Number(v) || 0;
  return n > 0 && n < 0.1 ? '0.1% 미만' : fmtPct(n);
};

/** 월 사용량 표시 문구.
 * unit: PCT = 매장 계정의 금액 한도를 사용 비율(%)로 (원은 보여주지 않는다 — 구독료 대비 "3천원" 오해 방지)
 *       AMT = 금액(원) — 본사(CC) 계정만 / ITEM = 건 */
export function quotaText(q) {
  if (!q) return '';
  if (q.trial) return `무료 체험 ${numFmt(q.used || 0)} / ${numFmt(q.limit || 0)}개 사용 · 남은 ${numFmt(q.remain || 0)}개`;
  if (q.cc) {
    // 본사(CC) 계정: 한도 없이 쓰고 매장 한도에서 빠지지 않는다 → 매장이 보는 사용량/한도를 함께 보여준다
    const amt = q.unit === 'AMT';
    const fmt = (v) => (amt ? wonText(v) : `${numFmt(v || 0)}건`);
    const lim = q.store_limit == null || q.store_limit < 0 ? '한도 없음' : fmt(q.store_limit);
    return `본사 계정이라 한도 없이 사용 · 이 매장 이번 달 ${fmt(q.used)} / ${lim} (본사 사용분은 매장 한도에서 빠지지 않음)`;
  }
  if (q.unit === 'PCT') {
    if (q.unlimited) return '이번 달 AI 사용 (한도 없음)';
    return `이번 달 AI 사용량 ${pctText(q.used)} · 남은 ${pctText(q.remain)}`;
  }
  if (q.unit === 'AMT') {
    if (q.unlimited) return `이번 달 AI 사용 ${wonText(q.used)} (한도 없음)`;
    return `이번 달 AI 사용 ${wonText(q.used)} / ${wonText(q.limit)} · 남은 ${wonText(q.remain)}`;
  }
  if (q.unlimited) return `이번 달 ${numFmt(q.used || 0)}건 사용 (한도 없음)`;
  return `이번 달 ${numFmt(q.used || 0)} / ${numFmt(q.limit || 0)}건 사용 · 남은 ${numFmt(q.remain || 0)}건`;
}
