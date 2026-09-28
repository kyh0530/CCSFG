/**
 * GoodsRetailCretDialog – 유통형 상품 간편등록 창
 *
 * 유통형 상품등록 화면에서 [신규]를 누르면 열린다.
 * 바코드를 스캔하거나 입력하면
 *   · 이미 등록된 상품이면 → 값을 불러와 수정
 *   · 없으면              → 신규 등록
 * 으로 이어진다. 47칸짜리 그리드 대신 꼭 채워야 하는 8가지만 보여준다.
 *
 * ── 기존 상품을 덮어쓰지 않기 위한 장치 ──
 * 백엔드는 "바뀐 항목 목록(_chg)"이 없으면 100개가 넘는 컬럼을 통째로 다시 쓴다.
 * 바코드 조회는 20개 항목만 돌려주므로, 그대로 저장하면 원산지·메모·판매기간·
 * 포인트 설정 같은 나머지가 전부 지워진다.
 * 그래서 수정할 때는 **사용자가 실제로 바꾼 항목만** 골라 보낸다.
 * 바꾼 게 하나도 없으면 저장 자체를 하지 않는다. (handleSave 의 가드)
 *
 * 실제 저장은 부모(GoodsRetailCret)의 onSave 가 맡는다. 상품번호 사전 채번과
 * 그리드 반영이 부모 몫이기 때문이다. 이 창은 입력과 바코드 조회를 담당한다.
 */
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';
import { INPUT_STYLE } from './ClearableInput';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import Toast from './Toast';
import InfoTip from './InfoTip';
import CategorySelectDialog from './CategorySelectDialog';
import {
  buildRetailNewRow, marginRate,
  GD_TAX_ST_OPTIONS, STK_ST_OPTIONS, STK_ST_TIP, STK_ST_TIP_WIDTH,
} from './goodsRetailDefaults';

/* ── 창 껍데기 스타일 (CategorySelectDialog 와 동일 구성) ── */
const overlayStyle = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9000,
};
const dialogStyle = {
  width: 720, maxWidth: '95vw', maxHeight: '92vh',
  background: '#fff', borderRadius: 10, boxShadow: '0 10px 40px rgba(0,0,0,0.3)',
  display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'relative',
};
const headStyle = {
  display: 'flex', alignItems: 'center', gap: 8,
  padding: '10px 14px', borderBottom: '1px solid #e5e7eb', background: '#f9fafb', flexShrink: 0,
};
const bodyStyle = { flex: 1, minHeight: 0, overflowY: 'auto', padding: '12px 16px' };
const footStyle = {
  display: 'flex', alignItems: 'center', gap: 8,
  padding: '10px 14px', borderTop: '1px solid #e5e7eb', background: '#f9fafb', flexShrink: 0,
};
const closeXStyle = {
  width: 28, height: 28, border: 'none', background: 'transparent',
  fontSize: 20, color: '#6b7280', cursor: 'pointer', lineHeight: 1,
};
const btnBase = {
  height: 30, padding: '0 14px', borderRadius: 4, fontSize: 12, fontWeight: 700,
  cursor: 'pointer', border: '1px solid #d1d5db', background: '#fff', color: '#374151',
};
const btnPrimary = { ...btnBase, border: '1px solid #1d4ed8', background: '#2563eb', color: '#fff' };
const btnGhost = { ...btnBase, height: 28, padding: '0 10px', fontWeight: 600 };

/* 입력칸: 공용 INPUT_STYLE 을 창 크기에 맞게 넓힌다 (재정의 아님) */
const fld = { ...INPUT_STYLE, height: 30, fontSize: 13, width: '100%', boxSizing: 'border-box' };
const fldNum = { ...fld, textAlign: 'right' };
const rowStyle = {
  display: 'grid', gridTemplateColumns: '92px 1fr', alignItems: 'center',
  gap: 10, marginBottom: 10,
};
const labelStyle = { fontSize: 12, fontWeight: 700, color: '#374151' };
const hintStyle = { fontSize: 11, color: '#6b7280', marginTop: 3 };
const wasStyle = { fontSize: 11, color: '#9ca3af', marginTop: 2 };
const stripStyle = {
  fontSize: 12, borderRadius: 5, padding: '7px 10px', marginBottom: 10, lineHeight: 1.5,
};

/* 바뀐 값이 들어간 칸을 눈에 띄게 */
const changedFld = { background: '#fefce8', borderColor: '#facc15' };

/* ── 추적 대상: 화면의 입력 항목 ↔ 실제 저장 컬럼 ──
   cols 가 2개인 것은 짝으로 움직이는 값이다.
   (매입단가는 입고단가와, 매입사용은 입고사용과 항상 같이 간다 — 그리드 규칙과 동일) */
