/**
 * AiTranslateDialog – AI 다국어 자동 번역 (키오스크 표시용)
 *
 * 메뉴 "상품 다국어 자동전환"(GoodsAiTrans.jsx)에서 연다. (2026-09-30 상품등록·분류등록 화면의 버튼은
 * 이 메뉴로 일원화하며 제거함)
 * 버튼 한 번으로 번역하고 DB 에 바로 반영한다 (저장 버튼을 따로 누르지 않음).
 * 반영된 값은 onApplied(rows) 로 부모에게 넘겨 목록을 고치게 한다.
 *
 * 백엔드: /api/ai-translate (backend/ai/translate/ai_translate_router.py)
 *   · 매장별 "AI 기능 사용" 이 켜진 매장: AI 가 실제로 번역한 건수만 월 한도에서 빠진다 (같은 메뉴명은 재사용)
 *   · 꺼진 매장: 매장당 1회 20개 무료 체험 (반영 개수 기준). 다 쓰면 설치 대리점 연락 안내
 */
import { useEffect, useRef, useState } from 'react';
import ConfirmDialog from './ConfirmDialog';
import { apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';
import { AI_LANGS, newReqId, quotaText, runAiChunks } from './aiUtils';

const BOX = { fontSize: 11, lineHeight: 1.7, padding: '8px 10px', borderRadius: 4 };

/**
 * 서버가 돌려준 번역 결과로 행을 고친다 (_dirty/_chg 는 건드리지 않음 — 이미 DB 에 저장된 값이다).
 * @param {Array} rows   그리드 원본 배열
 * @param {Array} updated 서버 응답 updated (키 컬럼 + 번역 컬럼)
 * @param {string} keyCol 'gd_id' | 'gdmr_id'
 */
export function patchAiRows(rows, updated, keyCol) {
  if (!rows || !updated?.length) return rows;
  const m = new Map(updated.map(x => [String(x[keyCol]), x]));
  return rows.map(r => {
    const x = m.get(String(r[keyCol]));
    if (!x) return r;
    const { [keyCol]: _k, ...cols } = x;
    return { ...r, ...cols };
  });
}

export default function AiTranslateDialog({
  show, kind = 'goods', filters, ids = [], hasUnsaved = false, allowDesc = true,
  onApplied, onClose, onMsg,
}) {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [useName, setUseName] = useState(true);
  const [useDesc, setUseDesc] = useState(false);
  const [langs, setLangs] = useState({ en: true, zh: true, ja: true });
  const [mode, setMode] = useState('empty');
  const [includeUnused, setIncludeUnused] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [summary, setSummary] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const isMinor = kind === 'minor';
  const targets = status?.targets || {};
  const nameSpec = isMinor ? targets.minor : targets.name;
  const descSpec = !isMinor && allowDesc ? targets.desc : null;

  /* 열 때마다 상태 조회 (한도·허용 여부는 바뀔 수 있다) */
  useEffect(() => {
    if (!show) return;
    setSummary(null); setProgress({ done: 0, total: 0 }); setMode('empty');
    setUseName(true); setUseDesc(false); setIncludeUnused(false);
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    (async () => {
      try {
        const d = await apiFetchRaw('/api/ai-translate/status', {
          h_id: filters?.h_id || '', s_id: filters?.s_id || '', shop_id: filters?.shop_id || '',
          kind: isMinor ? 'minor' : 'goods',
        }, { signal: ctrl.signal });
        setStatus(d);
        const spec = isMinor ? d?.targets?.minor : d?.targets?.name;
        setLangs({ en: !!spec?.en, zh: !!spec?.zh, ja: !!spec?.ja });
      } catch (e) {
        if (e.name !== 'AbortError') setStatus({ allowed: false, reason: e.message });
      } finally {
        setLoading(false);
      }
    })();
  }, [show, filters?.h_id, filters?.s_id, filters?.shop_id, isMinor]);

  if (!show) return null;

  const pickedLangs = AI_LANGS.map(l => l.key).filter(k => langs[k]);
  const pickedTargets = isMinor ? ['name'] : [useName && 'name', useDesc && 'desc'].filter(Boolean);

  /* 키오스크 반영 범위 안내 — POS 가 매장 상품을 받는지 브랜드 공통(ALL)을 받는지 */
  let dnWarn = '';
  if (status?.allowed) {
    const dn = isMinor ? status.dn_goods_minor : status.dn_goods;
    if (filters?.shop_id === 'ALL') {
      dnWarn = '브랜드 공통(ALL) 항목에 번역합니다. 매장 항목을 따로 쓰는 매장은 번역 후 [분배] 해야 키오스크에 나옵니다.';
    } else if (dn && dn !== 'S') {
      dnWarn = '이 매장은 POS 가 브랜드 공통(ALL) 항목을 받도록 설정되어 있어, 매장 항목에 번역해도 키오스크에 나오지 않을 수 있습니다. 매장을 ALL 로 바꿔서 번역하세요.';
    }
  }

  const canRun = status?.allowed && !running && !hasUnsaved && ids.length > 0
    && pickedLangs.length > 0 && pickedTargets.length > 0;

  const start = () => {
    if (!canRun) return;
    if (mode === 'overwrite') { setConfirmOpen(true); return; }
    run();
  };

  const run = async () => {
    setConfirmOpen(false);
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    const reqId = newReqId();
    const acc = { updated: 0, same: 0, cache_hit: 0, ai: 0, fail: 0, quota_skip: 0, skip_rule: 0, errors: [] };
    setRunning(true); setSummary(null); setProgress({ done: 0, total: ids.length });
    let lastQuota = null;
    const r = await runAiChunks({
      url: isMinor ? '/api/ai-translate/minor' : '/api/ai-translate/goods',
      ids, chunkSize: status?.batch_size || 40, signal: ctrl.signal,
      buildBody: chunk => ({
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        ids: chunk, targets: pickedTargets, langs: pickedLangs, mode,
        include_unused: includeUnused, req_id: reqId,
      }),
      onChunk: (resp, done, total) => {
        if (resp?.updated?.length) onApplied?.(resp.updated);
        const s = resp?.stats || {};
        acc.updated += s.updated || 0; acc.cache_hit += s.cache_hit || 0; acc.ai += s.ai || 0;
        acc.fail += s.fail || 0; acc.quota_skip += s.quota_skip || 0; acc.skip_rule += s.skip_rule || 0;
        acc.same += s.same || 0;
        (resp?.errors || []).forEach(e => { if (acc.errors.length < 3 && !acc.errors.includes(e)) acc.errors.push(e); });
        lastQuota = resp?.quota || lastQuota;
        setProgress({ done, total });
        setSummary({ ...acc });
      },
      shouldStop: resp => !!resp?.quota?.exhausted,
    });
    setRunning(false);
    if (lastQuota) setStatus(prev => ({ ...prev, ...lastQuota }));
    const trialDone = !!(lastQuota?.trial && lastQuota?.exhausted);
    setSummary({ ...acc, stopped: r.stopped, aborted: r.aborted, error: r.error,
                 exhausted: !!lastQuota?.exhausted, trialDone, contact: lastQuota?.contact || '' });
    if (r.error) onMsg?.(`AI 번역 중 오류: ${r.error}`, 'error');
    else if (!r.aborted) {
      const tail = !lastQuota?.exhausted ? ''
        : trialDone ? `\n\n무료 체험을 모두 쓰셨습니다. ${lastQuota?.contact || '사용하려면 설치 대리점에 연락하세요.'}`
          : '\n(이번 달 AI 사용량을 모두 써서 남은 항목은 번역하지 못했습니다)';
      // 번역 성공 = 바뀐 행 + 지금과 같아 그대로 둔 행 / 변경 = 실제로 저장한 행
      onMsg?.(`AI 번역을 마쳤습니다.\n번역 성공 ${numFmt(acc.updated + acc.same)}건 / 변경 ${numFmt(acc.updated)}건${tail}`,
        acc.updated + acc.same ? 'success' : 'info');
    }
  };

  const cancel = () => { ctrlRef.current?.abort(); };

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const label = (key) => {
    const spec = nameSpec || {};
    const max = spec[key];
    return max ? (key === 'en' ? ` (최대 ${max}자)` : '') : ' (사용 불가)';
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', zIndex: 1000,
                  display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 560, maxWidth: '94vw', maxHeight: '86vh', background: '#fff', borderRadius: 8,
                    display: 'flex', flexDirection: 'column', overflow: 'hidden',
                    boxShadow: '0 10px 40px rgba(0,0,0,.25)' }}>
        <div style={{ padding: '10px 14px', borderBottom: '1px solid #e5e7eb', fontSize: 13, fontWeight: 700 }}>
          🌐 AI 다국어 자동 번역
          <span style={{ fontSize: 12, fontWeight: 400, color: '#6b7280', marginLeft: 8 }}>
            키오스크에 보이는 {isMinor ? '분류명' : '상품명·상품설명'}을 영어·중국어·일본어로
          </span>
        </div>

        <div style={{ flex: 1, overflow: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 10,
                      fontSize: 12, color: '#374151' }}>
          {loading && <div style={{ color: '#9ca3af', padding: 20, textAlign: 'center' }}>확인하는 중...</div>}

          {!loading && status && !status.allowed && (
            <div style={{ ...BOX, background: '#fef2f2', color: '#991b1b' }}>
              {status.reason || 'AI 기능을 쓸 수 없습니다.'}
            </div>
          )}

          {!loading && status?.allowed && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                <span>번역 대상 <b>{numFmt(ids.length)}</b>개 <span style={{ color: '#9ca3af' }}>(지금 목록에 보이는 {isMinor ? '분류' : '상품'})</span></span>
                <span style={{ color: '#6b7280' }}>{quotaText(status)}</span>
              </div>

              {status.trial && (
                <div style={{ ...BOX, background: '#fdf4ff', color: '#86198f' }}>
                  🎁 {status.trial_msg}
                  {ids.length > (status.remain || 0) && (
                    <div>지금 목록 {numFmt(ids.length)}개 중 번역할 항목 앞쪽 {numFmt(status.remain || 0)}개까지만 반영됩니다.</div>
                  )}
                </div>
              )}

              {dnWarn && <div style={{ ...BOX, background: '#fffbeb', color: '#92400e' }}>⚠ {dnWarn}</div>}

              {!isMinor && (
                <div>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>무엇을 번역할까요?</div>
                  <label style={{ marginRight: 14 }}>
                    <input type="checkbox" checked={useName && !!nameSpec} disabled={!nameSpec || running}
                           onChange={e => setUseName(e.target.checked)} /> 상품명
                  </label>
                  <label>
                    <input type="checkbox" checked={useDesc && !!descSpec} disabled={!descSpec || running}
                           onChange={e => setUseDesc(e.target.checked)} /> 상품설명
                    {!descSpec && <span style={{ color: '#9ca3af' }}> (이 화면·서버에서 사용 불가)</span>}
                  </label>
                  {useDesc && descSpec && (
                    <div style={{ ...BOX, background: '#f9fafb', color: '#4b5563', marginTop: 6 }}>
                      [Memo(상품설명)] 칸의 내용을 번역해 키오스크 상품설명으로 넣습니다.
                      내부 메모로 쓰고 있다면 체크하지 마세요. 전화번호·이메일이 적힌 칸은 자동으로 건너뜁니다.
                    </div>
                  )}
                </div>
              )}

              <div>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>언어</div>
                {AI_LANGS.map(l => (
                  <label key={l.key} style={{ marginRight: 14 }}>
                    <input type="checkbox" checked={!!langs[l.key]} disabled={!nameSpec?.[l.key] || running}
                           onChange={e => setLangs(p => ({ ...p, [l.key]: e.target.checked }))} />
                    {' '}{l.label}<span style={{ color: '#9ca3af' }}>{label(l.key)}</span>
                  </label>
                ))}
              </div>

              <div>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>방식</div>
                <label style={{ display: 'block', marginBottom: 2 }}>
                  <input type="radio" name="ai-mode" checked={mode === 'empty'} disabled={running}
                         onChange={() => setMode('empty')} /> 비어 있는 칸만 채우기 <span style={{ color: '#9ca3af' }}>(권장)</span>
                </label>
                <label style={{ display: 'block' }}>
                  <input type="radio" name="ai-mode" checked={mode === 'overwrite'} disabled={running}
                         onChange={() => setMode('overwrite')} /> 이미 있는 번역도 다시 번역해서 바꾸기
                </label>
                <label style={{ display: 'block', marginTop: 6 }}>
                  <input type="checkbox" checked={includeUnused} disabled={running}
                         onChange={e => setIncludeUnused(e.target.checked)} /> 사용 안 함으로 둔 항목도 번역
                </label>
              </div>

              {hasUnsaved && (
                <div style={{ ...BOX, background: '#fef2f2', color: '#991b1b' }}>
                  저장하지 않은 변경이 있습니다. 먼저 [저장]한 뒤 번역하세요. (번역은 저장된 내용을 기준으로 합니다)
                </div>
              )}

              <div style={{ ...BOX, background: '#f9fafb', color: '#4b5563' }}>
                번역 결과는 바로 저장되고, 매장 POS 에서 마스터 수신 시 반영됩니다. 메시지·봉사료 상품, 공백상품은 번역하지 않습니다.
              </div>

              {(running || summary) && (
                <div>
                  <div style={{ height: 8, background: '#e5e7eb', borderRadius: 4, overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: '#0e7490', transition: 'width .2s' }} />
                  </div>
                  <div style={{ marginTop: 4, color: '#6b7280' }}>
                    {numFmt(progress.done)} / {numFmt(progress.total)}
                    {running ? ' 번역하는 중...' : summary?.aborted ? ' (취소함)' : ''}
                  </div>
                </div>
              )}

              {summary && (
                <div style={{ ...BOX, background: '#ecfeff', color: '#155e75' }}>
                  <div style={{ fontSize: 13, marginBottom: 2 }}>
                    번역 성공 <b>{numFmt(summary.updated + summary.same)}</b>건 / 변경 <b>{numFmt(summary.updated)}</b>건
                    {summary.same > 0 && <span style={{ color: '#64748b' }}> (지금과 같은 {numFmt(summary.same)}건은 그대로 둠)</span>}
                  </div>
                  저장된 번역 재사용 {numFmt(summary.cache_hit)}개 · AI 번역 {numFmt(summary.ai)}건
                  {summary.skip_rule > 0 && <> · 번역하지 않는 상품 {numFmt(summary.skip_rule)}개</>}
                  {summary.quota_skip > 0 && <> · 한도 부족 {numFmt(summary.quota_skip)}개</>}
                  {summary.fail > 0 && <> · 실패 {numFmt(summary.fail)}개</>}
                  {summary.exhausted && (
                    <div style={{ color: '#b45309' }}>
                      {summary.trialDone
                        ? `무료 체험을 모두 쓰셨습니다. ${summary.contact || '사용하려면 설치 대리점에 연락하세요.'}`
                        : '이번 달 AI 사용량을 모두 썼습니다. 다음 달에 다시 하거나 본사에 문의하세요.'}
                    </div>
                  )}
                  {summary.errors?.length > 0 && (
                    <div style={{ color: '#9ca3af', marginTop: 2 }}>참고: {summary.errors.join(' / ')}</div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div style={{ padding: '9px 14px', borderTop: '1px solid #e5e7eb', display: 'flex', gap: 6,
                      justifyContent: 'flex-end' }}>
          {running ? (
            <button type="button" className="toolbar-btn delete" onClick={cancel}>취소</button>
          ) : (
            <button type="button" disabled={!canRun} onClick={start}
                    className={`toolbar-btn save${canRun ? '' : ' disabled'}`}>
              번역 실행
            </button>
          )}
          <button type="button" className="toolbar-btn close" disabled={running} onClick={onClose}>닫기</button>
        </div>
      </div>

      <ConfirmDialog
        show={confirmOpen} type="warning"
        message={`이미 있는 번역도 새로 번역해서 바꿉니다.\n직접 고쳐 둔 번역도 바뀔 수 있습니다. 계속할까요?`}
        onConfirm={run} onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
