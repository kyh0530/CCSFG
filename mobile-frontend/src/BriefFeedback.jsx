import React, { useCallback, useState } from 'react';
import { apiFetchRaw } from './fetchUtils';

/**
 * BriefFeedback – AI 매출 브리핑 평가 (대시보드 카드 · 브리핑 화면 공용)
 *
 * - 👍 도움됐어요 / 👎 별로예요 → 평가는 바로 저장되고, 아래에 선택 메시지 칸이 열린다 (300자, [보내기]/[건너뛰기])
 * - 메시지는 PC AI 관리 > 피드백 > 매출 브리핑 평가 에서 모아 본다 (프롬프트·단락을 고치는 근거)
 * - 카드(어두운 바탕)와 브리핑 화면(밝은 바탕)이 같이 쓰도록 dark 로 색만 바꾼다
 *
 * 사용: const fb = useBriefFeedback();
 *       <FeedbackButtons brief={b} fb={fb} dark /> (평가 버튼 줄) + <FeedbackMessage brief={b} fb={fb} dark /> (그 아래)
 */
export function useBriefFeedback() {
  const [state, setState] = useState({});   // brief_id → { st: 'G'|'B', phase: 'msg'|'done' }

  const post = (briefId, st, message) => apiFetchRaw('/api/ai-brief/feedback', null, {
    method: 'POST', body: JSON.stringify({ brief_id: briefId, feedback_st: st, message: message || null }),
  });

  const rate = useCallback((briefId, st) => {
    setState(p => ({ ...p, [briefId]: { st, phase: 'msg' } }));
    post(briefId, st).catch(() => {});      // 평가 실패는 조용히
  }, []);

  const send = useCallback(async (briefId, message) => {
    const cur = state[briefId];
    if (!cur) return;
    setState(p => ({ ...p, [briefId]: { ...cur, phase: 'sending' } }));
    try {
      await post(briefId, cur.st, message);
      setState(p => ({ ...p, [briefId]: { ...cur, phase: 'done', sent: true } }));
    } catch {
      setState(p => ({ ...p, [briefId]: { ...cur, phase: 'msg', error: '보내지 못했습니다. 잠시 후 다시 눌러 주세요.' } }));
    }
  }, [state]);

  const skip = useCallback((briefId) => {
    setState(p => ({ ...p, [briefId]: { ...(p[briefId] || {}), phase: 'done' } }));
  }, []);

  return { state, rate, send, skip };
}

export function FeedbackButtons({ brief, fb, dark, ask }) {
  const cur = fb.state[brief.brief_id];
  if (cur || brief.feedback_st) {
    const thanks = cur?.sent ? '보내 주신 의견 고맙습니다' : '의견 고맙습니다';
    return <span style={{ color: dark ? '#6ee7b7' : '#059669', fontSize: dark ? 11.5 : 12, fontWeight: 700 }}>{thanks}</span>;
  }
  const btn = dark ? st.btnDark : st.btnLight;
  return (
    <>
      {ask && <span style={{ color: '#9ca3af', fontSize: 12 }}>{ask}</span>}
      <button type="button" style={btn} onClick={() => fb.rate(brief.brief_id, 'G')}>👍 도움됐어요</button>
      <button type="button" style={btn} onClick={() => fb.rate(brief.brief_id, 'B')}>👎 별로예요</button>
    </>
  );
}

export function FeedbackMessage({ brief, fb, dark }) {
  const cur = fb.state[brief.brief_id];
  const [text, setText] = useState('');
  if (!cur || (cur.phase !== 'msg' && cur.phase !== 'sending')) return null;
  const bad = cur.st === 'B';
  const sending = cur.phase === 'sending';
  return (
    <div style={dark ? st.boxDark : st.boxLight} className="brief-in">
      <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, color: dark ? 'rgba(255,255,255,.85)' : '#374151' }}>
        {bad ? '아쉬운 점을 알려 주시면 고쳐 볼게요 (선택)' : '한마디 남겨 주시면 큰 힘이 됩니다 (선택)'}
      </div>
      <textarea
        value={text} maxLength={300} rows={3} disabled={sending}
        onChange={e => setText(e.target.value)}
        placeholder={bad ? '어떤 점이 아쉬웠나요? (예: 너무 길어요, 숫자가 이상해요)' : '좋았던 점이나 더 듣고 싶은 내용이 있나요?'}
        style={dark ? st.taDark : st.taLight}
      />
      {cur.error && <div style={{ fontSize: 11.5, color: '#f87171', marginTop: 4 }}>{cur.error}</div>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
        <span style={{ fontSize: 11, color: dark ? 'rgba(255,255,255,.5)' : '#9ca3af' }}>{text.length}/300</span>
        <span style={{ flex: 1 }} />
        <button type="button" style={dark ? st.skipDark : st.skipLight} disabled={sending}
          onClick={() => fb.skip(brief.brief_id)}>건너뛰기</button>
        <button type="button" style={dark ? st.sendDark : st.sendLight} disabled={sending || !text.trim()}
          onClick={() => fb.send(brief.brief_id, text.trim())}>{sending ? '보내는 중…' : '보내기'}</button>
      </div>
    </div>
  );
}

const st = {
  btnDark: {
    border: '1px solid rgba(255,255,255,.18)', background: 'rgba(255,255,255,.06)', color: 'rgba(255,255,255,.85)',
    fontSize: 11.5, fontWeight: 700, padding: '5px 9px', borderRadius: 14,
  },
  btnLight: {
    border: '1px solid #e5e7eb', background: '#fff', color: '#374151', fontSize: 12, fontWeight: 700,
    padding: '5px 10px', borderRadius: 14,
  },
  boxDark: {
    position: 'relative', marginTop: 10, padding: '10px 12px', borderRadius: 12,
    background: 'rgba(0,0,0,.18)', border: '1px solid rgba(255,255,255,.12)',
  },
  boxLight: { marginTop: 10, padding: '10px 12px', borderRadius: 10, background: '#f9fafb', border: '1px solid #e5e7eb' },
  // iOS 는 16px 보다 작은 입력칸에 손대면 화면을 확대한다 → 16px
  taDark: {
    width: '100%', boxSizing: 'border-box', fontSize: 16, lineHeight: 1.45, padding: '8px 10px', borderRadius: 8,
    border: '1px solid rgba(255,255,255,.2)', background: 'rgba(255,255,255,.08)', color: '#fff', resize: 'none',
    fontFamily: 'inherit', outline: 'none',
  },
  taLight: {
    width: '100%', boxSizing: 'border-box', fontSize: 16, lineHeight: 1.45, padding: '8px 10px', borderRadius: 8,
    border: '1px solid #d1d5db', background: '#fff', color: '#111827', resize: 'none', fontFamily: 'inherit',
  },
  skipDark: { border: 'none', background: 'transparent', color: 'rgba(255,255,255,.7)', fontSize: 12.5, fontWeight: 700, padding: '6px 8px' },
  skipLight: { border: 'none', background: 'transparent', color: '#6b7280', fontSize: 12.5, fontWeight: 700, padding: '6px 8px' },
  sendDark: {
    border: 'none', background: '#fcd34d', color: '#1f2937', fontSize: 12.5, fontWeight: 800, padding: '6px 14px',
    borderRadius: 14,
  },
  sendLight: {
    border: 'none', background: '#00c896', color: '#fff', fontSize: 12.5, fontWeight: 800, padding: '6px 14px',
    borderRadius: 14,
  },
};