const TRACKED = [
  { key: 'gd_barcode',        label: '바코드',        cols: ['gd_barcode'] },
  { key: 'gdmr_id',           label: '분류',          cols: ['gdmr_id'] },
  { key: 'gd_nm',             label: '상품명',        cols: ['gd_nm'] },
  { key: 'gd_uc',             label: '판매단가',      cols: ['gd_uc'], num: true },
  { key: 'gd_prs_uc',         label: '매입단가',      cols: ['gd_prs_uc', 'gd_sorder_uc'], num: true },
  { key: 'gd_tax_st',         label: '부가세',        cols: ['gd_tax_st'], opts: GD_TAX_ST_OPTIONS },
  { key: 'stk_st',            label: '재고관리 유형', cols: ['stk_st'], opts: STK_ST_OPTIONS },
  { key: 'gd_safety_stk_qty', label: '안전재고 수량', cols: ['gd_safety_stk_qty'], num: true },
  { key: 'gd_prs_yn',         label: '매입 사용',     cols: ['gd_prs_yn', 'gd_sorder_yn'], yn: true },
  { key: 'live_yn',           label: '판매 사용',     cols: ['live_yn'], yn: true },
  { key: 'gd_dp_yn',          label: '화면보임',      cols: ['gd_dp_yn'], yn: true, on: '보임', off: '안 보임' },
];

/* 이름으로 꺼내 쓰기 (TRACKED 순서가 바뀌어도 안전) */
const T = Object.fromEntries(TRACKED.map(f => [f.key, f]));

const EMPTY_FORM = {
  gd_barcode: '', gd_nm: '', gd_uc: '', gd_prs_uc: '',
  gd_tax_st: 'V', stk_st: 'N', gd_safety_stk_qty: '',
  gd_prs_yn: 'Y', live_yn: 'Y', gd_dp_yn: 'Y',
};
const EMPTY_CAT = { gdh_id: '', gdh_nm: '', gdmj_id: '', gdmj_nm: '', gdmr_id: '', gdmr_nm: '' };

/* 값이 같은지 — 숫자칸은 빈 값과 0을 같게 본다 */
const same = (a, b, isNum) => {
  if (isNum) return (Number(a) || 0) === (Number(b) || 0);
  return String(a ?? '').trim() === String(b ?? '').trim();
};
const optLabel = (opts, v) => opts?.find(o => o.value === v)?.label ?? (v ?? '');
const ynLabel = (f, v) => (v === 'Y' ? (f.on || '사용') : (f.off || '사용 안함'));

