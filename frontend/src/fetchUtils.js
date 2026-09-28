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

/**
 * API 호출 (단독 사용 – AbortController 직접 관리 시)
 * @param {string} url - API 경로 (예: '/api/xxx/list')
 * @param {Object|null} params - URLSearchParams로 변환할 쿼리 파라미터 (GET용, null이면 생략)
 * @param {Object} options - fetch 옵션 오버라이드 (method, body, headers, signal 등)
 * @returns {Promise<any>} 응답 JSON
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

  const res = await fetch(fullUrl, fetchOpts);

  if (!res.ok) {
    // 세션 만료: /auth/me 는 최초 진입 시 정상적으로 401이 날 수 있어 조용히 처리
    if (res.status === 401 && !url.includes('/auth/me') && !url.includes('/auth/login')) {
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
    throw new Error(detail || `HTTP ${res.status}`);
  }

  return res.json();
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
