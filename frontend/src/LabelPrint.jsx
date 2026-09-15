/**
 * 바코드 라벨출력 관리 (LabelPrint.jsx)
 * menu_id: m_barcode_label_mng
 *
 * 탭 4개:
 *   1) 라벨 인쇄               – 아래 3단 레이아웃
 *   2) 라벨 디자인 만들기       – LabelDesigner (사용자가 직접 배치, DynamicLayout 으로 저장)
 *   3) 상품바코드 자동생성 규칙 – BarcodeRuleEditor (ID_ENV IDE_NO=1)
 *   4) 저울 바코드 설정        – ScaleBarcodeEditor (ID_ENV IDE_ST='G')
 *
 * 3단 레이아웃(라벨 인쇄 탭):
 *   좌 : 템플릿 썸네일 패널 + 출력 필드 체크박스(optional) + 값 입력
 *   중 : 장바구니 (출력할 상품, 행별 매수 편집, 드롭 존)
 *   우 : 미리보기(선택 row 기준) + [인쇄]
 *
 * 추가 수단: [+ 상품 추가] → ProductSelectDialog(비모달 팝업)
 *            · row 더블클릭 / 드래그&드롭 / 체크 후 일괄 추가
 */
import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import Toast from './Toast';
import ProductSelectDialog from './ProductSelectDialog';
import BarcodeRuleEditor from './BarcodeRuleEditor';
import ScaleBarcodeEditor from './ScaleBarcodeEditor';
import LabelDesigner from './LabelDesigner';
import { useAbort } from './fetchUtils';
import { getTemplateComponent } from './labels';
import { printLabels } from './labelPrintUtils';
import { numFmt, fmtW } from './formatUtils';
import { FIELD_LABELS, USER_INPUT_FIELDS, fieldKeysOf, PX_PER_MM } from './labels/labelFields';

const MENU_ID = 'm_barcode_label_mng';

/** 항목마다 크기를 따로 못 가진 옛 템플릿 (좌측 '텍스트 크기' 패널 대상) */
const FIXED_SIZE_COMPONENT = 'PriceTagSimple';

/** 우측 미리보기 패널이 라벨에 내줄 수 있는 최대 폭(px) — rightPaneStyle 320 기준 */
const PREVIEW_MAX_WIDTH = 284;

/** Date → yyyy-mm-dd */
const toYmd = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
};
const addDays = (ymd, n) => {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + n);
  return toYmd(dt);
};

/* ── 라벨 한 장 그리기 ──
   사용자가 만든 디자인은 크기가 제각각이라 패널 폭을 넘으면 줄여서 보여준다.
   scale 값을 돌려주므로 호출 쪽에서 '몇 % 축소'를 표시할 수 있다. */
const labelScale = (widthMm, maxWidth) =>
  Math.min(1, Math.max(0.1, maxWidth / ((Number(widthMm) || 40) * PX_PER_MM)));

const ScaledLabel = ({ template, data, extraData, maxWidth, borderColor = '#d1d5db', shadow = false }) => {
  const Comp = getTemplateComponent(template.component_name);
  const w = Number(template.width_mm) || 40;
  const h = Number(template.height_mm) || 30;
  const scale = labelScale(w, maxWidth);

  if (!Comp || !data) {
    return <div style={{ padding: 20, fontSize: 11, color: '#9ca3af' }}>미리보기 없음</div>;
  }
  return (
    <div style={{
      border: `1px dashed ${borderColor}`,
      background: '#fff',
      overflow: 'hidden',
      width: w * PX_PER_MM * scale,
      height: h * PX_PER_MM * scale,
      boxShadow: shadow ? '0 2px 8px rgba(0,0,0,0.1)' : 'none',
    }}>
      <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left' }}>
        <Comp data={data} extraData={extraData || {}} width_mm={w} height_mm={h} />
      </div>
    </div>
  );
};

/* ── 템플릿 썸네일 (선택된 1개) ── */
const TemplateThumbPreview = ({ template, placeholderData, extraData, maxWidth = 220 }) => {
  const scale = labelScale(template.width_mm, maxWidth);
  return (
    <div>
      <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 6 }}>
        {template.category} · {template.width_mm}×{template.height_mm}mm
        {scale < 1 && <span style={{ color: '#9ca3af' }}> · {Math.round(scale * 100)}% 축소</span>}
      </div>
      <ScaledLabel
        template={template}
        data={placeholderData}
        extraData={extraData}
        maxWidth={maxWidth}
      />
    </div>
  );
};

