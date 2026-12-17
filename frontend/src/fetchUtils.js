/**
 * fetchUtils.js – API 호출 공통 유틸리티
 *
 * 기능:
 *   - credentials: 'include' 자동 적용
 *   - AbortController 기반 요청 취소 (화면 닫기·중복 호출 시)
 *   - 에러 응답에서 detail 추출
 *   - useAbort() 훅: 컴포넌트 언마운트 시 자동 취소
 *
 * 사용법:
 *   import { useAbort } from './fetchUtils';
 *
 *   const { apiFetch } = useAbort();
 *
 *   // GET 조회
 *   const data = await apiFetch('/api/xxx/list', { h_id, s_id, ... });
 *
 *   // POST 저장
 *   const result = await apiFetch('/api/xxx/save', null, {
 *     method: 'POST',
 *     body: JSON.stringify(payload),
 *   });
 */

import { useRef, useEffect, useCallback } from 'react';
import { sqlViewHeaders } from './sqlView';

/* ── [CCSFG 2026-10-16] 조회 중단 — 진행 중인 요청을 화면별로 기억했다가 [조회 중단]으로 취소 ──
 *  - Mdi.jsx 가 지금 열린 화면(메뉴 ID)을 렌더 중에 알려 준다: setActiveScreen(id)
 *  - apiFetchRaw 는 요청마다 내부 AbortController 를 만들어 '보낸 화면'과 함께 등록 (호출한 쪽 signal 이 끊기면 같이 끊김)
 *  - LoadingOverlay 의 [조회 중단] → abortScreenRequests(): 지금 화면의 **조회(GET) 요청만** 취소 (다른 탭·저장 요청은 그대로)
 *    저장(POST 등) 중에 끊으면 서버는 저장했는데 화면은 실패로 보일 수 있어 끊지 않는다 — 진행 중인 것이 저장뿐이면 버튼도 안 보임
 *  - 취소된 요청은 AbortError(메시지 USER_ABORT_MSG)로 끝난다 → useAbort.apiFetch 는 null, 오류 창은 errorText 가 '조회를 중단했습니다.'
 *  ※ 브라우저가 기다리기를 멈추는 것이다. 서버에서 이미 시작된 DB 조회는 끝날 때까지(최대 conn.timeout 120초) 돈다.
 */
export const USER_ABORT_MSG = '조회를 중단했습니다.';
let activeScreen = '';
const inflight = new Map();   // AbortController → { screen: 보낸 화면 ID, get: 조회(GET) 요청인지 }

export const setActiveScreen = (id) => { activeScreen = id || ''; };

/** 지금 화면에 끊을 수 있는(조회) 요청이 있는지 — [조회 중단] 버튼 표시용 */
export const hasAbortableRequests = (screen = activeScreen) => {
  for (const v of inflight.values()) if (v.screen === screen && v.get) return true;
  return false;
};

export const abortScreenRequests = (screen = activeScreen) => {
  let n = 0;
  inflight.forEach((v, ctrl) => {
    if (v.screen === screen && v.get) {
      try { ctrl.abort(new DOMException(USER_ABORT_MSG, 'AbortError')); } catch { ctrl.abort(); }
      inflight.delete(ctrl);
      n += 1;
    }
  });
  return n;
};

/**
 * API 호출 (단독 사용 – AbortController 직접 관리 시)
 * @param {string} url - API 경로 (예: '/api/xxx/list')
 * @param {Object|null} params - URLSearchParams로 변환할 쿼리 파라미터 (GET용, null이면 생략)
 * @param {Object} options - fetch 옵션 오버라이드 (method, body, headers, signal 등), responseType: 'blob' 이면 Blob 반환
 * @returns {Promise<any>} 응답 JSON (responseType 'blob' 이면 Blob)
 * @throws {Error} HTTP 에러 시 detail 메시지 포함
 */
