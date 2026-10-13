/**
 * AiMng - AI 관리 (CC 마스터 전용)
 *
 * webCC AI 기능 전체(상품 다국어 번역, 추후 메뉴판 사진·음성·영수증 등록)의 공통 관리 화면.
 * 데이터는 웹서버 MariaDB 공통 DB(webcc_ai)에 있다. 본사·매장 선택이 없는 전사 공통 화면이라
 * DdlChangeMng 처럼 자체 상단 줄을 쓴다.
 *
 * 탭
 *   사용량 통계 : 월·매장·대리점·프롬프트 버전별 호출·건수·비용, 저장된 번역 재사용률
 *   프롬프트    : 버전 관리 (작성 → 샘플 테스트 → 사용 시작 / 되돌리기)
 *   엔진·모델   : 모델 단가·사용 여부, 기능별 주/보조 모델·한도·긴급 차단
 *   예외·한도   : 특정 본사·브랜드·매장 허용/차단, 한도 조정
 *   피드백      : [상품 번역 수정] 사장님이 고친 번역 → 모든 매장 공용 번역으로 올리기
 *                 [매출 브리핑 평가] 모바일 브리핑 👍/👎 + 메시지 → 확인·메모 (AiMngBriefFeedback)
 *   브리핑 단락 : AI 매출 브리핑 단락 마스터 보기·고치기 (시점·조건·우선순위·문구 — AiMngBrief)
 *   브리핑 설정 : AI 매출 브리핑 전체 설정값 (날짜 범위·다시 만들기·음성·알림·상품 분류 낱말 — AiMngBriefConfig)
 *
 * 백엔드: /api/ai-mng (backend/ai/mng/ai_mng_router.py) — 서버에서도 CC 마스터만 허용(403)
 * 메뉴: m_ai_mng (Mdi.jsx CC_ONLY_MENUS)
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { apiFetchRaw } from './fetchUtils';
import AiMngStat from './AiMngStat';
import AiMngPrompt from './AiMngPrompt';
import AiMngEngine from './AiMngEngine';
import AiMngGrant from './AiMngGrant';
import AiMngFeedback from './AiMngFeedback';
import AiMngBrief from './AiMngBrief';
import AiMngBriefFeedback from './AiMngBriefFeedback';
import AiMngBriefConfig from './AiMngBriefConfig';
import './page-common.css';

const TABS = [
  ['stat', '사용량 통계'],
  ['prompt', '프롬프트'],
  ['engine', '엔진·모델'],
  ['grant', '예외·한도'],
  ['feedback', '피드백'],
  ['brief', '브리핑 단락'],
  ['briefcfg', '브리핑 설정'],
];

const Chip = ({ ok, children, title }) => (
  <span title={title} style={{
    fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 10,
    color: ok ? '#047857' : '#b91c1c', background: ok ? '#d1fae5' : '#fee2e2',
  }}>{children}</span>
);

export default function AiMng({ onClose }) {
  const [tab, setTab] = useState('stat');
  const [fbKind, setFbKind] = useState('trans');      // 피드백 탭: 상품 번역 수정 / 매출 브리핑 평가
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: 'confirm', onOk: null });

  const showMsg = useCallback((msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); }, []);
  const confirm = useCallback((message, onOk, type = 'confirm') => {
    setConfirmDlg({
      show: true, message, type,
      onOk: () => { setConfirmDlg(p => ({ ...p, show: false })); onOk(); },
    });
  }, []);

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const loadHealth = useCallback(async () => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    try {
      setHealth(await apiFetchRaw('/api/ai-mng/health', null, { signal: ctrl.signal }));
    } catch (e) {
      if (e.name !== 'AbortError') setHealth({ error: e.message });
    }
  }, []);

  useEffect(() => { loadHealth(); }, [loadHealth]);

  const doSearch = () => { loadHealth(); setRefreshKey(k => k + 1); };

  const common = { onMsg: showMsg, confirm, setLoading, refreshKey };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden',
                  position: 'relative', background: '#fff' }}>
      {/* 상단 줄 (본사·매장 없음 — 전사 공통) */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
        padding: '6px 10px', borderBottom: '1px solid #e5e7eb', background: '#f8f9fb', flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 10, fontWeight: 700, color: '#0e7490', background: '#cffafe',
                         padding: '2px 8px', borderRadius: 10 }}>AI 공통</span>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#111827', marginRight: 6 }}>AI 관리</span>
          {health?.error && <Chip ok={false}>{health.error}</Chip>}
          {health && !health.error && (
            <>
              <Chip ok={health.ai_enabled} title="서버 설정 WEBCC_AI_ENABLED">
                {health.ai_enabled ? 'AI 켜짐' : 'AI 꺼짐(서버 설정)'}
              </Chip>
              <Chip ok={health.db_ok} title={health.db_err || '웹서버 MariaDB (webcc_ai)'}>
                공통 DB {health.db_ok ? '연결됨' : '연결 안 됨'}
              </Chip>
              <Chip ok={!!health.keys?.OPENAI && !!health.packages?.openai} title="OPENAI_API_KEY / openai 패키지">
                OpenAI {health.keys?.OPENAI && health.packages?.openai ? '준비됨' : '설정 필요'}
              </Chip>
              <Chip ok={!!health.keys?.ANTHROPIC && !!health.packages?.anthropic} title="ANTHROPIC_API_KEY / anthropic 패키지">
                Claude {health.keys?.ANTHROPIC && health.packages?.anthropic ? '준비됨' : '설정 필요'}
              </Chip>
            </>
          )}
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" onClick={doSearch} className="toolbar-btn search">조회</button>
          <button type="button" onClick={onClose} className="toolbar-btn close">닫기</button>
        </div>
      </div>

      <div className="tab-header" style={{ flexShrink: 0, padding: '0 10px' }}>
        {TABS.map(([k, l]) => (
          <button key={k} type="button" className={`tab-btn${tab === k ? ' active' : ''}`}
                  onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {tab === 'stat' && <AiMngStat {...common} />}
        {tab === 'prompt' && <AiMngPrompt {...common} />}
        {tab === 'engine' && <AiMngEngine {...common} health={health} />}
        {tab === 'grant' && <AiMngGrant {...common} />}
        {tab === 'feedback' && (
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            <div style={{ display: 'flex', gap: 4, padding: '6px 10px 0', flexShrink: 0 }}>
              {[['trans', '상품 번역 수정'], ['brief', '매출 브리핑 평가']].map(([k, l]) => (
                <button key={k} type="button" onClick={() => setFbKind(k)}
                        style={{ fontSize: 12, fontWeight: 700, padding: '4px 12px', borderRadius: 14, cursor: 'pointer',
                                 border: `1px solid ${fbKind === k ? '#00c896' : '#e5e7eb'}`,
                                 background: fbKind === k ? '#ecfdf5' : '#fff', color: fbKind === k ? '#047857' : '#6b7280' }}>
                  {l}
                </button>
              ))}
            </div>
            <div style={{ flex: 1, minHeight: 0 }}>
              {fbKind === 'trans' ? <AiMngFeedback {...common} /> : <AiMngBriefFeedback {...common} />}
            </div>
          </div>
        )}
        {tab === 'brief' && <AiMngBrief {...common} />}
        {tab === 'briefcfg' && <AiMngBriefConfig {...common} />}
      </div>

      <LoadingOverlay show={!!loading} message={typeof loading === 'string' ? loading : '처리 중...'} />
      <ConfirmDialog
        show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg(p => ({ ...p, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
}
