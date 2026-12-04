/**
 * errorReport.js – 화면 오류 자동 기록 (서버 POST /api/client-error/log → backend/logs/client_errors.jsonl)  [CCSFG 2026-12-03]
 *
 *  reportClientError({ kind, message, stack, screen, screenNm, detail })
 *    kind: 'render'(화면을 그리다 멈춤, PageErrorBoundary) · 'js'(스크립트 오류) · 'promise'(처리 안 된 비동기 오류) · 'alert'(오류 창)
 *  - 같은 내용은 이 창에서 60초 안에 한 번만 (서버도 한 번 더 거름)
 *  - 보내기 실패는 조용히 무시 (기록이 화면을 막으면 안 됨) · 조회 중단(AbortError)·브라우저 경고성 메시지는 보내지 않음
 *  - installGlobalErrorReport(getScreen) : window error · unhandledrejection 을 받아 보냄 (Mdi 에서 한 번)
 * 보는 곳: 주인 계정 [개발 이력] › [오류 기록]
 * 사용: PageErrorBoundary.jsx · AlertDialog.jsx · Mdi.jsx
 */
import { apiFetchRaw } from './fetchUtils';

const sent = new Map();   // 내용 → 마지막 보낸 시각
const IGNORE = /AbortError|조회를 중단|ResizeObserver loop|Script error\.?$|Not authenticated|NetworkError when attempting|Load failed$/i;

export const reportClientError = ({ kind = 'js', message = '', stack = '', screen = '', screenNm = '', detail = '' } = {}) => {
  try {
    const msg = String(message || '').trim();
    if (!msg || IGNORE.test(msg)) return;
    const key = `${kind}|${screen}|${msg.slice(0, 300)}`;
    const now = Date.now();
    if (now - (sent.get(key) || 0) < 60000) return;
    sent.set(key, now);
    if (sent.size > 300) sent.clear();
    apiFetchRaw('/api/client-error/log', null, {
      method: 'POST',
      body: JSON.stringify({
        kind, message: msg, stack: String(stack || ''), screen, screen_nm: screenNm, detail: String(detail || ''),
        url: window.location.pathname + window.location.search, ua: navigator.userAgent,
      }),
    }).catch(() => {});
  } catch { /* 무시 */ }
};

let installed = false;
export const installGlobalErrorReport = (getScreen) => {
  if (installed) return;
  installed = true;
  window.addEventListener('error', (e) => {
    const s = getScreen?.() || {};
    reportClientError({ kind: 'js', message: e.message || String(e.error || ''), stack: e.error?.stack || `${e.filename || ''}:${e.lineno || ''}:${e.colno || ''}`, ...s });
  });
  /* 처리 안 된 비동기 오류 — 두 요청을 동시에 보내고 하나씩 기다리는 화면은 뒤 요청의 실패가 잠깐 '처리 안 됨'으로 왔다가
     곧 처리된다(rejectionhandled, 예: 본사 대시보드). 3초 기다려 그 사이 처리되면 기록하지 않는다 */
  const waiting = new Map();   // promise → timer
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    if (r?.name === 'AbortError') return;
    const s = getScreen?.() || {};
    const timer = setTimeout(() => {
      waiting.delete(e.promise);
      reportClientError({ kind: 'promise', message: r?.message || String(r || ''), stack: r?.stack || '', ...s });
    }, 3000);
    waiting.set(e.promise, timer);
  });
  window.addEventListener('rejectionhandled', (e) => {
    const timer = waiting.get(e.promise);
    if (timer) { clearTimeout(timer); waiting.delete(e.promise); }
  });
};