export async function apiFetchRaw(url, params = null, options = {}) {
  const fullUrl = params ? `${url}?${new URLSearchParams(params)}` : url;

  const fetchOpts = {
    credentials: 'include',
    ...options,
  };

  // POST/PUT에 JSON body가 있으면 Content-Type 자동 추가
  if (options.body && typeof options.body === 'string' && !options.headers?.['Content-Type']) {
    fetchOpts.headers = {
      'Content-Type': 'application/json',
      ...options.headers,
    };
  }

  // [CCSFG] CC 계정만: 지금 화면 메뉴 ID → 서버가 조회 SQL 을 화면별로 기록 ([SQL 보기], sqlView.js)
  const sv = sqlViewHeaders();
  if (sv['X-Screen-Id'] && !(options.headers && options.headers['X-Screen-Id'])) {
    fetchOpts.headers = { ...(fetchOpts.headers || {}), ...sv };
  }

  // [CCSFG 2026-12-17] 지금 화면 메뉴 ID — 주인 계정 [DB 상태] › [지금 접속자] 의 '지금 화면' (backend/online_users.py)
  fetchOpts.headers = { ...(fetchOpts.headers || {}), 'X-Page-Id': encodeURIComponent(activeScreen || 'main') };

  // 조회 중단용 등록 — 호출한 쪽의 signal 도 그대로 따른다
  const ctrl = new AbortController();
  const outer = options.signal;
  if (outer) {
    if (outer.aborted) ctrl.abort(outer.reason);
    else outer.addEventListener('abort', () => ctrl.abort(outer.reason), { once: true });
  }
  inflight.set(ctrl, { screen: activeScreen, get: String(options.method || 'GET').toUpperCase() === 'GET' });
  fetchOpts.signal = ctrl.signal;

  let res;
  try {
    res = await fetch(fullUrl, fetchOpts);
  } catch (e) {
    inflight.delete(ctrl);
    if (ctrl.signal.aborted && ctrl.signal.reason?.message === USER_ABORT_MSG) {
      throw new DOMException(USER_ABORT_MSG, 'AbortError');
    }
    throw e;
  }

  if (!res.ok) {
    // 세션 만료: /auth/me 는 최초 진입 시 정상적으로 401이 날 수 있어 조용히 처리
    if (res.status === 401 && !url.includes('/auth/me') && !url.includes('/auth/login') && !url.includes('/client-error/')) {   // 오류 기록 요청은 세션 만료 처리를 하지 않음
      try { window.dispatchEvent(new CustomEvent('webcc:session-expired')); } catch {}
    }
    const err = await res.json().catch(() => ({}));
    // FastAPI 422(요청 형식 오류)는 detail 이 배열 → 그대로 넣으면 "[object Object]" 로 보인다
    let detail = err.detail;
    if (Array.isArray(detail)) {
      detail = detail.map(d => (d?.loc ? `${d.loc.join('.')}: ` : '') + (d?.msg ?? JSON.stringify(d))).join('\n');
    } else if (detail && typeof detail === 'object') {
      detail = JSON.stringify(detail);
    }
    inflight.delete(ctrl);
    throw new Error(detail || `HTTP ${res.status}`);
  }

  try {
    // [CCSFG 2026-11-04] options.responseType === 'blob' → 파일 받기 (사용: ShopInfoRtv 첨부파일)
    return options.responseType === 'blob' ? await res.blob() : await res.json();
  } catch (e) {
    if (ctrl.signal.aborted && ctrl.signal.reason?.message === USER_ABORT_MSG) {
      throw new DOMException(USER_ABORT_MSG, 'AbortError');
    }
    throw e;
  } finally {
    inflight.delete(ctrl);
  }
}

/**
 * useAbort – 컴포넌트 레벨 AbortController 훅
 *
 * 반환값:
 *   - apiFetch(url, params, options) : AbortController가 자동 연결된 fetch
 *   - abort() : 진행 중인 요청 수동 취소
 *
 * 특징:
 *   - 새 요청 시 이전 요청 자동 취소 (중복 방지)
 *   - 컴포넌트 언마운트 시 자동 취소
 *   - AbortError는 null 반환 (alert 없음)
 */
export function useAbort() {
  const ctrlRef = useRef(null);

  // 언마운트 시 정리
  useEffect(() => {
    return () => { ctrlRef.current?.abort(); };
  }, []);

  const abort = useCallback(() => {
    ctrlRef.current?.abort();
    ctrlRef.current = null;
  }, []);

  const apiFetch = useCallback(async (url, params = null, options = {}) => {
    // 이전 요청 취소
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;

    try {
      return await apiFetchRaw(url, params, { ...options, signal: ctrl.signal });
    } catch (e) {
      if (e.name === 'AbortError') return null;
      throw e;
    }
  }, []);

  return { apiFetch, abort };
}
