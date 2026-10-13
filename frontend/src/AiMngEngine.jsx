/**
 * AiMngEngine - AI 관리 > 엔진·모델 탭
 * · 서버 준비 상태: 패키지(openai / anthropic / pymysql) · API 키 · 공통 DB
 * · 모델: 단가(100만 토큰당 달러, 비용 계산에 씀) · 기본 파라미터 · 사용 여부 (끄면 보조 모델로 넘어감)
 * · 기능: 주/보조 모델 · 매장당 월 한도 · 한 번에 보내는 개수 · 긴급 차단
 * API 키는 화면·DB 에 두지 않는다 (서버 backend/.env 에만).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import DataGrid from './DataGrid';
import { apiFetchRaw } from './fetchUtils';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';

const MENU_ID = 'm_ai_mng';
const MODEL_COLS = [
  { key: 'model_id', label: '모델 ID', width: 150 },
  { key: 'engine_cd', label: '엔진', width: 90 },
  { key: 'model_nm', label: '표시명', width: 130 },
  { key: 'in_price_1m', label: '입력 $/1M', width: 80, align: 'right' },
  { key: 'out_price_1m', label: '출력 $/1M', width: 80, align: 'right' },
  { key: 'use_yn', label: '사용', width: 50, align: 'center' },
];
const FEATURE_COLS = [
  { key: 'feature_cd', label: '기능', width: 120 },
  { key: 'feature_nm', label: '이름', width: 140 },
  { key: 'primary_model_id', label: '주 모델', width: 130 },
  { key: 'fallback_model_id', label: '보조 모델', width: 130 },
  { key: 'monthly_limit', label: '월 한도', width: 70, align: 'right' },
  { key: 'unit_nm', label: '단위', width: 90 },
  { key: 'use_yn', label: '사용', width: 50, align: 'center' },
];
// 한도 단위 (AMT = 금액: 모든 AI 기능이 'AI_AMT' 행의 매장 월 금액 한도를 같이 쓴다)
const UNIT_NM = { AMT: '원(공용 한도)', ITEM: '건', ROW: '반영 행' };
const AMT_POOL_CD = 'AI_AMT';
const EMPTY_MODEL = { model_id: '', engine_cd: 'OPENAI', model_nm: '', in_price_1m: '', out_price_1m: '',
                      cached_price_1m: '', params_json: '', use_yn: 'Y', memo: '', _new: true };

const Row = ({ label, children, hint }) => (
  <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, fontSize: 12 }}>
    <span style={{ width: 110, color: '#374151', flexShrink: 0 }}>{label}</span>
    {children}
    {hint && <span style={{ color: '#9ca3af', fontSize: 11 }}>{hint}</span>}
  </label>
);

export default function AiMngEngine({ onMsg, confirm, setLoading, refreshKey, health }) {
  const [models, setModels] = useState([]);
  const [features, setFeatures] = useState([]);
  const [mForm, setMForm] = useState(null);
  const [fForm, setFForm] = useState(null);
  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const load = useCallback(async () => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    try {
      const opts = { signal: ctrl.signal };
      const [m, f] = await Promise.all([
        apiFetchRaw('/api/ai-mng/model/list', null, opts),
        apiFetchRaw('/api/ai-mng/feature/list', null, opts),
      ]);
      setModels(m?.rows || []);
      setFeatures((f?.rows || []).map(r => ({ ...r, unit_nm: UNIT_NM[(r.quota_unit || 'ITEM').toUpperCase()] || r.quota_unit })));
    } catch (e) {
      if (e.name !== 'AbortError') onMsg(`조회 오류: ${e.message}`, 'error');
    } finally { setLoading(false); }
  }, [onMsg, setLoading]);

  useEffect(() => { load(); }, [load, refreshKey]);

  const saveModel = () => confirm(`모델 [${mForm.model_id}] 설정을 저장할까요?\n1분 안에 모든 AI 요청에 적용됩니다.`, async () => {
    setLoading(true);
    try {
      const { _new, ...body } = mForm;
      await apiFetchRaw('/api/ai-mng/model/save', null, { method: 'POST', body: JSON.stringify(body) });
      onMsg('저장했습니다.', 'success');
      setMForm(null);
      await load();
    } catch (e) { onMsg(`모델 저장 오류: ${e.message}`, 'error'); } finally { setLoading(false); }
  });

  const saveFeature = () => confirm(
    `기능 [${fForm.feature_cd}] 설정을 저장할까요?`
      + (fForm.use_yn === 'N' ? '\n⚠ 사용 안 함으로 두면 모든 매장에서 이 기능이 바로 멈춥니다.' : ''),
    async () => {
      setLoading(true);
      try {
        await apiFetchRaw('/api/ai-mng/feature/save', null, { method: 'POST', body: JSON.stringify(fForm) });
        onMsg('저장했습니다.', 'success');
        setFForm(null);
        await load();
      } catch (e) { onMsg(`기능 저장 오류: ${e.message}`, 'error'); } finally { setLoading(false); }
    }, fForm?.use_yn === 'N' ? 'warning' : 'confirm');

  const pk = health?.packages || {};
  const modelOptions = models.map(m => <option key={m.model_id} value={m.model_id}>{m.model_nm || m.model_id}</option>);

  return (
    <div style={{ height: '100%', overflow: 'auto', padding: '10px 14px', fontSize: 12, color: '#374151' }}>
      {/* 서버 준비 상태 */}
      <div style={{ background: '#f9fafb', border: '1px solid #eef0f3', borderRadius: 6, padding: '8px 12px', marginBottom: 12 }}>
        <b>서버 준비 상태</b>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 4, lineHeight: 1.8 }}>
          <span>openai 패키지: {pk.openai || <b style={{ color: '#dc2626' }}>설치 필요</b>}</span>
          <span>anthropic 패키지: {pk.anthropic || <b style={{ color: '#dc2626' }}>설치 필요</b>}</span>
          <span>pymysql 패키지: {pk.pymysql || <b style={{ color: '#dc2626' }}>설치 필요</b>}</span>
          <span>OpenAI 키: {health?.keys?.OPENAI ? '있음' : <b style={{ color: '#dc2626' }}>없음</b>}</span>
          <span>Claude 키: {health?.keys?.ANTHROPIC ? '있음' : <b style={{ color: '#dc2626' }}>없음</b>}</span>
          <span>공통 DB: {health?.db_ok ? '연결됨' : <b style={{ color: '#dc2626' }}>연결 안 됨</b>}</span>
          <span>호출 시간 제한 {health?.timeout_sec ?? '-'}초 · 동시 {health?.max_concurrent ?? '-'}개</span>
        </div>
        <div style={{ color: '#9ca3af', marginTop: 2 }}>
          패키지는 서버에서 requirements_ai.txt 로 설치하고, 키와 공통 DB 비밀번호는 서버 backend\.env 에 넣습니다.
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        {/* 모델 */}
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <b>모델</b>
            <div style={{ display: 'flex', gap: 6 }}>
              {mForm && (
                <>
                  <button type="button" className="toolbar-btn save" onClick={saveModel} disabled={!mForm.model_id}>저장</button>
                  <button type="button" className="toolbar-btn close" onClick={() => setMForm(null)}>취소</button>
                </>
              )}
              <button type="button" className="toolbar-btn new" onClick={() => setMForm({ ...EMPTY_MODEL })}>모델 추가</button>
            </div>
          </div>
          <div style={{ height: 180 }}>
            <DataGrid menuId={MENU_ID} gridId="model" columns={MODEL_COLS} data={models} showFooter={false}
                      onRowClick={(r) => setMForm({ ...r, _new: false })} emptyMessage="모델이 없습니다." />
          </div>
          {mForm && (
            <div style={{ marginTop: 8, padding: 10, border: '1px solid #e5e7eb', borderRadius: 6 }}>
              <Row label="모델 ID" hint="API 에 보내는 이름 그대로">
                <ClearableInput value={mForm.model_id} disabled={!mForm._new}
                  onChange={e => setMForm(f => ({ ...f, model_id: e.target.value.trim() }))}
                  onClear={() => setMForm(f => ({ ...f, model_id: '' }))} placeholder="예) gpt-4o-mini"
                  className="placeholder-faint" style={{ ...INPUT_STYLE, width: 180 }} />
              </Row>
              <Row label="엔진">
                <select value={mForm.engine_cd} onChange={e => setMForm(f => ({ ...f, engine_cd: e.target.value }))}
                        style={{ ...INPUT_STYLE, width: 140 }}>
                  <option value="OPENAI">OpenAI</option>
                  <option value="ANTHROPIC">Anthropic(Claude)</option>
                  <option value="OPENAI_TTS">OpenAI 음성 합성</option>
                  <option value="GOOGLE_TTS">Google 음성 합성</option>
                </select>
              </Row>
              {(mForm.engine_cd || '').endsWith('_TTS') && (
                <Row label="음성 단가" hint="100만 글자당 $ (토큰 단가는 0)">
                  <input type="number" step="0.0001" value={mForm.extra_unit_price ?? ''}
                         onChange={e => setMForm(f => ({ ...f, extra_unit_kd: 'CHAR_1M', extra_unit_price: e.target.value }))}
                         style={{ ...INPUT_STYLE, width: 80 }} />
                </Row>
              )}
              <Row label="표시명">
                <ClearableInput value={mForm.model_nm || ''} onChange={e => setMForm(f => ({ ...f, model_nm: e.target.value }))}
                  onClear={() => setMForm(f => ({ ...f, model_nm: '' }))} style={{ ...INPUT_STYLE, width: 180 }} />
              </Row>
              <Row label="단가 $/100만 토큰" hint="입력 / 출력 / 캐시입력">
                {['in_price_1m', 'out_price_1m', 'cached_price_1m'].map(k => (
                  <input key={k} type="number" step="0.0001" value={mForm[k] ?? ''}
                         onChange={e => setMForm(f => ({ ...f, [k]: e.target.value }))}
                         style={{ ...INPUT_STYLE, width: 80 }} />
                ))}
              </Row>
              <Row label="기본 파라미터" hint='예) {"temperature":0.2}'>
                <ClearableInput value={mForm.params_json || ''} onChange={e => setMForm(f => ({ ...f, params_json: e.target.value }))}
                  onClear={() => setMForm(f => ({ ...f, params_json: '' }))} style={{ ...INPUT_STYLE, width: 200 }} />
              </Row>
              {mForm.engine_cd === 'ANTHROPIC' && (
                <div style={{ color: '#b45309', fontSize: 11, margin: '0 0 6px 118px' }}>
                  최신 Claude Opus 계열은 temperature 를 넣으면 오류가 납니다. 그런 모델은 파라미터에서 빼세요.
                </div>
              )}
              <Row label="사용">
                <select value={mForm.use_yn} onChange={e => setMForm(f => ({ ...f, use_yn: e.target.value }))}
                        style={{ ...INPUT_STYLE, width: 100 }}>
                  <option value="Y">사용</option><option value="N">사용 안 함</option>
                </select>
              </Row>
              <Row label="메모">
                <ClearableInput value={mForm.memo || ''} onChange={e => setMForm(f => ({ ...f, memo: e.target.value }))}
                  onClear={() => setMForm(f => ({ ...f, memo: '' }))} style={{ ...INPUT_STYLE, width: 260 }} />
              </Row>
            </div>
          )}
        </div>

        {/* 기능 */}
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4,
                        minHeight: 26 }}>
            <b>기능</b>
            {fForm && (
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="toolbar-btn save" onClick={saveFeature}>저장</button>
                <button type="button" className="toolbar-btn close" onClick={() => setFForm(null)}>취소</button>
              </div>
            )}
          </div>
          <div style={{ height: 180 }}>
            <DataGrid menuId={MENU_ID} gridId="feature" columns={FEATURE_COLS} data={features} showFooter={false}
                      onRowClick={(r) => setFForm({ ...r })} emptyMessage="기능이 없습니다." />
          </div>
          {fForm && (
            <div style={{ marginTop: 8, padding: 10, border: '1px solid #e5e7eb', borderRadius: 6 }}>
              <Row label="기능"><b>{fForm.feature_cd}</b></Row>
              <Row label="이름">
                <ClearableInput value={fForm.feature_nm || ''} onChange={e => setFForm(f => ({ ...f, feature_nm: e.target.value }))}
                  onClear={() => setFForm(f => ({ ...f, feature_nm: '' }))} style={{ ...INPUT_STYLE, width: 180 }} />
              </Row>
              <Row label="주 모델">
                <select value={fForm.primary_model_id || ''} style={{ ...INPUT_STYLE, width: 180 }}
                        onChange={e => setFForm(f => ({ ...f, primary_model_id: e.target.value }))}>{modelOptions}</select>
              </Row>
              <Row label="보조 모델" hint="주 모델이 실패하면 한 번 더">
                <select value={fForm.fallback_model_id || ''} style={{ ...INPUT_STYLE, width: 180 }}
                        onChange={e => setFForm(f => ({ ...f, fallback_model_id: e.target.value }))}>
                  <option value="">없음</option>{modelOptions}
                </select>
              </Row>
              <Row label="사용 허용" hint="매장별 'AI 기능 사용' 체크">
                <select value={fForm.allow_kd || 'SHOP_AI'} style={{ ...INPUT_STYLE, width: 180 }}
                        onChange={e => setFForm(f => ({ ...f, allow_kd: e.target.value }))}>
                  <option value="SHOP_AI">체크된 매장만</option>
                  <option value="NONE">모든 매장</option>
                </select>
              </Row>
              {fForm.feature_cd === AMT_POOL_CD && (
                <div style={{ fontSize: 11, color: '#0e7490', marginBottom: 6 }}>
                  실제 기능이 아니라 <b>매장당 월 AI 사용 금액 한도(원)</b>입니다. 단위가 "원(공용 한도)"인 모든 AI 기능
                  (상품 다국어, 추후 메뉴판 사진·음성 등)이 이 한도를 같이 씁니다. 모델·배치 설정은 쓰지 않습니다.
                </div>
              )}
              {fForm.feature_cd !== AMT_POOL_CD && (fForm.quota_unit || '').toUpperCase() === 'AMT' && (
                <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 6 }}>
                  이 기능은 금액 한도를 씁니다 — 한도는 {AMT_POOL_CD} 행에서 정하고, 아래 월 한도 칸은 쓰지 않습니다.
                </div>
              )}
              <Row label="매장당 월 한도" hint={(fForm.quota_unit || '').toUpperCase() === 'AMT' ? '원 · -1 = 무제한' : '-1 = 무제한'}>
                <input type="number" value={fForm.monthly_limit ?? ''} style={{ ...INPUT_STYLE, width: 90 }}
                       onChange={e => setFForm(f => ({ ...f, monthly_limit: e.target.value }))} />
              </Row>
              <Row label="브랜드 공통(ALL) 한도" hint="비우면 매장 한도와 같음">
                <input type="number" value={fForm.all_limit ?? ''} style={{ ...INPUT_STYLE, width: 90 }}
                       onChange={e => setFForm(f => ({ ...f, all_limit: e.target.value }))} />
              </Row>
              <Row label="한 번에 보낼 개수" hint="1~100 (기본 40)">
                <input type="number" min={1} max={100} value={fForm.batch_size ?? ''} style={{ ...INPUT_STYLE, width: 90 }}
                       onChange={e => setFForm(f => ({ ...f, batch_size: e.target.value }))} />
              </Row>
              <Row label="재사용 기준 버전" hint="이보다 낮은 프롬프트 버전 번역은 다시 번역">
                <input type="number" min={0} value={fForm.cache_min_ver ?? 0} style={{ ...INPUT_STYLE, width: 90 }}
                       onChange={e => setFForm(f => ({ ...f, cache_min_ver: e.target.value }))} />
              </Row>
              <Row label="파라미터" hint='예) {"temperature":0.2,"max_tokens":4000}'>
                <ClearableInput value={fForm.params_json || ''} onChange={e => setFForm(f => ({ ...f, params_json: e.target.value }))}
                  onClear={() => setFForm(f => ({ ...f, params_json: '' }))} style={{ ...INPUT_STYLE, width: 200 }} />
              </Row>
              <Row label="사용">
                <select value={fForm.use_yn} style={{ ...INPUT_STYLE, width: 140 }}
                        onChange={e => setFForm(f => ({ ...f, use_yn: e.target.value }))}>
                  <option value="Y">사용</option><option value="N">사용 안 함 (긴급 차단)</option>
                </select>
              </Row>
              <Row label="메모">
                <ClearableInput value={fForm.memo || ''} onChange={e => setFForm(f => ({ ...f, memo: e.target.value }))}
                  onClear={() => setFForm(f => ({ ...f, memo: '' }))} style={{ ...INPUT_STYLE, width: 260 }} />
              </Row>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
