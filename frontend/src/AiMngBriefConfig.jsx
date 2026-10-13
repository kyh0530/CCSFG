/**
 * AiMngBriefConfig - AI 관리 > 브리핑 설정 탭 (AI 매출 브리핑 전체 설정값 보기·고치기)
 *
 * 웹서버 MariaDB ai_brief_config 의 값만 고친다. 어떤 설정을 보여 줄지·이름·범위·설명은 백엔드 코드
 * (brief_store.CFG_SPEC)가 정한다 — 화면에 없는 설정(미결이거나 안 쓰는 값)은 여기서 고치지 않는다.
 * 매장마다 다른 값(목소리·알림 시각)은 모바일 브리핑 화면의 설정에서 고친다.
 * 저장하면 다음에 만드는 브리핑부터 바로 적용 (이미 만든 브리핑은 그대로).
 * 백엔드: /api/ai-mng/brief-config/list · save (CC 마스터만)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetchRaw } from './fetchUtils';
import { INPUT_STYLE } from './ClearableInput';

const VAL_MAX = 200;                       // 설정값 글자 수 상한 (DB 칸 길이)
const fmtDt = (v) => (v ? String(v).replace('T', ' ').slice(0, 16) : '');

export default function AiMngBriefConfig({ onMsg, confirm, setLoading, refreshKey }) {
  const [items, setItems] = useState([]);
  const [tts, setTts] = useState([]);
  const [vals, setVals] = useState({});
  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const load = useCallback(async () => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/ai-mng/brief-config/list', null, { signal: ctrl.signal });
      const list = d?.items || [];
      setItems(list);
      setTts(d?.tts_models || []);
      setVals(Object.fromEntries(list.map(it => [it.key, String(it.value ?? '')])));
    } catch (e) {
      if (e.name !== 'AbortError') onMsg(`조회 오류: ${e.message}`, 'error');
    } finally { setLoading(false); }
  }, [onMsg, setLoading]);

  useEffect(() => { load(); }, [load, refreshKey]);

  const base = useMemo(() => Object.fromEntries(items.map(it => [it.key, String(it.value ?? '')])), [items]);
  const changed = useMemo(() => items.filter(it => (vals[it.key] ?? '') !== base[it.key]).map(it => it.key),
    [items, vals, base]);
  const groups = useMemo(() => {
    const out = [];
    items.forEach(it => {
      let g = out.find(x => x.name === it.group);
      if (!g) { g = { name: it.group, items: [] }; out.push(g); }
      g.items.push(it);
    });
    return out;
  }, [items]);

  const voices = tts.find(m => m.model_id === vals.TTS_MODEL_ID)?.voices || [];
  const set = (k, v) => setVals(p => ({ ...p, [k]: v }));
  // 음성 모델을 바꾸면 그 모델에 없는 목소리는 모델의 첫 목소리로
  const setModel = (id) => setVals(p => {
    const vs = tts.find(m => m.model_id === id)?.voices || [];
    const keep = !vs.length || vs.some(v => v.voice_cd === p.TTS_DEFAULT_VOICE);
    return { ...p, TTS_MODEL_ID: id, TTS_DEFAULT_VOICE: keep ? p.TTS_DEFAULT_VOICE : vs[0].voice_cd };
  });

  const showVal = (it, v) => {
    if (it.kind === 'tts_model') return tts.find(m => m.model_id === v)?.model_nm || v;
    if (it.kind === 'tts_voice') {
      const x = voices.find(vv => vv.voice_cd === v)
        || tts.flatMap(m => m.voices || []).find(vv => vv.voice_cd === v);
      return x?.voice_nm || v;
    }
    if (it.kind === 'kw') return v.length > 24 ? `${v.slice(0, 24)}…` : v;
    return `${v}${it.unit || ''}`;
  };

  const save = () => {
    if (!changed.length) return;
    confirm(`설정 ${changed.length}개를 저장할까요?\n저장하면 다음에 만드는 브리핑부터 바로 적용됩니다. (이미 만든 브리핑은 그대로)`,
      async () => {
        setLoading(true);
        try {
          const values = Object.fromEntries(changed.map(k => [k, vals[k]]));
          await apiFetchRaw('/api/ai-mng/brief-config/save', null, { method: 'POST', body: JSON.stringify({ values }) });
          onMsg('저장했습니다.', 'success');
          await load();
        } catch (e) { onMsg(`설정 저장 오류: ${e.message}`, 'error'); } finally { setLoading(false); }
      });
  };

  const control = (it) => {
    const v = vals[it.key] ?? '';
    if (it.kind === 'int') {
      return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <input type="number" min={it.min} max={it.max} value={v} onChange={e => set(it.key, e.target.value)}
                 style={{ ...INPUT_STYLE, width: 80, textAlign: 'right' }} />
          <span>{it.unit}</span>
          <span style={{ color: '#9ca3af', fontSize: 11 }}>({it.min}~{it.max})</span>
        </span>
      );
    }
    if (it.kind === 'time') {
      return <input type="time" value={v} min={it.min} max={it.max} onChange={e => set(it.key, e.target.value)}
                    style={{ ...INPUT_STYLE, width: 110 }} />;
    }
    if (it.kind === 'tts_model') {
      const off = tts.find(m => m.model_id === v)?.use_yn !== 'Y';
      return (
        <>
          <select value={v} onChange={e => setModel(e.target.value)} style={{ ...INPUT_STYLE, width: 260 }}>
            {!tts.some(m => m.model_id === v) && <option value={v}>{v} (엔진·모델 탭에 없음)</option>}
            {tts.map(m => (
              <option key={m.model_id} value={m.model_id}>{m.model_nm}{m.use_yn !== 'Y' ? ' (사용 안 함)' : ''}</option>
            ))}
          </select>
          {off && (
            <div style={{ fontSize: 11, color: '#dc2626', marginTop: 2 }}>
              사용 안 함인 모델입니다. 엔진·모델 탭에서 먼저 사용으로 바꿔야 저장됩니다.
            </div>
          )}
        </>
      );
    }
    if (it.kind === 'tts_voice') {
      if (!voices.length) return <span style={{ color: '#9ca3af' }}>이 음성 모델은 고를 목소리가 없습니다</span>;
      return (
        <select value={v} onChange={e => set(it.key, e.target.value)} style={{ ...INPUT_STYLE, width: 260 }}>
          {!voices.some(x => x.voice_cd === v) && <option value={v}>{v} (이 모델에 없음)</option>}
          {voices.map(x => <option key={x.voice_cd} value={x.voice_cd}>{x.voice_nm}</option>)}
        </select>
      );
    }
    return (
      <div>
        <textarea value={v} onChange={e => set(it.key, e.target.value)} rows={2}
                  style={{ ...INPUT_STYLE, width: '100%', height: 'auto', padding: '4px 6px', resize: 'vertical',
                           lineHeight: 1.5, boxSizing: 'border-box' }} />
        <div style={{ fontSize: 11, textAlign: 'right', color: v.length > VAL_MAX ? '#dc2626' : '#9ca3af' }}>
          {v.length}/{VAL_MAX}자
        </div>
      </div>
    );
  };

  const row = (it) => {
    const v = vals[it.key] ?? '';
    const isChanged = changed.includes(it.key);
    const modTxt = it.saved && it.mod_dt ? `마지막 수정 ${fmtDt(it.mod_dt)}${it.mod_usrid ? ` · ${it.mod_usrid}` : ''}` : '';
    return (
      <div key={it.key} title={modTxt} style={{
        padding: '7px 8px 7px 6px', marginBottom: 2, borderRadius: 6,
        background: isChanged ? '#fffbeb' : 'transparent', borderLeft: `3px solid ${isChanged ? '#f59e0b' : 'transparent'}`,
      }}>
        <div style={{ display: 'flex', alignItems: it.kind === 'kw' ? 'flex-start' : 'center', gap: 8 }}>
          <span style={{ width: 128, flexShrink: 0, color: '#111827', fontWeight: 600,
                                        paddingTop: it.kind === 'kw' ? 5 : 0, whiteSpace: 'nowrap' }}>
            {it.label}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>{control(it)}</div>
        </div>
        <div style={{ marginLeft: 136, fontSize: 11, color: '#9ca3af', lineHeight: 1.5, marginTop: 3 }}>
          {it.hint}
          <span style={{ color: '#6b7280' }}> · 기본 {showVal(it, it.default)}</span>
          {v !== it.default && (
            <button type="button" onClick={() => (it.kind === 'tts_model' ? setModel(it.default) : set(it.key, it.default))}
                    style={{ marginLeft: 6, fontSize: 11, color: '#2563eb', background: 'none', border: 'none',
                             padding: 0, cursor: 'pointer', textDecoration: 'underline' }}>
              기본값으로
            </button>
          )}
          {!it.saved && <span> · 지금 기본값으로 동작 중</span>}
        </div>
      </div>
    );
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', padding: '8px 14px', fontSize: 12, color: '#374151' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8, flexShrink: 0 }}>
        <span style={{ color: '#6b7280' }}>
          AI 매출 브리핑 전체에 적용되는 설정입니다. 매장마다 다른 값(목소리·알림 시각)은 모바일 브리핑 화면에서 고칩니다.
        </span>
        <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>
          {changed.length > 0 && <span style={{ color: '#b45309', fontWeight: 700 }}>바꾼 설정 {changed.length}개</span>}
          <button type="button" className="toolbar-btn save" onClick={save} disabled={!changed.length}>저장</button>
          <button type="button" className="toolbar-btn close" onClick={() => setVals(base)} disabled={!changed.length}>
            되돌리기
          </button>
        </span>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {!items.length && (
          <div style={{ color: '#9ca3af', padding: 20 }}>설정을 불러오지 못했습니다. 위의 [조회]를 눌러 다시 불러오세요.</div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(480px, 1fr))', gap: 12,
                      alignItems: 'start', paddingBottom: 12 }}>
          {groups.map(g => (
            <div key={g.name} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, padding: '10px 12px',
                                       // 낱말 목록은 길어서 가로 전체
                                       gridColumn: g.items.some(it => it.kind === 'kw') ? '1 / -1' : undefined }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#111827', marginBottom: 6 }}>{g.name}</div>
              {g.items.map(row)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