const GoodsRetailCretDialog = ({
  show, h_id, s_id, shop_id, shopLabel,
  initialCategory, autoBarcode, findGridRow, onSave, onClose,
}) => {
  const [form, setForm] = useState(EMPTY_FORM);
  const [cat, setCat] = useState(EMPTY_CAT);
  const [baseRow, setBaseRow] = useState(null);       // 수정 대상의 원본 행 (null이면 신규)
  /* 불러온 직후의 입력값. 무엇이 바뀌었는지는 원본이 아니라 이것과 비교한다.
     옛 데이터에는 값이 비어 있는(NULL) 항목이 있어서, 원본과 곧바로 비교하면
     화면에 채워 넣은 기본값 때문에 손대지도 않은 항목이 "바뀜"으로 잡힌다. */
  const [baseForm, setBaseForm] = useState(null);
  const [carriedOver, setCarriedOver] = useState(false); // 바코드를 고쳐 신규로 되돌아온 상태
  const [gdmrMap, setGdmrMap] = useState(null);       // 소분류 id → 이름
  const [catDlgOpen, setCatDlgOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [looking, setLooking] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [gridWarn, setGridWarn] = useState('');       // 그리드에서 수정 중인 상품 경고
  const [sessionCnt, setSessionCnt] = useState(0);
  const [lastSaved, setLastSaved] = useState('');

  const [alertDlg, setAlertDlg] = useState({ show: false, message: '', type: 'info' });
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: 'confirm', onOk: null });
  const [toast, setToast] = useState(null);

  const barcodeRef = useRef(null);
  const lastLookedUpRef = useRef(null);   // 마지막으로 조회한 바코드 (중복 조회 방지)
  const lookupCtrlRef = useRef(null);
  const reservedGdIdRef = useRef('');     // 저장 실패 후 재시도 시 같은 상품번호를 다시 쓰기 위함

  /* 부모가 넘기는 initialCategory 는 매번 새 객체라 의존성에 넣으면
     화면이 다시 그려질 때마다 입력값이 초기화된다. ref 로만 읽는다. */
  const initialCatRef = useRef(initialCategory);
  initialCatRef.current = initialCategory;

  const isEdit = !!baseRow;
  const showAlert = (message, type = 'info') => setAlertDlg({ show: true, message, type });

  /* ── 열릴 때 초기화 ── */
  useEffect(() => {
    if (!show) return;
    const ic = initialCatRef.current;
    setForm(EMPTY_FORM);
    setCat({
      ...EMPTY_CAT,
      gdh_id: ic?.gdh_id || '', gdmj_id: ic?.gdmj_id || '', gdmr_id: ic?.gdmr_id || '',
    });
    setBaseRow(null); setBaseForm(null); setCarriedOver(false);
    setErrMsg(''); setGridWarn('');
    setSessionCnt(0); setLastSaved('');
    lastLookedUpRef.current = null;
    reservedGdIdRef.current = '';
    setTimeout(() => { barcodeRef.current?.focus(); barcodeRef.current?.select(); }, 60);
  }, [show]);

  /* ── 소분류 이름표 (id → 이름) ──
     바코드로 불러온 상품은 소분류 번호만 오므로 이름을 보여주려면 별도로 받아둔다.
     화면 상단 분류 필터의 목록은 중분류에 따라 걸러진 일부라서 쓰지 않는다. */
  useEffect(() => {
    if (!show || !h_id || !s_id) return;
    const ctrl = new AbortController();
    (async () => {
      try {
        const list = await apiFetchRaw('/api/goods-cret/gdmr',
          { h_id, s_id, shop_id: shop_id || 'ALL', gdmj_id: '' }, { signal: ctrl.signal });
        const m = new Map();
        (list || []).forEach(r => m.set(String(r.gdmr_id), r.gdmr_nm || ''));
        setGdmrMap(m);
      } catch (e) {
        if (e.name !== 'AbortError') setGdmrMap(new Map());
      }
    })();
    return () => ctrl.abort();
  }, [show, h_id, s_id, shop_id]);

  useEffect(() => () => lookupCtrlRef.current?.abort(), []);

  /* 분류 이름: 직접 고른 값이 있으면 그것, 없으면 이름표에서 찾는다 */
  const gdmrNm = cat.gdmr_nm || (cat.gdmr_id ? (gdmrMap?.get(String(cat.gdmr_id)) || '') : '');
  const catPath = useMemo(() => {
    if (!cat.gdmr_id) return '';
    const parts = [cat.gdh_nm, cat.gdmj_nm, gdmrNm || cat.gdmr_id].filter(Boolean);
    return parts.join(' > ');
  }, [cat, gdmrNm]);

  /* ── 바뀐 항목 계산 ── */
  const changes = useMemo(() => {
    if (!baseRow || !baseForm) return [];
    const cur = { ...form, gdmr_id: cat.gdmr_id };
    return TRACKED.filter(f => !same(cur[f.key], baseForm[f.key], f.num));
  }, [baseRow, baseForm, form, cat.gdmr_id]);
  const changedKeys = useMemo(() => new Set(changes.map(c => c.key)), [changes]);

  const setF = (key, value) => { setForm(p => ({ ...p, [key]: value })); setErrMsg(''); };

  /* 바뀐 값이 들어간 칸 표시 + 기존값 안내 */
  const markStyle = (key, base) => (isEdit && changedKeys.has(key) ? { ...base, ...changedFld } : base);
  const wasText = (f) => {
    if (!isEdit || !changedKeys.has(f.key) || !baseForm) return null;
    const v = baseForm[f.key];
    let t;
    if (f.opts) t = optLabel(f.opts, v);
    else if (f.yn) t = ynLabel(f, v);
    else if (f.num) t = numFmt(Number(v) || 0);
    else if (f.key === 'gdmr_id') t = gdmrMap?.get(String(v)) || v || '(없음)';
    else t = String(v ?? '') || '(없음)';
    return <div style={wasStyle}>기존: {t}</div>;
  };

  /* ══════════════ 바코드 조회 ══════════════ */

  /** 바코드가 이미 등록돼 있는지만 확인한다. 입력 중인 값은 건드리지 않는다.
      반환: 찾은 상품 또는 null */
  const probe = useCallback(async (rawBc) => {
    const bc = String(rawBc ?? '').trim();
    if (!bc || !h_id || !s_id) return null;
    lookupCtrlRef.current?.abort();
    const ctrl = new AbortController();
    lookupCtrlRef.current = ctrl;
    setLooking(true);
    try {
      const ex = await apiFetchRaw('/api/goods-cret/by-barcode',
        { h_id, s_id, shop_id: shop_id || 'ALL', gd_barcode: bc }, { signal: ctrl.signal });
      return ex?.gd_id ? ex : null;
    } finally {
      setLooking(false);
    }
  }, [h_id, s_id, shop_id]);

  /** 바코드로 기존 상품을 찾아 폼에 채운다. 반환: 찾은 상품 또는 null */
  const lookup = useCallback(async (rawBc, { silent = false } = {}) => {
    const bc = String(rawBc ?? '').trim();
    if (!bc) return null;
    if (!h_id || !s_id) { showAlert('브랜드를 먼저 선택하세요.', 'warning'); return null; }

    setLooking(true);
    try {
      const ex = await probe(bc);
      lastLookedUpRef.current = bc;

      if (!ex || !ex.gd_id) {
        // 등록되지 않은 바코드 → 신규로 진행
        setBaseRow(null); setBaseForm(null); setCarriedOver(false); setGridWarn('');
        reservedGdIdRef.current = '';
        if (!silent) setToast({ msg: '등록되지 않은 바코드입니다. 새 상품으로 등록합니다.', type: 'info' });
        return null;
      }

      // 이미 있는 상품 → 수정 모드.
      // 그리드에 그 상품이 있으면 그 행 전체를 바탕으로 삼는다(모든 항목이 온전함).
      // 없으면 조회 결과 20개 항목만 바탕이 되지만, 저장은 바뀐 항목만 보내므로 안전하다.
      const gridRow = findGridRow?.({ gd_id: ex.gd_id });
      const base = gridRow ? { ...gridRow } : { ...ex };
      const loaded = {
        gd_barcode: base.gd_barcode ?? bc,
        gd_nm: base.gd_nm ?? '',
        gd_uc: base.gd_uc ?? '',
        gd_prs_uc: base.gd_prs_uc ?? '',
        gd_tax_st: base.gd_tax_st || 'V',
        stk_st: base.stk_st || 'N',
        gd_safety_stk_qty: base.gd_safety_stk_qty ?? '',
        gd_prs_yn: base.gd_prs_yn === 'Y' ? 'Y' : 'N',
        live_yn: base.live_yn === 'N' ? 'N' : 'Y',
        gd_dp_yn: base.gd_dp_yn === 'Y' ? 'Y' : 'N',
      };
      setBaseRow(base);
      setBaseForm({ ...loaded, gdmr_id: base.gdmr_id || '' });
      setCarriedOver(false);
      reservedGdIdRef.current = '';
      setForm(loaded);
      setCat({
        ...EMPTY_CAT,
        gdh_id: base.gdh_id || '', gdmj_id: base.gdmj_id || '',
        gdmr_id: base.gdmr_id || '',
      });
      setGridWarn(gridRow?._dirty
        ? '이 상품은 목록에서 수정 중입니다(아직 저장 안 됨). 여기서 저장하면 두 변경이 합쳐집니다.'
        : '');
      // 입력 중이던 값이 불러온 값으로 바뀌므로 반드시 알려준다
      setToast({ msg: `[${ex.gd_id}] ${ex.gd_nm || ''} 을(를) 불러왔습니다.`, type: 'info' });
      return base;
    } catch (e) {
      if (e.name === 'AbortError') return null;
      setErrMsg('바코드 조회 오류: ' + e.message);
      return null;
    } finally {
      setLooking(false);
    }
  }, [h_id, s_id, probe, findGridRow]);

  /* 바코드를 사람이 고치면 수정 모드를 푼다.
     이미 입력한 상품명·단가는 지우지 않는다 — 실수로 건드렸을 때 타이핑이 날아가면 손해가 크다.
     (덤으로 비슷한 상품을 복제 등록하는 용도로 쓸 수 있다) */
  const onBarcodeChange = (v) => {
    setF('gd_barcode', v);
    if (baseRow) { setBaseRow(null); setBaseForm(null); setCarriedOver(true); setGridWarn(''); reservedGdIdRef.current = ''; }
  };

  const onBarcodeKeyDown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    lookup(e.currentTarget.value);   // 화면 상태가 아니라 입력칸의 실제 값을 읽는다
  };

  const onBarcodeBlur = (e) => {
    const bc = e.currentTarget.value.trim();
    if (bc && lastLookedUpRef.current !== bc) lookup(bc, { silent: true });
  };

  /* 바코드 자동 생성 (매장 규칙 기반) */
  const genBarcode = async () => {
    if (!h_id || !s_id) { showAlert('브랜드를 먼저 선택하세요.', 'warning'); return; }
    try {
      const d = await apiFetchRaw('/api/barcode-rule/generate',
        { h_id, s_id, shop_id: shop_id || 'ALL' });
      if (!d?.gd_barcode) { showAlert('바코드를 만들지 못했습니다.', 'error'); return; }
      setF('gd_barcode', d.gd_barcode);
      // 새로 만든 바코드는 기존 상품일 수 없다
      setBaseRow(null); setBaseForm(null); setCarriedOver(false); setGridWarn('');
      lastLookedUpRef.current = d.gd_barcode;
      reservedGdIdRef.current = '';
    } catch (e) {
      showAlert('바코드 생성 오류: ' + e.message, 'error');
    }
  };

  /* ══════════════ 저장 ══════════════ */

  const buildPayload = () => {
    const num = (v) => Number(v) || 0;
    const bc = String(form.gd_barcode || '').trim();
    const gdmr_id = cat.gdmr_id;

    if (isEdit) {
      /* 바뀐 항목만 골라 보낸다 — 나머지 컬럼은 건드리지 않는다 */
      const chg = [];
      const patch = {};
      changes.forEach(f => {
        f.cols.forEach(c => { chg.push(c); });
        if (f.key === 'gd_prs_uc') { patch.gd_prs_uc = num(form.gd_prs_uc); patch.gd_sorder_uc = num(form.gd_prs_uc); }
        else if (f.key === 'gd_prs_yn') { patch.gd_prs_yn = form.gd_prs_yn; patch.gd_sorder_yn = form.gd_prs_yn; }
        else if (f.key === 'gdmr_id') { patch.gdmr_id = gdmr_id; }
        else if (f.num) { patch[f.key] = num(form[f.key]); }
        else patch[f.key] = form[f.key];
      });
      // 상품명을 바꿨는데 인쇄명이 비어 있으면 같이 채운다. 값이 있으면 건드리지 않는다.
      if (changedKeys.has('gd_nm') && !String(baseRow.gd_prt_nm || '').trim()) {
        patch.gd_prt_nm = form.gd_nm;
        chg.push('gd_prt_nm');
      }
      const row = { ...baseRow, ...patch, gd_barcode: bc, _chg: chg };
      delete row._uid; delete row._isNew; delete row._dirty;
      return {
        mode: 'edit', row, chg, patch,
        meta: {
          gd_id: baseRow.gd_id, uid: baseRow._uid ?? null,
          inGrid: !!findGridRow?.({ gd_id: baseRow.gd_id }),
          gdh_id: cat.gdh_id, gdmj_id: cat.gdmj_id, gdmr_id, gdmr_nm: gdmrNm,
        },
      };
    }

    const row = buildRetailNewRow({
      h_id, s_id, shop_id,
      gd_id: reservedGdIdRef.current || '',
      gd_barcode: bc, gdmr_id,
      gd_nm: form.gd_nm.trim(), gd_prt_nm: form.gd_nm.trim(),
      gd_uc: num(form.gd_uc),
      gd_prs_uc: num(form.gd_prs_uc), gd_sorder_uc: num(form.gd_prs_uc),
      gd_prs_yn: form.gd_prs_yn, gd_sorder_yn: form.gd_prs_yn,
      gd_tax_st: form.gd_tax_st, stk_st: form.stk_st,
      gd_safety_stk_qty: num(form.gd_safety_stk_qty),
      live_yn: form.live_yn, gd_dp_yn: form.gd_dp_yn,
    });
    return {
      mode: 'new', row, chg: null, patch: null,
      meta: {
        gd_id: '', uid: null, inGrid: false,
        gdh_id: cat.gdh_id, gdmj_id: cat.gdmj_id, gdmr_id, gdmr_nm: gdmrNm,
      },
    };
  };

  /** 저장 실행 (검증 통과 후) */
  const runSave = async (payload, keepOpen) => {
    setSaving(true); setErrMsg('');
    try {
      const res = await onSave(payload);
      if (!res?.ok) {
        if (res?.gd_id) reservedGdIdRef.current = res.gd_id;   // 재시도 때 같은 번호를 다시 쓴다
        setErrMsg(res?.message || '저장하지 못했습니다.');
        return;
      }
      reservedGdIdRef.current = '';
      const label = `${res.gd_id || ''} ${form.gd_nm.trim()}`.trim();
      setSessionCnt(c => c + 1);
      setLastSaved(label);

      if (!keepOpen) { onClose?.(); return; }

      setToast({ msg: `${label} ${payload.mode === 'edit' ? '수정' : '등록'} 완료`, type: 'success' });
      // 이어서 등록: 분류·부가세·재고관리·사용여부는 그대로 두고 상품 고유값만 비운다
      setForm(p => ({
        ...p, gd_barcode: '', gd_nm: '', gd_uc: '', gd_prs_uc: '', gd_safety_stk_qty: '',
      }));
      setBaseRow(null); setBaseForm(null); setCarriedOver(false); setGridWarn('');
      lastLookedUpRef.current = null;
      setTimeout(() => { barcodeRef.current?.focus(); barcodeRef.current?.select(); }, 40);
    } catch (e) {
      setErrMsg('저장 오류: ' + e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (keepOpen) => {
    if (saving) return;
    setErrMsg('');

    /* 필수 확인 */
    if (!form.gd_nm.trim()) { setErrMsg('상품명을 입력하세요.'); return; }
    if (!cat.gdmr_id) { setErrMsg('분류를 선택하세요.'); return; }

    /* 바뀐 게 없으면 저장하지 않는다.
       이 가드가 없으면 백엔드가 전체 컬럼을 다시 써서 나머지 값이 지워진다. */
    if (isEdit && changes.length === 0) { setErrMsg('변경된 항목이 없습니다.'); return; }

    const bc = String(form.gd_barcode || '').trim();

    if (!isEdit) {
      /* 아직 조회하지 않은 바코드면 저장 직전에 한 번 확인한다.
         이때는 확인만 하고 입력 중인 값은 그대로 둔다 — 확인 없이 덮어쓰면
         사용자가 방금 친 상품명·단가가 사라진다. */
      if (bc && lastLookedUpRef.current !== bc) {
        let ex = null;
        try { ex = await probe(bc); }
        catch (e) { if (e.name !== 'AbortError') { setErrMsg('바코드 확인 오류: ' + e.message); return; } }
        if (ex) {
          setConfirmDlg({
            show: true, type: 'warning',
            message: `바코드 [${bc}]는 이미 등록된 상품입니다.\n[${ex.gd_id}] ${ex.gd_nm || ''}\n\n`
                   + '이 상품을 불러와 수정하시겠습니까?\n(취소하면 입력 중인 내용은 그대로 두고 바코드만 바꾸면 됩니다)',
            onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); lookup(bc); },
          });
          return;
        }
        lastLookedUpRef.current = bc;   // 없는 것을 확인했으므로 다시 조회하지 않는다
      }
      /* 아직 저장 안 한 목록 행과 바코드가 겹치는지 (DB에 없으므로 조회로는 못 잡힌다) */
      if (bc) {
        const dup = findGridRow?.({ gd_barcode: bc });
        if (dup) { setErrMsg(`바코드 [${bc}]가 목록의 다른 상품과 겹칩니다. (${dup.gd_id || '신규 행'} ${dup.gd_nm || ''})`); return; }
      }
      /* 바코드가 비어 있고 자동 부여가 켜져 있으면 저장 직전에 만든다 */
      if (!bc && autoBarcode) {
        await genBarcode();
        setToast({ msg: '바코드를 자동으로 만들었습니다. 다시 저장을 눌러 주세요.', type: 'info' });
        return;
      }
      if (!bc) {
        setConfirmDlg({
          show: true, type: 'warning',
          message: '바코드 없이 등록합니다.\n계속하시겠습니까?',
          onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); runSave(buildPayload(), keepOpen); },
        });
        return;
      }
      await runSave(buildPayload(), keepOpen);
      return;
    }

    /* 수정은 무엇이 바뀌는지 보여주고 확인받는다 */
    const lines = changes.map(f => {
      const bv = baseForm[f.key];
      const before = f.opts ? optLabel(f.opts, bv)
        : f.yn ? ynLabel(f, bv)
          : f.num ? numFmt(Number(bv) || 0)
            : f.key === 'gdmr_id' ? (gdmrMap?.get(String(bv)) || bv || '(없음)')
              : (String(bv ?? '') || '(없음)');
      const cur = f.key === 'gdmr_id' ? (gdmrNm || cat.gdmr_id) : form[f.key];
      const after = f.opts ? optLabel(f.opts, cur)
        : f.yn ? ynLabel(f, cur)
          : f.num ? numFmt(Number(cur) || 0)
            : (String(cur ?? '') || '(없음)');
      return ` · ${f.label}   ${before} → ${after}`;
    }).join('\n');

    setConfirmDlg({
      show: true, type: 'confirm',
      message: `[${baseRow.gd_id}] ${baseRow.gd_nm || ''} 을(를) 수정합니다.\n\n${lines}\n\n저장하시겠습니까?`,
      onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); runSave(buildPayload(), keepOpen); },
    });
  };

  /* ══════════════ 닫기 · 단축키 ══════════════ */

  const hasInput = !!(form.gd_barcode || form.gd_nm || form.gd_uc || form.gd_prs_uc);

  const requestClose = useCallback(() => {
    if (saving) return;
    if (hasInput) {
      setConfirmDlg({
        show: true, type: 'warning',
        message: '입력 중인 내용이 사라집니다.\n닫으시겠습니까?',
        onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); onClose?.(); },
      });
      return;
    }
    onClose?.();
  }, [saving, hasInput, onClose]);

  useEffect(() => {
    if (!show) return;
    const onKey = (e) => {
      if (e.key === 'F2') {
        // 바코드를 찍으려는데 다른 칸에 포커스가 있으면 그 칸에 값이 박힌다. F2로 되돌린다.
        e.preventDefault();
        barcodeRef.current?.focus(); barcodeRef.current?.select();
        return;
      }
      if (e.key !== 'Escape') return;
      // 위에 다른 창이 떠 있으면 그쪽이 먼저 닫혀야 한다
      if (catDlgOpen || alertDlg.show || confirmDlg.show) return;
      e.preventDefault();
      requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [show, catDlgOpen, alertDlg.show, confirmDlg.show, requestClose]);

  if (!show) return null;

  const rate = marginRate(form.gd_uc, form.gd_prs_uc);
  const hangul = /[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(form.gd_barcode || '');
  const saveLabel = isEdit ? `수정 저장${changes.length ? ` (${changes.length}개 변경)` : ''}` : '신규 등록';

  return (
    <div style={overlayStyle}>
      {/* 배경을 눌러도 닫히지 않는다 — 입력 도중 실수로 사라지는 것을 막는다 */}
      <div style={dialogStyle} role="dialog" aria-modal="true">

        {/* ── 머리말 ── */}
        <div style={headStyle}>
          <span style={{ fontSize: 14, fontWeight: 800, color: '#111827' }}>상품 간편등록</span>
          {isEdit ? (
            <span style={{ fontSize: 11, fontWeight: 700, color: '#c2410c', background: '#ffedd5',
                           border: '1px solid #fdba74', borderRadius: 10, padding: '2px 8px' }}>
              수정 · {baseRow.gd_id}{changes.length ? ` · ${changes.length}개 변경` : ''}
            </span>
          ) : (
            <span style={{ fontSize: 11, fontWeight: 700, color: '#a16207', background: '#fef9c3',
                           border: '1px solid #fde047', borderRadius: 10, padding: '2px 8px' }}>
              {carriedOver ? '신규 (직전 입력값 유지됨)' : '신규'}
            </span>
          )}
          <span style={{ fontSize: 11, fontWeight: 700, color: '#1d4ed8', background: '#dbeafe',
                         border: '1px solid #93c5fd', borderRadius: 10, padding: '2px 8px' }}>
            저장 대상: {shopLabel || '-'}
          </span>
          <div style={{ flex: 1 }} />
          {sessionCnt > 0 && (
            <span style={{ fontSize: 11, color: '#6b7280' }}>
              이번에 {sessionCnt}건{lastSaved ? ` · 직전 ${lastSaved}` : ''}
            </span>
          )}
          <button type="button" style={closeXStyle} onClick={requestClose} title="닫기">×</button>
        </div>

        {/* ── 본문 ── */}
        <div style={bodyStyle}>
          <div style={{ ...stripStyle, background: '#f3f4f6', color: '#4b5563', marginBottom: 12 }}>
            바코드를 찍거나 입력하고 <b>Enter</b>를 누르세요. 이미 있는 상품이면 값을 불러옵니다.
            입력 도중 <b>F2</b>를 누르면 바코드 칸으로 돌아갑니다.
          </div>

          {gridWarn && (
            <div style={{ ...stripStyle, background: '#fef9c3', color: '#854d0e', border: '1px solid #fde047' }}>
              ⚠ {gridWarn}
            </div>
          )}
          {carriedOver && (
            <div style={{ ...stripStyle, background: '#fef9c3', color: '#854d0e', border: '1px solid #fde047' }}>
              바코드를 바꿔서 <b>새 상품 등록</b>으로 되돌아왔습니다. 아래 입력값은 직전 상품 것이 남아 있습니다.
            </div>
          )}

          {/* 1. 바코드 */}
          <div style={rowStyle}>
            <label style={labelStyle}>바코드</label>
            <div>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  ref={barcodeRef}
                  style={markStyle('gd_barcode', { ...fld, flex: 1 })}
                  value={form.gd_barcode} maxLength={64}
                  autoComplete="off" spellCheck={false}
                  placeholder="바코드를 찍거나 입력 후 Enter"
                  className="placeholder-faint"
                  onChange={e => onBarcodeChange(e.target.value)}
                  onKeyDown={onBarcodeKeyDown}
                  onBlur={onBarcodeBlur}
                />
                {/* onMouseDown 을 막아 두면 버튼을 눌러도 입력칸의 blur 조회가 먼저 튀지 않는다 */}
                <button type="button" style={btnGhost} disabled={looking}
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => lookup(form.gd_barcode)}>
                  {looking ? '조회 중' : '조회'}
                </button>
                <button type="button" style={btnGhost}
                  onMouseDown={e => e.preventDefault()}
                  onClick={genBarcode}>자동</button>
              </div>
              {hangul && (
                <div style={{ ...hintStyle, color: '#dc2626', fontWeight: 700 }}>
                  한글이 섞여 있습니다. 한/영을 영문으로 두고 다시 찍어 주세요.
                </div>
              )}
              {wasText(T.gd_barcode)}
            </div>
          </div>

          {/* 2. 분류 */}
          <div style={rowStyle}>
            <label style={labelStyle}>분류 <span style={{ color: '#dc2626' }}>*</span></label>
            <div>
              <button
                type="button"
                style={{ ...markStyle('gdmr_id', fld), textAlign: 'left', cursor: 'pointer',
                         color: cat.gdmr_id ? '#111827' : '#9ca3af', background: '#fff' }}
                onClick={() => setCatDlgOpen(true)}
              >
                {catPath || '분류를 선택하세요'} <span style={{ float: 'right', color: '#9ca3af' }}>▼</span>
              </button>
              {wasText(T.gdmr_id)}
            </div>
          </div>

          {/* 3. 상품명 */}
          <div style={rowStyle}>
            <label style={labelStyle}>상품명 <span style={{ color: '#dc2626' }}>*</span></label>
            <div>
              <input
                style={markStyle('gd_nm', fld)} value={form.gd_nm} maxLength={100}
                placeholder="상품명을 입력하세요" className="placeholder-faint"
                onChange={e => setF('gd_nm', e.target.value)}
              />
              {wasText(T.gd_nm)}
            </div>
          </div>

          {/* 4. 단가 */}
          <div style={rowStyle}>
            <label style={labelStyle}>단가</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 10, alignItems: 'start' }}>
              <div>
                <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 3 }}>판매단가</div>
                <input type="number" style={markStyle('gd_uc', fldNum)} value={form.gd_uc}
                  onChange={e => setF('gd_uc', e.target.value)} />
                {wasText(T.gd_uc)}
              </div>
              <div>
                <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 3 }}>매입단가</div>
                <input type="number" style={markStyle('gd_prs_uc', fldNum)} value={form.gd_prs_uc}
                  onChange={e => setF('gd_prs_uc', e.target.value)} />
                {wasText(T.gd_prs_uc)}
              </div>
              <div style={{ minWidth: 76, paddingTop: 18 }}>
                <div style={{ fontSize: 11, color: '#6b7280' }}>마진율</div>
                <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.4,
                              color: rate === null ? '#9ca3af' : rate >= 0 ? '#16a34a' : '#dc2626' }}>
                  {rate === null ? '-' : `${rate.toFixed(1)}%`}
                </div>
              </div>
            </div>
          </div>

          {/* 5. 부가세 */}
          <div style={rowStyle}>
            <label style={labelStyle}>부가세</label>
            <div>
              <select style={markStyle('gd_tax_st', { ...fld, maxWidth: 200 })} value={form.gd_tax_st}
                onChange={e => setF('gd_tax_st', e.target.value)}>
                {GD_TAX_ST_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              {wasText(T.gd_tax_st)}
            </div>
          </div>

          {/* 6. 재고관리 유형 */}
          <div style={rowStyle}>
            <label style={{ ...labelStyle, display: 'flex', alignItems: 'center' }}>
              재고관리 <InfoTip text={STK_ST_TIP} width={STK_ST_TIP_WIDTH} />
            </label>
            <div>
              <select style={markStyle('stk_st', { ...fld, maxWidth: 200 })} value={form.stk_st}
                onChange={e => setF('stk_st', e.target.value)}>
                {STK_ST_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              {wasText(T.stk_st)}
            </div>
          </div>

          {/* 7. 안전재고 — 재고를 관리할 때만 */}
          {form.stk_st !== 'N' && (
            <div style={rowStyle}>
              <label style={labelStyle}>안전재고</label>
              <div>
                <input type="number" style={markStyle('gd_safety_stk_qty', { ...fldNum, maxWidth: 200 })}
                  value={form.gd_safety_stk_qty}
                  onChange={e => setF('gd_safety_stk_qty', e.target.value)} />
                <div style={hintStyle}>이 수량 아래로 떨어지면 재고 부족으로 표시됩니다.</div>
                {wasText(T.gd_safety_stk_qty)}
              </div>
            </div>
          )}

          {/* 8. 사용 여부 */}
          <div style={rowStyle}>
            <label style={labelStyle}>사용</label>
            <div style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, cursor: 'pointer' }}>
                <input type="checkbox" checked={form.gd_prs_yn === 'Y'}
                  onChange={e => setF('gd_prs_yn', e.target.checked ? 'Y' : 'N')} />
                매입 사용
                {isEdit && changedKeys.has('gd_prs_yn') && <span style={{ color: '#a16207' }}>*</span>}
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, cursor: 'pointer' }}>
                <input type="checkbox" checked={form.live_yn === 'Y'}
                  onChange={e => setF('live_yn', e.target.checked ? 'Y' : 'N')} />
                판매 사용
                {isEdit && changedKeys.has('live_yn') && <span style={{ color: '#a16207' }}>*</span>}
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, cursor: 'pointer' }}>
                <input type="checkbox" checked={form.gd_dp_yn === 'Y'}
                  onChange={e => setF('gd_dp_yn', e.target.checked ? 'Y' : 'N')} />
                화면 보임
                {isEdit && changedKeys.has('gd_dp_yn') && <span style={{ color: '#a16207' }}>*</span>}
              </label>
            </div>
          </div>

          {errMsg && (
            <div style={{ ...stripStyle, background: '#fee2e2', color: '#991b1b',
                          border: '1px solid #fca5a5', marginTop: 4, marginBottom: 0 }}>
              {errMsg}
            </div>
          )}
        </div>

        {/* ── 꼬리말 ── */}
        <div style={footStyle}>
          <span style={{ fontSize: 11, color: '#9ca3af' }}>
            여러 매장에 넣으려면 저장 후 왼쪽 [분배]를 사용하세요.
          </span>
          <div style={{ flex: 1 }} />
          <button type="button" style={btnBase} onClick={requestClose} disabled={saving}>닫기</button>
          <button type="button" style={btnBase} onClick={() => handleSave(true)} disabled={saving}>
            {saving ? '저장 중…' : '저장 및 계속'}
          </button>
          <button type="button" style={btnPrimary} onClick={() => handleSave(false)} disabled={saving}
            title={saveLabel}>
            {saving ? '저장 중…' : '저장 및 닫기'}
          </button>
        </div>

        {/* 분류 선택 — 이 창 전용. 화면 위쪽 분류 필터와는 별개로 동작한다. */}
        <CategorySelectDialog
          show={catDlgOpen}
          h_id={h_id} s_id={s_id} shop_id={shop_id || 'ALL'}
          onSelect={(v) => {
            if (!v.gdmr_id) { showAlert('소분류까지 선택하세요.', 'warning'); return; }
            setCat({
              gdh_id: v.gdh_id || '', gdh_nm: v.gdh_nm || '',
              gdmj_id: v.gdmj_id || '', gdmj_nm: v.gdmj_nm || '',
              gdmr_id: v.gdmr_id, gdmr_nm: v.gdmr_nm || '',
            });
            setCatDlgOpen(false);
            setErrMsg('');
          }}
          onClear={() => setCat(EMPTY_CAT)}
          onClose={() => setCatDlgOpen(false)}
        />

        <ConfirmDialog
          show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
          onConfirm={confirmDlg.onOk}
          onCancel={() => setConfirmDlg(p => ({ ...p, show: false }))}
        />
        <AlertDialog
          show={alertDlg.show} message={alertDlg.message} type={alertDlg.type}
          onClose={() => setAlertDlg(p => ({ ...p, show: false }))}
        />
        <Toast toast={toast} onClose={() => setToast(null)} />
      </div>
    </div>
  );
};

export default GoodsRetailCretDialog;
