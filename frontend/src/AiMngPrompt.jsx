/**
 * AiMngPrompt - AI 관리 > 프롬프트 탭 (버전 관리 + 샘플 테스트)
 *
 * 개선 순서
 *   1. 버전을 골라 [새 버전으로 복사] → 지시문 고치기 → 바꾼 이유 적고 [저장] (작성중)
 *   2. [샘플 테스트] — 새 버전과 지금 쓰는 버전을 같은 메뉴명으로 나란히 돌려 비교 (DB 에 쓰지 않음)
 *   3. [사용 시작] — 이전 사용 버전은 종료. 언제든 예전 버전을 골라 다시 [사용 시작] 하면 되돌리기
 *   (실제 요청 일부에만 새 버전을 쓰는 "일부 적용"은 2026-09-30 사용자 요청으로 뺐다 — 화면이 복잡해서)
 * 출력 형식(JSON)·결과 검사·길이 제한은 코드에 고정이라 지시문을 잘못 고쳐도 상품에 이상한 값이 들어가지 않는다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DataGrid from './DataGrid';
import { apiFetchRaw } from './fetchUtils';
import { fmtUsd } from './formatUtils';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';

const MENU_ID = 'm_ai_mng';
const ST_LABEL = { DRAFT: '작성중', ACTIVE: '사용중', RETIRED: '종료' };
const ST_COLOR = { DRAFT: '#6b7280', ACTIVE: '#16a34a', RETIRED: '#9ca3af' };
const CHECK_COLOR = { ok: '#047857', long: '#b45309', bad: '#dc2626', missing: '#dc2626' };
const CHECK_LABEL = { ok: '', long: ' (길이 초과→자름)', bad: ' (버림)', missing: ' (응답 없음)' };
const fmtDt = (v) => (v ? String(v).replace('T', ' ').slice(0, 16) : '');

const VER_COLS = [
  { key: 'ver_nm', label: '버전', width: 55, align: 'center' },
  { key: 'st_nm', label: '상태', width: 75, align: 'center' },
  { key: 'change_memo', label: '바꾼 이유', width: 200 },
  { key: 'cret_usrid', label: '작성', width: 70 },
  { key: 'active_dt', label: '사용 시작', width: 110, format: fmtDt },
];

const taStyle = {
  width: '100%', fontFamily: "'Consolas','D2Coding',monospace", fontSize: 12, lineHeight: 1.5,
  border: '1px solid #d1d5db', borderRadius: 3, padding: 6, resize: 'vertical', boxSizing: 'border-box',
};
const EMPTY_FORM = { system_text: '', user_template: '', model_id: '', params_json: '', change_memo: '' };

export default function AiMngPrompt({ onMsg, confirm, setLoading, refreshKey }) {
  const [kinds, setKinds] = useState([]);
  const [kindKey, setKindKey] = useState('');
  const [versions, setVersions] = useState([]);
  const [defaultPrompt, setDefaultPrompt] = useState(null);
  const [models, setModels] = useState([]);
  const [sel, setSel] = useState(null);                 // 선택한 버전 (null + editing = 새 버전)
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [raiseCache, setRaiseCache] = useState(false);
  const [samples, setSamples] = useState([]);
  const [testText, setTestText] = useState('');
  const [compare, setCompare] = useState(true);
  const [testRes, setTestRes] = useState(null);
  const [newSample, setNewSample] = useState({ src_text: '', memo: '' });

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);
  const signal = () => {
    ctrlRef.current?.abort();
    const c = new AbortController();
    ctrlRef.current = c;
    return c.signal;
  };

  const kind = useMemo(() => kinds.find(k => `${k.feature_cd}|${k.prompt_kd}` === kindKey) || null,
    [kinds, kindKey]);
  const activeVer = versions.find(v => v.status === 'ACTIVE') || null;

  const loadKinds = useCallback(async () => {
    try {
      const [d, m] = await Promise.all([
        apiFetchRaw('/api/ai-mng/prompt/kinds'),
        apiFetchRaw('/api/ai-mng/model/list').catch(() => ({ rows: [] })),
      ]);
      setKinds(d?.kinds || []);
      setModels(m?.rows || []);
      setKindKey(prev => prev || (d?.kinds?.[0] ? `${d.kinds[0].feature_cd}|${d.kinds[0].prompt_kd}` : ''));
    } catch (e) { onMsg(`프롬프트 종류 조회 오류: ${e.message}`, 'error'); }
  }, [onMsg]);

  const loadVersions = useCallback(async (k, keepId) => {
    if (!k) return;
    setLoading(true);
    try {
      const [d, s] = await Promise.all([
        apiFetchRaw('/api/ai-mng/prompt/list', { feature_cd: k.feature_cd, prompt_kd: k.prompt_kd }, { signal: signal() }),
        apiFetchRaw('/api/ai-mng/sample/list', { feature_cd: k.feature_cd, prompt_kd: k.prompt_kd }),
      ]);
      const rows = (d?.rows || []).map(r => ({
        ...r, ver_nm: `v${r.prompt_ver}`, st_nm: ST_LABEL[r.status] || r.status,
      }));
      setVersions(rows);
      setDefaultPrompt(d?.default || null);
      setSamples(s?.rows || []);
      setTestText(prev => prev || (s?.rows || []).filter(x => x.use_yn !== 'N').map(x => x.line || x.src_text).join('\n'));
      const pick = rows.find(r => r.prompt_id === keepId) || rows.find(r => r.status === 'ACTIVE') || rows[0] || null;
      setSel(pick);
      setEditing(false);
      setForm(pick ? {
        system_text: pick.system_text, user_template: pick.user_template, model_id: pick.model_id || '',
        params_json: pick.params_json || '', change_memo: pick.change_memo || '',
      } : EMPTY_FORM);
      setTestRes(null);
    } catch (e) {
      if (e.name !== 'AbortError') onMsg(`버전 조회 오류: ${e.message}`, 'error');
    } finally { setLoading(false); }
  }, [onMsg, setLoading]);

  useEffect(() => { loadKinds(); }, [loadKinds, refreshKey]);
  useEffect(() => { if (kind) { setTestText(''); loadVersions(kind); } }, [kindKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectVersion = (row) => {
    setSel(row); setEditing(false); setTestRes(null);
    setForm({ system_text: row.system_text, user_template: row.user_template, model_id: row.model_id || '',
              params_json: row.params_json || '', change_memo: row.change_memo || '' });
  };

  const copyToNew = () => {
    const base = sel || (defaultPrompt ? { ...defaultPrompt, model_id: '', params_json: '' } : null);
    if (!base) return;
    setSel(null); setEditing(true); setTestRes(null);
    setForm({ system_text: base.system_text, user_template: base.user_template, model_id: base.model_id || '',
              params_json: base.params_json || '', change_memo: '' });
  };

  const editDraft = () => { if (sel?.status === 'DRAFT') setEditing(true); };

  const seed = () => confirm('코드에 들어 있는 기본 프롬프트를 새 버전으로 저장하고 바로 사용 시작합니다.\n'
    + '예전 버전은 종료되고, 예전 버전으로 번역해 저장해 둔 결과는 쓰지 않고 새로 번역합니다. 계속할까요?', async () => {
    setLoading(true);
    try {
      const r = await apiFetchRaw('/api/ai-mng/prompt/seed', null, {
        method: 'POST', body: JSON.stringify({ feature_cd: kind.feature_cd, prompt_kd: kind.prompt_kd }),
      });
      onMsg('기본 프롬프트로 사용을 시작했습니다. 1분 안에 모든 번역 요청에 적용됩니다.', 'success');
      await loadKinds();
      await loadVersions(kind, r?.prompt_id);
    } catch (e) { onMsg(`만들기 오류: ${e.message}`, 'error'); } finally { setLoading(false); }
  });

  const save = async () => {
    if (!form.change_memo.trim()) { onMsg('바꾼 이유를 적어 주세요.', 'warning'); return; }
    setLoading(true);
    try {
      const r = await apiFetchRaw('/api/ai-mng/prompt/save', null, {
        method: 'POST',
        body: JSON.stringify({
          prompt_id: sel?.status === 'DRAFT' ? sel.prompt_id : null,
          feature_cd: kind.feature_cd, prompt_kd: kind.prompt_kd, ...form,
          model_id: form.model_id || null, params_json: form.params_json || null,
        }),
      });
      onMsg('저장했습니다. 샘플 테스트로 결과를 확인한 뒤 사용 시작하세요.', 'success');
      await loadKinds();
      await loadVersions(kind, r?.prompt_id);
    } catch (e) { onMsg(`저장 오류: ${e.message}`, 'error'); } finally { setLoading(false); }
  };

  const setStatus = (action) => {
    if (!sel) return;
    const msg = {
      activate: `v${sel.prompt_ver} 을(를) 사용 시작할까요?\n지금 사용중인 버전은 종료됩니다.`
        + (raiseCache ? '\n이전 버전으로 번역해 저장해 둔 결과는 쓰지 않고 새로 번역합니다.' : ''),
      retire: `v${sel.prompt_ver} 을(를) 종료할까요?`,
    }[action];
    confirm(msg, async () => {
      setLoading(true);
      try {
        await apiFetchRaw('/api/ai-mng/prompt/status', null, {
          method: 'POST',
          body: JSON.stringify({ prompt_id: sel.prompt_id, action, raise_cache_ver: raiseCache }),
        });
        onMsg('반영했습니다. 1분 안에 모든 번역 요청에 적용됩니다.', 'success');
        await loadKinds();
        await loadVersions(kind, sel.prompt_id);
      } catch (e) { onMsg(`상태 변경 오류: ${e.message}`, 'error'); } finally { setLoading(false); }
    }, action === 'retire' ? 'warning' : 'confirm');
  };

  const dirty = editing || !sel || ['system_text', 'user_template', 'model_id', 'params_json']
    .some(k => (form[k] || '') !== (sel[k] || ''));

  const runOne = (body) => apiFetchRaw('/api/ai-mng/prompt/test', null, {
    method: 'POST', body: JSON.stringify({ feature_cd: kind.feature_cd, prompt_kd: kind.prompt_kd, ...body }),
  });

  const runTest = async () => {
    const texts = testText.split('\n').map(t => t.trim()).filter(Boolean);
    if (!texts.length) { onMsg('테스트할 원문을 한 줄에 하나씩 넣으세요.', 'warning'); return; }
    setLoading('AI 로 샘플을 번역하는 중...');
    try {
      const showingDefault = !sel && !editing;       // DB 버전 없이 코드 기본을 보고 있는 상태
      const mine = showingDefault
        ? { ...defaultPrompt, texts }
        : dirty
          ? { system_text: form.system_text, user_template: form.user_template, model_id: form.model_id || null,
              params_json: form.params_json || null, texts }
          : { prompt_id: sel.prompt_id, texts };
      const jobs = [runOne(mine)];
      const againstActive = compare && activeVer && activeVer.prompt_id !== sel?.prompt_id;
      const againstDefault = compare && !activeVer && defaultPrompt && !showingDefault;
      if (againstActive) jobs.push(runOne({ prompt_id: activeVer.prompt_id, texts }));
      else if (againstDefault) jobs.push(runOne({ ...defaultPrompt, texts }));
      const [a, b] = await Promise.all(jobs);
      setTestRes({ mine: a, other: b || null,
                   otherLabel: againstActive ? `사용중 v${activeVer.prompt_ver}` : '코드 기본' });
    } catch (e) { onMsg(`샘플 테스트 오류: ${e.message}`, 'error'); } finally { setLoading(false); }
  };

  const addSample = async () => {
    if (!newSample.src_text.trim()) return;
    try {
      // 한 줄 그대로 보낸다 — 서버가 기능 규칙으로 종류를 나눈다 (상품 다국어: "[분류] 홀케이크" → 분류명)
      await apiFetchRaw('/api/ai-mng/sample/save', null, {
        method: 'POST',
        body: JSON.stringify({ feature_cd: kind.feature_cd, prompt_kd: kind.prompt_kd, line: newSample.src_text,
                               memo: newSample.memo, sort_no: (samples.length + 1) * 10 }),
      });
      setNewSample({ src_text: '', memo: '' });
      const s = await apiFetchRaw('/api/ai-mng/sample/list', { feature_cd: kind.feature_cd, prompt_kd: kind.prompt_kd });
      setSamples(s?.rows || []);
    } catch (e) { onMsg(`샘플 저장 오류: ${e.message}`, 'error'); }
  };

  const delSample = (sid) => confirm('이 샘플을 지울까요?', async () => {
    try {
      await apiFetchRaw('/api/ai-mng/sample/delete', null, { method: 'POST', body: JSON.stringify({ sample_id: sid }) });
      setSamples(p => p.filter(x => x.sample_id !== sid));
    } catch (e) { onMsg(`샘플 삭제 오류: ${e.message}`, 'error'); }
  }, 'error');

  const canEdit = editing;
  const langs = ['en', 'zh', 'ja'];

  return (
    <div style={{ display: 'flex', height: '100%', overflow: 'hidden' }}>
      {/* 좌측: 종류 + 버전 */}
      <div style={{ width: 360, minWidth: 300, display: 'flex', flexDirection: 'column', borderRight: '1px solid #e5e7eb' }}>
        <div style={{ padding: 8, display: 'flex', flexDirection: 'column', gap: 6, borderBottom: '1px solid #eef0f3' }}>
          <select value={kindKey} onChange={e => setKindKey(e.target.value)} style={{ ...INPUT_STYLE, width: '100%' }}>
            {kinds.map(k => (
              <option key={`${k.feature_cd}|${k.prompt_kd}`} value={`${k.feature_cd}|${k.prompt_kd}`}>
                {k.feature_cd} · {k.label}
                {k.versions?.ACTIVE ? ` (사용중 v${k.versions.ACTIVE})` : ' (코드 기본 사용중)'}
              </option>
            ))}
          </select>
          <div style={{ display: 'flex', gap: 6 }}>
            {!versions.length && kind && (
              <button type="button" className="toolbar-btn new" onClick={seed}>기본 프롬프트로 시작</button>
            )}
            <button type="button" className="toolbar-btn new" onClick={copyToNew} disabled={!sel && !defaultPrompt}>
              새 버전으로 복사
            </button>
          </div>
        </div>
        <div style={{ flex: 1, minHeight: 0 }}>
          <DataGrid
            menuId={MENU_ID} gridId="prompt_ver" columns={VER_COLS} data={versions}
            onRowClick={(row) => selectVersion(row)} showFooter={false}
            emptyMessage="아직 DB 버전이 없습니다. 코드 기본 프롬프트로 동작 중입니다."
          />
        </div>
      </div>

      {/* 우측: 편집 + 테스트 */}
      <div style={{ flex: 1, overflow: 'auto', padding: '10px 14px', fontSize: 12, color: '#374151' }}>
        {!kind ? (
          <div style={{ color: '#9ca3af', textAlign: 'center', marginTop: 60 }}>프롬프트 종류가 없습니다.</div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
              <b style={{ fontSize: 14 }}>
                {editing && !sel ? '새 버전 (저장 전)' : sel ? `v${sel.prompt_ver}` : '코드 기본 프롬프트'}
              </b>
              {sel && (
                <span style={{ fontSize: 11, fontWeight: 700, color: '#fff', padding: '1px 8px', borderRadius: 10,
                               background: ST_COLOR[sel.status] || '#9ca3af' }}>{sel.st_nm}</span>
              )}
              <span style={{ color: '#9ca3af' }}>
                쓸 수 있는 자리표시자: {(kind.allowed || []).map(a => `{{${a}}}`).join(' ')}
                {' '}· 꼭 필요: {(kind.required || []).map(a => `{{${a}}}`).join(' ')}
              </span>
            </div>

            {!sel && !editing && defaultPrompt && (
              <div style={{ background: '#f9fafb', padding: '8px 10px', borderRadius: 4, marginBottom: 8, color: '#4b5563' }}>
                지금은 코드에 들어 있는 기본 프롬프트로 번역하고 있습니다.
                [기본 프롬프트로 시작] 또는 [새 버전으로 복사]로 DB 에서 관리를 시작하세요.
              </div>
            )}

            <div style={{ fontWeight: 700, margin: '4px 0 3px' }}>시스템 지시문</div>
            <textarea rows={14} style={taStyle} readOnly={!canEdit}
                      value={(sel || editing) ? form.system_text : (defaultPrompt?.system_text || '')}
                      onChange={e => setForm(f => ({ ...f, system_text: e.target.value }))} />
            <div style={{ fontWeight: 700, margin: '8px 0 3px' }}>사용자 메시지 틀</div>
            <textarea rows={3} style={taStyle} readOnly={!canEdit}
                      value={(sel || editing) ? form.user_template : (defaultPrompt?.user_template || '')}
                      onChange={e => setForm(f => ({ ...f, user_template: e.target.value }))} />

            <div style={{ display: 'flex', gap: 10, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <label>모델 재정의{' '}
                <select value={form.model_id || ''} disabled={!canEdit} style={{ ...INPUT_STYLE, width: 170 }}
                        onChange={e => setForm(f => ({ ...f, model_id: e.target.value }))}>
                  <option value="">기능 기본 모델</option>
                  {models.map(m => <option key={m.model_id} value={m.model_id}>{m.model_nm || m.model_id}</option>)}
                </select>
              </label>
              <label>파라미터{' '}
                <ClearableInput value={form.params_json || ''} disabled={!canEdit}
                  onChange={e => setForm(f => ({ ...f, params_json: e.target.value }))}
                  onClear={() => setForm(f => ({ ...f, params_json: '' }))}
                  placeholder='예) {"temperature":0.2}' className="placeholder-faint"
                  style={{ ...INPUT_STYLE, width: 200 }} />
              </label>
            </div>
            <div style={{ marginTop: 8 }}>
              <label>바꾼 이유{' '}
                <ClearableInput value={form.change_memo || ''} disabled={!canEdit}
                  onChange={e => setForm(f => ({ ...f, change_memo: e.target.value }))}
                  onClear={() => setForm(f => ({ ...f, change_memo: '' }))}
                  placeholder="예) 한식 메뉴를 너무 길게 설명해서 짧게 하도록 규칙 추가" className="placeholder-faint"
                  style={{ ...INPUT_STYLE, width: 460 }} />
              </label>
            </div>

            <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              {sel?.status === 'DRAFT' && !editing && (
                <button type="button" className="toolbar-btn new" onClick={editDraft}>고치기</button>
              )}
              {editing && <button type="button" className="toolbar-btn save" onClick={save}>저장</button>}
              {sel && !editing && sel.status !== 'ACTIVE' && (
                <>
                  <button type="button" className="toolbar-btn save" onClick={() => setStatus('activate')}>사용 시작</button>
                  <label style={{ fontSize: 11 }}>
                    <input type="checkbox" checked={raiseCache} onChange={e => setRaiseCache(e.target.checked)} />
                    {' '}이전 버전 번역 저장본 쓰지 않기
                  </label>
                </>
              )}
              {sel && !editing && sel.status === 'ACTIVE' && (
                <button type="button" className="toolbar-btn delete" onClick={() => setStatus('retire')}>종료</button>
              )}
            </div>

            {/* 샘플 테스트 */}
            <div style={{ marginTop: 16, paddingTop: 10, borderTop: '1px solid #e5e7eb' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <b>샘플 테스트</b>
                <span style={{ color: '#9ca3af' }}>
                  {kind?.sample_hint || '한 줄에 하나씩.'} 결과는 저장되지 않고 비용만 기록됩니다.
                </span>
              </div>
              <textarea rows={6} style={taStyle} value={testText} onChange={e => setTestText(e.target.value)} />
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
                <button type="button" className="toolbar-btn search" onClick={runTest}>샘플 테스트</button>
                {/* 사용중 버전 자신(또는 코드 기본 자신)을 보고 있을 때는 비교할 대상이 없다 */}
                {!((activeVer && sel?.prompt_id === activeVer.prompt_id && !editing) || (!activeVer && !sel && !editing)) && (
                  <label>
                    <input type="checkbox" checked={compare} onChange={e => setCompare(e.target.checked)} />
                    {' '}{activeVer ? `사용중 v${activeVer.prompt_ver}` : '코드 기본'} 과 나란히 비교
                  </label>
                )}
                <button type="button" className="toolbar-btn new"
                        onClick={() => setTestText(samples.filter(x => x.use_yn !== 'N').map(x => x.line || x.src_text).join('\n'))}>
                  샘플 목록 불러오기
                </button>
              </div>

              {testRes && (
                <div style={{ marginTop: 8, overflowX: 'auto' }}>
                  <div style={{ color: '#6b7280', marginBottom: 4 }}>
                    이 버전: {testRes.mine.model_id}{testRes.mine.fallback_yn === 'Y' ? '(보조)' : ''}
                    {' '}· {fmtUsd(testRes.mine.cost_usd, 5)} · {testRes.mine.latency_ms}ms
                    {testRes.other && <> / {testRes.otherLabel}: {testRes.other.model_id} · {fmtUsd(testRes.other.cost_usd, 5)}</>}
                  </div>
                  <table style={{ borderCollapse: 'collapse', fontSize: 12, width: '100%' }}>
                    <thead>
                      <tr style={{ background: '#f3f4f6' }}>
                        <th style={{ padding: 4, textAlign: 'left' }}>원문</th>
                        {langs.map(l => <th key={l} style={{ padding: 4, textAlign: 'left' }}>{l} (이 버전)</th>)}
                        {testRes.other && langs.map(l => (
                          <th key={`o${l}`} style={{ padding: 4, textAlign: 'left', color: '#6b7280' }}>{l} ({testRes.otherLabel})</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {testRes.mine.rows.map((r, i) => {
                        const o = testRes.other?.rows?.[i];
                        return (
                          <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: 4 }}>{r.text}</td>
                            {langs.map(l => {
                              const diff = o && o.out[l] !== r.out[l];
                              return (
                                <td key={l} style={{ padding: 4, color: CHECK_COLOR[r.check[l]] || '#111',
                                                     background: diff ? '#fefce8' : undefined }}>
                                  {r.out[l]}{CHECK_LABEL[r.check[l]] || ''}
                                </td>
                              );
                            })}
                            {o && langs.map(l => (
                              <td key={`o${l}`} style={{ padding: 4, color: '#6b7280' }}>{o.out[l]}</td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <div style={{ color: '#9ca3af', marginTop: 4 }}>노란 칸 = 두 버전 결과가 다른 곳</div>
                </div>
              )}

              {/* 샘플 관리 */}
              <div style={{ marginTop: 14 }}>
                <b>저장된 샘플</b> <span style={{ color: '#9ca3af' }}>(프롬프트를 바꿀 때마다 같은 목록으로 비교)</span>
                <div style={{ display: 'flex', gap: 6, margin: '6px 0' }}>
                  <ClearableInput value={newSample.src_text}
                    onChange={e => setNewSample(p => ({ ...p, src_text: e.target.value }))}
                    onClear={() => setNewSample(p => ({ ...p, src_text: '' }))}
                    placeholder="원문 (예: 아메리카노(ICE) / [분류] 커피)" className="placeholder-faint"
                    style={{ ...INPUT_STYLE, width: 240 }} />
                  <ClearableInput value={newSample.memo}
                    onChange={e => setNewSample(p => ({ ...p, memo: e.target.value }))}
                    onClear={() => setNewSample(p => ({ ...p, memo: '' }))}
                    placeholder="확인하려는 점" className="placeholder-faint"
                    style={{ ...INPUT_STYLE, width: 200 }} />
                  <button type="button" className="toolbar-btn new" onClick={addSample}>추가</button>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {samples.map(s => (
                    <span key={s.sample_id} title={s.memo || ''} style={{
                      fontSize: 11, padding: '2px 4px 2px 8px', borderRadius: 10, background: '#f3f4f6',
                      display: 'inline-flex', alignItems: 'center', gap: 4,
                    }}>
                      {s.line || s.src_text}
                      <button type="button" onClick={() => delSample(s.sample_id)}
                              style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#9ca3af' }}>×</button>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
