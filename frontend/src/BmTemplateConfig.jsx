/**
 * BmTemplateConfig - 배달영수증 템플릿 설정
 * 좌측: 템플릿 목록
 * 우측: 탭 (기본정보 / 파싱규칙 / 테스트)
 * - 테스트: 매장 CubeStation 이 [webCC 전송]으로 올린 영수증 원문(BM_TEMPLATE_SAMPLE)을
 *   저장 전 편집 내용으로 파싱 (저장된 다른 템플릿과 함께 매장과 같은 순서로 매칭)
 * - h_id, s_id, shop_id 없음 (CUBE_ACCDT 공통)
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import ToggleSwitch from './ToggleSwitch';
import './ToggleSwitch.css';
import InfoTip from './InfoTip';
import { useAbort } from './fetchUtils';
import { numFmt } from './formatUtils';
import './BmTemplateConfig.css';

const MENU_ID = 'm_delivery_templete';

/* ── 추출유형 옵션 ── */
const EXTRACT_TYPES = [
  { value: 'SAME_LINE', label: '같은 줄' },
  { value: 'BETWEEN',   label: '범위 (시작~끝)' },
];

/* ── 좌측 그리드 컬럼 ── */
const LIST_COLUMNS = [
  { key: 'tpl_nm',   label: '템플릿명', width: 100 },
  { key: 'ib_bm_st', label: '플랫폼',   width: 60 },
];

/* ── 예약 필드 정의 ── */
const RESERVED_FIELDS = [
  { field_id: 'ORDER_NO',   field_nm: '주문번호' },
  { field_id: 'SHOP_NM',    field_nm: '가게명' },
  { field_id: 'ORDER_DT',   field_nm: '주문일시' },
  { field_id: 'PAY_TYPE',   field_nm: '결제방법' },
  { field_id: 'TOTAL_AMT',  field_nm: '합계금액' },
  { field_id: 'ADDR',       field_nm: '배달주소' },
  { field_id: 'TEL',        field_nm: '연락처' },
  { field_id: 'ITEMS_AREA', field_nm: '상품영역' },
  { field_id: 'MEMO',       field_nm: '요청사항' },
];

function buildRules(dbRules, uidRef) {
  const ruleMap = {};
  (dbRules || []).forEach(r => { ruleMap[r.field_id] = r; });
  return RESERVED_FIELDS.map(f => ({
    field_id: f.field_id,
    field_nm: f.field_nm,
    skip_keywords: '',
    extract_type: 'SAME_LINE',
    start_marker: '',
    end_marker: '',
    option_json: {},
    sort_no: 0,
    ...ruleMap[f.field_id],
    _uid: ++uidRef.current,
  }));
}

/* ── 규칙 그리드 컬럼 ── */
const RULE_COLUMNS = [
  { key: 'field_nm',      label: '필드명',     width: 80 },
  { key: 'extract_type',  label: '추출유형',   width: 110, editable: true, type: 'select',
    options: EXTRACT_TYPES.map(t => ({ value: t.value, label: t.label })) },
  { key: 'start_marker',  label: '시작마커',   width: 130, editable: true },
  { key: 'end_marker',    label: '끝마커',     width: 130, editable: true },
  { key: 'skip_keywords', label: '스킵키워드', width: 100, editable: true },
  { key: 'field_id',      label: '필드ID',     width: 80 },
];

/* ── 탭 정의 ── */
const TABS = [
  { key: 'basic', label: '기본정보' },
  { key: 'rules', label: '파싱규칙' },
  { key: 'test',  label: '테스트' },
];

/* ── 테스트 탭: 매장 전송 샘플 목록 컬럼 ── */
const SAMPLE_COLUMNS = [
  { key: 'sample_no', label: '번호',     width: 50, type: 'num', noSum: true },
  { key: 'cret_dt',   label: '전송일시', width: 110, dateFmt: 'YYYY-MM-DD HH:mm' },
  { key: 'shop_nm',   label: '매장',     width: 120 },
];

/* ── 신규 템플릿 기본값 ── */
const NEW_TPL = {
  tpl_id: '', tpl_nm: '', ib_bm_st: '', detect_priority: 10,
  detect_keywords: [], detect_skip_keywords: [], item_option_json: {},
  live_yn: 'Y', rules: [],
};

/* ── 저장/테스트 공용 payload — 테스트는 "저장하면 매장에 내려갈 내용" 그대로 파싱해야 하므로 같은 함수 사용 ── */
function buildPayload(editData, rules) {
  return {
    tpl_id: editData._new ? '' : editData.tpl_id,
    tpl_nm: editData.tpl_nm,
    ib_bm_st: editData.ib_bm_st,
    detect_keywords: editData.detect_keywords || [],
    detect_skip_keywords: editData.detect_skip_keywords || [],
    detect_priority: editData.detect_priority || 10,
    item_option_json: editData.item_option_json || {},
    live_yn: editData.live_yn || 'Y',
    rules: rules.map(r => ({
      field_id: r.field_id,
      field_nm: r.field_nm,
      skip_keywords: r.skip_keywords || '',
      extract_type: r.extract_type || 'SAME_LINE',
      start_marker: r.start_marker || '',
      end_marker: r.end_marker || '',
      option_json: r.option_json || {},
      sort_no: r.sort_no || 0,
    })),
  };
}

