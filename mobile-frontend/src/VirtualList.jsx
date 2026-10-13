/**
 * VirtualList - 모바일 카드 리스트용 경량 가상 스크롤
 *
 * 의존성 없음. 스크롤 영역의 보이는 영역(viewport) + overscan 만큼만 DOM에 렌더.
 * 카드 높이가 모두 비슷한 경우 (fixed itemHeight) 에 적합.
 *
 * 사용:
 *   <VirtualList
 *     items={rows}
 *     itemHeight={80}
 *     renderItem={(item, idx) => <Card key={item._uid} r={item} />}
 *     emptyComponent={<div>없음</div>}
 *     footer={<div style={{ height: 16 }} />}
 *     containerStyle={{ flex: 1, overflowY: 'auto', padding: '4px 12px 0' }}
 *     scrollResetKey={searchText}   // 검색어 바뀌면 스크롤 0으로 리셋
 *   />
 *
 * 주의: renderItem 으로 반환되는 카드는 height ≈ itemHeight 로 맞춰야 함.
 *      대부분 텍스트가 한 줄 ellipsis 처리되면 자동으로 맞음.
 *
 * 줄마다 높이가 다를 때: itemHeight 에 함수 (item, idx) => 높이 를 넘긴다.
 *   예) 생산수량 등록 — 상품 카드 84 / 묶음 제목 줄 30 / 빈 줄 16 (ProductEntryCretMobile)
 *   함수는 컴포넌트 밖에 두어 매 렌더 새로 만들지 않는다 (누적 위치표 재계산 방지).
 */
import { useRef, useState, useEffect, useLayoutEffect, useCallback, useMemo } from 'react';

const VirtualList = ({
  items,
  itemHeight = 80,
  overscan = 5,
  renderItem,
  emptyComponent = null,
  footer = null,
  containerStyle = {},
  scrollResetKey,
}) => {
  const containerRef = useRef(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewHeight, setViewHeight] = useState(800);

  // viewport 높이 측정 + 리사이즈 대응
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => setViewHeight(el.clientHeight || 800);
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  // 검색/필터 변경 등으로 리스트 자체가 바뀌면 스크롤을 위로
  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
      setScrollTop(0);
    }
  }, [scrollResetKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const onScroll = useCallback((e) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  const total = items.length;

  // 줄마다 높이가 다를 때(itemHeight 함수) — offsets[i] = i번째 줄의 위쪽 위치
  const offsets = useMemo(() => {
    if (typeof itemHeight !== 'function') return null;
    const arr = new Array(items.length + 1);
    arr[0] = 0;
    for (let i = 0; i < items.length; i++) arr[i + 1] = arr[i] + itemHeight(items[i], i);
    return arr;
  }, [items, itemHeight]);

  if (total === 0) {
    return (
      <div ref={containerRef} style={containerStyle} onScroll={onScroll}>
        {emptyComponent}
        {footer}
      </div>
    );
  }

  let startIdx, endIdx, topPad, bottomPad;
  if (offsets) {
    // 스크롤 위치에 걸친 첫 줄 = offsets[i+1] > scrollTop 인 가장 작은 i (이진 탐색)
    let lo = 0, hi = total - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (offsets[mid + 1] <= scrollTop) lo = mid + 1; else hi = mid;
    }
    let last = lo;
    while (last < total && offsets[last] < scrollTop + viewHeight) last++;
    startIdx = Math.max(0, lo - overscan);
    endIdx = Math.min(total, last + overscan);
    topPad = offsets[startIdx];
    bottomPad = offsets[total] - offsets[endIdx];
  } else {
    startIdx = Math.max(0, Math.floor(scrollTop / itemHeight) - overscan);
    const visibleCount = Math.ceil(viewHeight / itemHeight) + overscan * 2;
    endIdx = Math.min(total, startIdx + visibleCount);
    topPad = startIdx * itemHeight;
    bottomPad = (total - endIdx) * itemHeight;
  }

  return (
    <div ref={containerRef} style={containerStyle} onScroll={onScroll}>
      {topPad > 0 && <div style={{ height: topPad }} />}
      {items.slice(startIdx, endIdx).map((item, i) => renderItem(item, startIdx + i))}
      {bottomPad > 0 && <div style={{ height: bottomPad }} />}
      {footer}
    </div>
  );
};

export default VirtualList;
