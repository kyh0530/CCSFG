/**
 * 생산품등록 (ProductCret.jsx) — 매장 생산표 만들기
 *
 * 생산표 줄 = PRODUCT(생산품·묶음 제목 줄·빈 줄) + [상품등록]에서 '생산' 체크한 판매상품.
 * 매장 화이트보드 생산표처럼 줄 순서를 ⠿ 끌기 또는 '순서' 숫자 입력으로 바꾸고,
 * 제목 줄·빈 줄로 묶음을 나눈다. 정한 순서는 생산수량 등록(PC·모바일)에 그대로 보인다.
 *   - [신규] 는 툴바 라디오에서 고른 종류(생산품·제목 줄·빈 줄)를 선택한 줄 아래에 추가한다.
 *   - 순서 번호는 10 단위 (10, 20, 30 …). 15 를 넣으면 10번과 20번 사이로 들어가고 다시 10 단위로 매긴다.
 *   - 판매상품 줄은 순서만 바꾼다. 넣고 빼기는 [매장상품 가져오기] 팝업 체크(또는 줄 삭제)
 *     → goods.GD_PDT_YN 즉시 저장, 새로 넣은 상품은 맨 아래(순서 미지정).
 *   - 순서는 매장별 → 조회·저장 모두 매장 선택 필수
 *   - 저장: 생산품·제목·빈 줄 → PRODUCT / 판매상품 → goods.GD_PDT_SORT_NO
 *     (goods 는 생산 체크·순서 모두 MOD_DT 미변경)
 *   - sort_no 는 화면 번호(위치×10), _sort_db 는 DB 에 저장된 순서. 순서를 바꾼 뒤 저장하면
 *     화면 번호와 _sort_db 가 다른 줄을 모두 화면 번호로 다시 저장한다 (옛 0/9999 값 정리 포함).
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import ProductSelectDialog from './ProductSelectDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { LINE_TITLE, LINE_BLANK, lineRowClass } from './productLineUtils';
import { numFmt } from './formatUtils';

const MENU_ID = 'm_product_cret';
const ROW_H = 29;   // DataGrid 기본 행 높이
const STEP = 10;    // 순서 번호 간격 — 사이에 끼워 넣기 쉽게

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';
const grayStyle = () => ({ color: '#999' });

const isGoods = (row) => row?.src === 'G';
const isPrdItem = (row) => !isGoods(row) && !row?.line_kd;   // 생산품(반제품) 줄
const kindLabel = (row) => (
  row.line_kd === LINE_TITLE ? '제목' : row.line_kd === LINE_BLANK ? '빈 줄'
    : isGoods(row) ? '판매상품' : '생산품'
);
const KIND_COLOR = { 판매상품: '#1d4ed8', 생산품: '#92400e' };

/** [신규] 로 추가할 줄 종류 (툴바 라디오) */
const NEW_KINDS = [
  { value: '',         label: '생산품' },
  { value: LINE_TITLE, label: '제목 줄' },
  { value: LINE_BLANK, label: '빈 줄' },
];

/** 화면 위치대로 순서 번호(10, 20, 30 …) 다시 매기기 */
const posNo = (i) => (i + 1) * STEP;
const renumber = (rows) => rows.map((r, i) => (r.sort_no === posNo(i) ? r : { ...r, sort_no: posNo(i) }));

/** 끌어서 놓은 위치가 그 줄의 아래쪽 절반인가 */
const isDropAfter = (e) => {
  const rc = e.currentTarget.getBoundingClientRect();
  return e.clientY > rc.top + rc.height / 2;
};

const SORT_TIP = '[순서 바꾸기]\n'
  + '**번호 입력**: 번호는 10 단위입니다. 그 번호 자리로 옮겨집니다.\n'
  + '예) **15** → 10번과 20번 사이 / **0** → 맨 위. 옮긴 뒤 번호는 다시 10 단위로 매겨집니다.\n'
  + '**⠿ 끌기**: 왼쪽 손잡이를 끌어 원하는 줄 위·아래에 놓습니다.\n'
  + '정한 순서는 생산수량 등록(PC·모바일)에 그대로 보입니다.';

const ProductCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const uidRef = useRef(0);
  const rootRef = useRef(null);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const isShopSelected = !!filters.shop_id && filters.shop_id !== 'ALL';
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [data, setData] = useState([]);
  const [selUid, setSelUid] = useState(null);
  const [orderTouched, setOrderTouched] = useState(false);   // 조회 후 줄 순서를 바꿨는가
  const [goodsDlgOpen, setGoodsDlgOpen] = useState(false);   // [매장상품 가져오기] 팝업
  const [newKind, setNewKind] = useState('');                 // [신규] 로 추가할 줄 종류
  const selectedIdx = useMemo(() => data.findIndex(r => r._uid === selUid), [data, selUid]);

  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const filteredRef = useRef([]);
  useEffect(() => { filteredRef.current = data; }, [data]);

  /* ── 브랜드/매장 변경 시 자동 재조회 ── */
  const prevFiltersRef = useRef(filters);
  useEffect(() => {
    const prev = prevFiltersRef.current;
    prevFiltersRef.current = filters;
    if (prev.s_id === filters.s_id && prev.shop_id === filters.shop_id) return;
    if (!filters.s_id) return;
    setGoodsDlgOpen(false);   // 팝업은 열 때의 매장 기준 — 매장이 바뀌면 닫는다
    if (!searched && prev.s_id === filters.s_id) return;
    if (!isShopSelected) { setData([]); setSearched(false); return; }
    doSearch();
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 조회 ── */
  const doSearch = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!isShopSelected) {
      showMsg('매장을 선택하세요.\n생산표 순서는 매장마다 따로 정합니다.', 'warning'); return;
    }

    const params = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id };

    setLoading(true);
    try {
      const rows = await apiFetch('/api/product-cret/list', params);
      if (!rows) return;
      setData((rows || []).map((r, i) => ({
        ...r,
        ...(r.line_kd ? { prd_basic_qty: null, prd_day_qty: null, prd_add_crg: null, _isSubtotal: true } : {}),
        _sort_db: r.sort_no,
        sort_no: posNo(i),
        _uid: ++uidRef.current,
      })));
      setOrderTouched(false);
      setSearched(true);
      setSelUid(null);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 줄 옮기기 ── */
  const moveRow = useCallback((uid, targetUid, after) => {
    if (uid === targetUid) return;
    setData(prev => {
      const from = prev.findIndex(r => r._uid === uid);
      if (from < 0) return prev;
      const next = [...prev];
      const [row] = next.splice(from, 1);
      let to = next.findIndex(r => r._uid === targetUid);
      if (to < 0) return prev;
      if (after) to += 1;
      next.splice(to, 0, row);
      return renumber(next);
    });
    setOrderTouched(true);
  }, []);

  /** 순서 번호 입력 → 그 번호 자리로 (15 = 10번과 20번 사이).
   *  올릴 때는 같은 번호 줄 앞에, 내릴 때는 같은 번호 줄 뒤에 놓아야 입력한 번호를 그대로 차지한다. */
  const moveToNumber = useCallback((uid, no) => {
    if (!Number.isFinite(no) || no < 0) return;
    const cur = filteredRef.current.find(r => r._uid === uid);
    if (!cur || cur.sort_no === no) return;   // 번호 그대로 → 순서 변경 아님
    setData(prev => {
      const from = prev.findIndex(r => r._uid === uid);
      if (from < 0) return prev;
      const row = prev[from];
      if (no === row.sort_no) return prev;
      const others = prev.filter(r => r._uid !== uid);
      const to = no < row.sort_no
        ? others.filter(r => r.sort_no < no).length
        : others.filter(r => r.sort_no <= no).length;
      others.splice(to, 0, row);
      return renumber(others);
    });
    setOrderTouched(true);
  }, []);

  /* ── ⠿ 끌어서 옮기기 ── */
  const dragUidRef = useRef(null);
  const dropMarkRef = useRef(null);
  const [dropMark, setDropMark] = useState(null);   // { uid, after } 놓을 위치 선
  const [dragUid, setDragUid] = useState(null);

  const clearDrag = useCallback(() => {
    dragUidRef.current = null;
    dropMarkRef.current = null;
    setDropMark(null);
    setDragUid(null);
  }, []);

  const onHandleDragStart = useCallback((e, row) => {
    dragUidRef.current = row._uid;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(row._uid));   // Firefox 는 데이터가 있어야 끌기가 시작된다
    const tr = e.currentTarget.closest('tr');
    if (tr) e.dataTransfer.setDragImage(tr, 20, 14);
    setTimeout(() => setDragUid(row._uid), 0);   // 끌기 시작 순간 DOM 을 바꾸면 끌기가 취소될 수 있어 다음 틱에
  }, []);

  // 손잡이 줄이 가상 스크롤로 사라지면 dragend 가 안 올 수 있어 창 단위로도 정리
  useEffect(() => {
    window.addEventListener('dragend', clearDrag);
    window.addEventListener('drop', clearDrag);
    return () => {
      window.removeEventListener('dragend', clearDrag);
      window.removeEventListener('drop', clearDrag);
    };
  }, [clearDrag]);

  const rowProps = useCallback((row) => ({
    'data-uid': row._uid,
    onDragOver: (e) => {
      if (dragUidRef.current == null) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const after = isDropAfter(e);
      const cur = dropMarkRef.current;
      if (cur && cur.uid === row._uid && cur.after === after) return;
      dropMarkRef.current = { uid: row._uid, after };
      setDropMark(dropMarkRef.current);
    },
    onDrop: (e) => {
      if (dragUidRef.current == null) return;
      e.preventDefault();
      moveRow(dragUidRef.current, row._uid, isDropAfter(e));
      clearDrag();
    },
  }), [moveRow, clearDrag]);

  const rowClassName = useCallback((row) => {
    let cls = lineRowClass(row);
    if (dropMark?.uid === row._uid) cls += dropMark.after ? ' grid-drop-after' : ' grid-drop-before';
    if (dragUid === row._uid) cls += ' grid-dragging';
    return cls;
  }, [dropMark, dragUid]);

  /* ── 하단 합계 줄: 생산품·판매상품 건수 ──
     컬럼 정의를 다시 만들면 useGridConfig 가 그리드 설정을 초기화·재조회하므로 건수는 ref 로 읽는다. */
  const lineCounts = useMemo(() => {
    let prd = 0, prdOff = 0, gd = 0;
    data.forEach(r => {
      if (isGoods(r)) gd += 1;
      else if (!r.line_kd) { prd += 1; if (r.live_yn === 'N') prdOff += 1; }
    });
    return { prd, prdOff, gd };
  }, [data]);
  const countsRef = useRef(lineCounts);
  countsRef.current = lineCounts;

  /* ── 컬럼 정의 ── */
  const columns = useMemo(() => [
    { key: '_drag', label: '', width: 36, align: 'center',
      format: (_, row) => (
        <span className="grid-drag-handle" draggable title="끌어서 순서 바꾸기"
          onDragStart={e => onHandleDragStart(e, row)} onDragEnd={clearDrag}>⠿</span>
      ) },
    { key: 'sort_no',       label: '순서',       width: 70, type: 'num', editable: true, noSum: true,
      headerTip: SORT_TIP },
    { key: '_kind',         label: '구분',       width: 70, align: 'center',
      format: (_, row) => kindLabel(row),
      cellStyle: (row) => (row.line_kd ? undefined : { color: KIND_COLOR[kindLabel(row)], fontWeight: 600 }) },
    { key: 'prd_id',        label: 'ID',         width: 95, align: 'center',
      format: (v, row) => (row.line_kd ? '' : v) },
    { key: 'prd_nm',        label: '생산품명 / 제목', width: 220,
      editable: (row) => !isGoods(row) && row.line_kd !== LINE_BLANK,
      cellClassName: () => 'prd-nm-cell',
      footerValue: () => {
        const c = countsRef.current;
        return `생산품 ${numFmt(c.prd)}건${c.prdOff ? `(미사용 ${numFmt(c.prdOff)})` : ''} · 판매상품 ${numFmt(c.gd)}건`;
      } },
    { key: 'prd_basic_qty', label: '기본\n생산량', width: 80, type: 'num', editable: isPrdItem, noSum: true },
    { key: 'prd_day_qty',   label: '일\n생산량',  width: 80, type: 'num', editable: isPrdItem, noSum: true },
    { key: 'prd_add_crg',   label: '추가\n단가',  width: 90, type: 'num', editable: isPrdItem, noSum: true },
    { key: 'live_yn',       label: '사용',       width: 60, align: 'center', type: 'checkbox',
      cellClassName: (row) => (isGoods(row) ? 'chk-cell-disabled' : '') },
    { key: 'memo',          label: '메모',       width: 240, editable: (row) => !isGoods(row) },
    { key: 'cret_usrid',    label: '등록자',     width: 80,  cellStyle: grayStyle },
    { key: 'cret_dt',       label: '등록일',     width: 140, align: 'center', format: dtFmt, cellStyle: grayStyle },
    { key: 'mod_usrid',     label: '수정자',     width: 80,  cellStyle: grayStyle },
    { key: 'mod_dt',        label: '수정일',     width: 140, align: 'center', format: dtFmt, cellStyle: grayStyle },
  ], [onHandleDragStart, clearDrag]);

  /* ── 새 줄 추가 후 이름 칸 편집 시작 ── */
  const pendingFocusRef = useRef(null);
  useEffect(() => {
    const uid = pendingFocusRef.current;
    if (uid == null) return undefined;
    pendingFocusRef.current = null;
    const idx = data.findIndex(r => r._uid === uid);
    const scroller = rootRef.current?.querySelector('.data-grid-scroll');
    if (idx < 0 || !scroller) return undefined;
    // 가상 스크롤이라 화면 밖 줄은 DOM 에 없다 → 먼저 그 줄 근처로 스크롤
    const rowTop = idx * ROW_H;
    if (rowTop < scroller.scrollTop || rowTop > scroller.scrollTop + scroller.clientHeight - ROW_H * 3) {
      scroller.scrollTop = Math.max(0, rowTop - scroller.clientHeight / 2);
    }
    const t = setTimeout(() => {
      rootRef.current?.querySelector(`tr[data-uid="${uid}"] td.prd-nm-cell`)?.click();
    }, 80);
    return () => clearTimeout(t);
  }, [data]);

  /* ── 새 줄 (생산품 '' / 제목 T / 빈 줄 B) — 선택한 줄 아래, 없으면 맨 끝 ── */
  const addLine = (lineKd) => {
    if (!isShopSelected || !searched) {
      showMsg('매장을 선택하고 조회한 뒤 추가하세요.', 'warning'); return;
    }
    const newRow = {
      src: 'P', shop_id: filters.shop_id, prd_id: '', prd_nm: '', line_kd: lineKd,
      prd_basic_qty: lineKd ? null : 0, prd_day_qty: lineKd ? null : 0, prd_add_crg: lineKd ? null : 0,
      live_yn: 'Y', memo: '', _sort_db: null,
      ...(lineKd ? { _isSubtotal: true } : {}),
      _uid: ++uidRef.current, _dirty: true, _isNew: true,
    };
    setData(prev => {
      const at = prev.findIndex(r => r._uid === selUid);
      const next = [...prev];
      next.splice(at >= 0 ? at + 1 : prev.length, 0, newRow);
      return renumber(next);
    });
    setOrderTouched(true);
    setSelUid(newRow._uid);
    if (lineKd !== LINE_BLANK) pendingFocusRef.current = newRow._uid;
  };

  /* ── 셀 변경 ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target) return;
    if (key === 'sort_no') {
      if (value === '' || value === null || value === undefined) return;
      moveToNumber(target._uid, Number(value));
      return;
    }
    if (isGoods(target)) return;   // 판매상품 줄은 순서만
    if (target[key] === value) return;
    setData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, [moveToNumber]);

  /* ── 저장 ── */
  const doSave = () => {
    if (!isShopSelected) { showMsg('매장을 선택하세요.', 'warning'); return; }

    // 순서를 바꿨으면 위치 번호가 저장값과 다른 줄도 모두 저장 대상
    const saveRows = [];
    data.forEach((r, i) => {
      const pos = posNo(i);
      const orderChanged = orderTouched && pos !== r._sort_db;
      if (!r._dirty && !orderChanged) return;
      const sort_no = orderTouched ? pos : (r._sort_db ?? pos);
      if (isGoods(r)) { saveRows.push({ src: 'G', prd_id: r.prd_id, sort_no }); return; }
      saveRows.push({
        src: 'P', prd_id: r.prd_id, prd_nm: r.prd_nm, line_kd: r.line_kd || '',
        prd_basic_qty: r.prd_basic_qty, prd_day_qty: r.prd_day_qty, prd_add_crg: r.prd_add_crg,
        live_yn: r.live_yn, sort_no, memo: r.memo, info: r.info,
        _isNew: !!r._isNew,
      });
    });
    if (saveRows.length === 0) {
      showMsg('변경 사항이 없습니다.', 'warning'); return;
    }
    const noName = saveRows.find(r => r.src === 'P' && r.line_kd !== LINE_BLANK && !(r.prd_nm || '').trim());
    if (noName) {
      showMsg(noName.line_kd === LINE_TITLE ? '제목 줄의 제목을 입력하세요.' : '생산품명을 입력하세요.', 'warning');
      return;
    }

    setConfirmDlg({
      show: true,
      message: `${saveRows.length}줄을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const result = await apiFetch(
            `/api/product-cret/save?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id)}`,
            null,
            { method: 'POST', body: JSON.stringify({ rows: saveRows }) },
          );
          if (!result) return;
          showMsg(`저장 완료: ${result.saved || saveRows.length}줄`, 'success');
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  /* ── 매장상품 가져오기 (판매상품 생산 체크) ── */
  const pdtGdIds = useMemo(() => new Set(data.filter(isGoods).map(r => r.prd_id)), [data]);
  const pdtQueueRef = useRef(Promise.resolve());   // 빠르게 켰다 껐다 해도 누른 순서대로 반영

  /** 생산 체크 켜기/끄기 → goods.GD_PDT_YN 즉시 저장(MOD_DT 미변경) 후 목록에 줄 추가·제거.
   *  새로 켠 상품은 DB 순서가 비어(9999) 맨 아래 — 화면도 맨 아래에 붙인다. */
  const setGoodsPdt = useCallback((rows, checked) => {
    const gdIds = rows.map(r => r.gd_id);
    const params = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id };
    pdtQueueRef.current = pdtQueueRef.current.then(async () => {
      try {
        await apiFetchRaw('/api/product-cret/goods-pdt', params, {
          method: 'POST', body: JSON.stringify({ gd_ids: gdIds, pdt_yn: checked ? 'Y' : 'N' }),
        });
      } catch (e) {
        showMsg('생산 체크 저장 오류: ' + e.message, 'error');
        return;
      }
      setData(prev => {
        if (!checked) {
          const off = new Set(gdIds);
          return renumber(prev.filter(r => !(isGoods(r) && off.has(r.prd_id))));
        }
        const have = new Set(prev.filter(isGoods).map(r => r.prd_id));
        const add = rows.filter(r => !have.has(r.gd_id)).map(r => ({
          src: 'G', shop_id: params.shop_id, prd_id: r.gd_id, prd_nm: r.gd_nm, line_kd: '',
          prd_basic_qty: null, prd_day_qty: null, prd_add_crg: null,
          live_yn: 'Y', memo: null, _sort_db: 9999, _uid: ++uidRef.current,
        }));
        return add.length ? renumber([...prev, ...add]) : prev;
      });
    });
  }, [filters.h_id, filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  const openGoodsDlg = () => {
    if (!isShopSelected || !searched) {
      showMsg('매장을 선택하고 조회한 뒤 사용하세요.', 'warning'); return;
    }
    setGoodsDlgOpen(true);
  };

  /* ── 삭제 ── */
  const doDelete = () => {
    const target = data.find(r => r._uid === selUid);
    if (!target) { showMsg('삭제할 줄을 선택하세요.', 'warning'); return; }
    if (isGoods(target)) {   // 판매상품 줄 = 생산 체크 해제 (상품 자체는 그대로)
      setConfirmDlg({
        show: true,
        type: 'warning',
        message: `[${target.prd_id}] ${target.prd_nm || ''}\n생산 체크를 끄고 생산표에서 뺄까요?\n(상품은 지워지지 않습니다)`,
        onOk: () => {
          setConfirmDlg(prev => ({ ...prev, show: false }));
          setGoodsPdt([{ gd_id: target.prd_id }], false);
          setSelUid(null);
        },
      });
      return;
    }
    const idVal = (target.prd_id || '').trim();

    if (!idVal) {   // 아직 저장하지 않은 새 줄
      setData(prev => renumber(prev.filter(r => r._uid !== target._uid)));
      setSelUid(null);
      return;
    }

    const name = target.line_kd === LINE_BLANK ? '빈 줄'
      : target.line_kd === LINE_TITLE ? `제목 줄 [${target.prd_nm || ''}]`
        : `[${idVal}] ${target.prd_nm || ''}`;
    const unsaved = orderTouched || data.some(r => r._dirty);
    setConfirmDlg({
      show: true,
      type: 'error',
      message: `${name}\n삭제하시겠습니까?` + (unsaved ? '\n(저장하지 않은 변경 내용은 사라집니다)' : ''),
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const result = await apiFetch(
            `/api/product-cret/delete?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id)}`,
            null,
            { method: 'POST', body: JSON.stringify({ prd_id: idVal }) },
          );
          if (!result) return;
          showMsg('삭제 완료', 'success');
          setSelUid(null);
          doSearch();
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  /* ── 버튼 핸들러 ── */
  const handleButton = useCallback((action) => {
    switch (action) {
      case 'new':    addLine(newKind); break;
      case 'search': doSearch();   break;
      case 'delete': doDelete();   break;
      case 'save':   doSave();     break;
      case 'close':  onClose?.();  break;
      default: break;
    }
  }, [filters, data, selUid, orderTouched, searched, newKind]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={rootRef} style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user}
          filters={filters}
          onFilterChange={setFilters}
          buttons={{ new: true, search: true, delete: true, save: true, close: true }}
          onButton={handleButton}
        >
          <button type="button" className="toolbar-btn" onClick={openGoodsDlg}>📦 매장상품 가져오기</button>
          <div className="toolbar-radio-group">
            <span style={{ fontSize: 12, fontWeight: 600, color: '#374151', margin: '0 4px 0 6px', whiteSpace: 'nowrap' }}>
              신규 추가 방식
            </span>
            {NEW_KINDS.map(k => (
              <label key={k.value || 'item'}>
                <input type="radio" name="prd_new_kind" value={k.value}
                  checked={newKind === k.value} onChange={() => setNewKind(k.value)} />
                <span>{k.label}</span>
              </label>
            ))}
          </div>
          <span style={{ fontSize: 11, color: '#6b7280' }}>
            [신규] = 고른 종류를 선택한 줄 아래에 추가 · ⠿ 끌기 또는 번호로 이동 (10 단위, 15 = 10과 20 사이)
          </span>
        </PageToolbar>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={columns}
          data={data}
          showFooter
          emptyMessage={searched ? '조회 결과가 없습니다.' : '매장을 선택하고 조회 버튼을 눌러 생산표를 불러오세요.'}
          onCellChange={handleCellChange}
          onRowClick={(row) => setSelUid(row?._uid ?? null)}
          selectedRowIndex={selectedIdx}
          rowProps={rowProps}
          rowClassName={rowClassName}
        />
      </div>

      <ProductSelectDialog
        show={goodsDlgOpen}
        h_id={filters.h_id} s_id={filters.s_id} shop_id={filters.shop_id}
        title="📦 매장상품 가져오기 — 생산 체크"
        checkedIds={pdtGdIds}
        onCheckChange={setGoodsPdt}
        searchOnOpen
        onClose={() => setGoodsDlgOpen(false)}
      />
      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show}
        type={confirmDlg.type}
        message={confirmDlg.message}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default ProductCret;
