import { useState, useEffect, useRef, useCallback, useMemo } from 'react';

/**
 * useGridConfig – 그리드 레이아웃 관리 공통 훅
 *
 * 기능:
 *   1. 컬럼 드래그&드롭 순서 변경
 *   2. 헤더 우클릭으로 컬럼 숨김/표시
 *   3. 컬럼 너비 리사이즈 (requestAnimationFrame 스로틀)
 *   4. DB 저장/로드 (SYS_USER_GRID)
 *   5. 화면 구성 초기화
 * 사용: DataGrid.jsx · pbdw/PbReport.jsx(PbGrid — 2026-12-10, PB m_dw_menu '화면 구성 저장·초기화')
 */
const useGridConfig = (menuId, gridId, defaultColumns, options = {}) => {
  const { onAlert, onConfirm } = options;
  const [colOrder, setColOrder] = useState(() => defaultColumns.map(c => c.key));
  const [hiddenCols, setHiddenCols] = useState(new Set());
  const [colWidths, setColWidths] = useState(() =>
    defaultColumns.reduce((o, c) => ({ ...o, [c.key]: c.width }), {})
  );
  const [configLoaded, setConfigLoaded] = useState(false);
  const [headerMenu, setHeaderMenu] = useState(null);
  const [freezeColKey, setFreezeColKey] = useState(null); // 가로 고정 마지막 컬럼 key

  const dragRef = useRef(null);
  const resizeRef = useRef(null);
  const rafRef = useRef(null);
  const colWidthsRef = useRef(colWidths);
  useEffect(() => { colWidthsRef.current = colWidths; }, [colWidths]);

  // ── gridId 또는 칸 구성(key 목록)이 바뀌면 state를 기본값으로 리셋 ──
  // (탭 전환 등으로 같은 DataGrid에 다른 컬럼을 끼울 때 자동 처리)
  // [2026-12-10] 배열이 새로 만들어져도 key 목록이 같으면 그대로 둔다 — 조회할 때마다 칸 배열을 다시 만드는 화면에서
  //   옮긴 칸이 조회하면 원래대로 돌아가던 것(신화푸드 회신 '리포트 저장 안됨')
  const colSig = defaultColumns.map(c => c.key).join('|');
  const prevGridIdRef = useRef(gridId);
  const prevColsRef = useRef(colSig);
  useEffect(() => {
    if (prevGridIdRef.current !== gridId || prevColsRef.current !== colSig) {
      setColOrder(defaultColumns.map(c => c.key));
      setHiddenCols(new Set());
      setColWidths(defaultColumns.reduce((o, c) => ({ ...o, [c.key]: c.width }), {}));
      setFreezeColKey(null);
      setConfigLoaded(false);
      prevGridIdRef.current = gridId;
      prevColsRef.current = colSig;
    }
  }, [gridId, colSig]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ── 현재 표시할 컬럼 (useMemo) ──
  const visibleColumns = useMemo(() =>
    colOrder
      .filter(key => !hiddenCols.has(key))
      .map(key => defaultColumns.find(c => c.key === key))
      .filter(Boolean),
    [colOrder, hiddenCols, defaultColumns]
  );

  // ── DB 로드 ──
  useEffect(() => {
    if (!menuId || !gridId || !colSig) { setConfigLoaded(true); return undefined; }
    const validKeys = new Set(defaultColumns.map(c => c.key));
    let alive = true;   // 탭을 바꾼 뒤 늦게 온 응답이 새 표에 섞이지 않게

    fetch(`/api/common/grid-config?menu_id=${encodeURIComponent(menuId)}&grid_id=${encodeURIComponent(gridId)}`, { credentials: 'include' })
      .then(r => r.ok ? r.json() : { config: '' })
      .then(d => {
        if (alive && d.config) {
          try {
            const cfg = JSON.parse(d.config);
            if (cfg.order?.length) {
              // DB order에서 현재 columns에 없는 key 제거
              const filtered = cfg.order.filter(k => validKeys.has(k));
              // DB order에 없지만 현재 columns에 있는 key를 뒤에 추가
              const existing = new Set(filtered);
              const missing = defaultColumns.map(c => c.key).filter(k => !existing.has(k));
              setColOrder([...filtered, ...missing]);
            }
            if (cfg.hidden?.length) {
              // 현재 columns에 있는 key만 hidden 적용
              setHiddenCols(new Set(cfg.hidden.filter(k => validKeys.has(k))));
            }
            if (cfg.widths) setColWidths(prev => ({ ...prev, ...cfg.widths }));
            if (cfg.freeze && validKeys.has(cfg.freeze)) setFreezeColKey(cfg.freeze);
          } catch (e) { /* 파싱 실패 시 기본값 유지 */ }
        }
      })
      .catch(() => {})
      .finally(() => { if (alive) setConfigLoaded(true); });
    return () => { alive = false; };
  }, [menuId, gridId, colSig]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ── DB 저장 ──
  const saveConfig = useCallback(() => {
    const cfg = { order: colOrder, hidden: [...hiddenCols], widths: colWidths, freeze: freezeColKey || null };
    fetch('/api/common/grid-config', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ menu_id: menuId, grid_id: gridId, config_json: JSON.stringify(cfg) }),
    })
      .then(async r => { if (r.ok) return r.json(); const e = await r.json().catch(() => ({})); throw new Error(e.detail || `HTTP ${r.status}`); })
      .then(() => { if (onAlert) onAlert('화면 구성을 저장했습니다.\n다음에 이 화면을 열면 지금 모양으로 나옵니다.', 'success'); })
      .catch((e) => { if (onAlert) onAlert('화면 구성 저장 오류: ' + (e?.message || e), 'error'); });
  }, [menuId, gridId, colOrder, hiddenCols, colWidths, freezeColKey, onAlert]);

  // ── 초기화 (실제 리셋 수행) ──
  const doReset = useCallback(() => {
    setColOrder(defaultColumns.map(c => c.key));
    setHiddenCols(new Set());
    setColWidths(defaultColumns.reduce((o, c) => ({ ...o, [c.key]: c.width }), {}));
    setFreezeColKey(null);
    fetch(`/api/common/grid-config?menu_id=${menuId}&grid_id=${gridId}`, {
      method: 'DELETE', credentials: 'include',
    }).catch(() => {});
  }, [menuId, gridId, defaultColumns]);

  // ── 초기화 (확인 다이얼로그 포함) ──
  const resetConfig = useCallback(() => {
    if (onConfirm) {
      onConfirm('화면 구성을 초기화 하시겠습니까?', doReset);   // PB f_msg 문구
    } else {
      doReset();
    }
  }, [onConfirm, doReset]);

  // ── 드래그&드롭 ──
  const onDragStart = useCallback((e, key) => {
    dragRef.current = key;
    e.dataTransfer.effectAllowed = 'move';
    e.target.classList.add('dragging');
  }, []);
  const onDragOver = useCallback((e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }, []);
  const onDragEnter = useCallback((e, key) => {
    e.preventDefault();
    if (dragRef.current && dragRef.current !== key) e.currentTarget.classList.add('drag-over');
  }, []);
  const onDragLeave = useCallback((e) => { e.currentTarget.classList.remove('drag-over'); }, []);
  const onDrop = useCallback((e, targetKey) => {
    e.preventDefault();
    e.currentTarget.classList.remove('drag-over');
    const srcKey = dragRef.current;
    if (!srcKey || srcKey === targetKey) return;
    setColOrder(prev => {
      const next = [...prev];
      const si = next.indexOf(srcKey), ti = next.indexOf(targetKey);
      if (si < 0 || ti < 0) return prev;
      next.splice(si, 1);
      next.splice(ti, 0, srcKey);
      return next;
    });
  }, []);
  const onDragEnd = useCallback((e) => {
    e.target.classList.remove('dragging');
    dragRef.current = null;
    document.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
  }, []);

  // ── 컬럼 리사이즈 (requestAnimationFrame 스로틀) ──
  const onResizeStart = useCallback((e, colKey, curW) => {   // curW: 지금 그려진 너비(글자에 맞춰 넓어진 PbGrid 칸)
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = curW || colWidthsRef.current[colKey];
    resizeRef.current = { colKey, startX, startW };

    const onMove = (ev) => {
      if (!resizeRef.current) return;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        const cur = resizeRef.current;   // ★ 지역변수로 캡처
        if (!cur) return;
        const newW = Math.max(40, cur.startW + (ev.clientX - cur.startX));
        const key = cur.colKey;          // ★ state updater 밖에서 미리 꺼냄
        setColWidths(prev => ({ ...prev, [key]: newW }));
      });
    };
    const onUp = () => {
      if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
      resizeRef.current = null;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, []);

  // ── 헤더 우클릭 메뉴 ──
  const onHeaderContext = useCallback((e, colKey) => {
    e.preventDefault(); e.stopPropagation();
    setHeaderMenu({ x: e.clientX, y: e.clientY, colKey });
  }, []);
  const closeHeaderMenu = useCallback(() => setHeaderMenu(null), []);
  const hideColumn = useCallback((key) => {
    setHiddenCols(prev => { const n = new Set(prev); n.add(key); return n; });
    closeHeaderMenu();
  }, [closeHeaderMenu]);
  const showColumn = useCallback((key) => {
    setHiddenCols(prev => { const n = new Set(prev); n.delete(key); return n; });
  }, []);
  const showAllColumns = useCallback(() => {
    setHiddenCols(new Set());
    closeHeaderMenu();
  }, [closeHeaderMenu]);

  // ── 가로 고정 ──
  const freezeColumn = useCallback((key) => {
    setFreezeColKey(key);
    closeHeaderMenu();
  }, [closeHeaderMenu]);
  const unfreezeColumn = useCallback(() => {
    setFreezeColKey(null);
    closeHeaderMenu();
  }, [closeHeaderMenu]);

  // ── 헤더 th props (style 제외) ──
  const getHeaderProps = useCallback((col) => ({
    draggable: true,
    onDragStart: (e) => onDragStart(e, col.key),
    onDragOver,
    onDragEnter: (e) => onDragEnter(e, col.key),
    onDragLeave,
    onDrop: (e) => onDrop(e, col.key),
    onDragEnd,
    onContextMenu: (e) => onHeaderContext(e, col.key),
  }), [onDragStart, onDragOver, onDragEnter, onDragLeave, onDrop, onDragEnd, onHeaderContext]);

  return {
    visibleColumns, colWidths, configLoaded,
    getHeaderProps, onResizeStart,
    headerMenu, closeHeaderMenu, hideColumn, showColumn, showAllColumns, hiddenCols, defaultColumns,
    saveConfig, resetConfig,
    freezeColKey, freezeColumn, unfreezeColumn,
  };
};

export default useGridConfig;
