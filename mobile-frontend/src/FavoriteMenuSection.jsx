/**
 * FavoriteMenuSection.jsx
 *
 * 슬라이드 메뉴 상단에 배치되는 즐겨찾기 섹션.
 * - 드래그(터치)로 순서 변경
 * - ★ 토글로 추가/삭제
 * - App.jsx의 슬라이드 메뉴 내부에서 사용
 *
 * Props:
 *   favorites     : [{ menu_id, menu_nm, sort_no }]  — 즐겨찾기 목록
 *   setFavorites  : setState 함수
 *   onMenuClick   : (menuId) => void  — 메뉴 클릭 시 화면 전환
 *   activePage    : string | null     — 현재 활성 화면 ID
 */

import { useState, useRef, useCallback } from 'react';
import { useAbort } from './fetchUtils';
import DataModeBadge from './DataModeBadge';

const FavoriteMenuSection = ({ favorites, setFavorites, onMenuClick, activePage }) => {
  const [dragIdx, setDragIdx] = useState(null);
  const [overIdx, setOverIdx] = useState(null);
  const dragItem = useRef(null);
  const dragOverItem = useRef(null);
  const touchStartY = useRef(0);
  const touchStartTime = useRef(0);
  const { apiFetch } = useAbort();

  // ── 드래그 순서 변경 후 서버 저장 ──
  const saveOrder = useCallback(async (newList) => {
    try {
      await apiFetch('/api/menu/favorites/order', null, {
        method: 'PUT',
        body: JSON.stringify({ menu_ids: newList.map(f => f.menu_id) }),
      });
    } catch (e) {
      console.error('즐겨찾기 순서 저장 실패:', e);
    }
  }, [apiFetch]);

  // ── 즐겨찾기 삭제 (★ 토글) ──
  const removeFavorite = useCallback(async (e, menuId) => {
    e.stopPropagation();
    try {
      const result = await apiFetch('/api/menu/favorites', null, {
        method: 'POST',
        body: JSON.stringify({ menu_id: menuId }),
      });
      if (result) {
        setFavorites(prev => prev.filter(f => f.menu_id !== menuId));
      }
    } catch (e2) {
      console.error('즐겨찾기 삭제 실패:', e2);
    }
  }, [setFavorites, apiFetch]);

  // ── 터치 드래그 핸들러 ──
  const handleTouchStart = useCallback((e, idx) => {
    touchStartY.current = e.touches[0].clientY;
    touchStartTime.current = Date.now();
    dragItem.current = idx;
    // 길게 눌러야 드래그 모드 진입 (300ms)
    setTimeout(() => {
      if (dragItem.current === idx) {
        setDragIdx(idx);
      }
    }, 300);
  }, []);

  const handleTouchMove = useCallback((e) => {
    if (dragIdx === null) return;
    const touch = e.touches[0];
    const elements = document.elementsFromPoint(touch.clientX, touch.clientY);
    const favItem = elements.find(el => el.dataset?.favIdx !== undefined);
    if (favItem) {
      const newOverIdx = parseInt(favItem.dataset.favIdx, 10);
      if (newOverIdx !== overIdx) {
        dragOverItem.current = newOverIdx;
        setOverIdx(newOverIdx);
      }
    }
  }, [dragIdx, overIdx]);

  const handleTouchEnd = useCallback(() => {
    if (dragIdx !== null && dragOverItem.current !== null && dragIdx !== dragOverItem.current) {
      const newList = [...favorites];
      const [moved] = newList.splice(dragIdx, 1);
      newList.splice(dragOverItem.current, 0, moved);
      setFavorites(newList);
      saveOrder(newList);
    }
    setDragIdx(null);
    setOverIdx(null);
    dragItem.current = null;
    dragOverItem.current = null;
  }, [dragIdx, favorites, setFavorites, saveOrder]);

  // ── 마우스 드래그 (PC 테스트용) ──
  const handleDragStart = useCallback((idx) => {
    dragItem.current = idx;
    setDragIdx(idx);
  }, []);

  const handleDragEnter = useCallback((idx) => {
    dragOverItem.current = idx;
    setOverIdx(idx);
  }, []);

  const handleDragEnd = useCallback(() => {
    if (dragItem.current !== null && dragOverItem.current !== null
        && dragItem.current !== dragOverItem.current) {
      const newList = [...favorites];
      const [moved] = newList.splice(dragItem.current, 1);
      newList.splice(dragOverItem.current, 0, moved);
      setFavorites(newList);
      saveOrder(newList);
    }
    setDragIdx(null);
    setOverIdx(null);
    dragItem.current = null;
    dragOverItem.current = null;
  }, [favorites, setFavorites, saveOrder]);

  if (!favorites || favorites.length === 0) {
    return (
      <div style={st.section}>
        <div style={st.header}>
          <span style={st.headerIcon}>⭐</span>
          <span style={st.headerText}>즐겨찾기</span>
        </div>
        <div style={st.empty}>
          메뉴의 ★을 눌러 즐겨찾기에 추가하세요
        </div>
      </div>
    );
  }

  return (
    <div style={st.section}>
      <div style={st.header}>
        <span style={st.headerIcon}>⭐</span>
        <span style={st.headerText}>즐겨찾기</span>
        <span style={st.headerCount}>{favorites.length}</span>
      </div>
      <div style={st.list}>
        {favorites.map((fav, idx) => {
          const isActive = activePage === fav.menu_id;
          const isDragging = dragIdx === idx;
          const isOver = overIdx === idx && dragIdx !== null && dragIdx !== idx;

          return (
            <div
              key={fav.menu_id}
              data-fav-idx={idx}
              draggable
              onDragStart={() => handleDragStart(idx)}
              onDragEnter={() => handleDragEnter(idx)}
              onDragEnd={handleDragEnd}
              onDragOver={(e) => e.preventDefault()}
              onTouchStart={(e) => handleTouchStart(e, idx)}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              onClick={() => onMenuClick(fav.menu_id)}
              style={{
                ...st.item,
                ...(isActive ? st.itemActive : {}),
                ...(isDragging ? st.itemDragging : {}),
                ...(isOver ? st.itemOver : {}),
              }}
            >
              {/* 드래그 핸들 */}
              <span style={st.dragHandle}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2">
                  <line x1="4" y1="8" x2="20" y2="8"/>
                  <line x1="4" y1="16" x2="20" y2="16"/>
                </svg>
              </span>

              {/* 메뉴명 */}
              <span style={{
                ...st.itemText,
                ...(isActive ? st.itemTextActive : {}),
              }}>
                {fav.menu_nm}
              </span>
              <DataModeBadge menuId={fav.menu_id} />

              {/* ★ 삭제 버튼 */}
              <span
                style={st.starBtn}
                onClick={(e) => removeFavorite(e, fav.menu_id)}
                onTouchStart={(e) => e.stopPropagation()}
              >
                ★
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};


// ── 스타일 (밝은 배경 슬라이드 메뉴용) ──────────────────
const st = {
  section: {
    padding: '12px 0 8px',
    borderBottom: '1px solid #e5e7eb',
    marginBottom: 4,
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    padding: '0 16px 8px',
    gap: 6,
  },
  headerIcon: {
    fontSize: 13,
  },
  headerText: {
    fontSize: 11,
    fontWeight: 600,
    color: '#6b7280',
    letterSpacing: '0.5px',
    textTransform: 'uppercase',
  },
  headerCount: {
    fontSize: 10,
    fontWeight: 600,
    color: '#00c896',
    background: 'rgba(0,200,150,0.1)',
    borderRadius: 8,
    padding: '1px 6px',
    marginLeft: 'auto',
  },
  empty: {
    padding: '8px 16px',
    fontSize: 11,
    color: '#9ca3af',
    lineHeight: '1.5',
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: 1,
  },
  item: {
    display: 'flex',
    alignItems: 'center',
    padding: '9px 12px 9px 10px',
    margin: '0 6px',
    borderRadius: 8,
    cursor: 'pointer',
    transition: 'background 0.15s',
    touchAction: 'none',
    userSelect: 'none',
  },
  itemActive: {
    background: '#f0fdf9',
  },
  itemDragging: {
    opacity: 0.5,
    background: '#f0fdf9',
  },
  itemOver: {
    borderTop: '2px solid #00c896',
    paddingTop: 7,
  },
  dragHandle: {
    display: 'flex',
    alignItems: 'center',
    padding: '0 6px 0 2px',
    cursor: 'grab',
    opacity: 0.4,
    flexShrink: 0,
  },
  itemText: {
    flex: 1,
    fontSize: 13,
    color: '#111827',
    fontWeight: 500,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  itemTextActive: {
    color: '#00c896',
    fontWeight: 600,
  },
  starBtn: {
    fontSize: 14,
    color: '#fbbf24',
    padding: '0 2px 0 8px',
    cursor: 'pointer',
    flexShrink: 0,
  },
};

export default FavoriteMenuSection;
