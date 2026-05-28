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
 */
import { useRef, useState, useEffect, useLayoutEffect, useCallback } from 'react';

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

  if (total === 0) {
    return (
      <div ref={containerRef} style={containerStyle} onScroll={onScroll}>
        {emptyComponent}
        {footer}
      </div>
    );
  }

  const startIdx = Math.max(0, Math.floor(scrollTop / itemHeight) - overscan);
  const visibleCount = Math.ceil(viewHeight / itemHeight) + overscan * 2;
  const endIdx = Math.min(total, startIdx + visibleCount);

  const topPad = startIdx * itemHeight;
  const bottomPad = (total - endIdx) * itemHeight;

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