const LabelPrint = ({ user, onClose }) => {
  const { apiFetch } = useAbort();

  // ── 탭 ──
  const [activeTab, setActiveTab] = useState('label'); // 'label' | 'designer' | 'barcode_rule' | 'scale_env'
  // 설정·디자인 탭은 화면 내부 버튼 대신 상단 툴바 [신규/저장/삭제]를 쓴다
  const barcodeRuleRef = useRef(null);
  const scaleEnvRef = useRef(null);
  const designerRef = useRef(null);

  // ── PageToolbar 필터 ──
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });

  // ── 템플릿 ──
  const [templates, setTemplates] = useState([]);
  const [templateId, setTemplateId] = useState(null);
  const [loadingTpl, setLoadingTpl] = useState(false);
  const tplCtrlRef = useRef(null);

  // ── 장바구니 ──
  const [cart, setCart] = useState([]);                 // [{ ...goodsRow, _copies }]
  const [selectedCartIdx, setSelectedCartIdx] = useState(-1);

  // ── 좌측(템플릿) 패널 너비 리사이즈 (StockAdjustEntryCret 패턴) ──
  const [leftWidth, setLeftWidth] = useState(280);
  const resizingRef = useRef(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(280);

  const onLeftResizeStart = useCallback((e) => {
    e.preventDefault();
    resizingRef.current = true;
    startXRef.current = e.clientX;
    startWidthRef.current = leftWidth;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev) => {
      if (!resizingRef.current) return;
      const diff = ev.clientX - startXRef.current;
      const next = Math.min(520, Math.max(80, startWidthRef.current + diff));
      setLeftWidth(next);
    };
    const onUp = () => {
      resizingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, [leftWidth]);

  // ── 출력 필드 체크 / 입력값 ──
  const today = useMemo(() => toYmd(new Date()), []);
  const [enabledFields, setEnabledFields] = useState(() => new Set());
  const [fieldValues, setFieldValues] = useState({ mfr_date: today, exp_date: addDays(today, 30) });

  // ── 텍스트 크기 (상품명, 판매가) - localStorage 영속화 ──
  // 허용 범위: 4 ~ 20pt
  const FONT_SIZE_MIN = 4;
  const FONT_SIZE_MAX = 20;
  const FONT_SIZE_KEY = 'labelPrint_fontSizes';
  const initFontSize = (v, dflt) => {
    const n = Number(v);
    if (Number.isFinite(n) && n >= FONT_SIZE_MIN && n <= FONT_SIZE_MAX) return n;
    return dflt;
  };
  const [fontSizes, setFontSizes] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(FONT_SIZE_KEY) || '{}');
      return {
        gd_nm: initFontSize(saved.gd_nm, 9),
        gd_uc: initFontSize(saved.gd_uc, 13),
      };
    } catch {
      return { gd_nm: 9, gd_uc: 13 };
    }
  });
  const isValidFontSize = (v) => {
    if (v === '' || v === null || v === undefined) return false;
    const n = Number(v);
    return Number.isFinite(n) && n >= FONT_SIZE_MIN && n <= FONT_SIZE_MAX;
  };
  useEffect(() => {
    try {
      // 유효한 값만 저장 (빈 값/범위 밖은 저장하지 않음)
      const toSave = {};
      if (isValidFontSize(fontSizes.gd_nm)) toSave.gd_nm = Number(fontSizes.gd_nm);
      if (isValidFontSize(fontSizes.gd_uc)) toSave.gd_uc = Number(fontSizes.gd_uc);
      localStorage.setItem(FONT_SIZE_KEY, JSON.stringify(toSave));
    } catch { /* noop */ }
  }, [fontSizes]);
  const changeFontSize = (key, val) => {
    // 빈 값 허용 (전체 삭제 가능) — 인쇄 시 검증
    if (val === '' || val === null || val === undefined) {
      setFontSizes(prev => ({ ...prev, [key]: '' }));
      return;
    }
    const n = Math.floor(Number(val));
    if (Number.isNaN(n) || n < 0) return;
    // 입력 중에는 상한만 적용 (10, 11 등 두 자리 입력 허용)
    setFontSizes(prev => ({ ...prev, [key]: Math.min(FONT_SIZE_MAX, n) }));
  };
  const blurFontSize = (key) => {
    // 포커스 아웃 시 하한 보정 (빈 값은 그대로 두어 인쇄 시 알림)
    setFontSizes(prev => {
      const v = prev[key];
      if (v === '' || v === null || v === undefined) return prev;
      const n = Math.floor(Number(v));
      if (Number.isNaN(n)) return { ...prev, [key]: '' };
      return { ...prev, [key]: Math.max(FONT_SIZE_MIN, Math.min(FONT_SIZE_MAX, n)) };
    });
  };

  // ── UI ──
  const [productDlgOpen, setProductDlgOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [alertState, setAlertState] = useState({ msg: '', type: 'info' });
  const [printing, setPrinting] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: 'confirm', onOk: null });


  const showAlert = (msg, type = 'info') => setAlertState({ msg, type });

  // ── 템플릿 목록 조회 ──
  useEffect(() => () => { tplCtrlRef.current?.abort(); }, []);
  useEffect(() => {
    // 디자인 탭에서 만든 템플릿이 바로 보이도록 인쇄 탭으로 돌아올 때마다 다시 읽는다
    if (activeTab !== 'label') return;
    if (!filters.h_id || !filters.s_id) { setTemplates([]); setTemplateId(null); return; }
    tplCtrlRef.current?.abort();
    const ctrl = new AbortController();
    tplCtrlRef.current = ctrl;
    setLoadingTpl(true);
    (async () => {
      try {
        const d = await apiFetch('/api/label-print/templates/list',
          { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL' },
          { signal: ctrl.signal });
        if (!d) return; // 취소
        setTemplates(d);
        if (d.length > 0) setTemplateId(prev => d.some(t => t.template_id === prev) ? prev : d[0].template_id);
        else setTemplateId(null);
      } catch (e) {
        setTemplates([]);
        showAlert('템플릿 조회 오류: ' + e.message, 'error');
      } finally {
        setLoadingTpl(false);
      }
    })();
  }, [apiFetch, activeTab, filters.h_id, filters.s_id, filters.shop_id]);

  const selectedTemplate = useMemo(
    () => templates.find(t => t.template_id === templateId) || null,
    [templates, templateId]
  );

  // 항목마다 글자 크기를 못 가진 옛 템플릿에서만 좌측 '텍스트 크기' 패널을 쓴다
  const showFontSizePanel = selectedTemplate?.component_name === FIXED_SIZE_COMPONENT;

  // 템플릿 바뀌면 goods 자동 필드는 기본 체크 / 사용자 입력 필드는 기본 해제
  useEffect(() => {
    if (!selectedTemplate) { setEnabledFields(new Set()); return; }
    const next = new Set();
    for (const key of fieldKeysOf(selectedTemplate.optional_fields)) {
      if (!USER_INPUT_FIELDS.has(key)) next.add(key);
    }
    setEnabledFields(next);
  }, [selectedTemplate]);

  // ── 장바구니 추가 (중복 차단 + 토스트) ──
  const addToCart = useCallback((rows) => {
    setCart(prev => {
      const next = [...prev];
      let dup = 0, added = 0;
      for (const r of rows) {
        const dupeIdx = next.findIndex(c => c.gd_id === r.gd_id && c.shop_id === r.shop_id);
        if (dupeIdx >= 0) dup += 1;
        else { next.push({ ...r, _copies: 1 }); added += 1; }
      }
      if (dup > 0 && added === 0) {
        setToast({ msg: '이미 추가된 상품입니다.', type: 'warning', bg: '#2563eb' });
      } else if (dup > 0 && added > 0) {
        setToast({ msg: `${added}건 추가, ${dup}건은 이미 추가됨`, type: 'info', bg: '#2563eb' });
      } else if (added > 0 && rows.length > 1) {
        setToast({ msg: `${added}건 추가되었습니다.`, type: 'success', bg: '#2563eb' });
      }
      return next;
    });
  }, []);

  // ── 행 조작 ──
  const updateCopies = (idx, v) => {
    const n = Math.max(1, Math.min(999, Math.floor(Number(v) || 1)));
    setCart(prev => prev.map((r, i) => i === idx ? { ...r, _copies: n } : r));
  };
  const bumpCopies = (idx, delta) => {
    setCart(prev => prev.map((r, i) => {
      if (i !== idx) return r;
      const n = Math.max(1, Math.min(999, (r._copies || 1) + delta));
      return { ...r, _copies: n };
    }));
  };
  const removeRow = (idx) => {
    setCart(prev => prev.filter((_, i) => i !== idx));
    setSelectedCartIdx(prev => {
      if (prev === idx) return -1;
      if (prev > idx) return prev - 1;
      return prev;
    });
  };
  const clearCart = () => {
    setCart([]);
    setSelectedCartIdx(-1);
  };

  // 매수 일괄 변경
  const [bulkCopies, setBulkCopies] = useState('');
  const applyBulkCopies = () => {
    const n = Math.max(1, Math.min(999, Math.floor(Number(bulkCopies) || 0)));
    if (!n) { setToast({ msg: '매수를 입력하세요.', type: 'warning' }); return; }
    if (cart.length === 0) { setToast({ msg: '출력할 상품이 없습니다.', type: 'warning' }); return; }
    setCart(prev => prev.map(r => ({ ...r, _copies: n })));
    setToast({ msg: `전체 매수를 ${n}장으로 변경했습니다.`, type: 'success' });
  };

  // ── optional 필드 토글 ──
  const toggleField = (key) => {
    setEnabledFields(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };
  const changeFieldValue = (key, val) => {
    setFieldValues(prev => {
      const next = { ...prev, [key]: val };
      // 제조일 변경 시 유통기한을 +30일로 자동 세팅 (enabledFields에 exp 있을 때)
      if (key === 'mfr_date' && val) next.exp_date = addDays(val, 30);
      return next;
    });
  };

  // ── 렌더용 데이터 생성 (체크 해제된 goods 필드는 빈값) ──
  const buildRenderData = useCallback((row) => {
    if (!row) return null;
    const data = { ...row };
    if (!selectedTemplate) return data;
    for (const key of fieldKeysOf(selectedTemplate.optional_fields)) {
      if (!key || USER_INPUT_FIELDS.has(key)) continue;
      if (!enabledFields.has(key)) data[key] = '';
    }
    return data;
  }, [selectedTemplate, enabledFields]);

  const buildExtraData = useCallback(() => {
    const extra = {};
    if (enabledFields.has('mfr_date') && fieldValues.mfr_date) extra.mfr_date = fieldValues.mfr_date;
    if (enabledFields.has('exp_date') && fieldValues.exp_date) extra.exp_date = fieldValues.exp_date;

    // 사용자가 직접 만든 디자인(DynamicLayout)은 배치 정보를 함께 넘긴다
    if (selectedTemplate?.component_name === 'DynamicLayout') {
      extra._layout = [
        ...(selectedTemplate.required_fields || []),
        ...(selectedTemplate.optional_fields || []),
      ];
      return extra;
    }

    // 옛 템플릿만 화면에서 글자 크기를 조절한다 (디자인 템플릿은 항목마다 크기를 가짐)
    // 유효한 값일 때만 전달 (빈 값/범위 밖이면 템플릿 기본값 사용)
    const nm = Number(fontSizes.gd_nm);
    const uc = Number(fontSizes.gd_uc);
    if (Number.isFinite(nm) && nm > 0) extra.gd_nm_size = nm;
    if (Number.isFinite(uc) && uc > 0) extra.gd_uc_size = uc;
    return extra;
  }, [enabledFields, fieldValues, fontSizes, selectedTemplate]);

  // ── 미리보기 데이터 ──
  const previewRow = useMemo(() => {
    if (cart.length === 0) return null;
    const idx = selectedCartIdx >= 0 && selectedCartIdx < cart.length ? selectedCartIdx : 0;
    return cart[idx];
  }, [cart, selectedCartIdx]);

  const previewData = previewRow ? buildRenderData(previewRow) : null;
  const previewExtra = buildExtraData();

  // 썸네일용 placeholder — 미리보기 row가 있으면 그대로, 없으면 더미
  const thumbData = previewData || {
    gd_nm: '상품명 예시',
    gd_barcode: '8801234567890',
    gd_uc: 12345,
    gd_origin_nm: '대한민국',
    shop_nm: '강남점',
  };
  // previewExtra 에는 배치 정보(_layout)가 들어 있어 장바구니가 비어도 미리보기가 그려진다
  const thumbExtra = previewExtra;

  // ── 총 장수 ──
  const totalLabels = useMemo(
    () => cart.reduce((sum, r) => sum + (r._copies || 1), 0),
    [cart]
  );

  // ── 인쇄 ──
  const handlePrint = async () => {
    if (cart.length === 0) return showAlert('장바구니가 비어 있습니다.', 'warning');
    if (!selectedTemplate) return showAlert('템플릿을 선택하세요.', 'warning');
    if (showFontSizePanel) {
      if (!isValidFontSize(fontSizes.gd_nm)) return showAlert(`상품명 텍스트 크기를 입력하세요. (${FONT_SIZE_MIN}~${FONT_SIZE_MAX})`, 'warning');
      if (!isValidFontSize(fontSizes.gd_uc)) return showAlert(`판매가 텍스트 크기를 입력하세요. (${FONT_SIZE_MIN}~${FONT_SIZE_MAX})`, 'warning');
    }
    if (enabledFields.has('mfr_date') && !fieldValues.mfr_date) return showAlert('제조일을 입력하세요.', 'warning');
    if (enabledFields.has('exp_date') && !fieldValues.exp_date) return showAlert('유통기한을 입력하세요.', 'warning');

    const Comp = getTemplateComponent(selectedTemplate.component_name);
    if (!Comp) return showAlert('템플릿 컴포넌트를 찾을 수 없습니다.', 'error');

    // row 별 _copies 만큼 복제하여 flat한 rows 구성
    const rows = cart.flatMap(r => {
      const d = buildRenderData(r);
      return Array.from({ length: Math.max(1, r._copies || 1) }, () => d);
    });
    if (rows.length === 0) return showAlert('인쇄할 라벨이 없습니다.', 'warning');

    setPrinting(true);
    try {
      await printLabels({
        Component: Comp,
        rows,
        copies: 1,
        width_mm: Number(selectedTemplate.width_mm),
        height_mm: Number(selectedTemplate.height_mm),
        extraData: buildExtraData(),
      });
    } catch (e) {
      showAlert('인쇄 오류: ' + (e?.message || e), 'error');
    } finally {
      setPrinting(false);
    }
  };

  const onButton = (action) => {
    if (action === 'close') { onClose?.(); return; }
    if (action === 'save') {
      // 설정·디자인 탭에서만 [저장] 활성 (라벨 인쇄 탭은 저장 대상이 없다)
      if (activeTab === 'barcode_rule') barcodeRuleRef.current?.doSave();
      else if (activeTab === 'scale_env') scaleEnvRef.current?.doSave();
      else if (activeTab === 'designer') designerRef.current?.doSave();
      return;
    }
    if (activeTab !== 'designer') return;
    if (action === 'new') designerRef.current?.doNew();
    else if (action === 'delete') designerRef.current?.doDelete();
  };

  return (
    <div style={{
      display: 'flex', flexDirection: 'column',
      height: '100vh', overflow: 'hidden', position: 'relative',
      background: '#fff',
    }}>
      {/* 공통 툴바 – 본사/브랜드/지사/매장 + 5개 고정 버튼 (탭 밖) */}
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{
          new: activeTab === 'designer',
          search: false,
          delete: activeTab === 'designer',
          save: activeTab === 'barcode_rule' || activeTab === 'scale_env' || activeTab === 'designer',
          close: true,
        }}
        onButton={onButton}
      />

      {/* 탭 바 */}
      <div className="tab-header">
        <button type="button" className={`tab-btn ${activeTab === 'label' ? 'active' : ''}`}
          onClick={() => setActiveTab('label')}>🖨️ 라벨 인쇄</button>
        <button type="button" className={`tab-btn ${activeTab === 'designer' ? 'active' : ''}`}
          onClick={() => setActiveTab('designer')}>🎨 라벨 디자인 만들기</button>
        <button type="button" className={`tab-btn ${activeTab === 'barcode_rule' ? 'active' : ''}`}
          onClick={() => setActiveTab('barcode_rule')}>🏷️ 상품바코드 자동생성 규칙</button>
        <button type="button" className={`tab-btn ${activeTab === 'scale_env' ? 'active' : ''}`}
          onClick={() => setActiveTab('scale_env')}>⚖️ 저울 바코드 설정</button>
      </div>

      {activeTab === 'label' && (
        <>
          {/* 사용 안내 스트립 (항시 표시) */}
          <div style={{
            display: 'flex', alignItems: 'center', gap: 10,
            padding: '8px 14px',
            background: 'linear-gradient(to right, #eff6ff, #dbeafe)',
            borderBottom: '1px solid #bfdbfe',
            fontSize: 12, color: '#1e3a8a',
          }}>
            <span style={{ fontSize: 14 }}>💡</span>
            <span>
              <b>사용 순서:</b> 1️⃣ 템플릿 선택 · 2️⃣ 상품 추가 및 매수 입력 · 3️⃣ 출력 필드 체크 후 [인쇄]
              &nbsp;·&nbsp; <b>프린터 드라이버의 용지 사이즈</b>를 템플릿과 일치시키세요.
            </span>
          </div>

          {/* 3단 레이아웃 */}
          <div style={{ flex: 1, minHeight: 0, display: 'flex', background: '#f3f4f6' }}>

            {/* 좌: 템플릿 + 출력 필드 */}
            <aside style={{ ...leftPaneStyle, width: leftWidth, minWidth: leftWidth }}>
              {/* 헤더: 1️⃣ 템플릿 + 드롭다운 */}
              <div style={paneHeaderRowStyle}>
                <span style={{ fontSize: 13, fontWeight: 700, color: '#111', whiteSpace: 'nowrap' }}>
                  1️⃣ 템플릿
                </span>
                <select
                  value={templateId || ''}
                  onChange={(e) => setTemplateId(Number(e.target.value) || null)}
                  disabled={loadingTpl || templates.length === 0}
                  style={tplSelectStyle}
                >
                  {templates.length === 0 && (
                    <option value="">{loadingTpl ? '불러오는 중…' : '사용 가능한 템플릿 없음'}</option>
                  )}
                  {templates.map(t => (
                    <option key={t.template_id} value={t.template_id}>
                      {t.template_name} ({t.width_mm}×{t.height_mm}mm)
                    </option>
                  ))}
                </select>
              </div>

              {/* 선택된 템플릿 미리보기 */}
              <div style={{ padding: '10px 14px' }}>
                {selectedTemplate && (
                  <TemplateThumbPreview
                    template={selectedTemplate}
                    placeholderData={thumbData}
                    extraData={thumbExtra}
                    maxWidth={Math.max(80, leftWidth - 60)}
                  />
                )}
                {!loadingTpl && templates.length === 0 && (
                  <div style={{ fontSize: 12, color: '#9ca3af' }}>
                    템플릿이 등록되어 있지 않습니다.
                  </div>
                )}
              </div>

              {/* 텍스트 크기 (상품명, 판매가) – 항목별 크기가 없는 옛 템플릿 전용 */}
              {showFontSizePanel && (
                <div style={{ padding: '8px 10px', borderTop: '1px solid #e5e7eb' }}>
                  <div style={{ ...paneTitleStyle, padding: 0, marginBottom: 6 }}>
                    🔤 텍스트 크기
                    <span style={{ fontSize: 11, fontWeight: 400, color: '#6b7280', marginLeft: 6 }}>
                      ({FONT_SIZE_MIN} ~ {FONT_SIZE_MAX}pt)
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label style={fontSizeRowStyle}>
                      <span style={fontSizeLabelStyle}>상품명</span>
                      <input
                        type="number" min={FONT_SIZE_MIN} max={FONT_SIZE_MAX}
                        value={fontSizes.gd_nm}
                        onChange={(e) => changeFontSize('gd_nm', e.target.value)}
                        onBlur={() => blurFontSize('gd_nm')}
                        className="no-spin"
                        style={fontSizeInputStyle}
                      />
                      <span style={fontSizeUnitStyle}>pt</span>
                    </label>
                    <label style={fontSizeRowStyle}>
                      <span style={fontSizeLabelStyle}>판매가</span>
                      <input
                        type="number" min={FONT_SIZE_MIN} max={FONT_SIZE_MAX}
                        value={fontSizes.gd_uc}
                        onChange={(e) => changeFontSize('gd_uc', e.target.value)}
                        onBlur={() => blurFontSize('gd_uc')}
                        className="no-spin"
                        style={fontSizeInputStyle}
                      />
                      <span style={fontSizeUnitStyle}>pt</span>
                    </label>
                  </div>
                </div>
              )}

              {/* 출력 필드 체크박스 */}
              {selectedTemplate && (
                <div style={{ padding: '8px 10px', borderTop: '1px solid #e5e7eb' }}>
                  <div style={{ ...paneTitleStyle, padding: 0, marginBottom: 6 }}>📋 출력 필드</div>

                  <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 6 }}>
                    필수 항목(항상 출력)
                  </div>
                  {[...new Set(fieldKeysOf(selectedTemplate.required_fields))].map(key => (
                    <div key={key} style={reqFieldStyle}>
                      ● {FIELD_LABELS[key] || key}
                    </div>
                  ))}

                  <div style={{ fontSize: 11, color: '#6b7280', marginTop: 10, marginBottom: 4 }}>
                    선택 항목(체크 시 출력)
                  </div>
                  {[...new Set(fieldKeysOf(selectedTemplate.optional_fields))].map(key => {
                    const checked = enabledFields.has(key);
                    const isInput = USER_INPUT_FIELDS.has(key);
                    return (
                      <div key={key} style={{ marginBottom: 4 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                          <input type="checkbox" checked={checked} onChange={() => toggleField(key)} />
                          <span>{FIELD_LABELS[key] || key}</span>
                        </label>
                        {isInput && (
                          <input
                            type="date"
                            value={fieldValues[key] || ''}
                            onChange={(e) => changeFieldValue(key, e.target.value)}
                            disabled={!checked}
                            style={{
                              marginTop: 4, marginLeft: 22,
                              padding: '4px 6px', fontSize: 12,
                              border: '1px solid #d1d5db', borderRadius: 4,
                              width: 140,
                              background: checked ? '#fff' : '#f3f4f6',
                              color: checked ? '#111' : '#9ca3af',
                              cursor: checked ? 'text' : 'not-allowed',
                            }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </aside>

            {/* 리사이즈 핸들 (템플릿 ↔ 출력할 상품) */}
            <div
              onMouseDown={onLeftResizeStart}
              style={{
                width: 7, cursor: 'col-resize', flexShrink: 0,
                background: 'transparent', position: 'relative', zIndex: 2,
              }}
              title="드래그하여 너비 조절"
            >
              <div style={{
                position: 'absolute', top: 8, bottom: 8, left: 2, width: 3,
                borderRadius: 2, background: '#93c5fd',
              }} />
            </div>

            {/* 중: 장바구니 */}
            <section
              style={{
                flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column',
                background: '#fff',
                border: '1px solid #e5e7eb', borderRadius: 8,
                margin: '8px 8px 8px 0', overflow: 'hidden',
              }}
            >
              <div style={{
                display: 'flex', alignItems: 'center', gap: 10,
                padding: '10px 14px', borderBottom: '1px solid #e5e7eb',
              }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#111' }}>
                  2️⃣ 🛒 출력할 상품
                </div>

                {/* 매수 일괄 변경 (그룹박스) */}
                <div style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '3px 8px', marginLeft: 6,
                  border: '1px solid #cbd5e1', borderRadius: 6,
                  background: '#f8fafc',
                }}>
                  <span style={{ fontSize: 11, color: '#475569', fontWeight: 600 }}>매수</span>
                  <input
                    type="number" min={1} max={999}
                    value={bulkCopies}
                    onChange={(e) => setBulkCopies(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') applyBulkCopies(); }}
                    placeholder="0매"
                    className="no-spin placeholder-faint"
                    style={{
                      width: 48, height: 24, fontSize: 12, textAlign: 'center',
                      border: '1px solid #d1d5db', borderRadius: 3, padding: '0 4px',
                    }}
                  />
                  {(() => {
                    const bulkN = Math.floor(Number(bulkCopies) || 0);
                    const bulkDisabled = cart.length === 0 || bulkN <= 0;
                    return (
                      <button type="button" onClick={applyBulkCopies}
                        disabled={bulkDisabled}
                        style={{
                          ...applyBulkBtnStyle,
                          opacity: bulkDisabled ? 0.5 : 1,
                          cursor: bulkDisabled ? 'not-allowed' : 'pointer',
                        }}
                        title="모든 상품에 동일 매수 적용"
                      >
                        <span style={{ marginRight: 4 }}>⚡</span>일괄 적용
                      </button>
                    );
                  })()}
                </div>

                <div style={{ flex: 1 }} />
                <button type="button" onClick={() => setProductDlgOpen(true)} style={smallBlueBtn}>
                  + 상품 추가
                </button>
              </div>

              {/* 장바구니 그리드 */}
              <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
                {cart.length === 0 ? (
                  <div style={dropHintStyle}>
                    <div style={{ fontSize: 44, marginBottom: 12 }}>👉</div>
                    <button
                      type="button"
                      onClick={() => setProductDlgOpen(true)}
                      style={{
                        padding: '12px 28px', fontSize: 15, fontWeight: 700,
                        background: '#2563eb', color: '#fff', border: 'none',
                        borderRadius: 8, cursor: 'pointer',
                        boxShadow: '0 6px 18px rgba(37, 99, 235, 0.35)',
                        transition: 'transform .1s',
                      }}
                      onMouseDown={(e) => e.currentTarget.style.transform = 'translateY(1px)'}
                      onMouseUp={(e) => e.currentTarget.style.transform = ''}
                      onMouseLeave={(e) => e.currentTarget.style.transform = ''}
                    >
                      + 상품 추가
                    </button>
                    <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 14 }}>
                      먼저 인쇄할 상품을 추가하세요
                    </div>
                  </div>
                ) : (
                  <div>
                    {/* 헤더 */}
                    <div style={cartHeaderStyle}>
                      <div style={{ ...cartCellStyle, width: 60, textAlign: 'center' }}>#</div>
                      <div style={{ ...cartCellStyle, width: 120, textAlign: 'center' }}>매수</div>
                      <div style={{ ...cartCellStyle, flex: 2, minWidth: 180 }}>상품명</div>
                      <div style={{ ...cartCellStyle, width: 130 }}>바코드</div>
                      <div style={{ ...cartCellStyle, width: 90, textAlign: 'right' }}>판매가</div>
                      <div style={{ ...cartCellStyle, width: 100 }}>매장</div>
                      <div style={{ ...cartCellStyle, width: 90 }}>상품코드</div>
                      <div style={{ ...cartCellStyle, width: 42, textAlign: 'center', padding: '2px 4px' }}>
                        <button
                          type="button"
                          onClick={() => setConfirmDlg({
                            show: true,
                            type: 'error',
                            message: '출력할 상품을 모두 비우고 초기화하시겠습니까?',
                            onOk: () => {
                              setConfirmDlg(prev => ({ ...prev, show: false }));
                              clearCart();
                            },
                          })}
                          disabled={cart.length === 0}
                          title="전체 비우기"
                          style={{
                            ...headerClearBtnStyle,
                            opacity: cart.length === 0 ? 0.4 : 1,
                            cursor: cart.length === 0 ? 'not-allowed' : 'pointer',
                          }}
                        >🗑️</button>
                      </div>
                    </div>
                    {/* 행 */}
                    {cart.map((r, idx) => {
                      const isSel = selectedCartIdx === idx;
                      return (
                        <div
                          key={`${r.shop_id}_${r.gd_id}`}
                          onClick={() => setSelectedCartIdx(idx)}
                          style={{
                            ...cartRowStyle,
                            background: isSel ? '#eff6ff' : idx % 2 ? '#fafafa' : '#fff',
                            borderLeft: isSel ? '3px solid #2563eb' : '3px solid transparent',
                          }}
                        >
                          <div style={{ ...cartCellStyle, width: 60, textAlign: 'center', color: '#9ca3af' }}>{idx + 1}</div>
                          <div style={{ ...cartCellStyle, width: 120, textAlign: 'center' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <button type="button" onClick={(e) => { e.stopPropagation(); bumpCopies(idx, -1); }} style={stepperBtn}>−</button>
                              <input
                                type="number" min={1} max={999} value={r._copies || 1}
                                onChange={(e) => updateCopies(idx, e.target.value)}
                                onClick={(e) => e.stopPropagation()}
                                className="no-spin"
                                style={copiesInputStyle}
                              />
                              <button type="button" onClick={(e) => { e.stopPropagation(); bumpCopies(idx, 1); }} style={stepperBtn}>+</button>
                            </div>
                          </div>
                          <div style={{ ...cartCellStyle, flex: 2, minWidth: 180, fontWeight: 500 }}>{r.gd_nm}</div>
                          <div style={{ ...cartCellStyle, width: 130, color: r.gd_barcode ? '#111' : '#d1d5db' }}>
                            {r.gd_barcode || '—'}
                          </div>
                          <div style={{ ...cartCellStyle, width: 90, textAlign: 'right' }}>{fmtW(r.gd_uc)}</div>
                          <div style={{ ...cartCellStyle, width: 100 }}>{r.shop_nm || ''}</div>
                          <div style={{ ...cartCellStyle, width: 90 }}>{r.gd_id}</div>
                          <div style={{ ...cartCellStyle, width: 42, textAlign: 'center' }}>
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); removeRow(idx); }}
                              style={removeBtnStyle} title="제거">✕</button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* 우: 미리보기 + 인쇄 */}
            <aside style={rightPaneStyle}>
              <div style={paneTitleStyle}>3️⃣ 👁️ 미리보기 · 인쇄</div>

              <div style={{
                padding: 14, display: 'flex', flexDirection: 'column',
                alignItems: 'center', gap: 10,
              }}>
                {selectedTemplate && previewData ? (
                  <>
                    <ScaledLabel
                      template={selectedTemplate}
                      data={previewData}
                      extraData={previewExtra}
                      maxWidth={PREVIEW_MAX_WIDTH}
                      borderColor="#9ca3af"
                      shadow
                    />
                    <div style={{ fontSize: 11, color: '#6b7280' }}>
                      {selectedTemplate.width_mm}mm × {selectedTemplate.height_mm}mm
                      {labelScale(selectedTemplate.width_mm, PREVIEW_MAX_WIDTH) < 1 && (
                        <span style={{ color: '#9ca3af' }}>
                          {' '}· {Math.round(labelScale(selectedTemplate.width_mm, PREVIEW_MAX_WIDTH) * 100)}% 축소
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: '#9ca3af' }}>
                      {selectedCartIdx >= 0 ? `${selectedCartIdx + 1}번째 상품 기준` : '첫 번째 상품 기준'}
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: 12, color: '#9ca3af', padding: 30 }}>
                    {cart.length === 0 ? '상품을 추가하세요' : '템플릿을 선택하세요'}
                  </div>
                )}
              </div>

              {/* 미리보기 하단 주의 메시지 */}
              <div style={{ padding: '0 14px', marginBottom: 10 }}>
                <div style={{
                  background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 6,
                  padding: '8px 10px', fontSize: 11, color: '#92400e', lineHeight: 1.5,
                  display: 'flex', alignItems: 'flex-start', gap: 6,
                }}>
                  <span style={{ fontSize: 13, lineHeight: 1.2 }}>⚠️</span>
                  <span>
                    템플릿 사이즈와 <b>프린터 드라이버의 용지 사이즈</b>는 반드시
                    <b> 수동으로 일치</b>시켜야 합니다.
                  </span>
                </div>
              </div>

              <div style={{ padding: '0 14px', marginTop: 'auto' }}>
                <div style={{
                  background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 6,
                  padding: '8px 10px', fontSize: 11, color: '#6b7280', lineHeight: 1.5,
                  marginBottom: 10,
                }}>
                  Windows 기본 프린터가 사용됩니다.<br />
                  브라우저 인쇄 다이얼로그에서 변경 가능합니다.
                </div>

                <div style={{ display: 'flex', gap: 6, fontSize: 12, marginBottom: 10 }}>
                  <div style={{ flex: 1, textAlign: 'center', padding: 8, background: '#eff6ff', borderRadius: 6 }}>
                    <div style={{ color: '#1d4ed8', fontWeight: 700, fontSize: 18 }}>{numFmt(totalLabels)}</div>
                    <div style={{ color: '#6b7280', fontSize: 10, marginTop: 2 }}>총 장수</div>
                  </div>
                  <div style={{ flex: 1, textAlign: 'center', padding: 8, background: '#f0fdf4', borderRadius: 6 }}>
                    <div style={{ color: '#15803d', fontWeight: 700, fontSize: 18 }}>{cart.length}</div>
                    <div style={{ color: '#6b7280', fontSize: 10, marginTop: 2 }}>상품 수</div>
                  </div>
                </div>

                <button
                  type="button" onClick={handlePrint} disabled={printing || cart.length === 0}
                  style={{
                    ...printBigBtn,
                    opacity: (printing || cart.length === 0) ? 0.5 : 1,
                    cursor: (printing || cart.length === 0) ? 'not-allowed' : 'pointer',
                  }}
                >
                  {printing ? '인쇄 중…' : '🖨️ 인쇄'}
                </button>
              </div>
            </aside>
          </div>

          {/* 상품 조회 팝업 (비모달) */}
          <ProductSelectDialog
            show={productDlgOpen}
            h_id={filters.h_id}
            s_id={filters.s_id}
            shop_id={filters.shop_id}
            onAdd={(row) => addToCart([row])}
            onAddMany={(rows) => addToCart(rows)}
            onClose={() => setProductDlgOpen(false)}
          />
        </>
      )}

      {activeTab === 'designer' && (
        <LabelDesigner
          ref={designerRef}
          h_id={filters.h_id}
          s_id={filters.s_id}
          b_id={filters.b_id}
          shop_id={filters.shop_id || 'ALL'}
        />
      )}

      {activeTab === 'barcode_rule' && (
        <BarcodeRuleEditor
          ref={barcodeRuleRef}
          h_id={filters.h_id}
          s_id={filters.s_id}
          b_id={filters.b_id}
          shop_id={filters.shop_id || 'ALL'}
        />
      )}

      {activeTab === 'scale_env' && (
        <ScaleBarcodeEditor
          ref={scaleEnvRef}
          h_id={filters.h_id}
          s_id={filters.s_id}
          b_id={filters.b_id}
          shop_id={filters.shop_id || 'ALL'}
        />
      )}

      <LoadingOverlay show={printing || loadingTpl} />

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
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
};

/* ── 스타일 ── */
const leftPaneStyle = {
  width: 280, minWidth: 280, display: 'flex', flexDirection: 'column',
  background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8,
  margin: '8px 0 8px 8px',
  overflow: 'hidden',
  overflowY: 'auto',
};
const rightPaneStyle = {
  width: 320, minWidth: 320, display: 'flex', flexDirection: 'column',
  background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8,
  margin: '8px 8px 8px 0',
  paddingBottom: 14,
  overflow: 'hidden',
};
const paneTitleStyle = {
  padding: '10px 14px', fontSize: 13, fontWeight: 700,
  color: '#111', borderBottom: '1px solid #e5e7eb', background: '#fafafa',
};
const paneHeaderRowStyle = {
  display: 'flex', alignItems: 'center', gap: 8,
  padding: '8px 14px',
  borderBottom: '1px solid #e5e7eb', background: '#fafafa',
};
const tplSelectStyle = {
  flex: 1, minWidth: 0,
  height: 26, fontSize: 12, border: '1px solid #c0c0c0', borderRadius: 3,
  padding: '0 6px', background: '#fff',
};
const reqFieldStyle = {
  fontSize: 12, color: '#111', padding: '2px 0',
};
const smallBlueBtn = {
  height: 24, padding: '0 10px', fontSize: 11, fontWeight: 600,
  border: 'none', background: '#2563eb', color: '#fff',
  borderRadius: 3, cursor: 'pointer',
};
const headerClearBtnStyle = {
  width: 26, height: 22, padding: 0, fontSize: 12,
  border: '1px solid #d1d5db', background: '#fff',
  borderRadius: 3, lineHeight: '20px',
};
const applyBulkBtnStyle = {
  display: 'inline-flex', alignItems: 'center',
  height: 24, padding: '0 10px', fontSize: 11, fontWeight: 700,
  border: '1px solid #93c5fd',
  background: 'linear-gradient(to bottom, #eff6ff, #dbeafe)',
  color: '#1d4ed8',
  borderRadius: 3,
  boxShadow: '0 1px 2px rgba(37, 99, 235, 0.08)',
  transition: 'filter .12s',
};
const dropHintStyle = {
  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
  height: '100%', minHeight: 200, color: '#9ca3af', textAlign: 'center', padding: 20,
};
const CART_MIN_WIDTH = 820; // 60+120+180(min)+130+90+100+90+42 + 여유
const cartHeaderStyle = {
  display: 'flex', background: '#f3f4f6', borderBottom: '1px solid #d1d5db',
  fontSize: 12, fontWeight: 700, color: '#374151',
  position: 'sticky', top: 0, zIndex: 1,
  minWidth: CART_MIN_WIDTH,
};
const cartRowStyle = {
  display: 'flex', fontSize: 12, borderBottom: '1px solid #f3f4f6', cursor: 'pointer',
  minWidth: CART_MIN_WIDTH,
};
const cartCellStyle = {
  padding: '6px 8px',
  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
};
const stepperBtn = {
  width: 22, height: 22, padding: 0, fontSize: 13, lineHeight: '20px',
  border: '1px solid #d1d5db', background: '#fff', color: '#374151',
  borderRadius: 3, cursor: 'pointer',
};
const copiesInputStyle = {
  width: 44, height: 22, fontSize: 12, textAlign: 'center',
  border: '1px solid #d1d5db', borderRadius: 3, padding: '0 4px',
};
const removeBtnStyle = {
  width: 22, height: 22, padding: 0, fontSize: 12, fontWeight: 700,
  border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626',
  borderRadius: 11, cursor: 'pointer', lineHeight: '18px',
};
const printBigBtn = {
  width: '100%', padding: '12px', fontSize: 14, fontWeight: 800,
  background: '#2563eb', color: '#fff', border: 'none', borderRadius: 8,
};
const fontSizeRowStyle = {
  display: 'flex', alignItems: 'center', gap: 6, fontSize: 12,
};
const fontSizeLabelStyle = {
  width: 50, color: '#374151', fontWeight: 500,
};
const fontSizeInputStyle = {
  width: 56, height: 24, fontSize: 12, textAlign: 'center',
  border: '1px solid #d1d5db', borderRadius: 3, padding: '0 4px',
};
const fontSizeUnitStyle = {
  fontSize: 11, color: '#6b7280',
};

export default LabelPrint;
