/**
 * LabelDesigner – 라벨 디자인 만들기 (LabelPrint 2번째 탭)
 *
 * 매장마다 라벨지 크기도, 상품명·바코드·금액·원산지의 자리도 달라서
 * 사용자가 직접 라벨 크기를 정하고 항목을 원하는 위치에 끌어다 놓게 한다.
 *
 * 저장 형태 (DB 컬럼 추가 없음):
 *   LABEL_TEMPLATE.component_name = 'DynamicLayout'
 *   required_fields = 항상 인쇄할 요소 배열   (NVARCHAR 2000)
 *   optional_fields = 인쇄 탭에서 체크로 켜고 끄는 요소 배열 (NVARCHAR 2000)
 *   LABEL_TEMPLATE_SHOP 한 건으로 '이 매장 소유' 표시
 *
 * 화면 구성:
 *   좌 – 디자인 목록 + 항목 팔레트
 *   중 – 캔버스 (DynamicLayout 을 그대로 그린 뒤 확대, 그 위에 드래그 손잡이)
 *   우 – 라벨 크기 + 선택한 요소 속성 + 용량 게이지
 *
 * 신규/저장/삭제는 화면 안에 버튼을 두지 않고 useImperativeHandle 로
 * 부모(LabelPrint)의 상단 툴바 버튼에 연결한다. (BarcodeRuleEditor 와 같은 패턴)
 *
 * Props: { h_id, s_id, b_id, shop_id }
 */
import {
  useState, useEffect, useRef, useMemo, useCallback,
  forwardRef, useImperativeHandle,
} from 'react';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import LoadingOverlay from './LoadingOverlay';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import DynamicLayout from './labels/DynamicLayout';
import {
  FIELD_LABELS, PALETTE_FIELDS, EL_DEFAULTS, MAX_FIELDS_LEN, PX_PER_MM,
  makeElement, serializedLength, isStaticText, elementLabel, compactElement,
} from './labels/labelFields';

const SNAP_MM = 0.5;     // 눈금 맞춤 단위
const MIN_EL_MM = 2;     // 요소 최소 크기
const MAX_LABEL_MM = 300;

/** 미리보기용 가짜 상품 (인쇄 탭 썸네일과 같은 값) */
const SAMPLE_ROW = {
  gd_id: '1001',
  gd_nm: '상품명 예시',
  gd_prt_nm: '상품명 예시',
  gd_barcode: '8801234567890',
  gd_uc: 12345,
  gd_origin_nm: '대한민국',
  gd_unit_std_nm: '200g',
  shop_nm: '강남점',
};
const SAMPLE_EXTRA = { mfr_date: '2026-09-15', exp_date: '2026-10-15' };

const BLANK_FORM = { template_name: '', width_mm: 40, height_mm: 30, category: '가격표', memo: '' };

const ALIGN_OPTIONS = [
  { value: 'left',   label: '왼쪽' },
  { value: 'center', label: '가운데' },
  { value: 'right',  label: '오른쪽' },
];

const round1 = (v) => Math.round(v * 10) / 10;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** 이 디자인을 왜 못 고치는지 한 줄로 설명 (고칠 수 있으면 빈 문자열) */
const lockReason = (t, shopId) => {
  if (!t || t.editable) return '';
  if ((t.shared_yn || 'Y') === 'Y') {
    return '모든 브랜드가 함께 쓰는 기본 디자인이라 고칠 수 없습니다. 복제해서 내 디자인으로 만들면 마음대로 고칠 수 있습니다.';
  }
  if ((t.shop_cnt || 0) > 1) {
    return '여러 매장에 함께 내려간 디자인이라 여기서 고칠 수 없습니다. 복제해서 내 디자인으로 만들어 고치세요.';
  }
  if (t.owner_shop_id === 'ALL' && shopId !== 'ALL') {
    return '브랜드 전체가 함께 쓰는 디자인입니다. 위쪽 매장 선택을 전체로 바꾸면 바로 고칠 수 있습니다.';
  }
  if (t.owner_shop_id && t.owner_shop_id !== shopId) {
    return `다른 매장(${t.owner_shop_id})에서 만든 디자인입니다. 복제해서 내 디자인으로 만들어 고치세요.`;
  }
  return '여기서 만든 디자인이 아니라 고칠 수 없습니다. 복제해서 내 디자인으로 만들어 고치세요.';
};

/** 숫자 입력값을 안전하게 읽기 (빈 값이면 fallback) */
const numOr = (v, dflt) => {
  if (v === '' || v === null || v === undefined) return dflt;
  const n = Number(v);
  return Number.isFinite(n) ? n : dflt;
};

