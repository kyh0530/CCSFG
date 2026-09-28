/**
 * ShopCfgCopyDialog - 설정 가져오기 (표준 템플릿 / 다른 매장)
 *
 * 두 가지 일을 한다.
 *   신규 설치      : 표준 템플릿이나 잘 돌아가는 다른 매장에서 통째로 가져온다
 *   인증번호 교체  : 사업자가 바뀌어 인증번호가 새로 발급된 경우 옛 인증행에서 이어받는다
 *
 * 매장 고유값(결제 대행사 식별자·매장비서 자격·장비 포트 등)은 서버가 빼고 준다.
 * 이게 없으면 가져오기가 사고를 낸다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { apiFetchRaw } from './fetchUtils';

/* 템플릿 업종 코드 → 화면 이름 (ShopCfgToolsDialog 의 선택지와 같은 값) */
const BSN_TYPE_LABEL = { FOOD: '외식형', RETAIL: '유통형', KIOSK: '키오스크형' };

export default function ShopCfgCopyDialog({ show, group, onClose, onApply }) {
  const [mode, setMode] = useState('tpl');      // tpl | shop
  const [templates, setTemplates] = useState([]);
  const [tplId, setTplId] = useState('');
  const [kw, setKw] = useState('');
  const [shops, setShops] = useState([]);
  const [srcId, setSrcId] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  useEffect(() => {
    if (!show) return;
    setErr(''); setSrcId(''); setTplId(''); setKw(''); setShops([]);
    (async () => {
      // 지금 설정 종류가 들어 있는 템플릿만 (템플릿은 저장한 종류만 담는다)
      const d = await apiFetchRaw('/api/shop-cfg-cret/templates', { group }, {});
      setTemplates(d?.rows || []);
    })();
  }, [show, group]);

  const searchShops = useCallback(async () => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setBusy(true); setErr('');
    try {
      const d = await apiFetchRaw('/api/shop-cfg-cret/shops',
        { shop_nm: kw, include_stopped: 'Y' }, { signal: ctrl.signal });
      // 가져올 설정이 있는 매장 — webCC 에서 저장했거나(cfg_st) 매장 POS 가 설정을 올린(has_snap) 매장
      setShops((d?.rows || []).filter(r => r.cfg_st !== 'NONE' || r.has_snap === 'Y'));
    } catch (e) {
      if (e.name !== 'AbortError') setErr('매장 조회에 실패했습니다.');
    } finally { setBusy(false); }
  }, [kw]);

  const doApply = async () => {
    setErr(''); setBusy(true);
    try {
      const body = mode === 'tpl' ? { tpl_id: tplId, group } : { src_accdt_id: srcId, group };
      const d = await apiFetchRaw('/api/shop-cfg-cret/copy-preview', null, {
        method: 'POST', body: JSON.stringify(body),
      });
      onApply?.(d);
    } catch (e) {
      setErr(e.message);
    } finally { setBusy(false); }
  };

  if (!show) return null;

  const canApply = mode === 'tpl' ? !!tplId : !!srcId;

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9000 }}>
      <div style={{ width: 560, maxHeight: '78vh', background: '#fff', borderRadius: 8,
                    display: 'flex', flexDirection: 'column', overflow: 'hidden',
                    boxShadow: '0 10px 40px rgba(0,0,0,.25)' }}>
        <div style={{ padding: '10px 14px', borderBottom: '1px solid #e5e7eb',
                      fontSize: 13, fontWeight: 700 }}>
          📥 설정 가져오기
        </div>

        <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10,
                      flex: 1, minHeight: 0, overflow: 'auto' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            {[['tpl', '표준 템플릿'], ['shop', '다른 매장']].map(([v, l]) => (
              <button key={v} type="button" onClick={() => setMode(v)}
                style={{
                  flex: 1, height: 30, fontSize: 12, borderRadius: 3, cursor: 'pointer',
                  border: `1px solid ${mode === v ? '#2563eb' : '#ccc'}`,
                  background: mode === v ? '#2563eb' : '#fff',
                  color: mode === v ? '#fff' : '#374151',
                  fontWeight: mode === v ? 700 : 400,
                }}>{l}</button>
            ))}
          </div>

          {mode === 'tpl' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {!templates.length && (
                <div style={{ fontSize: 12, color: '#9ca3af', padding: 12, textAlign: 'center' }}>
                  이 설정 종류로 만든 표준 템플릿이 없습니다.
                  <br />잘 돌아가는 매장에서 이 종류를 고른 채 [템플릿으로 저장]을 먼저 하세요.
                </div>
              )}
              {templates.map(t => (
                <label key={t.TPL_ID} style={{
                  display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px',
                  border: `1px solid ${tplId === t.TPL_ID ? '#2563eb' : '#e5e7eb'}`,
                  borderRadius: 4, cursor: 'pointer', fontSize: 12,
                  background: tplId === t.TPL_ID ? '#eff6ff' : '#fff',
                }}>
                  <input type="radio" checked={tplId === t.TPL_ID}
                         onChange={() => setTplId(t.TPL_ID)} />
                  <span style={{ fontWeight: 600 }}>{t.TPL_NM}</span>
                  {t.BSN_TYPE && (
                    <span style={{ fontSize: 10, color: '#6b7280' }}>{BSN_TYPE_LABEL[t.BSN_TYPE] || t.BSN_TYPE}</span>
                  )}
                </label>
              ))}
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', gap: 6 }}>
                <ClearableInput
                  value={kw} onChange={e => setKw(e.target.value)} onClear={() => setKw('')}
                  onKeyDown={e => { if (e.key === 'Enter') searchShops(); }}
                  placeholder="매장명으로 검색 (중지된 옛 인증행도 나옵니다)"
                  className="placeholder-faint"
                  style={{ ...INPUT_STYLE, flex: 1 }}
                />
                <button type="button" className="toolbar-btn search" onClick={searchShops}>조회</button>
              </div>
              <div style={{ border: '1px solid #e5e7eb', borderRadius: 4,
                            maxHeight: 280, overflow: 'auto' }}>
                {!shops.length && (
                  <div style={{ padding: 16, textAlign: 'center', color: '#9ca3af', fontSize: 12 }}>
                    매장 POS가 설정을 올렸거나 webCC에서 저장한 매장만 나옵니다.
                  </div>
                )}
                {shops.map(s => (
                  <div key={s.accdt_id} onClick={() => setSrcId(s.accdt_id)}
                    style={{
                      padding: '6px 10px', cursor: 'pointer', fontSize: 12,
                      borderBottom: '1px solid #f1f5f9',
                      background: srcId === s.accdt_id ? '#eff6ff' : '#fff',
                    }}>
                    <div style={{ fontWeight: srcId === s.accdt_id ? 700 : 500 }}>
                      {s.shop_nm}
                      {s.live_yn !== 'Y' && (
                        <span style={{ marginLeft: 6, fontSize: 10, color: '#9ca3af' }}>중지</span>
                      )}
                    </div>
                    <div style={{ fontSize: 10, color: '#6b7280' }}>
                      {s.biz_no}{s.split_no > 1 ? `-${s.split_no}` : ''}
                      {s.p_id ? ` · ${s.p_id}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          <div style={{ fontSize: 11, color: '#6b7280', lineHeight: 1.6,
                        background: '#f9fafb', padding: '8px 10px', borderRadius: 4 }}>
            매장 고유값은 가져오지 않습니다. 결제 대행사 식별자, 매장비서 연동 자격,
            통신 포트와 속도, 프린터 지정 값은 그대로 남습니다.
            <br />가져온 뒤에도 저장을 눌러야 반영됩니다.
          </div>

          {err && (
            <div style={{ fontSize: 12, color: '#dc2626' }}>{err}</div>
          )}
        </div>

        <div style={{ padding: '9px 14px', borderTop: '1px solid #e5e7eb',
                      display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
          <button type="button" className="toolbar-btn close" onClick={onClose}>닫기</button>
          <button type="button" disabled={!canApply || busy} onClick={doApply}
                  className={`toolbar-btn save${(!canApply || busy) ? ' disabled' : ''}`}>
            {busy ? '불러오는 중...' : '가져오기'}
          </button>
        </div>
      </div>
    </div>
  );
}
