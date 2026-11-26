/**
 * usePbSpecs – PB 양식 배치(/api/pbdw/specs) 한 번 불러오기 공용 훅  [CCSFG 2026-11-26]
 *
 *   const specs = usePbSpecs(['d_bm_day', 'd_bg_day_bsn_no']);   // { d_bm_day: {...}, ... }
 * 화면이 열릴 때 한 번만 부르고, 닫히면 요청을 끊는다(useEffect 정리). dws 는 화면 상수 배열로 넘긴다.
 * 사용: DayBsnRtv(일 매출 현황) · BsnDtlDay(일 매출 상세 현황) · 신화푸드 회신(2026-11-24) 매출분석 화면 PB 양식 전환
 */
import { useEffect, useState } from 'react';
import { apiFetchRaw } from '../fetchUtils';

export default function usePbSpecs(dws) {
  const [specs, setSpecs] = useState({});
  const key = (dws || []).join(',');
  useEffect(() => {
    if (!key) return undefined;
    const c = new AbortController();
    apiFetchRaw('/api/pbdw/specs', { dws: key }, { signal: c.signal })
      .then((d) => d && setSpecs(d))
      .catch((e) => { if (e.name !== 'AbortError') console.error('양식 배치 로드 실패:', e); });
    return () => c.abort();
  }, [key]);
  return specs;
}