const LabelDesigner = forwardRef(function LabelDesigner({ h_id, s_id, shop_id }, ref) {
  // ── 목록 ──
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(false);
  const listCtrlRef = useRef(null);

  // ── 편집 중인 디자인 ──
  const [curId, setCurId] = useState(null);        // null = 아직 저장 안 한 새 디자인
  const [editable, setEditable] = useState(true);  // 읽기 전용이면 false
  const [form, setForm] = useState(BLANK_FORM);
  const [elements, setElements] = useState([]);    // [{ ...요소, _opt, _uid }]
  const [selUid, setSelUid] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [lockMsg, setLockMsg] = useState('');   // 읽기 전용일 때 그 이유
  const uidRef = useRef(0);

  // ── 캔버스 ──
  const [zoom, setZoom] = useState(4);
  const [snap, setSnap] = useState(true);
  const canvasBoxRef = useRef(null);

  // ── 알림 ──
  const [alertState, setAlertState] = useState({ msg: '', type: 'info' });
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: 'confirm', onOk: null });
  const showMsg = useCallback((msg, type = 'info') => setAlertState({ msg, type }), []);

  const W = clamp(numOr(form.width_mm, 40), 1, MAX_LABEL_MM);
  const H = clamp(numOr(form.height_mm, 30), 1, MAX_LABEL_MM);

  // 드래그 중에는 최신 값이 필요해서 ref 로도 들고 있는다
  const zoomRef = useRef(zoom);  zoomRef.current = zoom;
  const snapRef = useRef(snap);  snapRef.current = snap;
  const sizeRef = useRef({ W, H }); sizeRef.current = { W, H };
  const editableRef = useRef(editable); editableRef.current = editable;

  const selIdx = useMemo(
    () => elements.findIndex(e => e._uid === selUid),
    [elements, selUid]
  );
  const selEl = selIdx >= 0 ? elements[selIdx] : null;

  /* ══════════ 목록 조회 ══════════ */
  useEffect(() => () => { listCtrlRef.current?.abort(); }, []);

  const loadList = useCallback(async (keepId = null) => {
    if (!h_id || !s_id || !shop_id) { setTemplates([]); return null; }
    listCtrlRef.current?.abort();
    const ctrl = new AbortController();
    listCtrlRef.current = ctrl;
    setLoading(true);
    try {
      const rows = await apiFetchRaw('/api/label-print/templates/designer-list',
        { h_id, s_id, shop_id }, { signal: ctrl.signal });
      const list = rows || [];
      setTemplates(list);
      return keepId ? list.find(t => t.template_id === keepId) || null : null;
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('디자인 목록 조회 오류: ' + e.message, 'error');
      return null;
    } finally {
      setLoading(false);
    }
  }, [h_id, s_id, shop_id, showMsg]);

  // 브랜드·매장이 바뀌면 목록을 다시 읽고 편집 중이던 내용은 비운다
  useEffect(() => {
    setCurId(null);
    setElements([]);
    setSelUid(null);
    setForm(BLANK_FORM);
    setEditable(true);
    setLockMsg('');
    setDirty(false);
    loadList();
  }, [loadList]);

  /* ══════════ 캔버스 배율 ══════════ */
  const fitZoom = useCallback(() => {
    const box = canvasBoxRef.current;
    if (!box) return;
    const padding = 48;
    const availW = Math.max(120, box.clientWidth - padding);
    const availH = Math.max(120, box.clientHeight - padding);
    const z = Math.min(availW / (W * PX_PER_MM), availH / (H * PX_PER_MM));
    setZoom(clamp(round1(z), 1, 12));
  }, [W, H]);

  // 라벨 크기가 바뀌면 화면에 맞춰준다
  useEffect(() => { fitZoom(); }, [fitZoom]);

  /* ══════════ 디자인 불러오기 ══════════ */
  const toEditable = (arr, isOpt) => (Array.isArray(arr) ? arr : [])
    .map(raw => {
      // 예전 문자열 형태("gd_nm")도 받아준다
      const base = typeof raw === 'string' ? makeElement(raw) : raw;
      if (!base || typeof base !== 'object') return null;
      return { ...EL_DEFAULTS, ...base, _opt: isOpt, _uid: ++uidRef.current };
    })
    .filter(Boolean);

  const openTemplate = useCallback((t, { asCopy = false } = {}) => {
    const els = [
      ...toEditable(t.required_fields, false),
      ...toEditable(t.optional_fields, true),
    ];
    setElements(els);
    setSelUid(els.length ? els[0]._uid : null);
    setForm({
      template_name: asCopy ? `${t.template_name} 복사본` : (t.template_name || ''),
      width_mm:  numOr(t.width_mm, 40),
      height_mm: numOr(t.height_mm, 30),
      category:  t.category || '가격표',
      memo:      t.memo || '',
    });
    setCurId(asCopy ? null : t.template_id);
    setEditable(asCopy ? true : !!t.editable);
    setLockMsg(asCopy ? '' : lockReason(t, shop_id));
    setDirty(asCopy);
  }, [shop_id]);

  const confirmDiscard = (run) => {
    if (!dirty) { run(); return; }
    setConfirmDlg({
      show: true,
      type: 'warning',
      message: '저장하지 않은 변경 내용이 있습니다. 버리고 이동할까요?',
      onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); run(); },
    });
  };

  const handlePickTemplate = (t) => confirmDiscard(() => openTemplate(t));

  const doNew = useCallback(() => {
    confirmDiscard(() => {
      setCurId(null);
      setEditable(true);
      setLockMsg('');
      setForm(BLANK_FORM);
      setElements([]);
      setSelUid(null);
      setDirty(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty]);

  /* ══════════ 요소 추가·수정·삭제 ══════════ */
  const addElement = (field) => {
    if (!editable) { showMsg('읽기 전용 디자인입니다. [복제]로 내 디자인을 먼저 만드세요.', 'warning'); return; }
    const el = makeElement(field);
    el.w = Math.min(el.w, W);
    el.h = Math.min(el.h, H);
    // 겹치지 않게 조금씩 아래로 놓는다
    const step = elements.length;
    el.x = clamp(round1(1 + (step % 6)), 0, Math.max(0, W - el.w));
    el.y = clamp(round1(1 + step), 0, Math.max(0, H - el.h));
    const next = { ...el, _opt: false, _uid: ++uidRef.current };
    setElements(prev => [...prev, next]);
    setSelUid(next._uid);
    setDirty(true);
  };

  const patchSel = useCallback((patch) => {
    if (!editableRef.current) return;
    setElements(prev => prev.map(e => (e._uid === selUid ? { ...e, ...patch } : e)));
    setDirty(true);
  }, [selUid]);

  // 입력 중에 하한을 바로 적용하면 '12' 를 치려다 '22' 가 되어버린다.
  // 입력 중에는 상한만 막고, 하한은 포커스가 빠질 때 맞춘다 (인쇄 탭 글자크기 입력과 동일)
  const onNumChange = (key, max) => (e) => {
    const raw = e.target.value;
    if (raw === '') { patchSel({ [key]: '' }); return; }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) return;
    patchSel({ [key]: Math.min(max, n) });
  };
  const onNumBlur = (key, min, max) => () => {
    const v = selEl?.[key];
    const n = Number(v);
    const safe = (v === '' || v === null || v === undefined || !Number.isFinite(n)) ? min : n;
    patchSel({ [key]: round1(clamp(safe, min, max)) });
  };

  const removeSel = useCallback(() => {
    if (!editableRef.current || !selUid) return;
    setElements(prev => {
      const idx = prev.findIndex(e => e._uid === selUid);
      const next = prev.filter(e => e._uid !== selUid);
      const fallback = next[Math.min(idx, next.length - 1)];
      setSelUid(fallback ? fallback._uid : null);
      return next;
    });
    setDirty(true);
  }, [selUid]);

  /* ══════════ 드래그 / 크기 조절 ══════════ */
  const dragCleanupRef = useRef(null);
  useEffect(() => () => { dragCleanupRef.current?.(); }, []);

  const snapMm = (v) => (snapRef.current ? Math.round(v / SNAP_MM) * SNAP_MM : round1(v));

  const startDrag = (uid, mode) => (e) => {
    if (!editableRef.current) return;
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setSelUid(uid);

    const cur = elements.find(el => el._uid === uid);
    if (!cur) return;

    const start = {
      x: e.clientX, y: e.clientY,
      x0: numOr(cur.x, 0), y0: numOr(cur.y, 0),
      w0: numOr(cur.w, 20), h0: numOr(cur.h, 5),
    };

    document.body.style.cursor = mode === 'resize' ? 'nwse-resize' : 'move';
    document.body.style.userSelect = 'none';

    const onMove = (ev) => {
      const scale = PX_PER_MM * zoomRef.current;
      const dx = (ev.clientX - start.x) / scale;
      const dy = (ev.clientY - start.y) / scale;
      const { W: lw, H: lh } = sizeRef.current;

      setElements(prev => prev.map(el => {
        if (el._uid !== uid) return el;
        if (mode === 'resize') {
          const w = clamp(snapMm(start.w0 + dx), MIN_EL_MM, lw - numOr(el.x, 0));
          const h = clamp(snapMm(start.h0 + dy), MIN_EL_MM, lh - numOr(el.y, 0));
          return { ...el, w: round1(w), h: round1(h) };
        }
        const x = clamp(snapMm(start.x0 + dx), 0, Math.max(0, lw - numOr(el.w, 0)));
        const y = clamp(snapMm(start.y0 + dy), 0, Math.max(0, lh - numOr(el.h, 0)));
        return { ...el, x: round1(x), y: round1(y) };
      }));
      setDirty(true);
    };

    const onUp = () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      dragCleanupRef.current = null;
    };

    dragCleanupRef.current = onUp;
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  /* ══════════ 키보드 (Delete 삭제 / 방향키 미세 이동) ══════════
     캔버스에 onKeyDown 을 달면 드래그의 preventDefault 때문에 포커스가 안 잡혀
     키가 먹지 않는다. 문서에 걸고 입력칸·다이얼로그일 때만 비켜준다. */
  useEffect(() => {
    const onKey = (e) => {
      if (!editable || !selEl) return;
      if (alertState.msg || confirmDlg.show) return;      // 다이얼로그가 떠 있으면 양보

      // 글자를 치는 중이면 건드리지 않는다
      const t = e.target;
      const tag = t?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || t?.isContentEditable) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        removeSel();
        return;
      }
      const map = {
        ArrowLeft:  [-SNAP_MM, 0], ArrowRight: [SNAP_MM, 0],
        ArrowUp:    [0, -SNAP_MM], ArrowDown:  [0, SNAP_MM],
      };
      const mv = map[e.key];
      if (!mv) return;
      e.preventDefault();
      patchSel({
        x: round1(clamp(numOr(selEl.x, 0) + mv[0], 0, Math.max(0, W - numOr(selEl.w, 0)))),
        y: round1(clamp(numOr(selEl.y, 0) + mv[1], 0, Math.max(0, H - numOr(selEl.h, 0)))),
      });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [editable, selEl, alertState.msg, confirmDlg.show, removeSel, patchSel, W, H]);

  /* ══════════ 용량 게이지 ══════════ */
  const reqList = useMemo(() => elements.filter(e => !e._opt), [elements]);
  const optList = useMemo(() => elements.filter(e => e._opt), [elements]);
  const reqLen = useMemo(() => serializedLength(reqList), [reqList]);
  const optLen = useMemo(() => serializedLength(optList), [optList]);
  const overflow = reqLen > MAX_FIELDS_LEN || optLen > MAX_FIELDS_LEN;

  /* ══════════ 저장 / 삭제 ══════════ */
  const doSave = useCallback(async () => {
    if (!h_id || !s_id || !shop_id) return showMsg('상단에서 브랜드·매장을 먼저 선택하세요.', 'warning');
    if (!editable) {
      return showMsg(lockMsg || '이 디자인은 여기서 고칠 수 없습니다. [복제]로 내 디자인을 만든 뒤 저장하세요.', 'warning');
    }
    if (!form.template_name.trim()) return showMsg('디자인 이름을 입력하세요.', 'warning');
    if (W < 1 || W > MAX_LABEL_MM || H < 1 || H > MAX_LABEL_MM) {
      return showMsg(`라벨 가로·세로는 1 ~ ${MAX_LABEL_MM}mm 사이로 입력하세요.`, 'warning');
    }
    if (elements.length === 0) return showMsg('라벨에 올릴 항목을 하나 이상 추가하세요.', 'warning');

    const outside = elements.find(e =>
      numOr(e.x, 0) < 0 || numOr(e.y, 0) < 0 ||
      numOr(e.x, 0) + numOr(e.w, 0) > W + 0.05 ||
      numOr(e.y, 0) + numOr(e.h, 0) > H + 0.05
    );
    if (outside) {
      return showMsg(`'${elementLabel(outside)}' 항목이 라벨 밖으로 나가 있습니다. 안쪽으로 옮겨주세요.`, 'warning');
    }
    if (overflow) {
      return showMsg(
        `배치한 항목이 너무 많아 저장할 수 없습니다.\n` +
        `항상 인쇄 ${reqLen} / ${MAX_FIELDS_LEN}자, 선택 인쇄 ${optLen} / ${MAX_FIELDS_LEN}자\n` +
        `항목을 줄이거나 앞뒤 문구를 짧게 해주세요.`, 'warning');
    }

    setLoading(true);
    try {
      const body = {
        h_id, s_id, shop_id,
        template_id: curId,
        template_name: form.template_name.trim(),
        category: form.category || '가격표',
        width_mm: W,
        height_mm: H,
        required_fields: reqList.map(compactElement),
        optional_fields: optList.map(compactElement),
        memo: form.memo || null,
      };
      const res = await apiFetchRaw('/api/label-print/templates/save', null,
        { method: 'POST', body: JSON.stringify(body) });
      const newId = res?.template_id || curId;
      setCurId(newId);
      setEditable(true);
      setDirty(false);
      await loadList();
      showMsg('저장했습니다. 인쇄 탭에서 바로 쓸 수 있습니다.', 'success');
    } catch (e) {
      showMsg('저장 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [h_id, s_id, shop_id, editable, lockMsg, form, W, H, elements, overflow,
      reqLen, optLen, reqList, optList, curId, loadList, showMsg]);

  const doDelete = useCallback(() => {
    if (!curId) return showMsg('저장된 디자인을 먼저 선택하세요.', 'warning');
    if (!editable) return showMsg(lockMsg || '이 디자인은 여기서 지울 수 없습니다.', 'warning');
    setConfirmDlg({
      show: true,
      type: 'error',
      message: `'${form.template_name}' 디자인을 지우시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading(true);
        try {
          await apiFetchRaw('/api/label-print/templates/delete', null, {
            method: 'POST',
            body: JSON.stringify({ h_id, s_id, shop_id, template_id: curId }),
          });
          setCurId(null);
          setForm(BLANK_FORM);
          setElements([]);
          setSelUid(null);
          setEditable(true);
          setLockMsg('');
          setDirty(false);
          await loadList();
          showMsg('지웠습니다.', 'success');
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [curId, editable, lockMsg, form.template_name, h_id, s_id, shop_id, loadList, showMsg]);

  useImperativeHandle(ref, () => ({ doSave, doNew, doDelete }), [doSave, doNew, doDelete]);

  /* ══════════ 렌더 ══════════ */
  if (!h_id || !s_id) {
    return (
      <div style={{ padding: 40, color: '#6b7280', fontSize: 13, textAlign: 'center' }}>
        상단 툴바에서 브랜드를 먼저 선택하세요.
      </div>
    );
  }

  const curTemplate = curId ? templates.find(t => t.template_id === curId) || null : null;
  const canvasW = W * PX_PER_MM * zoom;
  const canvasH = H * PX_PER_MM * zoom;
  const myList = templates.filter(t => t.editable);
  const sharedList = templates.filter(t => !t.editable);

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', background: '#f3f4f6', position: 'relative' }}>

      {/* ── 좌: 디자인 목록 + 항목 팔레트 ── */}
      <aside style={sidePaneStyle(250)}>
        <div style={paneTitleStyle}>📁 디자인 목록</div>
        <div style={{ overflowY: 'auto', maxHeight: '45%', padding: '6px 0' }}>
          {myList.length > 0 && <div style={groupLabelStyle}>내가 만든 디자인</div>}
          {myList.map(t => (
            <button key={t.template_id} type="button"
              onClick={() => handlePickTemplate(t)}
              style={tplItemStyle(t.template_id === curId)}>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {t.template_name}
              </span>
              <span style={tplSizeStyle}>{t.width_mm}×{t.height_mm}</span>
            </button>
          ))}

          {sharedList.length > 0 && <div style={groupLabelStyle}>읽기 전용 (복제해서 사용)</div>}
          {sharedList.map(t => (
            <div key={t.template_id} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '0 8px 0 0' }}>
              <button type="button"
                onClick={() => handlePickTemplate(t)}
                style={{ ...tplItemStyle(t.template_id === curId && !editable), color: '#6b7280' }}>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  🔒 {t.template_name}
                </span>
                <span style={tplSizeStyle}>{t.width_mm}×{t.height_mm}</span>
              </button>
              <button type="button" title="이 디자인을 복제해서 내 디자인으로 만들기"
                onClick={() => confirmDiscard(() => openTemplate(t, { asCopy: true }))}
                style={copyBtnStyle}>복제</button>
            </div>
          ))}

          {!loading && templates.length === 0 && (
            <div style={{ padding: '10px 12px', fontSize: 11, color: '#9ca3af' }}>
              디자인이 없습니다. 상단 [신규]로 새로 만드세요.
            </div>
          )}
        </div>

        <div style={{ ...paneTitleStyle, borderTop: '1px solid #e5e7eb' }}>🧩 항목 추가</div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '6px 8px' }}>
          {PALETTE_FIELDS.map(f => (
            <button key={f} type="button" onClick={() => addElement(f)}
              disabled={!editable} style={paletteBtnStyle(editable)}>
              + {FIELD_LABELS[f]}
            </button>
          ))}
          <button type="button" onClick={() => addElement('')}
            disabled={!editable} style={{ ...paletteBtnStyle(editable), borderStyle: 'dashed' }}>
            + 고정 문구
          </button>
          <div style={{ fontSize: 10, color: '#9ca3af', marginTop: 8, lineHeight: 1.5 }}>
            항목을 누르면 라벨 위에 놓입니다.<br />
            끌어서 옮기고, 오른쪽 아래 모서리를 끌어 크기를 바꿉니다.
          </div>
        </div>
      </aside>

      {/* ── 중: 캔버스 ── */}
      <section style={{
        flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column',
        background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8,
        margin: '8px 0', overflow: 'hidden',
      }}>
        {/* 캔버스 도구 줄 */}
        <div style={canvasBarStyle}>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#111' }}>
            {curId ? form.template_name || '(이름 없음)' : '새 디자인'}
          </span>
          {!editable && <span style={roBadgeStyle} title={lockMsg}>읽기 전용</span>}
          {dirty && editable && <span style={dirtyBadgeStyle}>● 저장 안 됨</span>}

          <div style={{ flex: 1 }} />

          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: '#374151', cursor: 'pointer' }}>
            <input type="checkbox" checked={snap} onChange={e => setSnap(e.target.checked)} />
            0.5mm 눈금 맞춤
          </label>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3, marginLeft: 8 }}>
            <button type="button" onClick={() => setZoom(z => clamp(round1(z - 0.5), 1, 12))} style={zoomBtnStyle}>−</button>
            <span style={{ fontSize: 11, color: '#374151', width: 44, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => setZoom(z => clamp(round1(z + 0.5), 1, 12))} style={zoomBtnStyle}>＋</button>
            <button type="button" onClick={fitZoom} style={{ ...zoomBtnStyle, width: 'auto', padding: '0 8px' }}>맞춤</button>
          </div>
        </div>

        {/* 읽기 전용이면 왜 못 고치는지 알려준다 */}
        {!editable && lockMsg && (
          <div style={lockBarStyle}>
            <span style={{ fontSize: 13 }}>🔒</span>
            <span style={{ flex: 1 }}>{lockMsg}</span>
            {curTemplate && (
              <button type="button" style={lockCopyBtnStyle}
                onClick={() => confirmDiscard(() => openTemplate(curTemplate, { asCopy: true }))}>
                복제해서 고치기
              </button>
            )}
          </div>
        )}

        {/* 캔버스 영역 */}
        <div ref={canvasBoxRef}
          onMouseDown={() => setSelUid(null)}
          style={{
            flex: 1, minHeight: 0, overflow: 'auto',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: 24, background: '#e5e7eb',
          }}
        >
          <div style={{
            position: 'relative',
            width: canvasW, height: canvasH,
            flexShrink: 0,
            background: '#fff',
            outline: '1px solid #9ca3af',
            boxShadow: '0 4px 14px rgba(0,0,0,.12)',
          }}>
            {/* 실제 인쇄 결과 — mm 로 그린 뒤 그대로 확대해서 화면과 인쇄가 일치한다 */}
            <div style={{
              position: 'absolute', top: 0, left: 0,
              transform: `scale(${zoom})`, transformOrigin: 'top left',
              pointerEvents: 'none',
            }}>
              <DynamicLayout
                data={SAMPLE_ROW}
                extraData={{ ...SAMPLE_EXTRA, _layout: elements }}
                width_mm={W}
                height_mm={H}
              />
            </div>

            {/* 드래그 손잡이 (투명) */}
            {elements.map(el => {
              const isSel = el._uid === selUid;
              return (
                <div key={el._uid}
                  onMouseDown={startDrag(el._uid, 'move')}
                  title={elementLabel(el)}
                  style={{
                    position: 'absolute',
                    left:   numOr(el.x, 0) * PX_PER_MM * zoom,
                    top:    numOr(el.y, 0) * PX_PER_MM * zoom,
                    width:  numOr(el.w, 0) * PX_PER_MM * zoom,
                    height: numOr(el.h, 0) * PX_PER_MM * zoom,
                    border: isSel ? '1.5px solid #2563eb' : '1px dashed rgba(37,99,235,.35)',
                    background: isSel ? 'rgba(37,99,235,.08)' : 'transparent',
                    cursor: editable ? 'move' : 'default',
                    boxSizing: 'border-box',
                  }}
                >
                  {isSel && editable && (
                    <div
                      onMouseDown={startDrag(el._uid, 'resize')}
                      title="끌어서 크기 조절"
                      style={{
                        position: 'absolute', right: -5, bottom: -5,
                        width: 10, height: 10, borderRadius: 2,
                        background: '#2563eb', border: '1px solid #fff',
                        cursor: 'nwse-resize',
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div style={canvasFootStyle}>
          실제 크기 {W} × {H} mm · 화면 배율 {Math.round(zoom * 100)}% ·
          &nbsp;선택한 항목은 방향키로 0.5mm씩 옮기고 Delete 로 지웁니다.
        </div>
      </section>

      {/* ── 우: 속성 ── */}
      <aside style={sidePaneStyle(272)}>
        <div style={paneTitleStyle}>📐 라벨 크기</div>
        <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label style={rowStyle}>
            <span style={labelStyle}>이름</span>
            <ClearableInput
              value={form.template_name}
              onChange={e => { setForm(f => ({ ...f, template_name: e.target.value })); setDirty(true); }}
              onClear={() => { setForm(f => ({ ...f, template_name: '' })); setDirty(true); }}
              disabled={!editable}
              placeholder="예: 진열대 가격표"
              className="placeholder-faint"
              style={{ ...INPUT_STYLE, width: '100%' }}
              wrapperStyle={{ flex: 1 }}
            />
          </label>
          <label style={rowStyle}>
            <span style={labelStyle}>가로</span>
            <input type="number" min={1} max={MAX_LABEL_MM} step={1}
              value={form.width_mm} disabled={!editable}
              onChange={e => { setForm(f => ({ ...f, width_mm: e.target.value })); setDirty(true); }}
              className="no-spin" style={numInputStyle} />
            <span style={unitStyle}>mm</span>
          </label>
          <label style={rowStyle}>
            <span style={labelStyle}>세로</span>
            <input type="number" min={1} max={MAX_LABEL_MM} step={1}
              value={form.height_mm} disabled={!editable}
              onChange={e => { setForm(f => ({ ...f, height_mm: e.target.value })); setDirty(true); }}
              className="no-spin" style={numInputStyle} />
            <span style={unitStyle}>mm</span>
          </label>
        </div>

        <div style={{ ...paneTitleStyle, borderTop: '1px solid #e5e7eb' }}>
          ⚙️ 선택한 항목 {selEl && <span style={{ fontWeight: 400, color: '#6b7280' }}>— {elementLabel(selEl)}</span>}
        </div>

        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '10px 12px' }}>
          {!selEl ? (
            <div style={{ fontSize: 11, color: '#9ca3af', lineHeight: 1.6 }}>
              라벨 위의 항목을 눌러 선택하세요.<br />
              왼쪽 [항목 추가]에서 새로 놓을 수도 있습니다.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {isStaticText(selEl) && (
                <label style={rowStyle}>
                  <span style={labelStyle}>문구</span>
                  <input type="text" value={selEl.text || ''} disabled={!editable}
                    onChange={e => patchSel({ text: e.target.value })}
                    style={{ ...INPUT_STYLE, flex: 1, minWidth: 0 }} />
                </label>
              )}

              <div style={{ display: 'flex', gap: 6 }}>
                <label style={rowStyle}>
                  <span style={labelStyleSm}>X</span>
                  <input type="number" step={0.5} value={selEl.x ?? 0} disabled={!editable}
                    onChange={onNumChange('x', W)} onBlur={onNumBlur('x', 0, W)}
                    className="no-spin" style={numInputSmStyle} />
                </label>
                <label style={rowStyle}>
                  <span style={labelStyleSm}>Y</span>
                  <input type="number" step={0.5} value={selEl.y ?? 0} disabled={!editable}
                    onChange={onNumChange('y', H)} onBlur={onNumBlur('y', 0, H)}
                    className="no-spin" style={numInputSmStyle} />
                </label>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <label style={rowStyle}>
                  <span style={labelStyleSm}>가로</span>
                  <input type="number" step={0.5} value={selEl.w ?? 0} disabled={!editable}
                    onChange={onNumChange('w', W)} onBlur={onNumBlur('w', MIN_EL_MM, W)}
                    className="no-spin" style={numInputSmStyle} />
                </label>
                <label style={rowStyle}>
                  <span style={labelStyleSm}>세로</span>
                  <input type="number" step={0.5} value={selEl.h ?? 0} disabled={!editable}
                    onChange={onNumChange('h', H)} onBlur={onNumBlur('h', MIN_EL_MM, H)}
                    className="no-spin" style={numInputSmStyle} />
                </label>
              </div>

              {selEl.render === 'barcode' ? (
                <label style={{ ...rowStyle, cursor: 'pointer' }}>
                  <input type="checkbox" checked={selEl.bcText !== false} disabled={!editable}
                    onChange={e => patchSel({ bcText: e.target.checked })} />
                  <span style={{ fontSize: 12, color: '#374151' }}>바코드 아래 숫자도 인쇄</span>
                </label>
              ) : (
                <>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <label style={rowStyle}>
                      <span style={labelStyleSm}>글자</span>
                      <input type="number" min={4} max={40} step={1} value={selEl.size ?? 8} disabled={!editable}
                        onChange={onNumChange('size', 40)} onBlur={onNumBlur('size', 4, 40)}
                        className="no-spin" style={numInputSmStyle} />
                      <span style={unitStyle}>pt</span>
                    </label>
                    <label style={{ ...rowStyle, cursor: 'pointer' }}>
                      <input type="checkbox" checked={!!selEl.bold} disabled={!editable}
                        onChange={e => patchSel({ bold: e.target.checked })} />
                      <span style={{ fontSize: 12, color: '#374151' }}>굵게</span>
                    </label>
                  </div>

                  <label style={rowStyle}>
                    <span style={labelStyle}>정렬</span>
                    <select value={selEl.align || 'left'} disabled={!editable}
                      onChange={e => patchSel({ align: e.target.value })}
                      style={{ ...INPUT_STYLE, flex: 1, minWidth: 0 }}>
                      {ALIGN_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </label>

                  <label style={rowStyle}>
                    <span style={labelStyle}>줄 수</span>
                    <input type="number" min={1} max={6} step={1} value={selEl.lines ?? 1} disabled={!editable}
                      onChange={onNumChange('lines', 6)} onBlur={onNumBlur('lines', 1, 6)}
                      className="no-spin" style={numInputStyle} />
                    <span style={unitStyle}>줄</span>
                  </label>

                  {!isStaticText(selEl) && (
                    <>
                      <label style={rowStyle}>
                        <span style={labelStyle}>앞 문구</span>
                        <input type="text" value={selEl.prefix || ''} disabled={!editable}
                          onChange={e => patchSel({ prefix: e.target.value })}
                          placeholder="예: 원산지: " className="placeholder-faint"
                          style={{ ...INPUT_STYLE, flex: 1, minWidth: 0 }} />
                      </label>
                      <label style={rowStyle}>
                        <span style={labelStyle}>뒤 문구</span>
                        <input type="text" value={selEl.suffix || ''} disabled={!editable}
                          onChange={e => patchSel({ suffix: e.target.value })}
                          placeholder="예: 원" className="placeholder-faint"
                          style={{ ...INPUT_STYLE, flex: 1, minWidth: 0 }} />
                      </label>
                    </>
                  )}
                </>
              )}

              {!isStaticText(selEl) && (
                <label style={{ ...rowStyle, cursor: 'pointer', marginTop: 4 }}>
                  <input type="checkbox" checked={!!selEl._opt} disabled={!editable}
                    onChange={e => patchSel({ _opt: e.target.checked })} />
                  <span style={{ fontSize: 12, color: '#374151' }}>인쇄할 때 켜고 끄기</span>
                </label>
              )}

              <button type="button" onClick={removeSel} disabled={!editable} style={delBtnStyle(editable)}>
                🗑️ 이 항목 지우기
              </button>
            </div>
          )}
        </div>

        {/* 용량 게이지 */}
        <div style={{ padding: '8px 12px', borderTop: '1px solid #e5e7eb', background: '#fafafa' }}>
          <div style={{ fontSize: 10, color: '#6b7280', marginBottom: 4 }}>저장 용량</div>
          <GaugeRow label="항상 인쇄" len={reqLen} />
          <GaugeRow label="켜고 끄기" len={optLen} />
          {overflow && (
            <div style={{ fontSize: 10, color: '#dc2626', marginTop: 4, lineHeight: 1.4 }}>
              한도를 넘었습니다. 항목을 줄이거나 앞뒤 문구를 짧게 해주세요.
            </div>
          )}
        </div>
      </aside>

      <LoadingOverlay show={loading} />
      <AlertDialog
        show={!!alertState.msg}
        message={alertState.msg}
        type={alertState.type}
        onClose={() => setAlertState({ msg: '', type: 'info' })}
      />
      <ConfirmDialog
        show={confirmDlg.show}
        type={confirmDlg.type}
        message={confirmDlg.message}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(p => ({ ...p, show: false }))}
      />
    </div>
  );
});

/* ── 용량 게이지 한 줄 ── */
const GaugeRow = ({ label, len }) => {
  const pct = Math.min(100, (len / MAX_FIELDS_LEN) * 100);
  const over = len > MAX_FIELDS_LEN;
  const color = over ? '#dc2626' : pct > 80 ? '#f59e0b' : '#22c55e';
  return (
    <div style={{ marginBottom: 4 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#6b7280' }}>
        <span>{label}</span>
        <span style={{ color: over ? '#dc2626' : '#6b7280' }}>{len} / {MAX_FIELDS_LEN}자</span>
      </div>
      <div style={{ height: 4, background: '#e5e7eb', borderRadius: 2, overflow: 'hidden', marginTop: 2 }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color }} />
      </div>
    </div>
  );
};

/* ── 스타일 ── */
const sidePaneStyle = (w) => ({
  width: w, minWidth: w,
  display: 'flex', flexDirection: 'column',
  background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8,
  margin: 8,
  overflow: 'hidden',
});
const paneTitleStyle = {
  padding: '9px 12px', fontSize: 13, fontWeight: 700,
  color: '#111', borderBottom: '1px solid #e5e7eb', background: '#fafafa',
};
const groupLabelStyle = {
  padding: '6px 12px 2px', fontSize: 10, color: '#9ca3af', fontWeight: 600,
};
const tplItemStyle = (active) => ({
  display: 'flex', alignItems: 'center', gap: 6,
  width: '100%', textAlign: 'left',
  padding: '6px 12px', fontSize: 12,
  border: 'none', background: active ? '#eff6ff' : 'transparent',
  borderLeft: active ? '3px solid #2563eb' : '3px solid transparent',
  color: '#111', cursor: 'pointer',
});
const tplSizeStyle = { fontSize: 10, color: '#9ca3af', flexShrink: 0 };
const copyBtnStyle = {
  height: 20, padding: '0 7px', fontSize: 10, fontWeight: 600, flexShrink: 0,
  border: '1px solid #93c5fd', background: '#eff6ff', color: '#1d4ed8',
  borderRadius: 3, cursor: 'pointer',
};
const paletteBtnStyle = (on) => ({
  display: 'block', width: '100%', textAlign: 'left',
  padding: '5px 9px', marginBottom: 4, fontSize: 12,
  border: '1px solid #d1d5db', borderRadius: 4,
  background: on ? '#fff' : '#f3f4f6',
  color: on ? '#111' : '#9ca3af',
  cursor: on ? 'pointer' : 'not-allowed',
});
const canvasBarStyle = {
  display: 'flex', alignItems: 'center', gap: 8,
  padding: '8px 12px', borderBottom: '1px solid #e5e7eb', background: '#fafafa',
};
const canvasFootStyle = {
  padding: '6px 12px', borderTop: '1px solid #e5e7eb',
  fontSize: 11, color: '#6b7280', background: '#fafafa',
};
const roBadgeStyle = {
  fontSize: 10, fontWeight: 700, color: '#92400e',
  background: '#fef3c7', border: '1px solid #fde68a',
  borderRadius: 3, padding: '1px 6px',
};
const dirtyBadgeStyle = { fontSize: 10, fontWeight: 700, color: '#2563eb' };
const lockBarStyle = {
  display: 'flex', alignItems: 'center', gap: 8,
  padding: '7px 12px',
  background: '#fffbeb', borderBottom: '1px solid #fde68a',
  fontSize: 12, color: '#92400e', lineHeight: 1.4,
};
const lockCopyBtnStyle = {
  flexShrink: 0, height: 24, padding: '0 10px',
  fontSize: 11, fontWeight: 700,
  border: '1px solid #93c5fd', background: '#eff6ff', color: '#1d4ed8',
  borderRadius: 3, cursor: 'pointer',
};
const zoomBtnStyle = {
  width: 22, height: 22, padding: 0, fontSize: 12, lineHeight: '20px',
  border: '1px solid #d1d5db', background: '#fff', color: '#374151',
  borderRadius: 3, cursor: 'pointer',
};
const rowStyle = { display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, flex: 1, minWidth: 0 };
const labelStyle = { width: 48, flexShrink: 0, color: '#374151', fontWeight: 500 };
const labelStyleSm = { width: 26, flexShrink: 0, color: '#374151', fontWeight: 500 };
const numInputStyle = { ...INPUT_STYLE, width: 64, textAlign: 'center' };
const numInputSmStyle = { ...INPUT_STYLE, width: 56, textAlign: 'center' };
const unitStyle = { fontSize: 11, color: '#6b7280', flexShrink: 0 };
const delBtnStyle = (on) => ({
  marginTop: 6, width: '100%', padding: '6px', fontSize: 12, fontWeight: 600,
  border: '1px solid #fecaca', background: on ? '#fef2f2' : '#f3f4f6',
  color: on ? '#dc2626' : '#9ca3af',
  borderRadius: 4, cursor: on ? 'pointer' : 'not-allowed',
});

export default LabelDesigner;
