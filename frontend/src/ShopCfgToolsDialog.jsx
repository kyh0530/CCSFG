/**
 * ShopCfgToolsDialog - 매장 POS 설정 도구 (표준 템플릿 저장 / 배포·적용 이력 / 다운로드 토큰 / AI 기능 사용)
 *
 * 자주 쓰지 않는 것들을 툴바에 늘어놓지 않고 한 곳에 모았다.
 * 표준 템플릿 저장·토큰 관리·AI 기능 사용은 영향이 커서 CC 마스터만 보인다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { apiFetchRaw } from './fetchUtils';

const ACT_LABEL = {
  PUB: '배포', DN: '매장이 받아감', APL: '매장 적용', FAIL: '적용 실패', UP: '매장본 수신',
  AI: 'AI 기능',
};
const ACT_COLOR = {
  PUB: '#1d4ed8', DN: '#7c3aed', APL: '#047857', FAIL: '#dc2626', UP: '#6b7280',
  AI: '#0e7490',
};

export default function ShopCfgToolsDialog({
  show, shop, group, isCcMaster, token, onClose, onDone, onMsg,
}) {
  const [tab, setTab] = useState('log');
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [tplId, setTplId] = useState('');
  const [tplNm, setTplNm] = useState('');
  const [bsnType, setBsnType] = useState('FOOD');
  const [aiYn, setAiYn] = useState(null);   // null = 아직 모름

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  /* AI 기능 사용 — 부모가 들고 있는 매장 행은 오래됐을 수 있어 탭을 열 때마다 새로 읽는다 */
  const loadAi = useCallback(async () => {
    if (!shop) return;
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setBusy(true);
    try {
      const d = await apiFetchRaw('/api/shop-cfg-cret/ai-yn',
        { accdt_id: shop.accdt_id }, { signal: ctrl.signal });
      setAiYn(d?.ai_yn === 'Y' ? 'Y' : 'N');
    } catch (e) {
      if (e.name !== 'AbortError') onMsg?.(`AI 기능 사용 조회 오류: ${e.message}`, 'error');
    } finally { setBusy(false); }
  }, [shop, onMsg]);

  const loadLog = useCallback(async () => {
    if (!shop) return;
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setBusy(true);
    try {
      const d = await apiFetchRaw('/api/shop-cfg-cret/log',
        { accdt_id: shop.accdt_id, limit: 100 }, { signal: ctrl.signal });
      setRows(d?.rows || []);
    } catch (e) {
      if (e.name !== 'AbortError') onMsg?.(`이력 조회 오류: ${e.message}`, 'error');
    } finally { setBusy(false); }
  }, [shop, onMsg]);

  useEffect(() => {
    if (!show) return;
    setTab('log'); setTplId(''); setTplNm(''); setBsnType('FOOD'); setAiYn(null);
    loadLog();
  }, [show, loadLog]);

  useEffect(() => {
    if (show && tab === 'ai') loadAi();
  }, [show, tab, loadAi]);

  if (!show) return null;

  const saveTemplate = async () => {
    if (!tplId.trim() || !tplNm.trim()) {
      onMsg?.('템플릿 코드와 이름을 모두 입력하세요.', 'warning');
      return;
    }
    setBusy(true);
    try {
      await apiFetchRaw('/api/shop-cfg-cret/save-template', null, {
        method: 'POST',
        body: JSON.stringify({
          accdt_id: shop.accdt_id, group,
          tpl_id: tplId.trim(), tpl_nm: tplNm.trim(), bsn_type: bsnType,
        }),
      });
      onMsg?.('표준 템플릿으로 저장했습니다. 신규 매장에서 [가져오기]로 쓸 수 있습니다.', 'success');
      setTplId(''); setTplNm('');
    } catch (e) {
      onMsg?.(`템플릿 저장 오류: ${e.message}`, 'error');
    } finally { setBusy(false); }
  };

  const doToken = async (action) => {
    setBusy(true);
    try {
      await apiFetchRaw('/api/shop-cfg-cret/token', null, {
        method: 'POST', body: JSON.stringify({ accdt_id: shop.accdt_id, action }),
      });
      onMsg?.(action === 'reissue'
        ? '토큰을 새로 냈습니다. 매장은 다음 확인 때 새 토큰으로 붙습니다.'
        : '토큰을 거둬들였습니다. 이 매장은 설정을 더는 받아가지 못합니다.', 'success');
      onDone?.();
    } catch (e) {
      onMsg?.(`토큰 처리 오류: ${e.message}`, 'error');
    } finally { setBusy(false); }
  };

  const doAi = async (yn) => {
    setBusy(true);
    try {
      const d = await apiFetchRaw('/api/shop-cfg-cret/ai-yn', null, {
        method: 'POST', body: JSON.stringify({ accdt_id: shop.accdt_id, ai_yn: yn }),
      });
      setAiYn(d?.ai_yn === 'Y' ? 'Y' : 'N');
      onMsg?.(yn === 'Y'
        ? 'AI 기능을 켰습니다. 이 매장은 지금부터 상품 다국어 자동 번역 등을 쓸 수 있습니다.'
        : 'AI 기능을 껐습니다. 이 매장은 AI 기능을 더는 쓸 수 없습니다.', 'success');
    } catch (e) {
      onMsg?.(`AI 기능 사용 설정 오류: ${e.message}`, 'error');
    } finally { setBusy(false); }
  };

  const TABS = [['log', '배포·적용 이력']]
    .concat(isCcMaster
      ? [['tpl', '표준 템플릿 저장'], ['token', '다운로드 토큰'], ['ai', 'AI 기능 사용']]
      : []);

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9000 }}>
      <div style={{ width: 680, maxHeight: '80vh', background: '#fff', borderRadius: 8,
                    display: 'flex', flexDirection: 'column', overflow: 'hidden',
                    boxShadow: '0 10px 40px rgba(0,0,0,.25)' }}>
        <div style={{ padding: '10px 14px', borderBottom: '1px solid #e5e7eb',
                      fontSize: 13, fontWeight: 700 }}>
          🧰 설정 도구
          <span style={{ fontSize: 12, fontWeight: 400, color: '#6b7280', marginLeft: 8 }}>
            {shop?.shop_nm}
          </span>
        </div>

        <div className="tab-header" style={{ flexShrink: 0 }}>
          {TABS.map(([k, l]) => (
            <button key={k} type="button"
              className={`tab-btn${tab === k ? ' active' : ''}`}
              onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>

        <div style={{ flex: 1, minHeight: 180, overflow: 'auto', padding: 14 }}>
          {/* 이력 */}
          {tab === 'log' && (
            <>
              {!rows.length && (
                <div style={{ padding: 24, textAlign: 'center', color: '#9ca3af', fontSize: 12 }}>
                  {busy ? '불러오는 중...' : '아직 이력이 없습니다.'}
                </div>
              )}
              {rows.map(r => (
                <div key={r.LOG_SEQ} style={{ display: 'flex', gap: 8, alignItems: 'baseline',
                                              padding: '5px 0', borderBottom: '1px solid #f1f5f9',
                                              fontSize: 12 }}>
                  <span style={{ width: 120, color: '#9ca3af', fontSize: 11, flexShrink: 0 }}>
                    {String(r.REG_DT || '').replace('T', ' ').slice(0, 16)}
                  </span>
                  <span style={{ width: 90, fontWeight: 700, flexShrink: 0,
                                 color: ACT_COLOR[r.ACT_ST] || '#374151' }}>
                    {ACT_LABEL[r.ACT_ST] || r.ACT_ST}
                  </span>
                  <span style={{ width: 130, color: '#4b5563', flexShrink: 0 }}>{r.BACKUP_KIND}</span>
                  <span style={{ flex: 1, color: '#6b7280', minWidth: 0 }}>
                    {r.MSG || ''}
                    {r.POS_ID ? ` (${r.POS_ID})` : ''}
                  </span>
                </div>
              ))}
            </>
          )}

          {/* 표준 템플릿 저장 */}
          {tab === 'tpl' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 11, color: '#4b5563', lineHeight: 1.7,
                            background: '#f9fafb', padding: '8px 10px', borderRadius: 4 }}>
                지금 보고 있는 매장의 설정을 표준 템플릿으로 저장합니다.
                신규 매장에서 [가져오기]로 한 번에 불러올 수 있습니다.
                <br />값을 손으로 적지 않고 잘 돌아가는 매장을 그대로 뜨는 방식이라 안전합니다.
                <br />매장 고유값은 가져올 때 자동으로 빠집니다.
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                <span style={{ width: 90, color: '#374151' }}>템플릿 코드</span>
                <ClearableInput
                  value={tplId} onChange={e => setTplId(e.target.value.toUpperCase())}
                  onClear={() => setTplId('')} placeholder="예) STD_FOOD"
                  className="placeholder-faint" style={{ ...INPUT_STYLE, width: 200 }}
                />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                <span style={{ width: 90, color: '#374151' }}>템플릿 이름</span>
                <ClearableInput
                  value={tplNm} onChange={e => setTplNm(e.target.value)}
                  onClear={() => setTplNm('')} placeholder="예) 외식형 표준"
                  className="placeholder-faint" style={{ ...INPUT_STYLE, width: 260 }}
                />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                <span style={{ width: 90, color: '#374151' }}>업종</span>
                <select value={bsnType} onChange={e => setBsnType(e.target.value)}
                        style={{ ...INPUT_STYLE, width: 140 }}>
                  <option value="FOOD">외식형</option>
                  <option value="RETAIL">유통형</option>
                  <option value="KIOSK">키오스크형</option>
                </select>
              </label>
              <div>
                <button type="button" disabled={busy} onClick={saveTemplate}
                        className={`toolbar-btn save${busy ? ' disabled' : ''}`}>
                  템플릿으로 저장
                </button>
              </div>
            </div>
          )}

          {/* 토큰 */}
          {tab === 'token' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 12, color: '#374151' }}>
                발급 상태{' '}
                {token?.issued === 'Y' ? (
                  <b style={{ color: '#047857' }}>발급됨</b>
                ) : (
                  <b style={{ color: '#b45309' }}>없음</b>
                )}
                {token?.issued_dt && (
                  <span style={{ color: '#9ca3af', marginLeft: 8, fontSize: 11 }}>
                    {String(token.issued_dt).replace('T', ' ').slice(0, 16)}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 11, color: '#4b5563', lineHeight: 1.7,
                            background: '#f9fafb', padding: '8px 10px', borderRadius: 4 }}>
                매장이 설정을 받아갈 때 쓰는 열쇠입니다. 값은 화면에 보이지 않습니다.
                <br />처음 발급은 매장 프로그램이 인증을 마칠 때 자동으로 됩니다.
                <br /><b>다시 내면</b> 지금 쓰던 열쇠는 곧 못 쓰고, 매장은 다음 확인 때 새 열쇠로 붙습니다.
                <br /><b>거둬들이면</b> 이 매장은 설정을 더는 받아가지 못합니다.
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" disabled={busy} onClick={() => doToken('reissue')}
                        className={`toolbar-btn search${busy ? ' disabled' : ''}`}>
                  다시 내기
                </button>
                <button type="button" disabled={busy || token?.issued !== 'Y'}
                        onClick={() => doToken('revoke')}
                        className={`toolbar-btn delete${(busy || token?.issued !== 'Y') ? ' disabled' : ''}`}>
                  거둬들이기
                </button>
              </div>
            </div>
          )}

          {/* AI 기능 사용 */}
          {tab === 'ai' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 12, color: '#374151' }}>
                현재 상태{' '}
                {aiYn === null ? (
                  <span style={{ color: '#9ca3af' }}>{busy ? '불러오는 중...' : '-'}</span>
                ) : aiYn === 'Y' ? (
                  <b style={{ color: '#047857' }}>사용</b>
                ) : (
                  <b style={{ color: '#6b7280' }}>사용 안 함</b>
                )}
              </div>
              <div style={{ fontSize: 11, color: '#4b5563', lineHeight: 1.7,
                            background: '#f9fafb', padding: '8px 10px', borderRadius: 4 }}>
                켜면 이 매장에서 webCC 의 AI 기능(상품 다국어 자동 번역 등)을 쓸 수 있습니다.
                <br />앞으로 추가되는 AI 기능도 이 설정 하나로 함께 켜지고 꺼집니다.
                <br />인증 사이트의 매장 상세 화면에서도 같은 설정을 바꿀 수 있습니다.
                <br />바꾼 기록은 [배포·적용 이력] 탭에 남습니다.
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" disabled={busy || aiYn === 'Y'} onClick={() => doAi('Y')}
                        className={`toolbar-btn save${(busy || aiYn === 'Y') ? ' disabled' : ''}`}>
                  켜기
                </button>
                <button type="button" disabled={busy || aiYn !== 'Y'} onClick={() => doAi('N')}
                        className={`toolbar-btn delete${(busy || aiYn !== 'Y') ? ' disabled' : ''}`}>
                  끄기
                </button>
              </div>
            </div>
          )}
        </div>

        <div style={{ padding: '9px 14px', borderTop: '1px solid #e5e7eb',
                      display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="toolbar-btn close" onClick={onClose}>닫기</button>
        </div>
      </div>
    </div>
  );
}