// eslint-disable-next-line react/prop-types
export default function BmTemplateConfig({ user, onClose }) {
  const { apiFetch } = useAbort();
  const uidRef = useRef(0);
  const ruleUidRef = useRef(0);

  /* ── 다이얼로그 상태 ── */
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  /* ── 상태 ── */
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [editData, setEditData] = useState({});
  const [rules, setRules] = useState([]);
  const [activeTab, setActiveTab] = useState('basic');
  const dirty = useRef(false);

  /* ── 키워드 입력용 ── */
  const [kwInput, setKwInput] = useState('');
  const [skipKwInput, setSkipKwInput] = useState('');

  /* ── 템플릿 목록 조회 ── */
  const doSearch = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiFetch('/api/bm-template/list');
      if (!result) return;
      const rows = (result || []).map(r => ({ ...r, _uid: ++uidRef.current }));
      setTemplates(rows);
      if (rows.length > 0) {
        const kept = rows.find(r => r.tpl_id === selectedId);
        if (kept) {
          loadDetail(kept.tpl_id);
        } else {
          loadDetail(rows[0].tpl_id);
        }
      } else {
        setSelectedId(null);
        setEditData({});
        setRules([]);
      }
      dirty.current = false;
    } catch (e) {
      showMsg(`조회 오류: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 템플릿 상세 로드 ── */
  const loadDetail = useCallback(async (tplId) => {
    if (!tplId) return;
    try {
      const detail = await apiFetch('/api/bm-template/detail', { tpl_id: tplId });
      if (!detail) return;
      setSelectedId(tplId);
      setEditData({
        ...detail,
        detect_keywords: detail.detect_keywords || [],
        detect_skip_keywords: detail.detect_skip_keywords || [],
        item_option_json: detail.item_option_json || {},
      });
      setRules(buildRules(detail.rules, ruleUidRef));
      setKwInput('');
      setSkipKwInput('');
      dirty.current = false;
    } catch (e) {
      showMsg(`상세 조회 오류: ${e.message}`, 'error');
    }
  }, [apiFetch]);

  /* ── 초기 로드 ── */
  useEffect(() => { doSearch(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 행 클릭 ── */
  const handleRowClick = useCallback((row) => {
    if (row.tpl_id === selectedId && !row._new) return;
    if (row._new) {
      setSelectedId(row._uid);
      setEditData({ ...row });
      setRules(buildRules([], ruleUidRef));
      dirty.current = false;
    } else {
      loadDetail(row.tpl_id);
    }
  }, [selectedId, loadDetail]);

  /* ── 필드 변경 ── */
  const handleChange = useCallback((key, value) => {
    setEditData(prev => ({ ...prev, [key]: value }));
    dirty.current = true;
  }, []);

  /* ── 상품 파싱 옵션 변경 ── */
  const handleItemOpt = useCallback((key, value) => {
    handleChange('item_option_json', {
      ...editData.item_option_json,
      [key]: value,
    });
  }, [editData.item_option_json, handleChange]);

  /* ── 신규 추가 ── */
  const handleAdd = useCallback(() => {
    const uid = ++uidRef.current;
    const newRow = { ...NEW_TPL, _uid: uid, _new: true, _dirty: true };
    setTemplates(prev => [...prev, newRow]);
    setSelectedId(uid);
    setEditData({ ...newRow });
    setRules(buildRules([], ruleUidRef));
    setActiveTab('basic');
    dirty.current = true;
  }, []);

  /* ── 저장 ── */
  const doSave = useCallback(async () => {
    if (!selectedId) {
      showMsg('저장할 템플릿을 선택하세요.', 'warning');
      return;
    }
    if (!editData.tpl_nm || !editData.tpl_nm.trim()) {
      showMsg('템플릿 명칭을 입력하세요.', 'warning');
      return;
    }
    if (!editData.ib_bm_st || !editData.ib_bm_st.trim()) {
      showMsg('플랫폼코드를 입력하세요.', 'warning');
      return;
    }

    // 추가옵션/세트구성 접두사 중복 체크
    const iopts = editData.item_option_json || {};
    const toArr = (v, def) => {
      const raw = v !== undefined && v !== null ? v : def;
      return (Array.isArray(raw) ? raw : String(raw).split(',')).map(s => s.trim()).filter(Boolean);
    };
    const optPrefixes = toArr(iopts.option_prefix, '+');
    const setPrefixes = toArr(iopts.set_prefix, '└, ㄴ, -');
    const dupPrefix = optPrefixes.find(p => setPrefixes.includes(p));
    if (dupPrefix) {
      showMsg(`접두사 "${dupPrefix}"가 추가옵션과 세트구성에 모두 등록되어 있습니다.\n한쪽에서만 사용해주세요.`, 'warning');
      return;
    }

    setLoading('저장 중입니다. 잠시만 기다려주세요...');
    try {
      const payload = buildPayload(editData, rules);
      const result = await apiFetch('/api/bm-template/save', null, { method: 'POST', body: JSON.stringify(payload) });
      if (!result) return;
      showMsg('저장되었습니다.', 'success');
      dirty.current = false;
      const savedId = result.tpl_id || editData.tpl_id;
      setSelectedId(savedId);
      doSearch();
    } catch (e) {
      showMsg(`저장 오류: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, editData, rules, selectedId, doSearch]);

  /* ── 삭제 ── */
  const handleDelete = useCallback(async () => {
    if (!selectedId) {
      showMsg('삭제할 템플릿을 선택하세요.', 'warning');
      return;
    }
    const target = templates.find(r => r._new ? r._uid === selectedId : r.tpl_id === selectedId);
    if (!target) return;

    if (target._new) {
      setTemplates(prev => prev.filter(r => r._uid !== target._uid));
      setSelectedId(null);
      setEditData({});
      setRules([]);
      return;
    }

    setConfirmDlg({
      show: true,
      type: 'error',
      message: `"${target.tpl_nm}" 템플릿을 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          await apiFetch('/api/bm-template/delete', null, { method: 'POST', body: JSON.stringify({ tpl_id: target.tpl_id }) });
          showMsg('삭제되었습니다.', 'success');
          setSelectedId(null);
          doSearch();
        } catch (e) {
          showMsg(`삭제 오류: ${e.message}`, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [apiFetch, templates, selectedId, doSearch]);

  /* ── PageToolbar 버튼 ── */
  const handleButton = useCallback((action) => {
    if (action === 'new')    handleAdd();
    if (action === 'search') doSearch();
    if (action === 'delete') handleDelete();
    if (action === 'save')   doSave();
    if (action === 'close')  onClose?.();
  }, [handleAdd, doSearch, handleDelete, doSave, onClose]);

  /* ── 키워드 관리 ── */
  const addKeyword = useCallback(() => {
    const kw = kwInput.trim();
    if (!kw) return;
    const current = editData.detect_keywords || [];
    if (current.includes(kw)) { showMsg('이미 등록된 키워드입니다.', 'warning'); return; }
    handleChange('detect_keywords', [...current, kw]);
    setKwInput('');
  }, [kwInput, editData.detect_keywords, handleChange]);

  const removeKeyword = useCallback((idx) => {
    const current = [...(editData.detect_keywords || [])];
    current.splice(idx, 1);
    handleChange('detect_keywords', current);
  }, [editData.detect_keywords, handleChange]);

  const addSkipKeyword = useCallback(() => {
    const kw = skipKwInput.trim();
    if (!kw) return;
    const current = editData.detect_skip_keywords || [];
    if (current.includes(kw)) { showMsg('이미 등록된 스킵 키워드입니다.', 'warning'); return; }
    handleChange('detect_skip_keywords', [...current, kw]);
    setSkipKwInput('');
  }, [skipKwInput, editData.detect_skip_keywords, handleChange]);

  const removeSkipKeyword = useCallback((idx) => {
    const current = [...(editData.detect_skip_keywords || [])];
    current.splice(idx, 1);
    handleChange('detect_skip_keywords', current);
  }, [editData.detect_skip_keywords, handleChange]);

  /* ── 규칙 셀 변경 ── */
  const ruleFilteredRef = useRef([]);
  ruleFilteredRef.current = rules;

  const handleRuleCellChange = useCallback((rowIdx, key, value) => {
    const target = ruleFilteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setRules(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
    dirty.current = true;
  }, []);

  /* ══════════════════════════════════════
     테스트 탭 — 매장 전송 샘플 × 편집 중 템플릿
     ══════════════════════════════════════ */
  const [samples, setSamples] = useState([]);
  const [samplesLoaded, setSamplesLoaded] = useState(false);
  const [selectedSampleNo, setSelectedSampleNo] = useState(null);
  const [sampleInfo, setSampleInfo] = useState(null);   // 선택 샘플 (매장·영업일·실패사유)
  const [cleanedText, setCleanedText] = useState('');
  const [parseResult, setParseResult] = useState(null);
  const [resultOpen, setResultOpen] = useState(true);
  const [cleanOpen, setCleanOpen] = useState(true);

  const loadSamples = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiFetch('/api/bm-template/samples');
      if (!result) return;
      setSamples((result || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      setSamplesLoaded(true);
    } catch (e) {
      showMsg(`샘플 조회 오류: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  /* 테스트 탭 첫 진입 시 1회만 자동 조회 (이후는 [샘플 조회] 버튼) */
  useEffect(() => {
    if (activeTab === 'test' && !samplesLoaded) loadSamples();
  }, [activeTab, samplesLoaded, loadSamples]);

  /* 템플릿을 바꾸면 이전 템플릿으로 얻은 결과는 지운다 (샘플 선택은 유지) */
  useEffect(() => { setParseResult(null); }, [selectedId]);

  const loadSample = useCallback(async (sampleNo) => {
    setSelectedSampleNo(sampleNo);
    // 이전 샘플의 결과가 남아 있으면 다른 샘플을 골라도 화면이 안 바뀐 것처럼 보인다
    setParseResult(null);
    try {
      const result = await apiFetch('/api/bm-template/sample', { sample_no: sampleNo });
      if (!result) return;
      setSampleInfo(result);
      setCleanedText(result.cleaned_text || '');
    } catch (e) {
      showMsg(`원문 조회 오류: ${e.message}`, 'error');
    }
  }, [apiFetch]);

  const doTestParse = useCallback(async () => {
    if (!selectedSampleNo) {
      showMsg('테스트할 샘플을 선택하세요.', 'warning');
      return;
    }
    setLoading(true);
    try {
      const body = { sample_no: selectedSampleNo, template: buildPayload(editData, rules) };
      const result = await apiFetch('/api/bm-template/test-parse', null, { method: 'POST', body: JSON.stringify(body) });
      if (!result) return;
      setParseResult(result);
      setResultOpen(true);
    } catch (e) {
      showMsg(`파싱 오류: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, selectedSampleNo, editData, rules]);

  const doBatchTest = useCallback(async () => {
    setLoading(true);
    try {
      const body = { template: buildPayload(editData, rules), limit: 50 };
      const result = await apiFetch('/api/bm-template/batch-test', null, { method: 'POST', body: JSON.stringify(body) });
      if (!result) return;
      setParseResult(result);
      setResultOpen(true);
    } catch (e) {
      showMsg(`일괄 테스트 오류: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, editData, rules]);

  const doDeleteSample = useCallback(() => {
    if (!selectedSampleNo) {
      showMsg('삭제할 샘플을 선택하세요.', 'warning');
      return;
    }
    const target = selectedSampleNo;
    setConfirmDlg({
      show: true,
      type: 'error',
      message: `샘플 #${target} 원문을 삭제하시겠습니까?\n(고객 주소·전화번호가 포함된 원문으로, 삭제하면 되돌릴 수 없습니다)`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch('/api/bm-template/sample/delete', null, { method: 'POST', body: JSON.stringify({ sample_no: target }) });
          if (!result) return;
          setSamples(prev => prev.filter(r => r.sample_no !== target));
          setSelectedSampleNo(null);
          setSampleInfo(null);
          setCleanedText('');
          setParseResult(null);
          showMsg('삭제되었습니다.', 'success');
        } catch (e) {
          showMsg(`삭제 오류: ${e.message}`, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [apiFetch, selectedSampleNo]);

  /* ── 폼 입력 헬퍼 ── */
  const renderInput = (key, label, opts = {}) => (
    <div className={`bmt-form-group ${opts.full ? 'full' : ''}`}>
      <label className="bmt-form-label">
        {label}
        {opts.tip && <InfoTip text={opts.tip} />}
      </label>
      <input
        type={opts.type || 'text'}
        className="bmt-form-input"
        value={editData[key] ?? ''}
        onChange={e => handleChange(key, opts.type === 'number' ? Number(e.target.value) : e.target.value)}
        readOnly={opts.readOnly}
        style={opts.readOnly ? { background: '#f1f5f9', color: '#94a3b8' } : undefined}
      />
    </div>
  );

  /* ══════════════════════════════════════
     기본정보 탭
     ══════════════════════════════════════ */
  const renderBasicTab = () => (
    <div className="bmt-form-area">
      {/* 기본 정보 */}
      <div className="bmt-section">
        <div className="bmt-section-title">기본 정보</div>
        <div className="bmt-section-body">
          <div className="bmt-form-grid col-2">
            {renderInput('tpl_nm', '템플릿 명칭', { tip: '[템플릿 명칭]\n이 템플릿을 구분하기 위한 이름입니다.\n예) 배민 배달, 배민 포장, 쿠팡이츠, 요기요' })}
            {renderInput('ib_bm_st', '플랫폼코드', { tip: '[플랫폼코드]\n매출 반영 시 사용되는 플랫폼 구분 코드입니다.\n\n**B_OTD_FCT** (플랫폼명)에는 _ 앞 부분만 저장됩니다.\n예) BAEMIN_PKG → B_OTD_FCT = {#4ade80}BAEMIN{/}\n예) COUPANG → B_OTD_FCT = {#4ade80}COUPANG{/}\n\n같은 배달사의 배달/포장을 구분할 때 _ 뒤에 구분자를 붙이세요.\n• **BAEMIN** — 배달의민족 배달\n• **BAEMIN_PKG** — 배달의민족 포장\n• **COUPANG** — 쿠팡이츠\n• **YOGIYO** — 요기요' })}
          </div>
          <div className="bmt-form-grid col-2" style={{ marginTop: 12 }}>
            {renderInput('detect_priority', '우선순위', { type: 'number', tip: '[우선순위]\n여러 템플릿이 매칭될 경우 **숫자가 낮은** 템플릿이 선택됩니다.\n{#fbbf24}같은 우선순위면 먼저 매칭된 템플릿이 사용됩니다.{/}' })}
            <div className="bmt-form-group">
              <label className="bmt-form-label">사용여부</label>
              <ToggleSwitch
                checked={editData.live_yn === 'Y'}
                onChange={v => handleChange('live_yn', v ? 'Y' : 'N')}
              />
            </div>
          </div>
        </div>
      </div>

      {/* 감지 키워드 */}
      <div className="bmt-section">
        <div className="bmt-section-title">
          감지 키워드
          <InfoTip text={`[감지 키워드]\n배달 영수증이 수신되면, 영수증 **앞 300자**에서 등록된 키워드를 검색합니다.\n\n키워드 중 **하나라도 포함**되면 이 템플릿이 매칭됩니다. ({#4ade80}OR 조건{/})\n\n같은 배달사라도 영수증에 표기되는 이름이 다를 수 있으므로, 가능한 표기를 모두 등록하세요.\n예) "배달의민족", "배민", "BAEMIN"\n\n**여러 템플릿이 매칭**될 경우 **우선순위** 숫자가 낮은 템플릿이 선택됩니다.\n\n{#fbbf24}배달과 포장을 구분하려면?{/}\n감지 키워드는 같게 두고, **스킵 키워드**로 제외 조건을 설정하세요.\n예) 배민 배달: 감지 "배달의민족" / 스킵 "포장"\n    배민 포장: 감지 "배달의민족" + 감지 "포장"`} />
        </div>
        <div className="bmt-section-body">
          <div className="bmt-tip">영수증 앞 300자에서 아래 키워드 중 하나라도 포함되면 이 템플릿이 매칭됩니다. (OR 조건)</div>
          <div className="bmt-kw-list">
            {(editData.detect_keywords || []).map((kw, idx) => (
              <span key={idx} className="bmt-kw-tag">
                {kw}
                <button type="button" className="bmt-kw-remove" onClick={() => removeKeyword(idx)}>&times;</button>
              </span>
            ))}
          </div>
          <div className="bmt-kw-add-row">
            <input
              type="text"
              className="bmt-form-input"
              style={{ flex: 1 }}
              placeholder="키워드 입력 후 추가"
              value={kwInput}
              onChange={e => setKwInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addKeyword(); } }}
            />
            <button type="button" className="bmt-btn primary" onClick={addKeyword}>추가</button>
          </div>

          <div style={{ borderTop: '1px solid #e2e8f0', margin: '12px 0 8px' }} />

          <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 6 }}>
            <span className="bmt-form-label" style={{ margin: 0, fontWeight: 700 }}>스킵 키워드</span>
            <InfoTip text={`[감지 스킵 키워드]\n이 키워드가 영수증 앞 300자에 **하나라도 포함**되면, 이 템플릿은 **매칭에서 제외**됩니다.\n스킵 키워드가 감지 키워드보다 **먼저** 검사됩니다.\n\n{#60a5fa}[활용 예시]{/}\n**배달/포장 구분:**\n• 배민 배달: 감지 "배달의민족" / 스킵 {#f87171}"포장"{/}\n• 배민 포장: 감지 "배달의민족", "포장"\n\n**특정 영수증 제외:**\n• 스킵 "테스트", "취소"`} />
          </div>
          <div className="bmt-kw-list">
            {(editData.detect_skip_keywords || []).map((kw, idx) => (
              <span key={idx} className="bmt-kw-tag skip">
                {kw}
                <button type="button" className="bmt-kw-remove" onClick={() => removeSkipKeyword(idx)}>&times;</button>
              </span>
            ))}
          </div>
          <div className="bmt-kw-add-row">
            <input
              type="text"
              className="bmt-form-input"
              style={{ flex: 1 }}
              placeholder="스킵 키워드 입력 후 추가"
              value={skipKwInput}
              onChange={e => setSkipKwInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addSkipKeyword(); } }}
            />
            <button type="button" className="bmt-btn primary" onClick={addSkipKeyword}>추가</button>
          </div>
        </div>
      </div>

      {/* 상품 파싱 옵션 */}
      <div className="bmt-section">
        <div className="bmt-section-title">상품 파싱 옵션</div>
        <div className="bmt-section-body">
          <div className="bmt-form-grid col-2">
            <div className="bmt-form-group">
              <label className="bmt-form-label">
                컬럼 순서
                <InfoTip text={`[컬럼 순서]\n배달 영수증에서 상품 한 줄의 **컬럼 배치 순서**를 지정합니다.\n\n• **상품명/수량/금액** — 가장 일반적\n• **수량/상품명/금액** — 일부 배달앱\n• **상품명/금액/수량**\n• **상품명/금액** — 수량이 없는 경우\n\n실제 영수증 텍스트를 보고 맞는 순서를 선택하세요.`} />
              </label>
              <select
                className="bmt-form-select"
                value={editData.item_option_json?.col_order ?? 'name,qty,amt'}
                onChange={e => handleItemOpt('col_order', e.target.value)}
              >
                <option value="name,qty,amt">상품명 / 수량 / 금액</option>
                <option value="qty,name,amt">수량 / 상품명 / 금액</option>
                <option value="name,amt,qty">상품명 / 금액 / 수량</option>
                <option value="name,amt">상품명 / 금액 (수량 없음)</option>
              </select>
            </div>
            <div className="bmt-form-group">
              <label className="bmt-form-label">
                최소 공백 수
                <InfoTip text={`[최소 공백 수]\n상품명, 수량, 금액을 **구분하는 기준 공백 수**입니다.\n\n• **2** (기본) — 공백 2개 이상이면 컬럼 구분\n• **3** — 공백 3개 이상이어야 구분\n\n상품명 안에 공백이 포함된 경우(예: "새우 버거") 이 값을 **3 이상**으로 올려야 상품명이 잘리지 않습니다.\n\n{#fbbf24}값이 너무 크면 컬럼 구분이 안 되고, 너무 작으면 상품명이 분리됩니다.{/}`} />
              </label>
              <input
                type="number"
                className="bmt-form-input"
                value={editData.item_option_json?.min_spaces ?? 2}
                onChange={e => handleItemOpt('min_spaces', Number(e.target.value))}
              />
            </div>
          </div>
          <div className="bmt-form-grid col-2" style={{ marginTop: 12 }}>
            <div className="bmt-form-group">
              <label className="bmt-form-label">
                수량 접두사
                <InfoTip text={`[수량 접두사]\n일부 배달앱은 수량을 **상품명 앞에 접두사**로 표기합니다.\n\n예) 접두사를 **x** 로 설정하면:\n  "2x 불고기버거  7,500" → 수량 2, 상품명 불고기버거\n\n일반적인 형식에서는 **비워두세요**.`} />
              </label>
              <input
                type="text"
                className="bmt-form-input"
                value={editData.item_option_json?.qty_prefix ?? ''}
                onChange={e => handleItemOpt('qty_prefix', e.target.value)}
                placeholder="비워두면 기본 패턴"
              />
            </div>
            <div className="bmt-form-group">
              <label className="bmt-form-label">
                커스텀 라인 패턴
                <InfoTip text={`[커스텀 라인 패턴]\n기본 파싱 규칙으로 안 되는 **특수한 영수증 형식**일 때 직접 정규식을 작성합니다.\n\n**일반적으로는 비워두세요.**\n\n{#f87171}정규식에 익숙하지 않다면 이 필드는 사용하지 마세요.{/}`} />
              </label>
              <input
                type="text"
                className="bmt-form-input"
                value={editData.item_option_json?.line_pattern ?? ''}
                onChange={e => handleItemOpt('line_pattern', e.target.value)}
                placeholder="비워두면 기본 패턴"
              />
            </div>
          </div>

          <div style={{ borderTop: '1px solid #e2e8f0', margin: '16px 0' }} />

          <div className="bmt-form-grid col-2">
            <div className="bmt-form-group">
              <label className="bmt-form-label">
                추가옵션 접두사
                <InfoTip text={`[추가옵션 접두사]\n고객이 **추가 선택한 토핑/옵션**을 구분하는 접두사입니다.\n쉼표로 여러 접두사 등록 가능. 예) **+, [추가]**\n\n{#fbbf24}세트구성과 혼동 주의{/}\n• 추가옵션: 고객이 **추가한** 항목\n• 세트구성: 세트메뉴에 **기본 포함**된 항목`} />
              </label>
              <input
                type="text"
                className="bmt-form-input"
                value={Array.isArray(editData.item_option_json?.option_prefix)
                  ? editData.item_option_json.option_prefix.join(', ')
                  : (editData.item_option_json?.option_prefix ?? '+')}
                onChange={e => handleItemOpt('option_prefix', e.target.value)}
                placeholder="+ (기본)"
              />
            </div>
            <div className="bmt-form-group">
              <label className="bmt-form-label">
                세트구성 접두사
                <InfoTip text={`[세트구성상품 접두사]\n배달사별 표기 예시:\n• 배민: {#60a5fa}└{/}\n• 쿠팡이츠: 들여쓰기만 (→ **들여쓰기 → 세트구성** 옵션)\n• 요기요: {#60a5fa}-{/} 또는 {#60a5fa}ㄴ{/}\n\n쉼표로 여러 접두사를 등록할 수 있습니다.`} />
              </label>
              <input
                type="text"
                className="bmt-form-input"
                value={Array.isArray(editData.item_option_json?.set_prefix)
                  ? editData.item_option_json.set_prefix.join(', ')
                  : (editData.item_option_json?.set_prefix ?? '└, ㄴ, -')}
                onChange={e => handleItemOpt('set_prefix', e.target.value)}
                placeholder="└, ㄴ, - (기본)"
              />
            </div>
          </div>

          <div className="bmt-form-grid col-4" style={{ marginTop: 12 }}>
            <div className="bmt-form-group">
              <label className="bmt-form-label">
                옵션 금액 표기
                <InfoTip text={`[추가옵션 금액 표기]\n**ON** (기본) — 추가옵션 행에서 금액 파싱\n**OFF** — 이름만 파싱, 금액 0`} />
              </label>
              <ToggleSwitch
                checked={editData.item_option_json?.opt_has_amt ?? true}
                onChange={v => handleItemOpt('opt_has_amt', v)}
              />
            </div>
            <div className="bmt-form-group">
              <label className="bmt-form-label">
                옵션 합계 포함
                <InfoTip text={`[추가옵션 금액을 합계에 포함]\n**ON** (기본) — 옵션 금액이 상품 단가에 합산\n**OFF** — 옵션 금액은 표시만, 단가에 미포함\n{#fbbf24}"옵션 금액 표기"가 ON일 때만 동작{/}`} />
              </label>
              <ToggleSwitch
                checked={editData.item_option_json?.opt_amt_include ?? true}
                onChange={v => handleItemOpt('opt_amt_include', v)}
                disabled={!editData.item_option_json?.opt_has_amt && editData.item_option_json?.opt_has_amt !== undefined}
              />
            </div>
            <div className="bmt-form-group" style={{ borderLeft: '1px solid #e2e8f0', paddingLeft: 16 }}>
              <label className="bmt-form-label">
                세트 금액 표기
                <InfoTip text={`[세트구성 금액 표기]\n**OFF** — 세트구성에 금액 없음 (이름만)\n**ON** — 세트구성 행에서 금액 파싱`} />
              </label>
              <ToggleSwitch
                checked={editData.item_option_json?.set_has_amt ?? false}
                onChange={v => handleItemOpt('set_has_amt', v)}
              />
            </div>
            <div className="bmt-form-group">
              <label className="bmt-form-label">
                세트 합계 포함
                <InfoTip text={`[세트구성 금액을 합계에 포함]\n**OFF** — 세트 금액은 합계에서 제외\n**ON** — 세트 금액도 합계에 포함\n{#fbbf24}"세트 금액 표기"가 ON일 때만 동작{/}`} />
              </label>
              <ToggleSwitch
                checked={editData.item_option_json?.set_amt_include ?? false}
                onChange={v => handleItemOpt('set_amt_include', v)}
                disabled={!editData.item_option_json?.set_has_amt}
              />
            </div>
          </div>

          <div className="bmt-form-grid col-4" style={{ marginTop: 12 }}>
            <div className="bmt-form-group">
              <label className="bmt-form-label">
                들여쓰기 → 추가옵션
                <InfoTip text={`[들여쓰기 행 → 추가옵션 처리]\n접두사 없이 **공백 들여쓰기만으로** 옵션을 표기하는 배달앱용입니다.\n\n**ON** — 앞에 공백이 있는 행을 추가옵션으로 인식\n**OFF** — 접두사(+)만으로 판별`} />
              </label>
              <ToggleSwitch
                checked={editData.item_option_json?.indent_as_option ?? false}
                onChange={v => handleChange('item_option_json', {
                  ...editData.item_option_json,
                  indent_as_option: v,
                  ...(v ? { indent_as_set: false } : {}),
                })}
              />
            </div>
            <div className="bmt-form-group" />
            <div className="bmt-form-group" style={{ borderLeft: '1px solid #e2e8f0', paddingLeft: 16 }}>
              <label className="bmt-form-label">
                들여쓰기 → 세트구성
                <InfoTip text={`[들여쓰기 행 → 세트구성 처리]\n접두사 없이 **공백 들여쓰기만으로** 세트구성을 표기하는 배달앱용입니다.\n\n**ON** — 앞에 공백이 있는 행을 세트구성으로 인식\n**OFF** — 접두사만으로 판별\n\n※ "추가옵션"이 ON이면 자동으로 OFF됩니다.`} />
              </label>
              <ToggleSwitch
                checked={editData.item_option_json?.indent_as_set ?? !editData.item_option_json?.indent_as_option}
                onChange={v => handleChange('item_option_json', {
                  ...editData.item_option_json,
                  indent_as_set: v,
                  ...(v ? { indent_as_option: false } : {}),
                })}
              />
            </div>
            <div className="bmt-form-group" />
          </div>

          <div className="bmt-form-grid col-4" style={{ marginTop: 12 }}>
            <div className="bmt-form-group">
              <label className="bmt-form-label">
                상품명 여러줄
                <InfoTip text={`[상품명 여러줄 처리]\n상품명이 길어서 **여러 줄에 걸쳐** 표기되는 배달앱용입니다.\n\n**ON** — 파싱 불가능한 줄을 이전 상품의 이름에 이어붙임\n**OFF** — 새 상품 시작으로 처리`} />
              </label>
              <ToggleSwitch
                checked={editData.item_option_json?.name_multiline ?? false}
                onChange={v => handleItemOpt('name_multiline', v)}
              />
            </div>
            <div className="bmt-form-group" />
            <div className="bmt-form-group" />
            <div className="bmt-form-group" />
          </div>

          <div className="bmt-form-grid col-1" style={{ marginTop: 12 }}>
            <div className="bmt-form-group full">
              <label className="bmt-form-label">
                스킵 키워드
                <InfoTip text={`[스킵 키워드]\n상품 영역 안에 있지만 **상품이 아닌 행**을 무시하기 위한 키워드입니다.\n\n쉼표로 여러 키워드를 등록할 수 있습니다.\n예) **배달팁, 할인, 쿠폰, 소계, ---**`} />
              </label>
              <input
                type="text"
                className="bmt-form-input"
                value={Array.isArray(editData.item_option_json?.skip_keywords)
                  ? editData.item_option_json.skip_keywords.join(', ')
                  : (editData.item_option_json?.skip_keywords ?? '')}
                onChange={e => handleItemOpt('skip_keywords', e.target.value)}
                placeholder="예: 배달팁, 할인, 쿠폰"
              />
            </div>
          </div>

          <div className="bmt-form-grid col-1" style={{ marginTop: 12 }}>
            <div className="bmt-form-group full">
              <label className="bmt-form-label">
                음수 변환 키워드
                <InfoTip text={`[음수 변환 키워드]\n할인 금액을 **양수로 표기**하는 배달앱용입니다.\n\n해당 키워드가 포함된 행의 금액이 양수이면 **자동으로 음수로 변환**합니다.\n\n쉼표로 여러 키워드를 등록할 수 있습니다.\n예) **할인, 쿠폰, 감면**`} />
              </label>
              <input
                type="text"
                className="bmt-form-input"
                value={Array.isArray(editData.item_option_json?.negate_keywords)
                  ? editData.item_option_json.negate_keywords.join(', ')
                  : (editData.item_option_json?.negate_keywords ?? '')}
                onChange={e => handleItemOpt('negate_keywords', e.target.value)}
                placeholder="예: 할인, 쿠폰, 감면"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  /* ══════════════════════════════════════
     파싱규칙 탭
     ══════════════════════════════════════ */
  const renderRulesTab = () => (
    <div className="bmt-rules-tab">
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
        <span className="bmt-rules-count">파싱 규칙 {rules.length}건</span>
        <InfoTip text={`[파싱 규칙]\n영수증 텍스트에서 각 필드의 값을 **어떤 위치에서 꺼낼지** 설정합니다.\n\n[추출유형]\n• **같은 줄** — 시작마커가 있는 줄에서 마커 **뒤** 텍스트를 추출\n  예) 시작마커 "주문번호" → "주문번호: B2BA009FE7" → {#4ade80}B2BA009FE7{/}\n• **범위 (시작~끝)** — 시작마커 줄부터 끝마커 줄까지 **여러 줄**을 추출\n\n[시작마커 / 끝마커]\n• **|** 로 OR 조건 가능: "주문내역|메뉴명" → 둘 중 하나 매칭\n• 같은 줄 추출은 **끝마커 불필요** (빈칸)\n• 범위 추출은 시작/끝 마커 모두 필요\n\n{#fbbf24}배달사마다 영수증 표기가 다르므로, 실제 영수증으로 확인하세요.{/}`} />
      </div>
      <div className="bmt-rules-grid">
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_rules"
          columns={RULE_COLUMNS}
          data={rules}
          onCellChange={handleRuleCellChange}
          showFooter={false}
        />
      </div>
    </div>
  );

  /* ══════════════════════════════════════
     테스트 탭
     ══════════════════════════════════════ */
  const renderParseResult = () => (
    <div className="bmt-test-section">
      <div
        className="bmt-test-section-title bmt-collapsible"
        onClick={() => setResultOpen(o => !o)}
        role="button"
        title={resultOpen ? '접기' : '펼치기'}
      >
        <span className="bmt-collapse-caret">{resultOpen ? '▾' : '▸'}</span>
        파싱 결과
        {parseResult.results === undefined && (
          <span className={`bmt-result-badge ${parseResult.success ? 'ok' : 'fail'}`}>
            {parseResult.success ? 'SUCCESS' : 'FAIL'}
          </span>
        )}
        {parseResult.total !== undefined && (
          <span className="bmt-result-summary">
            {parseResult.success}/{parseResult.total} 성공
          </span>
        )}
      </div>

      {resultOpen && (
        <>
          {/* 편집 중 템플릿이 사용여부 OFF → 매장처럼 매칭 대상에서 빠짐 */}
          {parseResult.edit_excluded && (
            <div className="bmt-test-warn">
              편집 중 템플릿의 사용여부가 OFF라 매칭 대상에서 빠졌습니다. (저장된 다른 템플릿으로만 매칭)
            </div>
          )}

          {/* 단건 결과 */}
          {parseResult.template && (
            <div className="bmt-parse-result">
              <div className="bmt-result-row">
                <span className="bmt-result-label">매칭 템플릿</span>
                <span>
                  {parseResult.template.tpl_nm} ({parseResult.template.ib_bm_st})
                  {parseResult.matched_edit
                    ? <span className="bmt-edit-tag">편집 중</span>
                    : <span className="bmt-edit-tag other">저장된 다른 템플릿</span>}
                </span>
              </div>
              {parseResult.fields && Object.entries(parseResult.fields).map(([k, v]) => (
                <div key={k} className="bmt-result-row">
                  <span className="bmt-result-label">{k}</span>
                  <span>{v}</span>
                </div>
              ))}
              {parseResult.items && parseResult.items.length > 0 && (
                <>
                  <div className="bmt-result-row" style={{ borderTop: '1px solid #e2e8f0', paddingTop: 8, marginTop: 4 }}>
                    <span className="bmt-result-label" style={{ fontWeight: 700 }}>상품 ({parseResult.items.length}건)</span>
                  </div>
                  {parseResult.items.map((item, i) => (
                    <div key={i}>
                      <div className="bmt-result-row bmt-item-row">
                        <span className="bmt-item-name">{item.name}</span>
                        <span className="bmt-item-qty">{item.qty}</span>
                        <span className="bmt-item-amt">{numFmt(item.amt || 0)}</span>
                      </div>
                      {(item.options || []).map((opt, oi) => (
                        <div key={`o${oi}`} className="bmt-result-row bmt-item-row" style={{ paddingLeft: 16, color: '#2563eb', fontSize: 11 }}>
                          <span className="bmt-item-name">+ {opt.name}</span>
                          <span className="bmt-item-qty">{opt.qty || ''}</span>
                          <span className="bmt-item-amt">{numFmt(opt.amt || 0)}</span>
                        </div>
                      ))}
                      {(item.set_items || []).map((si, si2) => (
                        <div key={`s${si2}`} className="bmt-result-row bmt-item-row" style={{ paddingLeft: 16, color: '#16a34a', fontSize: 11 }}>
                          <span className="bmt-item-name">└ {si.name}</span>
                          <span className="bmt-item-qty">{si.qty || ''}</span>
                          <span className="bmt-item-amt">{numFmt(si.amt || 0)}</span>
                        </div>
                      ))}
                    </div>
                  ))}
                  <div className="bmt-result-row" style={{ borderTop: '1px solid #e2e8f0', paddingTop: 6, marginTop: 6 }}>
                    <span className="bmt-item-name" style={{ fontWeight: 700 }}>합계</span>
                    <span className="bmt-item-qty" style={{ fontWeight: 700 }}>
                      {parseResult.items.reduce((s, it) => s + (it.qty || 0), 0)}
                    </span>
                    <span className="bmt-item-amt" style={{ fontWeight: 700 }}>
                      {numFmt(parseResult.items.reduce((s, it) => {
                        let amt = it.amt || 0;
                        (it.options || []).forEach(o => { if (o.amt_include !== false) amt += (o.amt || 0); });
                        (it.set_items || []).forEach(si => { if (si.amt_include) amt += (si.amt || 0); });
                        return s + amt;
                      }, 0))}
                    </span>
                  </div>
                  {parseResult.fields?.TOTAL_AMT && (
                    <div className="bmt-result-row" style={{ fontSize: 11, color: '#64748b' }}>
                      <span className="bmt-item-name">영수증 합계금액</span>
                      <span className="bmt-item-qty" />
                      <span className="bmt-item-amt">{numFmt(parseResult.fields.TOTAL_AMT || 0)}</span>
                    </div>
                  )}
                  {parseResult._amt_mismatch && (
                    <div className="bmt-result-row" style={{ fontSize: 11, color: '#dc2626', fontWeight: 700 }}>
                      <span className="bmt-item-name">{parseResult._amt_mismatch}</span>
                    </div>
                  )}
                </>
              )}
              {parseResult.items_raw && (
                <details className="bmt-items-raw-detail">
                  <summary>상품영역 원문</summary>
                  <pre className="bmt-receipt-text" style={{ maxHeight: 150 }}>{parseResult.items_raw}</pre>
                </details>
              )}
              {parseResult._debug_codepoints && (
                <details className="bmt-items-raw-detail">
                  <summary>코드포인트</summary>
                  <pre className="bmt-receipt-text" style={{ maxHeight: 150, fontSize: 10, color: '#64748b' }}>
                    {parseResult._debug_codepoints.join('\n')}
                  </pre>
                </details>
              )}
              {parseResult._parse_debug && parseResult._parse_debug.length > 0 && (
                <details className="bmt-items-raw-detail">
                  <summary>파싱 판별 로그</summary>
                  <pre className="bmt-receipt-text" style={{ maxHeight: 150, fontSize: 10, color: '#64748b' }}>
                    {parseResult._parse_debug.join('\n')}
                  </pre>
                </details>
              )}
            </div>
          )}

          {/* 일괄 결과 */}
          {parseResult.results && (
            <div className="bmt-batch-results">
              {parseResult.results.length === 0 && (
                <div className="bmt-batch-row">매장에서 전송된 샘플이 없습니다.</div>
              )}
              {parseResult.results.map((r) => (
                <div key={r.sample_no} className={`bmt-batch-row ${r.success && !r.amt_mismatch ? 'ok' : 'fail'}`}>
                  <span className="bmt-batch-pk">#{r.sample_no}</span>
                  <span className={`bmt-result-badge ${r.success ? 'ok' : 'fail'}`}>
                    {r.success ? 'OK' : 'FAIL'}
                  </span>
                  {r.template && (
                    <span className="bmt-batch-tpl">
                      {r.template}{r.matched_edit ? ' (편집 중)' : ''}
                    </span>
                  )}
                  <span className="bmt-batch-shop">{r.shop_nm}</span>
                  {r.amt_mismatch && <span className="bmt-batch-mismatch">{r.amt_mismatch}</span>}
                  <span className="bmt-batch-info">{r.item_count}건 / {numFmt(r.total_amt || 0)}</span>
                </div>
              ))}
            </div>
          )}

          {/* 실패 메시지 */}
          {parseResult.message && !parseResult.success && (
            <div className="bmt-parse-fail-msg">{parseResult.message}</div>
          )}
        </>
      )}
    </div>
  );

  const renderTestTab = () => (
    <div className="bmt-test-tab">
      {/* 상단: 버튼 */}
      <div className="bmt-test-toolbar">
        <button type="button" className="bmt-btn primary" onClick={loadSamples}>샘플 조회</button>
        <span className="bmt-test-toolbar-tip">
          저장 전 편집 내용으로 테스트합니다
          <InfoTip text={`[테스트 방식]\n매장 CubeStation 배달영수증 템플릿 화면 **[테스트] 탭 → [webCC 전송]** 으로 올라온 영수증 원문으로 파싱합니다.\n\n**저장하지 않은 편집 내용**으로 바로 테스트하며, 서버에 저장된 다른 템플릿과 함께 **매장과 같은 순서**(우선순위)로 매칭합니다.\n{#fbbf24}다른 템플릿이 먼저 잡히면 결과에 "저장된 다른 템플릿"으로 표시됩니다.{/}\n\n매장 반영은 **[저장]** 후 매장 게이트 **[영업시작]** 때 자동 수신됩니다.`} />
        </span>
        <div style={{ flex: 1 }} />
        <button type="button" className="bmt-btn accent" onClick={doTestParse} disabled={!selectedSampleNo}>
          테스트 파싱
        </button>
        <button type="button" className="bmt-btn" onClick={doBatchTest}>일괄 테스트</button>
        <button type="button" className="bmt-btn danger" onClick={doDeleteSample} disabled={!selectedSampleNo}>
          샘플 삭제
        </button>
      </div>

      {/* 본문: 샘플 목록 + 원문/결과 */}
      <div className="bmt-test-body">
        <div className="bmt-test-list">
          <div style={{ flex: 1, minHeight: 0 }}>
            <DataGrid
              menuId={MENU_ID}
              gridId="dw_sample_list"
              columns={SAMPLE_COLUMNS}
              data={samples}
              onRowClick={(row) => loadSample(row.sample_no)}
              emptyMessage={samplesLoaded ? '매장에서 전송된 샘플이 없습니다.' : '[샘플 조회] 버튼을 눌러주세요.'}
              showFooter={false}
            />
          </div>
          {samples.length > 0 && (
            <div className="bmt-test-list-count">총 {samples.length}건</div>
          )}
        </div>

        <div className="bmt-test-detail">
          {/* 선택 샘플 정보 (매장·영업일·매장 실패사유) */}
          {sampleInfo && (
            <div className="bmt-sample-info">
              <span>#{sampleInfo.sample_no}</span>
              <span>{sampleInfo.shop_nm || '(매장명 없음)'}</span>
              {sampleInfo.bsn_dt && <span>영업일 {String(sampleInfo.bsn_dt).slice(0, 10)}</span>}
              {sampleInfo.bm_fail_reason && (
                <span className="bmt-sample-fail">매장 실패사유: {sampleInfo.bm_fail_reason}</span>
              )}
            </div>
          )}

          {parseResult && renderParseResult()}

          {/* 원문 (클린 텍스트) */}
          <div className="bmt-test-section">
            <div
              className="bmt-test-section-title bmt-collapsible"
              onClick={() => setCleanOpen(o => !o)}
              role="button"
              title={cleanOpen ? '접기' : '펼치기'}
            >
              <span className="bmt-collapse-caret">{cleanOpen ? '▾' : '▸'}</span>
              클린 텍스트
            </div>
            {cleanOpen && (
              <pre className="bmt-receipt-text">{cleanedText || '(샘플을 선택하세요)'}</pre>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  /* ══════════════════════════════════════
     메인 렌더
     ══════════════════════════════════════ */
  const hasSelection = selectedId && (editData.tpl_id || editData._new);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* 상단 툴바 (브랜드/매장 없음, CUBE_ACCDT 공통) */}
      <div className="bmt-toolbar">
        <div className="bmt-toolbar-left">
          <span className="bmt-toolbar-db-badge">CUBE_ACCDT</span>
          <span className="bmt-toolbar-desc">배달영수증 템플릿 설정 (로컬POS 수신용)</span>
        </div>
        <div className="bmt-toolbar-right">
          {[
            { key: 'new',    label: '신규', icon: 'M12 4v16m-8-8h16' },
            { key: 'search', label: '조회', icon: 'M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z' },
            { key: 'delete', label: '삭제', icon: 'M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6M1 7h22M8 7V3.5A1.5 1.5 0 019.5 2h5A1.5 1.5 0 0116 3.5V7' },
            { key: 'save',   label: '저장', icon: 'M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2zM17 21v-8H7v8M7 3v5h8' },
            { key: 'close',  label: '닫기', icon: 'M18 6L6 18M6 6l12 12' },
          ].map(({ key, label, icon }) => (
            <button type="button" key={key} className={`toolbar-btn ${key}`} onClick={() => handleButton(key)} title={label}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d={icon} />
              </svg>
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 본문: 좌측 목록 + 우측 상세 */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>

        {/* 좌측: 템플릿 목록 */}
        <div className="bmt-list-panel">
          <DataGrid
            menuId={MENU_ID}
            gridId="dw_tpl_list"
            columns={LIST_COLUMNS}
            data={templates}
            onRowClick={handleRowClick}
            excelName="배달영수증템플릿"
            emptyMessage="템플릿이 없습니다."
            selectedRowKey={selectedId}
            rowKeyField={row => row._new ? row._uid : row.tpl_id}
            showFooter={false}
          />
        </div>

        {/* 우측: 상세 */}
        <div className="bmt-detail-panel">
          {!hasSelection ? (
            <div className="bmt-detail-empty">좌측에서 템플릿을 선택하세요</div>
          ) : (
            <>
              {/* 탭 바 */}
              <div className="bmt-tab-bar">
                <span className="bmt-tab-tpl-name">{editData.tpl_nm || '(신규)'}</span>
                {TABS.map(tab => (
                  <button
                    key={tab.key}
                    type="button"
                    className={`bmt-tab ${activeTab === tab.key ? 'active' : ''}`}
                    onClick={() => setActiveTab(tab.key)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* 탭 컨텐츠 */}
              <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
                {activeTab === 'basic' && renderBasicTab()}
                {activeTab === 'rules' && renderRulesTab()}
                {activeTab === 'test' && renderTestTab()}
              </div>
            </>
          )}
        </div>
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
}
